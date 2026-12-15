import { NextResponse } from 'next/server';
import { AuthError, assertSameOrigin, requireActor, requireRole } from '@/lib/auth';
import { ErpError } from '@/lib/erp';
import { enforceAdminMailRateLimit } from '@/lib/mail-rate-limit';
import {
  issueDepartmentAccess,
  listDepartmentMailboxes,
  promoteAliasToDepartment,
  revokeDepartmentAccess,
  StalwartDirectoryError,
} from '@/lib/stalwart-directory';

export const runtime = 'nodejs';

const PRIVATE_NO_STORE = {
  'Cache-Control': 'private, no-store, max-age=0',
  Vary: 'Cookie',
} as const;

const MAX_BODY_BYTES = 32 * 1024;

async function parseLimitedJson(request: Request): Promise<Record<string, unknown>> {
  const lenHeader = request.headers.get('content-length');
  if (lenHeader) {
    const parsedLen = Number(lenHeader);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_BODY_BYTES) {
      throw new ErpError(413, 'Request payload too large.');
    }
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf-8') > MAX_BODY_BYTES) {
    throw new ErpError(413, 'Request payload too large.');
  }
  if (!raw.trim()) {
    throw new ErpError(400, 'Empty JSON request body.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ErpError(400, 'Malformed JSON request body.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ErpError(400, 'JSON payload must be an object.');
  }
  return parsed as Record<string, unknown>;
}

function asRequiredString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  if (typeof val !== 'string' || !val.trim()) {
    throw new ErpError(400, `Field "${key}" is required.`);
  }
  return val.trim();
}

function asOptionalString(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key];
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

function errorResponse(err: unknown): NextResponse {
  if (
    err instanceof AuthError ||
    err instanceof ErpError ||
    err instanceof StalwartDirectoryError
  ) {
    return NextResponse.json(
      { error: err.message },
      { status: err.status, headers: PRIVATE_NO_STORE },
    );
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  console.error('TAYCO admin mail-departments error:', message);
  return NextResponse.json(
    { error: 'Unable to complete department mailbox operation.' },
    { status: 500, headers: PRIVATE_NO_STORE },
  );
}

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const actor = await requireActor(request);
    requireRole(actor, ['admin']);
    const snapshot = await listDepartmentMailboxes();
    return NextResponse.json(snapshot, { status: 200, headers: PRIVATE_NO_STORE });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request);
    requireRole(actor, ['admin']);
    enforceAdminMailRateLimit(actor.id);

    const body = await parseLimitedJson(request);
    const action = asRequiredString(body, 'action');

    if (action === 'issue_access') {
      const result = await issueDepartmentAccess({
        departmentEmail: asRequiredString(body, 'departmentEmail'),
        loginLocalPart: asRequiredString(body, 'loginLocalPart'),
        displayName: asRequiredString(body, 'displayName'),
      });
      return NextResponse.json(result, { status: 201, headers: PRIVATE_NO_STORE });
    }

    if (action === 'revoke_access') {
      const removeLoginAlias =
        typeof body.removeLoginAlias === 'boolean' ? body.removeLoginAlias : true;
      const result = await revokeDepartmentAccess({
        departmentEmail: asRequiredString(body, 'departmentEmail'),
        credentialId: asRequiredString(body, 'credentialId'),
        removeLoginAlias,
      });
      return NextResponse.json(result, { status: 200, headers: PRIVATE_NO_STORE });
    }

    if (action === 'promote_alias') {
      const result = await promoteAliasToDepartment({
        aliasEmail: asRequiredString(body, 'aliasEmail'),
        displayName: asOptionalString(body, 'displayName'),
        oversightEmail: asOptionalString(body, 'oversightEmail'),
      });
      return NextResponse.json(result, { status: 201, headers: PRIVATE_NO_STORE });
    }

    throw new ErpError(400, `Unsupported action "${action}".`);
  } catch (err) {
    return errorResponse(err);
  }
}
