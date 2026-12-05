---
estado: aceptada
fecha: 2026-12-05
---
# 0025. Sin evals automáticos del modelo

Reemplaza en la ADR 0009 el nivel 4 (`pnpm eval`) y la excepción de fotos reales para el set de evals. Reemplaza también las líneas de `pnpm eval` en "Cómo se verifica" de las ADR 0014, 0015 y 0024.

## Contexto
La ADR 0009 previó `pnpm eval`: correr el modelo real sobre un set de fotos con licencia y comparar con una línea base, en la CI, cuando un PR tocara `segmentation/`, `model/` o el posproceso de `image/`. Las ADR 0014, 0015 y 0024 lo nombran como verificación. Nunca se construyó (#54).

La calidad y el rendimiento de los modelos ya se midieron en la investigación inicial (`docs/investigacion/2026-11-28-modelo.md`): 240 fotos CC0, IoU contra dos jueces, tiempo y RAM. Los archivos del modelo están fijos por SHA-256 y versionados en git (ADR 0010 y 0021), así que solo cambian por una decisión explícita.

El set de evals tendría que vivir en git sin Git LFS, que el usuario no quiere (2026-11-27).

El usuario decidió (2026-12-05) no hacer los evals: la investigación inicial cubre la calidad del modelo.

## Opciones
- **`pnpm eval` como dice la ADR 0009.**
  - Pro: detecta sola una regresión en la preparación de la foto o en el posproceso.
  - Contra: fotos reales con licencia en git, sin LFS; corridas pesadas; otro script que mantener.
- **Sin evals automáticos.** La investigación inicial es la línea base, y se vuelve a medir solo si cambia el modelo.
  - Pro: nada que mantener.
  - Contra: una regresión en la preparación de la foto (escalado con canvas, normalización) o en el posproceso no la detecta un test con el modelo real. Queda a cargo de los tests de `image/` y de la prueba manual.
- **Un eval chico, con pocas fotos CC0.**
  - Pro: guardia barata.
  - Contra: sigue siendo un set de fotos reales, una línea base y un script. Es casi el mismo costo de mantener que el primero, y protege menos.

## Decisión
- No hay `pnpm eval` ni set de fotos reales en el repo.
- La línea base de calidad y rendimiento es `docs/investigacion/2026-11-28-modelo.md`.
- Si cambia el modelo, sus archivos o la forma de preparar la foto o de posprocesar la máscara, se vuelve a medir como en esa investigación y se anota en un informe nuevo en `docs/investigacion/`.
- Los tests siguen siendo tres niveles: Vitest en Node, Vitest Browser Mode y Playwright con `FakeSegmenter`. Todos con datos sintéticos.
- La prueba en un celular real de los PR que tocan inferencia o carga del modelo se mantiene (AGENTS.md).

## Consecuencias
- AGENTS.md deja de nombrar `pnpm eval` y el nivel de evals. "Fotos reales solo en los evals" pasa a "sin fotos reales en el repo".
- Salen de `docs/preguntas-abiertas.md` las preguntas de `pnpm eval` en la CI y del set de evals sin Git LFS.
- Una regresión de calidad que los tests sintéticos no ven puede llegar a producción, y se detectaría en la prueba manual o por una persona que la reporte.

## Cómo se verifica
- `package.json` no tiene script `eval`.
- Fuera de las ADR que esta reemplaza, ningún documento vigente nombra `pnpm eval`: `grep -rn "pnpm eval" AGENTS.md docs/requisitos.md docs/preguntas-abiertas.md` no encuentra nada.
