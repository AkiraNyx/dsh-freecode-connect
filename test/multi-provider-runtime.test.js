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

test('multi-account runtime supplements relay-only models in hybrid mode and reacts to relay lifecycle', () => {
  const directModels = [
    { id: 'free', publicId: 'deepseek-flash-1214', name: 'DeepSeek Flash 1214', contextWindow: 1048576, maxTokens: 32768, input: ['text', 'image'] },
    { id: 'gemini-neon', publicId: 'gemini-helium', name: 'Gemini Helium', contextWindow: 1048576, maxTokens: 32768, input: ['text', 'image'] },
  ];
  const relayModels = [
    ...directModels,
    { id: 'muse-ember', publicId: 'muse-ember', name: 'Muse Ember 1.1', contextWindow: 200000, maxTokens: 32768, input: ['text', 'image'] },
  ];
  let relaySnapshot = {
    signature: 'relay-v1',
    apiRoot: 'http://127.0.0.1:29565',
    origin: 'http://127.0.0.1:29565',
    apiKey: 'key-1',
    models: relayModels,
  };
  const makeAccount = (id, sig) => ({
    id,
    providerId: id === 'alice' ? 'freecode' : `freecode-${id}`,
    controller: {
      signature: () => sig,
      currentCatalog: () => ({ models: directModels }),
    },
  });
  const alice = makeAccount('alice', 'alice-v1');
  const bob = makeAccount('bob', 'bob-v1');
  let accounts = [alice, bob];
  let selected = alice;
  let hybridBuilds = 0;
  const replacedRoutes = [];
  const runtime = createMultiProviderRuntime({
    readRelay: () => ({ ok: true, snapshot: relaySnapshot }),
    buildRelayProfiles: () => new Map([['freecode', { kind: 'relay' }]]),
    buildDirectProfiles: account => new Map([['freecode', { kind: 'direct', accountId: account.id }]]),
    buildHybridProfiles: (account, relay, extras) => {
      hybridBuilds += 1;
      return new Map([['freecode', { kind: 'hybrid', accountId: account.id, apiRoot: relay.apiRoot, extras: extras.map(m => m.publicId) }]]);
    },
    directPool: { activeAccounts: () => accounts, selectedAccount: () => selected },
    register: () => ({ replace: next => replacedRoutes.push([...next]) }),
  });

  // Direct account active while relay is not yet confirmed reachable -> direct only.
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.modeFor('freecode'), 'direct');
  assert.deepEqual(runtime.modelsFor('freecode').map(m => m.publicId), ['deepseek-flash-1214', 'gemini-helium']);
  assert.equal(hybridBuilds, 0);

  // Relay becomes healthy -> enters hybrid mode with muse-ember supplemented.
  assert.equal(runtime.setRelayConnected(true), true);
  assert.equal(runtime.modeFor('freecode'), 'hybrid');
  assert.equal(runtime.profiles().get('freecode').kind, 'hybrid');
  assert.deepEqual(runtime.profiles().get('freecode').extras, ['muse-ember']);
  assert.deepEqual(runtime.modelsFor('freecode').map(m => m.publicId), ['deepseek-flash-1214', 'gemini-helium', 'muse-ember']);
  assert.equal(hybridBuilds, 1);
  assert.equal(replacedRoutes.length, 1);

  // Key-only rotation does not rebuild profiles or announce a catalog change.
  relaySnapshot = { ...relaySnapshot, apiKey: 'key-2' };
  assert.equal(runtime.refresh(), false);
  assert.equal(runtime.relaySnapshot().apiKey, 'key-2');
  assert.equal(hybridBuilds, 1);
  assert.equal(replacedRoutes.length, 1);

  // Relay port change rebuilds the hybrid profile and announces.
  relaySnapshot = { ...relaySnapshot, apiRoot: 'http://127.0.0.1:29999', origin: 'http://127.0.0.1:29999', apiKey: 'key-3' };
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.profiles().get('freecode').apiRoot, 'http://127.0.0.1:29999');
  assert.equal(hybridBuilds, 2);
  assert.equal(replacedRoutes.length, 2);

  // Switching selected direct account keeps hybrid mode using the new account.
  selected = bob;
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.modeFor('freecode'), 'hybrid');
  assert.equal(runtime.profiles().get('freecode').accountId, 'bob');
  assert.equal(hybridBuilds, 3);
  assert.equal(replacedRoutes.length, 3);

  // Relay goes offline -> drops muse-ember and returns to direct mode.
  assert.equal(runtime.setRelayConnected(false), true);
  assert.equal(runtime.modeFor('freecode'), 'direct');
  assert.deepEqual(runtime.modelsFor('freecode').map(m => m.publicId), ['deepseek-flash-1214', 'gemini-helium']);
  assert.equal(replacedRoutes.length, 4);

  // Reconnect relay, then log out all direct accounts -> falls back to relay mode.
  assert.equal(runtime.setRelayConnected(true), true);
  assert.equal(runtime.modeFor('freecode'), 'hybrid');
  accounts = [];
  selected = undefined;
  assert.equal(runtime.refresh(), true);
  assert.equal(runtime.modeFor('freecode'), 'relay');
  assert.equal(runtime.profiles().get('freecode').kind, 'relay');
});
