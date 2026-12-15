import { randomBytes } from 'node:crypto';

export const MANAGED_DOMAINS = new Set(['taysupply.com', 'tayco.llc']);

export const DOMAIN_HUB_LOCAL_PARTS: Record<string, string> = {
  'tayco.llc': 'general',
  'taysupply.com': 'info',
};

export function resolveDomainHubLocalPart(domain: string, existingLocals?: Set<string>): string {
  const cleanDomain = domain.trim().toLowerCase();
  const preferred = DOMAIN_HUB_LOCAL_PARTS[cleanDomain] ?? 'info';
  if (existingLocals && !existingLocals.has(preferred) && existingLocals.has('info')) {
    return 'info';
  }
  return preferred;
}

export const RESERVED_NON_PROMOTABLE_LOCALS = new Set([
  'info',
  'postmaster',
  'noreply',
  'no-reply',
  'admin',
  'mailer-daemon',
  'abuse',
  'root',
  'security',
  'randolf',
]);

export const PROTECTED_CREDENTIAL_SLOTS = new Set(['a', '0']);
export const ISOLATED_NON_OVERSIGHT_DEPARTMENTS = new Set(['development']);
export const OVERSIGHT_SCRIPT_NAME = 'copy-to-info-oversight';
export const OVERSIGHT_SENT_ROUTING_SCRIPT_NAME = 'file-department-sent';

export const DEV_OUTREACH_EXEMPT_HEADER_TERMS = [
  'wholesale',
  'dealer account',
  'dealer program',
  'seller application',
  'distributor',
  'invitation to bid',
  'subcontractor',
  'certificate of insurance',
  'workers comp',
  'price and inventory',
  'invoice order',
  'new customer',
  'dmarc',
] as const;

export const DEV_OUTREACH_SUBJECT_TERMS = [
  'full-stack developer',
  'fullstack developer',
  'full stack developer',
  'web developer',
  'software developer',
  'senior developer',
  'frontend developer',
  'front-end developer',
  'backend developer',
  'back-end developer',
  'mobile app developer',
  'react developer',
  'next.js developer',
  'nextjs developer',
  'shopify developer',
  'wordpress developer',
  'hire a developer',
  'dedicated developer',
  'web development',
  'website development',
  'software development',
  'app development',
  'platform development',
  'platform build',
  'dropshipping platform',
  'website design',
  'web design',
  'website redesign',
  'custom website',
  'redesign your website',
  'build your website',
  'mejorar la página',
  'mejorar la pagina',
  'seo services',
  'seo audit',
  'seo agency',
  'seo proposal',
  'first page of google',
  'google rankings',
  'backlinks',
  'guest post',
  'link building',
  'digital marketing agency',
  'ai chatbot',
  'desarrollador',
  'desarrollo web',
  'diseño web',
  'diseno web',
  'página web',
  'pagina web',
  'sitio web',
  'posicionamiento seo',
  'agencia digital',
  'aplicación móvil',
  'aplicacion movil',
] as const;

export const DEV_OUTREACH_BODY_TERMS = [
  'full-stack developer',
  'fullstack developer',
  'full stack developer',
  'web developer',
  'software developer',
  'mobile app developer',
  'hire a developer',
  'dedicated developer',
  'offshore development',
  'web development services',
  'website development services',
  'software development services',
  'custom web development',
  'e-commerce platform development',
  'ecommerce platform development',
  'dropshipping platform build',
  'b2b platform with automated dropshipping',
  'build tay supply',
  'build your website',
  'redesign your website',
  'website redesign',
  'website design services',
  'web design agency',
  'we noticed your website',
  'seo services',
  'seo audit',
  'free seo',
  'first page of google',
  'google rankings',
  'guest posting',
  'link building',
  'backlinks',
  'digital marketing agency',
  'ai chatbot',
  'desarrollador full-stack',
  'desarrollador web',
  'desarrollo de páginas web',
  'desarrollo de paginas web',
  'diseño de páginas web',
  'diseno de paginas web',
  'diseño de sitio web',
  'diseno de sitio web',
  'posicionamiento seo',
  'agencia de desarrollo',
  'mejorar la página',
  'mejorar la pagina',
] as const;

export const TAYCO_ACTIVE_POLICY_EXEMPT_HEADER_TERMS = [
  'policy number',
  'policy #',
  'policy no.',
  'your policy',
  'active policy',
  'policy renewal',
  'renewal notice',
  'policy document',
  'declarations page',
  'certificate holder',
  'additional insured',
  'insurance claim',
  'claim number',
  'claim #',
  'claims department',
  'negligence claim',
  'legal representation',
  'document expiration',
  'exemption form',
  'endorsement',
  'billing statement',
  'payment received',
  'payment confirmation',
  'autopay',
  'auto-pay',
  'w-9',
  'w9',
  'procurement',
] as const;

export const TAYCO_ACTIVE_POLICY_EXEMPT_BODY_TERMS = [
  'policy number',
  'policy #',
  'policy no.',
  'active policy',
  'your current policy',
  'certificate holder',
  'additional insured',
  'declarations page',
  'claim number',
  'billing statement',
  'payment confirmation',
  'autopay',
  'expiration date',
  'workers compensation insurance or exemption',
] as const;

export const TAYCO_EXTENDED_OUTREACH_SUBJECT_TERMS = [
  // Business consultants / coaching / advisory
  'business consultant',
  'business consulting',
  'management consulting',
  'strategy consultant',
  'growth consultant',
  'business advisor',
  'business advisory',
  'business coach',
  'executive coaching',
  'fractional cfo',
  'fractional coo',
  'fractional cmo',
  'scale your business',
  'grow your business',
  'scaling your business',
  'business growth strategy',
  'consulting services',
  'consultor de negocios',
  'consultoría empresarial',
  'consultoria empresarial',
  'asesoría empresarial',
  'asesoria empresarial',
  'coach de negocios',
  'crecer tu negocio',
  'escalar tu negocio',
  // Cold insurance offers (non-active)
  'business insurance quote',
  'commercial insurance quote',
  'contractors insurance quote',
  'contractor insurance',
  'general liability quote',
  'insurance quote for',
  'save on business insurance',
  'save on commercial insurance',
  'lower your insurance',
  'compare insurance rates',
  'insurance rates for',
  'insurance options for',
  'insurance coverage options',
  'switch your business insurance',
  'quote your insurance',
  'roofing insurance',
  'builders risk quote',
  'seguro comercial',
  'seguros comerciales',
  'seguro para contratistas',
  'seguro de responsabilidad civil',
  'cotización de seguro',
  'cotizacion de seguro',
  'ofrecemos seguros',
  // Business funding / lending programs
  'business funding',
  'working capital',
  'merchant cash advance',
  'business line of credit',
  'business loan',
  'sba loan',
  'equipment financing',
  'revenue-based financing',
  'revenue based financing',
  'fast funding',
  'same-day funding',
  'same day funding',
  'funding options',
  'funding program',
  'funding programs',
  'capital for your business',
  'pre-approved for',
  'preapproved for',
  'pre-qualified for',
  'prequalified for',
  'you qualify for',
  'unlocked funding',
  'credit line for',
  'erc refund',
  'employee retention credit',
  'programa de fondeo',
  'programas de fondeo',
  'financiamiento empresarial',
  'financiamiento para tu negocio',
  'capital de trabajo',
  'línea de crédito empresarial',
  'linea de credito empresarial',
  'préstamo comercial',
  'prestamo comercial',
  'préstamo para negocio',
  'prestamo para negocio',
] as const;

export const TAYCO_EXTENDED_OUTREACH_BODY_TERMS = [
  // Business consultants
  'business consultant',
  'business consulting services',
  'management consulting',
  'business advisory services',
  'business coaching',
  'executive coaching',
  'fractional cfo',
  'fractional coo',
  'help you scale your business',
  'grow your business',
  'book a discovery call',
  'schedule a discovery call',
  'free strategy session',
  'free consultation call',
  'consultor de negocios',
  'consultoría de negocios',
  'consultoria de negocios',
  'consultoría empresarial',
  'consultoria empresarial',
  'asesoría de negocios',
  'asesoria de negocios',
  'sesión estratégica gratuita',
  'sesion estrategica gratuita',
  // Cold insurance offers
  'commercial insurance quote',
  'business insurance quote',
  'contractors insurance',
  'quote your business insurance',
  'quote your commercial insurance',
  'save on your business insurance',
  'lower your insurance premiums',
  'compare commercial insurance',
  'shop your insurance',
  'free insurance quote',
  'no-obligation insurance quote',
  'general liability insurance quote',
  'workers comp quote',
  'commercial auto insurance quote',
  'roofing contractors insurance',
  'cotización de seguro comercial',
  'cotizacion de seguro comercial',
  'ofrecemos seguros comerciales',
  'ahorra en tu seguro',
  'cotizar tu seguro',
  // Funding programs
  'business funding',
  'working capital',
  'merchant cash advance',
  'business line of credit',
  'business loan',
  'sba loan',
  'revenue-based financing',
  'revenue based financing',
  'equipment financing',
  'funding options for your business',
  'funding program',
  'pre-approved for up to',
  'preapproved for up to',
  'pre-qualified for up to',
  'prequalified for up to',
  'qualify for up to',
  'get funded in 24',
  'funded within 24',
  'same-day funding',
  'fast business capital',
  'unsecured business',
  'business cash advance',
  'programa de fondeo',
  'programas de fondeo',
  'financiamiento para su negocio',
  'financiamiento para tu negocio',
  'capital de trabajo',
  'línea de crédito para',
  'linea de credito para',
  'préstamo comercial',
  'prestamo comercial',
] as const;

const DEFAULT_ADMIN_ACCOUNT_ID = 'd333333';
const DEFAULT_MAIL_HOST = 'mail.tayco.llc';
const DEFAULT_IMAP_PORT = 993;
const DEFAULT_SMTP_PORT = 465;
const REQUEST_TIMEOUT_MS = 20_000;

const LOCAL_PART_RE = /^[a-z0-9](?:[a-z0-9._-]{0,61}[a-z0-9])?$/;
const DOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export class StalwartDirectoryError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'StalwartDirectoryError';
    this.status = status;
  }
}

export interface StalwartDirectoryConfig {
  jmapUrl?: string;
  adminUser?: string;
  adminSecret?: string;
  fetchFn?: typeof fetch;
}

interface ResolvedDirectoryConfig {
  rpcUrl: string;
  baseUrl: string;
  authHeader: string;
  fetchFn: typeof fetch;
}

interface RawStalwartDomain {
  id: string;
  name: string;
  enable?: boolean;
}

interface RawStalwartAlias {
  enable?: boolean;
  name: string;
  domainId: string;
  description?: string | null;
}

interface RawStalwartAccount {
  id: string;
  '@type'?: string;
  name: string;
  domainId?: string;
  description?: string | null;
  aliases?: Record<string, RawStalwartAlias>;
  credentials?: Record<string, unknown>;
}

interface RawAppPassword {
  id: string;
  description?: string | null;
  createdAt?: string | null;
  expiresAt?: string | null;
}

interface RawSieveScript {
  id: string;
  name?: string | null;
  blobId?: string | null;
  isActive?: boolean;
}

interface RawMailbox {
  id: string;
  name?: string;
  role?: string | null;
  totalEmails?: number;
}

interface RawEmailMeta {
  id: string;
  blobId: string;
  mailboxIds?: Record<string, boolean>;
  keywords?: Record<string, boolean>;
  receivedAt?: string;
  to?: Array<{ email?: string | null }>;
  cc?: Array<{ email?: string | null }>;
  headers?: Array<{ name?: string; value?: string }>;
}

export interface DepartmentCredentialSummary {
  id: string;
  loginEmail: string | null;
  label: string;
  description: string;
  createdAt: string | null;
  expiresAt: string | null;
}

export interface DepartmentAliasSummary {
  localPart: string;
  email: string;
  description: string;
  enable: boolean;
}

export interface DepartmentMailboxSummary {
  accountId: string;
  email: string;
  localPart: string;
  domain: string;
  displayName: string;
  aliases: DepartmentAliasSummary[];
  credentials: DepartmentCredentialSummary[];
  sieveActive: boolean;
  sieveScriptName: string | null;
  sieveOversightTarget: string | null;
  totalEmails: number;
  inboxEmails: number;
}

export interface HubAliasSummary {
  localPart: string;
  email: string;
  description: string;
  enable: boolean;
  promotable: boolean;
}

export interface HubMailboxSummary {
  accountId: string;
  email: string;
  domain: string;
  displayName: string;
  aliases: HubAliasSummary[];
}

export interface DepartmentDirectorySnapshot {
  configured: boolean;
  mailHost: string;
  imapPort: number;
  smtpPort: number;
  managedDomains: string[];
  departments: DepartmentMailboxSummary[];
  hubAccounts: HubMailboxSummary[];
}

export interface IssueDepartmentAccessInput {
  departmentEmail: string;
  loginLocalPart: string;
  displayName: string;
}

export interface IssueDepartmentAccessResult {
  ok: true;
  departmentEmail: string;
  accountId: string;
  loginEmail: string;
  displayName: string;
  credentialId: string;
  appPassword: string;
  aliasCreated: boolean;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  security: 'SSL/TLS';
}

export interface RevokeDepartmentAccessInput {
  departmentEmail: string;
  credentialId: string;
  removeLoginAlias?: boolean;
}

export interface RevokeDepartmentAccessResult {
  ok: true;
  departmentEmail: string;
  accountId: string;
  revokedCredentialId: string;
  removedAliasEmail: string | null;
}

export interface PromoteAliasToDepartmentInput {
  aliasEmail: string;
  displayName?: string;
  oversightEmail?: string;
}

export interface PromoteAliasToDepartmentResult {
  ok: true;
  departmentEmail: string;
  accountId: string;
  sourceHubEmail: string;
  oversightEmail: string;
  sieveActive: boolean;
  copiedCount: number;
  failedCount: number;
}

function normalizeJmapUrls(rawUrl: string): { rpcUrl: string; baseUrl: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new StalwartDirectoryError(503, 'Stalwart JMAP admin endpoint is not configured.');
  }
  const hasJmapSuffix = /\/jmap$/i.test(trimmed);
  const baseUrl = hasJmapSuffix ? trimmed : `${trimmed}/jmap`;
  return {
    baseUrl,
    rpcUrl: `${baseUrl}/`,
  };
}

function resolveDirectoryConfig(
  overrides?: StalwartDirectoryConfig,
): ResolvedDirectoryConfig {
  const adminUser =
    overrides?.adminUser?.trim() || process.env.STALWART_ADMIN_USER?.trim() || 'admin';
  const adminSecret =
    overrides?.adminSecret?.trim() || process.env.STALWART_ADMIN_SECRET?.trim() || '';
  const rawUrl =
    overrides?.jmapUrl?.trim() ||
    process.env.STALWART_JMAP_ADMIN_URL?.trim() ||
    (adminSecret ? `https://${DEFAULT_MAIL_HOST}/jmap/` : '');

  if (!rawUrl || !adminUser || !adminSecret) {
    throw new StalwartDirectoryError(
      503,
      'Stalwart JMAP directory administration is not configured on this server.',
    );
  }

  const { rpcUrl, baseUrl } = normalizeJmapUrls(rawUrl);
  const authHeader = `Basic ${Buffer.from(`${adminUser}:${adminSecret}`, 'utf-8').toString('base64')}`;

  return {
    rpcUrl,
    baseUrl,
    authHeader,
    fetchFn: overrides?.fetchFn ?? fetch,
  };
}

export function isStalwartDirectoryConfigured(overrides?: StalwartDirectoryConfig): boolean {
  try {
    resolveDirectoryConfig(overrides);
    return true;
  } catch {
    return false;
  }
}

export function normalizeLocalPart(raw: string, fieldLabel = 'local part'): string {
  const cleaned = raw.trim().toLowerCase();
  if (!LOCAL_PART_RE.test(cleaned)) {
    throw new StalwartDirectoryError(
      400,
      `Invalid ${fieldLabel}: use lowercase letters, numbers, dots, hyphens, or underscores.`,
    );
  }
  return cleaned;
}

export function parseManagedEmail(
  rawEmail: string,
  fieldLabel = 'email address',
): { email: string; localPart: string; domain: string } {
  const cleaned = rawEmail.trim().toLowerCase();
  const parts = cleaned.split('@');
  if (parts.length !== 2) {
    throw new StalwartDirectoryError(400, `Invalid ${fieldLabel}.`);
  }
  const [rawLocal, rawDomain] = parts;
  const localPart = normalizeLocalPart(rawLocal, fieldLabel);
  if (!DOMAIN_RE.test(rawDomain)) {
    throw new StalwartDirectoryError(400, `Invalid domain in ${fieldLabel}.`);
  }
  if (!MANAGED_DOMAINS.has(rawDomain)) {
    throw new StalwartDirectoryError(
      403,
      `Domain "${rawDomain}" is outside managed TaySupply / TAYCO domains.`,
    );
  }
  return {
    email: `${localPart}@${rawDomain}`,
    localPart,
    domain: rawDomain,
  };
}

export function sanitizeDisplayLabel(raw: string, fallback = ''): string {
  const cleaned = raw.replace(/[\r\n|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const selected = cleaned || fallback;
  return selected.slice(0, 120);
}

export function parseAppPasswordDescription(raw?: string | null): {
  loginEmail: string | null;
  label: string;
  description: string;
} {
  const full = (raw ?? '').trim();
  if (!full) {
    return { loginEmail: null, label: '', description: '' };
  }
  const pipeIndex = full.indexOf('|');
  if (pipeIndex > 0) {
    const left = full.slice(0, pipeIndex).trim().toLowerCase();
    const right = full.slice(pipeIndex + 1).trim();
    if (left.includes('@')) {
      return {
        loginEmail: left,
        label: right || left,
        description: full,
      };
    }
  }
  return {
    loginEmail: null,
    label: full,
    description: full,
  };
}

export function parseSieveCopyTarget(sieveSource: string): string | null {
  const match = sieveSource.match(/redirect\s+:copy\s+"([^"]+)"/i);
  if (!match?.[1]) return null;
  const candidate = match[1].trim().toLowerCase();
  return candidate.includes('@') ? candidate : null;
}

function sanitizeSieveAddress(address: string): string {
  return address.trim().toLowerCase().replace(/["\\\r\n]/g, '');
}

function normalizeSieveAddresses(addresses: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of addresses) {
    const clean = sanitizeSieveAddress(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export interface SieveDevRoutingOptions {
  devRoutingEmail?: string;
  includeTaycoExtended?: boolean;
}

export function buildDevOutreachFilterSieveBlock(
  targetEmail: string,
  options?: { includeTaycoExtended?: boolean },
): string {
  const cleanTarget = sanitizeSieveAddress(targetEmail);
  const extended =
    options?.includeTaycoExtended ?? cleanTarget.endsWith('@tayco.llc');
  const exemptHeaders: readonly string[] = extended
    ? [...DEV_OUTREACH_EXEMPT_HEADER_TERMS, ...TAYCO_ACTIVE_POLICY_EXEMPT_HEADER_TERMS]
    : DEV_OUTREACH_EXEMPT_HEADER_TERMS;
  const subjectTerms: readonly string[] = extended
    ? [...DEV_OUTREACH_SUBJECT_TERMS, ...TAYCO_EXTENDED_OUTREACH_SUBJECT_TERMS]
    : DEV_OUTREACH_SUBJECT_TERMS;
  const bodyTerms: readonly string[] = extended
    ? [...DEV_OUTREACH_BODY_TERMS, ...TAYCO_EXTENDED_OUTREACH_BODY_TERMS]
    : DEV_OUTREACH_BODY_TERMS;

  const exemptList = exemptHeaders.map((t) => `    "${t}"`).join(',\n');
  const subjectList = subjectTerms.map((t) => `      "${t}"`).join(',\n');
  const bodyList = bodyTerms.map((t) => `      "${t}"`).join(',\n');
  const lines = [
    'if allof (',
    '  not address :domain :is "from" ["tayco.llc", "taysupply.com"],',
    '  not header :contains ["Subject", "From"] [',
    exemptList,
    '  ],',
  ];
  if (extended) {
    const exemptBodyList = TAYCO_ACTIVE_POLICY_EXEMPT_BODY_TERMS.map((t) => `    "${t}"`).join(
      ',\n',
    );
    lines.push('  not body :text :contains [', exemptBodyList, '  ],');
  }
  lines.push(
    '  anyof (',
    '    header :contains "Subject" [',
    subjectList,
    '    ],',
    '    body :text :contains [',
    bodyList,
    '    ]',
    '  )',
    ') {',
    `  redirect "${cleanTarget}";`,
    '  stop;',
    '}',
  );
  return lines.join('\n');
}

export function buildOversightSieveScript(
  oversightEmail: string,
  departmentSenderAddresses: string[] = [],
  options?: SieveDevRoutingOptions,
): string {
  const cleanOversight = sanitizeSieveAddress(oversightEmail);
  const cleanSenders = normalizeSieveAddresses(departmentSenderAddresses);
  const cleanDevTarget = options?.devRoutingEmail
    ? sanitizeSieveAddress(options.devRoutingEmail)
    : '';
  const requires = cleanDevTarget ? ['"copy"', '"body"'] : ['"copy"'];
  const lines = [
    `require [${requires.join(', ')}];`,
    `if address :is "from" "${cleanOversight}" {`,
    '  keep;',
    '  stop;',
    '}',
  ];
  if (cleanSenders.length > 0) {
    const senderList = cleanSenders.map((addr) => `  "${addr}"`).join(',\n');
    lines.push(
      'if address :is "from" [',
      senderList,
      '] {',
      `  redirect :copy "${cleanOversight}";`,
      '  discard;',
      '  stop;',
      '}',
    );
  }
  if (cleanDevTarget) {
    lines.push(
      buildDevOutreachFilterSieveBlock(cleanDevTarget, {
        includeTaycoExtended: options?.includeTaycoExtended,
      }),
    );
  }
  lines.push(`redirect :copy "${cleanOversight}";`, 'keep;', '');
  return lines.join('\n');
}

export function buildOversightSentRoutingSieveScript(
  oversightEmail: string,
  departmentSenderAddresses: string[],
  options?: SieveDevRoutingOptions,
): string {
  const cleanOversight = sanitizeSieveAddress(oversightEmail);
  const cleanSenders = normalizeSieveAddresses(departmentSenderAddresses);
  const cleanDevTarget = options?.devRoutingEmail
    ? sanitizeSieveAddress(options.devRoutingEmail)
    : '';
  if (cleanSenders.length === 0 && !cleanDevTarget) {
    return 'keep;\n';
  }
  const requires: string[] = [];
  if (cleanSenders.length > 0) {
    requires.push('"fileinto"', '"imap4flags"');
  }
  if (cleanDevTarget) {
    requires.push('"body"');
  }
  const lines = [`require [${requires.join(', ')}];`];
  if (cleanSenders.length > 0) {
    const senderList = cleanSenders.map((addr) => `    "${addr}"`).join(',\n');
    lines.push(
      'if allof (',
      '  address :is "from" [',
      senderList,
      '  ],',
      `  not address :is "to" "${cleanOversight}"`,
      ') {',
      '  fileinto :flags ["\\\\Seen"] "Sent Items";',
      '  stop;',
      '}',
    );
  }
  if (cleanDevTarget) {
    lines.push(
      buildDevOutreachFilterSieveBlock(cleanDevTarget, {
        includeTaycoExtended: options?.includeTaycoExtended,
      }),
    );
  }
  lines.push('keep;', '');
  return lines.join('\n');
}

function reindexAliases(aliases: RawStalwartAlias[]): Record<string, RawStalwartAlias> {
  const out: Record<string, RawStalwartAlias> = {};
  aliases.forEach((alias, index) => {
    out[String(index)] = {
      enable: alias.enable !== false,
      name: alias.name.trim().toLowerCase(),
      domainId: alias.domainId,
      ...(alias.description ? { description: alias.description } : {}),
    };
  });
  return out;
}

function extractAliasList(account: RawStalwartAccount): RawStalwartAlias[] {
  if (!account.aliases || typeof account.aliases !== 'object') return [];
  return Object.entries(account.aliases)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, val]) => val)
    .filter((entry): entry is RawStalwartAlias => Boolean(entry && entry.name && entry.domainId));
}

async function callJmap(
  cfg: ResolvedDirectoryConfig,
  using: string[],
  methodCalls: Array<[string, Record<string, unknown>, string]>,
): Promise<Map<string, Record<string, unknown>>> {
  let res: Response;
  try {
    res = await cfg.fetchFn(cfg.rpcUrl, {
      method: 'POST',
      headers: {
        Authorization: cfg.authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ using, methodCalls }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'network error';
    throw new StalwartDirectoryError(502, `Unable to reach Stalwart JMAP server: ${message}`);
  }

  if (res.status === 401 || res.status === 403) {
    throw new StalwartDirectoryError(502, 'Stalwart JMAP admin authentication failed.');
  }
  if (!res.ok) {
    throw new StalwartDirectoryError(502, `Stalwart JMAP returned HTTP ${res.status}.`);
  }

  const body = (await res.json()) as {
    methodResponses?: Array<[string, Record<string, unknown>, string]>;
  };
  if (!Array.isArray(body.methodResponses)) {
    throw new StalwartDirectoryError(502, 'Malformed Stalwart JMAP response.');
  }

  const byCallId = new Map<string, Record<string, unknown>>();
  for (const [methodName, payload, callId] of body.methodResponses) {
    if (methodName === 'error') {
      const desc =
        typeof payload?.description === 'string'
          ? payload.description
          : typeof payload?.type === 'string'
            ? payload.type
            : 'JMAP method error';
      throw new StalwartDirectoryError(502, `Stalwart JMAP error: ${desc}`);
    }
    byCallId.set(callId, payload ?? {});
  }
  return byCallId;
}

async function uploadJmapBlob(
  cfg: ResolvedDirectoryConfig,
  accountId: string,
  contentType: string,
  payload: string | Uint8Array,
): Promise<string> {
  const url = `${cfg.baseUrl}/upload/${encodeURIComponent(accountId)}/`;
  const res = await cfg.fetchFn(url, {
    method: 'POST',
    headers: {
      Authorization: cfg.authHeader,
      'Content-Type': contentType,
    },
    body: typeof payload === 'string' ? payload : Buffer.from(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new StalwartDirectoryError(502, `Stalwart upload failed with HTTP ${res.status}.`);
  }
  const data = (await res.json()) as { blobId?: string };
  if (!data.blobId) {
    throw new StalwartDirectoryError(502, 'Stalwart upload did not return a blobId.');
  }
  return data.blobId;
}

async function downloadJmapBlobText(
  cfg: ResolvedDirectoryConfig,
  accountId: string,
  blobId: string,
  fileName = 'blob.txt',
): Promise<string> {
  const url = `${cfg.baseUrl}/download/${encodeURIComponent(accountId)}/${encodeURIComponent(blobId)}/${encodeURIComponent(fileName)}`;
  const res = await cfg.fetchFn(url, {
    method: 'GET',
    headers: {
      Authorization: cfg.authHeader,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new StalwartDirectoryError(502, `Stalwart download failed with HTTP ${res.status}.`);
  }
  return await res.text();
}

async function downloadJmapBlobBytes(
  cfg: ResolvedDirectoryConfig,
  accountId: string,
  blobId: string,
  fileName = 'message.eml',
): Promise<Uint8Array> {
  const url = `${cfg.baseUrl}/download/${encodeURIComponent(accountId)}/${encodeURIComponent(blobId)}/${encodeURIComponent(fileName)}`;
  const res = await cfg.fetchFn(url, {
    method: 'GET',
    headers: {
      Authorization: cfg.authHeader,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new StalwartDirectoryError(502, `Stalwart download failed with HTTP ${res.status}.`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

async function fetchManagedDirectoryData(cfg: ResolvedDirectoryConfig): Promise<{
  managedDomainsById: Map<string, RawStalwartDomain>;
  domainByName: Map<string, RawStalwartDomain>;
  managedUsers: Array<{
    account: RawStalwartAccount;
    domain: RawStalwartDomain;
    email: string;
    localPart: string;
  }>;
}> {
  const responses = await callJmap(
    cfg,
    ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
    [
      ['x:Domain/get', { accountId: DEFAULT_ADMIN_ACCOUNT_ID, ids: null }, 'd0'],
      ['x:Account/get', { accountId: DEFAULT_ADMIN_ACCOUNT_ID, ids: null }, 'a0'],
    ],
  );

  const domainsPayload = responses.get('d0') as { list?: RawStalwartDomain[] } | undefined;
  const accountsPayload = responses.get('a0') as { list?: RawStalwartAccount[] } | undefined;

  const managedDomainsById = new Map<string, RawStalwartDomain>();
  const domainByName = new Map<string, RawStalwartDomain>();

  for (const domain of domainsPayload?.list ?? []) {
    const cleanName = (domain.name ?? '').trim().toLowerCase();
    if (!MANAGED_DOMAINS.has(cleanName)) continue;
    const normalized = { ...domain, name: cleanName };
    managedDomainsById.set(domain.id, normalized);
    domainByName.set(cleanName, normalized);
  }

  const managedUsers: Array<{
    account: RawStalwartAccount;
    domain: RawStalwartDomain;
    email: string;
    localPart: string;
  }> = [];

  for (const acct of accountsPayload?.list ?? []) {
    if (acct['@type'] !== 'User' || !acct.domainId) continue;
    const domain = managedDomainsById.get(acct.domainId);
    if (!domain) continue;
    const localPart = (acct.name ?? '').trim().toLowerCase();
    if (!localPart) continue;
    managedUsers.push({
      account: acct,
      domain,
      localPart,
      email: `${localPart}@${domain.name}`,
    });
  }

  return { managedDomainsById, domainByName, managedUsers };
}

function assertNotUpdatedError(
  setPayload: Record<string, unknown> | undefined,
  targetId: string,
  actionDesc: string,
): void {
  const notUpdated = setPayload?.notUpdated as Record<string, { description?: string; type?: string }> | undefined;
  if (notUpdated && notUpdated[targetId]) {
    const errObj = notUpdated[targetId];
    throw new StalwartDirectoryError(
      400,
      `Failed to ${actionDesc}: ${errObj.description || errObj.type || 'rejected'}`,
    );
  }
}

function assertNotCreatedError(
  setPayload: Record<string, unknown> | undefined,
  tempKey: string,
  actionDesc: string,
): void {
  const notCreated = setPayload?.notCreated as Record<string, { description?: string; type?: string }> | undefined;
  if (notCreated && notCreated[tempKey]) {
    const errObj = notCreated[tempKey];
    throw new StalwartDirectoryError(
      400,
      `Failed to ${actionDesc}: ${errObj.description || errObj.type || 'rejected'}`,
    );
  }
}

export async function listDepartmentMailboxes(
  overrides?: StalwartDirectoryConfig,
): Promise<DepartmentDirectorySnapshot> {
  if (!isStalwartDirectoryConfigured(overrides)) {
    return {
      configured: false,
      mailHost: DEFAULT_MAIL_HOST,
      imapPort: DEFAULT_IMAP_PORT,
      smtpPort: DEFAULT_SMTP_PORT,
      managedDomains: [...MANAGED_DOMAINS],
      departments: [],
      hubAccounts: [],
    };
  }

  const cfg = resolveDirectoryConfig(overrides);
  const { domainByName, managedDomainsById, managedUsers } =
    await fetchManagedDirectoryData(cfg);

  const localsByDomain = new Map<string, Set<string>>();
  for (const item of managedUsers) {
    let set = localsByDomain.get(item.domain.name);
    if (!set) {
      set = new Set<string>();
      localsByDomain.set(item.domain.name, set);
    }
    set.add(item.localPart);
  }

  const hubAccounts: HubMailboxSummary[] = [];
  const deptUsers: typeof managedUsers = [];

  for (const item of managedUsers) {
    const domainHubLocal = resolveDomainHubLocalPart(
      item.domain.name,
      localsByDomain.get(item.domain.name),
    );
    if (item.localPart === domainHubLocal) {
      const aliases: HubAliasSummary[] = extractAliasList(item.account)
        .filter((alias) => managedDomainsById.has(alias.domainId))
        .map((alias) => {
          const aliasDomain = managedDomainsById.get(alias.domainId) ?? item.domain;
          const cleanLocal = alias.name.trim().toLowerCase();
          return {
            localPart: cleanLocal,
            email: `${cleanLocal}@${aliasDomain.name}`,
            description: (alias.description ?? '').trim(),
            enable: alias.enable !== false,
            promotable:
              cleanLocal !== domainHubLocal && !RESERVED_NON_PROMOTABLE_LOCALS.has(cleanLocal),
          };
        })
        .sort((a, b) => a.email.localeCompare(b.email));

      hubAccounts.push({
        accountId: item.account.id,
        email: item.email,
        domain: item.domain.name,
        displayName: (item.account.description ?? '').trim() || item.email,
        aliases,
      });
    } else if (
      item.localPart === 'info' ||
      !RESERVED_NON_PROMOTABLE_LOCALS.has(item.localPart)
    ) {
      deptUsers.push(item);
    }
  }

  const departments: DepartmentMailboxSummary[] = [];

  for (const item of deptUsers.sort((a, b) => a.email.localeCompare(b.email))) {
    const details = await callJmap(
      cfg,
      [
        'urn:ietf:params:jmap:core',
        'urn:stalwart:jmap',
        'urn:ietf:params:jmap:sieve',
        'urn:ietf:params:jmap:mail',
      ],
      [
        ['x:AppPassword/get', { accountId: item.account.id, ids: null }, 'ap0'],
        ['SieveScript/get', { accountId: item.account.id, ids: null }, 'sv0'],
        ['Mailbox/get', { accountId: item.account.id, ids: null }, 'mb0'],
      ],
    );

    const apList = ((details.get('ap0') as { list?: RawAppPassword[] } | undefined)?.list ?? []).filter(
      (cred) => cred.id && !PROTECTED_CREDENTIAL_SLOTS.has(cred.id),
    );
    const credentials: DepartmentCredentialSummary[] = apList.map((cred) => {
      const parsed = parseAppPasswordDescription(cred.description);
      return {
        id: cred.id,
        loginEmail: parsed.loginEmail,
        label: parsed.label || cred.id,
        description: parsed.description,
        createdAt: cred.createdAt ?? null,
        expiresAt: cred.expiresAt ?? null,
      };
    });

    const scripts = (details.get('sv0') as { list?: RawSieveScript[] } | undefined)?.list ?? [];
    const activeScript = scripts.find((s) => s.isActive) ?? scripts[0] ?? null;
    let sieveOversightTarget: string | null = null;
    if (activeScript?.blobId) {
      try {
        const sieveText = await downloadJmapBlobText(
          cfg,
          item.account.id,
          activeScript.blobId,
          `${activeScript.name || 'script'}.sieve`,
        );
        sieveOversightTarget = parseSieveCopyTarget(sieveText);
      } catch {
        sieveOversightTarget = null;
      }
    }

    const mailboxes = (details.get('mb0') as { list?: RawMailbox[] } | undefined)?.list ?? [];
    let totalEmails = 0;
    let inboxEmails = 0;
    for (const mb of mailboxes) {
      const count = typeof mb.totalEmails === 'number' ? mb.totalEmails : 0;
      totalEmails += count;
      if ((mb.role ?? '').toLowerCase() === 'inbox' || (mb.name ?? '').toLowerCase() === 'inbox') {
        inboxEmails += count;
      }
    }

    const aliases: DepartmentAliasSummary[] = extractAliasList(item.account)
      .filter((alias) => managedDomainsById.has(alias.domainId))
      .map((alias) => {
        const aliasDomain = managedDomainsById.get(alias.domainId) ?? item.domain;
        const cleanLocal = alias.name.trim().toLowerCase();
        return {
          localPart: cleanLocal,
          email: `${cleanLocal}@${aliasDomain.name}`,
          description: (alias.description ?? '').trim(),
          enable: alias.enable !== false,
        };
      });

    departments.push({
      accountId: item.account.id,
      email: item.email,
      localPart: item.localPart,
      domain: item.domain.name,
      displayName: (item.account.description ?? '').trim() || item.email,
      aliases,
      credentials,
      sieveActive: Boolean(activeScript?.isActive),
      sieveScriptName: activeScript?.name ?? null,
      sieveOversightTarget,
      totalEmails,
      inboxEmails,
    });
  }

  return {
    configured: true,
    mailHost: DEFAULT_MAIL_HOST,
    imapPort: DEFAULT_IMAP_PORT,
    smtpPort: DEFAULT_SMTP_PORT,
    managedDomains: [...domainByName.keys()].sort(),
    departments,
    hubAccounts: hubAccounts.sort((a, b) => a.email.localeCompare(b.email)),
  };
}

export async function issueDepartmentAccess(
  input: IssueDepartmentAccessInput,
  overrides?: StalwartDirectoryConfig,
): Promise<IssueDepartmentAccessResult> {
  const cfg = resolveDirectoryConfig(overrides);
  const dept = parseManagedEmail(input.departmentEmail, 'department email');
  const domainHubLocal = resolveDomainHubLocalPart(dept.domain);
  const isPrimaryHubOrSystem =
    dept.localPart === domainHubLocal ||
    (dept.localPart !== 'info' && RESERVED_NON_PROMOTABLE_LOCALS.has(dept.localPart));
  if (isPrimaryHubOrSystem) {
    throw new StalwartDirectoryError(
      403,
      `Cannot issue isolated department credentials on shared primary account "${dept.email}".`,
    );
  }

  const loginLocal = normalizeLocalPart(input.loginLocalPart, 'login username');
  if (loginLocal === 'info') {
    throw new StalwartDirectoryError(400, 'Login username cannot be "info".');
  }
  const loginEmail = `${loginLocal}@${dept.domain}`;
  const cleanLabel = sanitizeDisplayLabel(input.displayName, loginEmail);
  if (!cleanLabel) {
    throw new StalwartDirectoryError(400, 'Employee or role label is required.');
  }

  const { managedUsers } = await fetchManagedDirectoryData(cfg);
  const targetUser = managedUsers.find(
    (u) => u.localPart === dept.localPart && u.domain.name === dept.domain,
  );
  if (!targetUser) {
    throw new StalwartDirectoryError(404, `Department mailbox "${dept.email}" was not found.`);
  }

  // Check collisions against any other managed account or alias on the same domain
  for (const other of managedUsers) {
    if (other.account.id === targetUser.account.id) continue;
    if (other.domain.id === targetUser.domain.id && other.localPart === loginLocal) {
      throw new StalwartDirectoryError(
        409,
        `Address "${loginEmail}" belongs to primary account "${other.email}".`,
      );
    }
    const otherAliases = extractAliasList(other.account);
    if (
      otherAliases.some(
        (al) =>
          al.domainId === targetUser.domain.id &&
          al.name.trim().toLowerCase() === loginLocal,
      )
    ) {
      throw new StalwartDirectoryError(
        409,
        `Alias "${loginEmail}" is already assigned to "${other.email}".`,
      );
    }
  }

  const existingAliases = extractAliasList(targetUser.account);
  const alreadyHasLoginAlias =
    loginLocal === targetUser.localPart ||
    existingAliases.some(
      (al) =>
        al.domainId === targetUser.domain.id && al.name.trim().toLowerCase() === loginLocal,
    );

  let aliasCreated = false;
  if (!alreadyHasLoginAlias) {
    const nextAliases = reindexAliases([
      ...existingAliases,
      {
        enable: true,
        name: loginLocal,
        domainId: targetUser.domain.id,
        description: cleanLabel,
      },
    ]);
    const aliasUpdateRes = await callJmap(
      cfg,
      ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
      [
        [
          'x:Account/set',
          {
            accountId: DEFAULT_ADMIN_ACCOUNT_ID,
            update: {
              [targetUser.account.id]: {
                aliases: nextAliases,
              },
            },
          },
          'u0',
        ],
      ],
    );
    assertNotUpdatedError(aliasUpdateRes.get('u0'), targetUser.account.id, 'add login alias');
    aliasCreated = true;
  }

  const description = `${loginEmail} | ${cleanLabel}`;
  try {
    const apRes = await callJmap(
      cfg,
      ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
      [
        [
          'x:AppPassword/set',
          {
            accountId: targetUser.account.id,
            create: {
              k0: {
                description,
              },
            },
          },
          'ap1',
        ],
      ],
    );
    const setPayload = apRes.get('ap1');
    assertNotCreatedError(setPayload, 'k0', 'create app password');
    const createdObj = (setPayload?.created as Record<string, { id?: string; secret?: string }> | undefined)
      ?.k0;
    if (!createdObj?.id || !createdObj?.secret) {
      throw new StalwartDirectoryError(502, 'Stalwart did not return the new AppPassword secret.');
    }

    return {
      ok: true,
      departmentEmail: dept.email,
      accountId: targetUser.account.id,
      loginEmail,
      displayName: cleanLabel,
      credentialId: createdObj.id,
      appPassword: createdObj.secret,
      aliasCreated,
      imapHost: DEFAULT_MAIL_HOST,
      imapPort: DEFAULT_IMAP_PORT,
      smtpHost: DEFAULT_MAIL_HOST,
      smtpPort: DEFAULT_SMTP_PORT,
      security: 'SSL/TLS',
    };
  } catch (err) {
    if (aliasCreated) {
      // Roll back the alias addition so no orphaned login alias remains without credentials
      await callJmap(
        cfg,
        ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
        [
          [
            'x:Account/set',
            {
              accountId: DEFAULT_ADMIN_ACCOUNT_ID,
              update: {
                [targetUser.account.id]: {
                  aliases: reindexAliases(existingAliases),
                },
              },
            },
            'rb0',
          ],
        ],
      ).catch(() => undefined);
    }
    throw err;
  }
}

export async function revokeDepartmentAccess(
  input: RevokeDepartmentAccessInput,
  overrides?: StalwartDirectoryConfig,
): Promise<RevokeDepartmentAccessResult> {
  const cfg = resolveDirectoryConfig(overrides);
  const dept = parseManagedEmail(input.departmentEmail, 'department email');
  const domainHubLocal = resolveDomainHubLocalPart(dept.domain);
  const isPrimaryHubOrSystem =
    dept.localPart === domainHubLocal ||
    (dept.localPart !== 'info' && RESERVED_NON_PROMOTABLE_LOCALS.has(dept.localPart));
  if (isPrimaryHubOrSystem) {
    throw new StalwartDirectoryError(
      403,
      `Cannot revoke credentials on primary shared account "${dept.email}".`,
    );
  }

  const credentialId = input.credentialId.trim();
  if (!credentialId) {
    throw new StalwartDirectoryError(400, 'credentialId is required.');
  }
  if (PROTECTED_CREDENTIAL_SLOTS.has(credentialId)) {
    throw new StalwartDirectoryError(
      403,
      `Credential slot "${credentialId}" is a protected system/master credential and cannot be revoked.`,
    );
  }

  const { managedUsers } = await fetchManagedDirectoryData(cfg);
  const targetUser = managedUsers.find(
    (u) => u.localPart === dept.localPart && u.domain.name === dept.domain,
  );
  if (!targetUser) {
    throw new StalwartDirectoryError(404, `Department mailbox "${dept.email}" was not found.`);
  }

  const existingRes = await callJmap(
    cfg,
    ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
    [['x:AppPassword/get', { accountId: targetUser.account.id, ids: null }, 'apg']],
  );
  const currentCreds =
    (existingRes.get('apg') as { list?: RawAppPassword[] } | undefined)?.list ?? [];
  const targetCred = currentCreds.find((c) => c.id === credentialId);
  if (!targetCred) {
    throw new StalwartDirectoryError(
      404,
      `AppPassword "${credentialId}" was not found on "${dept.email}".`,
    );
  }

  const destroyRes = await callJmap(
    cfg,
    ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
    [
      [
        'x:AppPassword/set',
        {
          accountId: targetUser.account.id,
          destroy: [credentialId],
        },
        'apd',
      ],
    ],
  );
  const destroyPayload = destroyRes.get('apd');
  const notDestroyed = destroyPayload?.notDestroyed as
    | Record<string, { description?: string; type?: string }>
    | undefined;
  if (notDestroyed && notDestroyed[credentialId]) {
    throw new StalwartDirectoryError(
      502,
      `Failed to revoke AppPassword: ${notDestroyed[credentialId].description || notDestroyed[credentialId].type || 'error'}`,
    );
  }

  let removedAliasEmail: string | null = null;
  const shouldRemoveAlias = input.removeLoginAlias !== false;
  if (shouldRemoveAlias) {
    const parsedDesc = parseAppPasswordDescription(targetCred.description);
    if (parsedDesc.loginEmail) {
      const loginParsed = parseManagedEmail(parsedDesc.loginEmail, 'login email');
      const otherRemainingForSameLogin = currentCreds.some((cred) => {
        if (cred.id === credentialId || PROTECTED_CREDENTIAL_SLOTS.has(cred.id)) return false;
        const otherDesc = parseAppPasswordDescription(cred.description);
        return otherDesc.loginEmail === loginParsed.email;
      });

      if (
        !otherRemainingForSameLogin &&
        loginParsed.domain === targetUser.domain.name &&
        loginParsed.localPart !== targetUser.localPart
      ) {
        const currentAliases = extractAliasList(targetUser.account);
        const filteredAliases = currentAliases.filter(
          (al) =>
            !(
              al.domainId === targetUser.domain.id &&
              al.name.trim().toLowerCase() === loginParsed.localPart
            ),
        );
        if (filteredAliases.length !== currentAliases.length) {
          const updateRes = await callJmap(
            cfg,
            ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
            [
              [
                'x:Account/set',
                {
                  accountId: DEFAULT_ADMIN_ACCOUNT_ID,
                  update: {
                    [targetUser.account.id]: {
                      aliases: reindexAliases(filteredAliases),
                    },
                  },
                },
                'ua0',
              ],
            ],
          );
          assertNotUpdatedError(updateRes.get('ua0'), targetUser.account.id, 'clean up login alias');
          removedAliasEmail = loginParsed.email;
        }
      }
    }
  }

  return {
    ok: true,
    departmentEmail: dept.email,
    accountId: targetUser.account.id,
    revokedCredentialId: credentialId,
    removedAliasEmail,
  };
}

function emailMatchesAddress(email: RawEmailMeta, targetEmail: string): boolean {
  const lower = targetEmail.toLowerCase();
  if (email.to?.some((r) => (r.email ?? '').trim().toLowerCase() === lower)) return true;
  if (email.cc?.some((r) => (r.email ?? '').trim().toLowerCase() === lower)) return true;
  if (Array.isArray(email.headers)) {
    for (const hdr of email.headers) {
      const name = (hdr.name ?? '').trim().toLowerCase();
      if (
        name === 'delivered-to' ||
        name === 'x-original-to' ||
        name === 'to' ||
        name === 'cc'
      ) {
        if ((hdr.value ?? '').toLowerCase().includes(lower)) return true;
      }
    }
  }
  return false;
}

async function copyMatchingHistoryToDepartment(
  cfg: ResolvedDirectoryConfig,
  sourceAccountId: string,
  targetAccountId: string,
  targetEmail: string,
): Promise<{ copiedCount: number; failedCount: number }> {
  const mbRes = await callJmap(
    cfg,
    ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
    [
      ['Mailbox/get', { accountId: sourceAccountId, ids: null }, 'ms0'],
      ['Mailbox/get', { accountId: targetAccountId, ids: null }, 'mt0'],
    ],
  );
  const srcMailboxes = (mbRes.get('ms0') as { list?: RawMailbox[] } | undefined)?.list ?? [];
  const dstMailboxes = (mbRes.get('mt0') as { list?: RawMailbox[] } | undefined)?.list ?? [];

  const srcById = new Map<string, RawMailbox>(srcMailboxes.map((m) => [m.id, m]));
  const dstByRole = new Map<string, RawMailbox>();
  const dstByName = new Map<string, RawMailbox>();
  for (const m of dstMailboxes) {
    if (m.role) dstByRole.set(m.role.toLowerCase(), m);
    if (m.name) dstByName.set(m.name.trim().toLowerCase(), m);
  }
  const fallbackInbox =
    dstByRole.get('inbox') ?? dstByName.get('inbox') ?? dstMailboxes[0] ?? null;

  if (!fallbackInbox) {
    return { copiedCount: 0, failedCount: 0 };
  }

  // Paginate source message IDs safely
  const allIds: string[] = [];
  let position = 0;
  const pageSize = 100;
  while (position < 2000) {
    const qRes = await callJmap(
      cfg,
      ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
      [
        [
          'Email/query',
          {
            accountId: sourceAccountId,
            sort: [{ property: 'receivedAt', isAscending: false }],
            position,
            limit: pageSize,
          },
          'eq0',
        ],
      ],
    );
    const payload = qRes.get('eq0') as { ids?: string[]; total?: number } | undefined;
    const ids = payload?.ids ?? [];
    if (ids.length === 0) break;
    allIds.push(...ids);
    position += ids.length;
    if (typeof payload?.total === 'number' && position >= payload.total) break;
    if (ids.length < pageSize) break;
  }

  const matching: RawEmailMeta[] = [];
  for (let i = 0; i < allIds.length; i += 50) {
    const chunk = allIds.slice(i, i + 50);
    const getRes = await callJmap(
      cfg,
      ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
      [
        [
          'Email/get',
          {
            accountId: sourceAccountId,
            ids: chunk,
            properties: ['id', 'blobId', 'mailboxIds', 'keywords', 'receivedAt', 'to', 'cc', 'headers'],
          },
          'eg0',
        ],
      ],
    );
    const list = (getRes.get('eg0') as { list?: RawEmailMeta[] } | undefined)?.list ?? [];
    for (const msg of list) {
      if (emailMatchesAddress(msg, targetEmail)) {
        matching.push(msg);
      }
    }
  }

  let copiedCount = 0;
  let failedCount = 0;

  for (const msg of matching) {
    try {
      const rawBytes = await downloadJmapBlobBytes(
        cfg,
        sourceAccountId,
        msg.blobId,
        `${msg.id}.eml`,
      );
      const uploadedBlobId = await uploadJmapBlob(
        cfg,
        targetAccountId,
        'message/rfc822',
        rawBytes,
      );

      const targetMailboxIds: Record<string, boolean> = {};
      for (const srcMbId of Object.keys(msg.mailboxIds ?? {})) {
        const srcMb = srcById.get(srcMbId);
        if (!srcMb) continue;
        const mapped =
          (srcMb.role ? dstByRole.get(srcMb.role.toLowerCase()) : undefined) ??
          (srcMb.name ? dstByName.get(srcMb.name.trim().toLowerCase()) : undefined);
        if (mapped) {
          targetMailboxIds[mapped.id] = true;
        }
      }
      if (Object.keys(targetMailboxIds).length === 0) {
        targetMailboxIds[fallbackInbox.id] = true;
      }

      const impRes = await callJmap(
        cfg,
        ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
        [
          [
            'Email/import',
            {
              accountId: targetAccountId,
              emails: {
                m0: {
                  blobId: uploadedBlobId,
                  mailboxIds: targetMailboxIds,
                  keywords: msg.keywords ?? {},
                  ...(msg.receivedAt ? { receivedAt: msg.receivedAt } : {}),
                },
              },
            },
            'im0',
          ],
        ],
      );
      const impPayload = impRes.get('im0') as
        | { created?: Record<string, unknown>; notCreated?: Record<string, unknown> }
        | undefined;
      if (impPayload?.created?.m0) {
        copiedCount += 1;
      } else {
        failedCount += 1;
      }
    } catch {
      failedCount += 1;
    }
  }

  return { copiedCount, failedCount };
}

export async function promoteAliasToDepartment(
  input: PromoteAliasToDepartmentInput,
  overrides?: StalwartDirectoryConfig,
): Promise<PromoteAliasToDepartmentResult> {
  const cfg = resolveDirectoryConfig(overrides);
  const target = parseManagedEmail(input.aliasEmail, 'alias email');

  if (RESERVED_NON_PROMOTABLE_LOCALS.has(target.localPart)) {
    throw new StalwartDirectoryError(
      400,
      `Reserved address "${target.email}" cannot be separated into a department mailbox.`,
    );
  }

  const oversight = parseManagedEmail(
    input.oversightEmail?.trim() || `${resolveDomainHubLocalPart(target.domain)}@${target.domain}`,
    'oversight email',
  );

  const { managedUsers, domainByName } = await fetchManagedDirectoryData(cfg);
  const domainObj = domainByName.get(target.domain);
  if (!domainObj) {
    throw new StalwartDirectoryError(404, `Managed domain "${target.domain}" was not found.`);
  }

  const existingDept = managedUsers.find(
    (u) => u.localPart === target.localPart && u.domain.id === domainObj.id,
  );
  if (existingDept) {
    throw new StalwartDirectoryError(
      409,
      `Mailbox "${target.email}" is already an isolated account.`,
    );
  }

  const oversightUser = managedUsers.find(
    (u) => u.localPart === oversight.localPart && u.domain.name === oversight.domain,
  );
  if (!oversightUser) {
    throw new StalwartDirectoryError(
      404,
      `Oversight mailbox "${oversight.email}" does not exist.`,
    );
  }

  const hubMatch = managedUsers.find((u) =>
    extractAliasList(u.account).some(
      (al) => al.domainId === domainObj.id && al.name.trim().toLowerCase() === target.localPart,
    ),
  );
  if (!hubMatch) {
    throw new StalwartDirectoryError(
      404,
      `Alias "${target.email}" was not found on any active hub mailbox.`,
    );
  }

  const originalHubAliases = extractAliasList(hubMatch.account);
  const strippedHubAliases = originalHubAliases.filter(
    (al) => !(al.domainId === domainObj.id && al.name.trim().toLowerCase() === target.localPart),
  );

  const displayName = sanitizeDisplayLabel(
    input.displayName ?? '',
    `TaySupply ${target.localPart[0].toUpperCase()}${target.localPart.slice(1)} Department`,
  );

  // 1) Remove alias from hub using full re-indexed aliases map
  const detachRes = await callJmap(
    cfg,
    ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
    [
      [
        'x:Account/set',
        {
          accountId: DEFAULT_ADMIN_ACCOUNT_ID,
          update: {
            [hubMatch.account.id]: {
              aliases: reindexAliases(strippedHubAliases),
            },
          },
        },
        'dh0',
      ],
    ],
  );
  assertNotUpdatedError(detachRes.get('dh0'), hubMatch.account.id, 'detach alias from hub');

  // 2) Create isolated User account with strong internal service secret in slot 'a'
  const internalServiceSecret = randomBytes(24).toString('base64url');
  let newAccountId = '';
  try {
    const createRes = await callJmap(
      cfg,
      ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
      [
        [
          'x:Account/set',
          {
            accountId: DEFAULT_ADMIN_ACCOUNT_ID,
            create: {
              dept0: {
                '@type': 'User',
                name: target.localPart,
                domainId: domainObj.id,
                description: displayName,
                aliases: {},
                credentials: {
                  '0': {
                    '@type': 'Password',
                    secret: internalServiceSecret,
                  },
                },
              },
            },
          },
          'ca0',
        ],
      ],
    );
    const createPayload = createRes.get('ca0');
    assertNotCreatedError(createPayload, 'dept0', 'create isolated department account');
    newAccountId =
      (createPayload?.created as Record<string, { id?: string }> | undefined)?.dept0?.id ?? '';
    if (!newAccountId) {
      throw new StalwartDirectoryError(502, 'Stalwart did not return new account id.');
    }
  } catch (err) {
    await callJmap(
      cfg,
      ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
      [
        [
          'x:Account/set',
          {
            accountId: DEFAULT_ADMIN_ACCOUNT_ID,
            update: {
              [hubMatch.account.id]: {
                aliases: reindexAliases(originalHubAliases),
              },
            },
          },
          'rb1',
        ],
      ],
    ).catch(() => undefined);
    throw err;
  }

  // 3) Upload, validate, and activate Sieve :copy oversight script on the new department account
  //    (with automatic dev/web outreach isolation unless this department IS the isolated development mailbox)
  const devRoutingEmail = ISOLATED_NON_OVERSIGHT_DEPARTMENTS.has(target.localPart)
    ? undefined
    : `development@${target.domain}`;
  const sieveScript = buildOversightSieveScript(oversight.email, [target.email], {
    devRoutingEmail,
  });
  const sieveBlobId = await uploadJmapBlob(cfg, newAccountId, 'application/sieve', sieveScript);
  const valRes = await callJmap(
    cfg,
    ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:sieve'],
    [['SieveScript/validate', { accountId: newAccountId, blobId: sieveBlobId }, 'sv1']],
  );
  const valError = (valRes.get('sv1') as { error?: { description?: string } | null } | undefined)
    ?.error;
  if (valError) {
    throw new StalwartDirectoryError(
      502,
      `Sieve script validation failed: ${valError.description || 'invalid script'}`,
    );
  }

  const activateRes = await callJmap(
    cfg,
    ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:sieve'],
    [
      [
        'SieveScript/set',
        {
          accountId: newAccountId,
          create: {
            s0: {
              name: OVERSIGHT_SCRIPT_NAME,
              blobId: sieveBlobId,
            },
          },
          onSuccessActivateScript: '#s0',
        },
        'sa1',
      ],
    ],
  );
  assertNotCreatedError(activateRes.get('sa1'), 's0', 'activate Sieve oversight script');

  // 4) Non-destructively copy historical messages directed to target.email into newAccountId
  const { copiedCount, failedCount } = await copyMatchingHistoryToDepartment(
    cfg,
    hubMatch.account.id,
    newAccountId,
    target.email,
  );

  return {
    ok: true,
    departmentEmail: target.email,
    accountId: newAccountId,
    sourceHubEmail: hubMatch.email,
    oversightEmail: oversight.email,
    sieveActive: true,
    copiedCount,
    failedCount,
  };
}

export interface AppendSentEmailInput {
  rawRfc5322: string;
  fromEmail: string;
  channelHubEmail?: string;
  receivedAt?: string;
}

export interface AppendSentEmailResult {
  savedAccounts: string[];
  skipped: boolean;
  errors: string[];
}

export async function appendSentEmailToStalwart(
  input: AppendSentEmailInput,
  overrides?: StalwartDirectoryConfig,
): Promise<AppendSentEmailResult> {
  if (!isStalwartDirectoryConfigured(overrides)) {
    return { savedAccounts: [], skipped: true, errors: [] };
  }
  const cfg = resolveDirectoryConfig(overrides);
  const { managedDomainsById, managedUsers } = await fetchManagedDirectoryData(cfg);

  const resolveAccountId = (rawEmail?: string): string | null => {
    const clean = (rawEmail || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) return null;
    const direct = managedUsers.find((u) => u.email === clean);
    if (direct) return direct.account.id;
    for (const u of managedUsers) {
      for (const alias of extractAliasList(u.account)) {
        if (alias.enable === false) continue;
        const domName = managedDomainsById.get(alias.domainId)?.name;
        if (domName && `${alias.name.trim().toLowerCase()}@${domName}` === clean) {
          return u.account.id;
        }
      }
    }
    return null;
  };

  const targetAccountIds: string[] = [];
  for (const addr of [input.fromEmail, input.channelHubEmail]) {
    const acctId = resolveAccountId(addr);
    if (acctId && !targetAccountIds.includes(acctId)) {
      targetAccountIds.push(acctId);
    }
  }

  const savedAccounts: string[] = [];
  const errors: string[] = [];

  for (const accountId of targetAccountIds) {
    try {
      const mbRes = await callJmap(
        cfg,
        ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
        [['Mailbox/get', { accountId }, 'mb0']],
      );
      const mbList = (mbRes.get('mb0') as { list?: RawMailbox[] } | undefined)?.list ?? [];
      const sentMb =
        mbList.find((m) => m.role?.toLowerCase() === 'sent') ??
        mbList.find((m) => m.name?.trim().toLowerCase() === 'sent items');
      if (!sentMb) {
        errors.push(`Sent mailbox not found for account ${accountId}`);
        continue;
      }

      const blobId = await uploadJmapBlob(cfg, accountId, 'message/rfc822', input.rawRfc5322);
      const impRes = await callJmap(
        cfg,
        ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
        [
          [
            'Email/import',
            {
              accountId,
              emails: {
                m0: {
                  blobId,
                  mailboxIds: { [sentMb.id]: true },
                  keywords: { $seen: true },
                  ...(input.receivedAt ? { receivedAt: input.receivedAt } : {}),
                },
              },
            },
            'im0',
          ],
        ],
      );
      const impPayload = impRes.get('im0') as
        | { created?: Record<string, unknown>; notCreated?: Record<string, { description?: string; type?: string }> }
        | undefined;
      if (impPayload?.created?.m0) {
        savedAccounts.push(accountId);
      } else {
        const errInfo = impPayload?.notCreated?.m0;
        errors.push(errInfo?.description || errInfo?.type || `Email/import failed for account ${accountId}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Failed for account ${accountId}`);
    }
  }

  return {
    savedAccounts,
    skipped: false,
    errors,
  };
}
