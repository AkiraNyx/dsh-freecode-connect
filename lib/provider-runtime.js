/**
 * Active provider lifecycle for the FreeCode transports.
 *
 * Direct mode wins while a browser login is active. When the local desktop
 * relay is also reachable and authenticated, relay-only models (such as
 * `muse-ember`) are supplemented into a `hybrid` catalog so each model routes
 * to the transport that authorizes it. Otherwise the local desktop relay is
 * used, including its last-good snapshot during transient config read failures.
 * Only one `freecode` adapter is ever registered; mode or catalog changes are
 * announced through the existing registration handle.
 */

/** Return relay models whose wire id and public id are absent from directModels. */
export function relaySupplementModels(directModels, relaySnapshot) {
  const relayModels = relaySnapshot?.models;
  if (!Array.isArray(relayModels) || relayModels.length === 0) return [];
  const existingIds = new Set();
  for (const model of directModels ?? []) {
    if (model?.id) existingIds.add(model.id);
    if (model?.publicId) existingIds.add(model.publicId);
  }
  const seen = new Set();
  const extras = [];
  for (const model of relayModels) {
    if (!model || typeof model !== 'object') continue;
    const wireId = model.id;
    const publicId = model.publicId ?? model.id;
    if (!publicId && !wireId) continue;
    if ((wireId && existingIds.has(wireId)) || (publicId && existingIds.has(publicId))) continue;
    const key = publicId || wireId;
    if (seen.has(key)) continue;
    seen.add(key);
    extras.push(model);
  }
  return extras;
}

export function createProviderRuntime({
  readRelay,
  buildRelayProfiles,
  buildDirectProfiles,
  buildHybridProfiles,
  direct,
  register,
  providerId,
  log = {},
}) {
  let relaySnapshot;
  let relayReadCode;
  let relayConnected = false;
  let activeModels = [];
  let lastReadAt = 0;
  let profiles = new Map();
  let profileSignature;
  let activeMode;
  let registration;
  let registered = false;
  let registrationError;
  let lastLoggedRegistrationError;
  let disposed = false;

  function modelIds(models) {
    return (models ?? []).map(model => model.publicId ?? model.id).join(', ');
  }

  function registerNow() {
    if (disposed || registered || profiles.size === 0) return;
    try {
      registration = register();
      registered = true;
      registrationError = undefined;
      lastLoggedRegistrationError = undefined;
      log.info?.(`registered provider "${providerId}" in ${activeMode} mode (${modelIds(activeModels)})`);
    } catch (error) {
      registrationError = typeof error?.code === 'string' ? error.code : error instanceof Error ? error.message : String(error);
      if (registrationError !== lastLoggedRegistrationError) {
        lastLoggedRegistrationError = registrationError;
        log.error?.(`could not register provider "${providerId}": ${registrationError}`);
      }
    }
  }

  function recoverRegistration(reason) {
    log.warn?.(`${reason}; re-registering provider "${providerId}"`);
    try {
      const disposal = registration?.();
      if (disposal && typeof disposal.catch === 'function') disposal.catch(() => {});
    } catch {
      // Discarding the old handle is safe; the new registration is authoritative.
    }
    registration = undefined;
    registered = false;
    registrationError = undefined;
    registerNow();
  }

  function announceCatalog() {
    if (typeof registration?.replace !== 'function') {
      recoverRegistration('registration handle cannot announce updated models');
      return;
    }
    try {
      registration.replace([providerId]);
      log.info?.(`${activeMode} catalog updated (${modelIds(activeModels)})`);
    } catch (error) {
      recoverRegistration(`could not announce updated models (${error instanceof Error ? error.message : String(error)})`);
    }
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

    let next;
    if (direct?.active()) {
      const directModels = direct.currentCatalog?.()?.models ?? [];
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
        next = {
          mode: 'hybrid',
          signature: `hybrid:${direct.signature()}+${extraSig}`,
          profiles: buildHybridProfiles(liveRelay, extras),
          models: [...directModels, ...extras],
        };
      } else {
        next = {
          mode: 'direct',
          signature: `direct:${direct.signature()}`,
          profiles: buildDirectProfiles(),
          models: directModels,
        };
      }
    } else if (relaySnapshot) {
      next = {
        mode: 'relay',
        signature: `relay:${relaySnapshot.signature}`,
        profiles: buildRelayProfiles(relaySnapshot),
        models: relaySnapshot.models ?? [],
      };
    }
    if (!next) return false;
    if (next.signature === profileSignature) {
      if (!registered) registerNow();
      return false;
    }
    try {
      profiles = next.profiles;
      activeMode = next.mode;
      profileSignature = next.signature;
      activeModels = next.models;
    } catch (error) {
      registrationError = error instanceof Error ? error.message : String(error);
      log.error?.(`could not build provider profile: ${registrationError}`);
      return false;
    }
    if (registered) announceCatalog();
    else registerNow();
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
    },
    profiles: () => profiles,
    activeMode: () => activeMode,
    activeModels: () => activeModels,
    relayConnected: () => relayConnected,
    relaySnapshot: () => relaySnapshot,
    relayReadCode: () => relayReadCode,
    registered: () => registered,
    registrationError: () => registrationError,
    lastReadAt: () => lastReadAt,
  };
}
