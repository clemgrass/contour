# Cambiar la calidad con fotos cargadas y "Rehacer con…" (issue 46)

## Qué y por qué
Hoy la calidad se elige solo en la pantalla vacía. Para probar otra hay que quitar todas las fotos y empezar de nuevo. Con este issue la persona cambia la calidad sin vaciar el lote, y rehace una foto lista con otra calidad. Los casos típicos son dos: una foto salió mal con Rápido, o Normal no encontró el sujeto (ADR 0024).

Es la parte de "Calidad" de `docs/specs/2026-11-29-app.md` que quedó fuera del #28.

**Listo cuando:** Playwright cubre el chip, la cola con calidades distintas y "Rehacer con…", en escritorio y en celular.

**Fuera de alcance:**
- "Rehacer con Rápido" para `out-of-memory` y los demás errores reales del motor: #52.
- El tiempo medido en este equipo ("≈ 6 s aquí"): #52.

**Antiobjetivos:**
- Que tocar una opción con las flechas del teclado reinicie la foto en curso a cada paso.
- Dos sesiones grandes del motor en memoria a la vez.
- Que una foto se pierda o quede trabada al cambiar la calidad a mitad de la descarga.

## Decisiones del usuario
- (2026-11-30) El #28 se parte en tres; este es el tercero.
- (2026-12-02) **El chip en el celular** va arriba de la foto o de la lista, en la misma posición en las dos pantallas. En escritorio va en la barra superior.
- (2026-12-02) **"Rehacer con…"** es un botón junto a "Descargar PNG". Abre el mismo diálogo, solo para esa foto, con su calidad actual marcada.
- (2026-12-02, revisión final) **Una foto rehecha con su propia calidad la conserva:** el chip no la cambia, aunque siga en cola o en curso.
- Siguen vigentes la spec de la app ("Calidad", "Estado de cada foto") y la ADR 0024.

## Opciones consideradas
- **Chip en el celular:**
  - Arriba del contenido (elegida). Cabe a 320 px.
  - En la barra con solo el nombre ("Normal"). Descartada: con "Máximo detalle" la barra pasa de 320 px.
- **"Rehacer con…":**
  - Un botón que abre el diálogo (elegida). Muestra el tiempo y la descarga de cada opción antes de elegir.
  - Dos botones directos, uno por calidad. Descartada: carga la fila de acciones del celular y no muestra los tiempos.

## Diseño

### El chip
- Dice "Calidad: Normal" ("Quality: Normal") con la calidad global, y aparece solo con fotos cargadas. En la pantalla vacía sigue la lista de siempre.
- **Desde 768 px** va en la barra superior, antes del chip de idioma.
- **Bajo 768 px** va arriba a la derecha del contenido:
  - en la vista de una foto, en la misma fila que "‹ Lote", o sola si no hay lote;
  - en la lista del lote, en la fila del título "Lote".
- Es un `<button>` con `aria-haspopup="dialog"`.

### El diálogo
- Es un `<dialog>` modal (`showModal()`): atrapa el foco, Esc cierra y el foco vuelve al botón que lo abrió.
  - **Celular:** una hoja inferior, pegada abajo y de todo el ancho.
  - **Escritorio:** un panel de unos 360 px bajo el chip.
- Adentro va la lista de calidades de la pantalla vacía (`QualityList`), siempre en forma de lista vertical, también en escritorio.
- **La elección se aplica con un botón,** no al marcar el radio: así moverse con las flechas no reinicia nada.
  - Modo calidad global: título "Calidad", botones "Usar esta calidad" y "Cancelar".
  - Modo de una foto: título "Rehacer “foto.jpg” con…", botones "Rehacer" y "Cancelar". La calidad actual de la foto viene marcada, y con ella marcada "Rehacer" está desactivado: daría el mismo resultado.
- *Decisión de Claude:* la entrada de la hoja inferior es un `translate` corto, que se apaga con `prefers-reduced-motion`. La pregunta de guardar la calidad (#51) no tiene animación porque su texto quedaba bajo el contraste mínimo durante el fundido. Aquí solo se mueve, sin cambiar la opacidad.

### Cambiar la calidad global
- Cambia la calidad para las fotos que se agreguen después y para las que siguen en `queued`.
- **La foto en curso** (`waiting-model` o `processing`), si usaba otra calidad, se cancela y vuelve a `queued` en su mismo lugar, con la calidad nueva. Es la primera de la cola, así que empieza de nuevo enseguida.
  - Si se estaba bajando otra calidad, la descarga se corta. Lo que ya llegó queda en memoria durante la visita (ADR 0023), así que volver a esa calidad sigue desde ahí.
- Las fotos `done` y `failed` no cambian.
- Las fotos rehechas con "Rehacer con…" tampoco: conservan la calidad que la persona eligió para ellas (decisión del usuario).
- Elegir la misma calidad no hace nada.

### Rehacer una foto
- **Dónde:**
  - En una foto lista, el botón "Rehacer con…" va junto a "Descargar PNG".
  - En una foto con `no-subject`, "Rehacer con otra calidad" va junto a "Quitar" (ADR 0024).
- **Qué hace:**
  - Cambia solo la calidad de esa foto, que pasa a `queued` al final de la cola.
  - La calidad global no cambia.
  - Se conserva el fondo del lote, que es uno solo.
- *Decisión de Claude:* el resultado anterior, la máscara y la vista previa se liberan al rehacer, por memoria (celular de 4 GB). Mientras espera, la foto se ve como cualquier foto en cola. Si la nueva calidad falla, queda el error y su acción.
- Transiciones nuevas en `photo-state.ts`: `done → queued` (ya existe con `redo`) y `failed → queued` con `redo`.
- "Reintentar" un error `unexpected` sigue usando la calidad que tenía la foto.

### Motor
Sin cambios. El worker tiene una sesión a la vez y libera la anterior al cambiar de calidad. La línea de la spec de la app que dice "Rápido no cuenta, porque queda cargado como respaldo" quedó vieja con la ADR 0024: se corrige ahí.

### Textos
| Clave | es | en |
|---|---|---|
| Chip | Calidad: {quality} | Quality: {quality} |
| Aplicar | Usar esta calidad | Use this quality |
| Título al rehacer | Rehacer “{name}” con… | Redo “{name}” with… |
| Botón al rehacer | Rehacer | Redo |
| En la foto lista | Rehacer con… | Redo with… |
| Con `no-subject` | Rehacer con otra calidad | Redo with another quality |
| Cancelar | Cancelar (existe) | Cancel (existe) |

## Cómo se verifica
- **Vitest:** las transiciones nuevas de `photo-state.ts`, y en el lote:
  - cambiar la calidad reescribe la cola y no toca las listas ni las fallidas;
  - la foto en curso con otra calidad se cancela y vuelve primera, mientras que con la misma calidad sigue;
  - rehacer manda la foto al final con su calidad y libera el resultado;
  - rehacer con la misma calidad no hace nada.
- **Playwright** con `FakeSegmenter`, en escritorio y en celular, con axe:
  - el chip abre el diálogo, Esc lo cierra y el foco vuelve;
  - cambiar la calidad con una foto en curso y otra en cola;
  - "Rehacer con…" en una foto lista;
  - "Rehacer con otra calidad" con `?fake=empty-normal`: un modo nuevo del fake en que solo Normal devuelve una máscara vacía. Así se ve que rehacer con Rápido termina bien.
- **Motor real (`test/e2e/engine`):** cambiar de Rápido a Normal a mitad de la descarga termina con la foto lista.
- Capturas con Claude in Chrome del chip, el diálogo en las dos formas y "Rehacer con…".

## Lo que queda para quien construya
- Cómo se reparte el código entre un componente del chip y uno del diálogo.
- La altura máxima de la hoja inferior y el scroll si no cabe.
