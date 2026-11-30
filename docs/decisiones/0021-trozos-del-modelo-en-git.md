---
estado: aceptada
fecha: 2026-11-30
---
# 0021. Los trozos del modelo se versionan en git

Completa la ADR 0016, que no dice de dónde salen los trozos en el build.

## Contexto
La ADR 0016 sirve el modelo en trozos de 24 MiB bajo `/modelo/`, como archivos estáticos del sitio. Son unos 95 MiB: los pesos de BiRefNet_lite (72,55 MiB), dos grafos (~0,5 MiB) y MODNet (~22,8 MiB). Salen de transformar los ONNX publicados con un script en Python (ADR 0014).

El deploy lo hace Workers Builds con `pnpm build` en cada merge (ADR 0001). El usuario no quiere Git LFS (2026-11-27).

## Opciones
- **A. Trozos en git.**
  - Pro: el build no depende de la red ni de Python; lo que se publica es lo que se revisó en el PR; es lo más simple.
  - Contra: el repo pasa de ~6 MB a ~100 MB, y cada cambio del modelo suma otros ~100 MB para siempre.
- **B. El build los genera:** baja los ONNX de Hugging Face y corre el script.
  - Pro: el repo queda liviano.
  - Contra: cada deploy baja ~400 MB y depende de Hugging Face; no está verificado que Workers Builds tenga Python.
- **C. Un release de GitHub con los trozos,** que el build baja y verifica por SHA-256.
  - Pro: el repo queda liviano.
  - Contra: el deploy depende de GitHub; un release para archivos se confunde con "sin versiones" (ADR 0002).

## Decisión
**A**, decidida por el usuario el 2026-11-30:
- Los trozos van en `public/modelo/`, sin Git LFS. Vite los copia a `dist/modelo/`.
- El manifiesto con los SHA-256 va en `src/model/manifest.json`.
- El script de transformación queda versionado en `scripts/model/`. Se corre a mano solo cuando cambia el modelo, y su salida se revisa en el PR.

## Consecuencias
- Clonar el repo baja ~100 MB. La CI hace un checkout de ese tamaño en cada corrida.
- **Cambiar el modelo** crea carpetas nuevas y borra las viejas del árbol, pero las viejas quedan en la historia. Si el repo pasa de ~1 GB, se vuelve a decidir.
- GitHub rechaza archivos de más de 100 MB y avisa sobre los de más de 50 MB. Los trozos pesan como máximo 24 MiB.

## Cómo se verifica
- `pnpm verify` falla si un archivo de `dist/modelo/` pasa de 25 MiB, si un trozo no coincide con el manifiesto o si un archivo armado no da su SHA-256.
- Correr de nuevo el script regenera los mismos archivos armados (mismo SHA-256).

## Fuentes (2026-11-30)
- https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
