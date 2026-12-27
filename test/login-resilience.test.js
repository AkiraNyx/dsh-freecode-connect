import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDirectController,
  DIRECT_RECORD_ID,
} from '../lib/direct-auth.js';

const AUTH = 'https://auth.freecode.sh';
const API = 'https://api.freecode.sh';

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

function networkError(code = 'UND_ERR_CONNECT_TIMEOUT') {
  const cause = Object.assign(new Error('connect timeout'), { code });
  return new TypeError('fetch failed', { cause });
}

function memoryCredentials() {
  const records = new Map();
  return {
    async readRecord(key) { return records.has(key) ? structuredClone(records.get(key)) : undefined; },
    async modifyRecord(key, mutate) {
      const current = records.get(key);
      const next = await mutate(current === undefined ? undefined : structuredClone(current));
      if (next !== undefined) records.set(key, structuredClone(next));
      return records.has(key) ? structuredClone(records.get(key)) : undefined;
    },
    async listRecords() { return [...records.keys()].map(key => ({ key })); },
    async deleteRecord(key) { records.delete(key); },
    peek(key = DIRECT_RECORD_ID) { return records.has(key) ? structuredClone(records.get(key)) : undefined; },
  };
}

function makeFetch({ startFailures = 0, pollNetworkFailures = 0, pendingPolls = 0, sessionFails = false } = {}) {
  let starts = 0;
  let polls = 0;
  const calls = [];
  async function fetchImpl(input, init = {}) {
    const url = typeof input === 'string' ? input : input.url;
    calls.push({ url, method: init.method || 'GET' });
    if (url === `${AUTH}/api/auth/device/code`) {
      starts += 1;
      if (starts <= startFailures) throw networkError();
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
        return json({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600 });
      }
      polls += 1;
      if (polls <= pollNetworkFailures) throw networkError();
      if (polls <= pollNetworkFailures + pendingPolls) return json({ error: 'authorization_pending' }, 400);
      return json({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600 });
    }
    if (url === `${API}/api/auth/get-session`) {
      if (sessionFails) throw networkError();
      return json({ user: { id: 'user-1', name: 'Test User', email: 'test@example.invalid' } });
    }
    if (url === `${API}/api/workspace/funded-models`) {
      return json({
        models: [
          { id: 'free', label: 'DeepSeek' },
          { id: 'gemini-neon', label: 'Gemini Helium' },
        ],
        defaultModel: 'free',
      });
    }
    if (url === `${API}/api/workspace/usage`) {
      return json({ usage: { today: { usedRatio: 0.1 }, totals: { tokens: 10, messages: 1 } } });
    }
    return json({ error: 'not_found' }, 404);
  }
  return { fetchImpl, calls, stats: () => ({ starts, polls }) };
}

function controllerFor(fake) {
  const credentials = memoryCredentials();
  const controller = createDirectController({
    credentials,
    fetchImpl: fake.fetchImpl,
    now: () => Date.now(),
    onChange: () => {},
    detectIdentityImpl: () => ({ version: 1, fingerprint: 'test-fingerprint', quality: 'strong', components: { os_machine: 'abc' } }),
  });
  return { controller, credentials };
}

test('startLogin retries a transient device-code network failure', async () => {
  const fake = makeFetch({ startFailures: 2 });
  const { controller } = controllerFor(fake);
  await controller.ready();
  const flow = await controller.startLogin();
  assert.equal(flow.status, 'pending');
  assert.equal(flow.userCode, 'TEST-CODE');
  assert.equal(fake.stats().starts, 3);
  controller.cancelLogin();
});

test('transient poll failures keep the device code pending until a later poll succeeds', async () => {
  const fake = makeFetch({ pollNetworkFailures: 1, pendingPolls: 1 });
  const { controller, credentials } = controllerFor(fake);
  await controller.ready();
  await controller.startLogin();

  const first = await controller.pollLogin();
  assert.equal(first.status, 'pending');
  assert.equal(first.userCode, 'TEST-CODE');
  assert.equal(controller.active(), false);

  const second = await controller.pollLogin();
  assert.equal(second.status, 'pending');

  const third = await controller.pollLogin();
  assert.equal(third.status, 'signed_in');
  assert.equal(third.account.name, 'Test User');
  assert.equal(controller.active(), true);
  assert.equal(credentials.peek().payload.accessToken, 'access-1');
});

test('tokens are persisted even when the post-exchange session lookup fails transiently', async () => {
  const fake = makeFetch({ sessionFails: true });
  const { controller, credentials } = controllerFor(fake);
  await controller.ready();
  await controller.startLogin();

  const result = await controller.pollLogin();
  assert.equal(result.status, 'signed_in');
  assert.equal(controller.active(), true);
  const stored = credentials.peek();
  assert.equal(stored.kind, 'grant');
  assert.equal(stored.payload.accessToken, 'access-1');
  assert.equal(stored.payload.refreshToken, 'refresh-1');
  assert.equal(stored.payload.account, undefined);

  const again = await controller.pollLogin();
  assert.equal(again.status, 'signed_in');
});
