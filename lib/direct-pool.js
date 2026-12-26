/**
 * Multi-account coordinator for browser direct mode.
 *
 * Each account owns a separate credential record, DPoP key, token refresh
 * state, tool-signature alias table, catalog and quota snapshot. Only the
 * account selected in the panel supplies credentials and models to the one
 * public `freecode` route; the other accounts stay logged in and selectable.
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
export const SELECTED_ACCOUNT_RECORD_ID = 'dsh-freecode-connect/direct-selected-account';
const LEGACY_ACCOUNT_PREFIX = 'dsh-freecode-connect/direct-account/';
const LEGACY_ALIAS_PREFIX = 'dsh-freecode-connect/direct-tool-aliases/';

/**
 * DSH record addresses are `<scope>/<id>` with exactly one slash. Version
 * 3.0.0 accidentally wrote additional accounts under a second slash, which
 * makes `listRecords()` reject the store. Move those records to valid ids
 * without reading or logging their secrets. Other plugins' invalid keys are
 * never touched.
 */
async function listCredentialEntries(credentials, log) {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    try {
      return await credentials.listRecords();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const invalid = /^credential key "([^"]+)" must be "<scope>\/<id>"$/.exec(message)?.[1];
      if (!invalid) throw error;
      let target;
      let id;
      if (invalid.startsWith(LEGACY_ACCOUNT_PREFIX)) {
        id = invalid.slice(LEGACY_ACCOUNT_PREFIX.length);
        if (/^[a-f0-9]{8}$/.test(id)) target = `${DIRECT_ACCOUNT_RECORD_PREFIX}${id}`;
      } else if (invalid.startsWith(LEGACY_ALIAS_PREFIX)) {
        id = invalid.slice(LEGACY_ALIAS_PREFIX.length);
        if (/^[a-f0-9]{8}$/.test(id)) target = `${TOOL_ALIAS_RECORD_PREFIX}${id}`;
      }
      if (!target) throw error;
      const legacy = await credentials.readRecord(invalid);
      if (legacy !== undefined) {
        const existing = await credentials.readRecord(target);
        if (existing === undefined) await credentials.modifyRecord(target, async () => legacy);
      }
      if (typeof credentials.deleteRecord === 'function') await credentials.deleteRecord(invalid);
      else await credentials.modifyRecord(invalid, async () => undefined);
      log.info?.(`migrated legacy direct account record ${id}`);
    }
  }
  throw new DirectAuthError('credential_migration_limit', 'Too many invalid direct account records');
}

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
  let selectedPreference;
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
      if (typeof credentials.listRecords === 'function') entries = await listCredentialEntries(credentials, log);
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
    try {
      const record = await credentials.readRecord(SELECTED_ACCOUNT_RECORD_ID);
      const id = record?.payload?.accountId;
      if (typeof id === 'string' && accounts.has(id)) selectedPreference = id;
    } catch {
      // Selection is a convenience; a missing or unreadable preference falls back to the first active account.
    }
  })();

  async function persistSelection(accountId) {
    if (typeof credentials.modifyRecord !== 'function') return;
    if (accountId) {
      await credentials.modifyRecord(SELECTED_ACCOUNT_RECORD_ID, async () => ({ kind: 'grant', payload: { accountId } }));
    } else if (typeof credentials.deleteRecord === 'function') {
      await credentials.deleteRecord(SELECTED_ACCOUNT_RECORD_ID);
    } else {
      await credentials.modifyRecord(SELECTED_ACCOUNT_RECORD_ID, async () => undefined);
    }
  }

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
    const wasSelected = selectedAccount()?.id === account.id;
    await account.controller.logout();
    if (!account.isPrimary) accounts.delete(account.id);
    if (wasSelected) {
      selectedPreference = selectedAccount()?.id;
      await persistSelection(selectedPreference).catch(() => {});
    }
    notify();
  }

  function activeAccounts() {
    return [...accounts.values()].filter(account => account.controller.active());
  }

  function selectedAccount() {
    const active = activeAccounts();
    if (active.length === 0) return undefined;
    return active.find(account => account.id === selectedPreference) ?? active[0];
  }

  async function selectAccount(accountId) {
    await readyPromise;
    const account = accounts.get(accountId);
    if (!account || !account.controller.active()) {
      throw new DirectAuthError('account_not_active', 'Direct account is not active');
    }
    selectedPreference = accountId;
    await persistSelection(accountId);
    notify();
    return { selectedAccountId: accountId };
  }

  function accountForProvider(providerId) {
    return [...accounts.values()].find(account => account.providerId === providerId);
  }

  function accountById(accountId) {
    return accounts.get(accountId);
  }

  function fetchForProvider(providerId) {
    // All accounts share the single registered `freecode` provider. The
    // selected account's own fetch implementation supplies its DPoP key,
    // rotating tokens and tool-signature alias table.
    const account = providerId === PRIMARY_PROVIDER_ID ? selectedAccount() : accountForProvider(providerId);
    return account?.controller.active() ? account.controller.authenticatedFetch : undefined;
  }

  async function status({ refresh = false, force = false } = {}) {
    await readyPromise;
    const selectedId = selectedAccount()?.id;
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
        selected: account.id === selectedId,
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
    selectedAccount,
    selectAccount,
    accountForProvider,
    accountById,
    fetchForProvider,
    dispose() {
      disposed = true;
      for (const account of accounts.values()) account.controller.dispose();
    },
  };
}
