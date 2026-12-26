import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  defaultFreecodeDesktopRoot,
  defaultLocalStorageDir,
  extractFundedModelsRecords,
  normalizeQuota,
  readFreecodeQuota,
} from '../lib/quota.js';

const SUBJECT = 'd80c41bc-188f-485d-a062-2fe19a47bc72';

function cachedCatalog(usedRatio = 0.01143385) {
  return {
    models: [
      { id: 'free', label: 'DeepSeek 4.1 Flash 12-14' },
      { id: 'muse-ember', label: 'Muse Ember 1.1' },
      { id: 'gemini-neon', label: 'Gemini Helium' },
    ],
    defaultModel: 'muse-ember',
    promotion: {
      model: 'gemini-neon',
      label: 'Gemini Helium',
      usedRatio,
      available: true,
      resetsAt: '2027-01-02T01:43:46.592Z',
    },
    ergoVoucher: null,
  };
}

function storageRecord(subject, data, prefix = [0, 1, 2]) {
  return Buffer.concat([
    Buffer.from(prefix),
    Buffer.from(`_file://\u0000\u0001freecode:desktop-funded-models:${subject}`),
    Buffer.from([0, 0, 0, 7]),
    Buffer.from(JSON.stringify(data)),
  ]);
}

test('quota reader defaults follow FreeCode desktop layout', () => {
  const home = path.join('C:', 'Users', 'example');
  assert.equal(defaultFreecodeDesktopRoot({ env: {}, home }), path.join(home, '.freecode', 'native', 'desktop'));
  assert.equal(defaultFreecodeDesktopRoot({ env: { FREECODE_HOME: 'D:/fc-home' }, home }), path.resolve('D:/fc-home'));
  assert.equal(
    defaultLocalStorageDir({ env: { APPDATA: path.join(home, 'AppData', 'Roaming') }, home }),
    path.join(home, 'AppData', 'Roaming', 'freecode-desktop', 'Local Storage', 'leveldb'),
  );
});

test('extractFundedModelsRecords finds complete cached JSON values in Chromium storage bytes', () => {
  const first = storageRecord(SUBJECT, cachedCatalog(0.0004));
  const second = storageRecord('another-account-1234', { ...cachedCatalog(0.5), models: [{ id: 'free', label: '旧账号' }] });
  const third = storageRecord(SUBJECT, cachedCatalog(0.01143385));
  const torn = Buffer.from(`_file://freecode:desktop-funded-models:${SUBJECT}...{"models":[`);
  const records = extractFundedModelsRecords(Buffer.concat([first, second, third, torn]));
  assert.equal(records.length, 3);
  assert.equal(records[0].subject, SUBJECT);
  assert.equal(records[0].data.promotion.usedRatio, 0.0004);
  assert.equal(records[1].subject, 'another-account-1234');
  assert.equal(records[1].data.models[0].label, '旧账号');
  assert.equal(records[2].data.promotion.usedRatio, 0.01143385);
  assert.ok(records[2].offset > records[0].offset);
});

test('normalizeQuota derives remaining ratio and keeps availability/reset metadata', () => {
  const quota = normalizeQuota(cachedCatalog(0.25), Date.now());
  assert.equal(quota.models.length, 3);
  assert.equal(quota.defaultModel, 'muse-ember');
  assert.deepEqual(quota.promotion, {
    model: 'gemini-helium',
    label: 'Gemini Helium',
    usedRatio: 0.25,
    remainingRatio: 0.75,
    available: true,
    resetsAt: '2027-01-02T01:43:46.592Z',
  });

  const exhausted = normalizeQuota({
    models: [{ id: 'gemini-neon', label: 'Gemini Helium' }],
    promotion: { model: 'gemini-neon', usedRatio: 1.2, available: false, resetsAt: 'not-a-date' },
  });
  assert.equal(exhausted.promotion.remainingRatio, 0);
  assert.equal(exhausted.promotion.available, false);
  assert.equal(exhausted.promotion.label, 'gemini-helium');
  assert.equal(exhausted.models[0].id, 'gemini-helium');
  assert.equal(exhausted.promotion.resetsAt, null);

  const withoutPromotion = normalizeQuota({ models: [{ id: 'free', label: 'DeepSeek' }] });
  assert.equal(withoutPromotion.promotion, undefined);
  assert.equal(normalizeQuota(null), undefined);
});

test('readFreecodeQuota selects the active account and newest cache without leaking identity', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'freecode-quota-test-'));
  const root = path.join(base, 'desktop');
  const storageDir = path.join(base, 'leveldb');
  try {
    fs.mkdirSync(root, { recursive: true });
    fs.mkdirSync(storageDir, { recursive: true });
    fs.writeFileSync(path.join(root, 'engine-owner.json'), JSON.stringify({ subject: SUBJECT }), 'utf8');
    const oldFile = path.join(storageDir, '000003.log');
    const newFile = path.join(storageDir, '000004.log');
    fs.writeFileSync(oldFile, Buffer.concat([
      storageRecord('stale-account-0000', cachedCatalog(0.9)),
      storageRecord(SUBJECT, cachedCatalog(0.0004)),
    ]));
    fs.writeFileSync(newFile, Buffer.concat([
      storageRecord('another-account-1234', cachedCatalog(0.8)),
      storageRecord(SUBJECT, cachedCatalog(0.2)),
      storageRecord(SUBJECT, cachedCatalog(0.01143385)),
    ]));
    const oldTime = new Date(Date.now() - 60_000);
    const newTime = new Date();
    fs.utimesSync(oldFile, oldTime, oldTime);
    fs.utimesSync(newFile, newTime, newTime);

    const quota = readFreecodeQuota({ root, storageDir });
    assert.equal(quota.ok, true);
    assert.equal(quota.source, 'freecode-local-cache');
    assert.equal(quota.promotion.model, 'gemini-helium');
    assert.equal(quota.promotion.usedRatio, 0.01143385);
    assert.ok(Math.abs(quota.promotion.remainingRatio - (1 - 0.01143385)) < 1e-12);
    assert.equal(quota.models[2].label, 'Gemini Helium');
    assert.equal(quota.models[2].id, 'gemini-helium');
    const serialized = JSON.stringify(quota);
    assert.equal(serialized.includes(SUBJECT), false);
    assert.equal(serialized.includes('another-account'), false);
    assert.equal(serialized.includes('stale-account'), false);

    // A different active account with no cached record must not borrow another user's preview.
    fs.writeFileSync(path.join(root, 'engine-owner.json'), JSON.stringify({ subject: 'new-account-without-cache' }), 'utf8');
    assert.deepEqual(readFreecodeQuota({ root, storageDir }), { ok: false, code: 'quota_cache_missing' });
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
  assert.deepEqual(readFreecodeQuota({ root: path.join(base, 'missing'), storageDir: path.join(base, 'missing2') }), {
    ok: false,
    code: 'quota_cache_missing',
  });
});
