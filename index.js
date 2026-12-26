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
import { createRelayManager } from './lib/relay-manager.js';
import { readFreecodeQuota } from './lib/quota.js';
import {
  PROVIDER_ID,
  PROVIDER_NAME,
  buildModelDescriptors,
  canonicalPublicModelId,
  defaultRelayConfigPath,
  probeRelay,
  publicRelayView,
  readRelaySnapshot,
  redactRelayKey,
  wireModelId,
} from './lib/freecode.js';

export const name = 'dsh-freecode-connect';
export const inject = ['llm'];

const ROUTE_PREFIX = '/api/freecode';
const RELAY_POLL_MS = 2_000;
const RELAY_PROBE_TIMEOUT_MS = 900;
const SELF_TEST_TIMEOUT_MS = 75_000;
const STREAM_IDLE_TIMEOUT_MS = 300_000;
const SELF_TEST_MAX_TOKENS = 512;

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
function toWireModel(model) {
  const wireId = wireModelId(model.id);
  return wireId === model.id ? model : { ...model, id: wireId };
}
const FREECODE_ANTHROPIC_API = {
  stream(model, context, options) {
    return anthropicApi.stream(toWireModel(model), context, options);
  },
  streamSimple(model, context, options) {
    return anthropicApi.streamSimple(toWireModel(model), context, options);
  },
};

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

  let manager;
  let testPending = false;

  const adapter = new FreeCodeAdapter({
    // Reading happens here, before the adapter builds an operation snapshot, so
    // the very first request after a FreeCode restart already sees its new port
    // and catalog even if the background poll has not fired yet.
    profiles: () => {
      manager?.refresh();
      return manager?.profiles() ?? new Map();
    },
    auth: INERT_AUTH,
    resolveApiKey: async () => manager?.snapshot()?.apiKey || undefined,
    resolveAttachments: () => ctx.get?.('attachments'),
    resolveImageAccess: (attachments, ref) => {
      const hostPath = attachments?.imageHostPath?.(ref);
      if (hostPath === undefined) return undefined;
      const readonlyPath = ctx.get?.('fs')?.processPathFromHostPath?.(hostPath);
      return readonlyPath === undefined ? undefined : { readonlyPath };
    },
  });

  function buildProfiles(snapshot) {
    const models = buildModelDescriptors(snapshot);
    const provider = createProvider({
      id: PROVIDER_ID,
      name: PROVIDER_NAME,
      baseUrl: snapshot.apiRoot,
      auth: {
        apiKey: {
          name: 'FreeCode desktop relay',
          async resolve() {
            // Must return an object even while the relay is unavailable; the
            // adapter reports the real failure from the protocol layer.
            return {
              auth: manager?.snapshot()?.apiKey ? { apiKey: manager.snapshot().apiKey } : {},
              source: 'freecode-desktop-relay',
            };
          },
        },
      },
      models,
      api: FREECODE_ANTHROPIC_API,
    });
    return new Map([
      [
        PROVIDER_ID,
        {
          provider: PROVIDER_ID,
          displayName: PROVIDER_NAME,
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

  async function buildStatus() {
    manager.refresh();
    const snapshot = manager.snapshot();
    const probe = await probeRelay(snapshot, { timeoutMs: RELAY_PROBE_TIMEOUT_MS });
    const relay = publicRelayView(snapshot);
    const registered = manager.registered();
    const registrationError = manager.registrationError();
    const readCode = manager.readCode();
    const connected = probe.reachable && probe.authenticated;
    // A failed current config read makes any last-good snapshot stale. Keep it
    // for in-flight request fallback, but never present it as healthy.
    const ready = registered && connected && !readCode;
    const error = registrationError
      ?? readCode
      ?? probe.code
      ?? (connected ? undefined : 'relay_unreachable');
    let quota;
    try {
      quota = readFreecodeQuota();
    } catch {
      quota = { ok: false, code: 'quota_cache_unreadable' };
    }
    return {
      plugin: name,
      provider: PROVIDER_ID,
      displayName: PROVIDER_NAME,
      registered,
      ready,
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
      models: relay?.models ?? [],
      quota,
      error,
      configError: readCode,
      checkedAt: Date.now(),
      lastReadAt: manager.lastReadAt(),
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
      manager.refresh();
      const snapshot = manager.snapshot();
      if (!manager.registered() || !snapshot) return reply({ ok: false, code: 'not_ready' }, 503);
      const model = typeof body.model === 'string' && body.model
        ? canonicalPublicModelId(body.model)
        : snapshot.models[0].publicId;
      if (!snapshot.models.some(entry => entry.publicId === model)) {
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
        provider: PROVIDER_ID,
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
          ? redactRelayKey(finish.failure.message, snapshot.apiKey).slice(0, 500)
          : undefined;
        return reply({
          ok: false,
          code: typeof finish.failure?.code === 'string' ? finish.failure.code : 'stream_failed',
          message: safeMessage,
          latencyMs,
        }, 502);
      }
      const common = {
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
        message: redactRelayKey(errorText(error), manager.snapshot()?.apiKey).slice(0, 500),
        latencyMs: Date.now() - started,
      }, aborted ? 504 : 502);
    } finally {
      clearTimeout(timer);
      testPending = false;
    }
  }

  manager = createRelayManager({
    read: () => readRelaySnapshot({ configPath }),
    buildProfiles,
    register: () => ctx.llm.registerAdapter([PROVIDER_ID], adapter),
    providerId: PROVIDER_ID,
    log,
  });

  // Initial discovery plus a lightweight poll for FreeCode restarts. The same
  // refresh also runs lazily inside the adapter's profiles() callback.
  manager.refresh();
  ctx.effect(() => {
    const timer = setInterval(() => {
      try {
        manager.refresh();
      } catch (error) {
        log.warn(`relay refresh failed: ${errorText(error)}`);
      }
    }, RELAY_POLL_MS);
    return () => {
      manager.dispose();
      clearInterval(timer);
    };
  });

  ctx.inject(['connection'], (child) => {
    child.effect(() => child.connection.fetch.register({
      path: `${ROUTE_PREFIX}/status`,
      methods: ['GET'],
      requestBody: 'buffered',
      async fetch() {
        try {
          return reply(await buildStatus());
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
  });

}
