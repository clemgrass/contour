// Cómo responde el service worker sin conexión (#53,
// docs/specs/2026-12-03-sin-conexion.md, "Cómo responde"). Funciones puras:
// el service worker (`sw.ts`) les pasa `fetch` y el caché.
//
// Ninguna escribe en el caché: las páginas guardadas son las de la
// instalación, así siempre calzan con los `/assets/` guardados.

export type Route = 'page' | 'asset' | 'network';

export const OFFLINE_CACHE_PREFIX = 'contour-offline-';
// Con señal débil, cuánto se espera a la red antes de usar la copia guardada
// (decidido por el usuario, 2026-12-03).
export const PAGE_TIMEOUT_MS = 3000;

export interface PageDeps {
  fetch: (request: Request) => Promise<Response>;
  cached: (request: Request) => Promise<Response | undefined>;
  timeoutMs: number;
}

// Las páginas van primero a la red; `/assets/` y `/theme.js` salen del
// caché. Todo lo demás (también `/modelo/*`, con su `no-store`) no se toca.
export function routeFor(
  request: { method: string; url: string; mode: string },
  origin: string,
): Route {
  if (request.method !== 'GET') return 'network';
  const url = new URL(request.url);
  if (url.origin !== origin) return 'network';
  if (request.mode === 'navigate') return 'page';
  // `/theme.js` bloquea el pintado: desde el caché, no suma otros 3 s a los
  // de la página con señal débil. Un cambio suyo cambia el nombre del caché
  // (scripts/offline.ts), así que llega con el service worker nuevo.
  if (url.pathname.startsWith('/assets/') || url.pathname === '/theme.js') {
    return 'asset';
  }
  return 'network';
}

export async function respondPage(
  request: Request,
  deps: PageDeps,
): Promise<Response> {
  const network = deps.fetch(request);
  // Que un rechazo de la red no quede sin atrapar mientras se espera.
  network.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), deps.timeoutMs);
  });
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== 'timeout') return first;
  } catch {
    // Sin red: la copia guardada, o un error de red.
    return (await deps.cached(request)) ?? Response.error();
  } finally {
    clearTimeout(timer);
  }
  // La red no respondió a tiempo: la copia guardada, o seguir esperando.
  const saved = await deps.cached(request);
  if (saved) return saved;
  try {
    return await network;
  } catch {
    return Response.error();
  }
}

export async function respondAsset(
  request: Request,
  deps: Omit<PageDeps, 'timeoutMs'>,
): Promise<Response> {
  return (await deps.cached(request)) ?? deps.fetch(request);
}

// Los cachés de versiones anteriores de Contour, salvo los de `keep` (el del
// service worker activo, mientras una pestaña lo use). Otros nombres no se
// tocan.
export function staleCaches(
  names: string[],
  current: string,
  keep: string[] = [],
): string[] {
  return names.filter(
    (name) =>
      name.startsWith(OFFLINE_CACHE_PREFIX) &&
      name !== current &&
      !keep.includes(name),
  );
}
