import { ErpError } from '@/lib/erp';

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_SENDS = 30;

const adminMailTimestamps = new Map<string, number[]>();

export function resetAdminMailRateLimitForTests(): void {
  adminMailTimestamps.clear();
}

export function enforceAdminMailRateLimit(actorId: string): void {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (adminMailTimestamps.get(actorId) || []).filter((ts) => ts >= cutoff);
  if (recent.length >= RATE_LIMIT_MAX_SENDS) {
    throw new ErpError(
      429,
      'Outbound email limit reached (30 messages per 15 minutes). Please wait before sending more mail.',
    );
  }
  recent.push(now);
  adminMailTimestamps.set(actorId, recent);
}
