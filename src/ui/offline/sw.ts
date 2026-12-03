import {
  PAGE_TIMEOUT_MS,
  respondAsset,
  respondPage,
  routeFor,
  staleCaches,
} from './respond';

// El service worker sin conexión (#53, docs/specs/2026-12-03-sin-conexion.md).
// Lo compila `scripts/offline.ts` a `/sw.js`, con la lista y el nombre del
// caché adentro. Lo registra la app solo si la persona eligió "Guardar".
//
// Sin `skipWaiting` ni `clients.claim`: el nuevo se activa cuando se cierran
// todas las pestañas de Contour, así ninguna pierde sus archivos a mitad de
// uso.

declare const __PRECACHE__: string[];
declare const __CACHE_NAME__: string;

// Los tipos mínimos del service worker: `lib.webworker` choca con DOM en
// svelte-check.
interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}
interface ServiceWorkerScope {
  readonly location: Location;
  addEventListener(
    type: 'install' | 'activate',
    listener: (event: ExtendableEvent) => void,
  ): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
}
const scope = self as unknown as ServiceWorkerScope;

// Marca, dentro de su caché, el service worker que está activo. Ninguna
// página pide esta ruta.
const ACTIVE_MARK = '/__activo';

// Todo o nada: `addAll` falla entero si falla un archivo. Si falla, queda
// solo un caché vacío con este nombre, que no se borra aquí: si el deploy
// solo cambió sw.ts, es el mismo nombre que usa el activo.
//
// Después borra los cachés de deploys que esperaban sin activarse, para que
// no se acumule uno por deploy mientras una pestaña siga abierta. El del
// activo queda: esa pestaña lo sigue usando.
async function install(): Promise<void> {
  const cache = await caches.open(__CACHE_NAME__);
  await cache.addAll(__PRECACHE__);
  const names = await caches.keys();
  const active: string[] = [];
  for (const name of names) {
    if (await caches.match(ACTIVE_MARK, { cacheName: name })) active.push(name);
  }
  const stale = staleCaches(names, __CACHE_NAME__, active);
  await Promise.all(stale.map((name) => caches.delete(name)));
}

async function activate(): Promise<void> {
  const cache = await caches.open(__CACHE_NAME__);
  await cache.put(ACTIVE_MARK, new Response(''));
  const stale = staleCaches(await caches.keys(), __CACHE_NAME__);
  await Promise.all(stale.map((name) => caches.delete(name)));
}

// Sin mirar `Vary`: el servidor puede responder `Vary: Origin`, y la página
// pide scripts y CSS con `crossorigin` (con `Origin`), mientras `addAll`
// los guardó sin él. Cada ruta guardada tiene una sola versión.
const MATCH = { ignoreVary: true } as const;

// La página guardada, sin la query (`/?fake=slow` es `/`).
async function savedPage(request: Request): Promise<Response | undefined> {
  const cache = await caches.open(__CACHE_NAME__);
  return cache.match(new URL(request.url).pathname, {
    ...MATCH,
    ignoreSearch: true,
  });
}

scope.addEventListener('install', (event) => event.waitUntil(install()));
scope.addEventListener('activate', (event) => event.waitUntil(activate()));
scope.addEventListener('fetch', (event) => {
  const { request } = event;
  const route = routeFor(request, scope.location.origin);
  if (route === 'page') {
    event.respondWith(
      respondPage(request, {
        fetch: (r) => fetch(r),
        cached: savedPage,
        timeoutMs: PAGE_TIMEOUT_MS,
      }),
    );
  } else if (route === 'asset') {
    // En todos los cachés de Contour: una pestaña con la página nueva
    // encuentra sus archivos aunque el service worker nuevo no se active.
    event.respondWith(
      respondAsset(request, {
        fetch: (r) => fetch(r),
        cached: (r) => caches.match(r, MATCH),
      }),
    );
  }
  // 'network': sin respondWith, el navegador la hace como siempre.
});
