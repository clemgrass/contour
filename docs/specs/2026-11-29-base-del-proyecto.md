# Base del proyecto (issue 3)

Aprobado por el usuario el 2026-11-29.

## Qué y por qué
La base del proyecto, para que las tareas que siguen (check, verify, CI, deploy) tengan dónde correr. Svelte 5, Vite 8 y TypeScript estricto (ADR 0006), con las versiones fijadas que pide la ADR 0008, las zonas de la ADR 0005 y la licencia de la ADR 0003.

**Listo cuando:** `pnpm build` y `pnpm preview` funcionan desde una copia limpia.

**Fuera de alcance:** ESLint, Prettier, `svelte-check`, tests y dependency-cruiser (issue 4); verify y hooks (issue 5); interfaz y diseño (issue 9).

## Enfoques
- **Archivos escritos a mano e instalación hecha por el usuario.** Elegido. Solo entra lo necesario y cada versión se revisa antes de instalarla.
- **`pnpm create vite` con la plantilla `svelte-ts`.** Descartado. Corre código descargado, trae ejemplos que habría que borrar y no respeta la ADR 0008.

## Versiones
Revisadas en el registro de npm y en nodejs.org el 2026-11-29. Cada una es la más nueva que tiene al menos 7 días (publicada el 2026-11-22 o antes).

| Pieza | Versión | Licencia | Publicada |
|---|---|---|---|
| Node (`.node-version`) | 26.13.1 LTS | MIT | 2026-11-10 |
| pnpm (`packageManager`) | 12.22.0 | MIT | 2026-11-17 |
| svelte | 5.59.1 | MIT | 2026-11-20 |
| vite | 8.3.8 | MIT | 2026-11-11 |
| @sveltejs/vite-plugin-svelte | 7.3.1 | MIT | 2026-09-23 |
| @tsconfig/svelte | 5.0.9 | MIT | 2026-11-11 |
| typescript | 6.0.3 | Apache-2.0 | 2026-04-16 |

- **pnpm 12.22.0 y no 12.23.0:** la 12.23.0 recién cumple 7 días hoy. La 12.22.0 es la que el usuario ya tiene instalada, así que pnpm no descarga otra.
- **TypeScript 6.0.3 y no 7.0.2:** decidido por el usuario. `svelte-check` 4.7.8 (issue 4) solo acepta `typescript ^5 || ^6`.

## Diseño
- `svelte` va en `dependencies` porque se distribuye en el bundle. Lo demás va en `devDependencies`.
- `pnpm licenses list --prod` no basta para saber qué se distribuye. Por un lado, incluye las dependencias del compilador de Svelte, que no llegan al bundle. Por otro, no incluye el código que inyecta Vite (el polyfill de `modulepreload`), que no aparece en los source maps. Corrección hecha en la revisión final.
- `pnpm-workspace.yaml` lleva los ajustes de la ADR 0008: `minimumReleaseAge: 10080`, `minimumReleaseAgeStrict: true`, `savePrefix: ''`, `allowBuilds` vacío y `strictDepBuilds: true`.
- El punto de entrada es `src/ui/main.ts`, que monta `src/ui/App.svelte`. Así nadie importa `ui` (ADR 0005). `index.html` queda en la raíz.
- `src/image`, `src/segmentation` y `src/model` quedan vacías, con `.gitkeep`.
- `tsconfig.json` extiende `@tsconfig/svelte`, con `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch` y `verbatimModuleSyntax`. `tsconfig.node.json` cubre `vite.config.ts`.
- Scripts: `dev`, `build` (`vite build`) y `preview`.
- `LICENSE`: MIT, "Copyright (c) 2026 Contour contributors" (decisión de Claude: no la ata a una persona).
- `THIRD_PARTY_LICENSES`: el aviso de cada paquete que termina dentro de `dist/`. Por ahora, Svelte y lo que aparezca al revisar el build.
- `README.md`: corto y en español. Qué es, cómo correrlo y la licencia.
- `.gitignore`: `node_modules/` y `dist/`.

## Riesgos
- Con `allowBuilds` vacío y `strictDepBuilds: true`, la instalación falla si una dependencia trae un script de instalación. Si pasa, decide el usuario.
