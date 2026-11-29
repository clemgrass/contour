# Contour

Quita el fondo de tus fotos en el navegador. Las fotos nunca salen del equipo. Gratis, sin cuentas, código MIT.

> En construcción. Todavía no quita fondos.

## Requisitos
- Node: la versión de `.node-version`.
- pnpm: la versión de `packageManager` en `package.json`.
- Chromium de Playwright, para `pnpm verify`: `pnpm exec playwright install chromium`.

## Comandos
```sh
pnpm install --frozen-lockfile   # instala lo que fija el lockfile
pnpm dev                         # servidor de desarrollo
pnpm build                       # compila el sitio en dist/
pnpm preview                     # sirve dist/ en local
pnpm check                       # chequeo rápido: formato, lint, tipos, zonas y tests en Node
pnpm verify                      # chequeo completo: check, audit, licencias, tamaño, Chromium, Playwright y Lighthouse
pnpm format                      # formatea el código con Prettier
pnpm test                        # todos los tests de Vitest, en Node y en Chromium
```

`pnpm install` activa el hook `.githooks/pre-push`, que corre `pnpm verify` antes de cada push.

## CI
Cada PR corre tres checks en GitHub Actions. Los tres son obligatorios para el merge:
- `verify`: lo mismo que `pnpm verify`.
- `zizmor`: audita la seguridad de `.github/workflows/`.
- `title`: el título del PR sigue Conventional Commits, porque es el mensaje del commit en `main`.

Dependabot abre los lunes un PR agrupado para npm y otro para GitHub Actions, con versiones de al menos 7 días. Las actualizaciones de seguridad llegan de inmediato.

## Deploy
Cloudflare Workers sirve `dist/` como archivos estáticos, sin código de Worker (ADR 0001). Lo despliega Workers Builds: GitHub no guarda ningún token de Cloudflare.

Tres ambientes, con el mismo build y las mismas cabeceras (`public/_headers`):
- **Local:** `pnpm build && pnpm preview`.
- **Preview:** cada PR. Workers Builds comenta la URL en el PR.
- **Producción:** cada merge a `main`, en `https://contour.<subdominio>.workers.dev`.

### Configuración inicial (una vez)
1. En el panel de Cloudflare, crea un Worker llamado `contour` (el nombre de `wrangler.jsonc`). Cualquier plantilla sirve: el primer deploy la reemplaza.
2. En Settings > Builds, conéctalo al repo:
   - Rama de producción: `main`.
   - Comando de build: `pnpm build`.
   - Comando de deploy: `npx wrangler deploy`.
   - Comando de preview: `npx wrangler preview`.
   - Builds de ramas que no son de producción: activados.
3. En GitHub, crea la variable `PRODUCTION_URL` con la URL de producción (Settings > Secrets and variables > Actions > Variables).

Workers Builds usa el Node de `.node-version`, el pnpm de `packageManager` y el wrangler del `package.json`.

### Smoke
Después de cada push a `main`, el workflow `smoke` espera a que producción sirva ese commit (`/version.json`). Después revisa:
- la página y sus assets;
- las cabeceras, contra `public/_headers`;
- que `_headers`, `.assetsignore` y `.vite/` no se publiquen.

Para correrlo contra un preview, con el sha completo de 40 caracteres (`git rev-parse HEAD`):

```sh
pnpm smoke <url-del-preview> <sha>
```

En local, contra `pnpm preview`, los tres chequeos de 404 fallan: `vite preview` sirve esos archivos y Cloudflare no.

### Volver atrás
1. Vuelve a una versión anterior:
   - **Panel:** Worker > Deployments > ⋯ > Rollback.
   - **Terminal:** `pnpm exec wrangler rollback [VERSION_ID] --message "motivo"`. Sin ID, vuelve a la versión anterior.
2. Corre el workflow `smoke` a mano (Actions > Smoke > Run workflow) con el `sha` de la versión restaurada.

Se puede volver a cualquiera de las 100 versiones más recientes; las de más de 30 días pueden no estar. Un rollback no cambia `main`: el próximo merge despliega encima. Para que el arreglo dure, revierte el commit con un PR.

## Documentos
- `docs/requisitos.md`: qué hace la app y por qué.
- `docs/decisiones/`: las decisiones de arquitectura (ADR).
- `AGENTS.md`: cómo se trabaja en el proyecto.

## Licencia
MIT, en `LICENSE`. El código de terceros que se distribuye está en `THIRD_PARTY_LICENSES`.
