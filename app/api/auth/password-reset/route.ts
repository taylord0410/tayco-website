import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  assertSameOrigin,
  AuthError,
  isBlockedEmail,
  normalizeEmail,
  rateLimit,
  resetPasswordPrivately,
  sessionCookie,
} from '@/lib/auth';
import { authFailure, authJson, readAuthBody } from '@/lib/auth-http';
import { requiredSecret, SecurityConfigurationError } from '@/lib/required-secret';
import { isStalwartConfigured, sendStalwartEmail } from '@/lib/stalwart-mailer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OTP_TTL_MS = 15 * 60_000;
const MAX_OTP_ATTEMPTS = 5;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function resetSecret(): string {
  try {
    return requiredSecret(['TAYCO_SESSION_SECRET', 'TAYCO_DATA_ENCRYPTION_KEY']);
  } catch (error) {
    if (error instanceof SecurityConfigurationError) {
      throw new AuthError('Account access is not configured. Please contact TAYCO.', 503);
    }
    throw error;
  }
}

function hashResetOtp(challengeId: string, email: string, otp: string): string {
  return createHmac('sha256', resetSecret()).update(`${challengeId}:${email}:${otp}`).digest('hex');
}

function openAuthDb(): DatabaseSync {
  const file = process.env.TAYCO_AUTH_DB_PATH || path.join(process.cwd(), '.data', 'tayco-auth.sqlite');
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS auth_password_resets (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at INTEGER NOT NULL,
        consumed_at INTEGER,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_password_resets_email
        ON auth_password_resets(email, created_at DESC);
    `);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

type ResetChallengeRow = {
  id: string;
  email: string;
  otp_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: number;
  consumed_at: number | null;
  created_at: number;
};

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readAuthBody(request);
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    if (action === 'request') {
      const email = normalizeEmail(body.email);
      rateLimit('password_reset:global', 60);
      rateLimit(`password_reset:${sha256Hex(email)}`, 5);
      resetSecret();

      if (!isStalwartConfigured()) {
        throw new AuthError('Password reset email delivery is not configured.', 503);
      }

      const db = openAuthDb();
      let activeUser: { id: string; disabled: number } | undefined;
      try {
        activeUser = db
          .prepare('SELECT id, disabled FROM auth_users WHERE email=?')
          .get(email) as { id: string; disabled: number } | undefined;
      } finally {
        db.close();
      }

      if (!activeUser || activeUser.disabled || isBlockedEmail(email)) {
        return authJson({ success: true, accepted: true, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) });
      }

      const challengeId = randomUUID();
      const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const otpHash = hashResetOtp(challengeId, email, otp);

      await sendStalwartEmail({
        to: email,
        subject: 'TAYCO Portal Password Reset Verification Code',
        text: [
          'A password reset was requested for your TAYCO Portal account.',
          '',
          `Verification code: ${otp}`,
          '',
          'This code expires in 15 minutes. If you did not request a reset, ignore this email.',
        ].join('\n'),
        headers: { 'X-Tayco-Reset-Id': challengeId },
      });

      const writeDb = openAuthDb();
      const now = Date.now();
      try {
        writeDb.exec('BEGIN IMMEDIATE');
        try {
          writeDb
            .prepare('UPDATE auth_password_resets SET consumed_at=? WHERE email=? AND consumed_at IS NULL')
            .run(now, email);
          writeDb
            .prepare(
              'INSERT INTO auth_password_resets(id, email, otp_hash, attempts, max_attempts, expires_at, consumed_at, created_at) VALUES(?,?,?,0,?,?,NULL,?)',
            )
            .run(challengeId, email, otpHash, MAX_OTP_ATTEMPTS, now + OTP_TTL_MS, now);
          writeDb
            .prepare('INSERT INTO auth_audit(id, actor_id, event, subject_id, created_at) VALUES(?,?,?,?,?)')
            .run(randomUUID(), activeUser.id, 'password_reset.requested', activeUser.id, now);
          writeDb.exec('COMMIT');
        } catch (error) {
          writeDb.exec('ROLLBACK');
          throw error;
        }
      } finally {
        writeDb.close();
      }

      return authJson({ success: true, accepted: true, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) });
    }

    if (action === 'complete') {
      const email = normalizeEmail(body.email);
      rateLimit('password_reset_complete:global', 60);
      rateLimit(`password_reset_complete:${sha256Hex(email)}`, 8);
      resetSecret();

      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
      if (!/^\d{6}$/.test(otp)) {
        throw new AuthError('Enter the 6-digit verification code.', 400);
      }

      const nextPassword =
        typeof body.newPassword === 'string'
          ? body.newPassword
          : typeof body.password === 'string'
            ? body.password
            : '';
      if (nextPassword.length < 12 || nextPassword.length > 128) {
        throw new AuthError('Use a password with 12 to 128 characters.', 400);
      }
      if (isBlockedEmail(email)) {
        throw new AuthError('This account is unavailable.', 403);
      }

      const db = openAuthDb();
      try {
        const user = db
          .prepare('SELECT id, disabled FROM auth_users WHERE email=?')
          .get(email) as { id: string; disabled: number } | undefined;
        if (!user || user.disabled) {
          throw new AuthError('This verification code is invalid or has expired.', 400);
        }

        const now = Date.now();
        db.exec('BEGIN IMMEDIATE');
        let matched = false;
        try {
          const challenge = db
            .prepare(
              'SELECT * FROM auth_password_resets WHERE email=? AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1',
            )
            .get(email) as ResetChallengeRow | undefined;

          if (!challenge || challenge.expires_at <= now || challenge.attempts >= challenge.max_attempts) {
            db.exec('ROLLBACK');
            throw new AuthError('This verification code is invalid or has expired.', 400);
          }

          const candidate = hashResetOtp(challenge.id, email, otp);
          matched = timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(challenge.otp_hash, 'hex'));

          if (!matched) {
            const nextAttempts = challenge.attempts + 1;
            db.prepare('UPDATE auth_password_resets SET attempts=?, consumed_at=? WHERE id=?').run(
              nextAttempts,
              nextAttempts >= challenge.max_attempts ? now : null,
              challenge.id,
            );
            db.exec('COMMIT');
            throw new AuthError('This verification code is invalid or has expired.', 400);
          }

          db.prepare('UPDATE auth_password_resets SET attempts=attempts+1, consumed_at=? WHERE id=?').run(
            now,
            challenge.id,
          );
          db.exec('COMMIT');
        } catch (error) {
          if (!matched && !(error instanceof AuthError)) {
            db.exec('ROLLBACK');
          }
          throw error;
        }
      } finally {
        db.close();
      }

      // Updates auth_users password_hash with scrypt, revokes all auth_sessions, and records password.recovered audit.
      await resetPasswordPrivately(email, nextPassword);
      const response = authJson({ success: true, passwordUpdated: true });
      response.headers.set('Set-Cookie', sessionCookie('', true));
      return response;
    }

    throw new AuthError('Unsupported password reset action.', 400);
  } catch (error) {
    return authFailure(error);
  }
}
