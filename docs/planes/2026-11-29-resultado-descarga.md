# Resultado, fondo y descarga: plan de implementación (issue 38)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** cuando la foto queda lista, mostrar el antes y el después, cambiar el fondo, descargar el PNG a la resolución original y sin metadatos, y avisar al salir si falta descargarla.

**Arquitectura:**
- La composición vive en `image/`, con funciones que corren en un worker.
- La sesión guarda el `File` y la máscara, y pide composiciones.
- `ResultView` muestra el resultado.

**Spec:** `docs/specs/2026-11-29-resultado-descarga.md`. También `docs/specs/2026-11-29-app.md` ("Fondo", "Salida", "Salir de la página"), la spec visual ("Antes y después", "Muestras de fondo") y la ADR 0012.

## Restricciones globales
- **Fuera del hilo principal:** componer y codificar ocurren en el worker. En el hilo principal solo se dibujan las vistas previas.
- **Memoria:**
  - cada `ImageBitmap` se cierra una vez;
  - las URL de `Blob` se revocan después de usarlas;
  - el worker cierra su bitmap completo al terminar.
- **Zonas, CSP, hidratación y textos:** igual que en los planes anteriores. El `clip-path` y la posición del deslizador van por CSSOM (`style:`), nunca en el HTML del prerender.
- Los commits terminan con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Una foto con orientación EXIF 6 (girada):** el PNG mide alto × ancho como se ve, no como viene guardada. Test en la tarea 2, con un JPEG sintético que trae el tag de orientación.
2. **Cambiar el fondo dos veces seguidas:** gana la última, y no queda una composición vieja encima. Test en la tarea 3.
3. **Descargar dos veces:** la segunda también funciona y las URL se revocan. Test en la tarea 4.
4. **"Otro color" con un color muy claro sobre la página clara:** la muestra se distingue por su borde `--control`. Se revisa en las capturas.
5. **Salir durante el procesamiento:** también avisa. Test en la tarea 4.

---

### Tarea 1: nombre del archivo y textos

**Archivos:**
- Crear: `src/ui/result-name.ts` y `src/ui/result-name.test.ts`.
- Modificar: `es.ts` y `en.ts`, con estas claves:
  - `before` y `after` ("Antes" / "Después");
  - `compareLabel` ("Comparar antes y después");
  - `backgroundLegend` ("Fondo");
  - `bgTransparent`, `bgWhite`, `bgBlack`, `bgLight` y `bgCustom` ("Transparente", "Blanco", "Negro", "Gris claro", "Otro color");
  - `download` ("Descargar PNG");
  - `resultSuffix` ("sin-fondo" / "no-background").

**Interfaces:**
- `resultFileName(name: string, lang: Lang): string`. Quita la última extensión si hay un punto que no está al inicio, y agrega `-${resultSuffix}.png`.

- [ ] **Paso 1: tests que fallan.**
  - `foto.jpg` da `foto-sin-fondo.png`, y en inglés, `foto-no-background.png`.
  - `a.b.png` da `a.b-sin-fondo.png`.
  - `foto` da `foto-sin-fondo.png`.
  - `.png` da `.png-sin-fondo.png`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/result-name test/font`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: nombre del PNG y textos del resultado`.

### Tarea 2: componer en un worker

**Archivos:**
- Crear:
  - `src/image/compose.ts`, con las funciones puras sobre `OffscreenCanvas`;
  - `src/image/compose.worker.ts`;
  - `src/image/composer.ts`, con la API del hilo principal;
  - `src/image/compose.browser.test.ts`.
- Modificar: `src/image/index.ts`.

**Interfaces:**
- `type Background = { kind: 'transparent' } | { kind: 'color'; color: string }`. El color es `#rrggbb`.
- `type MaskData = { width: number; height: number; alpha: Uint8ClampedArray }`. Es la misma forma que `Mask` de `segmentation`; `image` no importa `segmentation`.
- `composeOnto(photo: ImageBitmap, mask: MaskData, background: Background): OffscreenCanvas`:
  - el canvas mide lo que mide la foto;
  - la máscara se escala con suavizado `high`;
  - la foto se recorta con `destination-in` y el color se pinta con `destination-over`.
- `encodePng(canvas: OffscreenCanvas): Promise<Blob>`.
- `shrink(canvas: OffscreenCanvas, maxSide: number): ImageBitmap`.
- `createComposer(): { compose(file: File, mask: MaskData, background: Background, previewMax: number): Promise<Result<{ png: Blob; preview: ImageBitmap; width: number; height: number }, { kind: 'unexpected' }>>; dispose(): void }`:
  - un worker por composer;
  - una promesa por pedido, con su `id`;
  - el worker decodifica con `createImageBitmap(file, { imageOrientation: 'from-image' })`, compone, codifica, reduce, cierra lo suyo y transfiere la vista previa.

- [ ] **Paso 1: tests que fallan** (Browser Mode). La foto es de 100 × 60 y la máscara una elipse de 20 × 20.
  - `paints exact white outside the subject`: el píxel (0, 0) es `[255, 255, 255, 255]`.
  - `paints exact black outside the subject`.
  - `keeps the outside transparent and the center opaque`.
  - `keeps the size of the photo`.
  - `encodes a PNG with only IHDR, IDAT and IEND`: el origen es un JPEG del canvas al que se le inyecta un APP1 `Exif` con un tag de GPS.
  - `follows the EXIF orientation`: un JPEG de 100 × 60 con orientación 6 da un PNG de 60 × 100.
  - `composes through the worker`: `createComposer().compose(...)` devuelve un PNG y una vista previa de 50 px de lado mayor (con `previewMax` = 50).
- [ ] **Paso 2:** `pnpm exec vitest run --project browser src/image/compose`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando y `pnpm check`. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: componer el PNG en un worker`.

### Tarea 3: la sesión compone y recompone

**Archivos:**
- Modificar:
  - `src/ui/session.svelte.ts`;
  - `src/ui/session.browser.test.ts`.

**Interfaces:**
- `SessionDeps` suma `createComposer`.
- `CurrentPhoto` suma `background: Background`, `composing: boolean` y `downloaded: boolean`.
- La sesión expone `result: { png: Blob; preview: ImageBitmap } | null` (con `$state.raw`), `setBackground(background)`, `markDownloaded()` y `hasUnsaved`:
  - `hasUnsaved` es `true` si hay una foto en `queued`, `waiting-model` o `processing`, o en `done` sin descargar.
- Después de `segment`, la sesión compone con el fondo actual (transparente por defecto) y recién entonces pasa a `done`.
- `setBackground`:
  - recompone con el mismo `File` y la misma máscara;
  - si llega otra antes de terminar, la vieja se descarta;
  - cierra la vista previa anterior al reemplazarla;
  - vuelve `downloaded` a `false`.
- `clear()` también libera el resultado y el composer.

- [ ] **Paso 1: tests que fallan**, con un composer falso que cuenta sus llamadas.
  - `composes before marking the photo done`.
  - `recomposes on a new background and keeps the last one`: dos `setBackground` seguidos; el resultado final es del segundo y la primera vista previa queda cerrada.
  - `knows when there is something unsaved`: en proceso, lista sin descargar y lista descargada.
  - `releases the result on clear`.
- [ ] **Paso 2:** `pnpm exec vitest run --project browser src/ui/session`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: la sesión compone el resultado y cambia el fondo`.

### Tarea 4: antes y después, fondo, descarga y aviso al salir

**Archivos:**
- Crear:
  - `src/ui/ResultView.svelte`;
  - `src/ui/Backgrounds.svelte`;
  - `test/e2e/result.spec.ts`.
- Modificar:
  - `src/ui/PhotoView.svelte`: con `done`, muestra `ResultView`;
  - `src/ui/App.svelte`: `beforeunload` con `session.hasUnsaved`;
  - `test/e2e/photo-input.spec.ts`: "Listo para descargar" pasa a ser el resultado.

**Interfaces:**
- `ResultView` recibe `lang`, `photo`, `before` (la vista previa original), `result`, `onbackground`, `ondownload` y `onclear`.
- `Backgrounds` recibe `lang`, `value: Background` y `onchange`.

- [ ] **Paso 1: tests que fallan** en `result.spec.ts`, contra el build de pruebas.
  - `shows before and after with the slider at 50`: un `slider` "Comparar antes y después" con valor 50, y las etiquetas.
  - `moves the slider with the keyboard`: `ArrowRight` lo deja en más de 50.
  - `changes the background`: elegir "Blanco" deja el radio marcado y la vista previa compuesta se vuelve a dibujar (`data-background="#ffffff"`).
  - `downloads the PNG`:
    - el evento `download` trae `photo-sin-fondo.png`;
    - el archivo empieza con la firma PNG y su IHDR mide 600 × 400;
    - una segunda descarga también funciona.
  - `warns before leaving with an unsaved photo`: `page.close({ runBeforeUnload: true })` dispara un diálogo `beforeunload`.
  - `does not warn after downloading`.
  - `warns while processing`: con `?fake=slow`.
  - axe en el resultado, en claro y oscuro.
- [ ] **Paso 2:** `pnpm build:e2e && pnpm exec playwright test result photo-input`. Esperado: FALLA.
- [ ] **Paso 3:** implementar con los estilos de la spec visual:
  - el tirador con `0 2px 10px rgb(0 0 0 / 28%)`;
  - el damero de 14 px con `--check-a` y `--check-b`;
  - las muestras de 28 px con borde `--control`, y la elegida con el anillo `0 0 0 2px var(--bg), 0 0 0 4px var(--link)`.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: antes y después, fondo y descarga del PNG`.

### Tarea 5: verificación, spec de la app y capturas
- [ ] **Paso 1:** `pnpm verify` con `systemd-run --user --scope -p MemoryMax=3G`. Esperado: verde.
- [ ] **Paso 2:** en `docs/specs/2026-11-29-app.md` ("Salida"), una nota de "Actualización" con la decisión del PNG RGBA.
- [ ] **Paso 3:** capturas del resultado en celular y escritorio, en claro y oscuro, con cada fondo, y un GIF del flujo completo hasta la descarga.
- [ ] **Paso 4:** commit `docs: PNG RGBA opaco en la spec de la app`.
