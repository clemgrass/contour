import { describe, expect, it, vi } from 'vitest';
import { forgetOffline, syncOffline, type OfflineDeps } from './register';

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
