---
estado: aceptada
fecha: 2026-12-05
---
# 0026. La pregunta de guardar la calidad, más corta

Reemplaza el texto de la pregunta "¿Guardar la calidad?" de la ADR 0023. Lo demás de la ADR 0023 sigue igual.

## Contexto
La ADR 0023 fijó el texto de la pregunta. Después se le sumaron dos frases: una sobre usar Contour sin conexión (#53) y "También puedes borrarla en Privacidad" (#30). Quedó en unas 75 palabras, el bloque de texto más largo de la app. En el celular ocupa más alto que los botones de la foto, y termina con dos oraciones seguidas que empiezan con "También" (auditoría visual, #23).

La página de privacidad ya explica que el navegador puede borrar la calidad si le falta espacio.

## Opciones
- **Dejar el texto de la ADR 0023 y fundir solo las dos frases del final.**
  - Pro: no toca la ADR.
  - Contra: sigue siendo el texto más largo y repite lo de privacidad.
- **Acortarlo a lo que decide la persona:** qué gana si guarda, qué pasa si no, y dónde borrarla.
  - Pro: la mitad de largo.
  - Contra: la advertencia de que el navegador puede borrarla queda solo en la página de privacidad, y queda la palabra "normalmente" para no prometer de más.

## Decisión
El título no cambia. El cuerpo y la línea de borrar quedan así:

- es:
  > Si la guardas, normalmente no tendrás que descargarla de nuevo ({mb} MB) y podrás usar Contour sin conexión. Si no, se descarga en cada visita. Mientras decides, seguimos quitando el fondo.
  > Puedes borrarla en {privacy}.
- en:
  > If you save it, you usually won't need to download it again ({mb} MB), and you can use Contour offline. If not, it downloads on every visit. While you decide, we keep removing the background.
  > You can delete it in {privacy}.

## Consecuencias
- La advertencia de que el navegador puede borrar la calidad queda solo en la página de privacidad.

## Cómo se verifica
- Los tests de la pregunta encuentran el texto nuevo, en los dos idiomas.
