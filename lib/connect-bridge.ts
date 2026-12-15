import { createHmac } from 'node:crypto';

export interface BridgeDeliveryResult {
  delivered: boolean;
  status?: number;
  messageId?: string;
  channelId?: string;
  reason?: string;
}

export interface TayConnectLeadEvent {
  referenceId: string;
  kind: 'estimate' | 'investor' | 'vendor' | string;
  fullName?: string;
  businessName?: string;
  email?: string;
  phone?: string;
  projectType?: string;
  projectLocation?: string;
  projectDetails?: string;
}

export interface TayConnectSignatureEvent {
  envelopeId: string;
  title: string;
  status: string;
  signerName: string;
  signerEmail?: string;
  sha256?: string | null;
  pdfUrl?: string | null;
}

const BRIDGE_TIMEOUT_MS = 4_000;

function resolveBridgeConfig(): { origin: string; secret: string } | null {
  const rawOrigin = (
    process.env.TAYCO_CONNECT_ORIGIN ||
    process.env.TAYCO_CONNECT_PUBLIC_ORIGIN ||
    ''
  ).trim();
  const secret = (process.env.TAYCO_CONNECT_BRIDGE_SECRET || '').trim();
  if (!rawOrigin || !secret) return null;
  const origin = rawOrigin.replace(/\/+$/, '');
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { origin: parsed.origin, secret };
  } catch {
    return null;
  }
}

export function signBridgePayload(
  rawBody: string,
  secret: string,
  timestampMs = Date.now(),
): { signature: string; timestamp: string } {
  const timestamp = String(timestampMs);
  const digest = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return {
    signature: `sha256=${digest}`,
    timestamp,
  };
}

async function postBridgeEvent(
  pathname: string,
  payload: Record<string, unknown>,
): Promise<BridgeDeliveryResult> {
  const config = resolveBridgeConfig();
  if (!config) {
    return { delivered: false, reason: 'not_configured' };
  }

  const rawBody = JSON.stringify(payload);
  const { signature, timestamp } = signBridgePayload(rawBody, config.secret);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BRIDGE_TIMEOUT_MS);
  timer.unref?.();

  try {
    const response = await fetch(`${config.origin}${pathname}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tayco-Signature': signature,
        'X-Tayco-Timestamp': timestamp,
      },
      body: rawBody,
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        delivered: false,
        status: response.status,
        reason: `http_${response.status}`,
      };
    }

    let data: Record<string, unknown> | null = null;
    try {
      data = (await response.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }

    return {
      delivered: true,
      status: response.status,
      messageId: typeof data?.message_id === 'string' ? data.message_id : undefined,
      channelId: typeof data?.channel_id === 'string' ? data.channel_id : undefined,
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === 'AbortError';
    return {
      delivered: false,
      reason: isAbort ? 'timeout' : 'network_error',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function notifyTayConnectLead(
  event: TayConnectLeadEvent,
): Promise<BridgeDeliveryResult> {
  try {
    return await postBridgeEvent('/api/connect/bridge/lead-event', {
      referenceId: event.referenceId,
      kind: event.kind,
      fullName: event.fullName,
      businessName: event.businessName,
      email: event.email,
      phone: event.phone,
      projectType: event.projectType,
      projectLocation: event.projectLocation,
      projectDetails: event.projectDetails,
    });
  } catch {
    return { delivered: false, reason: 'unexpected_error' };
  }
}

export async function notifyTayConnectSignature(
  event: TayConnectSignatureEvent,
): Promise<BridgeDeliveryResult> {
  try {
    return await postBridgeEvent('/api/connect/bridge/signature-event', {
      envelopeId: event.envelopeId,
      title: event.title,
      status: event.status,
      signerName: event.signerName,
      signerEmail: event.signerEmail,
      sha256: event.sha256 ?? undefined,
      pdfUrl: event.pdfUrl ?? undefined,
    });
  } catch {
    return { delivered: false, reason: 'unexpected_error' };
  }
}
