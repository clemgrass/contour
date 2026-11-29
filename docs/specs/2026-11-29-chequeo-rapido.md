# Chequeo rápido: `pnpm check` (issue 4)

## Qué y por qué
Un solo comando que se corre antes de cerrar cada tarea. Revisa formato, lint, tipos, tests en Node y las reglas de zonas de la ADR 0005. Sin él, la regla "corre `pnpm check`" de AGENTS.md no tiene a qué apuntar.

**Listo cuando:** `pnpm check` corre en menos de 30 s y falla con un import prohibido de prueba.

**Fuera de alcance:** Vitest Browser Mode, Playwright, Lighthouse, `pnpm audit`, licencias y el hook `pre-push` (issue 5). CI (issue 6).

## Enfoques para probar el import prohibido
- **A. Test automático con fixtures.** Elegido por el usuario (2026-11-29). Una carpeta de ejemplo con un import prohibido por regla y un test de Vitest que le corre dependency-cruiser con la config real. Si una regla se rompe, el check falla. Además es el primer test de Vitest.
- **B. Prueba manual en el PR.** Descartado. Cuesta menos, pero no queda nada que avise si una regla deja de funcionar.

## Versiones
Revisadas en el registro de npm el 2026-11-29. Cada una es la más nueva que acepta `minimumReleaseAge` (7 días, contados hasta la hora). Todas MIT.

| Paquete | Versión | Publicada | Notas |
|---|---|---|---|
| eslint | 10.15.0 | 2026-11-13 | Node `>=24` |
| @eslint/js | 10.0.1 | 2026-02-06 | ESLint 10 no la trae incluida |
| typescript-eslint | 8.73.0 | 2026-11-16 | acepta `typescript >=4.8.4 <6.1.0` |
| eslint-plugin-svelte | 3.24.1 | 2026-11-07 | trae `svelte-eslint-parser` |
| globals | 17.14.0 | 2026-11-01 | |
| prettier | 3.10.1 | 2026-11-12 | |
| prettier-plugin-svelte | 4.2.0 | 2026-11-17 | |
| svelte-check | 4.7.8 | 2026-11-01 | acepta `typescript ^5 \|\| ^6` |
| vitest | 5.1.1 | 2026-11-18 | acepta `vite ^8`; Node `>=26` |
| dependency-cruiser | 18.8.0 | 2026-11-16 | Node `>=26`. La 18.9.0 (2026-11-22 18:02 UTC) aún no cumple 7 días; pnpm la rechazó |
| @types/node | 26.6.6 | 2026-10-28 | solo para los tests de Node |

- **Sin `eslint-config-prettier`** (decisión de Claude): ESLint 10 ya no trae reglas de formato, y eslint-plugin-svelte tiene su propia config `prettier`.
- **Vitest 5:** la ADR 0009 cita el blog de Vitest 4, pero no fija versión. No hay choque.

## Diseño

### Reglas de zonas (dependency-cruiser)
Lo que pide la ADR 0005:
- **`not-to-ui`:** ningún archivo fuera de `src/ui/` importa `src/ui/`.
- **`ui-only-public-api`:** `ui` importa `image` y `segmentation` solo por su `index.ts`. *Decisión de Claude:* la ADR no define "API pública". Este archivo es la convención.
- **`ui-not-to-model`:** `ui` no importa `model`. *Decisión de Claude:* así leo "ui usa image y segmentation"; el modelo se pide a través de `segmentation`.
- **`engine-only-in-engine`:** `onnxruntime-web` se importa solo dentro de `src/segmentation/engine/`.

Las reglas estándar de dependency-cruiser: `no-circular`, `not-to-unresolvable`, `not-to-dev-dep` (el código de `src/` no importa `devDependencies`) y `no-non-package-json`.

Quedan sin regla: `image` ↔ `segmentation` ↔ `model`. La ADR no los restringe.

### Test de las reglas
- Fixtures en `test/fixtures/zones/src/`, que imitan las zonas. El test corre dependency-cruiser con la config real y `baseDir` en esa carpeta.
- **Feliz:** `ui` importa `image/index.ts` y `segmentation/index.ts`, y `segmentation/engine/` importa `onnxruntime-web`. Cero violaciones.
- **Borde:** un `.svelte` de `ui` que importa un archivo interno de `image` (dependency-cruiser tiene que leer Svelte); `onnxruntime-web` en una subcarpeta de `engine/` (permitido).
- **Negativo:** un archivo por regla de zonas, y cada uno dispara exactamente su regla.
- ESLint y `svelte-check` no revisan los fixtures. Sus imports son prohibidos a propósito.

### Herramientas
- **Prettier:** código y config (`ts`, `js`, `svelte`, `json`, `css`, `html`, `yaml`), con `prettier-plugin-svelte` y comillas simples, como el código actual. *Decisión de Claude:* no formatea Markdown, para no reescribir las ADR ni las tablas de `docs/`. Ignora `pnpm-lock.yaml` y `dist/`.
- **ESLint:** `eslint.config.js` en JS, para no depender de `jiti`. Usa `@eslint/js` recommended, `typescript-eslint` `recommendedTypeChecked` (con tipos, para atrapar promesas sin `await` en el worker) y `eslint-plugin-svelte` `recommended` + `prettier`, con `globals.browser`. *Decisión de Claude:* `recommendedTypeChecked` y no `strictTypeChecked`, porque la versión estricta trae reglas ruidosas que `svelte-check` ya cubre en parte.
- **Tipos, en dos proyectos:** `tsconfig.app.json` cubre `src/`, sin tipos de Node, y lo revisa `svelte-check --fail-on-warnings`. `tsconfig.node.json` cubre `vite.config.ts` y `test/`, con tipos de Node, y lo revisa `tsc`. `tsconfig.json` solo los referencia. Hacen falta dos porque los tipos de Vite cargan `@types/node` en todo el programa que los incluye (hallazgo de la revisión final). `svelte-check --fail-on-warnings` es *decisión de Claude*, para que los avisos de accesibilidad no pasen en silencio (ADR 0012).
- **Vitest:** entorno Node. Busca `src/**/*.test.ts` y `test/**/*.test.ts`. Deja espacio para los proyectos de navegador del issue 5.

### Scripts
- `check`: Prettier (`--check`), ESLint, `svelte-check`, `tsc` del proyecto de Node, dependency-cruiser sobre `src` y `vitest run`, en ese orden y cortando al primer error.
- `format`: `prettier --write .`.

### Proceso
- El usuario instala con el comando que le da Claude.
- `eslint.config.js` y `.dependency-cruiser.*` se muestran antes de crearlos (CLAUDE.md).
- Con `strictDepBuilds`, la instalación falla si alguna dependencia trae un script de instalación. Si pasa, decide el usuario.

## Cómo se verifica
- `time pnpm check` dura menos de 30 s.
- El test de fixtures falla si se borra o se rompe cualquier regla de zonas. Se prueba una vez rompiéndola a propósito.
- `pnpm check` falla si se agrega a `src/` un import prohibido. Se prueba una vez y se revierte.
