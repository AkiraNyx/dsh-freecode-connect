/**
 * dsh-freecode-connect — bring the models of a signed-in FreeCode desktop
 * client into DeepSeek Harness.
 *
 * The desktop client already owns sign-in, token refresh, device identity and
 * the upstream session. It exposes that work through a loopback Anthropic
 * Messages relay and writes the relay endpoint, per-launch key and model
 * catalog into its generated opencode.json. This host half:
 *
 *   1. reads that local file and validates that the endpoint is loopback;
 *   2. registers a native `freecode` provider through DSH's pi-ai adapter;
 *   3. resolves the relay key from memory on every request, so rotations need
 *      no DSH restart and the key is never persisted or sent to the browser;
 *   4. watches for endpoint/catalog changes and notifies DSH model selectors;
 *   5. serves key-free status and connection-test routes for the UI chip.
 */

import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai';
import { resolveRetryPolicy } from '@deepseek-ai/dsh-llm';
import { createProvider } from '@earendil-works/pi-ai';
import { anthropicMessagesApi } from '@earendil-works/pi-ai/api/anthropic-messages.lazy';
import { createMultiProviderRuntime } from './lib/multi-provider-runtime.js';
import { relaySupplementModels } from './lib/provider-runtime.js';
import { createDirectPool, directAccountDisplayName } from './lib/direct-pool.js';
import { DIRECT_API_BASE } from './lib/direct-auth.js';
import { detectFreecodeDesktop, launchFreecodeDesktop } from './lib/desktop-launcher.js';
import { readFreecodeQuota } from './lib/quota.js';
import {
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_TOKENS,
  PROVIDER_ID,
  PROVIDER_NAME,
  buildModelDescriptors,
  canonicalPublicModelId,
  defaultRelayConfigPath,
  measuredContextWindow,
  probeRelay,
  publicRelayView,
  readRelaySnapshot,
  redactRelayKey,
  wireModelId,
} from './lib/freecode.js';

export const name = 'dsh-freecode-connect';
export const inject = ['llm', 'credentials'];

const ROUTE_PREFIX = '/api/freecode';
const RELAY_POLL_MS = 2_000;
const RELAY_PROBE_TIMEOUT_MS = 900;
const SELF_TEST_TIMEOUT_MS = 75_000;
const STREAM_IDLE_TIMEOUT_MS = 300_000;
const SELF_TEST_MAX_TOKENS = 512;
const DIRECT_MODEL_INPUT = Object.freeze(['text', 'image']);
const DIRECT_AUTH_SENTINEL = 'freecode-direct-dpop';

// DSH 0.3 / dsh-llm-pi-ai image budgets. The relay forwards image blocks to
// FreeCode's Anthropic Messages upstream.
const REQUEST_IMAGE_BUDGETS = Object.freeze({
  maxRequestImageBytes: 20_971_520,
  requestImageBudgetCount: 20,
  requestImagePixelBudget: 4_194_304,
  requestImageMaxBytes: 1_048_576,
});

// This route resolves its own credential from the local relay config. pi-ai's
// own credential store is never used.
const INERT_AUTH = {
  credentials: {
    async read() {
      return undefined;
    },
    async list() {
      return [];
    },
    async modify() {
      throw new Error('dsh-freecode-connect: the freecode route has no pi-ai credential lifecycle');
    },
    async delete() {
      return undefined;
    },
  },
  authContext: {
    async env() {
      return undefined;
    },
    async fileExists() {
      return false;
    },
  },
};

// pi-ai sends `model.id` on the wire. DSH registers readable ids such as
// `gemini-helium`, while FreeCode's relay still expects `gemini-neon`. Translate
// only at the API boundary so model directories, saved selections, diagnostics,
// and error messages never expose the old alias as the registered model name.
const anthropicApi = anthropicMessagesApi();

// Existing sessions saved the old wire ids (`free`, `gemini-neon`). Resolve
// those as aliases to the canonical public ids while advertising only the new
// readable ids in listModels.
class FreeCodeAdapter extends PiAiAdapter {
  resolveModel(provider, model, signal) {
    return super.resolveModel(provider, canonicalPublicModelId(model), signal);
  }

  prepareCall(provider, model, signal) {
    return super.prepareCall(provider, canonicalPublicModelId(model), signal);
  }

  stream(options) {
    return super.stream({ ...options, model: canonicalPublicModelId(options.model) });
  }
}

function reply(value, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

export function apply(ctx) {
  const configPath = defaultRelayConfigPath();
  const log = {
    info: message => ctx.logger?.info?.(`freecode-connect: ${message}`),
    warn: message => ctx.logger?.warn?.(`freecode-connect: ${message}`),
    error: message => ctx.logger?.error?.(`freecode-connect: ${message}`),
  };

  let runtime;
  let testPending = false;
  let launchPending = false;
  let relayProbePending = false;
  let disposed = false;
  const direct = createDirectPool({
    credentials: ctx.credentials,
    log,
    onChange: () => {
      try {
        runtime?.refresh();
        if (direct.activeAccounts().length > 0) void syncRelayAvailability();
      } catch (error) {
        log.warn(`direct mode refresh failed: ${errorText(error)}`);
      }
    },
  });

  function toWireModel(model) {
    const wireId = wireModelId(model.id);
    const liveApiRoot = model.baseUrl !== DIRECT_API_BASE ? runtime?.relaySnapshot()?.apiRoot : undefined;
    const nextBaseUrl = liveApiRoot && liveApiRoot !== model.baseUrl ? liveApiRoot : model.baseUrl;
    if (wireId === model.id && nextBaseUrl === model.baseUrl) return model;
    return { ...model, id: wireId, baseUrl: nextBaseUrl };
  }

  function requestOptions(model, options) {
    if (model.baseUrl === DIRECT_API_BASE) {
      const fetchImpl = direct.fetchForProvider(model.provider);
      if (fetchImpl) return { ...options, apiKey: DIRECT_AUTH_SENTINEL, fetch: fetchImpl };
      return options;
    }
    // Never forward the direct-mode sentinel to the local loopback relay.
    return { ...options, apiKey: runtime?.relaySnapshot()?.apiKey ?? '' };
  }

  const freecodeAnthropicApi = {
    stream(model, context, options) {
      return anthropicApi.stream(toWireModel(model), context, requestOptions(model, options));
    },
    streamSimple(model, context, options) {
      return anthropicApi.streamSimple(toWireModel(model), context, requestOptions(model, options));
    },
  };

  async function syncRelayAvailability() {
    if (disposed || relayProbePending || !runtime) return;
    const snapshot = runtime.relaySnapshot();
    if (!snapshot || runtime.relayReadCode()) {
      runtime.setRelayConnected(false);
      return;
    }
    relayProbePending = true;
    try {
      const probe = await probeRelay(snapshot, { timeoutMs: RELAY_PROBE_TIMEOUT_MS });
      if (!disposed) runtime.setRelayConnected(probe.reachable && probe.authenticated);
    } catch {
      if (!disposed) runtime.setRelayConnected(false);
    } finally {
      relayProbePending = false;
    }
  }

  const adapter = new FreeCodeAdapter({
    // Reading happens here, before the adapter builds an operation snapshot, so
    // the very first request after a FreeCode restart already sees its new port
    // and catalog even if the background poll has not fired yet.
    profiles: () => {
      runtime?.refresh();
      return runtime?.profiles() ?? new Map();
    },
    auth: INERT_AUTH,
    resolveApiKey: async (provider) => {
      const mode = runtime?.modeFor(provider);
      if (mode === 'direct' || mode === 'hybrid') return DIRECT_AUTH_SENTINEL;
      return runtime?.relaySnapshot()?.apiKey || undefined;
    },
    resolveAttachments: () => ctx.get?.('attachments'),
    resolveImageAccess: (attachments, ref) => {
      const hostPath = attachments?.imageHostPath?.(ref);
      if (hostPath === undefined) return undefined;
      const readonlyPath = ctx.get?.('fs')?.processPathFromHostPath?.(hostPath);
      return readonlyPath === undefined ? undefined : { readonlyPath };
    },
  });

  function buildProfiles(snapshot, mode, providerId = PROVIDER_ID, displayName = PROVIDER_NAME) {
    const models = buildModelDescriptors(snapshot, providerId);
    const provider = createProvider({
      id: providerId,
      name: displayName,
      baseUrl: snapshot.apiRoot,
      auth: {
        apiKey: {
          name: mode === 'hybrid'
            ? 'FreeCode browser login (DPoP) + desktop relay'
            : mode === 'direct'
              ? 'FreeCode browser login (DPoP)'
              : 'FreeCode desktop relay',
          async resolve() {
            // Must return an object even while a transport is unavailable;
            // the adapter reports the real failure from the protocol layer.
            if (mode === 'direct' || mode === 'hybrid') {
              const currentMode = runtime?.modeFor(providerId);
              return {
                auth: currentMode === 'direct' || currentMode === 'hybrid' ? { apiKey: DIRECT_AUTH_SENTINEL } : {},
                source: currentMode === 'hybrid' ? 'freecode-hybrid' : 'freecode-direct-dpop',
              };
            }
            return {
              auth: runtime?.relaySnapshot()?.apiKey ? { apiKey: runtime.relaySnapshot().apiKey } : {},
              source: 'freecode-desktop-relay',
            };
          },
        },
      },
      models,
      api: freecodeAnthropicApi,
    });
    return new Map([
      [
        providerId,
        {
          provider: providerId,
          displayName,
          streamIdleTimeoutMs: STREAM_IDLE_TIMEOUT_MS,
          retryPolicy: resolveRetryPolicy(undefined, 'dsh-freecode-connect retryPolicy'),
          configuredMaxTokens: new Map(),
          modelErrors: new Map(),
          ...REQUEST_IMAGE_BUDGETS,
          piProvider: provider,
        },
      ],
    ]);
  }

  function buildRelayProfiles(snapshot) {
    return buildProfiles(snapshot, 'relay');
  }

  function directSnapshot(controller) {
    const catalog = controller.currentCatalog();
    return {
      apiRoot: DIRECT_API_BASE,
      models: catalog.models.map(model => ({
        ...model,
        contextWindow: measuredContextWindow(model.id) ?? DEFAULT_CONTEXT_WINDOW,
        maxTokens: DEFAULT_MAX_TOKENS,
        input: [...DIRECT_MODEL_INPUT],
      })),
    };
  }

  function buildDirectProfiles(account) {
    // DSH sees one provider and one copy of each model. The selected account
    // only changes the credentials/catalog behind this same `freecode` route.
    return buildProfiles(directSnapshot(account.controller), 'direct', PROVIDER_ID, directAccountDisplayName(account));
  }

  function buildHybridProfiles(account, relaySnapshot, extras) {
    const directModels = directSnapshot(account.controller).models.map(model => ({
      ...model,
      baseUrl: DIRECT_API_BASE,
    }));
    const relayModels = extras.map(model => ({
      ...model,
      baseUrl: relaySnapshot.apiRoot,
    }));
    return buildProfiles({
      apiRoot: DIRECT_API_BASE,
      models: [...directModels, ...relayModels],
    }, 'hybrid', PROVIDER_ID, directAccountDisplayName(account));
  }

  async function buildStatus({ force = false } = {}) {
    runtime.refresh();
    const directStatus = await direct.status({ refresh: true, force });
    runtime.refresh();
    const snapshot = runtime.relaySnapshot();
    const readCode = runtime.relayReadCode();
    const relay = publicRelayView(snapshot);
    let probe = { reachable: false, authenticated: false, code: 'relay_unreachable' };
    let connected = false;
    if (snapshot && !readCode) {
      probe = await probeRelay(snapshot, { timeoutMs: RELAY_PROBE_TIMEOUT_MS });
      connected = probe.reachable && probe.authenticated;
    }
    runtime.setRelayConnected(connected);
    const registered = runtime.registered();
    const registrationError = runtime.registrationError();
    const routeMode = runtime.modeFor(PROVIDER_ID);
    const accounts = directStatus.accounts.map(state => {
      const account = direct.accountById(state.accountId);
      const { catalog: _catalog, ...safe } = state;
      const models = state.active && account
        ? buildModelDescriptors(directSnapshot(account.controller), PROVIDER_ID).map(model => ({
            id: model.id,
            provider: PROVIDER_ID,
            name: model.name,
            contextWindow: model.contextWindow,
            contextMeasured: measuredContextWindow(wireModelId(model.id)) !== undefined,
            maxTokens: model.maxTokens,
            input: [...model.input],
            transport: 'direct',
          }))
        : [];
      return {
        ...safe,
        models,
        routeRegistered: state.selected === true
          && runtime.profiles().has(PROVIDER_ID)
          && (routeMode === 'direct' || routeMode === 'hybrid'),
      };
    });
    const activeDirect = accounts.filter(account => account.active);
    const selectedDirect = activeDirect.find(account => account.selected) ?? activeDirect[0];
    const mode = selectedDirect ? (routeMode === 'hybrid' ? 'hybrid' : 'direct') : 'relay';
    const directActiveMode = mode === 'direct' || mode === 'hybrid';
    const relayRouteActive = routeMode === 'relay';
    const selectedAccountObj = selectedDirect ? direct.accountById(selectedDirect.accountId) : undefined;
    let models = [];
    if (mode === 'hybrid' && selectedAccountObj) {
      const extraEntries = relaySupplementModels(directSnapshot(selectedAccountObj.controller).models, snapshot).map(model => ({
        id: model.publicId,
        provider: PROVIDER_ID,
        name: model.name,
        contextWindow: model.contextWindow,
        contextMeasured: measuredContextWindow(model.id) !== undefined,
        maxTokens: model.maxTokens,
        input: [...model.input],
        transport: 'relay',
      }));
      models = [...selectedDirect.models, ...extraEntries];
    } else if (mode === 'direct') {
      models = selectedDirect.models;
    } else {
      models = (relay?.models ?? []).map(model => ({ ...model, provider: PROVIDER_ID, transport: 'relay' }));
    }
    // A failed current config read makes a relay-only last-good snapshot
    // stale. Direct and hybrid modes keep their own account session.
    const ready = directActiveMode
      ? registered && !registrationError
      : registered && connected && !readCode;
    const error = registrationError
      ?? (directActiveMode
        ? selectedDirect.error ?? selectedDirect.remoteError
        : (readCode ?? probe.code ?? (connected ? undefined : 'relay_unreachable')));
    let quota;
    try {
      quota = readFreecodeQuota();
    } catch {
      quota = { ok: false, code: 'quota_cache_unreadable' };
    }
    const desktop = detectFreecodeDesktop();
    return {
      plugin: name,
      provider: PROVIDER_ID,
      displayName: PROVIDER_NAME,
      mode,
      registered,
      ready,
      accounts,
      selectedAccountId: selectedDirect?.accountId,
      relayRouteActive,
      desktop: {
        installed: desktop.installed,
        supported: desktop.supported,
        canLaunch: desktop.installed && !connected,
      },
      relay: relay
        ? {
            discovered: true,
            ...relay,
            connected,
            reachable: probe.reachable,
            authenticated: probe.authenticated,
            stale: Boolean(readCode),
          }
        : {
            discovered: false,
            connected: false,
            reachable: probe.reachable,
            authenticated: probe.authenticated,
            configPath,
          },
      models,
      direct: selectedDirect ?? accounts[0] ?? {},
      quota,
      error,
      configError: readCode,
      checkedAt: Date.now(),
      lastReadAt: runtime.lastReadAt(),
    };
  }

  async function runSelfTest(request) {
    if (testPending) return reply({ ok: false, code: 'test_in_progress' }, 409);
    testPending = true;
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException('FreeCode connection test timed out', 'TimeoutError')),
      SELF_TEST_TIMEOUT_MS,
    );
    try {
      let body = {};
      try {
        const raw = await request.text();
        if (raw.trim()) body = JSON.parse(raw);
      } catch {
        return reply({ ok: false, code: 'invalid_request' }, 400);
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return reply({ ok: false, code: 'invalid_request' }, 400);
      }
      runtime.refresh();
      const snapshot = runtime.relaySnapshot();
      if (!runtime.registered()) return reply({ ok: false, code: 'not_ready' }, 503);
      let provider = typeof body.provider === 'string' && body.provider ? body.provider : undefined;
      if (!provider) {
        const primaryMode = runtime.modeFor(PROVIDER_ID);
        provider = primaryMode === 'direct' || primaryMode === 'hybrid'
          ? PROVIDER_ID
          : runtime.routes()[0] ?? PROVIDER_ID;
      }
      const availableModels = runtime.modelsFor(provider).map(entry => entry.publicId ?? entry.id);
      if (availableModels.length === 0) return reply({ ok: false, code: 'not_ready' }, 503);
      const model = typeof body.model === 'string' && body.model
        ? canonicalPublicModelId(body.model)
        : availableModels[0];
      if (!availableModels.includes(model)) {
        return reply({ ok: false, code: 'model_not_found' }, 404);
      }

      // Text is the user-facing smoke test. `tools: true` additionally exercises
      // DSH's native tool-call round trip for diagnostics and live verification.
      const toolsMode = body.tools === true;
      const tools = toolsMode
        ? [{
            name: 'freecode_ping',
            description: 'Connectivity probe. Call this tool with the supplied value.',
            parameters: {
              type: 'object',
              properties: { value: { type: 'string', description: 'The value supplied by the caller.' } },
              required: ['value'],
              additionalProperties: false,
            },
          }]
        : undefined;
      const prompt = toolsMode
        ? 'Call the freecode_ping tool with value "ok". Do not answer with plain text.'
        : 'Reply with exactly: OK';
      let text = '';
      let reasoningChars = 0;
      let usage;
      let finish;
      const toolCalls = [];

      const stream = ctx.llm.stream({
        provider,
        model,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
        ...(tools ? { tools } : {}),
        maxTokens: SELF_TEST_MAX_TOKENS,
        signal: controller.signal,
      });
      for await (const chunk of stream) {
        if (chunk.type === 'text-delta') text += chunk.text;
        else if (chunk.type === 'reasoning-delta') reasoningChars += chunk.text.length;
        else if (chunk.type === 'block-end' && chunk.block?.type === 'tool-call') {
          toolCalls.push({
            id: chunk.block.id,
            name: chunk.block.name,
            arguments: chunk.block.arguments,
          });
        } else if (chunk.type === 'usage') usage = chunk.usage;
        else if (chunk.type === 'finish') finish = chunk.reason;
      }
      const latencyMs = Date.now() - started;
      if (finish?.kind === 'error' || finish?.kind === 'aborted') {
        const safeMessage = typeof finish.failure?.message === 'string'
          ? redactRelayKey(finish.failure.message, snapshot?.apiKey).slice(0, 500)
          : undefined;
        return reply({
          ok: false,
          code: typeof finish.failure?.code === 'string' ? finish.failure.code : 'stream_failed',
          message: safeMessage,
          latencyMs,
        }, 502);
      }
      const common = {
        provider,
        model,
        mode: toolsMode ? 'tools' : 'text',
        finish: finish?.kind ?? 'unknown',
        usage,
        reasoningChars,
        latencyMs,
      };
      if (toolsMode) {
        const ok = toolCalls.some(call => call.name === 'freecode_ping');
        return reply({ ok, ...common, toolCalls, text: text.slice(0, 200) }, ok ? 200 : 502);
      }
      const ok = text.trim().length > 0;
      return reply({ ok, ...common, text: text.slice(0, 300) }, ok ? 200 : 502);
    } catch (error) {
      const aborted = error?.name === 'AbortError' || error?.name === 'TimeoutError' || controller.signal.aborted;
      return reply({
        ok: false,
        code: aborted ? 'timeout' : 'test_failed',
        message: redactRelayKey(errorText(error), runtime.relaySnapshot()?.apiKey).slice(0, 500),
        latencyMs: Date.now() - started,
      }, aborted ? 504 : 502);
    } finally {
      clearTimeout(timer);
      testPending = false;
    }
  }

  runtime = createMultiProviderRuntime({
    readRelay: () => readRelaySnapshot({ configPath }),
    buildRelayProfiles,
    buildDirectProfiles,
    buildHybridProfiles,
    directPool: direct,
    register: routes => ctx.llm.registerAdapter(routes, adapter),
    log,
  });

  // Initial discovery plus a lightweight poll for FreeCode restarts. Direct
  // credentials are loaded independently, so this works without any relay.
  runtime.refresh();
  void syncRelayAvailability();
  direct.ready().then(async () => {
    runtime.refresh();
    if (direct.activeAccounts().length > 0) {
      await direct.refreshRemote().catch(() => {});
      void syncRelayAvailability();
    }
  }).catch((error) => log.warn(`direct mode initialization failed: ${errorText(error)}`));
  ctx.effect(() => {
    const timer = setInterval(() => {
      try {
        runtime.refresh();
        if (direct.activeAccounts().length > 0) void syncRelayAvailability();
      } catch (error) {
        log.warn(`relay refresh failed: ${errorText(error)}`);
      }
    }, RELAY_POLL_MS);
    return () => {
      disposed = true;
      runtime.dispose();
      direct.dispose();
      clearInterval(timer);
    };
  });

  ctx.inject(['connection'], (child) => {
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/status`,
      methods: ['GET'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const url = request?.url ? new URL(request.url, 'http://localhost') : null;
          const force = url?.searchParams.get('force') === '1';
          return reply(await buildStatus({ force }));
        } catch {
          return reply({ ok: false, code: 'status_failed' }, 500);
        }
      },
    }));
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/test`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: runSelfTest,
    }));
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/auth/start`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          let body = {};
          try {
            const raw = await request.text();
            if (raw.trim()) body = JSON.parse(raw);
          } catch {}
          const accountId = typeof body?.accountId === 'string' && body.accountId ? body.accountId : undefined;
          return reply({ ok: true, ...(await direct.startLogin(accountId)) });
        } catch (error) {
          return reply({ ok: false, code: typeof error?.code === 'string' ? error.code : 'login_start_failed' }, 502);
        }
      },
    }));
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/auth/poll`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const raw = await request.text();
          const body = raw.trim() ? JSON.parse(raw) : {};
          if (typeof body?.accountId !== 'string' || !body.accountId) return reply({ ok: false, code: 'account_id_required' }, 400);
          return reply({ ok: true, ...(await direct.pollLogin(body.accountId)) });
        } catch (error) {
          return reply({ ok: false, code: typeof error?.code === 'string' ? error.code : 'login_poll_failed' }, 502);
        }
      },
    }));
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/auth/cancel`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        let accountId;
        try {
          const raw = await request.text();
          accountId = raw.trim() ? JSON.parse(raw)?.accountId : undefined;
        } catch {}
        if (typeof accountId === 'string' && accountId) await direct.cancelLogin(accountId);
        return reply({ ok: true });
      },
    }));
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/auth/logout`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const raw = await request.text();
          const body = raw.trim() ? JSON.parse(raw) : {};
          if (typeof body?.accountId !== 'string' || !body.accountId) return reply({ ok: false, code: 'account_id_required' }, 400);
          await direct.logout(body.accountId);
          runtime.refresh();
          return reply({ ok: true });
        } catch (error) {
          return reply({ ok: false, code: typeof error?.code === 'string' ? error.code : 'logout_failed' }, 500);
        }
      },
    }));
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/auth/select`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const raw = await request.text();
          const body = raw.trim() ? JSON.parse(raw) : {};
          if (typeof body?.accountId !== 'string' || !body.accountId) return reply({ ok: false, code: 'account_id_required' }, 400);
          const result = await direct.selectAccount(body.accountId);
          runtime.refresh();
          return reply({ ok: true, ...result });
        } catch (error) {
          return reply({ ok: false, code: typeof error?.code === 'string' ? error.code : 'account_select_failed' }, 400);
        }
      },
    }));
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/desktop/launch`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch() {
        if (launchPending) return reply({ ok: false, code: 'launch_in_progress' }, 409);
        launchPending = true;
        try {
          runtime.refresh();
          const snapshot = runtime.relaySnapshot();
          if (snapshot && !runtime.relayReadCode()) {
            const probe = await probeRelay(snapshot, { timeoutMs: RELAY_PROBE_TIMEOUT_MS });
            if (probe.reachable && probe.authenticated) {
              runtime.setRelayConnected(true);
              return reply({ ok: true, alreadyRunning: true });
            }
          }
          const result = await launchFreecodeDesktop();
          if (!result.ok) {
            const status = result.code === 'desktop_not_installed'
              ? 404
              : result.code === 'unsupported_platform'
                ? 400
                : 500;
            return reply(result, status);
          }
          return reply(result, 200);
        } catch {
          return reply({ ok: false, code: 'desktop_launch_failed' }, 500);
        } finally {
          launchPending = false;
        }
      },
    }));
  });

}
