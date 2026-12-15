import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  MailAttachmentError,
  readEncryptedInboxAttachment,
  safeMimeForFilename,
  sanitizeAttachmentFilename,
  saveEncryptedInboxAttachment,
  validateAndScanOutboundAttachment,
} from '../lib/mail-attachments';

test('sanitizeAttachmentFilename strips traversal, quotes, Bidi spoofing, and overly long stems', () => {
  assert.equal(sanitizeAttachmentFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeAttachmentFilename('..\\windows\\system32\\cmd.exe'), 'cmd.exe');
  assert.equal(sanitizeAttachmentFilename('quote "final"\r\n.pdf'), 'quote _final_.pdf');
  assert.equal(sanitizeAttachmentFilename('spec\u202Egpj.exe'), 'specgpj.exe');

  const longName = `${'a'.repeat(180)}.pdf`;
  const cleanedLong = sanitizeAttachmentFilename(longName);
  assert.ok(cleanedLong.length <= 140);
  assert.ok(cleanedLong.endsWith('.pdf'));
});

test('safeMimeForFilename prioritizes safe extension mapping and never returns active web MIME types', () => {
  assert.equal(safeMimeForFilename('scope.pdf', 'text/html'), 'application/pdf');
  assert.equal(safeMimeForFilename('drawing.png', 'image/svg+xml'), 'image/png');
  assert.equal(safeMimeForFilename('unknown.dwg'), 'application/acad');
  assert.equal(safeMimeForFilename('custom.bin', 'text/html'), 'application/octet-stream');
  assert.equal(safeMimeForFilename('custom.bin', 'application/javascript'), 'application/octet-stream');
});

test('validateAndScanOutboundAttachment accepts safe documents and blocks executables, double extensions, Bidi, oversize & polyglots', () => {
  const validTxt = validateAndScanOutboundAttachment({
    filename: 'po-summary.txt',
    contentType: 'text/plain',
    buffer: Buffer.from('PO #4412 — 24 rolls TPO 60mil membrane\n', 'utf8'),
  });
  assert.equal(validTxt.filename, 'po-summary.txt');
  assert.equal(validTxt.contentType, 'text/plain; charset=utf-8');
  assert.ok(validTxt.sha256.length === 64);

  const minimalPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const validPng = validateAndScanOutboundAttachment({
    filename: 'roof-elevation.png',
    contentType: 'image/png',
    buffer: minimalPng,
  });
  assert.equal(validPng.contentType, 'image/png');

  // Blocked extensions
  for (const badFile of ['payload.exe', 'loader.js', 'vector.svg', 'phish.html', 'macros.docm', 'script.ps1']) {
    assert.throws(
      () =>
        validateAndScanOutboundAttachment({
          filename: badFile,
          buffer: Buffer.from('test content', 'utf8'),
        }),
      (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
      `Expected ${badFile} to be rejected`,
    );
  }

  // Disguised double extensions
  for (const doubleExt of ['quote.exe.pdf', 'spec.html.txt', 'invoice.ps1.csv']) {
    assert.throws(
      () =>
        validateAndScanOutboundAttachment({
          filename: doubleExt,
          buffer: Buffer.from('innocent text body', 'utf8'),
        }),
      (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
      `Expected ${doubleExt} to be rejected`,
    );
  }

  // Unicode Bidi override filename spoof
  assert.throws(
    () =>
      validateAndScanOutboundAttachment({
        filename: 'invoice_\u202Efdp.pdf',
        buffer: Buffer.from('hello', 'utf8'),
      }),
    (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
  );

  // PE executable disguised as .pdf (magic bytes MZ)
  assert.throws(
    () =>
      validateAndScanOutboundAttachment({
        filename: 'disguised-invoice.pdf',
        contentType: 'application/pdf',
        buffer: Buffer.from('MZ\x90\x00\x03\x00\x00\x00This program cannot be run in DOS mode.', 'latin1'),
      }),
    (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
  );

  // PDF containing active /JavaScript + /OpenAction
  assert.throws(
    () =>
      validateAndScanOutboundAttachment({
        filename: 'active-js.pdf',
        contentType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7\n1 0 obj << /OpenAction 2 0 R /JS (app.alert(1)) /JavaScript >> endobj', 'utf8'),
      }),
    (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
  );

  // PNG polyglot with embedded <script>
  assert.throws(
    () =>
      validateAndScanOutboundAttachment({
        filename: 'polyglot.png',
        contentType: 'image/png',
        buffer: Buffer.concat([minimalPng, Buffer.from('<script>alert(1)</script>', 'utf8')]),
      }),
    (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
  );

  // Empty & >10MB file
  assert.throws(
    () => validateAndScanOutboundAttachment({ filename: 'empty.txt', buffer: Buffer.alloc(0) }),
    (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
  );
  assert.throws(
    () =>
      validateAndScanOutboundAttachment({
        filename: 'huge.txt',
        buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 0x41),
      }),
    (err: unknown) => err instanceof MailAttachmentError && err.status === 422,
  );
});

test('saveEncryptedInboxAttachment & readEncryptedInboxAttachment encrypt payloads at rest with AES-256-GCM', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-att-crypto-'));
  const prevDb = process.env.TAYCO_ERP_DB_PATH;
  const prevKey = process.env.TAYCO_DATA_ENCRYPTION_KEY;
  process.env.TAYCO_ERP_DB_PATH = path.join(dir, 'erp.sqlite');
  process.env.TAYCO_DATA_ENCRYPTION_KEY = randomBytes(32).toString('hex');

  try {
    const subId = randomUUID();
    const attId = randomUUID();
    const plaintext = Buffer.from('Confidential commercial scope & pricing schedule $184,200.', 'utf8');

    saveEncryptedInboxAttachment(subId, attId, plaintext);

    const encPath = path.join(dir, 'inbox-attachments', subId, `${attId}.enc`);
    assert.ok(existsSync(encPath));
    const cipherBytes = readFileSync(encPath);
    assert.equal(cipherBytes.includes(Buffer.from('Confidential', 'utf8')), false);

    const roundtrip = readEncryptedInboxAttachment(subId, attId);
    assert.ok(roundtrip);
    assert.deepEqual(roundtrip, plaintext);

    assert.equal(readEncryptedInboxAttachment(subId, randomUUID()), null);
    assert.throws(
      () => readEncryptedInboxAttachment('../escape', attId),
      (err: unknown) => err instanceof MailAttachmentError && err.status === 400,
    );
  } finally {
    if (prevDb === undefined) delete process.env.TAYCO_ERP_DB_PATH;
    else process.env.TAYCO_ERP_DB_PATH = prevDb;
    if (prevKey === undefined) delete process.env.TAYCO_DATA_ENCRYPTION_KEY;
    else process.env.TAYCO_DATA_ENCRYPTION_KEY = prevKey;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
  }
});
