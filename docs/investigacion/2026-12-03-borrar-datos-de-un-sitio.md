# Borrar a mano los datos de un sitio (2026-12-03)

## Pregunta
Cómo borra una persona, a mano, lo que Contour guarda en su navegador (OPFS, Cache Storage, el service worker y `localStorage`), de la forma más estándar, en los navegadores más comunes de computador, iPhone y Android. Lo pidió el usuario en el #51 para la sección de privacidad (#30, #75).

Fuentes: las ayudas oficiales de cada navegador, consultadas el 2026-12-03. Las de Mozilla se leyeron con Claude in Chrome, porque bloquean las descargas automáticas.

## Resultado corto
- Solo Firefox dice que borrar un sitio borra también lo guardado y no solo las cookies.
- Chrome, Edge y Safari en Mac borran "cookies y datos de sitios", sin nombrar OPFS, la caché ni el service worker. **Sin verificar** que lo borren todo.
- En iPhone, Apple solo documenta borrar los datos de todos los sitios.
- Samsung solo documenta borrar los datos de todos los sitios.
- Los nombres de los menús cambian entre versiones y entre el español de España y el de Latinoamérica.

## Por navegador

### Chrome en computador
- Más › Configuración › Privacidad y seguridad › Cookies de terceros › Ver todos los datos y permisos de sitios › buscar el sitio › Eliminar.
- EN: More › Settings › Privacy and security › Third-party cookies › See all site data and permissions.
- Fuente: https://support.google.com/chrome/answer/95647?hl=es&co=GENIE.Platform%3DDesktop (sin fecha). La página de datos del sitio en el equipo (answer/14114868) tampoco lista los tipos de almacenamiento.

### Chrome en Android
- En el sitio: Más › Controles del sitio › Cookies › Eliminar.
- Fuente: https://support.google.com/chrome/answer/95647?hl=es&co=GENIE.Platform%3DAndroid (sin fecha). **Los nombres en español salieron de un resumen, no de una cita textual:** hay que comprobarlos en un equipo.

### Edge
- Configuración y más › Configuración › Privacidad, búsqueda y servicios › Cookies › Ver todas las cookies y datos del sitio › buscar › Eliminar.
- Fuente: https://support.microsoft.com/es-es/microsoft-edge/delete-cookies-in-microsoft-edge-63947406-40ac-c3b8-57b9-2a946a29ae09 (sin fecha). Un resultado de búsqueda mostró otra ruta ("Cookies y permisos del sitio"): los nombres pueden no coincidir con la versión actual.

### Firefox en computador
- El sitio abierto: escudo junto a la dirección › Limpiar cookies y datos del sitio. Borra "cookies, site data, and temporary cached files and pages".
- Cualquier sitio: Ajustes › Privacidad y seguridad › Datos de navegación › Administrar cookies y datos del sitio.
- Fuentes: https://support.mozilla.org/es/kb/clear-cookies-and-site-data-firefox (traducción automática sin revisar; la página en inglés es de mediados de noviembre de 2026) y https://support.mozilla.org/en-US/kb/storage, que confirma que ese diálogo cubre lo que los sitios guardan.

### Safari en Mac
- Safari › Ajustes › Privacidad › Gestionar datos de sitios web › elegir el sitio › Eliminar.
- Fuente: https://support.apple.com/es-es/guide/safari/sfri11471/mac (el selector de versión llega a macOS 27).
- WebKit (https://webkit.org/blog/14403/updates-to-storage-policy/, 2023-08-10) dice que `localStorage`, Cache API, IndexedDB, el service worker y el sistema de archivos se guardan por origen. Apple no dice que este botón los borre todos. **Sin verificar.**

### Safari en iPhone
- Ajustes › Apps › Safari › Avanzado › Datos de sitios web › Eliminar todos los datos. Borra los de todos los sitios.
- Fuente: https://support.apple.com/es-es/105082 (2026-09-21). No hay una página de Apple que explique borrar un solo sitio.
- **La app en la pantalla de inicio guarda aparte de Safari** (https://webkit.org/tracking-prevention/). Borrar los datos de Safari probablemente no toca los de la app. Que se borren al quitar el ícono no está documentado (**sin verificar**).

### Samsung Internet
- Oficial, todo: Ajustes › Datos de navegación personales › Eliminar datos de navegación › Cookies y datos del sitio. Fuente: https://www.samsung.com/us/support/answer/ANS10010562 (sin fecha, solo en inglés).
- Un solo sitio (Ajustes › Sitios y descargas › Administrar datos de sitios web) aparece solo en una respuesta del foro de Samsung Members. **No es oficial.**

## Lo borra el navegador por su cuenta
- Sin `persist()` (ADR 0018), los datos son "best-effort": el navegador los puede borrar sin preguntar si le falta espacio. Borra el origen completo, empezando por el que se usó hace más tiempo. Fuente: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria (modificada el 2026-01-05).
- Safari, con la prevención de rastreo, borra lo que creó un script tras 7 días de uso del navegador sin visitar el sitio (misma fuente).

## Consecuencia para el texto
- No prometer que borrar un sitio en Chrome, Edge o Safari quita OPFS o el service worker: hablar de "cookies y datos del sitio".
- Enlazar a la ayuda oficial, que se mantiene al día (decisión del usuario, opción B).
- Falta comprobar en equipos reales los nombres en español de Chrome en Android y si borrar un sitio vacía OPFS y la caché.
