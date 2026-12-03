# Progreso del motor (52b)

Parte 2 de 3 del #52. Rama `feat/progreso-motor`, apilada sobre `feat/errores-motor` (52a).

## Qué y por qué
La espera tiene que sentirse honesta y más corta. Con el motor real, cargar el motor y preparar la calidad tardan más que con el fake. Además, cada equipo tarda distinto en quitar el fondo.

Tres piezas:
1. **Tiempo de este equipo.** Hoy la barra de "Quitando el fondo" y la lista de calidades usan los segundos del notebook de referencia (1, 4 y 22 s, ADR 0015). Con el promedio de las últimas 5 fotos de este equipo, la barra avanza a su ritmo real y la lista dice "unos 6 s aquí" (spec de la app, "Calidad").
2. **Un estado propio al empezar.** La foto a la que le toca dice "En cola · 1" mientras se abre y se carga el motor. Con el motor real esa espera crece (pendiente del #27, en el #29).
3. **Preparar antes.** Si la calidad está guardada, se prepara al abrir el selector o al arrastrar algo, no con la primera foto. Así se esconde la espera (ADR 0016; spec de la app, "Cuándo empieza").

## Decisiones del usuario (2026-12-02)
- El promedio vale solo para esta visita. No se guarda en el navegador.
- El inicio es un estado nuevo de la foto (opción A), no un dato derivado.

## Enfoques considerados
Solo el estado del inicio tenía más de una forma razonable:
- **A. Estado nuevo `opening` (elegido):** queda en la tabla de estados y se prueba como las demás transiciones. Cuesta tocar los lugares que revisan estados.
- **B. Derivado de la foto en curso:** la foto sigue en `queued` y cada vista pregunta si es su turno. Toca menos, pero el estado queda escondido y cada vista repite la condición.

El promedio y la preparación tienen una sola forma sensata:
- El promedio vive en el lote, que es quien mide.
- La preparación anticipada se suma a la que pide la foto: el motor ya junta dos prepare de la misma calidad (`remote-segmenter`).

## Comportamiento

### Tiempo de este equipo
- Se mide solo "Quitando el fondo" (`segment`), no la descarga, la preparación ni la composición. Es lo mismo que miden los segundos de referencia.
- Por calidad: las últimas 5 fotos que terminaron bien. Una foto quitada, cancelada o fallida no cuenta.
- Mientras una calidad no tiene medidas, se usan los segundos de referencia.
- **La barra:** "Quitando el fondo" estima su avance con el promedio de la calidad. Sigue sin llegar al final antes de terminar.
- **La lista de calidades** (primera pantalla y diálogo del chip): cada calidad medida en esta visita muestra su promedio redondeado, con "aquí": "unos 6 s aquí" / "about 6 s here", "1 s aprox. aquí" / "about 1 s here". Sin medidas, el texto de hoy. *Decisión de Claude:* la spec de la app dice "la opción en uso"; mostrar todas las medidas evita que una calidad vuelva al tiempo de referencia al cambiar de calidad.

### Estado `opening`
- Transiciones nuevas:
  - `queued → opening` cuando le toca su turno;
  - `opening → waiting-model` o `opening → processing`;
  - `opening → queued` con `requeue` (cambiar la calidad);
  - `opening → failed`.
- Mientras está en `opening` se decodifica la foto y se carga el motor (el `import()` del primer uso).
- En la lista: "Abriendo la foto…" / "Opening photo…". En la vista grande: la pantalla de procesando, con la barra en 0 %. *Decisión de Claude* sobre el texto: "Preparando" ya es el paso de armar la calidad, y repetirlo confundiría.
- Cuenta como ocupada: la cola no empieza otra foto, y al salir de la página avisa como con las demás en curso.
- Quitarla o cancelarla funciona igual que en `processing`.

### Preparar antes
- **Cuándo:** al tocar "Agregar fotos" o la zona para soltar, que abren el selector de archivos, o cuando algo con archivos se arrastra sobre la página.
- **Qué hace:** carga el motor. Si la calidad elegida está en `stored`, empieza a prepararla. Si está en `absent`, no baja nada: quien solo abre el selector no baja 73 MB.
- **Cuando llega la foto:** su prepare se suma al que ya corre. La foto pasa directo al paso "Preparando", con su avance.
- **Si la persona cancela el selector:** la calidad queda preparada en memoria hasta que cambie la calidad o cierre la pestaña. Lo acepta ADR 0016.
- **Si falla:** no se muestra nada. La foto que llegue después vuelve a intentar y muestra el error que corresponda (52a).
- Repetir el gesto no prepara dos veces.

### FakeSegmenter
- `?fake=stored`: las calidades empiezan en `stored`, como si estuvieran guardadas. Sirve para probar la preparación anticipada.

## Fuera de alcance
- El tope del lado mayor para fotos alargadas con Rápido (52c).
- El respaldo de Rápido en segundo plano cuando Normal queda lista (ADR 0016, #51).
- Guardar el promedio entre visitas.

## Cómo se verifica
- **Vitest en Node:**
  - transiciones de `opening`, incluida `requeue`;
  - el promedio: 5 medidas, la sexta saca la más vieja, y sin medidas usa la referencia;
  - el texto "aquí" en los dos idiomas.
- **Vitest Browser** (lote con `controlledSegmenter`):
  - la foto en turno está en `opening` mientras se abre y se carga el motor;
  - cuenta como ocupada y bloquea la cola;
  - quitarla y cambiar la calidad funcionan desde `opening`;
  - una foto que falla o se quita no entra al promedio;
  - preparar antes llama a `prepare` solo si la calidad está en `stored`, una sola vez aunque se repita el gesto, y la foto que llega se suma.
- **Playwright** (`FakeSegmenter`):
  - la fila dice "Abriendo la foto…" con el modo lento;
  - después de una foto, el diálogo de calidad dice "… aquí";
  - con una calidad guardada, abrir el selector la deja preparada antes de elegir la foto.
- Capturas en escritorio y celular del estado nuevo y de la lista con "aquí".

## Queda a quien construya
Los nombres internos, el redondeo exacto y cómo se avisa al lote que se abrió el selector.
