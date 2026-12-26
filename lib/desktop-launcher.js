/**
 * Safe, fixed-path launcher for the local FreeCode desktop client.
 *
 * Only the standard Windows install location is ever probed or started; no
 * path, command, or argument is accepted from callers. Running instances are
 * never terminated.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';

const DEFAULT_NO_PROXY = 'localhost,127.0.0.1,::1,[::1]';
const PROXY_KEYS = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy', 'all_proxy'];

export function defaultFreecodeDesktopExecutable({
  env = process.env,
  home = os.homedir(),
  platform = process.platform,
} = {}) {
  if (platform !== 'win32') return undefined;
  const localAppData = typeof env.LOCALAPPDATA === 'string' && env.LOCALAPPDATA.trim()
    ? env.LOCALAPPDATA.trim()
    : path.join(home, 'AppData', 'Local');
  return path.join(localAppData, 'Programs', 'freecode', 'freecode.exe');
}

export function detectFreecodeDesktop({
  executablePath,
  fsImpl = fs,
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
} = {}) {
  const target = executablePath ?? defaultFreecodeDesktopExecutable({ env, home, platform });
  if (platform !== 'win32' || !target) return { installed: false, supported: false };
  try {
    return { installed: Boolean(fsImpl.statSync(target).isFile()), supported: true };
  } catch {
    return { installed: false, supported: true };
  }
}

export function isFreecodeDesktopRunning({
  execFileImpl = execFile,
  platform = process.platform,
} = {}) {
  if (platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      execFileImpl(
        'tasklist',
        ['/FI', 'IMAGENAME eq freecode.exe', '/NH'],
        { timeout: 3_000, windowsHide: true },
        (error, stdout) => {
          if (error) {
            resolve(false);
            return;
          }
          resolve(/^freecode\.exe\b/im.test(String(stdout ?? '')));
        },
      );
    } catch {
      resolve(false);
    }
  });
}

export function buildLaunchEnv(baseEnv = process.env) {
  const env = { ...baseEnv };
  // Never inherit Electron's "run as Node" switch from terminals or IDEs.
  delete env.ELECTRON_RUN_AS_NODE;
  const hasProxy = PROXY_KEYS.some(key => typeof env[key] === 'string' && env[key].trim().length > 0);
  if (hasProxy) {
    env.NODE_USE_ENV_PROXY = '1';
    if (!env.NO_PROXY && !env.no_proxy) env.NO_PROXY = DEFAULT_NO_PROXY;
  }
  return env;
}

export async function launchFreecodeDesktop({
  executablePath,
  fsImpl = fs,
  spawnImpl = spawn,
  execFileImpl = execFile,
  env = process.env,
  home = os.homedir(),
  platform = process.platform,
} = {}) {
  const target = executablePath ?? defaultFreecodeDesktopExecutable({ env, home, platform });
  if (platform !== 'win32' || !target) return { ok: false, code: 'unsupported_platform' };
  if (!detectFreecodeDesktop({ executablePath: target, fsImpl, platform }).installed) {
    return { ok: false, code: 'desktop_not_installed' };
  }
  if (await isFreecodeDesktopRunning({ execFileImpl, platform })) {
    return { ok: true, alreadyRunning: true };
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    try {
      const child = spawnImpl(target, [], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
        env: buildLaunchEnv(env),
      });
      child.once('spawn', () => {
        child.unref?.();
        finish({ ok: true, launched: true });
      });
      child.once('error', () => {
        finish({ ok: false, code: 'desktop_launch_failed' });
      });
    } catch {
      finish({ ok: false, code: 'desktop_launch_failed' });
    }
  });
}
