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

  useEffect(() => {
    const controller = new AbortController();
    void loadVault(controller.signal);
    return () => controller.abort();
  }, [loadVault]);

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
