import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { requiredSecret, SUBMISSION_SECRET_NAMES } from './required-secret';
import {
  scanUploadedFileThreat,
  summarizeThreatScan,
  type CompactThreatScan,
} from './threat-scanner';

export const MAX_OUTBOUND_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_OUTBOUND_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'txt',
  'csv',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'rtf',
  'zip',
  'dwg',
  'dxf',
]);

export const BLOCKED_ATTACHMENT_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'ps1',
  'vbs',
  'vbe',
  'js',
  'jse',
  'mjs',
  'cjs',
  'scr',
  'hta',
  'lnk',
  'msi',
  'msp',
  'dll',
  'jar',
  'com',
  'pif',
  'reg',
  'sh',
  'bash',
  'zsh',
  'docm',
  'xlsm',
  'pptm',
  'dotm',
  'xltm',
  'svg',
  'svgz',
  'html',
  'htm',
  'xhtml',
  'xml',
  'php',
  'py',
  'rb',
  'pl',
  'apk',
  'dmg',
  'iso',
  'img',
  'cab',
]);

const SAFE_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  rtf: 'application/rtf',
  zip: 'application/zip',
  dwg: 'application/acad',
  dxf: 'application/dxf',
};

const SAFE_STORAGE_ID_RE = /^[A-Za-z0-9_-]{8,100}$/;
const BIDI_OR_ZW_RE = /[\u202A-\u202E\u2066-\u2069\u200B\u200C\u200D\uFEFF\u2060]/;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;
const DANGEROUS_DOUBLE_EXT_RE =
  /(?:^|\.)(?:exe|bat|cmd|ps1|vbs|vbe|js|jse|mjs|cjs|scr|hta|lnk|msi|dll|jar|com|pif|reg|sh|docm|xlsm|pptm|html|htm|svg)\.[a-z0-9]{1,8}$/i;

export class MailAttachmentError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'MailAttachmentError';
  }
}

export interface StoredEmailAttachmentMeta {
  id?: string;
  filename: string;
  contentType?: string;
  sizeBytes?: number;
  sha256?: string;
  downloadable?: boolean;
  quarantined?: boolean;
  securityScan?: CompactThreatScan;
}

export interface ValidatedOutboundAttachment {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  buffer: Buffer;
  securityScan: CompactThreatScan;
}

export function sanitizeAttachmentFilename(raw: string): string {
  const withoutDirs = path.posix.basename(String(raw || '').replace(/\\/g, '/'));
  const cleaned = withoutDirs
    .replace(CONTROL_CHARS_RE, '')
    .replace(/[\u202A-\u202E\u2066-\u2069\u200B\u200C\u200D\uFEFF\u2060]/g, '')
    .replace(/["';<>|*?]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'attachment.bin';
  }

  if (cleaned.length <= 140) return cleaned;
  const ext = path.posix.extname(cleaned).slice(0, 16);
  const stemMax = Math.max(16, 140 - ext.length);
  return `${cleaned.slice(0, stemMax)}${ext}`;
}

export function safeMimeForFilename(filename: string, declared?: string): string {
  const ext = path.posix.extname(filename).replace(/^\./, '').toLowerCase();
  if (ext && SAFE_MIME_BY_EXT[ext]) {
    return SAFE_MIME_BY_EXT[ext];
  }
  const cleanDeclared = (declared || '').trim().toLowerCase().split(';')[0] || '';
  if (
    cleanDeclared &&
    !cleanDeclared.includes('html') &&
    !cleanDeclared.includes('javascript') &&
    !cleanDeclared.includes('svg') &&
    /^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/.test(cleanDeclared)
  ) {
    return cleanDeclared;
  }
  return 'application/octet-stream';
}

export function validateAndScanOutboundAttachment(input: {
  filename: string;
  contentType?: string;
  buffer: Buffer;
}): ValidatedOutboundAttachment {
  const rawName = String(input.filename || '');
  if (rawName.includes('..') || CONTROL_CHARS_RE.test(rawName)) {
    throw new MailAttachmentError(422, `Unsafe attachment filename rejected (${sanitizeAttachmentFilename(rawName)}).`);
  }
  if (BIDI_OR_ZW_RE.test(rawName)) {
    throw new MailAttachmentError(422, 'Attachment filename contains hidden Unicode direction override characters.');
  }

  const safeName = sanitizeAttachmentFilename(rawName);
  if (DANGEROUS_DOUBLE_EXT_RE.test(safeName)) {
    throw new MailAttachmentError(
      422,
      `Attachment "${safeName}" is blocked by zero-execution mail policy (disguised double file extension).`,
    );
  }
  const ext = path.posix.extname(safeName).replace(/^\./, '').toLowerCase();
  if (!ext || BLOCKED_ATTACHMENT_EXTENSIONS.has(ext) || !ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
    throw new MailAttachmentError(
      422,
      `Attachment "${safeName}" is blocked by zero-execution mail policy (unsupported or active file extension .${ext || 'unknown'}).`,
    );
  }

  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new MailAttachmentError(422, `Attachment "${safeName}" is empty.`);
  }
  if (input.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new MailAttachmentError(
      422,
      `Attachment "${safeName}" exceeds the 10 MB per-file limit.`,
    );
  }

  const assessment = scanUploadedFileThreat(input.buffer, rawName, input.contentType);
  if (assessment.verdict === 'quarantined') {
    const reasons = assessment.findings.map((f) => f.label).slice(0, 3).join('; ');
    throw new MailAttachmentError(
      422,
      `Security scanner blocked outbound attachment "${safeName}": ${reasons || 'Potentially unsafe content detected.'}`,
    );
  }

  const sha256 = createHash('sha256').update(input.buffer).digest('hex');
  return {
    id: randomUUID(),
    filename: safeName,
    contentType: safeMimeForFilename(safeName, input.contentType),
    sizeBytes: input.buffer.length,
    sha256,
    buffer: input.buffer,
    securityScan: summarizeThreatScan(assessment),
  };
}

function attachmentCipherKey(): Buffer {
  const secret = requiredSecret(SUBMISSION_SECRET_NAMES);
  return createHash('sha256').update(secret).digest();
}

export function resolveInboxAttachmentsRoot(): string {
  const dbPath =
    process.env.TAYCO_ERP_DB_PATH?.trim() || path.join(process.cwd(), '.data', 'tayco-erp.sqlite');
  const preferred = path.join(path.dirname(dbPath), 'inbox-attachments');
  try {
    mkdirSync(preferred, { recursive: true, mode: 0o700 });
    return preferred;
  } catch (error) {
    if (!process.env.RAILWAY_ENVIRONMENT) throw error;
    const fallback = '/tmp/tayco-data/inbox-attachments';
    mkdirSync(fallback, { recursive: true, mode: 0o700 });
    return fallback;
  }
}

function assertSafeStorageIds(submissionId: string, attachmentId: string) {
  if (!SAFE_STORAGE_ID_RE.test(submissionId) || !SAFE_STORAGE_ID_RE.test(attachmentId)) {
    throw new MailAttachmentError(400, 'Invalid attachment reference.');
  }
}

export function saveEncryptedInboxAttachment(
  submissionId: string,
  attachmentId: string,
  buffer: Buffer,
): void {
  assertSafeStorageIds(submissionId, attachmentId);
  const root = resolveInboxAttachmentsRoot();
  const dir = path.join(root, submissionId);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', attachmentCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope = Buffer.concat([iv, tag, encrypted]);
  writeFileSync(path.join(dir, `${attachmentId}.enc`), envelope, { mode: 0o600 });
}

export function readEncryptedInboxAttachment(
  submissionId: string,
  attachmentId: string,
): Buffer | null {
  assertSafeStorageIds(submissionId, attachmentId);
  const root = resolveInboxAttachmentsRoot();
  const filePath = path.join(root, submissionId, `${attachmentId}.enc`);
  if (!existsSync(filePath)) return null;
  try {
    const raw = readFileSync(filePath);
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', attachmentCipherKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]);
  } catch {
    return null;
  }
}

/**
 * Safely migrates encrypted attachment blobs when consolidating split email threads into one root submission.
 * Best-effort and idempotent: never throws on missing directories or read-only storage.
 */
export function migrateEncryptedInboxAttachments(
  fromSubmissionId: string,
  toSubmissionId: string,
): number {
  if (
    !fromSubmissionId ||
    !toSubmissionId ||
    fromSubmissionId === toSubmissionId ||
    !SAFE_STORAGE_ID_RE.test(fromSubmissionId) ||
    !SAFE_STORAGE_ID_RE.test(toSubmissionId)
  ) {
    return 0;
  }
  try {
    const root = resolveInboxAttachmentsRoot();
    const srcDir = path.join(root, fromSubmissionId);
    if (!existsSync(srcDir)) return 0;
    const files = readdirSync(srcDir).filter((name) => name.endsWith('.enc'));
    if (files.length === 0) return 0;
    const dstDir = path.join(root, toSubmissionId);
    mkdirSync(dstDir, { recursive: true, mode: 0o700 });
    let moved = 0;
    for (const file of files) {
      const srcPath = path.join(srcDir, file);
      const dstPath = path.join(dstDir, file);
      if (existsSync(dstPath)) {
        try {
          unlinkSync(srcPath);
        } catch {
          // ignore cleanup errors
        }
        continue;
      }
      try {
        renameSync(srcPath, dstPath);
      } catch {
        copyFileSync(srcPath, dstPath);
        try {
          unlinkSync(srcPath);
        } catch {
          // ignore cleanup errors
        }
      }
      moved += 1;
    }
    try {
      rmdirSync(srcDir);
    } catch {
      // ignore if non-empty
    }
    return moved;
  } catch {
    return 0;
  }
}
