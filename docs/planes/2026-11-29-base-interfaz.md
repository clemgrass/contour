# Base de la interfaz: plan de implementación (issue 26)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** dejar listos los tokens, Figtree recortada con su fuente de respaldo, el tema sin parpadeo, y la barra superior con el chip y el aviso de idioma, prerenderizados en `/` y `/en/`.

**Arquitectura:**
- **CSS global:** tokens y base, importado en `main.ts`. Vite lo extrae a un `.css` con hash.
- **Fuente:** el woff2 está en `src/ui/fonts/`, lo usa el CSS y se precarga desde `index.html`.
- **Tema:** `public/theme.js` es un script clásico en el `<head>`.
- **Barra y aviso:** son componentes Svelte. Lo que depende del navegador corre en `$effect`.

**Stack:** Svelte 5.59.1, Vite 8.3.8, fonttools 4.69.1 (`uv run`, fuera del proyecto), Playwright 1.65 y axe.

**Spec:** `docs/specs/2026-11-29-base-interfaz.md`, `docs/specs/2026-11-29-diseno-visual.md`, la sección "Idioma y tema" de `docs/specs/2026-11-29-app.md` y la ADR 0019.

## Restricciones globales
- CSP sin estilos en línea: nada de `style=` ni `style:` en el markup que se prerenderiza.
- Los componentes no leen `localStorage`, `navigator` ni `matchMedia` al iniciarse; eso va en `$effect` (ADR 0020).
- Claves de `localStorage`: `contour:theme` (`light` | `dark`) y `contour:lang` (`es` | `en`).
- Tokens, contraste, radios, movimiento y tipografía: exactamente los de la spec visual. Nada baja de 12 px.
- Transiciones de 120 a 220 ms, solo sobre `transform`, `opacity` y colores. Con `prefers-reduced-motion`, sin transiciones.
- Íconos: SVG en línea con `currentColor`, sin librería.
- Textos nuevos en `es.ts` y `en.ts`, cubiertos por el recorte de la fuente.
- Presupuestos: fuentes ≤ 60 KB, JS y CSS ≤ 100 KB, CLS ≤ 0,1.
- Commits con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Foco de revisión
1. **Sin `localStorage`** (modo privado o almacenamiento bloqueado): el tema y el aviso funcionan y nada lanza un error. Test en la tarea 4.
2. **`navigator.languages` vacío o sin `es` ni `en`** (por ejemplo, `['fr']`): sin aviso. Test en la tarea 4.
3. **Un texto del diccionario con un carácter fuera del recorte:** el test falla. Tarea 1.
4. **El aviso no mueve el layout:** CLS de 0 con el aviso visible. Lo revisa Playwright con `PerformanceObserver` en la tarea 4.
5. **Valor guardado inválido** (`contour:theme = "azul"`): se ignora y se sigue al sistema. Test en las tareas 3 y 4.

---

### Tarea 1: Figtree recortada y fuente de respaldo

**Archivos:**
- Crear:
  - `scripts/font/build.py`;
  - `scripts/font/chars.txt`;
  - `src/ui/fonts/figtree.woff2` (generado);
  - `src/ui/styles/font-fallback.css` (generado);
  - `test/font.test.ts`.
- Modificar: `THIRD_PARTY_LICENSES` (sección "Figtree 2.002 — OFL-1.1", con el `OFL.txt` completo) y `README.md` (sección "Fuente").

**Interfaces:**
- Uso: `uv run --no-project --with 'fonttools[woff2]==4.69.1' python -I scripts/font/build.py <Figtree[wght].ttf> <LiberationSans-Regular.ttf> <Roboto[wdth,wght].ttf>`
- `chars.txt`: ASCII imprimible (U+0020–U+007E) más `¿¡ñÑáéíóúüÁÉÍÓÚÜ×·…–—’“”`. Sin `≈` (se decide en el #35).
- `build.py`:
  1. `instancer.instantiateVariableFont(font, {"wght": (400, 700)})`;
  2. `Subsetter` con los unicodes de `chars.txt` y `layout_features` igual a `['kern', 'tnum', 'liga', 'calt']`, sin hinting;
  3. `flavor = 'woff2'`.

  Si falta un carácter, termina con código 1 y lo nombra.
- `font-fallback.css`:
  - dos `@font-face`: `"Figtree Fallback Arial"` (`local('Arial'), local('Liberation Sans')`) y `"Figtree Fallback Roboto"` (`local('Roboto')`);
  - cada una con `size-adjust` (el ancho medio de Figtree a 400 sobre el ancho medio de la de respaldo, en los caracteres de `chars.txt`) y `ascent-override`, `descent-override` y `line-gap-override` (las métricas de Figtree divididas por `size-adjust`);
  - un comentario de cabecera que dice que el archivo es generado y con qué comando.

- [ ] **Paso 1: tests que fallan** en `test/font.test.ts`.
  - `covers every character of the dictionary`: recorre todos los valores de `t('es')` y `t('en')` y cada carácter está en `chars.txt`.
  - `ships a woff2 within 60 KB`: los primeros 4 bytes son `wOF2` y pesa ≤ 61.440 bytes.
  - `keeps ≈ out until #35 decides`: `chars.txt` no contiene `≈`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node test/font`. Esperado: FALLA porque los archivos no existen.
- [ ] **Paso 3:** escribir `chars.txt` y `build.py`, bajar Roboto (permiso del usuario, 488.584 bytes, `ofl/roboto` en el mismo commit de google/fonts) a la carpeta temporal, y correr el script.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA. Además, `ls -l src/ui/fonts/figtree.woff2` muestra menos de 30 KB.
- [ ] **Paso 5:** commit `feat: Figtree recortada con fuente de respaldo medida`.

### Tarea 2: tokens, base y carga de la fuente

**Archivos:**
- Crear:
  - `src/ui/styles/tokens.css`: color, tipografía, espacio, radios y movimiento de la spec visual;
  - `src/ui/styles/base.css`: `@font-face` de Figtree (`font-weight: 400 700`, `font-display: swap`, `url('../fonts/figtree.woff2')`), `body` con `--bg` y `--fg`, la pila `Figtree, "Figtree Fallback Arial", "Figtree Fallback Roboto", sans-serif`, `:focus-visible` y el reset mínimo.
- Modificar:
  - `src/ui/main.ts`: importa `font-fallback.css`, `tokens.css` y `base.css`;
  - `index.html`: `<link rel="preload" href="/src/ui/fonts/figtree.woff2" as="font" type="font/woff2" crossorigin>`.
- Test: `test/e2e/theme.spec.ts`.

**Interfaces:**
- Produce las custom properties de la spec visual con sus mismos nombres (`--bg`, `--surface`, `--accent`, `--r`, `--dur-fast`, etc.), que usan las tareas 3 y 4.

- [ ] **Paso 1: tests que fallan.**
  - `paints white in light and black in dark`: con `emulateMedia({ colorScheme })`, el fondo calculado del `body` es `rgb(255, 255, 255)` o `rgb(0, 0, 0)`.
  - `loads Figtree from the site`: `document.fonts.check('16px Figtree')` da `true` después de `document.fonts.ready`, y la petición de la fuente va a `/assets/figtree-*.woff2`.
- [ ] **Paso 2:** `pnpm build && pnpm exec playwright test theme`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: tokens y carga de Figtree`.

### Tarea 3: tema sin parpadeo y botón de tema

**Archivos:**
- Crear: `public/theme.js` y `src/ui/ThemeToggle.svelte`.
- Modificar:
  - `index.html`: `<script src="/theme.js"></script>` en el `<head>`, antes de cualquier hoja de estilo;
  - `src/ui/i18n/es.ts` y `en.ts`: `themeToggle` ("Cambiar tema" / "Change theme").
- Test: `test/e2e/theme.spec.ts`.

**Interfaces:**
- `theme.js`:
  - lee `contour:theme` dentro de `try/catch`;
  - si vale `light` o `dark`, pone `document.documentElement.dataset.theme`;
  - si vale otra cosa, no hace nada.
- `ThemeToggle`:
  - `<button type="button" aria-label={themeToggle}>` con los dos íconos; el CSS muestra uno según el tema efectivo;
  - al tocarlo, calcula el tema efectivo (`data-theme` o `matchMedia`), pone el contrario en `data-theme` y lo guarda con `prefs`, de la tarea 4.

- [ ] **Paso 1: tests que fallan.**
  - `applies the saved theme before the app runs`:
    - `addInitScript` guarda `dark`;
    - con el sistema en claro, el fondo es negro;
    - el HTML servido tiene `<script src="/theme.js">` sin `type`, `defer` ni `async`, dentro del `<head>` y antes del primer `<link rel="stylesheet">`.
  - `toggles and remembers the theme`: tocar el botón cambia el fondo, guarda `contour:theme` y se mantiene al recargar.
  - `ignores an invalid saved theme`: con `azul` guardado y el sistema en oscuro, el fondo es negro.
- [ ] **Paso 2:** `pnpm build && pnpm exec playwright test theme`. Esperado: FALLA.
- [ ] **Paso 3:** implementar. El botón entra en la barra de la tarea 4; mientras tanto se monta en `App`.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA, sin violaciones de la CSP.
- [ ] **Paso 5:** commit `feat: tema sin parpadeo con botón`.

### Tarea 4: barra superior, chip de idioma y aviso

**Archivos:**
- Crear:
  - `src/ui/prefs.ts`;
  - `src/ui/prefs.test.ts`;
  - `src/ui/i18n/suggest.ts`;
  - `src/ui/i18n/suggest.test.ts`;
  - `src/ui/TopBar.svelte`;
  - `src/ui/LangHint.svelte`;
  - `test/e2e/lang-hint.spec.ts`.
- Modificar:
  - `src/ui/App.svelte`: barra, titular y aviso;
  - `es.ts` y `en.ts`: `langSwitchLabel` ("Español" / "English"), `langHint` ("Esta página también está en español" / "This page is also in English"), `langHintClose` ("Cerrar" / "Close").

**Interfaces:**
- `prefs.ts`:
  - `readPref(key: 'contour:theme' | 'contour:lang', storage?: Storage | null): string | null`;
  - `writePref(key, value, storage?): void`.

  Las dos atrapan cualquier excepción. Por defecto usan `globalThis.localStorage`, leído dentro de `try`.
- `suggest.ts`:
  - `firstSupported(languages: readonly string[]): Lang | null`: el primer idioma cuyo prefijo, antes de `-`, es `es` o `en`, sin distinguir mayúsculas;
  - `suggestedLang(page: Lang, languages: readonly string[], saved: string | null): Lang | null`: devuelve la otra versión si `firstSupported(languages)` no es `null` ni `page` y `saved !== page`; si no, `null`.
- `TopBar`: `<header>` con la marca (SVG del tablero y "Contour") y, a la derecha, el chip `<a href={pagePath(other)} hreflang={other} lang={other} aria-label={t(other).langSwitchLabel}>` y `ThemeToggle`. Al hacer clic en el chip, `writePref('contour:lang', other)`.
- `LangHint`:
  - en `$effect` calcula `suggestedLang(lang, navigator.languages, readPref('contour:lang'))`;
  - si hay sugerencia, muestra un `<aside lang={other}>` fijo abajo, con el enlace `t(other).langHint` y un botón que cierra con `t(other).langHintClose`;
  - cerrar guarda `lang`.

- [ ] **Paso 1: tests que fallan.**
  - `suggest.test.ts`:
    - `suggests English on / for an English browser`;
    - `stays quiet for a Spanish browser on /`;
    - `reads es-CL and EN-us`;
    - `stays quiet when the saved choice is the page language`;
    - `stays quiet for ['fr'] and []`;
    - `skips fr to find en in ['fr', 'en']`.
  - `prefs.test.ts`:
    - `round-trips a value`, con un `Storage` falso propio;
    - `returns null when storage throws`;
    - `does not throw when writing fails`.
  - `lang-hint.spec.ts`, con `test.use({ locale })`:
    - `en-US` en `/`: el aviso enlaza a `/en/`, la URL no cambia y el CLS medido es 0;
    - `es-CL` en `/`: sin aviso;
    - `es-CL` en `/en/`: aviso en español hacia `/`;
    - cerrar el aviso y recargar: no vuelve;
    - `fr-FR` en `/`: sin aviso;
    - el chip de `/` lleva a `/en/` y guarda `en`;
    - axe en `/` y `/en/`, en claro y oscuro, con el aviso visible.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui && pnpm build && pnpm exec playwright test lang-hint`. Esperado: FALLA.
- [ ] **Paso 3:** implementar, con estilos del tablero: barra de 56 px, chip píldora, aviso en `--surface` con `--r`, entrada por `opacity` y `transform` en `--dur-base`.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: barra superior con chip y aviso de idioma`.

### Tarea 5: titular, layout y revisión visual

**Archivos:**
- Modificar: `src/ui/App.svelte`, con el contenedor de 1200 px como máximo, márgenes de 16 px en celular, y el titular con los estilos "Display" y "Display grande" y `text-wrap: balance`.

- [ ] **Paso 1:** `pnpm verify`, con `systemd-run --user --scope -p MemoryMax=3G`. Esperado: verde, con fuentes ≤ 60 KB, CLS ≤ 0,1 y SEO = 1 en las dos páginas.
- [ ] **Paso 2:** capturas con Claude in Chrome de `/` y `/en/`, en 390 y 1280 px, en claro y oscuro, y con el aviso; comparar con el tablero. Las diferencias se arreglan o se anotan.
- [ ] **Paso 3:** commit `feat: titular y layout base`.
