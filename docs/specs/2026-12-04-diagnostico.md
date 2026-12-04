# Copiar diagnóstico y navegador no compatible (#78)

Estado: aprobada por el usuario, 2026-12-04.

## Qué y por qué
Cierra el #30 (`docs/specs/2026-11-29-app.md`, "Errores"). Dos piezas:
- **"Copiar diagnóstico"**, para reportar un error sin mandar la foto.
- **Navegador no compatible**, para que un navegador sin lo esencial diga qué pasa en vez de fallar en silencio.

## Decisiones del usuario (2026-12-04)
- **OPFS sale de la lista de "no compatible".** La spec de la app lo nombraba, pero desde la ADR 0023 el motor funciona sin OPFS: el worker atrapa el error y trabaja en memoria. Dejarlo bloquearía, por ejemplo, Firefox en ventana privada.
- **El diseño corto** de abajo, tal como se propuso.

## Opciones (dónde va el diagnóstico)
- **En la vista grande del error, en un `<details>`** (elegida). Se ve antes de copiar, como pide la spec de la app, y no ocupa espacio cerrado.
- **Un diálogo con el texto.** Descartada: un paso más, y la spec pide verlo en un `<details>`.
- **Solo copiar, sin verlo.** Descartada: la persona tiene que poder ver qué manda.

## Comportamiento

### El diagnóstico
- **Dónde:** en la vista grande de una foto con `integrity-failed` o `unexpected`, debajo de los botones del error.
  - Un `<details>` cerrado: "Ver diagnóstico" / "See diagnostics". Dentro, el texto en un bloque de texto plano y el botón "Copiar diagnóstico" / "Copy diagnostics".
  - Al copiar, una región viva dice "Copiado" / "Copied".
  - Si el portapapeles falla, el texto queda seleccionado para copiarlo a mano, y la región dice "Selecciona el texto y cópialo" / "Select the text and copy it".
- **El texto**, una línea por dato, con claves fijas en inglés para que se lea igual en cualquier idioma (*decisión de Claude*):

```
version: <commit de 40 caracteres>
browser: <navigator.userAgent>
crossOriginIsolated: <true|false>
threads: <hilos del motor, o "not loaded">
hardwareConcurrency: <número o "unknown">
deviceMemory: <GB o "unknown">
quality: <fast|normal|detail> (<estado de la calidad>)
error: <tipo>
message: <mensaje, si hay>
stack: <stack, si hay; puede ocupar varias líneas>
photo: <ancho>x<alto>, <bytes> bytes
```

- **El error:** para `unexpected`, el mensaje y el stack de la excepción que lo causó. El lote los guarda por foto, fuera del estado visible. Si la falla fue al cargar el motor, se usa ese error. Para `integrity-failed` no hay excepción: solo el tipo.
- **Nunca** la foto ni su nombre. El nombre se reemplaza por `[foto]` en todo el texto, por si un mensaje lo trae.
- **La versión** es el mismo commit de `version.json` (`scripts/version.ts`), pasado al código con `define` de Vite.

### Navegador no compatible
- **Qué se revisa, al montar el inicio:** `WebAssembly`, `DecompressionStream`, `OffscreenCanvas` y que se pueda crear un worker de módulo.
- **Si falta algo:** la caja de "Elegir fotos" muestra, en el mismo espacio, "Tu navegador no puede ejecutar Contour. Actualízalo o prueba con otro." / "Your browser can't run Contour. Update it or try another one.", como `role="alert"`. Sin botón para elegir fotos, y soltar archivos no hace nada. La lista de calidad se oculta.
- **Fuera de alcance:** los navegadores sin módulos de JS (de 2017 o antes) no llegan a correr nada.

## Ajustes tras la revisión final (decisiones de Claude, 2026-12-04)
- **El nombre se borra en el mensaje y el stack, no en todo el texto.** Son las únicas líneas que vienen de afuera. Las demás las arma la app y nunca traen el nombre. Borrarlo en todas rompía el commit y los tamaños con un nombre corto: con `1.jpg`, `version: 4f09[foto]8e…`. La regla no cambia: el nombre nunca llega al diagnóstico.
- **Si falla la composición**, la causa dice `compose failed`. El worker de composición no informa la excepción, y sin esto el diagnóstico quedaba sin mensaje.

## Restricciones
- El diagnóstico no lleva la foto, su nombre ni nada que la identifique, salvo el ancho, el alto y el peso.
- Nada sale del equipo: copiar va al portapapeles de la persona.
- Sin salto de layout al mostrar "no compatible" (ADR 0011).
- Sin paquetes nuevos.

## Antiobjetivos
- Que el nombre de la foto llegue al diagnóstico.
- Bloquear un navegador que sí puede ejecutar Contour (por ejemplo, sin OPFS).

## Cómo se verifica
- **Node:** el texto (cada línea, sin stack, sin motor, `deviceMemory` ausente); el nombre reemplazado, también dentro del mensaje y el stack; qué falta para "no compatible".
- **Vitest en Chromium (lote):** un error inesperado guarda su mensaje y stack para esa foto; se borra al reintentar o quitar la foto.
- **e2e (Playwright, escritorio y celular):**
  - un error inesperado y uno de integridad (fake): el `<details>`, el texto con la versión y el tamaño, sin el nombre de la foto; "Copiar diagnóstico" deja el texto en el portapapeles y dice "Copiado";
  - sin `DecompressionStream` (quitado con `addInitScript`): el mensaje en la caja, sin botón, sin la lista de calidad y sin salto de layout;
  - axe con el diagnóstico abierto y con "no compatible".

## Lo que queda a quien construya
- Los nombres del módulo de soporte y de los campos del lote.
- Cómo se prueba que se puede crear un worker de módulo sin cargar el motor.
