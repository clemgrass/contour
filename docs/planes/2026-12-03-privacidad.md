# Sección de privacidad — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** una sección de privacidad al final de la página, con enlaces desde el candado, la barra de escritorio y la pregunta de "Guardar", el borrado a mano por navegador, `/licencias.txt`, y la barra del idioma sin tapar el final.

**Architecture:** los datos de los navegadores (nombre, ruta y ayuda por idioma) viven en `src/ui/privacy.ts`, puro y probado en Node. Los textos van en `i18n/es.ts` y `en.ts`. Un componente `PrivacySection.svelte` los muestra al final de `App.svelte`, así entra en el HTML prerenderizado. El prerender copia `THIRD_PARTY_LICENSES` a `licencias.txt`.

**Tech Stack:** Svelte 5, TypeScript, Vitest (Node), Playwright con axe.

**Spec:** `docs/specs/2026-12-03-privacidad.md` (los textos exactos están ahí; el plan no los repite).

## Global Constraints
- Interfaz en español neutro con tuteo, y en inglés. Identificadores en inglés, comentarios en español.
- Nada sale del equipo; la CSP no cambia. Sin paquetes nuevos.
- JS y CSS iniciales ≤ 100 KB comprimidos (ADR 0011).
- Todo texto visible usa solo caracteres de `scripts/font/chars.txt` (lo revisa `test/font.test.ts`). Rutas con "→".
- Enlaces externos: `https`, `target="_blank" rel="noopener noreferrer"` y "(se abre en otra pestaña)" / "(opens in a new tab)" en `sr-only`.
- TDD: cada test se ve fallar antes del código. Archivos con las herramientas de edición, no con scripts.

## Review Focus
1. **Sin JS** (o antes de hidratar), la sección y sus enlaces tienen que estar en el HTML: es la promesa escrita. → Task 2, e2e con `javaScriptEnabled: false`.
2. **Con fotos cargadas** la sección sigue al final y no se cruza con el lote ni la vista grande. → Task 2, e2e que agrega una foto y la encuentra.
3. **La barra del idioma a la vista** no tapa el último enlace de la sección. → Task 4.
4. **Un carácter fuera del recorte** en una ruta (por ejemplo un "›" que vuelva) se vería con la fuente de respaldo. → Task 1, el test de la fuente cubre `privacy.ts`.
5. **Un enlace de ayuda en el idioma equivocado** (la página en inglés enlazando la ayuda en español). → Task 1, test por idioma.

---

### Task 1: datos de la sección y textos

**Files:**
- Create: `src/ui/privacy.ts`, `src/ui/privacy.test.ts`
- Modify: `src/ui/i18n/es.ts`, `src/ui/i18n/en.ts`, `test/font.test.ts`

**Interfaces:**
- Produces:
  - `privacyId(lang: Lang): 'privacidad' | 'privacy'`
  - `REPO_URL = 'https://github.com/clemgrass/contour'`, `LICENSES_PATH = '/licencias.txt'`
  - `interface BrowserHelp { name: Record<Lang, string>; path: Record<Lang, string>; vendor: string; help: Record<Lang, string> }`
  - `BROWSER_HELP: readonly BrowserHelp[]`, 7 entradas en el orden de la tabla de la spec, con las rutas de la spec y las URL de `docs/investigacion/2026-12-03-borrar-datos-de-un-sitio.md`. Nombres en: "Chrome (computer)", "Safari (Mac)", "Safari (iPhone)", "Chrome (Android)". `vendor`: Chrome, Microsoft, Mozilla, Apple, Apple, Chrome, Samsung.
  - Claves nuevas en `Messages` (es y en, textos de la spec): `privacyTitle`, `privacyPhotosTitle`, `privacyPhotosBody`, `privacyStoredTitle`, `privacyStoredModel`, `privacyStoredOffline`, `privacyStoredPrefs`, `privacyStoredEnd`, `privacyTrackingTitle`, `privacyTrackingBody`, `privacyMetadataTitle`, `privacyMetadataBody`, `privacyHostTitle`, `privacyHostBody`, `privacyCodeTitle`, `privacyCodeBody`, `privacyCodeLink`, `privacyLicensesTitle`, `privacyEraseTitle` ("Cómo borrarlo a mano" / "How to delete it yourself"), `privacyEraseIntro`, `privacyEraseIos`, `privacyHelp` ("Ayuda de {vendor}" / "{vendor} Help"), `newTab`, `saveModelErase` ("También puedes borrarla en {privacy}." / "You can also delete it in {privacy}.").

- [ ] **Step 1: tests que fallan** en `src/ui/privacy.test.ts`:
  - `privacyId('es')` es `'privacidad'` y `privacyId('en')` es `'privacy'`;
  - `BROWSER_HELP` tiene 7 entradas; cada `help[lang]` empieza con `https://`; cada `path[lang]` tiene "→" y no tiene "›";
  - la ayuda en inglés de Google, Microsoft, Mozilla y Apple no contiene `hl=es`, `/es-es/` ni `/es/`, y la en español sí contiene uno de ellos; Samsung es la misma URL en los dos;
  - las entradas de Safari (iPhone) y Samsung dicen en su ruta que borran todos los sitios ("todos los sitios" / "every site").
  - En `test/font.test.ts`: un `it.each(LANGS)` que revisa con `CHARS` cada `name`, `path`, `vendor` de `BROWSER_HELP` y `privacyHelp` con el `vendor` puesto.
- [ ] **Step 2:** `pnpm exec vitest run --project node src/ui/privacy.test.ts test/font.test.ts` → FAIL (no existe `./privacy`).
- [ ] **Step 3:** escribir `privacy.ts` y las claves de `es.ts` y `en.ts` (los dos idiomas a la vez: `Messages` sale de `es`).
- [ ] **Step 4:** mismo comando → PASS; `pnpm exec vitest run --project node src/ui/i18n` → PASS (ningún texto vacío).
- [ ] **Step 5:** commit `feat: textos y ayudas de la sección de privacidad`.

### Task 2: la sección y sus enlaces

**Files:**
- Create: `src/ui/PrivacySection.svelte`, `test/e2e/privacy.spec.ts`
- Modify: `src/ui/App.svelte` (sección al final de `.page`, después de `</main>`; línea del candado como `<a href="#…">`), `src/ui/TopBar.svelte` (enlace "Privacidad", oculto bajo 1024 px), `src/ui/SaveModelPrompt.svelte` (después de `saveModelBody`, `saveModelErase` partido en `{privacy}` con un `<a>` en el medio)

**Interfaces:**
- Consumes: todo lo de Task 1.
- Produces: `<PrivacySection {lang} />`, un `<section id={privacyId(lang)} aria-labelledby>` con un `<h2>`.

- [ ] **Step 1: tests que fallan** en `test/e2e/privacy.spec.ts`:
  - `/` y `/en/`: `getByRole('heading', { level: 2, name: 'Privacidad' | 'Privacy' })` visible al bajar; la sección tiene `id` `privacidad` / `privacy`; 7 enlaces de ayuda con `target="_blank"` y `rel` que contiene `noopener` y `noreferrer`; el de Firefox en `/en/` apunta a `support.mozilla.org/en-US/`.
  - Sin JS (`test.use({ javaScriptEnabled: false })`): la sección y el enlace a `/licencias.txt` están.
  - Clic en "Todo ocurre en tu navegador." → la URL termina en `#privacidad` y el título está en el viewport.
  - Escritorio: el enlace "Privacidad" de la barra existe y lleva a `#privacidad`. Celular: no está visible.
  - Con `?fake=slow`, la pregunta de "Guardar" tiene un enlace "Privacidad" a `#privacidad`.
  - Con una foto agregada, la sección sigue después del `<main>` (su caja empieza bajo la del `main`).
  - axe sin violaciones con la sección a la vista, en los dos idiomas.
- [ ] **Step 2:** `node scripts/prerender.ts --mode e2e` y `pnpm exec playwright test test/e2e/privacy.spec.ts` → FAIL (no hay sección).
- [ ] **Step 3:** escribir `PrivacySection.svelte` con los tokens (como `SaveModelPrompt`: `--surface`, `--line`, `--muted`), y los cambios en `App`, `TopBar` y `SaveModelPrompt`.
- [ ] **Step 4:** rebuild y el mismo e2e → PASS; `pnpm exec playwright test test/e2e/empty-screen.spec.ts test/e2e/save-model.spec.ts` → PASS (la línea del candado y la pregunta siguen igual).
- [ ] **Step 5:** commit `feat: sección de privacidad`.

### Task 3: `/licencias.txt`

**Files:**
- Modify: `scripts/prerender.ts` (copiar `THIRD_PARTY_LICENSES` a `join(outDir, 'licencias.txt')` antes de `buildServiceWorker`), `test/e2e/privacy.spec.ts`

- [ ] **Step 1: test que falla:** `request.get('/licencias.txt')` → 200, `content-type` empieza con `text/plain`, el cuerpo contiene `onnxruntime-web` y `MODNet` y es igual a `THIRD_PARTY_LICENSES`.
- [ ] **Step 2:** rebuild y e2e → FAIL (404).
- [ ] **Step 3:** la copia en el prerender, con un comentario que diga por qué no se versiona otra copia.
- [ ] **Step 4:** rebuild y e2e → PASS; `pnpm exec playwright test test/e2e/offline.spec.ts` → PASS (la lista del service worker no la suma).
- [ ] **Step 5:** commit `feat: servir las licencias de terceros`.

### Task 4: la barra del idioma no tapa el final

**Files:**
- Modify: `src/ui/LangHint.svelte` (dentro del `{#if other}`, un espacio `aria-hidden` en el flujo, al final, del alto de la barra más su margen), `test/e2e/lang-hint.spec.ts`

- [ ] **Step 1: test que falla** (en el describe de navegador en inglés, escritorio y celular): en `/`, con la barra a la vista, bajar al final (`window.scrollTo(0, document.body.scrollHeight)`); la caja del último enlace de la sección termina por encima de la caja de la barra. Y el test de CLS existente sigue en 0.
- [ ] **Step 2:** rebuild y `pnpm exec playwright test test/e2e/lang-hint.spec.ts` → FAIL (se cruzan).
- [ ] **Step 3:** el espacio. Al cerrar la barra, se va con ella.
- [ ] **Step 4:** mismo comando → PASS, con el CLS en 0.
- [ ] **Step 5:** commit `fix: la barra del idioma no tapa el final de la página`.

### Task 5: documentos y capturas

**Files:**
- Modify: `docs/specs/2026-11-29-app.md` (sección "Privacidad": remite a la spec del #75 para los textos), `docs/specs/2026-11-29-pantalla-vacia.md` (la línea del candado ya enlaza), `docs/preguntas-abiertas.md` (nombres de Chrome en Android y si borrar un sitio vacía OPFS y la caché, en un equipo real)

- [ ] **Step 1:** las ediciones.
- [ ] **Step 2:** `pnpm check` → sin errores.
- [ ] **Step 3:** capturas con Claude in Chrome (escritorio) y Playwright headless (celular), claro y oscuro, de la sección y del enlace del candado.
- [ ] **Step 4:** commit `docs: privacidad en las specs y preguntas abiertas`.
