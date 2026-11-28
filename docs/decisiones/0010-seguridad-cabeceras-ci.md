---
estado: aceptada
fecha: 2026-11-27
---
# 0010. Seguridad: cabeceras, entrada, modelo y CI

## Contexto
Sin cuentas ni servidor, las amenazas son la cadena de suministro (npm y Actions), las fotos como entrada no confiable y la integridad del modelo descargado.

## Opciones
- **Controles nativos del stack y de GitHub.** Pro: casi sin dependencias nuevas. Contra: más configuración inicial.
- **Herramientas externas pagas** *(no discutida)*. Contra: costo y terceros.

## Decisión
- **Cabeceras en `_headers`:** CSP con `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`, `img-src 'self' blob: data:`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'none'` y Trusted Types. Además `Referrer-Policy: no-referrer`, una `Permissions-Policy` que niega cámara, micrófono y ubicación, y `X-Content-Type-Options: nosniff`. COOP/COEP y `connect-src` hacia otro origen quedan abiertos hasta la investigación.
- **Entrada:** solo JPEG, PNG y WebP validados por contenido. Sin SVG. Límite de megapíxeles antes de decodificar. `createImageBitmap` dentro de un `try`. Los nombres de archivo nunca se insertan como HTML.
- **Modelo:** el SHA-256 de cada archivo queda fijado en el código y se verifica antes de usarlo.
- **Secretos:** la app no tiene. Secret scanning y push protection de GitHub activados.
- **Dependencias:** ADR 0008, más `pnpm audit` y el chequeo de licencias en `pnpm verify`.
- **CI:** actions fijadas por SHA, exigido por la política del repo. `permissions: contents: read` por defecto. Prohibido `pull_request_target`. zizmor en la CI. Dependabot también para `github-actions`.
- **Revisión:** Mozilla Observatory sobre producción una vez y cada vez que cambie `_headers`.

## Consecuencias
- No está confirmado que Svelte 5 funcione con `style-src` estricto. Si los tests muestran una violación, se resuelve con otra ADR.
- Autenticación, sesiones, límites de uso y la "trifecta letal" no aplican.

## Cómo se verifica
- Playwright falla ante cualquier violación de la CSP.
- El smoke verifica las cabeceras en producción.
- zizmor y la política de SHA fallan ante un workflow inseguro.

## Fuentes (2026-11-27)
- https://github.blog/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/
- https://docs.zizmor.sh/audits/
- https://github.com/sveltejs/svelte/issues/6662
