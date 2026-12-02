import { describe, expect, it } from 'vitest';

import { createAxiosInstance } from '../../src/jellyfin/connection';
import { resolveInstallation } from '../../src/jellyfin/installation';
import { createLocalStorageStore, hasLocalStorage } from '../../src/jellyfin/storage';

describe('default HTTP client', () => {
  it('uses the fetch adapter with a finite timeout and redirect:error', () => {
    const installation = resolveInstallation('https://host/web/p01.html', 'https://host/web/p01.html');
    const instance = createAxiosInstance(installation);
    expect(instance.defaults.adapter).toBe('fetch');
    expect(typeof instance.defaults.timeout).toBe('number');
    expect(instance.defaults.timeout).toBeGreaterThan(0);
    expect(instance.defaults.fetchOptions?.redirect).toBe('error');
  });

  it('confines requests to the verified same-origin installation', async () => {
    const installation = resolveInstallation('https://host/web/p01.html', 'https://host/web/p01.html');
    const instance = createAxiosInstance(installation);
    await expect(instance.get('https://evil.example/x')).rejects.toEqual(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });

  it('confines requests to the installation path prefix', async () => {
    const installation = resolveInstallation('https://host/family/web/index.html', 'https://host/family/web/index.html');
    const instance = createAxiosInstance(installation);
    await expect(instance.get('https://host/System/Info/Public')).rejects.toEqual(
      expect.objectContaining({ code: 'unsafe' as const }),
    );
  });
});

describe('storage availability detection', () => {
  it('does not write a probe key', () => {
    const writes: string[] = [];
    const fake = {
      getItem: () => null,
      setItem: (key: string) => {
        writes.push(key);
      },
      removeItem: () => {},
    };
    const globals = globalThis as { localStorage?: unknown };
    const previous = globals.localStorage;
    globals.localStorage = fake;
    try {
      expect(hasLocalStorage()).toBe(true);
      expect(writes).toEqual([]);
    } finally {
      if (previous === undefined) {
        delete globals.localStorage;
      } else {
        globals.localStorage = previous;
      }
    }
  });

  it('rejects and clears a malformed stored record', () => {
    const values = new Map<string, string>();
    const fake = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    };
    const globals = globalThis as { localStorage?: unknown };
    const previous = globals.localStorage;
    globals.localStorage = fake;
    try {
      const store = createLocalStorageStore('auth-key');
      store.set({ token: 't', serverId: 's', deviceId: 'd' });
      // Corrupt the stored value into a non-record shape.
      values.set('auth-key', JSON.stringify({ unexpected: true }));
      expect(store.get()).toBeNull();
      expect(values.has('auth-key')).toBe(false);
    } finally {
      if (previous === undefined) {
        delete globals.localStorage;
      } else {
        globals.localStorage = previous;
      }
    }
  });
});
