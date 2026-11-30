# Entrada de fotos y procesamiento con FakeSegmenter (issue 27)

## Qué y por qué
Primera parte del flujo central de `docs/specs/2026-11-29-app.md` (paso 2): recibir una foto, validarla y procesarla hasta dejarla lista.
- El resultado, el fondo y la descarga van en el #38.
- La corrección del halo va en el #39.

Todo funciona en el build de pruebas, con `FakeSegmenter`. Producción sigue con "Muy pronto" hasta el #29.

**Listo cuando:**
- Playwright recorre soltar y elegir, la pantalla de procesando, "Cancelar" y cada error de entrada.
- Vitest cubre la validación con cabeceras sintéticas y las transiciones de estado.
- Un test confirma que el fake no está en el build de producción.
- Hay capturas en la sesión.

**Fuera de alcance:**
- Varias fotos y la cola (#28). Si llegan varias, se procesa la primera. *Decisión de Claude:* el lote cambia esta pantalla de todos modos.
- El motor real, la descarga real y sus errores (#29). El fake simula el progreso de la descarga.

**Antiobjetivos:**
- Decodificar una foto antes de validar su tipo, su peso y sus megapíxeles (ADR 0010).
- Mostrar el nombre del archivo como HTML.
- Que el fake llegue al build de producción.
- Que la página se trabe mientras procesa.

## Decisiones del usuario (2026-11-29)
- **El #27 se parte en tres:** este, el #38 y el #39.
- **Lighthouse CI mide el build de producción y Playwright el de pruebas.** La spec de la app decía que los dos usaban el de pruebas; Lighthouse mide lo que se publica y no hace clic en nada.

## Diseño
- **Builds:**
  - `pnpm build` genera producción en `dist/`.
  - `pnpm build:e2e` (`--mode e2e`) genera el build de pruebas en `node_modules/.contour-e2e/`. *Decisión de Claude:* esa carpeta ya la ignoran git, Prettier y eslint, sin tocar su configuración.
  - `vite preview --outDir` sirve el build de pruebas para Playwright, con las mismas cabeceras.
- **`segmentation/`:**
  - Los tipos de la spec de la app: `Quality`, `ModelState`, `PrepareProgress`, `Mask`, `ModelError`, `SegmentError` y `Segmenter`.
  - `loadSegmenter()`: en modo `e2e` carga el fake con `import()`; en producción devuelve `null` hasta el #29.
  - El fake lleva la marca `contour-fake-segmenter`. Su máscara es una elipse centrada de 320 × 320.
  - Su ritmo se elige con `?fake=` en la URL, solo en el build de pruebas: `slow` para que se vea la pantalla de procesando.
  - `Quality` pasa de `ui/quality.ts` a `segmentation/`.
- **`image/`:**
  - `sniffType(bytes)` reconoce JPEG, PNG y WebP, y HEIC solo para el mensaje.
  - `readDimensions(bytes, type)` lee JPEG (SOFn), PNG (IHDR) y WebP (VP8, VP8L y VP8X).
  - `readPhoto(file)` valida en el orden de la spec: tipo, 100 MB y 50 MP sobre los primeros 1 MiB del archivo, y después decodifica con `createImageBitmap(file, { imageOrientation: 'from-image' })` dentro de un `try`.
  - Devuelve un resultado con tipo y nunca lanza.
- **`ui/`:**
  - Estado de la foto con la tabla de la spec (`queued`, `waiting-model`, `processing`, `done` y `failed`), como función pura de transiciones.
  - Toda la página recibe lo que se suelta y muestra "Suelta para agregar" mientras se arrastra encima.
  - "Elegir fotos" abre un `<input type="file">` oculto con `multiple`.
  - **Procesando:**
    - la foto reducida en un `<canvas>` (*decisión de Claude:* 1024 px de lado mayor), con el barrido;
    - la barra de 6 px con porcentaje y una región `aria-live` que anuncia cada 25 %;
    - los pasos de la spec;
    - "Cancelar".
  - **Error:** un `role="alert"` con el mensaje completo de la spec, en los dos idiomas, y "Quitar".
  - **Lista:** por ahora, la foto con el paso "Listo para descargar" y "Empezar de nuevo". El resultado llega en el #38.
  - Los bitmaps se liberan (`close()`) apenas se usan.

## Lo que queda para quien construya
- Cómo se ponderan los pasos en la barra. Nunca llega a 100 % antes de terminar.
- Los nombres de los componentes.

## Cómo se verifica
- **Vitest (Node):**
  - `sniffType` y `readDimensions` con cabeceras sintéticas de cada formato, más casos truncados, basura y HEIC;
  - el límite justo de 50 MP y 100 MB;
  - las transiciones de estado, con casos felices, de borde y negativos;
  - el progreso ponderado;
  - el fake, con su máscara determinista y la cancelación.
- **Playwright** (build de pruebas):
  - elegir y soltar;
  - procesando con `?fake=slow`, y "Cancelar";
  - cada error de entrada: HEIC, otro tipo, más de 100 MB, más de 50 MP y cabecera válida con datos dañados;
  - axe en procesando y en error.
- **Build de producción:** un test confirma que no contiene `contour-fake-segmenter` y que "Elegir fotos" sigue desactivado.
- **Capturas** de procesando, error y lista, en celular y escritorio.
