import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultiProviderRuntime } from '../lib/multi-provider-runtime.js';

test('multi-provider runtime registers independent account routes and falls back to relay only for an inactive primary', () => {
  let relayOk = true;
  let accounts = [];
  const relaySnapshot = { signature: 'relay-sig', origin: 'http://127.0.0.1:1', apiKey: 'secret' };
  const directPool = { activeAccounts: () => accounts };
  const registeredRoutes = [];
  const replacedRoutes = [];
  let registrationCount = 0;
  const runtime = createMultiProviderRuntime({
    readRelay: () => relayOk ? { ok: true, snapshot: relaySnapshot } : { ok: false, code: 'config_not_found' },
    buildRelayProfiles: () => ({ kind: 'relay' }),
    buildDirectProfiles: account => ({ kind: 'direct', providerId: account.providerId, signature: account.signature }),
    directPool,
    register: routes => {
      registrationCount += 1;
      registeredRoutes.push(...routes);
      return { replace: next => replacedRoutes.push([...next]) };
    },
  });
  const account = (providerId, signature) => ({ providerId, signature, controller: { signature: () => signature } });

  // No browser login: the relay owns the historical `freecode` route.
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.modeFor('freecode'), 'relay');
  assert.equal(registrationCount, 1);

  // Primary browser account takes over `freecode`.
  accounts = [account('freecode', 'alice-v1')];
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.modeFor('freecode'), 'direct');
  assert.equal(runtime.profiles().get('freecode').kind, 'direct');
  assert.equal(replacedRoutes.length, 1);

  // A second account gets a separate route while the primary stays untouched.
  accounts = [account('freecode', 'alice-v1'), account('freecode-a1b2c3d4', 'bob-v1')];
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode', 'freecode-a1b2c3d4']);
  assert.equal(runtime.modeFor('freecode'), 'direct');
  assert.equal(runtime.modeFor('freecode-a1b2c3d4'), 'direct');
  assert.equal(runtime.profiles().get('freecode-a1b2c3d4').providerId, 'freecode-a1b2c3d4');
  assert.equal(replacedRoutes.at(-1).length, 2);

  // Catalog/signature change on one account announces routes without re-registering the adapter.
  accounts = [account('freecode', 'alice-v1'), account('freecode-a1b2c3d4', 'bob-v2')];
  assert.equal(runtime.refresh(), true);
  assert.equal(registrationCount, 1);
  assert.equal(replacedRoutes.length, 3);

  // Primary logs out; its historical route becomes relay fallback, second account remains direct.
  relayOk = false;
  accounts = [account('freecode-a1b2c3d4', 'bob-v2')];
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode-a1b2c3d4', 'freecode']);
  assert.equal(runtime.modeFor('freecode-a1b2c3d4'), 'direct');
  assert.equal(runtime.modeFor('freecode'), 'relay');
  assert.equal(runtime.profiles().get('freecode').kind, 'relay');

  // All browser accounts removed: only relay remains.
  accounts = [];
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.modeFor('freecode'), 'relay');
  assert.equal(registrationCount, 1);
});
