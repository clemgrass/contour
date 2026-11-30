---
estado: aceptada
fecha: 2026-11-30
---
# 0022. Excepción a la ADR 0003: Eigen (MPL-2.0) dentro del `.wasm` de ORT

## Contexto
La ADR 0003 no deja distribuir paquetes con licencia MPL: es copyleft por archivo. La ADR 0015 eligió onnxruntime-web (MIT) como motor.

Al cerrar el #50 apareció lo que trae su `.wasm` (`ort-wasm-simd-threaded.wasm`, 14,8 MB). Es el motor de CPU de ORT compilado, y lleva dentro librerías de terceros. Una es **Eigen, con licencia MPL-2.0**. El resto son permisivas: protobuf, abseil, ONNX, flatbuffers, GSL, date, SafeInt y otras.

- **El paquete npm no trae ningún aviso de licencia.** Los avisos están en el repositorio de ORT: `LICENSE` (MIT) y `ThirdPartyNotices.txt`.
- **El repositorio no se pudo leer.** El 2026-11-30, `github.com/microsoft/onnxruntime` respondía 404. Los dos archivos de la v1.31.1 se leyeron de la copia de jsDelivr.
- **Qué Eigen es:** `cmake/deps.txt` de la v1.31.1 lo fija en el commit `1d8b82b0740839c0de7f1242a3585e3390ff5f33`.

**Qué pide la MPL-2.0:**
- incluir la licencia;
- decir dónde está el código fuente de los archivos MPL;
- publicar los cambios a esos archivos, si los hay. ORT usa Eigen sin cambios.

Permite uso comercial y convive con MIT en una obra más grande.

## Opciones
- **Aceptar Eigen como excepción documentada.**
  - Pro: no cambia el motor; las obligaciones son avisos.
  - Contra: lo publicado lleva código MPL, contra la regla general de la ADR 0003.
- **No distribuir MPL.**
  - Contra: no se conoce un motor que corra estos modelos en el navegador sin Eigen o algo parecido; habría que investigar de nuevo y reemplazar la ADR 0015.

## Decisión
Decidido por el usuario el 2026-11-30:
- **Se acepta Eigen (MPL-2.0) solo dentro del `.wasm` de ORT,** sin cambios.
- **`THIRD_PARTY_LICENSES` lleva:**
  - el MIT de onnxruntime-web;
  - el `ThirdPartyNotices.txt` de ORT v1.31.1 completo, con el texto de la MPL-2.0;
  - dónde está el código de Eigen: https://gitlab.com/libeigen/eigen, commit `1d8b82b0740839c0de7f1242a3585e3390ff5f33`.
- **La regla de la ADR 0003 sigue igual para los paquetes:** ninguno con licencia MPL puede llegar a `dist/`.

## Consecuencias
- **Al actualizar ORT,** se vuelven a leer su `LICENSE`, su `ThirdPartyNotices.txt` y su `cmake/deps.txt`, y se actualiza `THIRD_PARTY_LICENSES`.
- **Si ORT suma otra librería copyleft al `.wasm`,** se vuelve a decidir.
- **`check-licenses`** exige una sección por cada paquete de `dependencies`, porque Vite no lista lo que entra por los workers.

## Cómo se verifica
- `pnpm verify` falla si `THIRD_PARTY_LICENSES` no tiene la sección `onnxruntime-web <versión> — MIT`.
- `THIRD_PARTY_LICENSES` contiene "Mozilla Public License Version 2.0" y el commit de Eigen.

## Fuentes (2026-11-30)
- https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.31.1/LICENSE
- https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.31.1/ThirdPartyNotices.txt
- https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.31.1/cmake/deps.txt
- https://www.mozilla.org/en-US/MPL/2.0/FAQ/
- No verificado: la lista exacta de librerías compiladas dentro del `.wasm` web. Se incluyen los avisos de todo ORT, que la contiene.
