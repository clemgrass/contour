# Requisitos

## Qué es
Contour es una app web que quita el fondo de las fotos. Corre entera en el navegador: las fotos nunca salen del equipo de quien la usa. Es gratis, sin cuentas y de código abierto (MIT).

## Por qué
remove.bg deja de funcionar el 2026-12-01 y pasa a Canva. Contour es una versión mínima, abierta y gratis de su núcleo. Lo gratis suele verse mal; esta app tiene que verse muy bonita y andar muy rápido.

## Para quién
- El autor, para uso propio.
- Cualquiera que necesite quitar fondos sin pagar ni crear una cuenta.
- Quien mire el portafolio del autor.

## Qué hace
1. Recibe una o varias fotos por arrastrar y soltar, o con un selector de archivos. Acepta JPEG, PNG y WebP.
2. Quita el fondo de cada foto en el equipo, con una de tres opciones (ADR 0014):
   - **Normal**, para la mayoría de las fotos;
   - **Rápido**, para equipos con poca memoria o cuando hay apuro;
   - **Máximo detalle**, para pelo y bordes finos en un computador.

   La página explica para qué sirve cada opción y cuánto tarda en promedio, sin nombrar modelos. Trae elegida la que conviene al equipo. Si una opción no encuentra el sujeto, la página sugiere probar con otra (ADR 0024).
3. Muestra el antes y el después con un deslizador que se usa con mouse, toque y teclado.
4. Deja elegir fondo transparente o de un color.
5. Descarga el resultado como PNG, a la resolución original.
6. Procesa un lote: una cola que avanza foto a foto y descarga todo.
7. Explica en simple la privacidad: nada sale del equipo, qué guarda el navegador, sin analytics ni cookies.
8. Deja borrar el modelo descargado.
9. Está en español (`/`) y en inglés (`/en/`), con un selector. Si el navegador usa el otro idioma, sugiere la otra versión sin redirigir (ADR 0019).
10. Tiene tema claro y oscuro, según el sistema y con selector.
11. Aparece en Google en español y en inglés: cada idioma tiene su URL, y el HTML llega con su texto sin esperar al JS (ADR 0019 y 0020). Detalle en `docs/specs/2026-11-29-seo.md`.

## Qué NO hace
- No sube fotos a ningún servidor ni guarda datos de nadie.
- No tiene cuentas, pagos ni límites de uso.
- No edita la foto (recortar, retocar, borrar objetos, cambiar el fondo por otra imagen).
- No tiene API, extensión ni app nativa.
- No mide a quien la usa: sin analytics, cookies ni servicios de errores.

## Metas medibles
- Página: JS y CSS iniciales ≤ 100 KB comprimidos, fuentes ≤ 60 KB, LCP ≤ 2,5 s, CLS ≤ 0,1, INP ≤ 200 ms, también durante un lote (ADR 0011).
- Accesibilidad: WCAG 2.2 AA (ADR 0012).
- SEO: Lighthouse SEO = 100 en `/` y en `/en/`, en la CI. Las dos URLs indexadas en Google Search Console, cada una en su idioma.
- Motor y modelo: descarga, rearmado, segundos por foto y RAM máxima de cada opción (ADR 0015). Las del celular de referencia se fijan al medir en uno real.
- Funciona en un celular clase Galaxy A06 (4 GB de RAM) y en un notebook de 8 GB.
