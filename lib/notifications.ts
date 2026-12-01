import { database, ErpError, type WebsiteSubmissionItem } from './erp';
import type { Actor } from './auth';
import { isStalwartConfigured, sendStalwartEmail, type Rfc5322Attachment } from './stalwart-mailer';
import { appendSentEmailToStalwart, isStalwartDirectoryConfigured } from './stalwart-directory';
import {
  classifyWebsiteSubmission,
  type ClassifySubmissionInput,
  type SubmissionClassification,
} from './inbox-classifier';
import {
  formatFromHeader,
  formatReferenceTag,
  getMailChannelById,
  hasSmtpAuthForAddress,
  isEmailAllowedForChannel,
  resolveMailChannelForMailbox,
  resolveSmtpConfigForChannel,
  sanitizeSenderDisplayName,
  type PublicMailChannel,
} from './mail-channels';

type Job = { id: string; tenant_id: string; kind: string; payload: string; attempts: number; created_at: string };

export function parseNotifyRecipients(raw?: string): string[] {
  const source = (raw ?? process.env.TAYCO_NOTIFY_EMAIL ?? '').trim();
  if (!source) return [];
  const unique = new Set<string>();
  for (const part of source.split(/[,;\s]+/)) {
    const cleaned = part.trim();
    if (cleaned && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(cleaned)) {
      unique.add(cleaned);
    }
  }
  return [...unique];
}

export function notificationConfiguration() {
  const recipients = parseNotifyRecipients();
  const to = recipients.length > 0;
  const stalwartConfigured = isStalwartConfigured() && to;
  const resendConfigured = Boolean(process.env.RESEND_API_KEY && to && process.env.TAYCO_EMAIL_FROM);
  const configured = stalwartConfigured || resendConfigured;
  return {
    state: configured ? 'configured' : 'not_configured',
    configured,
    recipients,
    transport: stalwartConfigured ? 'stalwart' : resendConfigured ? 'resend' : 'none',
    automaticWorker: 'submission_inline_plus_outbox',
  };
}

async function deliverViaResend(
  jobId: string,
  from: string,
  to: string[],
  message: { subject: string; text: string },
  key: string,
  transport: typeof fetch,
): Promise<string> {
  const result = await transport('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      'Idempotency-Key': jobId,
    },
    body: JSON.stringify({ from, to, ...message }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!result.ok) throw new Error('provider_rejected');
  const receipt = (await result.json()) as { id?: unknown };
  if (typeof receipt.id !== 'string' || !receipt.id || receipt.id.length > 256) {
    throw new Error('provider_receipt_missing');
  }
  return receipt.id;
}

export async function processNotifications(
  actor: Actor,
  transport: typeof fetch = fetch,
  control: { shouldStop?: () => boolean; sendStalwart?: typeof sendStalwartEmail } = {},
) {
  if (actor.role !== 'admin') throw new ErpError(403, 'Only administrators can deliver pending notifications.');
  if (actor.tenantId !== (process.env.TAYCO_NOTIFICATION_TENANT_ID || process.env.TAYCO_PUBLIC_TENANT_ID || 'tayco_llc')) {
    throw new ErpError(403, 'This delivery destination is not configured for your company.');
  }
  const key = process.env.RESEND_API_KEY;
  const recipients = parseNotifyRecipients(process.env.TAYCO_NOTIFY_EMAIL);
  const configuredFrom = process.env.TAYCO_EMAIL_FROM;
  const stalwartActive = isStalwartConfigured();
  const resendActive = Boolean(key && configuredFrom);
  if (recipients.length === 0 || (!stalwartActive && !resendActive)) {
    throw new ErpError(503, 'Notification delivery is not configured. Requests remain saved in the portal.');
  }

  const db = database();
  const now = new Date().toISOString();
  const lease = new Date(Date.now() + 300_000).toISOString();
  db.exec('CREATE TABLE IF NOT EXISTS notification_receipts(job_id TEXT PRIMARY KEY,provider_id TEXT NOT NULL,accepted_at TEXT NOT NULL)');
  db.prepare("UPDATE outbox SET status='pending' WHERE tenant_id=? AND status='processing' AND next_attempt_at<?").run(actor.tenantId, now);
  const jobs = db.prepare("SELECT id,tenant_id,kind,payload,attempts,created_at FROM outbox WHERE tenant_id=? AND status='pending' AND next_attempt_at<=? ORDER BY created_at LIMIT 10").all(actor.tenantId, now) as Job[];
  const sendStalwart = control.sendStalwart ?? sendStalwartEmail;
  let delivered = 0;
  let failed = 0;

  for (const job of jobs) {
    if (control.shouldStop?.()) break;
    // Bound retry age to the provider's idempotency retention window. Uncertain old deliveries require review.
    const age = Date.now() - Date.parse(job.created_at);
    if (!Number.isFinite(age) || age < 0 || age > 23 * 3600_000) {
      db.prepare("UPDATE outbox SET status='needs_attention',last_error='Delivery window invalid or elapsed; review provider receipt before retry.' WHERE id=? AND status='pending' AND attempts=?").run(job.id, job.attempts);
      failed++;
      continue;
    }
    const claimed = db.prepare("UPDATE outbox SET status='processing',next_attempt_at=?,attempts=attempts+1 WHERE id=? AND status='pending' AND attempts=?").run(lease, job.id, job.attempts);
    if (claimed.changes !== 1) continue;

    try {
      const { referenceId, expiresAt } = JSON.parse(job.payload) as { referenceId: string; expiresAt?: string };
      const row = db.prepare('SELECT kind,payload FROM records WHERE id=? AND tenant_id=?').get(referenceId, actor.tenantId) as { kind: string; payload: string } | undefined;
      if (!row) throw new Error('record_missing');
      const data = JSON.parse(row.payload) as Record<string, unknown>;
      const renewal = ['document_expiry', 'document_expiring', 'document_expired'].includes(job.kind);
      if (renewal && (row.kind !== 'document' || data.status !== 'approved' || data.deletedAt || data.expiresAt !== expiresAt)) {
        db.prepare("UPDATE outbox SET status='superseded',last_error=NULL WHERE id=? AND status='processing' AND attempts=? AND next_attempt_at=?").run(job.id, job.attempts + 1, lease);
        continue;
      }
      if (!renewal && job.kind !== 'website_request') throw new Error('unsupported_notification_kind');

      const webClassification = renewal
        ? null
        : classifyWebsiteSubmission({
            id: referenceId,
            formKind: typeof data.kind === 'string' ? data.kind : row.kind === 'vendor' ? 'vendor' : 'estimate',
            senderName: String(data.fullName || data.contactName || data.businessName || ''),
            senderEmail: typeof data.email === 'string' ? data.email : '',
            senderPhone: typeof data.phone === 'string' ? data.phone : '',
            companyOrType: String(data.businessName || data.company || data.projectType || data.propertyType || ''),
            location: String(data.projectLocation || data.citiesServed || data.stateServed || data.states || ''),
            summary: String(data.projectDetails || data.notes || data.workNeeded || data.trades || ''),
            payload: data,
          });

      const message = renewal
        ? {
            subject: 'TAYCO: document renewal needs review',
            text: 'A document renewal needs review in your TAYCO portal.\nReference: ' + referenceId + '\nExpiry: ' + expiresAt + '\nSign in to review the current status. No document is attached.',
          }
        : {
            subject:
              'TAYCO [' +
              (webClassification ? `${webClassification.label} · ${webClassification.priority.toUpperCase()}` : row.kind) +
              ']: new ' +
              row.kind +
              ' request (' +
              String(data.fullName || data.businessName || referenceId) +
              ')',
            text:
              'A new request is saved in your TAYCO Admin Console.\n' +
              'Reference: ' + referenceId + '\n' +
              (webClassification
                ? 'Classification: ' +
                  webClassification.label +
                  ' (' +
                  webClassification.priority.toUpperCase() +
                  ' priority, ' +
                  webClassification.confidencePct +
                  '%)\n' +
                  (webClassification.reasons.length > 0 ? 'Signals: ' + webClassification.reasons.join(', ') + '\n' : '')
                : '') +
              'Type: ' + row.kind + '\n' +
              'Contact: ' + String(data.fullName || data.businessName || 'Website request') + '\n' +
              (data.email ? 'Email: ' + String(data.email) + '\n' : '') +
              (data.phone ? 'Phone: ' + String(data.phone) + '\n' : '') +
              (data.projectLocation ? 'Location: ' + String(data.projectLocation) + '\n' : '') +
              (data.projectType ? 'Project: ' + String(data.projectType) + '\n' : '') +
              'Sign in to your TAYCO portal to review full details. Documents are available only through authorized portal access.',
          };

      let providerId: string;
      if (stalwartActive) {
        try {
          const stalwartResult = await sendStalwart({
            from: configuredFrom || 'noreply@taycollc.com',
            to: recipients,
            subject: message.subject,
            text: message.text,
            headers: { 'X-Idempotency-Key': job.id },
          });
          const rawId = stalwartResult.messageId || stalwartResult.queueId;
          if (typeof rawId !== 'string' || !rawId || rawId.length > 256) {
            throw new Error('provider_receipt_missing');
          }
          providerId = rawId;
        } catch (stalwartError) {
          if (!resendActive) throw stalwartError;
          providerId = await deliverViaResend(job.id, configuredFrom!, recipients, message, key!, transport);
        }
      } else {
        providerId = await deliverViaResend(job.id, configuredFrom!, recipients, message, key!, transport);
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        const finished = db.prepare("UPDATE outbox SET status='delivered',last_error=NULL WHERE id=? AND status='processing' AND attempts=? AND next_attempt_at=?").run(job.id, job.attempts + 1, lease);
        if (finished.changes === 1) {
          db.prepare('INSERT INTO notification_receipts VALUES(?,?,?) ON CONFLICT(job_id) DO UPDATE SET provider_id=excluded.provider_id,accepted_at=excluded.accepted_at').run(job.id, providerId, new Date().toISOString());
          delivered++;
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    } catch (deliveryErr) {
      console.error('TAYCO notification delivery failed', {
        jobId: job.id,
        code: deliveryErr instanceof Error ? deliveryErr.message : 'unknown',
      });
      const status = job.attempts >= 4 ? 'needs_attention' : 'pending';
      const finished = db.prepare("UPDATE outbox SET status=?,last_error=?,next_attempt_at=? WHERE id=? AND status='processing' AND attempts=? AND next_attempt_at=?").run(status, 'Delivery not confirmed; request remains saved.', new Date(Date.now() + 60_000 * 2 ** job.attempts).toISOString(), job.id, job.attempts + 1, lease);
      if (finished.changes === 1) failed++;
    }
  }
  return { delivered, failed, processed: delivered + failed };
}

/**
 * Best-effort immediate delivery invoked right after a public website form submission.
 * Never throws; if mail transport is unconfigured or unreachable, the job stays pending in SQLite outbox.
 */
export async function dispatchPendingNotificationsInline(
  transport: typeof fetch = fetch,
  control: { sendStalwart?: typeof sendStalwartEmail } = {},
): Promise<'sent' | 'pending'> {
  if (!notificationConfiguration().configured) return 'pending';
  const tenantId = process.env.TAYCO_NOTIFICATION_TENANT_ID || process.env.TAYCO_PUBLIC_TENANT_ID || 'tayco_llc';
  const systemAdmin: Actor = {
    id: 'system-submission-notifier',
    tenantId,
    role: 'admin',
    email: process.env.TAYCO_EMAIL_FROM || 'noreply@taycollc.com',
    projectIds: [],
  };
  try {
    const res = await processNotifications(systemAdmin, transport, control);
    return res.delivered > 0 ? 'sent' : 'pending';
  } catch {
    return 'pending';
  }
}

const SIMPLE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildBrandedEmailHtml(input: {
  channel: PublicMailChannel;
  eyebrow: string;
  heading: string;
  bodyText: string;
  shortRef: string;
  replyToEmail: string;
}): string {
  const { channel } = input;
  const refTag = formatReferenceTag(channel, input.shortRef);
  const paragraphs = input.bodyText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin:0 0 14px 0;color:#1e293b;font-size:15px;line-height:1.6;">${escapeHtml(block).replaceAll('\n', '<br />')}</p>`,
    )
    .join('\n');

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>',
    '<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;">',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">',
    `<tr><td style="background-color:${escapeHtml(channel.theme.headerBgHex)};padding:22px 28px;border-bottom:3px solid ${escapeHtml(channel.theme.headerBorderHex)};">`,
    `<div style="font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${escapeHtml(channel.theme.eyebrowHex)};">${escapeHtml(input.eyebrow)}</div>`,
    `<div style="margin-top:6px;font-size:20px;font-weight:800;color:#ffffff;">${escapeHtml(input.heading)}</div>`,
    '</td></tr>',
    `<tr><td style="padding:26px 28px;">${paragraphs}</td></tr>`,
    '<tr><td style="background-color:#f8fafc;padding:16px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5;">',
    `<div>${escapeHtml(channel.displayName)} &middot; ${escapeHtml(channel.tagline)} &middot; <a href="mailto:${escapeHtml(input.replyToEmail)}" style="color:#0f294d;text-decoration:none;">${escapeHtml(input.replyToEmail)}</a></div>`,
    `<div style="margin-top:4px;font-family:monospace;font-size:11px;color:#94a3b8;">${escapeHtml(refTag)}</div>`,
    '</td></tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');
}

export interface SubmissionAutoAckInput extends ClassifySubmissionInput {
  senderEmail: string;
  sendStalwart?: typeof sendStalwartEmail;
}

export interface SubmissionAutoAckResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  providerId?: string;
  classification: SubmissionClassification;
  error?: string;
}

/**
 * Sends an automatic confirmation email (Auto-ACK) to real leads, vendors, and investors.
 * Automatically skips outreach_spam and internal_test. Never throws.
 */
export async function sendSubmissionAutoAck(input: SubmissionAutoAckInput): Promise<SubmissionAutoAckResult> {
  const classification = classifyWebsiteSubmission(input);
  if (!classification.isAutoAckEligible) {
    return {
      ok: true,
      skipped: true,
      reason: classification.category,
      classification,
    };
  }

  const toEmail = (input.senderEmail || '').trim().toLowerCase();
  if (!SIMPLE_EMAIL_RE.test(toEmail)) {
    return {
      ok: false,
      skipped: true,
      reason: 'invalid_recipient',
      classification,
    };
  }

  const sendFn = input.sendStalwart ?? sendStalwartEmail;
  if (!input.sendStalwart && !isStalwartConfigured()) {
    return {
      ok: false,
      skipped: true,
      reason: 'smtp_not_configured',
      classification,
    };
  }

  const channel = resolveMailChannelForMailbox(input.recipientMailbox, input.brandId);
  const fromEmail =
    (channel.id === 'tayco' ? process.env.TAYCO_EMAIL_FROM?.trim() : undefined) || channel.fromEmail;
  const replyToEmail =
    (channel.id === 'tayco' ? process.env.TAYCO_REPLY_TO_EMAIL?.trim() : undefined) || channel.replyToEmail;
  const shortRef = (input.id || 'REQUEST').slice(0, 8).toUpperCase();
  const refTag = formatReferenceTag(channel, shortRef);
  const recipientName = (input.senderName || '').trim() || 'there';
  const summaryLines = [
    `Reference ID: ${shortRef}`,
    `Inquiry Category: ${classification.label}`,
    ...(input.companyOrType ? [`Company / Scope: ${input.companyOrType}`] : []),
    ...(input.location ? [`Location: ${input.location}`] : []),
  ];

  const categoryFollowup =
    channel.id === 'tayco'
      ? classification.category === 'vendor_subcontractor'
        ? 'Our operations and vendor onboarding team will review your capabilities and follow up within 24 business hours with next steps for COI/W-9 onboarding.'
        : classification.category === 'investor_partner'
          ? 'Our executive team has received your inquiry and will reach out within 24 business hours to coordinate a brief overview call.'
          : 'Our estimating team is reviewing your project scope and will follow up within 24 business hours to coordinate a scoping call or site inspection.'
      : 'Our team has logged your inquiry and will follow up within 24 business hours.';

  const plainBody = [
    `Hi ${recipientName},`,
    '',
    `Thank you for contacting ${channel.displayName}. We have received your submission and logged it with our team.`,
    '',
    summaryLines.join('\n'),
    '',
    categoryFollowup,
    '',
    `If you have additional details, drawings, or urgent timing, simply reply to this email (${replyToEmail}).`,
    '',
    'Best regards,',
    channel.displayName,
    `${replyToEmail} | ${channel.websiteUrl}`,
    '',
    refTag,
  ].join('\n');

  const html = buildBrandedEmailHtml({
    channel,
    eyebrow: `${channel.displayName} · Request Confirmation`,
    heading: 'We Received Your Inquiry',
    bodyText: plainBody.replace(new RegExp(`\\n*${refTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), ''),
    shortRef,
    replyToEmail,
  });

  try {
    const result = await sendFn({
      from: fromEmail,
      to: toEmail,
      replyTo: replyToEmail,
      subject: `We received your request — ${channel.displayName} ${refTag}`,
      text: plainBody,
      html,
      headers: {
        'Auto-Submitted': 'auto-replied',
        'X-TAYCO-Reference': shortRef,
        'X-Brand-Channel': channel.id,
      },
      config: resolveSmtpConfigForChannel(channel, fromEmail),
    });
    return {
      ok: true,
      providerId: result.messageId || result.queueId,
      classification,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'smtp_error';
    console.error('TAYCO submission auto-ack failed', {
      referenceId: input.id,
      category: classification.category,
      error: message,
    });
    return {
      ok: false,
      error: message,
      classification,
    };
  }
}

export interface AdminSubmissionReplyInput {
  submissionId: string;
  toEmail: string;
  toName?: string;
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyText: string;
  fromEmail?: string;
  fromName?: string;
  replyTo?: string;
  brandId?: string;
  inReplyTo?: string | null;
  references?: string | null;
  attachments?: Rfc5322Attachment[];
  sendStalwart?: typeof sendStalwartEmail;
  appendSentToStalwart?: typeof appendSentEmailToStalwart;
}

export interface AdminSubmissionReplyResult {
  ok: boolean;
  brandId: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  cc?: string[];
  bcc?: string[];
  providerId?: string;
  error?: string;
}

export interface AdminComposeEmailInput {
  brandId: string;
  fromEmail: string;
  fromName?: string;
  replyTo?: string;
  toEmails: string[];
  ccEmails?: string[];
  bccEmails?: string[];
  subject: string;
  bodyText: string;
  attachments?: Rfc5322Attachment[];
  sendStalwart?: typeof sendStalwartEmail;
  appendSentToStalwart?: typeof appendSentEmailToStalwart;
}

export interface AdminComposeEmailResult {
  ok: boolean;
  brandId: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  toEmails: string[];
  ccEmails: string[];
  bccEmails: string[];
  providerId?: string;
  error?: string;
}

function normalizeEmailArray(raw?: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean) seen.add(clean);
  }
  return [...seen];
}

/**
 * Sends a direct admin reply from the portal via Stalwart SMTP using the selected brand channel's locked identity.
 */
export async function sendAdminSubmissionReply(
  input: AdminSubmissionReplyInput,
): Promise<AdminSubmissionReplyResult> {
  const channel = input.brandId
    ? getMailChannelById(input.brandId)
    : resolveMailChannelForMailbox(input.fromEmail || process.env.TAYCO_EMAIL_FROM || 'info@tayco.llc');

  if (!channel) {
    const fallbackFrom = (input.fromEmail || '').trim().toLowerCase();
    return {
      ok: false,
      brandId: (input.brandId || '').trim().toLowerCase() || 'unknown',
      fromEmail: fallbackFrom,
      fromName: sanitizeSenderDisplayName(input.fromName, 'TAYCO'),
      replyTo: (input.replyTo || fallbackFrom).trim().toLowerCase(),
      error: `Unknown mail channel "${input.brandId}".`,
    };
  }

  const fromEmail = (
    input.fromEmail ||
    (channel.id === 'tayco' ? process.env.TAYCO_EMAIL_FROM : undefined) ||
    channel.fromEmail
  )
    .trim()
    .toLowerCase();
  const fromName = sanitizeSenderDisplayName(input.fromName, channel.defaultFromName);
  const replyTo = (input.replyTo || fromEmail || channel.replyToEmail).trim().toLowerCase();
  const toEmail = (input.toEmail || '').trim().toLowerCase();
  const ccList = normalizeEmailArray(input.cc);
  const bccList = normalizeEmailArray(input.bcc);

  if (!isEmailAllowedForChannel(channel, fromEmail)) {
    return {
      ok: false,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      error: `Sender address ${fromEmail || '(empty)'} is not permitted for channel ${channel.displayName}.`,
    };
  }

  if (!isEmailAllowedForChannel(channel, replyTo)) {
    return {
      ok: false,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      error: `Reply-To address ${replyTo} is not permitted for channel ${channel.displayName}.`,
    };
  }

  if (!SIMPLE_EMAIL_RE.test(toEmail)) {
    return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, error: 'Recipient email address is invalid.' };
  }
  for (const addr of [...ccList, ...bccList]) {
    if (!SIMPLE_EMAIL_RE.test(addr)) {
      return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, error: `Invalid recipient email address: ${addr}` };
    }
  }
  if (1 + ccList.length + bccList.length > 20) {
    return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, error: 'At most 20 total recipients are permitted per message.' };
  }

  const sendFn = input.sendStalwart ?? sendStalwartEmail;
  const hostConfigured = Boolean(process.env.STALWART_SMTP_HOST?.trim());
  if (
    !input.sendStalwart &&
    !isStalwartConfigured() &&
    !(hostConfigured && hasSmtpAuthForAddress(channel, fromEmail))
  ) {
    return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, error: 'Stalwart SMTP is not configured.' };
  }

  const shortRef = input.submissionId.slice(0, 8).toUpperCase();
  const refFooter = formatReferenceTag(channel, shortRef);
  const cleanBody = input.bodyText.trim();
  const textWithRef = cleanBody.includes(refFooter)
    ? cleanBody
    : `${cleanBody}\n\n--\n${fromName || channel.displayName} | ${replyTo}\n${refFooter}`;
  const html = buildBrandedEmailHtml({
    channel,
    eyebrow: `${channel.displayName} · Direct Response`,
    heading: input.subject.trim(),
    bodyText: cleanBody,
    shortRef,
    replyToEmail: replyTo,
  });

  const headers: Record<string, string> = {
    'X-TAYCO-Reference': shortRef,
    'X-Brand-Channel': channel.id,
  };
  if (input.inReplyTo?.trim()) {
    const cleanReplyId = input.inReplyTo.trim().replace(/[\r\n]+/g, ' ');
    headers['In-Reply-To'] = cleanReplyId;
    const baseRefs = (input.references || '').trim().replace(/[\r\n]+/g, ' ');
    headers.References = baseRefs ? `${baseRefs} ${cleanReplyId}` : cleanReplyId;
  } else if (input.references?.trim()) {
    headers.References = input.references.trim().replace(/[\r\n]+/g, ' ');
  }

  try {
    const result = await sendFn({
      from: formatFromHeader(fromName, fromEmail),
      to: toEmail,
      ...(ccList.length > 0 ? { cc: ccList } : {}),
      ...(bccList.length > 0 ? { bcc: bccList } : {}),
      replyTo,
      subject: input.subject.trim(),
      text: textWithRef,
      html,
      headers,
      ...(input.attachments && input.attachments.length > 0 ? { attachments: input.attachments } : {}),
      config: { ...resolveSmtpConfigForChannel(channel, fromEmail), from: fromEmail },
    });
    const appendSentFn = input.appendSentToStalwart ?? appendSentEmailToStalwart;
    if (
      result.raw &&
      (input.appendSentToStalwart || (!input.sendStalwart && isStalwartDirectoryConfigured()))
    ) {
      try {
        await appendSentFn({
          rawRfc5322: result.raw,
          fromEmail,
          channelHubEmail: channel.fromEmail,
        });
      } catch (appendErr) {
        console.warn('TAYCO portal -> Stalwart Sent Items append failed', {
          brandId: channel.id,
          fromEmail,
          error: appendErr instanceof Error ? appendErr.message : 'unknown',
        });
      }
    }
    return {
      ok: true,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      ...(ccList.length > 0 ? { cc: ccList } : {}),
      ...(bccList.length > 0 ? { bcc: bccList } : {}),
      providerId: result.messageId || result.queueId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send reply via SMTP.';
    console.error('TAYCO admin reply failed', {
      submissionId: input.submissionId,
      brandId: channel.id,
      error: message,
    });
    return {
      ok: false,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      error: message,
    };
  }
}

/**
 * Sends a standalone outbound email from the portal using the chosen domain, mailbox, sender display name, and optional attachments.
 */
export async function sendAdminComposeEmail(
  input: AdminComposeEmailInput,
): Promise<AdminComposeEmailResult> {
  const channel = getMailChannelById(input.brandId);
  const toEmails = normalizeEmailArray(input.toEmails);
  const ccEmails = normalizeEmailArray(input.ccEmails);
  const bccEmails = normalizeEmailArray(input.bccEmails);

  if (!channel) {
    const fallbackFrom = (input.fromEmail || '').trim().toLowerCase();
    return {
      ok: false,
      brandId: (input.brandId || '').trim().toLowerCase() || 'unknown',
      fromEmail: fallbackFrom,
      fromName: sanitizeSenderDisplayName(input.fromName, 'TAYCO'),
      replyTo: (input.replyTo || fallbackFrom).trim().toLowerCase(),
      toEmails,
      ccEmails,
      bccEmails,
      error: `Unknown mail channel "${input.brandId}".`,
    };
  }

  const fromEmail = (input.fromEmail || channel.fromEmail).trim().toLowerCase();
  const fromName = sanitizeSenderDisplayName(input.fromName, channel.defaultFromName);
  const replyTo = (input.replyTo || fromEmail || channel.replyToEmail).trim().toLowerCase();

  if (!isEmailAllowedForChannel(channel, fromEmail)) {
    return {
      ok: false,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      toEmails,
      ccEmails,
      bccEmails,
      error: `Sender address ${fromEmail || '(empty)'} is not permitted for channel ${channel.displayName}.`,
    };
  }
  if (!isEmailAllowedForChannel(channel, replyTo)) {
    return {
      ok: false,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      toEmails,
      ccEmails,
      bccEmails,
      error: `Reply-To address ${replyTo} is not permitted for channel ${channel.displayName}.`,
    };
  }
  if (toEmails.length === 0) {
    return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, toEmails, ccEmails, bccEmails, error: 'At least one To recipient is required.' };
  }
  const allRecipients = [...toEmails, ...ccEmails, ...bccEmails];
  for (const addr of allRecipients) {
    if (!SIMPLE_EMAIL_RE.test(addr)) {
      return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, toEmails, ccEmails, bccEmails, error: `Invalid recipient email address: ${addr}` };
    }
  }
  if (new Set(allRecipients).size > 20) {
    return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, toEmails, ccEmails, bccEmails, error: 'At most 20 total recipients are permitted per message.' };
  }

  const sendFn = input.sendStalwart ?? sendStalwartEmail;
  const hostConfigured = Boolean(process.env.STALWART_SMTP_HOST?.trim());
  if (
    !input.sendStalwart &&
    !isStalwartConfigured() &&
    !(hostConfigured && hasSmtpAuthForAddress(channel, fromEmail))
  ) {
    return { ok: false, brandId: channel.id, fromEmail, fromName, replyTo, toEmails, ccEmails, bccEmails, error: 'Stalwart SMTP is not configured.' };
  }

  const shortRef = `${channel.refPrefix}${Date.now().toString(36).slice(-6).toUpperCase()}`.slice(0, 8);
  const refFooter = formatReferenceTag(channel, shortRef);
  const cleanBody = input.bodyText.trim();
  const textWithSig = cleanBody.includes(refFooter)
    ? cleanBody
    : `${cleanBody}\n\n--\n${fromName || channel.displayName} | ${replyTo}\n${refFooter}`;
  const html = buildBrandedEmailHtml({
    channel,
    eyebrow: `${channel.displayName} · Official Dispatch`,
    heading: input.subject.trim(),
    bodyText: cleanBody,
    shortRef,
    replyToEmail: replyTo,
  });

  try {
    const result = await sendFn({
      from: formatFromHeader(fromName, fromEmail),
      to: toEmails,
      ...(ccEmails.length > 0 ? { cc: ccEmails } : {}),
      ...(bccEmails.length > 0 ? { bcc: bccEmails } : {}),
      replyTo,
      subject: input.subject.trim(),
      text: textWithSig,
      html,
      headers: {
        'X-TAYCO-Reference': shortRef,
        'X-Brand-Channel': channel.id,
      },
      ...(input.attachments && input.attachments.length > 0 ? { attachments: input.attachments } : {}),
      config: { ...resolveSmtpConfigForChannel(channel, fromEmail), from: fromEmail },
    });
    const appendSentFn = input.appendSentToStalwart ?? appendSentEmailToStalwart;
    if (
      result.raw &&
      (input.appendSentToStalwart || (!input.sendStalwart && isStalwartDirectoryConfigured()))
    ) {
      try {
        await appendSentFn({
          rawRfc5322: result.raw,
          fromEmail,
          channelHubEmail: channel.fromEmail,
        });
      } catch (appendErr) {
        console.warn('TAYCO portal compose -> Stalwart Sent Items append failed', {
          brandId: channel.id,
          fromEmail,
          error: appendErr instanceof Error ? appendErr.message : 'unknown',
        });
      }
    }
    return {
      ok: true,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      toEmails,
      ccEmails,
      bccEmails,
      providerId: result.messageId || result.queueId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send email via SMTP.';
    console.error('TAYCO admin compose failed', { brandId: channel.id, error: message });
    return {
      ok: false,
      brandId: channel.id,
      fromEmail,
      fromName,
      replyTo,
      toEmails,
      ccEmails,
      bccEmails,
      error: message,
    };
  }
}

/**
 * Best-effort admin email alert when a non-spam/non-test inbound email enters via webhook.
 */
export async function notifyAdminInboundEmail(
  submission: WebsiteSubmissionItem,
  control: { sendStalwart?: typeof sendStalwartEmail } = {},
): Promise<{ notified: boolean; skipped?: boolean; providerId?: string; error?: string }> {
  const { classification } = submission;
  if (classification.category === 'outreach_spam' || classification.category === 'internal_test') {
    return { notified: false, skipped: true };
  }
  const recipients = parseNotifyRecipients();
  const sendFn = control.sendStalwart ?? sendStalwartEmail;
  if (recipients.length === 0 || (!control.sendStalwart && !isStalwartConfigured())) {
    return { notified: false, skipped: true };
  }
  const channel = resolveMailChannelForMailbox(
    submission.recipientMailbox || submission.location,
    submission.brandId,
  );
  const fromEmail = process.env.TAYCO_EMAIL_FROM?.trim() || 'info@tayco.llc';
  const shortRef = submission.id.slice(0, 8).toUpperCase();
  const refTag = formatReferenceTag(channel, shortRef);
  const subject = `${channel.shortLabel} [${classification.label} · ${classification.priority.toUpperCase()}]: inbound email from ${submission.senderName || submission.senderEmail}`;
  const text = [
    `A new inbound email has been classified in your ${channel.displayName} inbox channel.`,
    `Channel: ${channel.displayName} (${channel.domain})`,
    `Reference: ${submission.id}`,
    `Classification: ${classification.label} (${classification.priority.toUpperCase()} priority, ${classification.confidencePct}%)`,
    ...(classification.reasons.length > 0 ? [`Signals: ${classification.reasons.join(', ')}`] : []),
    `From: ${submission.senderName} <${submission.senderEmail}>`,
    `To: ${submission.recipientMailbox || submission.location || channel.fromEmail}`,
    `Subject: ${submission.companyOrType || '(No subject)'}`,
    '',
    submission.summary.slice(0, 1000),
    '',
    `Sign in to your Portal Inbox (${channel.shortLabel} filter) to review and reply directly as ${channel.fromEmail}. ${refTag}`,
  ].join('\n');

  try {
    const res = await sendFn({
      from: fromEmail,
      to: recipients,
      replyTo: submission.senderEmail,
      subject,
      text,
      headers: {
        'X-TAYCO-Reference': shortRef,
        'X-Brand-Channel': channel.id,
      },
    });
    return { notified: true, providerId: res.messageId || res.queueId };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'smtp_error';
    console.error('TAYCO inbound email admin notify failed', {
      submissionId: submission.id,
      brandId: channel.id,
      error: message,
    });
    return { notified: false, error: message };
  }
}

