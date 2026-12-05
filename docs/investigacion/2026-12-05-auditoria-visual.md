# Auditoría visual final de Contour (#23)

Fecha: 2026-12-05. Build revisado: `node_modules/.contour-e2e` (FakeSegmenter, compilado el 2026-12-05 a las 11:28; el último commit, #86, solo toca tests). Servido con `vite preview` en el puerto 4180. Capturas con Playwright headless (Chromium de `node_modules`), no con Claude in Chrome.

- Capturas (115) y scripts de medición (`shots.mjs`, `cls-flow.mjs`, `frames2.mjs` y otros): quedaron en la sesión de la auditoría, no en el repo. Los nombres de captura de cada hallazgo son de esa carpeta. Lo que se volvió permanente son los tests de la tabla "Resultado".

## Criterios usados (leídos el 2026-12-05)
- **frontend-design** de Anthropic, v1.1.1 (plugin oficial de Claude Code, `skills/frontend-design/SKILL.md`). Usé la parte de contención ("quita un accesorio", piso de calidad, rasgos genéricos). Ignoré lo de inventar una dirección.
- **Vercel Web Interface Guidelines** (MIT): https://github.com/vercel-labs/web-interface-guidelines, archivos `command.md` y `AGENTS.md`, commit `434b7f9` (2026-10-05). Me salté React, Tailwind e hidratación.
- **Impeccable** (Apache-2.0), solo leído: https://github.com/pbakaus/impeccable, `skill/reference/{audit,polish,quieter,distill}.md`, commit `fd00b34` (2026-12-05). De ahí sale la escala P0–P3.
- **La vara:** `docs/specs/2026-11-29-diseno-visual.md`. Cuando algo choca con la spec, gana la spec, y lo digo.

## Resumen
La interfaz cumple la dirección Nítido: una fuente, un azul, superficies sin sombra, píldoras y una acción principal por pantalla. Claro y oscuro funcionan. Inglés cabe en todo. No hay desborde horizontal en 320, 360, 820 ni 1280 px. No encontré nada P0. Lo más importante: un salto de layout medible al elegir fotos en escritorio (CLS 0,11–0,14, sobre el presupuesto), el aviso de idioma que tapa botones en la primera vista, y unos pocos detalles de alineación y de peso visual. Casi todas las propuestas quitan o ajustan CSS.

## Resultado (2026-12-05)
El usuario decidió hacer los 18 en el PR del #23 (spec `docs/specs/2026-12-05-auditoria-visual.md`). Así quedó cada uno:

| Hallazgo | Resultado | Cómo se verifica |
|---|---|---|
| V1. Salto al elegir fotos | Hecho. El marco se reserva con el tamaño del encabezado, girado según el EXIF. `main` contiene el margen de la foto. CLS de 0,113 y 0,139 a ~0,002. | `test/e2e/photo-layout-shift.spec.ts`, `src/ui/PhotoView.browser.test.ts`, `src/image/header.test.ts`, `src/ui/batch.browser.test.ts` |
| V2. El aviso de idioma tapa lo enfocado | Hecho: `scroll-padding-bottom` con el alto medido del aviso. | `test/e2e/lang-hint.spec.ts` |
| V3. Damero claro | Hecho: `#f5f5f7` y `#e8e8ed`. Spec visual actualizada. | Capturas |
| V4. Foto vertical y herramientas | **Descartado** por el usuario: los botones bajaban a otra fila. | — |
| V5. Dos anillos en "Otro color" | Hecho. | Capturas |
| V6. Lote listo en azul | Hecho: borde sin tinte. | Capturas |
| V7. Tarjeta dentro de tarjeta | Hecho. | `test/e2e/batch.spec.ts` |
| V8. Pregunta de guardar larga | Hecho (ADR 0026). | `test/e2e/privacy.spec.ts`, `test/e2e/offline.spec.ts` |
| V9. Doce copias del botón | Hecho: `base.css`. | E2e con axe en los dos temas, capturas |
| V10. "Agregar fotos" desalineado | Hecho: a 8 px de la columna en vez de 20, para que el anillo de foco no se corte en el celular. | `test/e2e/photo-input.spec.ts` |
| V11. Dos nombres para la misma acción | Hecho. | `test/e2e/photo-input.spec.ts` |
| V12. Error cortado en la fila | Hecho: primera oración. | `src/ui/errors.test.ts` |
| V13. Ícono azul sin compatibilidad | Hecho. | Capturas |
| V14. Bordes en los avisos | Hecho. | Capturas |
| V15. Sombra en diálogos | Hecho. | Capturas |
| V16. Tamaños fuera de escala | Hecho: 14, 24 y 13 px. | Capturas |
| V17. Enlaces en `--fg` | Hecho: `--link`. | E2e con axe (contraste) |
| V18. Detalles | Hecho: foco redondeado en enlaces, velo al 95 %, barra mini sin alto, `theme-color` del tema elegido. | `test/e2e/theme.spec.ts`, `src/ui/web-manifest.test.ts` |

## Lo que está bien y conviene no tocar
- **Tokens y contraste.** Los valores de `tokens.css` calzan con la spec. El oscuro es negro puro con `--surface` para separar, sin grises tintados.
- **Movimiento.** Solo `transform`, `opacity` y colores. La barra usa `scaleX`. Con `prefers-reduced-motion` los tokens pasan a 0 ms, y el barrido, el pulso y el brillo quedan en `none` (verificado: `animationName: none`, `--dur-base: 0s`).
- **Carga sin saltos.** CLS 0 al cargar, en celular y escritorio. La pantalla de no compatible tampoco mueve nada.
- **Áreas táctiles de 44 px** con `::after` sin agrandar lo visible: chip, tema, idioma, candado, cerrar aviso y muestras.
- **Foco.** El orden con Tab es lógico (Privacidad → idioma → tema → Elegir fotos → calidad → candado). El tirador del deslizador muestra su anillo. El foco vuelve al título de la foto tras rehacer.
- **Antes y después.** Un `input range` nativo sobre la foto, con `touch-action: pan-y`. El damero oscuro se ve bien.
- **Diálogos.** Hoja inferior en el celular y panel en escritorio, con borde para el oscuro. El de calidad queda anclado bajo el chip.
- **Tope de la foto en 70vh** en vez de "alto de la ventana menos la barra". Choca con la spec, pero deja "Descargar PNG" sobre el pliegue en 1280×800. Ver "Descartados".
- **Textos en inglés.** Alargan el titular a dos líneas, pero `text-wrap: balance` lo resuelve.

## Hallazgos por impacto

### P1

**V1. Salto de layout al elegir fotos en escritorio (CLS sobre 0,1)**
- **Dónde:** procesando, escritorio 1280, claro, es. Con una foto y con lote.
- **Qué se ve:** durante un cuadro aparecen la barra y los pasos arriba (y = 72), sin el marco de la foto. El marco entra encima y los empuja a y = 592. Con lote, además, la vista nace angosta y centrada (x = 425) y salta a la columna izquierda (x = 182) cuando llega su contenido. El celular no lo mostró (CLS 0,0006).
- **Medido:** `PerformanceObserver` de `layout-shift`, tres corridas. Una foto: 0,1067 siempre. Lote de 3: 0,1355–0,1380. Fuentes: `progress|steps|add|btn` y `view`. Script: `cls-flow.mjs`. Posiciones por cuadro: `frames2.mjs`.
- **Por qué importa:** ADR 0011 y la spec visual fijan CLS ≤ 0,1. Lighthouse CI solo mide la carga, así que esto no lo atrapa. Polish de Impeccable: "prevent image layout shift".
- **Ojo:** `setInputFiles` no cuenta como interacción reciente. Con el selector del sistema, el clic en "Elegir fotos" casi siempre pasó hace más de 500 ms, así que el salto debería contar igual en el campo. No lo verifiqué en un navegador real. En un celular lento, el hueco entre la barra y el marco debería durar más que un cuadro.
- **Cambio mínimo:**
  1. **Reservar el marco desde el primer cuadro.** La proporción ya se conoce: se lee del encabezado al validar los megapíxeles. Alternativa: no pintar la barra ni los pasos hasta que exista `photo.preview`.
  2. **En la grilla del lote, que `.view` ocupe la columna** (`width: 100%`). Hoy `margin: auto` la encoge a su contenido.
- **Archivo:** `src/ui/PhotoView.svelte:186-191` (el marco solo con `photo.preview`), `:237-264` (barra y pasos), `:278-284` (`.view`); `src/ui/App.svelte:771-778`.
- **Esfuerzo:** M (el marco) y S (el ancho).
- **Captura:** no hay una captura del cuadro intermedio porque dura ~17 ms. La evidencia son las mediciones de arriba. Estado final: `capturas/salto-lote-d-1.png`.

### P2

**V2. El aviso de idioma tapa botones en la primera vista**
- **Dónde:** cualquier pantalla con fotos, con el idioma del navegador distinto al de la página. Celular 360 (tapa "Cancel") y escritorio 1280 (tapa "Redo with…" y "Start over").
- **Qué se ve:** el aviso fijo abajo queda encima de la fila de acciones. El espaciador del final solo ayuda al llegar al fondo.
- **Por qué importa:** Vercel: "sticky/fixed elements never cover focus" (MUST). WCAG 2.4.11, foco no tapado. Polish de Impeccable: una ruta bloqueada se arregla antes que lo cosmético.
- **Cambio mínimo, a elegir:**
  - (a) Mostrar el aviso solo en la pantalla vacía y en Privacidad, donde no tapa nada. Es quitar, pero cambia comportamiento: decides tú.
  - (b) Solo CSS: `scroll-padding-bottom` en `html` con el alto del aviso, para que lo enfocado no quede debajo. No resuelve la primera vista.
- **Archivo:** `src/ui/App.svelte:644`, `src/ui/LangHint.svelte:68-86`.
- **Esfuerzo:** S.
- **Captura:** `capturas/dialogo-rehacer-en-d-light.png` (viewport real) y `capturas/procesando-en-m-light.png` (la parte de arriba es la primera vista).

**V3. En claro, el borde del resultado transparente se pierde contra la página**
- **Dónde:** antes y después, fondo transparente, claro, todos los anchos.
- **Qué se ve:** `--check-a` es `#ffffff`, igual que `--bg`. Las esquinas redondeadas y el borde derecho de la foto se funden con la página. En oscuro no pasa, porque ahí `--check-a` es `--surface` (`#1c1c1e`) sobre negro.
- **Por qué importa:** la foto es el protagonista y su forma desaparece. Vercel: "crisp edges". Polish de Impeccable: el mismo significado en los dos temas.
- **Cambio mínimo:** ajustar dos tokens en claro, igual que en oscuro: `--check-a` → `#f5f5f7` (`--surface`) y `--check-b` → un gris un paso más oscuro (por ejemplo `#e8e8ed`).
- **Choca con la spec:** la tabla de tokens fija `#ffffff`/`#ebebef`. Gana la spec, así que esto pide primero cambiarla.
- **Archivo:** `src/ui/styles/tokens.css:20-21`.
- **Esfuerzo:** S.
- **Captura:** `capturas/zoom-compare-paisaje-d-light.png` (zoom ×2 de la esquina) y `capturas/resultado-es-m-light.png`.

**V4. Foto vertical en escritorio: la foto y sus herramientas quedan en dos ejes**
- **Dónde:** resultado con una foto vertical, escritorio 1280, todos los temas.
- **Qué se ve:** la foto mide 420 px y va centrada (x = 430–850). "Fondo" y los botones arrancan en x = 336, el borde de la columna de 640. Con una foto horizontal calzan.
- **Por qué importa:** Vercel: "deliberate alignment… no accidental placement". Polish de Impeccable: alineación óptica. La spec dice "la foto va centrada y sus herramientas debajo".
- **Cambio mínimo:** mover el `style:width` de `.compare` a `.result` y centrar `.result`. La foto sigue centrada y las herramientas arrancan en su mismo borde. No agrega nada.
- **Archivo:** `src/ui/ResultView.svelte:106-112` y `:180-192`.
- **Esfuerzo:** S.
- **Captura:** `capturas/resultado-es-d-light-grisclaro.png`, `capturas/resultado-en-d-dark.png` y, para comparar, `capturas/resultado-es-d-light-paisaje.png`.

**V5. "Otro color" muestra dos anillos de foco**
- **Dónde:** resultado, muestras de fondo, foco con teclado, todos los temas.
- **Qué se ve:** un anillo cuadrado de 44 px alrededor del botón y otro redondo alrededor de la muestra. Las demás muestras solo tienen el redondo.
- **Por qué importa:** el único anillo cuadrado entre controles redondos, y doble. Polish de Impeccable: la misma forma de foco para el mismo tipo de control.
- **Cambio mínimo:** quitar el contorno del botón y dejar el de la muestra: `.more:focus-visible { outline: none; }`. El anillo de `.dot` lo reemplaza, como pide Vercel.
- **Archivo:** `src/ui/Backgrounds.svelte:409-412` y `:489-493` (con la regla global de `src/ui/styles/base.css:53-56`).
- **Esfuerzo:** S.
- **Captura:** `capturas/resultado-es-m-light-foco-otrocolor.png`.

**V6. Lote listo: todas las filas en azul, y la foto abierta no se distingue**
- **Dónde:** lote terminado, escritorio y 820 px, claro y oscuro.
- **Qué se ve:** cada fila del próximo guardado lleva un borde azul de 1,5 px y un tinte azul del 7 %. Como al terminar entran todas, la lista es un bloque azul. La fila abierta solo se distingue por un matiz.
- **Por qué importa:**
  - quieter de Impeccable: menos color y un solo acento;
  - spec visual: "La fila elegida se marca con `--bg` sobre `--surface`";
  - frontend-design: una marca que está en todo no informa nada.
- **Cambio mínimo:** quitar el tinte y dejar el borde. Se sigue viendo "seleccionada" (decisión del usuario en `2026-11-30-guardar-todo.md`), y la fila abierta vuelve a destacar con `--bg`.
- **Archivo:** `src/ui/BatchRow.svelte:186-193`.
- **Esfuerzo:** S.
- **Captura:** `capturas/lote-listo-en-d-light.png` y `capturas/lote-listo-es-tablet-light.png`.

**V7. Tarjeta dentro de tarjeta en el lote del celular**
- **Dónde:** lote en el celular, mientras aparece "¿Guardar la calidad?" (también con errores).
- **Qué se ve:** la pregunta, con su fondo `--surface` y borde, queda dentro de la tarjeta del lote, también `--surface`. El borde es lo único que la separa.
- **Por qué importa:** distill de Impeccable: "never nest cards inside cards". La spec separa con `--surface`.
- **Cambio mínimo:** pintar la pregunta después del `<aside>` del lote, no dentro, como ya pasa en escritorio.
- **Archivo:** `src/ui/BatchList.svelte:105` (o `src/ui/App.svelte:543-559`, pasando `notice` fuera de `BatchList`).
- **Esfuerzo:** S.
- **Captura:** `capturas/lote-procesando-es-m-light.png` y `capturas/lote-errores-es-m-light.png`.

**V8. La pregunta "¿Guardar la calidad?" es el bloque de texto más largo de la app**
- **Dónde:** procesando y resultado la primera vez, todos los anchos. Unas 75 palabras en 13 px gris.
- **Qué se ve:**
  - En celular ocupa más alto que los botones de la foto.
  - Cierra con dos oraciones seguidas que empiezan con "También".
  - Repite lo que la página de privacidad ya explica: que el navegador puede borrarla.
- **Por qué importa:**
  - AGENTS.md, "Textos": oraciones cortas y sin relleno;
  - antiobjetivo de la spec: "texto que cueste leer";
  - distill de Impeccable: "say it once".
- **Cambio mínimo, en dos niveles:**
  - (a) Sin tocar la ADR: fundir las dos frases sumadas después (#53 y #30) en una sola, sin repetir "También".
  - (b) Si quieres más: quitar "El navegador puede borrarla por su cuenta…" y "Si no la guardas, se descarga cada vez…". El texto base está fijado en la ADR 0023, aceptada, así que esto pide una ADR nueva.
- **Archivo:** `src/ui/i18n/es.ts:111-112` y `:164`, y sus pares en `src/ui/i18n/en.ts`.
- **Esfuerzo:** S, más la ADR si eliges (b).
- **Captura:** `capturas/procesando-es-m-light.png` y `capturas/guardar-pregunta-en-d-dark.png`.

**V9. Doce copias del estilo de botón, con diferencias**
- **Dónde:** todos los botones píldora.
- **Qué se ve:** `.btn`, `.primary` y `.secondary` se repiten en 12 componentes y ya derivaron:
  - opacidad desactivada de 0,45, 0,5 o 0,55;
  - cursor desactivado `not-allowed`, `progress` o `default`;
  - solo "Elegir fotos" tiene hover; ningún secundario lo tiene;
  - algunas copias tienen transición de `filter` y otras no.
- **Por qué importa:** polish de Impeccable: "one-off implementation → shared pattern". Vercel: los botones necesitan hover. Spec visual: `--dur-fast` es para hover.
- **Cambio mínimo:** una sola definición global (`.btn`, `.primary`, `.secondary`, `.ghost`) en `base.css`, y borrar las copias. Es CSS que se va. De paso, `-webkit-tap-highlight-color: transparent`: la píldora ya responde con `scale(.97)` y Android pinta un rectángulo al tocar.
- **Archivo:**
  - `src/ui/DropZone.svelte:108-137`
  - `PhotoView.svelte:471-490`
  - `ResultView.svelte:281-311`
  - `BatchList.svelte:163-193`
  - `QualityDialog.svelte:144-172`
  - `ConfirmDialog.svelte:137-160`
  - `Diagnosis.svelte:108-121`
  - `SaveModelPrompt.svelte:97-121`
  - `StorageFullNote.svelte:46-60`
  - `InstallOffer.svelte:101-125`
  - `StoredData.svelte:150-171`
  - `AddPhotos.svelte:48-64`
  - y `src/ui/styles/base.css`.
- **Esfuerzo:** M.
- **Captura:** `capturas/dialogo-calidad-es-m-light.png` (desactivado a 0,45) y `capturas/lote-procesando-es-m-light.png` (desactivado a 0,5).

### P3

**V10. "Agregar fotos" no se alinea con la columna**
- **Dónde:** vista de una foto, todos los anchos.
- **Qué se ve:** el botón fantasma tiene 20 px de relleno, así que su texto arranca 20 px más adentro que "Cancelar", el error y la pregunta.
- **Cambio mínimo:** `margin-inline-start: -20px` en `.add`. Se conserva el área táctil.
- **Archivo:** `src/ui/PhotoView.svelte:423-425`.
- **Esfuerzo:** S.
- **Captura:** `capturas/procesando-es-m-light.png` y `capturas/error-formato-es-m-light.png`.

**V11. La misma acción con dos nombres**
- **Dónde:** una sola foto con error.
- **Qué se ve:** dice "Quitar". La misma foto lista dice "Empezar de nuevo".
- **Por qué importa:** frontend-design: "an action keeps the same name through the whole flow".
- **Cambio mínimo:** en el bloque de error, usar `inBatch ? remove : startOver`, como ya hace `ResultView`.
- **Archivo:** `src/ui/PhotoView.svelte:214-216`.
- **Esfuerzo:** S.
- **Captura:** `capturas/error-formato-es-m-light.png`.

**V12. La fila del lote corta el error a la mitad**
- **Dónde:** lote, error de formato, celular.
- **Qué se ve:** "Formato no compatible. Usa JPEG, PN…". Los errores del motor ya tienen versión corta; los de entrada no.
- **Cambio mínimo:** en la fila, mostrar solo la primera oración ("Formato no compatible."). No es texto nuevo.
- **Archivo:** `src/ui/errors.ts:88-89`.
- **Esfuerzo:** S.
- **Captura:** `capturas/lote-errores-es-m-light.png`.

**V13. El ícono de subir sigue en azul cuando el navegador no es compatible**
- **Dónde:** navegador no compatible, todos los anchos.
- **Qué se ve:** el ícono sigue en `--link` sobre el mensaje de que no se puede, así que promete una acción que no existe.
- **Por qué importa:** Vercel: "if it looks clickable…".
- **Cambio mínimo:** en ese estado, `color: var(--muted)` o `visibility: hidden` en `.drop-ic`.
- **Archivo:** `src/ui/DropZone.svelte:38-53` y `:98-106`.
- **Esfuerzo:** S.
- **Captura:** `capturas/no-compatible-es-m-light.png`.

**V14. Bordes que sobran en los avisos de la página**
- **Dónde:** "¿Guardar la calidad?", "No hay espacio" e "Instalar".
- **Qué se ve:** tienen fondo `--surface` y además un borde `--line`. La spec separa con `--surface`, sin borde.
- **Cambio mínimo:** quitar `border`. Hacerlo después de V7: dentro del lote, hoy el borde es lo único que los separa. El aviso de idioma sí lo necesita, porque flota sobre el contenido.
- **Archivo:**
  - `src/ui/SaveModelPrompt.svelte:69`
  - `src/ui/StorageFullNote.svelte:35`
  - `src/ui/InstallOffer.svelte:79`
- **Esfuerzo:** S.
- **Captura:** `capturas/sin-espacio-es-m-light.png` y `capturas/instalar-ios-es-m-dark.png`.

**V15. Sombra grande en los diálogos de escritorio**
- **Dónde:** diálogos de escritorio.
- **Qué se ve:** `0 12px 40px rgb(0 0 0 / 18%)`. La spec dice que solo el tirador lleva sombra, y "sin sombras grandes". El borde y el fondo oscurecido ya los separan.
- **Cambio mínimo:** quitar `box-shadow`. Gana la spec.
- **Archivo:** `src/ui/QualityDialog.svelte:190`, `src/ui/ConfirmDialog.svelte:169`.
- **Esfuerzo:** S.
- **Captura:** `capturas/salir-privacidad-es-d-light.png` y `capturas/dialogo-calidad-es-d-light.png`.

**V16. Tamaños fuera de la escala de la spec**
- **Qué se ve:** hay 12,5, 13,5, 15, 17, 20 y 22 px.
- **Cambio mínimo:**
  - El cuerpo de Privacidad, en 13,5 px y gris, sube a 14 ("Cuerpo"): es la página de más lectura.
  - "Lote" pasa de 22 a 24 ("Título").
  - 12,5 pasa a 12 o 13.
- **Por qué importa:** distill de Impeccable: 3–4 tamaños. Spec, "Tipografía".
- **Archivo:**
  - `src/ui/PrivacySection.svelte:83`
  - `src/ui/BatchList.svelte:152` y `:159`
  - `src/ui/App.svelte:731`
  - `src/ui/QualityList.svelte:373`
- **Esfuerzo:** S.
- **Captura:** `capturas/privacidad-es-m-light.png` y `capturas/lote-procesando-es-m-light.png`.

**V17. Enlaces en `--fg` subrayado donde la spec pide `--link`**
- **Dónde:** página de Privacidad y "¿Guardar la calidad?".
- **Qué se ve:** los enlaces van en `--fg` subrayado. La spec reserva `--link` para los enlaces.
- **Choca con la spec:** gana la spec, así que propongo `--link`. Si prefieres la versión más callada que hay hoy, hay que anotarla en la spec.
- **Archivo:** `src/ui/PrivacySection.svelte:114-118`, `src/ui/SaveModelPrompt.svelte:84-88`.
- **Esfuerzo:** S.
- **Captura:** `capturas/privacidad-es-d-dark.png`.

**V18. Detalles finos, todos S**
- **Anillo de foco cuadrado en los enlaces de texto** ("Privacidad", el candado, "Volver a Contour"). Propuesta: `border-radius: 4px` en `a:focus-visible`. Archivo: `src/ui/styles/base.css:53-56`. Captura: `capturas/z-foco-barra-tab1.png` y `capturas/z-foco-privacy.png`.
- **Arrastrar encima:** el velo del 88 % deja ver la pista "o arrástralas aquí" justo sobre "Suelta para agregar". Propuesta: subirlo a 95 %. Archivo: `src/ui/DropOverlay.svelte:22`. Captura: `capturas/arrastrar-encima-es-d-light.png`.
- **Barra mini de la fila:** aparece y desaparece, la fila crece 8 px y empuja lo de abajo (≈ 0,003 de CLS cada vez). Propuesta: la barra en posición absoluta al pie de la fila. Archivo: `src/ui/BatchRow.svelte:110-114` y `:260-266`. Fuente: `cls-flow.mjs`, lote en celular.
- **`theme-color`:** sigue solo al sistema. Si eliges el tema contrario con el botón, la barra del navegador no calza (Vercel, SHOULD). Archivo: `src/ui/web-manifest.ts:53-54` y `src/ui/ThemeToggle.svelte:152-161`.

## Descartados
- **"1 s aprox." junto a "unos 4 s".** Se ve desparejo, pero está decidido en `2026-11-29-pantalla-vacia.md`: Figtree no trae `≈` y "unos 1 s" no es correcto.
- **"Recomendada aquí" montada sobre el borde de la tarjeta en escritorio.** Es la solución para que cambiar de recomendada no mueva nada (CLS).
- **El hueco bajo la lista de calidad, que aleja el candado de la acción.** Reserva el aviso de Máximo detalle, que se decide después de hidratar. Quitarlo con `pointer: fine` haría saltar a los notebooks de 4 GB.
- **El vacío de la pantalla de no compatible.** Mismo motivo: no mover nada (ADR 0011).
- **"Guardar todo" desactivado y grande en el celular.** Es el patrón estándar, y la spec lo pide como principal.
- **Tope de la foto en 70vh** en vez de "alto de la ventana menos la barra superior". Choca con la spec, pero deja la acción principal visible. Recomiendo actualizar la spec, no el código.
- **Monoespaciada en el diagnóstico y "→" en las rutas de Privacidad.** frontend-design las marca como tics, pero aquí son contenido real: código y rutas de menú.
- **Borde punteado al arrastrar encima.** Es una pista funcional, no adorno.
- **Anillo de foco en "Entendido" al abrir el aviso de caída**, también en táctil. Es foco programático en un `<dialog>` modal y ayuda a quien usa teclado.
- **`touch-action: manipulation`.** Con `width=device-width` el retraso del doble toque ya no existe.
- **"73 MB" en el paso y "76 MB" en la pregunta.** Viene del fake (`DOWNLOAD_BYTES` fijo). Ver lo no revisado.

## Lo que no pude revisar
- **El build de producción (`dist`, motor real).** No lo cargué, para no bajar el modelo. Falta confirmar que los MB del paso y de la pregunta coinciden, y los tiempos reales.
- **Un celular real.** Quedaron sin ver: el resaltado al tocar, "Guardar PNG" con el menú de compartir, Safari de iOS y las áreas seguras. Es emulación de Chromium a 360 px con `isMobile`.
- **La oferta de instalar en Android.** Necesita `beforeinstallprompt`. Solo capturé la de iPhone.
- **El selector nativo de "Otro color"** y la muestra propia que aparece después. Headless no pinta el selector del sistema.
- **"Borrar" en Privacidad con datos guardados**, y su confirmación. Necesita una calidad guardada en OPFS, solo posible con el motor real. Capturé el estado "No hay nada guardado".
- **"No se pudo compartir", la secuencia "Guardar 1 de 3" y el ZIP.**
- **Hover.** Lo revisé en el código, no en capturas.
- **`forced-colors` (alto contraste de Windows).**
- **Claude in Chrome.** No lo usé: todo es Playwright headless, como pediste.
