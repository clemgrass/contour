---
estado: aceptada
fecha: 2026-11-30
---
# 0024. Sin respaldo automático: una máscara vacía sugiere otra calidad

Reemplaza el "Respaldo automático" de la ADR 0014 y la descarga de Rápido en segundo plano de la ADR 0016.

## Contexto
La ADR 0014 dice que, si Normal o Máximo detalle devuelven una máscara vacía (menos del 0,2 % de píxeles en primer plano), la app corre Rápido en esa foto. Pasa en ~10 % de las fotos, y con eso la calidad de Normal sube de 0,928 a 0,937. Para tener el respaldo a mano, la ADR 0016 baja Rápido en segundo plano después de Normal.

Desde la ADR 0023, el modelo no se guarda si la persona no lo pide. Bajar Rápido siempre en segundo plano serían 24 MB más en cada visita, para usarlos en una foto de cada diez.

## Opciones
- **Bajar Rápido en segundo plano después de Normal** (ADR 0016).
  - Pro: respaldo inmediato.
  - Contra: 24 MB más en cada visita, aunque no se usen.
- **Bajar Rápido solo cuando una máscara sale vacía.**
  - Pro: no baja nada que no se use.
  - Contra: esa foto espera la descarga.
- **Sin respaldo: avisar y sugerir otra calidad.**
  - Pro: lo más simple; la persona decide.
  - Contra: esa foto no se recorta sola, y la calidad medida de Normal vuelve a 0,928.

## Decisión
Sin respaldo automático (decidido por el usuario el 2026-11-30):
- **Si cualquier calidad devuelve una máscara vacía** (menos del 0,2 % de los píxeles con alfa ≥ 128), la foto termina con el error `no-subject`.
- **El mensaje** sugiere probar con otra calidad:
  - es: "No encontramos un sujeto claro en esta foto. Prueba con otra calidad."
  - en: "We couldn't find a clear subject in this photo. Try another quality."
- **La acción** es "Quitar". Cuando llegue "Rehacer con…" (#46), suma "Rehacer con otra calidad".
- **Rápido nunca se baja en segundo plano.**

## Consecuencias
- **La spec de la app cambia:** `no-subject` pasa a ser "máscara vacía", sin "también con Rápido".
- **`pnpm eval` (#54)** mide Normal sin respaldo, contra 0,928.
- **Hasta que exista "Rehacer con…" (#46),** probar otra calidad significa empezar de nuevo con otra calidad elegida.

## Cómo se verifica
- Un test del motor: una máscara con menos del 0,2 % en primer plano da `no-subject`, y una con más, no.
- Playwright: una foto sin sujeto termina con el mensaje y sin bajar Rápido.
