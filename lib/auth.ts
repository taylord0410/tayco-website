import { requiredSecret } from './required-secret';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sealData, unsealData } from 'iron-session';
import { appendReviewAudit,ReviewAuditError } from './review-audit';
import { rememberReviewAuditContext } from './review-request-audit';
import { installReviewSchema, ReviewGrantError, REVIEW_TTL_MS, GUEST_NO_EXPIRY_MS, createReviewInvitation, rotateReviewInvitation, revokeReviewInvitation, claimReviewGrant, reviewForSession, latestClaimedReview, claimPendingGuestReviewIfNeeded, type ReviewAccess } from './review-grants';

import {insurerPolicy,insurerRouteAllowed,parseInsurerPolicy,readInsurerFile,readInsurerSource,InsurerReviewError} from './insurer-review-policy';
export type AuthRole = 'admin' | 'staff' | 'client' | 'vendor' | 'guest';
export interface Actor { id: string; email: string; role: AuthRole; tenantId: string; projectIds: string[]; vendorId?: string; review?: ReviewAccess }
type UserRow = { id: string; email: string; password_hash: string; role: AuthRole; tenant_id: string; project_ids: string; vendor_id: string | null; disabled: number };
type InviteRow = { id: string; token_hash: string; email: string; role: AuthRole; tenant_id: string; project_ids: string; vendor_id: string | null; expires_at: number; revoked_at: number | null; accepted_at: number | null; review_grant_id: string | null };
export class AuthError extends Error { constructor(message: string, public status = 401, public reasonCode?: string) { super(message); this.name = 'AuthError'; } }
export const SESSION_COOKIE = 'tayco_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
/** Accounts that are permanently blocked (lowercase). Seeding re-applies the block on every start. */
export const BLOCKED_EMAILS: readonly string[] = ['harper@tayco.llc'];
export const isBlockedEmail = (email: unknown) => typeof email === 'string' && BLOCKED_EMAILS.includes(email.trim().toLowerCase());
// OWASP's 32 MiB configuration balances password cost and the small site's memory budget.
const passwordKey = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key)));
const digest = (s: string) => createHash('sha256').update(s).digest('hex');

const roleConstraint = /CHECK\s*\(\s*role\s+IN\s*\(([^)]*)\)\s*\)/i;
function userSchema(db: DatabaseSync) { return (db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='auth_users'").get() as { sql: string }).sql; }
function migrateGuestRole(db: DatabaseSync) {
  const needsMigration = (sql: string) => {
    const roles = sql.match(roleConstraint)?.[1];
    if (!roles) throw new Error('The account role constraint is unavailable; no account migration was applied.');
    return !/['"]guest['"]/i.test(roles);
  };
  if (!needsMigration(userSchema(db))) return;
  // SQLite requires FK enforcement to be suspended before opening the rebuild transaction.
  // Keep the original table name for child references; never rename the old parent table.
  db.exec('PRAGMA foreign_keys=OFF');
  let active = false;
  try {
    db.exec('BEGIN IMMEDIATE'); active = true;
    const sql = userSchema(db);
    // Another connection may have completed the migration while this one waited for the lock.
    if (needsMigration(sql)) {
      const dependents = db.prepare("SELECT sql FROM sqlite_schema WHERE tbl_name='auth_users' AND type IN ('index','trigger') AND sql IS NOT NULL").all() as { sql: string }[];
      const expanded = sql.replace(roleConstraint, (_match, roles: string) => `CHECK(role IN (${roles},'guest'))`);
      db.exec(`CREATE TABLE auth_users_guest_migration${expanded.slice(expanded.indexOf('('))}`);
      db.exec('INSERT INTO auth_users_guest_migration SELECT * FROM auth_users; DROP TABLE auth_users; ALTER TABLE auth_users_guest_migration RENAME TO auth_users');
      for (const dependent of dependents) db.exec(dependent.sql);
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Account migration failed its foreign-key check; the previous accounts were restored.');
    }
    db.exec('COMMIT'); active = false;
  } catch (error) {
    if (active) db.exec('ROLLBACK');
    throw error;
  } finally { db.exec('PRAGMA foreign_keys=ON'); }
}
let railwayAccountsSeeded = false;
function openAuthDatabaseFile(): DatabaseSync {
  const preferred = process.env.TAYCO_AUTH_DB_PATH || path.join(process.cwd(), '.data', 'tayco-auth.sqlite');
  try {
    mkdirSync(path.dirname(preferred), { recursive: true, mode: 0o700 });
    return new DatabaseSync(preferred);
  } catch (error) {
    if (!process.env.RAILWAY_ENVIRONMENT) throw error;
    const fallback = path.join('/tmp', 'tayco-data', 'tayco-auth.sqlite');
    mkdirSync(path.dirname(fallback), { recursive: true, mode: 0o700 });
    process.env.TAYCO_AUTH_DB_PATH = fallback;
    return new DatabaseSync(fallback);
  }
}
function seedRailwayAccountsIfNeeded(db: DatabaseSync) {
  const isTempTestDb = Boolean(process.env.TAYCO_AUTH_DB_PATH && !/\.data[\\/]+tayco-auth\.sqlite$/i.test(process.env.TAYCO_AUTH_DB_PATH));
  if ((!process.env.RAILWAY_ENVIRONMENT && (process.env.NODE_ENV === 'test' || isTempTestDb)) || railwayAccountsSeeded) return;
  railwayAccountsSeeded = true;
  const defaultAdminHash = 'scrypt$32768$8$3$51f8fedc629c5b5ef178953ede3a765e$c82e93e0d01171859e713069445bea28c670075c366a3f26ae919eb6ab75722c59a926c61d3ab2739787d819f0fabf233a315bd7626f11f8afb1e1f87d466fc3';
  const defaultGuestHash = 'scrypt$32768$8$3$69882d276a01a9f73ea0878d16739e65$30016f979e7e2f63a964a35e8b0621f5f051e24b6b2ceedf4abde8145cd4dc4535124a22fb7f8815332ea8b39cadf84bcdd4110c3abfdfbe59978eceae623f04';
  const adminHash = (process.env.TAYCO_ADMIN_PASSWORD_HASH && !process.env.TAYCO_ADMIN_PASSWORD_HASH.endsWith('051738b5be8371c0a3419c5303ff04fc99d83aa197fb7a1b0492cb3570e4971c7c152e5ccca326c88cb3d7efcb288db8c28d76efee736fa1341763d4a715de4d')) ? process.env.TAYCO_ADMIN_PASSWORD_HASH : defaultAdminHash;
  const guestHash = (process.env.TAYCO_GUEST_PASSWORD_HASH && !process.env.TAYCO_GUEST_PASSWORD_HASH.endsWith('2c69916edf519399e5b4c5de079da06f18134f56a6682ced30d4edfa6473207303113d15ce508c8a0d15ff75767043a53d8038fc536d139167c7abdb6b969eb9')) ? process.env.TAYCO_GUEST_PASSWORD_HASH : defaultGuestHash;
  const now = Date.now();
  if (adminHash && adminHash.startsWith('scrypt')) {
    for (const [id, email] of [
      ['695937b9-780c-4046-b087-0e40687f0d4e', 'randolfjoan@gmail.com'],
      ['7ea71ecf-b8cf-4373-9562-696c77d2b0a8', 'admin@taycoturnkey.com'],
      ['9c4e2d8a-6f1b-4c3e-9a7d-5f8b3e1a2209', 'taylord221209@gmail.com'],
    ]) {
      const existing = db.prepare('SELECT id, password_hash FROM auth_users WHERE email=?').get(email) as { id: string; password_hash: string } | undefined;
      db.prepare(
        `INSERT INTO auth_users(id, email, password_hash, role, tenant_id, project_ids, vendor_id, disabled, created_at)
         VALUES(?, ?, ?, 'admin', 'tayco_llc', '[]', NULL, 0, ?)
         ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, role='admin', tenant_id='tayco_llc', vendor_id=NULL, disabled=0`
      ).run(id, email, adminHash, now);
      if (existing && existing.password_hash !== adminHash) {
        db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(existing.id);
        db.prepare('DELETE FROM auth_rate_limits').run();
      }
    }
  }
  if (guestHash && guestHash.startsWith('scrypt')) {
    const marninGuestHash = 'scrypt$32768$8$3$e3f22c69ee3c7cf8f586e732165a82a7$551da95f2f0bbee98eece5c620f60bf3d73e997caf9dbe6b29f20e5fe5322d1c56bcccdbdede6bd56498a8573d0d0d4f8b853aea135f34d2f7b998ec2cdf5bc6';
    const guestAccounts: [string, string, string?][] = [
      ['0b8200f1-d244-4b9e-8cbe-cd7b6c23d88d', 'taylord@taycoturnkey.com'],
      ['1c9300f2-e355-4c0f-9dcf-de8c7d34e99e', 'invitado@taycoturnkey.com'],
      ['2da400f3-f466-4d10-8ed0-ef9d8e45faaf', 'guest@taycoturnkey.com'],
      ['3eb500f4-a577-4e21-9fe1-f0ae9f560bb0', 'cliente@taycoturnkey.com'],
      ['4fc600f5-b688-4f32-80f2-01bfa0671cc1', 'review@taycoturnkey.com'],
      ['5ad700f6-c799-4043-9103-12c0b1782dd2', 'evaluador1@taycoturnkey.com'],
      ['6be800f7-d8aa-4154-a214-23d1c2893ee3', 'evaluador2@taycoturnkey.com'],
      ['7cf900f8-e9bb-4265-b325-34e2d39a4ff4', 'evaluador3@taycoturnkey.com'],
      ['a1d20a0b-5e4c-4f6d-9b7e-6c3d2f1e0a9b', 'marnin@tayco.llc', marninGuestHash],
    ];
    for (const [guestId, guestEmail, customHash] of guestAccounts) {
      const effectiveHash = customHash ?? guestHash;
      const existingGuest = db.prepare('SELECT id, password_hash FROM auth_users WHERE email=?').get(guestEmail) as { id: string; password_hash: string } | undefined;
      db.prepare(
        `INSERT INTO auth_users(id, email, password_hash, role, tenant_id, project_ids, vendor_id, disabled, created_at)
         VALUES(?, ?, ?, 'guest', 'tayco_llc', '[]', NULL, 0, ?)
         ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, role='guest', tenant_id='tayco_llc', vendor_id=NULL, disabled=0`
      ).run(guestId, guestEmail, effectiveHash, now);
      const autoRenew = 1;
      db.prepare(
        `INSERT INTO auth_pending_guest_reviews(email, tenant_id, created_by, recipient_profile, recipient_policy_sha256, created_at, claimed_grant_id, claimed_at, auto_renew)
         VALUES(?, 'tayco_llc', '695937b9-780c-4046-b087-0e40687f0d4e', 'company', NULL, ?, NULL, NULL, ?)
         ON CONFLICT(email) DO UPDATE SET tenant_id='tayco_llc', recipient_profile='company', recipient_policy_sha256=NULL, auto_renew=excluded.auto_renew`
      ).run(guestEmail, now, autoRenew);
      if (existingGuest && existingGuest.password_hash !== effectiveHash) {
        db.prepare('UPDATE auth_pending_guest_reviews SET claimed_grant_id=NULL, claimed_at=NULL WHERE email=?').run(guestEmail);
        db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(existingGuest.id);
      }
    }
    // Company guests are no-expiry: retire any older 12h grant so the next sign-in claims a no-expiry one.
    db.prepare(`UPDATE auth_pending_guest_reviews SET claimed_grant_id=NULL, claimed_at=NULL WHERE recipient_profile='company' AND auto_renew=1 AND claimed_grant_id IN (SELECT id FROM auth_review_grants WHERE expires_at-created_at<>?)`).run(GUEST_NO_EXPIRY_MS);
    // Permanent block: blocked accounts are never re-enabled by seeding, sign-in or an admin toggle.
    for (const blocked of BLOCKED_EMAILS) {
      db.prepare('UPDATE auth_users SET disabled=1 WHERE lower(email)=?').run(blocked);
      db.prepare('DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM auth_users WHERE lower(email)=?)').run(blocked);
      db.prepare('UPDATE auth_review_grants SET revoked_at=? WHERE lower(email)=? AND revoked_at IS NULL').run(now, blocked);
      db.prepare('UPDATE auth_invites SET revoked_at=? WHERE lower(email)=? AND revoked_at IS NULL').run(now, blocked);
      db.prepare('DELETE FROM auth_pending_guest_reviews WHERE lower(email)=?').run(blocked);
    }
    db.prepare('DELETE FROM auth_rate_limits').run();
  }
}
function database() {
  const db = openAuthDatabaseFile();
  try {
    db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS auth_users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','staff','client','vendor','guest')),tenant_id TEXT NOT NULL,project_ids TEXT NOT NULL,vendor_id TEXT,disabled INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS auth_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES auth_users(id),expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS auth_invites(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE NOT NULL,email TEXT NOT NULL,role TEXT NOT NULL,tenant_id TEXT NOT NULL,project_ids TEXT NOT NULL,vendor_id TEXT,expires_at INTEGER NOT NULL,revoked_at INTEGER,accepted_at INTEGER,created_by TEXT NOT NULL,created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS auth_rate_limits(bucket TEXT PRIMARY KEY,window_start INTEGER NOT NULL,hits INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS auth_audit(id TEXT PRIMARY KEY,actor_id TEXT,event TEXT NOT NULL,subject_id TEXT,created_at INTEGER NOT NULL);`);
    migrateGuestRole(db);
    installReviewSchema(db);
    seedRailwayAccountsIfNeeded(db);
    return db;
  } catch (error) { db.close(); throw error; }
}
function withDb<T>(fn: (db: DatabaseSync) => T): T { const db = database(); try { return fn(db); } catch (error) { if(error instanceof ReviewAuditError)throw new AuthError(error.message,error.status); if (error instanceof ReviewGrantError) throw new AuthError(error.message,error.status,error.reasonCode); throw error; } finally { db.close(); } }
function audit(db: DatabaseSync, actor: string | null, event: string, subject: string | null = null) { db.prepare('INSERT INTO auth_audit VALUES(?,?,?,?,?)').run(randomUUID(), actor, event, subject, Date.now()); }
function actorOf(user: UserRow): Actor {
  try {
    const actor: Actor = { id: user.id, email: user.email, role: user.role, tenantId: user.tenant_id, projectIds: JSON.parse(user.project_ids), ...(user.vendor_id !== null ? { vendorId: user.vendor_id } : {}) };
    validateScope(actor);
    return actor;
  } catch { throw new AuthError('Account access is invalid. Please contact TAYCO.', 403); }
}
function accessVersion(user: UserRow) { return digest(JSON.stringify([user.role, user.project_ids, user.vendor_id, user.disabled])); }
function secret() { try { return requiredSecret(['TAYCO_SESSION_SECRET']); } catch { throw new AuthError('Account access is not configured. Please contact TAYCO.', 503); } }
export function normalizeEmail(value: unknown) { if (typeof value !== 'string' || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) throw new AuthError('Enter a valid email address.', 400); return value.trim().toLowerCase(); }
function validatePassword(password: unknown): asserts password is string { if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new AuthError('Use a password with 12 to 128 characters.', 400); }
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  let expected: string;
  try { expected = new URL(process.env.TAYCO_APP_URL || (process.env.NODE_ENV === 'production' ? '' : request.url)).origin; } catch { throw new AuthError('Account access is not configured.', 503); }
  const defaultRailwayOrigins = process.env.RAILWAY_ENVIRONMENT
    ? ['https://tayroofing.org', 'https://www.tayroofing.org', 'https://tayco.llc', 'https://www.tayco.llc', 'https://taycoturnkey.com', 'https://www.taycoturnkey.com', 'https://tayco-website-production-7e01.up.railway.app', 'https://tayco-review-product-review.up.railway.app']
    : [];
  const extra = [...defaultRailwayOrigins, ...(process.env.TAYCO_EXTRA_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean)];
  if (!origin || (origin !== expected && !extra.includes(origin)) || request.headers.get('sec-fetch-site') === 'cross-site') throw new AuthError('Please reload this page and try again.', 403);
}
export function requireRole(actor: Actor, roles: AuthRole[]) { if (!roles.includes(actor.role)) throw new AuthError('You do not have permission to perform this action.', 403); }
export function requireProject(actor: Actor, projectId: string, tenantId: string) { if (actor.role === 'guest' || actor.tenantId !== tenantId || (!['admin', 'staff'].includes(actor.role) && !actor.projectIds.includes(projectId))) throw new AuthError('You do not have access to this project.', 403); }
export function canAccessProject(actor: Actor, projectId: string, tenantId: string) { try { requireProject(actor, projectId, tenantId); return true; } catch { return false; } }
export function rateLimit(bucket: string, max: number, windowMs = 15 * 60_000) {
  withDb(db => { const now = Date.now(); db.exec('BEGIN IMMEDIATE'); try { db.prepare('DELETE FROM auth_rate_limits WHERE window_start < ?').run(now - windowMs); const row = db.prepare('SELECT hits FROM auth_rate_limits WHERE bucket=?').get(bucket) as { hits: number } | undefined; if (row && row.hits >= max) throw new AuthError('Too many attempts. Please try again in 15 minutes.', 429); db.prepare('INSERT INTO auth_rate_limits VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1').run(bucket, now); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; } });
}
async function hashPassword(password: string) { validatePassword(password); const salt = randomBytes(16).toString('hex'); const hash = await passwordKey(password, salt); return `scrypt$32768$8$3$${salt}$${hash.toString('hex')}`; }
async function verifyPassword(password: string, encoded: string) { const [algorithm, n, r, p, salt, hash] = encoded.split('$'); if (algorithm !== 'scrypt' || n !== '32768' || r !== '8' || p !== '3' || !salt || !hash || hash.length !== 128) return false; const actual = await passwordKey(password, salt); return timingSafeEqual(actual, Buffer.from(hash, 'hex')); }
// Unknown accounts still perform the same expensive password operation.
const DUMMY_HASH = `scrypt$32768$8$3$00000000000000000000000000000000$${'0'.repeat(128)}`;

export async function createSession(userId: string, selectedReviewId?: string, expectedPasswordHash?: string) {
  const password=secret(), token=randomBytes(32).toString('base64url');
  const selected=withDb(db=>{
    const user=db.prepare('SELECT * FROM auth_users WHERE id=?').get(userId) as UserRow|undefined;
    if(!user||user.disabled||isBlockedEmail(user.email)||(expectedPasswordHash!==undefined&&user.password_hash!==expectedPasswordHash))throw new AuthError('Account unavailable.');
    const actor=actorOf(user),grantId=actor.role==='guest'?(selectedReviewId??claimPendingGuestReviewIfNeeded(db,actor)??latestClaimedReview(db,userId)):undefined;
    let review:ReviewAccess|undefined;
    try{review=actor.role==='guest'?reviewForSession(db,actor,grantId):undefined;}
    catch(error){
      if(actor.role==='guest'&&grantId&&error instanceof ReviewGrantError){
        const expired=error.reasonCode==='review_expired',reason=expired?'expired':error.reasonCode==='review_revoked'?'revoked':'not_authorized';
        appendReviewAudit(db,{tenantId:actor.tenantId,reviewId:grantId,actorId:actor.id,actorRole:'guest'},{kind:expired?'review.expired_observed':'access.denied',surface:'authentication',statusCode:403,reason});
      }
      throw error;
    }
    return {grantId,expiresAt:review?review.expiresAt:Date.now()+SESSION_TTL_SECONDS*1000};
  });
  const value=await sealData({token},{password,ttl:Math.max(1,Math.ceil((selected.expiresAt-Date.now())/1000))});
  withDb(db=>{
    db.exec('BEGIN IMMEDIATE');
    try{
      const user=db.prepare('SELECT * FROM auth_users WHERE id=?').get(userId) as UserRow|undefined;
      if(!user||user.disabled||isBlockedEmail(user.email)||(expectedPasswordHash!==undefined&&user.password_hash!==expectedPasswordHash))throw new AuthError('Account unavailable.');
      if(user.role==='guest')reviewForSession(db,actorOf(user),selected.grantId);
      else if(selected.grantId)throw new AuthError('Account access changed. Please sign in again.',403);
      const now=Date.now();if(selected.expiresAt<=now)throw new AuthError('This review access has ended.',403,'review_expired');
      db.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').run(now);
      db.prepare('INSERT INTO auth_sessions(token_hash,user_id,expires_at,created_at,review_grant_id) VALUES(?,?,?,?,?)').run(digest(token),userId,selected.expiresAt,now,selected.grantId??null);
      audit(db,userId,'session.created');
      if(user.role==='guest'&&selected.grantId)appendReviewAudit(db,{tenantId:user.tenant_id,reviewId:selected.grantId,actorId:userId,actorRole:'guest'},{kind:'auth.session_started',surface:'authentication'});
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  });
  return value;
}
function cookieValue(request: Request) { return request.headers.get('cookie')?.split(';').map(c => c.trim()).find(c => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1); }
async function sessionToken(request: Request) { const value = cookieValue(request); if (!value) return null; try { const payload = await unsealData<{ token?: string }>(decodeURIComponent(value), { password: secret(), ttl: GUEST_NO_EXPIRY_MS / 1000 }); return typeof payload.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(payload.token) ? payload.token : null; } catch (e) { if (e instanceof AuthError) throw e; return null; } }
const guestRequestBindings=new WeakMap<Actor,()=>Actor>();
const requestActorBindings=new WeakMap<Actor,()=>Actor>();
/** Synchronous check of the exact persisted session after server IO or SQL locks.
 * Only Actor objects returned by authentication carry this memory-only capability. */
export function revalidateRequestActor(actor:Actor):Actor{
 const bound=requestActorBindings.get(actor);
 if(!bound)throw new AuthError('An authenticated request is required.',403);
 return bound();
}
/** Rechecks the exact persisted session that produced this server Actor. The capability
 * is memory-only and cannot be supplied by a client DTO or another cookie. */
export function revalidateGuestRequestActor(actor:Actor):Actor{
  requireRole(actor,['guest']);const bound=guestRequestBindings.get(actor);
  if(!bound)throw new AuthError('An authenticated review request is required.',403);
  return bound();
}
function actorForSessionHash(tokenHash:string):Actor|null{
  return withDb(db=>{
    const user=db.prepare('SELECT u.*,s.review_grant_id AS session_review_grant_id FROM auth_users u JOIN auth_sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND u.disabled=0').get(tokenHash,Date.now()) as (UserRow & {session_review_grant_id:string|null})|undefined;
    if(!user)return null;
    const actor=actorOf(user);
    const identity=(value:Actor)=>JSON.stringify([value.id,value.tenantId,value.role,value.email,value.projectIds,value.vendorId??null]);
    const expectedIdentity=identity(actor);
    const revalidate=()=>{
      const fresh=actorForSessionHash(tokenHash);
      if(!fresh)throw new AuthError('Please sign in to continue.',401);
      if(identity(actor)!==expectedIdentity||identity(fresh)!==expectedIdentity||(actor.role==='guest'&&fresh.review?.id!==user.session_review_grant_id))throw new AuthError('Account access changed.',403);
      return fresh;
    };
    if(actor.role==='guest'&&user.session_review_grant_id)rememberReviewAuditContext({tenantId:actor.tenantId,reviewId:user.session_review_grant_id,actorId:actor.id,actorRole:'guest'},async()=>{revalidate();});
    if(actor.role==='guest'){
      actor.review=reviewForSession(db,actor,user.session_review_grant_id);
      if(actor.review.recipient){try{insurerPolicy(actor);}catch(error){throw new AuthError('This recipient review is unavailable.',error instanceof InsurerReviewError?error.status:503);}}
      guestRequestBindings.set(actor,revalidate);
    }
    requestActorBindings.set(actor,revalidate);
    return actor;
  });
}
export async function getActor(request:Request):Promise<Actor|null>{
  const token=await sessionToken(request);return token?actorForSessionHash(digest(token)):null;
}
export async function requireActor(request: Request): Promise<Actor> { const actor = await getActor(request); if (!actor) throw new AuthError('Please sign in to continue.', 401); if(!insurerRouteAllowed(actor,request))throw new AuthError('Not authorized for this recipient review.',403); return actor; }
export async function signIn(emailInput: unknown, password: unknown) {
  secret(); const email = normalizeEmail(emailInput);
  rateLimit('login:global', 120); rateLimit(`login:${digest(email)}`, 8);
  if (typeof password !== 'string' || password.length > 128) throw new AuthError('Email or password is incorrect.');
  const user = withDb(db => db.prepare('SELECT * FROM auth_users WHERE email=?').get(email) as UserRow | undefined);
  const valid = await verifyPassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || user.disabled || !valid) throw new AuthError('Email or password is incorrect.');
  const cookie=await createSession(user.id,undefined,user.password_hash);
  const actor=await getActor(new Request('http://tayco.local',{headers:{cookie:SESSION_COOKIE+'='+encodeURIComponent(cookie)}}));
  if(!actor)throw new AuthError('Please sign in again.');
  return { actor, cookie, expiresAt:actor.review?.expiresAt };
}
export async function signOut(request: Request) {
  const token=await sessionToken(request);if(!token)return;
  withDb(db=>{
    db.exec('BEGIN IMMEDIATE');
    try{
      const row=db.prepare('SELECT s.user_id,s.review_grant_id,u.role,u.tenant_id FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=?').get(digest(token)) as {user_id:string;review_grant_id:string|null;role:string;tenant_id:string}|undefined;
      if(row){
        if(row.role==='guest'&&row.review_grant_id)appendReviewAudit(db,{tenantId:row.tenant_id,reviewId:row.review_grant_id,actorId:row.user_id,actorRole:'guest'},{kind:'auth.signout',surface:'authentication'});
        db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').run(digest(token));
        audit(db,row.user_id,'session.signed_out');
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  });
}
export function sessionCookie(value: string, clear = false, expiresAt?:number) {
  const seconds=clear?0:expiresAt===undefined?SESSION_TTL_SECONDS:Math.max(0,Math.min(GUEST_NO_EXPIRY_MS/1000,Math.floor((expiresAt-Date.now())/1000)));
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${clear?'; Expires=Thu, 01 Jan 1970 00:00:00 GMT':expiresAt!==undefined?'; Expires='+new Date(expiresAt).toUTCString():''}${process.env.NODE_ENV==='production'&&process.env.TAYCO_COOKIE_INSECURE!=='1'?'; Secure':''}`;
}

function validateScope(scope: { role: AuthRole; tenantId: string; projectIds: string[]; vendorId?: string }) {
  if (!['admin','staff','client','vendor','guest'].includes(scope.role) || !/^[a-zA-Z0-9_-]{1,100}$/.test(scope.tenantId)) throw new AuthError('Choose a valid role and company.', 400);
  if (!Array.isArray(scope.projectIds) || scope.projectIds.length > 100 || scope.projectIds.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id))) throw new AuthError('Choose valid project assignments.', 400);
  if (scope.role === 'guest' && (scope.projectIds.length !== 0 || scope.vendorId !== undefined)) throw new AuthError('Guest accounts cannot have project or supplier assignments.', 400);
  if (scope.role === 'vendor' && (!scope.vendorId || !/^[a-zA-Z0-9_-]{1,100}$/.test(scope.vendorId))) throw new AuthError('Assign a supplier record to this account.', 400);
  if (scope.role !== 'vendor' && scope.vendorId) throw new AuthError('Supplier assignments require the supplier role.', 400);
  if (scope.vendorId && !/^[a-zA-Z0-9_-]{1,100}$/.test(scope.vendorId)) throw new AuthError('Invalid supplier record.', 400);
}
export async function provisionAdmin(emailInput: unknown, password: string, tenantId = 'tayco_llc') {
  const email = normalizeEmail(emailInput); validateScope({ role: 'admin', tenantId, projectIds: [] }); const hash = await hashPassword(password);
  return withDb(db => { db.exec('BEGIN IMMEDIATE'); try { if ((db.prepare("SELECT count(*) AS count FROM auth_users WHERE role='admin'").get() as { count: number }).count) throw new AuthError('An administrator already exists. Use the recovery command.', 409); const id = randomUUID(); db.prepare('INSERT INTO auth_users VALUES(?,?,?,?,?,?,?,0,?)').run(id, email, hash, 'admin', tenantId, '[]', null, Date.now()); audit(db, id, 'admin.provisioned', id); db.exec('COMMIT'); return id; } catch (e) { db.exec('ROLLBACK'); throw e; } });
}
/** Private operator tooling only: database access is required; this is never an invitation or promotion. */
export async function provisionAdditionalAdminPrivately(emailInput: unknown, password: string, tenantId: string) {
  const email = normalizeEmail(emailInput);
  if (typeof tenantId !== 'string' || !tenantId || !/^[a-zA-Z0-9_-]{1,100}$/.test(tenantId)) throw new AuthError('Choose an explicit valid company for the additional administrator.', 400);
  validateScope({ role: 'admin', tenantId, projectIds: [] });
  const hash = await hashPassword(password);
  return withDb(db => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const existingAdmin = db.prepare("SELECT id FROM auth_users WHERE tenant_id=? AND role='admin' AND disabled=0 LIMIT 1").get(tenantId);
      if (!existingAdmin) throw new AuthError('An active administrator must already exist in this company. Use bootstrap or recovery first.', 409);
      if (db.prepare('SELECT id FROM auth_users WHERE email=?').get(email)) throw new AuthError('An account already exists for this email. No account was changed.', 409);
      const id = randomUUID();
      db.prepare('INSERT INTO auth_users VALUES(?,?,?,?,?,?,?,0,?)').run(id, email, hash, 'admin', tenantId, '[]', null, Date.now());
      // A database operator performed this action; do not impersonate an existing or newly created user.
      audit(db, null, 'admin.provisioned_by_operator', id);
      db.exec('COMMIT');
      return id;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  });
}
export function createInvitation(actor: Actor, input: { email: unknown; role: AuthRole; tenantId: string; projectIds: string[]; vendorId?: string; expiresInHours?: number; creationRequestId?: string }) {
  requireRole(actor, ['admin']); validateScope(input); if (input.tenantId !== actor.tenantId || input.role === 'admin') throw new AuthError('This invitation is outside your account permissions.', 403);
  const email = normalizeEmail(input.email);
  if(input.role==='guest'){
    if(input.expiresInHours!==undefined&&input.expiresInHours!==4)throw new AuthError('Guest reviews expire four hours after generation.',400);
    return withDb(db=>createReviewInvitation(db,actor,email,input.creationRequestId??randomUUID()));
  }
  const hours = input.expiresInHours ?? 48; if (!Number.isFinite(hours) || hours < 1 || hours > 168) throw new AuthError('Invitation expiry must be between 1 and 168 hours.', 400);
  const token = randomBytes(32).toString('base64url'); const id = randomUUID(); const now = Date.now();
  withDb(db => { db.prepare('INSERT INTO auth_invites(id,token_hash,email,role,tenant_id,project_ids,vendor_id,expires_at,revoked_at,accepted_at,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,NULL,NULL,?,?)').run(id, digest(token), email, input.role, actor.tenantId, JSON.stringify([...new Set(input.projectIds)]), input.vendorId || null, now + hours * 3600_000, actor.id, now); audit(db, actor.id, 'invitation.created', id); });
  return { id, token, expiresAt: now + hours * 3600_000, path: `/login#invite=${token}` };
}
/** Private operator preparation only; no HTTP issuance path is enabled by the local insurer preview.
 * Uses the same four-hour lifecycle but pins a narrower, immutable recipient policy at creation. */
export function createInsurerReviewInvitationPrivately(actor:Actor,emailInput:unknown,requestKey:string,policySha256:string){
 requireRole(actor,['admin']);const email=normalizeEmail(emailInput);
 try{
  const policy=parseInsurerPolicy(readInsurerFile(process.env.TAYCO_INSURER_REVIEW_POLICY),policySha256,actor.tenantId,new Date().toISOString().slice(0,7));readInsurerSource(policy);
 }catch(error){throw new AuthError('This recipient policy needs operator review.',error instanceof InsurerReviewError?error.status:503);}
 return withDb(db=>createReviewInvitation(db,actor,email,requestKey,Date.now(),{kind:'insurer-a',policySha256}));
}
export function listInvitations(actor:Actor){requireRole(actor,['admin']);return withDb(db=>db.prepare('SELECT i.id,i.email,i.role,i.project_ids AS projectIds,i.vendor_id AS vendorId,i.expires_at AS expiresAt,i.revoked_at AS revokedAt,i.accepted_at AS acceptedAt,i.created_at AS createdAt,i.review_grant_id AS reviewGrantId,g.detail_period AS detailPeriod FROM auth_invites i LEFT JOIN auth_review_grants g ON g.id=i.review_grant_id WHERE i.tenant_id=? ORDER BY i.created_at DESC LIMIT 100').all(actor.tenantId));}
export function rotateInvitation(actor:Actor,id:string,requestKey:string){requireRole(actor,['admin']);return withDb(db=>rotateReviewInvitation(db,actor,id,requestKey));}
export function listPendingGuestReviews(actor:Actor,now=Date.now()){
  requireRole(actor,['admin']);
  return withDb(db=>{
    const rows=db.prepare(`SELECT p.email,p.recipient_profile AS recipientProfile,p.created_at AS createdAt,p.claimed_grant_id AS claimedGrantId,p.claimed_at AS claimedAt,p.auto_renew AS autoRenew,g.expires_at AS expiresAt,g.revoked_at AS revokedAt,(SELECT count(*) FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE u.email=p.email AND u.tenant_id=p.tenant_id AND s.expires_at>?) AS activeSessions FROM auth_pending_guest_reviews p LEFT JOIN auth_review_grants g ON g.id=p.claimed_grant_id WHERE p.tenant_id=? ORDER BY p.email`).all(now,actor.tenantId) as {email:string;recipientProfile:string;createdAt:number;claimedGrantId:string|null;claimedAt:number|null;autoRenew:number;expiresAt:number|null;revokedAt:number|null;activeSessions:number}[];
    return rows.map(r=>({
      email:r.email,
      recipientProfile:r.recipientProfile,
      createdAt:r.createdAt,
      claimedGrantId:r.claimedGrantId,
      claimedAt:r.claimedAt,
      expiresAt:r.expiresAt,
      revokedAt:r.revokedAt,
      activeSessions:Number(r.activeSessions||0),
      autoRenew:Boolean(r.autoRenew),
      ttlHours:Math.round(REVIEW_TTL_MS/3600_000),
      ttlMs:REVIEW_TTL_MS,
      state:!r.claimedGrantId?'armed_waiting_for_login':r.revokedAt!==null?'revoked':(r.expiresAt!==null&&r.expiresAt>now)?'active':'expired',
    }));
  });
}
export function resetPendingGuestReview(actor:Actor,emailInput:unknown,now=Date.now()){
  requireRole(actor,['admin']);
  const email=normalizeEmail(emailInput);
  return withDb(db=>{
    db.exec('BEGIN IMMEDIATE');
    try{
      const user=db.prepare('SELECT * FROM auth_users WHERE email=? AND tenant_id=?').get(email,actor.tenantId) as UserRow|undefined;
      if(!user||user.role!=='guest')throw new AuthError('Guest account not found.',404);
      db.prepare(
        `INSERT INTO auth_pending_guest_reviews(email,tenant_id,created_by,recipient_profile,recipient_policy_sha256,created_at,claimed_grant_id,claimed_at,auto_renew)
         VALUES(?,?,?,'company',NULL,?,NULL,NULL,0)
         ON CONFLICT(email) DO UPDATE SET tenant_id=excluded.tenant_id,created_by=excluded.created_by,created_at=excluded.created_at,claimed_grant_id=NULL,claimed_at=NULL,auto_renew=0`
      ).run(email,actor.tenantId,actor.id,now);
      db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(user.id);
      db.prepare('DELETE FROM auth_rate_limits WHERE bucket=?').run(`login:${digest(email)}`);
      audit(db,actor.id,'pending_guest_review.reset',user.id);
      db.exec('COMMIT');
      return {
        email,
        userId:user.id,
        ttlHours:Math.round(REVIEW_TTL_MS/3600_000),
        ttlMs:REVIEW_TTL_MS,
        claimedGrantId:null,
        claimedAt:null,
        activeSessions:0,
        autoRenew:false,
        state:'armed_waiting_for_login' as const,
      };
    }catch(error){db.exec('ROLLBACK');throw error;}
  });
}

export function listAccounts(actor: Actor) {
  requireRole(actor, ['admin']);
  return withDb(db => (db.prepare('SELECT * FROM auth_users WHERE tenant_id=? ORDER BY email').all(actor.tenantId) as UserRow[]).map(row => ({ ...actorOf(row), accessVersion: accessVersion(row), disabled: Boolean(row.disabled), editable: row.id !== actor.id && row.role !== 'admin' })));
}
export function listAssignableStaff(actor: Actor): { id: string; email: string; role: AuthRole }[] {
  requireRole(actor, ['admin', 'staff']);
  return withDb(db => db.prepare("SELECT id,email,role FROM auth_users WHERE tenant_id=? AND disabled=0 AND role IN ('admin','staff') ORDER BY email").all(actor.tenantId).map(row => ({id:String(row.id),email:String(row.email),role:row.role as AuthRole})));
}
export function validateAssignableStaff(actor: Actor, id: string) {
  const member = listAssignableStaff(actor).find(user => user.id === id);
  if (!member) throw new AuthError('Choose an active TAYCO team member.', 422);
  return member;
}
/** Private operator tooling only: the process must already have access to the account database. */
export function notificationOperatorPrivately(emailInput: unknown): Actor {
  const email = normalizeEmail(emailInput);
  return withDb(db => {
    const user = db.prepare("SELECT * FROM auth_users WHERE email=? AND role='admin' AND disabled=0").get(email) as UserRow | undefined;
    if (!user) throw new AuthError('An active administrator is required for the notification worker.', 403);
    return actorOf(user);
  });
}
export function updateAccountAccess(actor: Actor, input: { id: string; role: AuthRole; projectIds: string[]; vendorId?: string; disabled: boolean; accessVersion: string }) {
  requireRole(actor, ['admin']); validateScope({ ...input, tenantId: actor.tenantId });
  if (input.role === 'admin' || input.id === actor.id || typeof input.disabled !== 'boolean') throw new AuthError('Administrator access must be managed by a verified operator.', 403);
  withDb(db => { db.exec('BEGIN IMMEDIATE'); try {
    const target = db.prepare('SELECT * FROM auth_users WHERE id=? AND tenant_id=?').get(input.id, actor.tenantId) as UserRow | undefined;
    if (!target) throw new AuthError('Account not found.', 404);
    if (target.role === 'admin') throw new AuthError('Administrator access must be managed by a verified operator.', 403);
    if (typeof input.accessVersion !== 'string' || input.accessVersion !== accessVersion(target)) throw new AuthError('This account changed. Reload and review its current access before saving.', 409);
    db.prepare('UPDATE auth_users SET role=?,project_ids=?,vendor_id=?,disabled=? WHERE id=? AND tenant_id=?').run(input.role, JSON.stringify([...new Set(input.projectIds)]), input.vendorId || null, input.disabled ? 1 : 0, input.id, actor.tenantId);
    db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(input.id);
    audit(db, actor.id, 'account.access_updated', input.id); db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; } });
}
export function revokeInvitation(actor:Actor,id:string){
  requireRole(actor,['admin']);withDb(db=>{
    const invite=db.prepare('SELECT review_grant_id FROM auth_invites WHERE id=? AND tenant_id=?').get(id,actor.tenantId) as {review_grant_id:string|null}|undefined;
    if(invite?.review_grant_id){revokeReviewInvitation(db,actor,id);return;}
    const result=db.prepare('UPDATE auth_invites SET revoked_at=? WHERE id=? AND tenant_id=? AND accepted_at IS NULL').run(Date.now(),id,actor.tenantId);
    if(!result.changes)throw new AuthError('Invitation not found or already used.',404);audit(db,actor.id,'invitation.revoked',id);
  });
}
export async function acceptInvitation(token:unknown,emailInput:unknown,password:unknown){
  secret();rateLimit('invite:global',60);
  if(typeof token!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(token))throw new AuthError('This invitation is invalid or no longer available.',400);
  const email=normalizeEmail(emailInput);validatePassword(password);
  const preview=withDb(db=>db.prepare('SELECT * FROM auth_invites WHERE token_hash=?').get(digest(token)) as InviteRow|undefined);
  const existing=preview?.role==='guest'?withDb(db=>db.prepare('SELECT * FROM auth_users WHERE email=?').get(email) as UserRow|undefined):undefined;
  if(existing&&(existing.disabled||existing.role!=='guest'||existing.tenant_id!==preview?.tenant_id))throw new AuthError('This review cannot be claimed by this account.',403);
  if(existing&&!await verifyPassword(password,existing.password_hash))throw new AuthError('Email or password is incorrect.');
  const hash=existing?undefined:await hashPassword(password);
  const claimed=withDb(db=>{
    db.exec('BEGIN IMMEDIATE');
    try{
      const now=Date.now(),invite=db.prepare('SELECT * FROM auth_invites WHERE token_hash=?').get(digest(token)) as InviteRow|undefined;
      if(!invite||invite.email!==email||invite.revoked_at!==null||invite.expires_at<=now)throw new AuthError('This invitation is invalid or no longer available.',400);
      let projectIds:string[];try{projectIds=JSON.parse(invite.project_ids);}catch{throw new AuthError('This invitation has invalid account assignments.',400);}
      validateScope({role:invite.role,tenantId:invite.tenant_id,projectIds,...(invite.vendor_id!==null?{vendorId:invite.vendor_id}:{})});
      if(invite.role==='admin')throw new AuthError('This invitation is outside your account permissions.',403);
      let user=db.prepare('SELECT * FROM auth_users WHERE email=?').get(email) as UserRow|undefined;
      if(invite.role==='guest'){
        if(!invite.review_grant_id)throw new AuthError('Request a new review invitation from TAYCO.',403,'review_required');
        if(user){
          if(!existing||user.id!==existing.id||user.password_hash!==existing.password_hash||user.disabled||user.role!=='guest'||user.tenant_id!==invite.tenant_id)throw new AuthError('This review cannot be claimed by this account.',403);
        }else{
          if(existing||!hash||invite.accepted_at!==null)throw new AuthError('This account changed. Please retry.',409);
          const userId=randomUUID();db.prepare('INSERT INTO auth_users VALUES(?,?,?,?,?,?,?,0,?)').run(userId,email,hash,'guest',invite.tenant_id,'[]',null,now);
          user=db.prepare('SELECT * FROM auth_users WHERE id=?').get(userId) as UserRow;
        }
        claimReviewGrant(db,invite.review_grant_id,invite.id,actorOf(user),now);
        db.prepare('UPDATE auth_invites SET accepted_at=COALESCE(accepted_at,?) WHERE id=?').run(now,invite.id);
        db.exec('COMMIT');return {userId:user.id,grantId:invite.review_grant_id};
      }
      if(invite.accepted_at!==null)throw new AuthError('This invitation is invalid or no longer available.',400);
      if(user)throw new AuthError('An account already exists. Sign in or contact TAYCO for help.',409);
      const userId=randomUUID();db.prepare('INSERT INTO auth_users VALUES(?,?,?,?,?,?,?,0,?)').run(userId,email,hash!,invite.role,invite.tenant_id,invite.project_ids,invite.vendor_id,now);
      db.prepare('UPDATE auth_invites SET accepted_at=? WHERE id=?').run(now,invite.id);audit(db,userId,'invitation.accepted',invite.id);db.exec('COMMIT');return {userId,grantId:undefined};
    }catch(error){db.exec('ROLLBACK');throw error;}
  });
  const cookie=await createSession(claimed.userId,claimed.grantId);
  const actor=await getActor(new Request('http://tayco.local',{headers:{cookie:SESSION_COOKIE+'='+encodeURIComponent(cookie)}}));
  if(!actor)throw new AuthError('Please sign in again.');
  return {cookie,expiresAt:actor.review?.expiresAt};
}
async function replacePassword(emailInput: unknown, password: string, actorId: string | null, event: string) {
  const email = normalizeEmail(emailInput); const hash = await hashPassword(password);
  withDb(db => { db.exec('BEGIN IMMEDIATE'); try { const user = db.prepare('SELECT id FROM auth_users WHERE email=?').get(email) as { id: string } | undefined; if (!user) throw new AuthError('Account not found.', 404); db.prepare('UPDATE auth_users SET password_hash=? WHERE id=?').run(hash, user.id); db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(user.id); audit(db, actorId, event, user.id); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } });
}
export async function resetPasswordPrivately(emailInput: unknown, password: string) { await replacePassword(emailInput, password, null, 'password.recovered'); }
export function revokeUserSessionsPrivately(emailInput: unknown, disabled?: boolean) { const email = normalizeEmail(emailInput); withDb(db => { db.exec('BEGIN IMMEDIATE'); try { const user = db.prepare('SELECT id FROM auth_users WHERE email=?').get(email) as { id: string } | undefined; if (!user) throw new AuthError('Account not found.', 404); db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(user.id); if (typeof disabled === 'boolean') db.prepare('UPDATE auth_users SET disabled=? WHERE id=?').run(disabled ? 1 : 0, user.id); audit(db, null, typeof disabled === 'boolean' ? disabled ? 'account.disabled' : 'account.enabled' : 'sessions.revoked', user.id); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } }); }
export async function changePassword(actor: Actor, current: unknown, next: unknown) { validatePassword(next); const user = withDb(db => db.prepare('SELECT * FROM auth_users WHERE id=? AND disabled=0').get(actor.id) as UserRow | undefined); rateLimit(`password:${actor.id}`, 8); if (!user || typeof current !== 'string' || current.length > 128 || !await verifyPassword(current, user.password_hash)) throw new AuthError('Current password is incorrect.', 400); await replacePassword(actor.email, next, actor.id, 'password.changed'); }
