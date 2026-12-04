# Botón "Borrar" lo guardado (#76)

Estado: aprobada por el usuario, 2026-12-04.

## Qué y por qué
Lo que Contour guarda en el navegador se tiene que poder borrar desde la página (ADR 0007, 0018). Es la segunda parte del #30. La spec de la app ("Privacidad", "Borrar lo guardado") lo describía en la misma página que la app; desde el #80 la privacidad tiene su propia página, que no carga el motor. Esta spec ajusta eso. Incluye el arreglo de `browserDeps()` fuera del `try` en `src/ui/offline/register.ts` (menor del #53).

## Decisiones del usuario (2026-12-04)
- **Otras pestañas:** una pestaña con un lote en curso toma un bloqueo del navegador (Web Locks). Mientras exista, "Borrar" queda desactivado. Al borrar, las otras pestañas se enteran y dejan de guardar.
- **La respuesta a "Guardar" se borra también:** la próxima visita vuelve a preguntar. Sin eso, Contour volvería a bajar y guardar la calidad sin preguntar.

## Opciones (otras pestañas)
- **A. Web Locks y aviso por `localStorage`** (elegida). Estándar, Baseline desde marzo de 2022 (MDN, consultado el 2026-12-04: https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API). El bloqueo vale para todas las pestañas del mismo origen.
- **B. Solo el aviso por `localStorage`.** Descartada: puede cortar un lote ajeno.
- **C. Ignorar otras pestañas.** Descartada: otra pestaña podría volver a guardar justo después.

## Comportamiento

### Dónde y qué muestra
- En `/privacidad/` y `/en/privacy/`, al comienzo de "Cómo borrar lo guardado", antes de las rutas de cada navegador.
- Con algo guardado: "Guardado en este navegador: 77 MB." y el botón "Borrar".
  - El tamaño sale de `navigator.storage.estimate()` (`usage`), redondeado a MB. Es aproximado (MDN: https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/estimate, 2026-12-04). Con menos de 1 MB: "menos de 1 MB".
  - "Algo guardado" es: la carpeta `modelo/` en OPFS, un caché `contour-offline-*`, un service worker registrado o la respuesta a "Guardar".
- Sin nada guardado: "No hay nada guardado en este navegador." y sin botón.
- La intro de las rutas pasa a decir "También puedes borrarlo a mano…" / "You can also delete it yourself…".
- Sin JS: solo las rutas a mano. La línea del botón ocupa su lugar desde el prerender, para no mover la página al aparecer (CLS).

### Confirmar
- Un `<dialog>` modal dentro de la página, como el aviso de salida (#80). No `confirm()`.
- Título: "¿Borrar lo guardado?" / "Delete what's stored?"
- Cuerpo: "Se borrarán la calidad descargada y la copia para usar sin conexión. La próxima vez se descargará de nuevo y Contour volverá a preguntar si quieres guardarla. Tu navegador puede conservar una copia en su caché; para quitarla, bórrala a mano abajo." / "The downloaded quality and the offline copy will be deleted. Next time it will download again, and Contour will ask again whether to save it. Your browser may keep a copy in its cache; to remove it, delete it yourself below."
- Botones: "Borrar" y "Cancelar" / "Delete" and "Cancel". El foco parte en "Cancelar".

### Qué borra
1. La carpeta `modelo/` de OPFS.
2. Los registros del service worker y los cachés `contour-offline-*` (`forgetOffline`).
3. La respuesta a "Guardar" (`contour:save-model`).

Se mantienen el tema, el idioma y si ya se ofreció instalar: son preferencias, no datos de la app.

Al terminar: "Listo. Se borró lo guardado." / "Done. What was stored is deleted." en una región viva, y la línea pasa a "No hay nada guardado en este navegador.".

Si algo falla (que no sea "no existía"): "No se pudo borrar todo. Prueba de nuevo o bórralo a mano, abajo." / "Couldn't delete everything. Try again, or delete it yourself below."

### Otras pestañas
- **El bloqueo:** una pestaña del inicio toma el bloqueo `contour-batch` en modo compartido mientras tiene fotos en cola o procesándose, y lo suelta cuando el lote termina o se vacía.
- **Al borrar:** la página de privacidad pide `contour-batch` exclusivo con `ifAvailable`, y borra dentro del bloqueo. Así ninguna pestaña empieza un lote a mitad del borrado: espera unos milisegundos.
- **Desactivado:** si el bloqueo está tomado, "Borrar" queda desactivado con "Espera a que termine el lote en tu otra pestaña." / "Wait for the batch in your other tab to finish.". Se revisa al cargar, al volver a la pestaña y cada 2 s mientras esté tomado. Al tocar, manda lo que diga `ifAvailable`.
- **Al enterarse** (evento `storage` de `contour:save-model` borrado), una pestaña del inicio:
  - deja de guardar en OPFS;
  - libera las sesiones del worker y deja las calidades en `absent`;
  - olvida la copia sin conexión (ya lo hace hoy);
  - vuelve a mostrar la pregunta de "Guardar" con la próxima calidad que baje.
- Sin Web Locks (navegador antiguo): se borra sin revisar otras pestañas.

### `browserDeps()` (menor del #53)
`syncOffline` y `forgetOffline` no lanzan nunca: si leer `navigator.serviceWorker` o `caches` lanza (por ejemplo en algunos modos privados), se trata como "sin service worker".

## Restricciones
- La página de privacidad sigue sin cargar el motor ni el modelo. Borrar OPFS no necesita el worker: se hace desde la página.
- La carpeta `modelo/` es un detalle de `segmentation/`: la página la borra por su API pública, no por el nombre.
- Nada sale del equipo; la CSP no cambia. Sin paquetes nuevos.
- JS y CSS iniciales del inicio ≤ 100 KB (ADR 0011).

## Antiobjetivos
- Borrar mientras otra pestaña procesa un lote.
- Que Contour vuelva a guardar sin preguntar después de "Borrar".
- Borrar el tema o el idioma.
- Mover la página cuando aparece la línea del botón.

## Cómo se verifica
- **Node:** el tamaño en MB ("menos de 1 MB", redondeo); `forgetOffline` y `syncOffline` sin lanzar cuando `browserDeps` falla; qué cuenta como "algo guardado".
- **e2e (Playwright, escritorio y celular):**
  - con OPFS, caché, service worker y respuesta: la línea con MB; confirmar borra todo y dice "Listo"; el tema y el idioma siguen;
  - "Cancelar" y Esc no borran nada; el foco parte en "Cancelar";
  - sin nada guardado: la línea sin botón;
  - con un lote en otra pestaña: el botón desactivado con su aviso; al terminar el lote, se activa;
  - otra pestaña del inicio, después de borrar: olvida la copia sin conexión y vuelve a preguntar;
  - sin JS: las rutas a mano y sin salto al hidratar;
  - axe sin violaciones con la línea y con la confirmación.
- **Capturas** en escritorio y celular.

## Ajustes al construir y tras la revisión final (2026-12-04)
- **Al terminar:** la línea dice "Listo. Se borró lo guardado." y es la región viva. Al volver a la pestaña o recargar, pasa a "No hay nada guardado en este navegador.".
- **Con un lote en otra pestaña:** el aviso reemplaza el texto del tamaño en la misma línea, para no mover la página.
- **La línea se relee** al cargar, al volver a la pestaña y cada 2 s mientras el bloqueo está tomado. Así refleja lo que se guardó en otra pestaña.
- **En pausa** (sin conexión, sin memoria) el lote suelta el bloqueo: no escribe nada. Lo pide de nuevo al reanudar.
- **Si el navegador niega la Locks API** (por ejemplo, con los datos del sitio bloqueados), el lote sigue sin bloqueo y "Borrar" borra sin revisar otras pestañas, como sin Web Locks.
- **Si falla una parte del borrado,** las otras se borran igual y se muestra el error.
- **Al volver del bfcache,** el inicio relee la respuesta a "Guardar": el evento `storage` puede no haber llegado.

- **Caché HTTP (decisión del usuario):** si se eligió "Guardar", la calidad también puede quedar en el caché HTTP del navegador (`/modelo/*` es `immutable`, ADR 0023), y la página no puede borrarla. La confirmación lo dice y remite al borrado a mano. Por eso el final dice "Se borró lo guardado" y no "No queda nada guardado".

## Lo que queda a quien construya
- La forma exacta de la API pública de `segmentation/` para borrar OPFS sin cargar el motor.
- Si "Borrar" va con estilo de peligro o secundario (se revisa en la auditoría visual, #23).
