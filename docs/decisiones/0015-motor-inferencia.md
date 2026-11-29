---
estado: propuesta
fecha: 2026-11-28
---
# 0015. Motor: ONNX Runtime Web en WASM con hilos, y metas del presupuesto 2

## Contexto
El motor corre los modelos de la ADR 0014 dentro de un Web Worker (ADR 0005). Tiene que respetar la CSP de la ADR 0010. Debe caber en archivos de 25 MiB y andar en el notebook y el celular de referencia. La ADR 0011 dejó las metas del presupuesto 2 para esta investigación.

## Opciones
- **onnxruntime-web, build WASM, con hilos.**
  - Pro: MIT; el `.wasm` pesa 14,8 MB; corre `DeformConv`; 2 veces más rápido que con un hilo.
  - Contra: los hilos exigen COOP/COEP y una política `default` de Trusted Types.
- **onnxruntime-web WASM con un solo hilo.**
  - Pro: sin COOP/COEP ni política `default`.
  - Contra: la mitad de rápido (15,7 s contra 7,8 s por foto en BiRefNet fp32).
- **onnxruntime-web WebGPU.**
  - Contra: su build pesa 28,7 MB (más de 25 MiB); arrastra un `new Function`; el UHD 620 en Linux no tiene WebGPU.
- **transformers.js.**
  - Contra: por defecto carga desde un CDN y Hugging Face, y suma una capa sobre ORT.

## Decisión
- **Motor:**
  - onnxruntime-web, versión exacta 1.31.1, importando solo el build WASM (`ort.wasm.min.mjs`).
  - Se carga con `import()` dinámico al primer uso, desde el mismo origen, dentro del worker de `segmentation/engine/`.
- **Hilos:**
  - `numThreads` = `min(4, navigator.hardwareConcurrency)`.
  - Si el navegador no está aislado (`crossOriginIsolated` falso), cae a un hilo.
- **Cabeceras nuevas:**
  - `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp` y `Cross-Origin-Resource-Policy: same-origin`.
  - En la CSP: `trusted-types contour default`.
  - Esto completa lo que la ADR 0010 dejó abierto. No abre la CSP a otro origen.
- **Trusted Types:** ORT crea sus hilos con `new Worker(url)` sin política, así que el worker define una política `default`. Esa política solo acepta URL del mismo origen bajo la ruta del motor, y rechaza todo lo demás.
- **Sesión:** `executionProviders: ["wasm"]`, `graphOptimizationLevel: "all"`, con el arena y el patrón de memoria de ORT activados (apagarlos no baja el pico y hace más lenta la inferencia).
- **Metas del presupuesto 2.** Medidas en el notebook de referencia, en Chromium y con el modelo en caché:

| Opción | Descarga | Rearmado | Por foto | RAM de la pestaña |
|---|---|---|---|---|
| Normal | ≤ 80 MiB | ≤ 6 s | ≤ 5 s | ≤ 1,4 GB |
| Rápido | ≤ 25 MiB | ≤ 1,5 s | ≤ 1,5 s | ≤ 500 MB |
| Máximo detalle | ≤ 1 MiB extra | ≤ 10 s | ≤ 25 s | ≤ 3 GB |

- **Metas del celular de referencia:** quedan pendientes hasta medir en uno real. El techo estimado es 1 GB por pestaña.

## Consecuencias
- **`_headers` y CSP:** cambian, y Playwright tiene que pasar sin violaciones con los hilos activos.
- **COEP `require-corp`:** bloquea cualquier recurso de otro origen. Ya está prohibido por la ADR 0007.
- **`measureUserAgentSpecificMemory`:** necesita aislamiento y sirve para el diagnóstico, pero se cuelga sin conexión. No se usa en la ruta normal.
- **Lotes largos:** son más lentos que la primera foto, porque el equipo se calienta. La interfaz estima el tiempo con el promedio móvil, no con la primera foto.
- **Paridad:** el navegador escala la foto con canvas y no con OpenCV. Los evals comparan contra salidas del navegador, no de Python.

## Cómo se verifica
- Un test de Playwright carga el motor con la CSP final, crea la sesión con 4 hilos y falla ante cualquier violación.
- `pnpm eval` mide en Chromium el rearmado, el tiempo por foto y la RAM (RSS del renderer), y falla si se pasa de las metas.
- Prueba manual en un celular real: anota tiempo por foto y si la pestaña se cae.

## Fuentes (2026-11-28)
- `docs/investigacion/2026-11-28-modelo.md`
- https://onnxruntime.ai/docs/tutorials/web/deploy.html
- https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html
- https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html
- https://registry.npmjs.org/onnxruntime-web
