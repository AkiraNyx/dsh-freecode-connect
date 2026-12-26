import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultiProviderRuntime } from '../lib/multi-provider-runtime.js';

test('multi-account runtime registers one freecode route and switches only the account behind it', () => {
  let accounts = [];
  let selected;
  const relaySnapshot = { signature: 'relay-sig', origin: 'http://127.0.0.1:1', apiKey: 'secret' };
  const directPool = { activeAccounts: () => accounts, selectedAccount: () => selected };
  const registeredRoutes = [];
  const replacedRoutes = [];
  let registrationCount = 0;
  const runtime = createMultiProviderRuntime({
    readRelay: () => ({ ok: true, snapshot: relaySnapshot }),
    buildRelayProfiles: () => new Map([['freecode', { kind: 'relay', provider: 'freecode', displayName: 'FreeCode' }]]),
    buildDirectProfiles: account => new Map([['freecode', {
      kind: 'direct',
      provider: 'freecode',
      accountId: account.id,
      signature: account.signature,
    }]]),
    directPool,
    register: routes => {
      registrationCount += 1;
      registeredRoutes.push(...routes);
      return { replace: next => replacedRoutes.push([...next]) };
    },
  });
  const account = (id, signature) => ({ id, providerId: id === 'alice' ? 'freecode' : `freecode-${id}`, signature, controller: { signature: () => signature } });

  // No browser login: the relay owns the historical `freecode` route.
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.modeFor('freecode'), 'relay');
  assert.equal(registrationCount, 1);
  assert.equal(runtime.profiles().get('freecode').kind, 'relay');

  // Primary browser account takes over `freecode`.
  const alice = account('alice', 'alice-v1');
  const bob = account('bob', 'bob-v1');
  accounts = [alice];
  selected = alice;
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.modeFor('freecode'), 'direct');
  assert.equal(runtime.profiles().get('freecode').kind, 'direct');
  assert.equal(runtime.profiles().get('freecode').accountId, 'alice');
  assert.equal(runtime.profiles().get('freecode') instanceof Map, false);
  assert.equal(replacedRoutes.length, 1);

  // Logging in a standby account does not add a second provider or duplicate models.
  accounts = [alice, bob];
  assert.equal(runtime.refresh(), false);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(registrationCount, 1);
  assert.equal(replacedRoutes.length, 1);

  // Explicitly selecting Bob swaps the profile behind the same registered route.
  selected = bob;
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.modeFor('freecode'), 'direct');
  assert.equal(runtime.profiles().get('freecode').accountId, 'bob');
  assert.equal(runtime.profiles().get('freecode').provider, 'freecode');
  assert.equal(registrationCount, 1);
  assert.equal(replacedRoutes.length, 2);
  assert.deepEqual(replacedRoutes.at(-1), ['freecode']);

  // Catalog/signature changes for the selected account refresh the existing route.
  const bobUpdated = account('bob', 'bob-v2');
  accounts = [alice, bobUpdated];
  selected = bobUpdated;
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.profiles().get('freecode').signature, 'bob-v2');
  assert.equal(registrationCount, 1);
  assert.equal(replacedRoutes.length, 3);

  // Removing the selected account falls back to another logged-in account.
  accounts = [alice];
  selected = alice;
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.profiles().get('freecode').accountId, 'alice');
  assert.equal(replacedRoutes.length, 4);

  // With no direct account left, the same route falls back to the relay.
  accounts = [];
  selected = undefined;
  assert.equal(runtime.refresh(), true);
  assert.deepEqual(runtime.routes(), ['freecode']);
  assert.equal(runtime.modeFor('freecode'), 'relay');
  assert.equal(runtime.profiles().get('freecode').kind, 'relay');
  assert.equal(registrationCount, 1);
});
