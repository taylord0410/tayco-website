import 'tsx/cjs';
import { register } from 'tsx/esm/api';

register();

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const mailer = await import('../lib/stalwart-mailer.ts');
const notifications = await import('../lib/notifications.ts');
const esign = await import('../lib/esign.ts');
const erp = await import('../lib/erp.ts');
const auth = await import('../lib/auth.ts');
const signaturesRoute = await import('../app/api/signatures/route.ts');
const signaturesPdfRoute = await import('../app/api/signatures/pdf/route.ts');
const signaturesWebhookRoute = await import('../app/api/signatures/webhook/route.ts');
const passwordResetRoute = await import('../app/api/auth/password-reset/route.ts');
const sessionRoute = await import('../app/api/auth/session/route.ts');

function startMockSmtpServer(options = {}) {
  const captured = [];
  const authAttempts = [];

  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let dataLines = [];
    let current = { mailFrom: '', rcptTo: [], rawData: '', ehlo: '' };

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
            const unstuffed = dataLines.map((l) => (l.startsWith('..') ? l.slice(1) : l)).join('\r\n');
            current.rawData = unstuffed;
            dataLines = [];
            if (options.rejectData) {
              socket.write('554 5.7.1 Message rejected by test policy\r\n');
            } else {
              captured.push({ ...current });
              socket.write(`250 2.0.0 Ok: queued as Q-${captured.length}\r\n`);
            }
          } else {
            dataLines.push(line);
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO ') || upper.startsWith('HELO ')) {
          current.ehlo = line.slice(5).trim();
          const caps = ['250-stalwart.tayco.test', '250-SIZE 52428800'];
          if (options.advertiseStartTls) caps.push('250-STARTTLS');
          caps.push('250 AUTH PLAIN');
          socket.write(caps.join('\r\n') + '\r\n');
        } else if (upper.startsWith('AUTH PLAIN ')) {
          const decoded = Buffer.from(line.slice(11).trim(), 'base64').toString('utf8');
          authAttempts.push(decoded);
          if (options.expectedAuth && decoded !== options.expectedAuth) {
            socket.write('535 5.7.8 Authentication credentials invalid\r\n');
          } else {
            socket.write('235 2.7.0 Authentication successful\r\n');
          }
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

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        port: addr.port,
        captured,
        authAttempts,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}

function assertValidPdf14(pdfBuffer) {
  const text = pdfBuffer.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF must begin with %PDF-1.4');
  assert.ok(text.endsWith('%%EOF\n'), 'PDF must end with %%EOF\\n');

  const startxrefMatch = text.match(/startxref\n(\d+)\n%%EOF\n$/);
  assert.ok(startxrefMatch, 'PDF must contain startxref pointer before %%EOF');
  const xrefOffset = Number(startxrefMatch[1]);
  assert.ok(Number.isInteger(xrefOffset) && xrefOffset > 0);

  const xrefTail = pdfBuffer.subarray(xrefOffset).toString('latin1');
  assert.ok(xrefTail.startsWith('xref\n'), 'startxref must point directly to xref table');

  const headerLine = xrefTail.match(/^xref\n0 (\d+)\n/);
  assert.ok(headerLine, 'xref must declare object count');
  const objectCount = Number(headerLine[1]);
  assert.ok(objectCount >= 7, 'PDF must contain catalog, pages, fonts, info, content, and page objects');

  const entryLines = xrefTail.split('\n').slice(2, 2 + objectCount);
  assert.equal(entryLines.length, objectCount);
  assert.equal(entryLines[0], '0000000000 65535 f ');

  for (let objId = 1; objId < objectCount; objId++) {
    const match = entryLines[objId].match(/^(\d{10}) 00000 n $/);
    assert.ok(match, `xref entry ${objId} must be valid 20-byte in-use entry`);
    const offset = Number(match[1]);
    const actualPrefix = pdfBuffer.subarray(offset, offset + `${objId} 0 obj\n`.length).toString('latin1');
    assert.equal(actualPrefix, `${objId} 0 obj\n`, `Object ${objId} must start at exact xref byte offset`);
  }
}

test('RFC-5322 message builder, dot-stuffing, header injection defense, and live SMTP client', async () => {
  const built = mailer.buildRfc5322Message({
    from: 'TAYCO Portal <noreply@taycollc.com>',
    to: ['client@example.test', 'ops@example.test'],
    subject: 'Contract Ready — Phase 1',
    text: 'Line 1\n.Leading dot\n..Double dot\n.\nEnd',
    date: '2026-11-19T23:04:03Z',
    messageId: 'deterministic-msg-1@taycollc.com',
  });

  assert.equal(built.messageId, '<deterministic-msg-1@taycollc.com>');
  assert.equal(built.envelopeFrom, 'noreply@taycollc.com');
  assert.deepEqual(built.recipients, ['client@example.test', 'ops@example.test']);
  assert.match(built.raw, /^Date: Thu, 19 Nov 2026 23:04:03 \+0000\r\n/);
  assert.match(built.raw, /Message-ID: <deterministic-msg-1@taycollc\.com>\r\n/);
  assert.match(built.raw, /Content-Type: text\/plain; charset=utf-8\r\n/);
  assert.match(built.raw, /Subject: =\?UTF-8\?B\?.*\?=\r\n/);

  const stuffed = mailer.dotStuffSmtpData(built.raw);
  assert.ok(stuffed.includes('\r\n..Leading dot\r\n...Double dot\r\n..\r\nEnd\r\n'));

  assert.throws(
    () =>
      mailer.buildRfc5322Message({
        from: 'noreply@taycollc.com',
        to: 'victim@example.test\r\nBcc: evil@attacker.test',
        subject: 'Clean',
        text: 'Body',
      }),
    (err) => err instanceof mailer.StalwartMailerError && err.code === 'INVALID_HEADER',
  );

  const mock = await startMockSmtpServer({ expectedAuth: '\0mailer@taycollc.com\0s3cr3t-pass' });
  try {
    const result = await mailer.sendStalwartEmail({
      to: 'signer@example.test',
      subject: 'Stalwart Direct Delivery Test',
      text: 'Hello\n.Dot line here\nFinal line',
      messageId: 'smtp-live-1@taycollc.com',
      config: {
        host: '127.0.0.1',
        port: mock.port,
        user: 'mailer@taycollc.com',
        pass: 's3cr3t-pass',
        tlsMode: 'none',
        from: 'noreply@taycollc.com',
      },
    });

    assert.equal(result.accepted, true);
    assert.equal(result.provider, 'stalwart');
    assert.equal(result.queueId, 'Q-1');
    assert.equal(result.messageId, '<smtp-live-1@taycollc.com>');
    assert.equal(mock.authAttempts[0], '\0mailer@taycollc.com\0s3cr3t-pass');
    assert.equal(mock.captured.length, 1);
    assert.equal(mock.captured[0].mailFrom, '<noreply@taycollc.com>');
    assert.deepEqual(mock.captured[0].rcptTo, ['<signer@example.test>']);
    assert.ok(mock.captured[0].rawData.includes('\r\n.Dot line here\r\n'));

    await assert.rejects(
      mailer.sendStalwartEmail({
        to: 'signer@example.test',
        subject: 'Bad Auth',
        text: 'Body',
        config: {
          host: '127.0.0.1',
          port: mock.port,
          user: 'mailer@taycollc.com',
          pass: 'wrong-pass',
          tlsMode: 'none',
          from: 'noreply@taycollc.com',
        },
      }),
      (err) => err instanceof mailer.StalwartMailerError && err.smtpCode === 535,
    );

    await assert.rejects(
      mailer.sendStalwartEmail({
        to: 'signer@example.test',
        subject: 'Missing Required STARTTLS',
        text: 'Body',
        config: {
          host: '127.0.0.1',
          port: mock.port,
          tlsMode: 'starttls',
          from: 'noreply@taycollc.com',
        },
      }),
      (err) => err instanceof mailer.StalwartMailerError && err.code === 'SMTP_STARTTLS_UNAVAILABLE',
    );
  } finally {
    await mock.close();
  }
});

test('ESIGN lifecycle (create -> consent -> sign -> verify -> PDF 1.4), preconditions, and 1-byte tamper detection', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-esign-'));
  const erpDbPath = path.join(dir, 'erp.sqlite');
  const prevEnv = {
    TAYCO_ERP_DB_PATH: process.env.TAYCO_ERP_DB_PATH,
    TAYCO_SESSION_SECRET: process.env.TAYCO_SESSION_SECRET,
  };
  process.env.TAYCO_ERP_DB_PATH = erpDbPath;
  process.env.TAYCO_SESSION_SECRET = randomBytes(48).toString('hex');

  try {
    const offerHash = createHash('sha256').update('TAYCO-OFFER-2026-84500-USD').digest('hex');
    const contractText = [
      'ROOFING TURNKEY SERVICES AGREEMENT',
      'Scope: Full TPO membrane replacement, parapet flashing, and 20-year NDL warranty.',
      'Contract Price: $84,500.00 USD payable upon milestone inspection.',
    ].join('\n');

    const env = esign.createEnvelope({
      recordId: 'proposal-1001',
      recordKind: 'proposal',
      title: 'Turnkey Roof Replacement Agreement #1001',
      signerName: 'Jane Contractor',
      signerEmail: 'Jane@Example.Test',
      canonicalText: contractText,
      offerCommitmentHash: offerHash,
      actorId: 'admin-1',
    });

    assert.equal(env.status, 'pending_consent');
    assert.equal(env.immutableLocked, false);
    assert.equal(env.signerEmail, 'jane@example.test');
    assert.equal(env.auditTrail.length, 1);
    assert.equal(env.auditTrail[0].event, 'envelope.created');

    const preVerify = esign.verifyEnvelope(env.id);
    assert.equal(preVerify.valid, true);
    assert.equal(preVerify.checks.preSignSha256, true);
    assert.equal(preVerify.checks.consentPresent, false);

    const strokeHash = createHash('sha256').update('vector-stroke-payload-v1').digest('hex');

    // Missing ESIGN consent must fail before signing.
    assert.throws(
      () =>
        esign.signEnvelope({
          envelopeId: env.id,
          signerName: 'Jane Contractor',
          signatureStrokeSha256: strokeHash,
          secondFactorMethod: 'email_otp',
          secondFactorReceipt: 'otp-receipt-99281',
          expectedOfferHash: offerHash,
          ipAddr: '203.0.113.10',
        }),
      (err) => err instanceof esign.EsignError && err.status === 412,
    );

    const consented = esign.recordConsent({
      envelopeId: env.id,
      ipAddr: '203.0.113.10',
      userAgent: 'TaycoTestBrowser/1.0',
      consentVersion: 'ESIGN-UETA-2026-v1',
      actorId: 'jane@example.test',
    });
    assert.equal(consented.status, 'consented');
    assert.equal(consented.auditTrail.length, 2);

    // Mismatched offer commitment hash must reject signing.
    assert.throws(
      () =>
        esign.signEnvelope({
          envelopeId: env.id,
          signerName: 'Jane Contractor',
          signatureStrokeSha256: strokeHash,
          secondFactorMethod: 'email_otp',
          secondFactorReceipt: 'otp-receipt-99281',
          expectedOfferHash: createHash('sha256').update('TAMPERED-OFFER').digest('hex'),
          ipAddr: '203.0.113.10',
        }),
      (err) => err instanceof esign.EsignError && err.status === 409,
    );

    const sealed = esign.signEnvelope({
      envelopeId: env.id,
      signerName: 'Jane Contractor',
      signatureStrokeSha256: strokeHash,
      secondFactorMethod: 'email_otp',
      secondFactorReceipt: 'otp-receipt-99281',
      expectedOfferHash: offerHash,
      ipAddr: '203.0.113.10',
      actorId: 'jane@example.test',
    });

    assert.equal(sealed.status, 'signed');
    assert.equal(sealed.immutableLocked, true);
    assert.equal(sealed.hasSealedPdf, true);
    assert.ok(sealed.postSignSha256);
    assert.ok(sealed.sealHmac);
    assert.equal(sealed.auditTrail.length, 3);

    // Re-signing or modifying consent after immutable lock must fail.
    assert.throws(
      () =>
        esign.signEnvelope({
          envelopeId: env.id,
          signerName: 'Jane Contractor',
          signatureStrokeSha256: strokeHash,
          secondFactorMethod: 'email_otp',
          secondFactorReceipt: 'otp-receipt-99281',
          expectedOfferHash: offerHash,
          ipAddr: '203.0.113.10',
        }),
      (err) => err instanceof esign.EsignError && err.status === 409,
    );

    const verified = esign.verifyEnvelope(env.id);
    assert.equal(verified.valid, true);
    assert.equal(verified.checks.preSignSha256, true);
    assert.equal(verified.checks.auditChain, true);
    assert.equal(verified.checks.consentPresent, true);
    assert.equal(verified.checks.pdfIntegrity, true);
    assert.equal(verified.checks.postSignSha256, true);
    assert.equal(verified.checks.sealHmac, true);

    const pdf = esign.getSealedPdf(env.id);
    assertValidPdf14(pdf);
    const pdfLatin1 = pdf.toString('latin1');
    assert.ok(pdfLatin1.includes(env.id));
    assert.ok(pdfLatin1.includes('ROOFING TURNKEY SERVICES AGREEMENT'));
    assert.ok(pdfLatin1.includes('ESIGN-UETA-2026-v1'));

    // 1-byte mutation in sealed_pdf BLOB must be detected!
    const rawDb = new DatabaseSync(erpDbPath);
    try {
      const tamperedPdf = Buffer.from(pdf);
      const targetIdx = Math.floor(tamperedPdf.byteLength / 2);
      tamperedPdf[targetIdx] = tamperedPdf[targetIdx] ^ 0x01;
      rawDb.prepare('UPDATE signature_envelopes SET sealed_pdf=? WHERE id=?').run(new Uint8Array(tamperedPdf), env.id);

      const tamperPdfVerify = esign.verifyEnvelope(env.id);
      assert.equal(tamperPdfVerify.valid, false);
      assert.equal(tamperPdfVerify.checks.pdfIntegrity, false);
      assert.ok(tamperPdfVerify.failures.includes('sealed_pdf_sha256_mismatch'));
      assert.throws(() => esign.getSealedPdf(env.id), /integrity/);

      // Restore PDF, mutate 1 byte of canonical_text -> detected via pre_sign_sha256!
      rawDb
        .prepare('UPDATE signature_envelopes SET sealed_pdf=?, canonical_text=? WHERE id=?')
        .run(new Uint8Array(pdf), `${contractText.slice(0, -1)}!`, env.id);
      const tamperTextVerify = esign.verifyEnvelope(env.id);
      assert.equal(tamperTextVerify.valid, false);
      assert.equal(tamperTextVerify.checks.preSignSha256, false);
      assert.ok(tamperTextVerify.failures.includes('pre_sign_sha256_mismatch'));
    } finally {
      rawDb.close();
    }
  } finally {
    erp.database().close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('End-to-end HTTP routes: /api/signatures, /api/signatures/pdf, /api/signatures/webhook, notifications, and /api/auth/password-reset', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-e2e-'));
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
    'TAYCO_NOTIFY_EMAIL',
    'DOCUSEAL_WEBHOOK_SECRET',
  ];
  const prevEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

  process.env.TAYCO_ERP_DB_PATH = erpDbPath;
  process.env.TAYCO_AUTH_DB_PATH = authDbPath;
  process.env.TAYCO_SESSION_SECRET = randomBytes(48).toString('hex');
  process.env.TAYCO_APP_URL = 'https://tayco.test';
  process.env.STALWART_SMTP_HOST = '127.0.0.1';
  process.env.STALWART_SMTP_PORT = String(smtp.port);
  process.env.STALWART_SMTP_TLS = 'none';
  process.env.TAYCO_EMAIL_FROM = 'noreply@taycollc.com';
  process.env.TAYCO_NOTIFY_EMAIL = 'admin-alerts@taycollc.com';
  process.env.DOCUSEAL_WEBHOOK_SECRET = 'docuseal-webhook-secret-key-0123456789';

  try {
    const initialPassword = 'Initial-Tayco-Password-2026!';
    await auth.provisionAdmin('admin@taycollc.com', initialPassword);
    const loginResult = await auth.signIn('admin@taycollc.com', initialPassword);
    const adminCookie = `tayco_session=${encodeURIComponent(loginResult.cookie)}`;

    // 1. Notifications via Stalwart primary transport
    const notifCfg = notifications.notificationConfiguration();
    assert.equal(notifCfg.configured, true);
    assert.equal(notifCfg.transport, 'stalwart');
    erp.submitWebsite('estimate', { fullName: 'Stalwart Prospect', email: 'prospect@example.test' }, randomUUID());
    const notifResult = await notifications.processNotifications(loginResult.actor);
    assert.equal(notifResult.delivered, 1);
    assert.equal(smtp.captured.length, 1);
    assert.deepEqual(smtp.captured[0].rcptTo, ['<admin-alerts@taycollc.com>']);

    // 2. HTTP /api/signatures boundary + full signing + PDF download
    assert.equal((await signaturesRoute.GET(new Request('https://tayco.test/api/signatures'))).status, 401);

    const offerHash = createHash('sha256').update('http-offer-v1').digest('hex');
    const postSig = (body, origin = 'https://tayco.test') =>
      signaturesRoute.POST(
        new Request('https://tayco.test/api/signatures', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', origin, cookie: adminCookie },
          body: JSON.stringify(body),
        }),
      );

    assert.equal(
      (await postSig({ action: 'create' }, 'https://evil.test')).status,
      403,
      'Cross-origin POST must be rejected',
    );

    const createRes = await postSig({
      action: 'create',
      recordId: 'proj-501',
      recordKind: 'proposal',
      title: 'Master Subcontract #501',
      signerName: 'Admin Signer',
      signerEmail: 'signer@taycollc.com',
      canonicalText: 'Binding Master Subcontract Terms for Project 501.',
      offerCommitmentHash: offerHash,
    });
    assert.equal(createRes.status, 201);
    const createdJson = await createRes.json();
    const envelopeId = createdJson.envelope.id;
    assert.equal(createdJson.emailNotification.sent, true);

    const consentRes = await postSig({
      action: 'consent',
      envelopeId,
      consentVersion: 'ESIGN-UETA-2026-v1',
    });
    assert.equal(consentRes.status, 200);
    assert.equal((await consentRes.json()).envelope.status, 'consented');

    const signRes = await postSig({
      action: 'sign',
      envelopeId,
      signerName: 'Admin Signer',
      signatureStrokeSha256: createHash('sha256').update('stroke-501').digest('hex'),
      secondFactorMethod: 'portal_session_mfa',
      secondFactorReceipt: 'mfa-501-ok',
      expectedOfferHash: offerHash,
    });
    assert.equal(signRes.status, 200);
    const signedJson = await signRes.json();
    assert.equal(signedJson.verification.valid, true);
    assert.equal(signedJson.emailNotification.sent, true);

    const pdfRes = await signaturesPdfRoute.GET(
      new Request(`https://tayco.test/api/signatures/pdf?envelope_id=${encodeURIComponent(envelopeId)}`, {
        headers: { cookie: adminCookie },
      }),
    );
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.match(pdfRes.headers.get('content-disposition'), /attachment; filename="tayco-signed-/);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assertValidPdf14(pdfBuf);

    // 3. DocuSeal HMAC webhook verification & POST /api/signatures/webhook
    const webhookPayload = JSON.stringify({
      event_type: 'submission.completed',
      data: {
        submission_id: 'ds_sub_9911',
        status: 'completed',
        metadata: { envelope_id: envelopeId },
      },
    });
    const validSig = createHmac('sha256', process.env.DOCUSEAL_WEBHOOK_SECRET).update(webhookPayload).digest('hex');
    assert.equal(esign.verifyDocusealWebhookSignature(webhookPayload, validSig, process.env.DOCUSEAL_WEBHOOK_SECRET), true);
    assert.equal(
      esign.verifyDocusealWebhookSignature(webhookPayload, `sha256=${validSig}`, process.env.DOCUSEAL_WEBHOOK_SECRET),
      true,
    );
    assert.equal(
      esign.verifyDocusealWebhookSignature(webhookPayload, '0'.repeat(64), process.env.DOCUSEAL_WEBHOOK_SECRET),
      false,
    );

    const badWebhookRes = await signaturesWebhookRoute.POST(
      new Request('https://tayco.test/api/signatures/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-docuseal-signature': '0'.repeat(64) },
        body: webhookPayload,
      }),
    );
    assert.equal(badWebhookRes.status, 401);

    const okWebhookRes = await signaturesWebhookRoute.POST(
      new Request('https://tayco.test/api/signatures/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-docuseal-signature': `sha256=${validSig}` },
        body: webhookPayload,
      }),
    );
    assert.equal(okWebhookRes.status, 200);
    const webhookJson = await okWebhookRes.json();
    assert.equal(webhookJson.docusealSubmissionId, 'ds_sub_9911');
    assert.equal(esign.verifyEnvelope(envelopeId).valid, true);

    // 4. Password Reset via 6-digit Stalwart OTP (no old password, revokes existing sessions)
    const preSession = await sessionRoute.GET(
      new Request('https://tayco.test/api/auth/session', { headers: { cookie: adminCookie } }),
    );
    assert.equal(preSession.status, 200);

    const resetReq = await passwordResetRoute.POST(
      new Request('https://tayco.test/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test' },
        body: JSON.stringify({ action: 'request', email: 'admin@taycollc.com' }),
      }),
    );
    assert.equal(resetReq.status, 200);
    const otpMail = smtp.captured.at(-1);
    assert.ok(otpMail);
    const otpMatch = otpMail.rawData.match(/Verification code:\s*(\d{6})/);
    assert.ok(otpMatch, 'Reset email must deliver a 6-digit verification code');
    const otp = otpMatch[1];
    const wrongOtp = otp === '000000' ? '111111' : '000000';

    const wrongComplete = await passwordResetRoute.POST(
      new Request('https://tayco.test/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test' },
        body: JSON.stringify({
          action: 'complete',
          email: 'admin@taycollc.com',
          otp: wrongOtp,
          newPassword: 'Updated-Tayco-Password-2026!',
        }),
      }),
    );
    assert.equal(wrongComplete.status, 400);

    const newPassword = 'Updated-Tayco-Password-2026!';
    const okComplete = await passwordResetRoute.POST(
      new Request('https://tayco.test/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://tayco.test' },
        body: JSON.stringify({
          action: 'complete',
          email: 'admin@taycollc.com',
          otp,
          newPassword,
        }),
      }),
    );
    assert.equal(okComplete.status, 200);
    assert.match(okComplete.headers.get('set-cookie') ?? '', /Max-Age=0/);

    // Existing session MUST be revoked!
    const postSession = await sessionRoute.GET(
      new Request('https://tayco.test/api/auth/session', { headers: { cookie: adminCookie } }),
    );
    assert.equal(postSession.status, 401);

    // Old password rejected, new password accepted!
    await assert.rejects(auth.signIn('admin@taycollc.com', initialPassword), /incorrect/);
    const reLogin = await auth.signIn('admin@taycollc.com', newPassword);
    assert.equal(reLogin.actor.email, 'admin@taycollc.com');
  } finally {
    erp.database().close();
    await smtp.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
