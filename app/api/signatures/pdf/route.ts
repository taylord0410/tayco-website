import { withGuestRequestAudit, noteReviewAuditFailure } from '@/lib/review-request-audit';
import { NextResponse } from 'next/server';
import { AuthError, requireActor } from '@/lib/auth';
import { EsignError, getEnvelope, getSealedPdf } from '@/lib/esign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

async function handleGET(request: Request) {
  try {
    const actor = await requireActor(request);
    if (!['admin', 'staff', 'client', 'vendor'].includes(actor.role)) {
      throw new EsignError(403, 'Signature documents require a workspace account.');
    }

    const envelopeId = (new URL(request.url).searchParams.get('envelope_id') ?? '').trim();
    if (!envelopeId) {
      throw new EsignError(400, 'Missing envelope_id parameter.');
    }

    const envelope = getEnvelope(envelopeId, actor.tenantId);
    const isInternal = actor.role === 'admin' || actor.role === 'staff';
    if (!isInternal && envelope.actorId !== actor.id && envelope.signerEmail !== actor.email.toLowerCase()) {
      throw new EsignError(404, 'Signature envelope not found.');
    }

    const pdf = getSealedPdf(envelope.id, actor.tenantId);
    const safeId = envelope.id.replace(/[^A-Za-z0-9_-]/g, '') || 'envelope';
    return new Response(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="tayco-signed-${safeId}.pdf"`,
        'Content-Length': String(pdf.byteLength),
        ...PRIVATE_HEADERS,
      },
    });
  } catch (error) {
    const status = error instanceof AuthError || error instanceof EsignError ? error.status : 503;
    noteReviewAuditFailure(error, status);
    if (error instanceof AuthError || error instanceof EsignError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status, headers: PRIVATE_HEADERS });
    }
    return NextResponse.json({ success: false, error: 'Unable to retrieve signed PDF.' }, { status: 503, headers: PRIVATE_HEADERS });
  }
}

export const GET = withGuestRequestAudit('document', handleGET);
