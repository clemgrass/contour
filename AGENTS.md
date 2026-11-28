# Contour

Quita el fondo de tus fotos en el navegador. Las fotos nunca salen del equipo. Gratis, sin cuentas, código MIT.

Alcance cerrado: arrastrar una o varias fotos, ver el antes y el después, elegir fondo transparente o de color, descargar el PNG y procesar en lote. Nada más. Detalle en `docs/requisitos.md`.

Prioridades: primero diseño y rendimiento (tiene que verse muy bien y andar en un celular de 4 GB de RAM). Entre opciones válidas: simplicidad, mantenibilidad, seguridad, automatización y, al final, velocidad. Elige la más estándar para un equipo chico.

## Forma de trabajar

### Ritmo
- Una tarea a la vez. Al terminarla, muestra el resultado y espera aprobación explícita antes de seguir.
- No te adelantes. Un plan aprobado no aprueba el código, ni el texto de un PR, ni el paso siguiente.
- Si algo grande no está claro, pregunta antes. Una duda menor que no cambia lo que se construye la decides tú y la cuentas.
- El trabajo grande se parte en piezas chicas que se revisan de una vez.

### Quién decide
- Decide el usuario. Tú investigas, propones con fundamentos y recomiendas una opción.
- Investiga en fuentes primarias vigentes: documentación oficial de la versión actual, changelogs, releases. Anota URL y fecha. Marca lo no verificado.
- No cambies lo decidido (ADR aceptadas). Si ves una mejora grande, detente y explica beneficios, costos y desventajas.

### Entender antes de construir
- Primero qué y por qué. Después, cómo.
- Antes de cambiar algo, lee el código y los documentos que lo explican. No supongas que el estado sigue igual que en la sesión anterior.

### Listo significa evidencia
- Terminado es mostrar el comando de verificación y su salida. "Debería funcionar" no cuenta.
- Lo que no pudiste verificar se dice tal cual, con el motivo.
- Antes de dar una tarea por terminada, corre `pnpm check`.
- Si la tarea toca la interfaz, recórrela con Claude in Chrome y muestra capturas del estado inicial, la interacción y el resultado, en ancho de escritorio y de celular. Flujos largos, en GIF. Se muestran en la sesión, no en el PR. Sin Claude in Chrome: capturas con Playwright headless, y se dice.

### Textos
- Español de Chile, tuteando ("puedes", "elige"). Nunca voseo.
- La interfaz va en español neutro con tuteo, sin chilenismos, y en inglés.
- Términos técnicos en inglés cuando no tienen traducción natural (`endpoint`, `deploy`).
- Oraciones cortas, lo importante primero, sin relleno. Vale para documentos, commits, PRs, comentarios y la interfaz.
- Identificadores de código en inglés. Comentarios en español.

### Herramientas
- Crea y edita archivos con las herramientas de edición, no con scripts de shell.
- No salgas de la carpeta del proyecto ni toques otros repos. Si para probar hace falta otra pieza, se corre, no se edita.
- Lo que creas para probar queda versionado o documentado.
- Nada del proyecto depende de una persona, de su cuenta ni de su máquina.
- No instales paquetes. Da el comando listo con `!` adelante (`! pnpm add -E paquete`). Antes, muestra licencia, último release, mantenedores y que el paquete existe de verdad. Lo abandonado (sin release en 12 meses e issues sin respuesta) se descarta.

### Continuidad
- Deja el estado al día en el issue de la tarea: qué quedó a medias y el próximo paso concreto. Hazlo antes de quedarte sin contexto.
- Las decisiones que el usuario toma en la conversación se anotan apenas las toma.

## Proceso
- Tareas en GitHub Issues: qué, por qué y "listo cuando…". Un issue, una rama, un PR que se revisa de una vez.
- Nunca directo en `main`. Ramas `tipo/descripcion-corta` (`feat/arrastrar-fotos`).
- Conventional Commits: tipo en inglés, descripción en español, muy concisa (`feat: agregar exportación a PNG`).
- El push va al final de la tarea, después de `pnpm verify`.
- Antes de crear un PR, revísalo contra las ADR y `docs/requisitos.md`, cuenta lo que encontraste y muestra título y cuerpo. Usa la plantilla del PR.
- El merge lo hace el usuario, con squash. Para traer `main` a una rama con revisión abierta, usa merge, no rebase.
- Sin versiones: cada merge a `main` se despliega.

## Documentos
- `docs/requisitos.md`: qué y por qué.
- `docs/decisiones/NNNN-tema.md`: ADR, plantilla MADR 4 mínima. Nace propuesta y pasa a aceptada cuando el usuario confirma. Lleva opciones con contras y "Cómo se verifica". Una aceptada no se reescribe: se reemplaza por otra nueva.
- `docs/specs/AAAA-MM-DD-tema.md` y `docs/planes/AAAA-MM-DD-tema.md`. Las skills guardan aquí, no en sus carpetas por defecto. Si una skill choca con este archivo, manda este archivo.
- `docs/escenarios/tema.md`: solo si los tests no bastan para entender un comportamiento.
- `docs/investigacion/AAAA-MM-DD-tema.md`: informes de investigación.
- `docs/preguntas-abiertas.md`: lo que falta decidir.

## Arquitectura (ADR 0005)
- Sitio estático en Cloudflare Workers, sin código de servidor (ADR 0001).
- Zonas en `src/`: `ui/`, `image/`, `segmentation/`, `model/`. `ui` usa `image` y `segmentation` solo por su API pública. Nadie importa `ui`. La librería del motor de inferencia se importa solo en `segmentation/engine/`, detrás de la interfaz `Segmenter`. Lo hace cumplir dependency-cruiser.
- La inferencia corre en un Web Worker. Una foto a la vez; el lote es una cola en la interfaz. Libera bitmaps apenas se usan.
- Errores esperados: resultados con tipo y mensaje claro. Inesperados: se atrapan en el borde. El botón "Copiar diagnóstico" nunca incluye la foto.
- El modelo, el motor y la forma de servirlo siguen abiertos hasta cerrar la investigación. No los fijes fuera de `segmentation/engine/` y `model/`.

## Privacidad y seguridad (ADR 0007, 0010)
- Nada sale del equipo: sin analytics, cookies, servicios de errores ni recursos de terceros en tiempo de ejecución. La CSP (`connect-src 'self'`) lo hace cumplir. No la abras sin una ADR aceptada.
- Las fotos son entrada no confiable: solo JPEG, PNG y WebP validados por contenido, sin SVG, con límite de megapíxeles antes de decodificar.
- Cada archivo del modelo se verifica por SHA-256 antes de usarlo.
- Dependencias y modelos: solo licencias que permitan uso comercial y sean compatibles con MIT (ADR 0003).

## Rendimiento (ADR 0011)
- Página: JS y CSS iniciales ≤ 100 KB comprimidos, fuentes ≤ 60 KB, LCP ≤ 2,5 s, CLS ≤ 0,1, INP ≤ 200 ms, también durante un lote. Lighthouse CI lo hace cumplir.
- El motor y el modelo se cargan al primer uso con `import()` dinámico. Nunca en el bundle inicial.
- Dispositivos de referencia: celular clase Galaxy A06 (4 GB) y notebook de 8 GB con gráficos integrados.

## Testing (ADR 0009)
- TDD: ve el test fallar por la razón correcta. Por cada comportamiento nuevo, al menos un caso feliz, uno borde y uno negativo.
- Niveles: Vitest en Node, Vitest Browser Mode en Chromium, Playwright headless con axe y `FakeSegmenter`, y evals con el modelo real.
- Dobles en orden: real, fake, stub y, al final, mock, solo de tipos propios. El motor nunca se mockea: se reemplaza `Segmenter`.
- Datos sintéticos y deterministas. Fotos reales solo en los evals, con licencia y consentimiento.
- Cada bug parte con un test que lo reproduce. Un test inestable se reproduce y se arregla: sin reintentos, esperas ni `skip`.
- La cobertura es análisis, no meta. El test que no se puede escribir se declara en el PR.

## Comandos
- `pnpm check`: chequeo rápido (< 30 s).
- `pnpm verify`: chequeo completo (< 5 min). El mismo corre en la CI y en el hook `pre-push`.
- `pnpm eval`: evals del modelo.

## Prueba manual
- Cada PR lleva una sección "Prueba manual" corta: qué probó el usuario y dónde (URL del preview).
- Si el PR toca inferencia, carga del modelo, memoria o layout móvil, se prueba en un celular real.
