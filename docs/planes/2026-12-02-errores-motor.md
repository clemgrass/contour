# Errores reales del motor (52a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que cada error del motor muestre su mensaje y su acción reales, que un fallo de la calidad pause la cola en vez de fallar foto por foto, y que la falta de espacio en OPFS se avise con una nota.

**Architecture:** el motor ya devuelve errores con tipo; la interfaz deja de aplastarlos en `unexpected`. La pausa vive en `createBatch` (`batch.svelte.ts`) y se calcula a partir de la foto fallida que la causó. `storage-full` viaja como callback: model-store → worker (mensaje `storage-full`) → remote-segmenter → `loadSegmenter({ onStorageFull })` → estado del lote → nota en `App.svelte`.

**Tech Stack:** Svelte 5 (runes), TypeScript, Vitest (Node y Browser Mode), Playwright con axe.

**Spec:** `docs/specs/2026-12-02-errores-motor.md` (y la tabla "Errores" de `docs/specs/2026-11-29-app.md`).

## Global Constraints

- Textos de la interfaz en español neutro con tuteo y en inglés. Identificadores en inglés, comentarios en español.
- Mensajes completos, tal cual la spec de la app:
  - `offline`: "Sin conexión. La primera vez hace falta internet para descargar la calidad." / "You're offline. The first time, you need internet to download the quality."
  - `download-failed`: "Se cortó la descarga. Retomamos donde quedó." / "The download stopped. We'll pick up where it left off."
  - `integrity-failed`: "La descarga llegó dañada. Vuelve a intentarlo más tarde." / "The download arrived damaged. Try again later."
  - `out-of-memory`: "Tu equipo se quedó sin memoria. Prueba con Rápido o cierra otras pestañas." / "Your device ran out of memory. Try Fast or close other tabs."
  - `out-of-memory` con Rápido: "Tu equipo se quedó sin memoria. Cierra otras pestañas y vuelve a intentarlo." / "Your device ran out of memory. Close other tabs and try again."
  - `storage-full`: "No hay espacio para guardar la calidad. Funcionará solo en esta visita." / "There's no space to save the quality. It will work for this visit only."
- Cortos para la fila: "Sin conexión" / "Offline", "Se cortó la descarga" / "Download stopped", "Descarga dañada" / "Download damaged", "Sin memoria" / "Out of memory". Fila en pausa: "En pausa" / "Paused". Botones: "Rehacer con Rápido" / "Redo with Fast", "Entendido" / "Got it".
- Los textos nuevos solo usan caracteres del subset de Figtree (`test/font.test.ts` lo revisa).
- Sin dependencias nuevas, sin tocar la CSP. El motor y el fake siguen cargándose con `import()`.
- La interfaz solo importa de `segmentation/` por `segmentation/index.ts` (dependency-cruiser).
- TDD: cada test se ve fallar por la razón correcta antes del código.

## Review Focus

1. **Pausa sin salida:** con la cola en pausa, toda foto en pausa tiene un camino visible para seguir (Reintentar en la fallida, o quitarla). Quitar la fallida reanuda.
2. **`online` sin pausa por `offline`:** el evento `online` no reanuda una pausa por `download-failed` ni `integrity-failed`, y no hace nada sin pausa.
3. **Fotos que llegan en pausa:** quedan en cola, dicen "En pausa" y no empiezan.
4. **`loadSegmenter()` que falla dos veces seguidas:** cada foto lo vuelve a intentar; nunca queda una promesa fallida guardada.
5. **"Rehacer con Rápido" en una foto `out-of-memory` que ya era Rápido:** el botón no aparece y el mensaje es la variante sin Rápido.

Cada uno tiene su test en la tarea 4 o 5.

---

### Task 1: FakeSegmenter simula los errores del motor

**Files:**
- Modify: `src/segmentation/fake/fake-segmenter.ts`
- Modify: `src/segmentation/index.ts` (`loadSegmenter` pasa `onStorageFull` al fake)
- Test: `src/segmentation/fake/fake-segmenter.test.ts`

**Interfaces:**
- Produces:
  - `FakeOptions` suma `fail?: 'download-failed' | 'integrity-failed'`, `oom?: boolean`, `storageFull?: boolean`, `onStorageFull?: () => void`, `online?: () => boolean` (por omisión `() => navigator.onLine`).
  - `readFakeOptions`: `?fake=download-failed`, `?fake=integrity-failed`, `?fake=oom`, `?fake=storage-full`.
  - `loadSegmenter(options: { keep: boolean | null; onStorageFull?: () => void })`.

- [ ] **Step 1: tests que fallan**, en `fake-segmenter.test.ts`:
  - `readFakeOptions('?fake=download-failed')` → `{ pace: 'fast', fail: 'download-failed' }`; lo mismo con `integrity-failed`; `?fake=oom` → `{ pace: 'fast', oom: true }`; `?fake=storage-full` → `{ pace: 'fast', storageFull: true }`.
  - `fails the first download with download-failed, then succeeds`: primer `prepare('normal')` → `{ ok: false, error: { kind: 'download-failed' } }` y `status('normal') === 'failed'`; el segundo → `ok: true`.
  - Igual con `integrity-failed`.
  - `is offline when the browser is offline and the quality is absent`: con `online: () => false`, `prepare` → `offline`; con la calidad ya `ready`, `prepare` → `ok`.
  - `oom fails segment except with fast`: `segment(…, 'normal')` → `out-of-memory`; con `'fast'` → máscara.
  - `storage-full calls onStorageFull when keep turns true`: `keepStored(true)` llama a `onStorageFull` una vez; `keepStored(false)` no.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/segmentation/fake` → FALLA por las opciones y los comportamientos que faltan.
- [ ] **Step 3:** implementar en el fake. El fallo de `fail` ocurre una sola vez por instancia, al final de la descarga. `offline` se revisa antes de descargar.
- [ ] **Step 4:** en `loadSegmenter`, en modo e2e: `createFakeSegmenter({ ...readFakeOptions(location.search), onStorageFull: options.onStorageFull })`.
- [ ] **Step 5:** el mismo comando → PASA. `pnpm exec svelte-check` sin errores.
- [ ] **Step 6: Commit** `test: el fake simula los errores del motor`.

### Task 2: el motor avisa `storage-full`

**Files:**
- Modify: `src/segmentation/engine/model-store.ts`, `engine.worker.ts`, `protocol.ts`, `remote-segmenter.ts`, `src/segmentation/index.ts`
- Test: `src/segmentation/engine/model-store.browser.test.ts`, `remote-segmenter.browser.test.ts`

**Interfaces:**
- Consumes: `loadSegmenter({ keep, onStorageFull })` de la tarea 1.
- Produces:
  - `StoreDeps.onStorageFull?: () => void`, llamado cuando `writeFile` lanza un error con `name === 'QuotaExceededError'`. Cualquier otro error se sigue ignorando.
  - `EngineResponse` suma `{ type: 'storage-full' }`.
  - `createRemoteSegmenter({ keep, onStorageFull?, makeWorker? })` llama a `onStorageFull` al recibir ese mensaje.

- [ ] **Step 1: tests que fallan:**
  - model-store: `reports storage-full when OPFS throws QuotaExceededError` (un `root` cuyo `getFileHandle` lanza `new DOMException('lleno', 'QuotaExceededError')`, `keep` true): `load` termina `ok` y `onStorageFull` se llamó. `ignores other OPFS write errors` (lanza `NotAllowedError`): `ok` y no se llamó.
  - remote-segmenter: `calls onStorageFull when the worker reports it` (un worker falso que envía `{ type: 'storage-full' }`).
- [ ] **Step 2:** `pnpm exec vitest run --project browser src/segmentation/engine` → FALLAN los tres por lo que falta.
- [ ] **Step 3:** implementar. En el worker, `createModelStore(…, { onStorageFull: () => post({ type: 'storage-full' }) })`. `loadSegmenter` pasa `onStorageFull` a `createRemoteSegmenter`.
- [ ] **Step 4:** el mismo comando → PASA.
- [ ] **Step 5: Commit** `feat: el motor avisa cuando no hay espacio para guardar`.

### Task 3: mensajes de los errores del motor

**Files:**
- Modify: `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`, `src/ui/errors.ts`
- Modify: `src/ui/batch.svelte.ts` (solo el tipo `PhotoError`)
- Test: `src/ui/errors.test.ts`

**Interfaces:**
- Produces:
  - `type EngineErrorKind = 'offline' | 'download-failed' | 'integrity-failed'` (los que pausan) y `PhotoError = InputError | { kind: 'unexpected' } | { kind: 'no-subject' } | { kind: EngineErrorKind } | { kind: 'out-of-memory'; quality: Quality }`, exportados desde `batch.svelte.ts`.
  - `photoErrorMessage(error: PhotoError, messages: Messages): string`: el completo.
  - `photoErrorShort(error: PhotoError, messages: Messages): string`: el corto para la fila; para los errores de entrada, `no-subject` y `unexpected` devuelve lo mismo que `photoErrorMessage` (como hoy).
  - Claves nuevas: `errorOffline`, `errorDownloadFailed`, `errorIntegrity`, `errorOutOfMemory`, `errorOutOfMemoryFast`, `shortOffline`, `shortDownloadFailed`, `shortIntegrity`, `shortOutOfMemory`, `statusPaused`, `redoFast`, `storageFull`, `storageFullOk`. Textos en Global Constraints.

- [ ] **Step 1: tests que fallan** en `errors.test.ts`, en los dos idiomas: cada tipo da su mensaje completo y su corto; `out-of-memory` con `quality: 'fast'` da la variante sin Rápido; un error de entrada da el mismo texto en `photoErrorShort` y `photoErrorMessage`.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/errors.test.ts` → FALLA.
- [ ] **Step 3:** implementar los textos y las dos funciones.
- [ ] **Step 4:** el mismo comando → PASA; `pnpm exec vitest run --project node test/font.test.ts` → PASA.
- [ ] **Step 5: Commit** `feat: mensajes de los errores del motor`.

### Task 4: la cola usa los tipos y se pausa

**Files:**
- Modify: `src/ui/batch.svelte.ts`
- Test: `src/ui/batch.browser.test.ts`

**Interfaces:**
- Consumes: `PhotoError` y `EngineErrorKind` de la tarea 3; `loadSegmenter({ keep, onStorageFull })` de la tarea 1.
- Produces, en el objeto de `createBatch`:
  - `get paused(): boolean`: hay una foto `failed` con un `EngineErrorKind` que pausó la cola.
  - `get storageFull(): boolean`: `onStorageFull` llegó en esta visita.
  - `retry(id)`: acepta `unexpected`, `out-of-memory` y los `EngineErrorKind`. Con un `EngineErrorKind`, la foto vuelve a `queued` **en su lugar** y la cola se reanuda; con los otros, al final (como hoy).
  - `redo(id, quality)`: también vale para `failed` con `out-of-memory`.
  - `SessionDeps.online?: () => boolean` (por omisión `navigator.onLine`).
- Reglas:
  - `prepare` que falla con un `EngineErrorKind` → la foto falla con ese tipo y la cola se pausa (`pump` no arranca otra).
  - `out-of-memory` de `prepare` o `segment` → `{ kind: 'out-of-memory', quality }`, sin pausa.
  - `loadSegmenter` que rechaza o da `null` → `segmenter = null`; la foto falla con `offline` si `online()` es falso (pausa) o `unexpected` si no.
  - Reanudan: `retry` de la foto que pausó, `remove` de esa foto, `setQuality` y el evento `online` de `window` (solo si la pausa es por `offline`).

- [ ] **Step 1: tests que fallan** (`describe('createBatch: engine errors')`), con un `controlledSegmenter` que acepta un `prepare` a medida:
  - `a quality error pauses the queue`: a.png falla con `download-failed`; b.png sigue `queued`; `batch.paused` es true; `segment` nunca se llamó para b.
  - `retry resumes in place`: tras lo anterior, `retry(a)` → a vuelve primera, se procesa antes que b, `paused` false.
  - `online resumes an offline pause`: `prepare` da `offline`; `window.dispatchEvent(new Event('online'))` → a se procesa.
  - `online does not resume a download-failed pause` y `online does nothing without a pause`.
  - `removing the failed photo resumes`: `remove(a)` → b se procesa.
  - `changing the quality resumes`: `setQuality('fast')` → b se procesa; a sigue `failed`.
  - `photos added while paused wait`: con la pausa, `add([c])` → c `queued`, no empieza.
  - `out-of-memory fails only that photo`: `segment` de a da `out-of-memory` → `a.error` es `{ kind: 'out-of-memory', quality: 'normal' }`; b se procesa; `paused` false.
  - `redo with fast after out-of-memory`: `redo(a, 'fast')` → a al final, con `fast`.
  - `retry after out-of-memory goes to the end`.
  - `a failed loadSegmenter is tried again`: el primer `loadSegmenter` rechaza (a → `unexpected`, sin pausa), el segundo resuelve (b → `done`). Con `online: () => false`, el rechazo da `offline` y pausa.
  - `onStorageFull sets storageFull`: el `loadSegmenter` del test llama a `options.onStorageFull()` → `batch.storageFull` es true.
- [ ] **Step 2:** `pnpm exec vitest run --project browser src/ui/batch.browser.test.ts` → FALLAN los nuevos, por la razón esperada.
- [ ] **Step 3:** implementar. El listener de `online` se registra una vez en `createBatch`.
- [ ] **Step 4:** el mismo comando → PASAN todos (también los del #46).
- [ ] **Step 5: Commit** `feat: la cola se pausa si falla la calidad`.

### Task 5: la interfaz muestra los errores, la pausa y la nota

**Files:**
- Modify: `src/ui/PhotoView.svelte`, `src/ui/BatchRow.svelte`, `src/ui/BatchList.svelte`, `src/ui/App.svelte`
- Create: `src/ui/StorageFullNote.svelte`
- Create: `test/e2e/engine-errors.spec.ts`

**Interfaces:**
- Consumes: `batch.paused`, `batch.storageFull`, `retry`, `redo(id, 'fast')`, `photoErrorMessage`, `photoErrorShort`.
- Produces:
  - `PhotoView`: acciones por tipo, según la tabla de la spec. "Reintentar" para `unexpected`, `out-of-memory` y los `EngineErrorKind`; "Rehacer con Rápido" solo con `out-of-memory` y `quality !== 'fast'`. Prop `paused: boolean`: una foto en cola dice "En pausa".
  - `BatchRow`: usa `photoErrorShort`; prop `paused`, y en cola dice "En pausa".
  - `StorageFullNote.svelte`: props `{ lang, ondismiss }`. Un `<section role="status">` con el texto y "Entendido". Va en el snippet `saveNotice` de `App.svelte` cuando `batch.storageFull` y no se cerró. El cierre vive en `App` y dura la visita.

- [ ] **Step 1: tests e2e que fallan** en `engine-errors.spec.ts` (build de pruebas, fake):
  - `offline: pauses, then resumes when back online`: una foto con Rápido online (carga el fake); `context.setOffline(true)`; cambiar a Normal con el chip; agregar otra foto → se ve el mensaje completo de `offline` y la otra fila dice "En pausa"; `context.setOffline(false)` → aparece "Descargar PNG" en las dos.
  - `download-failed: retry downloads again` (`?fake=download-failed`): mensaje completo, "Reintentar" → resultado.
  - `integrity-failed: shows the message and retries` (`?fake=integrity-failed`).
  - `out-of-memory: redo with Fast` (`?fake=oom`, Normal): mensaje con "Prueba con Rápido", "Rehacer con Rápido" → resultado.
  - `storage-full: shows the note and keeps working` (`?fake=storage-full`): "Guardar" → aparece la nota; la foto termina; "Entendido" la cierra.
  - `has no accessibility violations on an engine error (light|dark)`: axe en la vista de `download-failed`.
- [ ] **Step 2:** `pnpm build:e2e && pnpm exec playwright test test/e2e/engine-errors.spec.ts` → FALLAN por los textos y botones que faltan.
- [ ] **Step 3:** implementar los componentes.
- [ ] **Step 4:** el mismo comando → PASAN, en `desktop` y `mobile`.
- [ ] **Step 5:** capturas con Claude in Chrome (o Playwright headless, y se dice): el error `offline` con la fila "En pausa", la nota `storage-full`, y `out-of-memory`, en escritorio y celular.
- [ ] **Step 6:** `pnpm check` → PASA.
- [ ] **Step 7: Commit** `feat: la interfaz muestra los errores del motor`.

### Cierre
- [ ] `pnpm verify` → salida 0.
- [ ] Revisión final de la rama, con un revisor nuevo.
