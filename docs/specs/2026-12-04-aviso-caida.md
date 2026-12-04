# Aviso si la pestaña se cayó (#77)

Estado: aprobada por el usuario, 2026-12-04.

## Qué y por qué
En un celular de 4 GB la pestaña se puede caer por falta de memoria mientras quita el fondo. Al recargar, la persona tiene que saber qué pasó y qué probar. Es parte del #30. La spec de la app ya fija la marca y el aviso (`docs/specs/2026-11-29-app.md`, "Salir de la página" y el error `tab-crashed`). Esta spec fija lo que esa no dice: dónde va el aviso, sus textos por calidad y qué cambia después de una caída.

## Decisiones del usuario (2026-12-04)
- **El aviso va en un diálogo modal**, como "¿Borrar lo guardado?" (opción A). La marca solo se lee en el navegador, después de hidratar: un aviso dentro de la página la movería al aparecer (CLS, ADR 0011).
- **El lote pone y quita la marca** alrededor de cada foto que procesa (opción 1).

## Opciones
**Dónde aparece el aviso:**
- **A. Diálogo modal** (elegida). Se ve sí o sí y no mueve la página. Pide un toque antes de seguir.
- **B. Nota fija abajo, sobre la página.** Descartada: en un celular puede tapar "Elegir fotos" y se pasa por alto más fácil.
- **Dentro de la página, arriba.** Descartada: empuja todo al cargar (CLS).

**Quién pone y quita la marca:**
- **1. El lote, alrededor de cada foto** (elegida). Un `finally` cubre todas las salidas. Se inyecta como el bloqueo del #76 y se prueba con un doble.
- **2. La app, mirando la lista de fotos.** Descartada: más lógica en `App.svelte`, más difícil de probar, y la marca llega un poco tarde.
- **3. El worker, solo alrededor de la segmentación.** Descartada: no cubre la decodificación, que también puede agotar la memoria, y la marca es un asunto de la interfaz.

## Comportamiento

### La marca
- **Dónde:** `sessionStorage`, clave `contour:crash`, con `{ quality, startedAt }` en JSON. Es de la pestaña: otra pestaña no la ve, salvo una duplicada (ver "Ajustes tras la revisión final").
- **Cuándo se pone:** justo antes de procesar una foto (decodificar, segmentar y componer), con la calidad de esa foto.
- **Cuándo se quita:** al salir de esa foto por cualquier camino: termina, falla con un error esperado o inesperado, se quita, cambia de calidad o queda en pausa. También en `pagehide`.
- **bfcache:** si la página vuelve con `pageshow` (`persisted`) y una foto sigue procesándose, la marca se pone de nuevo.
- **Sin `sessionStorage`** (bloqueado o lleno): no hay marca ni aviso, y la app sigue igual.

### El aviso
- **Al cargar el inicio**, si la marca está: se borra y aparece el diálogo. Una marca ilegible (JSON roto, calidad desconocida) se borra sin avisar.
- **Título:** "La página se cerró" / "The page closed".
- **Cuerpo:** "Se cerró mientras quitaba el fondo con {calidad}, probablemente por falta de memoria. Tus fotos no se guardaron. {consejo}" / "It closed while removing the background with {quality}, probably because it ran out of memory. Your photos weren't saved. {advice}"
- **Consejo según la calidad** (*decisión de Claude:* el texto de la spec de la app no calza con Rápido):

| Calidad | es | en |
|---|---|---|
| Máximo detalle | Prueba con Normal o Rápido. | Try Normal or Fast. |
| Normal | Prueba con Rápido. | Try Fast. |
| Rápido | Cierra otras pestañas y vuelve a intentarlo. | Close other tabs and try again. |

- **Un solo botón:** "Entendido" / "Got it". Esc y un clic en el fondo también lo cierran.

### Después de una caída
*Decisión de Claude:* la elección de calidad viene marcada con la siguiente más liviana: Máximo detalle → Normal, Normal → Rápido. Rápido queda en Rápido. "Recomendada aquí" sigue donde estaba. Vale solo para esa carga: no se guarda.

### Privacidad
"Qué guarda tu navegador" suma un punto, antes del de las preferencias:
- es: "mientras quitamos el fondo, la calidad en uso, para avisarte si la página se cierra; se borra al terminar;"
- en: "while we remove a background, the quality in use, so we can tell you if the page closes; it's deleted when done;"

## Ajustes tras la revisión final (decisiones del usuario, 2026-12-04)
- **La marca dura hasta que el motor queda libre.** ORT no se puede cortar a mitad: al quitar la foto o cambiar la calidad, la inferencia vieja sigue en el worker unos segundos, con la memoria en su punto más alto. `Segmenter` suma `idle()`, que resuelve cuando no queda ninguna inferencia corriendo, también las abortadas. La marca se quita recién entonces. Mientras corren varias, dice la calidad más pesada.
- **Duplicar la pestaña** mientras se procesa una foto copia `sessionStorage` (estándar HTML), y la copia avisa de una caída que no hubo. Queda como limitación conocida: es raro, y el costo es un aviso de más.

## Restricciones
- La marca no lleva nada de la foto: ni nombre, ni tamaño, ni contenido.
- Sin salto de layout al aparecer el aviso.
- Nada sale del equipo; sin paquetes nuevos.

## Antiobjetivos
- Avisar sin que haya habido una caída: después de terminar, de un error con su propio mensaje, de quitar la foto o de cerrar la pestaña.
- Avisar en otra pestaña.
- Que la app falle si `sessionStorage` no está disponible.

## Cómo se verifica
- **Node:** leer la marca (válida, ilegible, ausente, `sessionStorage` que lanza); el consejo y la calidad siguiente para cada calidad.
- **Vitest en Chromium (lote):** la marca se pone al procesar y se quita al terminar, al fallar, al quitar la foto, al cambiar la calidad y en pausa.
- **e2e (Playwright, escritorio y celular):**
  - con la marca puesta antes de cargar: el diálogo con el texto de cada calidad, el foco en "Entendido", la calidad preseleccionada; al cerrarlo, la marca ya no está y recargar no vuelve a avisar;
  - una marca ilegible: sin aviso, y se borra;
  - con `/?fake=slow`: la marca está mientras procesa y se quita al terminar y con `pagehide`;
  - sin salto de layout; axe con el diálogo; la línea nueva en la página de privacidad.
- **Celular real** (`docs/preguntas-abiertas.md`): que la marca sobreviva a una caída de verdad en Chrome Android y Safari iOS. En Chromium de escritorio no se pudo probar: Playwright cierra la página al caerse y Claude in Chrome no abre `chrome://crash`.

## Lo que queda a quien construya
- Si el diálogo reusa `ConfirmDialog` con un botón opcional o es uno propio.
- Los nombres del módulo de la marca y de la dependencia del lote.
