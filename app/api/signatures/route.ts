import { withGuestRequestAudit, noteReviewAuditFailure } from '@/lib/review-request-audit';
import { NextResponse } from 'next/server';
import { AuthError, assertSameOrigin, requireActor, type Actor } from '@/lib/auth';
import {
  createEnvelope,
  EsignError,
  getEnvelope,
  listEnvelopes,
  recordConsent,
  signEnvelope,
  verifyEnvelope,
  type SignatureEnvelopeView,
} from '@/lib/esign';
import { isStalwartConfigured, sendStalwartEmail } from '@/lib/stalwart-mailer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 262_144;
const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

function failure(error: unknown) {
  const status = error instanceof AuthError || error instanceof EsignError ? error.status : 503;
  noteReviewAuditFailure(error, status);
  if (error instanceof AuthError || error instanceof EsignError) {
    return NextResponse.json(
      { success: false, error: error.message, ...(error instanceof EsignError && error.code ? { code: error.code } : {}) },
      { status: error.status, headers: PRIVATE_HEADERS },
    );
  }
  return NextResponse.json(
    { success: false, error: 'Signature service is temporarily unavailable.' },
    { status: 503, headers: PRIVATE_HEADERS },
  );
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    throw new EsignError(415, 'Send this request as JSON.');
  }
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY_BYTES) {
    throw new EsignError(413, 'Request payload is too large.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new EsignError(400, 'Request body is required.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new EsignError(413, 'Request payload is too large.');
    }
    chunks.push(value);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new EsignError(400, 'Invalid JSON request payload.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new EsignError(400, 'Request body must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

function isInternal(actor: Actor): boolean {
  return actor.role === 'admin' || actor.role === 'staff';
}

function assertWorkspaceRole(actor: Actor) {
  if (!['admin', 'staff', 'client', 'vendor'].includes(actor.role)) {
    throw new EsignError(403, 'Signature operations require a workspace account.');
  }
}

function canAccessEnvelope(actor: Actor, envelope: SignatureEnvelopeView): boolean {
  if (envelope.tenantId !== actor.tenantId) return false;
  if (isInternal(actor)) return true;
  return envelope.actorId === actor.id || envelope.signerEmail === actor.email.toLowerCase();
}

function requestIp(request: Request, fallback?: unknown): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = request.headers.get('x-real-ip')?.trim();
  const bodyIp = typeof fallback === 'string' ? fallback.trim() : '';
  return forwarded || realIp || bodyIp || '127.0.0.1';
}

async function maybeNotifyStalwart(
  enabled: boolean,
  envelope: SignatureEnvelopeView,
  kind: 'created' | 'signed',
): Promise<{ sent: boolean; skipped?: boolean; messageId?: string; error?: string }> {
  if (!enabled || !isStalwartConfigured()) {
    return { sent: false, skipped: true };
  }
  try {
    const subject =
      kind === 'created'
        ? `TAYCO Signature Request: ${envelope.title}`
        : `TAYCO Sealed Contract Confirmation: ${envelope.title}`;
    const text =
      kind === 'created'
        ? [
            `Hello ${envelope.signerName},`,
            '',
            'A contract signature envelope is ready for your ESIGN consent and signature.',
            `Envelope ID: ${envelope.id}`,
            `Record: ${envelope.recordKind}:${envelope.recordId}`,
            `Pre-Sign SHA-256: ${envelope.preSignSha256}`,
            `Offer Commitment Hash: ${envelope.offerCommitmentHash}`,
          ].join('\n')
        : [
            `Hello ${envelope.signerName},`,
            '',
            'Your TAYCO electronic signature has been sealed and locked.',
            `Envelope ID: ${envelope.id}`,
            `Title: ${envelope.title}`,
            `Post-Sign SHA-256: ${envelope.postSignSha256}`,
            `Seal HMAC: ${envelope.sealHmac}`,
            `Signed At: ${envelope.signature?.signedAt ?? envelope.updatedAt}`,
          ].join('\n');
    const result = await sendStalwartEmail({
      to: envelope.signerEmail,
      subject,
      text,
      headers: { 'X-Tayco-Envelope-Id': envelope.id },
    });
    return { sent: true, messageId: result.messageId };
  } catch (error) {
    return { sent: false, error: error instanceof Error ? error.message : 'SMTP delivery failed' };
  }
}

async function handleGET(request: Request) {
  try {
    const actor = await requireActor(request);
    assertWorkspaceRole(actor);

    const searchParams = new URL(request.url).searchParams;
    const envelopeId = (searchParams.get('envelope_id') ?? searchParams.get('id') ?? '').trim();
    if (envelopeId) {
      const envelope = getEnvelope(envelopeId, actor.tenantId);
      if (!canAccessEnvelope(actor, envelope)) {
        throw new EsignError(404, 'Signature envelope not found.');
      }
      const verification = verifyEnvelope(envelope.id, actor.tenantId);
      return NextResponse.json({ success: true, envelope, verification }, { headers: PRIVATE_HEADERS });
    }

    const recordId = searchParams.get('record_id')?.trim() || undefined;
    const includeVerify = searchParams.get('verify') === '1';
    const envelopes = listEnvelopes({
      tenantId: actor.tenantId,
      actorId: actor.id,
      signerEmail: actor.email,
      recordId,
      internal: isInternal(actor),
    });

    if (includeVerify) {
      const verified = envelopes.map((envelope) => ({
        envelope,
        verification: verifyEnvelope(envelope.id, actor.tenantId),
      }));
      return NextResponse.json({ success: true, envelopes: verified }, { headers: PRIVATE_HEADERS });
    }

    return NextResponse.json({ success: true, envelopes }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return failure(error);
  }
}

async function handlePOST(request: Request) {
  try {
    const actor = await requireActor(request);
    assertSameOrigin(request);
    assertWorkspaceRole(actor);

    const body = await readJsonBody(request);
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const notifyEnabled = body.sendNotification !== false;

    if (action === 'create') {
      if (!isInternal(actor)) {
        throw new EsignError(403, 'Only authorized TAYCO team members can create signature envelopes.');
      }
      const envelope = createEnvelope({
        recordId: String(body.recordId ?? ''),
        recordKind: String(body.recordKind ?? ''),
        title: String(body.title ?? ''),
        signerName: String(body.signerName ?? ''),
        signerEmail: String(body.signerEmail ?? ''),
        canonicalText: String(body.canonicalText ?? ''),
        offerCommitmentHash: String(body.offerCommitmentHash ?? ''),
        actorId: actor.id,
        tenantId: actor.tenantId,
      });
      const emailNotification = await maybeNotifyStalwart(notifyEnabled, envelope, 'created');
      return NextResponse.json({ success: true, envelope, emailNotification }, { status: 201, headers: PRIVATE_HEADERS });
    }

    const envelopeId = typeof body.envelopeId === 'string' ? body.envelopeId.trim() : '';
    if (!envelopeId) {
      throw new EsignError(422, 'Signature envelope ID is required.');
    }

    const current = getEnvelope(envelopeId, actor.tenantId);
    if (!canAccessEnvelope(actor, current)) {
      throw new EsignError(404, 'Signature envelope not found.');
    }

    if (action === 'consent') {
      const userAgent =
        request.headers.get('user-agent')?.trim() ||
        (typeof body.userAgent === 'string' ? body.userAgent.trim() : '') ||
        'tayco-portal';
      const envelope = recordConsent({
        envelopeId,
        ipAddr: requestIp(request, body.ipAddr),
        userAgent,
        consentVersion: typeof body.consentVersion === 'string' && body.consentVersion.trim() ? body.consentVersion.trim() : 'ESIGN-UETA-2026-v1',
        actorId: actor.id,
        tenantId: actor.tenantId,
      });
      return NextResponse.json({ success: true, envelope }, { headers: PRIVATE_HEADERS });
    }

    if (action === 'sign') {
      const envelope = signEnvelope({
        envelopeId,
        signerName: String(body.signerName ?? ''),
        signatureStrokeSha256: String(body.signatureStrokeSha256 ?? ''),
        secondFactorMethod: String(body.secondFactorMethod ?? ''),
        secondFactorReceipt: String(body.secondFactorReceipt ?? ''),
        expectedOfferHash: String(body.expectedOfferHash ?? ''),
        ipAddr: requestIp(request, body.ipAddr),
        actorId: actor.id,
        tenantId: actor.tenantId,
      });
      const verification = verifyEnvelope(envelope.id, actor.tenantId);
      const emailNotification = await maybeNotifyStalwart(notifyEnabled, envelope, 'signed');
      return NextResponse.json(
        { success: true, envelope, verification, emailNotification },
        { headers: PRIVATE_HEADERS },
      );
    }

    if (action === 'verify') {
      const verification = verifyEnvelope(envelopeId, actor.tenantId);
      return NextResponse.json({ success: true, verification }, { headers: PRIVATE_HEADERS });
    }

    throw new EsignError(422, 'Unsupported signature action.');
  } catch (error) {
    return failure(error);
  }
}

export const GET = withGuestRequestAudit('workspace', handleGET);
export const POST = withGuestRequestAudit('workspace', handlePOST);
