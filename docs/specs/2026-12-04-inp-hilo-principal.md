# El test de INP mide el hilo principal de la página (#69)

Estado: aprobada por el usuario, 2026-12-04.

## Qué y por qué
El test `keeps INP under 200 ms during a batch of 10` (`test/e2e/timing/inp.spec.ts`) falla según la carga de la máquina, no según la app. El #84 ya lo dejó contando solo interacciones y corriendo aislado. Falta que no dependa de otros navegadores y que se pruebe que detecta una regresión real.

Medido el 2026-12-04, con el test aislado:
- **Con 8 núcleos ocupados por procesos que no pintan** (carga 12): pasa siempre, de 112 a 144 ms.
- **Con otro Chromium headless pintando al lado:** falla una vez de tres. Ejemplo: `pointerdown 232 ms: espera 6, proceso 2, presentación 224`.

Lo que sube es la presentación: el raster y la composición, que Chromium headless hace por software y comparte con cualquier navegador de la máquina. Un celular real pinta con GPU, así que esa parte no representa a la app.

## Decisión del usuario (2026-12-04)
**Medir el tiempo del hilo principal de la página** (opción 1).

## Opciones
1. **Hilo principal, con Long Animation Frames** (elegida). Por interacción: espera, proceso y el trabajo de estilo y layout del cuadro siguiente. Deja fuera solo el raster y la composición. Ve un handler lento y también un layout pesado. Contra: no es el INP completo; el INP real se ve en la prueba manual en el celular.
2. **Solo espera y proceso.** Descartada: no ve una regresión de estilo o layout.
3. **INP completo en la CI y solo un aviso en local.** Descartada: el hook y la CI dejarían de correr el mismo chequeo, y en local una regresión pasaría con un aviso.

## Comportamiento
- **La medida, por cada evento de una interacción** (`interactionId > 0`):
  - Desde `startTime` del evento hasta el fin del trabajo del hilo principal de su cuadro.
  - Ese fin es el final del Long Animation Frame que contiene `processingEnd`, si lo hay. Si no lo hay, es `processingEnd`: un cuadro sin LoAF dura menos de 50 ms.
  - Vale el máximo de todos los eventos. El límite sigue en 200 ms (ADR 0011).
- **El registro** dice, de la peor interacción, la medida, el INP completo y el desglose (espera, proceso, presentación). Así, si falla, se ve dónde se fue el tiempo.
- **Si el navegador no tiene Long Animation Frames**, el test falla con ese motivo; no mide otra cosa en silencio.
- **Dos tests de regresión** en el proyecto `timing`, que la provocan a propósito con `addInitScript`:
  - un clic que bloquea el hilo 250 ms;
  - un clic que agrega 20.000 nodos. No lee `offsetHeight`: el estilo y el layout los hace el cuadro siguiente, así que solo los ve la medida con Long Animation Frames (*ajuste de Claude al planear*).

  En los dos, la medida tiene que pasar de 200 ms.

## Restricciones
- No cambia la app: solo el test, su helper y su prueba en Node.
- El hook y la CI siguen corriendo el mismo chequeo.
- Sin paquetes.

## Antiobjetivos
- Un test que pase ante un handler lento o un layout pesado.
- Un test que falle porque otro navegador pinta al lado.

## Cómo se verifica
- **Node** (`test/inp.test.ts`):
  - la medida con y sin Long Animation Frame;
  - una interacción con varios eventos;
  - los eventos sin interacción se ignoran.
- **e2e:** el test del lote pasa, y los dos de regresión miden más de 200 ms.
- **Con carga externa:**
  - corriendo el test aislado con otro Chromium pintando al lado, pasa 5 de 5, y los dos de regresión siguen pasando de 200 ms;
  - el script que pinta queda versionado en `test/e2e/timing/painter.ts`, con cómo usarlo.

## Lo que queda a quien construya
- Los nombres del helper y de los campos que se guardan de cada Long Animation Frame.

## Ajustes tras la revisión final (decisiones de Claude, 2026-12-04)
- **El registro muestra dos líneas:** la interacción con más hilo principal, con su desglose, y la peor por INP completo, que puede ser otra. Así una regresión de pintado (raster o composición) se ve aunque no falle el test.
- **Límites conocidos de la medida.** Se aceptan por ahora; la prueba manual en el celular cubre el INP real.
  - Un cuadro de menos de 50 ms no genera Long Animation Frame. Ahí la medida termina en `processingEnd` y se pierde el estilo y el layout de ese cuadro, hasta unos 50 ms. Una regresión de ese tamaño, sumada a una espera larga, podría pasar.
  - Si el clic no cambia nada visible y la página actualiza en una tarea posterior (un mensaje del worker o un `setTimeout`) antes de pintar, ese trabajo forma otro Long Animation Frame y no se cuenta en esa interacción. El test anterior, con la duración completa, sí lo contaba. Hoy los controles cambian en el mismo clic.
- **`readTimings` espera el cuadro antes de leer.** El navegador informa los eventos y los cuadros largos después de pintar, en una tarea aparte. Por eso espera dos cuadros pintados y una tarea más, y vacía con `takeRecords()` lo que los observers aún no entregaron. Antes, una lectura justo después del último clic lo perdía 2 de cada 3 veces (`test/e2e/timing/collect.spec.ts`).
- **El test de regresión de layout ya no depende de lo rápida que sea la máquina.** Son 50.000 nodos y se crean al cargar (con 20.000, el cuadro medía 223 a 260 ms sin carga, muy cerca del límite; con 50.000, 620 a 716 ms), y el clic solo cambia el tamaño de letra del contenedor, así que todo el costo queda en el cuadro. El test exige además que ningún handler pase de 50 ms. El cambio es un contador y no un toggle: un clic en la etiqueta dispara dos `click`, y un toggle doble no cambia nada.
- **`painter.ts`:** rechaza argumentos que no son enteros positivos, con la línea de uso (`test/painter.test.ts`, sin abrir Chromium). Termina con Ctrl+C o `kill`.
