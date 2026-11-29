"use client";

import { useEffect, useRef, useState } from "react";
import { referencesFromPayload } from "@/lib/reference-images";
import { AdminReferenceImages } from "@/components/EstimateReferences";
import type { WebsiteSubmissionItem } from "@/lib/erp";
import type { PublicMailChannel } from "@/lib/mail-channels";
import {
  CATEGORY_LABELS,
  SUBMISSION_CATEGORIES,
  type SubmissionCategory,
  type SubmissionPriority,
} from "@/lib/inbox-classifier";
import type { ThreatAssessment, ThreatVerdict } from "@/lib/threat-scanner";

const FALLBACK_PUBLIC_CHANNELS: PublicMailChannel[] = [
  {
    id: "tayco",
    displayName: "TAYCO LLC",
    shortLabel: "TAYCO",
    domain: "tayco.llc",
    fromEmail: "info@tayco.llc",
    replyToEmail: "info@tayco.llc",
    allowedDomains: ["tayco.llc", "taycollc.com", "tayroofing.org", "taycoturnkey.com"],
    allowedAddresses: [
      "info@tayco.llc",
      "vendors@tayco.llc",
      "estimating@tayco.llc",
      "general@tayco.llc",
      "sales@tayco.llc",
      "support@tayco.llc",
      "postmaster@tayco.llc",
      "randolf@tayco.llc",
      "noreply@tayco.llc",
    ],
    refPrefix: "TY",
    tagline: "Turnkey Commercial & Roofing Execution",
    websiteUrl: "https://tayco.llc",
    smtpAuthConfigured: true,
    theme: {
      accentKey: "amber",
      headerBgHex: "#081528",
      headerBorderHex: "#eab869",
      eyebrowHex: "#eab869",
      badgeClass: "border-amber-300/60 bg-amber-400/15 text-amber-100",
      cardBorderClass: "border-amber-300/40 border-l-[#eab869]",
      composerBorderClass: "border-[#eab869]/55 bg-[#071326]",
      primaryBtnClass: "bg-[#eab869] text-[#070e1a] hover:bg-amber-200",
      pillActiveClass: "border-[#eab869] bg-[#eab869]/20 text-amber-100",
    },
  },
  {
    id: "taysupply",
    displayName: "TaySupply",
    shortLabel: "TaySupply",
    domain: "taysupply.com",
    fromEmail: "info@taysupply.com",
    replyToEmail: "info@taysupply.com",
    allowedDomains: ["taysupply.com"],
    allowedAddresses: [
      "info@taysupply.com",
      "sales@taysupply.com",
      "support@taysupply.com",
      "postmaster@taysupply.com",
    ],
    refPrefix: "TS",
    tagline: "Commercial Materials & Supply Fulfillment",
    websiteUrl: "https://taysupply.com",
    smtpAuthConfigured: true,
    theme: {
      accentKey: "cyan",
      headerBgHex: "#06232b",
      headerBorderHex: "#22d3ee",
      eyebrowHex: "#22d3ee",
      badgeClass: "border-cyan-300/60 bg-cyan-400/15 text-cyan-100",
      cardBorderClass: "border-cyan-400/45 border-l-cyan-400",
      composerBorderClass: "border-cyan-400/60 bg-[#051a24]",
      primaryBtnClass: "bg-cyan-400 text-[#041821] hover:bg-cyan-300",
      pillActiveClass: "border-cyan-400 bg-cyan-400/20 text-cyan-100",
    },
  },
];

function buildChannelsList(
  provided: PublicMailChannel[] | undefined,
  submissions: WebsiteSubmissionItem[]
): PublicMailChannel[] {
  const base = provided && provided.length > 0 ? provided : FALLBACK_PUBLIC_CHANNELS;
  const map = new Map<string, PublicMailChannel>();
  for (const ch of base) {
    map.set(ch.id, ch);
  }
  for (const item of submissions) {
    const brandId = (item.brandId || "tayco").trim().toLowerCase() || "tayco";
    if (!map.has(brandId)) {
      const mailbox = (item.recipientMailbox || item.location || "").trim().toLowerCase();
      const domainMatch = mailbox.match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
      const domain = domainMatch?.[1] || `${brandId}.com`;
      map.set(brandId, {
        id: brandId,
        displayName: brandId.toUpperCase(),
        shortLabel: brandId.toUpperCase(),
        domain,
        fromEmail: `info@${domain}`,
        replyToEmail: `info@${domain}`,
        allowedDomains: [domain],
        allowedAddresses: [`info@${domain}`],
        refPrefix: brandId.toUpperCase(),
        tagline: brandId.toUpperCase(),
        websiteUrl: `https://${domain}`,
        smtpAuthConfigured: false,
        theme: {
          accentKey: "emerald",
          headerBgHex: "#06251d",
          headerBorderHex: "#34d399",
          eyebrowHex: "#34d399",
          badgeClass: "border-emerald-300/60 bg-emerald-400/15 text-emerald-100",
          cardBorderClass: "border-emerald-400/45 border-l-emerald-400",
          composerBorderClass: "border-emerald-400/60 bg-[#051f18]",
          primaryBtnClass: "bg-emerald-400 text-[#031912] hover:bg-emerald-300",
          pillActiveClass: "border-emerald-400 bg-emerald-400/20 text-emerald-100",
        },
      });
    }
  }
  return [...map.values()];
}

function resolveChannelForItem(
  item: WebsiteSubmissionItem,
  channels: PublicMailChannel[]
): PublicMailChannel {
  const explicit = (item.brandId || "").trim().toLowerCase();
  if (explicit) {
    const match = channels.find((c) => c.id === explicit);
    if (match) return match;
  }
  const mailbox = (item.recipientMailbox || (item.formKind === "email" ? item.location : "") || "").toLowerCase();
  for (const ch of channels) {
    if (ch.allowedDomains.some((dom) => mailbox.includes(`@${dom}`))) {
      return ch;
    }
  }
  return channels[0] || FALLBACK_PUBLIC_CHANNELS[0];
}

function resolveDefaultFromForChannel(
  channel: PublicMailChannel,
  recipientMailbox?: string | null
): string {
  const raw = (recipientMailbox || "").trim().toLowerCase();
  const matches = raw.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
  for (const addr of matches) {
    const lower = addr.toLowerCase();
    const dom = lower.split("@")[1] || "";
    if (
      (channel.allowedAddresses.includes(lower) ||
        channel.allowedDomains.includes(dom) ||
        dom === channel.domain) &&
      !lower.startsWith("noreply@") &&
      !lower.startsWith("postmaster@")
    ) {
      return lower;
    }
  }
  return channel.fromEmail;
}

function getChannelSenderOptions(
  channel: PublicMailChannel,
  recipientMailbox?: string | null
): string[] {
  const set = new Set<string>();
  const preferred = resolveDefaultFromForChannel(channel, recipientMailbox);
  if (preferred) set.add(preferred);
  if (channel.fromEmail) set.add(channel.fromEmail);
  for (const addr of channel.allowedAddresses) {
    if (addr && !addr.startsWith("postmaster@") && !addr.startsWith("noreply@")) {
      set.add(addr);
    }
  }
  return [...set];
}

const FORM_BADGE: Record<
  WebsiteSubmissionItem["formKind"],
  { label: string; badgeClass: string; route: string }
> = {
  estimate: {
    label: "Estimate Request",
    badgeClass: "border-amber-300/45 bg-amber-300/15 text-amber-200",
    route: "/estimate",
  },
  investor: {
    label: "Investor / Property",
    badgeClass: "border-sky-300/45 bg-sky-400/15 text-sky-200",
    route: "/investor",
  },
  vendor: {
    label: "Vendor Application",
    badgeClass: "border-emerald-300/45 bg-emerald-400/15 text-emerald-200",
    route: "/vendor-application",
  },
  contact: {
    label: "Website Contact",
    badgeClass: "border-indigo-300/45 bg-indigo-400/15 text-indigo-200",
    route: "/contact",
  },
  email: {
    label: "Inbound Email",
    badgeClass: "border-violet-300/45 bg-violet-400/15 text-violet-200",
    route: "mail",
  },
};

const CATEGORY_BADGE: Record<
  SubmissionCategory,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  client_lead: {
    label: "Client Lead",
    shortLabel: "Client",
    badgeClass: "border-amber-300/60 bg-amber-400/20 text-amber-100",
  },
  vendor_subcontractor: {
    label: "Vendor / Subcontractor",
    shortLabel: "Vendor",
    badgeClass: "border-emerald-300/60 bg-emerald-400/20 text-emerald-100",
  },
  investor_partner: {
    label: "Investor / Partner",
    shortLabel: "Investor",
    badgeClass: "border-sky-300/60 bg-sky-400/20 text-sky-100",
  },
  outreach_spam: {
    label: "Outreach / Spam",
    shortLabel: "Spam",
    badgeClass: "border-rose-400/60 bg-rose-500/20 text-rose-200",
  },
  internal_test: {
    label: "Internal Test",
    shortLabel: "Test",
    badgeClass: "border-slate-400/50 bg-slate-600/30 text-slate-200",
  },
};

const PRIORITY_BADGE: Record<
  SubmissionPriority,
  { label: string; badgeClass: string }
> = {
  high: {
    label: "HIGH",
    badgeClass: "border-rose-400/60 bg-rose-500/25 text-rose-100",
  },
  medium: {
    label: "MED",
    badgeClass: "border-amber-300/45 bg-amber-400/15 text-amber-200",
  },
  low: {
    label: "LOW",
    badgeClass: "border-slate-600 bg-slate-800/80 text-slate-400",
  },
};

type InboxFilter =
  | "all"
  | "client_lead"
  | "vendor_subcontractor"
  | "investor_partner"
  | "outreach_spam"
  | "internal_test"
  | "threats"
  | "unread"
  | "archived";

const THREAT_BADGE: Record<
  ThreatVerdict,
  { label: string; icon: string; badgeClass: string }
> = {
  clean: {
    label: "Clean",
    icon: "✓",
    badgeClass: "border-emerald-400/35 bg-emerald-500/10 text-emerald-300",
  },
  suspicious: {
    label: "Suspicious",
    icon: "⚠",
    badgeClass: "border-amber-400/60 bg-amber-500/20 text-amber-100",
  },
  quarantined: {
    label: "Quarantined",
    icon: "🛡",
    badgeClass: "border-rose-500/80 bg-rose-600/30 text-rose-100",
  },
};

function getItemThreat(item: WebsiteSubmissionItem): ThreatAssessment | null {
  return item.threatAssessment ?? item.classification?.threatAssessment ?? null;
}

type ReplyDraftState = {
  open: boolean;
  subject: string;
  body: string;
  channelId: string;
  fromEmail: string;
  unlockCrossBrand: boolean;
  confirmCrossBrand: boolean;
  sending: boolean;
  error: string | null;
  success: string | null;
};

function formatTime(iso: string) {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.valueOf())) return iso;
  return (
    parsed.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}

export function AdminSubmissionsBell({
  submissions,
  mailChannels,
  onUpdated,
  onOpenInbox,
}: {
  submissions: WebsiteSubmissionItem[];
  mailChannels?: PublicMailChannel[];
  onUpdated: (next: WebsiteSubmissionItem[], nextChannels?: PublicMailChannel[]) => void;
  onOpenInbox: (focusId?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [bellBrandFilter, setBellBrandFilter] = useState<string>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const channels = buildChannelsList(mailChannels, submissions);
  const unread = submissions.filter((s) => s.status === "unread");
  const unreadCount = unread.length;
  const scopedSubmissions =
    bellBrandFilter === "all"
      ? submissions
      : submissions.filter((s) => resolveChannelForItem(s, channels).id === bellBrandFilter);
  const scopedUnreadCount = scopedSubmissions.filter((s) => s.status === "unread").length;
  const recent = scopedSubmissions.filter((s) => s.status !== "archived").slice(0, 8);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onPointer(e: PointerEvent) {
      if (
        e.target instanceof Node &&
        !containerRef.current?.contains(e.target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  async function mutateStatus(
    action: "mark_read" | "mark_unread" | "archive" | "mark_all_read",
    id?: string
  ) {
    setBusyId(id || action);
    try {
      const res = await fetch("/api/admin/submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          id,
          ...(action === "mark_all_read" && bellBrandFilter !== "all" ? { brandId: bellBrandFilter } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.websiteSubmissions)) {
        onUpdated(
          data.websiteSubmissions,
          Array.isArray(data.mailChannels) ? data.mailChannels : undefined
        );
      }
    } catch {
      // Non-fatal UI error; state remains intact
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="admin-notifications-bell"
        aria-label={
          unreadCount > 0
            ? `Website form notifications: ${unreadCount} new unread messages`
            : "Website form notifications: no new messages"
        }
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={
          "relative inline-flex min-h-11 items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-amber-200 cursor-pointer " +
          (unreadCount > 0
            ? "border-[#eab869] bg-gradient-to-r from-[#1d355d] to-[#0f2240] text-white shadow-[0_0_18px_rgba(234,184,105,0.28)]"
            : "border-slate-700/80 bg-[#0b1930]/90 text-slate-200 hover:border-amber-200/40")
        }
      >
        <span className="relative flex h-6 w-6 items-center justify-center rounded-lg bg-[#eab869]/15 text-[#eab869]">
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {unreadCount > 0 && (
            <span
              data-testid="admin-notifications-badge"
              className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-black text-white shadow"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </span>
        <span className="text-left leading-tight">
          <span className="block text-[11px] font-bold text-white">
            Form Messages
          </span>
          <span
            className={
              "block text-[10px] font-semibold " +
              (unreadCount > 0 ? "text-amber-300" : "text-slate-400")
            }
          >
            {unreadCount > 0
              ? `${unreadCount} new unread`
              : `${submissions.length} saved · 0 new`}
          </span>
        </span>
      </button>

      {open && (
        <div
          data-testid="admin-notifications-popover"
          role="dialog"
          aria-label="Website form notifications"
          className="absolute left-0 z-50 mt-2.5 w-[360px] max-w-[92vw] sm:w-[440px] rounded-2xl border border-[#eab869]/45 bg-[#081528] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#eab869]">
                  Unified Admin Inbox
                </p>
                <span className="rounded-full border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
                  AES-256-GCM
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300">
                {unreadCount > 0
                  ? `You have ${unreadCount} new message${unreadCount === 1 ? "" : "s"} waiting for review.`
                  : "All inbox submissions have been reviewed."}
              </p>
            </div>
            {scopedUnreadCount > 0 && (
              <button
                type="button"
                disabled={busyId === "mark_all_read"}
                onClick={() => void mutateStatus("mark_all_read")}
                className="rounded-lg border border-amber-300/35 bg-amber-300/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-300/20 disabled:opacity-50 cursor-pointer"
              >
                {busyId === "mark_all_read" ? "Updating…" : "Mark all read"}
              </button>
            )}
          </div>

          {channels.length > 1 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5" data-testid="bell-brand-switcher">
              <button
                type="button"
                onClick={() => setBellBrandFilter("all")}
                className={
                  "rounded-lg border px-2 py-1 text-[10px] font-bold transition cursor-pointer " +
                  (bellBrandFilter === "all"
                    ? "border-[#eab869] bg-[#eab869]/20 text-amber-100"
                    : "border-slate-700 bg-[#0b182e] text-slate-300 hover:border-slate-500")
                }
              >
                All ({unreadCount} new)
              </button>
              {channels.map((ch) => {
                const chUnread = submissions.filter(
                  (s) => s.status === "unread" && resolveChannelForItem(s, channels).id === ch.id
                ).length;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setBellBrandFilter(ch.id)}
                    className={
                      "rounded-lg border px-2 py-1 text-[10px] font-bold transition cursor-pointer " +
                      (bellBrandFilter === ch.id
                        ? ch.theme.pillActiveClass
                        : "border-slate-700 bg-[#0b182e] text-slate-300 hover:border-slate-500")
                    }
                  >
                    {ch.shortLabel} ({chUnread})
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-3 max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
            {recent.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-700 bg-[#0b1b33]/60 px-4 py-6 text-center text-xs text-slate-400">
                No website form or email messages in this view yet. Submissions from{" "}
                <code className="text-amber-200">/estimate</code>,{" "}
                <code className="text-amber-200">/investor</code>,{" "}
                <code className="text-amber-200">/vendor-application</code> and
                inbound brand emails appear here immediately.
              </p>
            ) : (
              recent.map((item) => {
                const ch = resolveChannelForItem(item, channels);
                const meta = FORM_BADGE[item.formKind] || FORM_BADGE.estimate;
                const cat = item.classification?.category
                  ? CATEGORY_BADGE[item.classification.category]
                  : null;
                const pri = item.classification?.priority
                  ? PRIORITY_BADGE[item.classification.priority]
                  : null;
                const threat = getItemThreat(item);
                const threatVerdict: ThreatVerdict = threat?.verdict ?? "clean";
                const threatBadge = THREAT_BADGE[threatVerdict];
                const isUnread = item.status === "unread";
                return (
                  <article
                    key={item.id}
                    data-testid={`notification-item-${item.id}`}
                    className={
                      "rounded-xl border p-3 transition " +
                      (threatVerdict === "quarantined"
                        ? "border-l-4 border-rose-500/70 border-l-rose-500 bg-rose-950/35"
                        : isUnread
                          ? `border-l-4 ${ch.theme.cardBorderClass} bg-[#102342]`
                          : "border-slate-700/70 bg-[#0b182e]/80")
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={
                            "rounded-md border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider " +
                            ch.theme.badgeClass
                          }
                        >
                          {ch.shortLabel}
                        </span>
                        {threatVerdict !== "clean" && (
                          <span
                            className={
                              "rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider " +
                              threatBadge.badgeClass
                            }
                          >
                            {threatBadge.icon} {threatBadge.label}
                          </span>
                        )}
                        {cat && (
                          <span
                            className={
                              "rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider " +
                              cat.badgeClass
                            }
                          >
                            {cat.shortLabel}
                          </span>
                        )}
                        {pri && item.classification?.priority === "high" && (
                          <span
                            className={
                              "rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-black uppercase " +
                              pri.badgeClass
                            }
                          >
                            {pri.label}
                          </span>
                        )}
                        <span
                          className={
                            "rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider " +
                            meta.badgeClass
                          }
                        >
                          {meta.label}
                        </span>
                        {isUnread && (
                          <span className="rounded-full bg-rose-500 px-2 py-0.5 font-mono text-[9px] font-black uppercase text-white">
                            NEW
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">
                        {formatTime(item.createdAt)}
                      </span>
                    </div>

                    <p className="mt-2 text-xs font-bold text-white">
                      {item.senderName}
                      {item.companyOrType ? (
                        <span className="font-normal text-amber-200">
                          {" "}
                          · {item.companyOrType}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-300">
                      {item.senderEmail}
                      {item.senderPhone ? ` · ${item.senderPhone}` : ""}
                      {item.location ? ` · ${item.location}` : ""}
                    </p>
                    {referencesFromPayload(item.payload).length > 0 && (
                      <p className="mt-2 text-xs text-amber-200">
                        {referencesFromPayload(item.payload).length} image references attached
                      </p>
                    )}

                    {item.summary && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-300/90">
                        {item.summary}
                      </p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/60 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenInbox(item.id);
                          if (isUnread) void mutateStatus("mark_read", item.id);
                        }}
                        className="text-[11px] font-bold text-[#eab869] hover:underline cursor-pointer"
                      >
                        Open &amp; reply →
                      </button>
                      {isUnread && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void mutateStatus("mark_read", item.id)}
                          className="rounded-md border border-slate-600 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:border-amber-200 hover:text-white cursor-pointer"
                        >
                          {busyId === item.id ? "Saving…" : "Mark read"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-700/80 pt-3">
            <span className="text-[10px] text-slate-400">
              Admin-only encrypted store
            </span>
            <button
              type="button"
              data-testid="admin-open-full-inbox-btn"
              onClick={() => {
                setOpen(false);
                onOpenInbox();
              }}
              className="rounded-xl bg-[#eab869] px-3.5 py-2 text-xs font-extrabold text-[#070e1a] hover:bg-amber-200 cursor-pointer"
            >
              View All Inbox Messages ({submissions.length}) →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminSubmissionsInbox({
  submissions,
  mailChannels,
  focusId,
  onUpdated,
}: {
  submissions: WebsiteSubmissionItem[];
  mailChannels?: PublicMailChannel[];
  focusId?: string | null;
  onUpdated: (next: WebsiteSubmissionItem[], nextChannels?: PublicMailChannel[]) => void;
}) {
  const [brandFilter, setBrandFilter] = useState<string>("all");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ReplyDraftState>>({});

  const channels = buildChannelsList(mailChannels, submissions);
  const activeBrandChannel =
    brandFilter === "all" ? null : channels.find((c) => c.id === brandFilter) ?? null;

  useEffect(() => {
    if (!focusId || brandFilter === "all") return;
    const focused = submissions.find((s) => s.id === focusId);
    if (!focused) return;
    const focusedChannel = resolveChannelForItem(focused, channels);
    if (focusedChannel.id !== brandFilter) {
      setBrandFilter(focusedChannel.id);
    }
  }, [focusId, brandFilter, submissions, channels]);

  const brandScopedSubmissions =
    brandFilter === "all"
      ? submissions
      : submissions.filter((s) => resolveChannelForItem(s, channels).id === brandFilter);

  const totalActiveCount = submissions.filter((s) => s.status !== "archived").length;
  const totalUnreadCount = submissions.filter((s) => s.status === "unread").length;

  const active = brandScopedSubmissions.filter((s) => s.status !== "archived");
  const unreadCount = brandScopedSubmissions.filter((s) => s.status === "unread").length;
  const archivedCount = brandScopedSubmissions.filter((s) => s.status === "archived").length;
  const clientCount = active.filter(
    (s) => s.classification?.category === "client_lead"
  ).length;
  const vendorCount = active.filter(
    (s) => s.classification?.category === "vendor_subcontractor"
  ).length;
  const investorCount = active.filter(
    (s) => s.classification?.category === "investor_partner"
  ).length;
  const spamCount = active.filter(
    (s) => s.classification?.category === "outreach_spam"
  ).length;
  const testCount = active.filter(
    (s) => s.classification?.category === "internal_test"
  ).length;
  const quarantinedCount = active.filter(
    (s) => getItemThreat(s)?.verdict === "quarantined"
  ).length;
  const suspiciousCount = active.filter(
    (s) => getItemThreat(s)?.verdict === "suspicious"
  ).length;
  const threatCount = quarantinedCount + suspiciousCount;
  const activeNoiseCount = spamCount + testCount;

  const term = search.trim().toLowerCase();
  const visible = brandScopedSubmissions.filter((item) => {
    if (filter === "archived") {
      if (item.status !== "archived") return false;
    } else {
      if (item.status === "archived") return false;
      if (filter === "unread" && item.status !== "unread") return false;
      if (filter === "threats") {
        const verdict = getItemThreat(item)?.verdict ?? "clean";
        if (verdict !== "quarantined" && verdict !== "suspicious") return false;
      }
      if (
        (filter === "client_lead" ||
          filter === "vendor_subcontractor" ||
          filter === "investor_partner" ||
          filter === "outreach_spam" ||
          filter === "internal_test") &&
        item.classification?.category !== filter
      ) {
        return false;
      }
    }
    if (!term) return true;
    const itemThreat = getItemThreat(item);
    const itemChannel = resolveChannelForItem(item, channels);
    return [
      item.senderName,
      item.senderEmail,
      item.senderPhone,
      item.companyOrType,
      item.location,
      item.recipientMailbox || "",
      itemChannel.displayName,
      itemChannel.domain,
      item.summary,
      item.id,
      item.classification?.label || "",
      ...(item.classification?.reasons || []),
      itemThreat?.verdict || "",
      ...(itemThreat?.findings.map((f) => f.label) || []),
    ].some((v) => v.toLowerCase().includes(term));
  });

  async function patchSubmission(payload: Record<string, unknown>, busyKey: string) {
    setBusyId(busyKey);
    setBannerMessage(null);
    try {
      const res = await fetch("/api/admin/submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.websiteSubmissions)) {
        onUpdated(
          data.websiteSubmissions,
          Array.isArray(data.mailChannels) ? data.mailChannels : undefined
        );
        if (payload.action === "archive_spam" && typeof data.archivedCount === "number") {
          setBannerMessage(
            `Archived ${data.archivedCount} spam / internal test item${data.archivedCount === 1 ? "" : "s"}.`
          );
        }
      }
    } catch {
      // Preserve existing state on network hiccup
    } finally {
      setBusyId(null);
    }
  }

  function toggleComposer(item: WebsiteSubmissionItem) {
    const itemChannel = resolveChannelForItem(item, channels);
    const defaultFrom = resolveDefaultFromForChannel(itemChannel, item.recipientMailbox);
    setDrafts((prev) => {
      const existing = prev[item.id];
      if (existing) {
        return {
          ...prev,
          [item.id]: { ...existing, open: !existing.open, error: null },
        };
      }
      return {
        ...prev,
        [item.id]: {
          open: true,
          subject:
            item.classification?.suggestedReply?.subject ||
            `${itemChannel.shortLabel} Response (${item.id.slice(0, 8).toUpperCase()})`,
          body: item.classification?.suggestedReply?.body || "",
          channelId: itemChannel.id,
          fromEmail: defaultFrom,
          unlockCrossBrand: false,
          confirmCrossBrand: false,
          sending: false,
          error: null,
          success: null,
        },
      };
    });
  }

  function updateDraftField(id: string, field: "subject" | "body" | "fromEmail", value: string) {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return {
        ...prev,
        [id]: { ...current, [field]: value, error: null },
      };
    });
  }

  async function sendReply(item: WebsiteSubmissionItem) {
    const draft = drafts[item.id];
    if (!draft) return;
    if (!draft.subject.trim() || !draft.body.trim()) {
      setDrafts((prev) => ({
        ...prev,
        [item.id]: { ...draft, error: "Subject and message body are required." },
      }));
      return;
    }

    const itemChannel = resolveChannelForItem(item, channels);
    const selectedChannel = channels.find((c) => c.id === draft.channelId) ?? itemChannel;
    const isCrossBrand = selectedChannel.id !== itemChannel.id;
    if (isCrossBrand && !draft.confirmCrossBrand) {
      setDrafts((prev) => ({
        ...prev,
        [item.id]: {
          ...draft,
          error: `Cross-brand safeguard: check the confirmation box before sending as ${selectedChannel.displayName} on a ${itemChannel.displayName} message.`,
        },
      }));
      return;
    }

    setDrafts((prev) => ({
      ...prev,
      [item.id]: { ...draft, sending: true, error: null, success: null },
    }));

    try {
      const res = await fetch("/api/admin/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          subject: draft.subject.trim(),
          body: draft.body.trim(),
          fromChannelId: selectedChannel.id,
          fromEmail: draft.fromEmail,
          confirmCrossBrand: isCrossBrand ? draft.confirmCrossBrand : false,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setDrafts((prev) => ({
          ...prev,
          [item.id]: {
            ...draft,
            sending: false,
            error: data.error || "Unable to send reply email.",
          },
        }));
        return;
      }
      if (Array.isArray(data.websiteSubmissions)) {
        onUpdated(
          data.websiteSubmissions,
          Array.isArray(data.mailChannels) ? data.mailChannels : undefined
        );
      }
      setDrafts((prev) => ({
        ...prev,
        [item.id]: {
          open: false,
          subject: item.classification?.suggestedReply?.subject || draft.subject,
          body: item.classification?.suggestedReply?.body || "",
          channelId: itemChannel.id,
          fromEmail: resolveDefaultFromForChannel(itemChannel, item.recipientMailbox),
          unlockCrossBrand: false,
          confirmCrossBrand: false,
          sending: false,
          error: null,
          success: `Reply sent to ${item.senderEmail} from ${data.reply?.fromEmail || draft.fromEmail} (${selectedChannel.displayName}).`,
        },
      }));
    } catch {
      setDrafts((prev) => ({
        ...prev,
        [item.id]: {
          ...draft,
          sending: false,
          error: "Network error while sending reply.",
        },
      }));
    }
  }

  return (
    <section
      data-testid="admin-website-inbox"
      className="space-y-6 text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#eab869]/35 bg-gradient-to-r from-[#0d1f3a] via-[#12294d] to-[#0a182e] p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#eab869]/45 bg-[#eab869]/15 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#eab869]">
              Multi-Brand Segregated Inbox
            </span>
            <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              🔒 SQLite WAL + AES-256-GCM + Brand Identity Lock
            </span>
          </div>
          <h3 className="mt-2 text-xl font-black text-white">
            Website Form Submissions &amp; Segregated Email Channels
          </h3>
          <p className="mt-1 text-xs text-slate-300">
            Switch cleanly between{" "}
            {channels.map((c, idx) => (
              <span key={c.id}>
                {idx > 0 ? ", " : ""}
                <strong className="text-white">{c.displayName}</strong>{" "}
                <code className="text-amber-200">({c.domain})</code>
              </span>
            ))}
            . Every message stays locked to its receiving brand so replies always go out from the matching domain.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeNoiseCount > 0 && (
            <button
              type="button"
              data-testid="admin-archive-spam-btn"
              disabled={busyId === "archive_spam"}
              onClick={() =>
                void patchSubmission(
                  {
                    action: "archive_spam",
                    ...(brandFilter !== "all" ? { brandId: brandFilter } : {}),
                  },
                  "archive_spam"
                )
              }
              className="rounded-xl border border-rose-400/50 bg-rose-500/15 px-4 py-2.5 text-xs font-extrabold text-rose-100 hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
            >
              {busyId === "archive_spam"
                ? "Archiving…"
                : `Archive ${activeBrandChannel ? `${activeBrandChannel.shortLabel} ` : ""}Spam (${activeNoiseCount})`}
            </button>
          )}
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busyId === "mark_all_read"}
              onClick={() =>
                void patchSubmission(
                  {
                    action: "mark_all_read",
                    ...(brandFilter !== "all" ? { brandId: brandFilter } : {}),
                  },
                  "mark_all_read"
                )
              }
              className="rounded-xl bg-[#eab869] px-4 py-2.5 text-xs font-extrabold text-[#070e1a] hover:bg-amber-200 disabled:opacity-50 cursor-pointer"
            >
              {busyId === "mark_all_read"
                ? "Updating…"
                : `Mark all ${unreadCount} ${activeBrandChannel ? `${activeBrandChannel.shortLabel} ` : ""}unread as read`}
            </button>
          )}
        </div>
      </div>

      {/* Brand Channel Quick Switcher */}
      <div
        data-testid="inbox-brand-switcher"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-[#081528]/90 p-3.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Brand Workspace:
          </span>
          <button
            type="button"
            data-testid="brand-switch-all"
            onClick={() => setBrandFilter("all")}
            className={
              "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition cursor-pointer " +
              (brandFilter === "all"
                ? "border-[#eab869] bg-[#eab869]/20 text-amber-100"
                : "border-slate-700 bg-[#09172b] text-slate-300 hover:border-slate-500")
            }
          >
            <span>All Brands ({totalActiveCount})</span>
            {totalUnreadCount > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                {totalUnreadCount}
              </span>
            )}
          </button>
          {channels.map((ch) => {
            const chItems = submissions.filter(
              (s) => resolveChannelForItem(s, channels).id === ch.id
            );
            const chActive = chItems.filter((s) => s.status !== "archived").length;
            const chUnread = chItems.filter((s) => s.status === "unread").length;
            const selected = brandFilter === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                data-testid={`brand-switch-${ch.id}`}
                onClick={() => setBrandFilter(ch.id)}
                className={
                  "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition cursor-pointer " +
                  (selected
                    ? ch.theme.pillActiveClass
                    : "border-slate-700 bg-[#09172b] text-slate-300 hover:border-slate-500")
                }
              >
                <span>
                  {ch.shortLabel} · <span className="font-mono text-[11px] opacity-85">{ch.domain}</span> ({chActive})
                </span>
                {chUnread > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                    {chUnread}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeBrandChannel && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
            <span className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${activeBrandChannel.theme.badgeClass}`}>
              Locked: {activeBrandChannel.fromEmail}
            </span>
            <span className="hidden sm:inline text-slate-400">
              Mailboxes: {activeBrandChannel.allowedAddresses.join(", ")}
            </span>
          </div>
        )}
      </div>

      {bannerMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-100"
        >
          {bannerMessage}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-rose-400/35 bg-[#10223f] p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
            New / Unread
          </p>
          <p className="mt-1 font-mono text-2xl font-black text-white">
            {unreadCount}
          </p>
        </div>
        <div className="rounded-xl border border-amber-300/35 bg-[#10223f] p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
            Client Leads
          </p>
          <p className="mt-1 font-mono text-2xl font-black text-white">
            {clientCount}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-300/35 bg-[#10223f] p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-200">
            Vendors / Subs
          </p>
          <p className="mt-1 font-mono text-2xl font-black text-white">
            {vendorCount}
          </p>
        </div>
        <div className="rounded-xl border border-sky-300/35 bg-[#10223f] p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-sky-200">
            Investors
          </p>
          <p className="mt-1 font-mono text-2xl font-black text-white">
            {investorCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-600/70 bg-[#10223f] p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
            Spam &amp; Tests
          </p>
          <p className="mt-1 font-mono text-2xl font-black text-slate-200">
            {activeNoiseCount}
          </p>
        </div>
      </div>

      {/* Category Filter Pills & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "all", label: `All (${active.length})` },
              { id: "client_lead", label: `Clients (${clientCount})` },
              { id: "vendor_subcontractor", label: `Vendors (${vendorCount})` },
              { id: "investor_partner", label: `Investors (${investorCount})` },
              { id: "outreach_spam", label: `Spam / Outreach (${spamCount})` },
              { id: "internal_test", label: `Tests (${testCount})` },
              { id: "unread", label: `Unread (${unreadCount})` },
              { id: "archived", label: `Archived (${archivedCount})` },
            ] as const
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              data-testid={`inbox-filter-${tabItem.id}`}
              onClick={() => setFilter(tabItem.id)}
              className={
                "rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer " +
                (filter === tabItem.id
                  ? "border-[#eab869] bg-[#eab869]/20 text-amber-100"
                  : "border-slate-700 bg-[#09172b] text-slate-300 hover:border-amber-200/40")
              }
            >
              {tabItem.label}
            </button>
          ))}
          {threatCount > 0 && (
            <button
              type="button"
              data-testid="inbox-filter-threats"
              onClick={() => setFilter("threats")}
              className={
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition cursor-pointer " +
                (filter === "threats"
                  ? "border-rose-400 bg-rose-500/25 text-rose-100"
                  : "border-rose-500/60 bg-rose-950/50 text-rose-200 hover:bg-rose-900/50")
              }
            >
              <span>🛡 Quarantine / Threats</span>
              <span
                data-testid="inbox-threats-badge"
                className="rounded-full bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] font-black text-white"
              >
                {threatCount}
              </span>
            </button>
          )}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, phone, category or details…"
          aria-label="Search website form submissions"
          className="min-h-10 w-full sm:w-72 rounded-xl border border-slate-600 bg-[#09172b] px-3.5 py-2 text-xs text-white placeholder:text-slate-400 focus:border-amber-200 focus:outline-none"
        />
      </div>

      {/* Submissions List */}
      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#09172b]/60 p-8 text-center text-sm text-slate-300">
          No inbox submissions match the current filter.
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((item) => {
            const itemChannel = resolveChannelForItem(item, channels);
            const draftChannel =
              (drafts[item.id]?.channelId
                ? channels.find((c) => c.id === drafts[item.id]?.channelId)
                : null) ?? itemChannel;
            const isCrossBrandDraft = draftChannel.id !== itemChannel.id;
            const senderOptions = getChannelSenderOptions(
              draftChannel,
              !isCrossBrandDraft ? item.recipientMailbox : undefined
            );
            const meta = FORM_BADGE[item.formKind] || FORM_BADGE.estimate;
            const classification = item.classification;
            const catMeta = classification
              ? CATEGORY_BADGE[classification.category]
              : CATEGORY_BADGE.client_lead;
            const priMeta = classification
              ? PRIORITY_BADGE[classification.priority]
              : PRIORITY_BADGE.medium;
            const threat = getItemThreat(item);
            const threatVerdict: ThreatVerdict = threat?.verdict ?? "clean";
            const threatBadge = THREAT_BADGE[threatVerdict];
            const threatFindings = threat?.findings ?? [];
            const isUnread = item.status === "unread";
            const isFocused = focusId === item.id;
            const p = item.payload || {};
            const draft = drafts[item.id];
            const replies = item.replies || [];

            return (
              <article
                key={item.id}
                data-testid={`inbox-submission-${item.id}`}
                className={
                  "rounded-2xl border p-5 transition " +
                  (threatVerdict === "quarantined"
                    ? "border-2 border-rose-500/80 bg-rose-950/25 shadow-[0_0_24px_rgba(244,63,94,0.18)]"
                    : isFocused
                      ? "border-2 border-[#eab869] bg-[#112648] shadow-[0_0_25px_rgba(234,184,105,0.25)]"
                      : isUnread
                        ? `border-l-4 ${itemChannel.theme.cardBorderClass} bg-[#0e203d]`
                        : `border-l-4 ${itemChannel.theme.cardBorderClass} bg-[#09172b]/85`)
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-700/70 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        data-testid={`submission-brand-badge-${item.id}`}
                        className={
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider " +
                          itemChannel.theme.badgeClass
                        }
                      >
                        <span>{itemChannel.shortLabel}</span>
                        <span className="font-mono text-[9px] opacity-80">· {itemChannel.domain}</span>
                      </span>
                      {item.recipientMailbox && (
                        <span
                          data-testid={`submission-mailbox-badge-${item.id}`}
                          className="rounded-md border border-slate-600/80 bg-[#071326] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-200"
                        >
                          To: {item.recipientMailbox}
                        </span>
                      )}
                      <span
                        data-testid={`submission-security-badge-${item.id}`}
                        className={
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider " +
                          threatBadge.badgeClass
                        }
                        title={threat?.summary || "No security threats detected."}
                      >
                        <span aria-hidden="true">{threatBadge.icon}</span>
                        <span>{threatBadge.label}</span>
                        {threat && threat.riskScore > 0 && (
                          <span className="font-mono text-[9px] opacity-85">
                            ({threat.riskScore})
                          </span>
                        )}
                      </span>
                      <span
                        data-testid={`submission-category-badge-${item.id}`}
                        className={
                          "rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider " +
                          catMeta.badgeClass
                        }
                      >
                        {classification?.label || catMeta.label}
                      </span>
                      <span
                        className={
                          "rounded-full border px-2 py-0.5 font-mono text-[10px] font-black uppercase " +
                          priMeta.badgeClass
                        }
                      >
                        {priMeta.label}
                      </span>
                      <span
                        className={
                          "rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider " +
                          meta.badgeClass
                        }
                      >
                        {meta.label} ({meta.route})
                      </span>
                      {isUnread ? (
                        <span className="rounded-full bg-rose-500 px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-white">
                          NEW · UNREAD
                        </span>
                      ) : (
                        <span className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-300">
                          {item.status}
                        </span>
                      )}
                      <span className="font-mono text-xs text-slate-400">
                        Received {formatTime(item.createdAt)}
                      </span>
                    </div>

                    {classification?.reasons && classification.reasons.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {classification.reasons.map((reason) => (
                          <span
                            key={reason}
                            className="rounded-md border border-slate-700/80 bg-[#071326] px-2 py-0.5 text-[10px] font-medium text-slate-300"
                          >
                            {reason}
                          </span>
                        ))}
                        <span className="font-mono text-[10px] text-slate-500">
                          {classification.confidencePct}%
                        </span>
                      </div>
                    )}

                    <h4 className="mt-2 text-lg font-bold text-white">
                      {item.senderName}
                      {item.companyOrType ? (
                        <span className="text-sm font-medium text-amber-200">
                          {" "}
                          · {item.companyOrType}
                        </span>
                      ) : null}
                    </h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`reclassify-${item.id}`}>
                      Reclassify submission
                    </label>
                    <select
                      id={`reclassify-${item.id}`}
                      data-testid={`reclassify-select-${item.id}`}
                      aria-label="Reclassify submission category"
                      disabled={busyId === `reclassify-${item.id}`}
                      value={item.categoryOverride ?? "auto"}
                      onChange={(e) => {
                        const val = e.target.value;
                        void patchSubmission(
                          {
                            action: "reclassify",
                            id: item.id,
                            category: val === "auto" ? null : val,
                          },
                          `reclassify-${item.id}`
                        );
                      }}
                      className="rounded-lg border border-slate-600 bg-[#071326] px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-amber-200 focus:outline-none cursor-pointer"
                    >
                      <option value="auto">Auto ({catMeta.shortLabel})</option>
                      {SUBMISSION_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>

                    {item.senderPhone && (
                      <a
                        href={`tel:${item.senderPhone}`}
                        className="rounded-lg border border-amber-300/35 bg-amber-300/10 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-300/20"
                      >
                        📞 {item.senderPhone}
                      </a>
                    )}

                    {item.senderEmail && (
                      <button
                        type="button"
                        data-testid={`reply-toggle-btn-${item.id}`}
                        onClick={() => toggleComposer(item)}
                        className={
                          "rounded-lg border px-3 py-1.5 text-xs font-extrabold transition cursor-pointer " +
                          (draft?.open
                            ? "border-[#eab869] bg-[#eab869] text-[#070e1a]"
                            : "border-sky-300/45 bg-sky-400/15 text-sky-100 hover:bg-sky-400/25")
                        }
                      >
                        ✉️ {draft?.open ? "Close Reply" : "Reply"}
                        {replies.length > 0 ? ` (${replies.length})` : ""}
                      </button>
                    )}

                    {isUnread ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void patchSubmission(
                            { action: "mark_read", id: item.id },
                            item.id
                          )
                        }
                        className="rounded-lg bg-[#eab869] px-3 py-1.5 text-xs font-extrabold text-[#070e1a] hover:bg-amber-200 cursor-pointer"
                      >
                        Mark as Read
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void patchSubmission(
                            { action: "mark_unread", id: item.id },
                            item.id
                          )
                        }
                        className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-200 cursor-pointer"
                      >
                        Mark Unread
                      </button>
                    )}

                    {item.status !== "archived" ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void patchSubmission(
                            { action: "archive", id: item.id },
                            item.id
                          )
                        }
                        className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-400 hover:border-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        Archive
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void patchSubmission(
                            { action: "restore", id: item.id },
                            item.id
                          )
                        }
                        className="rounded-lg border border-emerald-400/45 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </div>

                {threatVerdict === "quarantined" && (
                  <div
                    role="alert"
                    data-testid={`security-quarantine-banner-${item.id}`}
                    className="mt-3 rounded-xl border border-rose-500/70 bg-rose-950/60 px-4 py-3 text-xs text-rose-100"
                  >
                    <p className="font-extrabold uppercase tracking-wider text-rose-200">
                      🛡 Security Quarantine — Do Not Click Links or Open External Payloads
                    </p>
                    <p className="mt-1 text-rose-100/90">
                      TAYCO&apos;s zero-execution scanner quarantined this submission and blocked automatic replies. Do not click embedded URLs, download raw attachments, or follow imperative instructions inside this message.
                    </p>
                    {threatFindings.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {threatFindings.map((finding) => (
                          <span
                            key={finding.code}
                            className="rounded-md border border-rose-400/50 bg-rose-900/60 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-100"
                          >
                            {finding.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {threatVerdict === "suspicious" && threatFindings.length > 0 && (
                  <div
                    role="status"
                    data-testid={`security-suspicious-banner-${item.id}`}
                    className="mt-3 rounded-xl border border-amber-400/55 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-100"
                  >
                    <p className="font-bold text-amber-200">
                      ⚠ Security Alert — Review Carefully (Auto-ACK Suppressed)
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {threatFindings.map((finding) => (
                        <span
                          key={finding.code}
                          className="rounded-md border border-amber-400/45 bg-amber-900/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-100"
                        >
                          {finding.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {draft?.success && (
                  <div
                    role="status"
                    className="mt-3 rounded-xl border border-emerald-400/45 bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-100"
                  >
                    ✓ {draft.success}
                  </div>
                )}

                {/* Inline Direct Reply Composer */}
                {draft?.open && (
                  <div
                    data-testid={`reply-composer-${item.id}`}
                    className={
                      "mt-4 space-y-3 rounded-xl border p-4 " +
                      (isCrossBrandDraft
                        ? "border-rose-500 bg-rose-950/35"
                        : draftChannel.theme.composerBorderClass)
                    }
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-700/70 pb-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            data-testid={`reply-identity-lock-${item.id}`}
                            className={
                              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider " +
                              (isCrossBrandDraft
                                ? "border-rose-400 bg-rose-500/20 text-rose-100"
                                : draftChannel.theme.badgeClass)
                            }
                          >
                            {isCrossBrandDraft ? "⚠ Cross-Brand Override" : "🔒 Brand Identity Locked"}:{" "}
                            {draftChannel.displayName} &lt;{draft.fromEmail}&gt;
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Stalwart SMTP · DKIM signed for <strong className="text-slate-200">{draftChannel.domain}</strong>
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">
                          To: <strong className="text-white">{item.senderEmail}</strong>
                          {item.recipientMailbox ? (
                            <>
                              {" "}· Inbound arrived at{" "}
                              <span className="font-mono text-slate-200">{item.recipientMailbox}</span>
                            </>
                          ) : null}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: {
                              ...draft,
                              subject: classification?.suggestedReply?.subject || draft.subject,
                              body: classification?.suggestedReply?.body || draft.body,
                              error: null,
                            },
                          }))
                        }
                        className="rounded-md border border-slate-600 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-amber-200 hover:text-white cursor-pointer"
                      >
                        Reset Suggested Draft
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`reply-from-${item.id}`}
                          className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                        >
                          Send From ({draftChannel.displayName} Addresses Only)
                        </label>
                        <select
                          id={`reply-from-${item.id}`}
                          data-testid={`reply-from-select-${item.id}`}
                          value={draft.fromEmail}
                          disabled={draft.sending}
                          onChange={(e) =>
                            updateDraftField(item.id, "fromEmail", e.target.value)
                          }
                          className="mt-1 w-full rounded-lg border border-slate-600 bg-[#0b1b33] px-3 py-2 font-mono text-xs text-white focus:border-amber-200 focus:outline-none cursor-pointer"
                        >
                          {senderOptions.map((addr) => (
                            <option key={addr} value={addr}>
                              {addr}
                            </option>
                          ))}
                        </select>
                      </div>

                      {channels.length > 1 && (
                        <div className="flex flex-col justify-end">
                          <div className="rounded-lg border border-slate-700/80 bg-[#0b1b33]/70 px-3 py-2 text-[11px] text-slate-300">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                Channel locked to <strong className="text-white">{itemChannel.shortLabel}</strong>
                              </span>
                              <button
                                type="button"
                                data-testid={`reply-unlock-crossbrand-${item.id}`}
                                onClick={() =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.id]: {
                                      ...draft,
                                      unlockCrossBrand: !draft.unlockCrossBrand,
                                      ...(draft.unlockCrossBrand
                                        ? {
                                            channelId: itemChannel.id,
                                            fromEmail: resolveDefaultFromForChannel(
                                              itemChannel,
                                              item.recipientMailbox
                                            ),
                                            confirmCrossBrand: false,
                                          }
                                        : {}),
                                      error: null,
                                    },
                                  }))
                                }
                                className="font-semibold text-slate-300 underline hover:text-amber-200 cursor-pointer"
                              >
                                {draft.unlockCrossBrand ? "Relock to original brand" : "Change brand…"}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {draft.unlockCrossBrand && channels.length > 1 && (
                      <div className="space-y-2 rounded-xl border border-rose-400/50 bg-rose-950/40 p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                          <label
                            htmlFor={`reply-channel-${item.id}`}
                            className="font-bold text-rose-200"
                          >
                            Switch Outbound Brand:
                          </label>
                          <select
                            id={`reply-channel-${item.id}`}
                            data-testid={`reply-channel-select-${item.id}`}
                            value={draft.channelId}
                            disabled={draft.sending}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const nextCh = channels.find((c) => c.id === nextId) ?? itemChannel;
                              const nextFrom = resolveDefaultFromForChannel(
                                nextCh,
                                nextCh.id === itemChannel.id ? item.recipientMailbox : undefined
                              );
                              setDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...draft,
                                  channelId: nextCh.id,
                                  fromEmail: nextFrom,
                                  confirmCrossBrand: false,
                                  error: null,
                                },
                              }));
                            }}
                            className="rounded-lg border border-rose-400/50 bg-[#071326] px-2.5 py-1.5 text-xs font-semibold text-white"
                          >
                            {channels.map((ch) => (
                              <option key={ch.id} value={ch.id}>
                                {ch.displayName} ({ch.domain})
                              </option>
                            ))}
                          </select>
                        </div>
                        {isCrossBrandDraft && (
                          <label className="flex items-start gap-2 text-rose-100 cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid={`reply-crossbrand-confirm-${item.id}`}
                              checked={draft.confirmCrossBrand}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: {
                                    ...draft,
                                    confirmCrossBrand: e.target.checked,
                                    error: null,
                                  },
                                }))
                              }
                              className="mt-0.5"
                            />
                            <span>
                              I confirm replying from <strong>{draftChannel.displayName} ({draft.fromEmail})</strong> to a message received by{" "}
                              <strong>{itemChannel.displayName}</strong>.
                            </span>
                          </label>
                        )}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor={`reply-subject-${item.id}`}
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                      >
                        Subject
                      </label>
                      <input
                        id={`reply-subject-${item.id}`}
                        type="text"
                        value={draft.subject}
                        onChange={(e) =>
                          updateDraftField(item.id, "subject", e.target.value)
                        }
                        disabled={draft.sending}
                        className="mt-1 w-full rounded-lg border border-slate-600 bg-[#0b1b33] px-3 py-2 text-xs text-white focus:border-amber-200 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`reply-body-${item.id}`}
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                      >
                        Message
                      </label>
                      <textarea
                        id={`reply-body-${item.id}`}
                        rows={8}
                        value={draft.body}
                        onChange={(e) =>
                          updateDraftField(item.id, "body", e.target.value)
                        }
                        disabled={draft.sending}
                        className="mt-1 w-full rounded-lg border border-slate-600 bg-[#0b1b33] px-3 py-2 text-xs leading-relaxed text-white focus:border-amber-200 focus:outline-none"
                      />
                    </div>

                    {draft.error && (
                      <p
                        role="alert"
                        className="rounded-lg border border-rose-400/45 bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-100"
                      >
                        {draft.error}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="font-mono text-[10px] text-slate-400">
                        Includes branded {draftChannel.shortLabel} HTML +{" "}
                        {draftChannel.id === "tayco"
                          ? `[Ref: ${item.id.slice(0, 8).toUpperCase()}]`
                          : `[Ref: ${draftChannel.refPrefix}-${item.id.slice(0, 8).toUpperCase()}]`}{" "}
                        &amp; saves to reply history
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={draft.sending}
                          onClick={() => toggleComposer(item)}
                          className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-400 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          data-testid={`send-reply-btn-${item.id}`}
                          disabled={draft.sending || (isCrossBrandDraft && !draft.confirmCrossBrand)}
                          onClick={() => void sendReply(item)}
                          className={`rounded-lg px-4 py-2 text-xs font-extrabold disabled:opacity-50 cursor-pointer ${draftChannel.theme.primaryBtnClass}`}
                        >
                          {draft.sending
                            ? "Sending…"
                            : `Send via ${draftChannel.shortLabel} (${draft.fromEmail})`}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-700/70 bg-[#071326] p-3">
                    <dt className="text-slate-400">Email Address</dt>
                    <dd className="mt-1 break-all font-semibold text-white">
                      {item.senderEmail || "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-700/70 bg-[#071326] p-3">
                    <dt className="text-slate-400">Direct Phone</dt>
                    <dd className="mt-1 font-semibold text-white">
                      {item.senderPhone || "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-700/70 bg-[#071326] p-3">
                    <dt className="text-slate-400">
                      {item.formKind === "email" ? "Receiving Mailbox" : "Location / States"}
                    </dt>
                    <dd className="mt-1 font-semibold text-white">
                      {item.location || "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-700/70 bg-[#071326] p-3">
                    <dt className="text-slate-400">
                      {item.formKind === "vendor"
                        ? "Trades & Crew"
                        : item.formKind === "investor"
                          ? "Portfolio / Work Needed"
                          : item.formKind === "email"
                            ? "Email Subject"
                            : "Project Type"}
                    </dt>
                    <dd className="mt-1 font-semibold text-amber-200">
                      {item.formKind === "vendor"
                        ? `${String(p.trades || "—")} (${String(p.crewSize || "crew N/A")})`
                        : item.formKind === "investor"
                          ? `${String(p.workNeeded || "—")} ${p.properties ? `· ${String(p.properties)} props` : ""}`
                          : item.formKind === "email"
                            ? String(p.subject || item.companyOrType || "(No subject)")
                            : `${String(p.projectType || item.companyOrType || "General")}${typeof p.sqft === "number" ? ` · ${p.sqft.toLocaleString()} sq ft` : ""}${typeof p.budgetIllustrationUsd === "number" ? ` (~$${p.budgetIllustrationUsd.toLocaleString()})` : ""}`}
                    </dd>
                  </div>
                </dl>

                <AdminReferenceImages payload={p} />

                {item.summary && (
                  <div className="mt-4 rounded-xl border border-amber-200/20 bg-[#071326] p-4">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                      Submitted Message / Scope Details
                    </p>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-100">
                      {item.summary}
                    </p>
                  </div>
                )}

                {item.formKind === "vendor" && (
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-300">
                    <span>
                      <strong>Years in Business:</strong>{" "}
                      {String(p.yearsInBusiness || "—")}
                    </span>
                    <span>·</span>
                    <span>
                      <strong>Insured:</strong> {String(p.insured || "—")}
                    </span>
                    <span>·</span>
                    <span>
                      <strong>License #:</strong>{" "}
                      {String(p.licenseNumber || "Not provided")}
                    </span>
                  </div>
                )}

                {/* Sent Replies History */}
                {replies.length > 0 && (
                  <div
                    data-testid={`reply-history-${item.id}`}
                    className="mt-4 space-y-2.5 rounded-xl border border-emerald-400/30 bg-[#071829] p-4"
                  >
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      Sent Replies History ({replies.length})
                    </p>
                    {replies.map((reply) => {
                      const replyCh =
                        channels.find((c) => c.id === reply.brandId) ?? itemChannel;
                      return (
                        <div
                          key={reply.id}
                          className="rounded-lg border border-slate-700/70 bg-[#0b1f38]/80 p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/60 pb-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={
                                  "rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider " +
                                  replyCh.theme.badgeClass
                                }
                              >
                                {replyCh.shortLabel}
                              </span>
                              <span className="font-bold text-white">
                                {reply.subject}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] text-slate-400">
                              Sent {formatTime(reply.sentAt)} by {reply.sentBy}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">
                            From: <span className="text-slate-200">{reply.fromEmail}</span> → To: {reply.toEmail}
                            {reply.providerId ? ` · ID: ${reply.providerId}` : ""}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-200">
                            {reply.bodyText}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="font-mono">Reference ID: {item.id}</span>
                  {item.readAt && (
                    <span>
                      Reviewed {formatTime(item.readAt)}
                      {item.readBy ? ` by ${item.readBy}` : ""}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
