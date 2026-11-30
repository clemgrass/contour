# Guardar todo (issue 45)

## Qué y por qué
Con un lote, bajar las fotos de a una es lento, y en el celular varias descargas seguidas se bloquean o quedan perdidas en "Descargas". "Guardar todo" guarda las fotos listas de una vez:
- en el celular, con el menú de compartir del sistema;
- en escritorio, o donde no se pueda compartir, con un ZIP.

Spec de la app, "Guardar todo". Investigación: `docs/investigacion/2026-11-29-compartir-archivos.md`.

**Listo cuando:**
- Vitest cubre los grupos, los nombres y el ZIP.
- Playwright cubre el ZIP y la secuencia de compartir.
- Compartir quedó probado en un celular real.

**Fuera de alcance:** la calidad con fotos cargadas (#46).

**Antiobjetivos:**
- Trabar la página al armar el ZIP (INP ≤ 200 ms).
- Copiar los PNG en memoria para armar el ZIP.
- Que `share()` llegue tarde y el navegador lo rechace por falta de activación: tiene que llamarse antes de 5 s desde el toque.
- Que la persona crea que guardó algo que no se guardó.

## Decisiones del usuario
- (2026-11-29, spec de la app) Compartir en el celular y ZIP en los demás casos, en grupos de 10 archivos y 50 MiB.
- (2026-11-30) El #28 se partió en lote, "Guardar todo" (este) y calidad (#46).
- (2026-11-30, después de probar en un iPhone real):
  - **El límite de 10 archivos y 50 MiB sigue en todos los navegadores** por ahora. Safari no lo necesita, pero no hay una forma estándar de saber el límite de cada uno. Se revisa con los tamaños reales del #29.
  - **"Guardar todo" guarda solo las fotos listas que no se guardaron.** Cuando están todas, el botón dice "Todo guardado" y queda desactivado. Si después quedan listas otras fotos, o cambia el fondo, vuelve a guardar solo lo que falta. Así no se duplican fotos en la galería. Reemplaza "guarda las que estén listas" de la spec de la app.
  - **El botón dice cuántas fotos guarda:** "Guardar 6 fotos · 1 de 3". Con el menú abierto dice "Guardando 6 fotos…" y queda desactivado.
  - **Cada fila guardada dice "Guardada"** en vez de "Lista".
  - **Las fotos del próximo guardado se ven seleccionadas** en la lista, también antes del primer toque.
- (2026-11-30, después de probar el #50 en un iPhone real) **Una sola foto también se guarda con el menú de compartir** donde se puede compartir (mismo criterio: `canShare` con un PNG y puntero táctil), para que la persona elija dónde guardarla. El botón dice "Guardar PNG". Cerrar el menú no hace nada; si compartir falla, aparece "No se pudo compartir." con "Descargar PNG". En el computador sigue "Descargar PNG".

## Diseño

### Dónde y cuándo
- El botón "Guardar todo" va en la lista del lote, arriba de "Agregar fotos":
  - en el celular, como botón principal;
  - en la columna de escritorio, como secundario (spec visual).
  Solo aparece con dos o más fotos. Con una, sigue "Descargar PNG".
- Se activa con al menos una foto lista, y guarda las que estén listas al tocarlo.

### Compartir o ZIP
- **Se comparte** si `navigator.canShare({ files: [PNG de prueba] })` da `true` y el puntero principal es táctil. Si no, se baja un ZIP.
- **Secuencia:** al primer toque, las fotos listas se reparten en pasos, en el orden de la lista. Cada paso necesita su propio toque. Con más de un paso, el botón dice "Guardar 1 de 3", "Guardar 2 de 3"…
  - **Compartir:** cada paso es un grupo de hasta 10 archivos y menos de 50 MiB. Una foto de 50 MiB o más va sola, como descarga.
  - **ZIP** (*decisión de Claude*): cada paso es un ZIP de menos de 4 GiB, que es el límite de un ZIP sin ZIP64. Casi siempre es uno solo. Partirlo reutiliza la misma secuencia y evita implementar ZIP64.
- **Al cerrar el menú** (`AbortError`), no pasa nada y ese paso sigue pendiente.
- **Si compartir falla** con otro error, aparece "No se pudo compartir." con el botón "Descargar ZIP", que baja todas las fotos de la secuencia en ZIP.
- **Un paso que termina** marca sus fotos como guardadas: el aviso al salir no las cuenta.
- **La secuencia se reinicia** si cambia el fondo (todas se recomponen), si se quita una foto de la secuencia o si termina. El siguiente toque arma una nueva con las listas de ese momento.

### ZIP
- **Escritor propio** (spec de la app: "unas 100 líneas" antes que una dependencia).
  - Método STORE, sin compresión, porque los PNG ya vienen comprimidos.
  - Nombres en UTF-8 (bit 11) y la fecha local.
  - Sin descriptor de datos: el CRC y los tamaños van en la cabecera local.
- **El ZIP es un `Blob` hecho de partes:** las cabeceras y los mismos `Blob` de los PNG. No se copia ningún PNG.
- **El CRC-32 de cada PNG se calcula en el worker de composición** al codificarlo, y viaja con el resultado. Armar el ZIP no lee los PNG en el hilo principal.
- **Nombres:**
  - el ZIP se llama `contour-AAAA-MM-DD.zip`, con la fecha local;
  - cada archivo, `<nombre>-sin-fondo.png` o `-no-background.png`;
  - si un nombre se repite dentro del ZIP o del grupo, se agrega ` (2)`, ` (3)`…

### Zonas
- `image/crc32.ts` y `image/zip.ts`: el CRC y el escritor. Son de salida de imágenes y se exportan por `image/index.ts`.
- `ui/save-plan.ts`: funciones puras para los pasos y los nombres.
- `ui/save.svelte.ts`: la secuencia, `share()` y la descarga.

## Lo que queda para quien construya
- Los nombres internos.
- Cómo se muestra el error de compartir dentro de la lista.

## Cómo se verifica
- **Vitest (Node):**
  - CRC-32 con vectores conocidos (`"123456789"` → `CBF43926`);
  - el ZIP leído con un lector mínimo en el test: nombres, tamaños, CRC y datos; nombres con tildes; un ZIP vacío no se arma;
  - los pasos:
    - 10 archivos por grupo;
    - el límite de 50 MiB;
    - una foto de 50 MiB o más va sola;
    - el orden se respeta;
    - el ZIP se parte con un límite que se puede inyectar;
  - los nombres repetidos llevan ` (2)`;
  - el nombre del ZIP con la fecha.
- **Browser Mode:** el worker devuelve el CRC-32 correcto del PNG que entrega.
- **Playwright:**
  - escritorio: "Guardar todo" baja un ZIP; el test lo lee y revisa los nombres, incluido uno repetido, y la firma PNG de cada archivo;
  - celular: Chromium headless no tiene Web Share, así que se instala un `navigator.share` falso con `addInitScript` (no hay un navegador real que probar ahí). Con 12 fotos, el botón dice "Guardar 1 de 2" y después "Guardar 2 de 2"; cerrar el menú deja el paso pendiente; un error muestra "Descargar ZIP";
  - después de guardar todo, el aviso al salir no aparece;
  - cambiar el fondo reinicia la secuencia;
  - axe sin violaciones.
- **Manual,** en un celular Android real: compartir un lote de 12 fotos en dos pasos. Lo hace el usuario.
- **INP:** el test del lote de 10 fotos suma un toque a "Guardar todo".
