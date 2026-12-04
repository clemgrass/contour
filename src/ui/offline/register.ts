import { trustedWorkerUrl } from '../../image';
import { OFFLINE_CACHE_PREFIX } from './respond';

// Registrar el service worker sin conexión solo si la persona eligió
// "Guardar", y borrarlo con cualquier otra respuesta (#53,
// docs/specs/2026-12-03-sin-conexion.md; ADR 0023).

export const SERVICE_WORKER_URL = '/sw.js';

export interface OfflineDeps {
  register: (url: string) => Promise<unknown>;
  registrations: () => Promise<{ unregister: () => Promise<boolean> }[]>;
  cacheKeys: () => Promise<string[]>;
  deleteCache: (name: string) => Promise<boolean>;
}

// Las del navegador. `null` en `vite dev` (no hay sw.js) o sin service
// workers: entonces no se hace nada. `env` existe para probarla.
export function browserDeps(
  env: { dev: boolean; global: typeof globalThis } = {
    dev: import.meta.env.DEV,
    global: globalThis,
  },
): OfflineDeps | null {
  if (env.dev) return null;
  let container: ServiceWorkerContainer | undefined;
  let store: CacheStorage | undefined;
  try {
    container = env.global.navigator?.serviceWorker;
    store = env.global.caches;
  } catch {
    // Algunos modos privados lanzan al leerlos (menor del #53, #76).
    return null;
  }
  if (!container || store === undefined) return null;
  return {
    // `register` es un punto de control de Trusted Types.
    register: (url) => container.register(trustedWorkerUrl(url)),
    registrations: () => container.getRegistrations().then((list) => [...list]),
    cacheKeys: () => store.keys(),
    deleteCache: (name) => store.delete(name),
  };
}

// Quita todos los registros y borra los cachés de Contour. La usa también el
// botón "Borrar" de la página de privacidad (#30, #80).
export async function forgetOffline(
  deps: OfflineDeps | null = browserDeps(),
): Promise<void> {
  if (!deps) return;
  const registrations = await deps.registrations();
  await Promise.all(
    registrations.map((registration) => registration.unregister()),
  );
  const names = await deps.cacheKeys();
  await Promise.all(
    names
      .filter((name) => name.startsWith(OFFLINE_CACHE_PREFIX))
      .map((name) => deps.deleteCache(name)),
  );
}

// Hay una copia sin conexión: un registro o un caché de Contour. Para
// "Guardado en este navegador" (#76).
export async function hasOffline(
  deps: OfflineDeps | null = browserDeps(),
): Promise<boolean> {
  if (!deps) return false;
  const [registrations, names] = await Promise.all([
    deps.registrations(),
    deps.cacheKeys(),
  ]);
  return (
    registrations.length > 0 ||
    names.some((name) => name.startsWith(OFFLINE_CACHE_PREFIX))
  );
}

// `true` es "Guardar"; `false` y `null` (sin respuesta) borran. Nunca lanza:
// si el navegador no deja (ventana privada), la app sigue en línea.
export async function syncOffline(
  keep: boolean | null,
  deps: OfflineDeps | null = browserDeps(),
): Promise<void> {
  if (!deps) return;
  try {
    if (keep === true) await deps.register(SERVICE_WORKER_URL);
    else await forgetOffline(deps);
  } catch (error) {
    console.warn('Sin conexión no disponible:', error);
  }
}
