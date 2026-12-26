import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createDirectController,
  DIRECT_RECORD_ID,
  normalizeDirectCatalog,
  normalizeDirectPromotion,
  normalizeDirectUsage,
  restoreDirectToolRequest,
  TOOL_ALIAS_RECORD_ID,
} from '../lib/direct-auth.js';
import { generateJwk, verifyProof } from '../lib/vendor/freecode2api/dpop.mjs';

const AUTH = 'https://auth.freecode.sh';
const API = 'https://api.freecode.sh';
const INFERENCE = `${API}/api/workspace/inference/v1/messages`;

function memoryCredentials() {
  const records = new Map();
  return {
    async readRecord(key) {
      const record = records.get(key);
      return record === undefined ? undefined : structuredClone(record);
    },
    async modifyRecord(key, mutate) {
      const current = records.get(key);
      const next = await mutate(current === undefined ? undefined : structuredClone(current));
      if (next !== undefined) records.set(key, structuredClone(next));
      const record = records.get(key);
      return record === undefined ? undefined : structuredClone(record);
    },
    async deleteRecord(key) { records.delete(key); },
    peek(key = DIRECT_RECORD_ID) { return records.has(key) ? structuredClone(records.get(key)) : undefined; },
  };
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

function fakeFreeCode() {
  let polls = 0;
  const calls = [];
  const refreshes = [];
  async function fetchImpl(input, init = {}) {
    const url = typeof input === 'string' ? input : input.url;
    const method = String(init.method || 'GET').toUpperCase();
    const headers = { ...(init.headers || {}) };
    calls.push({ url, method, headers, body: init.body });
    if (url === `${AUTH}/api/auth/device/code`) {
      return json({
        device_code: 'device-secret',
        user_code: 'TEST-CODE',
        verification_uri: 'https://freecode.sh/activate',
        verification_uri_complete: 'https://freecode.sh/activate?user_code=TEST-CODE',
        expires_in: 900,
        interval: 1,
      });
    }
    if (url === `${AUTH}/api/auth/oauth2/token`) {
      const form = new URLSearchParams(String(init.body || ''));
      if (form.get('grant_type') === 'refresh_token') {
        refreshes.push(form.get('refresh_token'));
        return json({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600 });
      }
      polls += 1;
      if (polls === 1) return json({ error: 'authorization_pending' }, 400);
      return json({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600 });
    }
    if (url === `${API}/api/auth/get-session`) return json({ user: { id: 'user-1', name: 'Test User', email: 'test@example.invalid' } });
    if (url === `${API}/api/workspace/funded-models`) {
      return json({
        models: [
          { id: 'free', label: 'DeepSeek old label' },
          { id: 'muse-ember', label: 'Muse Ember 1.1' },
          { id: 'gemini-neon', label: 'Gemini Helium' },
        ],
        defaultModel: 'free',
      });
    }
    if (url === `${API}/api/workspace/usage`) {
      return json({ usage: { today: { usedRatio: 0.4, resetsAt: '2026-12-27T00:00:00Z' }, totals: { tokens: 1234, messages: 5 } } });
    }
    if (url === INFERENCE) return json({ ok: true });
    return json({ error: 'not_found' }, 404);
  }
  return { fetchImpl, calls, refreshes };
}

test('normalizers keep only safe catalog and account-usage fields', () => {
  const catalog = normalizeDirectCatalog({
    models: [{ id: 'free', label: 'Old DeepSeek' }, { id: 'gemini-neon' }, { id: 'future-model', label: 'Future Model' }],
  });
  assert.deepEqual(catalog.models, [
    { id: 'free', publicId: 'deepseek-flash-1214', name: 'DeepSeek Flash 1214' },
    { id: 'gemini-neon', publicId: 'gemini-helium', name: 'Gemini Helium' },
    { id: 'future-model', publicId: 'future-model', name: 'Future Model' },
  ]);
  const usage = normalizeDirectUsage({
    today: { usedRatio: 0.25, resetsAt: '2026-12-27T00:00:00Z', privateThing: 'drop me' },
    totals: { tokens: 99, messages: 3, other: 'drop me' },
    secret: 'drop me',
  });
  assert.deepEqual(usage, {
    today: { usedRatio: 0.25, remainingRatio: 0.75, resetsAt: '2026-12-27T00:00:00Z' },
    totals: { tokens: 99, messages: 3 },
  });
  const withPromotion = normalizeDirectCatalog({
    models: [{ id: 'gemini-neon', label: 'Gemini Helium' }],
    promotion: { model: 'gemini-neon', label: 'Gemini Helium', usedRatio: 0.16, available: true, resetsAt: '2027-01-02T01:43:46.592Z', secret: 'drop' },
    astraPromotion: { model: 'gpt-astra', label: 'GPT Astra', usedRatio: 0.5, available: false },
  });
  assert.deepEqual(withPromotion.promotion, {
    model: 'gemini-helium',
    label: 'Gemini Helium',
    usedRatio: 0.16,
    remainingRatio: 0.84,
    available: true,
    resetsAt: '2027-01-02T01:43:46.592Z',
  });
  assert.deepEqual(withPromotion.astraPromotion, {
    model: 'gpt-astra',
    label: 'GPT Astra',
    usedRatio: 0.5,
    remainingRatio: 0.5,
    available: false,
  });
  assert.equal(normalizeDirectPromotion({ model: 'gemini-neon', usedRatio: 1.2, available: true }).remainingRatio, 0);
  assert.equal(normalizeDirectPromotion({ model: 'gemini-neon', usedRatio: Number.NaN }), undefined);
});

test('device login stores rotating credentials, signs requests, and refreshes once under concurrency', async () => {
  const credentials = memoryCredentials();
  const fake = fakeFreeCode();
  let clock = Date.now();
  let changes = 0;
  const controller = createDirectController({
    credentials,
    fetchImpl: fake.fetchImpl,
    now: () => clock,
    onChange: () => { changes += 1; },
    detectIdentityImpl: () => ({ version: 1, fingerprint: 'test-fingerprint', quality: 'strong', components: { os_machine: 'abc' } }),
  });
  await controller.ready();
  assert.equal(controller.active(), false);

  const flow = await controller.startLogin();
  assert.equal(flow.status, 'pending');
  assert.equal(flow.userCode, 'TEST-CODE');
  assert.equal('jwk' in flow, false);
  assert.equal('deviceCode' in flow, false);

  const pending = await controller.pollLogin();
  assert.equal(pending.status, 'pending');
  const signedIn = await controller.pollLogin();
  assert.equal(signedIn.status, 'signed_in');
  assert.equal(signedIn.account.name, 'Test User');
  assert.equal(controller.active(), true);
  assert.ok(changes >= 1);

  const stored = credentials.peek();
  assert.equal(stored.kind, 'grant');
  assert.equal(stored.payload.accessToken, 'access-1');
  assert.equal(stored.payload.refreshToken, 'refresh-1');
  assert.equal(stored.payload.dpopJwk.kty, 'EC');
  assert.ok(stored.payload.dpopJwk.d.length > 40);
  const publicStatus = JSON.stringify(await controller.status());
  for (const secret of ['access-1', 'refresh-1', stored.payload.dpopJwk.d, 'device-secret']) {
    assert.equal(publicStatus.includes(secret), false);
  }

  const response = await controller.authenticatedFetch(INFERENCE, {
    method: 'POST',
    headers: {
      'x-api-key': 'freecode-direct-dpop',
      'content-type': 'application/json',
      'anthropic-version': '2023-06-01',
    },
    body: '{"model":"gemini-neon"}',
  });
  assert.equal(response.status, 200);
  const inferenceCall = fake.calls.findLast(call => call.url === INFERENCE);
  assert.equal(inferenceCall.headers['x-api-key'], undefined);
  assert.equal(inferenceCall.headers.authorization, 'DPoP access-1');
  assert.equal(inferenceCall.headers['x-freecode-version'], '0.1.0-rc.2037');
  assert.ok(inferenceCall.headers['x-freecode-machine-identity']);
  assert.equal(inferenceCall.body, '{"model":"gemini-neon"}');
  const proof = await verifyProof(inferenceCall.headers.dpop, 'POST', INFERENCE);
  assert.equal(proof.ath, createHash('sha256').update('access-1').digest('base64url'));

  // Move the clock past the access-token lifetime. Two concurrent requests
  // must share one refresh because the upstream rotates refresh tokens.
  clock += 3_601_000;
  const beforeRefresh = fake.refreshes.length;
  const [a, b] = await Promise.all([
    controller.authenticatedFetch(INFERENCE, { method: 'POST', body: '{"n":1}' }),
    controller.authenticatedFetch(INFERENCE, { method: 'POST', body: '{"n":2}' }),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(fake.refreshes.length - beforeRefresh, 1);
  assert.equal(fake.refreshes.at(-1), 'refresh-1');
  assert.equal(credentials.peek().payload.refreshToken, 'refresh-2');
  const latest = fake.calls.filter(call => call.url === INFERENCE).slice(-2);
  assert.ok(latest.every(call => call.headers.authorization === 'DPoP access-2'));

  await controller.logout();
  assert.equal(credentials.peek(), undefined);
  assert.equal(controller.active(), false);
});

test('direct requests register a missing device on 403 and retry a 401 after rotating the token', async () => {
  const credentials = memoryCredentials();
  const jwk = await generateJwk();
  await credentials.modifyRecord(DIRECT_RECORD_ID, async () => ({
    kind: 'grant',
    payload: {
      accessToken: 'access-old',
      refreshToken: 'refresh-old',
      expiresAt: Date.now() + 3_600_000,
      dpopJwk: jwk,
      machineIdentity: 'test-machine',
      installId: 'h1_test',
      platform: 'win32',
      arch: 'x64',
      timezone: 'UTC',
      account: { name: 'Test', email: 'test@example.invalid' },
    },
  }));
  let inference = 0;
  let sessions = 0;
  let refreshes = 0;
  const seenAuth = [];
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url === `${AUTH}/api/auth/oauth2/token`) {
      refreshes += 1;
      return json({ access_token: 'access-new', refresh_token: 'refresh-new', expires_in: 3600 });
    }
    if (url === `${API}/api/auth/get-session`) {
      sessions += 1;
      return json({ user: { id: 'user-1' } });
    }
    if (url === INFERENCE) {
      inference += 1;
      seenAuth.push(init.headers.authorization);
      if (inference === 1) return json({ code: 'device_verification_required' }, 403);
      if (inference === 3) return json({ error: { type: 'unauthorized' } }, 401);
      return json({ ok: true });
    }
    return json({ error: 'not_found' }, 404);
  };
  const controller = createDirectController({ credentials, fetchImpl });
  await controller.ready();

  const registered = await controller.authenticatedFetch(INFERENCE, { method: 'POST', body: '{"n":1}' });
  assert.equal(registered.status, 200);
  assert.equal(inference, 2);
  assert.equal(sessions, 1);
  assert.equal(refreshes, 0);

  const refreshed = await controller.authenticatedFetch(INFERENCE, { method: 'POST', body: '{"n":2}' });
  assert.equal(refreshed.status, 200);
  assert.equal(inference, 4);
  assert.equal(refreshes, 1);
  assert.deepEqual(seenAuth, ['DPoP access-old', 'DPoP access-old', 'DPoP access-old', 'DPoP access-new']);
  assert.equal(credentials.peek().payload.refreshToken, 'refresh-new');
});

test('tool replay restores full vertex ids and omits unrecoverable legacy truncated cycles', () => {
  const full = `freecode_vertex_${'A'.repeat(220)}`;
  const alias = 'fc_tool_0123456789abcdef0123456789abcdef';
  const legacy = `freecode_vertex_${'B'.repeat(48)}`;
  assert.equal(legacy.length, 64);
  const payload = {
    messages: [
      { role: 'user', content: 'do a tool' },
      { role: 'assistant', content: [{ type: 'text', text: 'calling' }, { type: 'tool_use', id: alias, name: 'write', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: alias, content: 'ok' }] },
      { role: 'assistant', content: [{ type: 'tool_use', id: legacy, name: 'write', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: legacy, content: 'ok' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'keep this text' }, { type: 'tool_use', id: 'normal_id', name: 'other', input: {} }] },
      { role: 'user', content: [{ type: 'text', text: 'continue' }] },
    ],
  };
  const stats = restoreDirectToolRequest(payload, new Map([[alias, full]]));
  assert.equal(stats.restored, 2);
  assert.equal(stats.droppedLegacy, 2);
  assert.equal(payload.messages[1].content[1].id, full);
  assert.equal(payload.messages[2].content[0].tool_use_id, full);
  assert.deepEqual(payload.messages[3].content, [{ type: 'text', text: 'keep this text' }, { type: 'tool_use', id: 'normal_id', name: 'other', input: {} }]);
  assert.deepEqual(payload.messages.at(-1), { role: 'user', content: [{ type: 'text', text: 'continue' }] });
  assert.equal(payload.messages.length, 5);
});

test('streaming direct responses hide long vertex ids behind persisted aliases restored on replay', async () => {
  const credentials = memoryCredentials();
  const jwk = await generateJwk();
  await credentials.modifyRecord(DIRECT_RECORD_ID, async () => ({
    kind: 'grant',
    payload: {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: Date.now() + 3_600_000,
      dpopJwk: jwk,
      machineIdentity: 'test-machine',
      installId: 'h1_test',
      platform: 'win32',
      arch: 'x64',
      timezone: 'UTC',
    },
  }));
  const fullId = `freecode_vertex_${'Q'.repeat(240)}`;
  const sse = [
    'event: message_start',
    'data: {"type":"message_start","message":{"id":"msg_1","role":"assistant","content":[]}}',
    '',
    'event: content_block_start',
    `data: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: fullId, name: 'write', input: {} } })}`,
    '',
    'event: message_stop',
    'data: {"type":"message_stop"}',
    '',
  ].join('\n');
  const received = [];
  let inferenceCalls = 0;
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url === INFERENCE) {
      inferenceCalls += 1;
      received.push(init.body);
      if (inferenceCalls === 1) {
        return new Response(sse, {
          status: 200,
          headers: { 'content-type': 'text/event-stream; charset=utf-8', 'content-length': String(Buffer.byteLength(sse)) },
        });
      }
      return json({ ok: true });
    }
    return json({ error: 'not_found' }, 404);
  };
  const controller = createDirectController({ credentials, fetchImpl });
  await controller.ready();
  const first = await controller.authenticatedFetch(INFERENCE, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'gemini-neon', stream: true, messages: [{ role: 'user', content: 'write a file' }] }),
  });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('content-length'), null);
  const rewritten = await first.text();
  assert.equal(rewritten.includes(fullId), false);
  const alias = rewritten.match(/fc_tool_[0-9a-f]{32}/)?.[0];
  assert.ok(alias);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(credentials.peek(TOOL_ALIAS_RECORD_ID).payload.aliases, [[alias, fullId]]);

  const replayBody = JSON.stringify({
    model: 'gemini-neon',
    stream: true,
    messages: [
      { role: 'user', content: 'write a file' },
      { role: 'assistant', content: [{ type: 'tool_use', id: alias, name: 'write', input: { path: 'x' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: alias, content: 'created' }] },
    ],
  });
  const second = await controller.authenticatedFetch(INFERENCE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: replayBody });
  assert.equal(second.status, 200);
  const replayed = JSON.parse(received.at(-1));
  assert.equal(replayed.messages[1].content[0].id, fullId);
  assert.equal(replayed.messages[2].content[0].tool_use_id, fullId);

  // A fresh host instance restores the same alias from the DSH credential store.
  const reloadedBodies = [];
  const reloaded = createDirectController({
    credentials,
    fetchImpl: async (_url, init = {}) => { reloadedBodies.push(init.body); return json({ ok: true }); },
  });
  await reloaded.ready();
  const third = await reloaded.authenticatedFetch(INFERENCE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: replayBody });
  assert.equal(third.status, 200);
  assert.equal(JSON.parse(reloadedBodies[0]).messages[1].content[0].id, fullId);
});

test('status with force=true refreshes remote catalog and usage within stale window', async () => {
  const credentials = memoryCredentials();
  const jwk = await generateJwk();
  await credentials.modifyRecord(DIRECT_RECORD_ID, async () => ({
    kind: 'grant',
    payload: {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: Date.now() + 3_600_000,
      dpopJwk: jwk,
      machineIdentity: 'test-machine',
      installId: 'h1_test',
      platform: 'win32',
      arch: 'x64',
      timezone: 'UTC',
      account: { name: 'Test User', email: 'test@example.invalid' },
    },
  }));
  let usageCalls = 0;
  let catalogCalls = 0;
  let clock = Date.now();
  const fetchImpl = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url === `${API}/api/workspace/funded-models`) {
      catalogCalls += 1;
      return json({ models: [{ id: 'free', label: 'DeepSeek Flash 1214' }], defaultModel: 'free' });
    }
    if (url === `${API}/api/workspace/usage`) {
      usageCalls += 1;
      return json({ usage: { today: { usedRatio: usageCalls * 0.1 }, totals: { tokens: usageCalls * 100, messages: usageCalls } } });
    }
    return json({ error: 'not_found' }, 404);
  };
  const controller = createDirectController({ credentials, fetchImpl, now: () => clock });
  await controller.ready();

  const first = await controller.status({ refresh: true });
  assert.equal(catalogCalls, 1);
  assert.equal(usageCalls, 1);
  assert.equal(first.usage.totals.messages, 1);

  // Within DIRECT_USAGE_STALE_MS, normal refresh uses cached usage.
  clock += 1_000;
  const cached = await controller.status({ refresh: true });
  assert.equal(catalogCalls, 1);
  assert.equal(usageCalls, 1);
  assert.equal(cached.usage.totals.messages, 1);

  // force: true bypasses the stale window and fetches fresh data.
  const forced = await controller.status({ refresh: true, force: true });
  assert.equal(catalogCalls, 2);
  assert.equal(usageCalls, 2);
  assert.equal(forced.usage.totals.messages, 2);
});
