/**
 * Provider lifecycle for multiple browser accounts plus the desktop relay.
 *
 * Direct accounts are independent routes. The primary direct account owns the
 * historical `freecode` route; when it is inactive the relay can use that
 * route as fallback. Additional accounts always use `freecode-<id>`.
 */

export function createMultiProviderRuntime({
  readRelay,
  buildRelayProfiles,
  buildDirectProfiles,
  directPool,
  register,
  log = {},
}) {
  let relaySnapshot;
  let relayReadCode;
  let lastReadAt = 0;
  let profiles = new Map();
  let modes = new Map();
  let signature;
  let registration;
  let registrationError;
  let lastLoggedRegistrationError;
  let disposed = false;

  function describeRoutes() {
    return [...modes.entries()].map(([route, mode]) => `${route}:${mode}`).join(', ');
  }

  function registerNow(routes) {
    if (disposed || registration || routes.length === 0) return;
    try {
      registration = register(routes);
      registrationError = undefined;
      lastLoggedRegistrationError = undefined;
      log.info?.(`registered provider routes (${describeRoutes()})`);
    } catch (error) {
      registrationError = typeof error?.code === 'string' ? error.code : error instanceof Error ? error.message : String(error);
      if (registrationError !== lastLoggedRegistrationError) {
        lastLoggedRegistrationError = registrationError;
        log.error?.(`could not register provider routes: ${registrationError}`);
      }
    }
  }

  function recover(reason, routes) {
    log.warn?.(`${reason}; re-registering provider routes`);
    try {
      const disposal = registration?.();
      if (disposal && typeof disposal.catch === 'function') disposal.catch(() => {});
    } catch {
      // The fresh handle below is authoritative.
    }
    registration = undefined;
    registrationError = undefined;
    registerNow(routes);
  }

  function refresh() {
    if (disposed) return false;
    lastReadAt = Date.now();
    try {
      const result = readRelay();
      if (result?.ok && result.snapshot) {
        relayReadCode = undefined;
        relaySnapshot = result.snapshot;
      } else {
        relayReadCode = typeof result?.code === 'string' ? result.code : 'config_unreadable';
      }
    } catch {
      relayReadCode = 'config_unreadable';
    }

    const directAccounts = directPool.activeAccounts();
    const nextProfiles = new Map();
    const nextModes = new Map();
    const parts = [];
    try {
      for (const account of directAccounts) {
        nextProfiles.set(account.providerId, buildDirectProfiles(account));
        nextModes.set(account.providerId, 'direct');
        parts.push([account.providerId, 'direct', account.controller.signature()]);
      }
      if (!nextProfiles.has('freecode') && relaySnapshot) {
        nextProfiles.set('freecode', buildRelayProfiles(relaySnapshot));
        nextModes.set('freecode', 'relay');
        parts.push(['freecode', 'relay', relaySnapshot.signature]);
      }
    } catch (error) {
      registrationError = error instanceof Error ? error.message : String(error);
      log.error?.(`could not build provider profiles: ${registrationError}`);
      return false;
    }
    const nextSignature = JSON.stringify(parts);
    if (nextSignature === signature) {
      if (!registration) registerNow([...nextProfiles.keys()]);
      return false;
    }
    signature = nextSignature;
    profiles = nextProfiles;
    modes = nextModes;
    const routes = [...nextProfiles.keys()];
    if (!registration) {
      registerNow(routes);
    } else {
      try {
        registration.replace(routes);
        registrationError = undefined;
        log.info?.(`provider routes updated (${describeRoutes()})`);
      } catch (error) {
        recover(`could not announce provider routes (${error instanceof Error ? error.message : String(error)})`, routes);
      }
    }
    return true;
  }

  return {
    refresh,
    dispose() {
      disposed = true;
      try {
        const disposal = registration?.();
        if (disposal && typeof disposal.catch === 'function') disposal.catch(() => {});
      } catch {}
      registration = undefined;
    },
    profiles: () => profiles,
    routes: () => [...profiles.keys()],
    modeFor: provider => modes.get(provider),
    registered: () => Boolean(registration) && profiles.size > 0,
    registrationError: () => registrationError,
    relaySnapshot: () => relaySnapshot,
    relayReadCode: () => relayReadCode,
    lastReadAt: () => lastReadAt,
  };
}
