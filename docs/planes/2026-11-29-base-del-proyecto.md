# Base del proyecto: plan de implementación

> **Para agentes:** usa superpowers:executing-plans tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** un proyecto Svelte 5 + Vite 8 + TypeScript que compila y se sirve con `pnpm build` y `pnpm preview` desde una copia limpia.

**Arquitectura:** archivos escritos a mano. El usuario instala las dependencias con los comandos que le da Claude. El punto de entrada está en `src/ui/` y las demás zonas quedan vacías.

**Stack:** Node 26.13.1, pnpm 12.22.0, Svelte 5.59.1, Vite 8.3.8, @sveltejs/vite-plugin-svelte 7.3.1, TypeScript 6.0.3, @tsconfig/svelte 5.0.9.

**Spec:** `docs/specs/2026-11-29-base-del-proyecto.md`

## Restricciones globales
- Versiones exactas de la tabla del spec. Sin `^` ni `~`.
- Claude no instala: da el comando con `!` y lo corre el usuario.
- `pnpm-workspace.yaml` es un archivo de verificación: se muestra al usuario antes de crearlo.
- Identificadores en inglés y comentarios en español.
- Sin tests en esta tarea: Vitest llega en el issue 4. La verificación es el build, el preview y la copia limpia. Se declara en el PR.

## Foco de revisión
1. **Instalación limpia con `strictDepBuilds`:** si una dependencia trae un script de instalación, `pnpm install --frozen-lockfile` falla. La tarea 4 lo prueba.
2. **`packageManager` distinto del pnpm local:** pnpm descargaría otra versión. La tarea 1 comprueba que `pnpm --version` dé 12.22.0.
3. **Una dependencia distribuida sin aviso:** algo dentro de `dist/` que falta en `THIRD_PARTY_LICENSES`. La tarea 3 revisa el bundle.
4. **Preview que responde 200 con la página vacía:** la tarea 2 comprueba que el HTML servido carga el JS y que el texto se monta.
5. **Tipos no revisados:** `vite build` no revisa tipos. Es un riesgo aceptado hasta `svelte-check` (issue 4).

---

### Tarea 1: versiones y gestor de paquetes

**Archivos:** crear `.node-version`, `package.json`, `pnpm-workspace.yaml` y `.gitignore`.

- [ ] `.node-version` con `26.13.1`.
- [ ] `package.json`: `name: "contour"`, `private: true`, `type: "module"`, `license: "MIT"`, `packageManager: "pnpm@12.22.0"`. Scripts: `dev: "vite"`, `build: "vite build"`, `preview: "vite preview"`.
- [ ] `pnpm-workspace.yaml` con los cinco ajustes de la ADR 0008 (los valores están en el spec). Mostrarlo antes de crearlo.
- [ ] `.gitignore` con `node_modules/` y `dist/`.
- [ ] Darle al usuario los comandos:
  - `! pnpm add -E svelte@5.59.1`
  - `! pnpm add -E -D vite@8.3.8 @sveltejs/vite-plugin-svelte@7.3.1 typescript@6.0.3 @tsconfig/svelte@5.0.9`
- [ ] Comprobar: `pnpm --version` da `12.22.0`. `package.json` tiene versiones sin prefijo. Existe `pnpm-lock.yaml`.
- [ ] Commit: `chore: fijar versiones de Node y pnpm, y agregar dependencias base`.

### Tarea 2: esqueleto de la app

**Archivos:** crear `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `src/ui/main.ts`, `src/ui/App.svelte` y `src/{image,segmentation,model}/.gitkeep`.

- [ ] `vite.config.ts`: `defineConfig({ plugins: [svelte()] })`.
- [ ] `tsconfig.json` extiende `@tsconfig/svelte/tsconfig.json` e incluye `src/**/*.ts` y `src/**/*.svelte`. Agrega `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax` y `types: ["svelte", "vite/client"]`. Tiene una referencia a `tsconfig.node.json`, que cubre `vite.config.ts`.
- [ ] `index.html`: `lang="es"`, `meta charset` y `viewport`, `<title>Contour</title>`, `<div id="app"></div>` y el script de módulo `/src/ui/main.ts`.
- [ ] `src/ui/main.ts`: `mount(App, { target })`. Si falta `#app`, lanza un `Error`.
- [ ] `src/ui/App.svelte`: un `<h1>Contour</h1>`. Es provisorio: la interfaz llega con los issues 9 y 10.
- [ ] Correr `pnpm build`. Se espera que termine sin errores y deje `dist/index.html` y `dist/assets/*.js`.
- [ ] Correr `pnpm preview` en segundo plano y luego `curl` a `/` y al JS. Ambos deben dar 200. Revisar con Claude in Chrome que se vea "Contour".
- [ ] Commit: `chore: agregar esqueleto de Svelte con Vite y zonas`.

### Tarea 3: licencias y README

**Archivos:** crear `LICENSE`, `THIRD_PARTY_LICENSES` y `README.md`.

- [ ] `LICENSE`: texto MIT estándar con `Copyright (c) 2026 Contour contributors`.
- [ ] Revisar qué paquetes terminan en `dist/`: los comentarios de licencia del bundle y `pnpm licenses list --prod`. Por cada uno, copiar a `THIRD_PARTY_LICENSES` el nombre, la versión, la licencia y el texto de `node_modules/<pkg>/LICENSE`.
- [ ] `README.md` en español: qué es (la frase de AGENTS.md), requisitos (Node de `.node-version`, pnpm de `packageManager`), los comandos `pnpm install`, `pnpm dev`, `pnpm build` y `pnpm preview`, un enlace a `docs/` y la licencia.
- [ ] Commit: `docs: agregar licencia, avisos de terceros y README`.

### Tarea 4: verificar desde una copia limpia

- [ ] `git clone` de la rama en el scratchpad.
- [ ] El usuario corre ahí `! pnpm install --frozen-lockfile`. Se espera que termine sin errores de builds bloqueados.
- [ ] Correr `pnpm build` y `pnpm preview` en la copia, con `curl` que dé 200. Mostrar la salida.
- [ ] Revisar contra las ADR 0003, 0005, 0006 y 0008. Anotar el estado en el issue 3 y mostrar al usuario el título y el cuerpo del PR.
