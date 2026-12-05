# Auditoría visual final: los cambios (#23)

Estado: aprobada por el usuario, 2026-12-05.

## Qué y por qué
La auditoría visual del #23 revisó la app contra la spec visual (`docs/specs/2026-11-29-diseno-visual.md`), con tres fuentes de criterio:
- `frontend-design` de Anthropic;
- las Web Interface Guidelines de Vercel (MIT);
- los prompts `audit`, `polish`, `quieter` y `distill` de Impeccable (Apache-2.0), leídos sin instalar.

Salieron 18 hallazgos (V1 a V18). El informe completo con capturas queda en `docs/investigacion/2026-12-05-auditoria-visual.md`.

**Decisión del usuario (2026-12-05):** se hacen los 18, en este PR, junto con la ADR 0025 y el release v1 (#71). El criterio es refinar, no rediseñar: quitar o ajustar antes que agregar.

## Los cambios
- **V1. Sin salto al elegir fotos.** La barra y los pasos no se pintan sin el marco de la foto: el marco se reserva desde el primer cuadro. En la grilla del lote, la vista ocupa su columna (`width: 100%`). Meta: CLS ≤ 0,1 en el flujo de elegir una foto y un lote de 3 en escritorio. Hoy da 0,13 y 0,138.
- **V2. El aviso de idioma no tapa lo enfocado.** `scroll-padding-bottom` con el alto del aviso. No cambia cuándo aparece.
- **V3. Damero en tema claro.** `--check-a` pasa a `#f5f5f7` (`--surface`) y `--check-b` a `#e8e8ed`, como ya hace el oscuro. Se actualiza la tabla de tokens de la spec visual.
- **V4. Foto vertical alineada con sus herramientas.** El ancho pasa de `.compare` a `.result`, y `.result` va centrado.
  - **Descartado (decisión del usuario, 2026-12-05).** Con una foto vertical, el bloque queda del ancho de la foto (unos 420 px) y "Empezar de nuevo" baja a otra fila. "Agregar fotos" y la pregunta tampoco se alinean con la foto. Queda como estaba.
- **V5. Un solo anillo de foco en "Otro color".** Se quita el del botón y queda el de la muestra.
- **V6. Lote terminado sin tinte azul.** Las filas del próximo guardado conservan el borde y pierden el tinte; la fila abierta vuelve a destacar.
- **V7. Sin tarjeta dentro de tarjeta.** En el celular, "¿Guardar la calidad?" se pinta después del bloque del lote, no dentro, igual que en escritorio.
- **V8. La pregunta "¿Guardar la calidad?" se acorta** a la mitad (ADR 0026, que reemplaza el texto de la ADR 0023).
- **V9. Un solo estilo de botón.** `.btn`, `.primary`, `.secondary` y `.ghost` se definen una vez en `base.css` y se borran las 12 copias.
  - Desactivado: opacidad 0,5 y cursor `not-allowed`.
  - Hover para todos, con `--dur-fast`.
  - `-webkit-tap-highlight-color: transparent`.
- **V10. "Agregar fotos" alineado con la columna**, sin perder el área táctil.
- **V11. Un solo nombre para la misma acción.** Con una sola foto, el error dice "Empezar de nuevo", como el resultado. "Quitar" queda solo dentro del lote.
- **V12. La fila del lote muestra el error de entrada corto:** solo la primera oración ("Formato no compatible.").
- **V13. Navegador no compatible:** el ícono de subir va en `--muted`.
- **V14. Sin borde en los avisos de la página** ("¿Guardar la calidad?", "No hay espacio" e "Instalar"). El aviso de idioma lo conserva, porque flota. Va después de V7.
- **V15. Sin sombra en los diálogos de escritorio**, como pide la spec.
- **V16. Tamaños dentro de la escala:**
  - Privacidad pasa de 13,5 a 14 px;
  - "Lote", de 22 a 24 px;
  - 12,5 px pasa a 13 px.
- **V17. Enlaces en `--link`**, como pide la spec.
- **V18. Detalles:**
  - el anillo de foco de los enlaces de texto con radio de 4 px;
  - el velo al arrastrar pasa del 88 % al 95 %;
  - la barra mini de la fila del lote en posición absoluta, para que la fila no crezca;
  - `theme-color` sigue al tema elegido con el botón, no solo al del sistema.

## Restricciones
- Sin elementos nuevos, sin dependencias, sin cambiar la CSP.
- El presupuesto de la ADR 0011 se mantiene: JS y CSS iniciales ≤ 100 KB, CLS ≤ 0,1. V9 debería bajar el CSS.
- Contraste WCAG 2.2 AA en los dos temas (los tests con axe).

## Cómo se verifica
- **V1:** un test e2e mide el CLS del flujo de elegir una foto y un lote de 3 en escritorio y exige ≤ 0,1. Antes del cambio falla.
- **Cada cambio con comportamiento** (V2, V7, V11, V12, V18 `theme-color`) lleva su test.
- **Los cambios solo de estilo se verifican con capturas** antes y después, en celular y escritorio, claro y oscuro.
- `pnpm verify` completo.
