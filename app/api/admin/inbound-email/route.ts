import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ErpError, ingestInboundWebsiteEmail } from '@/lib/erp';
import {
  safeMimeForFilename,
  sanitizeAttachmentFilename,
  saveEncryptedInboxAttachment,
  type StoredEmailAttachmentMeta,
} from '@/lib/mail-attachments';
import { notifyAdminInboundEmail } from '@/lib/notifications';
import {
  mergeThreatAssessments,
  scanTextThreat,
  scanUploadedFileThreat,
  summarizeThreatScan,
  type ThreatAssessment,
} from '@/lib/threat-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_INBOUND_BYTES = 15 * 1024 * 1024;
const MAX_ATTACHMENT_BINARY_BYTES = 10 * 1024 * 1024;
const MAX_ATTACHMENTS = 10;
const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

type InboundAdminNotifyMode = 'off' | 'quarantine' | 'all';

function resolveInboundAdminNotifyMode(): InboundAdminNotifyMode {
  const raw = (process.env.TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY || '').trim().toLowerCase();
  if (raw === 'all' || raw === '1' || raw === 'true') return 'all';
  if (raw === 'quarantine') return 'quarantine';
  // Default off: inbound emails already land directly in their own Stalwart mailboxes;
  // sending duplicate "classified inbound email" wrapper alerts floods founders' Gmail.
  return 'off';
}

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
    const ccRaw = body.cc;
    const cc = Array.isArray(ccRaw)
      ? ccRaw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).join(', ') || undefined
      : typeof ccRaw === 'string'
        ? ccRaw.trim() || undefined
        : undefined;
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '(No subject)';
    const text = typeof body.text === 'string' ? body.text : undefined;
    const html = typeof body.html === 'string' ? body.html : undefined;
    const messageId =
      typeof body.messageId === 'string'
        ? body.messageId.trim()
        : typeof body.message_id === 'string'
          ? body.message_id.trim()
          : undefined;
    const inReplyTo =
      typeof body.inReplyTo === 'string'
        ? body.inReplyTo.trim()
        : typeof body.in_reply_to === 'string'
          ? body.in_reply_to.trim()
          : undefined;
    const references = typeof body.references === 'string' ? body.references.trim() : undefined;
    const brandId =
      typeof body.brandId === 'string'
        ? body.brandId.trim().toLowerCase()
        : typeof body.brand_id === 'string'
          ? body.brand_id.trim().toLowerCase()
          : undefined;
    const receivedAt = typeof body.receivedAt === 'string' ? body.receivedAt.trim() : undefined;
    const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];

    if (!from) throw new ErpError(422, 'Sender "from" address is required.');
    if (!to) throw new ErpError(422, 'Recipient "to" mailbox is required.');
    if (!text?.trim() && !html?.trim()) {
      throw new ErpError(422, 'Inbound email must include "text" or "html" content.');
    }

    const attachmentNames: string[] = [];
    const scannedAttachments: StoredEmailAttachmentMeta[] = [];
    const cleanBuffers: Array<{ attId: string; buffer: Buffer }> = [];
    const threatAssessments: ThreatAssessment[] = [];

    for (const rawAtt of rawAttachments.slice(0, MAX_ATTACHMENTS)) {
      if (!rawAtt || typeof rawAtt !== 'object') continue;
      const att = rawAtt as Record<string, unknown>;
      const rawFilename = typeof att.filename === 'string' ? att.filename.trim() : '';
      if (!rawFilename) continue;
      attachmentNames.push(rawFilename);
      const safeFilename = sanitizeAttachmentFilename(rawFilename);
      const declaredContentType = typeof att.contentType === 'string' ? att.contentType.trim() : undefined;
      const normalizedContentType = safeMimeForFilename(safeFilename, declaredContentType);
      const contentBase64 = typeof att.contentBase64 === 'string' ? att.contentBase64.trim() : '';

      if (contentBase64) {
        const estimatedBytes = Math.ceil((contentBase64.length * 3) / 4);
        if (estimatedBytes <= MAX_ATTACHMENT_BINARY_BYTES + 1024) {
          const decoded = Buffer.from(contentBase64, 'base64');
          if (decoded.length <= MAX_ATTACHMENT_BINARY_BYTES) {
            const fileScan = scanUploadedFileThreat(decoded, rawFilename, declaredContentType);
            threatAssessments.push(fileScan);
            const attId = randomUUID();
            const isQuarantinedAtt = fileScan.verdict === 'quarantined';
            const sha256 = createHash('sha256').update(decoded).digest('hex');
            if (!isQuarantinedAtt) {
              cleanBuffers.push({ attId, buffer: decoded });
            }
            scannedAttachments.push({
              id: attId,
              filename: safeFilename,
              contentType: normalizedContentType,
              sizeBytes: decoded.length,
              sha256,
              downloadable: !isQuarantinedAtt,
              quarantined: isQuarantinedAtt,
              securityScan: summarizeThreatScan(fileScan),
            });
            continue;
          }
        }
        const oversizedScan = scanUploadedFileThreat(Buffer.alloc(0), rawFilename, declaredContentType);
        threatAssessments.push(oversizedScan);
        scannedAttachments.push({
          filename: safeFilename,
          contentType: normalizedContentType,
          sizeBytes: estimatedBytes,
          downloadable: false,
          quarantined: oversizedScan.verdict === 'quarantined',
          securityScan: summarizeThreatScan(oversizedScan),
        });
      } else {
        const metadataScan = scanUploadedFileThreat(Buffer.alloc(0), rawFilename, declaredContentType);
        if (metadataScan.findings.length > 0) {
          threatAssessments.push(metadataScan);
        }
        scannedAttachments.push({
          filename: safeFilename,
          contentType: normalizedContentType,
          downloadable: false,
          quarantined: metadataScan.verdict === 'quarantined',
          securityScan: metadataScan.findings.length > 0 ? summarizeThreatScan(metadataScan) : undefined,
        });
      }
    }

    const textScan = scanTextThreat({
      subject,
      text,
      html,
      senderEmail: from,
      senderName: fromName,
      attachmentNames,
    });
    threatAssessments.unshift(textScan);
    const combinedAssessment =
      threatAssessments.length > 1 ? mergeThreatAssessments(threatAssessments) : textScan;

    const candidateSubmissionId = randomUUID();
    const ingested = ingestInboundWebsiteEmail({
      id: candidateSubmissionId,
      from,
      fromName,
      to,
      cc,
      subject,
      text,
      html,
      messageId,
      inReplyTo,
      references,
      brandId,
      receivedAt,
      attachments: scannedAttachments.length > 0 ? scannedAttachments : undefined,
      securityScan: combinedAssessment,
    });

    if (
      !ingested.deduplicated &&
      ingested.id === candidateSubmissionId &&
      ingested.threatAssessment.verdict !== 'quarantined' &&
      cleanBuffers.length > 0
    ) {
      for (const entry of cleanBuffers) {
        saveEncryptedInboxAttachment(ingested.id, entry.attId, entry.buffer);
      }
    }

    const isQuarantined = ingested.threatAssessment.verdict === 'quarantined';
    if (isQuarantined) {
      console.warn('TAYCO inbound email quarantined by security scanner', {
        submissionId: ingested.id,
        riskScore: ingested.threatAssessment.riskScore,
        codes: ingested.threatAssessment.findings.map((f) => f.code),
      });
    }

    let adminNotified = false;
    const notifyMode = resolveInboundAdminNotifyMode();
    const shouldNotifyAdmin =
      !ingested.deduplicated &&
      ((notifyMode === 'all' &&
        (isQuarantined ||
          (ingested.classification.category !== 'outreach_spam' &&
            ingested.classification.category !== 'internal_test'))) ||
        (notifyMode === 'quarantine' && isQuarantined));
    if (shouldNotifyAdmin) {
      const notifyTarget = isQuarantined
        ? {
            ...ingested,
            companyOrType: `[SECURITY QUARANTINE] ${ingested.companyOrType || '(No subject)'}`,
            classification: {
              ...ingested.classification,
              category:
                ingested.classification.category === 'outreach_spam' ||
                ingested.classification.category === 'internal_test'
                  ? ('client_lead' as const)
                  : ingested.classification.category,
              label: `[SECURITY QUARANTINE] ${ingested.classification.label}`,
              priority: 'high' as const,
            },
          }
        : ingested;
      const notifyRes = await notifyAdminInboundEmail(notifyTarget);
      adminNotified = notifyRes.notified;
    }

    return NextResponse.json(
      {
        ok: true,
        success: true,
        deduplicated: ingested.deduplicated,
        id: ingested.id,
        brandId: ingested.brandId,
        recipientMailbox: ingested.recipientMailbox,
        classification: ingested.classification,
        threatAssessment: ingested.threatAssessment,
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
