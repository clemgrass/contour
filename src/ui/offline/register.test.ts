import { describe, expect, it, vi } from 'vitest';
import {
  browserDeps,
  forgetOffline,
  hasOffline,
  syncOffline,
  type OfflineDeps,
} from './register';

// Registrar el service worker solo con "Guardar" y borrarlo sin él (#53,
// docs/specs/2026-12-03-sin-conexion.md, "Cuándo se registra y cuándo se
// borra").

function fakeDeps(caches = ['contour-offline-a', 'contour-offline-b', 'otro']) {
  const unregister = vi.fn(() => Promise.resolve(true));
  const deps = {
    register: vi.fn<OfflineDeps['register']>(() => Promise.resolve({})),
    registrations: vi.fn(() => Promise.resolve([{ unregister }])),
    cacheKeys: vi.fn(() => Promise.resolve(caches)),
    deleteCache: vi.fn<OfflineDeps['deleteCache']>(() => Promise.resolve(true)),
  } satisfies OfflineDeps;
  return { deps, unregister };
}

describe('syncOffline', () => {
  it('registers /sw.js once with Guardar and deletes nothing', async () => {
    const { deps, unregister } = fakeDeps();
    await syncOffline(true, deps);
    expect(deps.register).toHaveBeenCalledTimes(1);
    expect(deps.register).toHaveBeenCalledWith('/sw.js');
    expect(unregister).not.toHaveBeenCalled();
    expect(deps.deleteCache).not.toHaveBeenCalled();
  });

  it.each([false, null])('forgets everything with %s', async (keep) => {
    const { deps, unregister } = fakeDeps();
    await syncOffline(keep, deps);
    expect(deps.register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(deps.deleteCache.mock.calls.map(([name]) => name)).toEqual([
      'contour-offline-a',
      'contour-offline-b',
    ]);
  });

  // Ventana privada o almacenamiento bloqueado: la app sigue en línea.
  it('never throws when the browser refuses', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { deps } = fakeDeps();
    deps.register.mockRejectedValueOnce(
      new DOMException('No', 'SecurityError'),
    );
    await expect(syncOffline(true, deps)).resolves.toBeUndefined();
    deps.cacheKeys.mockRejectedValueOnce(
      new DOMException('No', 'SecurityError'),
    );
    await expect(syncOffline(false, deps)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe('forgetOffline', () => {
  it('unregisters and deletes only the Contour caches', async () => {
    const { deps, unregister } = fakeDeps();
    await forgetOffline(deps);
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(deps.deleteCache).toHaveBeenCalledTimes(2);
    expect(deps.deleteCache).not.toHaveBeenCalledWith('otro');
  });
});

// Algunos modos privados lanzan al leer `navigator.serviceWorker` o
// `caches`: se trata como "sin service worker" y nunca escapa (#76, menor
// del #53).
describe('browserDeps', () => {
  const throwing = (key: string) => {
    const global = {
      navigator: { serviceWorker: {} },
      caches: {},
    } as Record<string, unknown>;
    Object.defineProperty(global, key, {
      get() {
        throw new DOMException('Bloqueado', 'SecurityError');
      },
    });
    return global as typeof globalThis;
  };

  it.each(['navigator', 'caches'])('is null when %s throws', (key) => {
    expect(browserDeps({ dev: false, global: throwing(key) })).toBeNull();
  });

  it('is null in vite dev', () => {
    const global = { navigator: { serviceWorker: {} }, caches: {} };
    expect(
      browserDeps({
        dev: true,
        global: global as unknown as typeof globalThis,
      }),
    ).toBeNull();
  });

  it('gives the browser functions with a service worker and caches', () => {
    const global = { navigator: { serviceWorker: {} }, caches: {} };
    expect(
      browserDeps({
        dev: false,
        global: global as unknown as typeof globalThis,
      }),
    ).not.toBeNull();
  });
});

// Para "Guardado en este navegador" (#76).
describe('hasOffline', () => {
  it('is true with a registration or a Contour cache', async () => {
    expect(await hasOffline(fakeDeps(['otro']).deps)).toBe(true);
    const { deps } = fakeDeps(['contour-offline-a']);
    deps.registrations.mockResolvedValue([]);
    expect(await hasOffline(deps)).toBe(true);
  });

  it('is false with neither, or without a service worker', async () => {
    const { deps } = fakeDeps(['otro']);
    deps.registrations.mockResolvedValue([]);
    expect(await hasOffline(deps)).toBe(false);
    expect(await hasOffline(null)).toBe(false);
  });
});
