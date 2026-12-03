# Progreso del motor (52b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la espera se vea honesta y más corta: un estado propio mientras la foto se abre, el tiempo de este equipo en la barra y en la lista de calidades, y la calidad guardada preparada antes de elegir la foto.

**Architecture:**
- El estado `opening` entra a la tabla de `photo-state.ts`.
- El lote (`batch.svelte.ts`) pone `opening` al darle el turno a una foto, mide "Quitando el fondo" y guarda las últimas 5 medidas por calidad. El cálculo es puro, en `timing.ts`.
- `batch.warmUp(quality)` carga el motor y prepara una calidad `stored`. La llaman App al arrastrar archivos y los botones que abren el selector.

**Tech Stack:** Svelte 5 (runes), TypeScript, Vitest (Node y Browser Mode), Playwright.

**Spec:** `docs/specs/2026-12-02-progreso-motor.md` (y "Calidad", "Estados" y "Pasos que se muestran al procesar" de `docs/specs/2026-11-29-app.md`).

## Global Constraints

- Textos de la interfaz en español neutro con tuteo y en inglés. Identificadores en inglés, comentarios en español.
- Textos exactos:
  - estado nuevo: "Abriendo la foto…" / "Opening photo…";
  - tiempo medido: "unos 6 s aquí" / "about 6 s here"; con 1 s: "1 s aprox. aquí" / "about 1 s here";
  - sin medidas, el tiempo de hoy: "unos 4 s" / "about 4 s", "1 s aprox." / "about 1 s".
- El promedio vale solo para la visita: nada nuevo en `localStorage` ni en OPFS.
- Se mide solo `segment`. Por calidad, las últimas 5 fotos que llegaron a `done`. Una foto quitada, reiniciada o fallida no cuenta.
- Preparar antes nunca baja una calidad `absent`, y un fallo al preparar antes no muestra nada.
- Sin dependencias nuevas y sin tocar la CSP. El motor sigue cargándose con `import()` al primer uso: abrir el selector o arrastrar cuenta como uso.
- La interfaz solo importa de `segmentation/` por `segmentation/index.ts` (dependency-cruiser).
- TDD: cada test se ve fallar por la razón correcta antes del código.

## Review Focus

1. **Foto atascada en `opening`:** cada salida de `process` durante `opening` deja la foto en otro estado o fuera del lote: decodificación fallida → `failed`, motor nulo → `failed` o en pausa, cambio de calidad → `queued`. La cola sigue con la próxima.
2. **Medida de una foto reiniciada a mitad:** si cambia la calidad mientras se quita el fondo, ese tiempo no entra al promedio.
3. **Preparar antes que falla:** no cambia ninguna foto, no pausa y no muestra la nota de espacio. La próxima foto vuelve a preparar y muestra su error normal.
4. **Gesto repetido antes de que cargue el motor:** dos `warmUp` seguidos cargan el motor una vez y preparan una vez.
5. **Medida con la calidad de la foto, no la del chip:** una foto rehecha con Rápido mide en Rápido.

Cada uno tiene su test en la tarea 3 o 4.

---

### Task 1: estado `opening` en la tabla

**Files:**
- Modify: `src/ui/photo-state.ts`, `src/ui/batch.ts`
- Test: `src/ui/photo-state.test.ts`, `src/ui/batch.test.ts`

**Interfaces:**
- Produces:
  - `PhotoStatus` suma `'opening'`; `PhotoEvent` suma `'open'`.
  - Transiciones:
    - `queued: { open: 'opening' }`;
    - `opening: { 'model-needed': 'waiting-model', start: 'processing', requeue: 'queued' }`.
  - `nextQueued` cuenta `opening` como ocupada.
  - `queued` sigue aceptando `model-needed` y `start` hasta la tarea 3, que los quita. Así cada commit deja los tests en verde.

- [ ] **Step 1: tests que fallan**
  - Filas nuevas en `nextStatus`:
    - `['queued', 'open', 'opening']`;
    - `['opening', 'model-needed', 'waiting-model']`;
    - `['opening', 'start', 'processing']`;
    - `['opening', 'requeue', 'queued']`.
  - Sumar `'opening'` a `fails from %s`.
  - Sumar a los rechazos `['opening', 'finish']` y `['opening', 'open']`.
  - En `batch.test.ts`: `nextQueued(items('opening', 'queued'))` → `null`.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/photo-state.test.ts src/ui/batch.test.ts` → FALLA (no existe `open` ni `opening`).
- [ ] **Step 3:** implementar la tabla y `busy`. El comentario de la tabla nombra el estado nuevo y el #52.
- [ ] **Step 4:** el mismo comando → PASA. `svelte-check` sin errores. `BatchRow` necesita un `case 'opening'`: se suma ya con el texto de "En cola", y la tarea 5 le pone el suyo.
- [ ] **Step 5: Commit** `feat: estado opening de la foto`.

### Task 2: tiempo medido y su texto

**Files:**
- Create: `src/ui/timing.ts`, `src/ui/timing.test.ts`
- Modify: `src/ui/quality.ts`, `src/ui/quality.test.ts`

**Interfaces:**
- Produces:
  - `SAMPLES = 5`;
  - `addSample(samples: readonly number[], seconds: number): number[]` deja las últimas `SAMPLES`;
  - `average(samples: readonly number[]): number | null`;
  - `aboutSeconds(seconds: number, lang: Lang, here = false): string` redondea con `Math.max(1, Math.round(seconds))`.

- [ ] **Step 1: tests que fallan**
  - `addSample([1, 2, 3, 4, 5], 6)` → `[2, 3, 4, 5, 6]`;
  - `addSample([], 2)` → `[2]`;
  - `average([])` → `null`;
  - `average([2, 4])` → `3`;
  - `aboutSeconds(6.4, 'es', true)` → `'unos 6 s aquí'`;
  - `aboutSeconds(0.6, 'es', true)` → `'1 s aprox. aquí'`;
  - `aboutSeconds(6.4, 'en', true)` → `'about 6 s here'`;
  - `aboutSeconds(1.2, 'en', true)` → `'about 1 s here'`;
  - los casos de hoy, sin `here`, no cambian.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/timing.test.ts src/ui/quality.test.ts` → FALLA.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** el mismo comando → PASA.
- [ ] **Step 5: Commit** `feat: promedio de las últimas 5 fotos`.

### Task 3: el lote usa `opening` y mide

**Files:**
- Modify: `src/ui/batch.svelte.ts`
- Test: `src/ui/batch.browser.test.ts` (`describe('createBatch: progress')`)

**Interfaces:**
- Consumes: tareas 1 y 2.
- Produces:
  - `SessionDeps.now?: () => number`, en ms; por omisión `performance.now()`;
  - `batch.measured: Partial<Record<Quality, number>>`, el promedio en segundos de cada calidad medida.

- [ ] **Step 1: tests que fallan.** `clock` es un número que el test mueve, pasado como `now: () => clock`.
  - En `photo-state.test.ts`: las filas `['queued', 'model-needed', …]` y `['queued', 'start', …]` pasan a ser rechazos. Desde ahora la foto en turno siempre pasa por `opening`.
  - `the photo whose turn it is opens first`: `add([a, b])` → enseguida `a` es `opening`, `b` es `queued` y `queuePosition(b)` es 1.
  - `stays opening while the engine loads`: con `loadSegmenter` pendiente, después de `settle()`, `a` sigue `opening` y `hasUnsaved` es `true`.
  - `removing an opening photo starts the next`: `remove(a)` en `opening` → `b` pasa a `opening`.
  - `changing the quality restarts an opening photo`: `setQuality('fast')` en `opening` → `segment.qualities` termina `['fast']`.
  - `a photo that cannot be read while opening fails and the queue goes on` (focus 1): `readPhoto` devuelve `{ ok: false, error: { kind: 'decode-failed' } }` para `a.png` → `a` es `failed` y `b` llega a `processing`.
  - `measures removing the background`: `clock` avanza 6000 entre el inicio de `segment` y `finish()` → al quedar `done`, `measured` es `{ normal: 6 }`.
  - `averages per quality`: dos fotos de 2 s y 4 s → `measured.normal` es 3.
  - `a failed photo is not measured`: `finish({ ok: false, error: { kind: 'no-subject' } })` → `measured` es `{}`.
  - `a photo restarted by the quality change is not measured` (focus 2): `setQuality('fast')` durante `segment` → `measured.normal` no existe.
  - `measures with the photo quality` (focus 5): una foto `done` en Normal, `redo(id, 'fast')`, 3 s → `measured.fast` es 3.
  - `the bar uses the measured time`: con `measured.normal` en 2, la foto siguiente con `clock` 1000 ms después de empezar `segment` → `vi.waitFor(() => expect(fraction).toBeCloseTo(0.5, 1))`.
- [ ] **Step 2:** `pnpm exec vitest run --project browser src/ui/batch.browser.test.ts` y `pnpm exec vitest run --project node src/ui/photo-state.test.ts` → FALLAN por los tests nuevos.
- [ ] **Step 3: implementar**
  - `queued` pierde `model-needed` y `start` en la tabla.
  - `pump` pone la foto en `opening` (`nextStatus(…, 'open')`) antes de `process`.
  - `process` sale de `opening` con `model-needed` o `start`.
  - `setQuality` reinicia la foto en curso con `requeue` desde cualquier estado de curso. Se borra la condición de `queued` y su comentario.
  - Medidas: un `$state<Partial<Record<Quality, number[]>>>` con `addSample` cuando la foto llega a `done`, con la duración de `segment` y la calidad que se usó.
  - El `ticker` usa `measured[quality] ?? SECONDS[quality]`.
- [ ] **Step 4:** el mismo comando → PASA, con los 68 tests anteriores. Los que esperaban `queued` en la foto en curso se ajustan con un `Ruling:`.
- [ ] **Step 5: Commit** `feat: el lote abre la foto en su turno y mide el tiempo`.

### Task 4: preparar antes

**Files:**
- Modify: `src/ui/batch.svelte.ts`, `src/segmentation/fake/fake-segmenter.ts`, `src/segmentation/index.ts`
- Test: `src/ui/batch.browser.test.ts` (`describe('createBatch: warm up')`), `src/segmentation/fake/fake-segmenter.test.ts`

**Interfaces:**
- Produces:
  - `batch.warmUp(quality: Quality): void`;
  - `FakeOptions.stored?: boolean`: todas las calidades empiezan en `stored`;
  - `?fake=stored` → `{ pace: 'fast', stored: true }`;
  - el fake, al dejar una calidad en `ready`, la suma a `document.documentElement.dataset.fakeReady` (lista separada por espacios). Solo si existe `document`. Es la señal que mira Playwright;
  - en e2e, con `pace: 'slow'`, `loadSegmenter` espera 600 ms antes de devolver el fake, como el `import()` del motor real. Así se ve `opening`.

- [ ] **Step 1: tests que fallan**
  - Fake:
    - `readFakeOptions('?fake=stored')`;
    - `createFakeSegmenter({ pace: 'fast', stored: true }).status('normal')` → `'stored'`;
    - su `prepare` → `ok` sin ningún progreso de fase `download`.
  - Lote, con un segmentador cuyo `status` es `'stored'` y cuyo `prepare` cuenta llamadas y queda pendiente hasta que el test lo resuelve:
    - `warmUp prepares a stored quality once` (focus 4): `warmUp('normal')` dos veces → `loadSegmenter` 1 vez y `prepare` 1 vez con `'normal'`;
    - `warmUp does not download an absent quality`: con `status` `'absent'` → `prepare` 0 veces y `loadSegmenter` 1 vez;
    - `a photo after warmUp skips the download step`: con `status` `'assembling'` después de `warmUp`, una foto → `steps` es `['prepare', 'segment', 'ready']`;
    - `a failed warmUp shows nothing` (focus 3): `prepare` → `offline` → `paused` es `false`, `storageFull` es `false` y no hay fotos. Una foto después → `prepare` se llama otra vez y la foto falla con `offline`, como en el 52a;
    - `a failed engine load in warmUp is tried again`: `loadSegmenter` rechaza la primera vez → la foto siguiente lo carga de nuevo.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/segmentation/fake` y `pnpm exec vitest run --project browser src/ui/batch.browser.test.ts` → FALLAN.
- [ ] **Step 3: implementar**
  - `warmUp` usa `segmenter ??= loadEngine()`.
  - Si la calidad está `stored` y no hay otro `warmUp` de esa calidad en curso, llama `engine.prepare(quality, () => {}, signal)` con una señal propia que no se aborta, e ignora el resultado.
  - La foto que llega hace su propio `prepare`: el motor real lo junta con el que corre (`remote-segmenter`).
- [ ] **Step 4:** los dos comandos → PASAN.
- [ ] **Step 5: Commit** `feat: la calidad guardada se prepara al abrir el selector`.

### Task 5: la interfaz

**Files:**
- Modify:
  - `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts` (`statusOpening`);
  - `src/ui/BatchRow.svelte`, `src/ui/PhotoView.svelte`;
  - `src/ui/QualityList.svelte`, `src/ui/QualityDialog.svelte`;
  - `src/ui/AddPhotos.svelte`, `src/ui/DropZone.svelte`, `src/ui/BatchList.svelte`;
  - `src/ui/App.svelte`.
- Create: `test/e2e/progress.spec.ts`

**Interfaces:**
- Consumes: `batch.measured`, `batch.warmUp`, estado `opening`.
- Produces:
  - `QualityList` y `QualityDialog` reciben `measured?: Partial<Record<Quality, number>>`;
  - `AddPhotos`, `DropZone`, `BatchList` y `PhotoView` reciben `onpick?: () => void`, que se llama antes de abrir el selector.

- [ ] **Step 1: e2e que fallan**, en `progress.spec.ts`:
  - `shows Opening photo while the photo opens`: `/?fake=slow`, dos fotos → `page.getByText('Abriendo la foto…').first()` visible.
  - `shows the measured time in the quality dialog`: `/`, una foto hasta el resultado, abrir el chip → en el diálogo, `getByText(/^(1 s aprox\.|unos \d+ s) aquí$/)` tiene 1 elemento: solo la calidad medida.
  - `prepares a saved quality when the picker opens`: `/?fake=stored`, tocar "Elegir fotos" sin elegir ninguna → `html` tiene `data-fake-ready` con la calidad elegida.
  - `prepares a saved quality when files are dragged`: `/?fake=stored`, `dragenter` con un archivo, como en `photo-input.spec.ts` → lo mismo.
- [ ] **Step 2:** `pnpm build:e2e`, mirando su salida, y después `pnpm exec playwright test test/e2e/progress.spec.ts` → FALLAN.
- [ ] **Step 3: implementar**
  - Fila: `opening` muestra `statusOpening` y cuenta como ocupada (barra de 3 px).
  - Vista grande: `working` incluye `opening`. En `opening`, la lista de pasos muestra un solo paso actual: `statusOpening`.
  - Lista de calidades: el tiempo usa `aboutSeconds(measured[q], lang, true)` si hay medida; si no, el de hoy.
  - App:
    - pasa `measured={batch.measured}` a la lista de la primera pantalla y a los dos diálogos;
    - crea `warm = () => batch.warmUp(quality)` y lo pasa como `onpick`;
    - lo llama en `dragenter` cuando `hasFiles(event)`.
- [ ] **Step 4:** los e2e → PASAN, más `test/e2e/batch.spec.ts` y `test/e2e/engine-errors.spec.ts`.
- [ ] **Step 5:** capturas en escritorio (Claude in Chrome) y celular (Playwright headless) de "Abriendo la foto…" y del diálogo con "aquí". El script queda en el scratchpad y se nombra en el informe.
- [ ] **Step 6: Commit** `feat: la interfaz muestra la apertura y el tiempo de este equipo`.

### Cierre
- `pnpm check` y `pnpm verify`.
- Revisión final de la rama con un revisor nuevo, con la Review Focus de arriba.
- Informe al usuario: decisiones tomadas y menores pendientes.
