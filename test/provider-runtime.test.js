import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviderRuntime } from '../lib/provider-runtime.js';

test('provider runtime prefers direct mode, announces catalog changes, and falls back to last-good relay', () => {
  let relayOk = true;
  let directOn = false;
  let catalogSignature = 'one';
  const relaySnapshot = { signature: 'relay-1', origin: 'http://127.0.0.1:1', apiKey: 'secret', models: [{ publicId: 'deepseek-flash-1214' }] };
  const direct = {
    active: () => directOn,
    signature: () => catalogSignature,
    currentCatalog: () => ({ models: [{ publicId: 'gemini-helium', name: 'Gemini Helium' }] }),
  };
  const registrations = [];
  const replaced = [];
  const runtime = createProviderRuntime({
    readRelay: () => relayOk ? { ok: true, snapshot: relaySnapshot } : { ok: false, code: 'config_not_found' },
    buildRelayProfiles: () => new Map([['freecode', { kind: 'relay' }]]),
    buildDirectProfiles: () => new Map([['freecode', { kind: 'direct', signature: catalogSignature }]]),
    direct,
    register: () => {
      registrations.push(true);
      return { replace: ids => replaced.push([...ids]) };
    },
    providerId: 'freecode',
  });

  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.activeMode(), 'relay');
  assert.equal(runtime.profiles().get('freecode').kind, 'relay');
  assert.equal(registrations.length, 1);

  // Direct credentials work even when no relay config exists at all.
  relayOk = false;
  directOn = true;
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.activeMode(), 'direct');
  assert.equal(runtime.profiles().get('freecode').kind, 'direct');
  assert.equal(replaced.length, 1);
  assert.equal(runtime.relayReadCode(), 'config_not_found');

  catalogSignature = 'two';
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.profiles().get('freecode').signature, 'two');
  assert.equal(replaced.length, 2);
  assert.equal(registrations.length, 1);

  // Logout returns to the last-good relay snapshot without another registration.
  directOn = false;
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.activeMode(), 'relay');
  assert.equal(runtime.profiles().get('freecode').kind, 'relay');
  assert.equal(replaced.length, 3);
  assert.equal(registrations.length, 1);
});
