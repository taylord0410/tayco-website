import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MFA_ENC_PREFIX = 'v1';

export function base32Encode(buf: Buffer): string {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return '';
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Buffer {
  const cleaned = str.replace(/[\s=-]+/g, '').toUpperCase();
  if (!cleaned.length) {
    throw new Error('Base32 input is empty.');
  }

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character at index ${i}.`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function generateTotpSecret(bytes = 20): string {
  if (!Number.isInteger(bytes) || bytes < 10 || bytes > 64) {
    throw new Error('TOTP secret size must be an integer between 10 and 64 bytes.');
  }
  return base32Encode(randomBytes(bytes));
}

function generateTotpForCounter(key: Buffer, counter: number, digits: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const modulo = 10 ** digits;
  return String(binary % modulo).padStart(digits, '0');
}

export function generateTotpCode(
  secretBase32: string,
  timeMs = Date.now(),
  stepSeconds = 30,
  digits = 6
): string {
  if (!Number.isFinite(timeMs) || timeMs < 0) {
    throw new Error('Invalid timestamp for TOTP generation.');
  }
  if (!Number.isInteger(stepSeconds) || stepSeconds <= 0) {
    throw new Error('Invalid stepSeconds for TOTP generation.');
  }
  if (!Number.isInteger(digits) || digits < 6 || digits > 8) {
    throw new Error('TOTP digits must be between 6 and 8.');
  }
  const key = base32Decode(secretBase32);
  const counter = Math.floor(timeMs / 1000 / stepSeconds);
  return generateTotpForCounter(key, counter, digits);
}

export interface VerifyTotpOptions {
  timeMs?: number;
  window?: number;
  lastUsedStep?: number | null;
  stepSeconds?: number;
  digits?: number;
}

export function verifyTotpCode(
  secretBase32: string,
  code: string,
  opts?: VerifyTotpOptions
): { valid: boolean; matchedStep?: number } {
  const digits = opts?.digits ?? 6;
  const stepSeconds = opts?.stepSeconds ?? 30;
  const window = opts?.window ?? 1;
  const timeMs = opts?.timeMs ?? Date.now();
  const lastUsedStep = opts?.lastUsedStep ?? null;

  if (typeof code !== 'string') return { valid: false };
  const cleaned = code.replace(/[\s-]+/g, '');
  if (!new RegExp(`^\\d{${digits}}$`).test(cleaned)) {
    return { valid: false };
  }

  let key: Buffer;
  try {
    key = base32Decode(secretBase32);
  } catch {
    return { valid: false };
  }

  const currentStep = Math.floor(timeMs / 1000 / stepSeconds);
  const providedBuf = Buffer.from(cleaned, 'utf8');
  let matchedStep: number | undefined;

  for (let delta = -window; delta <= window; delta++) {
    const step = currentStep + delta;
    if (step < 0) continue;
    const expected = generateTotpForCounter(key, step, digits);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf)) {
      if (matchedStep === undefined) {
        matchedStep = step;
      }
    }
  }

  if (matchedStep === undefined) {
    return { valid: false };
  }

  if (lastUsedStep !== null && matchedStep <= lastUsedStep) {
    return { valid: false };
  }

  return { valid: true, matchedStep };
}

export function buildOtpAuthUri({
  issuer,
  accountName,
  secret,
}: {
  issuer: string;
  accountName: string;
  secret: string;
}): string {
  const cleanSecret = secret.replace(/[\s=-]+/g, '').toUpperCase();
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  const params = new URLSearchParams({
    secret: cleanSecret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[\s-]+/g, '').toUpperCase();
}

export function hashRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  return createHash('sha256').update(`tayco:recovery:v1:${normalized}`).digest('hex');
}

export function generateRecoveryCodes(count = 8): { plain: string[]; hashes: string[] } {
  if (!Number.isInteger(count) || count < 1 || count > 24) {
    throw new Error('Recovery code count must be an integer between 1 and 24.');
  }

  const plain: string[] = [];
  const hashes: string[] = [];

  for (let i = 0; i < count; i++) {
    const raw = randomBytes(8);
    let chars = '';
    for (let j = 0; j < 8; j++) {
      chars += RECOVERY_ALPHABET[raw[j] % RECOVERY_ALPHABET.length];
    }
    const formatted = `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
    plain.push(formatted);
    hashes.push(hashRecoveryCode(formatted));
  }

  return { plain, hashes };
}

export function verifyRecoveryCode(
  code: string,
  storedHashes: readonly string[]
): { valid: boolean; matchedIndex: number } {
  if (typeof code !== 'string' || !Array.isArray(storedHashes) || storedHashes.length === 0) {
    return { valid: false, matchedIndex: -1 };
  }
  const normalized = normalizeRecoveryCode(code);
  if (!/^[A-Z0-9]{8}$/.test(normalized)) {
    return { valid: false, matchedIndex: -1 };
  }

  const candidateBuf = Buffer.from(hashRecoveryCode(normalized), 'hex');
  let matchedIndex = -1;

  for (let i = 0; i < storedHashes.length; i++) {
    const stored = storedHashes[i];
    if (typeof stored !== 'string' || !/^[a-f0-9]{64}$/i.test(stored)) continue;
    const storedBuf = Buffer.from(stored, 'hex');
    if (candidateBuf.length === storedBuf.length && timingSafeEqual(candidateBuf, storedBuf)) {
      if (matchedIndex === -1) {
        matchedIndex = i;
      }
    }
  }

  return matchedIndex >= 0 ? { valid: true, matchedIndex } : { valid: false, matchedIndex: -1 };
}

function deriveMfaKey(masterSecret: string): Buffer {
  if (typeof masterSecret !== 'string' || masterSecret.trim().length < 16) {
    throw new Error('Master secret is too short to encrypt MFA material.');
  }
  return createHash('sha256').update('tayco:mfa:aes256gcm:v1:').update(masterSecret).digest();
}

export function encryptMfaSecret(secretBase32: string, masterSecret: string): string {
  const key = deriveMfaKey(masterSecret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${MFA_ENC_PREFIX}:${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptMfaSecret(payload: string, masterSecret: string): string {
  if (typeof payload !== 'string') {
    throw new Error('Invalid encrypted MFA payload.');
  }
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== MFA_ENC_PREFIX) {
    throw new Error('Unsupported encrypted MFA payload format.');
  }
  const [, ivB64, tagB64, ctB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(ctB64, 'base64url');
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Malformed encrypted MFA payload.');
  }
  const key = deriveMfaKey(masterSecret);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString('utf8');
}
