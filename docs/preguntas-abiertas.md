# Preguntas abiertas

Lo que falta decidir, con su motivo. Cuando se decide, sale de aquí y va a una ADR.

## Quedan de la investigación del modelo
Lo decidido está en las ADR 0014, 0015 y 0016, y en `docs/investigacion/2026-11-28-modelo.md`.
- **Licencia de los pesos de U²-Netp.** El código es Apache-2.0, pero los pesos no declaran licencia. Hay que pedirle al autor una licencia explícita. Mientras no llegue, la opción Rápido usa MODNet (ADR 0014, aceptada el 2026-11-29 con esa condición).
- **`Float16Array` fuera de Chrome.** Solo se probó en Chromium 155. Si falta, la conversión de fp16 a fp32 se hace en JS (ADR 0016).

## Para una versión futura
- **Ayuda del usuario al modelo.** Elegir el objeto con un clic, corregir con un pincel o dar una máscara aproximada. Ningún candidato acepta esa ayuda: haría falta un posproceso o otro modelo (familia SAM). El usuario decidió (2026-11-28) dejarlo para después de la primera versión de la página. No entra en la investigación actual.

- **Fotos de producto listas para publicar.** Amazon y Mercado Libre piden la foto cuadrada, con el producto llenando el cuadro. Eso es encuadre y queda fuera del alcance ("no edita la foto"). El usuario decidió (2026-11-29) mantener el alcance; un interruptor "Cuadrado con margen" pediría cambiar los requisitos y una ADR. Detalle en `docs/investigacion/2026-11-29-usos.md`.

- **Titular con una foto dentro de las letras.** El usuario lo probó (2026-11-29) con una foto CC0 y lo dejó para más adelante, a la espera de la foto correcta. Lo que se aprendió:
  - **La técnica:** `background-clip: text` sobre el bloque del titular y la bajada da una sola foto continua entre las dos líneas, en CSS y sin JS.
  - **El contraste:**
    - oscurecer la foto un 38 % en el tema claro y aclararla un 35 % en el oscuro hizo pasar el 3:1 en el 100 % de los píxeles de las letras, medido con capturas;
    - la bajada tiene que ir en 19 px o más, en negrita, para contar como texto grande.
  - **La foto:** tiene que tener detalles grandes y contrastados. Uno chico (un bote) se vuelve una mancha dentro de una letra.
  - **Requisitos:** CC0, alojada en el sitio, de pocos KB, y con un color de respaldo para que el titular nunca quede invisible mientras carga. Cambiaría la spec visual: hoy el titular va en `--fg`.

## Otras
- **Dominio propio.** Se parte en `*.workers.dev`. Un dominio propio cuesta cerca de USD 10 al año. Con una zona propia, Cloudflare permite apagar NEL (ADR 0017). Falta verificar que funcione con un Worker de archivos estáticos.
  - **Para el SEO** (issue 11, 2026-11-29): Google no tiene una postura oficial sobre los subdominios gratis. John Mueller dijo que "attract a lot of spam & low-effort content" (fuente secundaria, Search Engine Journal, 2026-01-19).
  - Con un dominio propio también se puede verificar Search Console por DNS, con una propiedad Domain.
  - Si se cambia, se actualiza la variable del origen (`docs/specs/2026-11-29-seo.md`) y se decide qué pasa con la URL de `workers.dev` (sin verificar cómo redirigirla sin código de Worker).
- **Ley 21.719.** Su vigencia estaba fijada para el 2026-12-01 y hay un proyecto para postergarla. No cambia nada mientras la app no trate datos personales (ADR 0007).
