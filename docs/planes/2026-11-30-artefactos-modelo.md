# Artefactos del modelo: plan de implementación (issue 49)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** dejar en el sitio los trozos del modelo con su manifiesto, su licencia y el script que los genera, verificados en `pnpm verify`.

**Arquitectura:**
- `scripts/model/build-model.py` (Python, `uv run`) transforma, comprime y parte. Escribe `public/modelo/` y `src/model/manifest.json`.
- `src/model/` guarda los tipos del manifiesto y `unshuffle16`.
- `scripts/check-model.ts` revisa `dist/modelo/` contra el manifiesto.

**Herramientas:** Node 26 con `node:zlib` y `node:crypto`, Vitest; Python con onnx 1.23.2, onnxruntime 1.32.0 y numpy 2.5.5 vía PEP 723.

**Spec:** `docs/specs/2026-11-30-artefactos-modelo.md`. ADR 0021.

## Restricciones globales
- **Ningún archivo de `dist/` pasa de 25 MiB** (26.214.400 bytes). Los trozos pesan como máximo 24 MiB (25.165.824 bytes).
- **Sin dependencias nuevas de Node.** Las de Python van solo en el bloque PEP 723 del script.
- **El script lo corre el usuario,** con `systemd-run` y límite de memoria. Claude no corre `uv run`.
- **Nombres:**
  - carpeta = 8 primeros caracteres del SHA-256 del archivo armado;
  - trozo = 16 primeros caracteres de su SHA-256 + `.bin`.
- **Mensajes** de los chequeos en español. Identificadores en inglés.
- Los commits terminan con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Trozos en otro orden que el del manifiesto:** el archivo armado no da su SHA-256 y el chequeo falla. Test en la tarea 3.
2. **Un trozo cuyo nombre no es su SHA-256,** o una carpeta cuyo nombre no es el del archivo armado: rompería la caché `immutable`. Test en la tarea 3.
3. **Un modelo nuevo deja carpetas viejas en `public/modelo/`:** el script las borra y el chequeo las marca como sobrantes. Test en la tarea 3.
4. **Los grafos apuntan a los pesos externos con otro nombre u otro tamaño** que el que armará el #51: el script exige `location = "pesos.bin"` y que todo quepa en 2 × 89.236.116 bytes. Tarea 4.
5. **El último trozo de los pesos es más chico** y la suma no da el total: test del manifiesto real en la tarea 5.

---

### Tarea 1: documentos
- [ ] Commit `docs: ADR 0021, spec y plan de los artefactos del modelo` con la ADR 0021, la spec, este plan y `docs/preguntas-abiertas.md`.

### Tarea 2: tipos del manifiesto y `unshuffle16`

**Archivos:**
- Crear: `src/model/types.ts`, `src/model/shuffle.ts` y `src/model/shuffle.test.ts`.

**Interfaces:**
- Produce:
  - `type ModelEncoding = 'gzip' | 'gzip-shuffle16'`;
  - `interface ModelChunk { name: string; sha256: string; bytes: number }`;
  - `interface ModelFile { dir: string; sha256: string; bytes: number; encoding: ModelEncoding; chunks: ModelChunk[] }`;
  - `type ModelFileId = 'weights' | 'graph512' | 'graph1024' | 'modnet'`;
  - `interface ModelManifest { files: Record<ModelFileId, ModelFile>; qualities: Record<Quality, ModelFileId[]> }`, con `Quality` definido localmente como `'fast' | 'normal' | 'detail'` (`model` no importa `segmentation`);
  - `unshuffle16(bytes: Uint8Array): Uint8Array`: la entrada son todos los bytes bajos y después todos los altos; la salida los intercala `[b0, a0, b1, a1…]`. Lanza `RangeError` si el largo es impar.

- [ ] **Paso 1: tests que fallan** en `shuffle.test.ts`:
  - `unshuffle16(new Uint8Array([1, 2, 3, 10, 20, 30]))` → `[1, 10, 2, 20, 3, 30]`;
  - vacío → largo 0;
  - largo 3 → `RangeError`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/model`. Esperado: FALLA (no existe el módulo).
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: tipos del manifiesto del modelo y unshuffle16`.

### Tarea 3: chequeo de `dist/modelo/`

**Archivos:**
- Crear: `scripts/check-model.ts` y `test/check-model.test.ts`.

**Interfaces:**
- Consume: `ModelManifest`, `ModelFile` y `unshuffle16` de la tarea 2.
- Produce:
  - `MAX_FILE_BYTES = 25 * 2 ** 20`;
  - `checkModel(modelDir: string, manifest: ModelManifest): string[]`, que devuelve los problemas y `[]` si todo está bien;
  - cuando corre como CLI (como `check-size.ts`), lee `dist/modelo` y `src/model/manifest.json`, imprime los problemas y sale con 1 si hay alguno.

**Qué revisa, en orden:**
1. Cada archivo bajo `modelDir` pesa como máximo `MAX_FILE_BYTES`.
2. Cada trozo existe en `<dir>/<name>`, con su tamaño y su SHA-256, y `name === sha256.slice(0, 16) + '.bin'`.
3. `dir === sha256.slice(0, 8)` del archivo armado.
4. No hay archivos ni carpetas fuera del manifiesto, salvo `<dir>/LICENSE.txt`, y cada carpeta tiene uno.
5. Al concatenar los trozos en el orden del manifiesto, `gunzipSync` y, con `gzip-shuffle16`, `unshuffle16`, da `bytes` y `sha256`.

Si falta un trozo, no se intenta armar ese archivo.

- [ ] **Paso 1: tests que fallan.** Un helper del test arma en `mkdtemp` un `modelo/` chico con dos archivos: uno `gzip` en un trozo y uno `gzip-shuffle16` partido en 3 trozos. Devuelve el directorio y su manifiesto. Casos:
  - `passes a valid model dir` → `[]`;
  - `fails when a chunk changed`: un byte cambiado en un trozo; el resultado nombra ese trozo;
  - `fails when a chunk is missing`;
  - `fails when chunks are out of order`: se intercambian dos trozos en el manifiesto; el resultado dice que el archivo armado no coincide;
  - `fails when a chunk name is not its hash` y `fails when a dir is not the file hash`;
  - `fails on an extra file` y `fails on a stale dir`;
  - `fails when a dir has no LICENSE.txt`;
  - `fails on a file over 25 MiB`: un archivo de `MAX_FILE_BYTES + 1` bytes; el resultado lo nombra.
- [ ] **Paso 2:** `pnpm exec vitest run --project node test/check-model`. Esperado: FALLA (no existe el módulo).
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: chequeo de los trozos del modelo`.

### Tarea 4: script de transformación y artefactos

**Archivos:**
- Crear:
  - `scripts/model/build-model.py`;
  - `scripts/model/licenses/birefnet.txt` y `scripts/model/licenses/modnet.txt`: el texto de la licencia original más un párrafo "Modificaciones" (es/en) que describe la transformación de la ADR 0014;
  - lo que genera el script: `public/modelo/*/` y `src/model/manifest.json`.
- Modificar: `.gitignore` (suma `.cache/`) y `THIRD_PARTY_LICENSES`, que suma una sección para BiRefNet_lite (MIT) y otra para MODNet (Apache-2.0), con la URL de origen y el commit fijado.

**Fuentes, fijadas por commit:**

| Id | Repo | Commit | Archivo | SHA-256 |
|---|---|---|---|---|
| 1024 | `onnx-community/BiRefNet_lite-ONNX` | `de15b22ba131738a16dff04aab8bdf8dc32e3ac1` | `onnx/model.onnx` | `5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333` |
| 512 | `studioludens/birefnet-lite-512` | `962e67969ec6acec9c19fab76acee4f5e22e990c` | `onnx/model.onnx` | `1cb0fb360dadd15af77c639085d77a9df67db0c64315560c3de005f676345ac2` |
| modnet | `Xenova/modnet` | `fa2fa546052fba4c08921230a26cc69a333fca12` | `onnx/model.onnx` | `07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9` |

URL: `https://huggingface.co/<repo>/resolve/<commit>/<archivo>`.

**Qué hace el script:** los pasos 1 a 4 de la spec ("Script de transformación"). La transformación sigue "Transformaciones del modelo" de `docs/investigacion/2026-11-28-modelo.md`, pasos 1 a 3. Además:
- el grafo exportado guarda sus pesos fp32 como `location = "pesos.bin"`, con offsets contiguos en el orden de los initializers; `pesos16.bin` es ese mismo orden en fp16;
- comprueba lo del foco de revisión 4;
- muestra los SHA-256 armados y los compara con los del informe: `16b48004…`, `6880fc19…` y `c94f9646…`. Si no coinciden, lo avisa sin fallar;
- comprueba la equivalencia a 512 con onnxruntime (CPU) en dos imágenes sintéticas deterministas de 1×3×512×512: un degradado y un disco claro sobre fondo oscuro, normalizados como en el informe. Diferencia máxima de la salida con sigmoid ≤ 1e-4 con pesos fp32, e IoU con corte 0,5 ≥ 0,999 con pesos fp16. Si falla, sale con 1 sin escribir nada;
- gzip con `compresslevel=9` y `mtime=0`;
- `json.dumps(indent=2)` y un salto de línea al final. Después, Claude corre `pnpm exec prettier --write src/model/manifest.json`.

- [ ] **Paso 1:** escribir el script, las licencias y `.gitignore`.
- [ ] **Paso 2:** el usuario lo corre:
  `! systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=1G uv run scripts/model/build-model.py`.
  4 GB, porque el original de 512 llega a ~2 GB en onnxruntime.
  Esperado: sale con 0, muestra la diferencia máxima, la IoU y los SHA-256, y deja 4 carpetas en `public/modelo/`.
- [ ] **Paso 3:** `pnpm build && node scripts/check-model.ts`. Esperado: sin problemas.
- [ ] **Paso 4:** el usuario corre el script por segunda vez. Esperado: los mismos SHA-256 armados, y `git status` sin cambios en `public/modelo/`.
- [ ] **Paso 5:** commit `feat: trozos del modelo y script de transformación`. La salida del script va en el cuerpo del commit.

### Tarea 5: manifiesto real, caché y verificación

**Archivos:**
- Crear: `src/model/manifest.test.ts`.
- Modificar: `public/_headers`, `test/headers.test.ts` y `package.json` (`verify` suma `node scripts/check-model.ts` después de `scripts/check-size.ts`).

- [ ] **Paso 1: tests que fallan:**
  - `manifest.test.ts`:
    - en cada archivo, la suma de los `bytes` de sus trozos coincide con lo que dice el manifiesto;
    - cada trozo pesa como máximo 25.165.824 bytes, y todos menos el último pesan exactamente eso;
    - `qualities` solo nombra archivos que existen;
    - `normal` y `detail` comparten `weights`;
  - `headers.test.ts`: `/modelo/c94f9646/abc.bin` lleva `Cache-Control: public, max-age=31536000, immutable`, igual que el caso de `/assets/`.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/model test/headers`. Esperado: FALLA solo el de las cabeceras. Los del manifiesto pasan desde ya, porque prueban datos generados: se rompen a mano una vez para ver que muerden.
- [ ] **Paso 3:** la regla `/modelo/*` en `_headers`, con `! Cache-Control` como `/assets/*`, y `package.json`.
- [ ] **Paso 4:** `pnpm check` y después `pnpm verify` con el límite de memoria. Esperado: verde, con la salida de `check-model`.
- [ ] **Paso 5:** commit `feat: caché inmutable de los trozos y chequeo en verify`.
- [ ] **Paso 6:** revisión final con un revisor nuevo, y título y cuerpo del PR para el usuario. Sin captura de pantalla: este PR no toca la interfaz.
