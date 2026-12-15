import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { database } from './erp';
import { notifyTayConnectSignature } from './connect-bridge';
import { requiredSecret, SecurityConfigurationError, SUBMISSION_SECRET_NAMES } from './required-secret';

export type EnvelopeStatus = 'pending_consent' | 'consented' | 'signed' | 'voided';

export interface AuditTrailEntry {
  seq: number;
  event: string;
  at: string;
  actorId: string;
  prevHash: string;
  details: Record<string, unknown>;
  entryHash: string;
}

export interface SignatureEnvelopeView {
  id: string;
  tenantId: string;
  recordId: string;
  recordKind: string;
  title: string;
  signerName: string;
  signerEmail: string;
  canonicalText: string;
  offerCommitmentHash: string;
  preSignSha256: string;
  postSignSha256: string | null;
  sealHmac: string | null;
  sealedPdfSha256: string | null;
  hasSealedPdf: boolean;
  status: EnvelopeStatus;
  immutableLocked: boolean;
  actorId: string;
  consent: {
    ipAddr: string;
    userAgent: string;
    consentVersion: string;
    consentedAt: string;
  } | null;
  signature: {
    signerName: string;
    signatureStrokeSha256: string;
    secondFactorMethod: string;
    secondFactorReceipt: string;
    ipAddr: string;
    signedAt: string;
  } | null;
  docuseal: {
    submissionId: string;
    status: string | null;
    payloadSha256: string | null;
    updatedAt: string | null;
  } | null;
  auditTrail: AuditTrailEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateEnvelopeInput {
  recordId: string;
  recordKind: string;
  title: string;
  signerName: string;
  signerEmail: string;
  canonicalText: string;
  offerCommitmentHash: string;
  actorId: string;
  tenantId?: string;
}

export interface RecordConsentInput {
  envelopeId: string;
  ipAddr: string;
  userAgent: string;
  consentVersion: string;
  actorId?: string;
  tenantId?: string;
}

export interface SignEnvelopeInput {
  envelopeId: string;
  signerName: string;
  signatureStrokeSha256: string;
  secondFactorMethod: string;
  secondFactorReceipt: string;
  expectedOfferHash: string;
  ipAddr: string;
  actorId?: string;
  tenantId?: string;
}

export interface SealedPdfRenderInput {
  envelopeId: string;
  recordId: string;
  recordKind: string;
  title: string;
  signerName: string;
  signerEmail: string;
  canonicalText: string;
  offerCommitmentHash: string;
  preSignSha256: string;
  consentVersion: string;
  consentedAt: string;
  consentIp: string;
  consentUserAgent: string;
  signedAt: string;
  signedIp: string;
  signatureStrokeSha256: string;
  secondFactorMethod: string;
  secondFactorReceipt: string;
  signingAuditHeadHash: string;
}

export interface VerificationResult {
  envelopeId: string;
  valid: boolean;
  status: EnvelopeStatus;
  immutableLocked: boolean;
  checks: {
    preSignSha256: boolean;
    auditChain: boolean;
    consentPresent: boolean;
    pdfIntegrity: boolean | null;
    postSignSha256: boolean | null;
    sealHmac: boolean | null;
  };
  failures: string[];
  preSignSha256: string;
  postSignSha256: string | null;
  sealedPdfSha256: string | null;
  auditEntries: number;
}

export interface DocusealWebhookInput {
  submissionId: string;
  envelopeId?: string;
  eventType: string;
  status: string;
  rawBody: string;
}

export class EsignError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = 'EsignError';
  }
}

type EnvelopeRow = {
  id: string;
  tenant_id: string;
  record_id: string;
  record_kind: string;
  title: string;
  signer_name: string;
  signer_email: string;
  canonical_text: string;
  offer_commitment_hash: string;
  pre_sign_sha256: string;
  post_sign_sha256: string | null;
  seal_hmac: string | null;
  sealed_pdf_sha256: string | null;
  sealed_pdf: Uint8Array | null;
  signing_audit_head_hash: string | null;
  audit_trail: string;
  status: EnvelopeStatus;
  immutable_locked: number;
  actor_id: string;
  consent_ip: string | null;
  consent_user_agent: string | null;
  consent_version: string | null;
  consented_at: string | null;
  signed_signer_name: string | null;
  signature_stroke_sha256: string | null;
  second_factor_method: string | null;
  second_factor_receipt: string | null;
  signed_ip: string | null;
  signed_at: string | null;
  docuseal_submission_id: string | null;
  docuseal_status: string | null;
  docuseal_payload_sha256: string | null;
  docuseal_updated_at: string | null;
  created_at: string;
  updated_at: string;
};

const GENESIS_PREV_HASH = '0'.repeat(64);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const initializedDbs = new WeakSet<DatabaseSync>();

function ensureEsignSchema(db: DatabaseSync): DatabaseSync {
  if (initializedDbs.has(db)) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS signature_envelopes (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      record_id TEXT NOT NULL,
      record_kind TEXT NOT NULL,
      title TEXT NOT NULL,
      signer_name TEXT NOT NULL,
      signer_email TEXT NOT NULL,
      canonical_text TEXT NOT NULL,
      offer_commitment_hash TEXT NOT NULL,
      pre_sign_sha256 TEXT NOT NULL,
      post_sign_sha256 TEXT,
      seal_hmac TEXT,
      sealed_pdf_sha256 TEXT,
      sealed_pdf BLOB,
      signing_audit_head_hash TEXT,
      audit_trail TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending_consent','consented','signed','voided')),
      immutable_locked INTEGER NOT NULL DEFAULT 0 CHECK(immutable_locked IN (0,1)),
      actor_id TEXT NOT NULL,
      consent_ip TEXT,
      consent_user_agent TEXT,
      consent_version TEXT,
      consented_at TEXT,
      signed_signer_name TEXT,
      signature_stroke_sha256 TEXT,
      second_factor_method TEXT,
      second_factor_receipt TEXT,
      signed_ip TEXT,
      signed_at TEXT,
      docuseal_submission_id TEXT,
      docuseal_status TEXT,
      docuseal_payload_sha256 TEXT,
      docuseal_updated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_signature_envelopes_tenant_record
      ON signature_envelopes(tenant_id, record_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_signature_envelopes_docuseal
      ON signature_envelopes(docuseal_submission_id);
  `);
  initializedDbs.add(db);
  return db;
}

function esignDb(): DatabaseSync {
  return ensureEsignSchema(database());
}

function sha256Hex(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function esignSealKey(): string {
  try {
    return requiredSecret(['TAYCO_ESIGN_HMAC_SECRET', ...SUBMISSION_SECRET_NAMES]);
  } catch (error) {
    if (error instanceof SecurityConfigurationError) {
      throw new EsignError(503, 'Electronic signature seal key is not configured.', 'SECURITY_CONFIGURATION');
    }
    throw error;
  }
}

function requireText(value: unknown, label: string, maxLength: number, minLength = 1): string {
  if (typeof value !== 'string') throw new EsignError(422, `Invalid ${label}.`);
  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new EsignError(422, `Check ${label}.`);
  }
  return trimmed;
}

function normalizeSignerEmail(value: unknown): string {
  const email = requireText(value, 'signer email', 254).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new EsignError(422, 'Enter a valid signer email address.');
  return email;
}

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    timingSafeEqual(createHash('sha256').update(bufA).digest(), createHash('sha256').update(bufB).digest());
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function safeEqualHex(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length || normA.length % 2 !== 0) return false;
  if (!/^[a-f0-9]+$/.test(normA) || !/^[a-f0-9]+$/.test(normB)) return false;
  return timingSafeEqual(Buffer.from(normA, 'hex'), Buffer.from(normB, 'hex'));
}

function computePreSignSha256(fields: {
  recordId: string;
  recordKind: string;
  title: string;
  signerEmail: string;
  canonicalText: string;
  offerCommitmentHash: string;
}): string {
  return sha256Hex(
    JSON.stringify({
      schema: 'tayco-esign-v1',
      recordId: fields.recordId,
      recordKind: fields.recordKind,
      title: fields.title,
      signerEmail: fields.signerEmail,
      canonicalText: fields.canonicalText,
      offerCommitmentHash: fields.offerCommitmentHash,
    }),
  );
}

function computePostSignSha256(fields: {
  envelopeId: string;
  preSignSha256: string;
  sealedPdfSha256: string;
  signedAuditHeadHash: string;
  signerName: string;
  signatureStrokeSha256: string;
  secondFactorMethod: string;
  secondFactorReceipt: string;
  signedIp: string;
  signedAt: string;
}): string {
  return sha256Hex(
    JSON.stringify({
      schema: 'tayco-esign-post-v1',
      envelopeId: fields.envelopeId,
      preSignSha256: fields.preSignSha256,
      sealedPdfSha256: fields.sealedPdfSha256,
      signedAuditHeadHash: fields.signedAuditHeadHash,
      signerName: fields.signerName,
      signatureStrokeSha256: fields.signatureStrokeSha256,
      secondFactorMethod: fields.secondFactorMethod,
      secondFactorReceipt: fields.secondFactorReceipt,
      signedIp: fields.signedIp,
      signedAt: fields.signedAt,
    }),
  );
}

function computeSealHmac(fields: {
  envelopeId: string;
  preSignSha256: string;
  postSignSha256: string;
  sealedPdfSha256: string;
  signedAuditHeadHash: string;
}): string {
  const key = esignSealKey();
  return createHmac('sha256', key)
    .update(
      `${fields.envelopeId}:${fields.preSignSha256}:${fields.postSignSha256}:${fields.sealedPdfSha256}:${fields.signedAuditHeadHash}`,
    )
    .digest('hex');
}

function buildAuditEntry(
  seq: number,
  event: string,
  at: string,
  actorId: string,
  prevHash: string,
  details: Record<string, unknown>,
): AuditTrailEntry {
  const entryHash = sha256Hex(JSON.stringify({ seq, event, at, actorId, prevHash, details }));
  return { seq, event, at, actorId, prevHash, details, entryHash };
}

function verifyAuditChain(rawTrail: string, expectedPreSignSha256: string): { valid: boolean; entries: AuditTrailEntry[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawTrail);
  } catch {
    return { valid: false, entries: [] };
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { valid: false, entries: [] };
  }
  const entries: AuditTrailEntry[] = [];
  let expectedPrev = GENESIS_PREV_HASH;
  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i] as Partial<AuditTrailEntry> | null;
    if (
      !item ||
      typeof item !== 'object' ||
      item.seq !== i ||
      typeof item.event !== 'string' ||
      typeof item.at !== 'string' ||
      typeof item.actorId !== 'string' ||
      typeof item.prevHash !== 'string' ||
      !item.details ||
      typeof item.details !== 'object' ||
      Array.isArray(item.details) ||
      typeof item.entryHash !== 'string'
    ) {
      return { valid: false, entries: [] };
    }
    if (!safeEqualHex(item.prevHash, expectedPrev)) {
      return { valid: false, entries: [] };
    }
    const recomputed = sha256Hex(
      JSON.stringify({
        seq: item.seq,
        event: item.event,
        at: item.at,
        actorId: item.actorId,
        prevHash: item.prevHash,
        details: item.details,
      }),
    );
    if (!safeEqualHex(item.entryHash, recomputed)) {
      return { valid: false, entries: [] };
    }
    entries.push(item as AuditTrailEntry);
    expectedPrev = recomputed;
  }

  const first = entries[0];
  if (first.event !== 'envelope.created' || first.details.preSignSha256 !== expectedPreSignSha256) {
    return { valid: false, entries };
  }
  return { valid: true, entries };
}

function pdfAscii(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, '?');
}

function pdfEscape(text: string): string {
  return pdfAscii(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function pdfDate(iso: string): string {
  const parsed = new Date(iso);
  const d = Number.isFinite(parsed.getTime()) ? parsed : new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

function wrapLines(text: string, width = 86): string[] {
  const output: string[] = [];
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const rawLine of rawLines) {
    const clean = pdfAscii(rawLine);
    if (clean.length <= width) {
      output.push(clean);
      continue;
    }
    let remaining = clean;
    while (remaining.length > width) {
      let breakAt = remaining.lastIndexOf(' ', width);
      if (breakAt <= 0) breakAt = width;
      output.push(remaining.slice(0, breakAt).trimEnd());
      remaining = remaining.slice(breakAt).trimStart();
    }
    if (remaining.length > 0) output.push(remaining);
  }
  return output;
}

/**
 * Generates a pure-Node valid PDF 1.4 contract artifact with exact byte-offset xref table.
 */
export function renderSealedContractPdf(input: SealedPdfRenderInput): Buffer {
  const allLines: string[] = [
    'TAYCO LLC - SOVEREIGN ESIGN / UETA SEALED CONTRACT RECORD',
    '======================================================================================',
    `Envelope ID:        ${input.envelopeId}`,
    `Record Reference:   ${input.recordKind}:${input.recordId}`,
    `Title:              ${input.title}`,
    `Signer:             ${input.signerName} <${input.signerEmail}>`,
    `Offer Commitment:   ${input.offerCommitmentHash}`,
    `Pre-Sign SHA-256:   ${input.preSignSha256}`,
    '--------------------------------------------------------------------------------------',
    'ESIGN ACT (15 U.S.C. 7001) & UETA CONSENT EVIDENCE',
    `Consent Version:    ${input.consentVersion}`,
    `Consented At:       ${input.consentedAt}`,
    `Consent IP:         ${input.consentIp}`,
    `Consent User-Agent: ${input.consentUserAgent}`,
    '--------------------------------------------------------------------------------------',
    'CRYPTOGRAPHIC EXECUTION SEAL',
    `Signed At:          ${input.signedAt}`,
    `Signing IP:         ${input.signedIp}`,
    `2FA Method:         ${input.secondFactorMethod}`,
    `2FA Receipt:        ${input.secondFactorReceipt}`,
    `Stroke SHA-256:     ${input.signatureStrokeSha256}`,
    `Audit Head Hash:    ${input.signingAuditHeadHash}`,
    '======================================================================================',
    'CANONICAL CONTRACT TERMS',
    '',
    ...wrapLines(input.canonicalText, 84),
  ];

  const linesPerPage = 48;
  const pages: string[][] = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['(Empty contract)']);

  const pageObjectIds: number[] = [];
  const objects = new Map<number, Buffer>();

  objects.set(3, Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', 'latin1'));
  objects.set(4, Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>', 'latin1'));
  objects.set(
    5,
    Buffer.from(
      `<< /Title (${pdfEscape(input.title)}) /Author (${pdfEscape(input.signerName)}) /Producer (TAYCO Sovereign ESIGN Engine) /CreationDate (${pdfDate(input.signedAt)}) >>`,
      'latin1',
    ),
  );

  let nextObjId = 6;
  for (let p = 0; p < pages.length; p++) {
    const contentId = nextObjId++;
    const pageId = nextObjId++;
    pageObjectIds.push(pageId);

    const pageLines = pages[p];
    const commands: string[] = ['BT', '/F2 9 Tf', '44 748 Td', '13 TL'];
    pageLines.forEach((line, idx) => {
      if (idx === 0) commands.push(`(${pdfEscape(line)}) Tj`);
      else commands.push(`T* (${pdfEscape(line)}) Tj`);
    });
    commands.push(`T* (Page ${p + 1} of ${pages.length}) Tj`);
    commands.push('ET');
    const streamData = Buffer.from(commands.join('\n') + '\n', 'latin1');
    const streamObj = Buffer.concat([
      Buffer.from(`<< /Length ${streamData.byteLength} >>\nstream\n`, 'latin1'),
      streamData,
      Buffer.from('endstream', 'latin1'),
    ]);
    objects.set(contentId, streamObj);
    objects.set(
      pageId,
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
        'latin1',
      ),
    );
  }

  objects.set(1, Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'));
  objects.set(
    2,
    Buffer.from(
      `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>`,
      'latin1',
    ),
  );

  const maxObjId = nextObjId - 1;
  const chunks: Buffer[] = [];
  const header = Buffer.from('%PDF-1.4\n', 'latin1');
  chunks.push(header);
  let offset = header.byteLength;
  const offsets: number[] = new Array(maxObjId + 1).fill(0);

  for (let id = 1; id <= maxObjId; id++) {
    const body = objects.get(id);
    if (!body) throw new EsignError(500, `Missing PDF object ${id}.`);
    offsets[id] = offset;
    const prefix = Buffer.from(`${id} 0 obj\n`, 'latin1');
    const suffix = Buffer.from('\nendobj\n', 'latin1');
    chunks.push(prefix, body, suffix);
    offset += prefix.byteLength + body.byteLength + suffix.byteLength;
  }

  const xrefOffset = offset;
  const xrefLines = [`xref\n0 ${maxObjId + 1}\n`, '0000000000 65535 f \n'];
  for (let id = 1; id <= maxObjId; id++) {
    xrefLines.push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer =
    `trailer\n<< /Size ${maxObjId + 1} /Root 1 0 R /Info 5 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'latin1'));
  return Buffer.concat(chunks);
}

function rowToView(row: EnvelopeRow): SignatureEnvelopeView {
  let trail: AuditTrailEntry[] = [];
  try {
    const parsed = JSON.parse(row.audit_trail);
    if (Array.isArray(parsed)) trail = parsed as AuditTrailEntry[];
  } catch {
    trail = [];
  }
  return {
    id: row.id,
    tenantId: row.tenant_id,
    recordId: row.record_id,
    recordKind: row.record_kind,
    title: row.title,
    signerName: row.signer_name,
    signerEmail: row.signer_email,
    canonicalText: row.canonical_text,
    offerCommitmentHash: row.offer_commitment_hash,
    preSignSha256: row.pre_sign_sha256,
    postSignSha256: row.post_sign_sha256,
    sealHmac: row.seal_hmac,
    sealedPdfSha256: row.sealed_pdf_sha256,
    hasSealedPdf: Boolean(row.sealed_pdf && row.sealed_pdf.byteLength > 0),
    status: row.status,
    immutableLocked: row.immutable_locked === 1,
    actorId: row.actor_id,
    consent: row.consented_at
      ? {
          ipAddr: row.consent_ip ?? '',
          userAgent: row.consent_user_agent ?? '',
          consentVersion: row.consent_version ?? '',
          consentedAt: row.consented_at,
        }
      : null,
    signature: row.signed_at
      ? {
          signerName: row.signed_signer_name ?? '',
          signatureStrokeSha256: row.signature_stroke_sha256 ?? '',
          secondFactorMethod: row.second_factor_method ?? '',
          secondFactorReceipt: row.second_factor_receipt ?? '',
          ipAddr: row.signed_ip ?? '',
          signedAt: row.signed_at,
        }
      : null,
    docuseal: row.docuseal_submission_id
      ? {
          submissionId: row.docuseal_submission_id,
          status: row.docuseal_status,
          payloadSha256: row.docuseal_payload_sha256,
          updatedAt: row.docuseal_updated_at,
        }
      : null,
    auditTrail: trail,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function fetchRow(db: DatabaseSync, envelopeId: string, tenantId?: string): EnvelopeRow {
  const row = (
    tenantId
      ? db.prepare('SELECT * FROM signature_envelopes WHERE id=? AND tenant_id=?').get(envelopeId, tenantId)
      : db.prepare('SELECT * FROM signature_envelopes WHERE id=?').get(envelopeId)
  ) as EnvelopeRow | undefined;
  if (!row) throw new EsignError(404, 'Signature envelope not found.');
  return row;
}

export function createEnvelope(input: CreateEnvelopeInput): SignatureEnvelopeView {
  const tenantId = requireText(
    input.tenantId ?? process.env.TAYCO_PUBLIC_TENANT_ID ?? 'tayco_llc',
    'tenant',
    100,
  );
  const recordId = requireText(input.recordId, 'record reference', 128);
  const recordKind = requireText(input.recordKind, 'record kind', 64);
  const title = requireText(input.title, 'envelope title', 240);
  const signerName = requireText(input.signerName, 'signer name', 160);
  const signerEmail = normalizeSignerEmail(input.signerEmail);
  const canonicalText = requireText(input.canonicalText, 'contract text', 200_000);
  const offerCommitmentHash = requireText(input.offerCommitmentHash, 'offer commitment hash', 256, 8);
  const actorId = requireText(input.actorId, 'actor reference', 128);

  const preSignSha256 = computePreSignSha256({
    recordId,
    recordKind,
    title,
    signerEmail,
    canonicalText,
    offerCommitmentHash,
  });

  const envelopeId = randomUUID();
  const now = new Date().toISOString();
  const firstEntry = buildAuditEntry(0, 'envelope.created', now, actorId, GENESIS_PREV_HASH, {
    recordId,
    recordKind,
    preSignSha256,
    offerCommitmentHash,
    signerEmail,
  });

  const db = esignDb();
  db.prepare(
    `INSERT INTO signature_envelopes(
      id, tenant_id, record_id, record_kind, title, signer_name, signer_email,
      canonical_text, offer_commitment_hash, pre_sign_sha256,
      audit_trail, status, immutable_locked, actor_id, created_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,'pending_consent',0,?,?,?)`,
  ).run(
    envelopeId,
    tenantId,
    recordId,
    recordKind,
    title,
    signerName,
    signerEmail,
    canonicalText,
    offerCommitmentHash,
    preSignSha256,
    JSON.stringify([firstEntry]),
    actorId,
    now,
    now,
  );

  const view = rowToView(fetchRow(db, envelopeId, tenantId));
  void notifyTayConnectSignature({
    envelopeId: view.id,
    title: view.title,
    status: view.status,
    signerName: view.signerName,
    signerEmail: view.signerEmail,
    sha256: view.preSignSha256,
    pdfUrl: null,
  });
  return view;
}

export function recordConsent(input: RecordConsentInput): SignatureEnvelopeView {
  const envelopeId = requireText(input.envelopeId, 'envelope reference', 128);
  const ipAddr = requireText(input.ipAddr, 'IP address', 128);
  const userAgent = requireText(input.userAgent, 'user agent', 512);
  const consentVersion = requireText(input.consentVersion, 'consent version', 64);
  const db = esignDb();

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = fetchRow(db, envelopeId, input.tenantId);
    if (row.immutable_locked === 1 || row.status === 'signed') {
      throw new EsignError(409, 'This signature envelope is already sealed and immutable.');
    }
    if (row.status === 'voided') {
      throw new EsignError(409, 'This signature envelope has been voided.');
    }
    const chain = verifyAuditChain(row.audit_trail, row.pre_sign_sha256);
    if (!chain.valid) {
      throw new EsignError(409, 'Envelope audit chain failed integrity validation.');
    }
    const last = chain.entries[chain.entries.length - 1];
    const now = new Date().toISOString();
    const consentEntry = buildAuditEntry(
      chain.entries.length,
      'esign.consent_recorded',
      now,
      input.actorId?.trim() || row.signer_email,
      last.entryHash,
      {
        consentVersion,
        ipAddr,
        userAgentSha256: sha256Hex(userAgent),
      },
    );
    const nextTrail = [...chain.entries, consentEntry];

    db.prepare(
      `UPDATE signature_envelopes
       SET status='consented', consent_ip=?, consent_user_agent=?, consent_version=?, consented_at=?, audit_trail=?, updated_at=?
       WHERE id=? AND immutable_locked=0`,
    ).run(ipAddr, userAgent, consentVersion, now, JSON.stringify(nextTrail), now, row.id);
    db.exec('COMMIT');
    return rowToView(fetchRow(db, row.id, input.tenantId));
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function signEnvelope(input: SignEnvelopeInput): SignatureEnvelopeView {
  const envelopeId = requireText(input.envelopeId, 'envelope reference', 128);
  const signerName = requireText(input.signerName, 'signer name', 160);
  const signatureStrokeSha256 = requireText(input.signatureStrokeSha256, 'signature stroke digest', 256, 8);
  const secondFactorMethod = requireText(input.secondFactorMethod, 'second-factor method', 64, 2);
  const secondFactorReceipt = requireText(input.secondFactorReceipt, 'second-factor receipt', 256, 4);
  const expectedOfferHash = requireText(input.expectedOfferHash, 'offer commitment hash', 256, 8);
  const ipAddr = requireText(input.ipAddr, 'IP address', 128);

  const db = esignDb();
  // Ensure seal key is configured before mutating state.
  esignSealKey();

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = fetchRow(db, envelopeId, input.tenantId);
    if (row.immutable_locked === 1 || row.status === 'signed') {
      throw new EsignError(409, 'This signature envelope is already sealed and immutable.');
    }
    if (row.status === 'voided') {
      throw new EsignError(409, 'This signature envelope has been voided.');
    }
    if (row.status !== 'consented' || !row.consented_at || !row.consent_version) {
      throw new EsignError(412, 'ESIGN electronic consent must be recorded before signing.');
    }
    if (!safeEqualUtf8(expectedOfferHash, row.offer_commitment_hash)) {
      throw new EsignError(409, 'Offer commitment hash mismatch; contract terms changed.');
    }
    const recomputedPre = computePreSignSha256({
      recordId: row.record_id,
      recordKind: row.record_kind,
      title: row.title,
      signerEmail: row.signer_email,
      canonicalText: row.canonical_text,
      offerCommitmentHash: row.offer_commitment_hash,
    });
    if (!safeEqualHex(recomputedPre, row.pre_sign_sha256)) {
      throw new EsignError(409, 'Envelope pre-sign hash integrity check failed.');
    }
    const chain = verifyAuditChain(row.audit_trail, row.pre_sign_sha256);
    if (!chain.valid) {
      throw new EsignError(409, 'Envelope audit chain failed integrity validation.');
    }

    const signedAt = new Date().toISOString();
    const last = chain.entries[chain.entries.length - 1];
    const signedEntry = buildAuditEntry(
      chain.entries.length,
      'envelope.signed',
      signedAt,
      input.actorId?.trim() || row.signer_email,
      last.entryHash,
      {
        signerName,
        signatureStrokeSha256,
        secondFactorMethod,
        secondFactorReceipt,
        offerCommitmentHash: row.offer_commitment_hash,
        ipAddr,
      },
    );
    const nextTrail = [...chain.entries, signedEntry];
    const signingAuditHeadHash = signedEntry.entryHash;

    const pdfBuffer = renderSealedContractPdf({
      envelopeId: row.id,
      recordId: row.record_id,
      recordKind: row.record_kind,
      title: row.title,
      signerName,
      signerEmail: row.signer_email,
      canonicalText: row.canonical_text,
      offerCommitmentHash: row.offer_commitment_hash,
      preSignSha256: row.pre_sign_sha256,
      consentVersion: row.consent_version,
      consentedAt: row.consented_at,
      consentIp: row.consent_ip ?? '',
      consentUserAgent: row.consent_user_agent ?? '',
      signedAt,
      signedIp: ipAddr,
      signatureStrokeSha256,
      secondFactorMethod,
      secondFactorReceipt,
      signingAuditHeadHash,
    });
    const sealedPdfSha256 = sha256Hex(pdfBuffer);

    const postSignSha256 = computePostSignSha256({
      envelopeId: row.id,
      preSignSha256: row.pre_sign_sha256,
      sealedPdfSha256,
      signedAuditHeadHash: signingAuditHeadHash,
      signerName,
      signatureStrokeSha256,
      secondFactorMethod,
      secondFactorReceipt,
      signedIp: ipAddr,
      signedAt,
    });

    const sealHmac = computeSealHmac({
      envelopeId: row.id,
      preSignSha256: row.pre_sign_sha256,
      postSignSha256,
      sealedPdfSha256,
      signedAuditHeadHash: signingAuditHeadHash,
    });

    const updated = db
      .prepare(
        `UPDATE signature_envelopes
         SET status='signed', immutable_locked=1,
             post_sign_sha256=?, seal_hmac=?, sealed_pdf_sha256=?, sealed_pdf=?, signing_audit_head_hash=?,
             audit_trail=?, signed_signer_name=?, signature_stroke_sha256=?,
             second_factor_method=?, second_factor_receipt=?, signed_ip=?, signed_at=?, updated_at=?
         WHERE id=? AND immutable_locked=0`,
      )
      .run(
        postSignSha256,
        sealHmac,
        sealedPdfSha256,
        new Uint8Array(pdfBuffer),
        signingAuditHeadHash,
        JSON.stringify(nextTrail),
        signerName,
        signatureStrokeSha256,
        secondFactorMethod,
        secondFactorReceipt,
        ipAddr,
        signedAt,
        signedAt,
        row.id,
      );
    if (updated.changes !== 1) {
      throw new EsignError(409, 'Concurrent signing conflict; refresh envelope state.');
    }

    db.exec('COMMIT');
    const view = rowToView(fetchRow(db, row.id, input.tenantId));
    const baseAppUrl = (process.env.TAYCO_APP_URL || '').trim().replace(/\/+$/, '');
    const pdfUrl = baseAppUrl
      ? `${baseAppUrl}/api/signatures/pdf?id=${encodeURIComponent(view.id)}`
      : `/api/signatures/pdf?id=${encodeURIComponent(view.id)}`;
    void notifyTayConnectSignature({
      envelopeId: view.id,
      title: view.title,
      status: view.status,
      signerName: view.signature?.signerName || view.signerName,
      signerEmail: view.signerEmail,
      sha256: view.sealedPdfSha256 || view.postSignSha256 || view.preSignSha256,
      pdfUrl,
    });
    return view;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function verifyEnvelope(envelopeId: string, tenantId?: string): VerificationResult {
  const cleanId = requireText(envelopeId, 'envelope reference', 128);
  const db = esignDb();
  const row = fetchRow(db, cleanId, tenantId);
  const failures: string[] = [];

  const recomputedPre = computePreSignSha256({
    recordId: row.record_id,
    recordKind: row.record_kind,
    title: row.title,
    signerEmail: row.signer_email,
    canonicalText: row.canonical_text,
    offerCommitmentHash: row.offer_commitment_hash,
  });
  const preSignOk = safeEqualHex(recomputedPre, row.pre_sign_sha256);
  if (!preSignOk) failures.push('pre_sign_sha256_mismatch');

  const chain = verifyAuditChain(row.audit_trail, row.pre_sign_sha256);
  if (!chain.valid) failures.push('audit_chain_invalid');

  const consentIdx = chain.entries.findIndex((e) => e.event === 'esign.consent_recorded');
  const consentPresent = Boolean(row.consented_at && row.consent_version && consentIdx > 0);

  const isSignedOrLocked =
    row.status === 'signed' ||
    row.immutable_locked === 1 ||
    row.post_sign_sha256 !== null ||
    row.sealed_pdf !== null;

  let pdfIntegrity: boolean | null = null;
  let postSignOk: boolean | null = null;
  let sealHmacOk: boolean | null = null;

  if (isSignedOrLocked) {
    if (row.status !== 'signed') failures.push('status_lock_mismatch');
    if (row.immutable_locked !== 1) failures.push('immutable_lock_missing');
    if (!consentPresent) failures.push('esign_consent_missing');

    const signedIdx = chain.entries.findIndex((e) => e.event === 'envelope.signed');
    const signedEntry = signedIdx >= 0 ? chain.entries[signedIdx] : undefined;
    if (!signedEntry || (consentIdx >= 0 && signedIdx <= consentIdx)) {
      failures.push('signed_audit_sequence_invalid');
    }

    if (!row.sealed_pdf || row.sealed_pdf.byteLength === 0) {
      pdfIntegrity = false;
      failures.push('sealed_pdf_missing');
    } else {
      const pdfBytes = Buffer.from(row.sealed_pdf);
      const headerOk = pdfBytes.subarray(0, 8).toString('latin1') === '%PDF-1.4';
      const eofOk = pdfBytes.subarray(Math.max(0, pdfBytes.byteLength - 6)).toString('latin1') === '%%EOF\n';
      const actualPdfSha = sha256Hex(pdfBytes);
      const hashMatches = safeEqualHex(actualPdfSha, row.sealed_pdf_sha256);
      pdfIntegrity = headerOk && eofOk && hashMatches;
      if (!headerOk || !eofOk) failures.push('sealed_pdf_framing_invalid');
      if (!hashMatches) failures.push('sealed_pdf_sha256_mismatch');
    }

    const headMatches = Boolean(
      signedEntry && row.signing_audit_head_hash && safeEqualHex(signedEntry.entryHash, row.signing_audit_head_hash),
    );
    if (!headMatches) failures.push('signing_audit_head_mismatch');

    const actualPdfShaForPost =
      row.sealed_pdf && row.sealed_pdf.byteLength > 0 ? sha256Hex(Buffer.from(row.sealed_pdf)) : '';
    if (
      headMatches &&
      row.signing_audit_head_hash &&
      row.signed_signer_name &&
      row.signature_stroke_sha256 &&
      row.second_factor_method &&
      row.second_factor_receipt &&
      row.signed_ip &&
      row.signed_at &&
      actualPdfShaForPost
    ) {
      const recomputedPost = computePostSignSha256({
        envelopeId: row.id,
        preSignSha256: row.pre_sign_sha256,
        sealedPdfSha256: actualPdfShaForPost,
        signedAuditHeadHash: row.signing_audit_head_hash,
        signerName: row.signed_signer_name,
        signatureStrokeSha256: row.signature_stroke_sha256,
        secondFactorMethod: row.second_factor_method,
        secondFactorReceipt: row.second_factor_receipt,
        signedIp: row.signed_ip,
        signedAt: row.signed_at,
      });
      postSignOk = safeEqualHex(recomputedPost, row.post_sign_sha256);
    } else {
      postSignOk = false;
    }
    if (!postSignOk) failures.push('post_sign_sha256_mismatch');

    if (row.post_sign_sha256 && row.sealed_pdf_sha256 && row.signing_audit_head_hash) {
      const recomputedHmac = computeSealHmac({
        envelopeId: row.id,
        preSignSha256: row.pre_sign_sha256,
        postSignSha256: row.post_sign_sha256,
        sealedPdfSha256: row.sealed_pdf_sha256,
        signedAuditHeadHash: row.signing_audit_head_hash,
      });
      sealHmacOk = safeEqualHex(recomputedHmac, row.seal_hmac);
    } else {
      sealHmacOk = false;
    }
    if (!sealHmacOk) failures.push('seal_hmac_mismatch');
  }

  return {
    envelopeId: row.id,
    valid: failures.length === 0,
    status: row.status,
    immutableLocked: row.immutable_locked === 1,
    checks: {
      preSignSha256: preSignOk,
      auditChain: chain.valid,
      consentPresent,
      pdfIntegrity,
      postSignSha256: postSignOk,
      sealHmac: sealHmacOk,
    },
    failures,
    preSignSha256: row.pre_sign_sha256,
    postSignSha256: row.post_sign_sha256,
    sealedPdfSha256: row.sealed_pdf_sha256,
    auditEntries: chain.entries.length,
  };
}

export function getSealedPdf(envelopeId: string, tenantId?: string): Buffer {
  const verification = verifyEnvelope(envelopeId, tenantId);
  if (verification.status !== 'signed') {
    throw new EsignError(409, 'Envelope has not been sealed yet.');
  }
  if (!verification.valid) {
    throw new EsignError(409, `Sealed PDF failed integrity verification (${verification.failures.join(', ')}).`);
  }
  const row = fetchRow(esignDb(), envelopeId, tenantId);
  if (!row.sealed_pdf || row.sealed_pdf.byteLength === 0) {
    throw new EsignError(404, 'Sealed PDF bytes are unavailable.');
  }
  return Buffer.from(row.sealed_pdf);
}

export function getEnvelope(envelopeId: string, tenantId?: string): SignatureEnvelopeView {
  return rowToView(fetchRow(esignDb(), requireText(envelopeId, 'envelope reference', 128), tenantId));
}

export function listEnvelopes(filter: {
  tenantId: string;
  actorId?: string;
  signerEmail?: string;
  recordId?: string;
  internal?: boolean;
}): SignatureEnvelopeView[] {
  const db = esignDb();
  const rows = (
    filter.recordId
      ? db
          .prepare('SELECT * FROM signature_envelopes WHERE tenant_id=? AND record_id=? ORDER BY created_at DESC LIMIT 200')
          .all(filter.tenantId, filter.recordId)
      : db
          .prepare('SELECT * FROM signature_envelopes WHERE tenant_id=? ORDER BY created_at DESC LIMIT 200')
          .all(filter.tenantId)
  ) as EnvelopeRow[];

  return rows
    .filter((row) => {
      if (filter.internal) return true;
      return (
        (filter.actorId && row.actor_id === filter.actorId) ||
        (filter.signerEmail && row.signer_email === filter.signerEmail.toLowerCase())
      );
    })
    .map(rowToView);
}

/**
 * Constant-time HMAC-SHA256 verification for DocuSeal / PAdES webhook callbacks.
 */
export function verifyDocusealWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (typeof secret !== 'string' || !secret.trim()) return false;
  if (typeof signatureHeader !== 'string' || !signatureHeader.trim()) return false;
  const cleanHex = signatureHeader.trim().replace(/^sha256=/i, '');
  if (!/^[a-f0-9]{64}$/i.test(cleanHex)) return false;

  const expected = createHmac('sha256', secret).update(rawBody).digest();
  const provided = Buffer.from(cleanHex, 'hex');
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
}

export function recordDocusealWebhook(input: DocusealWebhookInput): SignatureEnvelopeView {
  const submissionId = requireText(input.submissionId, 'DocuSeal submission ID', 128);
  const eventType = requireText(input.eventType, 'DocuSeal event type', 128);
  const status = requireText(input.status, 'DocuSeal status', 64);
  const payloadSha256 = sha256Hex(input.rawBody);

  const db = esignDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = (
      input.envelopeId?.trim()
        ? db.prepare('SELECT * FROM signature_envelopes WHERE id=?').get(input.envelopeId.trim())
        : db.prepare('SELECT * FROM signature_envelopes WHERE docuseal_submission_id=?').get(submissionId)
    ) as EnvelopeRow | undefined;

    if (!row) {
      throw new EsignError(404, 'Signature envelope not found for DocuSeal webhook.');
    }

    const chain = verifyAuditChain(row.audit_trail, row.pre_sign_sha256);
    if (!chain.valid) {
      throw new EsignError(409, 'Envelope audit chain failed integrity validation.');
    }

    const now = new Date().toISOString();
    const last = chain.entries[chain.entries.length - 1];
    const webhookEntry = buildAuditEntry(
      chain.entries.length,
      'docuseal.webhook',
      now,
      'docuseal:webhook',
      last.entryHash,
      {
        submissionId,
        eventType,
        status,
        payloadSha256,
      },
    );
    const nextTrail = [...chain.entries, webhookEntry];

    db.prepare(
      `UPDATE signature_envelopes
       SET docuseal_submission_id=?, docuseal_status=?, docuseal_payload_sha256=?, docuseal_updated_at=?,
           audit_trail=?, updated_at=?
       WHERE id=?`,
    ).run(submissionId, status, payloadSha256, now, JSON.stringify(nextTrail), now, row.id);

    db.exec('COMMIT');
    return rowToView(fetchRow(db, row.id));
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
