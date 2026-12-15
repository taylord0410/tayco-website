'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export type EsignDocType = 'proposal' | 'change' | 'vendor' | 'dossier';
export type AdminPanelLanguage = 'en' | 'es';

export interface MailerStatus {
  known: boolean;
  stalwartConfigured: boolean;
  host: string;
  from: string;
}

export interface DepartmentCredentialItem {
  id: string;
  loginEmail: string | null;
  label: string;
  description: string;
  createdAt: string | null;
  expiresAt: string | null;
}

export interface DepartmentAliasItem {
  localPart: string;
  email: string;
  description: string;
  enable: boolean;
}

export interface DepartmentMailboxItem {
  accountId: string;
  email: string;
  localPart: string;
  domain: string;
  displayName: string;
  aliases: DepartmentAliasItem[];
  credentials: DepartmentCredentialItem[];
  sieveActive: boolean;
  sieveScriptName: string | null;
  sieveOversightTarget: string | null;
  totalEmails: number;
  inboxEmails: number;
}

export interface HubAliasItem {
  localPart: string;
  email: string;
  description: string;
  enable: boolean;
  promotable: boolean;
}

export interface HubMailboxItem {
  accountId: string;
  email: string;
  domain: string;
  displayName: string;
  aliases: HubAliasItem[];
}

export interface DepartmentDirectoryState {
  loaded: boolean;
  configured: boolean;
  mailHost: string;
  imapPort: number;
  smtpPort: number;
  departments: DepartmentMailboxItem[];
  hubAccounts: HubMailboxItem[];
}

export interface IssuedCredentialReveal {
  departmentEmail: string;
  loginEmail: string;
  displayName: string;
  credentialId: string;
  appPassword: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  security: string;
}

export interface EsignVerification {
  valid: boolean;
  status?: string;
  failures: string[];
  checks?: Record<string, boolean | null>;
}

export interface EsignEnvelope {
  id: string;
  docType: EsignDocType;
  recordId: string;
  title: string;
  signerName: string;
  signerEmail: string;
  canonicalText: string;
  offerCommitmentHash: string;
  status: string;
  hasSealedPdf: boolean;
  consentedAt: string | null;
  signedAt: string | null;
  createdAt: string | null;
  pre_sign_sha256: string | null;
  post_sign_sha256: string | null;
  seal_hmac: string | null;
  verified: boolean | null;
}

const COPY = {
  en: {
    eyebrow: 'Sovereign Infrastructure · Mail & E-Sign',
    title: 'Stalwart Mail & E-Sign Vault',
    subtitle:
      'Monitor sovereign SMTP identity dispatch, issue password reset codes, and create or cryptographically verify ESIGN envelopes.',
    refresh: 'Refresh vault',
    refreshing: 'Refreshing…',
    mailerTitle: 'Stalwart Sovereign Mail',
    mailerConfigured: 'Configured',
    mailerUnconfigured: 'Not configured',
    mailerServerManaged: 'Server-managed',
    hostLabel: 'SMTP / JMAP Host',
    fromLabel: 'Sender Address',
    notSet: 'Not exposed / Server env',
    resetTitle: 'Password Reset & Invite Dispatch',
    resetRequestTab: 'Request OTP code',
    resetCompleteTab: 'Complete reset',
    resetEmail: 'Account email',
    resetOtp: 'Verification OTP code (6 digits)',
    resetNewPassword: 'New password (min 12 chars)',
    resetRequestBtn: 'Send reset code',
    resetCompleteBtn: 'Apply new password',
    resetSending: 'Processing…',
    resetHint:
      'Dispatches a one-time recovery code through Stalwart Sovereign Mail. For new Connect member invites, use the Connect Team tab.',
    jumpInvite: 'Open Connect Team invites',
    vaultTitle: 'Sovereign E-Sign & DocuSeal Vault',
    createTitle: 'Create ESIGN envelope',
    docTypeLabel: 'Document type',
    docTypes: {
      proposal: 'Commercial Proposal',
      change: 'Change Order',
      vendor: 'Vendor Agreement',
      dossier: 'Project Dossier',
    } as Record<EsignDocType, string>,
    envelopeTitle: 'Envelope title',
    envelopeTitlePlaceholder: 'e.g. Phase II Structural Scope Proposal',
    signerName: 'Signer full name',
    signerEmail: 'Signer email',
    projectId: 'Project / record ID',
    notes: 'Canonical contract text / scope terms',
    notesPlaceholder: 'Enter scope summary or contractual terms to commit into SHA-256 pre-sign hash…',
    createBtn: 'Create envelope',
    creating: 'Creating…',
    envelopesHeading: 'Envelopes',
    noEnvelopes: 'No ESIGN envelopes created yet.',
    selectPrompt:
      'Select an envelope to review ESIGN consent, sign, verify cryptographic seals, or download its sealed PDF.',
    consentLabel:
      'I consent to conduct this transaction electronically under the ESIGN Act and UETA, and confirm the integrity of the presented document.',
    recordConsent: 'Record ESIGN consent',
    signaturePadLabel: 'Draw signature below (touch, stylus, or mouse)',
    secondFactorMethodLabel: '2FA verification method',
    secondFactorReceiptLabel: '2FA / admin confirmation receipt',
    clearPad: 'Clear pad',
    signEnvelope: 'Sign & seal envelope',
    signing: 'Sealing…',
    verifySeal: 'Verify cryptographic seal',
    verifying: 'Verifying…',
    downloadPdf: 'Download Sealed PDF',
    sealTitle: 'Cryptographic Seal & Audit',
    preHash: 'pre_sign_sha256',
    postHash: 'post_sign_sha256',
    hmacHash: 'seal_hmac',
    verifiedOk: 'Seal integrity verified',
    verifiedFail: 'Seal verification mismatch',
    pendingSeal: 'Awaiting signature seal',
    consentRequiredErr: 'Confirm the ESIGN electronic consent checkbox first.',
    signatureRequiredErr: 'Draw a signature on the pad before sealing.',
    loadFailed: 'Could not load mail & signature vault status.',
    createdNotice: 'ESIGN envelope created.',
    consentedNotice: 'ESIGN consent recorded.',
    signedNotice: 'Envelope signed and cryptographically sealed.',
    verifyNotice: 'Cryptographic seal verification completed.',
    resetRequestedNotice: 'If the account is active and Stalwart is configured, a reset OTP was dispatched.',
    resetCompletedNotice: 'Password updated successfully. All sessions revoked.',
    devOtpPrefix: 'Delivery preview OTP:',
    deptTitle: 'Department Mailboxes & Individual Access',
    deptSubtitle:
      'Issue individual Gmail, Apple Mail, and Outlook credentials locked to one department mailbox while keeping automatic Sieve oversight copies in info@taysupply.com.',
    deptRefresh: 'Sync directory',
    deptUnconfigured:
      'Department directory management requires STALWART_JMAP_ADMIN_URL and STALWART_ADMIN_SECRET on the server.',
    deptEmpty: 'No isolated department mailboxes provisioned yet.',
    deptOversightOn: 'Oversight copy ->',
    deptOversightOff: 'No oversight copy active',
    deptMessagesLabel: 'Messages (Inbox / Total)',
    deptAliasesLabel: 'Isolated login addresses',
    deptNoCreds: 'No individual App Passwords issued yet.',
    deptIssueTitle: 'Issue individual employee access',
    deptSelectDept: 'Department mailbox',
    deptLoginLocalLabel: 'Employee email username (before @)',
    deptLoginLocalPlaceholder: 'e.g. vendor-3',
    deptDisplayLabel: 'Employee / role name',
    deptDisplayPlaceholder: 'e.g. Vendor Specialist 3',
    deptIssueBtn: 'Generate App Password',
    deptIssuing: 'Issuing access…',
    deptIssuedTitle: 'New One-Time App Password Generated',
    deptIssuedWarning:
      'Shown once for security. Copy and deliver it directly to the employee now.',
    deptCopyPassword: 'Copy password',
    deptCopySetup: 'Copy IMAP/SMTP setup guide',
    deptCopied: 'Copied to clipboard.',
    deptDismiss: 'Hide secret',
    deptRevokeBtn: 'Revoke',
    deptConfirmRevokeBtn: 'Confirm revoke',
    deptCancelRevokeBtn: 'Cancel',
    deptRevokedNotice: 'Department access revoked and login alias cleaned up.',
    deptHubTitle: 'Shared Hub Aliases Ready to Isolate',
    deptHubSubtitle:
      'Promote a shared alias into its own isolated department inbox with historical email copy and automatic Sieve oversight in info@taysupply.com.',
    deptPromoteLabel: 'Department display name (optional)',
    deptPromoteBtn: 'Isolate department',
    deptPromoting: 'Isolating…',
    deptPromotedNotice: 'Alias promoted to isolated department mailbox with oversight active.',
    deptReservedTag: 'Reserved',
    deptConnSummary: 'Direct Mail Client Settings',
  },
  es: {
    eyebrow: 'Infraestructura Soberana · Correo y Firma',
    title: 'Correo Stalwart y Bóveda E-Sign',
    subtitle:
      'Supervisa el envío SMTP soberano, emite códigos de restablecimiento de contraseña y crea o verifica sobres ESIGN.',
    refresh: 'Actualizar bóveda',
    refreshing: 'Actualizando…',
    mailerTitle: 'Correo Soberano Stalwart',
    mailerConfigured: 'Configurado',
    mailerUnconfigured: 'Sin configurar',
    mailerServerManaged: 'Gestionado por servidor',
    hostLabel: 'Servidor SMTP / JMAP',
    fromLabel: 'Dirección remitente',
    notSet: 'No expuesto / Entorno servidor',
    resetTitle: 'Restablecer Contraseña y Envío de Invitaciones',
    resetRequestTab: 'Solicitar código OTP',
    resetCompleteTab: 'Completar cambio',
    resetEmail: 'Correo de la cuenta',
    resetOtp: 'Código OTP de verificación (6 dígitos)',
    resetNewPassword: 'Nueva contraseña (mín. 12 caracteres)',
    resetRequestBtn: 'Enviar código de restablecimiento',
    resetCompleteBtn: 'Aplicar nueva contraseña',
    resetSending: 'Procesando…',
    resetHint:
      'Envía un código de recuperación de un solo uso mediante Stalwart. Para invitaciones de Connect, usa la pestaña Equipo Connect.',
    jumpInvite: 'Ir a invitaciones Connect',
    vaultTitle: 'Bóveda Soberana E-Sign y DocuSeal',
    createTitle: 'Crear sobre ESIGN',
    docTypeLabel: 'Tipo de documento',
    docTypes: {
      proposal: 'Propuesta Comercial',
      change: 'Orden de Cambio',
      vendor: 'Acuerdo de Proveedor',
      dossier: 'Dossier de Proyecto',
    } as Record<EsignDocType, string>,
    envelopeTitle: 'Título del sobre',
    envelopeTitlePlaceholder: 'ej. Propuesta Estructural Fase II',
    signerName: 'Nombre del firmante',
    signerEmail: 'Correo del firmante',
    projectId: 'ID de proyecto / registro',
    notes: 'Texto canónico del contrato / términos',
    notesPlaceholder: 'Introduce el resumen o términos contractuales para comprometer en el hash SHA-256…',
    createBtn: 'Crear sobre',
    creating: 'Creando…',
    envelopesHeading: 'Sobres',
    noEnvelopes: 'Aún no hay sobres ESIGN registrados.',
    selectPrompt:
      'Selecciona un sobre para registrar el consentimiento ESIGN, firmar, verificar los sellos criptográficos o descargar el PDF sellado.',
    consentLabel:
      'Acepto realizar esta transacción por vía electrónica conforme a la ley ESIGN y UETA, y confirmo la integridad del documento.',
    recordConsent: 'Registrar consentimiento ESIGN',
    signaturePadLabel: 'Traza la firma aquí (táctil, lápiz o ratón)',
    secondFactorMethodLabel: 'Método de verificación 2FA',
    secondFactorReceiptLabel: 'Recibo de verificación 2FA / admin',
    clearPad: 'Limpiar trazo',
    signEnvelope: 'Firmar y sellar sobre',
    signing: 'Sellando…',
    verifySeal: 'Verificar sello criptográfico',
    verifying: 'Verificando…',
    downloadPdf: 'Descargar PDF Sellado',
    sealTitle: 'Sello Criptográfico y Auditoría',
    preHash: 'pre_sign_sha256',
    postHash: 'post_sign_sha256',
    hmacHash: 'seal_hmac',
    verifiedOk: 'Integridad del sello verificada',
    verifiedFail: 'Discrepancia en el sello criptográfico',
    pendingSeal: 'Pendiente de firma y sellado',
    consentRequiredErr: 'Marca primero la casilla de consentimiento electrónico ESIGN.',
    signatureRequiredErr: 'Dibuja una firma en el panel antes de sellar.',
    loadFailed: 'No se pudo cargar el estado de correo y firmas.',
    createdNotice: 'Sobre ESIGN creado.',
    consentedNotice: 'Consentimiento ESIGN registrado.',
    signedNotice: 'Sobre firmado y sellado criptográficamente.',
    verifyNotice: 'Verificación del sello criptográfico completada.',
    resetRequestedNotice: 'Si la cuenta está activa y Stalwart configurado, se envió un OTP de recuperación.',
    resetCompletedNotice: 'Contraseña actualizada correctamente. Sesiones revocadas.',
    devOtpPrefix: 'OTP de vista previa:',
    deptTitle: 'Buzones por Departamento y Accesos Individuales',
    deptSubtitle:
      'Emite credenciales individuales para Gmail, Apple Mail u Outlook aisladas a un solo departamento, manteniendo copias automáticas de supervisión en info@taysupply.com.',
    deptRefresh: 'Sincronizar directorio',
    deptUnconfigured:
      'La gestión del directorio por departamento requiere STALWART_JMAP_ADMIN_URL y STALWART_ADMIN_SECRET en el servidor.',
    deptEmpty: 'Todavía no hay buzones departamentales aislados.',
    deptOversightOn: 'Copia de supervisión ->',
    deptOversightOff: 'Sin copia de supervisión activa',
    deptMessagesLabel: 'Correos (Inbox / Total)',
    deptAliasesLabel: 'Direcciones de acceso aisladas',
    deptNoCreds: 'No hay contraseñas de aplicación individuales emitidas todavía.',
    deptIssueTitle: 'Emitir acceso individual para empleado',
    deptSelectDept: 'Buzón de departamento',
    deptLoginLocalLabel: 'Usuario de correo (antes del @)',
    deptLoginLocalPlaceholder: 'ej. vendor-3',
    deptDisplayLabel: 'Nombre del empleado o rol',
    deptDisplayPlaceholder: 'ej. Empleado 3 Vendor',
    deptIssueBtn: 'Generar contraseña de app',
    deptIssuing: 'Emitiendo acceso…',
    deptIssuedTitle: 'Nueva contraseña de aplicación generada',
    deptIssuedWarning:
      'Se muestra una sola vez por seguridad. Cópiala y entrégasela al empleado ahora.',
    deptCopyPassword: 'Copiar contraseña',
    deptCopySetup: 'Copiar guía IMAP/SMTP',
    deptCopied: 'Copiado al portapapeles.',
    deptDismiss: 'Ocultar secreto',
    deptRevokeBtn: 'Revocar',
    deptConfirmRevokeBtn: 'Confirmar revocación',
    deptCancelRevokeBtn: 'Cancelar',
    deptRevokedNotice: 'Acceso revocado y alias de acceso limpiado.',
    deptHubTitle: 'Alias compartidos listos para aislar',
    deptHubSubtitle:
      'Convierte un alias compartido en su propio buzón departamental independiente conservando el historial y copia automática en info@taysupply.com.',
    deptPromoteLabel: 'Nombre visible del departamento (opcional)',
    deptPromoteBtn: 'Aislar departamento',
    deptPromoting: 'Aislando…',
    deptPromotedNotice: 'Alias convertido en buzón departamental aislado con supervisión activa.',
    deptReservedTag: 'Reservado',
    deptConnSummary: 'Configuración para cliente de correo',
  },
};

const fieldClass =
  'mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#173252] outline-none focus:border-[#c9a84c] focus:ring-2 focus:ring-[#c9a84c]/25';
const primaryBtnClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#173252] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#234770] disabled:opacity-50';
const secondaryBtnClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#173252] transition hover:border-[#c9a84c] hover:bg-amber-50/40 disabled:opacity-50';

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : value == null ? fallback : String(value);
}

function asNullableString(value: unknown): string | null {
  if (value == null || value === '') return null;
  return typeof value === 'string' ? value : String(value);
}

function asDocType(value: unknown): EsignDocType {
  const s = asString(value).toLowerCase();
  if (s === 'change' || s === 'vendor' || s === 'dossier') return s;
  return 'proposal';
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizeEnvelope(raw: unknown): EsignEnvelope | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const target =
    r.envelope && typeof r.envelope === 'object' ? (r.envelope as Record<string, unknown>) : r;
  const id = asString(target.id ?? target.envelope_id ?? target.envelopeId).trim();
  if (!id) return null;
  const consentObj =
    target.consent && typeof target.consent === 'object'
      ? (target.consent as Record<string, unknown>)
      : null;
  const signatureObj =
    target.signature && typeof target.signature === 'object'
      ? (target.signature as Record<string, unknown>)
      : null;
  const verificationObj =
    r.verification && typeof r.verification === 'object'
      ? (r.verification as Record<string, unknown>)
      : null;
  const verifiedRaw =
    verificationObj?.valid ?? target.verified ?? target.valid ?? target.sealValid;
  return {
    id,
    docType: asDocType(
      target.recordKind ?? target.record_kind ?? target.docType ?? target.doc_type ?? target.documentType ?? target.kind,
    ),
    recordId: asString(target.recordId ?? target.record_id, id),
    title: asString(target.title ?? target.documentTitle ?? target.subject, id),
    signerName: asString(target.signerName ?? target.signer_name),
    signerEmail: asString(target.signerEmail ?? target.signer_email),
    canonicalText: asString(target.canonicalText ?? target.canonical_text),
    offerCommitmentHash: asString(
      target.offerCommitmentHash ?? target.offer_commitment_hash,
    ),
    status: asString(target.status, 'pending_consent'),
    hasSealedPdf: Boolean(target.hasSealedPdf ?? target.has_sealed_pdf ?? target.status === 'signed'),
    consentedAt: asNullableString(
      consentObj?.consentedAt ?? target.consentedAt ?? target.consented_at ?? target.consent_at,
    ),
    signedAt: asNullableString(signatureObj?.signedAt ?? target.signedAt ?? target.signed_at),
    createdAt: asNullableString(target.createdAt ?? target.created_at),
    pre_sign_sha256: asNullableString(target.pre_sign_sha256 ?? target.preSignSha256),
    post_sign_sha256: asNullableString(target.post_sign_sha256 ?? target.postSignSha256),
    seal_hmac: asNullableString(target.seal_hmac ?? target.sealHmac),
    verified: typeof verifiedRaw === 'boolean' ? verifiedRaw : null,
  };
}

function formatTimestamp(value: string | null, lang: AdminPanelLanguage): string {
  if (!value) return '—';
  const parsed = /^\d+$/.test(value) ? new Date(Number(value)) : new Date(value);
  if (Number.isNaN(parsed.valueOf())) return value;
  return parsed.toLocaleString(lang === 'es' ? 'es' : 'en');
}

export function AdminMailEsignPanel({
  initialLanguage = 'en',
  onOpenTeamInvites,
}: {
  initialLanguage?: AdminPanelLanguage;
  onOpenTeamInvites?: () => void;
}) {
  const [lang, setLang] = useState<AdminPanelLanguage>(initialLanguage);
  const t = COPY[lang];

  const [mailer, setMailer] = useState<MailerStatus>({
    known: false,
    stalwartConfigured: false,
    host: '',
    from: '',
  });
  const [envelopes, setEnvelopes] = useState<EsignEnvelope[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  // Password reset helper state
  const [resetMode, setResetMode] = useState<'request' | 'complete'>('request');
  const [resetEmail, setResetEmail] = useState<string>('');
  const [resetOtp, setResetOtp] = useState<string>('');
  const [resetPassword, setResetPassword] = useState<string>('');
  const [devOtpPreview, setDevOtpPreview] = useState<string>('');

  // Department mailboxes & AppPassword directory state
  const [deptDirectory, setDeptDirectory] = useState<DepartmentDirectoryState>({
    loaded: false,
    configured: false,
    mailHost: 'mail.tayco.llc',
    imapPort: 993,
    smtpPort: 465,
    departments: [],
    hubAccounts: [],
  });
  const [deptLoading, setDeptLoading] = useState<boolean>(false);
  const [deptSelectedEmail, setDeptSelectedEmail] = useState<string>('');
  const [deptLoginLocal, setDeptLoginLocal] = useState<string>('');
  const [deptDisplayName, setDeptDisplayName] = useState<string>('');
  const [issuedSecret, setIssuedSecret] = useState<IssuedCredentialReveal | null>(null);
  const [confirmRevokeKey, setConfirmRevokeKey] = useState<string | null>(null);
  const [promoteNames, setPromoteNames] = useState<Record<string, string>>({});

  // Create envelope form state
  const [docType, setDocType] = useState<EsignDocType>('proposal');
  const [title, setTitle] = useState<string>('');
  const [signerName, setSignerName] = useState<string>('');
  const [signerEmail, setSignerEmail] = useState<string>('');
  const [projectId, setProjectId] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Signing workbench state
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [hasStroke, setHasStroke] = useState<boolean>(false);
  const [secondFactorMethod, setSecondFactorMethod] = useState<string>('admin-session-2fa');
  const [secondFactorReceipt, setSecondFactorReceipt] = useState<string>('admin-verified-session');
  const [verifyDetails, setVerifyDetails] = useState<{
    id: string;
    valid: boolean;
    failures: string[];
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<boolean>(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const selectedEnvelope = envelopes.find((item) => item.id === selectedId) ?? envelopes[0] ?? null;

  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width || 460));
    const height = Math.max(140, Math.round(rect.height || 160));
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#173252';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasStroke(false);
  }, []);

  useEffect(() => {
    initCanvas();
  }, [initCanvas, selectedEnvelope?.id]);

  useEffect(() => {
    if (!selectedEnvelope) return;
    setConsentChecked(Boolean(selectedEnvelope.consentedAt || selectedEnvelope.signedAt));
  }, [selectedEnvelope?.id, selectedEnvelope?.consentedAt, selectedEnvelope?.signedAt]);

  const loadVault = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch('/api/signatures', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal,
        });
        const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
        if (!response.ok) {
          throw new Error(typeof data.error === 'string' ? data.error : t.loadFailed);
        }
        if (data.mailer && typeof data.mailer === 'object') {
          const rawMailer = data.mailer as Record<string, unknown>;
          setMailer({
            known: true,
            stalwartConfigured: Boolean(rawMailer.stalwartConfigured),
            host: asString(rawMailer.host),
            from: asString(rawMailer.from),
          });
        }
        const parsed: EsignEnvelope[] = Array.isArray(data.envelopes)
          ? data.envelopes
              .map(normalizeEnvelope)
              .filter((item): item is EsignEnvelope => item !== null)
          : [];
        setEnvelopes(parsed);
        setSelectedId((prev) =>
          prev && parsed.some((item) => item.id === prev) ? prev : (parsed[0]?.id ?? ''),
        );
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : t.loadFailed);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [t.loadFailed],
  );

  const loadDirectory = useCallback(async (signal?: AbortSignal) => {
    setDeptLoading(true);
    try {
      const response = await fetch('/api/admin/mail-departments', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      });
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        return;
      }
      const departments = Array.isArray(data.departments)
        ? (data.departments as DepartmentMailboxItem[])
        : [];
      const hubAccounts = Array.isArray(data.hubAccounts)
        ? (data.hubAccounts as HubMailboxItem[])
        : [];
      setDeptDirectory({
        loaded: true,
        configured: Boolean(data.configured),
        mailHost: asString(data.mailHost, 'mail.tayco.llc'),
        imapPort: typeof data.imapPort === 'number' ? data.imapPort : 993,
        smtpPort: typeof data.smtpPort === 'number' ? data.smtpPort : 465,
        departments,
        hubAccounts,
      });
      setDeptSelectedEmail((prev) =>
        prev && departments.some((d) => d.email === prev)
          ? prev
          : (departments[0]?.email ?? ''),
      );
    } catch {
      // Non-blocking: vault still renders even if JMAP directory endpoint is unavailable
    } finally {
      if (!signal?.aborted) setDeptLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadVault(controller.signal);
    void loadDirectory(controller.signal);
    return () => controller.abort();
  }, [loadVault, loadDirectory]);

  async function postDepartmentAction(payload: Record<string, unknown>) {
    const response = await fetch('/api/admin/mail-departments', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : t.loadFailed);
    }
    return data;
  }

  async function handleCopyText(text: string) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setNotice(t.deptCopied);
      }
    } catch {
      // Ignore clipboard permission denials cleanly
    }
  }

  async function handleIssueDeptAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deptSelectedEmail) return;
    setBusyAction('dept-issue');
    setError('');
    setNotice('');
    try {
      const data = await postDepartmentAction({
        action: 'issue_access',
        departmentEmail: deptSelectedEmail,
        loginLocalPart: deptLoginLocal.trim().toLowerCase(),
        displayName: deptDisplayName.trim(),
      });
      setIssuedSecret({
        departmentEmail: asString(data.departmentEmail, deptSelectedEmail),
        loginEmail: asString(data.loginEmail),
        displayName: asString(data.displayName),
        credentialId: asString(data.credentialId),
        appPassword: asString(data.appPassword),
        imapHost: asString(data.imapHost, deptDirectory.mailHost),
        imapPort: typeof data.imapPort === 'number' ? data.imapPort : deptDirectory.imapPort,
        smtpHost: asString(data.smtpHost, deptDirectory.mailHost),
        smtpPort: typeof data.smtpPort === 'number' ? data.smtpPort : deptDirectory.smtpPort,
        security: asString(data.security, 'SSL/TLS'),
      });
      setDeptLoginLocal('');
      setDeptDisplayName('');
      await loadDirectory();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRevokeDeptAccess(departmentEmail: string, credentialId: string) {
    setBusyAction(`dept-revoke-${credentialId}`);
    setError('');
    setNotice('');
    try {
      await postDepartmentAction({
        action: 'revoke_access',
        departmentEmail,
        credentialId,
        removeLoginAlias: true,
      });
      setConfirmRevokeKey(null);
      if (issuedSecret?.credentialId === credentialId) {
        setIssuedSecret(null);
      }
      setNotice(t.deptRevokedNotice);
      await loadDirectory();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePromoteAlias(aliasEmail: string) {
    setBusyAction(`dept-promote-${aliasEmail}`);
    setError('');
    setNotice('');
    try {
      const customName = (promoteNames[aliasEmail] ?? '').trim();
      await postDepartmentAction({
        action: 'promote_alias',
        aliasEmail,
        ...(customName ? { displayName: customName } : {}),
      });
      setNotice(`${t.deptPromotedNotice} (${aliasEmail})`);
      setPromoteNames((prev) => {
        const next = { ...prev };
        delete next[aliasEmail];
        return next;
      });
      await loadDirectory();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  function getCanvasCoords(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(event.pointerId);
    const point = getCanvasCoords(event);
    drawingRef.current = true;
    lastPointRef.current = point;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.01, point.y + 0.01);
    ctx.stroke();
    setHasStroke(true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    const prev = lastPointRef.current;
    if (!ctx || !prev) return;
    const next = getCanvasCoords(event);
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    lastPointRef.current = next;
    setHasStroke(true);
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    if (canvasRef.current?.hasPointerCapture(event.pointerId)) {
      canvasRef.current.releasePointerCapture(event.pointerId);
    }
  }

  function observeEmailNotification(data: Record<string, unknown>) {
    if (!data.emailNotification || typeof data.emailNotification !== 'object') return;
    const n = data.emailNotification as Record<string, unknown>;
    if (typeof n.sent === 'boolean') {
      setMailer((prev) => ({
        ...prev,
        known: true,
        stalwartConfigured: n.sent ? true : !n.skipped,
      }));
    }
  }

  async function postSignatures(payload: Record<string, unknown>) {
    const response = await fetch('/api/signatures', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : t.loadFailed);
    }
    observeEmailNotification(data);
    return data;
  }

  async function handlePasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction('reset');
    setError('');
    setNotice('');
    setDevOtpPreview('');
    try {
      const payload =
        resetMode === 'request'
          ? { action: 'request', email: resetEmail.trim() }
          : {
              action: 'complete',
              email: resetEmail.trim(),
              otp: resetOtp.trim(),
              newPassword: resetPassword,
            };
      const response = await fetch('/api/auth/password-reset', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t.loadFailed);
      }
      if (resetMode === 'request') {
        const previewOtp = asString(data.otp ?? data.otpCode ?? data.previewOtp ?? data.code).trim();
        if (previewOtp) setDevOtpPreview(previewOtp);
        setMailer((prev) => ({ ...prev, known: true, stalwartConfigured: true }));
        setNotice(t.resetRequestedNotice);
        setResetMode('complete');
      } else {
        setNotice(t.resetCompletedNotice);
        setResetOtp('');
        setResetPassword('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateEnvelope(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction('create');
    setError('');
    setNotice('');
    setVerifyDetails(null);
    try {
      const effectiveRecordId =
        projectId.trim() || `${docType.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
      const canonicalText =
        notes.trim() ||
        [
          'TAYCO LLC Sovereign ESIGN Envelope',
          `Document Kind: ${docType}`,
          `Record Reference: ${effectiveRecordId}`,
          `Title: ${title.trim()}`,
          `Signer: ${signerName.trim()} <${signerEmail.trim().toLowerCase()}>`,
        ].join('\n');
      const offerCommitmentHash = await sha256Hex(canonicalText);
      const data = await postSignatures({
        action: 'create',
        recordId: effectiveRecordId,
        recordKind: docType,
        title: title.trim(),
        signerName: signerName.trim(),
        signerEmail: signerEmail.trim(),
        canonicalText,
        offerCommitmentHash,
      });
      const created = normalizeEnvelope(data.envelope ?? data);
      await loadVault();
      if (created) setSelectedId(created.id);
      setTitle('');
      setSignerName('');
      setSignerEmail('');
      setProjectId('');
      setNotes('');
      setNotice(t.createdNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRecordConsent() {
    if (!selectedEnvelope) return;
    if (!consentChecked) {
      setError(t.consentRequiredErr);
      return;
    }
    setBusyAction('consent');
    setError('');
    setNotice('');
    try {
      await postSignatures({
        action: 'consent',
        envelopeId: selectedEnvelope.id,
        consentVersion: 'ESIGN-UETA-2026-v1',
      });
      await loadVault();
      setNotice(t.consentedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSignEnvelope() {
    if (!selectedEnvelope) return;
    if (!consentChecked) {
      setError(t.consentRequiredErr);
      return;
    }
    if (!hasStroke || !canvasRef.current) {
      setError(t.signatureRequiredErr);
      return;
    }
    setBusyAction('sign');
    setError('');
    setNotice('');
    setVerifyDetails(null);
    try {
      if (!selectedEnvelope.consentedAt) {
        await postSignatures({
          action: 'consent',
          envelopeId: selectedEnvelope.id,
          consentVersion: 'ESIGN-UETA-2026-v1',
        });
      }
      const signatureStrokeSha256 = await sha256Hex(canvasRef.current.toDataURL('image/png'));
      const expectedOfferHash =
        selectedEnvelope.offerCommitmentHash ||
        (selectedEnvelope.canonicalText ? await sha256Hex(selectedEnvelope.canonicalText) : '');
      await postSignatures({
        action: 'sign',
        envelopeId: selectedEnvelope.id,
        signerName: selectedEnvelope.signerName,
        signatureStrokeSha256,
        secondFactorMethod: secondFactorMethod.trim() || 'admin-session-2fa',
        secondFactorReceipt: secondFactorReceipt.trim() || 'admin-verified-session',
        expectedOfferHash,
      });
      await loadVault();
      setNotice(t.signedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleVerifySeal() {
    if (!selectedEnvelope) return;
    setBusyAction('verify');
    setError('');
    setNotice('');
    try {
      const data = await postSignatures({
        action: 'verify',
        envelopeId: selectedEnvelope.id,
      });
      const v =
        data.verification && typeof data.verification === 'object'
          ? (data.verification as Record<string, unknown>)
          : data;
      const valid = Boolean(v.valid ?? v.verified ?? false);
      const failures = Array.isArray(v.failures)
        ? v.failures.filter((item): item is string => typeof item === 'string')
        : [];
      setVerifyDetails({
        id: selectedEnvelope.id,
        valid,
        failures,
      });
      await loadVault();
      setNotice(t.verifyNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loadFailed);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <section aria-label={t.title} className="min-w-0 space-y-6" lang={lang}>
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
            {t.eyebrow}
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#173252]">{t.title}</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Language"
            className="inline-flex rounded-xl border border-slate-300 bg-slate-50 p-1"
          >
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
                lang === 'en' ? 'bg-[#173252] text-white' : 'text-[#173252]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('es')}
              className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
                lang === 'es' ? 'bg-[#173252] text-white' : 'text-[#173252]'
              }`}
            >
              ES
            </button>
          </div>
          <button
            type="button"
            disabled={loading || busyAction !== null}
            onClick={() => void loadVault()}
            className={secondaryBtnClass}
          >
            {loading ? t.refreshing : t.refresh}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {notice}
        </p>
      )}

      {/* Stalwart Mail Status + Password Reset / Invite Helper */}
      <div className="grid gap-6 lg:grid-cols-2">
        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-[#173252]">{t.mailerTitle}</h3>
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${
                !mailer.known
                  ? 'border-slate-300 bg-slate-100 text-[#173252]'
                  : mailer.stalwartConfigured
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-amber-300 bg-amber-50 text-amber-800'
              }`}
            >
              {!mailer.known
                ? t.mailerServerManaged
                : mailer.stalwartConfigured
                  ? t.mailerConfigured
                  : t.mailerUnconfigured}
            </span>
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t.hostLabel}
              </dt>
              <dd className="mt-1 break-all font-mono text-sm text-[#173252]">
                {mailer.host || t.notSet}
              </dd>
            </div>
            <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t.fromLabel}
              </dt>
              <dd className="mt-1 break-all font-mono text-sm text-[#173252]">
                {mailer.from || t.notSet}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-slate-600">{t.resetHint}</p>
          {onOpenTeamInvites && (
            <div className="mt-4">
              <button
                type="button"
                onClick={onOpenTeamInvites}
                className={secondaryBtnClass}
              >
                {t.jumpInvite}
              </button>
            </div>
          )}
        </article>

        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-[#173252]">{t.resetTitle}</h3>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setResetMode('request')}
                className={`min-h-9 rounded-lg border px-3 text-xs font-semibold ${
                  resetMode === 'request'
                    ? 'border-[#173252] bg-[#173252] text-white'
                    : 'border-slate-300 text-[#173252]'
                }`}
              >
                {t.resetRequestTab}
              </button>
              <button
                type="button"
                onClick={() => setResetMode('complete')}
                className={`min-h-9 rounded-lg border px-3 text-xs font-semibold ${
                  resetMode === 'complete'
                    ? 'border-[#173252] bg-[#173252] text-white'
                    : 'border-slate-300 text-[#173252]'
                }`}
              >
                {t.resetCompleteTab}
              </button>
            </div>
          </div>

          <form onSubmit={(e) => void handlePasswordReset(e)} className="mt-4 space-y-3">
            <label className="block text-sm font-medium text-[#173252]">
              {t.resetEmail}
              <input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                className={fieldClass}
                placeholder="member@tayco.llc"
              />
            </label>

            {resetMode === 'complete' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-[#173252]">
                  {t.resetOtp}
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={resetOtp}
                    onChange={(e) => setResetOtp(e.target.value)}
                    className={fieldClass}
                    placeholder="123456"
                  />
                </label>
                <label className="block text-sm font-medium text-[#173252]">
                  {t.resetNewPassword}
                  <input
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    className={fieldClass}
                  />
                </label>
              </div>
            )}

            {devOtpPreview && (
              <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-mono text-xs text-amber-900">
                {t.devOtpPrefix} {devOtpPreview}
              </p>
            )}

            <button
              type="submit"
              disabled={busyAction !== null}
              className={primaryBtnClass}
            >
              {busyAction === 'reset'
                ? t.resetSending
                : resetMode === 'request'
                  ? t.resetRequestBtn
                  : t.resetCompleteBtn}
            </button>
          </form>
        </article>
      </div>

      {/* Department Mailboxes & Isolated App Access */}
      <section
        aria-label={t.deptTitle}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h3 className="text-xl font-bold text-[#173252]">{t.deptTitle}</h3>
            <p className="mt-1 text-sm text-slate-600">{t.deptSubtitle}</p>
          </div>
          <button
            type="button"
            disabled={deptLoading || busyAction !== null}
            onClick={() => void loadDirectory()}
            className={secondaryBtnClass}
          >
            {deptLoading ? t.refreshing : t.deptRefresh}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
          <span className="font-semibold text-[#173252]">{t.deptConnSummary}:</span>
          <span className="font-mono">
            IMAP {deptDirectory.mailHost}:{deptDirectory.imapPort} (SSL/TLS) · SMTP{' '}
            {deptDirectory.mailHost}:{deptDirectory.smtpPort} (SSL/TLS)
          </span>
        </div>

        {deptDirectory.loaded && !deptDirectory.configured ? (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            {t.deptUnconfigured}
          </p>
        ) : (
          <div className="mt-5 space-y-6">
            {issuedSecret && (
              <div
                role="status"
                className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#173252]">{t.deptIssuedTitle}</p>
                    <p className="mt-0.5 text-xs text-amber-900">{t.deptIssuedWarning}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIssuedSecret(null)}
                    className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-[#173252] hover:bg-amber-100"
                  >
                    {t.deptDismiss}
                  </button>
                </div>
                <dl className="mt-3 grid gap-2 rounded-lg border border-amber-200 bg-white p-3 font-mono text-xs text-[#173252] sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] uppercase text-slate-500">Login Email</dt>
                    <dd className="break-all font-semibold">{issuedSecret.loginEmail}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase text-slate-500">Department / From</dt>
                    <dd className="break-all font-semibold">{issuedSecret.departmentEmail}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase text-slate-500">
                      App Password (ID: {issuedSecret.credentialId})
                    </dt>
                    <dd className="mt-0.5 select-all break-all rounded bg-slate-100 px-2 py-1.5 text-sm font-bold text-[#173252]">
                      {issuedSecret.appPassword}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(issuedSecret.appPassword)}
                    className={primaryBtnClass}
                  >
                    {t.deptCopyPassword}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        [
                          `TaySupply Department Access (${issuedSecret.displayName})`,
                          `Email / Username: ${issuedSecret.loginEmail}`,
                          `Reply / Department Mailbox: ${issuedSecret.departmentEmail}`,
                          `App Password: ${issuedSecret.appPassword}`,
                          `Incoming IMAP: ${issuedSecret.imapHost} Port ${issuedSecret.imapPort} (${issuedSecret.security})`,
                          `Outgoing SMTP: ${issuedSecret.smtpHost} Port ${issuedSecret.smtpPort} (${issuedSecret.security})`,
                        ].join('\n'),
                      )
                    }
                    className={secondaryBtnClass}
                  >
                    {t.deptCopySetup}
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                {deptDirectory.departments.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                    {t.deptEmpty}
                  </p>
                ) : (
                  deptDirectory.departments.map((dept) => (
                    <article
                      key={dept.accountId}
                      className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="break-all text-base font-bold text-[#173252]">
                            {dept.email}
                          </h4>
                          <p className="text-xs text-slate-600">{dept.displayName}</p>
                        </div>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                            dept.sieveActive && dept.sieveOversightTarget
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border border-amber-200 bg-amber-50 text-amber-900'
                          }`}
                        >
                          {dept.sieveActive && dept.sieveOversightTarget
                            ? `${t.deptOversightOn} ${dept.sieveOversightTarget}`
                            : t.deptOversightOff}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
                        <span>
                          <strong className="text-[#173252]">{t.deptMessagesLabel}:</strong>{' '}
                          {dept.inboxEmails} / {dept.totalEmails}
                        </span>
                        {dept.aliases.length > 0 && (
                          <span className="break-all">
                            <strong className="text-[#173252]">{t.deptAliasesLabel}:</strong>{' '}
                            {dept.aliases.map((a) => a.email).join(', ')}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 space-y-2">
                        {dept.credentials.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-500">
                            {t.deptNoCreds}
                          </p>
                        ) : (
                          dept.credentials.map((cred) => {
                            const confirmKey = `${dept.accountId}:${cred.id}`;
                            const confirming = confirmRevokeKey === confirmKey;
                            return (
                              <div
                                key={cred.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="break-all font-mono font-semibold text-[#173252]">
                                    {cred.loginEmail || dept.email}
                                  </p>
                                  <p className="text-slate-600">
                                    {cred.label} · ID <span className="font-mono">{cred.id}</span> ·{' '}
                                    {formatTimestamp(cred.createdAt, lang)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {confirming ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() =>
                                          void handleRevokeDeptAccess(dept.email, cred.id)
                                        }
                                        className="min-h-9 rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                                      >
                                        {t.deptConfirmRevokeBtn}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() => setConfirmRevokeKey(null)}
                                        className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#173252]"
                                      >
                                        {t.deptCancelRevokeBtn}
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busyAction !== null}
                                      onClick={() => setConfirmRevokeKey(confirmKey)}
                                      className="min-h-9 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50"
                                    >
                                      {t.deptRevokeBtn}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </article>
                  ))
                )}
              </div>

              <div className="space-y-4">
                <form
                  onSubmit={(e) => void handleIssueDeptAccess(e)}
                  className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <h4 className="text-base font-semibold text-[#173252]">{t.deptIssueTitle}</h4>
                  <label className="block text-sm font-medium text-[#173252]">
                    {t.deptSelectDept}
                    <select
                      required
                      value={deptSelectedEmail}
                      onChange={(e) => setDeptSelectedEmail(e.target.value)}
                      className={fieldClass}
                    >
                      {deptDirectory.departments.map((d) => (
                        <option key={d.accountId} value={d.email}>
                          {d.email}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium text-[#173252]">
                    {t.deptLoginLocalLabel}
                    <input
                      type="text"
                      required
                      pattern="[a-z0-9]([a-z0-9._-]{0,61}[a-z0-9])?"
                      value={deptLoginLocal}
                      onChange={(e) => setDeptLoginLocal(e.target.value.toLowerCase())}
                      placeholder={t.deptLoginLocalPlaceholder}
                      className={fieldClass}
                    />
                  </label>
                  <label className="block text-sm font-medium text-[#173252]">
                    {t.deptDisplayLabel}
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={deptDisplayName}
                      onChange={(e) => setDeptDisplayName(e.target.value)}
                      placeholder={t.deptDisplayPlaceholder}
                      className={fieldClass}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busyAction !== null || deptDirectory.departments.length === 0}
                    className={primaryBtnClass}
                  >
                    {busyAction === 'dept-issue' ? t.deptIssuing : t.deptIssueBtn}
                  </button>
                </form>

                {deptDirectory.hubAccounts.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <h4 className="text-base font-semibold text-[#173252]">{t.deptHubTitle}</h4>
                    <p className="mt-1 text-xs text-slate-600">{t.deptHubSubtitle}</p>
                    <div className="mt-3 space-y-2.5">
                      {deptDirectory.hubAccounts.map((hub) => (
                        <div key={hub.accountId} className="space-y-2">
                          <p className="font-mono text-xs font-semibold text-[#173252]">
                            {hub.email}
                          </p>
                          <div className="grid gap-2">
                            {hub.aliases.map((al) => (
                              <div
                                key={al.email}
                                className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0">
                                  <p className="break-all font-mono text-xs font-semibold text-[#173252]">
                                    {al.email}
                                  </p>
                                  {al.description && (
                                    <p className="text-xs text-slate-600">{al.description}</p>
                                  )}
                                </div>
                                {al.promotable ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      aria-label={`${t.deptPromoteLabel} (${al.email})`}
                                      value={promoteNames[al.email] ?? ''}
                                      onChange={(e) =>
                                        setPromoteNames((prev) => ({
                                          ...prev,
                                          [al.email]: e.target.value,
                                        }))
                                      }
                                      placeholder={t.deptPromoteLabel}
                                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-[#173252] outline-none focus:border-[#c9a84c]"
                                    />
                                    <button
                                      type="button"
                                      disabled={busyAction !== null}
                                      onClick={() => void handlePromoteAlias(al.email)}
                                      className="min-h-9 rounded-lg border border-[#173252] bg-[#173252] px-3 text-xs font-semibold text-white hover:bg-[#234770] disabled:opacity-50"
                                    >
                                      {busyAction === `dept-promote-${al.email}`
                                        ? t.deptPromoting
                                        : t.deptPromoteBtn}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                                    {t.deptReservedTag}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Sovereign E-Sign & DocuSeal Vault */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h3 className="text-xl font-bold text-[#173252]">{t.vaultTitle}</h3>

        <form
          onSubmit={(e) => void handleCreateEnvelope(e)}
          className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5"
        >
          <h4 className="text-base font-semibold text-[#173252]">{t.createTitle}</h4>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <label className="block text-sm font-medium text-[#173252]">
              {t.docTypeLabel}
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as EsignDocType)}
                className={fieldClass}
              >
                <option value="proposal">{t.docTypes.proposal}</option>
                <option value="change">{t.docTypes.change}</option>
                <option value="vendor">{t.docTypes.vendor}</option>
                <option value="dossier">{t.docTypes.dossier}</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-[#173252]">
              {t.envelopeTitle}
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.envelopeTitlePlaceholder}
                className={fieldClass}
              />
            </label>
            <label className="block text-sm font-medium text-[#173252]">
              {t.projectId}
              <input
                type="text"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                placeholder="TAYCO-2026-01"
                className={fieldClass}
              />
            </label>
            <label className="block text-sm font-medium text-[#173252]">
              {t.signerName}
              <input
                type="text"
                required
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                className={fieldClass}
              />
            </label>
            <label className="block text-sm font-medium text-[#173252]">
              {t.signerEmail}
              <input
                type="email"
                required
                value={signerEmail}
                onChange={(e) => setSignerEmail(e.target.value)}
                className={fieldClass}
              />
            </label>
            <label className="block text-sm font-medium text-[#173252] md:col-span-2 lg:col-span-1">
              {t.notes}
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.notesPlaceholder}
                className={fieldClass}
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={busyAction !== null}
            className={primaryBtnClass}
          >
            {busyAction === 'create' ? t.creating : t.createBtn}
          </button>
        </form>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          {/* Envelope List */}
          <div className="min-w-0 space-y-3">
            <h4 className="text-sm font-bold uppercase tracking-wider text-slate-600">
              {t.envelopesHeading} · {envelopes.length}
            </h4>
            {!envelopes.length ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                {t.noEnvelopes}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {envelopes.map((env) => {
                  const active = selectedEnvelope?.id === env.id;
                  return (
                    <li key={env.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(env.id);
                          setVerifyDetails(null);
                        }}
                        className={`min-h-11 w-full rounded-xl border p-3.5 text-left transition ${
                          active
                            ? 'border-[#173252] bg-[#173252]/5 ring-2 ring-[#c9a84c]/40'
                            : 'border-slate-200 bg-white hover:border-[#c9a84c]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-amber-900">
                            {t.docTypes[env.docType]}
                          </span>
                          <span className="text-xs font-semibold uppercase text-slate-600">
                            {env.status}
                          </span>
                        </div>
                        <p className="mt-1.5 break-words text-sm font-bold text-[#173252]">
                          {env.title}
                        </p>
                        <p className="mt-1 break-all text-xs text-slate-600">
                          {env.signerName} · {env.signerEmail}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Active Envelope Signing & Verification Workbench */}
          <div className="min-w-0">
            {!selectedEnvelope ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">
                {t.selectPrompt}
              </div>
            ) : (
              <div className="space-y-5 rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-[#173252] px-2.5 py-0.5 text-[11px] font-semibold uppercase text-white">
                      {t.docTypes[selectedEnvelope.docType]} · {selectedEnvelope.status}
                    </span>
                    <h4 className="mt-2 break-words text-lg font-bold text-[#173252]">
                      {selectedEnvelope.title}
                    </h4>
                    <p className="mt-1 break-all text-xs text-slate-600">
                      ID: <span className="font-mono">{selectedEnvelope.id}</span> ·{' '}
                      {selectedEnvelope.signerName} ({selectedEnvelope.signerEmail})
                    </p>
                    {selectedEnvelope.signedAt && (
                      <p className="mt-1 text-xs text-emerald-700">
                        {formatTimestamp(selectedEnvelope.signedAt, lang)}
                      </p>
                    )}
                  </div>

                  {selectedEnvelope.hasSealedPdf && (
                    <a
                      href={`/api/signatures/pdf?envelope_id=${encodeURIComponent(selectedEnvelope.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      download
                      className={secondaryBtnClass}
                    >
                      {t.downloadPdf}
                    </a>
                  )}
                </div>

                {/* ESIGN Consent */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-[#173252]">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-1 h-5 w-5 shrink-0 accent-[#173252]"
                    />
                    <span>{t.consentLabel}</span>
                  </label>
                  <button
                    type="button"
                    disabled={
                      busyAction !== null ||
                      !consentChecked ||
                      selectedEnvelope.status === 'signed'
                    }
                    onClick={() => void handleRecordConsent()}
                    className={secondaryBtnClass}
                  >
                    {t.recordConsent}
                  </button>
                </div>

                {/* Canvas Signature Pad */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm font-semibold text-[#173252]">{t.signaturePadLabel}</p>
                  <div className="overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white">
                    <canvas
                      ref={canvasRef}
                      aria-label={t.signaturePadLabel}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerEnd}
                      onPointerCancel={handlePointerEnd}
                      className="block h-40 w-full cursor-crosshair touch-none select-none"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-[#173252]">
                      {t.secondFactorMethodLabel}
                      <input
                        type="text"
                        value={secondFactorMethod}
                        onChange={(e) => setSecondFactorMethod(e.target.value)}
                        className={fieldClass}
                      />
                    </label>
                    <label className="block text-xs font-semibold text-[#173252]">
                      {t.secondFactorReceiptLabel}
                      <input
                        type="text"
                        value={secondFactorReceipt}
                        onChange={(e) => setSecondFactorReceipt(e.target.value)}
                        className={fieldClass}
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={initCanvas}
                      className={secondaryBtnClass}
                    >
                      {t.clearPad}
                    </button>
                    <button
                      type="button"
                      disabled={
                        busyAction !== null ||
                        !consentChecked ||
                        !hasStroke ||
                        selectedEnvelope.status === 'signed'
                      }
                      onClick={() => void handleSignEnvelope()}
                      className={primaryBtnClass}
                    >
                      {busyAction === 'sign' ? t.signing : t.signEnvelope}
                    </button>
                  </div>
                </div>

                {/* Cryptographic Seal & Verify */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h5 className="text-sm font-bold text-[#173252]">{t.sealTitle}</h5>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleVerifySeal()}
                      className={secondaryBtnClass}
                    >
                      {busyAction === 'verify' ? t.verifying : t.verifySeal}
                    </button>
                  </div>

                  {verifyDetails && verifyDetails.id === selectedEnvelope.id && (
                    <p
                      role="status"
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                        verifyDetails.valid
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-red-300 bg-red-50 text-red-900'
                      }`}
                    >
                      {verifyDetails.valid ? t.verifiedOk : t.verifiedFail}
                      {verifyDetails.failures.length > 0
                        ? ` · ${verifyDetails.failures.join(', ')}`
                        : ''}
                    </p>
                  )}

                  <dl className="grid gap-2.5 text-xs">
                    <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <dt className="font-semibold text-slate-500">{t.preHash}</dt>
                      <dd className="mt-1 break-all font-mono text-[#173252]">
                        {selectedEnvelope.pre_sign_sha256 || t.pendingSeal}
                      </dd>
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <dt className="font-semibold text-slate-500">{t.postHash}</dt>
                      <dd className="mt-1 break-all font-mono text-[#173252]">
                        {selectedEnvelope.post_sign_sha256 || t.pendingSeal}
                      </dd>
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <dt className="font-semibold text-slate-500">{t.hmacHash}</dt>
                      <dd className="mt-1 break-all font-mono text-[#173252]">
                        {selectedEnvelope.seal_hmac || t.pendingSeal}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default AdminMailEsignPanel;
