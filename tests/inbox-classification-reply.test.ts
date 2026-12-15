import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { Actor } from '../lib/auth';
import * as auth from '../lib/auth';
import {
  archiveSpamWebsiteSubmissions,
  computeWebsiteSubmissionBrandCounts,
  consolidateSplitEmailThreads,
  database,
  getWebsiteSubmissionById,
  ingestInboundWebsiteEmail,
  listWebsiteSubmissions,
  overrideWebsiteSubmissionCategory,
  recordWebsiteSubmissionReply,
  submitWebsite,
  updateWebsiteSubmissionStatus,
} from '../lib/erp';
import { classifyWebsiteSubmission } from '../lib/inbox-classifier';
import {
  formatFromHeader,
  formatReferenceTag,
  getPublicMailChannels,
  isEmailAllowedForChannel,
  resolveMailChannelForMailbox,
  resolvePreferredReplyFromEmail,
} from '../lib/mail-channels';
import { resetAdminMailRateLimitForTests } from '../lib/mail-rate-limit';
import { buildRfc5322Message } from '../lib/stalwart-mailer';
import {
  processNotifications,
  sendAdminSubmissionReply,
  sendSubmissionAutoAck,
} from '../lib/notifications';
import * as submissionsRoute from '../app/api/admin/submissions/route';
import * as inboundEmailRoute from '../app/api/admin/inbound-email/route';
import * as outboundEmailRoute from '../app/api/admin/outbound-email/route';
import * as attachmentDownloadRoute from '../app/api/admin/submissions/attachments/[submissionId]/[attachmentId]/route';
import {
  buildConversationMessages,
  computeInboxFolderCounts,
  getThreadLastActivityAt,
  hasInboundMessages,
  hasOutboundMessages,
  matchesInboxFolder,
} from '../components/workspace/inbox-helpers';

function startMockSmtpServer() {
  const captured: Array<{
    ehloDomain: string;
    authUser: string | null;
    authPass: string | null;
    mailFrom: string;
    rcptTo: string[];
    rawData: string;
  }> = [];
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let dataLines: string[] = [];
    let current = {
      ehloDomain: '',
      authUser: null as string | null,
      authPass: null as string | null,
      mailFrom: '',
      rcptTo: [] as string[],
      rawData: '',
    };

    socket.write('220 stalwart.tayco.test ESMTP Mock\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        const idx = buffer.indexOf('\n');
        if (idx === -1) break;
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);

        if (inData) {
          if (line === '.') {
            inData = false;
            current.rawData = dataLines.map((l) => (l.startsWith('..') ? l.slice(1) : l)).join('\r\n');
            dataLines = [];
            captured.push({ ...current, rcptTo: [...current.rcptTo] });
            current = {
              ehloDomain: current.ehloDomain,
              authUser: current.authUser,
              authPass: current.authPass,
              mailFrom: '',
              rcptTo: [],
              rawData: '',
            };
            socket.write(`250 2.0.0 Ok: queued as Q-${captured.length}\r\n`);
          } else {
            dataLines.push(line);
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO ') || upper.startsWith('HELO ')) {
          current.ehloDomain = line.slice(5).trim();
          socket.write('250-stalwart.tayco.test\r\n250-AUTH PLAIN\r\n250 SIZE 52428800\r\n');
        } else if (upper.startsWith('AUTH PLAIN ')) {
          const b64 = line.slice(11).trim();
          const decoded = Buffer.from(b64, 'base64').toString('utf8').split('\0');
          current.authUser = decoded[1] ?? decoded[0] ?? null;
          current.authPass = decoded[2] ?? null;
          socket.write('235 2.7.0 Auth OK\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          current.mailFrom = line.slice(10).trim();
          socket.write('250 2.1.0 Ok\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          current.rcptTo.push(line.slice(8).trim());
          socket.write('250 2.1.5 Ok\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else {
          socket.write('502 5.5.1 Command not implemented\r\n');
        }
      }
    });
  });

  return new Promise<{ port: number; captured: typeof captured; close: () => Promise<void> }>((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        captured,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}

test('classifyWebsiteSubmission accurately classifies production real-world scenarios', () => {
  // 1. Scaped USA — high-priority vendor/subcontractor
  const scaped = classifyWebsiteSubmission({
    id: 'sub-scaped-001',
    formKind: 'vendor',
    senderName: 'David Morales, COO',
    senderEmail: 'dmorales@scapedusa.com',
    senderPhone: '214-890-4411',
    companyOrType: 'Scaped USA',
    location: 'DFW Metroplex, Texas',
    summary: 'Commercial roofing & storm restoration crews ready 24/7. Xactimate certified, $2M general liability + umbrella insured.',
    payload: {
      businessName: 'Scaped USA',
      contactName: 'David Morales',
      trades: 'Commercial Roofing, Storm Restoration',
      crewSize: '3 crews (18 installers)',
      insured: 'Yes',
    },
  });
  assert.equal(scaped.category, 'vendor_subcontractor');
  assert.equal(scaped.priority, 'high');
  assert.equal(scaped.isAutoAckEligible, true);
  assert.ok(scaped.confidencePct >= 80);
  assert.ok(scaped.reasons.length > 0 && scaped.reasons.length <= 4);
  assert.match(scaped.suggestedReply.body, /COI|Certificate of Insurance/i);
  assert.match(scaped.suggestedReply.body, /W-9/i);
  assert.match(scaped.suggestedReply.subject, /Scaped USA/);

  // 2. WIS Pro Cleaning — vendor/subcontractor
  const wis = classifyWebsiteSubmission({
    id: 'sub-wis-002',
    formKind: 'vendor',
    senderName: 'Carlos Mendez',
    senderEmail: 'ops@wisprocleaning.com',
    senderPhone: '414-312-9088',
    companyOrType: 'WIS Pro Cleaning',
    location: 'Milwaukee, WI',
    summary: 'Commercial post-construction cleaning services and janitorial crews, fully insured and bonded.',
    payload: {
      businessName: 'WIS Pro Cleaning',
      trades: 'Post-Construction Cleaning',
      insured: 'Yes',
    },
  });
  assert.equal(wis.category, 'vendor_subcontractor');
  assert.equal(wis.priority, 'high');
  assert.equal(wis.isAutoAckEligible, true);

  // 3. Jennifer Wesley — cold AI/SEO pitch abusing the /estimate form MUST be outreach_spam
  const jennifer = classifyWebsiteSubmission({
    id: 'sub-jen-003',
    formKind: 'estimate',
    senderName: 'Jennifer Wesley',
    senderEmail: 'jenniferwesleymkt14@gmail.com',
    senderPhone: '800-442-1190',
    companyOrType: 'Commercial Roofing',
    summary:
      'Hi team, we checked your brand in ChatGPT search results and found a major visibility gap compared to local competitors. Mind if I email them over?',
  });
  assert.equal(jennifer.category, 'outreach_spam');
  assert.equal(jennifer.priority, 'low');
  assert.equal(jennifer.isAutoAckEligible, false);
  assert.ok(jennifer.confidencePct >= 85);

  // 4. Atlas E2E / 555-0199 / Verificacion Stalwart -> internal_test
  const atlasTest = classifyWebsiteSubmission({
    id: 'sub-test-004',
    formKind: 'estimate',
    senderName: 'Atlas E2E Probe',
    senderEmail: 'test@tayco.llc',
    senderPhone: '555-0199',
    summary: 'Verificacion Stalwart smoke test submission',
  });
  assert.equal(atlasTest.category, 'internal_test');
  assert.equal(atlasTest.priority, 'low');
  assert.equal(atlasTest.isAutoAckEligible, false);

  // 5. Real commercial roof replacement lead -> client_lead HIGH
  const commercialLead = classifyWebsiteSubmission({
    id: 'sub-lead-005',
    formKind: 'estimate',
    senderName: 'Hannah Brooks',
    senderEmail: 'hbrooks@northstarlogistics.com',
    senderPhone: '630-882-3100',
    companyOrType: 'Commercial TPO Roof Replacement',
    location: 'Naperville, IL',
    summary: 'Active leak on 42,000 sq ft warehouse flat roof after hail storm. Need full TPO roof replacement estimate.',
    payload: { sqft: 42000, budgetIllustrationUsd: 480000 },
  });
  assert.equal(commercialLead.category, 'client_lead');
  assert.equal(commercialLead.priority, 'high');
  assert.equal(commercialLead.isAutoAckEligible, true);
  assert.match(commercialLead.suggestedReply.body, /site inspection|scoping call/i);

  // 6. Real investor / partner -> investor_partner HIGH
  const investor = classifyWebsiteSubmission({
    id: 'sub-inv-006',
    formKind: 'investor',
    senderName: 'Marcus Sterling',
    senderEmail: 'msterling@crestlinecapital.com',
    senderPhone: '312-901-7721',
    companyOrType: 'Crestline Capital Partners',
    location: 'IL / WI / TX',
    summary: 'Looking for a turnkey construction partner for our 18-property multifamily portfolio equity & JV acquisitions.',
    payload: { company: 'Crestline Capital Partners', properties: '18', investmentRange: '$5M-$15M' },
  });
  assert.equal(investor.category, 'investor_partner');
  assert.equal(investor.priority, 'high');
  assert.equal(investor.isAutoAckEligible, true);
  assert.match(investor.suggestedReply.body, /executive overview/i);

  // 7. Inbound vendor email (formKind='email') -> vendor_subcontractor
  const inboundVendorEmail = classifyWebsiteSubmission({
    id: 'sub-mail-007',
    formKind: 'email',
    senderName: 'Luis Ortega',
    senderEmail: 'dispatch@lonestarroofingcrews.com',
    location: 'vendors@tayco.llc',
    companyOrType: 'Subcontractor Onboarding — COI & W-9 Attached',
    summary: 'We have 4 commercial roofing crews with $2M general liability and Xactimate support. Please add us to your vendor onboarding list.',
    payload: { subject: 'Subcontractor Onboarding — COI & W-9 Attached' },
  });
  assert.equal(inboundVendorEmail.category, 'vendor_subcontractor');
  assert.equal(inboundVendorEmail.priority, 'high');
  assert.equal(inboundVendorEmail.isAutoAckEligible, true);
  assert.match(inboundVendorEmail.suggestedReply.subject, /^Re: Subcontractor Onboarding/);

  // 8. Manual override preserves transparency and updates suggestedReply & eligibility
  const overridden = classifyWebsiteSubmission({
    id: 'sub-jen-003',
    formKind: 'estimate',
    senderName: 'Jennifer Wesley',
    senderEmail: 'jenniferwesleymkt14@gmail.com',
    summary: 'ChatGPT search results visibility gap email them over',
    categoryOverride: 'client_lead',
  });
  assert.equal(overridden.category, 'client_lead');
  assert.equal(overridden.confidencePct, 100);
  assert.equal(overridden.isAutoAckEligible, true);
  assert.equal(overridden.reasons[0], 'Manual override');
  assert.ok(overridden.reasons.length >= 2);
});

test('SQLite persistence: legacy migration, replies, category override, archive_spam, and inbound email idempotency', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-inbox-erp-'));
  const dbPath = path.join(dir, 'erp.sqlite');
  const prevDb = process.env.TAYCO_ERP_DB_PATH;
  const prevSecret = process.env.TAYCO_SESSION_SECRET;

  // Create a legacy website_submissions table WITHOUT category_override to verify safe migration
  const seedDb = new DatabaseSync(dbPath);
  seedDb.exec(`
    CREATE TABLE website_submissions(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      form_kind TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      sender_phone TEXT NOT NULL,
      company_or_type TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      payload_encrypted TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unread',
      created_at TEXT NOT NULL,
      read_at TEXT,
      read_by TEXT
    );
  `);
  seedDb.close();

  process.env.TAYCO_ERP_DB_PATH = dbPath;
  process.env.TAYCO_SESSION_SECRET = randomBytes(48).toString('hex');

  const admin: Actor = {
    id: 'admin-inbox-1',
    email: 'admin@tayco.llc',
    role: 'admin',
    tenantId: 'tayco_llc',
    projectIds: [],
  };

  try {
    // Opening database() must run safe ALTER TABLE migration + create website_submission_replies
    const db = database();
    const cols = db.prepare('PRAGMA table_info(website_submissions)').all() as Array<{ name: string }>;
    assert.ok(cols.some((c) => c.name === 'category_override'), 'category_override migration must apply cleanly');

    const realLead = submitWebsite(
      'estimate',
      {
        fullName: 'Rachel Kim',
        phone: '312-774-8820',
        email: 'rkim@midwestwarehouse.com',
        projectType: 'Commercial Flat Roof Replacement',
        projectLocation: 'Chicago, IL',
        projectDetails: '30,000 sq ft commercial TPO roof replacement with active leak.',
        sqft: 30000,
      },
      randomUUID(),
    );

    const spamSub = submitWebsite(
      'estimate',
      {
        fullName: 'Jennifer Wesley',
        phone: '800-332-9910',
        email: 'jenniferwesleymkt14@gmail.com',
        projectDetails: 'We noticed your website has a visibility gap in ChatGPT search results. Want me to email them over?',
      },
      randomUUID(),
    );

    const testSub = submitWebsite(
      'estimate',
      {
        fullName: 'Atlas E2E',
        phone: '555-0199',
        email: 'test@tayco.llc',
        projectDetails: 'Smoke test verificacion stalwart',
      },
      randomUUID(),
    );

    // 1. Record reply -> persists reply, marks unread -> read, logs audit
    const reply = recordWebsiteSubmissionReply(admin, {
      submissionId: realLead.id,
      fromEmail: 'info@tayco.llc',
      toEmail: 'rkim@midwestwarehouse.com',
      replyTo: 'info@tayco.llc',
      subject: 'TAYCO Commercial Roof Site Inspection',
      bodyText: 'Hi Rachel, we can inspect your 30,000 sq ft roof tomorrow at 10 AM.',
      providerId: '<msg-reply-1@tayco.llc>',
    });
    assert.ok(reply.id);
    assert.equal(reply.submissionId, realLead.id);

    const hydratedLead = getWebsiteSubmissionById(admin, realLead.id)!;
    assert.equal(hydratedLead.status, 'read');
    assert.equal(hydratedLead.replies.length, 1);
    assert.equal(hydratedLead.replies[0].providerId, '<msg-reply-1@tayco.llc>');
    assert.equal(hydratedLead.classification.category, 'client_lead');
    assert.equal(hydratedLead.classification.priority, 'high');

    // 2. Manual category override & reset
    const overridden = overrideWebsiteSubmissionCategory(admin, realLead.id, 'investor_partner');
    assert.equal(overridden.categoryOverride, 'investor_partner');
    assert.equal(overridden.classification.category, 'investor_partner');
    assert.equal(overridden.classification.reasons[0], 'Manual override');

    const reset = overrideWebsiteSubmissionCategory(admin, realLead.id, null);
    assert.equal(reset.categoryOverride, null);
    assert.equal(reset.classification.category, 'client_lead');

    // 3. Archive spam & internal_test in one click without touching real leads
    const archived = archiveSpamWebsiteSubmissions(admin);
    assert.equal(archived.archivedCount, 2);
    assert.ok(archived.archivedIds.includes(spamSub.id));
    assert.ok(archived.archivedIds.includes(testSub.id));
    assert.equal(getWebsiteSubmissionById(admin, realLead.id)?.status, 'read');
    assert.equal(getWebsiteSubmissionById(admin, spamSub.id)?.status, 'archived');

    // Restore archived item works too
    const restoredList = updateWebsiteSubmissionStatus(admin, { action: 'restore', id: spamSub.id });
    assert.equal(restoredList.find((s) => s.id === spamSub.id)?.status, 'read');

    // 4. Inbound email ingestion + deduplication by messageId
    const first = ingestInboundWebsiteEmail({
      from: 'David Morales <dmorales@scapedusa.com>',
      to: 'vendors@tayco.llc',
      subject: 'Subcontractor Onboarding — Commercial Roofing Crews (DFW)',
      text: 'Hello TAYCO team, Scaped USA has commercial roofing crews in DFW with Xactimate and general liability COI ready.',
      messageId: '<inbound-scaped-20261123@scapedusa.com>',
      receivedAt: '2026-11-23T12:00:00Z',
    });
    assert.equal(first.deduplicated, false);
    assert.equal(first.formKind, 'email');
    assert.equal(first.senderEmail, 'dmorales@scapedusa.com');
    assert.equal(first.senderName, 'David Morales');
    assert.equal(first.classification.category, 'vendor_subcontractor');
    assert.equal(first.classification.priority, 'high');
    assert.equal(first.payload.message_id, '<inbound-scaped-20261123@scapedusa.com>');

    const second = ingestInboundWebsiteEmail({
      from: 'David Morales <dmorales@scapedusa.com>',
      to: 'vendors@tayco.llc',
      subject: 'Subcontractor Onboarding — Commercial Roofing Crews (DFW)',
      text: 'Retry payload',
      messageId: '<inbound-scaped-20261123@scapedusa.com>',
    });
    assert.equal(second.deduplicated, true);
    assert.equal(second.id, first.id);

    const allSubmissions = listWebsiteSubmissions(admin);
    assert.equal(allSubmissions.filter((s) => s.formKind === 'email').length, 1);

    // Verify audit entries exist
    const auditActions = (
      db.prepare('SELECT action FROM audit WHERE tenant_id=?').all(admin.tenantId) as Array<{ action: string }>
    ).map((r) => r.action);
    assert.ok(auditActions.includes('submission_reply'));
    assert.ok(auditActions.includes('submission_archive_spam'));
    assert.ok(auditActions.includes('submission_reclassify_investor_partner'));
  } finally {
    database().close();
    if (prevDb === undefined) delete process.env.TAYCO_ERP_DB_PATH;
    else process.env.TAYCO_ERP_DB_PATH = prevDb;
    if (prevSecret === undefined) delete process.env.TAYCO_SESSION_SECRET;
    else process.env.TAYCO_SESSION_SECRET = prevSecret;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
  }
});

test('Auto-ACK, Direct Portal Reply, Inbound Email Webhook auth/ingestion, and Admin Submissions API routes', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-inbox-http-'));
  const erpDbPath = path.join(dir, 'erp.sqlite');
  const authDbPath = path.join(dir, 'auth.sqlite');
  const smtp = await startMockSmtpServer();

  const envKeys = [
    'TAYCO_ERP_DB_PATH',
    'TAYCO_AUTH_DB_PATH',
    'TAYCO_SESSION_SECRET',
    'TAYCO_APP_URL',
    'STALWART_SMTP_HOST',
    'STALWART_SMTP_PORT',
    'STALWART_SMTP_TLS',
    'TAYCO_EMAIL_FROM',
    'TAYCO_REPLY_TO_EMAIL',
    'TAYCO_NOTIFY_EMAIL',
    'TAYCO_INBOUND_WEBHOOK_SECRET',
    'TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY',
  ];
  const prevEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

  process.env.TAYCO_ERP_DB_PATH = erpDbPath;
  process.env.TAYCO_AUTH_DB_PATH = authDbPath;
  process.env.TAYCO_SESSION_SECRET = randomBytes(48).toString('hex');
  process.env.TAYCO_APP_URL = 'https://tayco.test';
  process.env.STALWART_SMTP_HOST = '127.0.0.1';
  process.env.STALWART_SMTP_PORT = String(smtp.port);
  process.env.STALWART_SMTP_TLS = 'none';
  process.env.TAYCO_EMAIL_FROM = 'info@tayco.llc';
  process.env.TAYCO_REPLY_TO_EMAIL = 'info@tayco.llc';
  process.env.TAYCO_NOTIFY_EMAIL = 'randolf@tayco.llc';
  process.env.TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY = 'all';
  delete process.env.TAYCO_INBOUND_WEBHOOK_SECRET;

  try {
    // 1. Inbound email webhook MUST fail closed (503) when secret is not configured
    const unconfiguredRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'lead@client.com',
          to: 'info@tayco.llc',
          subject: 'Need quote',
          text: 'Roof replacement needed',
        }),
      }),
    );
    assert.equal(unconfiguredRes.status, 503);

    // Configure webhook secret
    const webhookSecret = 'tayco-inbound-secret-test-99112233';
    process.env.TAYCO_INBOUND_WEBHOOK_SECRET = webhookSecret;

    // 2. Reject wrong / missing secret with 401
    const badAuthRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer wrong-secret-value',
        },
        body: JSON.stringify({
          from: 'lead@client.com',
          to: 'info@tayco.llc',
          subject: 'Need quote',
          text: 'Roof replacement needed',
        }),
      }),
    );
    assert.equal(badAuthRes.status, 401);

    // 3. Valid inbound vendor email via Bearer -> 201 + classified + notifies admin
    const validVendorRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${webhookSecret}`,
        },
        body: JSON.stringify({
          from: 'Carlos Mendez <ops@wisprocleaning.com>',
          to: 'vendors@tayco.llc',
          subject: 'Commercial post-construction cleaning subcontractor',
          text: 'We provide commercial post-construction cleaning services with COI and W-9 ready.',
          messageId: '<wis-inbound-001@wisprocleaning.com>',
        }),
      }),
    );
    assert.equal(validVendorRes.status, 201);
    const vendorJson = await validVendorRes.json();
    assert.equal(vendorJson.ok, true);
    assert.equal(vendorJson.deduplicated, false);
    assert.equal(vendorJson.classification.category, 'vendor_subcontractor');
    assert.equal(vendorJson.adminNotified, true);
    assert.equal(smtp.captured.length, 1);
    assert.deepEqual(smtp.captured[0].rcptTo, ['<randolf@tayco.llc>']);

    // 4. Duplicate retry via x-tayco-webhook-secret -> 200 deduplicated=true, NO second admin email
    const retryRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tayco-webhook-secret': webhookSecret,
        },
        body: JSON.stringify({
          from: 'Carlos Mendez <ops@wisprocleaning.com>',
          to: 'vendors@tayco.llc',
          subject: 'Commercial post-construction cleaning subcontractor',
          text: 'Duplicate delivery',
          messageId: '<wis-inbound-001@wisprocleaning.com>',
        }),
      }),
    );
    assert.equal(retryRes.status, 200);
    const retryJson = await retryRes.json();
    assert.equal(retryJson.deduplicated, true);
    assert.equal(retryJson.id, vendorJson.id);
    assert.equal(smtp.captured.length, 1);

    // 5. Spam inbound email -> ingested & classified as outreach_spam, admin notification skipped!
    const spamInboundRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tayco-webhook-secret': webhookSecret,
        },
        body: JSON.stringify({
          from: 'jenniferwesleymkt14@gmail.com',
          to: 'info@tayco.llc',
          subject: 'ChatGPT search results visibility gap',
          text: 'We noticed your website has a visibility gap in ChatGPT search results. Want me to email them over?',
          messageId: '<spam-inbound-002@gmail.com>',
        }),
      }),
    );
    assert.equal(spamInboundRes.status, 201);
    const spamJson = await spamInboundRes.json();
    assert.equal(spamJson.classification.category, 'outreach_spam');
    assert.equal(spamJson.adminNotified, false);
    assert.equal(smtp.captured.length, 1);

    // 5b. Default mode (unset TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY) MUST NOT send duplicate wrapper alerts to Gmail
    delete process.env.TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY;
    const quietDefaultRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tayco-webhook-secret': webhookSecret,
        },
        body: JSON.stringify({
          from: 'Buyer <buyer@commercialroofing.test>',
          to: 'info@tayco.llc',
          subject: 'Warehouse TPO Roof Replacement RFP',
          text: 'Need a quote for a 35,000 sq ft commercial TPO roof replacement.',
          messageId: '<quiet-default-003@commercialroofing.test>',
        }),
      }),
    );
    assert.equal(quietDefaultRes.status, 201);
    const quietJson = await quietDefaultRes.json();
    assert.equal(quietJson.classification.category, 'client_lead');
    assert.equal(quietJson.adminNotified, false);
    assert.equal(smtp.captured.length, 1);
    process.env.TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY = 'all';

    // 6. Auto-ACK skips outreach_spam & internal_test, sends for real client lead
    const skippedSpam = await sendSubmissionAutoAck({
      id: 'ack-spam-1',
      formKind: 'estimate',
      senderName: 'Jennifer Wesley',
      senderEmail: 'jenniferwesleymkt14@gmail.com',
      summary: 'ChatGPT search results visibility gap free audit',
    });
    assert.equal(skippedSpam.skipped, true);
    assert.equal(skippedSpam.reason, 'outreach_spam');
    assert.equal(smtp.captured.length, 1);

    const skippedTest = await sendSubmissionAutoAck({
      id: 'ack-test-1',
      formKind: 'estimate',
      senderName: 'Atlas E2E',
      senderEmail: 'test@tayco.llc',
      senderPhone: '555-0199',
      summary: 'Smoke test',
    });
    assert.equal(skippedTest.skipped, true);
    assert.equal(skippedTest.reason, 'internal_test');
    assert.equal(smtp.captured.length, 1);

    const sentAck = await sendSubmissionAutoAck({
      id: 'ack-real-12345678',
      formKind: 'estimate',
      senderName: 'Thomas Grant',
      senderEmail: 'tgrant@grantproperties.com',
      senderPhone: '214-555-7812',
      companyOrType: 'Commercial Roofing',
      location: 'Dallas, TX',
      summary: 'Need commercial flat roof replacement quote for 22,000 sq ft facility.',
    });
    assert.equal(sentAck.ok, true);
    assert.equal(sentAck.skipped, undefined);
    assert.equal(smtp.captured.length, 2);
    assert.deepEqual(smtp.captured[1].rcptTo, ['<tgrant@grantproperties.com>']);
    assert.match(smtp.captured[1].rawData, /multipart\/alternative/);
    assert.match(smtp.captured[1].rawData, /24 business hours/);
    assert.match(smtp.captured[1].rawData, /ACK-REAL/);

    // 7. Direct admin reply helper sends plain-text + branded HTML with [Ref: ...]
    const directRes = await sendAdminSubmissionReply({
      submissionId: 'reply-test-98765432',
      toEmail: 'tgrant@grantproperties.com',
      subject: 'TAYCO Inspection Confirmed',
      bodyText: 'Hi Thomas,\n\nWe are confirmed for Thursday at 9:00 AM.',
    });
    assert.equal(directRes.ok, true);
    assert.equal(smtp.captured.length, 3);
    assert.match(smtp.captured[2].rawData, /multipart\/alternative/);
    assert.match(smtp.captured[2].rawData, /\[Ref: REPLY-TE\]/);

    // 8. Authenticated Admin Submissions API: GET, PATCH (reclassify + archive_spam), POST (direct reply)
    const adminPassword = 'Strong-Admin-Password-2026!';
    await auth.provisionAdmin('admin@tayco.llc', adminPassword);
    const login = await auth.signIn('admin@tayco.llc', adminPassword);
    const cookie = `tayco_session=${encodeURIComponent(login.cookie)}`;

    // Outbox notification includes classification label + priority
    submitWebsite(
      'vendor',
      {
        businessName: 'Scaped USA',
        contactName: 'David Morales',
        phone: '214-890-4411',
        email: 'dmorales@scapedusa.com',
        trades: 'Commercial Roofing',
        crewSize: '3 crews',
        insured: 'Yes',
        notes: 'Xactimate certified commercial storm crews in DFW.',
      },
      randomUUID(),
    );
    const outboxRes = await processNotifications(login.actor);
    assert.equal(outboxRes.delivered, 1);
    const alertRaw = smtp.captured.at(-1)!.rawData;
    assert.match(alertRaw, /Vendor \/ Subcontractor/);
    assert.match(alertRaw, /HIGH/);

    // GET /api/admin/submissions returns enriched submissions + categoryCounts
    const getRes = await submissionsRoute.GET(
      new Request('https://tayco.test/api/admin/submissions', { headers: { cookie } }) as never,
    );
    assert.equal(getRes.status, 200);
    const getJson = await getRes.json();
    assert.equal(getJson.success, true);
    assert.equal(getJson.categoryCounts.vendor_subcontractor, 2);
    assert.equal(getJson.categoryCounts.outreach_spam, 1);

    // POST /api/admin/submissions sends direct reply & persists history
    const replyRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          id: vendorJson.id,
          subject: 'TAYCO Vendor Onboarding Packet — WIS Pro Cleaning',
          body: 'Hi Carlos, please send over your COI and W-9 so we can onboard WIS Pro Cleaning.',
        }),
      }) as never,
    );
    assert.equal(replyRes.status, 200);
    const replyJson = await replyRes.json();
    assert.equal(replyJson.ok, true);
    assert.equal(replyJson.reply.toEmail, 'ops@wisprocleaning.com');
    assert.equal(replyJson.item.status, 'read');
    assert.equal(replyJson.item.replies.length, 1);

    // PATCH /api/admin/submissions action=archive_spam archives spam email
    const archiveSpamRes = await submissionsRoute.PATCH(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({ action: 'archive_spam' }),
      }) as never,
    );
    assert.equal(archiveSpamRes.status, 200);
    const archiveSpamJson = await archiveSpamRes.json();
    assert.equal(archiveSpamJson.archivedCount, 1);
    assert.equal(archiveSpamJson.categoryCounts.outreach_spam, 0);
    assert.equal(archiveSpamJson.categoryCounts.archived, 1);

    // PATCH /api/admin/submissions action=reclassify updates manual override
    const reclassRes = await submissionsRoute.PATCH(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({ action: 'reclassify', id: vendorJson.id, category: 'investor_partner' }),
      }) as never,
    );
    assert.equal(reclassRes.status, 200);
    const reclassJson = await reclassRes.json();
    assert.equal(reclassJson.item.categoryOverride, 'investor_partner');
    assert.equal(reclassJson.item.classification.category, 'investor_partner');
  } finally {
    database().close();
    await smtp.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
  }
});

test('Multi-brand channels, SQLite legacy backfill, scoped actions, and TAYCO_MAIL_CHANNELS_JSON extensibility', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-multibrand-db-'));
  const dbPath = path.join(dir, 'legacy-multibrand.sqlite');
  const prevEnv: Record<string, string | undefined> = {
    TAYCO_ERP_DB_PATH: process.env.TAYCO_ERP_DB_PATH,
    TAYCO_SESSION_SECRET: process.env.TAYCO_SESSION_SECRET,
    TAYCO_SUBMISSION_KEY: process.env.TAYCO_SUBMISSION_KEY,
    TAYCO_PUBLIC_TENANT_ID: process.env.TAYCO_PUBLIC_TENANT_ID,
    TAYCO_MAIL_CHANNELS_JSON: process.env.TAYCO_MAIL_CHANNELS_JSON,
    TAYSUPPLY_SMTP_USER: process.env.TAYSUPPLY_SMTP_USER,
    TAYSUPPLY_SMTP_PASS: process.env.TAYSUPPLY_SMTP_PASS,
  };

  // Seed legacy database without brand_id, recipient_mailbox, in_reply_to columns
  const legacyDb = new DatabaseSync(dbPath);
  legacyDb.exec(`
    CREATE TABLE records(id TEXT PRIMARY KEY,kind TEXT NOT NULL,tenant_id TEXT NOT NULL,project_id TEXT NOT NULL,owner_id TEXT NOT NULL,payload TEXT NOT NULL,version INTEGER NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE TABLE audit(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,actor_id TEXT NOT NULL,action TEXT NOT NULL,resource_id TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE outbox(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,next_attempt_at TEXT NOT NULL,created_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',provider_id TEXT,last_error TEXT);
    CREATE TABLE commands(tenant_id TEXT NOT NULL,actor_id TEXT NOT NULL,key TEXT NOT NULL,hash TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(tenant_id,actor_id,key));
    CREATE TABLE website_submissions(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,form_kind TEXT NOT NULL,sender_name TEXT NOT NULL,sender_email TEXT NOT NULL,sender_phone TEXT NOT NULL,company_or_type TEXT NOT NULL DEFAULT '',location TEXT NOT NULL DEFAULT '',summary TEXT NOT NULL DEFAULT '',payload_encrypted TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'unread',created_at TEXT NOT NULL,read_at TEXT,read_by TEXT,category_override TEXT);
    CREATE TABLE website_submission_replies(id TEXT PRIMARY KEY,submission_id TEXT NOT NULL,tenant_id TEXT NOT NULL,from_email TEXT NOT NULL,to_email TEXT NOT NULL,reply_to TEXT,subject TEXT NOT NULL,body_text TEXT NOT NULL,provider_id TEXT,sent_by TEXT NOT NULL,sent_at TEXT NOT NULL);
  `);
  legacyDb
    .prepare(
      'INSERT INTO website_submissions(id,tenant_id,form_kind,sender_name,sender_email,sender_phone,company_or_type,location,summary,payload_encrypted,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    )
    .run(
      'legacy-ts-001',
      'tayco_llc',
      'email',
      'Elena Buyer',
      'elena@facilitygroup.com',
      '',
      'Pallet order for warehouse consumables',
      'sales@taysupply.com',
      'Need pricing and lead time on 40 pallets.',
      '',
      'unread',
      '2026-11-28T10:00:00.000Z',
    );
  legacyDb.close();

  process.env.TAYCO_ERP_DB_PATH = dbPath;
  process.env.TAYCO_SESSION_SECRET = randomBytes(32).toString('hex');
  process.env.TAYCO_SUBMISSION_KEY = randomBytes(32).toString('hex');
  process.env.TAYCO_PUBLIC_TENANT_ID = 'tayco_llc';
  process.env.TAYSUPPLY_SMTP_USER = 'info@taysupply.com';
  process.env.TAYSUPPLY_SMTP_PASS = 'super-secret-taysupply-pass';
  delete process.env.TAYCO_MAIL_CHANNELS_JSON;

  const adminActor: Actor = {
    id: 'admin-test',
    email: 'admin@tayco.llc',
    role: 'admin',
    tenantId: 'tayco_llc',
    projectIds: [],
  };

  try {
    // 1. Public channels strip secrets & built-ins validate allowed domains/addresses
    const defaultChannels = getPublicMailChannels();
    assert.deepEqual(
      defaultChannels.map((c) => c.id),
      ['tayco', 'taysupply'],
    );
    for (const ch of defaultChannels) {
      assert.equal('smtpUser' in ch, false);
      assert.equal('smtpPass' in ch, false);
    }
    const tsChannel = defaultChannels.find((c) => c.id === 'taysupply')!;
    assert.equal(tsChannel.smtpAuthConfigured, true);
    assert.equal(isEmailAllowedForChannel(tsChannel, 'sales@taysupply.com'), true);
    assert.equal(isEmailAllowedForChannel(tsChannel, 'info@tayco.llc'), false);
    assert.equal(resolvePreferredReplyFromEmail(tsChannel, 'Sales Team <sales@taysupply.com>'), 'sales@taysupply.com');
    assert.equal(formatReferenceTag(tsChannel, 'abcd1234'), '[Ref: TS-ABCD1234]');
    assert.equal(resolveMailChannelForMailbox('quotes <Support@TaySupply.com>').id, 'taysupply');

    // 2. Legacy backfill upgrades existing email row to brandId='taysupply' + recipientMailbox
    const hydrated = listWebsiteSubmissions(adminActor);
    assert.equal(hydrated.length, 1);
    assert.equal(hydrated[0].brandId, 'taysupply');
    assert.equal(hydrated[0].recipientMailbox, 'sales@taysupply.com');
    assert.equal(computeWebsiteSubmissionBrandCounts(hydrated).taysupply.active, 1);

    // 3. Dynamic 3rd channel via TAYCO_MAIL_CHANNELS_JSON
    process.env.TAYCO_MAIL_CHANNELS_JSON = JSON.stringify([
      {
        id: 'tayroofs',
        displayName: 'TayRoofs Commercial',
        shortLabel: 'TayRoofs',
        domain: 'tayroofs.com',
        fromEmail: 'quotes@tayroofs.com',
        allowedDomains: ['tayroofs.com'],
        allowedAddresses: ['quotes@tayroofs.com', 'info@tayroofs.com'],
        refPrefix: 'TAYROOFS',
        tagline: 'TPO & Metal Roof Systems',
        websiteUrl: 'https://tayroofs.com',
        accentKey: 'emerald',
        smtpUser: 'quotes@tayroofs.com',
        smtpPass: 'secret-tayroofs-pass-999',
      },
    ]);
    const customChannels = getPublicMailChannels();
    assert.equal(customChannels.length, 3);
    const tayroofs = customChannels.find((c) => c.id === 'tayroofs')!;
    assert.equal(tayroofs.smtpAuthConfigured, true);
    assert.equal('smtpPass' in tayroofs, false);

    const tayroofsInbound = ingestInboundWebsiteEmail({
      from: 'ops@retailmall.com',
      fromName: 'Retail Ops',
      to: 'quotes@tayroofs.com',
      subject: 'Need TPO roof inspection for 60k sqft store',
      text: 'Please send availability for an inspection this week.',
      messageId: '<tayroofs-1@retailmall.com>',
    });
    assert.equal(tayroofsInbound.brandId, 'tayroofs');
    assert.equal(tayroofsInbound.recipientMailbox, 'quotes@tayroofs.com');
    assert.match(tayroofsInbound.classification.suggestedReply.subject, /\[Ref: TAYROOFS-/);
    assert.match(tayroofsInbound.classification.suggestedReply.body, /TayRoofs Commercial/);
    assert.doesNotMatch(tayroofsInbound.classification.suggestedReply.body, /TAYCO LLC/);

    // 4. Scoped mark_all_read and archive_spam affect ONLY target brandId
    const taycoSpam = ingestInboundWebsiteEmail({
      from: 'seo@spambot.biz',
      to: 'info@tayco.llc',
      subject: 'Boost your Google rankings today',
      text: 'Guaranteed first page SEO backlinks pricing packages opt out.',
      messageId: '<tayco-spam-1@spambot.biz>',
    });
    const tsSpam = ingestInboundWebsiteEmail({
      from: 'links@spambot.biz',
      to: 'info@taysupply.com',
      subject: 'Guaranteed SEO backlinks for taysupply.com',
      text: 'Let us sell you guest posts and SEO link building packages.',
      messageId: '<ts-spam-1@spambot.biz>',
    });
    assert.equal(taycoSpam.brandId, 'tayco');
    assert.equal(tsSpam.brandId, 'taysupply');

    const afterReadTs = updateWebsiteSubmissionStatus(adminActor, {
      action: 'mark_all_read',
      brandId: 'taysupply',
    });
    assert.equal(afterReadTs.find((s) => s.id === 'legacy-ts-001')?.status, 'read');
    assert.equal(afterReadTs.find((s) => s.id === taycoSpam.id)?.status, 'unread');
    assert.equal(afterReadTs.find((s) => s.id === tayroofsInbound.id)?.status, 'unread');

    const archTs = archiveSpamWebsiteSubmissions(adminActor, { brandId: 'taysupply' });
    assert.equal(archTs.archivedCount, 1);
    assert.deepEqual(archTs.archivedIds, [tsSpam.id]);
    assert.equal(getWebsiteSubmissionById(adminActor, taycoSpam.id)?.status, 'unread');
  } finally {
    database().close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
  }
});

test('Multi-brand inbound webhook, TaySupply reply identity lock (409/422/200), per-channel SMTP AUTH, and explicit cross-brand override', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-multibrand-api-'));
  const smtp = await startMockSmtpServer();
  const webhookSecret = randomBytes(24).toString('hex');
  const prevEnv: Record<string, string | undefined> = {
    TAYCO_ERP_DB_PATH: process.env.TAYCO_ERP_DB_PATH,
    TAYCO_AUTH_DB_PATH: process.env.TAYCO_AUTH_DB_PATH,
    TAYCO_SUBMISSION_KEY: process.env.TAYCO_SUBMISSION_KEY,
    TAYCO_SESSION_SECRET: process.env.TAYCO_SESSION_SECRET,
    TAYCO_PASSWORD_PEPPER: process.env.TAYCO_PASSWORD_PEPPER,
    TAYCO_APP_URL: process.env.TAYCO_APP_URL,
    TAYCO_PUBLIC_TENANT_ID: process.env.TAYCO_PUBLIC_TENANT_ID,
    TAYCO_NOTIFY_EMAIL: process.env.TAYCO_NOTIFY_EMAIL,
    TAYCO_EMAIL_FROM: process.env.TAYCO_EMAIL_FROM,
    TAYCO_REPLY_TO_EMAIL: process.env.TAYCO_REPLY_TO_EMAIL,
    TAYCO_INBOUND_WEBHOOK_SECRET: process.env.TAYCO_INBOUND_WEBHOOK_SECRET,
    STALWART_SMTP_HOST: process.env.STALWART_SMTP_HOST,
    STALWART_SMTP_PORT: process.env.STALWART_SMTP_PORT,
    STALWART_SMTP_TLS: process.env.STALWART_SMTP_TLS,
    STALWART_SMTP_TLS_MODE: process.env.STALWART_SMTP_TLS_MODE,
    STALWART_SMTP_USER: process.env.STALWART_SMTP_USER,
    STALWART_SMTP_PASS: process.env.STALWART_SMTP_PASS,
    TAYSUPPLY_SMTP_USER: process.env.TAYSUPPLY_SMTP_USER,
    TAYSUPPLY_SMTP_PASS: process.env.TAYSUPPLY_SMTP_PASS,
    TAYCO_MAIL_CHANNELS_JSON: process.env.TAYCO_MAIL_CHANNELS_JSON,
  };

  process.env.TAYCO_ERP_DB_PATH = path.join(dir, 'api-multibrand.sqlite');
  process.env.TAYCO_AUTH_DB_PATH = path.join(dir, 'auth-multibrand.sqlite');
  process.env.TAYCO_SUBMISSION_KEY = randomBytes(32).toString('hex');
  process.env.TAYCO_SESSION_SECRET = randomBytes(32).toString('hex');
  process.env.TAYCO_PASSWORD_PEPPER = randomBytes(16).toString('hex');
  process.env.TAYCO_APP_URL = 'https://tayco.test';
  process.env.TAYCO_PUBLIC_TENANT_ID = 'tayco_llc';
  process.env.TAYCO_NOTIFY_EMAIL = 'randolf@tayco.llc';
  process.env.TAYCO_EMAIL_FROM = 'info@tayco.llc';
  process.env.TAYCO_REPLY_TO_EMAIL = 'info@tayco.llc';
  process.env.TAYCO_INBOUND_WEBHOOK_SECRET = webhookSecret;
  process.env.STALWART_SMTP_HOST = '127.0.0.1';
  process.env.STALWART_SMTP_PORT = String(smtp.port);
  process.env.STALWART_SMTP_TLS = 'none';
  process.env.STALWART_SMTP_TLS_MODE = 'none';
  process.env.STALWART_SMTP_USER = 'info@tayco.llc';
  process.env.STALWART_SMTP_PASS = 'tayco-pass-test';
  process.env.TAYSUPPLY_SMTP_USER = 'info@taysupply.com';
  process.env.TAYSUPPLY_SMTP_PASS = 'taysupply-pass-test';
  delete process.env.TAYCO_MAIL_CHANNELS_JSON;

  try {
    const adminPassword = 'Strong-Admin-Password-2026!';
    await auth.provisionAdmin('admin@tayco.llc', adminPassword);
    const login = await auth.signIn('admin@tayco.llc', adminPassword);
    const cookie = `tayco_session=${encodeURIComponent(login.cookie)}`;

    // Create a TAYCO form submission so GET brand counts contain both brands
    submitWebsite(
      'estimate',
      {
        fullName: 'Marco Builder',
        email: 'marco@builder.example',
        phone: '469-555-0102',
        projectType: 'Commercial TPO Roof',
        projectLocation: 'Dallas, TX',
        projectDetails: 'Requesting bid for 25,000 sq ft roof replacement.',
      },
      randomUUID(),
    );

    // 1. Ingest inbound TaySupply lead email via webhook
    const inboundRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${webhookSecret}`,
        },
        body: JSON.stringify({
          from: 'Laura Purchasing <laura@northwarehouse.com>',
          to: 'sales@taysupply.com',
          subject: 'Bulk Fasteners & Sealants Quote Request',
          text: 'Hello TaySupply team, please send wholesale pricing for 120 boxes of fasteners delivered to Austin.',
          messageId: '<taysupply-inbound-001@buyer.test>',
        }),
      }),
    );
    assert.equal(inboundRes.status, 201);
    const inboundJson = await inboundRes.json();
    assert.equal(inboundJson.ok, true);
    assert.equal(inboundJson.brandId, 'taysupply');
    assert.equal(inboundJson.recipientMailbox, 'sales@taysupply.com');
    assert.match(inboundJson.item.classification.suggestedReply.subject, /\[Ref: TS-/);
    assert.match(inboundJson.item.classification.suggestedReply.body, /TaySupply/);
    assert.match(inboundJson.item.classification.suggestedReply.body, /sales@taysupply\.com/);
    assert.doesNotMatch(inboundJson.item.classification.suggestedReply.body, /TAYCO LLC/);
    const tsSubmissionId = inboundJson.id as string;

    // Default inbound webhook mode does NOT send duplicate wrapper alerts to Gmail
    assert.equal(inboundJson.adminNotified, false);
    const alertCount = smtp.captured.length;
    assert.equal(alertCount, 0);

    // 2. GET ?brand=taysupply returns only TaySupply submissions, plus full brandCounts & sanitized mailChannels
    const filteredGetRes = await submissionsRoute.GET(
      new Request('https://tayco.test/api/admin/submissions?brand=taysupply', { headers: { cookie } }) as never,
    );
    assert.equal(filteredGetRes.status, 200);
    const filteredGetJson = await filteredGetRes.json();
    assert.equal(filteredGetJson.websiteSubmissions.length, 1);
    assert.equal(filteredGetJson.websiteSubmissions[0].id, tsSubmissionId);
    assert.equal(filteredGetJson.brandCounts.tayco.active, 1);
    assert.equal(filteredGetJson.brandCounts.taysupply.active, 1);
    assert.equal(filteredGetJson.mailChannels.length, 2);
    for (const ch of filteredGetJson.mailChannels) {
      assert.equal('smtpPass' in ch, false);
      assert.equal('smtpUser' in ch, false);
    }

    // 3. Fail-closed 409 Conflict when trying to reply as TAYCO to a TaySupply email without confirmCrossBrand
    const conflictRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          id: tsSubmissionId,
          fromChannelId: 'tayco',
          subject: 'Wrong Brand Reply',
          body: 'Should be blocked by identity lock.',
        }),
      }) as never,
    );
    assert.equal(conflictRes.status, 409);
    assert.equal(smtp.captured.length, alertCount);

    // 4. Fail-closed 422 when trying to spoof an address outside taysupply channel
    const spoofRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          id: tsSubmissionId,
          fromChannelId: 'taysupply',
          fromEmail: 'info@tayco.llc',
          subject: 'Spoofed Sender Test',
          body: 'Should be rejected as disallowed sender for taysupply.',
        }),
      }) as never,
    );
    assert.equal(spoofRes.status, 422);
    assert.equal(smtp.captured.length, alertCount);

    // 5. Valid 200 TaySupply reply uses sales@taysupply.com, TAYSUPPLY SMTP credentials, EHLO taysupply.com, and In-Reply-To
    const okTsReplyRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          id: tsSubmissionId,
          fromChannelId: 'taysupply',
          fromEmail: 'sales@taysupply.com',
          subject: 'Re: Bulk Fasteners & Sealants Quote Request',
          body: 'Hi Laura, attached is our wholesale pallet pricing from TaySupply.',
        }),
      }) as never,
    );
    assert.equal(okTsReplyRes.status, 200);
    const okTsReplyJson = await okTsReplyRes.json();
    assert.equal(okTsReplyJson.reply.brandId, 'taysupply');
    assert.equal(okTsReplyJson.reply.fromEmail, 'sales@taysupply.com');

    assert.equal(smtp.captured.length, alertCount + 1);
    const tsWire = smtp.captured.at(-1)!;
    assert.equal(tsWire.authUser, 'info@taysupply.com');
    assert.equal(tsWire.authPass, 'taysupply-pass-test');
    assert.equal(tsWire.ehloDomain, 'taysupply.com');
    assert.equal(tsWire.mailFrom, '<sales@taysupply.com>');
    assert.match(tsWire.rawData, /Reply-To:\s*sales@taysupply\.com/i);
    assert.match(tsWire.rawData, /In-Reply-To:\s*<taysupply-inbound-001@buyer\.test>/i);
    assert.match(tsWire.rawData, /X-Brand-Channel:\s*taysupply/i);
    assert.match(tsWire.rawData, /TaySupply/);
    assert.match(tsWire.rawData, /\[Ref: TS-/);
    assert.doesNotMatch(tsWire.rawData, /TAYCO LLC/);

    // 6. Explicit cross-brand override (confirmCrossBrand: true) succeeds via TAYCO SMTP credentials
    const overrideRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          id: tsSubmissionId,
          fromChannelId: 'tayco',
          fromEmail: 'info@tayco.llc',
          confirmCrossBrand: true,
          subject: 'Escalated Follow-up from Parent Company',
          body: 'Hi Laura, TAYCO Operations is also assisting with direct freight coordination.',
        }),
      }) as never,
    );
    assert.equal(overrideRes.status, 200);
    const overrideJson = await overrideRes.json();
    assert.equal(overrideJson.reply.brandId, 'tayco');
    assert.equal(overrideJson.reply.fromEmail, 'info@tayco.llc');

    assert.equal(smtp.captured.length, alertCount + 2);
    const overrideWire = smtp.captured.at(-1)!;
    assert.equal(overrideWire.authUser, 'info@tayco.llc');
    assert.equal(overrideWire.authPass, 'tayco-pass-test');
    assert.equal(overrideWire.mailFrom, '<info@tayco.llc>');
  } finally {
    database().close();
    await smtp.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
  }
});

test('Compose Triad (Domain -> All 12 Mailboxes -> Display Name), Cc/Bcc, multipart attachments, star/bulk actions & fail-closed inbound attachment download', async () => {
  resetAdminMailRateLimitForTests();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-compose-att-'));
  const smtp = await startMockSmtpServer();
  const webhookSecret = randomBytes(24).toString('hex');
  const prevEnv: Record<string, string | undefined> = {
    TAYCO_ERP_DB_PATH: process.env.TAYCO_ERP_DB_PATH,
    TAYCO_AUTH_DB_PATH: process.env.TAYCO_AUTH_DB_PATH,
    TAYCO_DATA_ENCRYPTION_KEY: process.env.TAYCO_DATA_ENCRYPTION_KEY,
    TAYCO_SESSION_SECRET: process.env.TAYCO_SESSION_SECRET,
    TAYCO_PASSWORD_PEPPER: process.env.TAYCO_PASSWORD_PEPPER,
    TAYCO_APP_URL: process.env.TAYCO_APP_URL,
    TAYCO_PUBLIC_TENANT_ID: process.env.TAYCO_PUBLIC_TENANT_ID,
    TAYCO_NOTIFY_EMAIL: process.env.TAYCO_NOTIFY_EMAIL,
    TAYCO_EMAIL_FROM: process.env.TAYCO_EMAIL_FROM,
    TAYCO_REPLY_TO_EMAIL: process.env.TAYCO_REPLY_TO_EMAIL,
    TAYCO_INBOUND_WEBHOOK_SECRET: process.env.TAYCO_INBOUND_WEBHOOK_SECRET,
    STALWART_SMTP_HOST: process.env.STALWART_SMTP_HOST,
    STALWART_SMTP_PORT: process.env.STALWART_SMTP_PORT,
    STALWART_SMTP_TLS: process.env.STALWART_SMTP_TLS,
    STALWART_SMTP_TLS_MODE: process.env.STALWART_SMTP_TLS_MODE,
    STALWART_SMTP_USER: process.env.STALWART_SMTP_USER,
    STALWART_SMTP_PASS: process.env.STALWART_SMTP_PASS,
    TAYSUPPLY_SMTP_USER: process.env.TAYSUPPLY_SMTP_USER,
    TAYSUPPLY_SMTP_PASS: process.env.TAYSUPPLY_SMTP_PASS,
    TAYCO_MAIL_CHANNELS_JSON: process.env.TAYCO_MAIL_CHANNELS_JSON,
  };

  process.env.TAYCO_ERP_DB_PATH = path.join(dir, 'erp.sqlite');
  process.env.TAYCO_AUTH_DB_PATH = path.join(dir, 'auth.sqlite');
  process.env.TAYCO_DATA_ENCRYPTION_KEY = randomBytes(32).toString('hex');
  process.env.TAYCO_SESSION_SECRET = randomBytes(32).toString('hex');
  process.env.TAYCO_PASSWORD_PEPPER = randomBytes(16).toString('hex');
  process.env.TAYCO_APP_URL = 'https://tayco.test';
  process.env.TAYCO_PUBLIC_TENANT_ID = 'tayco_llc';
  process.env.TAYCO_NOTIFY_EMAIL = 'randolf@tayco.llc';
  process.env.TAYCO_EMAIL_FROM = 'info@tayco.llc';
  process.env.TAYCO_REPLY_TO_EMAIL = 'info@tayco.llc';
  process.env.TAYCO_INBOUND_WEBHOOK_SECRET = webhookSecret;
  process.env.STALWART_SMTP_HOST = '127.0.0.1';
  process.env.STALWART_SMTP_PORT = String(smtp.port);
  process.env.STALWART_SMTP_TLS = 'none';
  process.env.STALWART_SMTP_TLS_MODE = 'none';
  process.env.STALWART_SMTP_USER = 'info@tayco.llc';
  process.env.STALWART_SMTP_PASS = 'tayco-pass-test';
  process.env.TAYSUPPLY_SMTP_USER = 'info@taysupply.com';
  process.env.TAYSUPPLY_SMTP_PASS = 'taysupply-pass-test';
  delete process.env.TAYCO_MAIL_CHANNELS_JSON;

  try {
    // 1. Verify all 12 TaySupply mailboxes are active in channel metadata + senderProfiles
    const tsChannel = getPublicMailChannels().find((ch) => ch.id === 'taysupply');
    assert.ok(tsChannel);
    for (const addr of [
      'info@taysupply.com',
      'orders@taysupply.com',
      'quotes@taysupply.com',
      'sales@taysupply.com',
      'support@taysupply.com',
      'vendors@taysupply.com',
      'estimating@taysupply.com',
      'billing@taysupply.com',
      'shipping@taysupply.com',
      'general@taysupply.com',
      'randolf@taysupply.com',
      'postmaster@taysupply.com',
      'noreply@taysupply.com',
    ]) {
      assert.ok(tsChannel.allowedAddresses.includes(addr), `Missing ${addr}`);
      assert.ok(
        tsChannel.senderProfiles.some((p) => p.email === addr),
        `Missing senderProfile for ${addr}`,
      );
    }

    // 2. Verify RFC-5322 message builder: UTF-8 display name, Cc header, hidden Bcc envelope, multipart/mixed base64 attachment
    const rfcBuilt = buildRfc5322Message({
      from: formatFromHeader('José Orders — TaySupply', 'orders@taysupply.com'),
      to: 'buyer@contractor.test',
      cc: ['estimating@taysupply.com'],
      bcc: ['audit@tayco.llc'],
      subject: 'Order Dispatch #9021',
      text: 'Attached is your pallet bill of lading.',
      attachments: [
        {
          filename: 'dispatch-9021.txt',
          contentType: 'text/plain; charset=utf-8',
          content: Buffer.from('BOL-9021\n24x TPO Rolls', 'utf8'),
        },
      ],
    });
    assert.match(rfcBuilt.raw, /From:\s*=\?UTF-8\?B\?.*<orders@taysupply\.com>/i);
    assert.match(rfcBuilt.raw, /Cc:\s*estimating@taysupply\.com/i);
    assert.doesNotMatch(rfcBuilt.raw, /Bcc:/i);
    assert.doesNotMatch(rfcBuilt.raw, /audit@tayco\.llc/i);
    assert.match(rfcBuilt.raw, /Content-Type:\s*multipart\/mixed;/i);
    assert.match(rfcBuilt.raw, /Content-Disposition:\s*attachment;\s*filename="dispatch-9021\.txt"/i);
    assert.ok(rfcBuilt.recipients.includes('buyer@contractor.test'));
    assert.ok(rfcBuilt.recipients.includes('estimating@taysupply.com'));
    assert.ok(rfcBuilt.recipients.includes('audit@tayco.llc'));

    const adminPassword = 'Strong-Admin-Password-2026!';
    await auth.provisionAdmin('admin@tayco.llc', adminPassword);
    const login = await auth.signIn('admin@tayco.llc', adminPassword);
    const cookie = `tayco_session=${encodeURIComponent(login.cookie)}`;

    // 3. Multipart compose from "TaySupply Orders" <orders@taysupply.com> with Cc, Bcc & clean .txt attachment
    const composeFd = new FormData();
    composeFd.set('mode', 'compose');
    composeFd.set('fromChannelId', 'taysupply');
    composeFd.set('fromEmail', 'orders@taysupply.com');
    composeFd.set('fromName', 'TaySupply Orders');
    composeFd.set('to', 'purchasing@meridian.test');
    composeFd.set('cc', 'quotes@taysupply.com');
    composeFd.set('bcc', 'randolf@taysupply.com');
    composeFd.set('subject', 'Material Quote & Dispatch Attached');
    composeFd.set('body', 'Hello, please review the attached line-item fulfillment sheet.');
    composeFd.append(
      'attachments',
      new File(['SKU,Qty\nTPO-60,24\n'], 'taysupply-quote.txt', { type: 'text/plain' }),
    );

    const composeRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { origin: 'https://tayco.test', cookie },
        body: composeFd,
      }) as never,
    );
    assert.equal(composeRes.status, 201);
    const composeJson = await composeRes.json();
    assert.equal(composeJson.ok, true);
    assert.equal(composeJson.item.direction, 'outbound');
    assert.equal(composeJson.item.brandId, 'taysupply');
    assert.equal(composeJson.item.replies[0].fromEmail, 'orders@taysupply.com');
    assert.equal(composeJson.item.replies[0].fromName, 'TaySupply Orders');
    assert.equal(composeJson.item.replies[0].cc, 'quotes@taysupply.com');
    assert.equal(composeJson.item.replies[0].attachments[0].filename, 'taysupply-quote.txt');

    const composeWire = smtp.captured.at(-1)!;
    assert.equal(composeWire.authUser, 'info@taysupply.com');
    assert.equal(composeWire.mailFrom, '<orders@taysupply.com>');
    assert.ok(composeWire.rcptTo.some((r) => r.includes('purchasing@meridian.test')));
    assert.ok(composeWire.rcptTo.some((r) => r.includes('quotes@taysupply.com')));
    assert.ok(composeWire.rcptTo.some((r) => r.includes('randolf@taysupply.com')));
    assert.doesNotMatch(composeWire.rawData, /Bcc:/i);
    assert.match(composeWire.rawData, /"TaySupply Orders" <orders@taysupply\.com>/);
    assert.match(composeWire.rawData, /filename="taysupply-quote\.txt"/i);

    // 4. Fail-closed outbound security checks (blocked ext, double ext, Bidi spoof, domain spoof)
    const badExtFd = new FormData();
    badExtFd.set('mode', 'compose');
    badExtFd.set('fromChannelId', 'taysupply');
    badExtFd.set('fromEmail', 'orders@taysupply.com');
    badExtFd.set('to', 'purchasing@meridian.test');
    badExtFd.set('subject', 'Bad Attachment');
    badExtFd.set('body', 'Should be blocked');
    badExtFd.append('attachments', new File(['MZ\x90\x00test'], 'invoice.exe.pdf', { type: 'application/pdf' }));
    const badExtRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { origin: 'https://tayco.test', cookie },
        body: badExtFd,
      }) as never,
    );
    assert.equal(badExtRes.status, 422);

    const badSpoofRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          mode: 'compose',
          fromChannelId: 'taysupply',
          fromEmail: 'info@tayco.llc',
          to: 'purchasing@meridian.test',
          subject: 'Spoof Domain',
          body: 'Should fail cross-domain validation.',
        }),
      }) as never,
    );
    assert.equal(badSpoofRes.status, 422);

    const badBidiRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          mode: 'compose',
          fromChannelId: 'taysupply',
          fromEmail: 'orders@taysupply.com',
          to: 'purchasing@meridian.test',
          subject: 'Safe?\u202Eexe',
          body: 'Header control check.',
        }),
      }) as never,
    );
    assert.equal(badBidiRes.status, 422);

    // 5. Star toggle & bulk actions
    const starRes = await submissionsRoute.PATCH(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({ action: 'toggle_star', id: composeJson.item.id, starred: true }),
      }) as never,
    );
    assert.equal(starRes.status, 200);
    const starJson = await starRes.json();
    assert.equal(starJson.item.isStarred, true);

    const bulkRes = await submissionsRoute.PATCH(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          action: 'bulk_action',
          ids: [composeJson.item.id],
          bulkAction: 'mark_unread',
        }),
      }) as never,
    );
    assert.equal(bulkRes.status, 200);
    assert.equal(getWebsiteSubmissionById({ id: 'a', email: 'admin@tayco.llc', role: 'admin', tenantId: 'tayco_llc', projectIds: [] }, composeJson.item.id)?.status, 'unread');

    // 6. Inbound clean + quarantined attachments & authenticated download endpoint
    const cleanTextBytes = Buffer.from('TaySupply Spec Sheet — Clean Verification Payload', 'utf8');
    const cleanInRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${webhookSecret}`,
        },
        body: JSON.stringify({
          from: 'Buyer <buyer@clean-vendor.test>',
          to: 'quotes@taysupply.com',
          cc: 'orders@taysupply.com',
          subject: '[INTERNAL TEST] Quote Specs Attached',
          text: 'Please see attached clean text specification sheet.',
          messageId: `<clean-att-${randomUUID()}@clean-vendor.test>`,
          attachments: [
            {
              filename: 'spec-sheet.txt',
              contentType: 'text/plain',
              contentBase64: cleanTextBytes.toString('base64'),
            },
          ],
        }),
      }) as never,
    );
    assert.equal(cleanInRes.status, 201);
    const cleanInJson = await cleanInRes.json();
    const cleanAdminItem = getWebsiteSubmissionById(
      { id: 'a', email: 'admin@tayco.llc', role: 'admin', tenantId: 'tayco_llc', projectIds: [] },
      cleanInJson.id,
    )!;
    assert.equal(cleanAdminItem.brandId, 'taysupply');
    assert.equal(cleanAdminItem.cc, 'orders@taysupply.com');
    assert.equal(cleanAdminItem.attachments?.[0]?.downloadable, true);

    const downloadCleanRes = await attachmentDownloadRoute.GET(
      new Request(
        `https://tayco.test/api/admin/submissions/attachments/${cleanAdminItem.id}/${cleanAdminItem.attachments![0].id!}`,
        { headers: { cookie } },
      ) as never,
      {
        params: Promise.resolve({
          submissionId: cleanAdminItem.id,
          attachmentId: cleanAdminItem.attachments![0].id!,
        }),
      },
    );
    assert.equal(downloadCleanRes.status, 200);
    assert.equal(downloadCleanRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(downloadCleanRes.headers.get('content-security-policy'), "default-src 'none'; sandbox");
    const downloadedBuf = Buffer.from(await downloadCleanRes.arrayBuffer());
    assert.deepEqual(downloadedBuf, cleanTextBytes);

    // Quarantined malicious PDF attachment MUST return 403 on download
    const evilPdf = Buffer.from('%PDF-1.7\n1 0 obj << /OpenAction 2 0 R /JS (app.alert(1)) /JavaScript >> endobj', 'utf8');
    const evilInRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${webhookSecret}`,
        },
        body: JSON.stringify({
          from: 'Attacker <evil@phish.test>',
          to: 'orders@taysupply.com',
          subject: '[INTERNAL TEST] Malicious Attachment',
          text: 'Open this invoice.',
          messageId: `<evil-att-${randomUUID()}@phish.test>`,
          attachments: [
            {
              filename: 'evil-invoice.pdf',
              contentType: 'application/pdf',
              contentBase64: evilPdf.toString('base64'),
            },
          ],
        }),
      }) as never,
    );
    assert.equal(evilInRes.status, 201);
    const evilJson = await evilInRes.json();
    assert.equal(evilJson.threatAssessment.verdict, 'quarantined');
    const evilItem = getWebsiteSubmissionById(
      { id: 'a', email: 'admin@tayco.llc', role: 'admin', tenantId: 'tayco_llc', projectIds: [] },
      evilJson.id,
    )!;
    assert.equal(evilItem.attachments?.[0]?.quarantined, true);
    assert.equal(evilItem.attachments?.[0]?.downloadable, false);

    const downloadEvilRes = await attachmentDownloadRoute.GET(
      new Request(
        `https://tayco.test/api/admin/submissions/attachments/${evilItem.id}/${evilItem.attachments![0].id!}`,
        { headers: { cookie } },
      ) as never,
      {
        params: Promise.resolve({
          submissionId: evilItem.id,
          attachmentId: evilItem.attachments![0].id!,
        }),
      },
    );
    assert.equal(downloadEvilRes.status, 403);
  } finally {
    resetAdminMailRateLimitForTests();
    database().close();
    await smtp.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
  }
});

test('POST /api/admin/outbound-email syncs Sent Items across channels, deduplicates normalized Message-IDs, threads replies, and separates Inbox vs Sent folders', async () => {
  resetAdminMailRateLimitForTests();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-outbound-sync-'));
  const smtp = await startMockSmtpServer();
  const webhookSecret = randomBytes(24).toString('hex');
  const prevEnv: Record<string, string | undefined> = {
    TAYCO_ERP_DB_PATH: process.env.TAYCO_ERP_DB_PATH,
    TAYCO_AUTH_DB_PATH: process.env.TAYCO_AUTH_DB_PATH,
    TAYCO_DATA_ENCRYPTION_KEY: process.env.TAYCO_DATA_ENCRYPTION_KEY,
    TAYCO_SESSION_SECRET: process.env.TAYCO_SESSION_SECRET,
    TAYCO_PASSWORD_PEPPER: process.env.TAYCO_PASSWORD_PEPPER,
    TAYCO_APP_URL: process.env.TAYCO_APP_URL,
    TAYCO_PUBLIC_TENANT_ID: process.env.TAYCO_PUBLIC_TENANT_ID,
    TAYCO_NOTIFY_EMAIL: process.env.TAYCO_NOTIFY_EMAIL,
    TAYCO_EMAIL_FROM: process.env.TAYCO_EMAIL_FROM,
    TAYCO_REPLY_TO_EMAIL: process.env.TAYCO_REPLY_TO_EMAIL,
    TAYCO_INBOUND_WEBHOOK_SECRET: process.env.TAYCO_INBOUND_WEBHOOK_SECRET,
    STALWART_SMTP_HOST: process.env.STALWART_SMTP_HOST,
    STALWART_SMTP_PORT: process.env.STALWART_SMTP_PORT,
    STALWART_SMTP_TLS: process.env.STALWART_SMTP_TLS,
    STALWART_SMTP_TLS_MODE: process.env.STALWART_SMTP_TLS_MODE,
    STALWART_SMTP_USER: process.env.STALWART_SMTP_USER,
    STALWART_SMTP_PASS: process.env.STALWART_SMTP_PASS,
    TAYSUPPLY_SMTP_USER: process.env.TAYSUPPLY_SMTP_USER,
    TAYSUPPLY_SMTP_PASS: process.env.TAYSUPPLY_SMTP_PASS,
  };

  process.env.TAYCO_ERP_DB_PATH = path.join(dir, 'erp.sqlite');
  process.env.TAYCO_AUTH_DB_PATH = path.join(dir, 'auth.sqlite');
  process.env.TAYCO_DATA_ENCRYPTION_KEY = randomBytes(32).toString('hex');
  process.env.TAYCO_SESSION_SECRET = randomBytes(32).toString('hex');
  process.env.TAYCO_PASSWORD_PEPPER = randomBytes(16).toString('hex');
  process.env.TAYCO_APP_URL = 'https://tayco.test';
  process.env.TAYCO_PUBLIC_TENANT_ID = 'tayco_llc';
  process.env.TAYCO_NOTIFY_EMAIL = 'randolf@tayco.llc';
  process.env.TAYCO_EMAIL_FROM = 'info@tayco.llc';
  process.env.TAYCO_REPLY_TO_EMAIL = 'info@tayco.llc';
  process.env.TAYCO_INBOUND_WEBHOOK_SECRET = webhookSecret;
  process.env.STALWART_SMTP_HOST = '127.0.0.1';
  process.env.STALWART_SMTP_PORT = String(smtp.port);
  process.env.STALWART_SMTP_TLS = 'none';
  process.env.STALWART_SMTP_TLS_MODE = 'none';
  process.env.STALWART_SMTP_USER = 'info@tayco.llc';
  process.env.STALWART_SMTP_PASS = 'tayco-pass-test';
  process.env.TAYSUPPLY_SMTP_USER = 'info@taysupply.com';
  process.env.TAYSUPPLY_SMTP_PASS = 'taysupply-pass-test';

  try {
    const adminPassword = 'Strong-Admin-Password-2026!';
    await auth.provisionAdmin('admin@tayco.llc', adminPassword);
    const adminActor: Actor = {
      id: 'admin-sync',
      email: 'admin@tayco.llc',
      role: 'admin',
      tenantId: 'tayco_llc',
      projectIds: [],
    };
    const login = await auth.signIn('admin@tayco.llc', adminPassword);
    const cookie = `tayco_session=${encodeURIComponent(login.cookie)}`;

    // 1. Reject bad auth (401) and incomplete payload (422)
    const unauthRes = await outboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/outbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong-secret' },
        body: JSON.stringify({ from: 'vendors@taysupply.com', to: 'a@b.test', text: 'hi' }),
      }),
    );
    assert.equal(unauthRes.status, 401);

    const incompleteRes = await outboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/outbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${webhookSecret}` },
        body: JSON.stringify({ from: 'vendors@taysupply.com', subject: 'Missing To/Text' }),
      }),
    );
    assert.equal(incompleteRes.status, 422);

    // 2. Sync standalone vendor-2@taysupply.com outbound email -> 201 outbound read, 0 admin notify emails
    const vendorSyncRes = await outboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/outbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${webhookSecret}` },
        body: JSON.stringify({
          brandId: 'taysupply',
          from: 'vendor-2@taysupply.com',
          fromName: 'Vendor 2 Purchasing',
          to: 'Acme Fasteners <supplier@acme.test>',
          subject: 'PO #7741 — TPO Fasteners Quote',
          text: 'Please quote 60 pallets delivered to Chicago.',
          messageId: '<vendor-sent-1@taysupply.com>',
          sentAt: '2026-12-01T18:00:00Z',
        }),
      }),
    );
    assert.equal(vendorSyncRes.status, 201);
    const vendorSyncJson = await vendorSyncRes.json();
    assert.equal(vendorSyncJson.ok, true);
    assert.equal(vendorSyncJson.deduplicated, false);
    assert.equal(vendorSyncJson.brandId, 'taysupply');
    assert.equal(vendorSyncJson.direction, 'outbound');
    assert.equal(vendorSyncJson.item.direction, 'outbound');
    assert.equal(vendorSyncJson.item.status, 'read');
    assert.equal(vendorSyncJson.item.senderEmail, 'supplier@acme.test');
    assert.equal(vendorSyncJson.item.recipientMailbox, 'vendor-2@taysupply.com');
    assert.equal(vendorSyncJson.item.replies.length, 1);
    assert.equal(smtp.captured.length, 0);

    // Re-post same Message-ID without angle brackets (JMAP style) -> 200 deduplicated
    const vendorDupRes = await outboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/outbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${webhookSecret}` },
        body: JSON.stringify({
          brandId: 'taysupply',
          from: 'vendor-2@taysupply.com',
          to: 'supplier@acme.test',
          subject: 'PO #7741 — TPO Fasteners Quote',
          text: 'Please quote 60 pallets delivered to Chicago.',
          messageId: 'vendor-sent-1@taysupply.com',
        }),
      }),
    );
    assert.equal(vendorDupRes.status, 200);
    const vendorDupJson = await vendorDupRes.json();
    assert.equal(vendorDupJson.deduplicated, true);
    assert.equal(vendorDupJson.id, vendorSyncJson.id);

    // 3. Ingest inbound TAYCO email then sync Outlook reply via In-Reply-To (stripped brackets)
    const inRes = await inboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/inbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${webhookSecret}` },
        body: JSON.stringify({
          brandId: 'tayco',
          from: 'Jordan Reyes <jordan@commercialowner.test>',
          to: 'info@tayco.llc',
          subject: 'Roofing Inspection Request',
          text: 'Need roof inspection next Tuesday.',
          messageId: '<client-lead-99@commercialowner.test>',
        }),
      }),
    );
    assert.equal(inRes.status, 201);
    const inJson = await inRes.json();
    assert.equal(inJson.adminNotified, false);
    assert.equal(smtp.captured.length, 0);

    const outReplyRes = await outboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/outbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${webhookSecret}` },
        body: JSON.stringify({
          brandId: 'tayco',
          from: 'info@tayco.llc',
          fromName: 'TAYCO LLC',
          to: 'jordan@commercialowner.test',
          subject: 'Re: Roofing Inspection Request',
          text: 'Confirmed for Tuesday at 9am from Outlook.',
          messageId: 'outlook-reply-99@tayco.llc',
          inReplyTo: 'client-lead-99@commercialowner.test',
          sentAt: '2026-12-01T18:10:00Z',
        }),
      }),
    );
    assert.equal(outReplyRes.status, 201);
    const outReplyJson = await outReplyRes.json();
    assert.equal(outReplyJson.deduplicated, false);
    assert.equal(outReplyJson.attachedToSubmissionId, inJson.id);
    assert.equal(outReplyJson.item.status, 'read');
    assert.equal(outReplyJson.item.replies.length, 1);
    assert.equal(outReplyJson.item.replies[0].fromEmail, 'info@tayco.llc');
    assert.equal(smtp.captured.length, 0);

    // 4. Portal compose -> outbound webhook with bracket-stripped Message-ID deduplicates cleanly
    const portalComposeRes = await submissionsRoute.POST(
      new Request('https://tayco.test/api/admin/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test', cookie },
        body: JSON.stringify({
          mode: 'compose',
          fromChannelId: 'taysupply',
          fromEmail: 'orders@taysupply.com',
          to: 'buyer@midwest.test',
          subject: 'Portal Sent Order #500',
          body: 'Dispatched from portal admin.',
        }),
      }) as never,
    );
    assert.equal(portalComposeRes.status, 201);
    const portalComposeJson = await portalComposeRes.json();
    const portalMid = String(portalComposeJson.reply.providerId).replace(/^<|>$/g, '');
    assert.ok(portalMid.length > 0);

    const portalBridgeSyncRes = await outboundEmailRoute.POST(
      new Request('https://tayco.test/api/admin/outbound-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${webhookSecret}` },
        body: JSON.stringify({
          brandId: 'taysupply',
          from: 'orders@taysupply.com',
          to: 'buyer@midwest.test',
          subject: 'Portal Sent Order #500',
          text: 'Dispatched from portal admin.',
          messageId: portalMid,
        }),
      }),
    );
    assert.equal(portalBridgeSyncRes.status, 200);
    const portalBridgeSyncJson = await portalBridgeSyncRes.json();
    assert.equal(portalBridgeSyncJson.deduplicated, true);
    assert.equal(portalBridgeSyncJson.id, portalComposeJson.item.id);

    // 5. Verify Inbox excludes standalone outbound while Sent & Replied includes all outbound & replied threads
    const allItems = listWebsiteSubmissions(adminActor);
    assert.equal(allItems.length, 3);
    const counts = computeInboxFolderCounts(allItems);
    assert.equal(counts.all, 1); // only the inbound TAYCO thread
    assert.equal(counts.unread, 0);
    assert.equal(counts.sent, 3); // vendor-2@ outbound + portal compose + replied TAYCO thread

    const inboxVisible = allItems.filter((item) => matchesInboxFolder(item, 'all'));
    assert.deepEqual(
      inboxVisible.map((i) => i.id),
      [inJson.id],
    );
    const sentVisible = allItems.filter((item) => matchesInboxFolder(item, 'sent'));
    assert.equal(sentVisible.length, 3);
    assert.ok(sentVisible.some((i) => i.id === vendorSyncJson.id));
    assert.ok(sentVisible.some((i) => i.id === portalComposeJson.item.id));
    assert.ok(sentVisible.some((i) => i.id === inJson.id));
  } finally {
    resetAdminMailRateLimitForTests();
    database().close();
    await smtp.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
  }
});

test('classifyWebsiteSubmission flags EN/ES dev & web-agency pitches as outreach_spam without false-positiving wholesale suppliers', () => {
  const fullStackPitch = classifyWebsiteSubmission({
    id: 'sub-dev-001',
    formKind: 'email',
    senderName: 'Nawab',
    senderEmail: 'nawabhusen.s@biztechcs.com',
    summary: 'Senior Full-Stack Developer – International B2B E-Commerce Platform Development',
    payload: {
      text: 'We can provide a dedicated developer to handle your dropshipping platform build.',
    },
  });
  assert.equal(fullStackPitch.category, 'outreach_spam');
  assert.equal(fullStackPitch.isAutoAckEligible, false);

  const spanishWebPitch = classifyWebsiteSubmission({
    id: 'sub-dev-002',
    formKind: 'contact',
    senderName: 'Agencia Web',
    senderEmail: 'ventas@agenciaweb.test',
    summary: 'Ofrecemos diseño de páginas web, desarrollador web y posicionamiento SEO para su empresa.',
  });
  assert.equal(spanishWebPitch.category, 'outreach_spam');
  assert.equal(spanishWebPitch.isAutoAckEligible, false);

  const wholesaleSupplier = classifyWebsiteSubmission({
    id: 'sub-wholesale-003',
    formKind: 'email',
    senderName: 'Ariane',
    senderEmail: 'ariane@apollotools.com',
    summary: 'RE: Wholesale Contact Form — Dealer Account Application',
    payload: {
      text: 'Do you sell on Amazon or Shopify? Please review our wholesale dealer program terms.',
    },
  });
  assert.notEqual(wholesaleSupplier.category, 'outreach_spam');

  // TAYCO extended outreach: business consultant, cold insurance offer, and funding program -> outreach_spam
  const consultantPitch = classifyWebsiteSubmission({
    id: 'sub-consult-004',
    formKind: 'email',
    senderName: 'Growth Partner',
    senderEmail: 'growth@advisory.test',
    summary: 'Business Consultant — Fractional CFO & Management Consulting',
    payload: { text: 'We help contractors scale with management consulting and executive coaching.' },
  });
  assert.equal(consultantPitch.category, 'outreach_spam');
  assert.equal(consultantPitch.isAutoAckEligible, false);

  const coldInsurancePitch = classifyWebsiteSubmission({
    id: 'sub-ins-cold-005',
    formKind: 'email',
    senderName: 'Broker',
    senderEmail: 'quotes@coldbroker.test',
    summary: 'Commercial Insurance Quote for TAYCO LLC',
    payload: { text: 'Compare commercial insurance rates and save on your business insurance.' },
  });
  assert.equal(coldInsurancePitch.category, 'outreach_spam');
  assert.equal(coldInsurancePitch.isAutoAckEligible, false);

  const fundingPitch = classifyWebsiteSubmission({
    id: 'sub-fund-006',
    formKind: 'email',
    senderName: 'Capital Desk',
    senderEmail: 'desk@fastcapital.test',
    summary: 'Pre-Approved for $250,000 Business Funding & Working Capital Program',
    payload: { text: 'Programa de fondeo con capital de trabajo y merchant cash advance.' },
  });
  assert.equal(fundingPitch.category, 'outreach_spam');
  assert.equal(fundingPitch.isAutoAckEligible, false);

  // Active insurance policy renewal / legal claim MUST NOT be marked outreach_spam
  const activePolicyRenewal = classifyWebsiteSubmission({
    id: 'sub-ins-active-007',
    formKind: 'email',
    senderName: 'Active Carrier',
    senderEmail: 'billing@activecarrier.test',
    summary: 'Policy #GL-994120 Renewal Notice — Commercial Insurance Quote Summary',
    payload: {
      text: 'Your active policy renewal notice and billing statement are ready. Policy Number: GL-994120. Autopay scheduled.',
    },
  });
  assert.notEqual(activePolicyRenewal.category, 'outreach_spam');

  // Automated alerts (Google Alerts, Glassdoor, ZipRecruiter) must NOT escalate to Client Lead HIGH
  const googleAlert = classifyWebsiteSubmission({
    id: 'sub-galert-008',
    formKind: 'email',
    senderName: 'Google Alerts',
    senderEmail: 'googlealerts-noreply@google.com',
    summary: 'Alerta de Google: commercial roofing WI — Midwest Diversified Inc Offers Seasonal Guidance on Commercial Roof Repair',
  });
  assert.equal(googleAlert.category, 'outreach_spam');
  assert.equal(googleAlert.priority, 'low');
  assert.equal(googleAlert.isAutoAckEligible, false);

  const jobAlert = classifyWebsiteSubmission({
    id: 'sub-glassdoor-009',
    formKind: 'email',
    senderName: 'Empleos de Glassdoor',
    senderEmail: 'noreply@glassdoor.com',
    summary: 'M.M. Schranz Roofing tiene una oportunidad para ti.',
  });
  assert.equal(jobAlert.category, 'outreach_spam');
  assert.equal(jobAlert.isAutoAckEligible, false);
});

test('Gmail/Outlook bidirectional threading: inbound replies chain onto Sent threads, resurface Inbox+Unread, chain In-Reply-To/References, support reply attachments & retroactive DB consolidation', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-thread-chain-'));
  const prevEnv = {
    TAYCO_ERP_DB_PATH: process.env.TAYCO_ERP_DB_PATH,
    TAYCO_AUTH_DB_PATH: process.env.TAYCO_AUTH_DB_PATH,
    TAYCO_DATA_ENCRYPTION_KEY: process.env.TAYCO_DATA_ENCRYPTION_KEY,
    TAYCO_SESSION_SECRET: process.env.TAYCO_SESSION_SECRET,
    TAYCO_PASSWORD_PEPPER: process.env.TAYCO_PASSWORD_PEPPER,
    TAYCO_APP_URL: process.env.TAYCO_APP_URL,
    TAYCO_PUBLIC_TENANT_ID: process.env.TAYCO_PUBLIC_TENANT_ID,
    TAYCO_INBOUND_WEBHOOK_SECRET: process.env.TAYCO_INBOUND_WEBHOOK_SECRET,
    TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY: process.env.TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY,
    STALWART_SMTP_HOST: process.env.STALWART_SMTP_HOST,
    STALWART_SMTP_PORT: process.env.STALWART_SMTP_PORT,
    STALWART_SMTP_TLS: process.env.STALWART_SMTP_TLS,
    STALWART_SMTP_TLS_MODE: process.env.STALWART_SMTP_TLS_MODE,
    STALWART_SMTP_USER: process.env.STALWART_SMTP_USER,
    STALWART_SMTP_PASS: process.env.STALWART_SMTP_PASS,
    TAYSUPPLY_SMTP_USER: process.env.TAYSUPPLY_SMTP_USER,
    TAYSUPPLY_SMTP_PASS: process.env.TAYSUPPLY_SMTP_PASS,
  };

  const smtp = await startMockSmtpServer();
  resetAdminMailRateLimitForTests();

  try {
    process.env.TAYCO_ERP_DB_PATH = path.join(dir, 'erp.sqlite');
    process.env.TAYCO_AUTH_DB_PATH = path.join(dir, 'auth.sqlite');
    process.env.TAYCO_DATA_ENCRYPTION_KEY = randomBytes(32).toString('hex');
    process.env.TAYCO_SESSION_SECRET = randomBytes(32).toString('hex');
    process.env.TAYCO_PASSWORD_PEPPER = randomBytes(16).toString('hex');
    process.env.TAYCO_APP_URL = 'https://tayco.llc';
    process.env.TAYCO_PUBLIC_TENANT_ID = 'tayco_llc';
    process.env.TAYCO_INBOUND_WEBHOOK_SECRET = 'thread-webhook-secret-999';
    process.env.TAYCO_INBOUND_EMAIL_ADMIN_NOTIFY = 'off';
    process.env.STALWART_SMTP_HOST = '127.0.0.1';
    process.env.STALWART_SMTP_PORT = String(smtp.port);
    process.env.STALWART_SMTP_TLS = 'none';
    process.env.STALWART_SMTP_TLS_MODE = 'none';
    process.env.STALWART_SMTP_USER = 'info@tayco.llc';
    process.env.STALWART_SMTP_PASS = 'tayco-pass-test';
    process.env.TAYSUPPLY_SMTP_USER = 'info@taysupply.com';
    process.env.TAYSUPPLY_SMTP_PASS = 'test-pass';

    const tenantId = 'tayco_llc';
    const adminPassword = 'Strong-Admin-Password-2026!';
    await auth.provisionAdmin('admin@tayco.llc', adminPassword);
    const adminActor: Actor = {
      id: 'admin-thread-test',
      email: 'admin@tayco.llc',
      role: 'admin',
      tenantId,
      projectIds: [],
    };
    const login = await auth.signIn('admin@tayco.llc', adminPassword);
    const sessionCookie = `tayco_session=${encodeURIComponent(login.cookie)}`;

    // 1. Outbound email synced from Sent (e.g. vendors@taysupply.com -> supplier@mrcool.test)
    const sentReq = new Request('https://tayco.llc/api/admin/outbound-email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer thread-webhook-secret-999',
      },
      body: JSON.stringify({
        brandId: 'taysupply',
        from: 'vendors@taysupply.com',
        fromName: 'TaySupply Vendors',
        to: 'dealer@mrcool.test',
        subject: 'TAY Supply International Commerce',
        text: 'Hello MRCOOL team, we would like to open a wholesale dealer account.',
        messageId: '<sent-root-001@taysupply.com>',
        sentAt: '2026-12-01T10:00:00.000Z',
      }),
    });
    const sentRes = await outboundEmailRoute.POST(sentReq);
    assert.equal(sentRes.status, 201);
    const sentData = (await sentRes.json()) as { id: string; item: ReturnType<typeof listWebsiteSubmissions>[number] };
    const threadId = sentData.id;

    // Before reply: standalone outbound sits ONLY in Sent & Replied (not Inbox/Unread), and buildConversationMessages deduplicates root
    assert.equal(matchesInboxFolder(sentData.item, 'sent'), true);
    assert.equal(matchesInboxFolder(sentData.item, 'all'), false);
    assert.equal(matchesInboxFolder(sentData.item, 'unread'), false);
    assert.equal(buildConversationMessages(sentData.item).length, 1);

    // Also add an unrelated newer inbound email so we verify lastActivityAt sorting brings our replied thread back to top!
    ingestInboundWebsiteEmail({
      brandId: 'taysupply',
      from: 'other@example.test',
      to: 'info@taysupply.com',
      subject: 'Unrelated middle inquiry',
      text: 'Checking availability.',
      messageId: '<middle-other@example.test>',
      receivedAt: '2026-12-02T10:00:00.000Z',
    });

    // 2. Supplier REPLIES via POST /api/admin/inbound-email with In-Reply-To referencing our sent Message-ID + clean PDF attachment
    const cleanPdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8');
    const inboundReplyReq = new Request('https://tayco.llc/api/admin/inbound-email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer thread-webhook-secret-999',
      },
      body: JSON.stringify({
        brandId: 'taysupply',
        from: 'dealer@mrcool.test',
        fromName: 'MRCOOL Dealer Desk',
        to: 'vendors@taysupply.com',
        subject: 'Re: TAY Supply International Commerce',
        text: 'Thanks for reaching out! Attached is our wholesale dealer application PDF.',
        messageId: '<supplier-reply-002@mrcool.test>',
        inReplyTo: '<sent-root-001@taysupply.com>',
        references: '<sent-root-001@taysupply.com>',
        receivedAt: '2026-12-03T09:00:00.000Z',
        attachments: [
          {
            filename: 'MRCOOL-Dealer-App.pdf',
            contentType: 'application/pdf',
            contentBase64: cleanPdfBuf.toString('base64'),
          },
        ],
      }),
    });
    const inboundReplyRes = await inboundEmailRoute.POST(inboundReplyReq);
    assert.equal(inboundReplyRes.status, 201);
    const inboundReplyData = (await inboundReplyRes.json()) as {
      id: string;
      attachedToSubmissionId: string | null;
      item: ReturnType<typeof listWebsiteSubmissions>[number];
    };

    // Must chain onto the ORIGINAL sent thread (NO separate disconnected submission created!)
    assert.equal(inboundReplyData.id, threadId);
    assert.equal(inboundReplyData.attachedToSubmissionId, threadId);
    assert.equal(inboundReplyData.item.status, 'unread');
    assert.equal(hasInboundMessages(inboundReplyData.item), true);
    assert.equal(hasOutboundMessages(inboundReplyData.item), true);
    assert.equal(matchesInboxFolder(inboundReplyData.item, 'all'), true);
    assert.equal(matchesInboxFolder(inboundReplyData.item, 'unread'), true);
    assert.equal(matchesInboxFolder(inboundReplyData.item, 'sent'), true);

    const msgsAfterFirstReply = buildConversationMessages(inboundReplyData.item);
    assert.equal(msgsAfterFirstReply.length, 2);
    assert.equal(msgsAfterFirstReply[0].direction, 'outbound');
    assert.equal(msgsAfterFirstReply[1].direction, 'inbound');
    assert.equal(msgsAfterFirstReply[1].fromEmail, 'dealer@mrcool.test');
    assert.equal(getThreadLastActivityAt(inboundReplyData.item), '2026-12-03T09:00:00.000Z');

    // Thread must jump to #1 in listWebsiteSubmissions because lastActivityAt (Dec 3) > middle email (Dec 2)
    const listed = listWebsiteSubmissions(adminActor);
    assert.equal(listed.length, 2);
    assert.equal(listed[0].id, threadId);

    // Clean PDF attachment attached to chained inbound reply MUST be downloadable via attachment route
    const replyAttId = msgsAfterFirstReply[1].attachments?.[0]?.id;
    assert.ok(replyAttId, 'Expected stored attachment ID on chained inbound reply');
    const dlReq = new Request(
      `https://tayco.llc/api/admin/submissions/attachments/${threadId}/${replyAttId}`,
      { method: 'GET', headers: { cookie: sessionCookie } },
    );
    const dlRes = await attachmentDownloadRoute.GET(dlReq as never, {
      params: Promise.resolve({ submissionId: threadId, attachmentId: replyAttId }),
    });
    assert.equal(dlRes.status, 200);
    const dlBytes = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(dlBytes.toString('utf8'), cleanPdfBuf.toString('utf8'));

    // 3. Admin replies again from portal -> SMTP headers MUST set In-Reply-To to <supplier-reply-002@mrcool.test> and include BOTH IDs in References!
    const adminReplyReq = new Request('https://tayco.llc/api/admin/submissions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://tayco.llc',
        cookie: sessionCookie,
      },
      body: JSON.stringify({
        mode: 'reply',
        id: threadId,
        brandId: 'taysupply',
        fromEmail: 'vendors@taysupply.com',
        to: 'dealer@mrcool.test',
        subject: 'Re: TAY Supply International Commerce',
        body: 'Received the PDF, sending back our signed W-9 and resale certificate today.',
      }),
    });
    const adminReplyRes = await submissionsRoute.POST(adminReplyReq as never);
    assert.equal(adminReplyRes.status, 200);
    assert.equal(smtp.captured.length, 1);
    const rawSmtp = smtp.captured[0].rawData;
    assert.match(rawSmtp, /In-Reply-To:\s*<supplier-reply-002@mrcool\.test>/i);
    assert.match(
      rawSmtp,
      /References:\s*<sent-root-001@taysupply\.com>\s+<supplier-reply-002@mrcool\.test>/i,
    );

    // 4. Supplier replies again WITHOUT In-Reply-To/References (Re: subject + exact counterparty fallback)
    const fallbackReply = ingestInboundWebsiteEmail({
      brandId: 'taysupply',
      from: 'dealer@mrcool.test',
      fromName: 'MRCOOL Dealer Desk',
      to: 'vendors@taysupply.com',
      subject: 'RE: TAY Supply International Commerce',
      text: 'Awesome, account approved! Here is your wholesale portal link.',
      messageId: '<supplier-reply-004-no-irt@mrcool.test>',
      receivedAt: new Date(Date.now() + 60_000).toISOString(),
    });
    assert.equal(fallbackReply.id, threadId);
    assert.equal(fallbackReply.attachedToSubmissionId, threadId);
    const fourTurnMsgs = buildConversationMessages(fallbackReply);
    assert.equal(fourTurnMsgs.length, 4);
    assert.deepEqual(
      fourTurnMsgs.map((m) => m.direction),
      ['outbound', 'inbound', 'outbound', 'inbound'],
    );

    // Verify folder counts reflect the unified 2-way thread in BOTH Inbox and Sent & Replied
    const folderCounts = computeInboxFolderCounts(listWebsiteSubmissions(adminActor));
    assert.equal(folderCounts.all, 2);
    assert.equal(folderCounts.sent, 1);

    // 4b. Quarantine escalation on chained inbound reply: malicious PDF reply attached to a clean sent thread MUST escalate verdict & block download (403)
    const maliciousPdfBuf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj\n%%EOF\n',
      'utf8',
    );
    const badReplyReq = new Request('https://tayco.llc/api/admin/inbound-email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer thread-webhook-secret-999',
      },
      body: JSON.stringify({
        brandId: 'taysupply',
        from: 'dealer@mrcool.test',
        fromName: 'MRCOOL Dealer Desk',
        to: 'vendors@taysupply.com',
        subject: 'Re: TAY Supply International Commerce',
        text: 'Please open the attached invoice.',
        messageId: '<supplier-reply-005-badpdf@mrcool.test>',
        inReplyTo: '<supplier-reply-004-no-irt@mrcool.test>',
        receivedAt: new Date(Date.now() + 120_000).toISOString(),
        attachments: [
          {
            filename: 'Invoice.pdf',
            contentType: 'application/pdf',
            contentBase64: maliciousPdfBuf.toString('base64'),
          },
        ],
      }),
    });
    const badReplyRes = await inboundEmailRoute.POST(badReplyReq);
    assert.equal(badReplyRes.status, 201);
    const badReplyData = (await badReplyRes.json()) as {
      id: string;
      attachedToSubmissionId: string | null;
      item: ReturnType<typeof listWebsiteSubmissions>[number];
    };
    assert.equal(badReplyData.id, threadId);
    assert.equal(badReplyData.attachedToSubmissionId, threadId);
    assert.equal(badReplyData.item.threatAssessment.verdict, 'quarantined');
    assert.equal(matchesInboxFolder(badReplyData.item, 'threats'), true);
    const badAttId = badReplyData.item.replies.at(-1)?.attachments?.[0]?.id;
    assert.ok(badAttId);
    const blockedDlReq = new Request(
      `https://tayco.llc/api/admin/submissions/attachments/${threadId}/${badAttId}`,
      { method: 'GET', headers: { cookie: sessionCookie } },
    );
    const blockedDlRes = await attachmentDownloadRoute.GET(blockedDlReq as never, {
      params: Promise.resolve({ submissionId: threadId, attachmentId: badAttId }),
    });
    assert.equal(blockedDlRes.status, 403);

    // 5. Retroactive DB consolidation test: simulate legacy already-split rows in SQLite with real distinct encrypted payloads and verify consolidateSplitEmailThreads merges them idempotently!
    const db = database();
    const legacyParentRes = await outboundEmailRoute.POST(
      new Request('https://tayco.llc/api/admin/outbound-email', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer thread-webhook-secret-999',
        },
        body: JSON.stringify({
          brandId: 'taysupply',
          from: 'vendors@taysupply.com',
          fromName: 'TaySupply Vendors',
          to: 'sales@promarine.test',
          subject: 'Pro Marine Dealer Account',
          text: 'Original sent inquiry to Pro Marine.',
          messageId: '<legacy-sent-pm-1@taysupply.com>',
          sentAt: '2026-11-28T08:00:00.000Z',
        }),
      }),
    );
    assert.equal(legacyParentRes.status, 201);
    const legacyParentId = ((await legacyParentRes.json()) as { id: string }).id;

    // Ingest two separate standalone inbound rows (without inReplyTo so they stay split initially), then backfill their legacy in_reply_to headers directly in SQLite as they existed pre-fix
    const legacyChild1 = ingestInboundWebsiteEmail({
      brandId: 'taysupply',
      from: 'sales@promarine.test',
      fromName: 'Pro Marine',
      to: 'vendors@taysupply.com',
      subject: 'Pro Marine Dealer Account',
      text: 'First inbound reply from Pro Marine.',
      messageId: '<legacy-reply-pm-2@promarine.test>',
      receivedAt: '2026-11-28T12:00:00.000Z',
    });
    const legacyChild2 = ingestInboundWebsiteEmail({
      brandId: 'taysupply',
      from: 'sales@promarine.test',
      fromName: 'Pro Marine',
      to: 'vendors@taysupply.com',
      subject: 'Pro Marine Dealer Account',
      text: 'Second follow-up from Pro Marine.',
      messageId: '<legacy-reply-pm-3@promarine.test>',
      receivedAt: '2026-11-28T15:00:00.000Z',
    });
    const legacyChild1Id = legacyChild1.id;
    const legacyChild2Id = legacyChild2.id;
    assert.notEqual(legacyChild1Id, legacyParentId);
    assert.notEqual(legacyChild2Id, legacyParentId);

    db.prepare('UPDATE website_submissions SET in_reply_to=?, is_starred=1 WHERE id=?').run(
      '<legacy-sent-pm-1@taysupply.com>',
      legacyChild1Id,
    );
    db.prepare('UPDATE website_submissions SET in_reply_to=? WHERE id=?').run(
      '<legacy-reply-pm-2@promarine.test>',
      legacyChild2Id,
    );

    const merged = consolidateSplitEmailThreads(db);
    assert.equal(merged, 2);

    // Must be idempotent on re-run
    assert.equal(consolidateSplitEmailThreads(db), 0);

    const consolidated = getWebsiteSubmissionById(adminActor, legacyParentId);
    assert.ok(consolidated);
    assert.equal(consolidated.status, 'unread');
    assert.equal(consolidated.isStarred, true);
    assert.equal(getWebsiteSubmissionById(adminActor, legacyChild1Id), null);
    assert.equal(getWebsiteSubmissionById(adminActor, legacyChild2Id), null);
    const consolidatedMsgs = buildConversationMessages(consolidated);
    assert.equal(consolidatedMsgs.length, 3);
    assert.deepEqual(
      consolidatedMsgs.map((m) => m.direction),
      ['outbound', 'inbound', 'inbound'],
    );
  } finally {
    await smtp.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows SQLite file handles may stay open until process exit
    }
  }
});
