# Preguntas abiertas

Lo que falta decidir, con su motivo. Cuando se decide, sale de aquí y va a una ADR.

## Dependen de la investigación del modelo (issue de investigación)
- **Modelo.** BiRefNet_lite pesa 109,2 MiB en fp16 y 213,6 MiB en fp32. Cloudflare acepta archivos de hasta 25 MiB. Hay que comparar modelos, cuantización y mejoras propias.
- **Motor de inferencia.** WebGPU con WebAssembly de respaldo. Falta medir el soporte y la memoria en un celular barato.
- **Cómo se sirve el modelo.** Trozos como archivos estáticos propios, R2 o Hugging Face. Servirlo desde otro origen obliga a abrir `connect-src` en la CSP.
- **COOP/COEP.** El WASM multihilo suele exigirlas y pueden bloquear recursos de otro origen.
- **Uso sin conexión.** Si la app y el modelo funcionan offline, y con qué caché (Cache Storage, OPFS).
- **Metas del presupuesto 2.** Tamaño del motor y del modelo, segundos por foto y RAM máxima.
- **Herramientas de la investigación.** Carpeta `research/` con su propio entorno Python (por ejemplo con `uv`), o un repo aparte.
- **GPU para destilar o ajustar.** Solo si conviene. Se estima el costo y se pregunta antes de gastar.

## Otras
- **Celular real de gama baja.** Si el usuario consigue uno (3 o 4 GB de RAM) para probar. Si no, se mide con emulación y se anota como limitación.
- **Dominio propio.** Se parte en `*.workers.dev`. Un dominio propio cuesta cerca de USD 10 al año.
- **Ley 21.719.** Su vigencia estaba fijada para el 2026-12-01 y hay un proyecto para postergarla. No cambia nada mientras la app no trate datos personales (ADR 0007).
