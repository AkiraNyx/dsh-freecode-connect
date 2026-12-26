import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirectPool, PRIMARY_ACCOUNT_ID, PRIMARY_PROVIDER_ID, SELECTED_ACCOUNT_RECORD_ID } from '../lib/direct-pool.js';
import { DIRECT_ACCOUNT_RECORD_PREFIX, DIRECT_RECORD_ID, TOOL_ALIAS_RECORD_ID } from '../lib/direct-auth.js';

const AUTH = 'https://auth.freecode.sh';
const API = 'https://api.freecode.sh';

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

function keyedCredentials() {
  const records = new Map();
  return {
    async readRecord(key) { return records.has(key) ? structuredClone(records.get(key)) : undefined; },
    async modifyRecord(key, mutate) {
      const next = await mutate(records.has(key) ? structuredClone(records.get(key)) : undefined);
      if (next !== undefined) records.set(key, structuredClone(next));
      return records.has(key) ? structuredClone(records.get(key)) : undefined;
    },
    async deleteRecord(key) { records.delete(key); },
    async listRecords() {
      const invalid = [...records.keys()].find(key => key.split('/').length !== 2);
      if (invalid) throw new TypeError(`credential key "${invalid}" must be "<scope>/<id>"`);
      return [...records.keys()].map(key => ({ key, kind: 'grant' }));
    },
    keys() { return [...records.keys()]; },
    peek(key) { return records.has(key) ? structuredClone(records.get(key)) : undefined; },
    renameRaw(from, to) { records.set(to, records.get(from)); records.delete(from); },
  };
}

function fakeMultiAccount() {
  let flows = 0;
  const flowByDevice = new Map();
  const numberByAccess = new Map();
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const headers = init.headers || {};
    if (url === `${AUTH}/api/auth/device/code`) {
      flows += 1;
      flowByDevice.set(`device-${flows}`, flows);
      return json({
        device_code: `device-${flows}`,
        user_code: `CODE-${flows}`,
        verification_uri: 'https://freecode.sh/activate',
        verification_uri_complete: `https://freecode.sh/activate?user_code=CODE-${flows}`,
        expires_in: 900,
        interval: 1,
      });
    }
    if (url === `${AUTH}/api/auth/oauth2/token`) {
      const form = new URLSearchParams(String(init.body || ''));
      if (form.get('grant_type') === 'refresh_token') {
        const match = /^refresh-(\d+)$/.exec(form.get('refresh_token') || '');
        const n = match ? Number(match[1]) : 1;
        return json({ access_token: `access-${n}`, refresh_token: `refresh-${n}`, expires_in: 3600 });
      }
      const n = flowByDevice.get(form.get('device_code'));
      numberByAccess.set(`access-${n}`, n);
      return json({ access_token: `access-${n}`, refresh_token: `refresh-${n}`, expires_in: 3600 });
    }
    const auth = String(headers.authorization || '');
    const n = numberByAccess.get(auth.replace(/^DPoP\s+/, ''));
    if (url === `${API}/api/auth/get-session`) {
      return json({ user: n === 1
        ? { id: 'user-alice', name: 'Alice', email: 'alice@example.invalid' }
        : { id: 'user-bob', name: 'Bob', email: 'bob@example.invalid' } });
    }
    if (url === `${API}/api/workspace/funded-models`) {
      return json(n === 1 ? {
        models: [{ id: 'free', label: 'DeepSeek Flash 1214' }, { id: 'gemini-neon', label: 'Gemini Helium' }],
        promotion: { model: 'gemini-neon', label: 'Gemini Helium', usedRatio: 0.1, available: true, resetsAt: '2027-01-02T01:43:46.592Z' },
      } : {
        models: [{ id: 'free', label: 'DeepSeek Flash 1214' }],
      });
    }
    if (url === `${API}/api/workspace/usage`) {
      return json(n === 1
        ? { usage: { today: { usedRatio: 0.2, resetsAt: '2026-12-27T13:00:00Z' }, totals: { tokens: 1000, messages: 2 } } }
        : { usage: { today: { usedRatio: 0.4, resetsAt: '2026-12-27T13:00:00Z' }, totals: { tokens: 2000, messages: 4 } } });
    }
    return json({ error: 'not_found' }, 404);
  };
  return fetchImpl;
}

test('direct pool keeps independent credentials, routes, catalogs and dual quotas per account', async () => {
  const credentials = keyedCredentials();
  const fetchImpl = fakeMultiAccount();
  const detectIdentityImpl = () => ({ version: 1, fingerprint: 'fp', quality: 'strong', components: {} });
  const pool = createDirectPool({ credentials, fetchImpl, detectIdentityImpl });
  await pool.ready();
  assert.deepEqual((await pool.status()).accounts, []);

  const first = await pool.startLogin();
  assert.equal(first.accountId, PRIMARY_ACCOUNT_ID);
  assert.equal(first.providerId, PRIMARY_PROVIDER_ID);
  assert.equal(first.status, 'pending');
  const firstDone = await pool.pollLogin(first.accountId);
  assert.equal(firstDone.status, 'signed_in');

  const second = await pool.startLogin();
  assert.match(second.accountId, /^[a-f0-9]{8}$/);
  assert.equal(second.providerId, `freecode-${second.accountId}`);
  const secondDone = await pool.pollLogin(second.accountId);
  assert.equal(secondDone.status, 'signed_in');

  const status = await pool.status();
  assert.equal(status.accounts.length, 2);
  const alice = status.accounts.find(account => account.accountId === PRIMARY_ACCOUNT_ID);
  const bob = status.accounts.find(account => account.accountId === second.accountId);
  assert.equal(alice.providerId, 'freecode');
  assert.equal(alice.displayName, 'FreeCode · Alice');
  assert.equal(alice.catalog.models.length, 2);
  assert.equal(bob.catalog.models.length, 1);
  assert.equal(alice.promotion.model, 'gemini-helium');
  assert.equal(alice.promotion.remainingRatio, 0.9);
  assert.equal(alice.usage.today.usedRatio, 0.2);
  assert.equal(bob.displayName, `FreeCode · Bob (${second.accountId.slice(0, 4)})`);
  assert.equal(bob.promotion, undefined);
  assert.equal(bob.usage.today.usedRatio, 0.4);
  assert.equal(bob.usage.totals.tokens, 2000);
  assert.equal(alice.selected, true);
  assert.equal(bob.selected, false);
  assert.equal(pool.selectedAccount().id, PRIMARY_ACCOUNT_ID);

  // Selection is explicit and persistent; both accounts still keep their own
  // credentials and quotas while the public provider remains singular.
  await pool.selectAccount(second.accountId);
  assert.equal(pool.selectedAccount().id, second.accountId);
  assert.equal(typeof pool.fetchForProvider('freecode'), 'function');
  assert.equal(credentials.peek(SELECTED_ACCOUNT_RECORD_ID).payload.accountId, second.accountId);
  const selectedStatus = await pool.status();
  assert.equal(selectedStatus.accounts.find(account => account.accountId === second.accountId).selected, true);
  assert.equal(selectedStatus.accounts.find(account => account.accountId === PRIMARY_ACCOUNT_ID).selected, false);

  const aliceRecord = credentials.peek(DIRECT_RECORD_ID).payload;
  const bobRecord = credentials.peek(`${DIRECT_ACCOUNT_RECORD_PREFIX}${second.accountId}`).payload;
  assert.equal(aliceRecord.accessToken, 'access-1');
  assert.equal(bobRecord.accessToken, 'access-2');
  assert.notEqual(aliceRecord.dpopJwk.d, bobRecord.dpopJwk.d);
  assert.notEqual(aliceRecord.refreshToken, bobRecord.refreshToken);

  // A fresh pool discovers both records through the credential store.
  const reloaded = createDirectPool({ credentials, fetchImpl, detectIdentityImpl });
  await reloaded.ready();
  const restored = await reloaded.status();
  assert.deepEqual(restored.accounts.map(account => account.providerId).sort(), ['freecode', `freecode-${second.accountId}`].sort());
  assert.equal(reloaded.activeAccounts().length, 2);
  assert.equal(reloaded.selectedAccount().id, second.accountId);
  assert.equal(restored.accounts.find(account => account.accountId === second.accountId).selected, true);
  assert.equal(typeof reloaded.fetchForProvider('freecode'), 'function');

  // Logging out one account removes only its record and leaves the other usable.
  await reloaded.logout(PRIMARY_ACCOUNT_ID);
  assert.equal(credentials.peek(DIRECT_RECORD_ID), undefined);
  assert.ok(credentials.peek(`${DIRECT_ACCOUNT_RECORD_PREFIX}${second.accountId}`));
  const afterPrimary = await reloaded.status();
  assert.deepEqual(afterPrimary.accounts.map(account => account.accountId), [second.accountId]);
  assert.equal(reloaded.activeAccounts().length, 1);
  assert.equal(afterPrimary.accounts[0].selected, true);
  assert.equal(typeof reloaded.fetchForProvider('freecode'), 'function');

  await reloaded.logout(second.accountId);
  assert.equal(credentials.peek(`${DIRECT_ACCOUNT_RECORD_PREFIX}${second.accountId}`), undefined);
  assert.deepEqual((await reloaded.status()).accounts, []);
  assert.equal(reloaded.activeAccounts().length, 0);
  assert.equal(reloaded.selectedAccount(), undefined);
  assert.equal(reloaded.fetchForProvider('freecode'), undefined);
  assert.equal(credentials.peek(SELECTED_ACCOUNT_RECORD_ID), undefined);
  await assert.rejects(() => reloaded.selectAccount(second.accountId), error => error.code === 'account_not_active');
  assert.equal(credentials.peek(TOOL_ALIAS_RECORD_ID), undefined);
});

test('direct pool migrates legacy multi-segment account keys and restores the selected account after reload', async () => {
  const credentials = keyedCredentials();
  const fetchImpl = fakeMultiAccount();
  const detectIdentityImpl = () => ({ version: 1, fingerprint: 'fp', quality: 'strong', components: {} });
  const original = createDirectPool({ credentials, fetchImpl, detectIdentityImpl });
  await original.ready();
  const first = await original.startLogin();
  await original.pollLogin(first.accountId);
  const second = await original.startLogin();
  await original.pollLogin(second.accountId);
  const validKey = `${DIRECT_ACCOUNT_RECORD_PREFIX}${second.accountId}`;
  const legacyKey = `dsh-freecode-connect/direct-account/${second.accountId}`;
  assert.equal(validKey.split('/').length, 2);
  credentials.renameRaw(validKey, legacyKey);
  await assert.rejects(() => credentials.listRecords(), /must be "<scope>\/<id>"/);

  // Version 3.0.0 left these records under an invalid second slash. The pool
  // moves them to a valid address before enumerating and keeps the login.
  const migrated = createDirectPool({ credentials, fetchImpl, detectIdentityImpl });
  await migrated.ready();
  assert.equal((await migrated.status()).accounts.length, 2);
  assert.ok(credentials.peek(validKey));
  assert.equal(credentials.peek(legacyKey), undefined);
  assert.equal((await credentials.listRecords()).length, 2);

  await migrated.selectAccount(second.accountId);
  assert.equal(credentials.peek(SELECTED_ACCOUNT_RECORD_ID).payload.accountId, second.accountId);
  assert.equal(SELECTED_ACCOUNT_RECORD_ID.split('/').length, 2);

  const reloaded = createDirectPool({ credentials, fetchImpl, detectIdentityImpl });
  await reloaded.ready();
  assert.equal(reloaded.activeAccounts().length, 2);
  assert.equal(reloaded.selectedAccount().id, second.accountId);
  assert.equal((await reloaded.status()).accounts.find(account => account.accountId === second.accountId).selected, true);
});
