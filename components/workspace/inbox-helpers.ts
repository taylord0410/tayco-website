import type { WebsiteSubmissionItem, WebsiteSubmissionReply } from "@/lib/erp";
import type { PublicMailChannel, SenderProfile } from "@/lib/mail-channels";
import type { SubmissionCategory, SubmissionPriority } from "@/lib/inbox-classifier";
import type { CompactThreatScan, ThreatVerdict } from "@/lib/threat-scanner";
import type { StoredEmailAttachmentMeta } from "@/lib/mail-attachments";

export type InboxFolder =
  | "all"
  | "unread"
  | "starred"
  | "sent"
  | "threats"
  | "archived";

export interface EmailTemplateItem {
  id: string;
  label: string;
  subject: string;
  body: string;
}

export const CLIENT_MAX_ATTACHMENTS = 5;
export const CLIENT_MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const CLIENT_MAX_TOTAL_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export const CLIENT_ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "txt",
  "csv",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "rtf",
  "zip",
  "dwg",
  "dxf",
]);

export const CLIENT_BLOCKED_EXTENSIONS = new Set([
  "exe",
  "bat",
  "cmd",
  "ps1",
  "vbs",
  "vbe",
  "js",
  "jse",
  "mjs",
  "cjs",
  "scr",
  "hta",
  "lnk",
  "msi",
  "msp",
  "dll",
  "jar",
  "com",
  "pif",
  "reg",
  "sh",
  "bash",
  "zsh",
  "docm",
  "xlsm",
  "pptm",
  "dotm",
  "xltm",
  "svg",
  "svgz",
  "html",
  "htm",
  "xhtml",
  "xml",
  "php",
  "py",
  "rb",
  "pl",
  "apk",
  "dmg",
  "iso",
  "img",
  "cab",
]);

const CLIENT_DANGEROUS_DOUBLE_EXT_RE =
  /(?:^|\.)(?:exe|bat|cmd|ps1|vbs|vbe|js|jse|mjs|cjs|scr|hta|lnk|msi|dll|jar|com|pif|reg|sh|docm|xlsm|pptm|html|htm|svg)\.[a-z0-9]{1,8}$/i;

export const FALLBACK_PUBLIC_CHANNELS: PublicMailChannel[] = [
  {
    id: "tayco",
    displayName: "TAYCO LLC",
    shortLabel: "TAYCO",
    domain: "tayco.llc",
    fromEmail: "info@tayco.llc",
    defaultFromName: "TAYCO LLC",
    replyToEmail: "info@tayco.llc",
    allowedDomains: ["tayco.llc", "taycollc.com", "tayroofing.org", "taycoturnkey.com"],
    allowedAddresses: [
      "info@tayco.llc",
      "vendors@tayco.llc",
      "estimating@tayco.llc",
      "general@tayco.llc",
      "sales@tayco.llc",
      "support@tayco.llc",
      "randolf@tayco.llc",
      "postmaster@tayco.llc",
    ],
    senderProfiles: [
      { email: "info@tayco.llc", defaultDisplayName: "TAYCO LLC", roleLabel: "General Desk" },
      { email: "estimating@tayco.llc", defaultDisplayName: "TAYCO Estimating", roleLabel: "Estimating & Bids" },
      { email: "vendors@tayco.llc", defaultDisplayName: "TAYCO Vendor Compliance", roleLabel: "Subcontractors & Vendors" },
      { email: "sales@tayco.llc", defaultDisplayName: "TAYCO Commercial Desk", roleLabel: "Commercial Inquiries" },
      { email: "support@tayco.llc", defaultDisplayName: "TAYCO Operations Support", roleLabel: "Project Support" },
      { email: "general@tayco.llc", defaultDisplayName: "TAYCO General Coordination", roleLabel: "General Mail" },
      { email: "randolf@tayco.llc", defaultDisplayName: "Randolf Joan — TAYCO LLC", roleLabel: "Executive / Director" },
      { email: "postmaster@tayco.llc", defaultDisplayName: "TAYCO Mail Postmaster", roleLabel: "System Postmaster" },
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
    defaultFromName: "TaySupply",
    replyToEmail: "info@taysupply.com",
    allowedDomains: ["taysupply.com"],
    allowedAddresses: [
      "info@taysupply.com",
      "orders@taysupply.com",
      "quotes@taysupply.com",
      "sales@taysupply.com",
      "support@taysupply.com",
      "vendors@taysupply.com",
      "estimating@taysupply.com",
      "billing@taysupply.com",
      "shipping@taysupply.com",
      "general@taysupply.com",
      "randolf@taysupply.com",
      "postmaster@taysupply.com",
      "noreply@taysupply.com",
    ],
    senderProfiles: [
      { email: "info@taysupply.com", defaultDisplayName: "TaySupply", roleLabel: "General Desk" },
      { email: "orders@taysupply.com", defaultDisplayName: "TaySupply Orders", roleLabel: "Order Fulfillment" },
      { email: "quotes@taysupply.com", defaultDisplayName: "TaySupply Quotes", roleLabel: "Wholesale Pricing" },
      { email: "sales@taysupply.com", defaultDisplayName: "TaySupply Sales", roleLabel: "Wholesale Sales" },
      { email: "support@taysupply.com", defaultDisplayName: "TaySupply Support", roleLabel: "Customer Support" },
      { email: "vendors@taysupply.com", defaultDisplayName: "TaySupply Vendor Relations", roleLabel: "Manufacturer & Vendors" },
      { email: "estimating@taysupply.com", defaultDisplayName: "TaySupply Estimating", roleLabel: "Material Takeoffs" },
      { email: "billing@taysupply.com", defaultDisplayName: "TaySupply Billing", roleLabel: "Invoices & AR/AP" },
      { email: "shipping@taysupply.com", defaultDisplayName: "TaySupply Logistics", roleLabel: "Freight & Delivery" },
      { email: "general@taysupply.com", defaultDisplayName: "TaySupply General Desk", roleLabel: "General Inbox" },
      { email: "randolf@taysupply.com", defaultDisplayName: "Randolf Joan — TaySupply", roleLabel: "Executive / Director" },
      { email: "postmaster@taysupply.com", defaultDisplayName: "TaySupply Postmaster", roleLabel: "System Postmaster" },
      { email: "noreply@taysupply.com", defaultDisplayName: "TaySupply Notifications", roleLabel: "Automated / Verification" },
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

export const BRAND_TEMPLATES: Record<string, EmailTemplateItem[]> = {
  tayco: [
    {
      id: "tayco-scoping",
      label: "Site Walkthrough",
      subject: "Commercial Scope & Site Walkthrough Scheduling — TAYCO LLC",
      body:
        "Hello,\n\nThank you for connecting with TAYCO LLC. Our commercial engineering & roofing team has reviewed your project details.\n\nCould you share your preferred windows this week for a brief scoping call and on-site roof/envelope inspection?\n\nBest regards,\nTAYCO LLC",
    },
    {
      id: "tayco-vendor",
      label: "Vendor Compliance",
      subject: "Subcontractor Onboarding Documents Requested — TAYCO LLC",
      body:
        "Hello,\n\nThank you for your interest in partnering with TAYCO LLC.\n\nTo complete vendor compliance onboarding, please reply with:\n1. Current Certificate of Insurance (COI)\n2. Completed W-9\n3. Applicable state trade licenses & crew coverage areas\n\nBest regards,\nTAYCO Vendor Compliance",
    },
  ],
  taysupply: [
    {
      id: "ts-quote",
      label: "Wholesale Quote",
      subject: "Material Quote & Lead Time — TaySupply",
      body:
        "Hello,\n\nThank you for contacting TaySupply.\n\nPlease find our material quote and current warehouse availability details. Let us know your target jobsite delivery ZIP code and preferred receiving window so we can lock freight staging.\n\nBest regards,\nTaySupply Wholesale Desk",
    },
    {
      id: "ts-order",
      label: "Order / Dispatch",
      subject: "Order Confirmation & Freight Dispatch Update — TaySupply",
      body:
        "Hello,\n\nYour commercial supply order has been logged with TaySupply Order Fulfillment.\n\nAttached are the line-item details. Reach out directly if you need liftgate delivery or site contact coordination.\n\nBest regards,\nTaySupply Orders",
    },
  ],
};

function defaultProfileFromEmail(email: string, brandName: string): SenderProfile {
  const local = (email.split("@")[0] || "desk").toLowerCase();
  const title = local.charAt(0).toUpperCase() + local.slice(1);
  return {
    email,
    defaultDisplayName: local === "randolf" ? `Randolf Joan — ${brandName}` : `${brandName} ${title}`,
    roleLabel: `${title} Desk`,
  };
}

export function buildChannelsList(
  provided: PublicMailChannel[] | undefined,
  submissions: WebsiteSubmissionItem[],
): PublicMailChannel[] {
  const base = provided && provided.length > 0 ? provided : FALLBACK_PUBLIC_CHANNELS;
  const map = new Map<string, PublicMailChannel>();
  for (const ch of base) {
    const profiles =
      Array.isArray(ch.senderProfiles) && ch.senderProfiles.length > 0
        ? ch.senderProfiles
        : ch.allowedAddresses.map((addr) => defaultProfileFromEmail(addr, ch.displayName));
    map.set(ch.id, {
      ...ch,
      defaultFromName: ch.defaultFromName || ch.displayName,
      senderProfiles: profiles,
    });
  }
  for (const item of submissions) {
    const brandId = (item.brandId || "tayco").trim().toLowerCase() || "tayco";
    if (!map.has(brandId)) {
      const mailbox = (item.recipientMailbox || item.location || "").trim().toLowerCase();
      const domainMatch = mailbox.match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
      const domain = domainMatch?.[1] || `${brandId}.com`;
      const fromEmail = `info@${domain}`;
      map.set(brandId, {
        id: brandId,
        displayName: brandId.toUpperCase(),
        shortLabel: brandId.toUpperCase(),
        domain,
        fromEmail,
        defaultFromName: brandId.toUpperCase(),
        replyToEmail: fromEmail,
        allowedDomains: [domain],
        allowedAddresses: [fromEmail],
        senderProfiles: [defaultProfileFromEmail(fromEmail, brandId.toUpperCase())],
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

export function resolveChannelForItem(
  item: WebsiteSubmissionItem,
  channels: PublicMailChannel[],
): PublicMailChannel {
  const explicit = (item.brandId || "").trim().toLowerCase();
  if (explicit) {
    const match = channels.find((c) => c.id === explicit);
    if (match) return match;
  }
  const mailbox = (
    item.recipientMailbox ||
    (item.formKind === "email" ? item.location : "") ||
    ""
  ).toLowerCase();
  for (const ch of channels) {
    if (ch.allowedDomains.some((dom) => mailbox.includes(`@${dom}`))) {
      return ch;
    }
  }
  return channels[0] || FALLBACK_PUBLIC_CHANNELS[0];
}

export function resolveDefaultFromForChannel(
  channel: PublicMailChannel,
  recipientMailbox?: string | null,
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

export function getChannelSenderProfiles(
  channel: PublicMailChannel,
  preferredEmail?: string | null,
): SenderProfile[] {
  const byEmail = new Map<string, SenderProfile>();
  for (const p of channel.senderProfiles || []) {
    const email = p.email.trim().toLowerCase();
    if (!email || email.startsWith("noreply@")) continue;
    byEmail.set(email, { ...p, email });
  }
  for (const addr of channel.allowedAddresses || []) {
    const email = addr.trim().toLowerCase();
    if (!email || email.startsWith("noreply@") || byEmail.has(email)) continue;
    byEmail.set(email, defaultProfileFromEmail(email, channel.displayName));
  }
  if (!byEmail.has(channel.fromEmail.toLowerCase())) {
    const email = channel.fromEmail.toLowerCase();
    byEmail.set(email, {
      email,
      defaultDisplayName: channel.defaultFromName || channel.displayName,
      roleLabel: "Default Desk",
    });
  }

  const all = [...byEmail.values()];
  const pref = (preferredEmail || "").trim().toLowerCase();
  all.sort((a, b) => {
    if (pref && a.email === pref) return -1;
    if (pref && b.email === pref) return 1;
    const aPost = a.email.startsWith("postmaster@") ? 1 : 0;
    const bPost = b.email.startsWith("postmaster@") ? 1 : 0;
    if (aPost !== bPost) return aPost - bPost;
    return 0;
  });
  return all;
}

export function validateClientAttachmentSelection(
  existing: File[],
  incoming: File[],
): { accepted: File[]; error: string | null } {
  const next = [...existing];
  const existingKeys = new Set(existing.map((f) => `${f.name}:${f.size}`));
  let totalBytes = existing.reduce((sum, f) => sum + f.size, 0);

  for (const file of incoming) {
    if (next.length >= CLIENT_MAX_ATTACHMENTS) {
      return {
        accepted: next,
        error: `Maximum ${CLIENT_MAX_ATTACHMENTS} attachments allowed per email.`,
      };
    }
    const key = `${file.name}:${file.size}`;
    if (existingKeys.has(key)) continue;

    if (file.size <= 0) {
      return { accepted: next, error: `Attachment "${file.name}" is empty.` };
    }
    if (file.size > CLIENT_MAX_ATTACHMENT_BYTES) {
      return {
        accepted: next,
        error: `Attachment "${file.name}" exceeds the 10 MB per-file limit.`,
      };
    }
    if (CLIENT_DANGEROUS_DOUBLE_EXT_RE.test(file.name)) {
      return {
        accepted: next,
        error: `Blocked "${file.name}": disguised double extension is not allowed.`,
      };
    }
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!ext || CLIENT_BLOCKED_EXTENSIONS.has(ext) || !CLIENT_ALLOWED_EXTENSIONS.has(ext)) {
      return {
        accepted: next,
        error: `Blocked "${file.name}": .${ext || "unknown"} files are restricted by mail security policy.`,
      };
    }
    if (totalBytes + file.size > CLIENT_MAX_TOTAL_ATTACHMENT_BYTES) {
      return {
        accepted: next,
        error: "Combined outbound attachment size cannot exceed 15 MB.",
      };
    }
    totalBytes += file.size;
    existingKeys.add(key);
    next.push(file);
  }
  return { accepted: next, error: null };
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMin = Math.round((Date.now() - ts) / 60_000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatTime(iso);
}

export const FORM_BADGE: Record<WebsiteSubmissionItem["formKind"], { label: string; cls: string }> = {
  estimate: {
    label: "Client Estimate",
    cls: "border-emerald-400/50 bg-emerald-400/15 text-emerald-200",
  },
  investor: {
    label: "Investor Inquiry",
    cls: "border-amber-300/60 bg-amber-300/15 text-amber-200",
  },
  vendor: {
    label: "Vendor Application",
    cls: "border-sky-400/50 bg-sky-400/15 text-sky-200",
  },
  contact: {
    label: "General Contact",
    cls: "border-slate-400/50 bg-slate-500/15 text-slate-200",
  },
  email: {
    label: "Direct Email",
    cls: "border-indigo-400/60 bg-indigo-400/15 text-indigo-200",
  },
};

export const CATEGORY_BADGE: Record<SubmissionCategory, { label: string; cls: string }> = {
  client_lead: {
    label: "Client Lead",
    cls: "border-emerald-400/60 bg-emerald-500/15 text-emerald-200",
  },
  vendor_subcontractor: {
    label: "Vendor / Sub",
    cls: "border-sky-400/60 bg-sky-500/15 text-sky-200",
  },
  investor_partner: {
    label: "Investor / Partner",
    cls: "border-amber-300/70 bg-amber-400/15 text-amber-100",
  },
  outreach_spam: {
    label: "Outreach / Spam",
    cls: "border-rose-400/60 bg-rose-500/15 text-rose-200",
  },
  internal_test: {
    label: "Internal Test",
    cls: "border-violet-400/60 bg-violet-500/15 text-violet-200",
  },
};

export const PRIORITY_BADGE: Record<SubmissionPriority, { label: string; cls: string }> = {
  high: {
    label: "HIGH",
    cls: "border-amber-300/80 bg-amber-400/20 text-amber-200",
  },
  medium: {
    label: "MEDIUM",
    cls: "border-slate-500/60 bg-slate-700/40 text-slate-200",
  },
  low: {
    label: "LOW",
    cls: "border-slate-600/60 bg-slate-800/60 text-slate-400",
  },
};

export const THREAT_VERDICT_BADGE: Record<ThreatVerdict, { label: string; cls: string }> = {
  clean: {
    label: "Verified Clean",
    cls: "border-emerald-400/50 bg-emerald-500/10 text-emerald-300",
  },
  suspicious: {
    label: "Suspicious",
    cls: "border-amber-400/70 bg-amber-500/15 text-amber-200",
  },
  quarantined: {
    label: "Quarantined Threat",
    cls: "border-red-400/80 bg-red-600/25 text-red-100",
  },
};

export interface InboxFolderCounts {
  all: number;
  unread: number;
  starred: number;
  sent: number;
  threats: number;
  archived: number;
  spamCount: number;
}

export interface ConversationMessage {
  id: string;
  direction: "inbound" | "outbound";
  fromName: string;
  fromEmail: string;
  toEmail: string;
  cc?: string;
  bcc?: string;
  subject: string;
  bodyText: string;
  timestamp: string;
  brandId: string;
  sentBy?: string;
  attachments?: StoredEmailAttachmentMeta[];
  securityScan?: CompactThreatScan;
  isRoot: boolean;
}

function normalizeMsgIdForCompare(raw?: string | null): string {
  return (raw || "").trim().replace(/^<+|>+$/g, "").trim().toLowerCase();
}

export function hasInboundMessages(
  item: Pick<WebsiteSubmissionItem, "direction" | "replies">,
): boolean {
  return (
    item.direction !== "outbound" ||
    (item.replies || []).some((r) => r.direction === "inbound")
  );
}

export function hasOutboundMessages(
  item: Pick<WebsiteSubmissionItem, "direction" | "replies">,
): boolean {
  return (
    item.direction === "outbound" ||
    (item.replies || []).some((r) => r.direction !== "inbound")
  );
}

export function getThreadLastActivityAt(
  item: Pick<WebsiteSubmissionItem, "createdAt" | "replies"> & { lastActivityAt?: string },
): string {
  if (item.lastActivityAt) return item.lastActivityAt;
  let latest = item.createdAt;
  let latestMs = Date.parse(item.createdAt) || 0;
  for (const r of item.replies || []) {
    const ms = Date.parse(r.sentAt) || 0;
    if (ms > latestMs) {
      latestMs = ms;
      latest = r.sentAt;
    }
  }
  return latest;
}

function isOutboundRootSelfMirror(
  item: WebsiteSubmissionItem,
  reply: WebsiteSubmissionReply,
): boolean {
  if (item.direction !== "outbound") return false;
  if (reply.direction === "inbound") return false;
  const rootMid = normalizeMsgIdForCompare(item.messageId);
  const replyMid = normalizeMsgIdForCompare(reply.providerId);
  if (rootMid && replyMid && rootMid === replyMid) return true;
  const rootFrom = String(item.payload?.fromEmail || item.recipientMailbox || "")
    .trim()
    .toLowerCase();
  if (
    reply.sentAt === item.createdAt &&
    rootFrom &&
    reply.fromEmail.trim().toLowerCase() === rootFrom
  ) {
    return true;
  }
  return false;
}

/**
 * Builds the deduplicated chronological Gmail/Outlook-style message list for a thread.
 */
export function buildConversationMessages(item: WebsiteSubmissionItem): ConversationMessage[] {
  const p = item.payload || {};
  const isOutboundRoot = item.direction === "outbound";
  const rootFromEmail = isOutboundRoot
    ? String(p.fromEmail || item.recipientMailbox || item.location || "").trim()
    : item.senderEmail;
  const rootFromName = isOutboundRoot
    ? String(p.fromName || "").trim() || rootFromEmail
    : item.senderName;
  const rootToEmail = isOutboundRoot
    ? String(p.to || item.senderEmail || "").trim()
    : item.recipientMailbox || String(p.to || "").trim();
  const rootBody =
    typeof p.text === "string" && p.text.trim()
      ? p.text.trim()
      : item.summary || "(Empty message body)";

  const messages: ConversationMessage[] = [
    {
      id: `root:${item.id}`,
      direction: isOutboundRoot ? "outbound" : "inbound",
      fromName: rootFromName,
      fromEmail: rootFromEmail,
      toEmail: rootToEmail,
      cc: item.cc || (typeof p.cc === "string" ? p.cc : undefined),
      bcc: typeof p.bcc === "string" ? p.bcc : undefined,
      subject: item.companyOrType || "(No subject)",
      bodyText: rootBody,
      timestamp: item.createdAt,
      brandId: item.brandId,
      sentBy: isOutboundRoot ? item.readBy || rootFromEmail : item.senderEmail,
      attachments: item.attachments,
      securityScan:
        p.securityScan && typeof p.securityScan === "object"
          ? (p.securityScan as CompactThreatScan)
          : undefined,
      isRoot: true,
    },
  ];

  let skippedSelfMirror = false;
  for (const reply of item.replies || []) {
    if (!skippedSelfMirror && isOutboundRootSelfMirror(item, reply)) {
      skippedSelfMirror = true;
      continue;
    }
    const dir: "inbound" | "outbound" = reply.direction === "inbound" ? "inbound" : "outbound";
    messages.push({
      id: reply.id,
      direction: dir,
      fromName: reply.fromName || reply.fromEmail,
      fromEmail: reply.fromEmail,
      toEmail: reply.toEmail,
      cc: reply.cc,
      bcc: reply.bcc,
      subject: reply.subject,
      bodyText: reply.bodyText,
      timestamp: reply.sentAt,
      brandId: reply.brandId || item.brandId,
      sentBy: reply.sentBy,
      attachments: reply.attachments,
      securityScan: reply.securityScan,
      isRoot: false,
    });
  }

  messages.sort((a, b) => {
    const diff = (Date.parse(a.timestamp) || 0) - (Date.parse(b.timestamp) || 0);
    if (diff !== 0) return diff;
    if (a.isRoot !== b.isRoot) return a.isRoot ? -1 : 1;
    return 0;
  });

  return messages;
}

/**
 * Matches inbox folder tabs like Gmail/Outlook:
 * - Standalone outbound threads stay strictly in Sent & Replied.
 * - Once a sent thread receives an inbound reply, the unified thread surfaces in BOTH Inbox/Unread AND Sent & Replied.
 */
export function matchesInboxFolder(
  item: Pick<WebsiteSubmissionItem, "status" | "direction" | "isStarred" | "replies" | "threatAssessment">,
  folder: InboxFolder,
): boolean {
  const hasInbound = hasInboundMessages(item);
  const hasOutbound = hasOutboundMessages(item);
  if (folder === "unread") return item.status === "unread" && hasInbound;
  if (folder === "starred") return Boolean(item.isStarred);
  if (folder === "sent") {
    return item.status !== "archived" && hasOutbound;
  }
  if (folder === "threats") {
    return (
      item.status !== "archived" &&
      hasInbound &&
      (item.threatAssessment?.verdict === "quarantined" ||
        item.threatAssessment?.verdict === "suspicious")
    );
  }
  if (folder === "archived") return item.status === "archived";
  return item.status !== "archived" && hasInbound;
}

export function computeInboxFolderCounts(brandScoped: WebsiteSubmissionItem[]): InboxFolderCounts {
  const activeInbound = brandScoped.filter((s) => s.status !== "archived" && hasInboundMessages(s));
  return {
    all: activeInbound.length,
    unread: brandScoped.filter((s) => s.status === "unread" && hasInboundMessages(s)).length,
    starred: brandScoped.filter((s) => s.isStarred).length,
    sent: brandScoped.filter((s) => s.status !== "archived" && hasOutboundMessages(s)).length,
    threats: activeInbound.filter(
      (s) =>
        s.threatAssessment?.verdict === "quarantined" ||
        s.threatAssessment?.verdict === "suspicious",
    ).length,
    archived: brandScoped.filter((s) => s.status === "archived").length,
    spamCount: activeInbound.filter(
      (s) =>
        s.classification?.category === "outreach_spam" ||
        s.classification?.category === "internal_test",
    ).length,
  };
}
