# Compartir archivos con Web Share para "Guardar todo"

Informe del issue #10. Fecha: 2026-11-29. Decisión: en el celular, "Guardar todo" abre el menú de compartir del sistema; en escritorio, o donde no se pueda compartir, baja un ZIP.

## Respuesta corta
- Chrome (Android, Windows, Mac, ChromeOS) comparte hasta **10 archivos y 50 MiB en total** por llamada.
- Safari (iOS y Mac) comparte archivos sin límite en su código.
- Firefox, Chrome en Linux y WebView no comparten archivos: ahí va el ZIP.
- Cada `share()` necesita un toque propio y debe llamarse antes de 5 s desde ese toque. Los PNG tienen que estar listos antes.
- `canShare({ files })` dice si hay soporte, pero no revisa límites.
- COOP y COEP no afectan a compartir.

## Hallazgos
Código de Chromium en `refs/heads/main`, versión 160.0.8193.0. WebKit en `main`, con el último commit del archivo del 2026-11-17.

**Chrome en Android y escritorio**
- `kMaxSharedFileCount = 10` y `kMaxSharedFileBytes = 50 MiB` en total. Si se pasa, rechaza con `NotAllowedError` y escribe "Share too large" en la consola. [`navigator_share.cc`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/third_party/blink/renderer/modules/webshare/navigator_share.cc)
- En Android, `ShareServiceImpl.java` repite el límite de 10 archivos y aplica 50 MiB a cada archivo al copiarlo. Copia cada archivo a un directorio temporal y lo entrega por un URI `content://`.
- PNG está permitido. Se revisan la extensión (`.png`) y el MIME (`image/png`). [`FILE_TYPES.md`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/third_party/blink/renderer/modules/webshare/FILE_TYPES.md)
- En escritorio, el backend además exige que la pestaña esté visible (`chrome/browser/webshare/share_service_impl.cc`).
- Chrome en Linux y WebView no tienen Web Share: "enabled by default on Android (non-WebView), Win, ChromeOS, and Mac" (`runtime_enabled_features.json5`).
- No encontré un timeout.

**Otros navegadores**
- Edge comparte archivos desde la versión 93. [MDN BCD](https://github.com/mdn/browser-compat-data), `api/Navigator.json`.
- Safari comparte archivos desde la versión 14. En `Source/WebCore/page/Navigator.cpp` no hay límite de cantidad, tamaño ni tipo. [WebKit](https://github.com/WebKit/WebKit)
- Firefox no acepta `files`: `share` y `canShare` dan `TypeError` ("Passing files is currently not supported"). En escritorio, Web Share ni siquiera está activo. [`dom/base/Navigator.cpp`](https://github.com/mozilla-firefox/firefox)

**Activación del usuario**
- La spec exige activación transitoria y la consume. Sin ella, rechaza con `NotAllowedError`. [W3C Web Share](https://w3c.github.io/web-share/)
- La ventana dura 5 s en Chrome (`kActivationLifespan` en `user_activation_state.h`) y en WebKit (`defaultTransientActivationDuration` en `LocalDOMWindow.cpp`).
- Un `await` no consume la activación; la consume que pasen los 5 s. `new File([blob], …)` es síncrono. Codificar un PNG de 50 MP después del toque sí puede pasarse.

**Permisos y aislamiento**
- Ni Chromium ni WebKit revisan `crossOriginIsolated` al compartir.
- La política `web-share` permite `'self'` por defecto. `public/_headers` no la menciona, así que no hay que tocarlo.

**Varias descargas (respaldo)**
- Chrome permite la primera descarga y pregunta antes de la segunda si no hubo interacción en medio. Un clic reinicia el estado. (`download_request_limiter.h`)

## No verificado
- Si los PNG compartidos terminan en la galería de Android. Depende de la app que se elija como destino.
- Si iOS impone límites prácticos de memoria al compartir archivos grandes.
- Cómo se ve en Android el aviso de varias descargas, y qué hace Safari iOS con varias descargas.

## Qué implica para Contour
1. Codificar cada PNG apenas la foto queda lista, no al tocar "Guardar todo".
2. Armar grupos de hasta 10 archivos y menos de 50 MiB en total. Una foto de más de 50 MiB se descarga sola.
3. Cada grupo necesita su propio toque: "Guardar 1 de 3", "2 de 3"…
4. Usar `canShare` solo para saber si hay soporte. Si no existe o da `false`, usar el ZIP.
5. `AbortError` (la persona cerró el menú): no hacer nada. `NotAllowedError`: ofrecer el ZIP.
6. Nombres terminados en `.png` y `type: "image/png"`.
7. Probar archivos grandes en un iPhone real antes de confiar en Safari.
