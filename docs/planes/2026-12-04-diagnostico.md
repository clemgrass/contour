# Copiar diagnóstico y navegador no compatible — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** la vista de un error `unexpected` o `integrity-failed` muestra y copia un diagnóstico sin la foto ni su nombre, y un navegador sin lo esencial lo dice en la caja de "Elegir fotos".

**Architecture:** `src/ui/diagnosis.ts` arma el texto (función pura). `src/ui/support.ts` dice qué falta. El lote guarda, fuera del estado visible, la causa y el tamaño de cada foto. `Diagnosis.svelte` va en `PhotoView`; `DropZone` muestra "no compatible". El commit llega con `define` de Vite desde `scripts/version.ts`.

**Tech Stack:** Svelte 5, TypeScript, Vite `define`, Clipboard API, Vitest (Node y navegador), Playwright con axe.

**Spec:** `docs/specs/2026-12-04-diagnostico.md`.

## Global Constraints
- El texto: una línea por dato, claves fijas en inglés, en este orden: `version`, `browser`, `crossOriginIsolated`, `threads`, `hardwareConcurrency`, `deviceMemory`, `quality`, `error`, `message`, `stack`, `photo` (formatos exactos en la spec).
- Nunca la foto ni su nombre: el nombre (completo y sin extensión) se reemplaza por `[foto]` en todo el texto.
- "No compatible" revisa `WebAssembly`, `DecompressionStream`, `OffscreenCanvas` y worker de módulo. **No** OPFS.
- Textos exactos de la spec, en español neutro con tuteo y en inglés, dentro de `scripts/font/chars.txt`.
- Sin salto de layout; sin paquetes; la CSP no cambia (la detección del worker no puede crear uno de verdad).
- TDD: cada test se ve fallar antes del código.

## Review Focus
1. **El nombre de la foto dentro del mensaje o del stack** de una excepción. → Task 1: test con el nombre en `message` y `stack`.
2. **Detectar el worker de módulo dispara una violación de CSP** o una petición. → Task 2: la detección usa una URL inválida; el e2e de la Task 4 corre con el detector de CSP del fixture.
3. **Un error inesperado al cargar el motor** (no de la foto) deja el diagnóstico sin mensaje. → Task 3: la causa cae en `lastEngineError`.
4. **El portapapeles rechaza** (permiso, contexto). → Task 4: e2e con `writeText` que rechaza: el texto queda seleccionado y se dice.
5. **Un diagnóstico viejo** después de reintentar o quitar la foto. → Task 3: la causa se borra.

---

### Task 1: el texto del diagnóstico y la versión

**Files:** Create `src/ui/diagnosis.ts`, `src/ui/diagnosis.test.ts`. Modify `vite.config.ts` (`define: { __APP_COMMIT__: JSON.stringify(resolveCommit(process.env, git)) }`), `src/vite-env.d.ts` o el `.d.ts` de globales que exista (`declare const __APP_COMMIT__: string`).

**Interfaces — Produces:**
```ts
export interface DiagnosisInput {
  commit: string;
  userAgent: string;
  isolated: boolean;
  threads: number | null;          // null → "not loaded"
  hardwareConcurrency: number | null; // null → "unknown"
  deviceMemory: number | null;     // null → "unknown"
  quality: Quality;
  qualityState: string;            // ModelState o "not loaded"
  error: string;                   // PhotoError['kind']
  cause: unknown;                  // Error → message y stack; otro → String(); null → sin líneas
  photo: { width: number | null; height: number | null; bytes: number };
  name: string;                    // solo para borrarlo
}
export function diagnosis(input: DiagnosisInput): string
export const APP_COMMIT: string    // __APP_COMMIT__
```

- [ ] **Step 1: tests que fallan** (Node): las 11 líneas en orden con valores de ejemplo; sin `cause`, sin líneas `message` ni `stack`; `threads: null` → `threads: not loaded`; `deviceMemory: null` → `deviceMemory: unknown`; ancho o alto `null` → `photo: ?x?, 1234 bytes`; `name: 'retrato de Ana.jpg'` con `cause = new Error('falló retrato de Ana.jpg')` y stack que lo trae: ni `retrato de Ana.jpg` ni `retrato de Ana` en el texto, y sí `[foto]`; `APP_COMMIT` es de 40 hexadecimales.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/diagnosis.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `pnpm check`.
- [ ] **Step 5:** commit `feat: texto del diagnóstico`.

### Task 2: qué le falta al navegador

**Files:** Create `src/ui/support.ts`, `src/ui/support.test.ts`, `src/ui/support.browser.test.ts`.

**Interfaces — Produces:**
- `type Feature = 'WebAssembly' | 'DecompressionStream' | 'OffscreenCanvas' | 'module worker'`
- `missingFeatures(scope?: typeof globalThis): Feature[]`
- `moduleWorkers(scope?: typeof globalThis): boolean`: sin crear un worker. Se pasa `{ get type() { seen = true; return 'module'; } }` como opciones con una URL inválida (`'http://['`): WebIDL lee las opciones antes de analizar la URL, que lanza `SyntaxError` sin pedir nada. Sin `Worker` → `false`.

- [ ] **Step 1: tests que fallan:** Node, con un `scope` falso: todo presente → `[]`; sin cada una → esa sola; sin `Worker` → `['module worker']`; sin `navigator.storage` → `[]` (OPFS no cuenta). Chromium: `moduleWorkers()` → `true` y no hubo pedidos (`performance.getEntriesByType('resource')` sin cambios).
- [ ] **Step 2:** FAIL. **Step 3:** implementar.
- [ ] **Step 4:** PASS; `pnpm check`.
- [ ] **Step 5:** commit `feat: detectar lo que falta al navegador`.

### Task 3: el lote guarda la causa y el tamaño

**Files:** Modify `src/ui/batch.svelte.ts`, `src/ui/batch.browser.test.ts`.

**Interfaces — Produces** (en el objeto de `createBatch`):
- `detailsOf(id: number): { width: number | null; height: number | null; bytes: number; cause: unknown } | null`. Un `Map` no reactivo. `bytes` es `file.size`; ancho y alto, los del bitmap decodificado; `cause`, la excepción atrapada en cada `fail(photo, { kind: 'unexpected' })` (`fail` suma un tercer parámetro opcional `cause`). Si fue al cargar el motor, `lastEngineError`.
- `engineThreads: number | null`: `threads` del motor cargado si lo trae (`createRemoteSegmenter` lo expone), si no `null`.
- `qualityState(quality: Quality): ModelState | null`: `null` sin motor cargado.
- `retry` y `remove` borran la causa de esa foto; `remove` borra la entrada.

- [ ] **Step 1: tests que fallan** (Chromium): `readPhoto` que lanza `new Error('lectura')` → `detailsOf(id).cause` es ese error y `bytes` el tamaño del archivo; un `segment` que lanza → su error, con ancho y alto del bitmap; `loadSegmenter` que rechaza → la causa es ese error; `retry` → `cause` `null`; `remove` → `detailsOf` `null`; `engineThreads` `null` con el doble y el número con un doble que tiene `threads`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar.
- [ ] **Step 4:** PASS, todo `src/ui` en browser; `pnpm check`.
- [ ] **Step 5:** commit `feat: el lote guarda la causa de cada error`.

### Task 4: la interfaz

**Files:** Create `src/ui/Diagnosis.svelte`, `test/e2e/diagnosis.spec.ts`. Modify `src/ui/PhotoView.svelte` (debajo de las acciones del error, si `kind` es `unexpected` o `integrity-failed`), `src/ui/App.svelte` (arma el `DiagnosisInput` y revisa `missingFeatures()` en `onMount`), `src/ui/DropZone.svelte` (prop `unsupported`), `src/segmentation/fake/fake-segmenter.ts` (`?fake=throw`: `segment` rechaza con `new Error('fake: segment threw')`), `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`.

**Interfaces — Consumes:** Task 1, 2 y 3.
**Produces (textos):** `diagnosisShow` ("Ver diagnóstico" / "See diagnostics"), `diagnosisCopy` ("Copiar diagnóstico" / "Copy diagnostics"), `diagnosisCopied` ("Copiado" / "Copied"), `diagnosisSelect` ("Selecciona el texto y cópialo" / "Select the text and copy it"), `unsupportedBrowser` (el de la spec).

- [ ] **Step 1: tests que fallan** (e2e, escritorio y celular, con permisos de portapapeles):
  - `/?fake=throw` y una foto: error "Algo salió mal."; el `<details>` "Ver diagnóstico" cerrado; al abrirlo, el texto empieza con `version: ` y 40 hexadecimales, trae `error: unexpected`, `message: fake: segment threw`, `photo: <ancho>x<alto>, <bytes> bytes`, y no trae `retrato`;
  - "Copiar diagnóstico" → el portapapeles tiene el mismo texto y la región dice "Copiado";
  - con `navigator.clipboard.writeText` que rechaza (`addInitScript`): el texto queda seleccionado (`getSelection()` igual al texto) y la región dice "Selecciona el texto y cópialo";
  - `/?fake=integrity-failed`: el diagnóstico con `error: integrity-failed` y sin `message`;
  - `/?fake=oom`: sin diagnóstico;
  - sin `DecompressionStream` (`addInitScript`): la caja dice el mensaje con `role="alert"`, sin "Elegir fotos", sin la lista de calidad, `verticalShift` = 0; soltar un archivo no agrega nada;
  - axe con el diagnóstico abierto y con "no compatible";
  - en `/en/`: "See diagnostics" y el mensaje en inglés.
- [ ] **Step 2:** rebuild e2e y `pnpm exec playwright test test/e2e/diagnosis.spec.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS, también `engine-errors.spec.ts` y `photo-input.spec.ts`; fuente cubierta; `pnpm check`.
- [ ] **Step 5:** commit `feat: copiar diagnóstico y navegador no compatible`.

### Task 5: documentos, suite completa y capturas

**Files:** Modify `docs/specs/2026-11-29-app.md` (fila `unsupported-browser` sin OPFS y "Copiar diagnóstico" remiten a esta spec), `docs/specs/2026-12-03-privacidad.md` ("Lo que no entra": el #78 ya está).

- [ ] **Step 1:** ediciones. **Step 2:** `pnpm check` y e2e completos.
- [ ] **Step 3:** capturas en escritorio y celular, claro y oscuro: el diagnóstico abierto y "no compatible".
- [ ] **Step 4:** commit `docs: diagnóstico y navegador no compatible`.
