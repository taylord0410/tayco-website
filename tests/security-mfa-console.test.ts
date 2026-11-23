import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  verifyRecoveryCode,
  verifyTotpCode,
} from '../lib/totp';
import {
  acceptInvitation,
  adminResetUserMfa,
  adminRevokeUserSessions,
  AuthError,
  beginMfaEnrollment,
  confirmMfaEnrollment,
  createInvitation,
  disableMfa,
  getActor,
  getMfaStatus,
  getSecurityPolicy,
  listPortalAccountsSecurity,
  listSecurityAuditEvents,
  provisionAdmin,
  sessionCookie,
  signIn,
  updateSecurityPolicy,
} from '../lib/auth';
import { POST as loginPost } from '../app/api/auth/login/route';
import { GET as securityGet, POST as securityPost } from '../app/api/admin/security/route';

test('lib/totp implements RFC 6238 TOTP, anti-replay, recovery codes, and AES-256-GCM encryption', () => {
  // Base32 round-trip
  const raw = Buffer.from('12345678901234567890', 'ascii');
  const rfcSecret = base32Encode(raw);
  assert.equal(rfcSecret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(base32Decode(rfcSecret), raw);
  assert.throws(() => base32Decode('INVALID!@#'));

  // RFC 6238 Appendix B SHA-1 test vectors (6-digit truncation)
  assert.equal(generateTotpCode(rfcSecret, 59 * 1000, 30, 6), '287082');
  assert.equal(generateTotpCode(rfcSecret, 1111111109 * 1000, 30, 6), '081804');
  assert.equal(generateTotpCode(rfcSecret, 1234567890 * 1000, 30, 6), '005924');
  assert.equal(generateTotpCode(rfcSecret, 2000000000 * 1000, 30, 6), '279037');

  // Fresh secret generation, otpauth URI, clock skew ±1, anti-replay
  const secret = generateTotpSecret(20);
  assert.match(secret, /^[A-Z2-7]{32}$/);

  const uri = buildOtpAuthUri({
    issuer: 'TAYCO LLC',
    accountName: 'admin@taycoturnkey.com',
    secret,
  });
  assert.ok(uri.startsWith('otpauth://totp/TAYCO%20LLC:admin%40taycoturnkey.com?'));
  assert.ok(uri.includes(`secret=${secret}`));
  assert.ok(uri.includes('digits=6'));
  assert.ok(uri.includes('period=30'));

  const baseTime = 1_700_000_000_000;
  const codeNow = generateTotpCode(secret, baseTime);
  const codePrev = generateTotpCode(secret, baseTime - 30_000);
  const codeNext = generateTotpCode(secret, baseTime + 30_000);
  const codeTooOld = generateTotpCode(secret, baseTime - 60_000);

  const okNow = verifyTotpCode(secret, codeNow, { timeMs: baseTime, window: 1 });
  assert.equal(okNow.valid, true);
  assert.equal(typeof okNow.matchedStep, 'number');

  // ±1 step skew accepted
  assert.equal(verifyTotpCode(secret, codePrev, { timeMs: baseTime, window: 1 }).valid, true);
  assert.equal(verifyTotpCode(secret, codeNext, { timeMs: baseTime, window: 1 }).valid, true);
  // ±2 step rejected when window=1
  assert.equal(verifyTotpCode(secret, codeTooOld, { timeMs: baseTime, window: 1 }).valid, false);
  // Invalid code rejected
  assert.equal(verifyTotpCode(secret, '000000', { timeMs: baseTime, window: 0 }).valid, codeNow === '000000');
  assert.equal(verifyTotpCode(secret, 'abcdef', { timeMs: baseTime, window: 1 }).valid, false);

  // Anti-replay rejects matchedStep <= lastUsedStep
  const replay = verifyTotpCode(secret, codeNow, {
    timeMs: baseTime,
    window: 1,
    lastUsedStep: okNow.matchedStep,
  });
  assert.equal(replay.valid, false);

  const replayOlder = verifyTotpCode(secret, codePrev, {
    timeMs: baseTime,
    window: 1,
    lastUsedStep: okNow.matchedStep,
  });
  assert.equal(replayOlder.valid, false);

  const nextAccepted = verifyTotpCode(secret, codeNext, {
    timeMs: baseTime,
    window: 1,
    lastUsedStep: okNow.matchedStep,
  });
  assert.equal(nextAccepted.valid, true);
  assert.equal(nextAccepted.matchedStep, (okNow.matchedStep ?? 0) + 1);

  // Recovery codes
  const recovery = generateRecoveryCodes(8);
  assert.equal(recovery.plain.length, 8);
  assert.equal(recovery.hashes.length, 8);
  for (const code of recovery.plain) {
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  }
  const match = verifyRecoveryCode(recovery.plain[3].toLowerCase().replace('-', ' '), recovery.hashes);
  assert.equal(match.valid, true);
  assert.equal(match.matchedIndex, 3);
  assert.equal(verifyRecoveryCode('ZZZZ-ZZZZ', recovery.hashes).valid, false);

  // AES-256-GCM encryption at rest with random IV
  const master = randomBytes(32).toString('hex');
  const enc1 = encryptMfaSecret(secret, master);
  const enc2 = encryptMfaSecret(secret, master);
  assert.notEqual(enc1, enc2);
  assert.equal(decryptMfaSecret(enc1, master), secret);
  assert.equal(decryptMfaSecret(enc2, master), secret);
  assert.throws(() => decryptMfaSecret(enc1, randomBytes(32).toString('hex')));
  assert.throws(() => decryptMfaSecret(enc1.slice(0, -2) + 'AA', master));
});

test('lib/auth MFA lifecycle, anti-replay, recovery codes, admin reset, security policy, and HTTP routes', async (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'tayco-mfa-test-'));
  const previous = {
    db: process.env.TAYCO_AUTH_DB_PATH,
    secret: process.env.TAYCO_SESSION_SECRET,
    url: process.env.TAYCO_APP_URL,
  };
  process.env.TAYCO_AUTH_DB_PATH = path.join(folder, 'auth.sqlite');
  process.env.TAYCO_SESSION_SECRET = randomBytes(48).toString('hex');
  process.env.TAYCO_APP_URL = 'https://tayco.test';

  const password = 'Secure-Fixture-Password-2026!';
  const cookieHeader = (cookie: string) => ({
    cookie: sessionCookie(cookie).split(';')[0],
  });
  const req = (cookie?: string) =>
    new Request('https://tayco.test/api/admin/security', {
      headers: cookie ? cookieHeader(cookie) : {},
    });

  try {
    await provisionAdmin('admin@example.test', password);

    // Backwards-compatible login without MFA
    const adminLogin = await signIn('admin@example.test', password);
    const admin = adminLogin.actor;
    assert.equal(admin.role, 'admin');

    // Invite & create a standard client user for RBAC & admin reset tests
    const invite = createInvitation(admin, {
      email: 'member@example.test',
      role: 'client',
      tenantId: admin.tenantId,
      projectIds: ['proj-1'],
    });
    const accepted = await acceptInvitation(invite.token, 'member@example.test', password);
    const member = (await getActor(req(accepted.cookie)))!;
    assert.equal(member.role, 'client');

    await t.test('default security policy preserves non-locking defaults', () => {
      const policy = getSecurityPolicy();
      assert.equal(policy.requireAdminMfa, false);
      assert.equal(policy.requireStandardUserMfaFirstLogin, true);
      assert.equal(policy.sessionTtlHours, 12);
      assert.equal(policy.maxLoginAttempts, 8);
      assert.equal(policy.lockoutMinutes, 15);
    });

    let adminSecret = '';
    let recoveryCodes: string[] = [];

    await t.test('beginMfaEnrollment -> confirmMfaEnrollment encrypts secret and enforces login 2FA', async () => {
      assert.equal(getMfaStatus(admin).enabled, false);

      const enrollment = beginMfaEnrollment(admin);
      adminSecret = enrollment.secret;
      assert.ok(enrollment.otpAuthUri.startsWith('otpauth://totp/TAYCO%20LLC:'));

      // Verify secret is encrypted at rest in SQLite (plaintext secret never stored)
      const db = new DatabaseSync(process.env.TAYCO_AUTH_DB_PATH!);
      const rawRow = db.prepare('SELECT secret_enc, enabled FROM auth_mfa WHERE user_id=?').get(admin.id) as {
        secret_enc: string;
        enabled: number;
      };
      db.close();
      assert.equal(rawRow.enabled, 0);
      assert.ok(rawRow.secret_enc.startsWith('v1:'));
      assert.equal(rawRow.secret_enc.includes(adminSecret), false);

      // Invalid code rejected
      assert.throws(
        () => confirmMfaEnrollment(admin, '000001'),
        (err: unknown) => err instanceof AuthError && err.status === 400 && err.reasonCode === 'MFA_INVALID'
      );

      // Confirm with current valid code
      const enrollCode = generateTotpCode(adminSecret, Date.now());
      const confirmed = confirmMfaEnrollment(admin, enrollCode);
      assert.equal(confirmed.enabled, true);
      assert.equal(confirmed.recoveryCodes.length, 8);
      recoveryCodes = confirmed.recoveryCodes;

      const status = getMfaStatus(admin);
      assert.equal(status.enabled, true);
      assert.equal(status.remainingRecoveryCodes, 8);
      assert.equal(status.forceEnrollOnLogin, false);

      // Once enabled, beginMfaEnrollment MUST NOT re-expose or overwrite secret
      assert.throws(
        () => beginMfaEnrollment(admin),
        (err: unknown) => err instanceof AuthError && err.status === 409
      );

      // signIn without mfaCode throws MFA_REQUIRED (401)
      await assert.rejects(
        signIn('admin@example.test', password),
        (err: unknown) => err instanceof AuthError && err.status === 401 && err.reasonCode === 'MFA_REQUIRED'
      );

      // signIn replaying the exact same step used during confirmation fails anti-replay
      await assert.rejects(
        signIn('admin@example.test', password, enrollCode),
        (err: unknown) => err instanceof AuthError && err.status === 401 && err.reasonCode === 'MFA_INVALID'
      );

      // signIn with next valid TOTP step (+30s within ±1 window and > last_used_step) succeeds
      const nextStepCode = generateTotpCode(adminSecret, Date.now() + 30_000);
      const mfaLogin = await signIn('admin@example.test', password, nextStepCode);
      assert.equal(mfaLogin.actor.id, admin.id);

      // Replaying that nextStepCode is rejected immediately
      await assert.rejects(
        signIn('admin@example.test', password, nextStepCode),
        (err: unknown) => err instanceof AuthError && err.status === 401 && err.reasonCode === 'MFA_INVALID'
      );

      // signIn with single-use recovery code succeeds ONCE and fails on reuse
      const firstRecovery = recoveryCodes[0];
      const recLogin = await signIn('admin@example.test', password, firstRecovery);
      assert.equal(recLogin.actor.id, admin.id);
      assert.equal(getMfaStatus(admin).remainingRecoveryCodes, 7);

      await assert.rejects(
        signIn('admin@example.test', password, firstRecovery),
        (err: unknown) => err instanceof AuthError && err.status === 401 && err.reasonCode === 'MFA_INVALID'
      );
    });

    await t.test('HTTP /api/auth/login returns reasonCode MFA_REQUIRED and accepts mfaCode', async () => {
      // Reset rate-limit bucket after the 7 earlier admin sign-in assertions in this fixture
      const db = new DatabaseSync(process.env.TAYCO_AUTH_DB_PATH!);
      db.prepare('DELETE FROM auth_rate_limits').run();
      db.close();

      const missingRes = await loginPost(
        new Request('https://tayco.test/api/auth/login', {
          method: 'POST',
          headers: { origin: 'https://tayco.test', 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'admin@example.test', password }),
        })
      );
      assert.equal(missingRes.status, 401);
      const missingJson = await missingRes.json();
      assert.equal(missingJson.reasonCode, 'MFA_REQUIRED');

      const okRes = await loginPost(
        new Request('https://tayco.test/api/auth/login', {
          method: 'POST',
          headers: { origin: 'https://tayco.test', 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'admin@example.test', password, mfaCode: recoveryCodes[1] }),
        })
      );
      assert.equal(okRes.status, 200);
      assert.ok(okRes.headers.get('set-cookie')?.includes('tayco_session='));
    });

    await t.test('adminResetUserMfa clears secret, sets forceEnrollOnLogin, and revokes active sessions', async () => {
      const memberEnroll = beginMfaEnrollment(member);
      const memberCode = generateTotpCode(memberEnroll.secret, Date.now());
      confirmMfaEnrollment(member, memberCode);
      assert.equal(getMfaStatus(member).enabled, true);

      const memberSession = await signIn('member@example.test', password, generateTotpCode(memberEnroll.secret, Date.now() + 30_000));
      assert.ok(await getActor(req(memberSession.cookie)));

      const reset = adminResetUserMfa(admin, member.id);
      assert.equal(reset.mfaEnabled, false);
      assert.equal(reset.forceEnrollOnLogin, true);
      assert.ok(reset.sessionsRevoked >= 1);

      // Active sessions are revoked
      assert.equal(await getActor(req(memberSession.cookie)), null);
      assert.equal(await getActor(req(accepted.cookie)), null);

      const statusAfter = getMfaStatus(member);
      assert.equal(statusAfter.enabled, false);
      assert.equal(statusAfter.forceEnrollOnLogin, true);

      // Member can sign back in with password to enroll fresh 2FA
      const relogin = await signIn('member@example.test', password);
      assert.equal(relogin.actor.id, member.id);

      // Revoke sessions explicitly
      const revoked = adminRevokeUserSessions(admin, member.id);
      assert.equal(revoked.sessionsRevoked, 1);
      assert.equal(await getActor(req(relogin.cookie)), null);
    });

    await t.test('security policy persists, validates bounds, and affects new session TTL', async () => {
      assert.throws(() => updateSecurityPolicy(admin, { sessionTtlHours: 0 }), (e: unknown) => e instanceof AuthError && e.status === 400);
      assert.throws(() => updateSecurityPolicy(admin, { sessionTtlHours: 73 }), (e: unknown) => e instanceof AuthError && e.status === 400);
      assert.throws(() => updateSecurityPolicy(admin, { maxLoginAttempts: 2 }), (e: unknown) => e instanceof AuthError && e.status === 400);
      assert.throws(() => updateSecurityPolicy(admin, { maxLoginAttempts: 21 }), (e: unknown) => e instanceof AuthError && e.status === 400);
      assert.throws(() => updateSecurityPolicy(admin, { lockoutMinutes: 4 }), (e: unknown) => e instanceof AuthError && e.status === 400);
      assert.throws(() => updateSecurityPolicy(admin, { lockoutMinutes: 121 }), (e: unknown) => e instanceof AuthError && e.status === 400);

      const updated = updateSecurityPolicy(admin, {
        requireAdminMfa: true,
        requireStandardUserMfaFirstLogin: true,
        sessionTtlHours: 24,
        maxLoginAttempts: 12,
        lockoutMinutes: 30,
      });
      assert.equal(updated.requireAdminMfa, true);
      assert.equal(updated.sessionTtlHours, 24);
      assert.equal(updated.maxLoginAttempts, 12);
      assert.equal(updated.lockoutMinutes, 30);

      const persisted = getSecurityPolicy();
      assert.equal(persisted.sessionTtlHours, 24);

      const newSession = await signIn('member@example.test', password);
      assert.ok(newSession.expiresAt !== undefined);
      const deltaHours = (newSession.expiresAt! - Date.now()) / 3600_000;
      assert.ok(deltaHours > 23.5 && deltaHours <= 24.1);
    });

    await t.test('disableMfa works with verified password and non-admin is blocked (403) from admin actions', async () => {
      await assert.rejects(
        disableMfa(admin, { password: 'wrong-password' }),
        (e: unknown) => e instanceof AuthError && e.status === 401
      );
      const disabled = await disableMfa(admin, { password });
      assert.equal(disabled.enabled, false);
      assert.equal(getMfaStatus(admin).enabled, false);

      // Non-admin blocked from admin security operations
      assert.throws(() => updateSecurityPolicy(member, { sessionTtlHours: 6 }), (e: unknown) => e instanceof AuthError && e.status === 403);
      assert.throws(() => adminResetUserMfa(member, admin.id), (e: unknown) => e instanceof AuthError && e.status === 403);
      assert.throws(() => adminRevokeUserSessions(member, admin.id), (e: unknown) => e instanceof AuthError && e.status === 403);
      assert.throws(() => listPortalAccountsSecurity(member), (e: unknown) => e instanceof AuthError && e.status === 403);
      assert.throws(() => listSecurityAuditEvents(member), (e: unknown) => e instanceof AuthError && e.status === 403);

      // Verify portal accounts security list never leaks hashes or secrets
      const accounts = listPortalAccountsSecurity(admin);
      assert.equal(accounts.length, 2);
      for (const acc of accounts) {
        assert.equal('password_hash' in acc, false);
        assert.equal('secret_enc' in acc, false);
        assert.equal('recovery_hashes' in acc, false);
      }

      // Verify HTTP /api/admin/security enforces 403 for non-admin POST admin actions and returns admin data on GET
      const freshAdminLogin = await signIn('admin@example.test', password);
      const freshMemberLogin = await signIn('member@example.test', password);

      const adminGetRes = await securityGet(req(freshAdminLogin.cookie));
      assert.equal(adminGetRes.status, 200);
      const adminGetJson = await adminGetRes.json();
      assert.ok(Array.isArray(adminGetJson.accounts));
      assert.ok(Array.isArray(adminGetJson.auditEvents));
      assert.ok(adminGetJson.auditEvents.some((ev: { event: string }) => ev.event === 'mfa_enabled'));
      assert.ok(adminGetJson.auditEvents.some((ev: { event: string }) => ev.event === 'admin_mfa_reset'));
      assert.ok(adminGetJson.auditEvents.some((ev: { event: string }) => ev.event === 'security_policy_updated'));

      const memberGetRes = await securityGet(req(freshMemberLogin.cookie));
      assert.equal(memberGetRes.status, 200);
      const memberGetJson = await memberGetRes.json();
      assert.equal(memberGetJson.accounts, undefined);
      assert.equal(memberGetJson.auditEvents, undefined);

      const memberPolicyRes = await securityPost(
        new Request('https://tayco.test/api/admin/security', {
          method: 'POST',
          headers: {
            origin: 'https://tayco.test',
            'content-type': 'application/json',
            ...cookieHeader(freshMemberLogin.cookie),
          },
          body: JSON.stringify({ action: 'update_policy', sessionTtlHours: 4 }),
        })
      );
      assert.equal(memberPolicyRes.status, 403);
    });
  } finally {
    for (const [name, value] of Object.entries({
      TAYCO_AUTH_DB_PATH: previous.db,
      TAYCO_SESSION_SECRET: previous.secret,
      TAYCO_APP_URL: previous.url,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    rmSync(folder, { recursive: true, force: true });
  }
});
