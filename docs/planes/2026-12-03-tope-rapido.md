# Tope de píxeles de Rápido (52c): plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: superpowers:executing-plans (inline, como en el #46, 52a y 52b). Los pasos usan casillas (`- [ ]`).

**Objetivo:** ninguna foto entra a MODNet con más de 524.288 píxeles, sin cambiar la entrada de las fotos de hasta 2:1.

**Arquitectura:** el cambio vive en `modnetInputSize` (`src/segmentation/engine/modnet.ts`), que ya decide el tamaño de entrada de Rápido. El resto del motor usa ese tamaño para escalar la foto y para leer la máscara, así que no cambia. Se suma una foto alargada al e2e del motor real y un script para medir la memoria.

**Tecnologías:** TypeScript, Vitest (Node), Playwright (proyecto `engine`, build de producción en el puerto 4174).

**Spec:** `docs/specs/2026-12-03-tope-rapido.md`.

## Restricciones globales
- Tope: `512 * 1024` = 524.288 píxeles de entrada. Las fotos de hasta 2:1 entran igual que hoy.
- Lados múltiplos de 32, redondeados hacia abajo, con un mínimo de 32. El resultado nunca pasa del tope.
- No cambian Normal ni Máximo detalle, la interfaz ni los mensajes.
- Datos de prueba sintéticos y deterministas (ADR 0009). Nada de fotos de personas.
- Comentarios en español; identificadores en inglés.
- Procesos pesados con `systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=1G`.
- Nunca medir la memoria de una foto alargada **sin** tope: con 10 millones de píxeles de entrada se pasa del límite de la máquina.

## Review Focus
1. **Foto chica y alargada** (por ejemplo 100×10): el lado menor se agranda a 512 y, sin tope, la entrada sería de 5120×512. Tiene que quedar bajo el tope.
2. **Proporción extrema, más de 512:1** (por ejemplo 160000×300, 48 MP): el lado menor queda en el mínimo de 32 y, sin cuidado, el mayor pasa del tope. El lado mayor se limita para que el área no pase de 524.288.
3. **Foto vertical:** el tope vale igual que con una horizontal (los lados se intercambian).
4. **Justo en el tope** (2:1, y 100×50 que hoy da 1024×512): no cambia.
5. **La máscara de una entrada que no tiene 512 en el lado menor** se escala bien a la foto: lo cubre el e2e del motor real.

---

### Tarea 1: tope en `modnetInputSize`

**Archivos:**
- Modificar: `src/segmentation/engine/modnet.ts`
- Test: `src/segmentation/engine/modnet.test.ts`
- Modificar: `docs/investigacion/2026-11-28-modelo.md` (nota en "Preprocesamiento")

**Interfaces:**
- Produce: `export const MODNET_MAX_PIXELS = 512 * 1024;` en `modnet.ts`, junto a `MODNET_SHORT_SIDE`. La firma de `modnetInputSize(width, height): { width; height }` no cambia.

- [ ] **Paso 1: tests que fallan.** En `describe('modnetInputSize')`:
  - Cambiar el caso `[10000, 1000, 5120, 512]` por `[10000, 1000, 2272, 224]`. Agregar a la misma tabla:
    - `[1920, 1080, 896, 512]`
    - `[2000, 1000, 1024, 512]`
    - `[6000, 2000, 1248, 416]`
    - `[2000, 6000, 416, 1248]` (vertical)
    - `[20000, 500, 4576, 96]`
    - `[160000, 300, 16384, 32]` (más de 512:1)
  - Dejar `[100, 50, 1024, 512]`: está justo en el tope.
  - Test nuevo `'never passes the cap, keeps multiples of 32 and the shape'`, con `it.each` sobre `[[100, 10], [2001, 1000], [6000, 2000], [20000, 500], [160000, 300], [300, 160000], [4000, 3000]]`:
    - `width * height <= MODNET_MAX_PIXELS`;
    - `width % 32 === 0` y `height % 32 === 0`;
    - los dos lados `>= 32`;
    - la orientación se mantiene: `width >= height` si y solo si la foto es horizontal o cuadrada.

- [ ] **Paso 2: verlos fallar.**
  Correr: `pnpm exec vitest run --project node src/segmentation/engine/modnet.test.ts`.
  Esperado: fallan los casos alargados (por ejemplo `10000×1000` da `5120×512`). Los de hasta 2:1 pasan, porque ya funcionan así.

- [ ] **Paso 3: implementar.** En `modnetInputSize`, calcular primero como hoy. Si `width * height` pasa de `MODNET_MAX_PIXELS`, escalar los lados originales por `Math.sqrt(MODNET_MAX_PIXELS / (width * height))`. Cada lado se redondea hacia abajo a un múltiplo de 32 (`Math.floor`, sin `Math.round`), con mínimo 32. Si el lado menor quedó en 32 y el área todavía pasa, limitar el lado mayor a `Math.floor(MODNET_MAX_PIXELS / 32 / 32) * 32`. Actualizar el comentario de arriba con el tope y la referencia a la spec.

- [ ] **Paso 4: verlos pasar.** El mismo comando. Esperado: todos pasan.

- [ ] **Paso 5: nota en el informe.** Bajo "Preprocesamiento", línea de MODNet: `**Actualización (2026-12-03, issue 52):** con un tope de 512 × 1024 píxeles de entrada; las fotos más alargadas que 2:1 se achican enteras (docs/specs/2026-12-03-tope-rapido.md).`

- [ ] **Paso 6: commit.** `feat: tope de píxeles para la entrada de Rápido`

### Tarea 2: foto alargada con el motor real

**Archivos:**
- Modificar: `scripts/fixtures/photos.ts` (genera `wide.png`)
- Crear: `test/fixtures/photos/wide.png` (generada, versionada)
- Modificar: `test/e2e/engine/engine.spec.ts`

**Interfaces:**
- Consume: `MODNET_MAX_PIXELS` de la tarea 1, solo para el comentario del test.

- [ ] **Paso 1: la foto.** En `scripts/fixtures/photos.ts`, agregar `wide.png`: 8000 × 800 (10:1, 6,4 MP), con el degradado de `figure.png`. Dibuja la misma silueta escalada a la altura de la foto, centrada, para que MODNet encuentre el sujeto aunque entre a 2272×224. Generarla con `node scripts/fixtures/photos.ts` y comprobar con `file test/fixtures/photos/wide.png` que mide 8000 × 800. Las otras fotos tienen que quedar iguales: `git diff --stat test/fixtures` solo muestra `wide.png`.

- [ ] **Paso 2: el test.** En `engine.spec.ts`, `'Rápido removes the background of a very wide photo'`: elegir Rápido, elegir `wide.png` y esperar "Descargar PNG" con `DONE`. Después, comprobar que no hay ninguna `alert` en la página.

- [ ] **Paso 3: verlo pasar.** El test pasa también sin la tarea 1, porque el escritorio tiene memoria de sobra. Lo que prueba es que una entrada sin 512 en el lado menor se escala bien a la foto. Para comprobar que puede fallar, cambiar en el test `wide.png` por `empty.png` con Rápido: tiene que fallar esperando "Descargar PNG". Después, volver a `wide.png`.
  Correr: `pnpm build && systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=1G pnpm exec playwright test --project engine -g "very wide"`.
  Esperado: 1 passed.

- [ ] **Paso 4: commit.** `test: una foto alargada con Rápido y el motor real`

### Tarea 3: medir la memoria

**Archivos:**
- Crear: `scripts/measure-memory.ts`
- Modificar: `docs/specs/2026-12-03-tope-rapido.md` (sección "Medidas")

- [ ] **Paso 1: el script.** Uso: `node scripts/measure-memory.ts <ancho> <alto>`, con `vite preview --outDir dist --port 4174` corriendo. Pasos del script:
  - abre Chromium headless en `http://localhost:4174/`;
  - genera en la página una foto PNG del tamaño pedido, con la misma silueta;
  - elige Rápido y la foto, y espera "Descargar PNG";
  - imprime `performance.measureUserAgentSpecificMemory()` en MB. La memoria del wasm de ORT no se achica después de la inferencia, así que la medida de después incluye el pico.

  `measureUserAgentSpecificMemory` solo existe con la página aislada (COOP y COEP). Si `vite preview` no manda esos headers, el script mide el RSS del proceso de la pestaña, como el informe del modelo, y dice cuál de las dos usó.

  Medir solo con el tope ya puesto (restricciones globales).

- [ ] **Paso 2: medir.** Con `systemd-run` y el límite de memoria, medir 2000×1000 (2:1) y 20000×500 (40:1). Esperado: las dos ≤ 500 MB (presupuesto de Rápido, ADR 0015). Si alguna pasa, detenerse y contarlo: el número del tope lo decide el usuario.

- [ ] **Paso 3: anotar.** En la spec, una sección "Medidas" con la fecha, la máquina (notebook de referencia o la que haya), el comando y los dos números.

- [ ] **Paso 4: commit.** `docs: memoria de Rápido con fotos alargadas`
