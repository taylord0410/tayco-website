import {
  adminResetUserMfa,
  adminRevokeUserSessions,
  assertSameOrigin,
  AuthError,
  beginMfaEnrollment,
  confirmMfaEnrollment,
  disableMfa,
  getMfaStatus,
  getSecurityPolicy,
  listPortalAccountsSecurity,
  listSecurityAuditEvents,
  requireActor,
  requireRole,
  updateSecurityPolicy,
} from '@/lib/auth';
import { authFailure, authJson, publicAuthActor, readAuthBody } from '@/lib/auth-http';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const actor = await requireActor(request);
    const mfaStatus = getMfaStatus(actor);
    const policy = getSecurityPolicy();
    const isAdmin = actor.role === 'admin';
    return authJson({
      actor: publicAuthActor(actor),
      mfaStatus,
      policy,
      ...(isAdmin
        ? {
            accounts: listPortalAccountsSecurity(actor),
            auditEvents: listSecurityAuditEvents(actor, 60),
          }
        : {}),
      connectOriginConfigured: Boolean(process.env.TAYCO_CONNECT_ORIGIN?.trim()),
    });
  } catch (error) {
    return authFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request);
    const body = await readAuthBody(request);
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    if (action === 'begin_mfa') {
      const enrollment = beginMfaEnrollment(actor);
      return authJson({ enrollment, mfaStatus: getMfaStatus(actor) });
    }

    if (action === 'confirm_mfa') {
      const code = typeof body.code === 'string' ? body.code : '';
      const result = confirmMfaEnrollment(actor, code);
      return authJson({
        result,
        mfaStatus: getMfaStatus(actor),
        ...(actor.role === 'admin'
          ? {
              accounts: listPortalAccountsSecurity(actor),
              auditEvents: listSecurityAuditEvents(actor, 60),
            }
          : {}),
      });
    }

    if (action === 'disable_mfa') {
      const result = await disableMfa(actor, {
        code: typeof body.code === 'string' ? body.code : undefined,
        password: typeof body.password === 'string' ? body.password : undefined,
      });
      return authJson({
        result,
        mfaStatus: getMfaStatus(actor),
        ...(actor.role === 'admin'
          ? {
              accounts: listPortalAccountsSecurity(actor),
              auditEvents: listSecurityAuditEvents(actor, 60),
            }
          : {}),
      });
    }

    if (action === 'update_policy') {
      requireRole(actor, ['admin']);
      const patch: Record<string, unknown> = {};
      if ('requireAdminMfa' in body) patch.requireAdminMfa = body.requireAdminMfa;
      if ('requireStandardUserMfaFirstLogin' in body) {
        patch.requireStandardUserMfaFirstLogin = body.requireStandardUserMfaFirstLogin;
      }
      if ('sessionTtlHours' in body) patch.sessionTtlHours = body.sessionTtlHours;
      if ('maxLoginAttempts' in body) patch.maxLoginAttempts = body.maxLoginAttempts;
      if ('lockoutMinutes' in body) patch.lockoutMinutes = body.lockoutMinutes;

      const policy = updateSecurityPolicy(actor, patch as Parameters<typeof updateSecurityPolicy>[1]);
      return authJson({
        policy,
        auditEvents: listSecurityAuditEvents(actor, 60),
      });
    }

    if (action === 'reset_user_mfa') {
      requireRole(actor, ['admin']);
      const userId = typeof body.userId === 'string' ? body.userId : '';
      const reset = adminResetUserMfa(actor, userId);
      return authJson({
        reset,
        accounts: listPortalAccountsSecurity(actor),
        auditEvents: listSecurityAuditEvents(actor, 60),
      });
    }

    if (action === 'revoke_user_sessions') {
      requireRole(actor, ['admin']);
      const userId = typeof body.userId === 'string' ? body.userId : '';
      const revoked = adminRevokeUserSessions(actor, userId);
      return authJson({
        revoked,
        accounts: listPortalAccountsSecurity(actor),
        auditEvents: listSecurityAuditEvents(actor, 60),
      });
    }

    throw new AuthError('Unknown security action.', 400);
  } catch (error) {
    return authFailure(error);
  }
}
