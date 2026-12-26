import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRelayManager } from '../lib/relay-manager.js';
import {
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_TOKENS,
  NO_COST,
  PROVIDER_ID,
  RelayConfigError,
  buildModelDescriptors,
  canonicalPublicModelId,
  defaultRelayConfigPath,
  measuredContextWindow,
  normalizeRelayBaseURL,
  parseFreecodeConfig,
  probeRelay,
  publicModelId,
  publicRelayView,
  readRelaySnapshot,
  redactRelayKey,
  wireModelId,
} from '../lib/freecode.js';

const TEST_KEY = 'relay-key-for-unit-tests-only';

function fixture(overrides = {}) {
  return {
    model: 'freecode/free',
    providers: {
      freecode: {
        name: 'freecode',
        settings: {
          baseURL: 'http://127.0.0.1:29565/v1',
          apiKey: TEST_KEY,
          ...overrides.settings,
        },
        models: overrides.models ?? {
          free: {
            name: 'DeepSeek 4.1 Flash 12-14',
            capabilities: { tools: true, input: ['text', 'image'], output: ['text'] },
            limit: { context: 200000, output: 32768 },
          },
          'muse-ember': {
            name: 'Muse Ember 1.1',
            capabilities: { tools: true, input: ['text', 'image'] },
            limit: { context: 128000, output: 16384 },
          },
          'gemini-neon': {
            name: 'Gemini Helium',
            capabilities: { tools: true, input: ['text'] },
            limit: { context: 64000, output: 100000 },
          },
        },
      },
    },
  };
}

test('default config path follows FreeCode native layout and honors override', () => {
  const home = path.join('C:', 'Users', 'example');
  assert.equal(
    defaultRelayConfigPath({ env: {}, home }),
    path.join(home, '.freecode', 'native', 'desktop', 'config', 'opencode', 'opencode.json'),
  );
  assert.equal(
    defaultRelayConfigPath({ env: { FREECODE_OPENCODE_CONFIG: './custom.json' }, home }),
    path.resolve('./custom.json'),
  );
});

test('parseFreecodeConfig extracts relay endpoint, key and normalized catalog', () => {
  const snapshot = parseFreecodeConfig(fixture());
  assert.equal(snapshot.origin, 'http://127.0.0.1:29565');
  assert.equal(snapshot.apiRoot, 'http://127.0.0.1:29565');
  assert.equal(snapshot.baseURL, 'http://127.0.0.1:29565/v1');
  assert.equal(snapshot.apiKey, TEST_KEY);
  assert.deepEqual(snapshot.models, [
    { id: 'free', publicId: 'deepseek-flash-1214', name: 'DeepSeek Flash 1214', contextWindow: 1048576, maxTokens: 32768, input: ['text', 'image'] },
    { id: 'muse-ember', publicId: 'muse-ember', name: 'Muse Ember 1.1', contextWindow: 128000, maxTokens: 16384, input: ['text', 'image'] },
    { id: 'gemini-neon', publicId: 'gemini-helium', name: 'Gemini Helium', contextWindow: 1048576, maxTokens: 100000, input: ['text'] },
  ]);
});

test('parseFreecodeConfig accepts BOM-prefixed JSON text and array catalogs', () => {
  const source = fixture({
    models: [
      { id: 'alpha', name: 'Alpha', capabilities: { input: ['text', 'image'] } },
      { id: 'beta' },
      { id: 'alpha', name: 'duplicate is ignored' },
      null,
    ],
  });
  const snapshot = parseFreecodeConfig(`\uFEFF${JSON.stringify(source)}`);
  assert.deepEqual(snapshot.models, [
    { id: 'alpha', publicId: 'alpha', name: 'Alpha', contextWindow: DEFAULT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, input: ['text', 'image'] },
    { id: 'beta', publicId: 'beta', name: 'beta', contextWindow: DEFAULT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, input: ['text'] },
  ]);
});

test('profile signature ignores key-only rotation but changes with relay or catalog', () => {
  const base = parseFreecodeConfig(fixture());
  const rotated = parseFreecodeConfig(fixture({ settings: { apiKey: 'a-different-temporary-key' } }));
  assert.notEqual(rotated.apiKey, base.apiKey);
  assert.equal(rotated.signature, base.signature);

  const moved = parseFreecodeConfig(fixture({ settings: { baseURL: 'http://127.0.0.1:29566/v1' } }));
  assert.notEqual(moved.signature, base.signature);

  const changedCatalog = fixture();
  changedCatalog.providers.freecode.models['muse-ember'].limit.context = 100000;
  const renamed = parseFreecodeConfig(changedCatalog);
  assert.notEqual(renamed.signature, base.signature);

  const changedInput = fixture();
  changedInput.providers.freecode.models.free.capabilities.input = ['text'];
  const textOnly = parseFreecodeConfig(changedInput);
  assert.notEqual(textOnly.signature, base.signature);
});

test('normalizeRelayBaseURL accepts loopback variants with /v1 and strips it for pi-ai', () => {
  assert.deepEqual(normalizeRelayBaseURL('http://localhost:12345/v1/'), {
    origin: 'http://localhost:12345',
    apiRoot: 'http://localhost:12345',
    baseURL: 'http://localhost:12345/v1',
  });
  assert.equal(normalizeRelayBaseURL('http://[::1]:4321/v1').apiRoot, 'http://[::1]:4321');
  assert.equal(normalizeRelayBaseURL('https://127.0.0.1:4321/v1').baseURL, 'https://127.0.0.1:4321/v1');
});

test('registered model ids are readable and map back to FreeCode wire aliases', () => {
  assert.equal(publicModelId('free'), 'deepseek-flash-1214');
  assert.equal(publicModelId('gemini-neon'), 'gemini-helium');
  assert.equal(publicModelId('muse-ember'), 'muse-ember');
  assert.equal(publicModelId('future-model'), 'future-model');
  assert.equal(wireModelId('deepseek-flash-1214'), 'free');
  assert.equal(wireModelId('gemini-helium'), 'gemini-neon');
  assert.equal(wireModelId('muse-ember'), 'muse-ember');
  assert.equal(wireModelId('future-model'), 'future-model');
  // New ids stay canonical; old wire ids saved by earlier sessions are aliases.
  assert.equal(canonicalPublicModelId('gemini-helium'), 'gemini-helium');
  assert.equal(canonicalPublicModelId('gemini-neon'), 'gemini-helium');
  assert.equal(canonicalPublicModelId('free'), 'deepseek-flash-1214');
  assert.equal(canonicalPublicModelId('muse-ember'), 'muse-ember');
});

test('measured context windows override uniform catalog declarations only for measured models', () => {
  assert.equal(measuredContextWindow('free'), 1_048_576);
  assert.equal(measuredContextWindow('gemini-neon'), 1_048_576);
  assert.equal(measuredContextWindow('muse-ember'), undefined);
  const snapshot = parseFreecodeConfig(fixture());
  assert.equal(snapshot.models.find(model => model.id === 'free').contextWindow, 1_048_576);
  assert.equal(snapshot.models.find(model => model.id === 'gemini-neon').contextWindow, 1_048_576);
  assert.equal(snapshot.models.find(model => model.id === 'muse-ember').contextWindow, 128_000);
});

test('normalizeRelayBaseURL refuses non-loopback or malformed relays', () => {
  const cases = [
    ['http://example.com:29565/v1', 'relay_not_loopback'],
    ['http://127.0.0.1.evil.example:29565/v1', 'relay_not_loopback'],
    ['http://user:pass@127.0.0.1:29565/v1', 'invalid_relay_url'],
    ['http://127.0.0.1/v1', 'invalid_relay_url'],
    ['http://127.0.0.1:29565/v2', 'unsupported_relay_path'],
    ['http://127.0.0.1:29565/v1?x=1', 'invalid_relay_url'],
    ['file:///tmp/relay.sock', 'invalid_relay_url'],
    ['', 'missing_relay_url'],
    [null, 'missing_relay_url'],
  ];
  for (const [url, code] of cases) {
    assert.throws(() => normalizeRelayBaseURL(url), (error) => {
      assert.ok(error instanceof RelayConfigError);
      assert.equal(error.code, code);
      return true;
    });
  }
});

test('parseFreecodeConfig rejects incomplete or unsafe configurations with stable codes', () => {
  const invalidJson = () => parseFreecodeConfig('{not json');
  assert.throws(invalidJson, { code: 'invalid_config_json' });
  assert.throws(() => parseFreecodeConfig(null), { code: 'invalid_config' });
  assert.throws(() => parseFreecodeConfig({}), { code: 'freecode_provider_missing' });
  assert.throws(() => parseFreecodeConfig(fixture({ settings: { apiKey: '' } })), { code: 'relay_key_missing' });
  assert.throws(() => parseFreecodeConfig(fixture({ settings: { apiKey: 'bad key with spaces' } })), { code: 'invalid_relay_key' });
  assert.throws(() => parseFreecodeConfig(fixture({ settings: { baseURL: 'http://192.168.1.5:29565/v1' } })), { code: 'relay_not_loopback' });
  assert.throws(() => parseFreecodeConfig(fixture({ models: {} })), { code: 'no_models' });
});

test('readRelaySnapshot reads a file and returns only error codes on failure', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'freecode-connect-test-'));
  const configPath = path.join(directory, 'opencode.json');
  try {
    const missing = readRelaySnapshot({ configPath });
    assert.deepEqual(missing, { ok: false, code: 'config_not_found', configPath });

    fs.writeFileSync(configPath, JSON.stringify(fixture()), 'utf8');
    const present = readRelaySnapshot({ configPath });
    assert.equal(present.ok, true);
    assert.equal(present.snapshot.apiKey, TEST_KEY);
    assert.equal(present.snapshot.configPath, configPath);
    assert.equal(typeof present.snapshot.observedAt, 'number');

    fs.writeFileSync(configPath, '{broken', 'utf8');
    const broken = readRelaySnapshot({ configPath });
    assert.deepEqual(broken, { ok: false, code: 'invalid_config_json', configPath });
    assert.equal(JSON.stringify(broken).includes(TEST_KEY), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('readRelaySnapshot rejects oversized config without reading it', () => {
  const fakeFs = {
    statSync() {
      return { size: 2_000_000 };
    },
    readFileSync() {
      throw new Error('must not read');
    },
  };
  assert.deepEqual(readRelaySnapshot({ configPath: 'x.json', fsImpl: fakeFs }), {
    ok: false,
    code: 'config_too_large',
    configPath: 'x.json',
  });
});

test('buildModelDescriptors targets Anthropic Messages at the API root', () => {
  const snapshot = parseFreecodeConfig(fixture());
  const descriptors = buildModelDescriptors(snapshot);
  assert.equal(descriptors.length, 3);
  assert.deepEqual(descriptors[0], {
    id: 'deepseek-flash-1214',
    name: 'DeepSeek Flash 1214',
    api: 'anthropic-messages',
    provider: PROVIDER_ID,
    baseUrl: 'http://127.0.0.1:29565',
    reasoning: false,
    input: ['text', 'image'],
    cost: { ...NO_COST },
    contextWindow: 1048576,
    maxTokens: 32768,
  });
  assert.deepEqual(descriptors[2].input, ['text']);
  // Descriptors own their nested arrays and cost objects.
  descriptors[0].input.push('extra');
  descriptors[0].cost.input = 99;
  assert.deepEqual(snapshot.models[0].input, ['text', 'image']);
  assert.equal(NO_COST.input, 0);
});

test('buildModelDescriptors honors per-model baseUrl override for hybrid routing', () => {
  const descriptors = buildModelDescriptors({
    apiRoot: 'https://api.freecode.sh/api/workspace/inference',
    models: [
      { id: 'free', publicId: 'deepseek-flash-1214', name: 'DeepSeek Flash 1214', contextWindow: 1048576, maxTokens: 32768, input: ['text', 'image'] },
      { id: 'muse-ember', publicId: 'muse-ember', name: 'Muse Ember 1.1', contextWindow: 200000, maxTokens: 32768, input: ['text', 'image'], baseUrl: 'http://127.0.0.1:29565' },
    ],
  });
  assert.equal(descriptors[0].baseUrl, 'https://api.freecode.sh/api/workspace/inference');
  assert.equal(descriptors[1].baseUrl, 'http://127.0.0.1:29565');
});

test('publicRelayView is client-safe and never contains the relay key', () => {
  const snapshot = parseFreecodeConfig(fixture());
  const view = publicRelayView(snapshot);
  const serialized = JSON.stringify(view);
  assert.equal(serialized.includes(TEST_KEY), false);
  assert.equal(serialized.includes('apiKey'), false);
  assert.equal(view.origin, snapshot.origin);
  assert.equal(view.models.length, 3);
  assert.deepEqual(view.models.map(model => model.id), ['deepseek-flash-1214', 'muse-ember', 'gemini-helium']);
  assert.equal('apiKey' in view, false);
  view.models[0].input.push('extra');
  assert.deepEqual(snapshot.models[0].input, ['text', 'image']);
  assert.equal(publicRelayView(undefined), undefined);
});

test('probeRelay distinguishes accepted key, rejected key and offline relay without inference', async () => {
  let modelRequests = 0;
  const server = http.createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/v1/models') {
      response.statusCode = 404;
      response.end();
      return;
    }
    modelRequests++;
    if (request.headers['x-api-key'] !== TEST_KEY) {
      response.statusCode = 401;
      response.end();
      return;
    }
    // Matches FreeCode's real relay: GET /v1/models is not implemented, but
    // only after the key has been accepted.
    response.statusCode = 405;
    response.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const snapshot = { baseURL: `http://127.0.0.1:${port}/v1`, apiKey: TEST_KEY };
    assert.deepEqual(await probeRelay(snapshot), { reachable: true, authenticated: true, status: 405 });
    assert.deepEqual(await probeRelay({ ...snapshot, apiKey: 'stale-key' }), {
      reachable: true, authenticated: false, status: 401, code: 'relay_auth_rejected',
    });
    assert.equal(modelRequests, 2);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(await probeRelay({ baseURL: `http://127.0.0.1:${port}/v1`, apiKey: TEST_KEY }, { timeoutMs: 300 }), {
    reachable: false, authenticated: false, code: 'relay_unreachable',
  });
  assert.deepEqual(await probeRelay(undefined), { reachable: false, authenticated: false, code: 'relay_unreachable' });
});

test('redactRelayKey removes every occurrence from outbound diagnostics', () => {
  assert.equal(redactRelayKey(`bad key ${TEST_KEY} repeated ${TEST_KEY}`, TEST_KEY), 'bad key [redacted] repeated [redacted]');
  assert.equal(redactRelayKey('plain error', ''), 'plain error');
  assert.equal(redactRelayKey(undefined, TEST_KEY), '');
});

function snapshot(signature, apiKey = 'key-one') {
  return {
    ok: true,
    snapshot: {
      signature,
      apiKey,
      origin: `http://127.0.0.1:${signature === 'a' ? '29565' : '29566'}`,
      models: [{ id: signature === 'a' ? 'free' : 'free-renamed' }],
    },
  };
}

function makeHandle(onDispose) {
  const handle = () => {
    onDispose?.();
  };
  handle.replace = () => {};
  return handle;
}

test('relay manager registers once, keeps last-good fallback, and becomes ready after config recovers', () => {
  let readResult = snapshot('a');
  let builds = 0;
  let registrations = 0;
  let disposals = 0;
  let replaced = 0;
  const handle = makeHandle(() => {
    disposals++;
  });
  handle.replace = (ids) => {
    assert.deepEqual(ids, ['freecode']);
    replaced++;
  };
  const manager = createRelayManager({
    read: () => readResult,
    buildProfiles: (current) => {
      builds++;
      return new Map([['freecode', { signature: current.signature }]]);
    },
    register: () => {
      registrations++;
      return handle;
    },
    providerId: 'freecode',
  });

  assert.equal(manager.refresh(), true);
  assert.equal(manager.registered(), true);
  assert.equal(registrations, 1);
  assert.equal(builds, 1);
  assert.equal(manager.profiles().get('freecode').signature, 'a');

  assert.equal(manager.refresh(), false);
  assert.equal(registrations, 1);
  assert.equal(builds, 1);

  // Key-only rotation keeps the adapter/profile snapshot and updates the key.
  readResult = snapshot('a', 'key-two');
  manager.refresh();
  assert.equal(manager.snapshot().apiKey, 'key-two');
  assert.equal(builds, 1);
  assert.equal(registrations, 1);

  // A malformed read keeps the last-good snapshot for request fallback, but
  // exposes the read code so status can mark it stale.
  readResult = { ok: false, code: 'invalid_config_json' };
  manager.refresh();
  assert.equal(manager.readCode(), 'invalid_config_json');
  assert.equal(manager.snapshot().apiKey, 'key-two');
  assert.equal(manager.registered(), true);

  // Recovery with the same signature clears the error without rebuilding.
  readResult = snapshot('a', 'key-two');
  manager.refresh();
  assert.equal(manager.readCode(), undefined);
  assert.equal(builds, 1);

  // A new catalog announces through the registration handle.
  readResult = snapshot('b', 'key-three');
  assert.equal(manager.refresh(), true);
  assert.equal(builds, 2);
  assert.equal(replaced, 1);
  assert.equal(registrations, 1);
  assert.equal(disposals, 0);
  assert.equal(manager.profiles().get('freecode').signature, 'b');

  readResult = { ok: false, code: 'config_not_found' };
  manager.refresh();
  assert.equal(manager.readCode(), 'config_not_found');
  manager.dispose();
  assert.equal(manager.refresh(), false);
});

test('relay manager re-registers when catalog announcement fails', () => {
  let readResult = snapshot('a');
  let registrations = 0;
  let disposals = 0;
  const handles = [];
  const warnings = [];
  const manager = createRelayManager({
    read: () => readResult,
    buildProfiles: current => new Map([['freecode', { signature: current.signature }]]),
    register: () => {
      registrations++;
      const handle = makeHandle(() => {
        disposals++;
      });
      if (registrations === 1) {
        handle.replace = () => {
          throw new Error('announcement failed');
        };
      }
      handles.push(handle);
      return handle;
    },
    providerId: 'freecode',
    log: { warn: message => warnings.push(message) },
  });

  manager.refresh();
  assert.equal(registrations, 1);
  readResult = snapshot('b');
  assert.equal(manager.refresh(), true);
  assert.equal(disposals, 1);
  assert.equal(registrations, 2);
  assert.equal(manager.registered(), true);
  assert.equal(manager.registrationError(), undefined);
  assert.equal(manager.profiles().get('freecode').signature, 'b');
  assert.ok(warnings.some(message => message.includes('re-registering')));
  assert.equal(handles.length, 2);
});

test('relay manager retries registration after a conflict and reports the failure', () => {
  let readResult = snapshot('a');
  let registrations = 0;
  let allow = false;
  const manager = createRelayManager({
    read: () => readResult,
    buildProfiles: current => new Map([['freecode', { signature: current.signature }]]),
    register: () => {
      registrations++;
      if (!allow) {
        throw Object.assign(new Error('route already owned'), { code: 'DUPLICATE_ADAPTER' });
      }
      return makeHandle();
    },
    providerId: 'freecode',
  });
  manager.refresh();
  assert.equal(manager.registered(), false);
  assert.equal(manager.registrationError(), 'DUPLICATE_ADAPTER');
  // Polling the same snapshot retries registration without rebuilding profiles.
  manager.refresh();
  assert.equal(registrations, 2);
  allow = true;
  manager.refresh();
  assert.equal(manager.registered(), true);
  assert.equal(manager.registrationError(), undefined);
  assert.equal(registrations, 3);
});
