// The single permitted persistence boundary. Decision 00 allows one explicitly
// remembered login record and nothing else. The record holds only the token, the
// verified server identity and the device binding. Origin, prefix and schema version
// are already bound by the storage key; client/device branding are fixed constants.
// No password, profile, selection or world state is ever written.

export interface AuthRecord {
  token: string;
  /** Server identity captured from System/Info/Public. */
  serverId: string;
  deviceId: string;
}

export interface AuthStore {
  /** Return the stored record, or null when absent, malformed or unusable. */
  get(): AuthRecord | null;
  /** Persist the record; return false when storage is unavailable (RAM-only session). */
  set(record: AuthRecord): boolean;
  remove(): void;
}

// Compare values: localStorage returns a new object on each read.
export function isCurrentAuthRecord(store: AuthStore, record: AuthRecord | null): boolean {
  const current = store.get();
  if (!current || !record) return current === record;
  return current.token === record.token && current.serverId === record.serverId && current.deviceId === record.deviceId;
}

function isAuthRecord(value: unknown): value is AuthRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<AuthRecord>;
  return (
    Object.keys(record).length === 3 &&
    typeof record.token === 'string' && record.token.length > 0 &&
    typeof record.serverId === 'string' && record.serverId.length > 0 &&
    typeof record.deviceId === 'string' && record.deviceId.length > 0
  );
}

/**
 * Installation-scoped key. The `v1` schema version, origin and API prefix are all
 * encoded here, so the record itself does not repeat them.
 */
export function authStorageKey(origin: string, apiPathPrefix: string): string {
  return `jelly-town.auth.v1:${origin}${apiPathPrefix}`;
}

export function createLocalStorageStore(key: string): AuthStore {
  return {
    get() {
      let raw: string | null;
      try {
        raw = localStorage.getItem(key);
      } catch {
        return null;
      }
      if (!raw) return null;
      let value: unknown;
      try {
        value = JSON.parse(raw);
      } catch {
        value = null;
      }
      if (isAuthRecord(value)) {
        return value;
      }
      // Reject and clear a malformed record rather than leaving stale bytes behind.
      try {
        localStorage.removeItem(key);
      } catch {
        // Best effort.
      }
      return null;
    },
    set(record) {
      try {
        localStorage.setItem(key, JSON.stringify(record));
        return true;
      } catch {
        return false;
      }
    },
    remove() {
      try {
        localStorage.removeItem(key);
      } catch {
        // Best effort: an unusable store cannot hold a record we need to revoke.
      }
    },
  };
}

/** In-memory store used when localStorage is unavailable and by unit tests. */
export function createMemoryStore(): AuthStore {
  let current: AuthRecord | null = null;
  return {
    get: () => current,
    set: (record) => {
      current = record;
      return true;
    },
    remove: () => {
      current = null;
    },
  };
}

/**
 * Read-only check for localStorage availability. It must not write a probe key, since
 * an availability probe would itself be a prohibited storage write in the P01 audit.
 */
export function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}
