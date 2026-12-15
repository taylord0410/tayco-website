"use client";

import { useEffect, useRef, useState } from "react";
import { referencesFromPayload } from "@/lib/reference-images";
import type { WebsiteSubmissionItem } from "@/lib/erp";
import type { PublicMailChannel } from "@/lib/mail-channels";
import type { ThreatAssessment, ThreatVerdict } from "@/lib/threat-scanner";
import {
  CATEGORY_BADGE,
  FORM_BADGE,
  PRIORITY_BADGE,
  THREAT_VERDICT_BADGE,
  buildChannelsList,
  formatTime,
  resolveChannelForItem,
} from "./inbox-helpers";

export { AdminSubmissionsInbox } from "./AdminSubmissionsInbox";

function getItemThreat(item: WebsiteSubmissionItem): ThreatAssessment | null {
  return item.threatAssessment ?? item.classification?.threatAssessment ?? null;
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
      if (e.target instanceof Node && !containerRef.current?.contains(e.target)) {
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
    id?: string,
  ) {
    setBusyId(id || action);
    try {
      const res = await fetch("/api/admin/submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          id,
          ...(action === "mark_all_read" && bellBrandFilter !== "all"
            ? { brandId: bellBrandFilter }
            : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.websiteSubmissions)) {
        onUpdated(
          data.websiteSubmissions,
          Array.isArray(data.mailChannels) ? data.mailChannels : undefined,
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
          <span className="block text-[11px] font-bold text-white">Form Messages</span>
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
          className="absolute left-0 z-50 mt-2.5 w-[min(92vw,420px)] max-w-[calc(100vw-24px)] rounded-2xl border border-[#eab869]/45 bg-[#081528] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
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
                  (s) => s.status === "unread" && resolveChannelForItem(s, channels).id === ch.id,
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
                <code className="text-amber-200">/vendor-application</code> and inbound brand
                emails appear here immediately.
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
                const threatBadge = THREAT_VERDICT_BADGE[threatVerdict];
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
                              threatBadge.cls
                            }
                          >
                            🛡 {threatBadge.label}
                          </span>
                        )}
                        {cat && (
                          <span
                            className={
                              "rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider " +
                              cat.cls
                            }
                          >
                            {cat.label}
                          </span>
                        )}
                        {pri && item.classification?.priority === "high" && (
                          <span
                            className={
                              "rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-black uppercase " +
                              pri.cls
                            }
                          >
                            {pri.label}
                          </span>
                        )}
                        <span
                          className={
                            "rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider " +
                            meta.cls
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
                    <p className="mt-0.5 text-[11px] text-slate-300 break-all">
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
            <span className="text-[10px] text-slate-400">Admin-only encrypted store</span>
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
