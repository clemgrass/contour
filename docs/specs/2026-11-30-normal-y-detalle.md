# Normal y Máximo detalle, y guardar el modelo a pedido (issue 51)

## Qué y por qué
Producción tiene solo Rápido (#50). Este PR suma las dos calidades buenas de la ADR 0014, Normal (BiRefNet_lite a 512) y Máximo detalle (a 1024), y quita "Muy pronto".

Además cambia, por decisión del usuario, cómo se guarda el modelo:
- **Nada se guarda sin que la persona lo pida** (ADR 0023).
- **Sin respaldo automático con Rápido** (ADR 0024).

Parte 3 del #29.

**Listo cuando:**
- se cumplen los "Cómo se verifica" de las ADR 0014 y 0016 que tocan el rearmado;
- se cumplen los de las ADR 0023 y 0024;
- Normal se prueba en un celular real.

**Fuera de alcance:**
- los mensajes de los demás errores del motor (#52);
- "Rehacer con…" (#46);
- la sección de privacidad y "Borrar" (#30);
- uso sin conexión (#53);
- medir la calidad (#54).

**Antiobjetivos:**
- Guardar algo en el equipo sin que la persona lo haya pedido, tampoco en el caché HTTP.
- Que la pregunta de guardar frene el procesamiento.
- Dos sesiones grandes de ORT en memoria a la vez (ADR 0014).
- Perder los subnormales de fp16 al convertir a fp32 (nota del #49 en el #51).
- Trabar la página al armar 89 MB de pesos (INP ≤ 200 ms): todo va en el worker.

## Decisiones del usuario (2026-11-30)
- **El modelo baja cuando empieza el proceso,** como ahora: sin carga anticipada.
- **La descarga se pide con `no-store`** hasta que la persona elija guardar.
- **La pregunta aparece apenas empieza la primera descarga,** y el fondo se quita igual mientras no responde. El texto, la respuesta en `localStorage` y el cambio en la sección de privacidad están en la ADR 0023.
- **Sin respaldo automático:** una máscara vacía muestra un mensaje que sugiere probar otra calidad (ADR 0024).
- **La sección de privacidad (#30)** explicará cómo borrar el modelo a mano.
- **Todo va en este PR.**
- El usuario aprobó esta spec y aceptó las ADR 0023 y 0024 (2026-11-30).

## Enfoques
- **Rearmado de los pesos:** ya decidido en la ADR 0016:
  - gzip con `DecompressionStream`;
  - deshacer el byte shuffle con `unshuffle16` (#49);
  - pasar a fp32 con `Float16Array` o en JS;
  - entregarlos a ORT con `externalData`.
- **Respaldo:** se consideraron bajar Rápido siempre, bajarlo solo cuando hace falta, o no tener respaldo. El usuario eligió no tener respaldo (ADR 0024).
- **Guardar:** se consideraron guardar sin preguntar (ADR 0018), no guardar nunca, o preguntar una vez. El usuario eligió preguntar una vez (ADR 0023).

## Diseño

### Rearmar los pesos
- **`src/model/fp16.ts`:** `fp16ToFp32(bytes: Uint8Array): Float32Array`.
  - Usa `Float16Array` si existe.
  - Si no, convierte en JS, bit a bit: normales, subnormales, ±0, ±∞ y NaN.
- **`model-store`** arma `gzip-shuffle16`: concatena, descomprime, deshace el shuffle y verifica el SHA-256 del archivo fp16 armado (`c94f9646…`).
- **El worker:**
  - pasa los pesos a fp32 (178 MB) y crea la sesión con `externalData: [{ path: 'pesos.bin', data }]`;
  - suelta la copia fp32 apenas existe la sesión;
  - el grafo es el de 512 o el de 1024, según la calidad.

### BiRefNet
Según "Preprocesamiento" del informe del modelo:
- **Entrada:** la foto se lleva a 512×512 (Normal) o 1024×1024 (Máximo detalle) sin mantener la proporción, en RGB. Se normaliza con la media y la desviación de ImageNet, en NCHW. La entrada se llama `input_image`.
- **Salida:** `output_image` son logits, `[1, 1, n, n]`. Se les aplica sigmoid, y la máscara es del tamaño de entrada, como pide el contrato. La interfaz ya la estira a la foto.
- **Achicar la foto:** en el hilo principal, como MODNet en el #50.
- **Funciones puras** en `segmentation/engine/birefnet.ts`.

### Sesiones
- **Una sola sesión en memoria, de cualquier calidad.** Para preparar otra, la anterior se libera primero.
- **Normal y Máximo detalle comparten los pesos:** cambiar entre ellas no vuelve a bajarlos.

### Guardar a pedido (ADR 0023)
- **Memoria de la visita:** el worker guarda en memoria los trozos comprimidos que bajó, hasta ~97 MB. Cambiar de calidad o procesar otra foto no vuelve a bajar nada.
- **Sin "Guardar" (sin respuesta o "No guardar"):**
  - los trozos se piden con `cache: 'no-store'`;
  - OPFS no se lee ni se escribe;
  - si quedó algo en OPFS del #50, el worker lo borra al iniciar, porque nadie pidió guardarlo.
- **Con "Guardar":**
  - lo que está en memoria se escribe en OPFS;
  - lo que se baje después va directo a OPFS;
  - se lee de OPFS como en el #50;
  - los trozos se piden con el caché HTTP normal.
- **El contrato `Segmenter`** suma `keepStored(keep: boolean): void`. La interfaz lo llama al cargar el motor, con la respuesta guardada, y cuando la persona responde. `FakeSegmenter` lo cumple sin guardar nada.
- **`segmentation` expone `downloadBytes(quality)`** para el tamaño de la pregunta. Sale del manifiesto: 24 MB para Rápido y 73 MB para Normal y Máximo detalle.

### La pregunta
- **Componente:** `SaveModelPrompt.svelte`, una tarjeta dentro de la página.
- **Dónde va** (decisión del usuario, 2026-11-30, después de ver que una tarjeta fija abajo tapaba los botones):
  - en la vista de la foto, al final: bajo los pasos de descarga y, cuando la foto termina, bajo "Descargar PNG";
  - en la lista del lote (celular), al final, después de "Agregar fotos";
  - en escritorio, donde se ven la foto y la lista, solo en la vista de la foto.

  Va al final, y no arriba de las filas, para que aparecer no corra el contenido de arriba (CLS).
- **Cuándo aparece:** cuando una foto empieza a bajar una calidad y no hay respuesta guardada. Se queda hasta que la persona responde.
- **Respuesta:** "Guardar" o "No guardar". Se guarda con `prefs.ts`, con la clave `contour:save-model` y el valor `yes` o `no`, y la pregunta no vuelve. Si el navegador no deja guardar preferencias, la respuesta vale solo para esta visita.
- **Accesibilidad:** la tarjeta es una región con nombre ("Guardar la calidad"). No roba el foco y se anuncia con `aria-live="polite"`.

### Máscara vacía (ADR 0024)
- **El worker** cuenta los píxeles con alfa ≥ 128. Si son menos del 0,2 %, `segment` devuelve el error `no-subject`. Vale para todas las calidades.
- **`SegmentError`** suma `no-subject`.
- **La interfaz:** la foto falla con "No encontramos un sujeto claro en esta foto. Prueba con otra calidad.", como los demás errores de una foto, con "Quitar" y sin "Reintentar".

### Abrir producción
- **Las tres calidades quedan disponibles:** se quitan `AVAILABLE_QUALITIES`, la prop `available` de `QualityList` y "Muy pronto".
- **La opción por defecto** vuelve a la regla del equipo: Normal en computador y Rápido en celular.

## Lo que queda para quien construya
- Los nombres de los mensajes entre hilos.
- Cómo se ve la tarjeta, dentro del estilo de `LangHint`.

## Cómo se verifica
- **Vitest (Node):**
  - `fp16ToFp32`, en JS:
    - `0x3C00` → 1;
    - `0x0001` → 5,960464477539063e-8 (subnormal);
    - `0x8000` → −0;
    - `0x7C00` → ∞;
    - `0x7E00` → NaN;
    - `0x7BFF` → 65504;
    - un largo impar da error;
  - BiRefNet: la normalización de un píxel conocido, la sigmoid de la salida y el tamaño de la máscara;
  - la cobertura de la máscara: 0,19 % da `no-subject` y 0,21 % no.
- **Browser Mode:**
  - `fp16ToFp32` con `Float16Array` da lo mismo que la conversión en JS, en 65.536 valores (todos los fp16);
  - `model-store`:
    - arma un `gzip-shuffle16` chico;
    - sin "Guardar", pide con `no-store` y no toca OPFS;
    - con "Guardar", escribe lo que estaba en memoria;
    - sin respuesta, borra lo que quedó en OPFS.
- **Playwright, build de pruebas (`FakeSegmenter`):**
  - la pregunta aparece con la primera descarga, y la foto termina sin responder;
  - "No guardar" se recuerda al recargar;
  - una máscara vacía (`?fake=empty`) muestra el mensaje, sin "Reintentar";
  - producción sin "Muy pronto";
  - axe sin violaciones con la tarjeta a la vista.
- **Playwright, build de producción (motor real):**
  - Normal quita el fondo de `figure.png`;
  - una imagen sin sujeto da el mensaje de `no-subject`;
  - con "Guardar", OPFS tiene los trozos y una visita nueva no baja nada;
  - con "No guardar", OPFS queda vacío y una visita nueva vuelve a bajar.

  Los tests de Normal corren de a uno, por memoria.
- **Máximo detalle no va en la suite automática:** necesita ~2,6 GB, más que el límite de memoria con que corre la suite. Se prueba a mano en el notebook y se mide en el #54. Se declara en el PR.
- **`pnpm verify`:** verde.
- **Manual,** en un celular real, en el preview: Normal con una foto, la pregunta y "Guardar". Lo hace el usuario.
