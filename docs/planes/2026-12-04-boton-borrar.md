# Botón "Borrar" lo guardado — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** en `/privacidad/`, mostrar cuánto guarda Contour y borrarlo con confirmación, sin chocar con un lote de otra pestaña.

**Architecture:** `segmentation/` expone `hasStoredModels()` y `clearStoredModels()` sobre OPFS, sin cargar el motor. `src/ui/batch-lock.ts` toma el bloqueo compartido `contour-batch` mientras el lote corre. `src/ui/erase.ts` arma el resumen y borra dentro del bloqueo exclusivo. `StoredData.svelte` lo muestra en la página de privacidad, con un `ConfirmDialog.svelte` que sale del `LeaveDialog` del #80.

**Tech Stack:** Svelte 5, TypeScript, Web Locks, OPFS, Vitest (Node y navegador), Playwright con axe.

**Spec:** `docs/specs/2026-12-04-boton-borrar.md`.

## Global Constraints
- La página de privacidad no carga el motor ni el modelo (e2e del #80 lo revisa). Nada del motor (`segmentation/engine/`) entra a su bundle.
- `ui` usa `segmentation` solo por `src/segmentation/index.ts` (dependency-cruiser).
- Textos en español neutro con tuteo y en inglés, dentro de `scripts/font/chars.txt`.
- Nada sale del equipo; la CSP no cambia; sin paquetes.
- TDD: cada test se ve fallar antes del código. El foco de una confirmación parte en la opción que no borra.

## Review Focus
1. **Borrar con un lote en otra pestaña.** → Task 3 (unit del bloqueo) y Task 5 (e2e con dos pestañas).
2. **Un lote que empieza a mitad del borrado** escribe OPFS después. → Task 3: el lote espera el bloqueo antes de procesar.
3. **Volver a guardar sin preguntar** después de "Borrar". → Task 4 y 5: la respuesta se borra; la otra pestaña vuelve a preguntar.
4. **Salto de layout** al aparecer la línea después de hidratar. → Task 5, e2e con `verticalShift`.
5. **El bundle de la privacidad** arrastra el motor o el manifiesto entero. → Task 5, e2e del #80 y tamaño medido.

---

### Task 1: `browserDeps()` dentro del `try` (menor del #53)

**Files:** Modify `src/ui/offline/register.ts`, `src/ui/offline/register.test.ts`.

- [ ] **Step 1: test que falla:** con un `navigator` cuyo `serviceWorker` lanza al leerse, `syncOffline(true)` y `forgetOffline()` resuelven sin lanzar.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/offline/register.test.ts` → FAIL.
- [ ] **Step 3:** `browserDeps()` atrapa lo que lance y devuelve `null`.
- [ ] **Step 4:** PASS; `pnpm check`.
- [ ] **Step 5:** commit `fix: browserDeps no lanza fuera del try`.

### Task 2: API pública de lo guardado en `segmentation/`

**Files:** Create `src/segmentation/stored.ts`, `src/segmentation/stored.browser.test.ts`. Modify `src/segmentation/index.ts`, `src/segmentation/engine/model-store.ts` (usa `MODELS_DIR`).

**Interfaces — Produces:**
- `MODELS_DIR = 'modelo'`
- `hasStoredModels(root?: () => Promise<FileSystemDirectoryHandle | null>): Promise<boolean>`
- `clearStoredModels(root?): Promise<void>`: sin la carpeta no lanza; otros errores sí.

- [ ] **Step 1: tests que fallan** (Vitest en Chromium, OPFS real): sin carpeta → `false` y borrar no lanza; con `modelo/x/a.bin` → `true`, borrar la quita y después `false`; sin OPFS (`root` da `null`) → `false` y no lanza.
- [ ] **Step 2:** `pnpm exec vitest run --project browser src/segmentation/stored.browser.test.ts` → FAIL.
- [ ] **Step 3:** implementar; `model-store.ts` importa `MODELS_DIR`.
- [ ] **Step 4:** PASS, también `model-store.browser.test.ts`; `pnpm check`.
- [ ] **Step 5:** commit `feat: borrar lo guardado del modelo sin cargar el motor`.

### Task 3: el bloqueo del lote

**Files:** Create `src/ui/batch-lock.ts`, `src/ui/batch-lock.test.ts`. Modify `src/ui/batch.svelte.ts` (`SessionDeps.batchLock?`; `pump()` espera `acquire()` antes de procesar y llama `release()` cuando no queda nada que correr), `src/ui/App.svelte` (pasa el bloqueo).

**Interfaces — Produces:**
- `BATCH_LOCK = 'contour-batch'`
- `createBatchLock(locks?: Pick<LockManager, 'request'> | null): { acquire(): Promise<void>; release(): void }`. Idempotente; `release()` antes de concedido no deja el bloqueo tomado.

- [ ] **Step 1: tests que fallan** (Node, `LockManager` falso): `acquire` pide `shared` una vez aunque se llame dos; `release` suelta; `release` antes de concedido suelta apenas se concede; sin `locks`, `acquire` resuelve.
- [ ] **Step 2:** FAIL. **Step 3:** implementar y conectar en `pump()`.
- [ ] **Step 4:** PASS; los tests del lote siguen verdes; `pnpm check`.
- [ ] **Step 5:** commit `feat: el lote toma un bloqueo del navegador`.

### Task 4: resumen y borrado

**Files:** Create `src/ui/erase.ts`, `src/ui/erase.test.ts`. Modify `src/ui/prefs.ts` (borrar una preferencia, si no existe), `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`, `src/ui/batch.svelte.ts` (`forgetStored()`), `src/ui/App.svelte` (`contour:save-model` borrado en otra pestaña → `forgetStored()`).

**Interfaces — Produces:**
- `formatStored(bytes: number, lang: Lang): string` ("77 MB", "menos de 1 MB").
- `readStored(deps): Promise<{ stored: boolean; bytes: number }>`
- `batchBusy(locks): Promise<boolean>` (`query()`)
- `eraseStored(deps): Promise<'done' | 'busy' | 'failed'>`: exclusivo con `ifAvailable`; borra OPFS, `forgetOffline`, la respuesta.
- Textos: `storedLine`, `storedNone`, `storedErase`, `storedBusy`, `storedDone`, `storedFailed`, `eraseTitle`, `eraseBody`, `eraseYes`, `eraseNo`, y la nueva `privacyEraseIntro`.

- [ ] **Step 1: tests que fallan** (Node, dobles propios): formato (0, 400 KB, 76,6 MB); `readStored` con cada fuente sola; `eraseStored` → `busy` sin tocar nada si el bloqueo está tomado, `done` borrando las tres cosas y no el tema ni el idioma, `failed` si OPFS lanza; sin `locks`, borra igual; `batch.forgetStored()` llama `keepStored(false)` y `clearStored()`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar.
- [ ] **Step 4:** PASS; fuente cubierta; `pnpm check`.
- [ ] **Step 5:** commit `feat: resumen y borrado de lo guardado`.

### Task 5: la línea, la confirmación y los e2e

**Files:** Create `src/ui/StoredData.svelte`, `src/ui/ConfirmDialog.svelte` (de `LeaveDialog.svelte`, que se borra), `test/e2e/erase.spec.ts`. Modify `src/ui/PrivacySection.svelte`, `src/ui/App.svelte` (usa `ConfirmDialog`).

- [ ] **Step 1: tests que fallan** (escritorio y celular):
  - con OPFS (`modelo/` escrito por el test), "Guardar" respondido (service worker y caché): la línea con MB; "Borrar" → confirmación con el foco en "Cancelar"; confirmar → OPFS, cachés y registros vacíos, sin respuesta, tema e idioma intactos, "Listo. No queda nada guardado.";
  - "Cancelar" y Esc no borran;
  - sin nada: "No hay nada guardado en este navegador." sin botón;
  - con `/?fake=slow` y una foto en otra pestaña: botón desactivado con su aviso; al quitar la foto, se activa;
  - otra pestaña del inicio después de borrar: sin registros y la pregunta de "Guardar" vuelve con la próxima calidad;
  - `verticalShift` = 0 al aparecer la línea; sin JS, las rutas a mano;
  - axe con la línea y con la confirmación;
  - los e2e del aviso de salida (#80) siguen verdes con `ConfirmDialog`.
- [ ] **Step 2:** rebuild e2e y FAIL. **Step 3:** implementar.
- [ ] **Step 4:** PASS; tamaño de la privacidad e inicio medidos; `pnpm check`.
- [ ] **Step 5:** commit `feat: botón Borrar en la página de privacidad`.

### Task 6: documentos, capturas y suite completa

**Files:** Modify `docs/specs/2026-11-29-app.md` ("Borrar lo guardado": remite a esta spec), `docs/specs/2026-12-03-privacidad.md` (la intro nueva).

- [ ] **Step 1:** ediciones. **Step 2:** `pnpm check` y e2e completos.
- [ ] **Step 3:** capturas escritorio y celular, claro y oscuro: línea, confirmación, listo, desactivado.
- [ ] **Step 4:** commit `docs: botón Borrar`.
