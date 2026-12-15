"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminReferenceImages } from "@/components/EstimateReferences";
import { referencesFromPayload } from "@/lib/reference-images";
import type { WebsiteSubmissionItem } from "@/lib/erp";
import type { PublicMailChannel } from "@/lib/mail-channels";
import {
  CATEGORY_LABELS,
  SUBMISSION_CATEGORIES,
  type SubmissionCategory,
} from "@/lib/inbox-classifier";
import { EmailComposerModal, type ComposerMode } from "./EmailComposerModal";
import {
  CATEGORY_BADGE,
  FORM_BADGE,
  PRIORITY_BADGE,
  THREAT_VERDICT_BADGE,
  buildChannelsList,
  buildConversationMessages,
  computeInboxFolderCounts,
  formatFileSize,
  formatRelativeTime,
  formatTime,
  getThreadLastActivityAt,
  hasInboundMessages,
  hasOutboundMessages,
  matchesInboxFolder,
  resolveChannelForItem,
  type InboxFolder,
} from "./inbox-helpers";
import "./inbox-workspace.css";

type CategoryFilter = "all" | SubmissionCategory;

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
  const [folder, setFolder] = useState<InboxFolder>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(focusId || null);
  const [mobileView, setMobileView] = useState<"list" | "detail">(focusId ? "detail" : "list");
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());

  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null,
  );
  const [composerState, setComposerState] = useState<{
    mode: ComposerMode;
    submission?: WebsiteSubmissionItem;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const channels = useMemo(
    () => buildChannelsList(mailChannels, submissions),
    [mailChannels, submissions],
  );

  // Respect focusId passed from notification bell
  useEffect(() => {
    if (!focusId) return;
    setSelectedId(focusId);
    setMobileView("detail");
    const focused = submissions.find((s) => s.id === focusId);
    if (focused && brandFilter !== "all") {
      const ch = resolveChannelForItem(focused, channels);
      if (ch.id !== brandFilter) setBrandFilter(ch.id);
    }
  }, [focusId, brandFilter, submissions, channels]);

  const brandScoped = useMemo(
    () =>
      brandFilter === "all"
        ? submissions
        : submissions.filter((s) => resolveChannelForItem(s, channels).id === brandFilter),
    [submissions, brandFilter, channels],
  );

  const folderCounts = useMemo(
    () => computeInboxFolderCounts(brandScoped),
    [brandScoped],
  );

  const categoryCounts = useMemo(() => {
    const base = brandScoped.filter((s) =>
      matchesInboxFolder(s, folder === "archived" ? "archived" : folder === "sent" ? "sent" : "all"),
    );
    const map: Record<CategoryFilter, number> = {
      all: base.length,
      client_lead: 0,
      vendor_subcontractor: 0,
      investor_partner: 0,
      outreach_spam: 0,
      internal_test: 0,
    };
    for (const s of base) {
      const cat = s.classification?.category;
      if (cat && cat in map) map[cat] += 1;
    }
    return map;
  }, [brandScoped, folder]);

  const visibleSubmissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brandScoped.filter((item) => {
      if (!matchesInboxFolder(item, folder)) return false;

      if (categoryFilter !== "all" && item.classification?.category !== categoryFilter) {
        return false;
      }

      if (!q) return true;
      return (
        item.senderName.toLowerCase().includes(q) ||
        item.senderEmail.toLowerCase().includes(q) ||
        item.recipientMailbox.toLowerCase().includes(q) ||
        item.companyOrType.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (item.cc || "").toLowerCase().includes(q) ||
        (item.attachments || []).some((a) => a.filename.toLowerCase().includes(q)) ||
        (item.replies || []).some(
          (r) =>
            r.bodyText.toLowerCase().includes(q) ||
            r.fromEmail.toLowerCase().includes(q) ||
            (r.fromName || "").toLowerCase().includes(q) ||
            r.subject.toLowerCase().includes(q) ||
            (r.attachments || []).some((a) => a.filename.toLowerCase().includes(q)),
        )
      );
    });
  }, [brandScoped, folder, categoryFilter, search]);

  const selectedItem = useMemo(
    () =>
      visibleSubmissions.find((s) => s.id === selectedId) ||
      submissions.find((s) => s.id === selectedId) ||
      visibleSubmissions[0] ||
      null,
    [visibleSubmissions, submissions, selectedId],
  );

  const callMutation = useCallback(
    async (payload: Record<string, unknown>, idForBusy?: string): Promise<boolean> => {
      if (idForBusy) setBusyId(idForBusy);
      else setBulkBusy(true);
      setBannerMessage(null);
      try {
        const res = await fetch("/api/admin/submissions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setBannerMessage({
            kind: "err",
            text: data.error || "Unable to update mailbox status.",
          });
          return false;
        }
        if (Array.isArray(data.websiteSubmissions)) {
          onUpdated(
            data.websiteSubmissions,
            Array.isArray(data.mailChannels) ? data.mailChannels : undefined,
          );
        }
        return true;
      } catch {
        setBannerMessage({ kind: "err", text: "Network error while updating mailbox." });
        return false;
      } finally {
        setBusyId(null);
        setBulkBusy(false);
      }
    },
    [onUpdated],
  );

  const handleOpenThread = useCallback(
    (item: WebsiteSubmissionItem) => {
      setSelectedId(item.id);
      setMobileView("detail");
      if (item.status === "unread") {
        void callMutation({ action: "mark_read", id: item.id }, item.id);
      }
    },
    [callMutation],
  );

  // Keyboard shortcuts when composer modal is closed and focus is not inside an editable input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (composerState) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "c") {
        e.preventDefault();
        setComposerState({ mode: "compose" });
      } else if (e.key === "Escape" && mobileView === "detail") {
        setMobileView("list");
      } else if (e.key === "j" && visibleSubmissions.length > 0) {
        const idx = visibleSubmissions.findIndex((s) => s.id === selectedItem?.id);
        const next = visibleSubmissions[Math.min(visibleSubmissions.length - 1, idx + 1)];
        if (next) handleOpenThread(next);
      } else if (e.key === "k" && visibleSubmissions.length > 0) {
        const idx = visibleSubmissions.findIndex((s) => s.id === selectedItem?.id);
        const prev = visibleSubmissions[Math.max(0, idx - 1)];
        if (prev) handleOpenThread(prev);
      } else if (e.key === "r" && selectedItem) {
        e.preventDefault();
        setComposerState({ mode: "reply", submission: selectedItem });
      } else if (e.key === "s" && selectedItem) {
        e.preventDefault();
        void callMutation(
          { action: "toggle_star", id: selectedItem.id, starred: !selectedItem.isStarred },
          selectedItem.id,
        );
      } else if (e.key === "e" && selectedItem) {
        e.preventDefault();
        void callMutation(
          {
            action: selectedItem.status === "archived" ? "restore" : "archive",
            id: selectedItem.id,
          },
          selectedItem.id,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [composerState, mobileView, visibleSubmissions, selectedItem, handleOpenThread, callMutation]);

  function toggleChecked(id: string) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk(op: "mark_read" | "mark_unread" | "archive" | "restore" | "star" | "unstar") {
    const ids = [...checkedIds];
    if (ids.length === 0) return;
    const ok = await callMutation({ action: "bulk_action", ids, bulkAction: op });
    if (ok) {
      setCheckedIds(new Set());
      setBannerMessage({
        kind: "ok",
        text: `Updated ${ids.length} message${ids.length === 1 ? "" : "s"}.`,
      });
    }
  }

  const totalActiveCount = submissions.filter((s) => s.status !== "archived").length;
  const totalUnreadCount = submissions.filter((s) => s.status === "unread").length;

  return (
    <section
      data-testid="admin-website-inbox"
      className="inbox-workspace space-y-3 text-slate-100"
    >
      {/* Top Multi-Brand Header & Compose CTA */}
      <div className="inbox-header-banner rounded-2xl border border-[#eab869]/35 bg-gradient-to-r from-[#0d1f3a] via-[#12294d] to-[#0a182e] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inbox-landscape-hide mb-1.5 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#eab869]/45 bg-[#eab869]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#eab869]">
                Multi-Brand Mail Workspace
              </span>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                🔒 AES-256-GCM · Zero-Execution · Brand Lock
              </span>
            </div>
            <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
              TAYCO &amp; TaySupply Executive Mail
            </h2>
            <p className="inbox-landscape-hide mt-0.5 text-xs text-slate-300">
              Send, reply, forward &amp; triage across all verified <span className="text-amber-200">tayco.llc</span> and{" "}
              <span className="text-cyan-200">taysupply.com</span> mailboxes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="inbox-compose-btn"
              onClick={() => setComposerState({ mode: "compose" })}
              className="min-h-[44px] rounded-xl bg-[#eab869] px-4 text-xs font-extrabold text-[#070e1a] shadow hover:bg-amber-200 cursor-pointer"
            >
              ✉ New Email
            </button>
            {folderCounts.unread > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() =>
                  void callMutation({
                    action: "mark_all_read",
                    ...(brandFilter !== "all" ? { brandId: brandFilter } : {}),
                  })
                }
                className="min-h-[44px] rounded-xl border border-slate-500/80 bg-[#0b1b33] px-3 text-xs font-bold text-slate-200 hover:border-amber-300 cursor-pointer"
              >
                Mark Read ({folderCounts.unread})
              </button>
            )}
            {folderCounts.spamCount > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={async () => {
                  const ok = await callMutation({
                    action: "archive_spam",
                    ...(brandFilter !== "all" ? { brandId: brandFilter } : {}),
                  });
                  if (ok) {
                    setBannerMessage({
                      kind: "ok",
                      text: "Archived outreach & test noise cleanly.",
                    });
                  }
                }}
                className="min-h-[44px] rounded-xl border border-rose-400/50 bg-rose-950/35 px-3 text-xs font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
              >
                Clean Noise ({folderCounts.spamCount})
              </button>
            )}
          </div>
        </div>

        {/* Brand Tabs + Search Bar */}
        <div className="mt-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="inbox-scroll-pills" role="tablist" aria-label="Brand mailbox filter">
            <button
              type="button"
              role="tab"
              aria-selected={brandFilter === "all"}
              data-testid="brand-tab-all"
              onClick={() => {
                setBrandFilter("all");
                setCheckedIds(new Set());
              }}
              className={
                "min-h-[38px] shrink-0 rounded-xl border px-3 text-xs font-bold transition-colors cursor-pointer " +
                (brandFilter === "all"
                  ? "border-[#eab869] bg-[#eab869]/20 text-amber-100"
                  : "border-slate-700 bg-[#081528]/80 text-slate-300 hover:border-slate-500")
              }
            >
              All Brands · {totalActiveCount}
              {totalUnreadCount > 0 ? ` (${totalUnreadCount} unread)` : ""}
            </button>
            {channels.map((ch) => {
              const chActive = submissions.filter(
                (s) => s.status !== "archived" && resolveChannelForItem(s, channels).id === ch.id,
              ).length;
              const chUnread = submissions.filter(
                (s) => s.status === "unread" && resolveChannelForItem(s, channels).id === ch.id,
              ).length;
              const selected = brandFilter === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`brand-tab-${ch.id}`}
                  onClick={() => {
                    setBrandFilter(ch.id);
                    setCheckedIds(new Set());
                  }}
                  className={
                    "min-h-[38px] shrink-0 rounded-xl border px-3 text-xs font-bold transition-colors cursor-pointer " +
                    (selected
                      ? ch.theme.pillActiveClass
                      : "border-slate-700 bg-[#081528]/80 text-slate-300 hover:border-slate-500")
                  }
                >
                  {ch.shortLabel} ({ch.domain}) · {chActive}
                  {chUnread > 0 ? ` · ${chUnread} new` : ""}
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <input
              ref={searchInputRef}
              data-testid="inbox-search-input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sender, mailbox, subject, file... (/)"
              className="min-h-[40px] w-full rounded-xl border border-slate-600/80 bg-[#071326] px-3 text-xs text-white placeholder-slate-400 outline-none focus:border-[#eab869]"
            />
          </div>
        </div>

        {/* Folder & Category Scrollable Filter Strips */}
        <div className="mt-2.5 space-y-2 border-t border-slate-700/60 pt-2.5">
          <div className="inbox-scroll-pills" aria-label="Mail folders">
            {(
              [
                { id: "all", label: `Inbox (${folderCounts.all})` },
                { id: "unread", label: `Unread (${folderCounts.unread})` },
                { id: "starred", label: `★ Starred (${folderCounts.starred})` },
                { id: "sent", label: `Sent & Replied (${folderCounts.sent})` },
                { id: "threats", label: `🛡 Threats (${folderCounts.threats})` },
                { id: "archived", label: `Archived (${folderCounts.archived})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`folder-tab-${f.id}`}
                onClick={() => setFolder(f.id)}
                className={
                  "min-h-[34px] shrink-0 rounded-lg border px-2.5 text-[11px] font-bold transition-colors cursor-pointer " +
                  (folder === f.id
                    ? "border-white/70 bg-white/15 text-white"
                    : "border-slate-700/80 bg-[#081528]/60 text-slate-300 hover:border-slate-500")
                }
              >
                {f.label}
              </button>
            ))}

            <span className="mx-1 h-4 w-px shrink-0 bg-slate-700" aria-hidden="true" />

            {(["all", ...SUBMISSION_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={
                  "min-h-[34px] shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer " +
                  (categoryFilter === cat
                    ? "border-[#eab869]/80 bg-[#eab869]/15 text-amber-100"
                    : "border-slate-700/60 bg-transparent text-slate-400 hover:text-slate-200")
                }
              >
                {cat === "all" ? `All Types (${categoryCounts.all})` : `${CATEGORY_LABELS[cat]} (${categoryCounts[cat]})`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {bannerMessage && (
        <div
          role="status"
          className={
            "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold " +
            (bannerMessage.kind === "err"
              ? "border-red-400/60 bg-red-950/50 text-red-100"
              : "border-emerald-400/50 bg-emerald-950/40 text-emerald-100")
          }
        >
          <span>{bannerMessage.text}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="font-bold opacity-80 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Bulk Action Toolbar */}
      {checkedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#eab869]/50 bg-[#0d2240] px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-200">
            <span>{checkedIds.size} selected</span>
            <button
              type="button"
              onClick={() => setCheckedIds(new Set(visibleSubmissions.map((s) => s.id)))}
              className="underline hover:text-white cursor-pointer"
            >
              Select all ({visibleSubmissions.length})
            </button>
            <button
              type="button"
              onClick={() => setCheckedIds(new Set())}
              className="text-slate-300 underline hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void runBulk("mark_read")}
              className="rounded-lg border border-slate-600 px-2.5 py-1 font-semibold hover:border-amber-300 cursor-pointer"
            >
              Mark Read
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void runBulk("mark_unread")}
              className="rounded-lg border border-slate-600 px-2.5 py-1 font-semibold hover:border-amber-300 cursor-pointer"
            >
              Unread
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void runBulk("star")}
              className="rounded-lg border border-slate-600 px-2.5 py-1 font-semibold hover:border-amber-300 cursor-pointer"
            >
              ★ Star
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void runBulk(folder === "archived" ? "restore" : "archive")}
              className="rounded-lg border border-slate-600 px-2.5 py-1 font-semibold hover:border-amber-300 cursor-pointer"
            >
              {folder === "archived" ? "Restore" : "Archive"}
            </button>
          </div>
        </div>
      )}

      {/* Responsive Master-Detail Workspace */}
      {visibleSubmissions.length === 0 ? (
        <div className="rounded-2xl border border-slate-700/70 bg-[#09182e]/80 p-8 text-center">
          <p className="text-sm font-bold text-white">No messages match this view</p>
          <p className="mt-1 text-xs text-slate-400">
            Switch folders, clear your search filter, or compose a new email using any TAYCO or TaySupply mailbox.
          </p>
          <button
            type="button"
            onClick={() => setComposerState({ mode: "compose" })}
            className="mt-4 min-h-[42px] rounded-xl bg-[#eab869] px-4 text-xs font-extrabold text-[#070e1a] hover:bg-amber-200 cursor-pointer"
          >
            ✉ Compose Email
          </button>
        </div>
      ) : (
        <div className="inbox-split-pane">
          {/* MASTER PANE (Visible on desktop/tablet landscape always; visible on phone/tablet portrait only in list mode) */}
          <div
            data-testid="inbox-master-list"
            className={
              "inbox-master-column inbox-pane-scroll space-y-2 rounded-2xl border border-slate-700/70 bg-[#081528]/90 p-2.5 " +
              (mobileView === "detail" ? "hidden lg:block" : "block")
            }
          >
            {visibleSubmissions.map((item) => {
              const ch = resolveChannelForItem(item, channels);
              const isSelected = selectedItem?.id === item.id;
              const isUnread = item.status === "unread";
              const verdict = item.threatAssessment?.verdict || "clean";
              const threadMessages = buildConversationMessages(item);
              const lastMsg = threadMessages[threadMessages.length - 1];
              const lastActivity = getThreadLastActivityAt(item);
              const isTwoWay = hasInboundMessages(item) && hasOutboundMessages(item);
              const attCount = threadMessages.reduce(
                (sum, m) => sum + (m.attachments?.length || 0),
                0,
              );
              return (
                <div
                  key={item.id}
                  data-testid={`thread-row-${item.id}`}
                  className={
                    "group flex items-start gap-2 rounded-xl border border-l-4 p-2.5 transition-colors " +
                    ch.theme.cardBorderClass +
                    " " +
                    (isSelected
                      ? "bg-[#122b4f] ring-1 ring-[#eab869]/60"
                      : isUnread
                        ? "bg-[#0d213d] hover:bg-[#11294b]"
                        : "bg-[#09182c]/80 hover:bg-[#0e213c]")
                  }
                >
                  <div className="flex flex-col items-center gap-2 pt-0.5">
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.senderName}`}
                      checked={checkedIds.has(item.id)}
                      onChange={() => toggleChecked(item.id)}
                      className="h-4 w-4 accent-[#eab869] cursor-pointer"
                    />
                    <button
                      type="button"
                      aria-label={item.isStarred ? "Unstar message" : "Star message"}
                      onClick={(e) => {
                        e.stopPropagation();
                        void callMutation(
                          { action: "toggle_star", id: item.id, starred: !item.isStarred },
                          item.id,
                        );
                      }}
                      className={
                        "text-sm leading-none cursor-pointer " +
                        (item.isStarred ? "text-amber-300" : "text-slate-500 hover:text-amber-200")
                      }
                    >
                      {item.isStarred ? "★" : "☆"}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenThread(item)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isUnread && (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full bg-amber-300"
                            title="Unread"
                          />
                        )}
                        <span
                          className={
                            "truncate text-xs " +
                            (isUnread ? "font-extrabold text-white" : "font-semibold text-slate-200")
                          }
                        >
                          {item.direction === "outbound" ? `To: ${item.senderName}` : item.senderName}
                        </span>
                        {threadMessages.length > 1 && (
                          <span
                            data-testid={`thread-count-${item.id}`}
                            className="shrink-0 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-1.5 py-0.2 font-mono text-[10px] font-bold text-emerald-200"
                          >
                            {threadMessages.length}
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {formatRelativeTime(lastActivity)}
                      </span>
                    </div>

                    <p className="mt-0.5 truncate text-xs font-bold text-slate-100">
                      {item.companyOrType || item.summary || "(No subject)"}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-400">
                      {lastMsg ? lastMsg.bodyText : item.summary}
                    </p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={
                          "rounded-full border px-1.5 py-0.5 font-extrabold uppercase " +
                          ch.theme.badgeClass
                        }
                      >
                        {ch.shortLabel}
                      </span>
                      <span
                        className={
                          "rounded border px-1.5 py-0.5 font-mono " +
                          (isTwoWay
                            ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                            : "border-slate-700 bg-slate-800/80 text-slate-300")
                        }
                      >
                        {isTwoWay ? "IN ↔ OUT" : item.direction === "outbound" ? "OUT" : "IN"}
                      </span>
                      {attCount > 0 && (
                        <span className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">
                          📎 {attCount}
                        </span>
                      )}
                      {verdict !== "clean" && (
                        <span
                          className={
                            "rounded border px-1.5 py-0.5 font-bold " +
                            THREAT_VERDICT_BADGE[verdict].cls
                          }
                        >
                          {verdict === "quarantined" ? "🛡 Quarantined" : "⚠ Suspicious"}
                        </span>
                      )}
                      {threadMessages.length > 1 && (
                        <span className="font-mono text-emerald-300">
                          ↩ {threadMessages.length - 1}
                        </span>
                      )}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>

          {/* DETAIL READING PANE */}
          <div
            data-testid="inbox-detail-pane"
            className={
              "inbox-detail-column inbox-pane-scroll rounded-2xl border border-slate-700/70 bg-[#081528]/95 " +
              (mobileView === "list" ? "hidden lg:block" : "block")
            }
          >
            {!selectedItem ? (
              <div className="flex h-full min-h-[300px] items-center justify-center p-6 text-xs text-slate-400">
                Select a conversation to read or compose a new email.
              </div>
            ) : (
              (() => {
                const item = selectedItem;
                const ch = resolveChannelForItem(item, channels);
                const formBadge = FORM_BADGE[item.formKind] || FORM_BADGE.contact;
                const cat = item.classification?.category || "client_lead";
                const catBadge = CATEGORY_BADGE[cat];
                const prioBadge = PRIORITY_BADGE[item.classification?.priority || "medium"];
                const verdict = item.threatAssessment?.verdict || "clean";
                const verdictBadge = THREAT_VERDICT_BADGE[verdict];
                const attachmentsList = item.attachments || [];
                const refs = referencesFromPayload(item.payload);
                const p = item.payload || {};

                return (
                  <article data-testid={`thread-detail-${item.id}`} className="flex flex-col">
                    {/* Sticky Action Bar inside Detail Pane */}
                    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 bg-[#081528]/95 px-4 py-3 backdrop-blur">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          data-testid="inbox-mobile-back-btn"
                          onClick={() => setMobileView("list")}
                          className="min-h-[38px] rounded-lg border border-slate-600 px-3 text-xs font-bold text-white hover:border-amber-300 lg:hidden cursor-pointer"
                        >
                          ← Inbox
                        </button>
                        <button
                          type="button"
                          data-testid="thread-reply-btn"
                          onClick={() => setComposerState({ mode: "reply", submission: item })}
                          className={
                            "min-h-[38px] rounded-lg px-3 text-xs font-extrabold cursor-pointer " +
                            ch.theme.primaryBtnClass
                          }
                        >
                          ↩ Reply
                        </button>
                        <button
                          type="button"
                          data-testid="thread-reply-all-btn"
                          onClick={() => setComposerState({ mode: "reply_all", submission: item })}
                          className="min-h-[38px] rounded-lg border border-slate-600 px-3 text-xs font-bold text-slate-200 hover:border-amber-300 cursor-pointer"
                        >
                          Reply All
                        </button>
                        <button
                          type="button"
                          data-testid="thread-forward-btn"
                          onClick={() => setComposerState({ mode: "forward", submission: item })}
                          className="min-h-[38px] rounded-lg border border-slate-600 px-3 text-xs font-bold text-slate-200 hover:border-amber-300 cursor-pointer"
                        >
                          ↪ Forward
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() =>
                            void callMutation(
                              { action: "toggle_star", id: item.id, starred: !item.isStarred },
                              item.id,
                            )
                          }
                          className="min-h-[36px] rounded-lg border border-slate-600 px-2.5 text-xs font-bold text-amber-200 hover:border-amber-300 cursor-pointer"
                        >
                          {item.isStarred ? "★ Starred" : "☆ Star"}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() =>
                            void callMutation(
                              {
                                action: item.status === "unread" ? "mark_read" : "mark_unread",
                                id: item.id,
                              },
                              item.id,
                            )
                          }
                          className="min-h-[36px] rounded-lg border border-slate-600 px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-300 cursor-pointer"
                        >
                          {item.status === "unread" ? "Mark Read" : "Mark Unread"}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() =>
                            void callMutation(
                              {
                                action: item.status === "archived" ? "restore" : "archive",
                                id: item.id,
                              },
                              item.id,
                            )
                          }
                          className="min-h-[36px] rounded-lg border border-slate-600 px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-300 cursor-pointer"
                        >
                          {item.status === "archived" ? "Restore" : "Archive"}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4 p-4 sm:p-5">
                      {/* Header Metadata */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span
                            className={
                              "rounded-full border px-2 py-0.5 font-extrabold uppercase " +
                              ch.theme.badgeClass
                            }
                          >
                            {ch.displayName} ({ch.domain})
                          </span>
                          <span className={"rounded-full border px-2 py-0.5 font-bold " + formBadge.cls}>
                            {formBadge.label}
                          </span>
                          <span className={"rounded-full border px-2 py-0.5 font-bold " + catBadge.cls}>
                            {catBadge.label}
                          </span>
                          <span className={"rounded-full border px-2 py-0.5 font-mono font-bold " + prioBadge.cls}>
                            {prioBadge.label}
                          </span>
                          <span className={"rounded-full border px-2 py-0.5 font-bold " + verdictBadge.cls}>
                            {verdictBadge.label}
                          </span>
                        </div>

                        <h3 className="text-base font-extrabold text-white sm:text-lg">
                          {item.companyOrType || "(No subject)"}
                        </h3>

                        <div className="rounded-xl border border-slate-700/80 bg-[#0b1b33] p-3 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-white">
                              {item.direction === "outbound"
                                ? `From: ${String(p.from || item.recipientMailbox || ch.fromEmail)}`
                                : `From: ${item.senderName} <${item.senderEmail}>`}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {formatTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="text-slate-300 break-all">
                            <span className="text-slate-400">To:</span>{" "}
                            {item.direction === "outbound"
                              ? String(p.to || item.senderEmail)
                              : item.recipientMailbox || ch.fromEmail}
                          </p>
                          {(item.cc || (typeof p.cc === "string" && p.cc)) && (
                            <p className="text-slate-300 break-all">
                              <span className="text-slate-400">Cc:</span>{" "}
                              {item.cc || String(p.cc)}
                            </p>
                          )}
                          {item.senderPhone && (
                            <p className="text-slate-300">
                              <span className="text-slate-400">Phone:</span> {item.senderPhone}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-700/60">
                            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              Category:
                              <select
                                value={item.categoryOverride || "auto"}
                                onChange={(e) =>
                                  void callMutation(
                                    { action: "reclassify", id: item.id, category: e.target.value },
                                    item.id,
                                  )
                                }
                                className="rounded border border-slate-600 bg-[#081528] px-2 py-1 text-[11px] text-white"
                              >
                                <option value="auto">
                                  Auto ({CATEGORY_LABELS[cat]})
                                </option>
                                {SUBMISSION_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {CATEGORY_LABELS[c]}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <span className="font-mono text-[10px] text-slate-400">
                              ID: {item.id}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Security Scanner Alert */}
                      {verdict !== "clean" && (
                        <div
                          data-testid={`threat-banner-${item.id}`}
                          className={
                            "rounded-xl border p-3.5 text-xs " +
                            (verdict === "quarantined"
                              ? "border-red-400/75 bg-red-950/45 text-red-100"
                              : "border-amber-400/60 bg-amber-950/35 text-amber-100")
                          }
                        >
                          <p className="font-extrabold">
                            🛡 Security Scan ({item.threatAssessment.riskScore}/100):{" "}
                            {item.threatAssessment.summary}
                          </p>
                          {item.threatAssessment.findings.length > 0 && (
                            <ul className="mt-1.5 list-disc pl-4 space-y-0.5 text-[11px]">
                              {item.threatAssessment.findings.map((f, idx) => (
                                <li key={`${f.code}-${idx}`}>
                                  <span className="font-bold">[{f.severity.toUpperCase()}]</span>{" "}
                                  {f.label}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      {/* Plain-text Safe Body */}
                      <div className="rounded-xl border border-slate-700/80 bg-[#09182e] p-4">
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-100">
                          {item.summary || "(Empty message body)"}
                        </p>
                      </div>

                      {/* Inbound Attachments with Zero-Execution Download Control */}
                      {attachmentsList.length > 0 && (
                        <div
                          data-testid={`attachments-panel-${item.id}`}
                          className="rounded-xl border border-slate-700/80 bg-[#0a1b34] p-3.5"
                        >
                          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            Attachments ({attachmentsList.length})
                          </p>
                          <div className="mt-2 space-y-2">
                            {attachmentsList.map((att, idx) => {
                              const canDownload =
                                Boolean(att.id) &&
                                att.downloadable !== false &&
                                !att.quarantined &&
                                !item.threatAssessment?.blockDownload &&
                                att.securityScan?.verdict !== "quarantined";
                              return (
                                <div
                                  key={`${att.filename}-${idx}`}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700 bg-[#071326] px-3 py-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-bold text-white">
                                      📎 {att.filename}
                                    </p>
                                    <p className="font-mono text-[10px] text-slate-400">
                                      {att.contentType || "application/octet-stream"} ·{" "}
                                      {formatFileSize(att.sizeBytes)}
                                      {att.sha256 ? ` · sha256:${att.sha256.slice(0, 12)}` : ""}
                                    </p>
                                  </div>
                                  {canDownload && att.id ? (
                                    <a
                                      href={`/api/admin/submissions/attachments/${encodeURIComponent(item.id)}/${encodeURIComponent(att.id)}`}
                                      download={att.filename}
                                      data-testid={`attachment-download-${att.id}`}
                                      className="inline-flex min-h-[36px] items-center rounded-lg border border-emerald-400/60 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                                    >
                                      ⬇ Download Clean File
                                    </a>
                                  ) : (
                                    <span
                                      data-testid="attachment-blocked-badge"
                                      className="inline-flex min-h-[32px] items-center rounded-lg border border-red-400/70 bg-red-600/20 px-2.5 text-[11px] font-bold text-red-100"
                                    >
                                      🔒{" "}
                                      {att.quarantined || item.threatAssessment?.blockDownload
                                        ? "Download Blocked (Quarantined)"
                                        : "Metadata Only"}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {refs.length > 0 && (
                        <AdminReferenceImages payload={item.payload} />
                      )}

                      {item.formKind === "vendor" && (
                        <div className="flex flex-wrap gap-3 rounded-xl border border-slate-700/70 bg-[#0a1b34] px-3.5 py-2.5 text-xs text-slate-300">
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
                            <strong>License #:</strong> {String(p.licenseNumber || "Not provided")}
                          </span>
                        </div>
                      )}

                      {/* Conversation Thread (Gmail/Outlook chronological chain: Sent & Received unified without duplicating root) */}
                      {(() => {
                        const threadMessages = buildConversationMessages(item);
                        const followUps = threadMessages.slice(1);
                        if (followUps.length === 0) return null;
                        return (
                          <div
                            data-testid={`reply-history-${item.id}`}
                            className="space-y-3 rounded-xl border border-emerald-400/35 bg-[#071829] p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                                Conversation Thread ({threadMessages.length} messages · {followUps.length}{" "}
                                {followUps.length === 1 ? "reply" : "replies"})
                              </p>
                              <span className="font-mono text-[10px] text-slate-400">
                                Chronological · Oldest → Latest
                              </span>
                            </div>
                            {followUps.map((msg, msgIdx) => {
                              const msgCh = channels.find((c) => c.id === msg.brandId) ?? ch;
                              const isInboundMsg = msg.direction === "inbound";
                              const msgQuarantined = msg.securityScan?.verdict === "quarantined";
                              const msgSuspicious = msg.securityScan?.verdict === "suspicious";
                              const msgAtts = msg.attachments || [];
                              return (
                                <div
                                  key={msg.id}
                                  data-testid={`thread-msg-${msg.id}`}
                                  className={
                                    "rounded-xl border p-3.5 text-xs " +
                                    (isInboundMsg
                                      ? "border-sky-400/40 border-l-4 border-l-sky-400 bg-[#0a2038]/90"
                                      : "border-emerald-400/35 border-l-4 border-l-emerald-400 bg-[#0b1f38]/85")
                                  }
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/60 pb-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={
                                          "rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase " +
                                          (isInboundMsg
                                            ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                                            : "border-emerald-400/60 bg-emerald-500/20 text-emerald-200")
                                        }
                                      >
                                        {isInboundMsg ? "↙ Received" : "↗ Sent"}
                                      </span>
                                      <span
                                        className={
                                          "rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase " +
                                          msgCh.theme.badgeClass
                                        }
                                      >
                                        {msgCh.shortLabel}
                                      </span>
                                      <span className="font-bold text-white">
                                        #{msgIdx + 2} · {msg.subject}
                                      </span>
                                    </div>
                                    <span className="font-mono text-[10px] text-slate-400">
                                      {formatTime(msg.timestamp)}
                                      {!isInboundMsg && msg.sentBy ? ` · by ${msg.sentBy}` : ""}
                                    </span>
                                  </div>
                                  <p className="mt-1.5 text-[11px] text-slate-300 break-all">
                                    From:{" "}
                                    <span className="font-semibold text-white">
                                      {msg.fromName && msg.fromName !== msg.fromEmail
                                        ? `"${msg.fromName}" `
                                        : ""}
                                      &lt;{msg.fromEmail}&gt;
                                    </span>{" "}
                                    → To: {msg.toEmail}
                                    {msg.cc ? ` · Cc: ${msg.cc}` : ""}
                                    {msg.bcc ? ` · Bcc: ${msg.bcc}` : ""}
                                  </p>
                                  {(msgQuarantined || msgSuspicious) && msg.securityScan && (
                                    <div
                                      className={
                                        "mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold " +
                                        (msgQuarantined
                                          ? "border-red-400/70 bg-red-950/45 text-red-100"
                                          : "border-amber-400/60 bg-amber-950/35 text-amber-100")
                                      }
                                    >
                                      🛡 Security Scan ({msg.securityScan.riskScore}/100):{" "}
                                      {msg.securityScan.summary}
                                    </div>
                                  )}
                                  {msgAtts.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                      {msgAtts.map((att, aIdx) => {
                                        const canDownloadMsgAtt =
                                          Boolean(att.id) &&
                                          att.downloadable !== false &&
                                          !att.quarantined &&
                                          !msgQuarantined &&
                                          att.securityScan?.verdict !== "quarantined";
                                        return canDownloadMsgAtt && att.id ? (
                                          <a
                                            key={`${msg.id}-att-${aIdx}`}
                                            href={`/api/admin/submissions/attachments/${encodeURIComponent(item.id)}/${encodeURIComponent(att.id)}`}
                                            download={att.filename}
                                            className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/15 px-2 py-1 font-mono text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                                          >
                                            ⬇ {att.filename} ({formatFileSize(att.sizeBytes)})
                                          </a>
                                        ) : (
                                          <span
                                            key={`${msg.id}-att-${aIdx}`}
                                            className="rounded border border-slate-600 bg-[#071326] px-2 py-0.5 font-mono text-[10px] text-slate-200"
                                          >
                                            {att.quarantined || msgQuarantined ? "🔒" : "📎"}{" "}
                                            {att.filename} ({formatFileSize(att.sizeBytes)})
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}
                                  <p className="mt-2.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-100">
                                    {msg.bodyText}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </article>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Email Compose / Reply / Reply All / Forward Modal */}
      {composerState && (
        <EmailComposerModal
          mode={composerState.mode}
          channels={channels}
          initialChannelId={brandFilter !== "all" ? brandFilter : undefined}
          submission={composerState.submission}
          onClose={() => setComposerState(null)}
          onSent={(nextSubmissions, nextChannels, createdItemId, toastMessage) => {
            onUpdated(nextSubmissions, nextChannels);
            setComposerState(null);
            if (createdItemId) {
              setSelectedId(createdItemId);
              setMobileView("detail");
            }
            setBannerMessage({ kind: "ok", text: toastMessage });
          }}
        />
      )}
    </section>
  );
}
