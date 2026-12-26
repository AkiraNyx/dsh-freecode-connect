/**
 * Read-only quota preview from FreeCode desktop's renderer cache.
 *
 * FreeCode's local relay only exposes inference routes; it does not proxy the
 * account usage API. The desktop renderer does, however, persist the latest
 * funded-model catalog in Chromium Local Storage. That cached catalog carries
 * the active promotion's usedRatio / available / resetsAt for Helium. We read
 * that display cache without touching session tokens, cookies, or upstream
 * credentials. It is a preview and may lag until the desktop app refreshes it.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { publicModelId } from './freecode.js';

const KEY_PREFIX = 'freecode:desktop-funded-models:';
const MAX_CACHE_FILE_BYTES = 64 * 1024 * 1024;

export function defaultFreecodeDesktopRoot({ env = process.env, home = os.homedir() } = {}) {
  if (typeof env.FREECODE_HOME === 'string' && env.FREECODE_HOME.trim()) {
    return path.resolve(env.FREECODE_HOME);
  }
  return path.join(home, '.freecode', 'native', 'desktop');
}

export function defaultLocalStorageDir({ env = process.env, home = os.homedir() } = {}) {
  const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  return path.join(appData, 'freecode-desktop', 'Local Storage', 'leveldb');
}

function readCurrentSubject(root) {
  try {
    const owner = JSON.parse(fs.readFileSync(path.join(root, 'engine-owner.json'), 'utf8'));
    return typeof owner?.subject === 'string' && owner.subject.length > 0 ? owner.subject : undefined;
  } catch {
    return undefined;
  }
}

/** Extract one balanced JSON object beginning at `start`; returns undefined if incomplete. */
function balancedObject(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  const limit = Math.min(text.length, start + 1_000_000);
  for (let index = start; index < limit; index++) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === '{') {
      depth++;
    } else if (char === '}') {
      depth--;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return undefined;
}

/**
 * Chromium Local Storage keeps ASCII JSON as one-byte values inside its
 * LevelDB log/table files. Locate every complete funded-model value and return
 * its account subject plus its byte offset so callers can pick the newest.
 */
export function extractFundedModelsRecords(input) {
  const text = Buffer.isBuffer(input) ? input.toString('latin1') : String(input);
  const records = [];
  let from = 0;
  while (from < text.length) {
    const keyIndex = text.indexOf(KEY_PREFIX, from);
    if (keyIndex < 0) break;
    from = keyIndex + KEY_PREFIX.length;
    let end = from;
    while (end < text.length && /[a-z0-9-]/.test(text[end])) end++;
    const subject = text.slice(from, end);
    if (subject.length < 8) continue;
    const brace = text.indexOf('{', end);
    if (brace < 0 || brace - end > 256) continue;
    const jsonText = balancedObject(text, brace);
    if (!jsonText) continue;
    try {
      // Convert one-byte Latin-1 storage back to UTF-8 before parsing labels.
      const data = JSON.parse(Buffer.from(jsonText, 'latin1').toString('utf8'));
      if (data && typeof data === 'object' && Array.isArray(data.models)) {
        records.push({ subject, data, offset: keyIndex });
      }
    } catch {
      // A torn append or an unrelated byte sequence; keep scanning.
    }
  }
  return records;
}

export function normalizeQuota(data, observedAt) {
  if (!data || typeof data !== 'object') return undefined;
  const models = [];
  const seen = new Set();
  for (const entry of Array.isArray(data.models) ? data.models : []) {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const wireId = entry.id.trim();
    models.push({
      id: publicModelId(wireId),
      label: typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim() : publicModelId(wireId),
    });
  }
  const raw = data.promotion && typeof data.promotion === 'object' && !Array.isArray(data.promotion)
    ? data.promotion
    : undefined;
  let promotion;
  if (raw && typeof raw.model === 'string' && raw.model.trim()) {
    const used = typeof raw.usedRatio === 'number' && Number.isFinite(raw.usedRatio) && raw.usedRatio >= 0
      ? raw.usedRatio
      : null;
    const resetsAt = typeof raw.resetsAt === 'string' && Number.isFinite(Date.parse(raw.resetsAt))
      ? raw.resetsAt
      : null;
    promotion = {
      model: publicModelId(raw.model.trim()),
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : publicModelId(raw.model.trim()),
      usedRatio: used,
      remainingRatio: used === null ? null : Math.max(0, 1 - used),
      available: raw.available !== false,
      resetsAt,
    };
  }
  return {
    models,
    defaultModel: typeof data.defaultModel === 'string' ? data.defaultModel : undefined,
    promotion,
  };
}

/**
 * Read the newest cached funded-model record for the active desktop account.
 * Returns a client-safe object with no account id, token, or file content.
 */
export function readFreecodeQuota({
  root = defaultFreecodeDesktopRoot(),
  storageDir = defaultLocalStorageDir(),
} = {}) {
  const subject = readCurrentSubject(root);
  let names;
  try {
    names = fs.readdirSync(storageDir, { withFileTypes: true })
      .filter(entry => entry.isFile() && /\.(?:log|ldb)$/i.test(entry.name))
      .map(entry => entry.name);
  } catch {
    return { ok: false, code: 'quota_cache_missing' };
  }
  const files = [];
  for (const name of names) {
    const fullPath = path.join(storageDir, name);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.size > 0 && stat.size <= MAX_CACHE_FILE_BYTES) files.push({ name, fullPath, mtimeMs: stat.mtimeMs });
    } catch {
      // File rotated while listing; ignore it.
    }
  }
  files.sort((left, right) => right.mtimeMs - left.mtimeMs);
  for (const file of files) {
    let buffer;
    try {
      buffer = fs.readFileSync(file.fullPath);
    } catch {
      continue;
    }
    const records = extractFundedModelsRecords(buffer);
    const matching = subject ? records.filter(record => record.subject === subject) : records;
    if (matching.length === 0) continue;
    const quota = normalizeQuota(matching[matching.length - 1].data, file.mtimeMs);
    if (quota) {
      return {
        ok: true,
        source: 'freecode-local-cache',
        observedAt: new Date(file.mtimeMs).toISOString(),
        ...quota,
      };
    }
  }
  return { ok: false, code: 'quota_cache_missing' };
}
