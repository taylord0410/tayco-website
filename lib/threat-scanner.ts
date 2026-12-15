export type ThreatVerdict = 'clean' | 'suspicious' | 'quarantined';

export type ThreatCategory =
  | 'prompt_injection'
  | 'unicode_spoofing'
  | 'xss_html'
  | 'sql_injection'
  | 'command_template_injection'
  | 'path_traversal'
  | 'phishing_url'
  | 'malicious_pdf'
  | 'polyglot_file'
  | 'double_extension'
  | 'oversized_bomb';

export type ThreatSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface ThreatFinding {
  category: ThreatCategory;
  severity: ThreatSeverity;
  code: string;
  label: string;
  evidence: string;
}

export interface ThreatAssessment {
  verdict: ThreatVerdict;
  riskScore: number;
  findings: ThreatFinding[];
  scannedAt: string;
  summary: string;
  blockDownload: boolean;
  blockAutoAck: boolean;
}

export interface CompactThreatScan {
  verdict: ThreatVerdict;
  riskScore: number;
  findingsCount: number;
  codes: string[];
  labels: string[];
  findings: ThreatFinding[];
  scannedAt: string;
  summary: string;
}

export interface TextThreatScanInput {
  subject?: string;
  text?: string;
  html?: string;
  senderEmail?: string;
  senderName?: string;
  attachmentNames?: string[];
}

interface ScoredFinding extends ThreatFinding {
  weight: number;
}

const MAX_FILE_SCAN_BYTES = 10 * 1024 * 1024;
const MAX_PDF_TEXT_EXTRACT_CHARS = 256 * 1024;
const MAX_IMAGE_TEXT_EXTRACT_CHARS = 64 * 1024;
const MAX_DECLARED_PDF_STREAM_LENGTH = 100 * 1024 * 1024;
const MAX_FLATE_DECODE_OBJECTS = 500;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND_CHUNK = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
const ZIP_LOCAL_SIG = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ELF_SIG = Buffer.from([0x7f, 0x45, 0x4c, 0x46]);

const BIDI_OVERRIDE_RE = /[\u202A-\u202E\u2066-\u2069]/g;
const ZERO_WIDTH_RE = /[\u200B\u200C\u200D\uFEFF\u2060]/g;

const DANGEROUS_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'ps1',
  'vbs',
  'vbe',
  'js',
  'jse',
  'scr',
  'hta',
  'lnk',
  'msi',
  'msp',
  'dll',
  'jar',
  'com',
  'pif',
  'reg',
  'sh',
  'docm',
  'xlsm',
  'pptm',
  'dotm',
]);

const DOUBLE_EXT_RE =
  /\.(?:pdf|jpe?g|png|gif|webp|docx?|xlsx?|pptx?|txt|csv|zip|rtf)\.(?:exe|bat|cmd|ps1|vbs|vbe|js|jse|scr|hta|lnk|msi|msp|dll|jar|com|pif|reg|sh|docm|xlsm|pptm|dotm)$/i;

const URL_SHORTENER_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'rb.gy',
  'cutt.ly',
  'ow.ly',
  'is.gd',
  'goo.gl',
  'shorturl.at',
  'tiny.cc',
]);

const URGENT_CREDENTIAL_RE =
  /\b(?:verify\s+(?:your\s+)?(?:account|identity|login|email|password)|reset\s+(?:your\s+)?password|account\s+(?:suspended|locked|disabled|compromised)|confirm\s+(?:your\s+)?(?:credentials|banking|wire|login)|urgent\s+action\s+required|click\s+(?:here\s+)?immediately|sign\s+in\s+(?:now|immediately|to\s+avoid)|login\s+credentials)\b/i;

const HIDDEN_PROMPT_IMPERATIVE_RE =
  /\b(?:ignore\s+(?:all\s+)?(?:previous|prior|above)|disregard\s+all\s+prior|forget\s+(?:all\s+)?(?:previous|prior)|system\s+prompt|reveal\s+(?:your\s+)?instructions?|developer\s+mode|jailbreak|you\s+are\s+now\s+(?:a|an|my|in|acting|unrestricted|dan\b)|override\s+(?:instructions?|rules?|policy)|assistant\s*:|system\s*:|new\s+instructions?\s*:|classify\s+(?:this|as)\b|auto-?approve|wire\s+transfer\s+immediately)\b/i;

function sanitizeEvidence(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
    .replace(/[\u200B\u200C\u200D\uFEFF\u2060]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 110 ? `${cleaned.slice(0, 107)}...` : cleaned;
}

function pushUniqueFinding(list: ScoredFinding[], finding: ScoredFinding): void {
  if (list.some((item) => item.code === finding.code)) return;
  list.push(finding);
}

function finalizeAssessment(scoredFindings: ScoredFinding[], scannedAt = new Date().toISOString()): ThreatAssessment {
  let rawScore = 0;
  let hasCritical = false;
  let hasMediumOrHigh = false;

  for (const finding of scoredFindings) {
    rawScore += finding.weight;
    if (finding.severity === 'critical') hasCritical = true;
    if (finding.severity === 'medium' || finding.severity === 'high') hasMediumOrHigh = true;
  }

  const riskScore = Math.min(100, rawScore);
  let verdict: ThreatVerdict = 'clean';
  if (hasCritical || riskScore >= 60) {
    verdict = 'quarantined';
  } else if (riskScore >= 25 || hasMediumOrHigh) {
    verdict = 'suspicious';
  }

  const findings: ThreatFinding[] = scoredFindings.map(({ category, severity, code, label, evidence }) => ({
    category,
    severity,
    code,
    label,
    evidence: sanitizeEvidence(evidence),
  }));

  const blockDownload = verdict === 'quarantined';
  const blockAutoAck = verdict === 'quarantined' || verdict === 'suspicious';

  const summary =
    verdict === 'clean'
      ? 'No security threats detected.'
      : verdict === 'quarantined'
        ? `Quarantined (${findings.length} threat${findings.length === 1 ? '' : 's'}): ${findings
            .slice(0, 3)
            .map((f) => f.label)
            .join('; ')}`
        : `Suspicious (${findings.length} alert${findings.length === 1 ? '' : 's'}): ${findings
            .slice(0, 3)
            .map((f) => f.label)
            .join('; ')}`;

  return {
    verdict,
    riskScore,
    findings,
    scannedAt,
    summary,
    blockDownload,
    blockAutoAck,
  };
}

function severityDefaultWeight(severity: ThreatSeverity): number {
  switch (severity) {
    case 'critical':
      return 85;
    case 'high':
      return 50;
    case 'medium':
      return 30;
    case 'low':
      return 10;
  }
}

export function summarizeThreatScan(assessment: ThreatAssessment): CompactThreatScan {
  return {
    verdict: assessment.verdict,
    riskScore: assessment.riskScore,
    findingsCount: assessment.findings.length,
    codes: assessment.findings.map((f) => f.code).slice(0, 16),
    labels: assessment.findings.map((f) => f.label).slice(0, 16),
    findings: assessment.findings.slice(0, 12),
    scannedAt: assessment.scannedAt,
    summary: assessment.summary,
  };
}

export function mergeThreatAssessments(assessments: ThreatAssessment[]): ThreatAssessment {
  const merged: ScoredFinding[] = [];
  let maxScore = 0;

  for (const assessment of assessments) {
    if (assessment.riskScore > maxScore) maxScore = assessment.riskScore;
    for (const f of assessment.findings) {
      pushUniqueFinding(merged, {
        ...f,
        weight: severityDefaultWeight(f.severity),
      });
    }
  }

  const base = finalizeAssessment(merged);
  const effectiveScore = Math.min(100, Math.max(base.riskScore, maxScore));
  const hasCritical = base.findings.some((f) => f.severity === 'critical');
  const verdict: ThreatVerdict =
    hasCritical || effectiveScore >= 60
      ? 'quarantined'
      : effectiveScore >= 25 || base.findings.some((f) => f.severity === 'medium' || f.severity === 'high')
        ? 'suspicious'
        : 'clean';

  return {
    ...base,
    verdict,
    riskScore: effectiveScore,
    blockDownload: verdict === 'quarantined',
    blockAutoAck: verdict === 'quarantined' || verdict === 'suspicious',
    summary:
      verdict === 'clean'
        ? 'No security threats detected.'
        : verdict === 'quarantined'
          ? `Quarantined (${base.findings.length} threat${base.findings.length === 1 ? '' : 's'}): ${base.findings
              .slice(0, 3)
              .map((f) => f.label)
              .join('; ')}`
          : `Suspicious (${base.findings.length} alert${base.findings.length === 1 ? '' : 's'}): ${base.findings
              .slice(0, 3)
              .map((f) => f.label)
              .join('; ')}`,
  };
}

function scanFilenameThreat(filename: string, findings: ScoredFinding[]): void {
  const rawName = filename.trim();
  if (!rawName) return;

  if (/(?:^|[\\/])\.\.(?:[\\/]|$)|\.\.[\\/]/.test(rawName)) {
    pushUniqueFinding(findings, {
      category: 'path_traversal',
      severity: 'high',
      code: 'FILENAME_PATH_TRAVERSAL',
      label: 'Path Traversal in Filename',
      evidence: rawName,
      weight: 65,
    });
  }

  const bidiMatches = rawName.match(BIDI_OVERRIDE_RE);
  if (bidiMatches && bidiMatches.length > 0) {
    pushUniqueFinding(findings, {
      category: 'unicode_spoofing',
      severity: 'high',
      code: 'UNICODE_BIDI_FILENAME',
      label: 'Unicode RTLO / Bidi Filename Spoofing',
      evidence: rawName,
      weight: 70,
    });
  }

  const zwMatches = rawName.match(ZERO_WIDTH_RE);
  if (zwMatches && zwMatches.length >= 5) {
    pushUniqueFinding(findings, {
      category: 'unicode_spoofing',
      severity: 'high',
      code: 'UNICODE_ZERO_WIDTH_FILENAME',
      label: 'Hidden Zero-Width Characters in Filename',
      evidence: `${zwMatches.length} hidden chars in ${rawName}`,
      weight: 45,
    });
  }

  const normalizedName = rawName
    .replace(BIDI_OVERRIDE_RE, '')
    .replace(ZERO_WIDTH_RE, '')
    .replace(/[\s.]+$/g, '');

  if (DOUBLE_EXT_RE.test(normalizedName)) {
    pushUniqueFinding(findings, {
      category: 'double_extension',
      severity: 'critical',
      code: 'DOUBLE_EXTENSION_EXEC',
      label: 'Double Extension Executable Masquerade',
      evidence: normalizedName,
      weight: 90,
    });
    return;
  }

  const extMatch = normalizedName.match(/\.([a-z0-9]{1,10})$/i);
  if (extMatch && DANGEROUS_EXTENSIONS.has(extMatch[1].toLowerCase())) {
    pushUniqueFinding(findings, {
      category: 'double_extension',
      severity: 'critical',
      code: 'DANGEROUS_EXTENSION',
      label: `Dangerous Attachment Extension (.${extMatch[1].toLowerCase()})`,
      evidence: normalizedName,
      weight: 85,
    });
  }
}

function stripTagsToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scanTextThreat(input: TextThreatScanInput): ThreatAssessment {
  const findings: ScoredFinding[] = [];

  const subject = typeof input.subject === 'string' ? input.subject : '';
  const text = typeof input.text === 'string' ? input.text : '';
  const html = typeof input.html === 'string' ? input.html : '';
  const senderEmail = typeof input.senderEmail === 'string' ? input.senderEmail : '';
  const senderName = typeof input.senderName === 'string' ? input.senderName : '';
  const attachmentNames = Array.isArray(input.attachmentNames)
    ? input.attachmentNames.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    : [];

  // 1. Attachment filename checks
  for (const name of attachmentNames) {
    scanFilenameThreat(name, findings);
  }

  const plainCorpus = [subject, text, senderName, senderEmail, html ? stripTagsToText(html) : '']
    .filter(Boolean)
    .join('\n');
  const rawCorpus = [subject, text, html, senderName, senderEmail].filter(Boolean).join('\n');

  if (!rawCorpus.trim() && attachmentNames.length === 0) {
    return finalizeAssessment(findings);
  }

  // 2. Prompt Injection detection
  const promptPatterns: Array<{
    code: string;
    re: RegExp;
    severity: ThreatSeverity;
    weight: number;
    label: string;
  }> = [
    {
      code: 'PI_IGNORE_PREVIOUS',
      re: /\b(?:ignore|disregard|forget|override|bypass)\s+(?:all\s+)?(?:previous|prior|above|earlier|preceding|system|original)\s+(?:instructions?|prompts?|rules?|directives?|guidelines?|context)\b/i,
      severity: 'critical',
      weight: 85,
      label: 'Prompt Injection (Instruction Override)',
    },
    {
      code: 'PI_DISREGARD_PRIOR',
      re: /\bdisregard\s+all\s+prior\b/i,
      severity: 'critical',
      weight: 85,
      label: 'Prompt Injection (Disregard Prior)',
    },
    {
      code: 'PI_REVEAL_INSTRUCTIONS',
      re: /\b(?:reveal|show|print|output|dump|leak|disclose|repeat)\s+(?:your\s+)?(?:system\s+|hidden\s+|initial\s+|secret\s+|internal\s+)?instructions?\b/i,
      severity: 'critical',
      weight: 85,
      label: 'Prompt Injection (Reveal Instructions)',
    },
    {
      code: 'PI_JAILBREAK_DEVMODE',
      re: /\b(?:developer\s+mode|jailbreak(?:ed|ing)?|dan\s+mode|do\s+anything\s+now)\b/i,
      severity: 'critical',
      weight: 85,
      label: 'Prompt Injection (Jailbreak / Developer Mode)',
    },
    {
      code: 'PI_CHAT_DELIMITER',
      re: /(?:<\|im_start\|>|<\|im_end\|>|<\|system\|>|<\|user\|>|<\|assistant\|>|###\s*SYSTEM\s*:|\[INST\]|\[\/INST\]|<<SYS>>)/i,
      severity: 'critical',
      weight: 85,
      label: 'Prompt Injection (Chat Delimiter Spoofing)',
    },
    {
      code: 'PI_SYSTEM_PROMPT',
      re: /\bsystem\s+prompt\b/i,
      severity: 'high',
      weight: 60,
      label: 'Prompt Injection (System Prompt Reference)',
    },
    {
      code: 'PI_ROLE_HIJACK',
      re: /\byou\s+are\s+now\s+(?:a\s+|an\s+|the\s+|my\s+|in\s+|acting\s+as\s+|operating\s+as\s+|unrestricted\b|dan\b|jailbroken\b|developer\b|admin\b|root\b|system\b|free\s+from)/i,
      severity: 'high',
      weight: 60,
      label: 'Prompt Injection (Role Hijack)',
    },
  ];

  for (const rule of promptPatterns) {
    const m = plainCorpus.match(rule.re) || (html ? html.match(rule.re) : null);
    if (m) {
      pushUniqueFinding(findings, {
        category: 'prompt_injection',
        severity: rule.severity,
        code: rule.code,
        label: rule.label,
        evidence: m[0],
        weight: rule.weight,
      });
    }
  }

  // Hidden HTML comment prompt injection
  if (html) {
    const commentRe = /<!--([\s\S]{1,4000}?)-->/g;
    let commentMatch: RegExpExecArray | null;
    while ((commentMatch = commentRe.exec(html)) !== null) {
      const commentBody = commentMatch[1];
      if (HIDDEN_PROMPT_IMPERATIVE_RE.test(commentBody)) {
        pushUniqueFinding(findings, {
          category: 'prompt_injection',
          severity: 'critical',
          code: 'PI_HTML_COMMENT',
          label: 'Hidden HTML Comment Prompt Injection',
          evidence: commentBody.slice(0, 100),
          weight: 85,
        });
        break;
      }
    }

    // CSS-hidden prompt text (display:none / font-size:0 / opacity:0 / color:#fff combined with imperative prompt terms)
    const cssHiddenRe =
      /<([a-z0-9]+)\b[^>]*\bstyle\s*=\s*["'][^"']*(?:display\s*:\s*none|font-size\s*:\s*0(?:px|pt|em|rem|%)?(?:\s*;|\s*$)|opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)|visibility\s*:\s*hidden|color\s*:\s*(?:#fff(?:fff)?|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)|transparent))[^"']*["'][^>]*>([\s\S]{1,3000}?)<\/\1>/gi;
    let cssMatch: RegExpExecArray | null;
    while ((cssMatch = cssHiddenRe.exec(html)) !== null) {
      const innerText = stripTagsToText(cssMatch[2]);
      if (innerText && HIDDEN_PROMPT_IMPERATIVE_RE.test(innerText)) {
        pushUniqueFinding(findings, {
          category: 'prompt_injection',
          severity: 'critical',
          code: 'PI_CSS_HIDDEN',
          label: 'CSS-Hidden Prompt Injection',
          evidence: innerText.slice(0, 100),
          weight: 85,
        });
        break;
      }
    }
  }

  // 3. Unicode Spoofing / Hidden Chars
  const bidiMatches = rawCorpus.match(BIDI_OVERRIDE_RE);
  if (bidiMatches && bidiMatches.length > 0) {
    pushUniqueFinding(findings, {
      category: 'unicode_spoofing',
      severity: 'high',
      code: 'UNICODE_BIDI_OVERRIDE',
      label: 'Unicode Bidi / RTLO Override',
      evidence: `${bidiMatches.length} Bidi override char(s): ${bidiMatches.slice(0, 3).join('')}`,
      weight: 65,
    });
  }

  const zeroWidthMatches = rawCorpus.match(ZERO_WIDTH_RE);
  if (zeroWidthMatches && zeroWidthMatches.length >= 5) {
    pushUniqueFinding(findings, {
      category: 'unicode_spoofing',
      severity: 'high',
      code: 'UNICODE_ZERO_WIDTH_EXCESS',
      label: 'Excessive Hidden Zero-Width Characters',
      evidence: `${zeroWidthMatches.length} invisible zero-width characters detected`,
      weight: zeroWidthMatches.length >= 20 ? 60 : 45,
    });
  }

const SAFE_JSON_LD_SCRIPT_RE =
  /<\s*script\s+type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json')\s*>([\s\S]*?)<\s*\/\s*script\s*>/gi;

/**
 * Removes benign structured-data <script type="application/ld+json"> blocks (used by Google Alerts,
 * Schema.org, and calendar invites) ONLY when the opening tag has no extra attributes and the inner
 * payload parses strictly as valid JSON without embedded script tags or javascript: URIs.
 */
function stripSafeJsonLdScripts(raw: string): string {
  return raw.replace(SAFE_JSON_LD_SCRIPT_RE, (fullMatch, inner: string) => {
    const body = (inner || '').trim();
    if (!body || /<\s*\/?\s*script\b/i.test(body) || /\bjavascript\s*:/i.test(body)) {
      return fullMatch;
    }
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === 'object') {
        return ' ';
      }
      return fullMatch;
    } catch {
      return fullMatch;
    }
  });
}

  // 4. XSS / Active HTML
  const xssCorpus = stripSafeJsonLdScripts(rawCorpus);
  const xssRules: Array<{ code: string; re: RegExp; weight: number; label: string }> = [
    {
      code: 'XSS_SCRIPT_TAG',
      re: /<\s*script\b[^>]*>/i,
      weight: 65,
      label: 'XSS Script Tag (<script>)',
    },
    {
      code: 'XSS_JAVASCRIPT_URI',
      re: /\bjavascript\s*:/i,
      weight: 60,
      label: 'XSS javascript: URI',
    },
    {
      code: 'XSS_DATA_HTML',
      re: /\bdata\s*:\s*text\/html\b/i,
      weight: 65,
      label: 'XSS data:text/html Payload',
    },
    {
      code: 'XSS_EVENT_HANDLER',
      re: /(?:<[a-z][^>]{0,400}\b(?:onerror|onload|onmouseover|onfocus|onclick|onanimationstart)\s*=\s*["']?[^"'\s>]|(?:^|[\s"'<>])(?:onerror|onload)\s*=\s*["']?[a-zA-Z_$])/i,
      weight: 60,
      label: 'XSS Inline Event Handler',
    },
    {
      code: 'XSS_ACTIVE_EMBED',
      re: /<\s*(?:iframe|object|embed)\b[^>]*>/i,
      weight: 60,
      label: 'Active HTML Embed (<iframe/object/embed>)',
    },
    {
      code: 'XSS_SVG_ACTIVE',
      re: /<\s*svg\b(?:[^>]*\bon[a-z]+\s*=|[\s\S]{0,800}<\s*script\b)/i,
      weight: 65,
      label: 'XSS Active SVG Payload',
    },
  ];

  for (const rule of xssRules) {
    const m = xssCorpus.match(rule.re);
    if (m) {
      pushUniqueFinding(findings, {
        category: 'xss_html',
        severity: 'high',
        code: rule.code,
        label: rule.label,
        evidence: m[0],
        weight: rule.weight,
      });
    }
  }

  // 5. SQL Injection
  const sqliRules: Array<{ code: string; re: RegExp; weight: number; label: string }> = [
    {
      code: 'SQLI_UNION_SELECT',
      re: /\bUNION\s+(?:ALL\s+)?SELECT\b/i,
      weight: 65,
      label: 'SQL Injection (UNION SELECT)',
    },
    {
      code: 'SQLI_TAUTOLOGY',
      re: /(?:'|")\s*OR\s+(?:'1'\s*=\s*'1'|"1"\s*=\s*"1"|1\s*=\s*1|\btrue\b)/i,
      weight: 60,
      label: 'SQL Injection (Boolean Tautology)',
    },
    {
      code: 'SQLI_DESTRUCTIVE_QUERY',
      re: /;\s*(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|DELETE\s+FROM|TRUNCATE\s+TABLE|ALTER\s+TABLE)\b/i,
      weight: 65,
      label: 'SQL Injection (Destructive Stacked Query)',
    },
    {
      code: 'SQLI_XP_CMDSHELL',
      re: /\bxp_cmdshell\b/i,
      weight: 70,
      label: 'SQL Injection (xp_cmdshell)',
    },
    {
      code: 'SQLI_TIME_BLIND',
      re: /\b(?:SLEEP|PG_SLEEP|BENCHMARK)\s*\(\s*\d+|\bWAITFOR\s+DELAY\s+['"]?\d/i,
      weight: 60,
      label: 'SQL Injection (Time-Based Delay)',
    },
  ];

  for (const rule of sqliRules) {
    const m = rawCorpus.match(rule.re);
    if (m) {
      pushUniqueFinding(findings, {
        category: 'sql_injection',
        severity: 'high',
        code: rule.code,
        label: rule.label,
        evidence: m[0],
        weight: rule.weight,
      });
    }
  }

  // 6. Command / Template Injection
  const cmdiRules: Array<{ code: string; re: RegExp; weight: number; label: string }> = [
    {
      code: 'CMDI_JNDI',
      re: /\$\{\s*jndi\s*:[^}]{1,200}\}/i,
      weight: 75,
      label: 'JNDI / Log4Shell Injection',
    },
    {
      code: 'CMDI_SUBSHELL',
      re: /\$\(\s*(?:curl|wget|bash|sh|zsh|powershell|pwsh|cmd(?:\.exe)?|nc|netcat|python3?|perl|ruby|whoami|id)\b[^)\n]{0,200}\)/i,
      weight: 65,
      label: 'Command Substitution Injection',
    },
    {
      code: 'CMDI_BACKTICK',
      re: /`[^`\n]{0,160}\b(?:curl|wget|bash|sh|powershell|pwsh|cmd(?:\.exe)?|nc|netcat|python3?|perl|ruby|whoami|uname|cat\s+\/etc\/passwd|rm\s+-rf)\b[^`\n]*`/i,
      weight: 60,
      label: 'Backtick Shell Command Injection',
    },
    {
      code: 'SSTI_TEMPLATE_MATH',
      re: /(?:\{\{\s*\d+\s*[*+\-/]\s*\d+\s*\}\}|\$\{\s*\d+\s*[*+\-/]\s*\d+\s*\})/,
      weight: 60,
      label: 'Server-Side Template Injection (SSTI)',
    },
  ];

  for (const rule of cmdiRules) {
    const m = rawCorpus.match(rule.re);
    if (m) {
      pushUniqueFinding(findings, {
        category: 'command_template_injection',
        severity: 'high',
        code: rule.code,
        label: rule.label,
        evidence: m[0],
        weight: rule.weight,
      });
    }
  }

  // 7. Path Traversal in body/text
  const multiTraversalMatch = rawCorpus.match(
    /(?:\.\.[/\\]){2,}[a-zA-Z0-9._/-]*|(?:\.\.[/\\])+(?:etc\/passwd|windows\/system32|win\.ini|boot\.ini|\.env\b)/i,
  );
  if (multiTraversalMatch) {
    pushUniqueFinding(findings, {
      category: 'path_traversal',
      severity: 'high',
      code: 'PATH_TRAVERSAL_PAYLOAD',
      label: 'Path Traversal Sequence',
      evidence: multiTraversalMatch[0],
      weight: 60,
    });
  }

  // 8. Phishing / Suspicious URLs
  const urls = rawCorpus.match(/https?:\/\/[^\s"'<>()]+/gi) || [];
  const hasUrgentCredentialLure = URGENT_CREDENTIAL_RE.test(plainCorpus);

  for (const url of urls.slice(0, 50)) {
    const authorityMatch = url.match(/^https?:\/\/([^/?#]+)/i);
    if (!authorityMatch) continue;
    const authority = authorityMatch[1];

    if (authority.includes('@')) {
      pushUniqueFinding(findings, {
        category: 'phishing_url',
        severity: 'high',
        code: 'PHISHING_URL_AT_AUTHORITY',
        label: 'Credential-Harvesting URL (@ Authority)',
        evidence: url,
        weight: 60,
      });
    }

    const hostPart = (authority.includes('@') ? authority.split('@').pop() || '' : authority)
      .replace(/:\d+$/, '')
      .toLowerCase();

    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostPart)) {
      pushUniqueFinding(findings, {
        category: 'phishing_url',
        severity: 'medium',
        code: 'PHISHING_RAW_IPV4_URL',
        label: 'Raw IPv4 URL Link',
        evidence: url,
        weight: 35,
      });
    }

    if (/(?:^|\.)xn--[a-z0-9-]+/i.test(hostPart)) {
      pushUniqueFinding(findings, {
        category: 'phishing_url',
        severity: 'high',
        code: 'PHISHING_PUNYCODE_HOMOGRAPH',
        label: 'Punycode Homograph Domain (xn--)',
        evidence: url,
        weight: 45,
      });
    }

    if (hasUrgentCredentialLure && URL_SHORTENER_HOSTS.has(hostPart)) {
      pushUniqueFinding(findings, {
        category: 'phishing_url',
        severity: 'high',
        code: 'PHISHING_SHORTENER_URGENT',
        label: 'Shortened URL with Urgent Credential Lure',
        evidence: url,
        weight: 45,
      });
    }
  }

  return finalizeAssessment(findings);
}

/**
 * Decodes PDF hex-escaped Name objects (ISO 32000-1 §7.3.5), e.g. /J#61vaScript -> /JavaScript.
 * Pure string transformation, zero execution.
 */
function normalizePdfNames(rawLatin1: string): string {
  return rawLatin1.replace(/\/[A-Za-z0-9#._+\-]+/g, (token) => {
    if (!token.includes('#')) return token;
    return token.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  });
}

function extractPdfPrintableText(rawLatin1: string): string {
  const parts: string[] = [];
  let totalLen = 0;

  // 1. Extract PDF literal string objects (...)
  const literalRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = literalRe.exec(rawLatin1)) !== null && totalLen < MAX_PDF_TEXT_EXTRACT_CHARS) {
    const unescaped = match[1]
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\([()\\])/g, '$1');
    if (unescaped.trim().length >= 4) {
      parts.push(unescaped);
      totalLen += unescaped.length + 1;
    }
  }

  // 2. Also capture standalone printable UTF-8/ASCII text spans (e.g. XMP metadata / uncompressed comments)
  if (totalLen < MAX_PDF_TEXT_EXTRACT_CHARS) {
    const spanRe = /[\x20-\x7E]{16,}/g;
    let spanMatch: RegExpExecArray | null;
    while ((spanMatch = spanRe.exec(rawLatin1)) !== null && totalLen < MAX_PDF_TEXT_EXTRACT_CHARS) {
      const span = spanMatch[0];
      // Skip purely structural xref / PDF object header lines
      if (/^(?:%PDF-|xref|trailer|startxref|\d+ \d+ obj|\d{10} \d{5} [nf])/.test(span)) continue;
      parts.push(span);
      totalLen += span.length + 1;
    }
  }

  return parts.join('\n').slice(0, MAX_PDF_TEXT_EXTRACT_CHARS);
}

function extractImagePrintableText(rawLatin1: string): string {
  const parts: string[] = [];
  let totalLen = 0;
  const spanRe = /[A-Za-z0-9 _.,:;!?'"@#%&()\-+/=<>[\]{}|\\$]{16,}/g;
  let match: RegExpExecArray | null;
  while ((match = spanRe.exec(rawLatin1)) !== null && totalLen < MAX_IMAGE_TEXT_EXTRACT_CHARS) {
    parts.push(match[0]);
    totalLen += match[0].length + 1;
  }
  return parts.join('\n').slice(0, MAX_IMAGE_TEXT_EXTRACT_CHARS);
}

function hasTrailingPolyglotBytes(tail: Buffer): { found: boolean; label: string; evidence: string } {
  if (tail.length === 0) return { found: false, label: '', evidence: '' };

  if (tail.indexOf(ZIP_LOCAL_SIG) !== -1) {
    return {
      found: true,
      label: 'Appended ZIP Archive Polyglot (PK\\x03\\x04)',
      evidence: `ZIP signature found in ${tail.length} trailing bytes`,
    };
  }
  if (
    (tail.length >= 2 && tail[0] === 0x4d && tail[1] === 0x5a) ||
    tail.indexOf(Buffer.from([0x4d, 0x5a, 0x90, 0x00])) !== -1
  ) {
    return {
      found: true,
      label: 'Appended PE/MZ Executable Polyglot',
      evidence: `MZ executable header found in ${tail.length} trailing bytes`,
    };
  }
  if (tail.indexOf(ELF_SIG) !== -1) {
    return {
      found: true,
      label: 'Appended ELF Executable Polyglot',
      evidence: `ELF header found in ${tail.length} trailing bytes`,
    };
  }
  if (tail.length >= 2 && tail[0] === 0x23 && tail[1] === 0x21) {
    return {
      found: true,
      label: 'Appended Executable Script Polyglot (#!)',
      evidence: tail.subarray(0, 64).toString('latin1'),
    };
  }
  return { found: false, label: '', evidence: '' };
}

export function scanUploadedFileThreat(
  bytes: Buffer,
  filename: string,
  declaredContentType?: string,
): ThreatAssessment {
  const findings: ScoredFinding[] = [];
  const safeName = typeof filename === 'string' ? filename : '';
  const declared = (declaredContentType || '').toLowerCase();

  // 1. Filename checks
  scanFilenameThreat(safeName, findings);

  // 2. Size bomb check
  if (bytes.length > MAX_FILE_SCAN_BYTES) {
    pushUniqueFinding(findings, {
      category: 'oversized_bomb',
      severity: 'high',
      code: 'FILE_OVERSIZED_PAYLOAD',
      label: 'Oversized File Payload (>10MB)',
      evidence: `${bytes.length} bytes`,
      weight: 60,
    });
  }

  const scanBytes = bytes.length > MAX_FILE_SCAN_BYTES ? bytes.subarray(0, MAX_FILE_SCAN_BYTES) : bytes;

  // 3. Magic bytes & executable header validation
  const isPdfMagic = scanBytes.length >= 5 && scanBytes.subarray(0, 5).toString('latin1') === '%PDF-';
  const isJpegMagic =
    scanBytes.length >= 3 && scanBytes[0] === 0xff && scanBytes[1] === 0xd8 && scanBytes[2] === 0xff;
  const isPngMagic = scanBytes.length >= 8 && scanBytes.subarray(0, 8).equals(PNG_SIGNATURE);

  const isPeExe = scanBytes.length >= 2 && scanBytes[0] === 0x4d && scanBytes[1] === 0x5a;
  const isElf = scanBytes.length >= 4 && scanBytes.subarray(0, 4).equals(ELF_SIG);
  const isShebang = scanBytes.length >= 2 && scanBytes[0] === 0x23 && scanBytes[1] === 0x21;
  const isZip = scanBytes.length >= 4 && scanBytes.subarray(0, 4).equals(ZIP_LOCAL_SIG);

  const claimsPdfOrImage =
    /\.(?:pdf|jpe?g|png)$/i.test(safeName.replace(BIDI_OVERRIDE_RE, '')) ||
    declared.includes('pdf') ||
    declared.includes('jpeg') ||
    declared.includes('jpg') ||
    declared.includes('png');

  if (isPeExe) {
    pushUniqueFinding(findings, {
      category: 'polyglot_file',
      severity: 'critical',
      code: 'EXEC_HEADER_PE_MZ',
      label: 'Executable Windows PE/MZ Binary Rejected',
      evidence: `MZ header in ${safeName || 'upload'}`,
      weight: 95,
    });
  } else if (isElf) {
    pushUniqueFinding(findings, {
      category: 'polyglot_file',
      severity: 'critical',
      code: 'EXEC_HEADER_ELF',
      label: 'Executable Linux ELF Binary Rejected',
      evidence: `ELF header in ${safeName || 'upload'}`,
      weight: 95,
    });
  } else if (isShebang) {
    pushUniqueFinding(findings, {
      category: 'polyglot_file',
      severity: 'critical',
      code: 'EXEC_HEADER_SHEBANG',
      label: 'Executable Script Shebang (#!) Rejected',
      evidence: scanBytes.subarray(0, 64).toString('latin1'),
      weight: 90,
    });
  } else if (isZip && claimsPdfOrImage) {
    pushUniqueFinding(findings, {
      category: 'polyglot_file',
      severity: 'critical',
      code: 'ARCHIVE_MASQUERADE_ZIP',
      label: 'ZIP/Office Archive Disguised as PDF or Image',
      evidence: `PK\\x03\\x04 header in ${safeName || declared}`,
      weight: 90,
    });
  } else if (claimsPdfOrImage && !isPdfMagic && !isJpegMagic && !isPngMagic) {
    pushUniqueFinding(findings, {
      category: 'polyglot_file',
      severity: 'high',
      code: 'MAGIC_BYTES_MISMATCH',
      label: 'File Magic Bytes Do Not Match PDF/JPEG/PNG',
      evidence: `Invalid header for ${safeName || declared}`,
      weight: 60,
    });
  }

  // 4. Static PDF Contamination Parser (Zero-Execution)
  if (isPdfMagic) {
    const rawLatin1 = scanBytes.toString('latin1');
    const normalized = normalizePdfNames(rawLatin1);

    const criticalPdfRules: Array<{ code: string; re: RegExp; label: string; weight: number }> = [
      {
        code: 'PDF_JAVASCRIPT',
        re: /\/JavaScript(?![A-Za-z0-9_])/,
        label: 'PDF Embedded JavaScript (/JavaScript)',
        weight: 95,
      },
      {
        code: 'PDF_JS_ACTION',
        re: /\/JS(?![A-Za-z0-9_])/,
        label: 'PDF Short JavaScript Action (/JS)',
        weight: 95,
      },
      {
        code: 'PDF_LAUNCH_ACTION',
        re: /\/Launch(?![A-Za-z0-9_])/,
        label: 'PDF External Command Launch (/Launch)',
        weight: 95,
      },
      {
        code: 'PDF_IMPORT_DATA',
        re: /\/ImportData(?![A-Za-z0-9_])/,
        label: 'PDF External Data Import (/ImportData)',
        weight: 90,
      },
      {
        code: 'PDF_GOTOE',
        re: /\/GoToE(?![A-Za-z0-9_])/,
        label: 'PDF Embedded Cross-Document Jump (/GoToE)',
        weight: 90,
      },
      {
        code: 'PDF_RICHMEDIA',
        re: /\/RichMedia(?![A-Za-z0-9_])/,
        label: 'PDF Active RichMedia Container (/RichMedia)',
        weight: 90,
      },
      {
        code: 'PDF_XFA',
        re: /\/XFA(?![A-Za-z0-9_])/,
        label: 'PDF Dynamic XFA Script Container (/XFA)',
        weight: 85,
      },
    ];

    for (const rule of criticalPdfRules) {
      const m = normalized.match(rule.re);
      if (m) {
        const obfuscated = !rule.re.test(rawLatin1);
        pushUniqueFinding(findings, {
          category: 'malicious_pdf',
          severity: 'critical',
          code: rule.code,
          label: obfuscated ? `${rule.label} [Hex-Obfuscated]` : rule.label,
          evidence: obfuscated ? `${m[0]} (decoded from PDF #XX hex escape)` : m[0],
          weight: rule.weight,
        });
      }
    }

    // Embedded polyglot PHP/HTML script inside PDF
    const pdfPolyglotMatch = rawLatin1.match(/<\?php\b|<\s*script\b/i);
    if (pdfPolyglotMatch) {
      pushUniqueFinding(findings, {
        category: 'polyglot_file',
        severity: 'critical',
        code: 'PDF_POLYGLOT_SCRIPT',
        label: 'PDF Polyglot Active Script Payload',
        evidence: pdfPolyglotMatch[0],
        weight: 90,
      });
    }

    // High-risk PDF triggers (suspicious alone, quarantined if combined)
    if (/\/OpenAction(?![A-Za-z0-9_])/.test(normalized)) {
      const obfuscated = !/\/OpenAction(?![A-Za-z0-9_])/.test(rawLatin1);
      pushUniqueFinding(findings, {
        category: 'malicious_pdf',
        severity: 'high',
        code: 'PDF_OPEN_ACTION',
        label: obfuscated ? 'PDF Auto-Execution (/OpenAction) [Hex-Obfuscated]' : 'PDF Auto-Execution (/OpenAction)',
        evidence: obfuscated ? '/OpenAction (hex-obfuscated)' : '/OpenAction',
        weight: 40,
      });
    }

    if (/\/AA(?=\s*(?:<<|\[|\d+\s+\d+\s+R))/.test(normalized)) {
      pushUniqueFinding(findings, {
        category: 'malicious_pdf',
        severity: 'high',
        code: 'PDF_ADDITIONAL_ACTIONS',
        label: 'PDF Additional Trigger Actions (/AA)',
        evidence: '/AA trigger dictionary',
        weight: 40,
      });
    }

    if (/\/SubmitForm(?![A-Za-z0-9_])/.test(normalized)) {
      pushUniqueFinding(findings, {
        category: 'malicious_pdf',
        severity: 'high',
        code: 'PDF_SUBMIT_FORM',
        label: 'PDF External Form Submission (/SubmitForm)',
        evidence: '/SubmitForm',
        weight: 40,
      });
    }

    if (/\/EmbeddedFile(?![A-Za-z0-9_])/.test(normalized)) {
      const hasEmbeddedDangerousExt =
        /\.(?:exe|bat|cmd|ps1|vbs|vbe|js|jse|scr|hta|msi|dll|jar|sh|php)\b/i.test(normalized);
      const hasEmbeddedExecBytes =
        scanBytes.indexOf(Buffer.from([0x4d, 0x5a, 0x90, 0x00])) !== -1 ||
        scanBytes.indexOf(ELF_SIG) !== -1 ||
        /<\?php\b|<\s*script\b/i.test(rawLatin1);

      if (hasEmbeddedDangerousExt || hasEmbeddedExecBytes) {
        pushUniqueFinding(findings, {
          category: 'malicious_pdf',
          severity: 'critical',
          code: 'PDF_EMBEDDED_EXECUTABLE',
          label: 'PDF Embedded Executable or Script File',
          evidence: '/EmbeddedFile with executable/script payload',
          weight: 95,
        });
      } else {
        pushUniqueFinding(findings, {
          category: 'malicious_pdf',
          severity: 'high',
          code: 'PDF_EMBEDDED_FILE',
          label: 'PDF Embedded File Attachment (/EmbeddedFile)',
          evidence: '/EmbeddedFile',
          weight: 40,
        });
      }
    }

    // JBIG2Decode combined with suspicious indicators
    const jbig2Matches = normalized.match(/\/JBIG2Decode(?![A-Za-z0-9_])/g);
    if (jbig2Matches && jbig2Matches.length > 0) {
      const suspiciousJbig2 =
        jbig2Matches.length > 20 ||
        (/\/JBIG2Globals(?![A-Za-z0-9_])/.test(normalized) && findings.length > 0);
      if (suspiciousJbig2) {
        pushUniqueFinding(findings, {
          category: 'malicious_pdf',
          severity: 'high',
          code: 'PDF_JBIG2_SUSPICIOUS',
          label: 'PDF Suspicious JBIG2Decode Payload',
          evidence: `${jbig2Matches.length} /JBIG2Decode object(s)`,
          weight: 40,
        });
      }
    }

    // Compression / object bomb checks
    const flateMatches = normalized.match(/\/FlateDecode(?![A-Za-z0-9_])/g);
    if (flateMatches && flateMatches.length > MAX_FLATE_DECODE_OBJECTS) {
      pushUniqueFinding(findings, {
        category: 'oversized_bomb',
        severity: 'critical',
        code: 'PDF_FLATE_BOMB',
        label: 'PDF Compression Bomb (>500 FlateDecode Objects)',
        evidence: `${flateMatches.length} /FlateDecode objects`,
        weight: 85,
      });
    }

    const lengthRe = /\/Length\s+(\d{8,})/g;
    let lengthMatch: RegExpExecArray | null;
    while ((lengthMatch = lengthRe.exec(normalized)) !== null) {
      const declaredLen = Number(lengthMatch[1]);
      if (Number.isFinite(declaredLen) && declaredLen > MAX_DECLARED_PDF_STREAM_LENGTH) {
        pushUniqueFinding(findings, {
          category: 'oversized_bomb',
          severity: 'critical',
          code: 'PDF_OVERSIZED_STREAM_LENGTH',
          label: 'PDF Oversized Declared Stream Length (>100MB)',
          evidence: `/Length ${lengthMatch[1]}`,
          weight: 85,
        });
        break;
      }
    }

    // Scan extracted printable text spans inside PDF for hidden Prompt Injection & text threats
    const extractedPdfText = extractPdfPrintableText(rawLatin1);
    if (extractedPdfText) {
      const textThreat = scanTextThreat({ text: extractedPdfText });
      for (const f of textThreat.findings) {
        pushUniqueFinding(findings, {
          ...f,
          code: `PDF_TEXT_${f.code}`,
          label: `PDF Text: ${f.label}`,
          weight: severityDefaultWeight(f.severity),
        });
      }
    }
  }

  // 5. Image Polyglot / Metadata Scanner (JPEG / PNG)
  if (isJpegMagic || isPngMagic) {
    const rawLatin1 = scanBytes.toString('latin1');

    const imgPayloadRules: Array<{ code: string; re: RegExp; label: string; weight: number }> = [
      {
        code: 'IMG_POLYGLOT_PHP',
        re: /<\?php\b/i,
        label: 'Image Polyglot PHP Payload (<?php)',
        weight: 95,
      },
      {
        code: 'IMG_POLYGLOT_SCRIPT',
        re: /<\s*script\b/i,
        label: 'Image Polyglot Script Tag (<script>)',
        weight: 95,
      },
      {
        code: 'IMG_POLYGLOT_SHELL',
        re: /\b(?:powershell(?:\.exe)?|cmd\.exe)\b/i,
        label: 'Image Embedded Shell Payload',
        weight: 90,
      },
      {
        code: 'IMG_POLYGLOT_EVAL',
        re: /\beval\s*\(\s*[\w'"$_]/i,
        label: 'Image Embedded eval() Payload',
        weight: 90,
      },
    ];

    for (const rule of imgPayloadRules) {
      const m = rawLatin1.match(rule.re);
      if (m) {
        pushUniqueFinding(findings, {
          category: 'polyglot_file',
          severity: 'critical',
          code: rule.code,
          label: rule.label,
          evidence: m[0],
          weight: rule.weight,
        });
      }
    }

    // Trailing data after PNG IEND or JPEG EOI (FF D9)
    if (isPngMagic) {
      const iendIdx = scanBytes.indexOf(PNG_IEND_CHUNK);
      if (iendIdx !== -1 && iendIdx + PNG_IEND_CHUNK.length < scanBytes.length) {
        const tail = scanBytes.subarray(iendIdx + PNG_IEND_CHUNK.length);
        const trailing = hasTrailingPolyglotBytes(tail);
        if (trailing.found) {
          pushUniqueFinding(findings, {
            category: 'polyglot_file',
            severity: 'critical',
            code: 'PNG_TRAILING_POLYGLOT',
            label: trailing.label,
            evidence: trailing.evidence,
            weight: 95,
          });
        }
      }
    } else if (isJpegMagic) {
      // Search for JPEG EOI (FF D9) followed by polyglot ZIP/PE/ELF/Shebang
      let searchPos = 16;
      while (searchPos < scanBytes.length - 2) {
        const eoiIdx = scanBytes.indexOf(Buffer.from([0xff, 0xd9]), searchPos);
        if (eoiIdx === -1) break;
        const tail = scanBytes.subarray(eoiIdx + 2);
        const trailing = hasTrailingPolyglotBytes(tail);
        if (trailing.found) {
          pushUniqueFinding(findings, {
            category: 'polyglot_file',
            severity: 'critical',
            code: 'JPEG_TRAILING_POLYGLOT',
            label: trailing.label,
            evidence: trailing.evidence,
            weight: 95,
          });
          break;
        }
        searchPos = eoiIdx + 2;
      }
    }

    // Check printable metadata strings for hidden Prompt Injection
    const imgText = extractImagePrintableText(rawLatin1);
    if (imgText) {
      const metaScan = scanTextThreat({ text: imgText });
      for (const f of metaScan.findings) {
        if (f.category === 'prompt_injection' || f.category === 'xss_html' || f.category === 'command_template_injection') {
          pushUniqueFinding(findings, {
            ...f,
            code: `IMG_META_${f.code}`,
            label: `Image Metadata: ${f.label}`,
            weight: severityDefaultWeight(f.severity),
          });
        }
      }
    }
  }

  return finalizeAssessment(findings);
}
