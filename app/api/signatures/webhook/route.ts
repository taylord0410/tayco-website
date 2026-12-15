import { NextResponse } from 'next/server';
import { EsignError, recordDocusealWebhook, verifyDocusealWebhookSignature } from '@/lib/esign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_WEBHOOK_BYTES = 262_144;
const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

async function readRawBody(request: Request): Promise<string> {
  if (Number(request.headers.get('content-length') || 0) > MAX_WEBHOOK_BYTES) {
    throw new EsignError(413, 'Webhook payload is too large.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new EsignError(400, 'Webhook body is required.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_WEBHOOK_BYTES) {
      await reader.cancel();
      throw new EsignError(413, 'Webhook payload is too large.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function POST(request: Request) {
  try {
    const secret = process.env.DOCUSEAL_WEBHOOK_SECRET || process.env.TAYCO_DOCUSEAL_WEBHOOK_SECRET;
    if (!secret || !secret.trim()) {
      return NextResponse.json(
        { success: false, error: 'DocuSeal webhook verification is not configured.' },
        { status: 503, headers: NO_STORE },
      );
    }

    const rawBody = await readRawBody(request);
    const signatureHeader =
      request.headers.get('x-docuseal-signature') ||
      request.headers.get('x-webhook-signature') ||
      request.headers.get('x-hub-signature-256');

    if (!verifyDocusealWebhookSignature(rawBody, signatureHeader, secret)) {
      return NextResponse.json(
        { success: false, error: 'Invalid webhook signature.' },
        { status: 401, headers: NO_STORE },
      );
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw new EsignError(400, 'Webhook payload must be valid JSON.');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new EsignError(400, 'Webhook payload must be a JSON object.');
    }

    const body = payload as Record<string, unknown>;
    const data =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? (body.data as Record<string, unknown>)
        : body;
    const metadata =
      data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
        ? (data.metadata as Record<string, unknown>)
        : {};

    const submissionRaw = data.submission_id ?? data.id ?? body.submission_id;
    const submissionId = typeof submissionRaw === 'number' || typeof submissionRaw === 'string' ? String(submissionRaw).trim() : '';
    if (!submissionId) {
      throw new EsignError(422, 'Missing DocuSeal submission_id.');
    }

    const envelopeRaw = metadata.envelope_id ?? metadata.envelopeId ?? data.external_id ?? body.envelope_id ?? body.envelopeId;
    const envelopeId = typeof envelopeRaw === 'string' && envelopeRaw.trim() ? envelopeRaw.trim() : undefined;
    const eventType = String(body.event_type ?? body.event ?? 'submission.updated').trim();
    const status = String(data.status ?? body.status ?? 'completed').trim();

    const updated = recordDocusealWebhook({
      submissionId,
      envelopeId,
      eventType,
      status,
      rawBody,
    });

    return NextResponse.json(
      {
        success: true,
        envelopeId: updated.id,
        docusealSubmissionId: updated.docuseal?.submissionId ?? submissionId,
        docusealStatus: updated.docuseal?.status ?? status,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof EsignError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status, headers: NO_STORE });
    }
    return NextResponse.json(
      { success: false, error: 'Unable to process signature webhook.' },
      { status: 503, headers: NO_STORE },
    );
  }
}
