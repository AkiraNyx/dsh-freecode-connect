import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createDirectController,
  DIRECT_RECORD_ID,
  normalizeDirectCatalog,
  normalizeDirectUsage,
} from '../lib/direct-auth.js';
import { generateJwk, verifyProof } from '../lib/vendor/freecode2api/dpop.mjs';

const AUTH = 'https://auth.freecode.sh';
const API = 'https://api.freecode.sh';
const INFERENCE = `${API}/api/workspace/inference/v1/messages`;

function memoryCredentials() {
  let record;
  return {
    async readRecord() { return record === undefined ? undefined : structuredClone(record); },
    async modifyRecord(_key, mutate) {
      const next = await mutate(record === undefined ? undefined : structuredClone(record));
      if (next !== undefined) record = structuredClone(next);
      return record === undefined ? undefined : structuredClone(record);
    },
    async deleteRecord() { record = undefined; },
    peek() { return record; },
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
