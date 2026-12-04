# Pantalla vacía (issue 35)

## Qué y por qué
Es la primera pantalla que ve quien llega a Contour:
- bajo el titular, la zona para soltar fotos;
- la lista de las tres calidades, con la recomendada según el equipo;
- la línea de privacidad.

Sale del #26, que se partió en dos. El aspecto lo fijan el tablero y `docs/specs/2026-11-29-diseno-visual.md`; el comportamiento, `docs/specs/2026-11-29-app.md` ("Calidad", "Pantallas").

**Listo cuando:**
- La pantalla coincide con el tablero en claro y oscuro, en celular y escritorio, en `/` y `/en/`.
- axe no encuentra violaciones.
- El CLS se mantiene en 0,1 o menos, también cuando la regla del equipo elige Rápido.
- Hay capturas en la sesión.

**Fuera de alcance:**
- Soltar o elegir fotos (#27): el botón queda desactivado.
- El tamaño de la descarga (#29): sale del manifiesto del modelo.
- La sección de privacidad y su enlace (#30).

**Antiobjetivos:**
- Un botón que parezca funcionar y no haga nada.
- Que la lista salte cuando el navegador elige la calidad.
- Una vista previa al compartir que se vea genérica o que no diga qué es Contour.

## Decisiones del usuario (2026-11-29)
- **El tiempo de cada calidad va con palabras:** "unos 4 s" y "about 4 s". Figtree no trae `≈`.

## Diseño
- **Zona para soltar:**
  - fondo `--surface`, ícono de subir, el botón principal "Elegir fotos" y la pista "o arrástralas aquí · JPEG, PNG o WebP";
  - mientras no exista el modo `e2e` (#27), el botón está desactivado y lleva la etiqueta "Muy pronto";
  - `src/ui/features.ts` concentra esa condición, para que el #27 la cambie en un solo lugar.
- **Calidad:**
  - `<fieldset>` con `<legend>` "Calidad" y tres `<input type="radio">` nativos, con estilo propio. *Decisión de Claude:* los radios nativos ya traen el manejo de teclado y el anuncio a lectores de pantalla.
  - Cada opción lleva el nombre, para qué sirve y el tiempo. La recomendada lleva "Recomendada aquí".
  - En escritorio, desde 768 px, son tres tarjetas.
  - La opción por defecto sigue la regla de la spec de la app: `defaultQuality({ deviceMemory, coarsePointer })` da `fast` si `deviceMemory ≤ 4`, o si no existe y el puntero es táctil; si no, `normal`. El prerender marca Normal, y en el navegador `onMount` aplica la regla.
  - Una línea de nota bajo la lista dice "Puedes cambiarla después". Si la regla eligió Rápido, dice el aviso de Máximo detalle: "En celulares, Máximo detalle puede cerrar la página por falta de memoria". *Decisión de Claude:* el aviso va en esa línea, que siempre existe y tiene alto reservado, y no dentro de la opción. Así la lista no salta.
- **Tiempos:** `aboutSeconds(n, lang)`. En español, "unos N s" y, para 1, "1 s aprox." (*decisión de Claude:* "unos 1 s" no es correcto). En inglés, "about N s".
- **Privacidad:** una línea con candado, "Todo ocurre en tu navegador.", sin enlace hasta el #30. Es el texto del tablero. *Actualización (2026-12-04, #75):* ahora enlaza a la sección de privacidad (`docs/specs/2026-12-03-privacidad.md`). *(2026-12-04, #80):* enlaza a la página `/privacidad/` (`/en/privacy/` en inglés).
- **`og.png`:**
  - `scripts/og.ts` usa Playwright para renderizar una plantilla con los tokens y Figtree, y genera `public/og-es.png` y `public/og-en.png` de 1200 × 630. Los dos quedan versionados.
  - `seoHead` agrega `og:image` (absoluta), `og:image:width`, `og:image:height` y `og:image:alt`.

## Lo que queda para quien construya
- El diseño exacto de la imagen de Open Graph, con la marca, el titular y la bajada, sobrio.
- Los nombres de los componentes.

## Cómo se verifica
- **Vitest (Node):**
  - `defaultQuality`, con sus casos de borde: `deviceMemory` de 4, de 8, inexistente con puntero táctil, inexistente con mouse;
  - `aboutSeconds`;
  - `seoHead` con la imagen;
  - las dimensiones y el peso de los PNG.
- **Playwright:**
  - la lista con Normal recomendada en escritorio;
  - con `deviceMemory = 4` emulado: Rápido marcada, el aviso visible y CLS 0;
  - el botón desactivado con "Muy pronto";
  - el teclado elige otra calidad;
  - axe en los dos temas y en los dos idiomas.
- **Lighthouse CI:** los presupuestos de siempre.
- **Capturas** en celular y escritorio, en claro y oscuro.
