# Motor real con Rápido (issue 50)

## Qué y por qué
Hoy producción muestra "Muy pronto": no hay motor. Este PR conecta el motor real con la calidad Rápido (MODNet), que va en un solo trozo, y abre la página.

Parte 2 del #29. ADR 0014, 0015, 0016, 0018 y 0021.

**Listo cuando:**
- Playwright carga el motor real con la CSP final y 4 hilos, sin violaciones (ADR 0015);
- un test detecta una violación de CSP dentro de un worker;
- la carga se prueba en un celular real, en el preview.

**Fuera de alcance:**
- Normal y Máximo detalle, el rearmado de fp16 y el respaldo (#51);
- los mensajes reales de error, la caché de `loadSegmenter` cuando falla, el promedio móvil y el estado "preparando" (#52);
- el service worker (#53);
- el botón "Borrar" y la sección de privacidad (#30). `clearStored()` sí se implementa, porque el contrato lo pide.

**Antiobjetivos:**
- Trabar la página al bajar o armar el modelo (INP ≤ 200 ms).
- Usar un trozo que no pasó su SHA-256.
- Que algo salga del origen: la CSP no se abre (ADR 0007).
- Llamar a `navigator.storage.persist()` (ADR 0018).
- Que el bundle inicial crezca: el motor se carga con `import()` al primer uso (ADR 0011).

## Decisiones del usuario
- (2026-11-30) **Producción abre con Rápido.** Hasta el #51, Normal y Máximo detalle muestran "Muy pronto", y todos los equipos traen Rápido por defecto.
- (2026-11-30) **Todo el trabajo del modelo va en el worker del motor:** bajar, verificar, guardar en OPFS, armar e inferir. En el hilo principal solo queda un `Segmenter` que pasa mensajes.
- (2026-11-30) **ORT lo empaqueta Vite.** Si la prueba corta muestra que el riesgo de los hilos es alto, los archivos de ORT se copian a `public/` (ver "Cómo se cargan ORT y sus hilos").
- (2026-11-30) **El detector de CSP es un `report-uri` local, solo en `vite preview`.**
- (2026-11-30) El usuario aprobó esta spec, el cambio de `public/_headers` y el segundo servidor de Playwright con el `report-uri` local.
- (2026-11-30) **Eigen (MPL-2.0) dentro del `.wasm` de ORT se acepta como excepción** (ADR 0022). `THIRD_PARTY_LICENSES` lleva el MIT de ORT y sus avisos de terceros, y `check-licenses` exige una sección por cada paquete de `dependencies`, porque Vite no lista lo que entra por los workers.

## Enfoques
- **Dónde se arma el modelo:** en el worker del motor (elegido) o en el hilo principal. El hilo principal se descartó porque calcular el SHA-256 y descomprimir 24 MB traban la página.
- **Cómo se sirve ORT:** empaquetado por Vite (elegido) o copiado a `public/ort/1.31.1/`. Copiar da control, pero hay que hacerlo a mano en cada actualización y queda fuera del chequeo de licencias.
- **Detector de CSP:** `report-uri` local (elegido) o reenviar `securitypolicyviolation` desde cada worker. Los hilos de ORT no son código nuestro y no reenviarían nada.

## Diseño

### Piezas
En `src/segmentation/engine/`, la única carpeta que importa onnxruntime-web (ADR 0005):
- **`remote-segmenter.ts`,** en el hilo principal: cumple `Segmenter`.
  - Crea el worker al primer uso, con la política `contour-worker`.
  - Lleva una copia del estado de cada calidad, para que `status()` sea síncrono. `loadSegmenter()` espera el primer mensaje del worker, que dice qué calidades ya están en OPFS.
- **`engine.worker.ts`:** recibe `prepare`, `segment`, `release` y `clear`, y responde con progreso, resultado o error con tipo.
- **`model-store.ts`,** en el worker: baja, verifica, guarda y arma.
- **`modnet.ts`:** tamaño de entrada, preprocesamiento y salida de MODNet. Son funciones puras.

`segmentation/index.ts`: en producción, `loadSegmenter()` carga `engine/remote-segmenter` con `import()`. El build de pruebas sigue con `FakeSegmenter`.

### Bajar, verificar y guardar
- **Trozos:** se bajan con `fetch` desde `/modelo/<dir>/<nombre>`. El progreso es de bytes reales, con `ReadableStream`.
- **Verificación:** cada trozo se verifica con `crypto.subtle.digest('SHA-256')` antes de guardarlo. Si no coincide, se baja una vez más; si vuelve a fallar, el error es `integrity-failed` (spec de la app, "Errores").
- **OPFS:**
  - Se guarda en `modelo/<dir>/<nombre>`, sin `persist()`.
  - Al leer de OPFS, el SHA-256 se verifica de nuevo. Si falla, el trozo se borra y se baja otra vez (ADR 0016).
  - Al iniciar, el worker borra de OPFS las carpetas que ya no están en el manifiesto.
- **Si OPFS no está disponible o se llena** (`QuotaExceededError`): el modelo se usa desde la memoria, sin guardarlo. El aviso "No hay espacio…" va en el #52.
- **Armado:** se concatenan los trozos, se pasan por `DecompressionStream('gzip')` y se verifica el SHA-256 del archivo armado.
- **Errores con tipo:**
  - `offline`: falla la red y `navigator.onLine` es falso;
  - `download-failed`: otra falla de red;
  - `integrity-failed`;
  - `out-of-memory`: ORT no pudo reservar memoria;
  - `aborted`;
  - `unexpected`.

  La interfaz los sigue mostrando como "Algo salió mal." hasta el #52.

### Sesión de ORT (ADR 0015)
- **Motor:** onnxruntime-web 1.31.1, exacta, con `import('onnxruntime-web/wasm')` dentro del worker.
- **Hilos:** `env.wasm.numThreads = crossOriginIsolated ? min(4, hardwareConcurrency) : 1`.
- **Sesión:** `executionProviders: ['wasm']` y `graphOptimizationLevel: 'all'`, con el arena y el patrón de memoria de ORT activos.
- **`release(quality)`:** libera la sesión, y la calidad pasa a `stored` si está en OPFS o a `absent` si no.
- **`clearStored()`:** libera las sesiones y borra `modelo/` de OPFS.

### MODNet
Según "Preprocesamiento" del informe del modelo:
- **Tamaño de entrada:** el lado menor pasa a 512 px, también si la foto es más chica. El lado mayor se redondea hacia abajo a un múltiplo de 32.
- **Píxeles:** RGB normalizado con `(x/255 − 0,5)/0,5`, en NCHW. La entrada se llama `input` y la salida `output`, con forma `[1, 1, h, w]` y valores entre 0 y 1.
- **Máscara:** `round(v · 255)`, del tamaño de entrada del modelo, como pide el contrato.
- **Achicar la foto:**
  - en el hilo principal, con `createImageBitmap(foto, { resizeWidth, resizeHeight, resizeQuality: 'high' })`;
  - la copia chica se transfiere al worker, que la lee con `OffscreenCanvas`;
  - la foto grande no cruza de hilo.
- **Si se aborta** a mitad de la inferencia, ORT no se puede cortar. El resultado se descarta y la promesa resuelve con `aborted`.

### Cómo se cargan ORT y sus hilos
- **Riesgo:** ORT crea sus hilos con `new Worker(new URL(import.meta.url))`, a partir de su propio archivo. Si Vite lo mezcla con el código del worker, cada hilo ejecutaría ese código.
- **Configuración:** `import()` deja ORT en un chunk aparte, y `vite.config.ts` pasa `worker.format` a `'es'`, porque los workers IIFE no admiten `import()`.
- **Primera tarea del plan: una prueba corta** con el build real. Comprueba que:
  - `crossOriginIsolated` es verdadero;
  - la sesión usa 4 hilos;
  - los hilos no ejecutan nuestro código;
  - no hay violaciones de CSP ni de Trusted Types.

  **Si falla y no tiene un arreglo chico,** los archivos de ORT (`ort.wasm.min.mjs`, `ort-wasm-simd-threaded.mjs` y `.wasm`) se copian a `public/ort/1.31.1/` en el build, `env.wasm.wasmPaths` apunta ahí, y sus licencias se suman a `THIRD_PARTY_LICENSES` a mano. Antes de seguir, te cuento qué pasó.

**Resultado de la prueba corta (2026-11-30):** pasó, así que ORT lo empaqueta Vite.
- Medido en el build de producción, con `vite preview` y Chromium headless.
- `crossOriginIsolated` es verdadero en la página y en el worker.
- `env.wasm.numThreads` vale 4. Playwright ve 3 workers creados desde `assets/ort.wasm.bundle.min-*.js`; el worker del motor es el cuarto hilo. Así se cuentan los hilos en los tests: 3 workers de ORT.
- El código del nivel superior del worker corrió una sola vez: los hilos de ORT no lo ejecutan.
- La política `default` recibió solo 3 URL, todas `/assets/ort.wasm.bundle.min-*.js` del mismo origen.
- Sin errores de CSP ni de Trusted Types en la consola. Playwright también muestra la consola de los workers.
- MODNet a 512×512: la sesión se crea en 0,64 s y la inferencia tarda 0,89 s.
- Vite deja ORT en un chunk aparte (75 KB) y el `.wasm` en `/assets/` (14,8 MB; 3,9 MB con gzip).

### Cabeceras y Trusted Types (ADR 0010 y 0015)
`public/_headers`, aprobado por el usuario (2026-11-30):
- `Cross-Origin-Opener-Policy: same-origin`;
- `Cross-Origin-Embedder-Policy: require-corp`;
- `Cross-Origin-Resource-Policy: same-origin`;
- en la CSP, `trusted-types svelte-trusted-html contour-worker default`.

**La política `default`** la crea el worker del motor antes de cargar ORT. Solo acepta URL del mismo origen bajo `/assets/`, o bajo `/ort/` si se copian; rechaza todo lo demás. Va en un módulo con tests propios, como `worker-url.ts`.

### Abrir producción
- **`features.ts`:** "Elegir fotos" se activa en todos los builds. `AVAILABLE_QUALITIES` es `['fast']` en producción y las tres en el build de pruebas.
- **`QualityList`:** las calidades que no están disponibles quedan desactivadas con "Muy pronto".
- **Opción por defecto:** si `defaultQuality` elige una calidad que no está disponible, se usa Rápido, y Rápido lleva "Recomendada aquí".
- **`DropZone`:** sin "Muy pronto".

### Detector de CSP en los tests
- **`scripts/headers.ts`,** solo en `vite preview`:
  - suma `report-uri /__csp-report` a la CSP;
  - guarda en memoria cada reporte que llega por POST;
  - los devuelve con `GET /__csp-reports`.

  El `_headers` de producción no cambia por esto.
- **Al final de la suite,** una revisión global de Playwright falla si llegó algún reporte. Se ignoran solo los que traen la marca de la prueba negativa.
- **La prueba negativa:** un worker hace `fetch` a `https://example.invalid/contour-csp-probe` y el test comprueba que el reporte llegó.
- El detector del documento (`test/e2e/csp.ts`) sigue igual.

### Tests contra el build de producción
- **Servidor:** un segundo `webServer` de Playwright sirve `dist/` en el puerto 4174, con las mismas cabeceras. Un proyecto `engine`, solo de escritorio, corre `test/e2e/engine/*.spec.ts`. Los demás proyectos lo ignoran.
- **Imagen de prueba:** una figura humana sintética en `test/fixtures/photos/`, generada por un script versionado, porque MODNet es para retratos. El test no evalúa calidad (eso es el #54): exige que la foto llegue a "Lista".
- **Casos:**
  - aislamiento y 4 hilos: la forma exacta de contarlos sale de la prueba corta;
  - una foto llega a "Lista" con el modelo real;
  - **con OPFS:** la segunda carga no baja `/modelo/`; si se borra OPFS, la vuelve a bajar (ADR 0018);
  - **trozo dañado:** Playwright sirve un trozo con un byte cambiado; la foto falla y el trozo no queda en OPFS;
  - cero reportes de CSP.

## Lo que queda para quien construya
- Los nombres de los mensajes entre hilos.
- Cómo se cuentan los hilos en el test, según la prueba corta.
- La figura sintética de prueba.

## Cómo se verifica
- **Vitest (Node):**
  - `modnet.ts`:
    - tamaño de entrada: una foto de 4000×3000 da 672×512; una de 100×50 da 1024×512; una vertical de 3000×4000 da 512×672;
    - normalización: 0 → −1 y 255 → 1;
    - de la salida a la máscara;
  - la política `default` acepta `/assets/x.mjs` del mismo origen y rechaza otro origen, `data:` y `blob:`;
  - `features`: en producción solo `fast`;
  - un test busca `storage.persist` en `src/` y falla si aparece (ADR 0018).
- **Browser Mode:** `model-store`, con trozos de un fixture chico servidos por una función `fetch` inyectada:
  - baja, verifica y arma;
  - un trozo dañado se reintenta una vez y después da `integrity-failed`;
  - un trozo que falta da `download-failed`;
  - lee de OPFS sin bajar;
  - un trozo dañado en OPFS se vuelve a bajar;
  - borra las carpetas viejas;
  - sin OPFS, funciona desde la memoria.
- **Playwright:** los casos de arriba contra `dist/`, más la prueba negativa de CSP. La suite del build de pruebas sigue igual.
- **`pnpm verify`:** verde. El bundle inicial no crece más que unos pocos KB.
- **Manual,** en un celular real, en el preview: elegir una foto, ver la descarga y el resultado, recargar y ver que no baja otra vez. Lo hace el usuario.
