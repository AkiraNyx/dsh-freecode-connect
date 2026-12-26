/**
 * Active provider lifecycle for the two FreeCode transports.
 *
 * Direct mode wins while a browser login is active. Otherwise the local
 * desktop relay is used, including its last-good snapshot during transient
 * config read failures. Only one `freecode` adapter is ever registered; mode
 * or catalog changes are announced through the existing registration handle.
 */

export function createProviderRuntime({
  readRelay,
  buildRelayProfiles,
  buildDirectProfiles,
  direct,
  register,
  providerId,
  log = {},
}) {
  let relaySnapshot;
  let relayReadCode;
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
      const models = activeMode === 'direct' ? direct.currentCatalog().models : relaySnapshot?.models;
      log.info?.(`registered provider "${providerId}" in ${activeMode} mode (${modelIds(models)})`);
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
      const models = activeMode === 'direct' ? direct.currentCatalog().models : relaySnapshot?.models;
      log.info?.(`${activeMode} catalog updated (${modelIds(models)})`);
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
      next = {
        mode: 'direct',
        signature: `direct:${direct.signature()}`,
        profiles: buildDirectProfiles(),
      };
    } else if (relaySnapshot) {
      next = {
        mode: 'relay',
        signature: `relay:${relaySnapshot.signature}`,
        profiles: buildRelayProfiles(relaySnapshot),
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
    } catch (error) {
      registrationError = error instanceof Error ? error.message : String(error);
      log.error?.(`could not build provider profile: ${registrationError}`);
      return false;
    }
    if (registered) announceCatalog();
    else registerNow();
    return true;
  }

  return {
    refresh,
    dispose() {
      disposed = true;
    },
    profiles: () => profiles,
    activeMode: () => activeMode,
    relaySnapshot: () => relaySnapshot,
    relayReadCode: () => relayReadCode,
    registered: () => registered,
    registrationError: () => registrationError,
    lastReadAt: () => lastReadAt,
  };
}
