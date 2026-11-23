'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { signDeviceRequest } from '@/lib/connect-device-proof-client';
import type {
  MfaStatus,
  PortalAccountSecurityView,
  SecurityAuditEventView,
  SecurityPolicy,
} from '@/lib/auth';

type ConnectAccount = {
  email: string;
  username: string;
  role: 'admin' | 'member';
  active: boolean;
  version: number;
};

type ConnectInvitation = {
  email: string;
  username: string;
  role: string;
  expiresAt: number;
  version: string;
};

type ConnectDirectory = {
  accounts: ConnectAccount[];
  invitations: ConnectInvitation[];
  origin: string;
};

type EnrollmentState = {
  secret: string;
  otpAuthUri: string;
  issuer: string;
  accountName: string;
};

type SubTab = 'connect' | 'mfa_policy' | 'audit';

const inputClass =
  'mt-1.5 min-h-11 w-full rounded-xl border border-slate-600/90 bg-[#071122] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-[#eab869] focus:ring-2 focus:ring-[#eab869]/25';
const primaryBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#eab869] to-[#c99b32] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.1em] text-[#071122] shadow-[0_8px_24px_rgba(212,175,55,0.22)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-50';
const secondaryBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-600 bg-[#0b1930] px-4 py-2.5 text-xs font-semibold text-slate-100 transition hover:border-[#eab869]/60 hover:text-[#f3d37a] disabled:opacity-50';
const dangerBtn =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:border-rose-400 hover:bg-rose-950/70 disabled:opacity-50';

function formatSecretGroups(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

function formatDateTime(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  return (
    new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }) + ' UTC'
  );
}

function formatAuditEventLabel(event: string): string {
  const map: Record<string, string> = {
    mfa_enrollment_started: '2FA Setup Started',
    mfa_enabled: '2FA Activated',
    mfa_disabled: '2FA Disabled',
    mfa_verified: '2FA Code Verified',
    mfa_recovery_used: '2FA Recovery Code Used',
    mfa_failed: '2FA Verification Failed',
    admin_mfa_reset: 'Admin 2FA Reset',
    admin_sessions_revoked: 'Sessions Revoked',
    security_policy_updated: 'Security Policy Updated',
    'session.created': 'Session Created',
    'session.signed_out': 'Signed Out',
    'password.changed': 'Password Changed',
    'invitation.created': 'Invitation Issued',
    'invitation.accepted': 'Invitation Accepted',
    'account.access_updated': 'Account Access Updated',
  };
  return map[event] || event.replace(/[._]/g, ' ');
}

function auditEventTone(event: string): string {
  if (event.includes('failed') || event.includes('reset') || event.includes('disabled') || event.includes('revoked')) {
    return 'border-rose-400/35 bg-rose-950/50 text-rose-200';
  }
  if (event.includes('mfa_enabled') || event.includes('mfa_verified') || event.includes('policy')) {
    return 'border-emerald-400/35 bg-emerald-950/50 text-emerald-200';
  }
  if (event.includes('recovery')) {
    return 'border-amber-300/40 bg-amber-950/50 text-amber-200';
  }
  return 'border-slate-600/80 bg-slate-900/70 text-slate-200';
}

export default function AdminSecurityConnectConsole() {
  const [subTab, setSubTab] = useState<SubTab>('connect');

  // Portal security state
  const [loadingSecurity, setLoadingSecurity] = useState(true);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState('');
  const [securityNotice, setSecurityNotice] = useState('');
  const [mfaStatus, setMfaStatus] = useState<MfaStatus | null>(null);
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [accounts, setAccounts] = useState<PortalAccountSecurityView[]>([]);
  const [auditEvents, setAuditEvents] = useState<SecurityAuditEventView[]>([]);
  const [connectOriginConfigured, setConnectOriginConfigured] = useState(false);

  // MFA enrollment / disable interactive state
  const [enrollment, setEnrollment] = useState<EnrollmentState | null>(null);
  const [confirmCode, setConfirmCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disableCode, setDisableCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [copiedFlag, setCopiedFlag] = useState('');

  // Editable policy form state
  const [policyForm, setPolicyForm] = useState({
    requireAdminMfa: false,
    requireStandardUserMfaFirstLogin: true,
    sessionTtlHours: 12,
    maxLoginAttempts: 8,
    lockoutMinutes: 15,
  });

  // TAYCO Connect bridge state
  const [connectDirectory, setConnectDirectory] = useState<ConnectDirectory | null>(null);
  const [connectChecked, setConnectChecked] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState('');
  const [connectNotice, setConnectNotice] = useState('');
  const [connectInviteLink, setConnectInviteLink] = useState('');
  const [renderNowMs, setRenderNowMs] = useState<number>(() => Date.now());

  const syncPolicyForm = useCallback((nextPolicy: SecurityPolicy) => {
    setPolicy(nextPolicy);
    setPolicyForm({
      requireAdminMfa: nextPolicy.requireAdminMfa,
      requireStandardUserMfaFirstLogin: nextPolicy.requireStandardUserMfaFirstLogin,
      sessionTtlHours: nextPolicy.sessionTtlHours,
      maxLoginAttempts: nextPolicy.maxLoginAttempts,
      lockoutMinutes: nextPolicy.lockoutMinutes,
    });
  }, []);

  const loadSecurity = useCallback(async () => {
    setLoadingSecurity(true);
    setSecurityError('');
    try {
      const response = await fetch('/api/admin/security', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to load security settings.');
      }
      setMfaStatus(data.mfaStatus ?? null);
      if (data.policy) syncPolicyForm(data.policy);
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
      setAuditEvents(Array.isArray(data.auditEvents) ? data.auditEvents : []);
      setConnectOriginConfigured(Boolean(data.connectOriginConfigured));
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Unable to load security console.');
    } finally {
      setLoadingSecurity(false);
    }
  }, [syncPolicyForm]);

  const callConnectApi = useCallback(async (body?: Record<string, unknown>) => {
    const command = String(body?.action || 'directory');
    const originResponse = await fetch('/api/admin/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'proof-origin' }),
      cache: 'no-store',
    });
    if (!originResponse.ok) {
      const errData = await originResponse.json().catch(() => ({}));
      throw new Error(errData.error || 'TAYCO Connect administration origin is unavailable.');
    }
    const { origin } = await originResponse.json();
    const target =
      '/api/connect/auth/' +
      (command === 'directory'
        ? 'admin/directory'
        : command === 'login' || command === 'logout'
          ? command
          : 'admin/manage');
    const payload =
      command === 'login'
        ? {
            email: body!.email,
            password: body!.password,
            code: body!.code,
            adminOnly: true,
          }
        : command === 'logout'
          ? {}
          : body;
    const upstreamRequest = new Request(origin + target, {
      method: body ? 'POST' : 'GET',
      ...(body
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        : {}),
    });
    const signed = await signDeviceRequest(upstreamRequest, (proof) =>
      fetch('/api/admin/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'device-challenge',
          operation: command,
          publicKey: proof.publicKey,
          bodyHash: proof.bodyHash,
        }),
        cache: 'no-store',
      })
    );
    const response =
      signed instanceof Response
        ? signed
        : await fetch('/api/admin/connect', {
            cache: 'no-store',
            headers: signed,
            ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
          });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        setConnectDirectory(null);
        setConnectInviteLink('');
      }
      throw new Error(data.error || 'TAYCO Connect administration is unavailable.');
    }
    return data;
  }, []);

  const refreshConnectDirectory = useCallback(async () => {
    const dir = await callConnectApi();
    setConnectDirectory(dir as ConnectDirectory);
    setRenderNowMs(Date.now());
  }, [callConnectApi]);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/security', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Unable to load security settings.');
        }
        if (!active) return;
        setMfaStatus(data.mfaStatus ?? null);
        if (data.policy) syncPolicyForm(data.policy);
        setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
        setAuditEvents(Array.isArray(data.auditEvents) ? data.auditEvents : []);
        setConnectOriginConfigured(Boolean(data.connectOriginConfigured));
        setSecurityError('');
      })
      .catch((error) => {
        if (active) {
          setSecurityError(error instanceof Error ? error.message : 'Unable to load security console.');
        }
      })
      .finally(() => {
        if (active) setLoadingSecurity(false);
      });
    return () => {
      active = false;
    };
  }, [syncPolicyForm]);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => callConnectApi())
      .then((value) => {
        if (active) {
          setConnectDirectory(value as ConnectDirectory);
          setRenderNowMs(Date.now());
        }
      })
      .catch(() => {
        // Not verified with Connect yet — login form will be shown cleanly.
      })
      .finally(() => {
        if (active) setConnectChecked(true);
      });
    return () => {
      active = false;
    };
  }, [callConnectApi]);

  async function runConnectAction(body: Record<string, unknown>, successMessage: string) {
    setConnectBusy(true);
    setConnectError('');
    setConnectNotice('');
    setConnectInviteLink('');
    try {
      const result = await callConnectApi(body);
      if (body.action === 'logout') {
        setConnectDirectory(null);
      } else {
        if (body.action === 'invite' && result.origin && result.token) {
          setConnectInviteLink(`${result.origin}/#invite=${result.token}`);
        }
        await refreshConnectDirectory();
      }
      setConnectNotice(successMessage);
    } catch (error) {
      setConnectError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setConnectBusy(false);
    }
  }

  function handleConnectLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    void runConnectAction(
      {
        action: 'login',
        email: fd.get('email'),
        password: fd.get('password'),
        code: fd.get('code'),
      },
      'TAYCO Connect administrator verified.'
    );
    form.reset();
  }

  function handleConnectInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    void runConnectAction(
      {
        action: 'invite',
        email: fd.get('email'),
        username: fd.get('username'),
        role: fd.get('role'),
      },
      'Invitation created. Share the one-time activation link privately; it expires in 48 hours.'
    );
    form.reset();
  }

  async function postSecurity(body: Record<string, unknown>) {
    const response = await fetch('/api/admin/security', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Security action failed.');
    }
    return data;
  }

  async function handleBeginMfa() {
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityNotice('');
    setRecoveryCodes(null);
    try {
      const data = await postSecurity({ action: 'begin_mfa' });
      setEnrollment(data.enrollment as EnrollmentState);
      if (data.mfaStatus) setMfaStatus(data.mfaStatus as MfaStatus);
      setConfirmCode('');
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Unable to start 2FA setup.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleConfirmMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityNotice('');
    try {
      const data = await postSecurity({ action: 'confirm_mfa', code: confirmCode.trim() });
      setEnrollment(null);
      setConfirmCode('');
      if (data.mfaStatus) setMfaStatus(data.mfaStatus as MfaStatus);
      if (Array.isArray(data.result?.recoveryCodes)) {
        setRecoveryCodes(data.result.recoveryCodes as string[]);
      }
      if (Array.isArray(data.accounts)) setAccounts(data.accounts as PortalAccountSecurityView[]);
      if (Array.isArray(data.auditEvents)) setAuditEvents(data.auditEvents as SecurityAuditEventView[]);
      setSecurityNotice('Two-factor authentication is now active on your administrator account. Save your recovery codes below.');
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Verification failed.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleDisableMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityNotice('');
    try {
      const data = await postSecurity({
        action: 'disable_mfa',
        code: disableCode.trim() || undefined,
        password: disablePassword || undefined,
      });
      if (data.mfaStatus) setMfaStatus(data.mfaStatus as MfaStatus);
      if (Array.isArray(data.accounts)) setAccounts(data.accounts as PortalAccountSecurityView[]);
      if (Array.isArray(data.auditEvents)) setAuditEvents(data.auditEvents as SecurityAuditEventView[]);
      setDisableCode('');
      setDisablePassword('');
      setRecoveryCodes(null);
      setSecurityNotice('Two-factor authentication has been disabled for your account.');
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Unable to disable 2FA.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleSavePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityNotice('');
    try {
      const data = await postSecurity({
        action: 'update_policy',
        requireAdminMfa: policyForm.requireAdminMfa,
        requireStandardUserMfaFirstLogin: policyForm.requireStandardUserMfaFirstLogin,
        sessionTtlHours: Number(policyForm.sessionTtlHours),
        maxLoginAttempts: Number(policyForm.maxLoginAttempts),
        lockoutMinutes: Number(policyForm.lockoutMinutes),
      });
      if (data.policy) syncPolicyForm(data.policy as SecurityPolicy);
      if (Array.isArray(data.auditEvents)) setAuditEvents(data.auditEvents as SecurityAuditEventView[]);
      setSecurityNotice('Organization security policy updated.');
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Unable to update policy.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleAdminResetMfa(account: PortalAccountSecurityView) {
    if (
      !window.confirm(
        `Reset 2FA for ${account.email}? Their secret will be cleared, all active sessions will be signed out, and they will configure a new authenticator on their next login.`
      )
    ) {
      return;
    }
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityNotice('');
    try {
      const data = await postSecurity({ action: 'reset_user_mfa', userId: account.id });
      if (Array.isArray(data.accounts)) setAccounts(data.accounts as PortalAccountSecurityView[]);
      if (Array.isArray(data.auditEvents)) setAuditEvents(data.auditEvents as SecurityAuditEventView[]);
      setSecurityNotice(
        `2FA reset for ${account.email}. Active sessions revoked and first-login re-enrollment armed.`
      );
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Unable to reset user 2FA.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleRevokeSessions(account: PortalAccountSecurityView) {
    if (!window.confirm(`Sign ${account.email} out on all devices?`)) {
      return;
    }
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityNotice('');
    try {
      const data = await postSecurity({ action: 'revoke_user_sessions', userId: account.id });
      if (Array.isArray(data.accounts)) setAccounts(data.accounts as PortalAccountSecurityView[]);
      if (Array.isArray(data.auditEvents)) setAuditEvents(data.auditEvents as SecurityAuditEventView[]);
      setSecurityNotice(`Signed out all active sessions for ${account.email}.`);
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Unable to revoke sessions.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(label);
      window.setTimeout(() => setCopiedFlag(''), 2500);
    } catch {
      setSecurityError('Clipboard access was blocked by the browser. Copy the text manually.');
    }
  }

  const mfaActiveCount = accounts.filter((a) => a.mfaEnabled).length;
  const totalActiveSessions = accounts.reduce((sum, a) => sum + a.activeSessions, 0);

  return (
    <div className="space-y-6" data-testid="admin-security-connect-console">
      {/* Executive Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#eab869]/30 bg-[#0d182b] p-4 shadow-lg">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#eab869]">My Admin 2FA</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-lg font-bold text-white">
              {mfaStatus?.enabled ? 'Protected (TOTP)' : 'Not Enrolled'}
            </span>
            <span
              className={
                'rounded-full border px-2.5 py-0.5 text-[11px] font-bold ' +
                (mfaStatus?.enabled
                  ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-200'
                  : 'border-amber-300/40 bg-amber-950/60 text-amber-200')
              }
            >
              {mfaStatus?.enabled ? 'Active' : 'Action Recommended'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            {mfaStatus?.enabled
              ? `${mfaStatus.remainingRecoveryCodes} recovery codes remaining`
              : 'RFC 6238 authenticator ready'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-700/80 bg-[#0d182b] p-4 shadow-lg">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Portal Accounts</p>
          <p className="mt-2 text-2xl font-bold text-white">
            {mfaActiveCount}{' '}
            <span className="text-sm font-medium text-slate-400">/ {accounts.length} with 2FA</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-400">{totalActiveSessions} active sessions across tenant</p>
        </div>

        <div className="rounded-2xl border border-slate-700/80 bg-[#0d182b] p-4 shadow-lg">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Session Policy</p>
          <p className="mt-2 text-2xl font-bold text-white">
            {policy ? `${policy.sessionTtlHours}h` : '12h'}{' '}
            <span className="text-sm font-medium text-slate-400">TTL</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-400">
            Lockout: {policy?.maxLoginAttempts ?? 8} attempts / {policy?.lockoutMinutes ?? 15}m
          </p>
        </div>

        <div className="rounded-2xl border border-slate-700/80 bg-[#0d182b] p-4 shadow-lg">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">TAYCO Connect Bridge</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-lg font-bold text-white">
              {connectDirectory ? 'Unlocked' : connectOriginConfigured ? 'Locked' : 'Standby'}
            </span>
            <span
              className={
                'rounded-full border px-2.5 py-0.5 text-[11px] font-bold ' +
                (connectDirectory
                  ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-200'
                  : 'border-slate-600 bg-slate-900 text-slate-300')
              }
            >
              {connectDirectory ? `${connectDirectory.accounts.length} users` : 'Verify Admin'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">Cryptographic device-proof admin channel</p>
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div
        role="tablist"
        aria-label="Security and Connect sections"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-[#091528] p-2"
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            role="tab"
            data-testid="security-tab-connect"
            aria-selected={subTab === 'connect'}
            onClick={() => setSubTab('connect')}
            className={
              'min-h-10 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-[0.1em] transition ' +
              (subTab === 'connect'
                ? 'bg-[#eab869] text-[#071122] shadow-md'
                : 'text-slate-300 hover:bg-white/5 hover:text-white')
            }
          >
            TAYCO Connect Users
          </button>
          <button
            type="button"
            role="tab"
            data-testid="security-tab-mfa-policy"
            aria-selected={subTab === 'mfa_policy'}
            onClick={() => setSubTab('mfa_policy')}
            className={
              'min-h-10 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-[0.1em] transition ' +
              (subTab === 'mfa_policy'
                ? 'bg-[#eab869] text-[#071122] shadow-md'
                : 'text-slate-300 hover:bg-white/5 hover:text-white')
            }
          >
            2FA &amp; Security Policies
          </button>
          <button
            type="button"
            role="tab"
            data-testid="security-tab-audit"
            aria-selected={subTab === 'audit'}
            onClick={() => setSubTab('audit')}
            className={
              'min-h-10 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-[0.1em] transition ' +
              (subTab === 'audit'
                ? 'bg-[#eab869] text-[#071122] shadow-md'
                : 'text-slate-300 hover:bg-white/5 hover:text-white')
            }
          >
            Security Audit Log ({auditEvents.length})
          </button>
        </div>

        <button
          type="button"
          className={secondaryBtn}
          disabled={loadingSecurity || securityBusy}
          onClick={() => void loadSecurity()}
        >
          {loadingSecurity ? 'Syncing…' : 'Refresh Security State'}
        </button>
      </div>

      {/* Global Security Alerts */}
      {securityError && (
        <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-100">
          {securityError}
        </p>
      )}
      {securityNotice && (
        <p role="status" className="rounded-xl border border-emerald-400/35 bg-emerald-950/45 px-4 py-3 text-sm text-emerald-100">
          {securityNotice}
        </p>
      )}

      {/* TAB 1: TAYCO CONNECT USERS */}
      {subTab === 'connect' && (
        <section className="space-y-5" data-testid="security-panel-connect">
          <div className="rounded-2xl border border-[#eab869]/35 bg-[#0d182b] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#eab869]">
                  Zero-Trust 2FA Model · TAYCO Connect
                </p>
                <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-200">
                  Standard users configure their own 2FA authenticator on first login directly inside TAYCO Connect —
                  administrators never see user TOTP secrets.
                </p>
              </div>
              {!connectOriginConfigured && (
                <span className="rounded-full border border-amber-300/40 bg-amber-950/50 px-3 py-1 text-xs font-semibold text-amber-200">
                  TAYCO_CONNECT_ORIGIN not set in this environment
                </span>
              )}
            </div>
          </div>

          {connectError && (
            <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-100">
              {connectError}
            </p>
          )}
          {connectNotice && (
            <p role="status" className="rounded-xl border border-emerald-400/35 bg-emerald-950/45 px-4 py-3 text-sm text-emerald-100">
              {connectNotice}
            </p>
          )}

          {!connectChecked ? (
            <div className="rounded-2xl border border-slate-700/80 bg-[#0d182b] p-6 text-sm text-slate-300">
              Checking TAYCO Connect device-proof session…
            </div>
          ) : !connectDirectory ? (
            <form
              onSubmit={handleConnectLogin}
              className="max-w-xl space-y-4 rounded-2xl border border-[#eab869]/30 bg-[#0d182b] p-6 shadow-xl"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#eab869]">
                  Step-Up Connect Verification
                </p>
                <h3 className="mt-1 text-lg font-bold text-white">Verify Connect Administrator Account</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  TAYCO Connect maintains isolated credentials and TOTP verification signed by your browser device key.
                  Your Portal password is never shared with Connect.
                </p>
              </div>

              <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-slate-200">
                Connect Admin Email
                <input
                  className={inputClass}
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="admin@tayco.llc"
                  required
                />
              </label>

              <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-slate-200">
                Connect Password
                <input
                  className={inputClass}
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  minLength={12}
                  required
                />
              </label>

              <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-slate-200">
                6-Digit Authenticator Code
                <input
                  className={inputClass + ' font-mono tracking-[0.22em]'}
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="000000"
                  required
                />
              </label>

              <button type="submit" className={primaryBtn} disabled={connectBusy}>
                {connectBusy ? 'Verifying Device Proof…' : 'Unlock Connect User Directory'}
              </button>
            </form>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={connectDirectory.origin}
                  target="_blank"
                  rel="noreferrer"
                  className={primaryBtn}
                >
                  Open TAYCO Connect ↗
                </a>
                <button
                  type="button"
                  className={secondaryBtn}
                  disabled={connectBusy}
                  onClick={() => {
                    setConnectError('');
                    void refreshConnectDirectory().catch((e) =>
                      setConnectError(e instanceof Error ? e.message : 'Unable to refresh directory.')
                    );
                  }}
                >
                  Refresh Directory
                </button>
                <button
                  type="button"
                  className={dangerBtn}
                  disabled={connectBusy}
                  onClick={() =>
                    void runConnectAction(
                      { action: 'logout' },
                      'TAYCO Connect administration locked. Your Portal session remains open.'
                    )
                  }
                >
                  Lock Connect Admin
                </button>
              </div>

              {/* Invite New Connect User */}
              <form
                onSubmit={handleConnectInvite}
                className="space-y-4 rounded-2xl border border-slate-700/80 bg-[#0d182b] p-6"
              >
                <div>
                  <h3 className="text-base font-bold text-white">Invite Team Member to TAYCO Connect</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Generates a one-time 48-hour private activation link. The invited user sets their own password and
                    2FA authenticator upon first sign-in.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-slate-200">
                    Email
                    <input className={inputClass} name="email" type="email" placeholder="member@tayco.llc" required />
                  </label>
                  <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-slate-200">
                    Username
                    <input
                      className={inputClass}
                      name="username"
                      pattern="[a-z][a-z0-9._-]{2,31}"
                      minLength={3}
                      maxLength={32}
                      placeholder="j.smith"
                      required
                    />
                  </label>
                  <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-slate-200">
                    Role
                    <select className={inputClass} name="role" defaultValue="member">
                      <option value="member">Member</option>
                      <option value="admin">Administrator</option>
                    </select>
                  </label>
                </div>

                <button type="submit" className={primaryBtn} disabled={connectBusy}>
                  {connectBusy ? 'Creating Invitation…' : 'Create 48h Private Invitation'}
                </button>
              </form>

              {connectInviteLink && (
                <div className="rounded-2xl border border-[#eab869]/50 bg-[#15243d] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#f3d37a]">
                      One-Time Private Activation Link (Expires in 48h)
                    </p>
                    <button
                      type="button"
                      className={secondaryBtn}
                      onClick={() => void copyText('connect-link', connectInviteLink)}
                    >
                      {copiedFlag === 'connect-link' ? 'Copied ✓' : 'Copy Link'}
                    </button>
                  </div>
                  <input
                    aria-label="Private activation link"
                    className={inputClass + ' font-mono text-xs'}
                    readOnly
                    value={connectInviteLink}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <p className="mt-2 text-xs text-slate-300">
                    Visible only for this operation. Share privately with the invited user — it is not stored in the
                    directory.
                  </p>
                </div>
              )}

              {/* Connect Accounts Grid */}
              <div className="space-y-3">
                <h3 className="text-base font-bold text-white">
                  TAYCO Connect Accounts ({connectDirectory.accounts.length})
                </h3>
                {connectDirectory.accounts.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-700 bg-[#091528] p-5 text-sm text-slate-400">
                    No activated Connect accounts yet.
                  </p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {connectDirectory.accounts.map((account) => (
                      <form
                        key={account.email + account.version}
                        onSubmit={(event) => {
                          event.preventDefault();
                          const fd = new FormData(event.currentTarget);
                          if (window.confirm('Update this Connect account and sign it out on all devices?')) {
                            void runConnectAction(
                              {
                                action: 'update',
                                email: account.email,
                                version: account.version,
                                role: fd.get('role'),
                                active: fd.get('active') === 'on',
                              },
                              `Updated ${account.username} and revoked active sessions.`
                            );
                          }
                        }}
                        className="rounded-2xl border border-slate-700/80 bg-[#0d182b] p-5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h4 className="font-bold text-white">{account.username}</h4>
                            <p className="break-all text-xs text-slate-400">{account.email}</p>
                          </div>
                          <span
                            className={
                              'rounded-full border px-2.5 py-0.5 text-[11px] font-bold ' +
                              (account.active
                                ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-200'
                                : 'border-rose-400/40 bg-rose-950/60 text-rose-200')
                            }
                          >
                            {account.active ? 'Active' : 'Suspended'}
                          </span>
                        </div>

                        <label className="mt-4 block text-xs font-semibold uppercase tracking-[0.1em] text-slate-300">
                          Role
                          <select name="role" defaultValue={account.role} className={inputClass}>
                            <option value="member">Member</option>
                            <option value="admin">Administrator</option>
                          </select>
                        </label>

                        <label className="mt-3 flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-200">
                          <input
                            type="checkbox"
                            name="active"
                            defaultChecked={account.active}
                            className="h-4 w-4 accent-[#eab869]"
                          />
                          Enable Connect access
                        </label>

                        <div className="mt-4 flex flex-wrap gap-2">
                          <button type="submit" className={primaryBtn} disabled={connectBusy}>
                            Save Access
                          </button>
                          <button
                            type="button"
                            className={dangerBtn}
                            disabled={connectBusy}
                            onClick={() => {
                              if (window.confirm(`Sign ${account.username} out on every device?`)) {
                                void runConnectAction(
                                  {
                                    action: 'revoke',
                                    email: account.email,
                                    version: account.version,
                                  },
                                  `Signed out all devices for ${account.username}.`
                                );
                              }
                            }}
                          >
                            Sign Out All Devices
                          </button>
                        </div>
                      </form>
                    ))}
                  </div>
                )}
              </div>

              {/* Pending Invitations */}
              <div className="space-y-3">
                <h3 className="text-base font-bold text-white">
                  Pending Connect Invitations ({connectDirectory.invitations.length})
                </h3>
                {connectDirectory.invitations.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-700 bg-[#091528] p-5 text-sm text-slate-400">
                    No pending Connect invitations.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {connectDirectory.invitations.map((inv) => (
                      <li
                        key={inv.email}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-[#0d182b] p-4"
                      >
                        <div className="min-w-0">
                          <p className="break-all font-semibold text-white">{inv.email}</p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {inv.username} · {inv.role} ·{' '}
                            {inv.expiresAt <= renderNowMs ? 'Expired' : 'Expires'} {formatDateTime(inv.expiresAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          className={dangerBtn}
                          disabled={connectBusy}
                          onClick={() => {
                            if (window.confirm('Cancel this invitation? Its activation link will stop working.')) {
                              void runConnectAction(
                                {
                                  action: 'cancel',
                                  email: inv.email,
                                  version: inv.version,
                                },
                                `Invitation for ${inv.email} cancelled.`
                              );
                            }
                          }}
                        >
                          Cancel Invitation
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: 2FA & SECURITY POLICIES */}
      {subTab === 'mfa_policy' && (
        <section className="space-y-6" data-testid="security-panel-mfa-policy">
          <div className="grid gap-6 xl:grid-cols-2">
            {/* My Administrator 2FA (TOTP) Card */}
            <div className="rounded-2xl border border-[#eab869]/35 bg-[#0d182b] p-6 shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#eab869]">
                    RFC 6238 Authenticator
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-white">My Administrator 2FA (TOTP)</h3>
                </div>
                <span
                  className={
                    'rounded-full border px-3 py-1 text-xs font-bold ' +
                    (mfaStatus?.enabled
                      ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-200'
                      : 'border-amber-300/40 bg-amber-950/60 text-amber-200')
                  }
                >
                  {mfaStatus?.enabled ? 'Active' : 'Not configured'}
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Protect your administrator portal session with any standard TOTP app (Google Authenticator, Microsoft
                Authenticator, Authy, or 1Password). Secrets are encrypted with AES-256-GCM at rest and never sent to
                third-party QR services.
              </p>

              {/* Not enabled & not yet enrolling */}
              {!mfaStatus?.enabled && !enrollment && (
                <div className="mt-5">
                  <button
                    type="button"
                    data-testid="begin-mfa-setup"
                    className={primaryBtn}
                    disabled={securityBusy}
                    onClick={() => void handleBeginMfa()}
                  >
                    {securityBusy ? 'Generating Secret…' : 'Setup 2FA'}
                  </button>
                </div>
              )}

              {/* Enrollment Step */}
              {!mfaStatus?.enabled && enrollment && (
                <div className="mt-5 space-y-4 rounded-2xl border border-[#eab869]/40 bg-[#071122] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#f3d37a]">
                      Step 1 · Add Account to Authenticator App
                    </p>
                    <button
                      type="button"
                      className="text-xs font-semibold text-slate-400 underline hover:text-white"
                      onClick={() => setEnrollment(null)}
                    >
                      Cancel
                    </button>
                  </div>

                  <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-300">
                    <li>
                      Open <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>,{' '}
                      <strong>Authy</strong>, or <strong>1Password</strong> and choose <em>Enter a setup key</em>.
                    </li>
                    <li>
                      Account name: <span className="font-mono text-white">{enrollment.accountName}</span> · Issuer:{' '}
                      <span className="font-mono text-white">{enrollment.issuer}</span> · Type:{' '}
                      <span className="text-white">Time-based (30s, 6 digits, SHA-1)</span>.
                    </li>
                  </ol>

                  <div className="rounded-xl border border-slate-700 bg-[#0b182c] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                        Base32 Setup Key (Zero-Leak Local)
                      </span>
                      <button
                        type="button"
                        className="rounded-lg border border-[#eab869]/40 bg-[#eab869]/15 px-2.5 py-1 text-[11px] font-bold text-[#f3d37a] hover:bg-[#eab869]/25"
                        onClick={() => void copyText('secret', enrollment.secret)}
                      >
                        {copiedFlag === 'secret' ? 'Copied ✓' : 'Copy Key'}
                      </button>
                    </div>
                    <p
                      data-testid="mfa-setup-secret"
                      className="mt-2 select-all break-all font-mono text-sm font-bold tracking-[0.14em] text-[#f3d37a]"
                    >
                      {formatSecretGroups(enrollment.secret)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-700 bg-[#0b182c] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                        otpauth:// Provisioning URI
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="rounded-lg border border-slate-600 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-[#eab869]/50"
                          onClick={() => void copyText('uri', enrollment.otpAuthUri)}
                        >
                          {copiedFlag === 'uri' ? 'Copied ✓' : 'Copy URI'}
                        </button>
                        <a
                          href={enrollment.otpAuthUri}
                          className="rounded-lg border border-[#eab869]/40 bg-[#eab869]/15 px-2.5 py-1 text-[11px] font-bold text-[#f3d37a] hover:bg-[#eab869]/25"
                        >
                          Open in App ↗
                        </a>
                      </div>
                    </div>
                    <p className="mt-2 select-all break-all font-mono text-[11px] text-slate-300">
                      {enrollment.otpAuthUri}
                    </p>
                  </div>

                  <form onSubmit={handleConfirmMfa} className="space-y-3 border-t border-slate-700/80 pt-4">
                    <label className="block text-xs font-bold uppercase tracking-[0.12em] text-[#f3d37a]">
                      Step 2 · Enter 6-Digit Verification Code
                      <input
                        className={inputClass + ' font-mono text-base tracking-[0.25em]'}
                        value={confirmCode}
                        onChange={(e) => setConfirmCode(e.target.value)}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="123456"
                        maxLength={8}
                        required
                      />
                    </label>
                    <button type="submit" className={primaryBtn} disabled={securityBusy}>
                      {securityBusy ? 'Verifying…' : 'Verify & Activate 2FA'}
                    </button>
                  </form>
                </div>
              )}

              {/* One-Time Recovery Codes Banner */}
              {recoveryCodes && recoveryCodes.length > 0 && (
                <div
                  data-testid="mfa-recovery-codes"
                  className="mt-5 space-y-3 rounded-2xl border border-amber-300/50 bg-amber-950/35 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-200">
                      Save Your One-Time Recovery Codes
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={secondaryBtn}
                        onClick={() => void copyText('recovery', recoveryCodes.join('\n'))}
                      >
                        {copiedFlag === 'recovery' ? 'Copied ✓' : 'Copy All'}
                      </button>
                      <button
                        type="button"
                        className={secondaryBtn}
                        onClick={() => window.print()}
                      >
                        Print
                      </button>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-amber-100/90">
                    Store these 8 single-use codes in your password manager or vault. They will never be displayed again.
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {recoveryCodes.map((code) => (
                      <code
                        key={code}
                        className="rounded-lg border border-amber-200/30 bg-[#071122] px-3 py-2 text-center font-mono text-xs font-bold tracking-[0.14em] text-[#f3d37a]"
                      >
                        {code}
                      </code>
                    ))}
                  </div>
                </div>
              )}

              {/* Active 2FA Details & Disable Control */}
              {mfaStatus?.enabled && (
                <div className="mt-5 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-700/80 bg-[#071122] p-3.5">
                      <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">Enrolled On</p>
                      <p className="mt-1 text-xs font-semibold text-white">{formatDateTime(mfaStatus.enrolledAt)}</p>
                    </div>
                    <div className="rounded-xl border border-slate-700/80 bg-[#071122] p-3.5">
                      <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">Recovery Codes Left</p>
                      <p className="mt-1 text-xs font-semibold text-emerald-200">
                        {mfaStatus.remainingRecoveryCodes} unused single-use codes
                      </p>
                    </div>
                  </div>

                  <details className="rounded-xl border border-rose-500/30 bg-[#071122]/80">
                    <summary className="cursor-pointer px-4 py-3 text-xs font-bold uppercase tracking-[0.12em] text-rose-200">
                      Disable Two-Factor Authentication
                    </summary>
                    <form onSubmit={handleDisableMfa} className="space-y-3 border-t border-slate-700/80 p-4">
                      <p className="text-xs text-slate-300">
                        Verify with a current 6-digit authenticator code (or recovery code) <strong>or</strong> your
                        current account password.
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-slate-200">
                          Authenticator / Recovery Code
                          <input
                            className={inputClass + ' font-mono'}
                            value={disableCode}
                            onChange={(e) => setDisableCode(e.target.value)}
                            placeholder="123456 or XXXX-XXXX"
                            maxLength={16}
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-200">
                          Or Current Password
                          <input
                            className={inputClass}
                            type="password"
                            value={disablePassword}
                            onChange={(e) => setDisablePassword(e.target.value)}
                            placeholder="••••••••••••"
                            maxLength={128}
                          />
                        </label>
                      </div>
                      <button
                        type="submit"
                        className={dangerBtn}
                        disabled={securityBusy || (!disableCode.trim() && !disablePassword)}
                      >
                        {securityBusy ? 'Disabling…' : 'Confirm & Disable 2FA'}
                      </button>
                    </form>
                  </details>
                </div>
              )}
            </div>

            {/* Organization Security Policy Card */}
            <form
              onSubmit={handleSavePolicy}
              className="space-y-5 rounded-2xl border border-slate-700/80 bg-[#0d182b] p-6 shadow-xl"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#eab869]">
                  Tenant-Wide Governance
                </p>
                <h3 className="mt-1 text-lg font-bold text-white">Organization Security Policy</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Controls session duration, brute-force lockout thresholds, and 2FA enrollment standards across the
                  TAYCO portal.
                </p>
              </div>

              <div className="space-y-3">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-700/80 bg-[#071122] p-3.5">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 accent-[#eab869]"
                    checked={policyForm.requireAdminMfa}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({ ...prev, requireAdminMfa: e.target.checked }))
                    }
                  />
                  <div>
                    <span className="block text-sm font-semibold text-white">
                      Require 2FA for Portal Administrators
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">
                      Enroll your own administrator authenticator above before enabling policy enforcement.
                    </span>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-700/80 bg-[#071122] p-3.5">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 accent-[#eab869]"
                    checked={policyForm.requireStandardUserMfaFirstLogin}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({
                        ...prev,
                        requireStandardUserMfaFirstLogin: e.target.checked,
                      }))
                    }
                  />
                  <div>
                    <span className="block text-sm font-semibold text-white">
                      Require Standard Users to Configure 2FA on First Sign-In
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">
                      Users enroll their own authenticator inside TAYCO Connect / Portal without exposing secrets to
                      administrators.
                    </span>
                  </div>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] text-slate-200">
                  Session TTL (1–72h)
                  <input
                    className={inputClass}
                    type="number"
                    min={1}
                    max={72}
                    step={1}
                    value={policyForm.sessionTtlHours}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({ ...prev, sessionTtlHours: Number(e.target.value) }))
                    }
                    required
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] text-slate-200">
                  Max Logins (3–20)
                  <input
                    className={inputClass}
                    type="number"
                    min={3}
                    max={20}
                    step={1}
                    value={policyForm.maxLoginAttempts}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({ ...prev, maxLoginAttempts: Number(e.target.value) }))
                    }
                    required
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] text-slate-200">
                  Lockout (5–120m)
                  <input
                    className={inputClass}
                    type="number"
                    min={5}
                    max={120}
                    step={1}
                    value={policyForm.lockoutMinutes}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({ ...prev, lockoutMinutes: Number(e.target.value) }))
                    }
                    required
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700/80 pt-4">
                <p className="text-xs text-slate-400">
                  {policy?.updatedAt ? `Last updated ${formatDateTime(policy.updatedAt)}` : 'Using safe baseline defaults'}
                </p>
                <button type="submit" className={primaryBtn} disabled={securityBusy}>
                  {securityBusy ? 'Saving Policy…' : 'Save Security Policy'}
                </button>
              </div>
            </form>
          </div>

          {/* Portal Accounts & MFA Status Table */}
          <div className="rounded-2xl border border-slate-700/80 bg-[#0d182b] p-6 shadow-xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">Portal Accounts &amp; MFA Status</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Resetting 2FA clears the user&apos;s secret, revokes all active sessions, and arms self-service
                  enrollment on next sign-in. Secrets are never visible to admins.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-700/80 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    <th className="py-3 pr-4">Account</th>
                    <th className="py-3 pr-4">Role</th>
                    <th className="py-3 pr-4">2FA Status</th>
                    <th className="py-3 pr-4">Sessions</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/90">
                  {accounts.map((account) => (
                    <tr key={account.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 pr-4">
                        <p className="font-semibold text-white">{account.email}</p>
                        {account.disabled && (
                          <span className="mt-0.5 inline-block rounded bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-200">
                            Disabled
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4">
                        <span className="rounded-full border border-slate-600 bg-[#071122] px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-200">
                          {account.role}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4">
                        {account.mfaEnabled ? (
                          <div>
                            <span className="inline-flex rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-0.5 text-xs font-bold text-emerald-200">
                              2FA Active
                            </span>
                            {account.mfaEnrolledAt && (
                              <p className="mt-1 text-[11px] text-slate-400">
                                Since {formatDateTime(account.mfaEnrolledAt)}
                              </p>
                            )}
                          </div>
                        ) : account.forceEnrollOnLogin ? (
                          <span className="inline-flex rounded-full border border-amber-300/40 bg-amber-950/60 px-2.5 py-0.5 text-xs font-bold text-amber-200">
                            First-login setup pending
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-slate-600 bg-slate-900/70 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
                            Not enrolled
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-xs text-slate-200">
                        {account.activeSessions} active
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            className={dangerBtn}
                            disabled={securityBusy}
                            onClick={() => void handleAdminResetMfa(account)}
                          >
                            Reset 2FA
                          </button>
                          <button
                            type="button"
                            className={secondaryBtn + ' !min-h-10 !px-3 !py-2'}
                            disabled={securityBusy || account.activeSessions === 0}
                            onClick={() => void handleRevokeSessions(account)}
                          >
                            Sign Out All Devices
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {accounts.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-sm text-slate-400">
                        {loadingSecurity ? 'Loading portal accounts…' : 'No accounts found.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: SECURITY AUDIT LOG */}
      {subTab === 'audit' && (
        <section
          className="rounded-2xl border border-slate-700/80 bg-[#0d182b] p-6 shadow-xl"
          data-testid="security-panel-audit"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#eab869]">
                Immutable Auth Telemetry
              </p>
              <h3 className="mt-1 text-lg font-bold text-white">Security Audit Log</h3>
              <p className="mt-1 text-xs text-slate-400">
                Recent authentication, 2FA verification, recovery usage, MFA resets, session revocations, and policy
                updates.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-700/80 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                  <th className="py-3 pr-4">Timestamp</th>
                  <th className="py-3 pr-4">Event</th>
                  <th className="py-3 pr-4">Actor</th>
                  <th className="py-3">Target / Subject</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/90">
                {auditEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-white/[0.02]">
                    <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs text-slate-300">
                      {formatDateTime(ev.createdAt)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={
                          'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ' +
                          auditEventTone(ev.event)
                        }
                      >
                        {formatAuditEventLabel(ev.event)}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-200">
                      {ev.actorEmail || ev.actorId || 'System'}
                    </td>
                    <td className="py-3 text-xs text-slate-400">
                      {ev.subjectEmail || ev.subjectId || '—'}
                    </td>
                  </tr>
                ))}
                {auditEvents.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-sm text-slate-400">
                      No security audit events recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
