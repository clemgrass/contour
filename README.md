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

## Documentos
- `docs/requisitos.md`: qué hace la app y por qué.
- `docs/decisiones/`: las decisiones de arquitectura (ADR).
- `AGENTS.md`: cómo se trabaja en el proyecto.

## Licencia
MIT, en `LICENSE`. El código de terceros que se distribuye está en `THIRD_PARTY_LICENSES`.
