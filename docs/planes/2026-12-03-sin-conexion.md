# Usar Contour sin conexión: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quien eligió "Guardar" abre Contour sin internet y quita el fondo de una foto (#53).

**Architecture:** un service worker propio en `src/ui/offline/`. El build (`scripts/prerender.ts`) lo compila a `dist/sw.js` después de escribir el HTML, con la lista de archivos y el nombre del caché inyectados. La app lo registra solo si la respuesta guardada es "Guardar", y lo borra con cualquier otra. La lógica de cómo responde cada petición vive en funciones puras, probadas en Node.

**Tech Stack:** TypeScript, Svelte 5, Vite (build de librería IIFE para `sw.js`), Vitest (Node), Playwright.

**Spec:** `docs/specs/2026-12-03-sin-conexion.md`

## Global Constraints
- Sin dependencias nuevas.
- Sin cambios en la CSP ni en `_headers` (ADR 0007, 0010). Sin zona nueva en `src/` (ADR 0005); el service worker no importa nada fuera de `src/ui/offline/`.
- Sin `persist()` (ADR 0018). Sin `skipWaiting()` ni `clients.claim()`.
- Prefijo de los cachés: `contour-offline-`. Ruta del service worker: `/sw.js`, alcance `/`.
- Espera máxima a la red para las páginas: `3000` ms. Sin copia guardada de esa ruta, se espera a la red sin límite.
- Se guardan: `/`, `/en/`, `/theme.js` y todo `/assets/*`. No se guardan `/modelo/*`, `version.json`, `robots.txt`, `sitemap.xml`, `og-*`, `_headers` ni `sw.js`.
- No se registra en `vite dev` (`import.meta.env.DEV`).
- Textos nuevos, al final de `saveModelBody`: es "También podrás usar Contour sin conexión." / en "You'll also be able to use Contour offline."
- Comentarios en español; identificadores y nombres de tests en inglés. Archivos con las herramientas de edición, nunca con scripts de shell.

## Review Focus
1. **Una página con query string sin conexión** (`/?fake=slow`, `/en/?utm=x`): carga la copia guardada (se busca sin la query). Test en Task 1 y en Task 4.
2. **El navegador no deja registrar** (ventana privada, `register` lanza): la app sigue en línea sin error sin atrapar. Test en Task 3.
3. **Peticiones que el service worker no debe tocar** (`/modelo/*` con `no-store`, POST, otro origen, `version.json`): no llama a `respondWith`. Test en Task 1.
4. **Un archivo de la lista falla al instalar** (404): la instalación falla entera y no queda un caché a medias. Test en Task 2 (se instala con `cache.addAll`, que es atómico; el test revisa que la lista completa va en una sola llamada).
5. **Playwright sin red de verdad:** `context.setOffline` tiene que cortar también las peticiones del service worker, o los tests sin conexión pasan por la razón equivocada. Control en Task 4: sin "Guardar", la misma recarga sin red falla.

---

### Task 1: Cómo responde el service worker

**Files:**
- Create: `src/ui/offline/respond.ts`
- Test: `src/ui/offline/respond.test.ts`

**Interfaces:**
- Produces:
  - `type Route = 'page' | 'asset' | 'network'`
  - `routeFor(request: { method: string; url: string; mode: string }, origin: string): Route`. Es `'page'` para una navegación GET del mismo origen y para GET de `/theme.js`. Es `'asset'` para GET del mismo origen bajo `/assets/`. Todo lo demás es `'network'`.
  - `interface PageDeps { fetch: (request: Request) => Promise<Response>; cached: (request: Request) => Promise<Response | undefined>; timeoutMs: number }`
  - `respondPage(request: Request, deps: PageDeps): Promise<Response>`. Si la red responde antes de `timeoutMs`, usa su respuesta (cualquier código). Si la red falla, o pasa `timeoutMs`, usa la copia guardada. Sin copia: espera a la red, y si falla, `Response.error()`.
  - `respondAsset(request: Request, deps: Omit<PageDeps, 'timeoutMs'>): Promise<Response>`. Primero la copia guardada; si no hay, la red.
  - `staleCaches(names: string[], current: string): string[]` devuelve los nombres con prefijo `contour-offline-` distintos de `current`. Otros nombres no se tocan.
  - `const OFFLINE_CACHE_PREFIX = 'contour-offline-'` y `const PAGE_TIMEOUT_MS = 3000`.

- [ ] **Step 1: Tests que fallan.** En `respond.test.ts` (Vitest en Node, `vi.useFakeTimers()` para la espera):
  - `routeFor`: `{GET, '/', 'navigate'}` y `{GET, '/en/?utm=x', 'navigate'}` → `'page'`; `{GET, '/theme.js', 'no-cors'}` → `'page'`; `{GET, '/assets/index-Ab.js', 'cors'}` → `'asset'`; `{GET, '/modelo/a.bin', 'cors'}`, `{GET, '/version.json', 'cors'}`, `{POST, '/', 'navigate'}` y `{GET, 'https://otro.example/assets/x.js', 'cors'}` → `'network'`.
  - `'uses the network when it answers within 3 s'`: la red responde a los 2.999 ms y gana sobre la copia guardada.
  - `'falls back to the saved copy after 3 s'`: la red no responde; a los 3.000 ms sale la copia guardada.
  - `'falls back to the saved copy when the network fails'`: la red rechaza enseguida.
  - `'waits for the network without a saved copy'`: sin copia, la red responde a los 10 s y sale esa respuesta.
  - `'returns a network error when both fail'`: sin copia y la red rechaza → `response.type === 'error'`.
  - `respondAsset`: con copia, `fetch` no se llama; sin copia, sale la red.
  - `staleCaches(['contour-offline-a', 'contour-offline-b', 'otro'], 'contour-offline-b')` → `['contour-offline-a']`.

- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/offline/respond.test.ts`. Expected: FAIL, no existe `./respond`.

- [ ] **Step 3: Implementar** `respond.ts` con las firmas de arriba. Un comentario en español arriba que cite la spec. `respondPage` corre la red y el temporizador en paralelo; si gana el temporizador y no hay copia, sigue esperando la misma promesa de la red. Ninguna función escribe en el caché: las páginas guardadas son las de la instalación (spec, "Cómo responde").

- [ ] **Step 4:** el mismo comando. Expected: PASS.

- [ ] **Step 5: Commit** `feat: reglas del service worker sin conexión`.

### Task 2: El build escribe `sw.js`

**Files:**
- Create: `scripts/offline.ts`, `src/ui/offline/sw.ts`
- Modify: `scripts/prerender.ts` (después de escribir el HTML de cada idioma)
- Test: `test/offline.test.ts`

**Interfaces:**
- Consumes: `routeFor`, `respondPage`, `respondAsset`, `staleCaches`, `OFFLINE_CACHE_PREFIX`, `PAGE_TIMEOUT_MS` (Task 1).
- Produces:
  - `precacheList(files: string[]): string[]` en `scripts/offline.ts`. Recibe rutas relativas al `outDir` con `/` (por ejemplo `index.html`, `en/index.html`, `assets/a.js`) y devuelve URLs ordenadas: `index.html` → `/`, `en/index.html` → `/en/`, `theme.js` → `/theme.js`, `assets/*` → `/assets/*`. Todo lo demás queda fuera.
  - `offlineCacheName(list: string[]): string` = `contour-offline-` + los primeros 12 hex del SHA-256 de `list.join('\n')`.
  - `buildServiceWorker(outDir: string): Promise<void>` en `scripts/offline.ts`. Recorre `outDir`, arma la lista y compila `src/ui/offline/sw.ts` con `build()` de Vite: `configFile: false`, `build.lib` con `formats: ['iife']`, `fileName: () => 'sw.js'`, `outDir`, `emptyOutDir: false`, `copyPublicDir: false`, y `define` de `__PRECACHE__` (la lista en JSON) y `__CACHE_NAME__`.
  - `dist/sw.js` (y el del build de pruebas).

- [ ] **Step 1: Tests que fallan** en `test/offline.test.ts`:
  - `precacheList` con `['index.html', 'en/index.html', 'theme.js', 'assets/index-Ab.js', 'assets/ort-wasm-simd-threaded-Cd.wasm', 'modelo/abc/0.bin', 'version.json', 'robots.txt', 'sitemap.xml', 'og-es.png', '_headers', 'sw.js']` → `['/', '/assets/index-Ab.js', '/assets/ort-wasm-simd-threaded-Cd.wasm', '/en/', '/theme.js']`.
  - `offlineCacheName` empieza con `contour-offline-`, es igual para la misma lista y cambia si cambia un archivo.
  - Un test que lee `src/ui/offline/sw.ts` como texto y comprueba que llama a `addAll(` una sola vez y que no contiene `skipWaiting` ni `clients.claim`. (Review Focus 4: `addAll` es atómico.)

- [ ] **Step 2:** `pnpm exec vitest run --project node test/offline.test.ts`. Expected: FAIL, no existe `scripts/offline.ts`.

- [ ] **Step 3: Implementar** `scripts/offline.ts` y `src/ui/offline/sw.ts`:
  - `install`: abre `__CACHE_NAME__` y llama `cache.addAll(__PRECACHE__)`.
  - `activate`: borra los `staleCaches(await caches.keys(), __CACHE_NAME__)`.
  - `fetch`: según `routeFor`. `'network'` no llama a `respondWith`. `'page'` usa `respondPage`, con `cached` igual a abrir `__CACHE_NAME__` y hacer `match(new URL(request.url).pathname, { ignoreSearch: true })`. `'asset'` usa `respondAsset`, con `cached` igual a `caches.match(request)` (busca en todos los cachés).
  - Los tipos del service worker se declaran a mano, mínimos, en `sw.ts`. No se usa `/// <reference lib="webworker">`: choca con DOM en `svelte-check`.
  - `prerender.ts` llama `await buildServiceWorker(outDir)` al final, después del HTML.

- [ ] **Step 4:** el test de Node pasa. Después `node scripts/prerender.ts --mode e2e`. Expected: existe `node_modules/.contour-e2e/sw.js`, que contiene `"/en/"` y `contour-offline-`, y no contiene `/modelo/`. Correr `pnpm build` y `node scripts/check-size.ts`. Expected: el JS inicial no cambia.

- [ ] **Step 5: Commit** `feat: el build escribe el service worker sin conexión`.

### Task 3: Registrar con "Guardar" y borrar sin él

**Files:**
- Create: `src/ui/offline/register.ts`, `test/e2e/offline.spec.ts`
- Modify: `src/image/worker-url.ts` (y su test), `src/ui/App.svelte` (`onMount`, `answerSave`, `storageChanged`), `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`
- Test: `src/ui/offline/register.test.ts`, `src/image/worker-url.test.ts`, `test/e2e/offline.spec.ts`

**Interfaces:**
- Consumes: `OFFLINE_CACHE_PREFIX` (Task 1); `/sw.js` (Task 2); `trustedWorkerUrl` de `../../image`.
- Produces:
  - `interface OfflineDeps { register: (url: string) => Promise<unknown>; registrations: () => Promise<{ unregister: () => Promise<boolean> }[]>; cacheKeys: () => Promise<string[]>; deleteCache: (name: string) => Promise<boolean> }`
  - `syncOffline(keep: boolean | null, deps?: OfflineDeps): Promise<void>`. Con `true` registra `trustedWorkerUrl('/sw.js')`; con `false` o `null` llama a `forgetOffline`. Nunca lanza: un error se anota con `console.warn` y la app sigue.
  - `forgetOffline(deps?: OfflineDeps): Promise<void>`. Quita todos los registros y borra los cachés con prefijo `contour-offline-`. Es la que usará "Borrar" en el #30.
  - Los `deps` por defecto usan `navigator.serviceWorker` y `caches`. Si no existe `navigator.serviceWorker` o es `import.meta.env.DEV`, `syncOffline` no hace nada.

- [ ] **Step 1: Tests que fallan.**
  - `worker-url.test.ts`: `isAllowedWorkerUrl('/sw.js', ORIGIN, false)` → `true`; `'/sw.js?x=1'`, `'/otro/sw.js'` y `'https://otro.example/sw.js'` → `false`.
  - `register.test.ts` (Node, con `OfflineDeps` falsos): con `true` registra `/sw.js` una vez y no borra nada; con `false` y con `null` quita los registros y borra solo `contour-offline-*`; si `register` lanza, `syncOffline` termina sin lanzar (Review Focus 2).
  - `offline.spec.ts` (build de pruebas, proyectos desktop y mobile):
    - `'does not register without Guardar'`: carga `/`, procesa una foto con `?fake=slow` y responde "No guardar"; `navigator.serviceWorker.getRegistrations()` queda vacío y `caches.keys()` no tiene `contour-offline-*`.
    - `'registers and saves the list with Guardar'`: responde "Guardar"; espera `navigator.serviceWorker.ready`; el caché `contour-offline-*` tiene `/`, `/en/`, `/theme.js` y al menos un `/assets/*.js`.
    - `'forgets everything when another tab answers No guardar'`: con el service worker listo, otra página del mismo contexto escribe `localStorage['contour:save-model'] = 'no'`; la primera queda sin registros ni cachés `contour-offline-*`.
    - `'mentions offline use in the question'`: la pregunta contiene "También podrás usar Contour sin conexión.".

- [ ] **Step 2:** los tests de Node fallan por `register` inexistente y por `/sw.js` rechazado. `pnpm exec playwright test test/e2e/offline.spec.ts --project desktop` falla en `'registers…'`.

- [ ] **Step 3: Implementar.** Permitir la ruta exacta `/sw.js` en `isAllowedWorkerUrl`, con un comentario. Escribir `register.ts`. En `App.svelte`: `syncOffline(saveAnswer)` en `onMount`, en `answerSave` y en `storageChanged`, sin `await` que bloquee la interfaz. Agregar la oración a `saveModelBody` en `es.ts` y `en.ts`. Correr `pnpm build:e2e` antes de Playwright.

- [ ] **Step 4:** Node y `pnpm exec playwright test test/e2e/offline.spec.ts test/e2e/save-model.spec.ts`. Expected: PASS en desktop y mobile.

- [ ] **Step 5: Commit** `feat: guardar la página para usarla sin conexión con Guardar`.

### Task 4: Sin conexión de verdad

**Files:**
- Modify: `test/e2e/offline.spec.ts`

**Interfaces:**
- Consumes: todo lo anterior.

- [ ] **Step 1: Comprobar que Playwright corta la red del service worker.** Test de control `'without Guardar, an offline reload fails'`: sin "Guardar", `context.setOffline(true)` y `page.reload()` lanza. Después el mismo flujo con "Guardar" tiene que cargar. Si `setOffline` no alcanza las peticiones del service worker (el test con "Guardar" pasaría igual sin caché), detenerse: anotar el hallazgo en el registro y probar con `serviceWorkers: 'allow'` y `context.route('**', route => route.abort())`. Si ninguna forma corta la red del service worker, es un plan roto: preguntar al usuario.

- [ ] **Step 2: Tests**, todos con "Guardar" y el service worker listo antes de cortar la red:
  - `'loads offline in both languages, isolated'`: sin red, `/` y `/en/` cargan, `crossOriginIsolated === true` y `/theme.js` respondió (el tema se aplica).
  - `'loads offline with a query string'`: sin red, `/?fake=slow` carga (Review Focus 1).
  - `'removes a background offline'`: sin red, recarga y procesa `photo.png` con FakeSegmenter hasta "Descargar PNG".
  - `'uses the saved page when the network hangs for 3 s'`: con `context.route('**/', ...)`, la navegación queda retenida; la página carga desde la copia antes de 6 s. Si Playwright no intercepta las peticiones del service worker, este caso queda cubierto por los tests de Node de la Task 1: anotarlo en el registro y en el PR.
  - `'keeps the old worker while its tab is open'`: con "Guardar" y el service worker activo, una ruta sirve un `sw.js` con otro `__CACHE_NAME__` y se llama a `registration.update()`. Queda `registration.waiting`; recargar no lo activa; al cerrar todas las páginas y abrir una nueva, queda activo y el caché viejo ya no está. Si Playwright no puede reemplazar `/sw.js`, este caso queda cubierto por `staleCaches` (Task 1): anotarlo.

- [ ] **Step 3:** `pnpm exec playwright test test/e2e/offline.spec.ts`. Expected: PASS en desktop y mobile. Si algún comportamiento falla, se arregla el código de las tareas 1–3 con su test.

- [ ] **Step 4: Commit** `test: Contour sin conexión con el service worker`.

### Task 5: Con el motor real, y los documentos

**Files:**
- Modify: `test/e2e/engine/engine.spec.ts`, `docs/preguntas-abiertas.md`, `docs/specs/2026-11-29-app.md` (solo una nota en "Privacidad")

- [ ] **Step 1: Test** `'removes a background offline with Rápido saved'`: elige Rápido, responde "Guardar", espera "Descargar PNG", los trozos en OPFS y `navigator.serviceWorker.ready`. Después `context.setOffline(true)`, recarga, elige Rápido otra vez y procesa la foto hasta "Descargar PNG", sin alertas. Es el "listo cuando" del #53.

- [ ] **Step 2:** `pnpm build` y `pnpm exec playwright test --project engine --no-deps -g 'offline'`. Expected: PASS. Para ver que puede fallar, correrlo una vez sin "Guardar" (se cambia el botón): tiene que fallar en la recarga.

- [ ] **Step 3: Documentos.**
  - `docs/preguntas-abiertas.md`: la prueba en un celular real, en modo avión, en Android Chrome y iPhone Safari.
  - En "Privacidad" de la spec de la app, una nota: la página se guarda para usarla sin conexión solo con "Guardar" (#53).

- [ ] **Step 4: Commit** `test: quitar un fondo sin conexión con el motor real`.
