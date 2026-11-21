import 'tsx/cjs';
import { register } from 'tsx/esm/api';

register();

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const bridge = await import('../lib/connect-bridge.ts');
const esign = await import('../lib/esign.ts');
const erp = await import('../lib/erp.ts');
const { openConnectIdentity } = await import('../.data/tayco-connect-soulcore/scripts/tayco-connect-identity.mjs');
const { openConnectChat } = await import('../.data/tayco-connect-soulcore/scripts/tayco-connect-chat.mjs');
const { createConnectSocialNetwork } = await import('../.data/tayco-connect-soulcore/scripts/tayco-connect-social-network.mjs');

function otp(secret, time) {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30_000)));
  const mac = createHmac('sha1', Buffer.from(bits.match(/.{8}/g).map((x) => Number.parseInt(x, 2)))).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

async function setupConnectBridgeServer(t, { bridgeSecret = 'live-bridge-hmac-secret-2026' } = {}) {
  const root = await realpath(os.tmpdir());
  const dir = await mkdtemp(path.join(root, 'tayco-bridge-test-'));
  const encryptionKey = randomBytes(32).toString('base64url');
  await writeFile(path.join(dir, 'identity.key'), encryptionKey, { flag: 'wx', mode: 0o600 });

  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const origin = `https://connect.test`;
  const localUrl = `http://127.0.0.1:${port}`;
  const now = () => Date.now();

  const identity = openConnectIdentity({
    databasePath: path.join(dir, 'identity.sqlite'),
    origin,
    encryptionKey,
    now,
  });

  const cookies = {};
  for (const [username, role] of [
    ['randolf', 'admin'],
    ['opsadmin', 'admin'],
    ['fieldmember', 'member'],
  ]) {
    const { token } = identity.createInvitation({ email: `${username}@tayco.test`, username, role });
    const auth = (route, body) =>
      identity.handle(
        new Request(`${origin}/api/connect/auth/${route}`, {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
    const { secret } = await (await auth('enrollment', { token })).json();
    const claim = await auth('claim', { token, password: 'TAYCO bridge test password 123', code: otp(secret, now()) });
    assert.equal(claim.status, 200);
    cookies[username] = claim.headers.get('set-cookie').split(';')[0];
  }

  const chatPath = path.join(dir, 'chat.sqlite');
  const chat = openConnectChat({ databasePath: chatPath, origin, identity, now });
  const socialNetwork = createConnectSocialNetwork({ origin, identity, chat, now, bridgeSecret });

  const receivedEvents = [];
  chat._internal.events.on('event', (ev) => receivedEvents.push(ev));

  server.on('request', async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyBuf = Buffer.concat(chunks);
    const webReq = new Request(`${origin}${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : bodyBuf,
    });
    const result = await socialNetwork.handleBridge(webReq);
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    socialNetwork.close();
    chat.close();
    identity.close();
    await rm(dir, { recursive: true, force: true });
  });

  return { dir, localUrl, bridgeSecret, chatPath, identity, chat, socialNetwork, receivedEvents, cookies };
}

test('connect-bridge returns not_configured cleanly without throwing when env is absent', async () => {
  const prevOrigin = process.env.TAYCO_CONNECT_ORIGIN;
  const prevPublic = process.env.TAYCO_CONNECT_PUBLIC_ORIGIN;
  const prevSecret = process.env.TAYCO_CONNECT_BRIDGE_SECRET;
  delete process.env.TAYCO_CONNECT_ORIGIN;
  delete process.env.TAYCO_CONNECT_PUBLIC_ORIGIN;
  delete process.env.TAYCO_CONNECT_BRIDGE_SECRET;
  try {
    const leadRes = await bridge.notifyTayConnectLead({
      referenceId: 'LEAD-UNCONF-1',
      kind: 'estimate',
      fullName: 'Test User',
      email: 'test@example.com',
    });
    assert.deepEqual(leadRes, { delivered: false, reason: 'not_configured' });

    const sigRes = await bridge.notifyTayConnectSignature({
      envelopeId: 'ENV-UNCONF-1',
      title: 'Test Agreement',
      status: 'signed',
      signerName: 'Test User',
    });
    assert.deepEqual(sigRes, { delivered: false, reason: 'not_configured' });
  } finally {
    if (prevOrigin !== undefined) process.env.TAYCO_CONNECT_ORIGIN = prevOrigin;
    if (prevPublic !== undefined) process.env.TAYCO_CONNECT_PUBLIC_ORIGIN = prevPublic;
    if (prevSecret !== undefined) process.env.TAYCO_CONNECT_BRIDGE_SECRET = prevSecret;
  }
});

test('HMAC-signed lead & signature events auto-provision #tayco-leads and #tayco-esign for active admins and broadcast SSE', async (t) => {
  const fixture = await setupConnectBridgeServer(t);
  const prevOrigin = process.env.TAYCO_CONNECT_ORIGIN;
  const prevSecret = process.env.TAYCO_CONNECT_BRIDGE_SECRET;
  process.env.TAYCO_CONNECT_ORIGIN = fixture.localUrl;
  process.env.TAYCO_CONNECT_BRIDGE_SECRET = fixture.bridgeSecret;

  t.after(() => {
    if (prevOrigin === undefined) delete process.env.TAYCO_CONNECT_ORIGIN;
    else process.env.TAYCO_CONNECT_ORIGIN = prevOrigin;
    if (prevSecret === undefined) delete process.env.TAYCO_CONNECT_BRIDGE_SECRET;
    else process.env.TAYCO_CONNECT_BRIDGE_SECRET = prevSecret;
  });

  // 1. Send live lead event via notifyTayConnectLead
  const leadDelivery = await bridge.notifyTayConnectLead({
    referenceId: 'EST-2026-901',
    kind: 'estimate',
    fullName: 'Maria Gonzalez',
    businessName: 'MG Capital Group',
    email: 'maria@mgcapital.test',
    phone: '+1-407-555-0199',
    projectType: 'Commercial Roof Replacement',
    projectLocation: 'Orlando, FL',
    projectDetails: '18,000 sqft TPO membrane roof',
  });

  assert.equal(leadDelivery.delivered, true);
  assert.equal(leadDelivery.status, 201);
  assert.equal(leadDelivery.channelId, 'tayco-leads');
  assert.ok(leadDelivery.messageId);

  // 2. Send live signature event via notifyTayConnectSignature
  const sha = createHash('sha256').update('sealed-pdf-bytes').digest('hex');
  const sigDelivery = await bridge.notifyTayConnectSignature({
    envelopeId: 'ENV-2026-777',
    title: 'Master Turnkey Contract — Orlando Plaza',
    status: 'signed',
    signerName: 'Maria Gonzalez',
    signerEmail: 'maria@mgcapital.test',
    sha256: sha,
    pdfUrl: 'https://tayco.llc/api/signatures/pdf?id=ENV-2026-777',
  });

  assert.equal(sigDelivery.delivered, true);
  assert.equal(sigDelivery.status, 201);
  assert.equal(sigDelivery.channelId, 'tayco-esign');
  assert.ok(sigDelivery.messageId);

  // 3. Verify SQLite channels, memberships, and structured card text
  const db = new DatabaseSync(fixture.chatPath, { readOnly: true });
  try {
    const leadsChannel = db.prepare('SELECT id, kind, description FROM channels WHERE id = ?').get('tayco-leads');
    assert.equal(leadsChannel.kind, 'project');
    assert.equal(leadsChannel.description, 'Live website estimate, investor & vendor alerts');

    const esignChannel = db.prepare('SELECT id, kind, description FROM channels WHERE id = ?').get('tayco-esign');
    assert.equal(esignChannel.kind, 'project');
    assert.equal(esignChannel.description, 'Live ESIGN & PDF signature milestones');

    const leadsMembers = db.prepare('SELECT username FROM memberships WHERE channel = ? ORDER BY username').all('tayco-leads').map((r) => r.username);
    assert.deepEqual(leadsMembers, ['opsadmin', 'randolf']);

    const esignMembers = db.prepare('SELECT username FROM memberships WHERE channel = ? ORDER BY username').all('tayco-esign').map((r) => r.username);
    assert.deepEqual(esignMembers, ['opsadmin', 'randolf']);

    const leadMsg = db.prepare('SELECT text FROM messages WHERE id = ?').get(Number(leadDelivery.messageId));
    assert.ok(leadMsg.text.startsWith('[TAYCO LEAD]'));
    assert.match(leadMsg.text, /Reference: EST-2026-901/);
    assert.match(leadMsg.text, /Type: estimate/);
    assert.match(leadMsg.text, /Name: Maria Gonzalez \(MG Capital Group\)/);
    assert.match(leadMsg.text, /Email: maria@mgcapital\.test/);
    assert.match(leadMsg.text, /Phone: \+1-407-555-0199/);
    assert.match(leadMsg.text, /Location: Orlando, FL/);
    assert.match(leadMsg.text, /Project: Commercial Roof Replacement — 18,000 sqft TPO membrane roof/);

    const sigMsg = db.prepare('SELECT text FROM messages WHERE id = ?').get(Number(sigDelivery.messageId));
    assert.ok(sigMsg.text.startsWith('[TAYCO E-SIGN]'));
    assert.match(sigMsg.text, /Reference: ENV-2026-777/);
    assert.match(sigMsg.text, /Document: Master Turnkey Contract — Orlando Plaza/);
    assert.match(sigMsg.text, /Name: Maria Gonzalez/);
    assert.match(sigMsg.text, new RegExp(`SHA-256: ${sha}`));
    assert.match(sigMsg.text, /Link: https:\/\/tayco\.llc\/api\/signatures\/pdf\?id=ENV-2026-777/);
  } finally {
    db.close();
  }

  // 4. Verify SSE events were emitted for both channels
  assert.ok(fixture.receivedEvents.some((e) => e.type === 'bridge.lead' && e.channelId === 'tayco-leads'));
  assert.ok(fixture.receivedEvents.some((e) => e.type === 'message.created' && e.channelId === 'tayco-leads'));
  assert.ok(fixture.receivedEvents.some((e) => e.type === 'bridge.signature' && e.channelId === 'tayco-esign'));
  assert.ok(fixture.receivedEvents.some((e) => e.type === 'message.created' && e.channelId === 'tayco-esign'));

  // 5. Reject bad HMAC signature & stale timestamp
  const badSigRes = await fetch(`${fixture.localUrl}/api/connect/bridge/lead-event`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tayco-Signature': 'sha256=' + '0'.repeat(64),
      'X-Tayco-Timestamp': String(Date.now()),
    },
    body: JSON.stringify({ referenceId: 'BAD-1', kind: 'estimate', fullName: 'Eve' }),
  });
  assert.equal(badSigRes.status, 401);

  const staleTs = Date.now() - 10 * 60_000;
  const staleRaw = JSON.stringify({ referenceId: 'STALE-1', kind: 'estimate', fullName: 'Old' });
  const staleSigned = bridge.signBridgePayload(staleRaw, fixture.bridgeSecret, staleTs);
  const staleRes = await fetch(`${fixture.localUrl}/api/connect/bridge/lead-event`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tayco-Signature': staleSigned.signature,
      'X-Tayco-Timestamp': staleSigned.timestamp,
    },
    body: staleRaw,
  });
  assert.equal(staleRes.status, 401);
});

test('esign createEnvelope and signEnvelope fire live bridge notifications into #tayco-esign', async (t) => {
  const fixture = await setupConnectBridgeServer(t);
  const prevOrigin = process.env.TAYCO_CONNECT_ORIGIN;
  const prevSecret = process.env.TAYCO_CONNECT_BRIDGE_SECRET;
  const prevDb = process.env.TAYCO_ERP_DB_PATH;
  const prevHmac = process.env.TAYCO_ESIGN_HMAC_SECRET;

  process.env.TAYCO_CONNECT_ORIGIN = fixture.localUrl;
  process.env.TAYCO_CONNECT_BRIDGE_SECRET = fixture.bridgeSecret;
  process.env.TAYCO_ERP_DB_PATH = path.join(fixture.dir, 'erp.sqlite');
  process.env.TAYCO_ESIGN_HMAC_SECRET = 'test-esign-seal-secret-2026-32bytes!';

  try {
    const env = esign.createEnvelope({
      recordId: 'REC-BRIDGE-1',
      recordKind: 'estimate',
      title: 'Bridge Live ESIGN Contract',
      signerName: 'Carlos Rivera',
      signerEmail: 'carlos@rivera.test',
      canonicalText: 'Turnkey renovation agreement terms.',
      offerCommitmentHash: 'offer_hash_1234567890',
      actorId: 'admin:randolf',
    });

    esign.recordConsent({
      envelopeId: env.id,
      ipAddr: '127.0.0.1',
      userAgent: 'TestAgent/1.0',
      consentVersion: 'v1.0',
    });

    const signed = esign.signEnvelope({
      envelopeId: env.id,
      signerName: 'Carlos Rivera',
      signatureStrokeSha256: 'stroke_hash_1234567890',
      secondFactorMethod: 'email_otp',
      secondFactorReceipt: 'otp_rcpt_9988',
      expectedOfferHash: 'offer_hash_1234567890',
      ipAddr: '127.0.0.1',
    });
    assert.equal(signed.status, 'signed');

    // Allow non-blocking fire-and-forget bridge HTTP requests to settle.
    await new Promise((r) => setTimeout(r, 250));

    const sigEvents = fixture.receivedEvents.filter(
      (e) => e.type === 'bridge.signature' && e.channelId === 'tayco-esign' && e.data?.card?.document_id === env.id,
    );
    assert.equal(sigEvents.length, 2, 'Expected both envelope creation and signing bridge events');
    assert.ok(sigEvents.some((e) => e.data.card.status === 'pending_consent'));
    assert.ok(sigEvents.some((e) => e.data.card.status === 'signed' && e.data.card.sha256 === signed.sealedPdfSha256));
  } finally {
    try { erp.database().close(); } catch { /* already closed */ }
    if (prevOrigin === undefined) delete process.env.TAYCO_CONNECT_ORIGIN;
    else process.env.TAYCO_CONNECT_ORIGIN = prevOrigin;
    if (prevSecret === undefined) delete process.env.TAYCO_CONNECT_BRIDGE_SECRET;
    else process.env.TAYCO_CONNECT_BRIDGE_SECRET = prevSecret;
    if (prevDb === undefined) delete process.env.TAYCO_ERP_DB_PATH;
    else process.env.TAYCO_ERP_DB_PATH = prevDb;
    if (prevHmac === undefined) delete process.env.TAYCO_ESIGN_HMAC_SECRET;
    else process.env.TAYCO_ESIGN_HMAC_SECRET = prevHmac;
  }
});
