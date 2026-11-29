# Chequeo rápido: plan de implementación

> **Para agentes:** usa superpowers:executing-plans tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** `pnpm check` corre Prettier, ESLint, `svelte-check`, dependency-cruiser y Vitest en menos de 30 s, y falla ante un import prohibido.

**Arquitectura:** cada herramienta tiene su archivo de config en la raíz. Las reglas de zonas viven en `.dependency-cruiser.js`. Un test de Vitest las prueba contra fixtures que imitan `src/`.

**Stack:** eslint 10.15.0, @eslint/js 10.0.1, typescript-eslint 8.73.0, eslint-plugin-svelte 3.24.1, globals 17.14.0, prettier 3.10.1, prettier-plugin-svelte 4.2.0, svelte-check 4.7.8, vitest 5.1.1, dependency-cruiser 18.9.0, @types/node 26.6.6.

**Spec:** `docs/specs/2026-11-29-chequeo-rapido.md`

## Restricciones globales
- Versiones exactas de la tabla del spec, sin `^` ni `~`.
- Claude no instala. Da el comando con `!` y lo corre el usuario.
- `eslint.config.js` y `.dependency-cruiser.js` se muestran al usuario antes de crearlos.
- Identificadores en inglés y comentarios en español.
- Rama `chore/chequeo-rapido`. Commits con Conventional Commits y la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **dependency-cruiser no lee `.svelte`:** si no lo hace, `ui` tiene una puerta trasera. Lo cubre el fixture `DeepImage.svelte` (tarea 3).
2. **Una regex demasiado amplia o demasiado estrecha:** `^src/ui` también calza con `src/uix/`. Todas las reglas usan `^src/<zona>/`. Los casos felices de la tarea 3 exigen cero violaciones.
3. **`pnpm check` revisa lo que no debe:** `node_modules/`, `dist/` o los fixtures, que tienen imports prohibidos a propósito. Prettier ignora `dist/` y `pnpm-lock.yaml`. ESLint ignora `dist/` y `test/fixtures/`. dependency-cruiser solo recorre `src`. La tarea 4 corre el check completo con los fixtures ya creados.
4. **El lint con tipos pasa de 30 s:** la tarea 4 lo mide con `time`.
5. **Avisos de accesibilidad de Svelte que pasan en silencio:** `svelte-check` corre con `--fail-on-warnings`. *Decisión de Claude* (ADR 0012, WCAG 2.2 AA). La tarea 2 lo prueba con un `<img>` sin `alt`.

---

### Tarea 1: rama, dependencias y Prettier

**Archivos:** crear `.prettierrc.json` y `.prettierignore`. Modificar `package.json`.

- [ ] Crear la rama `chore/chequeo-rapido` desde `main` y hacer commit del spec y del plan: `docs: agregar spec y plan del chequeo rápido`.
- [ ] Mostrar una tabla con la licencia, el último release y los mantenedores de cada paquete (`npm view <pkg>@<versión> license maintainers time`).
- [ ] Darle al usuario el comando:
  `! pnpm add -E -D eslint@10.15.0 @eslint/js@10.0.1 typescript-eslint@8.73.0 eslint-plugin-svelte@3.24.1 globals@17.14.0 prettier@3.10.1 prettier-plugin-svelte@4.2.0 svelte-check@4.7.8 vitest@5.1.1 dependency-cruiser@18.9.0 @types/node@26.6.6`
- [ ] Comprobar que `package.json` tiene versiones sin prefijo y que la instalación no falló por `strictDepBuilds`. Si falló, para y que decida el usuario.
- [ ] `.prettierrc.json` con `singleQuote: true`, `plugins: ["prettier-plugin-svelte"]` y un `overrides` para `*.svelte` con `parser: "svelte"`.
- [ ] `.prettierignore` con `dist/`, `pnpm-lock.yaml` y `*.md`.
- [ ] Script `format`: `prettier --write .`.
- [ ] Correr `pnpm exec prettier --check .`. Si algún archivo existente falla, correr `pnpm format` y revisar el diff. Solo deben cambiar espacios o comillas.
- [ ] Commit: `chore: agregar Prettier y dependencias del chequeo rápido`.

### Tarea 2: ESLint y svelte-check

**Archivos:** crear `eslint.config.js`. Modificar `tsconfig.json`.

**Produce:** `tsconfig.json` incluye `test/**/*.ts` (lo usa la tarea 3).

- [ ] Mostrar `eslint.config.js` al usuario y crearlo. Contenido, en este orden:
  - `ignores`: `dist/`, `test/fixtures/`.
  - `js.configs.recommended`, `...tseslint.configs.recommendedTypeChecked`, `...svelte.configs.recommended` y `...svelte.configs.prettier`.
  - `languageOptions.globals: globals.browser` y `parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }`.
  - Para `**/*.svelte`: `parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.svelte'] }`.
  - Para `**/*.js`: `tseslint.configs.disableTypeChecked` y `globals.node`. Son los archivos de config.
- [ ] En `tsconfig.json`, agregar `test/**/*.ts` a `include`. No agregar `node` a `types`, porque `src/` no debe ver los tipos de Node. Cada archivo de `test/` los pide con `/// <reference types="node" />`.
- [ ] Correr `pnpm exec eslint .`. Se espera que salga sin errores.
- [ ] Correr `pnpm exec svelte-check --fail-on-warnings`. Se espera `0 errors and 0 warnings`.
- [ ] Prueba negativa, que se revierte: agregar a `src/ui/App.svelte` un `<img src="x.png">` sin `alt` y una función `async` llamada sin `await` en el `<script>`. `svelte-check` tiene que fallar por el `alt` y ESLint por `@typescript-eslint/no-floating-promises`. Mostrar las dos salidas y revertir.
- [ ] Commit: `chore: agregar ESLint y svelte-check`.

### Tarea 3: reglas de zonas con su test

**Archivos:**
- Crear: `.dependency-cruiser.js` y `test/zones.test.ts`.
- Crear fixtures en `test/fixtures/zones/src/`:
  - **Felices:** `ui/App.ts`, `image/index.ts`, `image/internal/decode.ts`, `segmentation/index.ts`, `segmentation/engine/runner.ts`, `segmentation/engine/session/create.ts` y `model/index.ts`.
  - **Prohibidos:** `image/uses-ui.ts`, `ui/deep-image.ts`, `ui/DeepImage.svelte`, `ui/uses-model.ts` e `image/uses-engine.ts`.
- Modificar: `vite.config.ts` y `package.json`.

**Interfaces:**
- Produce: las reglas `not-to-ui`, `ui-only-public-api`, `ui-not-to-model` y `engine-only-in-engine`, que la tarea 4 usa para la prueba con `src/`.

**Fixtures:** cada uno tiene una línea de import y un `export`. Los imports van sin extensión, salvo los de `.svelte`.

| Archivo | Importa | Regla que dispara |
|---|---|---|
| `ui/App.ts` | `../image/index`, `../segmentation/index` | ninguna |
| `segmentation/index.ts` | `./engine/runner` | ninguna |
| `segmentation/engine/runner.ts` | `onnxruntime-web` | ninguna |
| `segmentation/engine/session/create.ts` | `onnxruntime-web` | ninguna (borde) |
| `image/index.ts` | `./internal/decode` | ninguna |
| `image/uses-ui.ts` | `../ui/App` | `not-to-ui` |
| `ui/deep-image.ts` | `../image/internal/decode` | `ui-only-public-api` |
| `ui/DeepImage.svelte` | `../image/internal/decode` (en `<script lang="ts">`) | `ui-only-public-api` (borde) |
| `ui/uses-model.ts` | `../model/index` | `ui-not-to-model` |
| `image/uses-engine.ts` | `onnxruntime-web` | `engine-only-in-engine` |

`onnxruntime-web` no está instalado, así que en los fixtures también salta `not-to-unresolvable`. Por eso el test filtra las cuatro reglas de zonas.

- [ ] En `vite.config.ts`, importar `defineConfig` desde `vitest/config` y agregar `test: { include: ['src/**/*.test.ts', 'test/**/*.test.ts'], environment: 'node' }`.
- [ ] Script `test`: `vitest run`.
- [ ] Crear los fixtures de la tabla.
- [ ] Escribir `test/zones.test.ts`:
  - Carga las opciones con `extractDepcruiseOptions('.dependency-cruiser.js')`.
  - Corre `cruise(['src'], { ...options, baseDir: 'test/fixtures/zones' })` una vez, en `beforeAll`.
  - Toma `output.summary.violations`, filtrado a las cuatro reglas de zonas, como pares `{ from, rule }`.
  - Tests:
    - `allows public api and engine imports`: los archivos felices no tienen violaciones.
    - `flags each forbidden import with its rule`: `rulesFrom('src/image/uses-ui.ts')` es `['not-to-ui']`, y lo mismo para cada fila prohibida de la tabla.
    - `reads imports inside svelte components`: `rulesFrom('src/ui/DeepImage.svelte')` es `['ui-only-public-api']`.
    - `reports nothing else`: hay exactamente 5 violaciones de zonas.
- [ ] Correr `pnpm test`. Se espera FAIL porque todavía no existe `.dependency-cruiser.js`.
- [ ] Mostrar `.dependency-cruiser.js` al usuario y crearlo como ESM (`export default`):
  - Reglas de zonas, todas con `severity: 'error'` y un `comment` en español que cite la ADR 0005:
    - `not-to-ui`: `from: { pathNot: '^src/ui/' }`, `to: { path: '^src/ui/' }`.
    - `ui-only-public-api`: `from: { path: '^src/ui/' }`, `to: { path: '^src/(image|segmentation)/', pathNot: '^src/(image|segmentation)/index\\.ts$' }`.
    - `ui-not-to-model`: `from: { path: '^src/ui/' }`, `to: { path: '^src/model/' }`.
    - `engine-only-in-engine`: `from: { pathNot: '^src/segmentation/engine/' }`, `to: { path: '(^|/)onnxruntime-web(/|$)' }`.
  - Reglas estándar: `no-circular`, `not-to-unresolvable`, `not-to-dev-dep` (con `dependencyTypesNot: ['type-only']`) y `no-non-package-json`, con el mismo formato que genera `depcruise --init`.
  - `options`: `doNotFollow: { path: 'node_modules' }`, `tsConfig: { fileName: 'tsconfig.json' }` y `tsPreCompilationDeps: true`.
- [ ] Correr `pnpm test`. Se espera PASS en los 4 tests.
- [ ] Prueba de que el test vigila la config, que se revierte: cambiar `^src/ui/` por `^src/uix/` en `not-to-ui`. `pnpm test` tiene que fallar en `flags each forbidden import`. Mostrar la salida y revertir.
- [ ] Commit: `test: agregar reglas de zonas con dependency-cruiser y su test`.

### Tarea 4: el script `check` y la prueba de punta a punta

**Archivos:** modificar `package.json` y `README.md`.

- [ ] Script `check`: `prettier --check . && eslint . && svelte-check --fail-on-warnings && depcruise --config .dependency-cruiser.js src && vitest run`.
- [ ] Correr `time pnpm check`. Se espera que pase y que el tiempo `real` sea menor a 30 s.
- [ ] Prueba de punta a punta, que se revierte: crear `src/image/index.ts` con `import '../ui/App.svelte';`. `pnpm check` tiene que fallar en el paso de depcruise con `not-to-ui`. Mostrar la salida y borrar el archivo.
- [ ] En `README.md`, agregar `pnpm check` y `pnpm format` a los comandos, con una línea cada uno.
- [ ] Commit: `chore: agregar script pnpm check`.
- [ ] Revisar contra las ADR 0005, 0008, 0009 y 0013 y contra `docs/requisitos.md`. Anotar el estado en el issue 4 y mostrarle al usuario el título y el cuerpo del PR. Todavía no hay plantilla de PR (llega con la CI, issue 6), así que el cuerpo sigue el formato del PR #14. En la sección de tests no escritos: la prueba negativa de la tarea 2 y la de punta a punta de la tarea 4 son manuales.
