/**
 * Host-side relay lifecycle: current snapshot, profiles, registration, and
 * recovery when the catalog or endpoint changes. Kept free of DSH imports so
 * the state transitions can be exercised with ordinary Node tests.
 */

export function createRelayManager({
  read,
  buildProfiles,
  register,
  providerId,
  log = {},
}) {
  let lastSnapshot;
  let profiles = new Map();
  let profileSignature;
  let registration;
  let registered = false;
  let registrationError;
  let lastLoggedRegistrationError;
  let lastReadCode;
  let lastReadAt = 0;
  let disposed = false;

  function registerNow() {
    if (disposed || registered || profiles.size === 0) return;
    try {
      registration = register();
      registered = true;
      registrationError = undefined;
      lastLoggedRegistrationError = undefined;
      const ids = (lastSnapshot?.models ?? []).map(model => model.publicId ?? model.id).join(', ');
      log.info?.(`registered provider "${providerId}" at ${lastSnapshot?.origin ?? 'local relay'} (${ids})`);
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
      // The old handle is being discarded; registering the fresh handle below
      // is the authoritative outcome.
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
      log.info?.(`relay catalog updated at ${lastSnapshot?.origin} (${(lastSnapshot?.models ?? []).map(model => model.publicId ?? model.id).join(', ')})`);
    } catch (error) {
      recoverRegistration(`could not announce updated models (${error instanceof Error ? error.message : String(error)})`);
    }
  }

  function refresh() {
    if (disposed) return false;
    lastReadAt = Date.now();
    let result;
    try {
      result = read();
    } catch {
      lastReadCode = 'config_unreadable';
      return false;
    }
    if (!result?.ok) {
      lastReadCode = typeof result?.code === 'string' ? result.code : 'config_unreadable';
      return false;
    }
    lastReadCode = undefined;
    lastSnapshot = result.snapshot;
    if (result.snapshot.signature === profileSignature) {
      if (!registered) registerNow();
      return false;
    }
    profileSignature = result.snapshot.signature;
    try {
      profiles = buildProfiles(result.snapshot);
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
    snapshot: () => lastSnapshot,
    registered: () => registered,
    registrationError: () => registrationError,
    readCode: () => lastReadCode,
    lastReadAt: () => lastReadAt,
  };
}
