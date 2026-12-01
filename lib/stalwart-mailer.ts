import net from 'node:net';
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';

export type StalwartTlsMode = 'auto' | 'starttls' | 'tls' | 'none';

export interface StalwartConfig {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  tlsMode: StalwartTlsMode;
  from: string;
  ehloDomain: string;
  rejectUnauthorized: boolean;
  timeoutMs: number;
}

export interface Rfc5322Attachment {
  filename: string;
  contentType: string;
  content: Buffer;
}

export interface Rfc5322MessageInput {
  from?: string;
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  date?: Date | string;
  messageId?: string;
  headers?: Record<string, string>;
  attachments?: Rfc5322Attachment[];
}

export interface BuiltRfc5322Message {
  messageId: string;
  envelopeFrom: string;
  recipients: string[];
  raw: string;
}

export interface StalwartSendInput extends Rfc5322MessageInput {
  config?: Partial<StalwartConfig>;
}

export interface StalwartSendResult {
  accepted: true;
  provider: 'stalwart';
  messageId: string;
  queueId: string;
  response: string;
  recipients: string[];
  tlsUpgraded: boolean;
  raw?: string;
}

export interface MailerStatus {
  provider: 'stalwart' | 'resend' | 'none';
  stalwartConfigured: boolean;
  resendConfigured: boolean;
  host: string | null;
  port: number;
  tlsMode: StalwartTlsMode;
  authConfigured: boolean;
  from: string;
}

export class StalwartMailerError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'SMTP_ERROR',
    public readonly smtpCode?: number,
  ) {
    super(message);
    this.name = 'StalwartMailerError';
  }
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const CRLF_OR_NUL_RE = /[\r\n\0]/;
const HEADER_NAME_RE = /^[A-Za-z0-9-]+$/;
const RESERVED_HEADERS = new Set([
  'date',
  'message-id',
  'from',
  'to',
  'cc',
  'bcc',
  'reply-to',
  'subject',
  'mime-version',
  'content-type',
  'content-transfer-encoding',
]);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function sanitizeHeaderValue(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed || CRLF_OR_NUL_RE.test(trimmed)) {
    throw new StalwartMailerError(`Invalid ${label} header value.`, 'INVALID_HEADER');
  }
  return trimmed;
}

function encodeDisplayName(display: string): string {
  const clean = display
    .replace(/[\r\n\0<>"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
  if (!clean) return '';
  if (/^[\x20-\x7e]+$/.test(clean)) {
    return `"${clean}"`;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function extractAddress(raw: string, label: string): { headerValue: string; address: string } {
  const clean = sanitizeHeaderValue(raw, label);
  const bracketMatch = clean.match(/^(.*)<([^<>]+)>$/);
  const addr = (bracketMatch ? bracketMatch[2] : clean).trim().toLowerCase();
  if (!EMAIL_RE.test(addr) || addr.length > 254) {
    throw new StalwartMailerError(`Invalid ${label} email address.`, 'INVALID_EMAIL');
  }
  if (!bracketMatch) return { headerValue: addr, address: addr };
  const encodedDisplay = encodeDisplayName(bracketMatch[1]);
  const headerValue = encodedDisplay ? `${encodedDisplay} <${addr}>` : `<${addr}>`;
  return { headerValue, address: addr };
}

function wrapBase6476(buf: Buffer): string {
  const b64 = buf.toString('base64');
  if (!b64) return '';
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    chunks.push(b64.slice(i, i + 76));
  }
  return chunks.join('\r\n');
}

function sanitizeMimeFilename(raw: string): string {
  const cleaned = String(raw || '')
    .split(/[\\/]/)
    .pop()!
    .replace(/[\r\n\0"\\;<>]/g, '_')
    .trim()
    .slice(0, 140);
  return cleaned || 'attachment.bin';
}

function sanitizeMimeType(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .split(';')[0]
    .replace(/[\r\n\0]/g, '');
  return /^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/.test(clean) ? clean : 'application/octet-stream';
}

function formatRfc5322Date(input?: Date | string): string {
  const date = input === undefined ? new Date() : input instanceof Date ? input : new Date(input);
  if (!Number.isFinite(date.getTime())) {
    throw new StalwartMailerError('Invalid Date header value.', 'INVALID_DATE');
  }
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const dayName = WEEKDAYS[date.getUTCDay()];
  const day = pad2(date.getUTCDate());
  const month = MONTHS[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  const hours = pad2(date.getUTCHours());
  const minutes = pad2(date.getUTCMinutes());
  const seconds = pad2(date.getUTCSeconds());
  return `${dayName}, ${day} ${month} ${year} ${hours}:${minutes}:${seconds} +0000`;
}

function encodeSubjectHeader(subject: string): string {
  const clean = sanitizeHeaderValue(subject, 'Subject');
  if (/^[\x20-\x7e]+$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 25;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new StalwartMailerError('Invalid STALWART_SMTP_PORT value.', 'INVALID_CONFIG');
  }
  return parsed;
}

export function parseTlsMode(raw: string | undefined, port: number): StalwartTlsMode {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (!normalized || normalized === 'auto') {
    return port === 465 ? 'tls' : 'auto';
  }
  if (normalized === 'tls' || normalized === 'smtps' || normalized === 'implicit') return 'tls';
  if (normalized === 'starttls' || normalized === 'required' || normalized === '1' || normalized === 'true') {
    return port === 465 ? 'tls' : 'starttls';
  }
  if (normalized === 'none' || normalized === 'false' || normalized === '0' || normalized === 'plain') {
    return 'none';
  }
  throw new StalwartMailerError('Invalid STALWART_SMTP_TLS mode.', 'INVALID_CONFIG');
}

export function isStalwartConfigured(): boolean {
  const host = process.env.STALWART_SMTP_HOST?.trim();
  if (!host) return false;
  try {
    parsePort(process.env.STALWART_SMTP_PORT);
    parseTlsMode(process.env.STALWART_SMTP_TLS, parsePort(process.env.STALWART_SMTP_PORT));
    return true;
  } catch {
    return false;
  }
}

export function getMailerStatus(): MailerStatus {
  const host = process.env.STALWART_SMTP_HOST?.trim() || null;
  let port = 25;
  let tlsMode: StalwartTlsMode = 'auto';
  let validStalwart = Boolean(host);
  try {
    port = parsePort(process.env.STALWART_SMTP_PORT);
    tlsMode = parseTlsMode(process.env.STALWART_SMTP_TLS, port);
  } catch {
    validStalwart = false;
  }
  const stalwartConfigured = Boolean(host) && validStalwart;
  const resendConfigured = Boolean(
    process.env.RESEND_API_KEY && process.env.TAYCO_NOTIFY_EMAIL && process.env.TAYCO_EMAIL_FROM,
  );
  const authConfigured = Boolean(process.env.STALWART_SMTP_USER && process.env.STALWART_SMTP_PASS);
  const from = process.env.TAYCO_EMAIL_FROM?.trim() || 'noreply@taycollc.com';
  return {
    provider: stalwartConfigured ? 'stalwart' : resendConfigured ? 'resend' : 'none',
    stalwartConfigured,
    resendConfigured,
    host,
    port,
    tlsMode,
    authConfigured,
    from,
  };
}

function resolveStalwartConfig(overrides?: Partial<StalwartConfig>): StalwartConfig {
  const host = (overrides?.host ?? process.env.STALWART_SMTP_HOST ?? '').trim();
  if (!host || CRLF_OR_NUL_RE.test(host)) {
    throw new StalwartMailerError('Stalwart SMTP host is not configured.', 'SMTP_NOT_CONFIGURED');
  }
  const port = overrides?.port ?? parsePort(process.env.STALWART_SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new StalwartMailerError('Invalid Stalwart SMTP port.', 'INVALID_CONFIG');
  }
  const user = overrides?.user ?? process.env.STALWART_SMTP_USER?.trim() ?? undefined;
  const pass = overrides?.pass ?? process.env.STALWART_SMTP_PASS ?? undefined;
  if ((user && !pass) || (!user && pass)) {
    throw new StalwartMailerError('Both STALWART_SMTP_USER and STALWART_SMTP_PASS must be set together.', 'INVALID_CONFIG');
  }
  const tlsMode = overrides?.tlsMode ?? parseTlsMode(process.env.STALWART_SMTP_TLS, port);
  const from = (overrides?.from ?? process.env.TAYCO_EMAIL_FROM ?? 'noreply@taycollc.com').trim();
  const { address } = extractAddress(from, 'From');
  const domain = address.split('@')[1] || 'taycollc.com';
  const ehloDomain = sanitizeHeaderValue(
    overrides?.ehloDomain ?? process.env.STALWART_SMTP_EHLO_DOMAIN ?? domain,
    'EHLO domain',
  );
  const rejectUnauthorized =
    overrides?.rejectUnauthorized ?? process.env.STALWART_SMTP_REJECT_UNAUTHORIZED !== '0';
  const timeoutMs = overrides?.timeoutMs ?? 15_000;
  return { host, port, user, pass, tlsMode, from, ehloDomain, rejectUnauthorized, timeoutMs };
}

/**
 * Deterministically formats an RFC-5322 message with MIME headers and normalized CRLF line endings.
 */
export function buildRfc5322Message(input: Rfc5322MessageInput): BuiltRfc5322Message {
  const fromRaw = input.from ?? process.env.TAYCO_EMAIL_FROM ?? 'noreply@taycollc.com';
  const fromParsed = extractAddress(fromRaw, 'From');
  const toList = (Array.isArray(input.to) ? input.to : [input.to])
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (toList.length === 0) {
    throw new StalwartMailerError('At least one recipient email address is required.', 'INVALID_RECIPIENT');
  }
  const ccList = (input.cc === undefined ? [] : Array.isArray(input.cc) ? input.cc : [input.cc])
    .map((entry) => entry.trim())
    .filter(Boolean);
  const bccList = (input.bcc === undefined ? [] : Array.isArray(input.bcc) ? input.bcc : [input.bcc])
    .map((entry) => entry.trim())
    .filter(Boolean);

  const parsedTo = toList.map((entry) => extractAddress(entry, 'To'));
  const parsedCc = ccList.map((entry) => extractAddress(entry, 'Cc'));
  const parsedBcc = bccList.map((entry) => extractAddress(entry, 'Bcc'));

  const uniqueEnvelopeRecipients = [
    ...new Set([...parsedTo, ...parsedCc, ...parsedBcc].map((r) => r.address)),
  ];
  if (uniqueEnvelopeRecipients.length > 20) {
    throw new StalwartMailerError(
      'At most 20 total recipients are permitted per email message.',
      'TOO_MANY_RECIPIENTS',
    );
  }
  const domain = fromParsed.address.split('@')[1] || 'taycollc.com';

  let messageId: string;
  if (input.messageId !== undefined) {
    const cleanId = sanitizeHeaderValue(input.messageId, 'Message-ID');
    messageId = cleanId.startsWith('<') && cleanId.endsWith('>') ? cleanId : `<${cleanId}>`;
  } else {
    messageId = `<${randomUUID()}@${domain}>`;
  }

  const headerLines = [
    `Date: ${formatRfc5322Date(input.date)}`,
    `Message-ID: ${messageId}`,
    `From: ${fromParsed.headerValue}`,
    `To: ${parsedTo.map((r) => r.headerValue).join(', ')}`,
  ];

  if (parsedCc.length > 0) {
    headerLines.push(`Cc: ${parsedCc.map((r) => r.headerValue).join(', ')}`);
  }

  if (input.replyTo !== undefined) {
    const replyParsed = extractAddress(input.replyTo, 'Reply-To');
    headerLines.push(`Reply-To: ${replyParsed.headerValue}`);
  }

  const hasHtml = typeof input.html === 'string' && input.html.trim().length > 0;
  const attachments = Array.isArray(input.attachments) ? input.attachments : [];
  const hasAttachments = attachments.length > 0;
  const altBoundary = hasHtml ? `----=_TAYCO_ALT_${randomUUID().replaceAll('-', '')}` : '';
  const mixedBoundary = hasAttachments ? `----=_TAYCO_MIXED_${randomUUID().replaceAll('-', '')}` : '';

  headerLines.push(
    `Subject: ${encodeSubjectHeader(input.subject)}`,
    'MIME-Version: 1.0',
  );

  if (input.headers) {
    for (const [name, value] of Object.entries(input.headers)) {
      const cleanName = name.trim();
      if (!HEADER_NAME_RE.test(cleanName) || RESERVED_HEADERS.has(cleanName.toLowerCase())) {
        throw new StalwartMailerError(`Unsupported custom header "${name}".`, 'INVALID_HEADER');
      }
      headerLines.push(`${cleanName}: ${sanitizeHeaderValue(value, cleanName)}`);
    }
  }

  const normalizedBody = String(input.text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
  const buildTextOrAltPayload = (): { contentTypeHeader: string; bodyPart: string } => {
    if (!hasHtml) {
      return {
        contentTypeHeader: 'Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit',
        bodyPart: normalizedBody,
      };
    }
    const normalizedHtml = String(input.html ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
    const multipartAltBody = [
      `--${altBoundary}`,
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      normalizedBody,
      `--${altBoundary}`,
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      normalizedHtml,
      `--${altBoundary}--`,
    ].join('\r\n');
    return {
      contentTypeHeader: `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      bodyPart: multipartAltBody,
    };
  };

  const primary = buildTextOrAltPayload();
  let raw: string;

  if (!hasAttachments) {
    headerLines.push(primary.contentTypeHeader);
    raw = `${headerLines.join('\r\n')}\r\n\r\n${primary.bodyPart}`;
  } else {
    headerLines.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);
    const parts: string[] = [
      `--${mixedBoundary}`,
      primary.contentTypeHeader,
      '',
      primary.bodyPart,
    ];
    for (const att of attachments) {
      const safeName = sanitizeMimeFilename(att.filename);
      const safeType = sanitizeMimeType(att.contentType);
      parts.push(
        `--${mixedBoundary}`,
        `Content-Type: ${safeType}; name="${safeName}"`,
        `Content-Disposition: attachment; filename="${safeName}"`,
        'Content-Transfer-Encoding: base64',
        '',
        wrapBase6476(att.content),
      );
    }
    parts.push(`--${mixedBoundary}--`);
    raw = `${headerLines.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
  }

  return {
    messageId,
    envelopeFrom: fromParsed.address,
    recipients: uniqueEnvelopeRecipients,
    raw,
  };
}

/**
 * Applies RFC-5321 section 4.5.2 transparency (dot-stuffing) and guarantees trailing CRLF.
 */
export function dotStuffSmtpData(rawMessage: string): string {
  const normalized = rawMessage.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
  const stuffed = normalized
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
  return stuffed.endsWith('\r\n') ? stuffed : `${stuffed}\r\n`;
}

class SmtpSocketReader {
  private buffer = '';
  private readonly queuedLines: string[] = [];
  private readonly waiters: Array<{ resolve: (line: string) => void; reject: (err: Error) => void }> = [];
  private closedError: Error | null = null;
  private socket: net.Socket | tls.TLSSocket;

  constructor(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
    this.attach(socket);
  }

  private onData = (chunk: Buffer) => {
    this.buffer += chunk.toString('utf8');
    for (;;) {
      const idx = this.buffer.indexOf('\n');
      if (idx === -1) break;
      const line = this.buffer.slice(0, idx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(idx + 1);
      const waiter = this.waiters.shift();
      if (waiter) waiter.resolve(line);
      else this.queuedLines.push(line);
    }
  };

  private onError = (err: Error) => {
    this.failWaiters(new StalwartMailerError(`SMTP socket error: ${err.message}`, 'SMTP_SOCKET_ERROR'));
  };

  private onClose = () => {
    this.failWaiters(new StalwartMailerError('SMTP connection closed unexpectedly.', 'SMTP_CONNECTION_CLOSED'));
  };

  private failWaiters(err: Error) {
    if (!this.closedError) this.closedError = err;
    while (this.waiters.length > 0) {
      this.waiters.shift()!.reject(err);
    }
  }

  attach(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
    this.closedError = null;
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
  }

  detach() {
    this.socket.off('data', this.onData);
    this.socket.off('error', this.onError);
    this.socket.off('close', this.onClose);
  }

  nextLine(): Promise<string> {
    if (this.queuedLines.length > 0) {
      return Promise.resolve(this.queuedLines.shift()!);
    }
    if (this.closedError) {
      return Promise.reject(this.closedError);
    }
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  async readResponse(): Promise<{ code: number; lines: string[]; text: string }> {
    const lines: string[] = [];
    let code = 0;
    for (;;) {
      const line = await this.nextLine();
      const match = line.match(/^(\d{3})([- ])(.*)$/);
      if (!match) {
        throw new StalwartMailerError(`Malformed SMTP server response: ${line}`, 'SMTP_PROTOCOL_ERROR');
      }
      code = Number(match[1]);
      lines.push(match[3]);
      if (match[2] === ' ') break;
    }
    return { code, lines, text: lines.join('\n') };
  }
}

async function writeSocket(socket: net.Socket | tls.TLSSocket, payload: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const onErr = (err: Error) => {
      socket.off('error', onErr);
      reject(new StalwartMailerError(`SMTP write error: ${err.message}`, 'SMTP_WRITE_ERROR'));
    };
    socket.once('error', onErr);
    socket.write(payload, 'utf8', (err) => {
      socket.off('error', onErr);
      if (err) reject(new StalwartMailerError(`SMTP write error: ${err.message}`, 'SMTP_WRITE_ERROR'));
      else resolve();
    });
  });
}

async function sendCommand(
  socket: net.Socket | tls.TLSSocket,
  reader: SmtpSocketReader,
  command: string,
  expectedCodes: number[],
): Promise<{ code: number; lines: string[]; text: string }> {
  await writeSocket(socket, `${command}\r\n`);
  const resp = await reader.readResponse();
  if (!expectedCodes.includes(resp.code)) {
    throw new StalwartMailerError(
      `SMTP command failed (${resp.code}): ${resp.text || command.split(' ')[0]}`,
      'SMTP_REJECTED',
      resp.code,
    );
  }
  return resp;
}

function connectPlainSocket(host: string, port: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const onError = (err: Error) => {
      socket.destroy();
      reject(new StalwartMailerError(`Unable to connect to SMTP server: ${err.message}`, 'SMTP_CONNECT_ERROR'));
    };
    socket.once('error', onError);
    socket.once('connect', () => {
      socket.off('error', onError);
      resolve(socket);
    });
  });
}

function connectImplicitTls(host: string, port: number, rejectUnauthorized: boolean): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const servername = net.isIP(host) ? undefined : host;
    const socket = tls.connect({ host, port, ...(servername ? { servername } : {}), rejectUnauthorized });
    const onError = (err: Error) => {
      socket.destroy();
      reject(new StalwartMailerError(`Unable to establish TLS SMTP connection: ${err.message}`, 'SMTP_TLS_ERROR'));
    };
    socket.once('error', onError);
    socket.once('secureConnect', () => {
      socket.off('error', onError);
      resolve(socket);
    });
  });
}

function upgradeToStartTls(
  plainSocket: net.Socket,
  host: string,
  rejectUnauthorized: boolean,
): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const servername = net.isIP(host) ? undefined : host;
    const tlsSocket = tls.connect({
      socket: plainSocket,
      ...(servername ? { servername } : {}),
      rejectUnauthorized,
    });
    const onError = (err: Error) => {
      tlsSocket.destroy();
      reject(new StalwartMailerError(`STARTTLS handshake failed: ${err.message}`, 'SMTP_STARTTLS_FAILED'));
    };
    tlsSocket.once('error', onError);
    tlsSocket.once('secureConnect', () => {
      tlsSocket.off('error', onError);
      resolve(tlsSocket);
    });
  });
}

function parseQueueId(smtpText: string, fallbackMessageId: string): string {
  const match =
    smtpText.match(/queued\s+as\s+([A-Za-z0-9_.:@-]+)/i) ??
    smtpText.match(/\bid=([A-Za-z0-9_.:@-]+)/i);
  return match?.[1] || fallbackMessageId;
}

/**
 * Sends a sovereign RFC-5322 email directly to Stalwart Mail Server over RFC-5321 SMTP.
 */
export async function sendStalwartEmail(input: StalwartSendInput): Promise<StalwartSendResult> {
  const config = resolveStalwartConfig(input.config);
  const built = buildRfc5322Message({
    ...input,
    from: input.from ?? config.from,
  });

  const socketRef: { current: net.Socket | tls.TLSSocket | null } = { current: null };
  let timer: NodeJS.Timeout | null = null;

  const execution = async (): Promise<StalwartSendResult> => {
    let tlsUpgraded = config.tlsMode === 'tls';
    socketRef.current =
      config.tlsMode === 'tls'
        ? await connectImplicitTls(config.host, config.port, config.rejectUnauthorized)
        : await connectPlainSocket(config.host, config.port);

    const reader = new SmtpSocketReader(socketRef.current);
    const greeting = await reader.readResponse();
    if (greeting.code !== 220) {
      throw new StalwartMailerError(`Unexpected SMTP greeting (${greeting.code}): ${greeting.text}`, 'SMTP_GREETING_ERROR', greeting.code);
    }

    let ehlo = await sendCommand(socketRef.current, reader, `EHLO ${config.ehloDomain}`, [250]);
    const hasCap = (cap: string) =>
      ehlo.lines.some((line) => {
        const upper = line.trim().toUpperCase();
        return upper === cap || upper.startsWith(`${cap} `);
      });

    if (config.tlsMode !== 'tls' && config.tlsMode !== 'none') {
      const advertisedStartTls = hasCap('STARTTLS');
      if (config.tlsMode === 'starttls' && !advertisedStartTls) {
        throw new StalwartMailerError('SMTP server does not advertise required STARTTLS.', 'SMTP_STARTTLS_UNAVAILABLE');
      }
      if (advertisedStartTls) {
        await sendCommand(socketRef.current, reader, 'STARTTLS', [220]);
        reader.detach();
        const upgraded = await upgradeToStartTls(socketRef.current as net.Socket, config.host, config.rejectUnauthorized);
        socketRef.current = upgraded;
        reader.attach(upgraded);
        tlsUpgraded = true;
        ehlo = await sendCommand(socketRef.current, reader, `EHLO ${config.ehloDomain}`, [250]);
      }
    }

    if (config.user && config.pass) {
      const authToken = Buffer.from(`\0${config.user}\0${config.pass}`, 'utf8').toString('base64');
      const authResp = await sendCommand(socketRef.current, reader, `AUTH PLAIN ${authToken}`, [235, 334]);
      if (authResp.code === 334) {
        await sendCommand(socketRef.current, reader, authToken, [235]);
      }
    }

    await sendCommand(socketRef.current, reader, `MAIL FROM:<${built.envelopeFrom}>`, [250]);
    for (const recipient of built.recipients) {
      await sendCommand(socketRef.current, reader, `RCPT TO:<${recipient}>`, [250, 251]);
    }
    await sendCommand(socketRef.current, reader, 'DATA', [354]);
    await writeSocket(socketRef.current, `${dotStuffSmtpData(built.raw)}.\r\n`);
    const dataResp = await reader.readResponse();
    if (dataResp.code !== 250) {
      throw new StalwartMailerError(
        `SMTP DATA rejected (${dataResp.code}): ${dataResp.text}`,
        'SMTP_DATA_REJECTED',
        dataResp.code,
      );
    }

    try {
      await writeSocket(socketRef.current, 'QUIT\r\n');
      await Promise.race([
        reader.readResponse().catch(() => undefined),
        new Promise((r) => setTimeout(r, 250).unref()),
      ]);
    } catch {
      // Delivery already confirmed with 250 after DATA; QUIT teardown errors are non-fatal.
    }

    const queueId = parseQueueId(dataResp.text, built.messageId);
    return {
      accepted: true,
      provider: 'stalwart',
      messageId: built.messageId,
      queueId,
      response: dataResp.text,
      recipients: built.recipients,
      tlsUpgraded,
      raw: built.raw,
    };
  };

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      socketRef.current?.destroy();
      reject(new StalwartMailerError(`SMTP delivery timed out after ${config.timeoutMs}ms.`, 'SMTP_TIMEOUT'));
    }, config.timeoutMs);
    timer.unref();
  });

  try {
    return await Promise.race([execution(), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    socketRef.current?.destroy();
  }
}
