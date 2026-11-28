---
estado: aceptada
fecha: 2026-11-27
---
# 0003. Licencia MIT y regla de licencias para dependencias y modelos

## Contexto
La app es un regalo abierto y parte de un portafolio. Usa dependencias y un modelo de terceros, y el modelo tiene su propia licencia.

## Opciones
- **MIT.** Pro: corta, simple, la más común en npm; nadie tiene fricción para reutilizarla. Contra: alguien puede convertirla en un servicio cerrado de pago.
- **AGPL-3.0.** Pro: quien la ofrezca modificada como servicio debe publicar su código. Contra: espanta a quien quiera reutilizarla.
- **Apache-2.0.** Pro: concede patentes. Contra: más texto sin beneficio claro para esta app.

## Decisión
- Código bajo MIT.
- `THIRD_PARTY_LICENSES` con el aviso de cada dependencia distribuida, incluido el modelo si se sirve desde la infraestructura propia.
- Dependencias y modelos solo con licencia que permita uso comercial y sea compatible con MIT. Lo no comercial o sin licencia se descarta.

## Consecuencias
- La investigación del modelo verifica la licencia de cada candidato, incluido el `LICENSE` de BiRefNet_lite.
- Servir el modelo desde Cloudflare propio convierte al autor en distribuidor del modelo.

## Cómo se verifica
- `pnpm verify` compara `pnpm licenses list` contra la lista de licencias permitidas y falla si aparece otra.

## Fuentes (2026-11-27)
- https://choosealicense.com/licenses/
- https://huggingface.co/ZhengPeng7/BiRefNet/discussions/4 (BiRefNet figura como MIT; BiRefNet_lite sin línea de licencia, no verificado)
