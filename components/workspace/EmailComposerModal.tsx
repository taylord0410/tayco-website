"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import type { WebsiteSubmissionItem } from "@/lib/erp";
import type { PublicMailChannel } from "@/lib/mail-channels";
import {
  BRAND_TEMPLATES,
  CLIENT_MAX_ATTACHMENTS,
  formatFileSize,
  getChannelSenderProfiles,
  resolveChannelForItem,
  resolveDefaultFromForChannel,
  validateClientAttachmentSelection,
} from "./inbox-helpers";

export type ComposerMode = "compose" | "reply" | "reply_all" | "forward";

interface SavedDraft {
  channelId: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  savedAt: string;
}

function buildInitialRecipients(
  mode: ComposerMode,
  submission: WebsiteSubmissionItem | undefined,
  ownMailbox: string,
): { to: string; cc: string } {
  if (!submission || mode === "compose") return { to: "", cc: "" };
  if (mode === "forward") return { to: "", cc: "" };
  const latestInboundReply = [...(submission.replies || [])]
    .reverse()
    .find((r) => r.direction === "inbound" && r.fromEmail && r.fromEmail.includes("@"));
  const primaryTo = latestInboundReply
    ? latestInboundReply.fromEmail.trim().toLowerCase()
    : submission.direction === "outbound"
      ? String(submission.payload?.to || submission.senderEmail || "")
      : submission.senderEmail || "";
  if (mode === "reply") {
    return { to: primaryTo, cc: "" };
  }
  const ownLower = ownMailbox.trim().toLowerCase();
  const extraRaw = [submission.cc || "", String(submission.payload?.cc || ""), submission.recipientMailbox || ""]
    .join(",")
    .split(/[,;\n]+/)
    .map((v) => {
      const m = v.match(/<([^<>]+)>/);
      return (m ? m[1] : v).trim().toLowerCase();
    })
    .filter(
      (addr) =>
        addr &&
        addr.includes("@") &&
        addr !== ownLower &&
        addr !== primaryTo.trim().toLowerCase(),
    );
  return {
    to: primaryTo,
    cc: [...new Set(extraRaw)].join(", "),
  };
}

function buildInitialSubject(mode: ComposerMode, submission?: WebsiteSubmissionItem): string {
  if (!submission || mode === "compose") return "";
  const suggested = submission.classification?.suggestedReply?.subject;
  const origSubject =
    submission.companyOrType ||
    (typeof submission.payload?.subject === "string" ? submission.payload.subject : "") ||
    "Inquiry";
  if (mode === "forward") {
    return /^fwd?:/i.test(origSubject) ? origSubject : `Fwd: ${origSubject}`;
  }
  if (suggested) return suggested;
  return /^re:/i.test(origSubject) ? origSubject : `Re: ${origSubject}`;
}

function buildInitialBody(mode: ComposerMode, submission?: WebsiteSubmissionItem): string {
  if (!submission || mode === "compose") return "";
  if (mode === "forward") {
    const body =
      typeof submission.payload?.text === "string" && submission.payload.text.trim()
        ? submission.payload.text.trim()
        : submission.summary || "";
    return `\n\n---------- Forwarded message ---------\nFrom: ${submission.senderName} <${submission.senderEmail}>\nTo: ${submission.recipientMailbox || submission.brandId}\nSubject: ${submission.companyOrType}\n\n${body}`;
  }
  return submission.classification?.suggestedReply?.body || "";
}

export function EmailComposerModal({
  mode,
  channels,
  initialChannelId,
  submission,
  onClose,
  onSent,
}: {
  mode: ComposerMode;
  channels: PublicMailChannel[];
  initialChannelId?: string;
  submission?: WebsiteSubmissionItem;
  onClose: () => void;
  onSent: (
    nextSubmissions: WebsiteSubmissionItem[],
    nextChannels: PublicMailChannel[] | undefined,
    createdItemId: string | null,
    toastMessage: string,
  ) => void;
}) {
  const lockedChannel = submission ? resolveChannelForItem(submission, channels) : undefined;
  const startChannel =
    (initialChannelId && channels.find((c) => c.id === initialChannelId)) ||
    lockedChannel ||
    channels[0];
  const defaultFrom = resolveDefaultFromForChannel(startChannel, submission?.recipientMailbox);
  const startProfiles = getChannelSenderProfiles(startChannel, defaultFrom);
  const startProfile = startProfiles.find((p) => p.email === defaultFrom) || startProfiles[0];
  const initialRecipients = buildInitialRecipients(mode, submission, defaultFrom);
  const draftStorageKey = `tayco_mail_draft:${mode}:${submission?.id || "new"}`;

  const [channelId, setChannelId] = useState(startChannel.id);
  const [fromEmail, setFromEmail] = useState(defaultFrom);
  const [fromName, setFromName] = useState(
    startProfile?.defaultDisplayName || startChannel.defaultFromName || startChannel.displayName,
  );
  const [replyTo, setReplyTo] = useState("");
  const [showReplyTo, setShowReplyTo] = useState(false);

  const [toInput, setToInput] = useState(initialRecipients.to);
  const [ccInput, setCcInput] = useState(initialRecipients.cc);
  const [bccInput, setBccInput] = useState("");
  const [showCc, setShowCc] = useState(Boolean(initialRecipients.cc));
  const [showBcc, setShowBcc] = useState(false);

  const [subject, setSubject] = useState(() => buildInitialSubject(mode, submission));
  const [body, setBody] = useState(() => buildInitialBody(mode, submission));
  const [attachments, setAttachments] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const [unlockCrossBrand, setUnlockCrossBrand] = useState(mode === "compose" || mode === "forward");
  const [confirmCrossBrand, setConfirmCrossBrand] = useState(false);
  const [confirmQuarantineReply, setConfirmQuarantineReply] = useState(false);

  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSavedLabel, setDraftSavedLabel] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === channelId) || startChannel,
    [channels, channelId, startChannel],
  );

  const mailboxProfiles = useMemo(
    () =>
      getChannelSenderProfiles(
        activeChannel,
        lockedChannel && activeChannel.id === lockedChannel.id
          ? submission?.recipientMailbox
          : undefined,
      ),
    [activeChannel, lockedChannel, submission?.recipientMailbox],
  );

  const isQuarantinedReply =
    (mode === "reply" || mode === "reply_all") &&
    submission?.threatAssessment?.verdict === "quarantined";
  const isCrossBrand =
    (mode === "reply" || mode === "reply_all") &&
    Boolean(lockedChannel) &&
    activeChannel.id !== lockedChannel?.id;
  const totalAttachmentBytes = attachments.reduce((sum, f) => sum + f.size, 0);
  const templates = BRAND_TEMPLATES[activeChannel.id] || BRAND_TEMPLATES.tayco || [];

  // Restore saved local draft on initial mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedDraft>;
      if (parsed.subject || parsed.body || parsed.to) {
        if (parsed.channelId && channels.some((c) => c.id === parsed.channelId)) {
          setChannelId(parsed.channelId);
        }
        if (parsed.fromEmail) setFromEmail(parsed.fromEmail);
        if (parsed.fromName) setFromName(parsed.fromName);
        if (parsed.replyTo) {
          setReplyTo(parsed.replyTo);
          setShowReplyTo(true);
        }
        if (typeof parsed.to === "string" && parsed.to.trim()) setToInput(parsed.to);
        if (typeof parsed.cc === "string" && parsed.cc.trim()) {
          setCcInput(parsed.cc);
          setShowCc(true);
        }
        if (typeof parsed.bcc === "string" && parsed.bcc.trim()) {
          setBccInput(parsed.bcc);
          setShowBcc(true);
        }
        if (typeof parsed.subject === "string") setSubject(parsed.subject);
        if (typeof parsed.body === "string") setBody(parsed.body);
        setDraftRestored(true);
      }
    } catch {
      // Ignore storage errors in private browsers
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey]);

  // Auto-save draft periodically while typing
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (!subject.trim() && !body.trim() && (mode === "compose" || mode === "forward") && !toInput.trim()) {
          window.localStorage.removeItem(draftStorageKey);
          setDraftSavedLabel(null);
          return;
        }
        const payload: SavedDraft = {
          channelId,
          fromEmail,
          fromName,
          replyTo,
          to: toInput,
          cc: ccInput,
          bcc: bccInput,
          subject,
          body,
          savedAt: new Date().toISOString(),
        };
        window.localStorage.setItem(draftStorageKey, JSON.stringify(payload));
        setDraftSavedLabel("Draft saved locally");
      } catch {
        // Ignore quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftStorageKey, channelId, fromEmail, fromName, replyTo, toInput, ccInput, bccInput, subject, body, mode]);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sending) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, sending]);

  function handleDomainChange(nextBrandId: string) {
    const nextChannel = channels.find((c) => c.id === nextBrandId);
    if (!nextChannel) return;
    const nextEmail = resolveDefaultFromForChannel(
      nextChannel,
      lockedChannel && nextChannel.id === lockedChannel.id
        ? submission?.recipientMailbox
        : undefined,
    );
    const profiles = getChannelSenderProfiles(nextChannel, nextEmail);
    const nextProfile = profiles.find((p) => p.email === nextEmail) || profiles[0];
    setChannelId(nextChannel.id);
    setFromEmail(nextEmail);
    setFromName(
      nextProfile?.defaultDisplayName || nextChannel.defaultFromName || nextChannel.displayName,
    );
    setReplyTo("");
    setConfirmCrossBrand(false);
    setError(null);
  }

  function handleMailboxChange(nextEmail: string) {
    setFromEmail(nextEmail);
    const profile = mailboxProfiles.find((p) => p.email === nextEmail);
    if (profile) {
      setFromName(profile.defaultDisplayName);
    }
    setError(null);
  }

  function addIncomingFiles(fileList: FileList | File[] | null) {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    const { accepted, error: fileErr } = validateClientAttachmentSelection(attachments, incoming);
    setAttachments(accepted);
    if (fileErr) {
      setError(fileErr);
    } else {
      setError(null);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    addIncomingFiles(e.dataTransfer?.files || null);
  }

  function clearSavedDraft() {
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    setDraftRestored(false);
    setDraftSavedLabel(null);
    setSubject(buildInitialSubject(mode, submission));
    setBody(buildInitialBody(mode, submission));
    const resetRec = buildInitialRecipients(mode, submission, fromEmail);
    setToInput(resetRec.to);
    setCcInput(resetRec.cc);
    setBccInput("");
    setAttachments([]);
    setError(null);
  }

  async function handleSend() {
    if (!toInput.trim()) {
      setError('At least one recipient email address in "To" is required.');
      return;
    }
    if (!subject.trim()) {
      setError("Subject is required.");
      return;
    }
    if (!body.trim()) {
      setError("Message body is required.");
      return;
    }
    if (isCrossBrand && !confirmCrossBrand) {
      setError(
        `Cross-brand confirmation required before sending as ${activeChannel.displayName} on a ${lockedChannel?.displayName || "original"} thread.`,
      );
      return;
    }
    if (isQuarantinedReply && !confirmQuarantineReply) {
      setError("Please confirm replying to a quarantined sender before sending.");
      return;
    }

    setSending(true);
    setError(null);

    try {
      let res: Response;
      if (attachments.length > 0) {
        const fd = new FormData();
        fd.set("mode", mode);
        if (submission?.id && mode !== "compose") {
          fd.set("id", submission.id);
        }
        fd.set("fromChannelId", activeChannel.id);
        fd.set("fromEmail", fromEmail);
        fd.set("fromName", fromName.trim() || activeChannel.defaultFromName);
        if (replyTo.trim()) fd.set("replyTo", replyTo.trim());
        fd.set("to", toInput.trim());
        if (ccInput.trim()) fd.set("cc", ccInput.trim());
        if (bccInput.trim()) fd.set("bcc", bccInput.trim());
        fd.set("subject", subject.trim());
        fd.set("body", body.trim());
        fd.set("confirmCrossBrand", isCrossBrand ? String(confirmCrossBrand) : "false");
        for (const file of attachments) {
          fd.append("attachments", file, file.name);
        }
        res = await fetch("/api/admin/submissions", {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch("/api/admin/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            ...(submission?.id && mode !== "compose" ? { id: submission.id } : {}),
            fromChannelId: activeChannel.id,
            fromEmail,
            fromName: fromName.trim() || activeChannel.defaultFromName,
            ...(replyTo.trim() ? { replyTo: replyTo.trim() } : {}),
            to: toInput.trim(),
            ...(ccInput.trim() ? { cc: ccInput.trim() } : {}),
            ...(bccInput.trim() ? { bcc: bccInput.trim() } : {}),
            subject: subject.trim(),
            body: body.trim(),
            confirmCrossBrand: isCrossBrand ? confirmCrossBrand : false,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSending(false);
        setError(data.error || "Unable to send email.");
        return;
      }

      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }

      const nextList = Array.isArray(data.websiteSubmissions) ? data.websiteSubmissions : [];
      const nextCh = Array.isArray(data.mailChannels) ? data.mailChannels : undefined;
      const createdId = typeof data.item?.id === "string" ? data.item.id : submission?.id || null;
      const modeVerb = mode === "compose" ? "Email sent" : mode === "forward" ? "Email forwarded" : "Reply sent";
      onSent(
        nextList,
        nextCh,
        createdId,
        `${modeVerb} from "${fromName.trim() || activeChannel.defaultFromName}" <${fromEmail}> to ${toInput.trim()}.`,
      );
    } catch {
      setSending(false);
      setError("Network error while transmitting email.");
    }
  }

  const modeTitle =
    mode === "compose"
      ? "Compose New Email"
      : mode === "forward"
        ? "Forward Message"
        : mode === "reply_all"
          ? "Reply All"
          : "Reply to Thread";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modeTitle}
      data-testid="email-composer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:p-4"
    >
      <div
        className={
          "inbox-composer-dialog flex h-[100dvh] w-full flex-col overflow-hidden border bg-[#061224] text-slate-100 shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:max-w-3xl sm:rounded-2xl " +
          activeChannel.theme.composerBorderClass
        }
      >
        {/* Sticky Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-700/80 px-4 py-3 sm:px-5"
          style={{ backgroundColor: activeChannel.theme.headerBgHex }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={
                  "rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider " +
                  activeChannel.theme.badgeClass
                }
              >
                {activeChannel.displayName}
              </span>
              <h3 className="truncate text-sm font-extrabold text-white sm:text-base">
                {modeTitle}
              </h3>
            </div>
            <p
              data-testid="composer-from-preview"
              className="mt-1 truncate font-mono text-[11px] text-slate-300"
            >
              From:{" "}
              <span className="font-bold text-white">
                &quot;{fromName.trim() || activeChannel.defaultFromName}&quot; &lt;{fromEmail}&gt;
              </span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {(draftRestored || draftSavedLabel) && (
              <button
                type="button"
                onClick={clearSavedDraft}
                className="rounded-lg border border-slate-600/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-slate-400 hover:text-white cursor-pointer"
              >
                {draftRestored ? "Discard Draft" : "Clear"}
              </button>
            )}
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              aria-label="Close composer"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-600/80 text-sm font-bold text-slate-300 hover:border-white hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Composer Body */}
        <div className="inbox-composer-body inbox-pane-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* 3-Tier Identity Triad: Domain -> Mailbox -> Sender Display Name */}
          <div className="rounded-xl border border-slate-700/80 bg-[#08172b] p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
                Sender Identity Triad · Dominio → Correo → Remitente
              </span>
              {submission && (mode === "reply" || mode === "reply_all") && (
                <button
                  type="button"
                  onClick={() => setUnlockCrossBrand((prev) => !prev)}
                  className="text-[11px] font-semibold text-slate-400 underline hover:text-amber-200 cursor-pointer"
                >
                  {unlockCrossBrand ? "Lock to Inbound Domain" : "Unlock Cross-Brand"}
                </button>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              {/* 1. Domain */}
              <label className="block text-xs">
                <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  1. Domain (Dominio)
                </span>
                <select
                  data-testid="composer-domain-select"
                  value={channelId}
                  disabled={!unlockCrossBrand && Boolean(lockedChannel) && (mode === "reply" || mode === "reply_all")}
                  onChange={(e) => handleDomainChange(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-xs font-bold text-white outline-none focus:border-amber-300 disabled:opacity-65"
                >
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.displayName} ({ch.domain})
                    </option>
                  ))}
                </select>
              </label>

              {/* 2. Mailbox on that domain */}
              <label className="block text-xs">
                <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  2. Mailbox Address (Correo)
                </span>
                <select
                  data-testid="composer-mailbox-select"
                  value={fromEmail}
                  onChange={(e) => handleMailboxChange(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-xs font-semibold text-white outline-none focus:border-amber-300"
                >
                  {mailboxProfiles.map((p) => (
                    <option key={p.email} value={p.email}>
                      {p.email} · {p.roleLabel}
                    </option>
                  ))}
                </select>
              </label>

              {/* 3. Sender Display Name */}
              <label className="block text-xs">
                <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  3. Sender Name (Remitente)
                </span>
                <input
                  data-testid="composer-sender-name-input"
                  type="text"
                  value={fromName}
                  maxLength={120}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder={activeChannel.defaultFromName}
                  className="min-h-[44px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-xs font-semibold text-white outline-none focus:border-amber-300"
                />
              </label>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-400">Quick Remitente:</span>
                <button
                  type="button"
                  onClick={() =>
                    setFromName(
                      mailboxProfiles.find((p) => p.email === fromEmail)?.defaultDisplayName ||
                        activeChannel.defaultFromName,
                    )
                  }
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-slate-500 cursor-pointer"
                >
                  Dept Default
                </button>
                <button
                  type="button"
                  onClick={() => setFromName(`Randolf Joan — ${activeChannel.shortLabel}`)}
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-slate-500 cursor-pointer"
                >
                  Randolf Joan — {activeChannel.shortLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setFromName(activeChannel.displayName)}
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-slate-500 cursor-pointer"
                >
                  {activeChannel.displayName}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowReplyTo((prev) => !prev)}
                className="text-[11px] font-semibold text-slate-400 underline hover:text-white cursor-pointer"
              >
                {showReplyTo ? "Hide Reply-To" : "Custom Reply-To"}
              </button>
            </div>

            {showReplyTo && (
              <div className="mt-2.5 border-t border-slate-700/70 pt-2.5">
                <label className="block text-xs">
                  <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Reply-To Address (Same Domain Only)
                  </span>
                  <select
                    value={replyTo}
                    onChange={(e) => setReplyTo(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-xs text-white outline-none focus:border-amber-300"
                  >
                    <option value="">Same as From ({fromEmail})</option>
                    {mailboxProfiles.map((p) => (
                      <option key={p.email} value={p.email}>
                        {p.email}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            {isCrossBrand && lockedChannel && (
              <div className="mt-3 rounded-lg border border-amber-400/70 bg-amber-950/35 p-2.5 text-xs text-amber-100">
                <p className="font-bold">
                  ⚠ Cross-brand override: message arrived on {lockedChannel.displayName}, sending from{" "}
                  {activeChannel.displayName}.
                </p>
                <label className="mt-1.5 flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    data-testid="composer-crossbrand-confirm"
                    type="checkbox"
                    checked={confirmCrossBrand}
                    onChange={(e) => setConfirmCrossBrand(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  Confirm sending as {activeChannel.displayName} ({fromEmail})
                </label>
              </div>
            )}
          </div>

          {/* Recipients: To + Cc / Bcc */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="composer-to-input"
                className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400"
              >
                To (Comma-separated for multiple)
              </label>
              <div className="flex items-center gap-2">
                {!showCc && (
                  <button
                    type="button"
                    data-testid="composer-toggle-cc"
                    onClick={() => setShowCc(true)}
                    className="rounded-md border border-slate-600 px-2 py-0.5 text-[11px] font-bold text-slate-300 hover:border-amber-300 hover:text-white cursor-pointer"
                  >
                    + Cc
                  </button>
                )}
                {!showBcc && (
                  <button
                    type="button"
                    data-testid="composer-toggle-bcc"
                    onClick={() => setShowBcc(true)}
                    className="rounded-md border border-slate-600 px-2 py-0.5 text-[11px] font-bold text-slate-300 hover:border-amber-300 hover:text-white cursor-pointer"
                  >
                    + Bcc
                  </button>
                )}
              </div>
            </div>
            <input
              id="composer-to-input"
              data-testid="composer-to-input"
              type="text"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              placeholder="client@company.com, ops@partner.com"
              className="min-h-[44px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-sm text-white placeholder-slate-400 outline-none focus:border-amber-300"
            />

            {showCc && (
              <label className="block">
                <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Cc
                </span>
                <input
                  data-testid="composer-cc-input"
                  type="text"
                  value={ccInput}
                  onChange={(e) => setCcInput(e.target.value)}
                  placeholder="estimating@taysupply.com"
                  className="min-h-[42px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-sm text-white placeholder-slate-400 outline-none focus:border-amber-300"
                />
              </label>
            )}

            {showBcc && (
              <label className="block">
                <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Bcc (Hidden from recipients)
                </span>
                <input
                  data-testid="composer-bcc-input"
                  type="text"
                  value={bccInput}
                  onChange={(e) => setBccInput(e.target.value)}
                  placeholder="archive@tayco.llc"
                  className="min-h-[42px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-sm text-white placeholder-slate-400 outline-none focus:border-amber-300"
                />
              </label>
            )}
          </div>

          {/* Subject + Quick Templates */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="composer-subject-input"
                className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400"
              >
                Subject
              </label>
              {templates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">Templates:</span>
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        if (!subject.trim()) setSubject(tpl.subject);
                        setBody(tpl.body);
                      }}
                      className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-amber-300 cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <input
              id="composer-subject-input"
              data-testid="composer-subject-input"
              type="text"
              value={subject}
              maxLength={300}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={`Subject via ${activeChannel.displayName}`}
              className="min-h-[44px] w-full rounded-lg border border-slate-600 bg-[#0d2240] px-3 text-sm font-semibold text-white outline-none focus:border-amber-300"
            />
          </div>

          {/* Message Body */}
          <div>
            <label
              htmlFor="composer-body-input"
              className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400"
            >
              Message Body
            </label>
            <textarea
              id="composer-body-input"
              data-testid="composer-body-input"
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={`Write your message as "${fromName.trim() || activeChannel.defaultFromName}" <${fromEmail}>...`}
              className="w-full rounded-xl border border-slate-600 bg-[#0d2240] px-3 py-2.5 text-sm leading-relaxed text-white outline-none focus:border-amber-300"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Verified {activeChannel.displayName} brand footer and [Ref: {activeChannel.refPrefix}-...] tracking tag are appended automatically upon send.
            </p>
          </div>

          {/* Zero-Execution Multi-File Attachment Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={
              "rounded-xl border border-dashed p-3.5 transition-colors " +
              (dragActive
                ? "border-amber-300 bg-amber-400/10"
                : "border-slate-600/90 bg-[#08172b]")
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">
                  Attachments ({attachments.length}/{CLIENT_MAX_ATTACHMENTS} ·{" "}
                  {formatFileSize(totalAttachmentBytes)} / 15 MB)
                </p>
                <p className="text-[11px] text-slate-400">
                  Allowed: PDF, PNG/JPG/WEBP, DOCX, XLSX, CSV, TXT, ZIP, DWG/DXF · Executables, scripts, HTML &amp; SVG blocked
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  data-testid="composer-attachment-input"
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.rtf,.zip,.dwg,.dxf"
                  onChange={(e) => {
                    addIncomingFiles(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] rounded-lg border border-slate-500 bg-[#0e2647] px-3 text-xs font-bold text-white hover:border-amber-300 cursor-pointer"
                >
                  + Attach Files
                </button>
              </div>
            </div>

            {attachments.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {attachments.map((file, idx) => (
                  <li
                    key={`${file.name}-${file.size}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-[#0d2240] px-3 py-1.5 text-xs"
                  >
                    <span className="truncate font-semibold text-slate-100">
                      📎 {file.name}{" "}
                      <span className="font-mono text-[10px] text-slate-400">
                        ({formatFileSize(file.size)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded px-2 py-0.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Quarantine Sender Safeguard */}
          {isQuarantinedReply && (
            <div className="rounded-xl border border-red-400/70 bg-red-950/40 p-3 text-xs text-red-100">
              <p className="font-bold">
                ⚠ Quarantine Security Notice: this thread triggered threat rules ({submission?.threatAssessment.summary}).
              </p>
              <label className="mt-1.5 flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  data-testid="composer-quarantine-confirm"
                  type="checkbox"
                  checked={confirmQuarantineReply}
                  onChange={(e) => setConfirmQuarantineReply(e.target.checked)}
                  className="h-4 w-4 accent-red-400"
                />
                I understand this sender was quarantined and want to reply anyway
              </label>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="composer-error"
              className="rounded-xl border border-red-400/60 bg-red-950/50 px-3.5 py-2.5 text-xs font-semibold text-red-100"
            >
              {error}
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar (Always visible on mobile & short landscape viewports) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-700/80 bg-[#071326] px-4 py-3 sm:px-5">
          <span className="text-[11px] text-slate-400">
            Signed DKIM + SPF via Stalwart ({activeChannel.domain})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-600 px-4 text-xs font-bold text-slate-200 hover:border-slate-400 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="composer-send-btn"
              disabled={
                sending ||
                (isCrossBrand && !confirmCrossBrand) ||
                (isQuarantinedReply && !confirmQuarantineReply)
              }
              onClick={() => void handleSend()}
              className={
                "min-h-[44px] rounded-xl px-5 text-xs font-extrabold transition-colors disabled:opacity-50 cursor-pointer " +
                activeChannel.theme.primaryBtnClass
              }
            >
              {sending
                ? "Sending..."
                : `Send via ${activeChannel.shortLabel}${attachments.length > 0 ? ` (${attachments.length})` : ""}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
