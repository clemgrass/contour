# Auditoría visual final — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** aplicar los 18 cambios de la auditoría visual (V1 a V18) y la ADR 0026, refinando sin agregar elementos.

**Architecture:** casi todo es CSS en los componentes de `src/ui/`. Tienen lógica V1 (reservar el marco con las dimensiones del encabezado), V7, V11 y V12 (qué se pinta y qué texto) y V18 (`theme-color`). El informe con `archivo:línea` de cada hallazgo está en `/tmp/claude-1000/s/217151835561/scratchpad/auditoria/informe.md`, y al final pasa a `docs/investigacion/`.

**Tech Stack:** Svelte 5, Vite, Vitest (Node y Browser Mode), Playwright con axe.

**Spec:** `docs/specs/2026-12-05-auditoria-visual.md` y `docs/decisiones/0026-pregunta-de-guardar-mas-corta.md`.

## Global Constraints
- Sin elementos nuevos, sin dependencias, sin cambiar la CSP. Sin `<style>` inyectado: la CSP lo bloquea.
- ADR 0011: JS y CSS iniciales ≤ 100 KB, CLS ≤ 0,1.
- WCAG 2.2 AA en claro y oscuro (tests con axe).
- Textos en los dos idiomas (`es.ts` y `en.ts`). Comentarios en español.
- Las capturas de "antes" son las de la auditoría (`/tmp/claude-1000/s/217151835561/scratchpad/auditoria/capturas/`). Las de "después" se toman con el mismo script, `shots.mjs`.

## Review Focus
1. **JPEG de celular girado por EXIF** (orientación 5 a 8): el marco reservado tiene que salir de pie, no acostado. → Task 1, test de `readDimensions`.
2. **Foto chica** (más chica que la columna): el marco reservado mide lo mismo que el de la vista previa. → Task 1, el e2e usa `photo.png` (600×400).
3. **Foto que falla al abrir** después de validar el encabezado (`decode-failed`): el marco reservado no queda colgado. → Task 1, test de lote: con error, `size` vuelve a `null`.
4. **Aviso de idioma con texto largo en inglés, en 360 px:** el margen de scroll tiene que cubrir su alto real. → Task 2, el e2e corre en el proyecto mobile.
5. **Tema guardado al cargar**, antes de tocar el botón: `theme-color` ya tiene que calzar. → Task 6, e2e con `localStorage` puesto antes de `goto`.

---

### Task 1: V1, sin salto al elegir fotos

**Files:**
- Modify:
  - `src/image/dimensions.ts`, `src/image/read-photo.ts`;
  - `src/ui/batch.svelte.ts`;
  - `src/ui/PhotoView.svelte:186-191` (marco) y `:278-284` (`.view`).
- Test:
  - `src/image/dimensions.test.ts`;
  - `src/image/read-photo.browser.test.ts`;
  - `src/ui/batch.browser.test.ts`;
  - nuevo `test/e2e/layout-shift.spec.ts`.

**Interfaces — Produces:**
- `readDimensions(head, type)`: en un JPEG con EXIF de orientación 5 a 8, devuelve el ancho y el alto ya girados.
- `readPhoto(file: File, onSize?: (size: { width: number; height: number }) => void)`: llama a `onSize` apenas valida el encabezado, antes de decodificar.
- `previewSize(width: number, height: number): { width: number; height: number }`: el tamaño de la vista previa (`PREVIEW_MAX`). Se exporta de `batch.svelte.ts`, y `resized` lo usa para la vista previa.
- `BatchPhoto.size: { width: number; height: number } | null`: reactivo. Vale `previewSize(...)` desde el encabezado, y vuelve a `null` si la foto falla.

- [ ] **Step 1: tests que fallan.**
  - `test/e2e/layout-shift.spec.ts`, en desktop y mobile, con `?fake=slow`. Un `PerformanceObserver` de `layout-shift` se instala con `addInitScript` y suma solo `!hadRecentInput`.
    - `'choosing one photo does not shift the page'`: `setInputFiles` con `photo.png`, espera la barra de progreso y dos cuadros, y exige CLS ≤ 0,1.
    - `'choosing a batch of 3 does not shift the page'`: lo mismo con `photo.png`, `figure.png` y `photo.jpg`.
  - `dimensions.test.ts`: un JPEG sintético con APP1 EXIF de orientación 6 y SOF de 400×300 da `{width: 300, height: 400}`. Con orientación 1 da 400×300. Con un EXIF roto, devuelve el SOF sin girar.
  - `read-photo.browser.test.ts`: `onSize` se llama una vez con las dimensiones antes de que `readPhoto` resuelva. Con un tipo no compatible no se llama.
  - `batch.browser.test.ts`: `size` se llena antes que `preview`, y vuelve a `null` si la decodificación falla.
- [ ] **Step 2:** correr los tres archivos y el e2e. Lo esperado: FAIL. El e2e en desktop con CLS > 0,1 (hoy 0,13 y 0,138).
- [ ] **Step 3: implementar.**
  - **PhotoView:** el marco se pinta con `photo.preview || photo.size`. Antes de que llegue la vista previa, el `canvas` toma `width` y `height` de `photo.size`, así ocupa su lugar final; el barrido ya se ve.
  - **`.view`:** `width: 100%`, para que en la grilla del lote ocupe su columna.
- [ ] **Step 4:** PASS en los cuatro y en `pnpm check`.
- [ ] **Step 5:** commit `fix: sin salto de layout al elegir fotos`.

### Task 2: V2, V7 y V14, avisos de la página

**Files:**
- Modify:
  - `src/ui/LangHint.svelte` y `src/ui/styles/base.css` (V2);
  - `src/ui/App.svelte:543-559` y `src/ui/BatchList.svelte` (V7);
  - `SaveModelPrompt.svelte:69`, `StorageFullNote.svelte:35` e `InstallOffer.svelte:79` (V14).
- Test: `test/e2e/lang-hint.spec.ts` y el e2e de lote que muestra la pregunta.

- [ ] **Step 1: tests que fallan.**
  - `lang-hint.spec.ts`, `'the hint never covers the focused control'`: `/` con locale `en-US`, una foto con `?fake=slow`, y Tab hasta "Cancelar". Exige `cancel.bottom <= hint.top`.
  - E2e de lote en mobile, `'the save prompt sits outside the batch card'`: la región "Guardar la calidad" está visible y `aside.batch` no la contiene.
- [ ] **Step 2:** FAIL por la razón esperada.
- [ ] **Step 3: implementar.**
  - **V2:** `:root:has(.<clase del aviso>) { scroll-padding-bottom: <alto del aviso + margen> }`, sin JS.
  - **V7:** App pinta `saveNotice` después de `.list` cuando no hay foto abierta. Se quita la prop `notice` de `BatchList` si nadie más la usa.
  - **V14:** se quita el `border` de los tres avisos.
- [ ] **Step 4:** PASS, más `pnpm check`.
- [ ] **Step 5:** commit `fix: los avisos no tapan ni se anidan`.

### Task 3: V8, V11 y V12, textos

**Files:**
- Modify:
  - `src/ui/i18n/es.ts` y `en.ts` (`saveModelBody`, `saveModelErase`);
  - `src/ui/PhotoView.svelte:214-216`;
  - `src/ui/errors.ts`.
- Test:
  - `test/e2e/offline.spec.ts:78` y `test/e2e/privacy.spec.ts:96`;
  - el e2e del error con una foto;
  - `src/ui/errors.test.ts`.

- [ ] **Step 1: tests que fallan.**
  - **V8:** los e2e esperan el texto de la ADR 0026: "…y podrás usar Contour sin conexión." y "Puedes borrarla en Privacidad.".
  - **V11:** con una sola foto, el error tiene el botón "Empezar de nuevo" y no "Quitar". En el lote sigue "Quitar".
  - **V12:** `photoErrorShort` da solo la primera oración para `unsupported-type`, `too-large` y `decode-failed`. Por ejemplo, "Formato no compatible.". Los cortos del motor no cambian.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: implementar.**
  - **V8:** el texto exacto de la ADR 0026, en los dos idiomas.
  - **V11:** el botón del error usa `inBatch ? messages.remove : messages.startOver`.
  - **V12:** primera oración del mensaje largo, hasta el primer punto seguido de espacio.
- [ ] **Step 4:** PASS, más `pnpm check`.
- [ ] **Step 5:** commit `fix: textos más cortos y un solo nombre por acción`.

### Task 4: V9, V10 y V13, un solo estilo de botón

**Files:**
- Modify: `src/ui/styles/base.css` y los 12 componentes de la lista V9 del informe; `PhotoView.svelte:423-425` (V10); `DropZone.svelte:38-53` y `:98-106` (V13).

- [ ] **Step 1: definir `.btn`, `.primary`, `.secondary` y `.ghost` en `base.css`.**
  - Desactivado con opacidad 0,5 y `cursor: not-allowed`.
  - Hover en todos, con transición `--dur-fast`.
  - `-webkit-tap-highlight-color: transparent`.
  - Se borran las copias. Las variantes propias (`.save` y otras) quedan en su componente solo con lo que las diferencia.
- [ ] **Step 2: V10 y V13.**
  - **V10:** "Agregar fotos" alineado con la columna, conservando 44 px de área táctil.
  - **V13:** con navegador no compatible, `.drop-ic` en `--muted`.
- [ ] **Step 3: comprobar.**
  - `pnpm check`;
  - el e2e completo de desktop y mobile, con axe y CLS;
  - `check-size`: el CSS no sube;
  - capturas antes y después de botones, desactivados y foco.
- [ ] **Step 4:** commit `style: un solo estilo de botón`.

### Task 5: V3, V4, V5, V6, V15, V16, V17 y V18 de estilo

**Files:**
- Modify:
  - `tokens.css:20-21` y la tabla de tokens de `docs/specs/2026-11-29-diseno-visual.md` (V3);
  - `ResultView.svelte` (V4);
  - `Backgrounds.svelte` (V5);
  - `BatchRow.svelte` (V6 y la barra mini);
  - `QualityDialog.svelte` y `ConfirmDialog.svelte` (V15);
  - `PrivacySection.svelte`, `BatchList.svelte`, `App.svelte` y `QualityList.svelte` (V16);
  - `PrivacySection.svelte` y `SaveModelPrompt.svelte` (V17);
  - `base.css` y `DropOverlay.svelte` (V18).

- [ ] **Step 1: aplicar los valores de la spec.**
  - **V3:** `--check-a: #f5f5f7`, `--check-b: #e8e8ed`.
  - **V4:** el ancho pasa de `.compare` a `.result`, y `.result` va centrado.
  - **V5:** `.more:focus-visible { outline: none }`.
  - **V6:** sin tinte en las filas del próximo guardado.
  - **V15:** sin `box-shadow`.
  - **V16:** 13,5 → 14, 22 → 24 y 12,5 → 13.
  - **V17:** enlaces en `--link`.
  - **V18:**
    - `a:focus-visible` con `border-radius: 4px`;
    - velo de arrastre al 95 %;
    - barra mini de la fila en posición absoluta al pie.
- [ ] **Step 2: comprobar.**
  - `pnpm check` y el e2e completo: axe y contraste en los dos temas, y CLS.
  - Capturas antes y después de cada hallazgo, en celular y escritorio, claro y oscuro.
- [ ] **Step 3:** commit `style: ajustes de la auditoría visual`.

### Task 6: V18, `theme-color` sigue al tema elegido

**Files:**
- Modify: `public/theme.js` y `src/ui/ThemeToggle.svelte`.
- Test: un e2e nuevo en `test/e2e/` (el de tema, si existe) y un test en Node.

- [ ] **Step 1: tests que fallan.**
  - **E2e, con el sistema en claro:** al elegir oscuro con el botón, los dos `meta[name=theme-color]` dicen `DARK_BACKGROUND`. Al volver a claro, dicen `BACKGROUND`.
  - **E2e, Review Focus 5:** con `contour:theme = dark` guardado antes de `goto`, ya dicen `DARK_BACKGROUND` al cargar.
  - **Node:** los colores escritos en `public/theme.js` son los mismos que `BACKGROUND` y `DARK_BACKGROUND` de `web-manifest.ts`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: implementar.** Al aplicar un tema elegido, `theme.js` y el botón ponen ese color en los dos `meta`. Sin tema elegido, no se toca nada y cada `meta` sigue su `media`.
- [ ] **Step 4:** PASS, más `pnpm check`.
- [ ] **Step 5:** commit `fix: la barra del navegador sigue al tema elegido`.

### Task 7: informe, capturas y verificación
- [ ] El informe de la auditoría pasa a `docs/investigacion/2026-12-05-auditoria-visual.md`, con una línea por hallazgo: hecho, y en qué commit. Las capturas no se versionan: quedan en la sesión.
- [ ] Recorrido con Claude in Chrome en celular y escritorio, y GIF del flujo de elegir fotos (V1).
- [ ] `pnpm verify`.
- [ ] Commit `docs: informe de la auditoría visual`.
