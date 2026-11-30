# Resultado, fondo y descarga del PNG (issue 38)

## Qué y por qué
Segunda parte del flujo de una foto de `docs/specs/2026-11-29-app.md`, paso 2. Cuando la foto queda lista, la persona ve el antes y el después, elige el fondo y descarga el PNG. Si sale de la página con una foto sin descargar, el navegador le avisa.

Sigue en el build de pruebas, con `FakeSegmenter`. Producción no cambia hasta el #29. La corrección del halo va en el #39.

**Listo cuando:**
- Playwright recorre el resultado, el deslizador con el teclado, el fondo, la descarga y el aviso al salir.
- Browser Mode prueba que el PNG no trae metadatos, que el blanco es exacto y que mide lo mismo que el original.
- Hay capturas y un GIF en la sesión.

**Fuera de alcance:**
- La corrección del halo (#39).
- El lote y "Guardar todo" (#28).
- El tiempo medido en este equipo (#29).

**Antiobjetivos:**
- Componer o codificar en el hilo principal: la página se trabaría con una foto de 50 MP.
- Que el resultado arrastre el EXIF de la foto, incluida la ubicación.
- Un blanco que no sea exacto.

## Decisiones del usuario (2026-11-29)
- **PNG RGBA del navegador:** con fondo de color va totalmente opaco (alfa 255) y el blanco queda en (255, 255, 255). Chromium no genera PNG sin canal alfa (comprobado: tipo de color 6 aun con un canvas sin alfa, y sin bloques de metadatos), y un codificador propio no compensa. Cambia lo que dice la spec de la app en "Salida".

## Diseño
- **`image/` compone en un worker** (`compose.worker.ts`, con `new Worker(new URL(...), { type: 'module' })`).
  - Recibe el `File` original, la máscara, el fondo y el lado máximo de la vista previa.
  - Decodifica el archivo con la orientación del EXIF y escala la máscara a la resolución original.
  - Recorta con `destination-in` y, si hay color, pinta el fondo debajo con `destination-over`.
  - Devuelve el PNG como `Blob` y una vista previa reducida como `ImageBitmap` transferido.
  - Funciones puras de composición (`composeOnto`) que se prueban en Browser Mode sin el worker, y una API `createComposer()` en `image/index.ts`.
  - *Decisión de Claude:* el worker vuelve a decodificar el `File` en cada composición, en vez de guardar el bitmap completo. El navegador puede tener el archivo en disco, y cambiar el fondo es raro.
- **Sesión:**
  - Guarda el `File` y la máscara de la foto.
  - La foto queda `done` después de la primera composición, con el PNG ya codificado (spec de la app: "Los PNG se codifican cuando la foto queda lista").
  - `setBackground(fondo)` recompone sin volver a quitar el fondo.
  - `markDownloaded()` registra la descarga, y `hasUnsaved` dice si hay que avisar al salir.
- **Resultado (`ResultView`):**
  - **Antes y después:** la vista previa original y la compuesta, superpuestas.
    - El "después" se recorta con `clip-path` desde la posición del deslizador.
    - Línea blanca de 2 px, tirador de 32 px y etiquetas "Antes" y "Después" sobre `rgb(0 0 0 / 55%)`.
    - Un `input type="range"` transparente cubre la foto (ADR 0012), y empieza en 50.
    - El fondo transparente se ve como un damero de 14 px.
  - **Muestras de fondo:** radios nativos de 28 px, con transparente, blanco #FFFFFF, negro #000000, gris claro #F5F5F7 y "Otro color" (`input type="color"`).
  - **"Descargar PNG":** `<a download>` sobre una URL del `Blob`, que se revoca después.
    - El nombre es `<original sin extensión>-sin-fondo.png` o `-no-background.png`.
    - Mientras se recompone, el botón espera.
  - **"Empezar de nuevo"** vuelve a la pantalla vacía.
- **Aviso al salir:** `beforeunload` con una foto en proceso o lista sin descargar.

## Lo que queda para quien construya
- El tamaño de la vista previa del resultado: el mismo de la original, 1024 px.
- Los nombres de los componentes.

## Cómo se verifica
- **Vitest (Node):** `resultFileName`, con extensión, sin extensión, con varios puntos y en los dos idiomas.
- **Browser Mode:**
  - el fondo blanco da (255, 255, 255, 255) exacto lejos del sujeto, y el negro da (0, 0, 0, 255);
  - el transparente da alfa 0 afuera y 255 en el centro;
  - el PNG solo trae `IHDR`, `IDAT` e `IEND`, aunque el JPEG de origen traiga EXIF con GPS;
  - el PNG mide lo mismo que la foto orientada;
  - el worker hace el viaje completo.
- **Playwright:**
  - el resultado y el deslizador con el teclado;
  - cambiar el fondo;
  - la descarga, con su nombre y un PNG de 600 × 400;
  - el aviso al salir antes de descargar y no después;
  - axe en los dos temas.
- **Capturas y GIF** del flujo completo.
