---
estado: aceptada
fecha: 2026-11-27
---
# 0005. Arquitectura: zonas, Web Worker e interfaz Segmenter

## Contexto
La inferencia puede tardar segundos en un celular barato y la RAM es la restricción más dura. El modelo y el motor siguen abiertos hasta cerrar la investigación, pero la app tiene que poder construirse ya.

## Opciones
- **Zonas con contrato verificado y motor detrás de una interfaz propia.** Pro: el modelo y el motor se cambian tocando una carpeta; se construye con un fake mientras tanto. Contra: una capa más.
- **Llamar al motor directo desde la interfaz.** Pro: menos código. Contra: cambiar de modelo o de motor toca toda la app; no se puede probar sin el modelo real.
- **`eslint-plugin-boundaries`** en vez de dependency-cruiser *(no discutida)*.

## Decisión
- Zonas en `src/`: `ui/` (interfaz), `image/` (decodificar, escalar la máscara, componer y exportar el PNG), `segmentation/` (worker y motor) y `model/` (obtener, verificar y cachear el modelo).
- `ui` usa `image` y `segmentation` solo por su API pública. Ninguna zona importa `ui`. La librería del motor se importa solo en `segmentation/engine/`, envuelta en la interfaz `Segmenter`.
- dependency-cruiser hace cumplir las reglas en `pnpm check`.
- La inferencia corre en un Web Worker. Una foto a la vez; el lote es una cola en la interfaz. Los bitmaps se liberan apenas se usan.
- Errores esperados (archivo no soportado, falta de memoria, sin WebGPU) son resultados con tipo y mensaje claro. Los inesperados se atrapan en el borde.
- Observabilidad: nada sale del equipo. Un botón "Copiar diagnóstico" copia navegador, motor y error, nunca la foto.
- TypeScript estricto. Identificadores en inglés, comentarios en español.

## Consecuencias
- Hay un `FakeSegmenter` que devuelve máscaras sintéticas, para construir y probar sin el modelo.
- Quedan abiertos: si hace falta código de Worker, el contenido de `model/`, el motor y el uso sin conexión.

## Cómo se verifica
- dependency-cruiser falla si un import cruza una zona prohibida.
- Un test de interfaz mide INP ≤ 200 ms durante un lote.

## Fuentes (2026-11-27)
- https://github.com/sverweij/dependency-cruiser
