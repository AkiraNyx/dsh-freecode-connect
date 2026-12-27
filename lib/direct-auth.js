/**
 * Optional client-free FreeCode mode.
 *
 * Browser sign-in uses the OAuth device flow of the public `freecode-cli`
 * client. Access is bound to a P-256 DPoP key, and inference goes straight to
 * FreeCode's Anthropic Messages endpoint. The rotating refresh token and DPoP
 * private key live only in a DSH credential record; they are never returned to
 * the browser UI or written to plugin settings/logs.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { MODEL_PRESENTATION, publicModelId } from './freecode.js';
import { dpopProof, generateJwk, validJwk } from './vendor/freecode2api/dpop.mjs';
import {
  parseError,
  pollDeviceToken,
  refreshAccessToken,
  startDeviceFlow,
  UpstreamError,
} from './vendor/freecode2api/deviceflow.mjs';
import {
  API_ORIGIN,
  CLIENT_VERSION,
  PATH_CATALOG,
  PATH_SESSION,
  PATH_USAGE,
} from './vendor/freecode2api/constants.mjs';
import {
  detectIdentity,
  deviceLabel,
  encodeIdentity,
  hostTimezone,
  nodeArch,
  nodePlatform,
} from './vendor/freecode2api/identity.mjs';

export const DIRECT_RECORD_ID = 'dsh-freecode-connect/direct';
export const TOOL_ALIAS_RECORD_ID = 'dsh-freecode-connect/direct-tool-aliases';
// DSH credential record addresses are exactly `<scope>/<id>`: one slash.
// Keep each additional account's id inside the single id segment.
export const DIRECT_ACCOUNT_RECORD_PREFIX = 'dsh-freecode-connect/direct-account-';
export const TOOL_ALIAS_RECORD_PREFIX = 'dsh-freecode-connect/direct-tool-aliases-';
export const DIRECT_API_BASE = `${API_ORIGIN}/api/workspace/inference`;
export const DIRECT_REFRESH_LEAD_MS = 60_000;
export const DIRECT_USAGE_STALE_MS = 15_000;
const MAX_TOOL_ALIASES = 256;
const TOOL_ALIAS_PREFIX = 'fc_tool_';
const VERTEX_TOOL_PREFIX = 'freecode_vertex_';

const FALLBACK_CATALOG = Object.freeze([
  Object.freeze({ id: 'free', label: 'DeepSeek Flash 1214' }),
  Object.freeze({ id: 'muse-ember', label: 'Muse Ember 1.1' }),
  Object.freeze({ id: 'gemini-neon', label: 'Gemini Helium' }),
]);

export class DirectAuthError extends Error {
  constructor(code, message = code, options) {
    super(message, options);
    this.name = 'DirectAuthError';
    this.code = code;
  }
}

export function errorCode(error) {
  if (!error) return 'unknown_error';
  if (error instanceof DirectAuthError) return error.code;
  if (error instanceof UpstreamError) {
    if (error.code === 'authorization_pending' || error.code === 'slow_down') return error.code;
    return error.code || `http_${error.status}`;
  }
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'timeout';
  if (typeof error.cause?.code === 'string') return error.cause.code;
  if (typeof error.code === 'string' && /^[a-z0-9_]+$/i.test(error.code)) return error.code;
  return 'direct_request_failed';
}

function isTransientLoginError(error) {
  if (error instanceof DirectAuthError) return false;
  if (error instanceof UpstreamError) return error.status === 429 || error.status >= 500;
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return true;
  if (error instanceof TypeError && /fetch failed|network|terminated/i.test(error.message)) return true;
  const code = typeof error?.cause?.code === 'string' ? error.cause.code : typeof error?.code === 'string' ? error.code : '';
  return code.startsWith('UND_ERR_') || ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE'].includes(code);
}

function finiteRatio(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Normalize only the account-usage fields the UI needs. */
export function normalizeDirectUsage(raw) {
  const usage = raw?.usage && typeof raw.usage === 'object' ? raw.usage : raw;
  if (!usage || typeof usage !== 'object') return undefined;
  const today = usage.today && typeof usage.today === 'object' ? usage.today : {};
  const totals = usage.totals && typeof usage.totals === 'object' ? usage.totals : {};
  const usedRatio = finiteRatio(today.usedRatio);
  const tokens = finiteRatio(totals.tokens);
  const messages = finiteRatio(totals.messages);
  const out = {
    today: {
      ...(usedRatio === undefined ? {} : {
        usedRatio,
        remainingRatio: Math.max(0, Math.min(1, 1 - usedRatio)),
      }),
      ...(typeof today.resetsAt === 'string' ? { resetsAt: today.resetsAt } : {}),
    },
    totals: {
      ...(tokens === undefined ? {} : { tokens }),
      ...(messages === undefined ? {} : { messages }),
    },
  };
  if (Object.keys(out.today).length === 0 && Object.keys(out.totals).length === 0) return undefined;
  return out;
}

/** Normalize the account's promotional-model quota returned with the funded catalog. */
export function normalizeDirectPromotion(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const usedRatio = finiteRatio(raw.usedRatio);
  if (usedRatio === undefined) return undefined;
  const wireId = typeof raw.model === 'string' ? raw.model.trim() : '';
  const model = wireId ? publicModelId(wireId) : '';
  const fallbackLabel = MODEL_PRESENTATION[wireId]?.name || model;
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 120) : fallbackLabel;
  return {
    model,
    label,
    usedRatio,
    remainingRatio: Math.max(0, Math.min(1, 1 - usedRatio)),
    available: raw.available !== false,
    ...(typeof raw.resetsAt === 'string' && raw.resetsAt ? { resetsAt: raw.resetsAt } : {}),
  };
}

/** Convert FreeCode's funded catalog into DSH-facing model metadata. */
export function normalizeDirectCatalog(data) {
  const entries = Array.isArray(data?.models) ? data.models : [];
  const seen = new Set();
  const models = [];
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim()) continue;
    const wireId = entry.id.trim();
    if (seen.has(wireId)) continue;
    seen.add(wireId);
    const presentation = MODEL_PRESENTATION[wireId];
    const label = typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim() : wireId;
    models.push({
      id: wireId,
      publicId: publicModelId(wireId),
      name: presentation?.name ?? label,
    });
  }
  if (models.length === 0) return undefined;
  const promotion = normalizeDirectPromotion(data?.promotion);
  const astraPromotion = normalizeDirectPromotion(data?.astraPromotion);
  return {
    models,
    defaultModel: typeof data?.defaultModel === 'string' && seen.has(data.defaultModel)
      ? data.defaultModel
      : models[0].id,
    ...(promotion ? { promotion } : {}),
    ...(astraPromotion ? { astraPromotion } : {}),
  };
}

/**
 * pi-ai truncates tool-call ids to Anthropic's 64-character limit before
 * replay. FreeCode's Gemini route encodes its thought_signature inside a much
 * longer `freecode_vertex_…` id, so replaying the truncated value makes the
 * gateway reject the next request after a tool result.
 *
 * Outgoing: restore short DSH-visible aliases to the full upstream ids.
 * Legacy sessions that already stored a truncated 64-character vertex id have
 * no recoverable signature; omit only those tool-use/tool-result pairs so the
 * text conversation can continue. This mutates and returns the request stats.
 */
export function restoreDirectToolRequest(payload, aliases) {
  let restored = 0;
  let droppedLegacy = 0;
  const legacyIds = new Set();
  for (const message of payload.messages ?? []) {
    if (!Array.isArray(message.content)) continue;
    const kept = [];
    for (const block of message.content) {
      if (block?.type === 'tool_result' && typeof block.tool_use_id === 'string') {
        const full = aliases.get(block.tool_use_id);
        if (typeof full === 'string') {
          block.tool_use_id = full;
          restored += 1;
        }
        kept.push(block);
        continue;
      }
      if (block?.type !== 'tool_use' || typeof block.id !== 'string') {
        kept.push(block);
        continue;
      }
      const full = aliases.get(block.id);
      if (typeof full === 'string') {
        block.id = full;
        restored += 1;
        kept.push(block);
      } else if (block.id.startsWith(VERTEX_TOOL_PREFIX) && block.id.length === 64) {
        legacyIds.add(block.id);
        droppedLegacy += 1;
      } else {
        kept.push(block);
      }
    }
    message.content = kept;
  }
  if (legacyIds.size > 0) {
    const messages = [];
    for (const message of payload.messages ?? []) {
      if (!Array.isArray(message.content)) {
        messages.push(message);
        continue;
      }
      const before = message.content.length;
      const kept = message.content.filter(block => !(block?.type === 'tool_result' && legacyIds.has(block.tool_use_id)));
      droppedLegacy += before - kept.length;
      if (kept.length > 0) {
        message.content = kept;
        messages.push(message);
      }
    }
    payload.messages = messages;
  }
  // Also drop assistant tool-use messages that became empty after removing
  // legacy vertex calls. Messages with real assistant text stay.
  payload.messages = (payload.messages ?? []).filter(message => !(Array.isArray(message.content) && message.content.length === 0));
  return { restored, droppedLegacy };
}

/** Rewrite one upstream SSE `data:` JSON object, aliasing long vertex ids. */
export function rewriteDirectSseData(data, registerAlias) {
  let event;
  try {
    event = JSON.parse(data);
  } catch {
    return data;
  }
  const block = event?.type === 'content_block_start' ? event.content_block : undefined;
  if (block?.type !== 'tool_use' || typeof block.id !== 'string' || !block.id.startsWith(VERTEX_TOOL_PREFIX) || block.id.length <= 64) {
    return data;
  }
  const alias = registerAlias(block.id);
  if (!alias) return data;
  block.id = alias;
  return JSON.stringify(event);
}

function readInstallId() {
  try {
    const file = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'freecode', 'installation.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof data?.installationId === 'string' && /^h1_[0-9a-f]{64}$/i.test(data.installationId)) {
      return data.installationId;
    }
  } catch {
    // A direct-mode installation does not need FreeCode desktop installed.
  }
  return `h1_${randomBytes(32).toString('hex')}`;
}

function publicPending(flow) {
  if (!flow) return undefined;
  return {
    status: 'pending',
    userCode: flow.userCode,
    verificationUri: flow.verificationUri,
    verificationUriComplete: flow.verificationUriComplete,
    expiresAt: flow.expiresAt,
    interval: flow.interval,
  };
}

/**
 * @param {object} options
 * @param {object} options.credentials DSH credentials service (`readRecord`, `modifyRecord`, `deleteRecord`).
 * @param {typeof fetch} [options.fetchImpl]
 * @param {() => void} [options.onChange] Called when mode, account, or catalog changes.
 */
export function createDirectController({
  credentials,
  fetchImpl = (...args) => globalThis.fetch(...args),
  onChange = () => {},
  log = {},
  now = () => Date.now(),
  detectIdentityImpl = detectIdentity,
  recordId = DIRECT_RECORD_ID,
  toolAliasRecordId = TOOL_ALIAS_RECORD_ID,
} = {}) {
  if (!credentials || typeof credentials.readRecord !== 'function' || typeof credentials.modifyRecord !== 'function') {
    throw new TypeError('direct mode needs the DSH credentials service');
  }

  let payload;
  let needsLogin = false;
  let authError;
  let pending;
  let catalog;
  let usage;
  let usageFetchedAt = 0;
  let remoteError;
  let refreshing;
  let syncing;
  let disposed = false;
  let ready = load();
  const toolAliases = new Map();
  const reverseToolAliases = new Map();
  let aliasSave;

  function validPayload(value) {
    return Boolean(
      value
      && typeof value.accessToken === 'string' && value.accessToken
      && typeof value.refreshToken === 'string' && value.refreshToken
      && validJwk(value.dpopJwk),
    );
  }

  function signedIn() {
    return validPayload(payload);
  }

  function active() {
    return signedIn() && !needsLogin;
  }

  async function load() {
    try {
      const record = await credentials.readRecord(recordId);
      if (validPayload(record?.payload)) {
        payload = record.payload;
        if (typeof payload.catalog === 'object' && Array.isArray(payload.catalog?.models)) {
          catalog = normalizeDirectCatalog(payload.catalog);
        }
      }
    } catch (error) {
      authError = errorCode(error);
      log.warn?.(`could not read direct-mode credential: ${authError}`);
    }
    try {
      const record = await credentials.readRecord(toolAliasRecordId);
      for (const entry of Array.isArray(record?.payload?.aliases) ? record.payload.aliases : []) {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') continue;
        if (!entry[0].startsWith(TOOL_ALIAS_PREFIX) || !entry[1].startsWith(VERTEX_TOOL_PREFIX)) continue;
        toolAliases.set(entry[0], entry[1]);
        reverseToolAliases.set(entry[1], entry[0]);
      }
    } catch (error) {
      log.warn?.(`could not read direct-mode tool aliases: ${errorCode(error)}`);
    }
  }

  function identityFields() {
    const identity = detectIdentityImpl('');
    return {
      fingerprint: identity.fingerprint,
      quality: identity.quality,
      machineIdentity: encodeIdentity(identity),
    };
  }

  function clientHeaders(auth) {
    const platform = auth.platform || nodePlatform();
    return {
      'user-agent': `FreeCode/${CLIENT_VERSION}`,
      'x-freecode-version': CLIENT_VERSION,
      'x-freecode-platform': platform,
      'x-freecode-architecture': auth.arch || nodeArch(),
      'x-freecode-device-label': auth.deviceLabel || deviceLabel(platform),
      'x-freecode-timezone': auth.timezone || hostTimezone(),
      'x-freecode-installation': auth.installId || '',
      'x-freecode-machine-identity': auth.machineIdentity || '',
      'x-freecode-surface': 'desktop',
      accept: 'application/json',
    };
  }

  async function signedHeaders(auth, method, url, extra = {}) {
    const proof = await dpopProof(auth.dpopJwk, method, url, auth.accessToken);
    // Keep the FreeCode client identity headers authoritative; the Anthropic
    // SDK still contributes content-type, anthropic-version and beta headers.
    const headers = { ...extra, ...clientHeaders(auth) };
    headers.authorization = `DPoP ${auth.accessToken}`;
    headers.dpop = proof;
    for (const [key, value] of Object.entries(headers)) {
      if (value === '' || value === undefined || value === null) delete headers[key];
    }
    return headers;
  }

  function applyRenewed(current) {
    payload = current;
    needsLogin = false;
    authError = undefined;
  }

  function scheduleAliasSave() {
    const snapshot = [...toolAliases.entries()].slice(-MAX_TOOL_ALIASES);
    aliasSave = (aliasSave || Promise.resolve()).catch(() => {}).then(async () => {
      await credentials.modifyRecord(toolAliasRecordId, async () => ({
        kind: 'grant',
        payload: { version: 1, aliases: snapshot },
      }));
    }).catch((error) => {
      log.warn?.(`could not persist direct-mode tool aliases: ${errorCode(error)}`);
    });
    return aliasSave;
  }

  function registerToolAlias(fullId) {
    const existing = reverseToolAliases.get(fullId);
    if (existing) return existing;
    const alias = `${TOOL_ALIAS_PREFIX}${randomBytes(16).toString('hex')}`;
    toolAliases.set(alias, fullId);
    reverseToolAliases.set(fullId, alias);
    while (toolAliases.size > MAX_TOOL_ALIASES) {
      const oldest = toolAliases.keys().next().value;
      const oldFull = toolAliases.get(oldest);
      toolAliases.delete(oldest);
      reverseToolAliases.delete(oldFull);
    }
    scheduleAliasSave();
    return alias;
  }

  function rewriteSseLine(rawLine) {
    let line = rawLine;
    let ending = '';
    if (line.endsWith('\r\n')) {
      ending = '\r\n';
      line = line.slice(0, -2);
    } else if (line.endsWith('\n')) {
      ending = '\n';
      line = line.slice(0, -1);
    }
    if (!line.startsWith('data:')) return rawLine;
    const data = line.slice(5).trimStart();
    if (!data.startsWith('{')) return rawLine;
    const rewritten = rewriteDirectSseData(data, registerToolAlias);
    return rewritten === data ? rawLine : `data: ${rewritten}${ending}`;
  }

  function rewriteInferenceResponse(response) {
    if (!response.ok || !response.body) return response;
    const type = response.headers.get('content-type') || '';
    if (!type.toLowerCase().includes('text/event-stream')) return response;
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffered = '';
    const transform = new TransformStream({
      transform(chunk, controller) {
        buffered += decoder.decode(chunk, { stream: true });
        let newline;
        while ((newline = buffered.indexOf('\n')) >= 0) {
          const line = buffered.slice(0, newline + 1);
          buffered = buffered.slice(newline + 1);
          controller.enqueue(encoder.encode(rewriteSseLine(line)));
        }
      },
      flush(controller) {
        buffered += decoder.decode();
        if (buffered) controller.enqueue(encoder.encode(rewriteSseLine(buffered)));
      },
    });
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    return new Response(response.body.pipeThrough(transform), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  async function ensureFresh(force = false) {
    await ready;
    if (!signedIn()) throw new DirectAuthError('not_signed_in', 'FreeCode direct mode is not signed in');
    if (!force && payload.expiresAt && payload.expiresAt - now() > DIRECT_REFRESH_LEAD_MS) return payload;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      let renewed;
      let unchanged;
      try {
        await credentials.modifyRecord(recordId, async current => {
          if (!validPayload(current?.payload)) throw new DirectAuthError('not_signed_in', 'FreeCode direct login is missing');
          const latest = current.payload;
          if (!force && latest.expiresAt && latest.expiresAt - now() > DIRECT_REFRESH_LEAD_MS) {
            unchanged = latest;
            return undefined;
          }
          const tokens = await refreshAccessToken(latest.refreshToken, latest.dpopJwk, { fetchImpl });
          renewed = {
            ...latest,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            expiresAt: tokens.expiresAt,
            refreshedAt: now(),
          };
          return { ...current, payload: renewed };
        });
      } catch (error) {
        const code = errorCode(error);
        if (code === 'invalid_grant' || error instanceof UpstreamError && error.status === 401) {
          needsLogin = true;
          authError = 'session_expired';
          onChange();
        } else {
          authError = code;
        }
        throw error instanceof DirectAuthError ? error : new DirectAuthError(code, `FreeCode token refresh failed (${code})`, { cause: error });
      }
      const current = renewed || unchanged;
      if (current) applyRenewed(current);
      else throw new DirectAuthError('not_signed_in', 'FreeCode direct login is missing');
      return current;
    })().finally(() => { refreshing = undefined; });
    return refreshing;
  }

  async function sendAuthenticated(method, url, { headers = {}, body, signal, allowRefresh = true, allowRegister = true } = {}) {
    let auth = await ensureFresh(false);
    const request = async current => fetchImpl(url, {
      method,
      headers: await signedHeaders(current, method, url, headers),
      ...(body === undefined ? {} : { body }),
      ...(signal ? { signal } : {}),
    });
    let response = await request(auth);
    if (response.status === 401 && allowRefresh) {
      auth = await ensureFresh(true);
      response = await request(auth);
    }
    if (response.status === 403 && allowRegister) {
      let code = '';
      try {
        const data = await response.clone().json();
        code = data?.code || data?.error?.code || data?.error?.type || '';
      } catch {
        // Fall through and return the original response.
      }
      if (code === 'device_verification_required') {
        // get-session both validates the session and registers this machine.
        const reg = await fetchImpl(`${API_ORIGIN}${PATH_SESSION}`, {
          method: 'GET',
          headers: await signedHeaders(auth, 'GET', `${API_ORIGIN}${PATH_SESSION}`),
          ...(signal ? { signal } : {}),
        });
        await reg.text().catch(() => {});
        if (reg.ok) response = await request(auth);
      }
    }
    return response;
  }

  /**
   * Fetch implementation handed to pi-ai for direct-mode Anthropic requests.
   * It strips the SDK's x-api-key sentinel and authenticates every request
   * with a fresh DPoP proof, including streaming and retries.
   */
  async function authenticatedFetch(input, init = {}) {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    const method = String(init.method || input?.method || 'GET').toUpperCase();
    const headers = {};
    const rawHeaders = init.headers || input?.headers;
    if (rawHeaders instanceof Headers) rawHeaders.forEach((value, key) => { headers[key.toLowerCase()] = value; });
    else if (Array.isArray(rawHeaders)) for (const [key, value] of rawHeaders) headers[String(key).toLowerCase()] = value;
    else if (rawHeaders) for (const [key, value] of Object.entries(rawHeaders)) headers[key.toLowerCase()] = value;
    for (const key of ['x-api-key', 'authorization', 'dpop', 'host', 'content-length']) delete headers[key];
    for (const key of Object.keys(headers)) if (key.startsWith('x-freecode-')) delete headers[key];
    headers.accept = headers.accept || 'application/json';
    const body = init.body !== undefined ? init.body : (typeof input === 'object' && input?.body !== undefined ? input.body : undefined);
    let outboundBody = body;
    if (url.includes('/inference/') && typeof body === 'string') {
      try {
        const parsed = JSON.parse(body);
        const restored = restoreDirectToolRequest(parsed, toolAliases);
        if (restored.restored > 0 || restored.droppedLegacy > 0) outboundBody = JSON.stringify(parsed);
      } catch {
        // Leave non-JSON bodies untouched; the upstream will report the error.
      }
    }
    const response = await sendAuthenticated(method, url, {
      headers,
      body: outboundBody,
      signal: init.signal || (typeof input === 'object' ? input?.signal : undefined),
    });
    return url.includes('/inference/') ? rewriteInferenceResponse(response) : response;
  }

  async function getSession(auth) {
    const url = `${API_ORIGIN}${PATH_SESSION}`;
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: await signedHeaders(auth, 'GET', url),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw await parseError('session', response);
    const data = await response.json();
    const user = data?.user || {};
    if (!user.id) throw new DirectAuthError('invalid_session', 'FreeCode session has no user');
    return { id: String(user.id), name: typeof user.name === 'string' ? user.name : '', email: typeof user.email === 'string' ? user.email : '' };
  }

  async function startLogin() {
    await ready;
    if (active()) return { status: 'signed_in', ...(publicAccount()) };
    if (pending && pending.expiresAt > now()) return publicPending(pending);
    const jwk = await generateJwk();
    // The auth endpoint occasionally drops a connection from the desktop
    // host. Retry the idempotent device-code request a few times with a short
    // per-attempt timeout before surfacing a failure to the panel.
    let flow;
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const attemptFetch = (input, init = {}) => fetchImpl(input, {
          ...init,
          signal: init.signal ?? AbortSignal.timeout(8_000),
        });
        flow = await startDeviceFlow({ fetchImpl: attemptFetch });
        lastError = undefined;
        break;
      } catch (error) {
        lastError = error;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
    if (!flow) throw lastError;
    pending = {
      ...flow,
      jwk,
      expiresAt: now() + flow.expiresIn * 1000,
    };
    return publicPending(pending);
  }

  async function pollLogin() {
    await ready;
    if (active()) return { status: 'signed_in', ...(publicAccount()) };
    if (!pending) return { status: 'idle' };
    if (pending.expiresAt <= now()) {
      pending = undefined;
      return { status: 'expired' };
    }
    let tokens;
    try {
      tokens = await pollDeviceToken(pending.deviceCode, pending.jwk, { fetchImpl });
    } catch (error) {
      // Keep the device code pending across transient network/5xx failures so
      // a browser confirmation is not discarded by one bad poll.
      if (isTransientLoginError(error)) return publicPending(pending);
      pending = undefined;
      return { status: 'failed', code: errorCode(error) };
    }
    if (!tokens) return publicPending(pending);
    const auth = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      dpopJwk: pending.jwk,
      platform: nodePlatform(),
      arch: nodeArch(),
      timezone: hostTimezone(),
      installId: readInstallId(),
      ...identityFields(),
    };
    const previous = payload;
    payload = auth;
    // Tokens are already issued at this point. Session lookup only enriches
    // the display label; a transient failure here must not discard them.
    try {
      auth.account = await getSession(auth);
    } catch (error) {
      // Leave account empty; tokens below are still persisted.
    }
    const next = { ...auth, version: 1, signedInAt: now() };
    try {
      await credentials.modifyRecord(recordId, async () => ({ kind: 'grant', payload: next }));
    } catch (error) {
      payload = previous;
      pending = undefined;
      return { status: 'failed', code: errorCode(error) };
    }
    payload = next;
    pending = undefined;
    needsLogin = false;
    authError = undefined;
    remoteError = undefined;
    onChange();
    await refreshRemote().catch(() => {});
    return { status: 'signed_in', ...(publicAccount()) };
  }

  function publicAccount() {
    if (!signedIn()) return {};
    const account = payload.account || {};
    return {
      account: {
        name: typeof account.name === 'string' ? account.name : '',
        email: typeof account.email === 'string' ? account.email : '',
      },
    };
  }

  async function refreshRemote() {
    await ready;
    if (!active()) return;
    if (syncing) return syncing;
    syncing = (async () => {
      try {
        const signal = AbortSignal.timeout(12_000);
        const catRes = await sendAuthenticated('GET', `${API_ORIGIN}${PATH_CATALOG}`, {
          headers: { 'x-freecode-desktop-funded-catalog': '1', accept: 'application/json' },
          signal,
        });
        if (!catRes.ok) throw await parseError('catalog', catRes);
        const next = normalizeDirectCatalog(await catRes.json());
        if (!next) throw new DirectAuthError('catalog_empty', 'FreeCode returned an empty model catalog');
        const signature = catalogSignature(next);
        const changed = signature !== catalogSignature(catalog);
        catalog = next;
        remoteError = undefined;
        if (changed) onChange();
      } catch (error) {
        remoteError = errorCode(error);
      }
      try {
        const usageRes = await sendAuthenticated('GET', `${API_ORIGIN}${PATH_USAGE}`, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(12_000),
        });
        if (!usageRes.ok) throw await parseError('usage', usageRes);
        usage = normalizeDirectUsage(await usageRes.json());
        usageFetchedAt = now();
        if (remoteError === 'usage_unavailable') remoteError = undefined;
      } catch (error) {
        remoteError = remoteError || errorCode(error);
      }
    })().finally(() => { syncing = undefined; });
    return syncing;
  }

  function catalogSignature(value) {
    return JSON.stringify((value?.models || []).map(model => [model.id, model.publicId, model.name]));
  }

  function currentCatalog() {
    return catalog || normalizeDirectCatalog({ models: FALLBACK_CATALOG });
  }

  async function logout() {
    await ready;
    pending = undefined;
    payload = undefined;
    catalog = undefined;
    usage = undefined;
    usageFetchedAt = 0;
    needsLogin = false;
    authError = undefined;
    remoteError = undefined;
    if (aliasSave) await aliasSave.catch(() => {});
    toolAliases.clear();
    reverseToolAliases.clear();
    try {
      if (typeof credentials.deleteRecord === 'function') await credentials.deleteRecord(recordId);
      else await credentials.modifyRecord(recordId, async () => undefined);
      if (typeof credentials.deleteRecord === 'function') await credentials.deleteRecord(toolAliasRecordId);
      else await credentials.modifyRecord(toolAliasRecordId, async () => undefined);
    } catch (error) {
      authError = errorCode(error);
      throw error;
    } finally {
      onChange();
    }
  }

  async function status({ refresh = false, force = false } = {}) {
    await ready;
    if (refresh && active() && (force || now() - usageFetchedAt > DIRECT_USAGE_STALE_MS || !usage)) {
      await refreshRemote().catch(() => {});
    }
    return {
      signedIn: signedIn(),
      active: active(),
      needsLogin,
      ...(authError ? { error: authError } : {}),
      ...(remoteError ? { remoteError } : {}),
      ...publicAccount(),
      ...(signedIn() && payload.expiresAt ? { expiresAt: payload.expiresAt } : {}),
      ...(pending && pending.expiresAt > now() ? { pending: publicPending(pending) } : {}),
      catalog: active() ? currentCatalog() : undefined,
      promotion: active() ? currentCatalog().promotion : undefined,
      astraPromotion: active() ? currentCatalog().astraPromotion : undefined,
      usage: active() ? usage : undefined,
      usageFetchedAt: active() ? usageFetchedAt || undefined : undefined,
    };
  }

  return {
    ready: () => ready,
    startLogin,
    pollLogin,
    cancelLogin() { pending = undefined; },
    logout,
    status,
    refreshRemote,
    authenticatedFetch,
    signedIn,
    active,
    getAuth: () => payload,
    currentCatalog,
    signature: () => catalogSignature(currentCatalog()),
    dispose() { disposed = true; },
  };
}
