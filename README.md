# Contour

Quita el fondo de tus fotos en el navegador. Las fotos nunca salen del equipo. Gratis, sin cuentas, código MIT.

> En construcción. Todavía no quita fondos.

## Requisitos
- Node: la versión de `.node-version`.
- pnpm: la versión de `packageManager` en `package.json`.

## Comandos
```sh
pnpm install --frozen-lockfile   # instala lo que fija el lockfile
pnpm dev                         # servidor de desarrollo
pnpm build                       # compila el sitio en dist/
pnpm preview                     # sirve dist/ en local
pnpm check                       # chequeo rápido: formato, lint, tipos, zonas y tests
pnpm format                      # formatea el código con Prettier
pnpm test                        # solo los tests de Vitest
```

## Documentos
- `docs/requisitos.md`: qué hace la app y por qué.
- `docs/decisiones/`: las decisiones de arquitectura (ADR).
- `AGENTS.md`: cómo se trabaja en el proyecto.

## Licencia
MIT, en `LICENSE`. El código de terceros que se distribuye está en `THIRD_PARTY_LICENSES`.
