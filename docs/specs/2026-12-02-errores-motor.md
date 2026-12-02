# Errores reales del motor (issue 52, parte a)

## Qué y por qué
Hoy todo error del motor dice "Algo salió mal.". El motor ya devuelve el tipo (`offline`, `download-failed`, `integrity-failed`, `out-of-memory`), pero la interfaz lo convierte en `unexpected` (`batch.svelte.ts`). Además:
- un lote sin conexión termina con todas las fotos en error, porque cada foto vuelve a intentar la descarga;
- si el `import()` del motor falla una vez, la promesa fallida queda guardada y todas las fotos siguientes fallan hasta recargar;
- cuando OPFS se llena, el error se traga en silencio.

Esta parte cubre las filas de la tabla "Errores" de la spec de la app que tocan el motor. Siguen vigentes esa spec, la ADR 0005 (errores con tipo) y la ADR 0023 (guardar solo si la persona lo pide).

## Decisiones del usuario (2026-12-02)
- El #52 se parte en tres PR apilados: 52a (esta spec), 52b progreso y 52c tope de Rápido para fotos alargadas.
- **Si falla la calidad, la cola se pausa.** Vale para `offline`, `download-failed` e `integrity-failed`:
  - la foto en curso queda `failed` con su mensaje;
  - las demás esperan;
  - "Reintentar" reanuda todo;
  - sin conexión, la cola se reanuda sola al volver internet.
- **`out-of-memory` al procesar falla solo esa foto.** La cola sigue.
- "Copiar diagnóstico" de `integrity-failed` queda para el #30.
- (2026-12-02, revisión final) **`out-of-memory` al cargar la calidad pausa la cola**, como los errores de descarga: es de la calidad, no de la foto.
- (2026-12-02, revisión final) **La foto fallida por un error de la calidad sigue al chip**, salvo si se rehízo con su propia calidad. Conserva su mensaje, y su Reintentar usa la calidad nueva.

## Enfoques considerados
- **Pausar la cola (elegido):** un problema de la calidad es de todas las fotos que esperan, así que se muestra una vez.
- **Cada foto falla por su cuenta (como hoy):** es más simple, pero un lote de 20 fotos sin internet termina con 20 errores y 20 botones.

## Comportamiento

### Errores y acciones
Mensajes de la spec de la app. La fila del lote muestra uno corto; la vista grande, el completo.

| Tipo | Corto (es / en) | Completo | Acciones |
|---|---|---|---|
| `offline` | "Sin conexión" / "Offline" | El de la spec | Reintentar (y solo al volver la conexión) · Quitar |
| `download-failed` | "Se cortó la descarga" / "Download stopped" | El de la spec | Reintentar · Quitar |
| `integrity-failed` | "Descarga dañada" / "Download damaged" | El de la spec | Reintentar · Quitar |
| `out-of-memory` | "Sin memoria" / "Out of memory" | El de la spec | Rehacer con Rápido · Reintentar · Quitar |

- **`out-of-memory` con Rápido:** el mensaje de la spec sugiere Rápido. Si la foto ya era Rápido, no se ofrece "Rehacer con Rápido" y el mensaje cambia a "Tu equipo se quedó sin memoria. Cierra otras pestañas y vuelve a intentarlo." / "Your device ran out of memory. Close other tabs and try again."
- **"Rehacer con Rápido"** usa `redo(id, 'fast')`, igual que "Rehacer con…" (#46): la foto conserva esa calidad.
- **`unexpected`** sigue como hoy: "Algo salió mal." con Reintentar, al final de la cola.

### La cola en pausa
- Un error de la calidad (`offline`, `download-failed`, `integrity-failed`, o `out-of-memory` al cargarla) pausa la cola. Las fotos en cola no empiezan, y su fila dice por qué: "En pausa · Sin conexión" / "Paused · Offline".
- (Revisión final) La pausa es por calidad: las fotos en cola con otra calidad (rehechas con la suya) siguen. Cada calidad en pausa tiene su foto fallida con su Reintentar.
- **Reintentar** en la foto fallida: la foto vuelve a la cola en su lugar (primera) y la cola se reanuda. Con `download-failed`, el motor solo baja los trozos que faltan.
- **Sin conexión:** al llegar el evento `online`, pasa lo mismo que con Reintentar, en cada calidad en pausa sin conexión. App escucha el evento en `window` y avisa al lote.
- **Quitar la foto fallida** también reanuda la cola: la siguiente vuelve a intentar. Si falla igual, queda ella como la foto fallida, con su Reintentar. Así nunca quedan fotos en pausa sin un botón para seguir.
- **Cambiar la calidad con el chip** también reanuda la cola: la otra calidad puede funcionar. La foto fallida por un error de la calidad toma la calidad nueva, salvo si se rehízo con la suya; conserva su error, y su Reintentar usa la calidad nueva.
- Las fotos que llegan con la cola en pausa entran en pausa.

### Cargar el motor
- Si `import()` del motor falla, o el motor no se puede crear, no se guarda el fallo: la próxima foto lo vuelve a intentar.
- Si falla sin conexión (`navigator.onLine` falso), es `offline` y pausa la cola. Si no, es `unexpected`.

### Sin espacio para guardar (`storage-full`)
- Solo si la persona eligió "Guardar" y escribir en OPFS lanza `QuotaExceededError`. Otros errores de OPFS se siguen ignorando: la calidad funciona desde la memoria.
- No es un error: la foto sigue. Aparece una nota donde estaba la pregunta "¿Guardar la calidad?", con el texto de la spec y un botón "Entendido" / "Got it". Sale una vez por visita.
- (Revisión final) El texto se anuncia en una región viva fija de la página, no en la nota recién insertada. Si la nota aparece justo al tocar "Guardar", el foco pasa a "Entendido".
- (Revisión final) El archivo a medio crear se borra, y en esa visita no se intenta guardar nada más: si no, la próxima visita vería la calidad como guardada sin estarlo. El aviso sale una sola vez.
- El worker avisa con un mensaje nuevo, `storage-full`. `loadSegmenter()` recibe un `onStorageFull` que la interfaz usa para mostrar la nota.

## FakeSegmenter
Simula cada fila para los tests de Playwright:
- `offline`: la descarga falla si `navigator.onLine` es falso (Playwright usa `context.setOffline`). Sin opción nueva.
- `?fake=download-failed`, `?fake=integrity-failed`: falla la primera descarga y la siguiente funciona, para probar Reintentar.
- `?fake=oom`: `segment` devuelve `out-of-memory` salvo con Rápido.
- `?fake=storage-full`: con "Guardar", avisa `storage-full`, una vez. Si "Guardar" ya estaba respondido al cargar, avisa al terminar la descarga.

## Cómo se verifica
- Vitest browser (`batch.browser.test.ts`):
  - un error de la calidad pausa la cola y las demás quedan en cola;
  - Reintentar, `online`, quitar la foto fallida y cambiar la calidad la reanudan;
  - `out-of-memory` no pausa;
  - "Rehacer con Rápido";
  - un `loadSegmenter()` que falla se vuelve a intentar con la foto siguiente.
- Vitest Node: el mensaje de cada tipo, con la variante de Rápido.
- Vitest del motor: `QuotaExceededError` al guardar avisa `storage-full`, y otro error no.
- Playwright con el fake: una prueba por fila de la tabla, con axe en la vista del error.
- Capturas del error en escritorio y celular.

## Lo que queda para quien construya
Los nombres internos, y si "En pausa" se guarda como estado de la cola o se calcula.
