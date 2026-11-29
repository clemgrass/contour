---
estado: propuesta
fecha: 2026-11-29
---
# 0017. Excepción a la ADR 0007: NEL de Cloudflare en workers.dev

## Contexto
La ADR 0007 promete que nada sale del equipo. En `workers.dev`, Cloudflare agrega a cada respuesta `NEL` y `Report-To`. Con esas cabeceras, el navegador le manda a `a.nel.cloudflare.com` un informe por cada petición al sitio que falla.

El primer preview del issue 8 (commit `7ab4925`, 2026-11-29) mostró que `! NEL` y `! Report-To` en `_headers` no las quitan: Cloudflare las agrega después de aplicar ese archivo. Todas las demás cabeceras de `_headers` sí llegan.

Lo que contiene el informe, según la especificación W3C y el ejemplo de Cloudflare:
- La URL pedida, el método, el referrer, la IP del servidor, el protocolo, el código, el tiempo y el tipo de error.
- Nunca el contenido: las fotos no viajan por la red (ADR 0007).
- La política trae `success_fraction: 0.0`, así que de las peticiones que funcionan no se informa nada.

Cloudflare dice que guarda el ASN, el país y la ciudad del cliente, no la IP. Además, ya ve cada petición, porque es el hosting (ADR 0001).

## Opciones
- **Aceptar NEL como excepción documentada.**
  - Pro: no cambia la arquitectura; el informe solo trata errores de red con URLs públicas, y va al mismo proveedor que ya sirve el sitio.
  - Contra: el navegador sí manda algo fuera de la página, a un origen que la CSP no controla.
- **Un Worker con código que quite las cabeceras.**
  - Contra: rompe la ADR 0001, `_headers` deja de aplicarse a esas respuestas, y no hay garantía de que funcione, porque NEL podría agregarse después del Worker.
- **Un dominio propio, con NEL apagado en la zona.**
  - Pro: Cloudflare documenta un interruptor por zona y un apagado permanente a través de soporte.
  - Contra: cuesta cerca de USD 10 al año, y no está verificado que el apagado funcione con un Worker de archivos estáticos. Queda en `docs/preguntas-abiertas.md`.

## Decisión
Mientras el sitio esté en `*.workers.dev`, se acepta NEL de Cloudflare como única excepción a "nada sale del equipo". `_headers` no intenta quitarlo, y el smoke no lo revisa. La sección "Privacidad" de la página lo dice en simple.

## Consecuencias
- La promesa pública pasa a ser: las fotos y lo que haces nunca salen del equipo. Si una petición al sitio falla, el navegador puede avisarle a Cloudflare del error.
- Si se pasa a un dominio propio, esta ADR se revisa y se intenta apagar NEL en la zona.

## Cómo se verifica
- `curl -sI` de producción muestra `nel` con `success_fraction` en `0.0`. Si cambia, se vuelve a decidir.
- La sección "Privacidad" menciona NEL cuando exista.

## Fuentes (2026-11-29)
- https://developers.cloudflare.com/network-error-logging/
- https://w3c.github.io/network-error-logging/ (§4.1.4, §4.1.5 y §5.2)
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Network_Error_Logging
- Smoke contra el preview `chore-deploy-cloudflare-contour.clemgrass.workers.dev`, commit `7ab4925` (PR #20).
- Sin verificar: qué navegadores implementan NEL.
