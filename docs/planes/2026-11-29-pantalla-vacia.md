# Pantalla vacía: plan de implementación (issue 35)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** la pantalla vacía de `/` y `/en/`, con la zona para soltar (desactivada, "Muy pronto"), la lista de calidad con la opción recomendada y la línea de privacidad; además, las imágenes de Open Graph.

**Arquitectura:**
- La lógica pura va en `src/ui/quality.ts`, con Vitest en Node.
- Los componentes Svelte se prerenderizan.
- La regla del equipo se aplica en `onMount`.
- `scripts/og.ts` genera los PNG con Playwright, que ya es una dependencia.

**Spec:** `docs/specs/2026-11-29-pantalla-vacia.md`. También el tablero, `docs/diseno/2026-11-29-nitido-figtree.html`, y la sección "Calidad" de `docs/specs/2026-11-29-app.md`.

## Restricciones globales
- Las de `docs/planes/2026-11-29-base-interfaz.md` siguen valiendo: CSP, sin leer el navegador al iniciar, tokens, movimiento y 44 px táctiles.
- Los textos nuevos van en `es.ts` y `en.ts` y en el recorte de la fuente. `test/font.test.ts` lo exige.
- Sin `≈`: los tiempos los escribe `aboutSeconds`.
- Los commits terminan con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Un celular sin `deviceMemory`** (Safari en iOS): elige Rápido por el puntero táctil. Test en la tarea 1.
2. **El cambio de Normal a Rápido en `onMount` no mueve la página.** Test de CLS en la tarea 2.
3. **Un botón desactivado que se anuncie bien:** `disabled` y "Muy pronto" visible. axe en la tarea 2.
4. **Textos largos en inglés que rompan las tarjetas** a 768 px. Captura en la tarea 4.
5. **Un `og:image` relativo o sin dimensiones.** Test en la tarea 3.

---

### Tarea 1: lógica de calidad y textos

**Archivos:**
- Crear: `src/ui/quality.ts` y `src/ui/quality.test.ts`.
- Modificar: `es.ts` y `en.ts`.

**Interfaces:**
- `type Quality = 'fast' | 'normal' | 'detail'`
- `const QUALITIES: readonly Quality[]`, en el orden `['fast', 'normal', 'detail']`
- `defaultQuality(env: { deviceMemory?: number; coarsePointer: boolean }): Quality`
- `aboutSeconds(seconds: number, lang: Lang): string`
- `SECONDS: Record<Quality, number>`, con los valores `{ fast: 1, normal: 4, detail: 22 }` (spec de la app, medidos en el notebook de referencia)
- Claves nuevas en el diccionario:
  - `qualityLegend` ("Calidad")
  - `qualityHint` ("Puedes cambiarla después")
  - `qualityRecommended` ("Recomendada aquí")
  - `qualityDetailWarning` ("En celulares, Máximo detalle puede cerrar la página por falta de memoria")
  - `fastName` y `fastDesc`, `normalName` y `normalDesc`, `detailName` y `detailDesc`, con los textos del tablero
  - `pickPhotos` ("Elegir fotos")
  - `dropHint` ("o arrástralas aquí · JPEG, PNG o WebP")
  - `soon` ("Muy pronto")
  - `privacyLine` ("Todo ocurre en tu navegador.")
  - `ogImageAlt` ("Contour: quita el fondo de tus fotos en el navegador")

  Más sus versiones en inglés: "Quality", "You can change it later", "Recommended here", etc.

- [ ] **Paso 1: tests que fallan.**
  - `defaultQuality`:
    - `fast with 4 GB or less`: 4 y 2;
    - `normal with 8 GB`;
    - `fast without deviceMemory on a touch screen`;
    - `normal without deviceMemory with a mouse`;
    - `uses deviceMemory over the pointer`: 8 GB con pantalla táctil da `normal`.
  - `aboutSeconds`:
    - `1 s aprox.`, `unos 4 s` y `unos 22 s`;
    - `about 1 s` y `about 22 s`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/quality test/font`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA, y el test de la fuente cubre los textos nuevos.
- [ ] **Paso 5:** commit `feat: lógica y textos de la calidad`.

### Tarea 2: zona para soltar, lista de calidad y privacidad

**Archivos:**
- Crear:
  - `src/ui/features.ts`, con `export const PICKING_ENABLED = import.meta.env.MODE === 'e2e'`;
  - `src/ui/DropZone.svelte`;
  - `src/ui/QualityList.svelte`;
  - `test/e2e/empty-screen.spec.ts`.
- Modificar: `src/ui/App.svelte`, que pone bajo el titular la zona, la calidad y la privacidad.

**Interfaces:**
- `QualityList`:
  - prop `lang`;
  - estado `selected: Quality` (`normal` en el prerender) y `recommended: Quality`;
  - en `onMount`, `recommended = selected = defaultQuality({ deviceMemory: navigator.deviceMemory, coarsePointer: matchMedia('(pointer: coarse)').matches })`;
  - la línea de nota tiene un `min-height` de dos líneas.
- `DropZone`: prop `lang`. El botón tiene `disabled={!PICKING_ENABLED}` y, si está desactivado, una etiqueta "Muy pronto".

- [ ] **Paso 1: tests que fallan** en `empty-screen.spec.ts`.
  - `shows the drop zone with the button disabled for now`: un `button` "Elegir fotos" desactivado y el texto "Muy pronto".
  - `recommends Normal on a desktop`: el radio "Normal" está marcado y su fila tiene "Recomendada aquí".
  - `recommends Fast with 4 GB, warns about Máximo detalle and does not shift`:
    - `addInitScript` define `navigator.deviceMemory = 4`;
    - "Rápido" está marcado y la nota de advertencia es visible;
    - el CLS medido es 0.
  - `changes quality with the keyboard`: foco en el radio marcado, `ArrowDown`, y el siguiente queda marcado.
  - `shows the times in words`: "unos 4 s" en `/` y "about 4 s" en `/en/`.
  - axe en `/` y `/en/`, en claro y oscuro.
- [ ] **Paso 2:** `pnpm build && pnpm exec playwright test empty-screen`. Esperado: FALLA.
- [ ] **Paso 3:** implementar con los estilos del tablero:
  - `.drop`, `.drop-ic`, `.btn.primary`, `.q-list`, `.q-opt` y `.radio`, y `.q-cards` desde 768 px;
  - `.tag`, con el contraste de la spec visual;
  - `.privacy`.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA, sin violaciones de la CSP ni problemas de hidratación.
- [ ] **Paso 5:** commit `feat: pantalla vacía con zona para soltar y calidad`.

### Tarea 3: imágenes de Open Graph

**Archivos:**
- Crear:
  - `scripts/og.ts`;
  - `scripts/og/template.html`;
  - `public/og-es.png` y `public/og-en.png` (generados).
- Modificar:
  - `src/ui/seo.ts`: `og:image`, `og:image:width` (1200), `og:image:height` (630) y `og:image:alt`;
  - `src/ui/seo.test.ts`;
  - `README.md`: cómo regenerarlas;
  - `test/font.test.ts` o un test nuevo, `test/og.test.ts`.

**Interfaces:**
- `ogImagePath(lang: Lang): '/og-es.png' | '/og-en.png'`, en `seo.ts`.
- `node scripts/og.ts` abre la plantilla con Chromium de Playwright, con el viewport en 1200 × 630, y guarda una captura por idioma. Los textos los recibe por query string desde el diccionario. *Decisión de Claude:* la plantilla carga `src/ui/fonts/figtree.woff2` y una copia mínima de los tokens.

- [ ] **Paso 1: tests que fallan.**
  - `seo.test.ts`:
    - `points og:image to the image of the page`: `${origin}/og-en.png` en `/en/`;
    - `declares the image size and alt`.
  - `test/og.test.ts`:
    - `ships 1200 × 630 PNGs`, que lee el IHDR;
    - `keeps each under 150 KB`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/seo test/og`. Esperado: FALLA.
- [ ] **Paso 3:** implementar y generar las imágenes con `node scripts/og.ts`.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA. Mirar las dos imágenes.
- [ ] **Paso 5:** commit `feat: imágenes de Open Graph por idioma`.

### Tarea 4: verificación y capturas

- [ ] **Paso 1:** `pnpm verify` con `systemd-run --user --scope -p MemoryMax=3G`. Esperado: verde, con CLS ≤ 0,1 y SEO y accesibilidad en 1.
- [ ] **Paso 2:** capturas en escritorio (Claude in Chrome) y en celular (Playwright, Pixel 7), en claro y oscuro, en `/` y `/en/`, también a 768 px. Comparar con el tablero.
- [ ] **Paso 3:** commit de los ajustes visuales, si hay, con `feat: ajustes visuales de la pantalla vacía`.
