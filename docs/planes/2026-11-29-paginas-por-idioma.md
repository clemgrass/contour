# Páginas por idioma prerenderizadas: plan de implementación (issue 31)

> **Para agentes:** sub-skill requerida: superpowers:subagent-driven-development o superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** el build genera `dist/index.html` (es) y `dist/en/index.html` (en), cada uno con su texto, sus metadatos de SEO, `robots.txt` y `sitemap.xml`. El navegador hidrata con `hydrate()`.

**Arquitectura:**
- `pnpm build` pasa a ser `node scripts/prerender.ts`, que hace tres cosas con la API de Vite:
  1. el build del cliente;
  2. un build SSR de `src/ui/entry-server.ts` en `node_modules/.contour-ssr/`;
  3. el render de cada idioma sobre la plantilla `dist/index.html`.
- El `<head>` de SEO es un string que arma `src/ui/seo.ts`, fuera de Svelte. Así nunca se hidrata ni pasa por Trusted Types.

**Stack:** Svelte 5.59.1 (`render` de `svelte/server`, `hydrate`), Vite 8.3.8 (API `build`), Vitest 5, Playwright 1.65, lhci 0.16.1. Sin dependencias nuevas.

**Spec:** `docs/specs/2026-11-29-seo.md`, ADR 0019 y ADR 0020.

## Restricciones globales
- CSP sin scripts en línea. El JSON-LD va como `<script type="application/ld+json">` escrito en el HTML, nunca inyectado con JS (ADR 0020).
- El HTML generado conserva los comentarios de Svelte. No se minifica (ADR 0020).
- No se usa `hydratable` (ADR 0020).
- Los componentes no leen `navigator`, `localStorage`, `matchMedia` ni `window` al iniciarse (ADR 0020).
- URLs: `/` es español y `/en/` inglés. `canonical` apunta a sí misma. `hreflang` lleva `es` → `/`, `en` → `/en/` y `x-default` → `/en/`, todas absolutas (ADR 0019).
- El título tiene 60 caracteres como máximo y la descripción 160 (spec).
- `robots.txt` es exactamente el de la spec. El sitemap lleva las dos URLs, sin `lastmod`.
- El origen sale de `SITE_URL`. En Workers Builds (`WORKERS_CI`) el build falla si falta. Fuera de ahí, el valor por defecto es `http://localhost:4173`, el puerto de `vite preview` en Playwright. *Decisión de Claude.*
- Presupuestos de la ADR 0011 sin cambios: JS y CSS ≤ 100 KB y CLS ≤ 0,1.
- Identificadores en inglés y comentarios en español. Tests: caso feliz, de borde y negativo (ADR 0009).
- Los commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Foco de revisión
1. **Un cuerpo con `$&` o `$'`.** `String.replace` con un string de reemplazo interpreta esos patrones y corrompe el HTML. Hay que usar una función de reemplazo. Test en la tarea 4.
2. **`SITE_URL` con barra final o con ruta** (`https://x.dev/`, `https://x.dev/app`). Lo esperado: la barra se quita y la ruta se rechaza. Test en la tarea 4.
3. **Textos con `"`, `&`, `<` o `</script>`.** Los atributos se escapan y el JSON-LD escapa `<` como `<`. Test en la tarea 2.
4. **`<html lang>` ausente o raro.** `main.ts` falla con un error claro y no hidrata en otro idioma. Test de `parseLang` en la tarea 1.
5. **`/en` sin barra.** Cloudflare responde 307 hacia `/en/`. El smoke lo revisa en producción (tarea 6).

---

### Tarea 1: diccionario mínimo

**Archivos:**
- Crear: `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`, `src/ui/i18n/index.ts`
- Test: `src/ui/i18n/i18n.test.ts` (proyecto `node`)

**Interfaces:**
- Produce:
  - `type Lang = 'es' | 'en'`
  - `const LANGS: readonly Lang[]`, en el orden `['es', 'en']`
  - `type Messages`: las claves de `es` como `string`, para que `en.ts` falle en TypeScript si le falta una
  - `function t(lang: Lang): Messages`
  - `function parseLang(value: string): Lang`, que lanza `Error` si `value` no es `es` ni `en`
- Claves y textos (los de SEO salen de la spec; los del héroe, del tablero de diseño):

| Clave | es | en |
|---|---|---|
| `metaTitle` | Quitar fondo de fotos gratis, sin subirlas · Contour | Remove Background from Photos Free, No Upload · Contour |
| `metaDescription` | Quita el fondo de tus fotos en el navegador. Gratis, sin cuenta y sin subir nada: tus fotos nunca salen de tu equipo. Descarga un PNG transparente o con color. | Remove the background from your photos in your browser. Free, no account, no upload: your photos never leave your device. Download a transparent or colored PNG. |
| `heroTitle` | Quita el fondo de tus fotos. | Remove the background from your photos. |
| `heroLead` | Gratis y sin cuentas. Tus fotos nunca salen de tu equipo. | Free, no account. Your photos never leave your device. |

- [ ] **Paso 1: tests que fallan.**
  - `keeps titles within 60 characters`, para cada idioma de `LANGS`;
  - `keeps descriptions within 160 characters`;
  - `has no empty message`;
  - `parseLang accepts es and en`;
  - `parseLang rejects "", "ES", "es-CL" and "fr"`, con un error que nombre el valor recibido.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/i18n`. Esperado: FALLA porque el módulo no existe.
- [ ] **Paso 3:** implementar los tres archivos.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: diccionario mínimo con los textos de SEO`.

### Tarea 2: metadatos del `<head>`

**Archivos:**
- Crear: `src/ui/seo.ts`
- Test: `src/ui/seo.test.ts` (proyecto `node`)

**Interfaces:**
- Consume: `Lang`, `LANGS` y `t` de la tarea 1.
- Produce:
  - `function pagePath(lang: Lang): '/' | '/en/'`
  - `function pageUrl(lang: Lang, origin: string): string`, que devuelve `origin + pagePath(lang)`. `origin` llega sin barra final.
  - `function escapeHtml(text: string): string`, que escapa `& < > "`.
  - `function jsonLd(data: unknown): string`, que devuelve `JSON.stringify` con `<` reemplazado por `<`.
  - `function seoHead(lang: Lang, origin: string): string`. Devuelve, en este orden:
    - `<title>` y `<meta name="description">`;
    - `<link rel="canonical">`;
    - tres `<link rel="alternate" hreflang>`: `es`, `en` y `x-default`;
    - `og:type=website`, `og:site_name=Contour`, `og:title`, `og:description` y `og:url` (igual al canonical);
    - `twitter:card=summary_large_image`;
    - el JSON-LD `{"@context":"https://schema.org","@type":"WebSite","name":"Contour","url":"<origin>/"}`.

    Sin `og:image` ni `og:locale`: la imagen llega en el #26.

- [ ] **Paso 1: tests que fallan.** Usan `origin = 'https://contour.example.workers.dev'`.
  - `points canonical and og:url to the page itself`: `/` para `es` y `/en/` para `en`.
  - `lists the same hreflang trio on both pages, with x-default to /en/`.
  - `never points canonical to the other language`.
  - `escapes quotes, ampersands and angle brackets`: `escapeHtml('a "b" & <c>')` da `a &quot;b&quot; &amp; &lt;c&gt;`.
  - `keeps </script> out of JSON-LD`: `jsonLd({ x: '</script>' })` no contiene `</script>`, y `JSON.parse` lo devuelve igual.
  - `writes the WebSite JSON-LD with the root URL`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/seo`. Esperado: FALLA.
- [ ] **Paso 3:** implementar `src/ui/seo.ts`.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: metadatos de SEO por idioma`.

### Tarea 3: `App` con idioma, entrada de servidor y `hydrate()`

**Archivos:**
- Modificar:
  - `src/ui/App.svelte`: prop `lang`, y `<main>` con `<h1>{heroTitle}</h1><p>{heroLead}</p>`;
  - `src/ui/main.ts`;
  - `index.html`;
  - `src/ui/App.browser.test.ts`.
- Crear: `src/ui/entry-server.ts`

**Interfaces:**
- Consume: `t`, `parseLang`, `LANGS` y `Lang` de la tarea 1. `seoHead` y `pagePath` de la tarea 2.
- Produce:
  - `App.svelte`: `let { lang }: { lang: Lang } = $props()`.
  - `entry-server.ts` exporta `renderPage(lang: Lang, origin: string): { head: string; body: string }` y reexporta `LANGS` y `pagePath`. El `head` es `seoHead(...)` más el `head` de `render()`.
  - `index.html` es la plantilla:
    - `<html lang="es">`;
    - `<!--app-head-->` en el `<head>`, sin `<title>`;
    - `<div id="app"><!--app-body--></div>`.
  - `main.ts`:
    - `lang = parseLang(document.documentElement.lang)`;
    - en producción, `hydrate(App, { target, props: { lang } })`;
    - con `import.meta.env.DEV`, `mount`, porque `vite dev` sirve la plantilla sin prerender (solo en español).

- [ ] **Paso 1: test que falla.** En `App.browser.test.ts`:
  - `renders the Spanish heading`: monta con `lang: 'es'` y espera `Quita el fondo de tus fotos.`;
  - `renders the English heading`: `lang: 'en'`.
- [ ] **Paso 2:** `pnpm exec vitest run --project browser`. Esperado: FALLA porque `App` no tiene la prop.
- [ ] **Paso 3:** implementar los archivos de arriba.
- [ ] **Paso 4:** `pnpm exec vitest run --project browser && pnpm check`. Esperado: PASA, también dependency-cruiser.
- [ ] **Paso 5:** commit `feat: App por idioma con entrada de servidor`.

`pnpm build` todavía no prerenderiza, así que `home.spec.ts` se arregla en la tarea 5. Esta tarea no corre Playwright.

### Tarea 4: build que prerenderiza

**Archivos:**
- Crear: `scripts/prerender.ts`
- Test: `test/prerender.test.ts`
- Modificar:
  - `package.json`: `"build": "node scripts/prerender.ts"`, y en `verify` se reemplaza `vite build` por `pnpm build`.

**Interfaces:**
- Consume: el módulo SSR compilado, `node_modules/.contour-ssr/entry-server.js`, con `renderPage`, `LANGS` y `pagePath`. Se tipa con una interfaz local y se revisa su forma en tiempo de ejecución, porque `tsconfig.node` no ve los `.svelte`.
- Produce (funciones puras y exportadas):
  - `resolveSiteUrl(env: Record<string, string | undefined>): string`:
    - toma `SITE_URL` sin espacios y sin la barra final;
    - si falta y `WORKERS_CI` tiene valor, lanza un error que menciona `SITE_URL` y el README;
    - si falta fuera de Workers Builds, devuelve `http://localhost:4173`;
    - rechaza lo que no sea `http` ni `https`, una ruta distinta de `/`, una query y un hash.
  - `fillTemplate(template: string, lang: Lang, page: { head: string; body: string }): string`:
    - reemplaza `<html lang="es">` por el idioma, y `<!--app-head-->` y `<!--app-body-->` con funciones de reemplazo;
    - lanza un error si alguno de los tres no aparece exactamente una vez.
  - `robotsTxt(origin: string): string`: exactamente el texto de la spec, con `Sitemap: <origin>/sitemap.xml` y un salto de línea final.
  - `sitemapXml(urls: string[]): string`: `urlset` con el namespace `http://www.sitemaps.org/schemas/sitemap/0.9`, un `<url><loc>` por URL con `escapeXml`, y sin `lastmod`.
  - Bloque `import.meta.main`, con `--mode <modo>` opcional que pasa a las dos llamadas de `build()`:
    1. `build({ mode })`;
    2. `build({ mode, build: { ssr: 'src/ui/entry-server.ts', outDir: 'node_modules/.contour-ssr', emptyOutDir: true, copyPublicDir: false } })`;
    3. importa el módulo SSR y lee `dist/index.html` como plantilla;
    4. escribe `dist/index.html`, `dist/en/index.html`, `dist/robots.txt` y `dist/sitemap.xml`.

- [ ] **Paso 1: tests que fallan.**
  - `resolveSiteUrl`:
    - `strips the trailing slash`;
    - `defaults to localhost:4173 outside Workers Builds`;
    - `fails in Workers Builds without SITE_URL`: `{ WORKERS_CI: '1' }` lanza un error con `/SITE_URL/`;
    - `rejects a path, a query and ftp`.
  - `fillTemplate`:
    - `sets the language and fills head and body`;
    - `keeps $& and $' in the body as written`: un body `<p>$&$'</p>` sale igual;
    - `fails when a placeholder is missing or repeated`.
  - `robotsTxt` y `sitemapXml`: comparan contra el texto exacto. `escapes & in a URL`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node test/prerender`. Esperado: FALLA.
- [ ] **Paso 3:** implementar `scripts/prerender.ts` y cambiar `package.json`.
- [ ] **Paso 4:** `pnpm exec vitest run --project node test/prerender && pnpm build`. Después, `grep -c 'Remove the background' dist/en/index.html` y `cat dist/robots.txt`. Esperado: tests en verde, una coincidencia y el `robots.txt` con `http://localhost:4173`.
- [ ] **Paso 5:** commit `feat: build que prerenderiza cada idioma`.

### Tarea 5: Playwright con las dos páginas

**Archivos:**
- Modificar:
  - `test/e2e/fixtures.ts`: un fixture automático que junta los `console.warn` con `hydration_mismatch` y los `pageerror`, y falla si hay alguno;
  - `test/e2e/home.spec.ts`: el `h1` es `heroTitle`, y axe corre en `/` y en `/en/`.
- Crear: `test/e2e/languages.spec.ts`

**Interfaces:**
- Consume: las páginas de la tarea 4 servidas por `vite preview`.

- [ ] **Paso 1: tests que fallan o que cambian.** En `languages.spec.ts`, para `['/', 'es', 'Quita el fondo de tus fotos.']` y `['/en/', 'en', 'Remove the background from your photos.']`:
  - `serves <path> in <lang>`: `<html lang>` y el `h1`.
  - `annotates canonical and hreflang on <path>`:
    - el canonical es absoluto y termina en `<path>`;
    - con su origen, se espera `es` → `origin/`, `en` → `origin/en/` y `x-default` → `origin/en/`.
  - `shows the heading without JavaScript on <path>`, con `test.use({ javaScriptEnabled: false })` en un `describe`.
  - `serves robots.txt with the sitemap`: `/robots.txt` contiene `Sitemap: ` y una URL que termina en `/sitemap.xml`. `/sitemap.xml` tiene dos `<loc>`.
  - Fixture: `fails on hydration_mismatch`. Se comprueba una vez a mano: se cambia temporalmente el `h1` de `dist/en/index.html`, se ve fallar el test y se restaura. El resultado se anota en el PR.
- [ ] **Paso 2:** `pnpm build && pnpm exec playwright test`. Esperado: pasa todo en `desktop` y `mobile`.
- [ ] **Paso 3:** commit `test: páginas por idioma en Playwright`.

### Tarea 6: Lighthouse SEO, smoke de producción y README

**Archivos:**
- Modificar:
  - `lighthouserc.cjs`: `'categories:seo': ['error', { minScore: 1 }]`. Es un archivo de verificación: el usuario aprueba el cambio al aprobar este plan.
  - `scripts/smoke.ts`;
  - `test/smoke.test.ts`;
  - `README.md`.

**Interfaces:**
- Consume: `runChecks(baseUrl, rules, requestTimeoutMs)`, que ya existe.
- Produce nuevos chequeos dentro de `runChecks`:
  - `GET /en/`: HTML, 200 y cabeceras, con `checkFile`;
  - `/` y `/en/` sin `x-robots-tag`;
  - `GET /en` → 3xx con `location` que termina en `/en/`;
  - `/robots.txt` contiene `Sitemap: ${baseUrl}/sitemap.xml`;
  - `/sitemap.xml` contiene `<loc>${baseUrl}/en/</loc>`.

- [ ] **Paso 1: tests que fallan** en `test/smoke.test.ts`. `goodSite()` suma `/en/`, `/en` (307), `/robots.txt` y `/sitemap.xml`.
  - `fails when the page carries X-Robots-Tag`;
  - `fails when robots.txt lacks the sitemap of this origin`;
  - `fails when /en/ does not answer 200`;
  - `fails when /en does not redirect to /en/`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node test/smoke`. Esperado: FALLA.
- [ ] **Paso 3:** implementar los chequeos y la assertion de Lighthouse.
- [ ] **Paso 4: README.** Dos secciones:
  - "Origen del sitio": crear la variable `SITE_URL`, con el mismo valor que `PRODUCTION_URL`, en Workers Builds (Settings > Build > Variables and secrets).
  - "Search Console": propiedad URL-prefix, verificación con la meta tag y envío del sitemap.
- [ ] **Paso 5:** `pnpm verify`, con `systemd-run --user --scope -p MemoryMax=2G -p MemorySwapMax=1G`. Esperado: verde, y lhci mide `/index.html` y `/en/index.html`.
- [ ] **Paso 6:** commit `feat: SEO en Lighthouse CI y smoke de producción`.

### Cierre (fuera de las tareas)
- **Antes del push:** el usuario crea `SITE_URL` en Workers Builds. Sin ella, el build del preview falla a propósito.
  - **Sin verificar:** el nombre exacto del menú y que la variable llegue al comando de build. Lo muestra el primer preview.
- **Con el preview:**
  - `curl -sI` revisa `X-Robots-Tag: noindex` y el 307 de `/en`;
  - capturas de `/` y `/en/` en escritorio y celular con Claude in Chrome.
