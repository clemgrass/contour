---
estado: aceptada
fecha: 2026-11-27
---
# 0009. Estrategia de tests y evals

## Contexto
Los tests son la red que deja avanzar a la IA. La app tiene lógica pura, código que solo funciona en un navegador real (canvas, workers, decodificación), una interfaz y un modelo cuya calidad hay que vigilar.

## Opciones
- **Cuatro niveles con un fake del motor.** Pro: cada nivel prueba una cosa; los tests de punta a punta no dependen del modelo. Contra: más configuración.
- **jsdom en vez de un navegador real.** Contra: simula mal canvas y workers.
- **Tests de punta a punta con el modelo real.** Contra: lentos, pesados (más de 100 MB) y no deterministas.
- **Solo datos sintéticos, también en evals.** Contra: el pelo real no se sintetiza bien.

## Decisión
- TDD: el test se ve fallar por la razón correcta. Por cada comportamiento nuevo, un caso feliz, uno borde y uno negativo.
- Nivel 1: Vitest en Node, para lógica pura.
- Nivel 2: Vitest Browser Mode con Chromium, para `image/`, el worker y los componentes.
- Nivel 3: Playwright headless sobre el build, con axe y `FakeSegmenter`. Falla ante cualquier violación de la CSP.
- Nivel 4: `pnpm eval` corre el modelo real sobre el set de fotos y compara con la última línea base. Corre en la CI solo si el PR toca `segmentation/`, `model/` o el posproceso de `image/`.
- Lo visual que revisan juntos la IA y el usuario se hace con Claude in Chrome, no con Playwright.
- Dobles en orden: real, fake, stub, mock, solo de tipos propios. El motor nunca se mockea: se reemplaza `Segmenter`.
- Datos sintéticos y deterministas en los niveles 1 a 3.
- **Excepción:** el set de evals usa fotos reales, solo con licencia que permita versionarlas y consentimiento de las personas. Se prefieren fotos sin personas identificables. Máximo 2048 px; Git LFS si el set pasa de unos 30 MB.
- Cada bug parte con un test que lo reproduce. `retries: 0` en todos lados. Cobertura v8 como análisis, sin mínimo.

## Consecuencias
- La plantilla oficial de Playwright trae `retries: 2` en la CI. Se cambia a 0.
- Muchos datasets de matting son solo para investigación. La investigación del modelo lo revisa.

## Cómo se verifica
- `pnpm verify` corre los niveles 1 a 3. La configuración de Playwright tiene `retries: 0`.

## Fuentes (2026-11-27)
- https://vitest.dev/blog/vitest-4
- https://vitest.dev/guide/browser/
- https://playwright.dev/docs/test-configuration
