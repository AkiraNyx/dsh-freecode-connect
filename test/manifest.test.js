import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const manifest = JSON.parse(read('package.json'));

test('manifest is a DSH bundle with host, client, locale and icon exports', () => {
  assert.equal(manifest.name, 'dsh-freecode-connect');
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.main, './index.js');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(manifest.dsh.client.platform, 'web');
  assert.equal(manifest.dsh.client.immediately, true);
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'));
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.5');
  // DSH's loader uses these peer declarations to resolve the bundled runtime
  // packages. Without them the host half fails to import in a linked checkout.
  for (const dependency of ['@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-llm-pi-ai', '@earendil-works/pi-ai']) {
    assert.equal(typeof manifest.peerDependencies[dependency], 'string', `missing peer dependency ${dependency}`);
  }
  for (const key of ['.', './client', './locale/*.json', './icon', './cordis.patch.yml', './package.json']) {
    assert.equal(typeof manifest.exports[key], 'string', `missing export ${key}`);
  }
  for (const target of Object.values(manifest.exports)) {
    if (target.includes('*')) continue;
    assert.ok(fs.existsSync(path.join(root, target)), `export target missing: ${target}`);
  }
});

test('runtime files are listed for packaging', () => {
  for (const entry of ['index.js', 'lib', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'tools', 'README.md', 'CHANGELOG.md', 'LICENSE']) {
    assert.ok(manifest.files.includes(entry), `files is missing ${entry}`);
  }
  assert.ok(fs.statSync(path.join(root, 'lib/freecode.js')).isFile());
  assert.ok(fs.statSync(path.join(root, 'lib/relay-manager.js')).isFile());
  assert.ok(fs.statSync(path.join(root, 'lib/quota.js')).isFile());
  assert.ok(fs.statSync(path.join(root, 'lib/desktop-launcher.js')).isFile());
  const launcher = read('tools/start-freecode-with-proxy.cmd');
  assert.match(launcher, /NODE_USE_ENV_PROXY=1/);
  assert.match(launcher, /tasklist/);
  assert.doesNotMatch(launcher, /taskkill/i);
  assert.equal(manifest.scripts.check.includes('node --test'), true);
});

test('patch mounts one package-root row', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /-\s+insert:\s*\n\s+-\s+id:\s+freecode-connect\s*\n\s+name:\s+dsh-freecode-connect/);
  assert.equal((patch.match(/name:\s+dsh-freecode-connect/g) ?? []).length, 1);
});

test('English and Chinese metadata are complete and distinct', () => {
  const en = JSON.parse(read('locale/en.json'));
  const zh = JSON.parse(read('locale/zh.json'));
  for (const [locale, value] of [['en', en], ['zh', zh]]) {
    assert.equal(typeof value.meta.title, 'string', `${locale} title`);
    assert.ok(value.meta.title.length > 0);
    assert.equal(typeof value.meta.description, 'string', `${locale} description`);
    assert.ok(value.meta.description.length > 80, `${locale} description should explain behavior and limits`);
    assert.equal('detail' in value.meta, false, 'README is the detail fallback; no feature image is declared');
  }
  assert.notEqual(en.meta.description, zh.meta.description);
  assert.match(zh.meta.description, /FreeCode/);
  assert.match(en.meta.description, /FreeCode/);
});

test('icon is a self-contained original SVG within the size limit', () => {
  const icon = read('icon.svg');
  const bytes = fs.statSync(path.join(root, 'icon.svg')).size;
  assert.ok(bytes < 256 * 1024);
  assert.match(icon, /<svg[^>]*width="36"[^>]*height="36"[^>]*viewBox="0 0 36 36"/);
  assert.match(icon, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(icon, /id="fcc-icon-plug"/);
  assert.doesNotMatch(icon, /<script|<style|<text|<image|<foreignObject|onload=|onclick=|href=/i);
});

test('client only uses theme tokens confirmed by the running DSH theme service', () => {
  const source = read('client.js');
  const allowed = new Set([
    '--dsw-alias-bg-base',
    '--dsw-alias-bg-layer-1',
    '--dsw-alias-bg-layer-2',
    '--dsw-alias-bg-overlay',
    '--dsw-alias-border-l1',
    '--dsw-alias-border-l2',
    '--dsw-alias-brand-primary',
    '--dsw-alias-label-primary',
    '--dsw-alias-label-secondary',
    '--dsw-alias-state-error-primary',
    '--dsw-alias-state-idle-primary',
    '--dsw-alias-state-success-primary',
    '--dsw-alias-state-warn-primary',
  ]);
  const used = new Set([...source.matchAll(/var\((--dsw-[a-z0-9-]+)\)/g)].map(match => match[1]));
  assert.ok(used.size > 0);
  for (const token of used) assert.ok(allowed.has(token), `unexpected theme token ${token}`);
  assert.doesNotMatch(source, /@deepseek-ai\/dsh-client-ui-primitives/);
  assert.match(source, /window\.__ModuleLoader__\.load\(\{/);
  assert.match(source, /id: 'dsh-freecode-connect'/);
  assert.match(source, /ctx\.locale\.register\(LOCALE_NS, \{ zh, en \}\)/);
  assert.match(source, /conversation\.input\.right/);
  assert.match(source, /\/api\/freecode/);
  assert.match(source, /showModal\(\)/);
  assert.match(source, /window\.clearInterval\(timer\)/);
  assert.match(source, /fcc-quota-track/);
  assert.match(source, /role: 'progressbar'/);
  assert.match(source, /data-model-id/);
  // Raw FreeCode aliases are diagnostics only, not visible model labels.
  assert.doesNotMatch(source, /fcc-model-id/);
});

test('client dictionaries have identical key sets', () => {
  const source = read('client.js');
  const zhBlock = source.match(/const zh = \{([\s\S]*?)\n    \};/);
  const enBlock = source.match(/const en = \{([\s\S]*?)\n    \};/);
  assert.ok(zhBlock && enBlock);
  const keys = block => [...block[1].matchAll(/^\s{6}([a-zA-Z]+):/gm)].map(match => match[1]);
  const zhKeys = keys(zhBlock);
  const enKeys = keys(enBlock);
  assert.ok(zhKeys.length > 25);
  assert.deepEqual(zhKeys, enKeys);
  assert.equal(new Set(zhKeys).size, zhKeys.length);
});

test('client exposes a safe GitHub star link in the status dialog', () => {
  const source = read('client.js');
  assert.match(source, /GITHUB_REPO_URL = 'https:\/\/github\.com\/AkiraNyx\/dsh-freecode-connect'/);
  assert.match(source, /href: GITHUB_REPO_URL/);
  assert.match(source, /target: '_blank'/);
  assert.match(source, /rel: 'noopener noreferrer'/);
  assert.match(source, /starOnGithub: '去 GitHub 点 ⭐'/);
  assert.match(source, /starOnGithub: 'Star on GitHub ⭐'/);
});

test('client removes unnecessary disclaimers and supports improved dialog interactions', () => {
  const source = read('client.js');
  for (const key of [
    'directPrivacyNote',
    'privacyNote',
    'capabilityNote',
    'usageHint',
    'testNote',
    'directUsageNote',
    'quotaOtherModels',
    'quotaPreviewNote',
  ]) {
    assert.equal(source.includes(key), false, `unexpected verbose hint key ${key}`);
  }
  assert.match(source, /event\.target === dialog\.current/);
  assert.match(source, /navigator\.clipboard\?\.writeText/);
  assert.match(source, /runTest\(model\.id, model\.provider\)/);
  assert.match(source, /data-account-id/);
  assert.match(source, /addAccount: '添加账号'/);
  assert.match(source, /accountId: pendingAccountId/);
  assert.match(source, /logoutDirect\(account\.accountId\)/);
  assert.match(source, /runTest\(models\[0\]\?\.id, models\[0\]\?\.provider\)/);
  assert.match(source, /selectAccount\(account\.accountId\)/);
  assert.match(source, /accountInUse: '使用中'/);
  assert.match(source, /\/auth\/select/);
  assert.match(source, /modeHybrid: '混合模式'/);
  assert.match(source, /routeRelay: '桌面中继'/);
  assert.match(source, /museClientOnlyHint:/);
  assert.match(source, /\/desktop\/launch/);
  assert.match(source, /launchDesktop: '启动客户端'/);
});
