# Normal y Máximo detalle, y guardar el modelo a pedido: plan de implementación (issue 51)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** sumar Normal y Máximo detalle con el motor real, guardar el modelo solo si la persona lo pide, y avisar cuando la máscara sale vacía.

**Arquitectura:**
- `model/fp16.ts` convierte los pesos.
- `model-store` arma `gzip-shuffle16`, guarda en memoria los trozos de la visita y escribe en OPFS solo con "Guardar".
- El worker tiene una sola sesión a la vez y revisa la cobertura de la máscara.
- La interfaz muestra la pregunta en `SaveModelPrompt` y recuerda la respuesta con `prefs.ts`.

**Herramientas:** onnxruntime-web 1.31.1 (`externalData`), Svelte 5, Vitest (Node y Browser Mode), Playwright.

**Spec:** `docs/specs/2026-11-30-normal-y-detalle.md`. ADR 0023 y 0024.

## Restricciones globales
- **Una sola sesión de ORT en memoria,** de cualquier calidad.
- **Sin "Guardar":** `cache: 'no-store'`, sin leer ni escribir OPFS, y lo que quedó en OPFS se borra al iniciar.
- **Máscara vacía:** menos del 0,2 % de los píxeles con alfa ≥ 128 (`EMPTY_SHARE = 0.002`) da `no-subject`.
- **La respuesta** se guarda con `prefs.ts`, con la clave `contour:save-model` y el valor `yes` o `no`, el mismo formato que `contour:theme`. Reemplaza el `contour-save-model` de la spec.
- **Tamaños de la pregunta:** salen del manifiesto, nunca de un texto fijo.
- **Textos** en `es` y `en`, con los de la ADR 0023 y la 0024 tal cual.
- **Procesos pesados** con `systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=1G`.
- Los commits terminan con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Normal → Máximo detalle → Normal en una visita:** los pesos no se vuelven a bajar, y nunca hay dos sesiones. Test de memoria en la tarea 2.
2. **"Guardar" después de que terminó la descarga:** lo que está en memoria se escribe en OPFS. Test en la tarea 2.
3. **`localStorage` que lanza** (Safari en privado): la pregunta funciona y la respuesta vale solo para esta visita. Test en la tarea 5.
4. **Un modelo que quedó en OPFS del #50 sin que nadie lo pidiera:** se borra al iniciar si no hay "Guardar". Test en la tarea 2.
5. **Valores fp16 especiales** (subnormales, −0, NaN): la conversión en JS da lo mismo que `Float16Array`. Test en la tarea 1.

---

### Tarea 1: plan y conversión de fp16

**Archivos:**
- Crear: `src/model/fp16.ts`, `fp16.test.ts` y `fp16.browser.test.ts`.
- Modificar: `src/model/index.ts`.

**Interfaces:**
- Produce:
  - `fp16ToFp32Js(bytes: Uint8Array): Float32Array`, bit a bit y little-endian;
  - `fp16ToFp32(bytes: Uint8Array): Float32Array`, que usa `Float16Array` si existe y si no la de JS.
  - Las dos lanzan `RangeError` con largo impar.

- [ ] **Paso 1:** commit del plan, `docs: plan de Normal y Máximo detalle`.
- [ ] **Paso 2: tests que fallan.**
  - Node, con `fp16ToFp32Js` sobre bytes little-endian:
    - `0x3C00` → 1;
    - `0x0001` → 5.960464477539063e-8;
    - `0x8000` → −0 (`Object.is`);
    - `0x7C00` → Infinity;
    - `0xFC00` → −Infinity;
    - `0x7E00` → NaN;
    - `0x7BFF` → 65504;
    - largo 3 → `RangeError`.
  - Browser: para los 65.536 valores, `fp16ToFp32Js` y `new Float32Array(new Float16Array(buffer))` dan lo mismo (`Object.is`, o los dos NaN).
- [ ] **Paso 3:** `pnpm exec vitest run --project node src/model/fp16` y `--project browser src/model/fp16`. Esperado: FALLA.
- [ ] **Paso 4:** implementar y exportar `fp16ToFp32` por `src/model/index.ts`.
- [ ] **Paso 5:** los mismos comandos. Esperado: PASA.
- [ ] **Paso 6:** commit `feat: conversión de fp16 a fp32 que conserva los subnormales`.

### Tarea 2: `model-store`, pesos y guardado a pedido

**Archivos:**
- Modificar: `src/segmentation/engine/model-store.ts` y `model-store.browser.test.ts`.

**Interfaces:**
- Consume: `unshuffle16` de `src/model`.
- Produce:
  - `load` arma también `gzip-shuffle16` (gunzip, `unshuffle16` y SHA-256 del archivo fp16). Busca cada trozo:
    1. en la memoria de la visita;
    2. en OPFS, si `keep` es `true`;
    3. en la red, con `cache: 'no-store'` si `keep` no es `true`.
  - `setKeep(keep: boolean | null): Promise<void>`. Con `true` escribe en OPFS lo que está en memoria; con `false` o `null` no escribe nada. El valor inicial es `null`.
  - `stored()` devuelve `[]` si `keep` no es `true`.
  - `clear()` sigue igual; el worker lo llama al iniciar si `keep` no es `true`.
- **La memoria de la visita** es un `Map` por nombre de trozo, guardado ya verificado.

- [ ] **Paso 1: tests que fallan,** con el fixture de la tarea 5 del #50 más un archivo `gzip-shuffle16`:
  - `assembles a gzip-shuffle16 file`;
  - `keeps the chunks in memory for the visit`: un segundo `load` no llama a `fetch` (foco 1);
  - `fetches with no-store and leaves OPFS empty until keep`;
  - `writes the chunks in memory when keep turns true`: `load`, después `setKeep(true)`, y OPFS tiene los trozos (foco 2);
  - `fetches with the normal cache once keep is true`;
  - `does not read OPFS without keep`: con trozos en OPFS y `keep` en `null`, baja de la red;
  - los tests del #50 que leen o escriben OPFS llaman antes a `setKeep(true)`.
- [ ] **Paso 2:** `pnpm exec vitest run --project browser src/segmentation/engine/model-store`. Esperado: FALLAN los nuevos.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: el modelo vive en la memoria de la visita y se guarda a pedido`.

### Tarea 3: BiRefNet y máscara vacía

**Archivos:**
- Crear: `src/segmentation/engine/birefnet.ts`, `birefnet.test.ts`, `coverage.ts` y `coverage.test.ts`.

**Interfaces:**
- Produce:
  - `BIREFNET_SIZE: Record<'normal' | 'detail', number> = { normal: 512, detail: 1024 }`;
  - `toBirefnetTensor(rgba: Uint8ClampedArray, size: number): Float32Array`, en NCHW con media `[0.485, 0.456, 0.406]` y desviación `[0.229, 0.224, 0.225]`;
  - `logitsToMask(logits: Float32Array, size: number): Mask`, con sigmoid y `round(· 255)`;
  - `EMPTY_SHARE = 0.002`;
  - `isEmptyMask(mask: Mask): boolean`: la fracción de píxeles con alfa ≥ 128 es menor que `EMPTY_SHARE`.
- La función `inputSize(quality, width, height)` vive en `remote-segmenter.ts` (tarea 4): MODNet para `fast` y un cuadrado de `BIREFNET_SIZE` para las otras.

- [ ] **Paso 1: tests que fallan:**
  - `toBirefnetTensor` de un píxel `[255, 0, 128, 255]` con tamaño 1: `[(1 − 0.485)/0.229, (0 − 0.456)/0.224, (128/255 − 0.406)/0.225]` a 5 decimales; con un buffer de otro tamaño, `RangeError`;
  - `logitsToMask([0, 100, −100, 2], 2)` → `alpha [128, 255, 0, 225]` (sigmoid(2) · 255 = 224,6), con ancho y alto 2;
  - `isEmptyMask`: en una máscara de 10.000 píxeles, 19 en 255 → `true` y 21 → `false`; un píxel en 127 no cuenta.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/segmentation/engine/birefnet src/segmentation/engine/coverage`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: entrada y salida de BiRefNet y máscara vacía`.

### Tarea 4: contrato, worker y Segmenter remoto

**Archivos:**
- Modificar:
  - `src/segmentation/types.ts`, `index.ts` y `fake/fake-segmenter.ts` con su test;
  - `engine/protocol.ts`, `engine.worker.ts`, `remote-segmenter.ts`, `test-engine.worker.ts` y `remote-segmenter.browser.test.ts`.

**Interfaces:**
- `types.ts`:
  - `SegmentError['kind']` suma `'no-subject'`;
  - `Segmenter` suma `keepStored(keep: boolean): void`.
- `index.ts`:
  - `loadSegmenter(options: { keep: boolean | null })`;
  - `downloadBytes(quality: Quality): number`, la suma de los trozos de sus archivos según `MANIFEST`.
- `protocol.ts`:
  - pedidos: `{ type: 'init'; keep: boolean | null }` y `{ type: 'keep'; keep: boolean }`;
  - el worker espera `init` antes de `hello`, y con `keep` distinto de `true` llama a `store.clear()` (foco 4).
- `createRemoteSegmenter(options: { keep: boolean | null; makeWorker?: () => Worker })`: manda `init` apenas crea el worker, también cuando lo reemplaza después de una caída.
- **Worker:**
  - `prepare` de `normal` o `detail` carga el grafo y los pesos, pasa los pesos con `fp16ToFp32` y crea la sesión con `externalData: [{ path: 'pesos.bin', data: new Uint8Array(fp32.buffer) }]`;
  - antes de crear una sesión, libera la que haya, de cualquier calidad;
  - `segment` usa MODNet o BiRefNet según la calidad, y si `isEmptyMask` da verdadero, devuelve `no-subject`.
- **`FakeSegmenter`:**
  - `keepStored` no hace nada;
  - `?fake=empty` hace que `segment` devuelva `{ ok: false, error: { kind: 'no-subject' } }`.

- [ ] **Paso 1: tests que fallan:**
  - remote:
    - `sends init with keep before anything else`;
    - `keepStored sends keep`;
    - `segment sends a square bitmap for Normal`: una foto de 2000×1000 llega como 512×512;
    - `passes no-subject through`;
  - fake: `?fake=empty` da `no-subject`;
  - `downloadBytes('fast')` es la suma de los trozos de MODNet, y la de `normal` es la de `graph512` más `weights`.
- [ ] **Paso 2:** `pnpm exec vitest run --project browser src/segmentation` y `--project node src/segmentation`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** los mismos comandos y `pnpm check`. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: Normal y Máximo detalle en el worker del motor`.

### Tarea 5: interfaz

**Archivos:**
- Crear:
  - `src/ui/SaveModelPrompt.svelte`;
  - `src/ui/save-model.ts` y su test, para leer y escribir la respuesta.
- Modificar:
  - `src/ui/prefs.ts` (`PrefKey` suma `'contour:save-model'`);
  - `batch.svelte.ts`, `errors.ts` y su test;
  - `App.svelte`, `QualityList.svelte` y `quality.ts`;
  - `i18n/{es,en}.ts`;
  - `test/e2e/builds.spec.ts`.
- Borrar: `src/ui/features.ts`.
- Crear: `test/e2e/save-model.spec.ts`.

**Interfaces:**
- `readSaveModel(storage?): boolean | null` y `writeSaveModel(keep: boolean, storage?): void`.
- `PhotoError` suma `{ kind: 'no-subject' }`. `photoErrorMessage` da el texto de la ADR 0024.
- El lote:
  - pasa el `no-subject` del motor a la foto;
  - `retry` no aplica a `no-subject`;
  - expone `downloading: boolean`, verdadero mientras alguna foto baja la calidad.
- `App`:
  - carga el motor con `keep: readSaveModel()`;
  - muestra `SaveModelPrompt` si `downloading` y no hay respuesta;
  - al responder, llama a `writeSaveModel` y a `segmenter.keepStored`.

  Para lo último, el lote expone `keepStored(keep)`, que lo pasa al motor cargado.
- `SaveModelPrompt`: `{ lang, quality, bytes, onanswer: (keep: boolean) => void }`. Es una región con nombre "Guardar la calidad", `aria-live="polite"` y los textos de la ADR 0023. Los MB se redondean a entero.

- [ ] **Paso 1: tests que fallan:**
  - `save-model.test.ts`:
    - lee `yes` → `true`, `no` → `false` y nada → `null`;
    - con un storage que lanza, lee `null` y escribir no lanza (foco 3);
  - `errors.test.ts`: el mensaje de `no-subject` en `es` y `en`;
  - `save-model.spec.ts`, build de pruebas, en escritorio y celular:
    - `asks once while the first quality downloads, without blocking`: la pregunta se ve con `?fake=slow` y la foto llega a "Lista" sin responder;
    - `remembers No guardar after a reload`;
    - `shows the no-subject message without retry`: con `?fake=empty`;
    - axe sin violaciones con la tarjeta a la vista;
  - `builds.spec.ts`: producción no tiene "Muy pronto" ni radios desactivados.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui` y `pnpm build && pnpm build:e2e && pnpm exec playwright test save-model builds`. Esperado: FALLA.
- [ ] **Paso 3:** implementar. Quitar `AVAILABLE_QUALITIES`, la prop `available` y "Muy pronto" de la lista de calidad.
- [ ] **Paso 4:** los mismos comandos y la suite e2e completa. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: pregunta para guardar la calidad y aviso de máscara vacía`.

### Tarea 6: motor real con Normal en Playwright

**Archivos:**
- Modificar: `scripts/fixtures/photos.ts`, que suma `test/fixtures/photos/empty.png` (un degradado sin sujeto, de 600 × 400); `test/e2e/engine/engine.spec.ts`.

- [ ] **Paso 1: tests que fallan,** con `test.describe.configure({ mode: 'serial' })` por memoria:
  - `removes the background with Normal`: se elige Normal y `figure.png` llega a "Lista" (timeout de 120 s);
  - `an image without a subject shows no-subject`: con Normal y `empty.png`;
  - `Guardar keeps the quality for the next visit`: se toca "Guardar"; OPFS tiene los trozos; al recargar, no hay peticiones a `/modelo/`;
  - `No guardar leaves nothing stored`: se toca "No guardar"; OPFS queda vacío; al recargar, la pregunta no vuelve y sí hay peticiones a `/modelo/`;
  - los tests del #50 que esperaban OPFS sin preguntar se ajustan: tocan "Guardar".
- [ ] **Paso 2:** `pnpm build && pnpm exec playwright test --project engine`. Esperado: FALLA solo lo nuevo.
- [ ] **Paso 3:** ajustar.
- [ ] **Paso 4:** la suite completa con el límite de memoria. Esperado: PASA.
- [ ] **Paso 5:** commit `test: Normal y el guardado a pedido con el motor real`.

### Tarea 7: verificación y cierre
- [ ] **Paso 1:** Máximo detalle a mano, en Chrome con Claude in Chrome sobre `vite preview` de `dist/`. Anotar el tiempo y que la foto termina.
- [ ] **Paso 2:** `pnpm verify` con el límite de memoria.
- [ ] **Paso 3:** capturas en escritorio (Claude in Chrome) y celular (Playwright headless):
  - la lista de calidad sin "Muy pronto";
  - la pregunta;
  - el resultado con Normal;
  - el mensaje de máscara vacía.
- [ ] **Paso 4:** revisión final con un revisor nuevo.
- [ ] **Paso 5:** título y cuerpo del PR para el usuario, con la prueba en un celular real sobre el preview.
