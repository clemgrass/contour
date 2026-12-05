# Diseño visual: Nítido con Figtree (issue 9)

## Qué y por qué
El diseño es el foco número uno (ADR 0012). Lo gratis suele verse mal; Contour tiene que verse muy bonito, confiable y rápido. Esta spec fija la dirección visual y sus tokens. De aquí salen los estilos de `src/ui/`.

El tablero `docs/diseno/2026-11-29-nitido-figtree.html` muestra la dirección aplicada. Se abre en el navegador, es interactivo y sirve de referencia visual. Si el tablero y esta spec no coinciden, manda la spec.

**Listo cuando:** el usuario aprueba esta spec.

**Fuera de alcance:**
- Implementar los estilos en la app: van con los issues de construcción que salen del #10.
- Los textos finales y su versión en inglés: los define la spec de la app (#10). Los del tablero son borradores.
- Diseñar las pantallas que el tablero no muestra: errores, privacidad, borrar el modelo, el estado de arrastrar encima y el menú de idioma. Se arman con estos tokens y componentes, y se revisan en la auditoría visual (#23).

**Antiobjetivos:**
- Que parezca una estafa: botones que gritan, banners, contadores o promesas exageradas.
- Texto que cueste leer: gris muy claro, letra chica o contraste bajo AA.
- Animaciones que se noten más que la tarea o que frenen la interacción.
- Recursos de terceros en la app: la fuente se aloja en el sitio (ADR 0007).

## Decisiones del usuario (2026-11-29)
- Quiere opciones superminimalistas, bonitas, estilo Apple y que no parezcan una estafa. Todo muy legible, en especial la explicación de la calidad. Transiciones superligeras: todo ligero y rápido al interactuar.
- Eligió la dirección **Nítido** entre tres.
- Eligió **Figtree** entre cuatro fuentes.
- Aprobó el tablero completo: 5 pantallas de celular y 2 de escritorio, en claro y oscuro.
- Pidió una auditoría visual al final: issue #23.

## Direcciones consideradas
Las tres se mostraron como maquetas interactivas: celular vacío, celular con antes y después, y escritorio con lote, en claro y oscuro.
- **Nítido.** Elegida. Blanco o negro puro, una sola fuente y un azul. Formas muy redondeadas y botones píldora. La calidad se elige en una lista con las tres opciones a la vista: es lo más legible, a cambio de ocupar más alto.
- **Papel.** Descartada. Marfil, titular con serifa (Instrument Serif) y verde profundo. Más cálida, pero dos familias de fuente y menos "Apple". La calidad iba en un control segmentado con una ficha aparte: hay que tocar para leer cada opción.
- **Lienzo.** Descartada. Gris de lienzo, la foto como protagonista y controles en una barra flotante translúcida. Más herramienta que página. El vidrio esmerilado (`backdrop-filter`) cuesta en un celular de gama baja, y la explicación de la calidad quedaba apretada.

Fuentes comparadas en Nítido, todas OFL. Peso del woff2 variable 400–700, subset latín de Google Fonts, medido el 2026-11-29:

| Fuente | Peso | Carácter |
|---|---|---|
| Inter | 47 KB | La más parecida a la letra de Apple; neutra |
| Geist | 28 KB | Geométrica y técnica |
| **Figtree** | **19 KB** | Redonda, amable y la más liviana. Elegida |
| Instrument Sans | 29 KB | Angosta y elegante |

## Principios
1. **Lo importante primero.** Cada pantalla tiene una sola acción principal, en azul. Todo lo demás es secundario o fantasma.
2. **Se lee de una.** Texto mínimo de 12 px. Contraste AA medido en cada par. La calidad se explica con nombre, para qué sirve y cuánto tarda, sin nombrar modelos.
3. **Confiable.** Pocos colores, nada de urgencia. La privacidad se dice en una línea con candado, cerca de la acción.
4. **Ligero.** Las transiciones duran 120–220 ms y solo mueven `transform`, `opacity` y colores. Sin vidrio esmerilado ni sombras grandes.

## Tokens
Van como custom properties en `:root`, con su versión oscura bajo `[data-theme="dark"]` y `prefers-color-scheme` (ADR 0012).

### Color

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--bg` | `#ffffff` | `#000000` | Fondo de la página |
| `--surface` | `#f5f5f7` | `#1c1c1e` | Zona para soltar, lista de calidad, paneles |
| `--surface-2` | `#e8e8ed` | `#2c2c2e` | Botón secundario, riel de progreso |
| `--fg` | `#1d1d1f` | `#f5f5f7` | Texto principal |
| `--muted` | `#636366` | `#a1a1a6` | Texto secundario |
| `--line` | `rgb(0 0 0 / 9%)` | `rgb(255 255 255 / 12%)` | Separadores y bordes decorativos |
| `--control` | `#86868b` | `#8e8e93` | Borde de radios y muestras de color |
| `--accent` | `#0a66d8` | `#0a66d8` | Relleno del botón principal, radio marcado, progreso |
| `--accent-fg` | `#ffffff` | `#ffffff` | Texto sobre `--accent` |
| `--link` | `#0a5cc4` | `#4c9dff` | Enlaces, botón fantasma, etiquetas, foco |
| `--ok` | `#1a8f3c` | `#32d15d` | Ícono de "lista" |
| `--danger` | `#d70015` | `#ff6961` | Errores. No aparece en el tablero |
| `--check-a` | `#f5f5f7` | `#1c1c1e` | Cuadros del fondo transparente |
| `--check-b` | `#e8e8ed` | `#2a2a2d` | Cuadros del fondo transparente |

El tablero tenía tres pares bajo AA y se corrigieron:
- `--muted` en claro pasó de `#6e6e73` a `#636366`.
- `--link` en claro pasó de `#0a66d8` a `#0a5cc4`.
- Se agregó `--control` para los bordes de los controles.

Contraste medido (WCAG 2.2, colores con alfa mezclados sobre su fondo real):

| Par | Mínimo | Claro | Oscuro |
|---|---|---|---|
| `--fg` / `--bg` | 4,5 | 16,83 | 19,29 |
| `--fg` / `--surface` | 4,5 | 15,46 | 15,63 |
| `--muted` / `--bg` | 4,5 | 5,99 | 8,16 |
| `--muted` / `--surface` | 4,5 | 5,50 | 6,61 |
| `--muted` / `--surface-2` | 4,5 | 4,90 | 5,42 |
| `--link` / `--bg` | 4,5 | 6,29 | 7,57 |
| `--link` / `--surface` | 4,5 | 5,77 | 6,14 |
| `--accent-fg` / `--accent` | 4,5 | 5,38 | 5,38 |
| Etiqueta: `--link` sobre `--link` 12 % en `--surface` | 4,5 | 4,85 | 5,14 |
| `--danger` / `--bg` | 4,5 | 5,38 | 7,45 |
| `--danger` / `--surface` | 4,5 | 4,94 | 6,03 |
| `--ok` / `--surface` (ícono) | 3 | 3,83 | 8,44 |
| `--control` / `--surface` | 3 | 3,33 | 5,22 |
| `--control` / `--bg` | 3 | 3,62 | 6,44 |
| Anillo de foco `--link` / `--bg` | 3 | 6,29 | 7,57 |

`--line` no cuenta para el contraste: nunca es la única forma de distinguir un control.

### Tipografía
- **Figtree**, de Erik Kennedy, OFL 1.1 ([google/fonts](https://github.com/google/fonts/tree/main/ofl/figtree), [repo](https://github.com/erikdkennedy/figtree)). Un solo woff2 variable, eje `wght` de 400 a 700, alojado en el sitio.
- Recortada a los caracteres que usa la interfaz en los dos idiomas: latín básico más `¿¡ñÑáéíóúüÁÉÍÓÚÜ×≈·…–—`. Presupuesto: 60 KB (ADR 0011). El subset latín de Google pesa 19 KB.
- Se precarga (`<link rel="preload">`). `font-display: swap` con una fuente de respaldo ajustada con `size-adjust` y `ascent-override`, para que el cambio no mueva el layout (CLS ≤ 0,1).
- Números con `font-variant-numeric: tabular-nums` donde cambian: tiempos, porcentajes, tamaños y contadores.
- Aviso de licencia en `THIRD_PARTY_LICENSES` (ADR 0003).

| Estilo | Tamaño / interlineado | Peso | Espaciado | Uso |
|---|---|---|---|---|
| Display grande | 46 / 1,02 | 650 | -0,03em | Titular en escritorio |
| Display | 30 / 1,08 | 650 | -0,025em | Titular en celular |
| Título | 24 / 1,2 | 650 | -0,02em | "Calidad", "Lote" |
| Entrada | 16 (escritorio), 14,5 (celular) / 1,45 | 400 | 0 | Bajada del titular |
| Cuerpo | 14 / 1,45 | 400 | 0 | Texto general |
| Énfasis | 14 / 1,45 | 600 | 0 | Nombre de opción, botón (14,5) |
| Secundario | 13 / 1,45 | 400 | 0 | Descripciones, estados |
| Mínimo | 12 / 1,4 | 400–600 | 0 | Notas, etiquetas, pies |

Nada baja de 12 px. Los titulares usan `text-wrap: balance`.

### Espacio, radios y sombras
- **Espaciado** en múltiplos de 4: `4, 8, 12, 16, 20, 24, 32, 48`. Margen lateral en celular: 16 px.
- **Radios:**
  - `--r-sm: 9px`: miniaturas.
  - `--r-md: 12px`: filas del lote.
  - `--r: 18px`: foto, zona para soltar, lista de calidad y paneles.
  - `--r-pill: 999px`: botones, chips, muestras y etiquetas.
- **Sombras:** solo el tirador del deslizador: `0 2px 10px rgb(0 0 0 / 28%)`. Lo demás se separa con `--surface`, no con sombras.
- **Foco:** `outline: 2px solid var(--link)` con `outline-offset: 2px`, solo en `:focus-visible`.
- **Selección:** la muestra de color elegida lleva un anillo `0 0 0 2px var(--bg), 0 0 0 4px var(--link)`. La tarjeta de calidad elegida lleva un borde de 1,5 px en `--accent`.

### Movimiento

| Token | Valor | Uso |
|---|---|---|
| `--dur-press` | 120 ms | Botón presionado: `scale(.97)`; muestra: `scale(.92)` |
| `--dur-fast` | 150 ms | Hover y cambios de color |
| `--dur-base` | 200 ms | Cambio de tema, aparición de un texto |
| `--ease-out` | `cubic-bezier(.2, .8, .2, 1)` | Punto del radio, entradas |

Animaciones en bucle, solo mientras algo trabaja:
- barrido vertical sobre la foto que se procesa (2,2 s);
- brillo horizontal sobre la miniatura en proceso (1,6 s);
- pulso del paso actual (1,2 s).

Reglas:
- Solo se animan `transform`, `opacity` y colores. Nunca `width`, `height` ni `top`. La barra de progreso usa `transform: scaleX()`.
- Con `prefers-reduced-motion: reduce` no hay bucles ni transiciones. El progreso se sigue viendo, pero cambia sin animar.
- Nada espera a una animación para responder (INP ≤ 200 ms, ADR 0011).

## Componentes
- **Barra superior:** marca (círculo con la mitad izquierda rellena, más "Contour"), chip de idioma y botón de tema. En escritorio suma "Privacidad" y, con fotos cargadas, el chip "Calidad: Normal".
- **Botones** en píldora:
  - principal: `--accent`;
  - secundario: `--surface-2`;
  - fantasma: texto `--link`.
  Alto mínimo de 24 px y área táctil de 44 px en celular.
- **Zona para soltar:** `--surface`, sin borde, con un ícono, el botón "Elegir fotos" y una pista. Es vertical en celular y horizontal en escritorio.
- **Calidad:**
  - En celular, una lista `role="radiogroup"` con las tres opciones. Cada una lleva un radio, el nombre, la etiqueta "Recomendada aquí" en la que conviene al equipo, para qué sirve y el tiempo (`≈ 4 s`). Debajo, una nota con la descarga ("Descarga única de 73 MB. Queda guardada en tu navegador").
  - En escritorio, las mismas tres opciones como tarjetas lado a lado.
- **Antes y después:** la foto con el fondo original a la izquierda y el resultado a la derecha, con una línea blanca de 2 px y un tirador redondo de 32 px. Lleva las etiquetas "Antes" y "Después". Por debajo hay un `input type="range"` transparente que cubre la foto, así que funciona con teclado, mouse y toque (ADR 0012). El fondo transparente se muestra como un damero de 14 px.
- **Muestras de fondo:** círculos de 28 px con borde `--control`: transparente, blanco, negro, un color claro y "otro color".
- **Procesando:** la foto original con el barrido, una barra de 6 px con el porcentaje, y una lista de pasos (hecho, actual y pendiente) con "Cancelar". La primera vez, el primer paso es la descarga de la calidad.
- **Fila del lote:** miniatura de 40 px, nombre, estado ("Lista", "Quitando el fondo…" con una barra de 3 px, o "En cola") y, a la derecha, un visto o la posición en la cola. La fila elegida se marca con `--bg` sobre `--surface`.
- **Íconos:** SVG en línea, grilla de 24, trazo de 1,8 a 2,4 y `currentColor`. Sin librería de íconos.

## Layout
- Mobile first. Ancho mínimo: 320 px.
- **Celular:** una columna. Con un lote, la lista va primero, y tocar una fila abre su antes y después.
- **Desde 768 px:**
  - pantalla vacía centrada, de 640 px como máximo, con la calidad en tres tarjetas;
  - con fotos, la foto a la izquierda (centrada sobre `--surface` y con su proporción) y el lote a la derecha, en una columna de 250 a 270 px.

Lo que el tablero no muestra (*decisiones de Claude*):
- **Entre 768 y 1023 px,** la foto y sus herramientas usan todo el ancho, y el lote va debajo. La columna del lote aparece desde 1024 px.
- **Escritorio con una sola foto:** sin columna de lote. La foto va centrada y sus herramientas debajo.
- **Escritorio procesando por primera vez:** el mismo bloque del celular (foto con barrido, barra y pasos) en el lugar de la foto.
- **Alto y ancho:** la página fluye como documento, sin un layout que ocupe el alto exacto de la ventana. La foto mide como máximo el alto de la ventana menos la barra superior. El contenido mide 1200 px como máximo.
- **"Otro color"** abre el selector nativo (`input type="color"`). Es lo estándar, accesible y no pesa. Uno propio sería un componente grande.
- **Etiquetas "Antes" y "Después":** fondo `rgb(0 0 0 / 55%)` sin desenfoque, y 12 px. El tablero usa `backdrop-filter` y 11 px; manda la spec.

## Para la spec de la app (#10)
Son de comportamiento y se deciden allá:
- **Tema e idioma:**
  - ¿El selector tiene tres estados (sistema, claro y oscuro) o dos?
  - ¿Se guarda entre visitas? Guardarlo en `localStorage` agrega algo que el navegador guarda (ADR 0007). Aplicarlo antes del primer pintado pide un script externo en el `<head>`, porque la CSP no permite scripts en línea.
- **Navegación:**
  - Cómo se cambia la calidad con fotos cargadas: el chip del escritorio y la pantalla "Calidad" del celular.
  - Cómo se vuelve del antes y después al lote en el celular, y si funciona el botón "atrás" de Android.
- **Orden de construcción:** si los tokens, la fuente y el tema van primero en un PR de base, o con la primera pantalla.

## Lo que queda para quien construya
- Los valores exactos de `size-adjust` y `ascent-override` de la fuente de respaldo.
- El punto de corte exacto, si 768 px no calza con el contenido real.
- Cómo se arma el subset de la fuente (herramienta y script). Queda versionado y es reproducible.

## Cómo se verifica
- Al implementar: axe en los tests de Playwright y la revisión de contraste de esta tabla con los valores reales del CSS.
- Presupuestos de Lighthouse CI: fuentes ≤ 60 KB y CLS ≤ 0,1 (ADR 0011).
- La auditoría visual final (#23) recorre cada pantalla contra esta spec.

## Fuentes (2026-11-29)
- https://www.w3.org/TR/WCAG22/ (1.4.3, 1.4.11, 2.4.7, 2.5.8)
- https://github.com/google/fonts/tree/main/ofl/figtree (OFL.txt y METADATA.pb: licencia OFL, eje `wght` de 300 a 900)
- https://fonts.googleapis.com/css2?family=Figtree:wght@400..700 (subset latín de 19 KB)
