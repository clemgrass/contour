# Aviso si la pestaña se cayó — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** si la pestaña se cayó mientras quitaba el fondo, al recargar el inicio aparece un diálogo que dice qué pasó y qué probar, con una calidad más liviana ya elegida.

**Architecture:** `src/ui/crash-mark.ts` lee y escribe la marca en `sessionStorage`. El lote la pone y la quita alrededor de cada foto (dependencia `crashMark`, como `batchLock` del #76). `App.svelte` la lee al montar y muestra el aviso con `ConfirmDialog`, que pasa a aceptar un solo botón.

**Tech Stack:** Svelte 5, TypeScript, `sessionStorage`, Vitest (Node y navegador), Playwright con axe.

**Spec:** `docs/specs/2026-12-04-aviso-caida.md`.

## Global Constraints
- Clave `contour:crash` en `sessionStorage`, valor JSON `{ quality, startedAt }`. Nada de la foto.
- Sin `sessionStorage` (o si lanza): sin marca ni aviso, y nada falla.
- El aviso es un diálogo modal: no mueve la página (CLS, ADR 0011).
- Textos exactos de la spec ("El aviso", "Privacidad"), en español neutro con tuteo y en inglés, dentro de `scripts/font/chars.txt`.
- TDD: cada test se ve fallar antes del código. Sin paquetes.

## Review Focus
1. **Una vuelta vieja que termina tarde** (cambio de calidad) borra la marca de la foto que ya empezó de nuevo. → Task 1: `start()` devuelve un `stop` que solo borra si sigue siendo la marca vigente; Task 2: test de cambio de calidad.
2. **Un error esperado con su propio mensaje** (sin memoria) deja la marca, y la próxima carga avisa de más. → Task 2: test con `out-of-memory`.
3. **Recargar sin tocar "Entendido"** vuelve a avisar. → Task 3: la marca se borra al leerla; e2e recarga.
4. **`sessionStorage` que lanza** rompe el lote o la carga. → Task 1: tests con un `Storage` que lanza.
5. **Volver del bfcache con una foto en curso** deja el lote sin marca. → Task 1 (`pageshow` con `persisted`) y Task 3 (e2e).

---

### Task 1: la marca

**Files:** Create `src/ui/crash-mark.ts`, `src/ui/crash-mark.test.ts`.

**Interfaces — Produces:**
- `CRASH_KEY = 'contour:crash'`
- `interface CrashMark { start(quality: Quality): () => void }`. `start` escribe la marca; la función que devuelve la borra solo si ninguna otra `start` vino después.
- `createCrashMark(env?: { storage: Storage | null; events: Pick<EventTarget, 'addEventListener'> | null }): CrashMark`. Por omisión, `sessionStorage` y `globalThis` (sin lanzar en SSR). En el primer `start`, escucha `pagehide` (borra la marca, recuerda la vigente) y `pageshow` con `persisted` (la vuelve a escribir si hay una vigente).
- `readCrash(storage?: Storage | null): Quality | null`: lee, **borra** y devuelve la calidad; `null` si no hay, si es ilegible o si la calidad no está en `QUALITIES`.
- `crashAdvice(quality: Quality): 'crashAdviceDetail' | 'crashAdviceNormal' | 'crashAdviceFast'`
- `lighterQuality(quality: Quality): Quality`: `detail → normal`, `normal → fast`, `fast → fast`.

- [ ] **Step 1: tests que fallan** (Node, `Storage` en memoria como en `prefs.test.ts` y `new EventTarget()`):
  - `start('detail')` escribe `{ quality: 'detail', startedAt: <número> }`; su `stop` la borra;
  - `stop` viejo después de un `start` nuevo no borra;
  - `pagehide` borra; `pageshow` con `persisted: true` la vuelve a escribir; sin `persisted`, no; después de `stop`, `pageshow` no escribe;
  - `readCrash` con marca válida → la calidad y la clave queda borrada; con `'{'`, con `{"quality":"x"}` y sin clave → `null` y la clave borrada;
  - `Storage` que lanza: `start`, `stop` y `readCrash` no lanzan (`readCrash` → `null`); `storage: null` igual;
  - `crashAdvice` y `lighterQuality` para las tres calidades.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/crash-mark.test.ts` → FAIL (no existe el módulo).
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `pnpm check`.
- [ ] **Step 5:** commit `feat: marca de caída en sessionStorage`.

### Task 2: el lote pone y quita la marca

**Files:** Modify `src/ui/batch.svelte.ts` (`SessionDeps.crashMark?: CrashMark`; por omisión `createCrashMark()`; en `pump()`, `start()` envuelve `process(id)`: `const stop = deps.crashMark?.start(photo.quality)` y `stop?.()` en un `finally`), `src/ui/batch.browser.test.ts`.

**Interfaces — Consumes:** `CrashMark` de Task 1.

- [ ] **Step 1: tests que fallan** (`describe('createBatch: crash mark')`, con un doble que anota `start`/`stop` y la marca vigente):
  - mientras `a.png` está `processing`, la marca vigente es su calidad; al terminar, no hay;
  - con `out-of-memory` en `segment` (falla esperada) y con un error inesperado: no queda marca;
  - al quitar la foto en curso: no queda marca;
  - al cambiar la calidad en curso: queda la marca de la calidad nueva (no la borra la vuelta vieja);
  - en pausa (`pausedBy('offline')`): no queda marca.
- [ ] **Step 2:** `systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=1G pnpm exec vitest run --project browser src/ui/batch.browser.test.ts -t "crash mark"` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS, y todo `src/ui` en el proyecto browser; `pnpm check`.
- [ ] **Step 5:** commit `feat: el lote marca la foto en curso`.

### Task 3: el aviso, la calidad preseleccionada y la privacidad

**Files:** Modify `src/ui/ConfirmDialog.svelte` (`no` opcional: sin él, un solo botón con el foco; Esc y el fondo llaman `onno` si existe, si no `onyes`), `src/ui/App.svelte` (en `onMount`, después de fijar `recommended`: `const crashed = readCrash()`; si hay, `quality = lighterQuality(crashed)` y muestra el diálogo), `src/ui/PrivacySection.svelte` (punto nuevo antes de `privacyStoredPrefs`), `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`. Create `test/e2e/crash.spec.ts`.

**Interfaces — Consumes:** `readCrash`, `crashAdvice`, `lighterQuality`, `CRASH_KEY` de Task 1.
**Produces (textos):** `crashTitle`, `crashBody` (con `{quality}` y `{advice}`), `crashAdviceDetail`, `crashAdviceNormal`, `crashAdviceFast`, `crashOk`, `privacyStoredCrash`; copia exacta de la spec.

- [ ] **Step 1: tests que fallan** (e2e, escritorio y celular; la marca se pone con `page.addInitScript` antes de cargar):
  - por cada calidad: diálogo "La página se cerró" con el cuerpo y el consejo exactos; foco en "Entendido"; al cerrarlo, sin clave `contour:crash`; la lista de calidad con la siguiente más liviana marcada y "Recomendada aquí" donde estaba;
  - recargar después: sin diálogo;
  - Esc cierra igual;
  - una marca `'{'`: sin diálogo y la clave borrada;
  - con `/?fake=slow` y una foto: la clave está mientras procesa; se va al terminar; un `pagehide` la quita y un `pageshow` con `persisted` la vuelve a poner;
  - `verticalShift` = 0 con el diálogo; axe con el diálogo abierto, en claro y oscuro;
  - en `/en/`: el texto en inglés;
  - `/privacidad/`: el punto nuevo, antes del de las preferencias;
  - los e2e del aviso de salida (#80) y de "Borrar" (#76) siguen verdes con `ConfirmDialog`.
- [ ] **Step 2:** `systemd-run ... node scripts/prerender.ts --mode e2e` y `pnpm exec playwright test test/e2e/crash.spec.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS, también `privacy.spec.ts`, `privacy-page.spec.ts` y `erase.spec.ts`; fuente cubierta; `pnpm check`.
- [ ] **Step 5:** commit `feat: aviso si la pestaña se cayó`.

### Task 4: documentos, suite completa y capturas

**Files:** Modify `docs/specs/2026-11-29-app.md` ("Salir de la página" y la fila `tab-crashed`: remiten a esta spec), `docs/specs/2026-12-03-privacidad.md` (el punto nuevo y la nota "la marca temporal de caída no se nombra todavía" queda resuelta), `docs/preguntas-abiertas.md` (la prueba en el celular sigue abierta; se nombra el #77).

- [ ] **Step 1:** ediciones. **Step 2:** `pnpm check` y e2e completos (escritorio y celular).
- [ ] **Step 3:** capturas del diálogo en escritorio y celular, claro y oscuro.
- [ ] **Step 4:** commit `docs: aviso de caída`.
