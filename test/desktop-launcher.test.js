import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import {
  buildLaunchEnv,
  defaultFreecodeDesktopExecutable,
  detectFreecodeDesktop,
  launchFreecodeDesktop,
} from '../lib/desktop-launcher.js';

function fakeFs(exists) {
  return {
    statSync() {
      if (!exists) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return { isFile: () => true };
    },
  };
}

function fakeExecFile(stdout, error = null) {
  return (_cmd, _args, _opts, cb) => {
    cb(error, stdout);
  };
}

function fakeSpawn({ failEvent = false, throwSync = false } = {}) {
  const calls = [];
  let unrefCalled = false;
  const spawnImpl = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    if (throwSync) throw new Error('spawn failed');
    const child = new EventEmitter();
    child.unref = () => { unrefCalled = true; };
    queueMicrotask(() => {
      if (failEvent) child.emit('error', new Error('ENOENT'));
      else child.emit('spawn');
    });
    return child;
  };
  return { spawnImpl, calls, wasUnrefCalled: () => unrefCalled };
}

test('defaultFreecodeDesktopExecutable resolves standard Windows install path', () => {
  const winPath = defaultFreecodeDesktopExecutable({
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local' },
    home: 'C:\\Users\\demo',
  });
  assert.equal(winPath, path.join('C:\\Users\\demo\\AppData\\Local', 'Programs', 'freecode', 'freecode.exe'));

  const fallbackPath = defaultFreecodeDesktopExecutable({
    platform: 'win32',
    env: {},
    home: 'C:\\Users\\demo',
  });
  assert.equal(fallbackPath, path.join('C:\\Users\\demo', 'AppData', 'Local', 'Programs', 'freecode', 'freecode.exe'));

  assert.equal(defaultFreecodeDesktopExecutable({ platform: 'linux', env: {}, home: '/home/demo' }), undefined);
});

test('detectFreecodeDesktop reports installed, missing, and unsupported states', () => {
  assert.deepEqual(detectFreecodeDesktop({ platform: 'darwin', fsImpl: fakeFs(true) }), { installed: false, supported: false });
  assert.deepEqual(detectFreecodeDesktop({ platform: 'win32', executablePath: 'C:\\x\\freecode.exe', fsImpl: fakeFs(false) }), { installed: false, supported: true });
  assert.deepEqual(detectFreecodeDesktop({ platform: 'win32', executablePath: 'C:\\x\\freecode.exe', fsImpl: fakeFs(true) }), { installed: true, supported: true });
});

test('buildLaunchEnv clears ELECTRON_RUN_AS_NODE and enables env proxy only when configured', () => {
  const noProxy = buildLaunchEnv({ ELECTRON_RUN_AS_NODE: '1', PATH: 'C:\\bin' });
  assert.equal('ELECTRON_RUN_AS_NODE' in noProxy, false);
  assert.equal('NODE_USE_ENV_PROXY' in noProxy, false);

  const withProxy = buildLaunchEnv({ ELECTRON_RUN_AS_NODE: '1', HTTPS_PROXY: 'http://127.0.0.1:7897' });
  assert.equal('ELECTRON_RUN_AS_NODE' in withProxy, false);
  assert.equal(withProxy.NODE_USE_ENV_PROXY, '1');
  assert.equal(withProxy.NO_PROXY, 'localhost,127.0.0.1,::1,[::1]');

  const customNoProxy = buildLaunchEnv({ http_proxy: 'http://127.0.0.1:7897', no_proxy: 'internal.local' });
  assert.equal(customNoProxy.NODE_USE_ENV_PROXY, '1');
  assert.equal(customNoProxy.no_proxy, 'internal.local');
  assert.equal('NO_PROXY' in customNoProxy, false);
});

test('launchFreecodeDesktop handles unsupported, missing, already running, success, and error cases', async () => {
  const exe = 'C:\\Users\\demo\\AppData\\Local\\Programs\\freecode\\freecode.exe';

  assert.deepEqual(
    await launchFreecodeDesktop({ platform: 'linux', executablePath: exe }),
    { ok: false, code: 'unsupported_platform' },
  );

  assert.deepEqual(
    await launchFreecodeDesktop({ platform: 'win32', executablePath: exe, fsImpl: fakeFs(false) }),
    { ok: false, code: 'desktop_not_installed' },
  );

  // Already running: must never spawn another process.
  const runningSpawn = fakeSpawn();
  assert.deepEqual(
    await launchFreecodeDesktop({
      platform: 'win32',
      executablePath: exe,
      fsImpl: fakeFs(true),
      execFileImpl: fakeExecFile('freecode.exe                 1234 Console                    1    100,000 K\r\n'),
      spawnImpl: runningSpawn.spawnImpl,
    }),
    { ok: true, alreadyRunning: true },
  );
  assert.equal(runningSpawn.calls.length, 0);

  // Successful detached spawn.
  const okSpawn = fakeSpawn();
  assert.deepEqual(
    await launchFreecodeDesktop({
      platform: 'win32',
      executablePath: exe,
      fsImpl: fakeFs(true),
      execFileImpl: fakeExecFile('INFO: No tasks are running which match the specified criteria.\r\n'),
      spawnImpl: okSpawn.spawnImpl,
      env: { ELECTRON_RUN_AS_NODE: '1', HTTPS_PROXY: 'http://127.0.0.1:7897' },
    }),
    { ok: true, launched: true },
  );
  assert.equal(okSpawn.calls.length, 1);
  assert.equal(okSpawn.calls[0].cmd, exe);
  assert.deepEqual(okSpawn.calls[0].args, []);
  assert.equal(okSpawn.calls[0].opts.detached, true);
  assert.equal(okSpawn.calls[0].opts.stdio, 'ignore');
  assert.equal('ELECTRON_RUN_AS_NODE' in okSpawn.calls[0].opts.env, false);
  assert.equal(okSpawn.calls[0].opts.env.NODE_USE_ENV_PROXY, '1');
  assert.equal(okSpawn.wasUnrefCalled(), true);

  // Async spawn error.
  const errSpawn = fakeSpawn({ failEvent: true });
  assert.deepEqual(
    await launchFreecodeDesktop({
      platform: 'win32',
      executablePath: exe,
      fsImpl: fakeFs(true),
      execFileImpl: fakeExecFile(''),
      spawnImpl: errSpawn.spawnImpl,
    }),
    { ok: false, code: 'desktop_launch_failed' },
  );

  // Synchronous spawn throw.
  const throwSpawn = fakeSpawn({ throwSync: true });
  assert.deepEqual(
    await launchFreecodeDesktop({
      platform: 'win32',
      executablePath: exe,
      fsImpl: fakeFs(true),
      execFileImpl: fakeExecFile(''),
      spawnImpl: throwSpawn.spawnImpl,
    }),
    { ok: false, code: 'desktop_launch_failed' },
  );
});
