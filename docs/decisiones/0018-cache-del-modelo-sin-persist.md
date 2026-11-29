---
estado: aceptada
fecha: 2026-11-29
---
# 0018. Caché del modelo sin `persist()`

Reemplaza una parte de la ADR 0016: la llamada a `navigator.storage.persist()`. El resto de la 0016 sigue vigente.

## Contexto
La ADR 0016 guarda los trozos del modelo en OPFS y, al iniciar, pide `navigator.storage.persist()`. Con eso el navegador no puede borrar el modelo por su cuenta: queda hasta que la persona lo borre.

El usuario no quiere que guardar el modelo sea invasivo (issue #10, 2026-11-29). Además:
- Firefox muestra un aviso pidiendo permiso cuando un sitio llama a `persist()`. Chrome y Safari lo deciden solos, sin aviso. ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [web.dev](https://web.dev/articles/persistent-storage))
- Sin `persist()`, el almacenamiento es "best-effort": el navegador lo borra entero, por origen, si le falta espacio (LRU). Chrome casi nunca lo hace ([web.dev](https://web.dev/articles/persistent-storage)).
- OPFS comparte la cuota y el desalojo del origen con IndexedDB y Cache Storage ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)).

## Opciones
- **Guardar sin `persist()`.**
  - Pro: sin avisos; el navegador administra el espacio; quien vuelve no descarga de nuevo.
  - Contra: el navegador puede borrarlo y la app lo baja otra vez.
- **Preguntar la primera vez** ("¿Guardar el modelo para la próxima vez?").
  - Pro: lo más explícito.
  - Contra: una decisión más que casi nadie entiende, justo después de una espera larga.
- **No guardarlo.**
  - Contra: 73 MB en cada visita; unos 6 minutos en 4G lenta.
- **Mantener `persist()`** (ADR 0016).
  - Contra: aviso de permiso en Firefox; el modelo queda fijo hasta que la persona lo borre.

## Decisión
- Los trozos del modelo se guardan en OPFS, sin llamar a `navigator.storage.persist()`.
- La página muestra lo guardado y deja borrarlo: "Guardado en este navegador: 73 MB · Borrar".
- El service worker que guarda la página y el motor para usar la app sin conexión sigue el mismo criterio: caché normal, sin `persist()`.
- Si el modelo falta o un trozo no pasa el SHA-256, la app lo vuelve a bajar (como ya dice la ADR 0016).

## Consecuencias
- En Safari, con la prevención de rastreo activa, los datos creados por script se borran si no hubo interacción con el sitio en 7 días de uso del navegador. Probablemente alcanza a OPFS: la fuente no lo nombra. Quien use la app de vez en cuando en un iPhone puede tener que bajar el modelo de nuevo.
- La sección de privacidad dice qué guarda el navegador y que se puede borrar.

## Cómo se verifica
- Un test busca `storage.persist` en `src/` y falla si aparece.
- Un test de Playwright borra OPFS y comprueba que la app vuelve a bajar el modelo.
- El botón "Borrar" deja OPFS y el caché del service worker vacíos (test de Playwright).

## Fuentes (2026-11-29)
- https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
- https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- https://web.dev/articles/persistent-storage
