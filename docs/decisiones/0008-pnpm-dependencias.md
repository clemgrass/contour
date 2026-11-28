---
estado: aceptada
fecha: 2026-11-27
---
# 0008. pnpm y política de dependencias

## Contexto
Si cada máquina usa otra versión, el resultado cambia. Un paquete inventado, recién publicado o con scripts de instalación es una puerta de entrada.

## Opciones
- **pnpm.** Pro: edad mínima de versión (`minimumReleaseAge`), bloqueo de scripts de instalación (`allowBuilds`, `strictDepBuilds`), versiones exactas. Contra: hay que instalarlo aparte de Node.
- **npm** *(no discutida a fondo)*. Contra: menos controles de cadena de suministro integrados.
- **Actualizaciones con Renovate.** Pro: más potente. Contra: más configuración.
- **Sin bot de actualizaciones.** Contra: depende de acordarse.

## Decisión
- pnpm. Versiones fijadas en `.node-version` (Node 26 LTS exacto), `packageManager` en `package.json` (pnpm exacto) y `pnpm-lock.yaml` versionado. La CI instala con `--frozen-lockfile`.
- En `pnpm-workspace.yaml`: `minimumReleaseAge: 10080` (7 días), `minimumReleaseAgeStrict: true`, `savePrefix: ''`, `allowBuilds` vacío y `strictDepBuilds: true`.
- Cada versión inicial es la más nueva con al menos 7 días el día que se instala.
- Instala y actualiza el usuario. La IA da el comando con `!` y antes muestra licencia, último release, mantenedores y que el paquete existe. Lo abandonado se descarta.
- Dependabot: un PR semanal agrupado, con cooldown de 7 días. Las actualizaciones de seguridad llegan al tiro. El usuario hace el merge.

## Consecuencias
- Autorizar los scripts de un paquete es una decisión del usuario y queda anotada.
- Workers Builds y GitHub Actions leen los mismos archivos de versión.

## Cómo se verifica
- `pnpm install --frozen-lockfile` en la CI.
- pnpm rechaza una versión con menos de 7 días.

## Fuentes (2026-11-27)
- https://pnpm.io/settings/dependency-resolution
- https://pnpm.io/supply-chain-security
- https://github.com/nodejs/release
- https://developers.cloudflare.com/workers/ci-cd/builds/build-image/
- https://github.blog/changelog/2026-07-14-dependabot-version-updates-introduce-default-package-cooldown/
