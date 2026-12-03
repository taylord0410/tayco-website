import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireActor, assertSameOrigin, type Actor } from '@/lib/auth';
import {
  ErpError,
  archiveSpamWebsiteSubmissions,
  bulkUpdateWebsiteSubmissions,
  computeWebsiteSubmissionBrandCounts,
  computeWebsiteSubmissionCategoryCounts,
  getWebsiteSubmissionById,
  listWebsiteSubmissions,
  overrideWebsiteSubmissionCategory,
  recordOutboundEmailThread,
  recordWebsiteSubmissionReply,
  toggleWebsiteSubmissionStar,
  updateWebsiteSubmissionStatus,
} from '@/lib/erp';
import { isValidSubmissionCategory, type SubmissionCategory } from '@/lib/inbox-classifier';
import {
  MAX_OUTBOUND_ATTACHMENTS,
  MAX_TOTAL_OUTBOUND_ATTACHMENT_BYTES,
  MailAttachmentError,
  type StoredEmailAttachmentMeta,
  validateAndScanOutboundAttachment,
} from '@/lib/mail-attachments';
import {
  getMailChannelById,
  getPublicMailChannels,
  isEmailAllowedForChannel,
  resolvePreferredReplyFromEmail,
  resolveSenderProfile,
  sanitizeSenderDisplayName,
} from '@/lib/mail-channels';
import { enforceAdminMailRateLimit } from '@/lib/mail-rate-limit';
import { sendAdminComposeEmail, sendAdminSubmissionReply } from '@/lib/notifications';
import type { Rfc5322Attachment } from '@/lib/stalwart-mailer';
import { scanTextThreat } from '@/lib/threat-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRIVATE_NO_STORE = { 'Cache-Control': 'private, no-store' };
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const CONTROL_CHAR_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;
const HEADER_BREAK_RE = /[\r\n]/;
const BIDI_OVERRIDE_RE = /[\u202A-\u202E\u2066-\u2069]/;
const MAX_JSON_BYTES = 512 * 1024;
const MAX_MULTIPART_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_RECIPIENTS = 20;

interface ParsedSubmissionPayload {
  body: Record<string, unknown>;
  files: Array<{ filename: string; contentType?: string; buffer: Buffer }>;
}

function extractAddressToken(raw: string): string {
  const trimmed = raw.trim();
  const angleMatch = trimmed.match(/<([^<>]+)>/);
  return (angleMatch ? angleMatch[1] : trimmed).trim().toLowerCase();
}

function parseEmailList(raw: unknown, fieldLabel: string): string[] {
  const items: string[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === 'string' && entry.trim()) {
        items.push(...entry.split(/[,\n;]+/));
      }
    }
  } else if (typeof raw === 'string' && raw.trim()) {
    items.push(...raw.split(/[,\n;]+/));
  }

  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const part of items) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const email = extractAddressToken(trimmed);
    if (!EMAIL_RE.test(email) || HEADER_BREAK_RE.test(email) || CONTROL_CHAR_RE.test(email)) {
      throw new ErpError(422, `Invalid ${fieldLabel} email address: "${trimmed.slice(0, 64)}".`);
    }
    if (!seen.has(email)) {
      seen.add(email);
      resolved.push(email);
    }
  }
  return resolved;
}

function assertSafeOutboundEmailContent(input: {
  subject: string;
  bodyText: string;
  fromEmail: string;
  fromName?: string;
}): void {
  if (HEADER_BREAK_RE.test(input.subject) || CONTROL_CHAR_RE.test(input.subject) || BIDI_OVERRIDE_RE.test(input.subject)) {
    throw new ErpError(422, 'Subject contains invalid control or bidirectional override characters.');
  }
  if (input.fromName && (HEADER_BREAK_RE.test(input.fromName) || CONTROL_CHAR_RE.test(input.fromName) || BIDI_OVERRIDE_RE.test(input.fromName))) {
    throw new ErpError(422, 'Sender display name contains invalid control characters.');
  }
  if (CONTROL_CHAR_RE.test(input.bodyText) || BIDI_OVERRIDE_RE.test(input.bodyText)) {
    throw new ErpError(422, 'Message body contains forbidden control or bidirectional override characters.');
  }
  const scan = scanTextThreat({
    subject: input.subject,
    text: input.bodyText,
    senderEmail: input.fromEmail,
    senderName: input.fromName,
  });
  if (scan.verdict === 'quarantined') {
    throw new ErpError(
      422,
      'Outbound email blocked by security policy: dangerous script, executable reference, or phishing pattern detected.',
    );
  }
}

function validateOutboundFiles(
  rawFiles: Array<{ filename: string; contentType?: string; buffer: Buffer }>,
): { attachments: Rfc5322Attachment[]; meta: StoredEmailAttachmentMeta[] } {
  if (rawFiles.length > MAX_OUTBOUND_ATTACHMENTS) {
    throw new MailAttachmentError(422, `Maximum ${MAX_OUTBOUND_ATTACHMENTS} attachments allowed per email.`);
  }
  const attachments: Rfc5322Attachment[] = [];
  const meta: StoredEmailAttachmentMeta[] = [];
  let totalBytes = 0;

  for (const file of rawFiles) {
    const validated = validateAndScanOutboundAttachment(file);
    totalBytes += validated.sizeBytes;
    if (totalBytes > MAX_TOTAL_OUTBOUND_ATTACHMENT_BYTES) {
      throw new MailAttachmentError(
        422,
        `Total outbound attachment size exceeds ${Math.round(MAX_TOTAL_OUTBOUND_ATTACHMENT_BYTES / (1024 * 1024))} MB.`,
      );
    }
    const sha256 = createHash('sha256').update(validated.buffer).digest('hex');
    attachments.push({
      filename: validated.filename,
      contentType: validated.contentType,
      content: validated.buffer,
    });
    meta.push({
      filename: validated.filename,
      contentType: validated.contentType,
      sizeBytes: validated.sizeBytes,
      sha256,
      downloadable: false,
      quarantined: false,
    });
  }

  return { attachments, meta };
}

async function readBoundedTextBody(request: Request, maxBytes: number): Promise<string> {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > maxBytes) {
    throw new ErpError(413, 'Request payload is too large.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ErpError(400, 'Request body is required.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      throw new ErpError(413, 'Request payload is too large.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

async function parseAdminSubmissionRequest(request: Request): Promise<ParsedSubmissionPayload> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    const declared = Number(request.headers.get('content-length') || 0);
    if (declared > MAX_MULTIPART_BYTES) {
      throw new ErpError(413, 'Multipart upload exceeds the 16 MB request limit.');
    }
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ErpError(400, 'Malformed multipart form payload.');
    }

    const body: Record<string, unknown> = {};
    const files: Array<{ filename: string; contentType?: string; buffer: Buffer }> = [];
    const collectedIds: string[] = [];
    let totalMultipartBytes = 0;

    for (const [key, value] of formData.entries()) {
      if (typeof value === 'string') {
        totalMultipartBytes += Buffer.byteLength(value, 'utf8');
        if (totalMultipartBytes > MAX_MULTIPART_BYTES) {
          throw new ErpError(413, 'Multipart upload exceeds the 16 MB request limit.');
        }
        if (key === 'ids') {
          const trimmed = value.trim();
          if (trimmed.startsWith('[')) {
            try {
              const parsed = JSON.parse(trimmed);
              if (Array.isArray(parsed)) {
                collectedIds.push(...parsed.filter((v): v is string => typeof v === 'string'));
                continue;
              }
            } catch {
              // treat as scalar ID if not valid JSON
            }
          }
          if (trimmed) collectedIds.push(trimmed);
        } else if (key === 'confirmCrossBrand' || key === 'starred') {
          body[key] = value === 'true' || value === '1';
        } else {
          body[key] = value;
        }
      } else if (value && typeof value === 'object' && 'arrayBuffer' in value) {
        const fileObj = value as File;
        const filename = (fileObj.name || '').trim();
        if (!filename && fileObj.size === 0) continue;
        totalMultipartBytes += Number(fileObj.size || 0);
        if (totalMultipartBytes > MAX_MULTIPART_BYTES) {
          throw new ErpError(413, 'Multipart upload exceeds the 16 MB request limit.');
        }
        const buf = Buffer.from(await fileObj.arrayBuffer());
        if (buf.length !== Number(fileObj.size || 0)) {
          totalMultipartBytes = totalMultipartBytes - Number(fileObj.size || 0) + buf.length;
          if (totalMultipartBytes > MAX_MULTIPART_BYTES) {
            throw new ErpError(413, 'Multipart upload exceeds the 16 MB request limit.');
          }
        }
        files.push({
          filename: filename || 'attachment.bin',
          contentType: fileObj.type || undefined,
          buffer: buf,
        });
      }
    }

    if (collectedIds.length > 0) {
      body.ids = collectedIds;
    }
    return { body, files };
  }

  if (!contentType.includes('application/json')) {
    throw new ErpError(415, 'Send submission payload as application/json or multipart/form-data.');
  }

  const rawText = await readBoundedTextBody(request, MAX_JSON_BYTES);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ErpError(400, 'Request body must be valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ErpError(400, 'Request JSON must be an object.');
  }
  const body = parsed as Record<string, unknown>;
  const files: Array<{ filename: string; contentType?: string; buffer: Buffer }> = [];

  if (Array.isArray(body.attachments)) {
    for (const entry of body.attachments.slice(0, MAX_OUTBOUND_ATTACHMENTS + 2)) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const filename = typeof item.filename === 'string' ? item.filename.trim() : '';
      const contentBase64 = typeof item.contentBase64 === 'string' ? item.contentBase64.trim() : '';
      if (!filename || !contentBase64) continue;
      files.push({
        filename,
        contentType: typeof item.contentType === 'string' ? item.contentType.trim() : undefined,
        buffer: Buffer.from(contentBase64, 'base64'),
      });
    }
  }

  return { body, files };
}

function buildInboxMeta(
  allSubmissions: ReturnType<typeof listWebsiteSubmissions>,
  filteredSubmissions = allSubmissions,
) {
  const mailChannels = getPublicMailChannels();
  return {
    websiteSubmissions: filteredSubmissions,
    categoryCounts: computeWebsiteSubmissionCategoryCounts(filteredSubmissions),
    brandCounts: computeWebsiteSubmissionBrandCounts(allSubmissions, mailChannels),
    mailChannels,
  };
}

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof ErpError || error instanceof MailAttachmentError) {
    return NextResponse.json(
      { ok: false, success: false, error: error.message },
      { status: error.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  console.error('TAYCO admin submissions operation failed', {
    type: error instanceof Error ? error.name : 'unknown',
  });
  return NextResponse.json(
    { ok: false, success: false, error: 'Unable to complete this request.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}

async function handleStatusOrClassificationMutation(actor: Actor, body: Record<string, unknown>) {
  const action = String(body.action || '');
  const brandId = typeof body.brandId === 'string' && body.brandId.trim() ? body.brandId.trim().toLowerCase() : undefined;

  if (['mark_read', 'mark_unread', 'archive', 'restore', 'mark_all_read'].includes(action)) {
    const submissions = updateWebsiteSubmissionStatus(actor, {
      action: action as 'mark_read' | 'mark_unread' | 'archive' | 'restore' | 'mark_all_read',
      id: typeof body.id === 'string' ? body.id : undefined,
      brandId,
    });
    return NextResponse.json(
      {
        ok: true,
        success: true,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  if (action === 'toggle_star') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) throw new ErpError(422, 'Submission reference is required.');
    const existing = getWebsiteSubmissionById(actor, id);
    if (!existing) throw new ErpError(404, 'Submission not found.');
    const starred =
      typeof body.starred === 'boolean' ? body.starred : !existing.isStarred;
    const submissions = toggleWebsiteSubmissionStar(actor, id, starred);
    const item = submissions.find((entry) => entry.id === id) ?? null;
    return NextResponse.json(
      {
        ok: true,
        success: true,
        item,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  if (action === 'bulk_action') {
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 100)
      : [];
    const op = String(body.bulkAction ?? body.operation ?? '').trim();
    if (ids.length === 0) throw new ErpError(422, 'At least one submission ID is required.');
    if (!['mark_read', 'mark_unread', 'archive', 'restore', 'star', 'unstar'].includes(op)) {
      throw new ErpError(422, 'Invalid bulk inbox operation.');
    }
    const submissions = bulkUpdateWebsiteSubmissions(actor, {
      ids,
      action: op as 'mark_read' | 'mark_unread' | 'archive' | 'restore' | 'star' | 'unstar',
    });
    return NextResponse.json(
      {
        ok: true,
        success: true,
        updatedCount: ids.length,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  if (action === 'reclassify') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) throw new ErpError(422, 'Submission reference is required.');
    const rawCat = body.category;
    let category: SubmissionCategory | null = null;
    if (rawCat !== null && rawCat !== undefined && rawCat !== '' && rawCat !== 'auto') {
      if (!isValidSubmissionCategory(rawCat)) {
        throw new ErpError(422, 'Invalid submission category.');
      }
      category = rawCat;
    }
    const item = overrideWebsiteSubmissionCategory(actor, id, category);
    const submissions = listWebsiteSubmissions(actor);
    return NextResponse.json(
      {
        ok: true,
        success: true,
        item,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  if (action === 'archive_spam') {
    const result = archiveSpamWebsiteSubmissions(actor, { brandId });
    const submissions = listWebsiteSubmissions(actor);
    return NextResponse.json(
      {
        ok: true,
        success: true,
        archivedCount: result.archivedCount,
        archivedIds: result.archivedIds,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  throw new ErpError(422, 'Invalid submission action.');
}

const MUTATION_ACTIONS = new Set([
  'mark_read',
  'mark_unread',
  'archive',
  'restore',
  'mark_all_read',
  'reclassify',
  'archive_spam',
  'toggle_star',
  'bulk_action',
]);

export async function GET(request: NextRequest) {
  try {
    const actor = await requireActor(request);
    if (actor.role !== 'admin') {
      throw new ErpError(403, 'Only an administrator can view website form submissions.');
    }
    const submissions = listWebsiteSubmissions(actor);
    const brandParam =
      (request.nextUrl?.searchParams ?? new URL(request.url).searchParams)
        .get('brand')
        ?.trim()
        .toLowerCase() || '';
    const filtered =
      brandParam && brandParam !== 'all'
        ? submissions.filter((item) => item.brandId === brandParam)
        : submissions;
    return NextResponse.json(
      {
        ok: true,
        success: true,
        ...buildInboxMeta(submissions, filtered),
      },
      { headers: PRIVATE_NO_STORE },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const actor = await requireActor(request);
    assertSameOrigin(request);
    if (actor.role !== 'admin') {
      throw new ErpError(403, 'Only an administrator can manage website form submissions.');
    }
    const { body } = await parseAdminSubmissionRequest(request);
    return await handleStatusOrClassificationMutation(actor, body);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireActor(request);
    assertSameOrigin(request);
    if (actor.role !== 'admin') {
      throw new ErpError(403, 'Only an administrator can manage website form submissions.');
    }
    const { body, files } = await parseAdminSubmissionRequest(request);

    if (typeof body.action === 'string' && MUTATION_ACTIONS.has(body.action)) {
      return await handleStatusOrClassificationMutation(actor, body);
    }

    const mode =
      typeof body.mode === 'string' && body.mode.trim()
        ? body.mode.trim().toLowerCase()
        : body.action === 'compose'
          ? 'compose'
          : 'reply';

    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const messageBody = typeof body.body === 'string' ? body.body.trim() : '';
    const replyTo = typeof body.replyTo === 'string' && body.replyTo.trim() ? body.replyTo.trim().toLowerCase() : undefined;
    const requestedChannelId = (
      typeof body.fromChannelId === 'string'
        ? body.fromChannelId
        : typeof body.brandId === 'string'
          ? body.brandId
          : ''
    )
      .trim()
      .toLowerCase();
    const requestedFromEmail = typeof body.fromEmail === 'string' ? body.fromEmail.trim().toLowerCase() : '';
    const requestedFromName = typeof body.fromName === 'string' ? body.fromName.trim() : undefined;
    const ccEmails = parseEmailList(body.cc ?? body.ccEmails, 'Cc');
    const bccEmails = parseEmailList(body.bcc ?? body.bccEmails, 'Bcc');

    if (!subject || subject.length > 300) {
      throw new ErpError(422, 'Subject must be between 1 and 300 characters.');
    }
    if (!messageBody || messageBody.length > 25_000) {
      throw new ErpError(422, 'Email message body must be between 1 and 25,000 characters.');
    }
    if (replyTo && !EMAIL_RE.test(replyTo)) {
      throw new ErpError(422, 'Invalid Reply-To email address.');
    }

    // Compose brand-new outbound email (not attached to an existing inbound thread)
    if (mode === 'compose') {
      const targetChannelId = requestedChannelId || 'tayco';
      const channel = getMailChannelById(targetChannelId);
      if (!channel) {
        throw new ErpError(422, `Unknown mail channel "${targetChannelId}".`);
      }

      const toEmails = parseEmailList(body.to ?? body.toEmails, 'To');
      if (toEmails.length === 0) {
        throw new ErpError(422, 'At least one valid recipient email in "To" is required.');
      }
      if (toEmails.length + ccEmails.length + bccEmails.length > MAX_TOTAL_RECIPIENTS) {
        throw new ErpError(422, `Too many recipients (maximum ${MAX_TOTAL_RECIPIENTS} total).`);
      }

      const resolvedFromEmail = requestedFromEmail || channel.fromEmail;
      if (!EMAIL_RE.test(resolvedFromEmail) || !isEmailAllowedForChannel(channel, resolvedFromEmail)) {
        throw new ErpError(
          422,
          `Sender address "${resolvedFromEmail}" is not allowed for ${channel.displayName} (${channel.allowedDomains.join(', ')}).`,
        );
      }

      const resolvedReplyTo = replyTo || resolvedFromEmail;
      if (!isEmailAllowedForChannel(channel, resolvedReplyTo)) {
        throw new ErpError(
          422,
          `Reply-To address "${resolvedReplyTo}" is not allowed for ${channel.displayName}.`,
        );
      }

      const profile = resolveSenderProfile(channel, resolvedFromEmail);
      const resolvedFromName = sanitizeSenderDisplayName(
        requestedFromName,
        profile?.defaultDisplayName || channel.defaultFromName,
      );

      assertSafeOutboundEmailContent({
        subject,
        bodyText: messageBody,
        fromEmail: resolvedFromEmail,
        fromName: resolvedFromName,
      });

      const { attachments, meta } = validateOutboundFiles(files);
      enforceAdminMailRateLimit(actor.id);

      const sendRes = await sendAdminComposeEmail({
        brandId: channel.id,
        fromEmail: resolvedFromEmail,
        fromName: resolvedFromName,
        replyTo: resolvedReplyTo,
        toEmails,
        ccEmails,
        bccEmails,
        subject,
        bodyText: messageBody,
        attachments: attachments.length > 0 ? attachments : undefined,
      });

      if (!sendRes.ok) {
        return NextResponse.json(
          {
            ok: false,
            success: false,
            error: sendRes.error || `Unable to send email via ${channel.displayName} Mail.`,
          },
          { status: 502, headers: PRIVATE_NO_STORE },
        );
      }

      const createdItem = recordOutboundEmailThread(actor, {
        brandId: channel.id,
        fromEmail: sendRes.fromEmail,
        fromName: sendRes.fromName,
        replyTo: sendRes.replyTo,
        toEmails: sendRes.toEmails,
        ccEmails: sendRes.ccEmails,
        bccEmails: sendRes.bccEmails,
        subject,
        bodyText: messageBody,
        providerId: sendRes.providerId ?? null,
        attachments: meta.length > 0 ? meta : undefined,
      });
      const submissions = listWebsiteSubmissions(actor);

      return NextResponse.json(
        {
          ok: true,
          success: true,
          item: createdItem,
          reply: createdItem.replies[0] ?? null,
          ...buildInboxMeta(submissions),
        },
        { status: 201, headers: PRIVATE_NO_STORE },
      );
    }

    // Reply / Reply All / Forward on an existing submission/thread
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const confirmCrossBrand = body.confirmCrossBrand === true;
    if (!id) throw new ErpError(422, 'Submission reference is required.');

    const submission = getWebsiteSubmissionById(actor, id);
    if (!submission) {
      throw new ErpError(404, 'Submission not found.');
    }

    const explicitTo = parseEmailList(body.to ?? body.toEmails, 'To');
    let toEmails: string[];
    if (mode === 'forward') {
      if (explicitTo.length === 0) {
        throw new ErpError(422, 'At least one forward recipient email in "To" is required.');
      }
      toEmails = explicitTo;
    } else if (explicitTo.length > 0) {
      toEmails = explicitTo;
    } else {
      if (!submission.senderEmail || !EMAIL_RE.test(submission.senderEmail.trim())) {
        throw new ErpError(422, 'This submission does not have a valid recipient email address.');
      }
      toEmails = [submission.senderEmail.trim().toLowerCase()];
    }

    if (toEmails.length + ccEmails.length + bccEmails.length > MAX_TOTAL_RECIPIENTS) {
      throw new ErpError(422, `Too many recipients (maximum ${MAX_TOTAL_RECIPIENTS} total).`);
    }

    const targetChannelId = requestedChannelId || submission.brandId || 'tayco';
    const channel = getMailChannelById(targetChannelId);
    if (!channel) {
      throw new ErpError(422, `Unknown mail channel "${targetChannelId}".`);
    }

    if (channel.id !== submission.brandId && !confirmCrossBrand) {
      throw new ErpError(
        409,
        `Identity lock: this message arrived via ${submission.brandId.toUpperCase()} (${submission.recipientMailbox || submission.brandId}), not ${channel.displayName}. Explicitly confirm cross-brand override before sending from another domain.`,
      );
    }

    const resolvedFromEmail =
      requestedFromEmail ||
      resolvePreferredReplyFromEmail(
        channel,
        channel.id === submission.brandId ? submission.recipientMailbox : undefined,
      );

    if (!EMAIL_RE.test(resolvedFromEmail) || !isEmailAllowedForChannel(channel, resolvedFromEmail)) {
      throw new ErpError(
        422,
        `Sender address "${resolvedFromEmail}" is not allowed for ${channel.displayName} (${channel.allowedDomains.join(', ')}).`,
      );
    }

    const resolvedReplyTo = replyTo || resolvedFromEmail;
    if (!isEmailAllowedForChannel(channel, resolvedReplyTo)) {
      throw new ErpError(
        422,
        `Reply-To address "${resolvedReplyTo}" is not allowed for ${channel.displayName}.`,
      );
    }

    const profile = resolveSenderProfile(channel, resolvedFromEmail);
    const resolvedFromName = sanitizeSenderDisplayName(
      requestedFromName,
      profile?.defaultDisplayName || channel.defaultFromName,
    );

    assertSafeOutboundEmailContent({
      subject,
      bodyText: messageBody,
      fromEmail: resolvedFromEmail,
      fromName: resolvedFromName,
    });

    const { attachments, meta } = validateOutboundFiles(files);
    enforceAdminMailRateLimit(actor.id);

    const primaryTo = toEmails[0];
    const extraToAsCc = toEmails.slice(1);
    const combinedCc = Array.from(new Set([...extraToAsCc, ...ccEmails]));

    // Build Gmail/Outlook-compatible RFC 5322 threading headers referencing the latest message in the thread.
    const formatAngleId = (raw?: string | null): string | null => {
      const clean = (raw || '').trim().replace(/[\r\n]+/g, '');
      if (!clean || !clean.includes('@')) return null;
      return clean.startsWith('<') && clean.endsWith('>') ? clean : `<${clean.replace(/^<+|>+$/g, '')}>`;
    };
    let latestThreadMessageId: string | null = null;
    const orderedRefs: string[] = [];
    const seenRefs = new Set<string>();
    const pushRef = (raw?: string | null) => {
      const formatted = formatAngleId(raw);
      if (!formatted) return;
      const key = formatted.toLowerCase();
      if (!seenRefs.has(key)) {
        seenRefs.add(key);
        orderedRefs.push(formatted);
      }
    };
    if (typeof submission.payload?.references === 'string') {
      for (const token of submission.payload.references.split(/\s+/)) {
        pushRef(token);
      }
    }
    pushRef(submission.messageId);
    for (const existingReply of submission.replies || []) {
      pushRef(existingReply.providerId);
    }
    for (let i = (submission.replies || []).length - 1; i >= 0; i -= 1) {
      const candidate = formatAngleId(submission.replies[i].providerId);
      if (candidate) {
        latestThreadMessageId = candidate;
        break;
      }
    }
    if (!latestThreadMessageId) {
      latestThreadMessageId = formatAngleId(submission.messageId);
    }
    const baseRefs = orderedRefs
      .filter((ref) => !latestThreadMessageId || ref.toLowerCase() !== latestThreadMessageId.toLowerCase())
      .slice(-12);

    const sendRes = await sendAdminSubmissionReply({
      submissionId: submission.id,
      toEmail: primaryTo,
      toName: mode === 'forward' ? undefined : submission.senderName,
      cc: combinedCc.length > 0 ? combinedCc : undefined,
      bcc: bccEmails.length > 0 ? bccEmails : undefined,
      subject,
      bodyText: messageBody,
      brandId: channel.id,
      fromEmail: resolvedFromEmail,
      fromName: resolvedFromName,
      replyTo: resolvedReplyTo,
      inReplyTo: mode === 'forward' ? null : latestThreadMessageId,
      references: mode === 'forward' ? null : baseRefs.length > 0 ? baseRefs.join(' ') : null,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    if (!sendRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          error: sendRes.error || `Unable to send ${mode} email via ${channel.displayName} Mail.`,
        },
        { status: 502, headers: PRIVATE_NO_STORE },
      );
    }

    const reply = recordWebsiteSubmissionReply(actor, {
      submissionId: submission.id,
      fromEmail: sendRes.fromEmail,
      fromName: resolvedFromName,
      toEmail: toEmails.join(', '),
      cc: combinedCc.length > 0 ? combinedCc.join(', ') : null,
      bcc: bccEmails.length > 0 ? bccEmails.join(', ') : null,
      replyTo: sendRes.replyTo,
      subject,
      bodyText: messageBody,
      providerId: sendRes.providerId ?? null,
      brandId: channel.id,
      attachments: meta.length > 0 ? meta : undefined,
    });

    const item = getWebsiteSubmissionById(actor, submission.id);
    const submissions = listWebsiteSubmissions(actor);

    return NextResponse.json(
      {
        ok: true,
        success: true,
        reply,
        item,
        ...buildInboxMeta(submissions),
      },
      { status: 200, headers: PRIVATE_NO_STORE },
    );
  } catch (error) {
    return failure(error);
  }
}
