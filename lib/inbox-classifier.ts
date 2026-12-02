import {
  mergeThreatAssessments,
  scanTextThreat,
  type ThreatAssessment,
  type ThreatFinding,
} from './threat-scanner';
import {
  formatReferenceTag,
  resolveMailChannelForMailbox,
  resolvePreferredReplyFromEmail,
} from './mail-channels';

export type SubmissionCategory =
  | 'client_lead'
  | 'vendor_subcontractor'
  | 'investor_partner'
  | 'outreach_spam'
  | 'internal_test';

export type SubmissionPriority = 'high' | 'medium' | 'low';

export type SubmissionFormKind = 'estimate' | 'investor' | 'vendor' | 'contact' | 'email';

export interface SuggestedReply {
  subject: string;
  body: string;
}

export interface SubmissionClassification {
  category: SubmissionCategory;
  label: string;
  priority: SubmissionPriority;
  confidencePct: number;
  reasons: string[];
  isAutoAckEligible: boolean;
  suggestedReply: SuggestedReply;
  threatAssessment: ThreatAssessment;
}

export interface ClassifySubmissionInput {
  id?: string;
  formKind: string;
  senderName?: string;
  senderEmail?: string;
  senderPhone?: string;
  companyOrType?: string;
  location?: string;
  summary?: string;
  payload?: Record<string, unknown>;
  categoryOverride?: SubmissionCategory | null;
  brandId?: string;
  recipientMailbox?: string;
}

export const SUBMISSION_CATEGORIES: readonly SubmissionCategory[] = [
  'client_lead',
  'vendor_subcontractor',
  'investor_partner',
  'outreach_spam',
  'internal_test',
] as const;

export const CATEGORY_LABELS: Record<SubmissionCategory, string> = {
  client_lead: 'Client Lead',
  vendor_subcontractor: 'Vendor / Subcontractor',
  investor_partner: 'Investor / Partner',
  outreach_spam: 'Outreach / Spam',
  internal_test: 'Internal Test',
};

export function isValidSubmissionCategory(value: unknown): value is SubmissionCategory {
  return typeof value === 'string' && (SUBMISSION_CATEGORIES as readonly string[]).includes(value);
}

export function isAutoAckEligibleCategory(category: SubmissionCategory): boolean {
  return (
    category === 'client_lead' ||
    category === 'vendor_subcontractor' ||
    category === 'investor_partner'
  );
}

function collectPayloadStrings(payload?: Record<string, unknown>): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const out: string[] = [];
  const skipKeys = new Set([
    'referenceImages',
    'referenceImageIds',
    'html',
    'securityScan',
    'attachments',
    'attachmentNames',
  ]);
  for (const [key, val] of Object.entries(payload)) {
    if (skipKeys.has(key)) continue;
    if (typeof val === 'string' && val.trim()) {
      out.push(val.trim());
    } else if (Array.isArray(val)) {
      for (const entry of val) {
        if (typeof entry === 'string' && entry.trim()) out.push(entry.trim());
      }
    }
  }
  return out;
}

function collectAttachmentNames(payload?: Record<string, unknown>): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const names: string[] = [];
  if (Array.isArray(payload.attachmentNames)) {
    for (const item of payload.attachmentNames) {
      if (typeof item === 'string' && item.trim()) names.push(item.trim());
    }
  }
  if (Array.isArray(payload.attachments)) {
    for (const item of payload.attachments) {
      if (typeof item === 'string' && item.trim()) {
        names.push(item.trim());
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const fname =
          typeof rec.filename === 'string'
            ? rec.filename
            : typeof rec.name === 'string'
              ? rec.name
              : '';
        if (fname.trim()) names.push(fname.trim());
      }
    }
  }
  return names;
}

function isThreatFinding(value: unknown): value is ThreatFinding {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.category === 'string' &&
    typeof r.severity === 'string' &&
    typeof r.code === 'string' &&
    typeof r.label === 'string' &&
    typeof r.evidence === 'string'
  );
}

function extractPersistedScans(payload?: Record<string, unknown>): ThreatAssessment[] {
  if (!payload || typeof payload !== 'object') return [];
  const scans: ThreatAssessment[] = [];

  const hydrateCompact = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const rec = raw as Record<string, unknown>;
    if (
      rec.verdict !== 'clean' &&
      rec.verdict !== 'suspicious' &&
      rec.verdict !== 'quarantined'
    ) {
      return;
    }
    const findings = Array.isArray(rec.findings) ? rec.findings.filter(isThreatFinding) : [];
    const riskScore = typeof rec.riskScore === 'number' && Number.isFinite(rec.riskScore) ? rec.riskScore : 0;
    scans.push({
      verdict: rec.verdict,
      riskScore,
      findings,
      scannedAt: typeof rec.scannedAt === 'string' ? rec.scannedAt : new Date().toISOString(),
      summary: typeof rec.summary === 'string' ? rec.summary : '',
      blockDownload: rec.verdict === 'quarantined',
      blockAutoAck: rec.verdict === 'quarantined' || rec.verdict === 'suspicious',
    });
  };

  hydrateCompact(payload.securityScan);
  if (Array.isArray(payload.attachments)) {
    for (const att of payload.attachments) {
      if (att && typeof att === 'object') {
        hydrateCompact((att as Record<string, unknown>).securityScan);
      }
    }
  }
  return scans;
}

function securityReasonTag(assessment: ThreatAssessment): string | null {
  if (!assessment.blockAutoAck) return null;
  const topLabel = assessment.findings[0]?.label || 'Threat detected';
  return assessment.verdict === 'quarantined'
    ? `Security quarantine: ${topLabel}`
    : `Security alert: ${topLabel}`;
}

function normalizeText(parts: Array<string | undefined | null>): string {
  return parts
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    .join(' \n ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function addReason(reasons: string[], reason: string) {
  if (!reasons.includes(reason)) reasons.push(reason);
}

function detectInternalTest(input: ClassifySubmissionInput, text: string, email: string, phone: string): string[] {
  const reasons: string[] = [];
  const digits = phone.replace(/\D/g, '');

  // NANP fictional 555-01xx range (e.g. 555-0199, 555-0100..0199) or all-zero placeholder
  if (
    /\b555[-.\s]?01\d{2}\b/.test(phone) ||
    /(^|[^0-9])55501\d{2}($|[^0-9])/.test(digits) ||
    /\b555[-.\s]?000[-.\s]?0000\b/.test(phone) ||
    /\b000[-.\s]?000[-.\s]?0000\b/.test(phone)
  ) {
    addReason(reasons, 'Test phone number (555-01xx)');
  }

  if (
    /@example\.(com|org|net)$/i.test(email) ||
    /^(test|qa|smoke|e2e|atlas|probe|synthetic)@(tayco\.llc|taycollc\.com|tayroofing\.org)$/i.test(email) ||
    /^(smoke|e2e|qa-probe|test-submission)[+._-]?.*@/i.test(email)
  ) {
    addReason(reasons, 'Test email address');
  }

  const testPhrases: Array<[RegExp, string]> = [
    [/\batlas\s*e2e\b/i, 'Atlas E2E probe'],
    [/\bverificacion\s+stalwart\b/i, 'Stalwart verification test'],
    [/\bsmoke\s*test\b/i, 'Smoke test marker'],
    [/\btest\s+submission\b/i, 'Test submission marker'],
    [/\bqa\s*probe\b/i, 'QA probe marker'],
    [/\be2e\s*test\b/i, 'E2E test marker'],
    [/\binternal\s*test\b/i, 'Internal test marker'],
    [/\bprueba\s+(interna|e2e|stalwart|smoke)\b/i, 'Internal test marker'],
    [/\bplaywright\s*test\b/i, 'Automated test marker'],
    [/\bsynthetic\s+only\b/i, 'Synthetic test fixture'],
  ];

  for (const [pattern, label] of testPhrases) {
    if (pattern.test(text)) {
      addReason(reasons, label);
    }
  }

  return reasons;
}

function detectOutreachSpam(text: string, email: string): { isSpam: boolean; reasons: string[]; score: number } {
  const reasons: string[] = [];
  let score = 0;

  const strongPatterns: Array<[RegExp, string, number]> = [
    [/\bchatgpt\s+search\b/i, 'AI / ChatGPT search pitch', 55],
    [/\bvisibility\s+gap\b/i, 'AI visibility gap pitch', 50],
    [/\bsearch\s+results\b/i, 'Search results pitch', 30],
    [/\b(seo|search\s+engine\s+optimization)\b/i, 'SEO outreach', 45],
    [/\bbacklinks?\b/i, 'Backlink outreach', 55],
    [/\bguest\s+post(ing|s)?\b/i, 'Guest post solicitation', 55],
    [/\blink\s+building\b/i, 'Link building pitch', 55],
    [/\bdigital\s+marketing\b/i, 'Digital marketing pitch', 50],
    [/\blead\s+generation\b/i, 'Lead generation pitch', 50],
    [/\bemail\s+them\s+over\b/i, 'Cold outreach CTA', 40],
    [/\bfree\s+(seo\s+|website\s+|marketing\s+)?audit\b/i, 'Free audit pitch', 50],
    [/\brank\s*#?1\b/i, 'Ranking guarantee pitch', 55],
    [/\bgoogle\s+rankings?\b/i, 'Google ranking pitch', 50],
    [/\bfirst\s+page\s+of\s+google\b/i, 'Google first-page pitch', 55],
    [/\bwe\s+noticed\s+your\s+website\b/i, 'Cold website pitch', 50],
    [/\bpromotional\b/i, 'Promotional solicitation', 40],
    [/\bunsubscribe\b/i, 'Bulk marketing footer', 45],
    [/\bboost\s+your\s+(traffic|rankings|visibility)\b/i, 'Traffic/visibility pitch', 50],
    [/\bai\s+(search|visibility)\b/i, 'AI visibility pitch', 45],
    [/\b(ppc|google\s+ads|social\s+media)\s+(management|agency|marketing)\b/i, 'Ad agency solicitation', 50],
    [/\bdomain\s+authority\b/i, 'SEO metric pitch', 50],
    [/\b(cold\s+outreach|outreach\s+campaign)\b/i, 'Cold outreach', 50],
    [/\b(full-?stack|full\s+stack|web|software|senior|mobile\s+app|react|next\.?js|shopify|wordpress)\s+developer\b/i, 'Developer solicitation', 55],
    [/\b(hire\s+a|dedicated)\s+developer\b/i, 'Developer hiring pitch', 55],
    [/\b(web|website|software|app|e-?commerce\s+platform)\s+development\b/i, 'Web/software development pitch', 50],
    [/\bdropshipping\s+platform\s+build\b/i, 'Platform build pitch', 55],
    [/\b(website\s+redesign|redesign\s+your\s+website|build\s+your\s+website|web\s+design\s+agency|website\s+design\s+services)\b/i, 'Website design/redesign pitch', 55],
    [/\bai\s+chatbot\b/i, 'AI chatbot solicitation', 50],
    [/\b(desarrollador(\s+web|\s+full-?stack)?|desarrollo\s+(de\s+paginas\s+web|web)|diseno\s+(de\s+paginas\s+web|de\s+sitio\s+web|web)|posicionamiento\s+seo|agencia\s+(digital|de\s+desarrollo)|mejorar\s+la\s+pagina)\b/i, 'Spanish web/dev agency pitch', 55],
    [/\b(business\s+consultant|business\s+consulting|management\s+consulting|strategy\s+consultant|growth\s+consultant|business\s+coach|executive\s+coaching|fractional\s+(cfo|coo|cmo)|consultor\s+de\s+negocios|consultoria\s+empresarial|asesoria\s+empresarial|coach\s+de\s+negocios)\b/i, 'Business consultant outreach', 50],
    [/\b((commercial|business|contractors?|general\s+liability|roofing)\s+insurance\s+quote|save\s+on\s+(your\s+)?(business|commercial)\s+insurance|lower\s+your\s+insurance|compare\s+(commercial\s+)?insurance\s+rates|cotizacion\s+de\s+seguro|ofrecemos\s+seguros(\s+comerciales)?)\b/i, 'Cold insurance offer', 55],
    [/\b(business\s+funding|working\s+capital|merchant\s+cash\s+advance|business\s+line\s+of\s+credit|revenue-?based\s+financing|same-?day\s+funding|funding\s+program(s)?|pre-?approved\s+for\s+(up\s+to\s+)?\$?\d|pre-?qualified\s+for\s+(up\s+to\s+)?\$?\d|programas?\s+de\s+fondeo|financiamiento\s+(empresarial|para\s+(tu|su)\s+negocio)|capital\s+de\s+trabajo|prestamo\s+comercial)\b/i, 'Business funding program pitch', 55],
  ];

  // Exempt legitimate wholesale/dealer/subcontractor and active-policy/legal correspondence
  const hasTradeProtection =
    /\b(wholesale|dealer\s+(account|program)|seller\s+application|invitation\s+to\s+bid|certificate\s+of\s+insurance|workers?\s*comp)\b/i.test(
      text,
    );
  const hasActivePolicyProtection =
    /\b(policy\s+(number|#|no\.|renewal|document)|active\s+policy|your\s+(current\s+)?policy|renewal\s+notice|declarations\s+page|certificate\s+holder|additional\s+insured|insurance\s+claim|claim\s+(number|#)|negligence\s+claim|legal\s+representation|document\s+expiration|exemption\s+form|billing\s+statement|payment\s+(received|confirmation)|auto-?pay)\b/i.test(
      text,
    );

  for (const [pattern, label, weight] of strongPatterns) {
    if (pattern.test(text)) {
      if (hasTradeProtection && weight <= 55 && /developer|development|website|platform|chatbot/i.test(label)) {
        continue;
      }
      if (hasActivePolicyProtection && /insurance|funding|consultant/i.test(label)) {
        continue;
      }
      score += weight;
      addReason(reasons, label);
    }
  }

  if (/(mkt|seo|marketing|outreach|growth|leads|agency|promo)\d*@(gmail|yahoo|outlook|hotmail)\.com$/i.test(email)) {
    score += 35;
    addReason(reasons, 'Generic marketing mailbox');
  }

  // Automated digest / alert / job-board / DMARC senders must never escalate to high-priority Client Leads
  if (
    /^(?:googlealerts-noreply|noreply-dmarc-support)@google\.com$/i.test(email) ||
    /^noreply@(?:glassdoor|redditmail)\.com$/i.test(email) ||
    /^(?:phil|alerts|seekerteam)@ziprecruiter\.com$/i.test(email) ||
    /\b(?:alerta\s+de\s+google:|google\s+alert\s*[-:]|report\s+domain:\s*[a-z0-9.-]+)\b/i.test(text)
  ) {
    score += 55;
    addReason(reasons, 'Automated alert / digest');
  }

  return { isSpam: score >= 45, reasons, score };
}

function detectVendorSignals(
  formKind: string,
  text: string,
  payload?: Record<string, unknown>,
): { matched: boolean; priority: SubmissionPriority; reasons: string[]; confidence: number } {
  const reasons: string[] = [];
  let matchScore = 0;
  let readinessScore = 0;

  if (formKind === 'vendor') {
    matchScore += 70;
    addReason(reasons, 'Vendor application form');
  }

  const vendorMatchPatterns: Array<[RegExp, string, number]> = [
    [/\bsub-?contractor(s|ing)?\b/i, 'Subcontractor inquiry', 45],
    [/\bvendor\s+(onboarding|application|registration|packet|list)\b/i, 'Vendor onboarding request', 50],
    [/\btrade\s+partner\b/i, 'Trade partner inquiry', 45],
    [/\b(coi|certificate\s+of\s+insurance)\b/i, 'COI / insurance documentation', 40],
    [/\bw-?9\b/i, 'W-9 tax documentation', 40],
    [/\bxactimate\b/i, 'Xactimate estimating capability', 40],
    [/\broofing\s+crews?\b/i, 'Roofing crew capacity', 45],
    [/\b(cleaning\s+services|post-?construction\s+cleaning|janitorial)\b/i, 'Commercial cleaning vendor', 45],
    [/\bgeneral\s+liability\b/i, 'General liability coverage', 35],
    [/\b(workers?\s*comp|umbrella\s+policy)\b/i, 'Commercial trade coverage', 35],
    [/\bapproved\s+vendor\b/i, 'Approved vendor list inquiry', 45],
    [/\b(our|my)\s+crews?\b/i, 'Crew capacity offered', 35],
  ];

  for (const [pattern, label, weight] of vendorMatchPatterns) {
    if (pattern.test(text)) {
      matchScore += weight;
      addReason(reasons, label);
    }
  }

  const readinessPatterns: Array<[RegExp, string, number]> = [
    [/\bcrews?\b/i, 'Active crews ready', 25],
    [/\bxactimate\b/i, 'Xactimate capable', 30],
    [/\b(general\s+liability|liability|umbrella)\b/i, 'Liability / umbrella insured', 25],
    [/\b24\/7\b/i, '24/7 rapid response', 25],
    [/\bcommercial\b/i, 'Commercial capability', 20],
    [/\b(insured|bonded)\b/i, 'Insured / bonded', 25],
    [/\b(dfw|dallas|fort\s+worth|texas|storm)\b/i, 'DFW / storm readiness', 20],
    [/\b(coo|director|vp|vice\s+president|president|operations\s+manager)\b/i, 'Executive / ops contact', 25],
  ];

  for (const [pattern, label, weight] of readinessPatterns) {
    if (pattern.test(text)) {
      readinessScore += weight;
      if (reasons.length < 4) addReason(reasons, label);
    }
  }

  if (payload) {
    const insured = payload.insured;
    if (insured === true || (typeof insured === 'string' && /^yes|true|fully/i.test(insured.trim()))) {
      readinessScore += 25;
      if (reasons.length < 4) addReason(reasons, 'Verified insured');
    }
    if (typeof payload.crewSize === 'string' && payload.crewSize.trim()) {
      readinessScore += 20;
    }
    if (typeof payload.licenseNumber === 'string' && payload.licenseNumber.trim()) {
      readinessScore += 20;
    }
  }

  // For estimate forms, require strong vendor onboarding evidence (>= 45) to reclassify as vendor
  const threshold = formKind === 'vendor' ? 60 : formKind === 'estimate' ? 45 : 35;
  const matched = matchScore >= threshold;
  const priority: SubmissionPriority = readinessScore >= 35 ? 'high' : 'medium';
  const confidence = Math.min(98, Math.max(70, matchScore + (priority === 'high' ? 10 : 0)));

  return { matched, priority, reasons, confidence };
}

function detectInvestorSignals(
  formKind: string,
  text: string,
  payload?: Record<string, unknown>,
): { matched: boolean; priority: SubmissionPriority; reasons: string[]; confidence: number } {
  const reasons: string[] = [];
  let matchScore = 0;
  let strengthScore = 0;

  if (formKind === 'investor') {
    matchScore += 70;
    addReason(reasons, 'Investor / property form');
  }

  const investorPatterns: Array<[RegExp, string, number, number]> = [
    [/\binvestor(s)?\b/i, 'Investor inquiry', 40, 20],
    [/\bcapital\b/i, 'Capital allocation inquiry', 35, 30],
    [/\bequity\b/i, 'Equity partnership interest', 40, 30],
    [/\b(joint\s+venture|\bjv\b)\b/i, 'Joint venture interest', 45, 30],
    [/\bpartnership\b/i, 'Strategic partnership', 30, 20],
    [/\bfunding\b/i, 'Project funding interest', 35, 30],
    [/\b(portfolio|multifamily|asset\s+partners?|real\s+estate\s+fund)\b/i, 'Portfolio / asset management', 30, 25],
  ];

  for (const [pattern, label, mWeight, sWeight] of investorPatterns) {
    if (pattern.test(text)) {
      matchScore += mWeight;
      strengthScore += sWeight;
      addReason(reasons, label);
    }
  }

  if (payload) {
    if (typeof payload.investmentRange === 'string' && payload.investmentRange.trim()) {
      strengthScore += 35;
      addReason(reasons, 'Investment range provided');
    }
    if (typeof payload.budget === 'string' && payload.budget.trim()) {
      strengthScore += 25;
    }
    if (typeof payload.portfolioSize === 'string' && payload.portfolioSize.trim()) {
      strengthScore += 25;
      addReason(reasons, 'Portfolio scale provided');
    }
    if (typeof payload.properties === 'string' && payload.properties.trim()) {
      strengthScore += 25;
      addReason(reasons, 'Multi-property scope');
    }
    if (typeof payload.company === 'string' && payload.company.trim()) {
      strengthScore += 20;
    }
  }

  const threshold = formKind === 'investor' ? 60 : 40;
  const matched = matchScore >= threshold;
  const priority: SubmissionPriority = strengthScore >= 35 ? 'high' : 'medium';
  const confidence = Math.min(97, Math.max(70, matchScore + (priority === 'high' ? 8 : 0)));

  return { matched, priority, reasons, confidence };
}

function classifyClientLead(
  formKind: string,
  input: ClassifySubmissionInput,
  text: string,
): { priority: SubmissionPriority; reasons: string[]; confidence: number } {
  const reasons: string[] = [];
  let priorityScore = 0;

  if (formKind === 'estimate') {
    addReason(reasons, 'Estimate request form');
  } else if (formKind === 'email') {
    addReason(reasons, 'Direct inbound email');
  } else {
    addReason(reasons, 'Website inquiry');
  }

  const highValuePatterns: Array<[RegExp, string, number]> = [
    [/\bcommercial\b/i, 'Commercial project', 35],
    [/\b(emergency|urgent|asap|immediate)\b/i, 'Urgent timeline', 40],
    [/\b(storm|hail|wind\s+damage)\b/i, 'Storm damage scope', 35],
    [/\b(active\s+leak|roof\s+leak|leaking|leak)\b/i, 'Active leak reported', 35],
    [/\b(roof\s+replacement|full\s+replacement|re-?roof|tpo|epdm|flat\s+roof|metal\s+roof)\b/i, 'Roof replacement scope', 35],
    [/\b(tenant\s+improvement|build-?out|renovation|remodel|turnkey)\b/i, 'Turnkey / buildout scope', 30],
    [/\b\d[\d,]*\s*(sq\.?\s*ft\.?|sqft|square\s+feet|sf)\b/i, 'Square footage specified', 30],
    [/\$\s*\d[\d,]*(k|m)?\b/i, 'Budget specified', 30],
  ];

  for (const [pattern, label, weight] of highValuePatterns) {
    if (pattern.test(text)) {
      priorityScore += weight;
      addReason(reasons, label);
    }
  }

  const payload = input.payload;
  if (payload) {
    if (typeof payload.sqft === 'number' && payload.sqft > 0) {
      priorityScore += 30;
      addReason(reasons, `${payload.sqft.toLocaleString()} sq ft scope`);
    }
    if (typeof payload.budgetIllustrationUsd === 'number' && payload.budgetIllustrationUsd > 0) {
      priorityScore += 30;
      addReason(reasons, 'Estimated budget attached');
    }
  }

  const hasPhone = Boolean(input.senderPhone && input.senderPhone.replace(/\D/g, '').length >= 7);
  const hasEmail = Boolean(input.senderEmail && input.senderEmail.includes('@'));
  const hasRichSummary = Boolean(input.summary && input.summary.trim().length >= 40);
  if (hasPhone && hasEmail && hasRichSummary) {
    priorityScore += 20;
    if (reasons.length < 4) addReason(reasons, 'Complete contact & scope');
  }

  const priority: SubmissionPriority = priorityScore >= 30 ? 'high' : 'medium';
  const confidence = priority === 'high' ? 91 : 82;
  return { priority, reasons, confidence };
}

function buildSuggestedReply(
  category: SubmissionCategory,
  input: ClassifySubmissionInput,
): SuggestedReply {
  const shortRef = (input.id || 'INQUIRY').slice(0, 8).toUpperCase();
  const recipientMailbox = (
    input.recipientMailbox ||
    (input.formKind === 'email'
      ? (typeof input.payload?.to === 'string' && input.payload.to.trim()) || input.location || ''
      : '')
  ).trim();
  const channel = resolveMailChannelForMailbox(
    recipientMailbox,
    input.brandId || (typeof input.payload?.brandId === 'string' ? input.payload.brandId : undefined),
  );
  const replyFromEmail = resolvePreferredReplyFromEmail(channel, recipientMailbox);
  const refTag = formatReferenceTag(channel, shortRef);
  const isDefaultTayco = channel.id === 'tayco';

  const rawName = (input.senderName || '').trim();
  const firstName = rawName ? rawName.split(/\s+/)[0] : 'there';
  const company = (
    (typeof input.payload?.businessName === 'string' && input.payload.businessName.trim()) ||
    (typeof input.payload?.company === 'string' && input.payload.company.trim()) ||
    input.companyOrType ||
    ''
  ).trim();
  const location = (input.location || '').trim();
  const inboundSubject =
    input.formKind === 'email' && typeof input.payload?.subject === 'string' && input.payload.subject.trim()
      ? input.payload.subject.trim()
      : '';

  const replyPrefix = (fallbackSubject: string) => {
    if (!inboundSubject) return fallbackSubject;
    const cleaned = inboundSubject.replace(/^re:\s*/i, '').trim();
    return `Re: ${cleaned} ${refTag}`;
  };

  if (category === 'vendor_subcontractor') {
    const entityLabel = company || rawName || 'Trade Partner';
    if (!isDefaultTayco) {
      const subject = replyPrefix(`${channel.shortLabel} Supplier & Partner Onboarding — ${entityLabel} ${refTag}`);
      const body = [
        `Hi ${firstName},`,
        '',
        `Thank you for reaching out to ${channel.displayName}${company ? ` on behalf of ${company}` : ''}. Our procurement and partner operations team is reviewing your information.`,
        '',
        'To help us evaluate your capabilities and catalog, please reply with:',
        '1. Company W-9 and primary fulfillment / warehouse locations',
        '2. Product lines, lead times, and wholesale/trade pricing terms',
        '3. Best point of contact for purchase orders and account coordination',
        '',
        'Once reviewed, our team will follow up with next steps.',
        '',
        'Best regards,',
        `${channel.displayName} Vendor Relations`,
        `${replyFromEmail} | ${channel.websiteUrl}`,
      ].join('\n');
      return { subject, body };
    }
    const subject = replyPrefix(`TAYCO Trade Partner Onboarding — ${entityLabel} ${refTag}`);
    const body = [
      `Hi ${firstName},`,
      '',
      `Thank you for reaching out to TAYCO LLC${company ? ` on behalf of ${company}` : ''}. We are actively expanding our vetted subcontractor and trade partner network and would like to start your onboarding review.`,
      '',
      'To add your team to our approved vendor roster, please reply with:',
      '1. Current Certificate of Insurance (COI) showing General Liability and Workers\' Compensation coverage',
      '2. Completed and signed W-9 form',
      '3. Primary service areas/states, core trades, and typical crew capacity',
      '4. Best dispatch contact for bid invitations and project mobilization',
      '',
      'Once received, our operations team will verify your packet and follow up with next steps.',
      '',
      'Best regards,',
      'TAYCO LLC Operations & Vendor Relations',
      'info@tayco.llc | https://tayco.llc',
    ].join('\n');
    return { subject, body };
  }

  if (category === 'investor_partner') {
    const entityLabel = company || rawName || 'Partnership Inquiry';
    if (!isDefaultTayco) {
      const subject = replyPrefix(`${channel.shortLabel} Strategic Partnership Inquiry — ${entityLabel} ${refTag}`);
      const body = [
        `Hi ${firstName},`,
        '',
        `Thank you for connecting with ${channel.displayName}${company ? ` regarding ${company}` : ''}. We appreciate your interest in exploring commercial supply and strategic partnership opportunities with our team.`,
        '',
        'Please share two or three times that work best for an introductory call over the next couple of business days.',
        '',
        'Best regards,',
        `${channel.displayName} Leadership Team`,
        `${replyFromEmail} | ${channel.websiteUrl}`,
      ].join('\n');
      return { subject, body };
    }
    const subject = replyPrefix(`TAYCO Executive Overview & Partnership — ${entityLabel} ${refTag}`);
    const body = [
      `Hi ${firstName},`,
      '',
      `Thank you for connecting with TAYCO LLC${company ? ` regarding ${company}` : ''}. We appreciate your interest in discussing turnkey execution and strategic partnership opportunities with our leadership team.`,
      '',
      'We would be glad to schedule a brief executive overview call to walk through our active markets, commercial & multifamily delivery capabilities, and alignment with your portfolio goals.',
      '',
      'Please let us know two or three times that work best for you over the next couple of business days.',
      '',
      'Best regards,',
      'TAYCO LLC Executive Team',
      'info@tayco.llc | https://tayco.llc',
    ].join('\n');
    return { subject, body };
  }

  if (category === 'client_lead') {
    const scopeLabel = company || (typeof input.payload?.projectType === 'string' ? input.payload.projectType : '') || (isDefaultTayco ? 'Project Estimate' : 'Supply Inquiry');
    if (!isDefaultTayco) {
      const subject = replyPrefix(`${channel.shortLabel} Quote & Order Inquiry — ${scopeLabel} ${refTag}`);
      const body = [
        `Hi ${firstName},`,
        '',
        `Thank you for contacting ${channel.displayName}. We have received your message (${refTag.replace(/^\[|\]$/g, '')}) at ${replyFromEmail} and our team is reviewing your request.`,
        '',
        'If you have specific item quantities, specifications, or delivery timelines, feel free to reply directly to this email so we can prepare a prompt quote and availability update.',
        '',
        'Best regards,',
        `${channel.displayName} Sales & Support`,
        `${replyFromEmail} | ${channel.websiteUrl}`,
      ].join('\n');
      return { subject, body };
    }
    const subject = replyPrefix(`TAYCO Project Estimate & Site Review — ${scopeLabel} ${refTag}`);
    const locationClause = location ? ` in ${location}` : '';
    const body = [
      `Hi ${firstName},`,
      '',
      `Thank you for contacting TAYCO LLC regarding your project${locationClause}. Our estimating team has received your inquiry (Ref: ${shortRef}) and is reviewing the scope details.`,
      '',
      'We would like to schedule a quick scoping call or on-site inspection to confirm measurements, timeline, and project requirements so we can prepare an accurate proposal.',
      '',
      'What day and time work best for a brief call? If you have site photos, plans, or target dates handy, feel free to reply directly to this email.',
      '',
      'Best regards,',
      'TAYCO LLC Estimating Team',
      'info@tayco.llc | https://tayco.llc',
    ].join('\n');
    return { subject, body };
  }

  if (category === 'outreach_spam') {
    const subject = replyPrefix(`Re: Your inquiry to ${channel.displayName} ${refTag}`);
    const body = [
      `Hi ${firstName},`,
      '',
      'Thank you for reaching out. We are not seeking external marketing, SEO, or promotional outreach services at this time.',
      '',
      'Regards,',
      channel.displayName,
    ].join('\n');
    return { subject, body };
  }

  return {
    subject: replyPrefix(`${channel.shortLabel} Internal Test Record ${refTag}`),
    body: `Internal QA/test record verified (${refTag.replace(/^\[|\]$/g, '')}). No external client action required.`,
  };
}

export function classifyWebsiteSubmission(input: ClassifySubmissionInput): SubmissionClassification {
  const formKind = (input.formKind || 'estimate').toLowerCase();
  const senderEmail = (input.senderEmail || '').trim().toLowerCase();
  const senderPhone = (input.senderPhone || '').trim();

  const payloadStrings = collectPayloadStrings(input.payload);
  const text = normalizeText([
    input.senderName,
    senderEmail,
    input.companyOrType,
    input.location,
    input.summary,
    ...payloadStrings,
  ]);

  const rawTextScan = scanTextThreat({
    subject:
      typeof input.payload?.subject === 'string'
        ? input.payload.subject
        : input.companyOrType,
    text: [input.summary, ...payloadStrings].filter(Boolean).join('\n'),
    html: typeof input.payload?.html === 'string' ? input.payload.html : undefined,
    senderEmail: input.senderEmail,
    senderName: input.senderName,
    attachmentNames: collectAttachmentNames(input.payload),
  });
  const persistedScans = extractPersistedScans(input.payload);
  const threatAssessment =
    persistedScans.length > 0
      ? mergeThreatAssessments([rawTextScan, ...persistedScans])
      : rawTextScan;
  const secTag = securityReasonTag(threatAssessment);

  let category: SubmissionCategory;
  let priority: SubmissionPriority;
  let confidencePct: number;
  let reasons: string[];

  // 1. Internal Test detection first
  const testReasons = detectInternalTest(input, text, senderEmail, senderPhone);
  if (testReasons.length > 0) {
    category = 'internal_test';
    priority = 'low';
    confidencePct = testReasons.length >= 2 ? 98 : 92;
    reasons = testReasons.slice(0, 4);
  } else {
    // 2. Outreach / Spam check BEFORE trusting formKind === 'estimate'
    const spam = detectOutreachSpam(text, senderEmail);
    if (spam.isSpam) {
      category = 'outreach_spam';
      priority = 'low';
      confidencePct = Math.min(99, 60 + Math.round(spam.score * 0.4));
      reasons = spam.reasons.slice(0, 4);
    } else {
      // 3. Vendor / Subcontractor
      const vendor = detectVendorSignals(formKind, text, input.payload);
      // 4. Investor / Partner
      const investor = detectInvestorSignals(formKind, text, input.payload);

      if (formKind === 'vendor' || (vendor.matched && formKind !== 'investor')) {
        category = 'vendor_subcontractor';
        priority = vendor.priority;
        confidencePct = vendor.confidence;
        reasons = vendor.reasons.slice(0, 4);
      } else if (formKind === 'investor' || investor.matched) {
        category = 'investor_partner';
        priority = investor.priority;
        confidencePct = investor.confidence;
        reasons = investor.reasons.slice(0, 4);
      } else {
        // 5. Client Lead
        const client = classifyClientLead(formKind, input, text);
        category = 'client_lead';
        priority = client.priority;
        confidencePct = client.confidence;
        reasons = client.reasons.slice(0, 4);
      }
    }
  }

  // Apply optional manual override while preserving transparency
  if (isValidSubmissionCategory(input.categoryOverride)) {
    const override = input.categoryOverride;
    let overridePriority = priority;
    if (override === 'outreach_spam' || override === 'internal_test') {
      overridePriority = 'low';
    } else if (override === 'vendor_subcontractor') {
      overridePriority = detectVendorSignals('vendor', text, input.payload).priority;
    } else if (override === 'investor_partner') {
      overridePriority = detectInvestorSignals('investor', text, input.payload).priority;
    } else if (override === 'client_lead') {
      overridePriority = classifyClientLead(formKind, input, text).priority;
    }

    const mergedReasons = [
      'Manual override',
      ...(secTag ? [secTag] : []),
      ...reasons.filter((r) => r !== 'Manual override' && r !== secTag),
    ].slice(0, 4);
    return {
      category: override,
      label: CATEGORY_LABELS[override],
      priority: overridePriority,
      confidencePct: 100,
      reasons: mergedReasons,
      isAutoAckEligible: threatAssessment.blockAutoAck ? false : isAutoAckEligibleCategory(override),
      suggestedReply: buildSuggestedReply(override, input),
      threatAssessment,
    };
  }

  const finalReasons = secTag
    ? [secTag, ...reasons.filter((r) => r !== secTag)].slice(0, 4)
    : reasons.slice(0, 4);

  return {
    category,
    label: CATEGORY_LABELS[category],
    priority,
    confidencePct,
    reasons: finalReasons,
    isAutoAckEligible: threatAssessment.blockAutoAck ? false : isAutoAckEligibleCategory(category),
    suggestedReply: buildSuggestedReply(category, input),
    threatAssessment,
  };
}
