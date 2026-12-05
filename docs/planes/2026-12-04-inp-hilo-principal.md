# El test de INP mide el hilo principal — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** el test de INP del lote mide, por interacción, el tiempo del hilo principal de la página (sin raster ni composición), y dos tests prueban que detecta una regresión real.

**Architecture:** `test/e2e/timing/inp.ts` (helper puro, probado en Node) suma los Long Animation Frames a la cuenta. `inp.spec.ts` los recoge junto a los eventos. Un `regression.spec.ts` provoca regresiones con `addInitScript`. `painter.ts` es la carga externa, de uso manual.

**Tech Stack:** Playwright, Event Timing, Long Animation Frames (Chromium), Vitest en Node.

**Spec:** `docs/specs/2026-12-04-inp-hilo-principal.md`.

## Global Constraints
- Límite: 200 ms (ADR 0011). Solo eventos con `interactionId > 0`.
- Fin del hilo principal = fin del LoAF que contiene `processingEnd`; sin LoAF, `processingEnd`.
- Sin Long Animation Frames: el test falla con ese motivo.
- No cambia la app. Sin paquetes. El hook y la CI corren lo mismo.

## Review Focus
1. **Un LoAF que empieza antes del evento** (el evento llega a mitad de un cuadro largo). → Task 1: la medida es `fin − startTime` del evento, no la duración del LoAF.
2. **`processingEnd` justo en el borde de un LoAF.** → Task 1: el borde cuenta como dentro.
3. **Dos LoAF solapados con el evento**: se usa el que contiene `processingEnd`. → Task 1.
4. **Un test de regresión que pasa por otra razón** (no hubo interacción medida). → Task 2: además de > 200, exige que haya una interacción.
5. **Que el registro pierda el desglose del INP completo.** → Task 2: el log dice las dos medidas.

---

### Task 1: la medida en el helper

**Files:** Modify `test/e2e/timing/inp.ts`, `test/inp.test.ts`.

**Interfaces — Produces:**
- `interface FrameSample { startTime: number; duration: number }`
- `mainThreadLatency(sample: EventSample, frames: FrameSample[]): number`: fin del LoAF con `startTime ≤ processingEnd ≤ startTime + duration` (el primero que calce), o `processingEnd`; menos `sample.startTime`.
- `worstMainThread(samples: EventSample[], frames: FrameSample[]): { sample: EventSample; latency: number } | null`: solo interacciones; la de mayor `latency`.
- `worstInteraction` y `breakdown` quedan (el log usa el INP completo).

- [ ] **Step 1: tests que fallan** (Node):
  - sin LoAF: `processingEnd − startTime` (evento 1000/1010/1030 → 30);
  - con LoAF `{startTime: 1020, duration: 80}` → 100;
  - LoAF que empieza antes, `{900, 200}` → 100;
  - `processingEnd` en el borde final de un LoAF `{1000, 30}` → 30;
  - un LoAF que no contiene `processingEnd` se ignora;
  - `worstMainThread`: ignora `interactionId 0` aunque su LoAF sea largo; elige la mayor latencia y no la mayor duración; `null` sin interacciones.
- [ ] **Step 2:** `pnpm exec vitest run --project node test/inp.test.ts` → FAIL.
- [ ] **Step 3:** implementar. **Step 4:** PASS; `pnpm check`.
- [ ] **Step 5:** commit `test: la medida del hilo principal en el helper del INP`.

### Task 2: el test del lote, los de regresión y la carga externa

**Files:** Modify `test/e2e/timing/inp.spec.ts`. Create `test/e2e/timing/regression.spec.ts`, `test/e2e/timing/painter.ts`, y un módulo compartido `test/e2e/timing/collect.ts` con `collectTimings(page)` (instala los dos `PerformanceObserver` con `addInitScript` o `evaluate`, y falla si `long-animation-frame` no está en `PerformanceObserver.supportedEntryTypes`) y `readTimings(page): Promise<{ samples: EventSample[]; frames: FrameSample[] }>`.

**Interfaces — Consumes:** Task 1.

- [ ] **Step 1: tests que fallan** (`regression.spec.ts`, proyecto `timing`), sobre `/` sin fotos, clic en los tres radios de calidad dos veces:
  - `addInitScript` con un `click` que bloquea 250 ms → `worstMainThread` existe y `latency > 200`;
  - `addInitScript` con un `click` que agrega 20.000 nodos **sin** leer `offsetHeight`: el estilo y el layout los hace el cuadro, fuera del handler → `latency > 200`.
  Paso rojo: primero se mide con `frames` vacío (solo espera y proceso). El de layout queda bajo 200 → FAIL, y eso prueba que hacen falta los Long Animation Frames.
- [ ] **Step 2:** `pnpm exec playwright test --project timing --no-deps` → FAIL en el de layout, por la razón esperada.
- [ ] **Step 3:** `inp.spec.ts` asserta `worstMainThread(...).latency ≤ 200` y registra `Hilo principal: <latency> ms · INP completo: <breakdown>`. `painter.ts`: `node test/e2e/timing/painter.ts [páginas=3] [segundos=150]`, con un comentario de uso.
- [ ] **Step 4:** PASS en `--project timing --no-deps`; con `painter.ts` corriendo, el test del lote 5 de 5 y los de regresión siguen > 200; `pnpm check`.
- [ ] **Step 5:** commit `test: el INP mide el hilo principal y prueba que detecta regresiones`.

### Task 3: documentos y suite
- [ ] Si algo cambió al construir, se anota en la spec, en "Ajustes".
- [ ] `pnpm verify` completo; commit `docs: ajustes del INP` solo si hubo cambios.
