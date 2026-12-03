# Tope de píxeles de Rápido (52c)

Parte 3 de 3 del #52. Rama `feat/tope-rapido`, desde `main`.

## Qué y por qué
Rápido (MODNet) lleva el lado menor de la foto a 512 px y escala el mayor con la misma proporción (informe del modelo, "Preprocesamiento"). Una foto muy alargada que cumple el límite de 50 MP entra entera al modelo. Por ejemplo, 20000×500 px entra como 20480×512: unos 10,5 millones de píxeles, 30 veces una foto 4:3. La memoria de la inferencia crece con los píxeles de entrada, y en el celular de referencia (4 GB) esa foto se queda sin memoria.

**Listo cuando:**
- ninguna foto entra a MODNet con más de 524.288 píxeles;
- las fotos de hasta 2:1 entran igual que hoy;
- se midió la RAM de la pestaña con una foto alargada y el motor real.

## Decisión del usuario (2026-12-03)
**Tope de píxeles (opción A):** si la entrada de MODNet pasa de 512 × 1024 = 524.288 píxeles, se achica entera, manteniendo la proporción y los múltiplos de 32.

## Enfoques considerados
- **A. Tope de píxeles (elegido).** Acota la memoria con cualquier forma de foto, y con la misma memoria es el que guarda más detalle.
- **B. Tope del lado largo (por ejemplo 1024).** Es más simple de explicar, pero con la misma memoria recorta más: una 3:1 bajaría a 1024×320 en vez de 1248×416.
- **C. Procesar por partes y unir las máscaras.** Daría la mejor calidad, pero es complejo y lento, y MODNet necesita ver el sujeto entero: cortarlo deja bordes raros.

## Comportamiento
- Sin tope, el tamaño de entrada se calcula como hoy: el lado menor a 512 y el mayor escalado y redondeado hacia abajo a un múltiplo de 32.
- Si ese tamaño pasa de 524.288 píxeles, la foto se escala con el factor que deja su área en 524.288 píxeles. Cada lado se redondea **hacia abajo** a un múltiplo de 32, con un mínimo de 32. El resultado nunca pasa del tope.
- Ejemplos:

| Foto | Hoy | Con tope |
|---|---|---|
| 4000×3000 (4:3) | 672×512 | igual |
| 1920×1080 (16:9) | 896×512 | igual |
| 2000×1000 (2:1) | 1024×512 | igual |
| 6000×2000 (3:1) | 1536×512 | 1248×416 |
| 10000×1000 (10:1) | 5120×512 | 2272×224 |
| 20000×500 (40:1) | 20480×512 | 4576×96 |

- La máscara sale del tamaño de entrada y la interfaz la escala a la foto, como hoy. Una foto alargada pierde detalle en el borde: es el costo de no quedarse sin memoria.
- No cambian Normal ni Máximo detalle, que siempre entran cuadradas (512 o 1024), ni la interfaz, ni los mensajes.

## Antiobjetivos
- Que cambie la entrada de una foto de hasta 2:1.
- Que el tamaño pase del tope por el redondeo.

## Cómo se verifica
- **Tests de `modnetInputSize`:** los casos de la tabla, más uno justo en el tope (2:1 queda igual), uno apenas sobre el tope y uno extremo (más alargado que 40:1). Para todos: múltiplos de 32, nunca más de 524.288 píxeles, lado mínimo 32 y proporción parecida a la de la foto.
- **Motor real:** una foto alargada con Rápido llega a lista en el e2e del motor (`test/e2e/engine/`).
- **Memoria:** RAM de la pestaña en Chromium con el motor real, con una foto 2:1 y una 40:1, contra el presupuesto de Rápido (≤ 500 MB, ADR 0015). Las medidas quedan en el PR.
- **Prueba manual:** una panorámica en un celular real (toca la memoria).

## Medidas (2026-12-03)
Memoria con Rápido y el motor real, ya con el tope, medida con `node scripts/measure-memory.ts <ancho> <alto>` contra el build de producción (`vite preview --outDir dist --port 4174`). Equipo: notebook Linux de 8 hilos y 7 GB de RAM, con Chrome for Testing 159 headless (carga 2,75). Todas las fotos llegaron a lista.

| Foto | Entrada a MODNet | Pico de RSS del renderer | Página y workers al terminar |
|---|---|---|---|
| 4000×3000 (4:3) | 672×512 | 452 MB | 200 MB |
| 2000×1000 (2:1) | 1024×512 | **501 MB** | 259 MB |
| 8000×800 (10:1) | 2272×224 | 493 MB | 252 MB |
| 20000×500 (40:1) | 4576×96 | 447 MB | 218 MB |

- El presupuesto de Rápido es de 500 MB de RSS del renderer (ADR 0015). El pico de RSS es esa métrica. La 4:3 da lo mismo que el informe del modelo (~450 MB), así que el método coincide.
- **Una foto 2:1 pasa el presupuesto por 1 MB.** No es nuevo: con el tope, una 2:1 entra igual que antes. Las más alargadas quedan bajo el presupuesto.
- "Página y workers" es `measureUserAgentSpecificMemory`: no cuenta el proceso entero y no sirve para el presupuesto.
- Sin el tope no se midió: con 10 millones de píxeles de entrada se pasaría de la memoria de esta máquina.

## Lo que queda a quien construya
- Dónde vive la constante del tope (`modnet.ts`, junto a `MODNET_SHORT_SIDE`) y su nombre.
- Cómo se mide la RAM, mientras quede escrito y se pueda repetir.
- Actualizar el comentario de `modnet.ts` y agregar una nota de actualización en "Preprocesamiento" del informe del modelo.
