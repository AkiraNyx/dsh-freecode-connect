/**
 * Provider lifecycle for a single FreeCode route backed by multiple accounts.
 *
 * Every model is advertised once under `freecode`. The account selected in
 * the plugin panel supplies the catalog and credentials behind that route;
 * switching accounts replaces the same route's profile instead of creating
 * duplicate providers. When the local desktop relay is also reachable and
 * authenticated, relay-only models (such as `muse-ember`) are supplemented
 * into a `hybrid` profile so each model routes to the transport that
 * authorizes it. When no direct account is active, the desktop relay can take
 * over the same route.
 */

import { relaySupplementModels } from './provider-runtime.js';

export function createMultiProviderRuntime({
  readRelay,
  buildRelayProfiles,
  buildDirectProfiles,
  buildHybridProfiles,
  directPool,
  register,
  log = {},
}) {
  let relaySnapshot;
  let relayReadCode;
  let relayConnected = false;
  let lastReadAt = 0;
  let profiles = new Map();
  let modes = new Map();
  let activeModels = new Map();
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

    const selected = directPool.selectedAccount?.() ?? directPool.activeAccounts()[0];
    const parts = [];
    let plan;
    if (selected) {
      const directModels = selected.controller?.currentCatalog?.()?.models ?? [];
      const liveRelay = !relayReadCode && relayConnected ? relaySnapshot : undefined;
      const extras = typeof buildHybridProfiles === 'function'
        ? relaySupplementModels(directModels, liveRelay)
        : [];
      if (extras.length > 0 && liveRelay) {
        // Exclude apiKey so key-only rotations reuse the registered profile
        // while the API wrapper resolves the live relay key per request.
        const extraSig = JSON.stringify({
          apiRoot: liveRelay.apiRoot ?? liveRelay.origin,
          models: extras.map(m => [m.id, m.publicId, m.name, m.contextWindow, m.maxTokens, m.input]),
        });
        parts.push(['freecode', 'hybrid', selected.id, selected.controller.signature(), extraSig]);
        plan = { kind: 'hybrid', selected, liveRelay, extras, directModels };
      } else {
        parts.push(['freecode', 'direct', selected.id, selected.controller.signature()]);
        plan = { kind: 'direct', selected, directModels };
      }
    } else if (relaySnapshot) {
      parts.push(['freecode', 'relay', relaySnapshot.signature]);
      plan = { kind: 'relay', relaySnapshot };
    }
    const nextSignature = JSON.stringify(parts);
    if (nextSignature === signature) {
      if (!registration) registerNow([...profiles.keys()]);
      return false;
    }

    const nextProfiles = new Map();
    const nextModes = new Map();
    const nextModels = new Map();
    try {
      // Profile builders return a Map of route -> resolved PiAiAdapter
      // profile. Flatten those entries into the one map the adapter reads;
      // nesting the Map would leave the adapter without provider metadata
      // or models and register an empty-looking route.
      if (plan?.kind === 'hybrid') {
        for (const [route, profile] of buildHybridProfiles(plan.selected, plan.liveRelay, plan.extras)) {
          nextProfiles.set(route, profile);
          nextModes.set(route, 'hybrid');
          nextModels.set(route, [...plan.directModels, ...plan.extras]);
        }
      } else if (plan?.kind === 'direct') {
        for (const [route, profile] of buildDirectProfiles(plan.selected)) {
          nextProfiles.set(route, profile);
          nextModes.set(route, 'direct');
          nextModels.set(route, plan.directModels);
        }
      }
      if (!nextProfiles.has('freecode') && relaySnapshot) {
        for (const [route, profile] of buildRelayProfiles(relaySnapshot)) {
          nextProfiles.set(route, profile);
          nextModes.set(route, 'relay');
          nextModels.set(route, relaySnapshot.models ?? []);
        }
      }
    } catch (error) {
      registrationError = error instanceof Error ? error.message : String(error);
      log.error?.(`could not build provider profiles: ${registrationError}`);
      return false;
    }
    signature = nextSignature;
    profiles = nextProfiles;
    modes = nextModes;
    activeModels = nextModels;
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

  function setRelayConnected(connected) {
    if (disposed) return false;
    const next = Boolean(connected);
    if (next === relayConnected) return false;
    relayConnected = next;
    return refresh();
  }

  return {
    refresh,
    setRelayConnected,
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
    modelsFor: provider => activeModels.get(provider) ?? [],
    relayConnected: () => relayConnected,
    registered: () => Boolean(registration) && profiles.size > 0,
    registrationError: () => registrationError,
    relaySnapshot: () => relaySnapshot,
    relayReadCode: () => relayReadCode,
    lastReadAt: () => lastReadAt,
  };
}
