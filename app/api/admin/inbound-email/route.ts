import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ErpError, ingestInboundWebsiteEmail } from '@/lib/erp';
import { notifyAdminInboundEmail } from '@/lib/notifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_INBOUND_BYTES = 262_144;
const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function constantTimeSecretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

function extractWebhookSecret(request: Request): string {
  const authHeader = request.headers.get('authorization')?.trim() || '';
  if (/^bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^bearer\s+/i, '').trim();
  }
  return request.headers.get('x-tayco-webhook-secret')?.trim() || '';
}

async function readWebhookJson(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new ErpError(415, 'Send inbound email payload as JSON.');
  }
  if (Number(request.headers.get('content-length') || 0) > MAX_INBOUND_BYTES) {
    throw new ErpError(413, 'Inbound email payload is too large.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ErpError(400, 'Request body is required.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_INBOUND_BYTES) {
      await reader.cancel();
      throw new ErpError(413, 'Inbound email payload is too large.');
    }
    chunks.push(value);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ErpError(400, 'Inbound email payload must be valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ErpError(400, 'Inbound email payload must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export async function POST(request: Request) {
  try {
    const configuredSecret = process.env.TAYCO_INBOUND_WEBHOOK_SECRET?.trim() || '';
    if (!configuredSecret) {
      return NextResponse.json(
        { ok: false, success: false, error: 'Inbound email webhook is not configured.' },
        { status: 503, headers: NO_STORE },
      );
    }

    const providedSecret = extractWebhookSecret(request);
    if (!constantTimeSecretMatches(providedSecret, configuredSecret)) {
      return NextResponse.json(
        { ok: false, success: false, error: 'Unauthorized webhook request.' },
        { status: 401, headers: NO_STORE },
      );
    }

    const body = await readWebhookJson(request);
    const from = typeof body.from === 'string' ? body.from.trim() : '';
    const fromName = typeof body.fromName === 'string' ? body.fromName.trim() : undefined;
    const toRaw = body.to;
    const to = Array.isArray(toRaw)
      ? toRaw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).join(', ')
      : typeof toRaw === 'string'
        ? toRaw.trim()
        : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '(No subject)';
    const text = typeof body.text === 'string' ? body.text : undefined;
    const html = typeof body.html === 'string' ? body.html : undefined;
    const messageId =
      typeof body.messageId === 'string'
        ? body.messageId.trim()
        : typeof body.message_id === 'string'
          ? body.message_id.trim()
          : undefined;
    const receivedAt = typeof body.receivedAt === 'string' ? body.receivedAt.trim() : undefined;

    if (!from) throw new ErpError(422, 'Sender "from" address is required.');
    if (!to) throw new ErpError(422, 'Recipient "to" mailbox is required.');
    if (!text?.trim() && !html?.trim()) {
      throw new ErpError(422, 'Inbound email must include "text" or "html" content.');
    }

    const ingested = ingestInboundWebsiteEmail({
      from,
      fromName,
      to,
      subject,
      text,
      html,
      messageId,
      receivedAt,
    });

    let adminNotified = false;
    if (
      !ingested.deduplicated &&
      ingested.classification.category !== 'outreach_spam' &&
      ingested.classification.category !== 'internal_test'
    ) {
      const notifyRes = await notifyAdminInboundEmail(ingested);
      adminNotified = notifyRes.notified;
    }

    return NextResponse.json(
      {
        ok: true,
        success: true,
        deduplicated: ingested.deduplicated,
        id: ingested.id,
        classification: ingested.classification,
        adminNotified,
        item: ingested,
      },
      { status: ingested.deduplicated ? 200 : 201, headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof ErpError) {
      return NextResponse.json(
        { ok: false, success: false, error: error.message },
        { status: error.status, headers: NO_STORE },
      );
    }
    console.error('TAYCO inbound email webhook failed', {
      type: error instanceof Error ? error.name : 'unknown',
    });
    return NextResponse.json(
      { ok: false, success: false, error: 'Unable to process inbound email.' },
      { status: 503, headers: NO_STORE },
    );
  }
}
