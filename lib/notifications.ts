import { database, ErpError } from './erp';
import type { Actor } from './auth';
import { isStalwartConfigured, sendStalwartEmail } from './stalwart-mailer';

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

      const message = renewal
        ? {
            subject: 'TAYCO: document renewal needs review',
            text: 'A document renewal needs review in your TAYCO portal.\nReference: ' + referenceId + '\nExpiry: ' + expiresAt + '\nSign in to review the current status. No document is attached.',
          }
        : {
            subject: 'TAYCO: new ' + row.kind + ' request (' + String(data.fullName || data.businessName || referenceId) + ')',
            text:
              'A new request is saved in your TAYCO Admin Console.\n' +
              'Reference: ' + referenceId + '\n' +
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

