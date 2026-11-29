---
estado: propuesta
fecha: 2026-11-28
---
# 0014. Modelo: BiRefNet_lite en dos resoluciones y un modelo liviano

## Contexto
La app tiene que recortar bien pelo, mascotas, productos y fotos con poca luz, y funcionar en un celular de 4 GB. Ningún modelo general de buena calidad cumple las dos cosas. El usuario decidió (2026-11-28) ofrecer el mínimo de modelos que recorte bien todas las fotos. Los mismos modelos van en celular y computador, y solo cambia el que viene elegido. La interfaz no nombra modelos: dice para qué sirve cada opción y cuánto tarda. Detalle y datos en `docs/investigacion/2026-11-28-modelo.md`.

## Opciones
- **BiRefNet_lite (512 y 1024) más un liviano de respaldo.**
  - Pro: buena calidad (IoU de consenso 0,928 y 0,939); con el respaldo, ninguna foto queda vacía salvo dos sin sujeto claro.
  - Contra: Normal usa ~1,3 GB de RAM y no sabemos si cabe en el celular.
- **MVANet.**
  - Pro: la mejor calidad (0,978).
  - Contra: 45–80 s por foto y 3,3–3,7 GB en el navegador.
- **Solo livianos (U²-Netp o MODNet).**
  - Pro: ~1 s por foto y ~450 MB.
  - Contra: calidad 0,83 y bordes toscos.
- **IS-Net.**
  - Contra: más difuso que BiRefNet, 1,2 GB y pesos sin licencia declarada.

## Decisión
Tres opciones con dos modelos:

| Opción | Modelo | Por defecto en |
|---|---|---|
| Normal | BiRefNet_lite a 512 px | Computador |
| Rápido | U²-Netp a 320 px | Celular, hasta probar Normal en un celular real |
| Máximo detalle | BiRefNet_lite a 1024 px (mismos pesos que Normal) | — |

- **Respaldo automático:** si Normal o Máximo detalle devuelven una máscara vacía (menos del 0,2 % de píxeles en primer plano), la app corre Rápido en esa foto.
- **Licencia de U²-Netp:** sus pesos no declaran licencia, solo el código (Apache-2.0). Esta ADR se acepta con U²-Netp solo si su autor confirma una licencia explícita. Si no, Rápido es **MODNet** (Apache-2.0, 22,8 MiB): como respaldo rinde igual o mejor (0,946), pero recorta peor lo que no es persona.
- **El modelo se transforma antes de servirlo,** como describe el informe: se quitan los `Identity` de pesos, las convoluciones deformables pasan a `DeformConv` y los pesos van en fp16 externos. Los SHA-256 de entrada y salida quedan fijados.
- **Sin int8, sin destilar y sin ajustar.** El int8 es 4 veces más lento en WASM. Ajustar el modelo exige datos con licencia comercial, que no tenemos.

## Consecuencias
- **Pesos de BiRefNet_lite:** son MIT y vienen de `ZhengPeng7/BiRefNet_lite`. No verificamos con qué datos se entrenaron.
- **Avisos de licencia:** van en `THIRD_PARTY_LICENSES` y junto a los trozos (ADR 0003): el MIT de BiRefNet y el Apache-2.0 del liviano. Las transformaciones cuentan como modificación: se describen en la página de licencias.
- **Script de transformación:** hace falta uno, versionado y reproducible, en el PR que implemente la carga del modelo.
- **Cambia `docs/requisitos.md`:** la app ofrece tres opciones de recorte.
- **Productos y varias personas** siguen siendo las categorías más débiles. El problema ahí es qué cuenta como sujeto. Ayudar con un clic o un pincel queda para una versión futura.

## Cómo se verifica
- `pnpm eval` mide los tres modelos contra la línea base y falla si la IoU baja más de 0,01.
- Un test del worker comprueba que una máscara vacía dispara el respaldo.
- La carga falla si un SHA-256 no coincide (ADR 0010).
- Prueba manual en un celular real antes de cambiar el defecto del celular a Normal.

## Fuentes (2026-11-28)
- `docs/investigacion/2026-11-28-modelo.md`
- https://raw.githubusercontent.com/ZhengPeng7/BiRefNet/main/LICENSE
- https://huggingface.co/api/models/onnx-community/BiRefNet_lite-ONNX
- https://huggingface.co/api/models/studioludens/birefnet-lite-512
- https://github.com/xuebinqin/U-2-Net
- https://github.com/ZHKKKe/MODNet
