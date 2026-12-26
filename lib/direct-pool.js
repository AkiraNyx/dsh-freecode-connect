/**
 * Multi-account coordinator for browser direct mode.
 *
 * Each account owns a separate credential record, DPoP key, token refresh
 * state, tool-signature alias table, catalog and quota snapshot. The original
 * single-account record stays the primary `freecode` route for backwards
 * compatibility; additional accounts receive stable `freecode-<id>` routes.
 */

import { randomBytes } from 'node:crypto';
import {
  createDirectController,
  DIRECT_ACCOUNT_RECORD_PREFIX,
  DIRECT_RECORD_ID,
  DirectAuthError,
  TOOL_ALIAS_RECORD_ID,
  TOOL_ALIAS_RECORD_PREFIX,
} from './direct-auth.js';

export const PRIMARY_ACCOUNT_ID = 'default';
export const PRIMARY_PROVIDER_ID = 'freecode';

export function directAccountDisplayName(account) {
  const info = account.controller.getAuth()?.account;
  const name = typeof info?.name === 'string' && info.name.trim() ? info.name.trim() : '';
  const emailName = typeof info?.email === 'string' && info.email.includes('@') ? info.email.split('@')[0] : '';
  const label = name || emailName || (account.isPrimary ? 'FreeCode' : `Account ${account.id.slice(0, 4)}`);
  return account.isPrimary ? `FreeCode · ${label}` : `FreeCode · ${label} (${account.id.slice(0, 4)})`;
}

function accountRecordIds(id) {
  if (id === PRIMARY_ACCOUNT_ID) {
    return {
      recordId: DIRECT_RECORD_ID,
      toolAliasRecordId: TOOL_ALIAS_RECORD_ID,
      providerId: PRIMARY_PROVIDER_ID,
    };
  }
  return {
    recordId: `${DIRECT_ACCOUNT_RECORD_PREFIX}${id}`,
    toolAliasRecordId: `${TOOL_ALIAS_RECORD_PREFIX}${id}`,
    providerId: `freecode-${id}`,
  };
}

export function createDirectPool({
  credentials,
  onChange = () => {},
  log = {},
  fetchImpl,
  now,
  detectIdentityImpl,
} = {}) {
  if (!credentials || typeof credentials.readRecord !== 'function') {
    throw new TypeError('direct account pool needs the DSH credentials service');
  }
  const accounts = new Map();
  let pendingNewId;
  let disposed = false;

  function notify() {
    if (!disposed) onChange();
  }

  function createAccount(id, isPrimary = false) {
    const ids = accountRecordIds(id);
    const controller = createDirectController({
      credentials,
      ...(fetchImpl ? { fetchImpl } : {}),
      ...(now ? { now } : {}),
      ...(detectIdentityImpl ? { detectIdentityImpl } : {}),
      log,
      recordId: ids.recordId,
      toolAliasRecordId: ids.toolAliasRecordId,
      onChange: notify,
    });
    const account = { id, isPrimary, ...ids, controller };
    accounts.set(id, account);
    return account;
  }

  function newAccountId() {
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const id = randomBytes(4).toString('hex');
      if (!accounts.has(id)) return id;
    }
    throw new DirectAuthError('account_id_exhausted', 'Could not allocate a direct account id');
  }

  const readyPromise = (async () => {
    createAccount(PRIMARY_ACCOUNT_ID, true);
    await accounts.get(PRIMARY_ACCOUNT_ID).controller.ready();
    let entries = [];
    try {
      if (typeof credentials.listRecords === 'function') entries = await credentials.listRecords();
    } catch (error) {
      log.warn?.(`could not enumerate direct accounts: ${typeof error?.code === 'string' ? error.code : 'list_failed'}`);
    }
    for (const entry of entries ?? []) {
      const key = typeof entry?.key === 'string' ? entry.key : '';
      if (!key.startsWith(DIRECT_ACCOUNT_RECORD_PREFIX)) continue;
      const id = key.slice(DIRECT_ACCOUNT_RECORD_PREFIX.length);
      if (!/^[a-f0-9]{8}$/.test(id) || accounts.has(id)) continue;
      createAccount(id, false);
    }
    await Promise.all([...accounts.values()].map(account => account.controller.ready()));
  })();

  async function startLogin(accountId) {
    await readyPromise;
    let account;
    if (accountId) {
      account = accounts.get(accountId);
      if (!account) throw new DirectAuthError('account_not_found', 'Direct account was not found');
    } else {
      const primary = accounts.get(PRIMARY_ACCOUNT_ID);
      if (!primary.controller.signedIn()) {
        account = primary;
      } else if (pendingNewId && accounts.has(pendingNewId)) {
        account = accounts.get(pendingNewId);
      } else {
        const id = newAccountId();
        account = createAccount(id, false);
        pendingNewId = id;
      }
    }
    try {
      const result = await account.controller.startLogin();
      return { ...result, accountId: account.id, providerId: account.providerId };
    } catch (error) {
      if (!account.isPrimary && !account.controller.signedIn() && pendingNewId === account.id) {
        accounts.delete(account.id);
        pendingNewId = undefined;
      }
      throw error;
    }
  }

  async function pollLogin(accountId) {
    await readyPromise;
    const account = accounts.get(accountId);
    if (!account) return { status: 'idle', accountId };
    const result = await account.controller.pollLogin();
    if (result.status === 'signed_in') {
      if (pendingNewId === account.id) pendingNewId = undefined;
      notify();
    } else if (result.status === 'failed' || result.status === 'expired') {
      if (!account.isPrimary && !account.controller.signedIn()) {
        accounts.delete(account.id);
        if (pendingNewId === account.id) pendingNewId = undefined;
      }
      notify();
    }
    return { ...result, accountId: account.id, providerId: account.providerId };
  }

  async function cancelLogin(accountId) {
    await readyPromise;
    const account = accounts.get(accountId);
    if (!account) return;
    account.controller.cancelLogin();
    if (!account.isPrimary && !account.controller.signedIn()) {
      accounts.delete(account.id);
      if (pendingNewId === account.id) pendingNewId = undefined;
      notify();
    }
  }

  async function logout(accountId) {
    await readyPromise;
    const account = accounts.get(accountId);
    if (!account) throw new DirectAuthError('account_not_found', 'Direct account was not found');
    await account.controller.logout();
    if (!account.isPrimary) accounts.delete(account.id);
    notify();
  }

  function activeAccounts() {
    return [...accounts.values()].filter(account => account.controller.active());
  }

  function accountForProvider(providerId) {
    return [...accounts.values()].find(account => account.providerId === providerId);
  }

  function accountById(accountId) {
    return accounts.get(accountId);
  }

  function fetchForProvider(providerId) {
    const account = accountForProvider(providerId);
    return account?.controller.active() ? account.controller.authenticatedFetch : undefined;
  }

  async function status({ refresh = false, force = false } = {}) {
    await readyPromise;
    const rows = await Promise.all([...accounts.values()].map(async account => ({
      account,
      state: await account.controller.status({ refresh, force }),
    })));
    const visible = rows.filter(({ state }) => state.signedIn || state.pending);
    return {
      accounts: visible.map(({ account, state }) => ({
        ...state,
        accountId: account.id,
        providerId: account.providerId,
        primary: account.isPrimary,
        displayName: directAccountDisplayName(account),
      })),
    };
  }

  async function refreshRemote() {
    await readyPromise;
    await Promise.all(activeAccounts().map(account => account.controller.refreshRemote().catch(() => {})));
  }

  return {
    ready: () => readyPromise,
    startLogin,
    pollLogin,
    cancelLogin,
    logout,
    status,
    refreshRemote,
    activeAccounts,
    accountForProvider,
    accountById,
    fetchForProvider,
    dispose() {
      disposed = true;
      for (const account of accounts.values()) account.controller.dispose();
    },
  };
}
