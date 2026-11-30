---
estado: aceptada
fecha: 2026-11-30
---
# 0023. El modelo se guarda solo si la persona lo pide

Reemplaza en parte a la ADR 0016 (guardar los trozos en OPFS) y a la ADR 0018 (guardarlos sin `persist()` y sin preguntar). Sigue vigente de ellas: los trozos con SHA-256, verificar al leer y no llamar nunca a `persist()`.

## Contexto
Desde el #50, la app guarda el modelo en OPFS sin preguntar, y el navegador además guarda una copia en su caché HTTP, porque `/modelo/*` se sirve con `immutable` por un año. Son 24 MB con Rápido y 73 MB más con Normal o Máximo detalle.

El usuario lo probó en un iPhone real (2026-11-30) y decidió que la app no guarde nada en el equipo sin que la persona lo pida. Así es más simple: lo que no se pidió no queda guardado.

**Lo que se guarda se puede borrar sin que la persona lo haga.** Sin `persist()`, el navegador borra los datos de un sitio si le falta espacio. Safari, con la prevención de rastreo, borra lo que guardó un sitio después de 7 días de uso del navegador sin visitarlo; la ADR 0018 lo anota como probable para OPFS.

## Opciones
- **Guardar sin preguntar** (ADR 0018).
  - Pro: quien vuelve no baja nada.
  - Contra: guarda hasta ~97 MB sin que la persona lo sepa.
- **No guardar nunca.**
  - Contra: 73 MB en cada visita, también para quien la usa seguido; y sin modelo guardado no hay uso sin conexión (#53).
- **Preguntar una vez, mientras se procesa la primera foto.**
  - Pro: la persona decide, y la pregunta no frena el trabajo.
  - Contra: una decisión más; mientras no responde, los trozos se guardan en memoria.

## Decisión
Preguntar una vez (decidido por el usuario el 2026-11-30):
- **Por defecto no se guarda nada.**
  - Los trozos se piden con `cache: 'no-store'`, para que el navegador tampoco guarde una copia en su caché HTTP.
  - Durante la visita viven en la memoria del worker, así que cambiar de calidad o procesar otra foto no vuelve a bajar nada.
- **La pregunta aparece apenas empieza la primera descarga,** y el fondo se quita igual mientras la persona no responde. El texto:

  > **¿Guardar la calidad Normal para tus próximas visitas?**
  > Si la guardas, normalmente no tendrás que descargarla de nuevo (73 MB) cuando vuelvas a abrir Contour, aunque cierres la pestaña o el navegador. El navegador puede borrarla por su cuenta, por ejemplo si le falta espacio. Si no la guardas, se descarga cada vez que abras la página. Mientras decides, seguimos quitando el fondo.
  > [Guardar] [No guardar]

  Lo de usar la app sin conexión se suma con el service worker (#53). "También puedes borrarla en Privacidad." se suma con la sección de privacidad (#30).
- **Con "Guardar":** los trozos que están en memoria se escriben en OPFS, y las calidades que se bajen después también se guardan.
- **Con "No guardar":** no se escribe nada y los trozos se descartan al cerrar la pestaña.
- **La respuesta se recuerda** en `localStorage`, como el tema y el idioma, así que la pregunta aparece una sola vez. Se puede cambiar en la sección de privacidad (#30).
- **El caché HTTP `immutable` de `/modelo/*` se mantiene:** solo se usa cuando la persona eligió guardar.

## Consecuencias
- **Quien no guarda baja el modelo en cada visita:** ~61 s para Normal a 10 Mbps, y unos 6 minutos en 4G lenta (ADR 0016).
- **Sin conexión (#53)** funciona solo para quien eligió guardar.
- **Memoria:** los trozos comprimidos de la visita, hasta ~97 MB, viven en el worker además de la sesión de ORT.
- **Lo que dejó el #50 en el caché HTTP** (los trozos con `immutable`) no se puede borrar desde la página: haría falta la cabecera `Clear-Site-Data`. Como sin "Guardar" todo se pide con `no-store`, esas copias no se leen, y el navegador las saca con el tiempo. Lo que dejó en OPFS sí se borra al iniciar.
- **La sección de privacidad (#30)** explica qué se guarda, que el navegador puede borrarlo y cómo borrarlo a mano en los navegadores comunes de computador, iPhone y Android.

## Cómo se verifica
- **Playwright:**
  - la primera descarga muestra la pregunta;
  - sin respuesta, la foto termina igual;
  - con "No guardar", OPFS queda vacío y una visita nueva no pregunta de nuevo;
  - con "Guardar", OPFS tiene los trozos y una visita nueva no baja nada.
- **Los trozos se piden con `no-store`** mientras la persona no haya elegido guardar.

## Fuentes (2026-11-30)
- https://developer.mozilla.org/en-US/docs/Web/API/Request/cache
- https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
