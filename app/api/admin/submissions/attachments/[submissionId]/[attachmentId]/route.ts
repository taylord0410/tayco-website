import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireActor } from '@/lib/auth';
import { ErpError, getWebsiteSubmissionById } from '@/lib/erp';
import {
  readEncryptedInboxAttachment,
  safeMimeForFilename,
  sanitizeAttachmentFilename,
} from '@/lib/mail-attachments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAFE_DOWNLOAD_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
};

function buildContentDisposition(filename: string): string {
  const safeAscii = sanitizeAttachmentFilename(filename).replace(/["\\;\r\n]/g, '_');
  const encoded = encodeURIComponent(safeAscii);
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ submissionId: string; attachmentId: string }> },
) {
  try {
    const actor = await requireActor(request);
    if (actor.role !== 'admin') {
      throw new ErpError(403, 'Only an administrator can download inbound email attachments.');
    }

    const { submissionId, attachmentId } = await context.params;
    const cleanSubmissionId = (submissionId || '').trim();
    const cleanAttachmentId = (attachmentId || '').trim();
    if (!cleanSubmissionId || !cleanAttachmentId) {
      throw new ErpError(400, 'Submission and attachment identifiers are required.');
    }

    const submission = getWebsiteSubmissionById(actor, cleanSubmissionId);
    if (!submission) {
      throw new ErpError(404, 'Submission not found.');
    }

    let attachment = (submission.attachments || []).find((entry) => entry.id === cleanAttachmentId);
    let owningQuarantined = Boolean(submission.threatAssessment?.blockDownload);

    if (!attachment) {
      for (const reply of submission.replies || []) {
        const match = (reply.attachments || []).find((entry) => entry.id === cleanAttachmentId);
        if (match) {
          attachment = match;
          owningQuarantined = reply.securityScan?.verdict === 'quarantined';
          break;
        }
      }
    }

    if (!attachment) {
      throw new ErpError(404, 'Attachment not found.');
    }

    if (
      owningQuarantined ||
      attachment.quarantined ||
      attachment.downloadable === false ||
      attachment.securityScan?.verdict === 'quarantined'
    ) {
      throw new ErpError(403, 'Attachment download is blocked by security quarantine policy.');
    }

    const payload = readEncryptedInboxAttachment(cleanSubmissionId, cleanAttachmentId);
    if (!payload) {
      throw new ErpError(404, 'Encrypted attachment payload is unavailable.');
    }

    const filename = sanitizeAttachmentFilename(attachment.filename);
    const contentType = safeMimeForFilename(filename, attachment.contentType);

    return new NextResponse(new Uint8Array(payload), {
      status: 200,
      headers: {
        ...SAFE_DOWNLOAD_HEADERS,
        'Content-Type': contentType,
        'Content-Length': String(payload.length),
        'Content-Disposition': buildContentDisposition(filename),
      },
    });
  } catch (error) {
    if (error instanceof AuthError || error instanceof ErpError) {
      return NextResponse.json(
        { ok: false, success: false, error: error.message },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, success: false, error: 'Unable to retrieve attachment.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
