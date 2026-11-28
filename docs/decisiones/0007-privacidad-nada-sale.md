---
estado: aceptada
fecha: 2026-11-27
---
# 0007. Privacidad: nada sale del equipo

## Contexto
La promesa central es que las fotos nunca salen del equipo y que la app no guarda datos de nadie. Las fotos sí son datos personales: tienen caras.

## Opciones
- **Nada sale, y la CSP lo hace cumplir.** Pro: la promesa es una garantía técnica, verificable leyendo las cabeceras. Contra: no hay datos de uso ni de errores reales.
- **Cloudflare Web Analytics.** Pro: sin cookies. Contra: carga un script de terceros y abre la CSP.
- **Un servicio de errores (Sentry u otro).** Pro: errores reales. Contra: manda datos a un tercero.

## Decisión
- La app no trata datos personales: procesa las fotos solo en el equipo de quien la usa. El autor no las recibe, no las guarda y no accede a ellas.
- Sin analytics, cookies, servicios de errores ni recursos de terceros en tiempo de ejecución. Las fuentes son de licencia abierta y se alojan en el sitio.
- La CSP lleva `connect-src 'self'`. Abrirla a otro origen requiere una ADR.
- La página tiene una sección "Privacidad" en simple: nada sale, qué guarda el navegador (el modelo en caché) y que no hay analytics ni cookies.
- Hay un botón para borrar el modelo descargado.
- Ley 21.663 no aplica. No es asesoría legal.

## Consecuencias
- La única excepción posible es el origen del modelo, si la investigación concluye que conviene servirlo desde fuera.
- Los errores se depuran con el botón "Copiar diagnóstico" (ADR 0005).

## Cómo se verifica
- El smoke verifica la CSP en producción.
- Los tests de Playwright fallan si la página pide algo a otro origen.

## Fuentes (2026-11-27)
- https://www.bcn.cl/balance-legislativo/detalle/ficha_LEY_21719_2024-12-13
- https://www.camara.cl/cms/2026/11/05/proteccion-de-datos-comision-aprobo-postergar-entrada-en-vigencia-de-la-ley/
- https://developers.cloudflare.com/web-analytics/faq/
