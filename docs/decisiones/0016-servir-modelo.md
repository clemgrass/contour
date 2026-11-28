---
estado: propuesta
fecha: 2026-11-28
---
# 0016. Servir el modelo: trozos propios con SHA-256, pesos fp16 y OPFS

## Contexto
Los modelos de la ADR 0014 pesan de 4 a 85 MiB. Cloudflare Workers acepta archivos estáticos de hasta 25 MiB, no comprime `application/octet-stream` y no sirve rangos. La CSP solo permite `connect-src 'self'` (ADR 0007). Cada archivo del modelo se verifica por SHA-256 (ADR 0010). La primera carga en 4G es lenta, así que el modelo tiene que guardarse y funcionar sin conexión.

## Opciones
- **Trozos propios en el mismo origen.**
  - Pro: no abre la CSP; Cloudflare los sirve gratis.
  - Contra: hay que partir, verificar y armar en el cliente.
- **R2 o Hugging Face.**
  - Contra: obligan a abrir `connect-src`, y Hugging Face además rompe la promesa de privacidad.
- **brotli o zstd.**
  - Pro: 2–6 % más chico que gzip.
  - Contra: Chrome no los descomprime con `DecompressionStream`, así que hay que sumar un decodificador WASM.
- **Cache Storage.**
  - Pro: API simple.
  - Contra: más lento que OPFS para guardar trozos grandes.

## Decisión
- **Formato de BiRefNet_lite:**
  - **Un grafo por resolución.** El de 512 y el de 1024 pesan ~0,23 MiB cada uno con gzip.
  - **Un solo archivo de pesos, compartido.** Son 89.236.116 bytes en fp16, comprimidos con byte shuffle y gzip -9 hasta 72,55 MiB.
  - **Rearmado en el cliente:** descomprime con `DecompressionStream("gzip")`, deshace el shuffle, convierte a fp32 con `Float16Array` y le pasa los pesos a ORT con `externalData`. Si el navegador no tiene `Float16Array`, la conversión se hace en JS.
- **Formato del modelo liviano:** el `.onnx` con gzip, en un trozo.
- **Trozos:**
  - 24 MiB cada uno, servidos como archivos estáticos del sitio bajo `/modelo/<sha-corto>/`.
  - Un manifiesto (en el bundle, no descargado) fija el SHA-256 de cada trozo y de cada archivo armado.
  - Se verifica cada trozo al bajarlo y cada archivo después de armarlo.
- **Caché:**
  - Los trozos comprimidos se guardan en OPFS.
  - Al iniciar, la app pide `navigator.storage.persist()`.
  - El botón "Borrar modelo" (ADR 0007) borra OPFS.
- **Carga:**
  - Al primer uso, con progreso real, como pide la ADR 0011.
  - El rearmado se hace apenas la persona entra a elegir fotos, para esconderlo detrás de la interfaz.
  - Máximo detalle baja solo su grafo.
  - Rápido se baja en segundo plano después de Normal, porque es su respaldo.
- **Sin conexión:** un service worker guarda la página y el motor. El modelo sale de OPFS.

## Consecuencias
- **Primera carga de Normal:** ~61 s a 10 Mbps y ~6,4 min en "Slow 4G". Es el costo mayor y la interfaz tiene que explicarlo.
- **Primera carga de Rápido:** 3 s y 21 s.
- **Pico de RAM del rearmado:** es transitorio y suma ~85 MiB en fp16 más ~170 MiB en fp32 en JS. Las copias se sueltan apenas se crea la sesión.
- **Cuota:** el navegador puede desalojar OPFS si se queda sin espacio. Por eso la app comprueba el SHA-256 al leer y vuelve a bajar lo que falte.
- **Versionado:** cambiar el modelo crea una ruta nueva (el SHA corto cambia) y la app borra la vieja.

## Cómo se verifica
- Un test del nivel 2 arma el modelo desde trozos de un fixture chico y falla si un SHA-256 no coincide o si falta un trozo.
- Un test de Playwright carga la app, corta la red y recorta una foto sintética sin conexión.
- El build falla si un archivo de `/modelo/` pasa de 25 MiB.

## Fuentes (2026-11-28)
- `docs/investigacion/2026-11-28-modelo.md`
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/speed/optimization/content/compression/
- https://onnxruntime.ai/docs/tutorials/web/large-models.html
- https://compression.spec.whatwg.org/
- https://caniuse.com/mdn-api_decompressionstream
- https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
