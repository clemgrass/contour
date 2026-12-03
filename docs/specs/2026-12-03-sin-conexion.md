# Usar Contour sin conexión (#53)

Estado: propuesta, 2026-12-03.

## Qué y por qué
Quien guardó una calidad tiene que poder abrir Contour sin internet y quitar el fondo de una foto. Hoy el modelo ya queda en OPFS si la persona elige "Guardar" (ADR 0023), pero sin red la página no carga. Un service worker guarda la página y el motor para que carguen sin conexión. Lo piden la ADR 0016 ("Sin conexión") y la ADR 0018. Es la parte 5 del #29.

## Decisiones del usuario (2026-12-03)
- **Solo con "Guardar".** La página y el motor se guardan solo si la persona eligió "Guardar" una calidad. Sin eso no queda nada en el equipo, como pide la ADR 0023.
  - *Decisión de Claude:* no hace falta una ADR nueva. La ADR 0018 dice que el service worker "sigue el mismo criterio" que el modelo, y la ADR 0023 ya cambió ese criterio a "solo si la persona lo pide". Esta spec aplica las dos juntas.
- **Instalar como web app en el celular** va en otro issue, el #72, que depende de este.
- **Cómo se construye:** opción A (abajo).

## Opciones
- **A. Service worker propio, con la lista de archivos generada en el build** (elegida). El build escribe `sw.js` con la lista exacta de lo que hay que guardar. La app lo registra solo con "Guardar".
  - Pro: sin dependencias nuevas, unas 100 líneas, y se controla exactamente qué se guarda.
  - Contra: el ciclo de actualización lo escribimos y probamos nosotros.
- **B. `vite-plugin-pwa` (Workbox).**
  - Pro: lo estándar; resuelve la actualización y también el manifiesto del #72.
  - Contra: varios paquetes nuevos. Su registro automático choca con "solo con Guardar" y con Trusted Types, así que igual habría que registrarlo a mano. Es mucho para unos 12 archivos.
- **C. Guardar lo que la página va cargando**, sin lista.
  - Contra: lo cargado antes de "Guardar" queda fuera hasta la próxima visita; la primera vez sin conexión podría faltar el motor.

## Comportamiento

### Cuándo se registra y cuándo se borra
- **Se registra** cuando la respuesta guardada es "Guardar": al responder la pregunta, y en cada visita en que ya estaba respondida así. Se registra después de cargar la página, sin frenar nada.
- **Se borra** (se quita el registro y se borran sus cachés) cuando la respuesta es "No guardar" o no hay respuesta. Esto también cubre el caso en que otra pestaña cambia la respuesta (el evento `storage` que ya escucha `App.svelte`).
- **Una función para olvidar todo** (quitar el registro y borrar los cachés). La va a usar el botón "Borrar" de la sección de privacidad (#30). Este issue la deja lista y probada, sin botón.
- Si el navegador no deja registrar (ventana privada, almacenamiento bloqueado), la app funciona igual, en línea, y no muestra error.
- Solo en el build de producción y en el de pruebas. En `vite dev` no se registra.

### Qué guarda
- Las páginas por idioma (`/` y `/en/`), `/theme.js` (lo carga cada página y no está bajo `/assets/`), el JS y el CSS, las fuentes, los workers y el motor de ORT, con su wasm (~15 MB). Lo que la página necesita para cargar y quitar un fondo.
- **No guarda** `/modelo/*` (el modelo sale de OPFS), `version.json`, `robots.txt`, `sitemap.xml` ni las imágenes `og-*`.
- Guarda todo o nada: si falla un archivo, la instalación falla y queda lo que había antes.
- La mayor parte ya está en el caché HTTP del navegador, porque `/assets/*` es `immutable`. Guardar al elegir "Guardar" casi no usa la red.

### Cómo responde
- **Páginas (navegación):** primero la red; sin red, la copia guardada. Quien tiene internet ve la versión nueva.
- **`/theme.js`:** la copia guardada, como `/assets/`. *Cambio después de la revisión final (decisión de Claude):* va en el `<head>` y bloquea el pintado; si fuera primero a la red, con señal débil sumaría otros 3 s a los de la página. Un cambio de `theme.js` cambia el nombre del caché y llega con el service worker nuevo, al cerrar todas las pestañas.
- **Con señal débil** (decidido por el usuario, 2026-12-03): si la red no responde en 3 segundos, se usa la copia guardada. Así, con una barra de señal, Contour abre igual de rápido. El costo: si justo hubo un deploy, esa persona ve una vez la versión anterior, que funciona completa. Si no hay copia guardada de esa ruta, se espera a la red sin límite.
- La copia guardada de las páginas es la de la instalación; no se actualiza en cada visita. Así las páginas guardadas siempre calzan con los `/assets/` guardados. *Decisión de Claude.*
- **Archivos bajo `/assets/`:** la copia guardada, buscada en todos los cachés de Contour (no solo el del service worker activo). Sus nombres llevan el hash y nunca cambian. Si no está guardada, la red. *Decisión de Claude:* buscar en todos los cachés deja que una pestaña con la página nueva encuentre sus archivos aunque el service worker nuevo todavía no se active.
- **Todo lo demás** (incluido `/modelo/*`): pasa a la red sin tocarlo.
- La copia guardada conserva las cabeceras, también COOP y COEP: sin conexión la página sigue aislada (`crossOriginIsolated`) y el motor con hilos funciona.

### Actualizaciones
- Cada deploy que cambia un archivo guardado (su nombre o su contenido, también `_headers`) cambia el nombre del caché y, con él, `sw.js`. El navegador baja el service worker nuevo en la próxima visita en línea, y este guarda la versión nueva.
- El nuevo **no se activa mientras quede abierta alguna pestaña de Contour** (sin `skipWaiting`). Recargar no basta: se activa cuando se cierran todas, y ahí borra los cachés viejos. Así una pestaña vieja nunca pierde sus archivos a mitad de uso.
- *Decisión de Claude:* mientras tanto, quien tiene internet ve igual la versión nueva, porque las páginas van primero a la red. Lo único que se atrasa es la copia sin conexión, y en ese tiempo quedan guardadas dos versiones (unos 30 MB en vez de 15). En un celular, donde las pestañas casi no se cierran, eso puede durar días.
- **Nunca más de dos** (revisión final): al instalarse, el service worker nuevo borra los cachés de deploys que esperaban sin activarse. Solo deja el suyo y el del activo, que la pestaña abierta sigue usando.

### El texto de "Guardar"
La ADR 0023 dejó pendiente sumar lo de usar la app sin conexión. Se agrega una oración al final del primer párrafo:
- es: "También podrás usar Contour sin conexión."
- en: "You'll also be able to use Contour offline."

*Decisión de Claude:* el número de MB de la pregunta sigue siendo lo que se descarga. Lo guardado en total (modelo, página y motor) lo muestra la sección de privacidad (#30), como dice la spec de la app.

### Sin conexión y sin la calidad elegida
No cambia: si la persona guardó Rápido y sin conexión elige Normal, aparece el error `offline` de siempre (`docs/specs/2026-12-02-errores-motor.md`).

## Restricciones
- **CSP:** no se abre (ADR 0007, 0010). `worker-src` cae en `script-src 'self'`, que ya permite `/sw.js`.
- **Trusted Types:** `register()` es un punto de control. La política `contour-worker` (`src/image/worker-url.ts`) hoy solo acepta `/assets/`. Hay que permitirle también la ruta exacta `/sw.js`, del mismo origen. Una política no se puede crear dos veces con el mismo nombre: se usa la misma.
- **Cabeceras:** `/sw.js` recibe las de `/*` en `_headers`. No hace falta tocar `_headers`.
- **Rendimiento (ADR 0011):** nada entra al bundle inicial salvo el registro, que es chico. El service worker no cuenta en el presupuesto de JS inicial.
- **Zonas (ADR 0005):** sin zona nueva en `src/`. El service worker no importa `ui`.
- **Sin `persist()`** (ADR 0018).

## Antiobjetivos
- Registrar el service worker o guardar algo sin "Guardar".
- Mostrar una página vieja a quien tiene una conexión que responde (en menos de 3 segundos).
- Que la página guardada pierda el aislamiento y el motor no funcione sin conexión.
- Que un fallo del service worker impida cargar la página en línea.
- Guardar fotos o cualquier cosa fuera de la lista.

## Cómo se verifica
- **Tests en Node:** la lista que genera el build (están las páginas, los assets y el wasm; no están `/modelo/`, `version.json` ni `og-*`) y la regla de cómo responde cada ruta.
- **Playwright, build de pruebas (`FakeSegmenter`):**
  - sin "Guardar", no hay service worker ni cachés;
  - con "Guardar", queda registrado y el caché tiene toda la lista;
  - después, sin red (`context.setOffline`), la página carga en los dos idiomas, sigue aislada y quita el fondo de una foto;
  - con "No guardar" en otra pestaña, el registro y los cachés desaparecen;
  - la función de olvidar todo deja el registro y los cachés vacíos;
  - un `sw.js` nuevo no reemplaza al viejo mientras la pestaña vieja siga abierta (tampoco al recargarla), y cuando se cierran todas se activa y borra el caché viejo;
  - `/theme.js` carga sin conexión;
  - con la red retenida más de 3 segundos (una ruta de Playwright que no responde), la página carga desde la copia guardada; con la red respondiendo, carga la versión de la red.
- **Playwright, motor real (proyecto `engine`):** con "Guardar" y Rápido, se corta la red, se recarga y se quita el fondo de una foto. Es el "listo cuando" del #53.
- **Prueba manual:** en un celular real, modo avión, después de guardar: abrir Contour y quitar un fondo (Android Chrome y iPhone Safari).

## Lo que queda a quien construya
- Dónde vive el código del service worker y cómo se compila, dentro de las zonas actuales.
- Cómo el build arma la lista: el HTML lo escribe `scripts/prerender.ts` después del build de Vite.
- El nombre del caché y cómo se versiona (por ejemplo, con un hash de la lista).
- Cómo se simula un deploy nuevo en el test de actualización.
