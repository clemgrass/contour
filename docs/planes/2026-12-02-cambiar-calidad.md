# Cambiar la calidad con fotos cargadas: plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development o superpowers:executing-plans, tarea por tarea. Los pasos llevan casillas (`- [ ]`).

**Objetivo:** cambiar la calidad sin vaciar el lote, y rehacer una foto con otra calidad (issue 46).

**Arquitectura:** el lote (`batch.svelte.ts`) suma `setQuality` y `redo`. Reusa el `AbortController` por foto y el `turn` que ya invalidan la foto en curso al quitarla. La interfaz suma un chip (`QualityChip.svelte`) y un `<dialog>` (`QualityDialog.svelte`) que envuelve la `QualityList` de la pantalla vacía. App decide qué modo abre el diálogo.

**Tecnología:** Svelte 5 con runas, Vitest (Node y Browser Mode), Playwright con axe.

**Spec:** `docs/specs/2026-12-02-cambiar-calidad.md`

## Restricciones globales
- Textos exactos de la spec, en "Textos". La interfaz va en español neutro con tuteo y en inglés.
- Identificadores en inglés, comentarios en español.
- TDD: cada test se ve fallar por la razón correcta antes del código.
- El motor no se toca (`segmentation/engine/`).
- Animaciones: solo `transform` y `opacity`. Con `prefers-reduced-motion: reduce`, nada se mueve. La hoja no cambia la opacidad del texto.
- Área táctil de 44 px en el celular. Contraste AA (axe).
- `pnpm check` antes de dar algo por terminado, y `pnpm verify` antes del push.
- Procesos pesados con `systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=1G`.

## Foco de la revisión
1. **Cambiar la calidad mientras la foto en curso todavía se decodifica** (`readPhoto` sin terminar). Se espera que corra una sola vez, con la calidad nueva, sin dos decodificaciones a la vez. Test en la tarea 3.
2. **Cambiar dos veces seguidas** (Rápido → Normal → Rápido) antes de que el motor responda. Se espera un solo `segment` útil, con la última calidad. Test en la tarea 3.
3. **Rehacer una foto lista mientras otra se procesa.** La que se procesa sigue, y la rehecha va al final. Test en la tarea 3.
4. **La foto del diálogo de rehacer deja de existir.** Con el diálogo modal, la interfaz no deja quitarla, así que no hay test e2e. `redo` con un id que ya no existe no hace nada (test en la tarea 3), y el `$effect` de App cierra el diálogo.
5. **Rehacer la foto que se está mirando en el celular.** La vista pasa a "En cola" con "Quitar", sin quedar en blanco ni volver a la lista. Test en la tarea 5.

---

### Tarea 1: transiciones nuevas de la foto

**Archivos:**
- Modificar: `src/ui/photo-state.ts`
- Test: `src/ui/photo-state.test.ts`

**Interfaces:**
- Produce: `PhotoEvent` suma `'requeue'`. Transiciones nuevas: `waiting-model + requeue → queued`, `processing + requeue → queued` y `failed + redo → queued`.

- [ ] **Paso 1: tests que fallan.** En el `it.each` de transiciones válidas, agrega `['waiting-model', 'requeue', 'queued']`, `['processing', 'requeue', 'queued']` y `['failed', 'redo', 'queued']`. En el de inválidas, agrega `['queued', 'requeue']` y `['done', 'requeue']`.
- [ ] **Paso 2:** `pnpm vitest run src/ui/photo-state.test.ts`. Esperado: fallan las tres válidas nuevas (el tipo no tiene `requeue`, o la transición lanza).
- [ ] **Paso 3:** agrega `requeue` al tipo y las tres entradas a `TRANSITIONS`.
- [ ] **Paso 4:** el mismo comando. Esperado: PASS.
- [ ] **Paso 5:** commit `feat: transiciones para cambiar la calidad de una foto`.

### Tarea 2: máscara vacía solo para una calidad en el fake

**Archivos:**
- Modificar: `src/segmentation/fake/fake-segmenter.ts`
- Test: `src/segmentation/fake/fake-segmenter.test.ts`

**Interfaces:**
- Produce: `FakeOptions.empty?: readonly Quality[]`, con las calidades que devuelven `no-subject`. `?fake=empty` da `['fast', 'normal', 'detail']`, y `?fake=empty-normal` da `['normal']`.

- [ ] **Paso 1: tests que fallan.**
  - `readFakeOptions('?fake=empty')` es `{ pace: 'fast', empty: ['fast', 'normal', 'detail'] }`.
  - `readFakeOptions('?fake=empty-normal')` es `{ pace: 'fast', empty: ['normal'] }`.
  - Con `empty-normal`, `segment(..., 'normal', ...)` da `{ ok: false, error: { kind: 'no-subject' } }` y `segment(..., 'fast', ...)` da `ok: true`.
- [ ] **Paso 2:** `pnpm vitest run src/segmentation/fake`. Esperado: FAIL.
- [ ] **Paso 3:** cambia el tipo y `segment` revisa `options.empty?.includes(quality)`.
- [ ] **Paso 4:** el mismo comando, y `pnpm build:e2e && pnpm exec playwright test` de los specs que usan `?fake=empty` (`grep -rl 'fake=empty' test/e2e`). Esperado: PASS.
- [ ] **Paso 5:** commit `test: máscara vacía por calidad en FakeSegmenter`.

### Tarea 3: `setQuality` y `redo` en el lote

**Archivos:**
- Modificar: `src/ui/batch.svelte.ts`
- Test: `src/ui/batch.browser.test.ts`, en un `describe('quality')` nuevo, con los dobles que ya hay (`controlledSegmenter`, `readsByName`, `instantComposer`)

**Interfaces:**
- Consume: los eventos `requeue` y `redo` de la tarea 1.
- Produce, en el objeto que devuelve `createBatch`:
  - `setQuality(quality: Quality): void`;
  - `redo(id: number, quality: Quality): void`.

Para que los tests vean la calidad, el `segment` de `controlledSegmenter` anota también `quality`. Agrega `qualities: Quality[]` a lo que devuelve, sin cambiar `started`.

- [ ] **Paso 1: tests que fallan.**
  - `setQuality rewrites queued photos only`: con a lista, b procesándose (en `fast`) y c en cola, `setQuality('normal')` deja a con `fast`, y b y c con `normal`.
  - `restarts the photo in progress with the new quality`: b procesándose en `fast` y `setQuality('normal')`. b vuelve a `queued` y queda primera (`queuePosition` 1). El siguiente `segment` llega con `normal` para b. Si el `finish()` viejo resuelve tarde, b no pasa a `done` con ese resultado.
  - `keeps the photo in progress when the quality is the same`: `setQuality('fast')` con b en `fast`. No se aborta nada y sigue un solo `segment`.
  - `restarts once while decoding`: `readPhoto` controlado que no resuelve. `setQuality('normal')`, después resuelve la lectura. Hay un solo `segment` en curso, con `normal`, y nunca dos lecturas a la vez (contador como en los tests de `decoding`).
  - `last of two quick changes wins`: `setQuality('normal')` y `setQuality('fast')` seguidos con b en curso en `detail`. El único `segment` que termina es con `fast`.
  - `redo moves a done photo to the end with its own quality`: a lista en `fast` y b procesándose. `redo(a, 'normal')` deja a en `queued`, con `normal`, al final de `items`, con `result === null`, y el `preview` del resultado anterior cerrado (mide 0 × 0). b sigue sin abortarse.
  - `redo keeps the batch background`: con `setBackground(WHITE)` antes, a vuelve a componerse con `WHITE`.
  - `redo from no-subject`: a falla con `no-subject`, y `redo(a, 'fast')` la deja en `queued`, sin `error`.
  - `redo ignores same quality, unknown ids and other errors`: `redo(a, 'fast')` con a en `fast` no hace nada; `redo(999, 'fast')` no lanza; una foto con `decode-failed` no cambia.
- [ ] **Paso 2:** `pnpm vitest run --project browser src/ui/batch.browser.test.ts`. Esperado: FAIL, porque `setQuality` y `redo` no existen.
- [ ] **Paso 3: implementación.**
  - **`setQuality`:** la foto en curso es `runningId`. Si su calidad es otra:
    - aborta su controller;
    - `nextStatus(status, 'requeue')`, `steps = []`, `download` borrado, `move(photo, 'segment', 0)`;
    - `runningId = null`, `turn += 1`.

    Después cambia la calidad de esa foto y de toda foto en `queued`, y llama a `pump()`. Durante la decodificación la foto todavía está en `queued` con `runningId` puesto: también se aborta, y `pump()` espera a `decoding === 0`, como hoy.
  - **`redo`:** solo para `done`, o `failed` con `no-subject`, y una calidad distinta. Libera lo mismo que `retry` más `result`, `masks`, `failedWith` y `composedWith`. Pone `downloaded = false`, borra `error`, aplica `nextStatus(status, 'redo')`, mueve la foto al final y llama a `pump()`.
  - Comparte con `retry` una función `requeueAtEnd(photo)` para no repetir la liberación.
- [ ] **Paso 4:** el mismo comando, y después todo `src/ui/batch.browser.test.ts`. Esperado: PASS.
- [ ] **Paso 5:** commit `feat: cambiar la calidad del lote y rehacer una foto`.

### Tarea 4: chip y diálogo

**Archivos:**
- Crear: `src/ui/QualityChip.svelte` y `src/ui/QualityDialog.svelte`
- Modificar: `src/ui/QualityList.svelte` (prop `compact` e ids con `$props.id()`), `src/ui/i18n/es.ts` y `src/ui/i18n/en.ts`
- Test: `src/ui/QualityDialog.browser.test.ts`, con `mount` y `unmount` de Svelte y `page` de `vitest/browser`, como `App.browser.test.ts`

**Interfaces:**
- Produce:
  - `QualityChip`: props `{ lang: Lang; quality: Quality; place: 'bar' | 'content'; onopen: () => void }`. Es un `<button aria-haspopup="dialog">` con el texto `Calidad: {nombre}`. Con `place: 'bar'` se oculta (`display: none`) bajo 768 px, y con `'content'` desde 768 px.
  - `QualityDialog`: props `{ lang: Lang; recommended: Quality; current: Quality; redoName?: string; onchoose: (quality: Quality) => void; onclose: () => void }`.
    - Al montarse llama a `showModal()`.
    - Sin `redoName` es el modo global: título "Calidad" y botón "Usar esta calidad". Con `redoName`, título `Rehacer «{name}» con…` y botón "Rehacer".
    - El botón principal se desactiva mientras la elegida sea `current`.
    - "Cancelar", Esc o un clic fuera del panel cierran sin elegir.
    - Elegir llama a `onchoose`, cierra y después llama a `onclose`. El evento `close` del `<dialog>` siempre termina en `onclose`.
  - `QualityList`: prop `compact?: boolean`. Con `true` no pasa a tarjetas desde 768 px. Ids `{uid}-label` y `{uid}-note`, y `name={uid}`.
  - Claves i18n nuevas: `qualityChip`, `qualityApply`, `redoTitle`, `redo`, `redoWith` y `redoOther`, con los textos exactos de la spec, "Textos".
- [ ] **Paso 1: tests que fallan.**
  - `opens as a modal with the current quality checked`: el diálogo está `open` y el radio de `current` marcado.
  - `applies only with the button`: marca otro radio, `onchoose` no se llama; toca "Usar esta calidad", `onchoose('normal')` y `onclose` se llaman una vez.
  - `disables the button for the current quality`.
  - `Escape closes without choosing`: `onclose` sí, `onchoose` no.
  - `redo mode shows the photo name`: con `redoName: 'a.png'`, el título es `Rehacer «a.png» con…` y el botón "Rehacer".
- [ ] **Paso 2:** `pnpm vitest run --project browser src/ui/QualityDialog.browser.test.ts`. Esperado: FAIL, porque el componente no existe.
- [ ] **Paso 3: implementación.**
  - **Estilo de la hoja** (bajo 768 px): `margin: auto auto 0`, todo el ancho y esquinas superiores `--r`. Alto máximo `85dvh`, con scroll interno. Entra con `transform: translateY(16px) → 0` en `--dur-base`, y sin animación con movimiento reducido.
  - **Panel** (desde 768 px): `width: 360px`.
    - En el modo global, `position: fixed`, con `top: 56px` y `right: var(--gutter)`, bajo el chip.
    - En el modo rehacer, centrado (`margin: auto`), porque el botón que lo abre no está en la barra.
  - **Fondo:** `::backdrop` con `rgb(0 0 0 / 35%)`.
  - **Textos:** en las dos lenguas, como la tabla de la spec.
- [ ] **Paso 4:** el mismo comando, y `pnpm vitest run src/ui` para el i18n (las claves deben estar en los dos idiomas). Esperado: PASS.
- [ ] **Paso 5:** commit `feat: chip y diálogo de calidad`.

### Tarea 5: conectar en la app

**Archivos:**
- Modificar: `src/ui/App.svelte`, `src/ui/TopBar.svelte`, `src/ui/PhotoView.svelte`, `src/ui/BatchList.svelte` y `src/ui/ResultView.svelte`
- Crear: `test/e2e/quality-change.spec.ts`

**Interfaces:**
- Consume: `batch.setQuality`, `batch.redo` (tarea 3), `QualityChip` y `QualityDialog` (tarea 4).
- Produce:
  - App guarda `let dialog = $state<null | { kind: 'global' } | { kind: 'redo'; id: number }>(null)`. Al elegir:
    - en el modo global, `quality = q` y `batch.setQuality(q)`;
    - en el modo rehacer, `batch.redo(id, q)`.
  - Si la foto del modo rehacer deja de existir, `dialog = null` con un `$effect`.
  - `TopBar` recibe `chip?: Snippet`, y App lo pasa solo con fotos cargadas.
  - `PhotoView` y `BatchList` reciben `chip?: Snippet`.
    - En `PhotoView`, una fila arriba con "‹ Lote" a la izquierda, si está, y el chip a la derecha.
    - En `BatchList`, el chip va en `.head`, a la derecha del resumen.
  - `ResultView` recibe `onredo?: () => void` y muestra "Rehacer con…" (secundario) entre "Descargar PNG" y "Quitar".
  - El bloque de error de `PhotoView` suma "Rehacer con otra calidad" con `no-subject`, antes de "Quitar".
- [ ] **Paso 1: tests que fallan** en `test/e2e/quality-change.spec.ts`. Sigue el estilo de `batch.spec.ts`, con axe en cada estado nuevo (diálogo abierto en los dos modos).
  - Escritorio y celular: `the chip opens the quality dialog and Escape returns focus`.
    - Chip "Calidad: Normal". En el celular el chip visible es el del contenido, y en escritorio el de la barra: busca el que está visible.
    - Esc cierra el diálogo y el foco vuelve al chip.
  - `changing the quality restarts the photo in progress`, con `?fake=slow` y dos fotos.
    - Mientras a dice "Descargando la calidad Normal", cambia a Rápido.
    - Los pasos pasan a nombrar Rápido y el chip dice "Calidad: Rápido".
    - Las dos terminan (`allReady`).
  - `redo with another quality`: una foto lista, "Rehacer con…", elige Máximo detalle y "Rehacer". La foto termina lista otra vez, y el fondo elegido antes se mantiene (el radio del fondo sigue marcado).
  - `redo from no-subject`, con `?fake=empty-normal`.
    - Una foto en Normal da el mensaje de máscara vacía.
    - "Rehacer con otra calidad" con Rápido termina en "Descargar PNG".
  - Celular: `redo the open photo shows it queued`. Con dos fotos listas, abre una y la rehace con `?fake=slow`. La vista muestra la foto en proceso o en cola con "Quitar" o "Cancelar", no la lista.
- [ ] **Paso 2:** `pnpm build:e2e && pnpm exec playwright test test/e2e/quality-change.spec.ts --project desktop --project mobile`. Esperado: FAIL, porque no hay chip.
- [ ] **Paso 3:** conecta según "Produce". Por el CLS, el chip de la barra aparece con las fotos, cuando la pantalla ya cambia entera.
- [ ] **Paso 4:** el mismo comando, y `test/e2e/batch.spec.ts`, `result.spec.ts`, `save-model.spec.ts` y `save-one.spec.ts`, que comparten pantallas. Esperado: PASS.
- [ ] **Paso 5:** commit `feat: cambiar la calidad y rehacer desde la interfaz`.

### Tarea 6: motor real, documentos y recorrido

**Archivos:**
- Modificar: `test/e2e/engine/engine.spec.ts` y `docs/specs/2026-11-29-app.md` (la línea "Rápido no cuenta, porque queda cargado como respaldo")

- [ ] **Paso 1: test** en `engine.spec.ts`, `switching from Rápido to Normal mid-download finishes`.
  - `page.route('**/modelo/**')` retrasa cada respuesta 500 ms (`setTimeout` y `route.continue()`).
  - Elige Rápido y una foto. Con "Descargando la calidad Rápido" visible, el chip pasa a Normal.
  - Esperado: "Descargar PNG" visible con `DONE`.
- [ ] **Paso 2:** con el límite de memoria, `systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=1G pnpm exec playwright test --project engine -g "mid-download"`. Esperado: PASS (la funcionalidad ya existe; si falla, es un bug y se depura).
- [ ] **Paso 3:** en `docs/specs/2026-11-29-app.md`, reemplaza "Rápido no cuenta, porque queda cargado como respaldo." por "El worker tiene una sesión a la vez (ADR 0024: sin respaldo automático)." Agrega una línea en "Rehacer" que remita a `docs/specs/2026-12-02-cambiar-calidad.md`.
- [ ] **Paso 4:** `pnpm check`. Esperado: sin errores.
- [ ] **Paso 5:** recorrido con Claude in Chrome sobre el build de pruebas (`pnpm exec vite preview --outDir node_modules/.contour-e2e --port 4173`), a 1280 px y a 390 px:
  - el chip;
  - el diálogo en los dos modos;
  - el cambio con una foto en curso;
  - "Rehacer con…".
- [ ] **Paso 6:** commit `test: cambiar de calidad a mitad de la descarga con el motor real`, más los documentos.
