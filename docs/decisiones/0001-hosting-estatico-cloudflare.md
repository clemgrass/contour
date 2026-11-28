---
estado: aceptada
fecha: 2026-11-27
---
# 0001. Hosting estático en Cloudflare Workers con Workers Builds

## Contexto
La app corre entera en el navegador, sin servidor. El hosting es la cuenta gratis de Cloudflare del autor (dado). Falta decidir cómo se sirve y cómo se despliega.

## Opciones
- **Workers con archivos estáticos, sin código de Worker, desplegado por Workers Builds.** Pro: sin servidor; las peticiones a archivos estáticos son gratis e ilimitadas; cabeceras en `_headers`; preview por PR con su URL comentada; ningún token de Cloudflare en GitHub. Contra: el build corre dos veces (CI y Cloudflare); Cloudflare no corre tests; GitHub no sabe cuándo terminó el deploy.
- **Workers desplegado desde GitHub Actions con `wrangler`.** Pro: un solo build y control total. Contra: un token de Cloudflare guardado en GitHub.
- **Cloudflare Pages** *(no discutida)*. Contra: Cloudflare recomienda Workers para proyectos nuevos y `_headers` ya funciona en Workers.

## Decisión
Workers con archivos estáticos, sin código de Worker, desplegado por Workers Builds. `main` va a producción y cada PR recibe un preview. Tres ambientes: local, preview y producción, con el mismo build y las mismas cabeceras. Configuración versionada en `wrangler.jsonc` y `_headers`. Se parte en `*.workers.dev`.

## Consecuencias
- Límites del plan gratis: 25 MiB por archivo, 20.000 archivos por versión, 3.000 minutos de build al mes.
- `_headers` no se aplica a respuestas generadas por código de Worker. Si la forma de servir el modelo exige código, ese código pone sus propias cabeceras.
- Un workflow de smoke en `main` espera a que producción sirva el commit nuevo (`version.json`) y verifica carga, cabeceras y assets.
- Volver atrás: `wrangler rollback` o el panel de Cloudflare, documentado en el README.

## Cómo se verifica
- El repo no tiene código de Worker (`main` en `wrangler.jsonc` vacío) mientras no haya otra ADR.
- El smoke después de cada deploy pasa.

## Fuentes (2026-11-27)
- https://developers.cloudflare.com/workers/static-assets/headers/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/
