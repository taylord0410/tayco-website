import type { StalwartConfig } from './stalwart-mailer';

export type MailChannelAccentKey = 'amber' | 'cyan' | 'emerald' | 'violet' | 'rose';

export interface MailChannelTheme {
  accentKey: MailChannelAccentKey;
  headerBgHex: string;
  headerBorderHex: string;
  eyebrowHex: string;
  badgeClass: string;
  cardBorderClass: string;
  composerBorderClass: string;
  primaryBtnClass: string;
  pillActiveClass: string;
}

export interface SenderProfile {
  email: string;
  defaultDisplayName: string;
  roleLabel: string;
}

export interface PublicMailChannel {
  id: string;
  displayName: string;
  defaultFromName: string;
  shortLabel: string;
  domain: string;
  fromEmail: string;
  replyToEmail: string;
  allowedDomains: string[];
  allowedAddresses: string[];
  senderProfiles: SenderProfile[];
  refPrefix: string;
  tagline: string;
  websiteUrl: string;
  theme: MailChannelTheme;
  smtpAuthConfigured: boolean;
}

export interface AddressSmtpCredential {
  user: string;
  pass: string;
}

export interface MailChannelConfig extends PublicMailChannel {
  smtpUser?: string;
  smtpPass?: string;
  addressSmtpCredentials?: Record<string, AddressSmtpCredential>;
}

function parseAddressSmtpJson(raw?: string): Record<string, AddressSmtpCredential> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, AddressSmtpCredential> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      const email = key.trim().toLowerCase();
      if (!email || !val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      const user = typeof rec.user === 'string' ? rec.user.trim() : '';
      const pass = typeof rec.pass === 'string' ? rec.pass : '';
      if (user && pass) {
        out[email] = { user, pass };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function buildTaySupplyAddressSmtpCredentials(): Record<string, AddressSmtpCredential> {
  const map: Record<string, AddressSmtpCredential> = {};
  const fromJson = parseAddressSmtpJson(process.env.TAYCO_ADDRESS_SMTP_JSON);
  for (const [addr, cred] of Object.entries(fromJson)) {
    if (addr.endsWith('@taysupply.com')) {
      map[addr] = cred;
    }
  }
  const vendorsUser = process.env.TAYSUPPLY_VENDORS_SMTP_USER?.trim() || 'vendors@taysupply.com';
  const vendorsPass = process.env.TAYSUPPLY_VENDORS_SMTP_PASS || '';
  if (vendorsUser && vendorsPass) {
    map['vendors@taysupply.com'] = { user: vendorsUser, pass: vendorsPass };
  }
  const devUser = process.env.TAYSUPPLY_DEVELOPMENT_SMTP_USER?.trim() || 'development@taysupply.com';
  const devPass = process.env.TAYSUPPLY_DEVELOPMENT_SMTP_PASS || '';
  if (devUser && devPass) {
    map['development@taysupply.com'] = { user: devUser, pass: devPass };
  }
  return map;
}

function buildTaycoAddressSmtpCredentials(): Record<string, AddressSmtpCredential> {
  const map: Record<string, AddressSmtpCredential> = {};
  const fromJson = parseAddressSmtpJson(process.env.TAYCO_ADDRESS_SMTP_JSON);
  for (const [addr, cred] of Object.entries(fromJson)) {
    if (addr.endsWith('@tayco.llc')) {
      map[addr] = cred;
    }
  }
  const branchEnvs: Array<[string, string, string]> = [
    ['general@tayco.llc', 'TAYCO_GENERAL_SMTP_USER', 'TAYCO_GENERAL_SMTP_PASS'],
    ['info@tayco.llc', 'TAYCO_INFO_SMTP_USER', 'TAYCO_INFO_SMTP_PASS'],
    ['projects@tayco.llc', 'TAYCO_PROJECTS_SMTP_USER', 'TAYCO_PROJECTS_SMTP_PASS'],
    ['vendors@tayco.llc', 'TAYCO_VENDORS_SMTP_USER', 'TAYCO_VENDORS_SMTP_PASS'],
    ['estimating@tayco.llc', 'TAYCO_ESTIMATING_SMTP_USER', 'TAYCO_ESTIMATING_SMTP_PASS'],
    ['sales@tayco.llc', 'TAYCO_SALES_SMTP_USER', 'TAYCO_SALES_SMTP_PASS'],
    ['support@tayco.llc', 'TAYCO_SUPPORT_SMTP_USER', 'TAYCO_SUPPORT_SMTP_PASS'],
    ['development@tayco.llc', 'TAYCO_DEVELOPMENT_SMTP_USER', 'TAYCO_DEVELOPMENT_SMTP_PASS'],
  ];
  for (const [addr, userKey, passKey] of branchEnvs) {
    const user = process.env[userKey]?.trim() || addr;
    const pass = process.env[passKey] || '';
    if (user && pass) {
      map[addr] = { user, pass };
    }
  }
  return map;
}

const SIMPLE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const CHANNEL_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const UNSAFE_DISPLAY_NAME_RE = /[\r\n\0<>"]|[\u202A-\u202E\u2066-\u2069\u200B\u200C\u200D\uFEFF\u2060]/g;

export function sanitizeSenderDisplayName(raw: string | undefined, fallback: string): string {
  const cleanFallback = (fallback || '').replace(UNSAFE_DISPLAY_NAME_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, 96);
  const cleaned = (raw || '').replace(UNSAFE_DISPLAY_NAME_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, 96);
  return cleaned || cleanFallback;
}

export function formatFromHeader(displayName: string | undefined, email: string): string {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = sanitizeSenderDisplayName(displayName, '');
  return cleanName ? `${cleanName} <${cleanEmail}>` : cleanEmail;
}

function buildSenderProfiles(
  addresses: string[],
  defaultDisplayName: string,
  presets: Record<string, { defaultDisplayName: string; roleLabel: string }>,
): SenderProfile[] {
  return addresses.map((email) => {
    const preset = presets[email];
    if (preset) return { email, ...preset };
    const local = email.split('@')[0] || email;
    const titled = local.charAt(0).toUpperCase() + local.slice(1);
    return {
      email,
      defaultDisplayName: `${defaultDisplayName} ${titled}`.trim(),
      roleLabel: titled,
    };
  });
}

export const MAIL_CHANNEL_THEMES: Record<MailChannelAccentKey, MailChannelTheme> = {
  amber: {
    accentKey: 'amber',
    headerBgHex: '#081528',
    headerBorderHex: '#eab869',
    eyebrowHex: '#eab869',
    badgeClass: 'border-amber-300/60 bg-amber-400/15 text-amber-100',
    cardBorderClass: 'border-amber-300/40 border-l-[#eab869]',
    composerBorderClass: 'border-[#eab869]/55 bg-[#071326]',
    primaryBtnClass: 'bg-[#eab869] text-[#070e1a] hover:bg-amber-200',
    pillActiveClass: 'border-[#eab869] bg-[#eab869]/20 text-amber-100',
  },
  cyan: {
    accentKey: 'cyan',
    headerBgHex: '#06232b',
    headerBorderHex: '#22d3ee',
    eyebrowHex: '#22d3ee',
    badgeClass: 'border-cyan-300/60 bg-cyan-400/15 text-cyan-100',
    cardBorderClass: 'border-cyan-400/45 border-l-cyan-400',
    composerBorderClass: 'border-cyan-400/60 bg-[#051a24]',
    primaryBtnClass: 'bg-cyan-400 text-[#041821] hover:bg-cyan-300',
    pillActiveClass: 'border-cyan-400 bg-cyan-400/20 text-cyan-100',
  },
  emerald: {
    accentKey: 'emerald',
    headerBgHex: '#06251d',
    headerBorderHex: '#34d399',
    eyebrowHex: '#34d399',
    badgeClass: 'border-emerald-300/60 bg-emerald-400/15 text-emerald-100',
    cardBorderClass: 'border-emerald-400/45 border-l-emerald-400',
    composerBorderClass: 'border-emerald-400/60 bg-[#051c17]',
    primaryBtnClass: 'bg-emerald-400 text-[#031912] hover:bg-emerald-300',
    pillActiveClass: 'border-emerald-400 bg-emerald-400/20 text-emerald-100',
  },
  violet: {
    accentKey: 'violet',
    headerBgHex: '#19102e',
    headerBorderHex: '#a78bfa',
    eyebrowHex: '#a78bfa',
    badgeClass: 'border-violet-300/60 bg-violet-400/15 text-violet-100',
    cardBorderClass: 'border-violet-400/45 border-l-violet-400',
    composerBorderClass: 'border-violet-400/60 bg-[#120b24]',
    primaryBtnClass: 'bg-violet-400 text-[#120826] hover:bg-violet-300',
    pillActiveClass: 'border-violet-400 bg-violet-400/20 text-violet-100',
  },
  rose: {
    accentKey: 'rose',
    headerBgHex: '#280d17',
    headerBorderHex: '#fb7185',
    eyebrowHex: '#fb7185',
    badgeClass: 'border-rose-300/60 bg-rose-400/15 text-rose-100',
    cardBorderClass: 'border-rose-400/45 border-l-rose-400',
    composerBorderClass: 'border-rose-400/60 bg-[#1f0a13]',
    primaryBtnClass: 'bg-rose-400 text-[#220711] hover:bg-rose-300',
    pillActiveClass: 'border-rose-400 bg-rose-400/20 text-rose-100',
  },
};

function dedupeLowerEmails(list: Array<string | undefined>): string[] {
  const out = new Set<string>();
  for (const item of list) {
    const clean = (item || '').trim().toLowerCase();
    if (SIMPLE_EMAIL_RE.test(clean)) out.add(clean);
  }
  return [...out];
}

function dedupeLowerDomains(list: Array<string | undefined>): string[] {
  const out = new Set<string>();
  for (const item of list) {
    const clean = (item || '').trim().toLowerCase();
    if (DOMAIN_RE.test(clean)) out.add(clean);
  }
  return [...out];
}

function normalizeEmailValue(raw: string | undefined, fallback: string): string {
  const clean = (raw || '').trim().toLowerCase();
  return SIMPLE_EMAIL_RE.test(clean) ? clean : fallback;
}

function normalizeTheme(raw: unknown, fallbackAccent: MailChannelAccentKey): MailChannelTheme {
  const base = MAIL_CHANNEL_THEMES[fallbackAccent];
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const accentRaw = typeof obj.accentKey === 'string' ? obj.accentKey.trim().toLowerCase() : '';
  const accentKey: MailChannelAccentKey =
    accentRaw === 'amber' ||
    accentRaw === 'cyan' ||
    accentRaw === 'emerald' ||
    accentRaw === 'violet' ||
    accentRaw === 'rose'
      ? accentRaw
      : fallbackAccent;
  const chosenBase = MAIL_CHANNEL_THEMES[accentKey];
  const hexRe = /^#[0-9a-f]{6}$/i;
  return {
    ...chosenBase,
    headerBgHex:
      typeof obj.headerBgHex === 'string' && hexRe.test(obj.headerBgHex.trim())
        ? obj.headerBgHex.trim()
        : chosenBase.headerBgHex,
    headerBorderHex:
      typeof obj.headerBorderHex === 'string' && hexRe.test(obj.headerBorderHex.trim())
        ? obj.headerBorderHex.trim()
        : chosenBase.headerBorderHex,
    eyebrowHex:
      typeof obj.eyebrowHex === 'string' && hexRe.test(obj.eyebrowHex.trim())
        ? obj.eyebrowHex.trim()
        : chosenBase.eyebrowHex,
  };
}

function buildDefaultChannels(): MailChannelConfig[] {
  const taycoFrom = normalizeEmailValue(process.env.TAYCO_EMAIL_FROM, 'info@tayco.llc');
  const taycoReplyTo = normalizeEmailValue(process.env.TAYCO_REPLY_TO_EMAIL, taycoFrom);
  const taycoFromDom = taycoFrom.split('@')[1];
  const taycoReplyDom = taycoReplyTo.split('@')[1];
  const taycoSmtpUser = process.env.STALWART_SMTP_USER?.trim() || undefined;
  const taycoSmtpPass = process.env.STALWART_SMTP_PASS || undefined;

  const taysupplyFrom = normalizeEmailValue(process.env.TAYSUPPLY_EMAIL_FROM, 'info@taysupply.com');
  const taysupplyReplyTo = normalizeEmailValue(process.env.TAYSUPPLY_REPLY_TO_EMAIL, taysupplyFrom);
  const taysupplyFromDom = taysupplyFrom.split('@')[1];
  const taysupplyReplyDom = taysupplyReplyTo.split('@')[1];
  const taysupplySmtpUser = process.env.TAYSUPPLY_SMTP_USER?.trim() || undefined;
  const taysupplySmtpPass = process.env.TAYSUPPLY_SMTP_PASS || undefined;

  const taycoAllowedAddresses = dedupeLowerEmails([
    taycoFrom,
    taycoReplyTo,
    'info@tayco.llc',
    'vendors@tayco.llc',
    'estimating@tayco.llc',
    'general@tayco.llc',
    'sales@tayco.llc',
    'support@tayco.llc',
    'projects@tayco.llc',
    'development@tayco.llc',
    'randolf@tayco.llc',
    'postmaster@tayco.llc',
  ]);

  const tayco: MailChannelConfig = {
    id: 'tayco',
    displayName: 'TAYCO LLC',
    defaultFromName: 'TAYCO LLC',
    shortLabel: 'TAYCO',
    domain: 'tayco.llc',
    fromEmail: taycoFrom,
    replyToEmail: taycoReplyTo,
    allowedDomains: dedupeLowerDomains([
      'tayco.llc',
      'taycollc.com',
      'tayroofing.org',
      'taycoturnkey.com',
      taycoFromDom,
      taycoReplyDom,
    ]),
    allowedAddresses: taycoAllowedAddresses,
    senderProfiles: buildSenderProfiles(taycoAllowedAddresses, 'TAYCO', {
      'general@tayco.llc': { defaultDisplayName: 'TAYCO LLC General', roleLabel: 'Master Hub & Oversight' },
      'info@tayco.llc': { defaultDisplayName: 'TAYCO LLC', roleLabel: 'Info Desk' },
      'vendors@tayco.llc': { defaultDisplayName: 'TAYCO Vendor Relations', roleLabel: 'Vendors & Subs' },
      'estimating@tayco.llc': { defaultDisplayName: 'TAYCO Estimating', roleLabel: 'Bids & Estimates' },
      'sales@tayco.llc': { defaultDisplayName: 'TAYCO Commercial Sales', roleLabel: 'Commercial Sales' },
      'support@tayco.llc': { defaultDisplayName: 'TAYCO Client Support', roleLabel: 'Support' },
      'projects@tayco.llc': { defaultDisplayName: 'TAYCO Projects', roleLabel: 'Projects & Bids' },
      'development@tayco.llc': { defaultDisplayName: 'TAYCO Development', roleLabel: 'Dev, Consulting, Insurance & Funding (Isolated)' },
      'randolf@tayco.llc': { defaultDisplayName: 'Randolf Joan — TAYCO', roleLabel: 'Executive Direct' },
      'postmaster@tayco.llc': { defaultDisplayName: 'TAYCO Postmaster', roleLabel: 'Postmaster / DMARC' },
    }),
    refPrefix: 'TY',
    tagline: 'Turnkey Commercial & Roofing Execution',
    websiteUrl: 'https://tayco.llc',
    theme: MAIL_CHANNEL_THEMES.amber,
    smtpUser: taycoSmtpUser,
    smtpPass: taycoSmtpPass,
    addressSmtpCredentials: buildTaycoAddressSmtpCredentials(),
    smtpAuthConfigured: Boolean(taycoSmtpUser && taycoSmtpPass),
  };

  const taysupplyAllowedAddresses = dedupeLowerEmails([
    taysupplyFrom,
    taysupplyReplyTo,
    'info@taysupply.com',
    'sales@taysupply.com',
    'orders@taysupply.com',
    'quotes@taysupply.com',
    'vendors@taysupply.com',
    'estimating@taysupply.com',
    'billing@taysupply.com',
    'shipping@taysupply.com',
    'support@taysupply.com',
    'general@taysupply.com',
    'development@taysupply.com',
    'randolf@taysupply.com',
    'postmaster@taysupply.com',
    'noreply@taysupply.com',
  ]);

  const taysupply: MailChannelConfig = {
    id: 'taysupply',
    displayName: 'TaySupply',
    defaultFromName: 'TaySupply',
    shortLabel: 'TaySupply',
    domain: 'taysupply.com',
    fromEmail: taysupplyFrom,
    replyToEmail: taysupplyReplyTo,
    allowedDomains: dedupeLowerDomains(['taysupply.com', taysupplyFromDom, taysupplyReplyDom]),
    allowedAddresses: taysupplyAllowedAddresses,
    senderProfiles: buildSenderProfiles(taysupplyAllowedAddresses, 'TaySupply', {
      'info@taysupply.com': { defaultDisplayName: 'TaySupply', roleLabel: 'Primary Desk' },
      'sales@taysupply.com': { defaultDisplayName: 'TaySupply Sales', roleLabel: 'Commercial Sales' },
      'orders@taysupply.com': { defaultDisplayName: 'TaySupply Orders', roleLabel: 'Orders & Fulfillment' },
      'quotes@taysupply.com': { defaultDisplayName: 'TaySupply Quotes', roleLabel: 'Material Quotes' },
      'vendors@taysupply.com': { defaultDisplayName: 'TaySupply Vendors', roleLabel: 'Suppliers & Vendors' },
      'estimating@taysupply.com': { defaultDisplayName: 'TaySupply Estimating', roleLabel: 'Bids & Takeoffs' },
      'billing@taysupply.com': { defaultDisplayName: 'TaySupply Billing', roleLabel: 'Billing & Invoices' },
      'shipping@taysupply.com': { defaultDisplayName: 'TaySupply Shipping', roleLabel: 'Logistics & Delivery' },
      'support@taysupply.com': { defaultDisplayName: 'TaySupply Support', roleLabel: 'Customer Support' },
      'general@taysupply.com': { defaultDisplayName: 'TaySupply General', roleLabel: 'General Inquiries' },
      'development@taysupply.com': { defaultDisplayName: 'TaySupply Development', roleLabel: 'Dev & Web Offers (Isolated)' },
      'randolf@taysupply.com': { defaultDisplayName: 'Randolf Joan — TaySupply', roleLabel: 'Executive Direct' },
      'postmaster@taysupply.com': { defaultDisplayName: 'TaySupply Postmaster', roleLabel: 'Postmaster / DMARC' },
      'noreply@taysupply.com': { defaultDisplayName: 'TaySupply Notifications', roleLabel: 'Automated / Verification' },
    }),
    refPrefix: 'TS',
    tagline: 'Commercial Materials & Supply Fulfillment',
    websiteUrl: 'https://taysupply.com',
    theme: MAIL_CHANNEL_THEMES.cyan,
    smtpUser: taysupplySmtpUser,
    smtpPass: taysupplySmtpPass,
    addressSmtpCredentials: buildTaySupplyAddressSmtpCredentials(),
    smtpAuthConfigured: Boolean(taysupplySmtpUser && taysupplySmtpPass),
  };

  return [tayco, taysupply];
}

function parseCustomChannels(
  defaults: MailChannelConfig[],
): MailChannelConfig[] {
  const rawJson = process.env.TAYCO_MAIL_CHANNELS_JSON?.trim();
  if (!rawJson) return defaults;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return defaults;
  }
  if (!Array.isArray(parsed)) return defaults;

  const byId = new Map<string, MailChannelConfig>(defaults.map((c) => [c.id, c]));
  const accentOrder: MailChannelAccentKey[] = ['emerald', 'violet', 'rose', 'cyan', 'amber'];
  let extraIdx = 0;

  for (const item of parsed) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().toLowerCase() : '';
    const domain = typeof rec.domain === 'string' ? rec.domain.trim().toLowerCase() : '';
    if (!CHANNEL_ID_RE.test(id) || !DOMAIN_RE.test(domain)) continue;

    const existing = byId.get(id);
    const defaultFrom = existing?.fromEmail || `info@${domain}`;
    const fromEmail = normalizeEmailValue(
      typeof rec.fromEmail === 'string' ? rec.fromEmail : undefined,
      defaultFrom,
    );
    const replyToEmail = normalizeEmailValue(
      typeof rec.replyToEmail === 'string' ? rec.replyToEmail : undefined,
      fromEmail,
    );
    const displayName =
      typeof rec.displayName === 'string' && rec.displayName.trim()
        ? rec.displayName.trim().slice(0, 80)
        : existing?.displayName || domain;
    const shortLabel =
      typeof rec.shortLabel === 'string' && rec.shortLabel.trim()
        ? rec.shortLabel.trim().slice(0, 32)
        : existing?.shortLabel || displayName;
    const refPrefixRaw =
      typeof rec.refPrefix === 'string'
        ? rec.refPrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
        : '';
    const refPrefix = refPrefixRaw || existing?.refPrefix || id.slice(0, 2).toUpperCase();
    const tagline =
      typeof rec.tagline === 'string' && rec.tagline.trim()
        ? rec.tagline.trim().slice(0, 120)
        : existing?.tagline || `${displayName} Operations`;
    const websiteUrl =
      typeof rec.websiteUrl === 'string' && /^https?:\/\//i.test(rec.websiteUrl.trim())
        ? rec.websiteUrl.trim().slice(0, 160)
        : existing?.websiteUrl || `https://${domain}`;

    const allowedDomains = dedupeLowerDomains([
      domain,
      fromEmail.split('@')[1],
      replyToEmail.split('@')[1],
      ...(existing?.allowedDomains || []),
      ...(Array.isArray(rec.allowedDomains)
        ? rec.allowedDomains.filter((d): d is string => typeof d === 'string')
        : []),
    ]);
    const allowedAddresses = dedupeLowerEmails([
      fromEmail,
      replyToEmail,
      ...(existing?.allowedAddresses || []),
      ...(Array.isArray(rec.allowedAddresses)
        ? rec.allowedAddresses.filter((a): a is string => typeof a === 'string')
        : []),
    ]);

    const smtpUser =
      typeof rec.smtpUser === 'string' && rec.smtpUser.trim()
        ? rec.smtpUser.trim()
        : existing?.smtpUser;
    const smtpPass =
      typeof rec.smtpPass === 'string' && rec.smtpPass
        ? rec.smtpPass
        : existing?.smtpPass;

    const fallbackAccent =
      existing?.theme.accentKey || accentOrder[extraIdx % accentOrder.length];
    extraIdx += 1;

    const defaultFromName = sanitizeSenderDisplayName(
      typeof rec.defaultFromName === 'string' ? rec.defaultFromName : undefined,
      existing?.defaultFromName || displayName,
    );
    const mergedPresets: Record<string, { defaultDisplayName: string; roleLabel: string }> = {};
    for (const p of existing?.senderProfiles || []) {
      mergedPresets[p.email] = {
        defaultDisplayName: p.defaultDisplayName,
        roleLabel: p.roleLabel,
      };
    }

    byId.set(id, {
      id,
      displayName,
      defaultFromName,
      shortLabel,
      domain,
      fromEmail,
      replyToEmail,
      allowedDomains,
      allowedAddresses,
      senderProfiles: buildSenderProfiles(allowedAddresses, defaultFromName, mergedPresets),
      refPrefix,
      tagline,
      websiteUrl,
      theme: normalizeTheme(rec.theme, fallbackAccent),
      smtpUser,
      smtpPass,
      addressSmtpCredentials: existing?.addressSmtpCredentials,
      smtpAuthConfigured: Boolean(smtpUser && smtpPass),
    });
  }

  return [...byId.values()];
}

export function getMailChannels(): MailChannelConfig[] {
  return parseCustomChannels(buildDefaultChannels());
}

export function stripMailChannelSecrets(channel: MailChannelConfig): PublicMailChannel {
  const {
    smtpUser: _u,
    smtpPass: _p,
    addressSmtpCredentials: _addrCreds,
    ...pub
  } = channel;
  return {
    ...pub,
    smtpAuthConfigured: Boolean(channel.smtpUser && channel.smtpPass),
  };
}

export function getPublicMailChannels(): PublicMailChannel[] {
  return getMailChannels().map(stripMailChannelSecrets);
}

export function getMailChannelById(brandId?: string | null): MailChannelConfig | null {
  const clean = (brandId || '').trim().toLowerCase();
  if (!clean) return null;
  return getMailChannels().find((c) => c.id === clean) ?? null;
}

export function extractEmailAddresses(raw?: string | null): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const matches = raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  return dedupeLowerEmails(matches);
}

export function isEmailAllowedForChannel(channel: PublicMailChannel, emailRaw: string): boolean {
  const addr = extractEmailAddresses(emailRaw)[0] || emailRaw.trim().toLowerCase();
  if (!SIMPLE_EMAIL_RE.test(addr)) return false;
  if (channel.allowedAddresses.includes(addr)) return true;
  const dom = addr.split('@')[1] || '';
  return channel.allowedDomains.includes(dom) || dom === channel.domain;
}

export function resolveMailChannelForMailbox(
  mailboxRaw?: string | null,
  explicitBrandId?: string | null,
): MailChannelConfig {
  const channels = getMailChannels();
  const byExplicit = explicitBrandId
    ? channels.find((c) => c.id === explicitBrandId.trim().toLowerCase())
    : undefined;
  if (byExplicit) return byExplicit;

  const addresses = extractEmailAddresses(mailboxRaw);
  for (const addr of addresses) {
    const exactMatch = channels.find(
      (c) =>
        c.allowedAddresses.includes(addr) ||
        c.fromEmail === addr ||
        c.replyToEmail === addr,
    );
    if (exactMatch) return exactMatch;
  }

  for (const addr of addresses) {
    const dom = addr.split('@')[1] || '';
    const domMatch = channels.find((c) => c.domain === dom || c.allowedDomains.includes(dom));
    if (domMatch) return domMatch;
  }

  const rawLower = (mailboxRaw || '').toLowerCase();
  if (rawLower) {
    const bareDomMatch = channels.find(
      (c) => rawLower.includes(`@${c.domain}`) || rawLower.includes(c.domain),
    );
    if (bareDomMatch) return bareDomMatch;
  }

  return channels[0];
}

export function resolvePreferredReplyFromEmail(
  channel: PublicMailChannel,
  recipientMailbox?: string | null,
): string {
  const addresses = extractEmailAddresses(recipientMailbox);
  for (const addr of addresses) {
    if (
      isEmailAllowedForChannel(channel, addr) &&
      !addr.startsWith('noreply@') &&
      !addr.startsWith('postmaster@')
    ) {
      return addr;
    }
  }
  return channel.fromEmail;
}

export function formatReferenceTag(channel: PublicMailChannel, shortRef: string): string {
  const upperRef = shortRef.toUpperCase();
  return channel.id === 'tayco' ? `[Ref: ${upperRef}]` : `[Ref: ${channel.refPrefix}-${upperRef}]`;
}

export function resolveSenderProfile(
  channel: PublicMailChannel,
  email: string,
): SenderProfile | undefined {
  const clean = email.trim().toLowerCase();
  return channel.senderProfiles.find((p) => p.email === clean);
}

function lookupAddressSmtpCredential(
  channel: MailChannelConfig,
  fromEmail?: string,
): AddressSmtpCredential | undefined {
  const normalized = fromEmail?.trim().toLowerCase();
  if (!normalized) return undefined;
  const fromChannel = channel.addressSmtpCredentials?.[normalized];
  if (fromChannel?.user && fromChannel?.pass) {
    return fromChannel;
  }
  const globalJson = parseAddressSmtpJson(process.env.TAYCO_ADDRESS_SMTP_JSON);
  const fromEnv = globalJson[normalized];
  if (fromEnv?.user && fromEnv?.pass) {
    return fromEnv;
  }
  return undefined;
}

export function hasSmtpAuthForAddress(
  channel: MailChannelConfig,
  fromEmail?: string,
): boolean {
  if (lookupAddressSmtpCredential(channel, fromEmail)) {
    return true;
  }
  return Boolean(channel.smtpUser && channel.smtpPass);
}

export function resolveSmtpConfigForChannel(
  channel: MailChannelConfig,
  fromEmail?: string,
): Partial<StalwartConfig> {
  const customEhlo = process.env.STALWART_SMTP_EHLO_DOMAIN?.trim();
  const normalizedFrom = fromEmail?.trim().toLowerCase();
  const base: Partial<StalwartConfig> = {
    from: normalizedFrom || channel.fromEmail,
    ehloDomain: customEhlo || channel.domain,
  };
  const addressCred = lookupAddressSmtpCredential(channel, normalizedFrom);
  if (addressCred) {
    base.user = addressCred.user;
    base.pass = addressCred.pass;
    return base;
  }
  if (channel.smtpUser && channel.smtpPass) {
    base.user = channel.smtpUser;
    base.pass = channel.smtpPass;
  }
  return base;
}
