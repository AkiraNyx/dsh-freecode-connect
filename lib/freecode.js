/**
 * FreeCode desktop relay discovery and normalization.
 *
 * The signed-in FreeCode desktop app starts a loopback Anthropic Messages relay
 * and records its current endpoint, per-launch key, and model catalog in its
 * generated opencode.json. This module only reads that local file. It never
 * reads browser cookies, OAuth records, or FreeCode's credential database.
 */

import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

export const PROVIDER_ID = 'freecode';
export const PROVIDER_NAME = 'FreeCode';
export const RELAY_CONFIG_ENV = 'FREECODE_OPENCODE_CONFIG';
export const RELAY_CONFIG_RELATIVE = ['.freecode', 'native', 'desktop', 'config', 'opencode', 'opencode.json'];

export const DEFAULT_CONTEXT_WINDOW = 200_000;
export const DEFAULT_MAX_TOKENS = 32_768;
export const NO_COST = Object.freeze({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
// Measured against the live upstream on 2026-12-26. Both models accepted an
// input of 1,048,566–1,048,569 tokens and generated the remaining tokens up to
// 1,048,576; larger inputs were rejected as too large. Muse was not measurable
// through the browser-only route and keeps the catalog's declared limit.
export const MEASURED_CONTEXT_WINDOWS = Object.freeze({
  free: 1_048_576,
  'gemini-neon': 1_048_576,
});
// FreeCode's wire ids are internal aliases. DSH gets its own readable ids and
// display names; the provider's API wrapper maps the public id back to the
// upstream wire id only when sending a request.
export const MODEL_PRESENTATION = Object.freeze({
  free: Object.freeze({ id: 'deepseek-flash-1214', name: 'DeepSeek Flash 1214' }),
  'muse-ember': Object.freeze({ id: 'muse-ember', name: 'Muse Ember 1.1' }),
  'gemini-neon': Object.freeze({ id: 'gemini-helium', name: 'Gemini Helium' }),
});
const PUBLIC_TO_WIRE = Object.freeze(Object.fromEntries(
  Object.entries(MODEL_PRESENTATION).map(([wireId, presentation]) => [presentation.id, wireId]),
));

const MAX_CONFIG_BYTES = 1_048_576;
const MAX_MODELS = 128;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

/** DSH-facing model id for a FreeCode wire alias. */
export function publicModelId(wireId) {
  return MODEL_PRESENTATION[wireId]?.id ?? wireId;
}

/** Measured context window for a wire id, or undefined when only declared. */
export function measuredContextWindow(wireId) {
  return MEASURED_CONTEXT_WINDOWS[wireId];
}

/** FreeCode wire alias used in inference requests. */
export function wireModelId(registeredId) {
  return PUBLIC_TO_WIRE[registeredId] ?? registeredId;
}

/**
 * Map a saved or newly registered DSH model id to the canonical public id.
 * Old sessions saved `free` or `gemini-neon`; both remain resolvable while the
 * model directory only advertises the readable ids.
 */
export function canonicalPublicModelId(id) {
  if (Object.hasOwn(PUBLIC_TO_WIRE, id)) return id;
  if (Object.hasOwn(MODEL_PRESENTATION, id)) return MODEL_PRESENTATION[id].id;
  return id;
}

export class RelayConfigError extends Error {
  constructor(code) {
    super(code);
    this.name = 'RelayConfigError';
    this.code = code;
  }
}

/**
 * Locate the generated config for the current user. Tests and unusual installs
 * can point FREECODE_OPENCODE_CONFIG at a different file.
 */
export function defaultRelayConfigPath({ env = process.env, home = os.homedir() } = {}) {
  const override = typeof env[RELAY_CONFIG_ENV] === 'string' ? env[RELAY_CONFIG_ENV].trim() : '';
  if (override) return path.resolve(override);
  return path.join(home, ...RELAY_CONFIG_RELATIVE);
}

function positiveInteger(value, fallback) {
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

/**
 * The relay serves Anthropic Messages at {apiRoot}/v1/messages. pi-ai's
 * Anthropic client appends `/v1/messages` itself, so the model descriptor must
 * carry the API root without the trailing `/v1`.
 */
export function normalizeRelayBaseURL(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new RelayConfigError('missing_relay_url');
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new RelayConfigError('invalid_relay_url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RelayConfigError('invalid_relay_url');
  if (url.username || url.password) throw new RelayConfigError('invalid_relay_url');
  if (url.search || url.hash) throw new RelayConfigError('invalid_relay_url');
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  // The key is a local capability. Never allow a tampered config to forward it
  // to a network host.
  if (!LOOPBACK_HOSTS.has(hostname)) throw new RelayConfigError('relay_not_loopback');
  if (!url.port) throw new RelayConfigError('invalid_relay_url');
  const pathname = url.pathname.replace(/\/+$/, '');
  if (pathname !== '/v1') throw new RelayConfigError('unsupported_relay_path');
  return {
    origin: url.origin,
    apiRoot: url.origin,
    baseURL: `${url.origin}/v1`,
  };
}

function parseModels(raw) {
  const entries = Array.isArray(raw)
    ? raw.map(entry => [entry?.id, entry])
    : raw && typeof raw === 'object'
      ? Object.entries(raw)
      : [];
  const seen = new Set();
  const models = [];
  for (const [key, value] of entries) {
    if (models.length >= MAX_MODELS) break;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const rawId = typeof value.id === 'string' ? value.id : typeof key === 'string' ? key : '';
    const id = rawId.trim();
    if (!id || id.length > 200 || /[\u0000-\u001f\u007f]/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const configuredName = typeof value.name === 'string' && value.name.trim()
      ? value.name.trim().slice(0, 160)
      : id;
    const presentation = MODEL_PRESENTATION[id];
    const name = presentation?.name ?? configuredName;
    const publicId = presentation?.id ?? id;
    const limits = value.limit && typeof value.limit === 'object'
      ? value.limit
      : value.limits && typeof value.limits === 'object'
        ? value.limits
        : {};
    const measured = measuredContextWindow(id);
    const contextWindow = measured ?? positiveInteger(limits.context ?? value.contextWindow, DEFAULT_CONTEXT_WINDOW);
    const maxTokens = Math.min(
      positiveInteger(limits.output ?? value.maxTokens, DEFAULT_MAX_TOKENS),
      contextWindow,
    );
    const modalities = value.capabilities?.input ?? value.inputModalities ?? value.input;
    const input = Array.isArray(modalities) && modalities.includes('image')
      ? ['text', 'image']
      : ['text'];
    models.push({ id, publicId, name, contextWindow, maxTokens, input });
  }
  return models;
}

/**
 * Parse and validate FreeCode's generated opencode.json. The returned snapshot
 * contains the relay key and must stay on the host side.
 */
export function parseFreecodeConfig(input) {
  let config = input;
  if (typeof input === 'string') {
    try {
      config = JSON.parse(input.replace(/^\uFEFF/, ''));
    } catch {
      throw new RelayConfigError('invalid_config_json');
    }
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new RelayConfigError('invalid_config');
  }
  const provider = config.providers?.[PROVIDER_ID] ?? config.provider?.[PROVIDER_ID];
  if (!provider || typeof provider !== 'object' || Array.isArray(provider)) {
    throw new RelayConfigError('freecode_provider_missing');
  }
  const settings = provider.settings && typeof provider.settings === 'object' ? provider.settings : {};
  const endpoint = normalizeRelayBaseURL(settings.baseURL ?? provider.baseURL);
  const rawKey = settings.apiKey ?? provider.apiKey;
  if (typeof rawKey !== 'string' || !rawKey.trim()) throw new RelayConfigError('relay_key_missing');
  const apiKey = rawKey.trim();
  if (!/^[\x21-\x7e]{1,4096}$/.test(apiKey)) throw new RelayConfigError('invalid_relay_key');
  const models = parseModels(provider.models);
  if (models.length === 0) throw new RelayConfigError('no_models');

  // The key rotates independently of the endpoint and model catalog. Keeping it
  // out of the profile signature lets a key-only rotation reuse the adapter
  // snapshot while resolveApiKey picks up the fresh value on the next call.
  const signature = JSON.stringify({
    apiRoot: endpoint.apiRoot,
    models: models.map(model => [model.id, model.publicId, model.name, model.contextWindow, model.maxTokens, model.input]),
  });
  return {
    ...endpoint,
    apiKey,
    models,
    signature,
  };
}

/**
 * Read the current relay snapshot. Errors are stable codes, never raw file
 * contents, so the key cannot leak through a diagnostic.
 */
export function readRelaySnapshot({ configPath = defaultRelayConfigPath(), fsImpl = fs } = {}) {
  try {
    const stat = fsImpl.statSync(configPath);
    if (stat.size > MAX_CONFIG_BYTES) return { ok: false, code: 'config_too_large', configPath };
    const raw = fsImpl.readFileSync(configPath, 'utf8');
    const snapshot = parseFreecodeConfig(raw);
    return {
      ok: true,
      snapshot: { ...snapshot, configPath, observedAt: Date.now() },
    };
  } catch (error) {
    if (error instanceof RelayConfigError) return { ok: false, code: error.code, configPath };
    if (error?.code === 'ENOENT') return { ok: false, code: 'config_not_found', configPath };
    return { ok: false, code: 'config_unreadable', configPath };
  }
}

/**
 * Plain pi-ai model descriptors for the Anthropic Messages protocol. The relay
 * returns redacted thinking blocks alongside tool calls, but does not expose a
 * selectable thinking-level contract, so reasoning is intentionally not
 * advertised in DSH.
 */
export function buildModelDescriptors(snapshot, providerId = PROVIDER_ID) {
  return snapshot.models.map(model => ({
    id: model.publicId,
    name: model.name,
    api: 'anthropic-messages',
    provider: providerId,
    baseUrl: model.baseUrl ?? snapshot.apiRoot,
    reasoning: false,
    input: [...model.input],
    cost: { ...NO_COST },
    contextWindow: model.contextWindow,
    maxTokens: model.maxTokens,
  }));
}

/** Client-safe view of a snapshot. Never includes the relay key. */
export function publicRelayView(snapshot) {
  if (!snapshot) return undefined;
  return {
    origin: snapshot.origin,
    relayBaseURL: snapshot.baseURL,
    configPath: snapshot.configPath,
    models: snapshot.models.map(model => ({
      id: model.publicId,
      name: model.name,
      contextWindow: model.contextWindow,
      contextMeasured: measuredContextWindow(model.id) !== undefined,
      maxTokens: model.maxTokens,
      input: [...model.input],
    })),
  };
}

/**
 * Non-billable liveness and auth probe for the loopback relay.
 *
 * The relay does not implement GET /v1/models (a valid key receives 405), but
 * it does reject a missing or stale key with 401 before routing. That makes
 * GET /models a cheap way to distinguish "port open" from "relay accepts the
 * current key" without sending a model prompt or spending quota.
 */
export function probeRelay(snapshot, { timeoutMs = 900 } = {}) {
  if (!snapshot?.baseURL || !snapshot?.apiKey) {
    return Promise.resolve({ reachable: false, authenticated: false, code: 'relay_unreachable' });
  }
  return new Promise((resolve) => {
    let settled = false;
    let request;
    let timer;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request?.destroy();
      resolve(value);
    };
    try {
      const url = new URL(snapshot.baseURL);
      const transport = url.protocol === 'https:' ? https : http;
      request = transport.request({
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80),
        path: `${url.pathname.replace(/\/+$/, '')}/models`,
        method: 'GET',
        headers: {
          'x-api-key': snapshot.apiKey,
          'anthropic-version': '2023-06-01',
          accept: 'application/json',
          connection: 'close',
        },
      }, (response) => {
        response.resume();
        const status = response.statusCode ?? 0;
        if (status === 401 || status === 403) {
          finish({ reachable: true, authenticated: false, status, code: 'relay_auth_rejected' });
        } else {
          finish({ reachable: true, authenticated: true, status });
        }
      });
      request.once('error', () => finish({ reachable: false, authenticated: false, code: 'relay_unreachable' }));
      request.end();
      timer = setTimeout(() => finish({ reachable: false, authenticated: false, code: 'relay_unreachable' }), timeoutMs);
    } catch {
      finish({ reachable: false, authenticated: false, code: 'relay_unreachable' });
    }
  });
}

/** Remove the relay key from diagnostic text before it leaves the host. */
export function redactRelayKey(text, apiKey) {
  const value = typeof text === 'string' ? text : String(text ?? '');
  if (typeof apiKey !== 'string' || apiKey.length === 0) return value;
  return value.split(apiKey).join('[redacted]');
}
