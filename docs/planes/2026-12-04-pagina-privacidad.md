# Privacidad en su propia página — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** mover la privacidad del inicio a `/privacidad/` y `/en/privacy/`, con un aviso en la página si hay fotos cargadas al ir a ella.

**Architecture:** `seo.ts` pasa a conocer dos páginas (`home` y `privacy`) para rutas, `<head>` y sitemap. Una segunda entrada de Vite (`privacy.html` → `src/ui/privacy-main.ts` → `PrivacyPage.svelte`) da una página sin el código de la app; el prerender la llena por idioma y borra la plantilla suelta. El inicio pierde la sección y gana un `LeaveDialog.svelte`.

**Tech Stack:** Svelte 5, Vite (multi-página), TypeScript, Vitest (Node), Playwright con axe.

**Spec:** `docs/specs/2026-12-04-pagina-privacidad.md` (contenido: `docs/specs/2026-12-03-privacidad.md`).

## Global Constraints
- Interfaz en español neutro con tuteo, y en inglés; caracteres dentro de `scripts/font/chars.txt` (lo revisa `test/font.test.ts`). Identificadores en inglés, comentarios en español.
- Nada sale del equipo; la CSP no cambia. Sin paquetes nuevos, sin router.
- JS y CSS iniciales del inicio ≤ 100 KB (ADR 0011). La página de privacidad no importa `App.svelte` ni el motor.
- `x-default` a la versión en inglés (ADR 0019).
- Lighthouse mide cada HTML de `dist/` (SEO = 100): no puede quedar un `privacy.html` suelto.
- TDD: cada test se ve fallar antes del código.

## Review Focus
1. **"Salir" seguido del aviso del navegador** (dos avisos) cuando hay fotos sin descargar. → Task 4, e2e que falla si aparece un `beforeunload` (`page.on('dialog')`).
2. **Volver con "atrás"** desde la página de privacidad al inicio: la app arranca limpia, sin errores (no hay fotos que restaurar). → Task 4, e2e `goBack()` sin errores de página.
3. **La plantilla `privacy.html` servida tal cual** en `/privacy.html`, sin prerender. → Task 2, e2e: 404 o no existe en `dist`.
4. **El chip y `LangHint` en la página de privacidad** llevando al inicio del otro idioma en vez de a su privacidad. → Task 2 y Task 3.
5. **Ctrl/Cmd + clic con fotos** mostrando el aviso o navegando la pestaña actual. → Task 4.

---

### Task 1: rutas, `<head>`, sitemap y lista sin conexión

**Files:**
- Modify: `src/ui/seo.ts`, `src/ui/seo.test.ts`, `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`, `scripts/offline.ts`, `test/offline.test.ts`, `test/prerender.test.ts` (si `sitemapXml` necesita caso)

**Interfaces:**
- Produces:
  - `type Page = 'home' | 'privacy'`; `PAGES: readonly Page[]`
  - `pagePath(lang: Lang, page: Page = 'home'): string` → `/`, `/en/`, `/privacidad/`, `/en/privacy/`
  - `pageUrl(lang, origin, page = 'home')`
  - `seoHead(lang, origin, page = 'home')`: con `privacy`, `<title>` `privacyMetaTitle`, descripción `privacyMetaDescription`, `canonical` y `hreflang` de la página, `og:url` de la página, sin JSON-LD.
  - Claves: `privacyMetaTitle` ("Privacidad · Contour" / "Privacy · Contour"), `privacyMetaDescription` (textos de la spec), `privacyBack` ("← Volver a Contour" / "← Back to Contour"), `leaveTitle`, `leaveBody`, `leaveYes`, `leaveNo` (textos de la spec).
  - `precacheList` suma `privacidad/index.html` → `/privacidad/` y `en/privacy/index.html` → `/en/privacy/`.

- [ ] **Step 1: tests que fallan.** `seo.test.ts`: las cuatro rutas; `seoHead('es', o, 'privacy')` contiene el título, `canonical` `o/privacidad/`, `hreflang="en"` a `o/en/privacy/`, `x-default` a `o/en/privacy/`, y no contiene `application/ld+json`; `seoHead('es', o)` sigue igual que antes. `i18n.test.ts` ya cubre ≤ 160 en `metaDescription`: sumar el mismo caso para `privacyMetaDescription`. `offline.test.ts`: las dos páginas en la lista.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/seo.test.ts src/ui/i18n test/offline.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mismo comando → PASS; `pnpm check` → PASS.
- [ ] **Step 5:** commit `feat: rutas y head de la página de privacidad`.

### Task 2: la página

**Files:**
- Create: `privacy.html` (copia de `index.html` con `<script type="module" src="/src/ui/privacy-main.ts">`), `src/ui/privacy-main.ts`, `src/ui/PrivacyPage.svelte`, `test/e2e/privacy-page.spec.ts`
- Modify: `vite.config.ts` (`build.rollupOptions.input`: `index.html` y `privacy.html`), `src/ui/entry-server.ts` (`renderPage(lang, origin, page)`), `scripts/prerender.ts` (por cada idioma y página; borra `dist/privacy.html`; sitemap con las cuatro URL), `src/ui/PrivacySection.svelte` (h1 y h2 en vez de h2 y h3; sin `tabindex`), `src/ui/TopBar.svelte` (prop `page: Page`: el chip va a `pagePath(other, page)`; en `privacy`, la marca es un enlace a `pagePath(lang)`), `src/ui/LangHint.svelte` (prop `page`)

**Interfaces:**
- Consumes: Task 1.
- Produces: `<PrivacyPage {lang} />`; `TopBar` y `LangHint` con `page?: Page` (por defecto `home`).

- [ ] **Step 1: tests que fallan** en `privacy-page.spec.ts`, para `/privacidad/` y `/en/privacy/`:
  - `<h1>` "Privacidad"/"Privacy"; `<title>`; `canonical`; los 7 enlaces de ayuda; el texto de "Qué guarda tu navegador";
  - sin JS (`javaScriptEnabled: false`): el `<h1>` y el enlace a `/licencias.txt`;
  - el chip lleva a `/en/privacy/` (y de vuelta a `/privacidad/`); "← Volver a Contour" y la marca llevan a `/`;
  - con `locale: 'en-US'` en `/privacidad/`, `LangHint` enlaza `/en/privacy/`;
  - la página no pide nada bajo `/modelo/` ni el worker del motor (`page.on('request')`);
  - `request.get('/privacy.html')` no devuelve la plantilla (status 404 o el HTML no trae `<!--app-head-->`);
  - axe sin violaciones;
  - `test/prerender.test.ts` o `sitemapXml`: las cuatro URL.
- [ ] **Step 2:** `node scripts/prerender.ts --mode e2e` y `pnpm exec playwright test test/e2e/privacy-page.spec.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rebuild y el mismo e2e → PASS; `pnpm check` → PASS; `node scripts/check-size.ts` ≤ 100 KB.
- [ ] **Step 5:** commit `feat: página de privacidad`.

### Task 3: el inicio sin la sección

**Files:**
- Modify: `src/ui/App.svelte` (sin `PrivacySection`; candado a `pagePath(lang, 'privacy')`), `src/ui/TopBar.svelte` (enlace "Privacidad" a la página), `src/ui/SaveModelPrompt.svelte` (enlace a la página), `test/e2e/privacy.spec.ts` (pasa a probar los enlaces del inicio), `test/e2e/lang-hint.spec.ts` (el final legible se mide en `/privacidad/`), `test/e2e/batch.spec.ts` (quita los tests de `jumpTo`; los reemplaza Task 4)
- Delete: `src/ui/jump.ts`

- [ ] **Step 1: tests que fallan:** `/` no tiene `region` "Privacidad"; el candado, la barra de escritorio y el enlace de la pregunta de "Guardar" tienen `href` `/privacidad/` (`/en/privacy/` en inglés) y, sin fotos, llevan ahí.
- [ ] **Step 2:** rebuild y `pnpm exec playwright test test/e2e/privacy.spec.ts test/e2e/lang-hint.spec.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rebuild y `pnpm exec playwright test test/e2e/privacy.spec.ts test/e2e/lang-hint.spec.ts test/e2e/empty-screen.spec.ts test/e2e/batch.spec.ts test/e2e/save-model.spec.ts` → PASS.
- [ ] **Step 5:** commit `feat: el inicio enlaza la página de privacidad`.

### Task 4: el aviso con fotos cargadas

**Files:**
- Create: `src/ui/LeaveDialog.svelte` (`<dialog>` modal como `QualityDialog.svelte`)
- Modify: `src/ui/App.svelte` (un manejador para los enlaces a Privacidad: con `batch.items.length > 0` y clic sin modificadores, `preventDefault` y abre el aviso; "Salir" marca `leaving` para que `beforeunload` no avise y hace `location.assign(href)`), `src/ui/TopBar.svelte` y `src/ui/SaveModelPrompt.svelte` (prop `onprivacy?: (event: MouseEvent) => void`), `test/e2e/privacy.spec.ts`

**Interfaces:**
- Produces: `<LeaveDialog {lang} onleave onstay />`.

- [ ] **Step 1: tests que fallan** (escritorio con la barra, celular con la pregunta de "Guardar" en `?fake=slow`):
  - con una foto en cola: el clic abre un `dialog` "¿Salir a Privacidad?" y la URL no cambia;
  - "Quedarme" lo cierra, la foto sigue y el foco vuelve al enlace; Esc igual;
  - "Salir" navega a `/privacidad/` sin ningún diálogo del navegador (`page.on('dialog')` no se llama) con una foto lista sin descargar;
  - Ctrl + clic (escritorio): no abre el aviso y la pestaña actual sigue con la foto;
  - desde `/privacidad/`, `goBack()` vuelve al inicio sin errores de página (el fixture falla con cualquier error);
  - axe sin violaciones con el aviso abierto.
- [ ] **Step 2:** rebuild y `pnpm exec playwright test test/e2e/privacy.spec.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rebuild y el mismo e2e → PASS.
- [ ] **Step 5:** commit `feat: aviso antes de salir a Privacidad con fotos cargadas`.

### Task 5: documentos, capturas y suite completa

**Files:**
- Modify: `docs/specs/2026-12-03-privacidad.md` (dónde está: remite al #80), `docs/specs/2026-11-29-app.md` (sección "Privacidad"), `docs/specs/2026-11-29-seo.md` (las dos URL nuevas)

- [ ] **Step 1:** las ediciones.
- [ ] **Step 2:** `pnpm check` y la suite e2e completa → PASS.
- [ ] **Step 3:** capturas en escritorio y celular, claro y oscuro: la página de privacidad y el aviso.
- [ ] **Step 4:** commit `docs: privacidad en su propia página`.
