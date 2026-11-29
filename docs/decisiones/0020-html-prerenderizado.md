---
estado: aceptada
fecha: 2026-11-29
---
# 0020. HTML prerenderizado con Svelte en el build

## Contexto
Hoy `index.html` trae solo `<div id="app">`, y Svelte arma toda la página con `mount()`. Google indexa contenido armado por JS, pero lo pone en una cola de render y aun así recomienda generar el HTML antes: "server-side or pre-rendering is still a great idea because it makes your website faster for users and crawlers, and not all bots can run JavaScript".

Con una URL por idioma (ADR 0019), cada página tiene que llegar con su texto, su título y sus anotaciones ya escritos.

La ADR 0006 eligió Svelte sin SvelteKit, porque la app no usa rutas ni SSR en un servidor. Esta ADR no agrega un servidor: renderiza una vez, en el build, y el resultado son archivos estáticos (ADR 0001).

## Opciones
- **Prerender con Svelte: `render()` en el build e `hydrate()` en el navegador.**
  - Pro: el texto real está en el HTML, y el LCP no espera al bundle. Hay una sola fuente de textos, el diccionario. Es el patrón de SSG que documenta Vite.
  - Contra: suma un paso al build. El markup del servidor y el del cliente tienen que coincidir. Ningún componente puede leer globals del navegador al iniciarse.
- **Solo el `<head>` por idioma, y el cuerpo con `mount()`.**
  - Pro: lo más simple.
  - Contra: Google depende de renderizar el JS. El LCP espera al bundle, sobre todo en el celular de referencia.
- **`<head>` y el texto principal escritos a mano en cada HTML, que Svelte reemplaza al montar.**
  - Contra: los textos quedan duplicados y pueden desalinearse. Reemplazar el contenido puede mover el layout (CLS).
- **SvelteKit con `adapter-static` y prerender.**
  - Contra: suma un framework con router que la app no usa, y reabre la ADR 0006 completa.
- **Un plugin de terceros para SSG.**
  - Contra: una dependencia más para un script de unas pocas decenas de líneas.

## Decisión
- **En el build:**
  - Una entrada de servidor exporta el render de `App` con el idioma como prop.
  - Un paso del build, con la API de SSR de Vite, escribe `dist/index.html` (`es`) y `dist/en/index.html` (`en`). Inserta el `body` y el `head` que devuelve `render()` en la plantilla.
- **En el navegador:** `main.ts` lee el idioma de `<html lang>` y llama a `hydrate(App, { target, props: { lang } })`.
- **Reglas para los componentes:**
  - No leen `navigator`, `localStorage`, `matchMedia` ni `window` al iniciarse. Esas lecturas van en `$effect` u `onMount`, que no corren en el servidor.
  - El tema lo pone `theme.js` en `<html data-theme>` antes del primer pintado, fuera del árbol que se hidrata.
- **Reglas para el HTML:**
  - El HTML generado conserva los comentarios: Svelte 5 los usa para hidratar.
  - No se usa `hydratable`, porque mete un `<script>` en línea que la CSP no permite.
  - Los metadatos, incluido el JSON-LD, van escritos en el HTML generado. Nunca se inyectan con JS: con `require-trusted-types-for 'script'`, escribir en un `<script>` exige un `TrustedScript`.
- **El build de pruebas** (`--mode e2e`, con `FakeSegmenter`) se prerenderiza igual, así que Playwright prueba el mismo HTML que producción.

## Consecuencias
- Cada build genera dos HTML. Lighthouse CI mide los dos.
- La página de producción con "Muy pronto" (spec de la app) llega prerenderizada.
- Una diferencia al hidratar aparece como advertencia `hydration_mismatch` en la consola. Playwright falla si la ve.
- Si la hidratación choca con Trusted Types, Svelte tiene la opción `fragments: 'tree'` (desde 5.33). El detector de CSP de Playwright lo mostraría.
- La ADR 0006 sigue vigente: Svelte y Vite, sin SvelteKit ni servidor. Su contra sobre "SSR que esta app no usa" queda precisado por esta ADR.

## Cómo se verifica
- `dist/index.html` y `dist/en/index.html` traen el titular y el texto en su idioma, sin ejecutar JS. Lo revisa un test sobre el build.
- Playwright carga las dos páginas y falla con cualquier `hydration_mismatch` o violación de la CSP.
- Playwright con JS desactivado ve el titular.
- El presupuesto de LCP de Lighthouse CI (ADR 0011).

## Fuentes (2026-11-29)
- https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics (actualizada 2026-03-04)
- https://vite.dev/guide/ssr (sección "Pre-Rendering / SSG")
- https://svelte.dev/docs/svelte/imperative-component-api (`render`, `hydrate`)
- https://svelte.dev/docs/svelte/svelte-server
- https://svelte.dev/docs/svelte/svelte-compiler (opción `fragments`)
- https://html.spec.whatwg.org/multipage/scripting.html ("prepare the script element"; setter de `textContent` con Trusted Types)
