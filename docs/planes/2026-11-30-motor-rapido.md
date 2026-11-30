# Motor real con Rápido: plan de implementación (issue 50)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** producción quita el fondo con MODNet en el worker del motor, con el modelo verificado y guardado en OPFS, y la página abierta con Rápido.

**Arquitectura:**
- `segmentation/engine/` tiene:
  - el worker (`engine.worker.ts`), que baja, verifica, guarda y arma con `model-store.ts`, e infiere con ORT;
  - un `Segmenter` remoto en el hilo principal;
  - las funciones puras de MODNet;
  - la política `default` de Trusted Types.
- `scripts/headers.ts` suma un `report-uri` local en `vite preview`.
- Una suite de Playwright corre contra `dist/`.

**Herramientas:** onnxruntime-web 1.31.1 (`onnxruntime-web/wasm`), Svelte 5, Vite 8, Vitest (Node y Browser Mode), Playwright 1.65.1.

**Spec:** `docs/specs/2026-11-30-motor-rapido.md`.

## Restricciones globales
- **Solo `src/segmentation/engine/` importa `onnxruntime-web`.** dependency-cruiser ya lo exige (ADR 0005).
- **Sin `navigator.storage.persist()`** en `src/` (ADR 0018).
- **El bundle inicial no crece más que unos pocos KB:** el motor entra solo por `import()` (ADR 0011).
- **Hilos:** `numThreads = crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency) : 1`.
- **Sesión:** `executionProviders: ['wasm']` y `graphOptimizationLevel: 'all'`.
- **Trozos:** reintento único si un trozo no pasa su SHA-256; después, `integrity-failed`.
- **Textos** en `es` y `en`. Identificadores en inglés y comentarios en español.
- **Procesos pesados** con `systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=1G`.
- Los commits terminan con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Quitar la foto mientras baja el modelo:** la descarga se corta y la calidad vuelve a `absent` o `stored`, nunca queda en `downloading`. Test en la tarea 6.
2. **Dos fotos seguidas mientras la calidad todavía se arma:** un solo `prepare` en el worker; la segunda espera, sin bajar dos veces. Test en la tarea 6.
3. **Un trozo bueno en OPFS y uno dañado:** solo se vuelve a bajar el dañado. Test en la tarea 5.
4. **Una foto panorámica** (10000×1000) da una entrada de 5120×512, sin pasar de lo que acepta `createImageBitmap`. Test en la tarea 4.
5. **El worker se cae** (error sin capturar): las promesas pendientes resuelven con `unexpected` y el próximo uso crea otro worker. Test en la tarea 6.

---

### Tarea 1: prueba corta del riesgo de los hilos (descartable)
**Objetivo:** saber si Vite puede empaquetar ORT con 4 hilos bajo la CSP final. El código de esta tarea se borra. Quedan los cambios de `_headers` y de `vite.config.ts`, si sirven.

- [ ] **Paso 1:**
  - en `public/_headers`, COOP, COEP, CORP y `default` en `trusted-types`;
  - en `vite.config.ts`, `worker: { format: 'es' }`.
- [ ] **Paso 2:** un worker mínimo, conectado de forma temporal a `loadSegmenter()` en producción. Además, "Elegir fotos" se activa temporalmente. El worker:
  - instala una política `default` que acepta todo y anota cada URL;
  - con `import('onnxruntime-web/wasm')`, crea una sesión de MODNet desde `/modelo/07c308cf/…` (gzip con `DecompressionStream`, sin SHA-256);
  - corre una entrada de 1×3×512×512.
- [ ] **Paso 3:** `pnpm build` y `vite preview` sobre `dist/`, con un script de Playwright en el scratchpad que elige `test/fixtures/photos/photo.png`. Anotar:
  - `crossOriginIsolated`;
  - `env.wasm.numThreads` después de crear la sesión;
  - cuántos workers ve Playwright (`page.on('worker')`) y sus URL;
  - si los hilos ejecutaron nuestro código: un `console.log` en el nivel superior del worker que no debe repetirse;
  - las URL que pasaron por la política `default`;
  - los errores de consola de CSP y de Trusted Types.
- [ ] **Paso 4: decisión.**
  - **Pasa** (4 hilos, sin repetir nuestro código, sin violaciones): se sigue con Vite.
  - **No pasa y no hay un arreglo chico:** se copian los archivos de ORT a `public/ort/1.31.1/` con `wasmPaths`, y se le cuenta al usuario antes de seguir.

  En los dos casos, el resultado se anota en la spec, en "Cómo se cargan ORT y sus hilos", con los datos de arriba. También se anota cómo se cuentan los hilos en la tarea 8.
- [ ] **Paso 5:** `git checkout` del código de prueba. Commit `chore: cabeceras de aislamiento y workers ES para el motor` con `_headers` y `vite.config.ts`, y la actualización de `test/headers.test.ts` (paso 6).
- [ ] **Paso 6:** `test/headers.test.ts`: `EXPECTED` suma las tres cabeceras y `default` en la CSP. Primero se corre con `_headers` sin cambiar, para verlo fallar.

### Tarea 2: política `default` de Trusted Types

**Archivos:**
- Crear: `src/segmentation/engine/trusted-default.ts` y `trusted-default.test.ts`.

**Interfaces:**
- Produce:
  - `checkEngineScriptUrl(url: string, base: string): string`: acepta solo el mismo origen que `base` con ruta bajo `/assets/` (o `/ort/`, si la tarea 1 cambió a copiar); si no, lanza `TypeError`;
  - `installDefaultPolicy(): void`: crea la política `default` con `createScriptURL: (url) => checkEngineScriptUrl(url, self.location.href)`. Si no hay `trustedTypes` (Firefox), no hace nada; si ya existe, tampoco.

- [ ] **Paso 1: tests que fallan:**
  - acepta `/assets/ort.wasm-abc.mjs` y `http://localhost:4174/assets/x.mjs` con `base = 'http://localhost:4174/assets/engine.worker-1.js'`;
  - rechaza `https://evil.example/assets/x.mjs`, `data:text/javascript,1`, `blob:http://localhost:4174/uuid` y `/modelo/x.bin`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/segmentation/engine/trusted-default`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: política default de Trusted Types para el motor`.

### Tarea 3: detector de CSP con `report-uri` en `vite preview`

**Archivos:**
- Modificar: `scripts/headers.ts`, `playwright.config.ts` y `test/headers.test.ts`.
- Crear:
  - `test/e2e/csp-reports.ts`: `readCspReports(baseURL): Promise<CspReport[]>`;
  - `test/e2e/global-teardown.ts`;
  - `test/e2e/csp-worker.spec.ts`.

**Interfaces:**
- Produce:
  - `withReportUri(csp: string): string`, que suma `; report-uri /__csp-report`;
  - el plugin `previewHeaders()`:
    - acepta `POST /__csp-report` (`application/csp-report`) y responde 204;
    - `GET /__csp-reports` devuelve el arreglo JSON de los `csp-report` recibidos;
    - sirve `GET /__csp-probe-worker.js` para la prueba negativa;
  - `PROBE = 'https://example.invalid/contour-csp-probe'`, en `test/e2e/csp-reports.ts`.
- `playwright.config.ts`:
  - un segundo `webServer` (`vite preview --outDir dist --port 4174 --strictPort`);
  - un proyecto `engine` (Desktop Chrome, `baseURL` 4174, `testMatch: 'engine/**'`);
  - los proyectos `desktop` y `mobile` ignoran `engine/**`;
  - `globalTeardown`.
- `global-teardown.ts`: lee los reportes de los dos puertos y lanza si alguno no trae `PROBE` en `blocked-uri`.

- [ ] **Paso 1: tests que fallan:**
  - `test/headers.test.ts`: `withReportUri` agrega la directiva una sola vez;
  - `test/e2e/csp-worker.spec.ts`, `detects a CSP violation inside a worker`:
    - el plugin de preview sirve `GET /__csp-probe-worker.js` (JavaScript, solo en preview), que hace `fetch(PROBE)`;
    - la página, con `page.evaluate`, crea la política `default` con `createScriptURL: (s) => s` y hace `new Worker('/__csp-probe-worker.js')`;
    - `expect.poll(readCspReports)` termina con un reporte que tiene `PROBE` en `blocked-uri`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node test/headers` y `pnpm build:e2e && pnpm exec playwright test csp-worker`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** los mismos comandos y la suite completa. Esperado: PASA, y el teardown no encuentra reportes.
- [ ] **Paso 5:** commit `test: detector de CSP para workers con report-uri local`.

### Tarea 4: MODNet, entrada y salida

**Archivos:**
- Crear: `src/segmentation/engine/modnet.ts` y `modnet.test.ts`.

**Interfaces:**
- Produce:
  - `MODNET_SHORT_SIDE = 512`;
  - `modnetInputSize(width: number, height: number): { width: number; height: number }`;
  - `toInputTensor(rgba: Uint8ClampedArray, width: number, height: number): Float32Array`, en NCHW con `(x/255 − 0,5)/0,5`;
  - `toMask(output: Float32Array, width: number, height: number): Mask`, con `round(clamp(v, 0, 1) · 255)`.

- [ ] **Paso 1: tests que fallan:**
  - `modnetInputSize(4000, 3000)` → `{ width: 672, height: 512 }`;
  - `(3000, 4000)` → `{ width: 512, height: 672 }`;
  - `(100, 50)` → `{ width: 1024, height: 512 }`;
  - `(10000, 1000)` → `{ width: 5120, height: 512 }`;
  - `(512, 512)` → `{ width: 512, height: 512 }`;
  - `toInputTensor` de un 1×2 RGBA `[0,128,255,255, 255,0,0,255]`: los planos R, G y B están en orden, y 0 → −1 y 255 → 1;
  - `toMask([−0.1, 0.5, 1.2], 3, 1)` → `alpha [0, 128, 255]`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/segmentation/engine/modnet`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: entrada y salida de MODNet`.

### Tarea 5: `model-store`

**Archivos:**
- Crear: `src/segmentation/engine/model-store.ts` y `model-store.browser.test.ts`.

**Interfaces:**
- Consume: `ModelManifest`, `ModelFile` y `ModelFileId` de `src/model`, que `segmentation` puede importar.
- Produce:
  - `interface StoreDeps { fetch: typeof fetch; root: () => Promise<FileSystemDirectoryHandle | null> }`, donde `root` es `null` sin OPFS;
  - `createModelStore(manifest: ModelManifest, deps: StoreDeps)`, que devuelve:
    - `stored(): Promise<ModelFileId[]>`: archivos con todos sus trozos en OPFS, sin verificar;
    - `load(id: ModelFileId, onBytes: (bytes: number) => void, signal: AbortSignal): Promise<Result<Uint8Array, ModelError>>`: el archivo armado y verificado. `onBytes` informa los bytes bajados en cada lectura del stream;
    - `prune(): Promise<void>`: borra de `modelo/` las carpetas que no están en el manifiesto;
    - `clear(): Promise<void>`: borra `modelo/`.
  - Solo arma `encoding: 'gzip'`. Con `gzip-shuffle16` da `unexpected` hasta el #51.

- [ ] **Paso 1: tests que fallan,** con un manifiesto de fixture armado en el test (dos archivos chicos, uno en dos trozos), un `fetch` falso que sirve esos bytes y cuenta llamadas, y un directorio de OPFS propio por test (`navigator.storage.getDirectory()` y una subcarpeta única):
  - `downloads, verifies and assembles a file`: bytes y SHA-256 correctos, y `onBytes` suma el total comprimido;
  - `stores the chunks and reads them back without fetching`;
  - `retries a damaged chunk once`: el primer `fetch` devuelve bytes cambiados y el segundo los correctos → ok, 2 llamadas para ese trozo;
  - `fails with integrity-failed when the chunk is damaged twice`, y el trozo no queda en OPFS;
  - `refetches only the damaged chunk from OPFS` (foco 3);
  - `fails with download-failed when fetch rejects` y `with offline when navigator.onLine is false`. `onLine` se inyecta en `StoreDeps` como `online: () => boolean`;
  - `works from memory without OPFS` (`root` devuelve `null`);
  - `aborts`: el signal abortado da `aborted`;
  - `prune removes stale dirs`, y `clear` deja `modelo/` vacío.
- [ ] **Paso 2:** `pnpm exec vitest run --project browser src/segmentation/engine/model-store`. Esperado: FALLA.
- [ ] **Paso 3:** implementar. Si escribir en OPFS lanza `QuotaExceededError`, se sigue sin guardar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: bajar, verificar y guardar el modelo en OPFS`.

### Tarea 6: worker del motor y `Segmenter` remoto

**Archivos:**
- Crear:
  - `src/segmentation/engine/protocol.ts`;
  - `engine.worker.ts`;
  - `remote-segmenter.ts` y `remote-segmenter.browser.test.ts`.
- Modificar: `src/segmentation/index.ts`, porque en producción `loadSegmenter()` hace `import('./engine/remote-segmenter')` y llama a `createRemoteSegmenter()`.

**Interfaces:**
- `protocol.ts`:
  - `EngineRequest`:
    - `{ type: 'prepare'; id: number; quality: Quality }`;
    - `{ type: 'segment'; id: number; quality: Quality; image: ImageBitmap }`;
    - `{ type: 'abort'; id: number }`;
    - `{ type: 'release'; quality: Quality }`;
    - `{ type: 'clear'; id: number }`.
  - `EngineResponse`:
    - `{ type: 'hello'; stored: Quality[]; threads: number; isolated: boolean }`;
    - `{ type: 'state'; quality: Quality; state: ModelState }`;
    - `{ type: 'progress'; id: number; progress: PrepareProgress }`;
    - `{ type: 'done'; id: number; result: Result<Mask | null, ModelError | SegmentError> }`.
- `createRemoteSegmenter(makeWorker?: () => Worker): Promise<Segmenter & { threads: number; isolated: boolean }>`. Resuelve después de `hello`. `makeWorker` se inyecta en los tests.
- Comportamiento:
  - `segment` achica con `createImageBitmap` al tamaño de `modnetInputSize` y transfiere la copia;
  - un `prepare` en curso para la misma calidad se reutiliza (foco 2);
  - `abort` resuelve de inmediato con `aborted` y avisa al worker, que corta la descarga y descarta un resultado tardío (foco 1);
  - si el worker emite `error`, las pendientes resuelven `unexpected` y el próximo llamado crea otro worker (foco 5);
  - en el worker, una calidad que no es `fast` da `unexpected` hasta el #51.
- Worker: llama a `installDefaultPolicy()` antes de `import('onnxruntime-web/wasm')`, y crea el worker con `trustedWorkerUrl` de `src/image/worker-url.ts`. Si hace falta, se mueve a un módulo compartido sin romper la regla de zonas.

- [ ] **Paso 1: tests que fallan,** en Browser Mode, con un worker falso de prueba (`test-engine.worker.ts`) que habla el protocolo sin ORT:
  - `waits for hello and mirrors stored states`;
  - `reuses an in-flight prepare for the same quality`;
  - `abort resolves aborted at once and ignores the late result`;
  - `a crashed worker fails pending calls and is replaced`;
  - `segment sends a bitmap of the MODNet input size`.
- [ ] **Paso 2:** `pnpm exec vitest run --project browser src/segmentation/engine/remote-segmenter`. Esperado: FALLA.
- [ ] **Paso 3:** implementar `protocol.ts`, `remote-segmenter.ts` y `engine.worker.ts`, con la sesión de ORT de las restricciones globales. Un error de ORT que menciona memoria (`/memory|allocat/i`) da `out-of-memory`.
- [ ] **Paso 4:** el mismo comando, más `pnpm check`. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: worker del motor con ORT y Segmenter remoto`.

### Tarea 7: abrir producción con Rápido

**Archivos:**
- Modificar:
  - `src/ui/features.ts`, `src/ui/quality.ts` y su test;
  - `src/ui/QualityList.svelte`, `src/ui/DropZone.svelte` y `src/ui/App.svelte`;
  - `src/ui/i18n/{es,en}.ts`, si hace falta un texto;
  - `test/e2e/builds.spec.ts`.
- Crear: `src/no-persist.test.ts`.

**Interfaces:**
- `AVAILABLE_QUALITIES: readonly Quality[]`: `['fast']` en producción y `QUALITIES` en el build de pruebas. `PICKING_ENABLED` desaparece.
- `defaultQuality(env, available: readonly Quality[] = QUALITIES): Quality`: si la elegida no está en `available`, devuelve `available[0]`.

- [ ] **Paso 1: tests que fallan:**
  - `quality.test.ts`: `defaultQuality({ coarsePointer: false }, ['fast'])` → `'fast'`; sin `available`, sigue dando `'normal'`;
  - `no-persist.test.ts`: ningún archivo de `src/` contiene `storage.persist`;
  - `builds.spec.ts`:
    - `enables picking in production`: el botón sin `disabled`;
    - `marks Normal and Maximum detail as coming soon in production`: "Muy pronto" aparece dos veces en la lista de calidad;
    - el build de pruebas no muestra "Muy pronto".
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/quality src/no-persist`, y `pnpm build && pnpm build:e2e && pnpm exec playwright test builds`. Esperado: FALLAN los nuevos.
- [ ] **Paso 3:** implementar. En `QualityList`, una calidad fuera de `AVAILABLE_QUALITIES` va con `disabled` y la etiqueta `messages.soon` en lugar del tiempo.
- [ ] **Paso 4:** los mismos comandos y la suite e2e completa. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: producción abre con Rápido`.

### Tarea 8: Playwright contra el build de producción

**Archivos:**
- Modificar: `scripts/fixtures/photos.ts`, que suma una figura humana sintética.
- Crear: `test/fixtures/photos/figure.png` (generada) y `test/e2e/engine/engine.spec.ts`.

- [ ] **Paso 1: tests que fallan,** en el proyecto `engine`:
  - `runs MODNet with 4 threads, isolated`: `crossOriginIsolated` es `true` y hay 4 hilos, contados como dejó anotado la tarea 1;
  - `removes the background of a photo with the real model`: `figure.png` llega a "Lista" (timeout de 60 s);
  - `reuses the model stored in OPFS`: tras recargar y elegir otra foto, no hay ninguna petición a `/modelo/`;
  - `downloads again after OPFS is cleared`;
  - `rejects a damaged chunk`:
    - `page.route('**/modelo/**')` cambia un byte;
    - la foto termina con error;
    - OPFS no tiene ese trozo.

  El teardown global revisa que no haya reportes de CSP.
- [ ] **Paso 2:** `pnpm build && pnpm exec playwright test --project engine`. Esperado: FALLA solo lo que falta. Si todo pasa a la primera, se rompe a mano una vez (por ejemplo, `numThreads = 1`) para ver que muerde.
- [ ] **Paso 3:** ajustar lo que haga falta.
- [ ] **Paso 4:** la suite completa con el límite de memoria. Esperado: PASA.
- [ ] **Paso 5:** commit `test: el motor real contra el build de producción`.

### Tarea 9: licencias, verificación y cierre
- [ ] **Paso 1:** `pnpm build && node scripts/check-licenses.ts`. Por cada paquete que pida, se suma su sección a `THIRD_PARTY_LICENSES` con el texto de su `LICENSE` en `node_modules`.
- [ ] **Paso 2:** `pnpm verify` con el límite de memoria. Esperado: verde, con el bundle inicial a menos de 5 KB de diferencia con `main`.
- [ ] **Paso 3:** capturas con Claude in Chrome del build de producción en `vite preview`, en escritorio y en celular:
  - la pantalla inicial con "Muy pronto" en dos calidades;
  - la descarga del modelo;
  - el resultado.

  El flujo completo, en GIF.
- [ ] **Paso 4:** revisión final con un revisor nuevo.
- [ ] **Paso 5:** título y cuerpo del PR para el usuario, con la prueba en un celular real sobre el preview.
