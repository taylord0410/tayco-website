import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import * as auth from '../lib/auth';
import {
  getMailChannelById,
  getPublicMailChannels,
  hasSmtpAuthForAddress,
  resolveSmtpConfigForChannel,
  stripMailChannelSecrets,
} from '../lib/mail-channels';
import { resetAdminMailRateLimitForTests } from '../lib/mail-rate-limit';
import { sendAdminComposeEmail, sendAdminSubmissionReply } from '../lib/notifications';
import {
  appendSentEmailToStalwart,
  buildDevOutreachFilterSieveBlock,
  buildOversightSentRoutingSieveScript,
  buildOversightSieveScript,
  ISOLATED_NON_OVERSIGHT_DEPARTMENTS,
  issueDepartmentAccess,
  listDepartmentMailboxes,
  OVERSIGHT_SCRIPT_NAME,
  OVERSIGHT_SENT_ROUTING_SCRIPT_NAME,
  parseSieveCopyTarget,
  promoteAliasToDepartment,
  revokeDepartmentAccess,
  StalwartDirectoryError,
} from '../lib/stalwart-directory';
import * as mailDepartmentsRoute from '../app/api/admin/mail-departments/route';

interface MockStalwartState {
  domains: Array<{ id: string; name: string; enable: boolean }>;
  accounts: Map<
    string,
    {
      id: string;
      '@type': string;
      name: string;
      domainId: string;
      description?: string;
      aliases: Record<string, { enable: boolean; name: string; domainId: string; description?: string }>;
      credentials: Record<string, unknown>;
    }
  >;
  appPasswords: Map<
    string,
    Array<{ id: string; description: string; createdAt: string; expiresAt: string | null }>
  >;
  sieveScripts: Map<
    string,
    Array<{ id: string; name: string; blobId: string; isActive: boolean }>
  >;
  blobs: Map<string, Uint8Array | string>;
  mailboxes: Map<string, Array<{ id: string; name: string; role: string | null; totalEmails: number }>>;
  emails: Map<
    string,
    Array<{
      id: string;
      blobId: string;
      mailboxIds: Record<string, boolean>;
      keywords: Record<string, boolean>;
      receivedAt: string;
      to?: Array<{ email: string }>;
      cc?: Array<{ email: string }>;
      headers?: Array<{ name: string; value: string }>;
    }>
  >;
  failNextAppPasswordCreate: boolean;
  updateAliasesPayloads: Array<{ accountId: string; aliases: Record<string, unknown> }>;
  nextAccountSeq: number;
  nextAppPassSeq: number;
  nextBlobSeq: number;
}

function createMockStalwartHarness() {
  const state: MockStalwartState = {
    domains: [
      { id: 'c', name: 'atlasbank.us', enable: true },
      { id: 'd', name: 'taysupply.com', enable: true },
      { id: 't', name: 'tayco.llc', enable: true },
    ],
    accounts: new Map<
      string,
      {
        id: string;
        '@type': string;
        name: string;
        domainId: string;
        description?: string;
        aliases: Record<string, { enable: boolean; name: string; domainId: string; description?: string }>;
        credentials: Record<string, unknown>;
      }
    >([
      [
        'bank_ops',
        {
          id: 'bank_ops',
          '@type': 'User',
          name: 'ops',
          domainId: 'c',
          description: 'Atlas Bank Ops',
          aliases: {
            '0': { enable: true, name: 'wire', domainId: 'c', description: 'Atlas Wire' },
          },
          credentials: { '0': { credentialId: 'a', '@type': 'Password' } },
        },
      ],
      [
        'c',
        {
          id: 'c',
          '@type': 'User',
          name: 'noreply',
          domainId: 't',
          description: 'System No-Reply',
          aliases: {},
          credentials: { '0': { credentialId: 'a', '@type': 'Password' } },
        },
      ],
      [
        'e',
        {
          id: 'e',
          '@type': 'User',
          name: 'info',
          domainId: 'd',
          description: 'TaySupply Main Hub',
          aliases: {
            '0': { enable: true, name: 'orders', domainId: 'd', description: 'Orders' },
            '1': { enable: true, name: 'quotes', domainId: 'd', description: 'Quotes' },
            '2': { enable: true, name: 'noreply', domainId: 'd', description: 'No Reply' },
            '3': { enable: true, name: 'randolf', domainId: 'd', description: 'Founder' },
          },
          credentials: { '0': { credentialId: 'a', '@type': 'Password' } },
        },
      ],
      [
        'g',
        {
          id: 'g',
          '@type': 'User',
          name: 'vendors',
          domainId: 'd',
          description: 'TaySupply Vendors',
          aliases: {
            '0': { enable: true, name: 'vendor-supervisor', domainId: 'd', description: 'Tio' },
            '1': { enable: true, name: 'vendor-1', domainId: 'd', description: 'Emp 1' },
          },
          credentials: { '0': { credentialId: 'a', '@type': 'Password' } },
        },
      ],
    ]),
    appPasswords: new Map([
      [
        'g',
        [
          {
            id: 'b',
            description: 'vendor-supervisor@taysupply.com | Tio Supervisor',
            createdAt: '2026-11-29T18:00:00Z',
            expiresAt: null,
          },
          {
            id: 'c',
            description: 'vendor-1@taysupply.com | Emp 1',
            createdAt: '2026-11-29T18:05:00Z',
            expiresAt: null,
          },
        ],
      ],
    ]),
    sieveScripts: new Map([
      ['g', [{ id: 'b', name: 'copy-to-info-oversight', blobId: 'svblob1', isActive: true }]],
    ]),
    blobs: new Map<string, Uint8Array | string>([
      ['svblob1', 'require ["copy"];\nredirect :copy "info@taysupply.com";\nkeep;\n'],
      [
        'emblob1',
        Buffer.from('From: buyer@test.local\r\nTo: orders@taysupply.com\r\nSubject: Order 1\r\n\r\nPO 1\r\n'),
      ],
      [
        'emblob2',
        Buffer.from(
          'From: supplier@test.local\r\nDelivered-To: orders@taysupply.com\r\nTo: undisc@test.local\r\nSubject: Order 2\r\n\r\nPO 2\r\n',
        ),
      ],
      [
        'emblob3',
        Buffer.from('From: other@test.local\r\nTo: quotes@taysupply.com\r\nSubject: Quote Only\r\n\r\nNot orders\r\n'),
      ],
    ]),
    mailboxes: new Map([
      [
        'e',
        [
          { id: 'e_in', name: 'Inbox', role: 'inbox', totalEmails: 3 },
          { id: 'e_junk', name: 'Junk Mail', role: 'junk', totalEmails: 0 },
        ],
      ],
      [
        'g',
        [
          { id: 'g_in', name: 'Inbox', role: 'inbox', totalEmails: 38 },
          { id: 'g_junk', name: 'Junk Mail', role: 'junk', totalEmails: 11 },
        ],
      ],
    ]),
    emails: new Map<
      string,
      Array<{
        id: string;
        blobId: string;
        mailboxIds: Record<string, boolean>;
        keywords: Record<string, boolean>;
        receivedAt: string;
        to?: Array<{ email: string }>;
        cc?: Array<{ email: string }>;
        headers?: Array<{ name: string; value: string }>;
      }>
    >([
      [
        'e',
        [
          {
            id: 'm1',
            blobId: 'emblob1',
            mailboxIds: { e_in: true },
            keywords: { $seen: true },
            receivedAt: '2026-11-29T10:00:00Z',
            to: [{ email: 'orders@taysupply.com' }],
          },
          {
            id: 'm2',
            blobId: 'emblob2',
            mailboxIds: { e_in: true },
            keywords: {},
            receivedAt: '2026-11-29T11:00:00Z',
            to: [{ email: 'undisc@test.local' }],
            headers: [{ name: 'Delivered-To', value: '<orders@taysupply.com>' }],
          },
          {
            id: 'm3',
            blobId: 'emblob3',
            mailboxIds: { e_in: true },
            keywords: {},
            receivedAt: '2026-11-29T12:00:00Z',
            to: [{ email: 'quotes@taysupply.com' }],
          },
        ],
      ],
    ]),
    failNextAppPasswordCreate: false,
    updateAliasesPayloads: [],
    nextAccountSeq: 1,
    nextAppPassSeq: 1,
    nextBlobSeq: 1,
  };

  const fetchFn: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const authHdr = new Headers(init?.headers).get('authorization') || '';
    if (!authHdr.startsWith('Basic ')) {
      return new Response('Unauthorized', { status: 401 });
    }

    if (url.includes('/jmap/upload/')) {
      const blobId = `up-${state.nextBlobSeq++}`;
      const body = init?.body;
      state.blobs.set(blobId, typeof body === 'string' ? body : new Uint8Array(body as ArrayBuffer));
      return new Response(JSON.stringify({ blobId }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/jmap/download/')) {
      const parts = url.split('/jmap/download/')[1].split('/');
      const blobId = decodeURIComponent(parts[1] || '');
      const blob = state.blobs.get(blobId);
      if (!blob) return new Response('Not Found', { status: 404 });
      return new Response(typeof blob === 'string' ? blob : Buffer.from(blob), { status: 200 });
    }

    const reqJson = JSON.parse(String(init?.body || '{}')) as {
      methodCalls: Array<[string, Record<string, unknown>, string]>;
    };
    const methodResponses: Array<[string, Record<string, unknown>, string]> = [];

    for (const [methodName, args, callId] of reqJson.methodCalls) {
      if (methodName === 'x:Domain/get') {
        methodResponses.push(['x:Domain/get', { list: state.domains }, callId]);
      } else if (methodName === 'x:Account/get') {
        methodResponses.push(['x:Account/get', { list: [...state.accounts.values()] }, callId]);
      } else if (methodName === 'x:Account/set') {
        const updated: Record<string, unknown> = {};
        const created: Record<string, unknown> = {};
        const updateMap = (args.update ?? {}) as Record<
          string,
          { aliases?: Record<string, { enable: boolean; name: string; domainId: string; description?: string }> }
        >;
        for (const [acctId, patch] of Object.entries(updateMap)) {
          const acct = state.accounts.get(acctId);
          if (acct && patch.aliases) {
            state.updateAliasesPayloads.push({ accountId: acctId, aliases: patch.aliases });
            acct.aliases = patch.aliases;
            updated[acctId] = null;
          }
        }
        const createMap = (args.create ?? {}) as Record<string, Record<string, unknown>>;
        for (const [tempKey, payload] of Object.entries(createMap)) {
          const newId = `dept_${state.nextAccountSeq++}`;
          state.accounts.set(newId, {
            id: newId,
            '@type': String(payload['@type'] || 'User'),
            name: String(payload.name),
            domainId: String(payload.domainId),
            description: payload.description ? String(payload.description) : undefined,
            aliases: (payload.aliases as Record<string, never>) || {},
            credentials: (payload.credentials as Record<string, unknown>) || {},
          });
          state.mailboxes.set(newId, [{ id: `${newId}_in`, name: 'Inbox', role: 'inbox', totalEmails: 0 }]);
          state.emails.set(newId, []);
          state.sieveScripts.set(newId, []);
          state.appPasswords.set(newId, []);
          created[tempKey] = { id: newId };
        }
        methodResponses.push(['x:Account/set', { updated, created }, callId]);
      } else if (methodName === 'x:AppPassword/get') {
        const accountId = String(args.accountId);
        const list = state.appPasswords.get(accountId) ?? [];
        methodResponses.push([
          'x:AppPassword/get',
          { list: [{ id: 'a', description: 'Internal', createdAt: null, expiresAt: null }, ...list] },
          callId,
        ]);
      } else if (methodName === 'x:AppPassword/set') {
        const accountId = String(args.accountId);
        if (state.failNextAppPasswordCreate && args.create) {
          state.failNextAppPasswordCreate = false;
          methodResponses.push([
            'x:AppPassword/set',
            { notCreated: { k0: { type: 'serverFail', description: 'Simulated failure' } } },
            callId,
          ]);
          continue;
        }
        const current = state.appPasswords.get(accountId) ?? [];
        const created: Record<string, unknown> = {};
        const destroyed: string[] = [];
        for (const [k, v] of Object.entries((args.create ?? {}) as Record<string, { description?: string }>)) {
          const newId = `ap_${state.nextAppPassSeq++}`;
          const secret = `secret-generated-${newId}-xyz`;
          current.push({
            id: newId,
            description: v.description || '',
            createdAt: '2026-11-29T20:00:00Z',
            expiresAt: null,
          });
          created[k] = { id: newId, secret };
        }
        const destroyIds = (args.destroy as string[] | undefined) ?? [];
        const remaining = current.filter((c) => {
          if (destroyIds.includes(c.id)) {
            destroyed.push(c.id);
            return false;
          }
          return true;
        });
        state.appPasswords.set(accountId, remaining);
        methodResponses.push(['x:AppPassword/set', { created, destroyed }, callId]);
      } else if (methodName === 'SieveScript/get') {
        const accountId = String(args.accountId);
        methodResponses.push([
          'SieveScript/get',
          { list: state.sieveScripts.get(accountId) ?? [] },
          callId,
        ]);
      } else if (methodName === 'SieveScript/validate') {
        const blob = state.blobs.get(String(args.blobId));
        const text = typeof blob === 'string' ? blob : '';
        methodResponses.push([
          'SieveScript/validate',
          { error: text.includes('redirect :copy') ? null : { description: 'bad script' } },
          callId,
        ]);
      } else if (methodName === 'SieveScript/set') {
        const accountId = String(args.accountId);
        const list = state.sieveScripts.get(accountId) ?? [];
        const created: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(
          (args.create ?? {}) as Record<string, { name: string; blobId: string }>,
        )) {
          const sid = `sv_${list.length + 1}`;
          list.push({
            id: sid,
            name: v.name,
            blobId: v.blobId,
            isActive: args.onSuccessActivateScript === `#${k}`,
          });
          created[k] = { id: sid };
        }
        state.sieveScripts.set(accountId, list);
        methodResponses.push(['SieveScript/set', { created }, callId]);
      } else if (methodName === 'Mailbox/get') {
        const accountId = String(args.accountId);
        methodResponses.push(['Mailbox/get', { list: state.mailboxes.get(accountId) ?? [] }, callId]);
      } else if (methodName === 'Email/query') {
        const accountId = String(args.accountId);
        const ids = (state.emails.get(accountId) ?? []).map((m) => m.id);
        methodResponses.push(['Email/query', { ids, total: ids.length }, callId]);
      } else if (methodName === 'Email/get') {
        const accountId = String(args.accountId);
        const wanted = new Set((args.ids as string[]) ?? []);
        const msgs = (state.emails.get(accountId) ?? []).filter((m) => wanted.has(m.id));
        methodResponses.push(['Email/get', { list: msgs }, callId]);
      } else if (methodName === 'Email/import') {
        const accountId = String(args.accountId);
        const dstEmails = state.emails.get(accountId) ?? [];
        const dstMbs = state.mailboxes.get(accountId) ?? [];
        const created: Record<string, unknown> = {};
        for (const [k, em] of Object.entries(
          (args.emails ?? {}) as Record<
            string,
            { blobId: string; mailboxIds: Record<string, boolean>; keywords: Record<string, boolean>; receivedAt?: string }
          >,
        )) {
          const newEmailId = `imp_${dstEmails.length + 1}`;
          dstEmails.push({
            id: newEmailId,
            blobId: em.blobId,
            mailboxIds: em.mailboxIds,
            keywords: em.keywords,
            receivedAt: em.receivedAt || new Date().toISOString(),
          });
          for (const mbId of Object.keys(em.mailboxIds)) {
            const mb = dstMbs.find((x) => x.id === mbId);
            if (mb) mb.totalEmails += 1;
          }
          created[k] = { id: newEmailId };
        }
        state.emails.set(accountId, dstEmails);
        methodResponses.push(['Email/import', { created }, callId]);
      }
    }

    return new Response(JSON.stringify({ methodResponses }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  return {
    state,
    cfg: {
      jmapUrl: 'https://mail.tayco.test/jmap/',
      adminUser: 'admin',
      adminSecret: 'test-admin-secret',
      fetchFn,
    },
  };
}

test('Per-address SMTP routing resolves vendors@taysupply.com independently and strips secrets', async () => {
  const prevEnv: Record<string, string | undefined> = {
    STALWART_SMTP_HOST: process.env.STALWART_SMTP_HOST,
    STALWART_SMTP_USER: process.env.STALWART_SMTP_USER,
    STALWART_SMTP_PASS: process.env.STALWART_SMTP_PASS,
    TAYSUPPLY_SMTP_USER: process.env.TAYSUPPLY_SMTP_USER,
    TAYSUPPLY_SMTP_PASS: process.env.TAYSUPPLY_SMTP_PASS,
    TAYSUPPLY_VENDORS_SMTP_USER: process.env.TAYSUPPLY_VENDORS_SMTP_USER,
    TAYSUPPLY_VENDORS_SMTP_PASS: process.env.TAYSUPPLY_VENDORS_SMTP_PASS,
    TAYCO_ADDRESS_SMTP_JSON: process.env.TAYCO_ADDRESS_SMTP_JSON,
    TAYCO_MAIL_CHANNELS_JSON: process.env.TAYCO_MAIL_CHANNELS_JSON,
  };

  process.env.STALWART_SMTP_HOST = 'mail.tayco.test';
  process.env.STALWART_SMTP_USER = 'info@tayco.llc';
  process.env.STALWART_SMTP_PASS = 'tayco-main-pass';
  process.env.TAYSUPPLY_SMTP_USER = 'info@taysupply.com';
  process.env.TAYSUPPLY_SMTP_PASS = 'taysupply-info-pass';
  process.env.TAYSUPPLY_VENDORS_SMTP_USER = 'vendors@taysupply.com';
  process.env.TAYSUPPLY_VENDORS_SMTP_PASS = 'taysupply-vendors-secret';
  process.env.TAYCO_ADDRESS_SMTP_JSON = JSON.stringify({
    'quotes@taysupply.com': { user: 'quotes@taysupply.com', pass: 'taysupply-quotes-secret' },
  });
  delete process.env.TAYCO_MAIL_CHANNELS_JSON;

  try {
    const taysupply = getMailChannelById('taysupply')!;
    assert.ok(taysupply);

    const vendorsCfg = resolveSmtpConfigForChannel(taysupply, 'vendors@taysupply.com');
    assert.equal(vendorsCfg.user, 'vendors@taysupply.com');
    assert.equal(vendorsCfg.pass, 'taysupply-vendors-secret');
    assert.equal(vendorsCfg.from, 'vendors@taysupply.com');
    assert.equal(hasSmtpAuthForAddress(taysupply, 'vendors@taysupply.com'), true);

    const quotesCfg = resolveSmtpConfigForChannel(taysupply, 'quotes@taysupply.com');
    assert.equal(quotesCfg.user, 'quotes@taysupply.com');
    assert.equal(quotesCfg.pass, 'taysupply-quotes-secret');

    const ordersCfg = resolveSmtpConfigForChannel(taysupply, 'orders@taysupply.com');
    assert.equal(ordersCfg.user, 'info@taysupply.com');
    assert.equal(ordersCfg.pass, 'taysupply-info-pass');

    // Secret stripping check
    const stripped = stripMailChannelSecrets(taysupply) as unknown as Record<string, unknown>;
    assert.equal('smtpUser' in stripped, false);
    assert.equal('smtpPass' in stripped, false);
    assert.equal('addressSmtpCredentials' in stripped, false);
    const pubJson = JSON.stringify(getPublicMailChannels());
    assert.equal(pubJson.includes('taysupply-vendors-secret'), false);
    assert.equal(pubJson.includes('taysupply-info-pass'), false);

    // Notifications callers pass fromEmail SMTP creds cleanly
    const seenConfigs: Array<{ user?: string; pass?: string; from?: string }> = [];
    const replyRes = await sendAdminSubmissionReply({
      submissionId: 'sub-1',
      toEmail: 'vendor@partner.test',
      subject: 'Vendor Onboarding',
      bodyText: 'Please submit your W-9.',
      brandId: 'taysupply',
      fromEmail: 'vendors@taysupply.com',
      sendStalwart: async (opts) => {
        seenConfigs.push({ user: opts.config?.user, pass: opts.config?.pass, from: opts.config?.from });
        return {
          accepted: true as const,
          provider: 'stalwart' as const,
          response: '250 2.0.0 Ok',
          recipients: ['vendor@partner.test'],
          tlsUpgraded: true,
          queueId: 'q1',
          messageId: '<q1@tayco.test>',
        };
      },
    });
    assert.equal(replyRes.ok, true);
    assert.equal(seenConfigs[0].user, 'vendors@taysupply.com');
    assert.equal(seenConfigs[0].pass, 'taysupply-vendors-secret');

    const composeRes = await sendAdminComposeEmail({
      toEmails: ['vendor@partner.test'],
      subject: 'Direct Vendor Dispatch',
      bodyText: 'Pallet ready.',
      brandId: 'taysupply',
      fromEmail: 'vendors@taysupply.com',
      sendStalwart: async (opts) => {
        seenConfigs.push({ user: opts.config?.user, pass: opts.config?.pass, from: opts.config?.from });
        return {
          accepted: true as const,
          provider: 'stalwart' as const,
          response: '250 2.0.0 Ok',
          recipients: ['vendor@partner.test'],
          tlsUpgraded: true,
          queueId: 'q2',
          messageId: '<q2@tayco.test>',
        };
      },
    });
    assert.equal(composeRes.ok, true);
    assert.equal(seenConfigs[1].user, 'vendors@taysupply.com');
    assert.equal(seenConfigs[1].pass, 'taysupply-vendors-secret');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('Stalwart directory isolation rejects atlasbank.us, rolls back aliases, and protects slots a/0', async () => {
  const { state, cfg } = createMockStalwartHarness();

  // 1. Listing excludes atlasbank.us and hides credential slot 'a'
  const snap = await listDepartmentMailboxes(cfg);
  assert.equal(snap.configured, true);
  assert.equal(
    snap.departments.some((d) => d.domain === 'atlasbank.us'),
    false,
  );
  assert.equal(snap.departments.length, 1);
  assert.equal(
    snap.departments.some((d) => d.email === 'noreply@tayco.llc'),
    false,
  );
  const randolfHubAlias = snap.hubAccounts
    .flatMap((h) => h.aliases)
    .find((a) => a.email === 'randolf@taysupply.com');
  assert.equal(randolfHubAlias?.promotable, false);
  assert.equal(snap.departments[0].email, 'vendors@taysupply.com');
  assert.equal(snap.departments[0].sieveActive, true);
  assert.equal(snap.departments[0].sieveOversightTarget, 'info@taysupply.com');
  assert.equal(snap.departments[0].inboxEmails, 38);
  assert.equal(snap.departments[0].totalEmails, 49);
  assert.equal(
    snap.departments[0].credentials.some((c) => c.id === 'a' || c.id === '0'),
    false,
  );
  assert.equal(snap.departments[0].credentials.length, 2);

  // 2. Reject atlasbank.us on all mutation functions
  await assert.rejects(
    () =>
      issueDepartmentAccess(
        { departmentEmail: 'ops@atlasbank.us', loginLocalPart: 'rogue', displayName: 'Rogue' },
        cfg,
      ),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 403,
  );
  await assert.rejects(
    () =>
      revokeDepartmentAccess(
        { departmentEmail: 'ops@atlasbank.us', credentialId: 'b' },
        cfg,
      ),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 403,
  );
  await assert.rejects(
    () => promoteAliasToDepartment({ aliasEmail: 'wire@atlasbank.us' }, cfg),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 403,
  );

  // 3. Reject issuing AppPassword on primary hub info@taysupply.com
  await assert.rejects(
    () =>
      issueDepartmentAccess(
        { departmentEmail: 'info@taysupply.com', loginLocalPart: 'helper', displayName: 'Helper' },
        cfg,
      ),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 403,
  );

  // 4. Reject colliding login alias already assigned to info@taysupply.com
  await assert.rejects(
    () =>
      issueDepartmentAccess(
        { departmentEmail: 'vendors@taysupply.com', loginLocalPart: 'orders', displayName: 'Collision' },
        cfg,
      ),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 409,
  );

  // 5. Alias rollback when AppPassword creation fails
  state.failNextAppPasswordCreate = true;
  await assert.rejects(
    () =>
      issueDepartmentAccess(
        {
          departmentEmail: 'vendors@taysupply.com',
          loginLocalPart: 'vendor-rollback',
          displayName: 'Rollback Check',
        },
        cfg,
      ),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 400,
  );
  const gAliasesAfterRollback = Object.values(state.accounts.get('g')!.aliases).map((a) => a.name);
  assert.equal(gAliasesAfterRollback.includes('vendor-rollback'), false);

  // 6. Successful issue + protect slot 'a'/'0' + revoke re-indexes aliases without gaps
  const issued = await issueDepartmentAccess(
    {
      departmentEmail: 'vendors@taysupply.com',
      loginLocalPart: 'vendor-2',
      displayName: 'Empleado 2 Vendor',
    },
    cfg,
  );
  assert.equal(issued.ok, true);
  assert.equal(issued.loginEmail, 'vendor-2@taysupply.com');
  assert.equal(issued.aliasCreated, true);
  assert.ok(issued.appPassword.length > 10);

  for (const slot of ['a', '0']) {
    await assert.rejects(
      () =>
        revokeDepartmentAccess(
          { departmentEmail: 'vendors@taysupply.com', credentialId: slot },
          cfg,
        ),
      (err: unknown) => err instanceof StalwartDirectoryError && err.status === 403,
    );
  }

  // Revoke 'b' (vendor-supervisor) from middle index "0" and verify contiguous "0","1" re-index
  const revoked = await revokeDepartmentAccess(
    { departmentEmail: 'vendors@taysupply.com', credentialId: 'b', removeLoginAlias: true },
    cfg,
  );
  assert.equal(revoked.removedAliasEmail, 'vendor-supervisor@taysupply.com');
  const gAliasKeys = Object.keys(state.accounts.get('g')!.aliases);
  assert.deepEqual(gAliasKeys, ['0', '1']);
  assert.deepEqual(
    Object.values(state.accounts.get('g')!.aliases).map((a) => a.name),
    ['vendor-1', 'vendor-2'],
  );

  // 7. Promote orders@taysupply.com into isolated account with Sieve oversight + lossless history copy
  await assert.rejects(
    () => promoteAliasToDepartment({ aliasEmail: 'noreply@taysupply.com' }, cfg),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 400,
  );
  await assert.rejects(
    () => promoteAliasToDepartment({ aliasEmail: 'randolf@taysupply.com' }, cfg),
    (err: unknown) => err instanceof StalwartDirectoryError && err.status === 400,
  );
  const promoted = await promoteAliasToDepartment(
    { aliasEmail: 'orders@taysupply.com', displayName: 'TaySupply Orders' },
    cfg,
  );
  assert.equal(promoted.ok, true);
  assert.equal(promoted.departmentEmail, 'orders@taysupply.com');
  assert.equal(promoted.sieveActive, true);
  assert.equal(promoted.oversightEmail, 'info@taysupply.com');
  assert.equal(promoted.copiedCount, 2); // emblob1 (To:) + emblob2 (Delivered-To:)
  assert.equal(promoted.failedCount, 0);
  const promotedSieve = state.sieveScripts.get(promoted.accountId)?.find((s) => s.isActive);
  assert.equal(promotedSieve?.name, OVERSIGHT_SCRIPT_NAME);
  const promotedSieveText = String(state.blobs.get(promotedSieve!.blobId));
  assert.equal(parseSieveCopyTarget(promotedSieveText), 'info@taysupply.com');
  assert.match(promotedSieveText, /if address :is "from" "info@taysupply\.com"/);
  assert.match(promotedSieveText, /"orders@taysupply\.com"/);
  assert.match(promotedSieveText, /discard;/);
  // Original hub emails stayed intact AND remaining hub aliases reindexed cleanly "0","1","2"
  assert.equal(state.emails.get('e')!.length, 3);
  assert.deepEqual(Object.keys(state.accounts.get('e')!.aliases), ['0', '1', '2']);
  assert.deepEqual(
    Object.values(state.accounts.get('e')!.aliases).map((a) => a.name),
    ['quotes', 'noreply', 'randolf'],
  );
});

test('/api/admin/mail-departments route enforces 401 unauth, 403 non-admin, 403 cross-origin, and 200 admin', async () => {
  resetAdminMailRateLimitForTests();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tayco-mail-dept-route-'));
  const prevEnv: Record<string, string | undefined> = {
    TAYCO_ERP_DB_PATH: process.env.TAYCO_ERP_DB_PATH,
    TAYCO_AUTH_DB_PATH: process.env.TAYCO_AUTH_DB_PATH,
    TAYCO_DATA_ENCRYPTION_KEY: process.env.TAYCO_DATA_ENCRYPTION_KEY,
    TAYCO_SESSION_SECRET: process.env.TAYCO_SESSION_SECRET,
    TAYCO_PASSWORD_PEPPER: process.env.TAYCO_PASSWORD_PEPPER,
    TAYCO_APP_URL: process.env.TAYCO_APP_URL,
    STALWART_JMAP_ADMIN_URL: process.env.STALWART_JMAP_ADMIN_URL,
    STALWART_ADMIN_USER: process.env.STALWART_ADMIN_USER,
    STALWART_ADMIN_SECRET: process.env.STALWART_ADMIN_SECRET,
  };

  process.env.TAYCO_ERP_DB_PATH = path.join(dir, 'erp.sqlite');
  process.env.TAYCO_AUTH_DB_PATH = path.join(dir, 'auth.sqlite');
  process.env.TAYCO_DATA_ENCRYPTION_KEY = randomBytes(32).toString('hex');
  process.env.TAYCO_SESSION_SECRET = randomBytes(32).toString('hex');
  process.env.TAYCO_PASSWORD_PEPPER = randomBytes(16).toString('hex');
  process.env.TAYCO_APP_URL = 'https://tayco.test';
  delete process.env.STALWART_JMAP_ADMIN_URL;
  delete process.env.STALWART_ADMIN_USER;
  delete process.env.STALWART_ADMIN_SECRET;

  try {
    // Unauthenticated GET -> 401
    const unauthRes = await mailDepartmentsRoute.GET(
      new Request('https://tayco.test/api/admin/mail-departments'),
    );
    assert.equal(unauthRes.status, 401);

    // Unauthenticated POST with valid origin -> 401
    const unauthPost = await mailDepartmentsRoute.POST(
      new Request('https://tayco.test/api/admin/mail-departments', {
        method: 'POST',
        headers: { origin: 'https://tayco.test', 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'issue_access' }),
      }),
    );
    assert.equal(unauthPost.status, 401);

    // Non-admin user -> 403
    const staffPassword = 'Strong-Staff-Password-2026!';
    await auth.provisionAdmin('staff@tayco.llc', staffPassword);
    const authDb = new DatabaseSync(process.env.TAYCO_AUTH_DB_PATH);
    authDb.prepare("UPDATE auth_users SET role='staff' WHERE email='staff@tayco.llc'").run();
    authDb.close();
    const staffLogin = await auth.signIn('staff@tayco.llc', staffPassword);
    const staffCookie = `tayco_session=${encodeURIComponent(staffLogin.cookie)}`;

    const staffRes = await mailDepartmentsRoute.GET(
      new Request('https://tayco.test/api/admin/mail-departments', {
        headers: { cookie: staffCookie },
      }),
    );
    assert.equal(staffRes.status, 403);

    // Admin user -> 200 GET (unconfigured banner payload), 403 cross-origin POST
    const adminPassword = 'Strong-Admin-Password-2026!';
    await auth.provisionAdmin('admin@tayco.llc', adminPassword);
    const adminLogin = await auth.signIn('admin@tayco.llc', adminPassword);
    const adminCookie = `tayco_session=${encodeURIComponent(adminLogin.cookie)}`;

    const crossOriginPost = await mailDepartmentsRoute.POST(
      new Request('https://tayco.test/api/admin/mail-departments', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          cookie: adminCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ action: 'issue_access' }),
      }),
    );
    assert.equal(crossOriginPost.status, 403);

    const adminGet = await mailDepartmentsRoute.GET(
      new Request('https://tayco.test/api/admin/mail-departments', {
        headers: { cookie: adminCookie },
      }),
    );
    assert.equal(adminGet.status, 200);
    assert.equal(adminGet.headers.get('cache-control'), 'private, no-store, max-age=0');
    const adminJson = (await adminGet.json()) as { configured: boolean; mailHost: string };
    assert.equal(adminJson.configured, false);
    assert.equal(adminJson.mailHost, 'mail.tayco.llc');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp file lock
    }
  }
});

test('Sieve oversight and Sent routing builders emit validated anti-bounce and :flags Seen rules', () => {
  assert.equal(OVERSIGHT_SCRIPT_NAME, 'copy-to-info-oversight');
  assert.equal(OVERSIGHT_SENT_ROUTING_SCRIPT_NAME, 'file-department-sent');

  const defaultOversight = buildOversightSieveScript('info@taysupply.com');
  assert.equal(
    defaultOversight,
    [
      'require ["copy"];',
      'if address :is "from" "info@taysupply.com" {',
      '  keep;',
      '  stop;',
      '}',
      'redirect :copy "info@taysupply.com";',
      'keep;',
      '',
    ].join('\n'),
  );
  assert.equal(parseSieveCopyTarget(defaultOversight), 'info@taysupply.com');
  assert.doesNotMatch(defaultOversight, /discard;/);

  const deptOversight = buildOversightSieveScript('Info@TaySupply.com', [
    'vendors@taysupply.com',
    'vendor-supervisor@taysupply.com',
    'vendor-1@taysupply.com',
    'vendor-2@taysupply.com',
    'VENDOR-2@taysupply.com',
  ]);
  assert.equal(
    deptOversight,
    [
      'require ["copy"];',
      'if address :is "from" "info@taysupply.com" {',
      '  keep;',
      '  stop;',
      '}',
      'if address :is "from" [',
      '  "vendors@taysupply.com",',
      '  "vendor-supervisor@taysupply.com",',
      '  "vendor-1@taysupply.com",',
      '  "vendor-2@taysupply.com"',
      '] {',
      '  redirect :copy "info@taysupply.com";',
      '  discard;',
      '  stop;',
      '}',
      'redirect :copy "info@taysupply.com";',
      'keep;',
      '',
    ].join('\n'),
  );
  assert.equal(parseSieveCopyTarget(deptOversight), 'info@taysupply.com');

  const sentRouting = buildOversightSentRoutingSieveScript('Info@TaySupply.com', [
    'vendors@taysupply.com',
    'vendor-supervisor@taysupply.com',
    'vendor-1@taysupply.com',
    'vendor-2@taysupply.com',
  ]);
  assert.equal(
    sentRouting,
    [
      'require ["fileinto", "imap4flags"];',
      'if allof (',
      '  address :is "from" [',
      '    "vendors@taysupply.com",',
      '    "vendor-supervisor@taysupply.com",',
      '    "vendor-1@taysupply.com",',
      '    "vendor-2@taysupply.com"',
      '  ],',
      '  not address :is "to" "info@taysupply.com"',
      ') {',
      '  fileinto :flags ["\\\\Seen"] "Sent Items";',
      '  stop;',
      '}',
      'keep;',
      '',
    ].join('\n'),
  );
  assert.ok(sentRouting.includes('fileinto :flags ["\\\\Seen"] "Sent Items";'));
  assert.equal(buildOversightSentRoutingSieveScript('info@taysupply.com', []), 'keep;\n');
});

test('appendSentEmailToStalwart imports portal-sent RFC5322 mail into sender & hub Sent Items without breaking SMTP on error', async () => {
  const { state, cfg } = createMockStalwartHarness();
  state.accounts.set('d', {
    id: 'd',
    '@type': 'User',
    name: 'info',
    domainId: 't',
    description: 'TAYCO Hub',
    aliases: {
      '0': { enable: true, name: 'estimating', domainId: 't', description: 'Estimating' },
    },
    credentials: { '0': { credentialId: 'a', '@type': 'Password' } },
  });
  state.mailboxes.set('e', [
    { id: 'e_in', name: 'Inbox', role: 'inbox', totalEmails: 0 },
    { id: 'e_sent', name: 'Sent Items', role: 'sent', totalEmails: 0 },
  ]);
  state.mailboxes.set('g', [
    { id: 'g_in', name: 'Inbox', role: 'inbox', totalEmails: 0 },
    { id: 'g_sent', name: 'Sent Items', role: 'sent', totalEmails: 0 },
  ]);
  state.mailboxes.set('d', [
    { id: 'd_in', name: 'Inbox', role: 'inbox', totalEmails: 0 },
    { id: 'd_sent', name: 'Sent Items', role: 'sent', totalEmails: 0 },
  ]);

  // 1. Department account (vendors@) + hub (info@taysupply.com) -> saved in BOTH g and e Sent Items as $seen
  const resVendors = await appendSentEmailToStalwart(
    {
      rawRfc5322: 'From: vendors@taysupply.com\r\nTo: a@b.test\r\nSubject: Vendor Sync\r\n\r\nHello',
      fromEmail: 'vendors@taysupply.com',
      channelHubEmail: 'info@taysupply.com',
    },
    cfg,
  );
  assert.equal(resVendors.skipped, false);
  assert.deepEqual(resVendors.errors, []);
  assert.deepEqual(resVendors.savedAccounts, ['g', 'e']);
  assert.equal(state.emails.get('g')!.filter((m) => m.mailboxIds.g_sent && m.keywords.$seen).length, 1);
  assert.equal(state.emails.get('e')!.filter((m) => m.mailboxIds.e_sent && m.keywords.$seen).length, 1);

  // 2. Alias on hub (orders@taysupply.com) + hub -> deduplicates to single import on 'e'
  const resOrders = await appendSentEmailToStalwart(
    {
      rawRfc5322: 'From: orders@taysupply.com\r\nTo: a@b.test\r\nSubject: Order Sync\r\n\r\nHello',
      fromEmail: 'orders@taysupply.com',
      channelHubEmail: 'info@taysupply.com',
    },
    cfg,
  );
  assert.deepEqual(resOrders.savedAccounts, ['e']);
  assert.equal(state.emails.get('e')!.filter((m) => m.mailboxIds.e_sent).length, 2);

  // 3. TAYCO hub / alias -> saved in 'd' Sent Items
  const resTayco = await appendSentEmailToStalwart(
    {
      rawRfc5322: 'From: estimating@tayco.llc\r\nTo: c@d.test\r\nSubject: Bid\r\n\r\nHello',
      fromEmail: 'estimating@tayco.llc',
      channelHubEmail: 'info@tayco.llc',
    },
    cfg,
  );
  assert.deepEqual(resTayco.savedAccounts, ['d']);
  assert.equal(state.emails.get('d')!.filter((m) => m.mailboxIds.d_sent && m.keywords.$seen).length, 1);

  // 4. sendAdminComposeEmail calls appendSentToStalwart and succeeds even when append throws
  const mockRawMessage = 'From: vendors@taysupply.com\r\nTo: supplier@test.local\r\nSubject: Test\r\n\r\nSync check body.';
  let appendedPayload: { fromEmail: string; channelHubEmail?: string; rawRfc5322: string } | null = null;
  const okCompose = await sendAdminComposeEmail({
    brandId: 'taysupply',
    fromEmail: 'vendors@taysupply.com',
    toEmails: ['supplier@test.local'],
    subject: 'Test Portal->Stalwart Hook',
    bodyText: 'Sync check body.',
    sendStalwart: async () => ({
      accepted: true,
      provider: 'stalwart',
      messageId: '<portal-sync-test@taysupply.com>',
      queueId: 'Q-1',
      response: '250 OK',
      recipients: ['supplier@test.local'],
      tlsUpgraded: true,
      raw: mockRawMessage,
    }),
    appendSentToStalwart: async (inp) => {
      appendedPayload = {
        fromEmail: inp.fromEmail,
        channelHubEmail: inp.channelHubEmail,
        rawRfc5322: inp.rawRfc5322,
      };
      throw new Error('simulated jmap timeout');
    },
  });
  assert.equal(okCompose.ok, true);
  assert.deepEqual(appendedPayload, {
    fromEmail: 'vendors@taysupply.com',
    channelHubEmail: 'info@taysupply.com',
    rawRfc5322: mockRawMessage,
  });
});

test('development@tayco.llc and development@taysupply.com isolated dev-outreach routing parity', () => {
  assert.equal(ISOLATED_NON_OVERSIGHT_DEPARTMENTS.has('development'), true);
  assert.equal(ISOLATED_NON_OVERSIGHT_DEPARTMENTS.has('projects'), false);

  // 1. Both brands expose isolated development@ profiles (and TAYCO exposes general@ hub + all 6 branches)
  const tayco = getMailChannelById('tayco');
  const taysupply = getMailChannelById('taysupply');
  assert.ok(tayco?.allowedAddresses.includes('development@tayco.llc'));
  assert.ok(tayco?.allowedAddresses.includes('general@tayco.llc'));
  assert.ok(tayco?.allowedAddresses.includes('projects@tayco.llc'));
  assert.equal(
    tayco?.senderProfiles.find((p) => p.email === 'general@tayco.llc')?.roleLabel,
    'Master Hub & Oversight',
  );
  assert.ok(taysupply?.allowedAddresses.includes('development@taysupply.com'));
  assert.equal(
    tayco?.senderProfiles.find((p) => p.email === 'development@tayco.llc')?.defaultDisplayName,
    'TAYCO Development',
  );
  assert.equal(
    taysupply?.senderProfiles.find((p) => p.email === 'development@taysupply.com')?.defaultDisplayName,
    'TaySupply Development',
  );

  // 2. Sieve dev-outreach block diverts EN/ES dev & web offers before oversight copy and exempts internal + trade mail
  const block = buildDevOutreachFilterSieveBlock('development@taysupply.com');
  assert.match(block, /not address :domain :is "from" \["tayco\.llc", "taysupply\.com"\]/);
  assert.match(block, /"wholesale"/);
  assert.match(block, /"dealer account"/);
  assert.match(block, /"full-stack developer"/);
  assert.match(block, /"dropshipping platform"/);
  assert.match(block, /"desarrollador"/);
  assert.match(block, /redirect "development@taysupply\.com";\n  stop;/);

  const deptWithDev = buildOversightSieveScript(
    'info@taysupply.com',
    ['vendors@taysupply.com'],
    { devRoutingEmail: 'development@taysupply.com' },
  );
  assert.match(deptWithDev, /^require \["copy", "body"\];/);
  const devIdx = deptWithDev.indexOf('redirect "development@taysupply.com";');
  const oversightCopyIdx = deptWithDev.lastIndexOf('redirect :copy "info@taysupply.com";');
  assert.ok(devIdx > 0 && oversightCopyIdx > devIdx, 'dev redirect must run BEFORE oversight copy');

  const hubWithDev = buildOversightSentRoutingSieveScript(
    'info@taysupply.com',
    ['vendors@taysupply.com'],
    { devRoutingEmail: 'development@taysupply.com' },
  );
  assert.match(hubWithDev, /^require \["fileinto", "imap4flags", "body"\];/);
  assert.ok(hubWithDev.includes('redirect "development@taysupply.com";'));
  assert.ok(hubWithDev.endsWith('keep;\n'));

  // 3. TAYCO extended filter covers business consultants, cold insurance offers, funding programs AND exempts active policies
  const taycoBlock = buildDevOutreachFilterSieveBlock('development@tayco.llc');
  assert.match(taycoBlock, /"business consultant"/);
  assert.match(taycoBlock, /"commercial insurance quote"/);
  assert.match(taycoBlock, /"business funding"/);
  assert.match(taycoBlock, /"programa de fondeo"/);
  assert.match(taycoBlock, /"policy number"/);
  assert.match(taycoBlock, /"active policy"/);
  assert.match(taycoBlock, /"renewal notice"/);
  assert.match(taycoBlock, /"negligence claim"/);
  assert.match(taycoBlock, /not body :text :contains \[/);
  assert.match(taycoBlock, /redirect "development@tayco\.llc";\n  stop;/);
  // TaySupply block stays scoped to dev/web without TAYCO-only categories
  assert.equal(block.includes('"business funding"'), false);
});
