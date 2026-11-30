# Entrada de fotos y procesamiento: plan de implementación (issue 27)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** en el build de pruebas, recibir una foto (soltarla o elegirla), validarla, procesarla con `FakeSegmenter` mostrando el avance, y llegar a "lista" o a un error claro. Producción no cambia.

**Arquitectura:**
- La lógica pura (cabeceras, estados, progreso) va en `image/`, `segmentation/` y `ui/`, con Vitest en Node.
- El fake se carga con `import()` solo en modo `e2e`.
- Playwright usa el build de pruebas, servido desde `node_modules/.contour-e2e/`.

**Spec:** `docs/specs/2026-11-29-entrada-fotos.md`. También `docs/specs/2026-11-29-app.md` ("Estado de cada foto", "Pasos", "Entrada", "Errores", "La interfaz `Segmenter`"), y las ADR 0005, 0009 y 0010.

## Restricciones globales
- **Zonas (ADR 0005):** `ui` usa `image` y `segmentation` solo por su `index.ts`.
- **Resultado con tipo:** `type Result<T, E> = { ok: true; value: T } | { ok: false; error: E }`, definido en cada zona que lo use. Un tipo de una línea no justifica una zona compartida.
- **Hidratación y CSP:** las de los planes anteriores. Además, nada de `{@html}`: el nombre del archivo va siempre como texto.
- **Textos:** los mensajes de error son los de la tabla de la spec de la app, en `es.ts` y `en.ts`, y quedan cubiertos por el recorte de la fuente.
- **Memoria:** cada `ImageBitmap` se cierra apenas se usa.
- Los commits terminan con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Un JPEG con un EXIF grande antes del SOF:** el SOF puede quedar lejos del inicio. Se leen 1 MiB; si no aparece, el resultado es `decode-failed`. Test en la tarea 3.
2. **Un archivo con extensión `.jpg` que en realidad es PNG, o al revés:** manda el contenido. Test en la tarea 3.
3. **Cancelar mientras el fake procesa:** el resultado tardío se descarta y no reaparece. Test en las tareas 2 y 6.
4. **Soltar algo que no es un archivo,** como texto o un enlace: no pasa nada. Test en la tarea 6.
5. **El fake en producción:** la marca no aparece en `dist/`. Test en la tarea 1.

---

### Tarea 1: build de pruebas

**Archivos:**
- Modificar:
  - `scripts/prerender.ts`: `--mode e2e` escribe en `node_modules/.contour-e2e` (`outDirFor(mode)`, exportada);
  - `test/prerender.test.ts`;
  - `package.json`: `"build:e2e": "node scripts/prerender.ts --mode e2e"`, y en `verify` agregar `pnpm build:e2e` después de `pnpm build`;
  - `playwright.config.ts`: el `webServer` sirve `vite preview --outDir node_modules/.contour-e2e --port 4173 --strictPort`;
  - `README.md`: comandos.
- Crear: `test/e2e/builds.spec.ts`.
- Modificar: `test/e2e/empty-screen.spec.ts`. El test del botón desactivado pasa a `builds.spec.ts`, que revisa el HTML de `dist/`.

**Interfaces:**
- `outDirFor(mode: string | undefined): string`: `'dist'` sin modo o con `production`; `'node_modules/.contour-e2e'` con `e2e`. Cualquier otro modo lanza un error.

- [ ] **Paso 1: tests que fallan.**
  - `prerender.test.ts`: `writes production to dist and e2e apart`, y `rejects an unknown mode`.
  - `builds.spec.ts`, que lee archivos con `fs` y no usa navegador:
    - `keeps picking disabled in production`: `dist/index.html` trae el botón con `disabled` y "Muy pronto";
    - `enables picking in the e2e build`: el HTML de pruebas trae el botón sin `disabled`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node test/prerender && pnpm build && pnpm build:e2e && pnpm exec playwright test builds`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA, y el resto de la suite de Playwright sigue en verde contra el build de pruebas.
- [ ] **Paso 5:** commit `chore: build de pruebas en modo e2e`.

### Tarea 2: `Segmenter` y `FakeSegmenter`

**Archivos:**
- Crear:
  - `src/segmentation/types.ts`;
  - `src/segmentation/index.ts`;
  - `src/segmentation/fake/fake-segmenter.ts`;
  - `src/segmentation/fake/fake-segmenter.test.ts`.
- Modificar:
  - `src/ui/quality.ts`: importa `Quality` y `QUALITIES` desde `../segmentation`;
  - `test/e2e/builds.spec.ts`: la marca.

**Interfaces:**
- `types.ts`, con los nombres de la spec de la app:
  - `Quality` y `QUALITIES`;
  - `ModelState`: `'absent' | 'downloading' | 'assembling' | 'ready' | 'stored' | 'failed'`;
  - `PrepareProgress`: `{ phase: 'download'; loaded: number; total: number } | { phase: 'assemble' }`;
  - `Mask`: `{ width: number; height: number; alpha: Uint8ClampedArray }`;
  - `ModelError`: `{ kind: 'offline' | 'download-failed' | 'integrity-failed' | 'out-of-memory' | 'aborted' | 'unexpected'; message?: string }`;
  - `SegmentError`: `{ kind: 'out-of-memory' | 'aborted' | 'unexpected'; message?: string }`;
  - la interfaz `Segmenter`, con `prepare`, `segment`, `status`, `release` y `clearStored`, como en la spec.
- `index.ts`: exporta los tipos y `loadSegmenter(): Promise<Segmenter | null>`. Con `import.meta.env.MODE === 'e2e'` hace `await import('./fake/fake-segmenter')` y llama a `createFakeSegmenter(readFakeOptions(location.search))`. Si no, devuelve `null`.
- `fake-segmenter.ts`:
  - `FAKE_MARKER = 'contour-fake-segmenter'`, expuesto como `segmenter.name`;
  - `createFakeSegmenter(options: { pace: 'fast' | 'slow' }): Segmenter & { name: string }`;
  - `prepare`: si la calidad está en `absent`, informa la descarga en 4 pasos sobre `total = 73_000_000` y después `assemble`. En `fast` tarda unos 200 ms; en `slow`, unos 3 s. Respeta el `signal`.
  - `segment`: devuelve una máscara de 320 × 320 con una elipse centrada (alfa 255 adentro, 0 afuera, con un borde suave de 2 px). En `fast` tarda unos 100 ms; en `slow`, unos 3 s. Con el `signal` abortado devuelve `{ ok: false, error: { kind: 'aborted' } }`.
  - `readFakeOptions(search: string)`: `?fake=slow` da `slow`; cualquier otra cosa, `fast`.

- [ ] **Paso 1: tests que fallan** (Node, con temporizadores falsos de Vitest).
  - `reports download progress and then assemble`.
  - `is ready after prepare`: `status` da `ready`.
  - `returns a centered ellipse mask`: la esquina es 0, el centro es 255 y el resultado es determinista.
  - `stops when aborted`: `aborted` en `prepare` y en `segment`.
  - `reads the pace from the URL`.
  - En `builds.spec.ts`: `ships the fake only in the e2e build`. Ningún archivo de `dist/` contiene `contour-fake-segmenter`, y alguno del build de pruebas sí.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/segmentation`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando, y `pnpm check` (dependency-cruiser). Esperado: PASA.
- [ ] **Paso 5:** commit `feat: interfaz Segmenter con FakeSegmenter`.

### Tarea 3: tipo y medidas por la cabecera

**Archivos:**
- Crear:
  - `src/image/sniff.ts`;
  - `src/image/dimensions.ts`;
  - `src/image/header.test.ts`;
  - `src/image/index.ts`.

**Interfaces:**
- `type PhotoType = 'jpeg' | 'png' | 'webp'`
- `sniffType(bytes: Uint8Array): PhotoType | 'heic' | null`:
  - JPEG: `FF D8 FF`;
  - PNG: `89 50 4E 47 0D 0A 1A 0A`;
  - WebP: `RIFF????WEBP`;
  - HEIC: la caja `ftyp` en el byte 4, con la marca `heic`, `heix` o `mif1`.
- `readDimensions(bytes: Uint8Array, type: PhotoType): { width: number; height: number } | null`:
  - JPEG: recorre los marcadores hasta un SOF0–SOF15, salvo DHT (C4), JPG (C8) y DAC (CC);
  - PNG: IHDR en los bytes 16–23;
  - WebP: `VP8 ` (14 bits en los bytes 26–29), `VP8L` (14 bits desde el byte 21) y `VP8X` (24 bits + 1 en los bytes 24–29).

  Si los bytes se acaban, devuelve `null`.
- `MAX_BYTES = 100 * 1000 * 1000` y `MAX_PIXELS = 50 * 1000 * 1000`. *Decisión de Claude:* 100 MB y 50 MP en unidades decimales, como se muestran.

- [ ] **Paso 1: tests que fallan**, con cabeceras armadas en el test.
  - `sniffType`:
    - reconoce cada formato;
    - el contenido manda sobre el nombre;
    - HEIC con `heic` y con `mif1`;
    - basura y menos de 12 bytes dan `null`.
  - `readDimensions`:
    - JPEG con SOF0, con SOF2 y con un APP1 de 60 KB antes del SOF;
    - PNG;
    - WebP VP8, VP8L y VP8X;
    - truncado da `null`;
    - un JPEG sin SOF da `null`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/image`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: tipo y medidas de la foto por su cabecera`.

### Tarea 4: `readPhoto` y mensajes de error

**Archivos:**
- Crear:
  - `src/image/read-photo.ts`;
  - `src/image/validate.test.ts`;
  - `src/image/read-photo.browser.test.ts`.
- Modificar: `src/image/index.ts`; `es.ts` y `en.ts` (mensajes de error).

**Interfaces:**
- `type InputError = { kind: 'unsupported-type'; heic: boolean } | { kind: 'too-large'; megapixels?: number } | { kind: 'decode-failed' }`
- `checkHeader(head: Uint8Array, size: number): Result<{ type: PhotoType; width: number; height: number }, InputError>`. Es pura y sigue el orden de la spec:
  1. tipo;
  2. `size > MAX_BYTES` da `too-large` sin megapíxeles;
  3. sin medidas da `decode-failed`;
  4. `width * height > MAX_PIXELS` da `too-large` con `megapixels` redondeados.
- `readPhoto(file: File): Promise<Result<{ bitmap: ImageBitmap; width: number; height: number; name: string }, InputError>>`:
  - `checkHeader` sobre `file.slice(0, 1 MiB)`;
  - después `createImageBitmap(file, { imageOrientation: 'from-image' })` dentro de un `try`; si lanza, `decode-failed`.
- Claves de error en el diccionario, por tipo, con un texto corto y uno completo:
  - `errorUnsupported`, `errorHeic`, `errorTooLarge` (con `{mp}`), `errorTooHeavy` (más de 100 MB), `errorDecode`;
  - `remove` ("Quitar").

  *Decisión de Claude:* `errorTooHeavy` dice "La foto pesa más de 100 MB.", porque sin megapíxeles el texto de la spec no aplica.

- [ ] **Paso 1: tests que fallan.**
  - `validate.test.ts`:
    - el orden de los chequeos;
    - 50 MP justos pasan y 50 MP + 1 píxel no;
    - 100 MB justos pasan y 1 byte más no;
    - `megapixels` redondeado (64).
  - `read-photo.browser.test.ts` (Browser Mode):
    - `decodes a PNG made on a canvas`;
    - `fails with decode-failed when the data is damaged`: un PNG con IHDR válido y datos basura.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/image && pnpm exec vitest run --project browser src/image`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: validar y decodificar la foto`.

### Tarea 5: estado de la foto y progreso

**Archivos:**
- Crear: `src/ui/photo-state.ts` y `src/ui/photo-state.test.ts`.

**Interfaces:**
- `type PhotoStatus = 'queued' | 'waiting-model' | 'processing' | 'done' | 'failed'`
- `type PhotoEvent = 'model-needed' | 'start' | 'finish' | 'fail' | 'retry' | 'redo'`
- `nextStatus(status: PhotoStatus, event: PhotoEvent): PhotoStatus`. Sigue la tabla de la spec; una transición inválida lanza un error que nombra el estado y el evento.
- `type Step = 'download' | 'prepare' | 'segment' | 'ready'` y `stepsFor(model: ModelState): Step[]`:
  - `absent` o `downloading`: los cuatro pasos;
  - `stored` o `assembling`: sin `download`;
  - `ready`: solo `segment` y `ready`.
- `overallProgress(steps: Step[], current: { step: Step; fraction: number }): number`:
  - pesos: `download` 70, `prepare` 10, `segment` 20, normalizados a los pasos presentes;
  - el resultado está entre 0 y 0,99 hasta que el paso es `ready`, que da 1.

- [ ] **Paso 1: tests que fallan.**
  - Cada transición de la tabla de la spec.
  - Transiciones inválidas, como `done` con `start`.
  - `stepsFor` con cada `ModelState`.
  - El progreso es monótono, no llega a 1 antes de `ready` y vale 1 en `ready`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/photo-state`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: estado de la foto y progreso`.

### Tarea 6: soltar, elegir, procesando y error

**Archivos:**
- Crear:
  - `src/ui/session.svelte.ts`: el estado con runas, de una sola foto;
  - `src/ui/PhotoView.svelte`: procesando, error y lista;
  - `src/ui/DropOverlay.svelte`;
  - `scripts/fixtures/photos.ts` y `test/fixtures/photos/`: fotos sintéticas JPEG, PNG y WebP de 600 × 400, generadas con el canvas de Chromium y versionadas;
  - `test/e2e/photo-input.spec.ts`.
- Modificar:
  - `src/ui/App.svelte`: muestra la pantalla vacía sin foto y `PhotoView` con foto;
  - `src/ui/DropZone.svelte`: "Elegir fotos" abre el `<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>`;
  - `src/ui/QualityList.svelte`: expone la calidad elegida con `$bindable`;
  - `es.ts` y `en.ts`: pasos, "Suelta para agregar", "Cancelar", "Empezar de nuevo" y el anuncio de progreso.

**Interfaces:**
- `createSession(deps: { readPhoto; loadSegmenter })` devuelve un objeto con runas:
  - `photo`: `{ name, status, error?, progress, steps, preview }` o `null`;
  - `add(files: FileList | File[])`: toma la primera foto;
  - `cancel()`;
  - `reset()`.

  Usa un `AbortController` por foto, y cierra los bitmaps al cancelar y al terminar.
- La vista previa es un `ImageBitmap` reducido a 1024 px de lado mayor (`createImageBitmap(bitmap, { resizeWidth | resizeHeight })`), dibujado en un `<canvas>` en `$effect`.

- [ ] **Paso 1: generar las fixtures** con `node scripts/fixtures/photos.ts`. Commit aparte: `test: fotos sintéticas para Playwright`.
- [ ] **Paso 2: tests que fallan** en `photo-input.spec.ts`, contra el build de pruebas.
  - `picks a photo and reaches ready`: `setInputFiles` con `photo.png`, se ven los pasos y termina en "Listo para descargar".
  - `drops a photo on the page`: un `DataTransfer` creado en la página con el JPEG; mientras se arrastra se ve "Suelta para agregar".
  - `ignores a drop without files`: un `DataTransfer` solo con texto deja la pantalla vacía.
  - `shows progress and cancels`: con `?fake=slow`, la barra tiene `aria-valuenow`; "Cancelar" vuelve a la pantalla vacía y la foto no reaparece después de 4 s.
  - Errores, cada uno con un `role="alert"` y "Quitar":
    - un HEIC sintético (solo la caja `ftyp`);
    - un `.jpg` que en realidad es texto;
    - un búfer de 100 MB + 1 que empieza como JPEG;
    - un PNG con IHDR de 9000 × 9000 (81 MP);
    - un PNG con IHDR válido y datos dañados.
  - `shows the file name as text`: un nombre como `<b>x</b>.png` aparece literal.
  - axe en procesando y en error, en claro y oscuro.
- [ ] **Paso 3:** `pnpm build:e2e && pnpm exec playwright test photo-input`. Esperado: FALLA.
- [ ] **Paso 4:** implementar.
  - Estilos de la spec visual: foto sobre `--surface` con `--r`, barrido de 2,2 s, barra de 6 px con `transform: scaleX()`, pasos con hecho, actual (pulso de 1,2 s) y pendiente.
  - Sin animaciones con `prefers-reduced-motion`.
- [ ] **Paso 5:** el mismo comando. Esperado: PASA, sin violaciones de la CSP ni problemas de hidratación.
- [ ] **Paso 6:** commit `feat: soltar o elegir una foto y procesarla`.

### Tarea 7: verificación y capturas
- [ ] **Paso 1:** `pnpm verify` con `systemd-run --user --scope -p MemoryMax=3G`. Esperado: verde. Lighthouse sobre `dist/` sin cambios.
- [ ] **Paso 2:** capturas de procesando, de error y de lista, en celular y escritorio, en claro y oscuro, servidas desde el build de pruebas. Un GIF del flujo con Claude in Chrome.
- [ ] **Paso 3:** actualizar `docs/specs/2026-11-29-app.md` con una nota de "Actualización": Lighthouse mide producción (decisión del usuario).
