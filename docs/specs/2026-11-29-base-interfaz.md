# Base de la interfaz (issue 26)

## Qué y por qué
Las pantallas de Contour se arman sobre los tokens, la fuente, el tema y el idioma. Este issue los deja listos, con la barra superior y el titular ya prerenderizados (ADR 0020). La pantalla vacía y `og.png` van en el #35.

El aspecto lo fija `docs/specs/2026-11-29-diseno-visual.md`, y el comportamiento, `docs/specs/2026-11-29-app.md` y la ADR 0019.

**Listo cuando:**
- La barra y el titular coinciden con el tablero en claro y oscuro, en celular y escritorio, en `/` y en `/en/`.
- axe no encuentra violaciones.
- Lighthouse CI confirma fuentes ≤ 60 KB y CLS ≤ 0,1.
- Playwright cubre el tema y el aviso de idioma.
- Hay capturas en la sesión.

**Fuera de alcance:** la pantalla vacía, la lista de calidad, "Muy pronto" y `og.png` (#35); "Privacidad" en la barra y la sección de privacidad (#30); el chip "Calidad" de la barra (#28).

**Antiobjetivos:**
- Un parpadeo del tema al cargar.
- Un salto de layout cuando llega la fuente o aparece el aviso.
- Estilos en línea, porque la CSP no los permite.
- Leer `localStorage`, `navigator` o `matchMedia` al iniciar un componente (ADR 0020).

## Decisiones del usuario (2026-11-29)
- **El #26 se parte en dos:** este issue y el #35.
- **La fuente se recorta con fonttools** (MIT, 4.69.1), con `uv run`. No es una dependencia del proyecto: la CI no la necesita.
- **Descargas autorizadas:** `Figtree[wght].ttf` y `OFL.txt` desde `github.com/google/fonts`, commit `a60a77e1`. Los hashes de git coinciden con los que da la API de GitHub.

## Enfoques considerados (herramienta de la fuente)
- **fonttools con `uv run`.** Elegida. Es la herramienta que usa Google Fonts, y además da las métricas de la fuente de respaldo. Contra: quien regenere la fuente necesita `uv`.
- **`subset-font` de npm.** Descartada. Suma tres dependencias, tiene un solo mantenedor y no da métricas.
- **El woff2 "latin" de Google Fonts.** Descartada. No está recortado y no se puede reproducir con un script.

## Diseño
- **Fuente:**
  - `scripts/font/build.py` limita el eje `wght` a 400–700 y recorta a `scripts/font/chars.txt`, conservando `kern` y `tnum`. Genera `src/ui/fonts/figtree.woff2`.
  - El mismo script mide Figtree contra Liberation Sans (con las medidas de Arial) y Roboto, y escribe `src/ui/styles/font-fallback.css`, con `size-adjust` y `ascent-override` por fuente de respaldo.
  - El script falla si un carácter de `chars.txt` no está en Figtree.
  - *Hallazgo:* Figtree no trae `≈`, así que queda fuera de `chars.txt` y se decide en el #35.
- **Tokens:** `src/ui/styles/tokens.css`, con la tabla de la spec visual, su versión oscura bajo `[data-theme="dark"]` y bajo `prefers-color-scheme` sin `data-theme="light"`, y los tokens de movimiento con `prefers-reduced-motion`.
- **Tema:**
  - `public/theme.js` es un script clásico y bloqueante en el `<head>`, antes del CSS. Lee `contour:theme` y pone `data-theme`.
  - El botón alterna claro y oscuro y lo guarda.
  - El ícono (luna o sol) lo elige el CSS según el tema efectivo, así que el prerender no depende del tema.
- **Idioma:**
  - El chip es un enlace `<a hreflang lang>` a la otra versión. Muestra el código de esa versión ("EN" en `/`, "ES" en `/en/`), con un nombre accesible completo ("English", "Español"). Al tocarlo, guarda `contour:lang`. *Decisión de Claude:* un enlace que muestra el idioma actual confunde.
  - El aviso aparece si el primer idioma `es` o `en` de `navigator.languages` no es el de la página y la elección guardada tampoco lo es (ADR 0019).
  - El aviso va fijo abajo, en el idioma de la otra versión, con un enlace y un botón para cerrarlo. Al cerrarlo, guarda el idioma de la página.
- **Preferencias:** `src/ui/prefs.ts` lee y escribe `localStorage` dentro de `try/catch`. Sin almacenamiento, la app funciona igual y no recuerda nada.

## Lo que queda para quien construya
- Los nombres de los componentes.
- La fórmula exacta del `size-adjust`: el promedio de los anchos de `chars.txt`.
- Los detalles del layout que el tablero no fija, siempre con los tokens.

## Cómo se verifica
- **Vitest (Node):**
  - la lógica del aviso, con casos felices, de borde y negativos;
  - `prefs` sin `localStorage`;
  - cada carácter del diccionario está en `chars.txt`;
  - el woff2 es woff2 y pesa ≤ 60 KB.
- **Playwright:**
  - el tema guardado se aplica antes del primer pintado: `theme.js` es bloqueante y está en el `<head>`, y el fondo coincide;
  - el botón de tema cambia el tema y lo guarda;
  - el aviso aparece sin redirigir, no aparece en el idioma propio y no vuelve después de elegir;
  - axe en los dos temas y en los dos idiomas.
- **Lighthouse CI:** fuentes ≤ 60 KB, CLS ≤ 0,1 y SEO = 1.
- **Capturas** en celular y escritorio, en claro y oscuro.

## Fuentes (2026-11-29)
- https://github.com/google/fonts/tree/a60a77e14f28abd4ef243a1b5dfc48df0cec5205/ofl/figtree
- https://pypi.org/project/fonttools/ (4.69.1, 2026-11-25, MIT)
- `node_modules/vite/dist/node/chunks/node.js`: Vite reescribe `<link rel="preload">` de `index.html` hacia el asset con hash.
