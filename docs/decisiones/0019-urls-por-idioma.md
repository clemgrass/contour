---
estado: aceptada
fecha: 2026-11-29
---
# 0019. Una URL por idioma: `/` en español y `/en/` en inglés

## Contexto
Contour tiene que aparecer en Google en español y en inglés (issue 11). Hasta ahora, la spec de la app elige el idioma en el navegador, sobre una sola URL, con `navigator.languages` y `localStorage`.

Google no ve así el segundo idioma:
- Googlebot rastrea sobre todo desde EE. UU. y no manda `Accept-Language`. Con una página que cambia de idioma según quien la visita, "Google might not crawl, index, or rank all your content for different locales".
- Recomienda "different URLs for each language version of a page rather than using cookies or browser settings", anotadas con `hreflang`.
- Desaconseja redirigir según el idioma: "Avoid automatically redirecting users from one language version of a site to a different language version".

La ADR 0012 pide detectar el idioma del navegador y un selector visible. Esta ADR mantiene las dos cosas y cambia de dónde sale el idioma de la página.

## Opciones
- **`/` en español y `/en/` en inglés.**
  - Pro: dos URLs indexables sin redirecciones. El enlace corto, que es el que más se comparte en Chile, llega en español.
  - Contra: la raíz no es neutral. Quien busca en inglés llega a `/en/` por Google, pero si alguien le pasa el enlace corto llega a `/`.
- **`/` en inglés y `/es/` en español.**
  - Pro: la raíz queda en el idioma con más búsquedas.
  - Contra: el enlace corto llega en inglés a quien lo comparte en Chile.
- **`/es/` y `/en/`, con `/` para elegir.**
  - Pro: simétrico.
  - Contra: la raíz tiene que hacer algo. Si es una página para elegir idioma, es un clic más. Si redirige con JS, Google lo desaconseja. Además hay más URLs y más casos que probar.
- **Una URL con detección en el cliente** (lo que había).
  - Contra: Google indexa un solo idioma.

## Decisión
- **URLs:**
  - `/` sirve la página en español y `/en/` en inglés. Cada una es un archivo estático: `dist/index.html` y `dist/en/index.html` (ADR 0020).
  - `<html lang>` viene fijo en cada archivo.
  - La forma canónica de la versión en inglés lleva la barra final. `/en` responde 307 hacia `/en/`, que es el comportamiento por defecto de Cloudflare (`html_handling: auto-trailing-slash`). Los enlaces internos siempre usan `/en/`.
- **Anotaciones en el `<head>` de las dos páginas,** con URLs absolutas:
  - `canonical` hacia sí misma, nunca hacia la otra versión;
  - `hreflang="es"` hacia `/`;
  - `hreflang="en"` hacia `/en/`;
  - `hreflang="x-default"` hacia `/en/`.
- **Selector:** el chip de idioma es un enlace `<a>` a la otra versión. Al tocarlo, la elección se guarda en `localStorage`.
- **Aviso de la otra versión:**
  - Aparece si el primer idioma de `navigator.languages` que empieza con `es` o `en` no es el de la página, y la persona no eligió antes el idioma de la página.
  - Está escrito en el otro idioma ("This page is also in English", "Esta página también está en español") y enlaza a esa versión.
  - Cerrarlo guarda el idioma de la página como elección.
  - Se muestra después de hidratar, en un elemento fijo que no mueve el resto de la página (CLS ≤ 0,1, ADR 0011).
- **Nunca se redirige por idioma.**

## Consecuencias
- El HTML de cada URL es igual para todos. La detección solo decide si aparece el aviso, y corre después de hidratar (ADR 0020).
- Lo guardado en `localStorage` sigue siendo una preferencia de idioma. La sección de privacidad no cambia.
- Cambia la sección "Idioma y tema" de `docs/specs/2026-11-29-app.md`. Ahí queda anotado.
- Si se pasa a un dominio propio, cambian las URLs absolutas de `canonical`, `hreflang`, el sitemap y Open Graph. Salen de una sola constante.

## Cómo se verifica
- **Playwright:**
  - `/` trae `lang="es"` y `/en/` trae `lang="en"`. Los dos traen el mismo trío de `hreflang` y un `canonical` hacia sí mismos.
  - Con el navegador en inglés, `/` muestra el aviso y la URL no cambia. Con el navegador en español, no lo muestra.
  - Cerrar el aviso o tocar el chip guarda la elección, y el aviso no vuelve.
- **Lighthouse CI:** los audits `hreflang` y `canonical` pasan en `/` y en `/en/`.

## Fuentes (2026-11-29)
- https://developers.google.com/search/docs/specialty/international/locale-adaptive-pages (actualizada 2025-12-10)
- https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites (2025-12-10)
- https://developers.google.com/search/docs/specialty/international/localized-versions (2026-09-21)
- https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls (2026-07-10)
- https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/
- Sin verificar: qué devuelve `navigator.languages` en el renderer de Google. No importa, porque el HTML no depende de eso.
