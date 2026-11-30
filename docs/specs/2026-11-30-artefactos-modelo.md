# Artefactos del modelo (issue 49)

## Qué y por qué
El motor real (#50, #51) necesita el modelo servido desde el mismo origen, en trozos verificables (ADR 0016). Este PR deja esos trozos en el sitio, con su manifiesto, su licencia y el script que los genera. Todavía no hay código que los use.

Parte 1 del #29. Decisión de fondo en la ADR 0021.

**Listo cuando:**
- los trozos están en `dist/modelo/`;
- `pnpm verify` los revisa contra el manifiesto;
- el script los regenera con el mismo SHA-256 armado.

**Fuera de alcance:** cargar, armar o usar el modelo en el navegador (#50 y #51).

**Antiobjetivos:**
- Un archivo de más de 25 MiB en `dist/` (Cloudflare lo rechaza).
- Publicar un trozo que no pase su SHA-256.
- Un modelo transformado que dé otra máscara que el original.
- Pesos sin su aviso de licencia.

## Decisiones del usuario
- (2026-11-30) El #29 se parte en seis PRs. Este es el primero.
- (2026-11-30) Los trozos se versionan en git, sin Git LFS (opción A, ADR 0021). El usuario aceptó la ADR, esta spec y la caché `immutable` de `/modelo/*` en `_headers`.

## Enfoques
Se consideraron tres fuentes para los trozos: git, generarlos en el build o un release de GitHub. El usuario eligió git (ADR 0021).

## Diseño

### Qué se publica
Una carpeta por archivo armado, con el nombre de los primeros 8 caracteres de su SHA-256:

| Archivo armado | Origen | Formato de los trozos |
|---|---|---|
| Pesos de BiRefNet_lite (`pesos16.bin`, 89.236.116 bytes) | Compartido por 512 y 1024 | fp16, byte shuffle, gzip -9, en trozos de 24 MiB |
| Grafo de 512 | `studioludens/birefnet-lite-512` | gzip -9, un trozo |
| Grafo de 1024 | `onnx-community/BiRefNet_lite-ONNX` | gzip -9, un trozo |
| MODNet (Rápido) | `Xenova/modnet` | el `.onnx` tal cual, gzip -9, un trozo |

- **Rápido es MODNet:** el autor de U²-Netp no confirmó la licencia de sus pesos (ADR 0014).
- **Cada trozo se llama `<sha16>.bin`,** con los primeros 16 caracteres de su SHA-256. Así un nombre nunca cambia de contenido y se puede guardar en caché para siempre.
- **Extensión `.bin`:** Cloudflare la sirve como `application/octet-stream`, sin comprimir ni descomprimir.
- **Cada carpeta lleva `LICENSE.txt`:**
  - el MIT de BiRefNet o el Apache-2.0 de MODNet;
  - qué se modificó (ADR 0014).

  `THIRD_PARTY_LICENSES` suma las mismas dos secciones.

### Manifiesto
`src/model/manifest.json`, generado por el script:

```json
{
  "files": {
    "weights": {
      "dir": "c94f9646",
      "sha256": "<del archivo armado>",
      "bytes": 89236116,
      "encoding": "gzip-shuffle16",
      "chunks": [{ "name": "<sha16>.bin", "sha256": "...", "bytes": 25165824 }]
    },
    "graph512": { "encoding": "gzip" },
    "graph1024": { "encoding": "gzip" },
    "modnet": { "encoding": "gzip" }
  },
  "qualities": {
    "fast": ["modnet"],
    "normal": ["graph512", "weights"],
    "detail": ["graph1024", "weights"]
  }
}
```

- Los grafos y MODNet tienen las mismas claves que `weights`. Se omiten arriba por espacio.
- `encoding` dice cómo pasar de los trozos al archivo armado:
  - `gzip`: concatenar y descomprimir;
  - `gzip-shuffle16`: además, deshacer el byte shuffle.
- `qualities` dice qué archivos baja cada calidad. De ahí sale el tamaño de descarga que muestra la interfaz.

### Script de transformación
`scripts/model/build-model.py`. Lleva sus dependencias con versión exacta en un bloque PEP 723, así que corre con `uv run`, sin un entorno aparte:
- `onnx==1.23.2` (Apache-2.0);
- `onnxruntime==1.32.0` (MIT);
- `numpy==2.5.5` (BSD-3-Clause).

Pasos:
1. **Baja los ONNX de origen** de Hugging Face, fijados por commit, a `.cache/modelo-fuentes/` (en `.gitignore`). Verifica sus SHA-256, que son los de `docs/investigacion/2026-11-28-modelo.md`. Si un archivo ya está y su SHA-256 coincide, no lo baja de nuevo.
2. **Transforma BiRefNet_lite** a 512 y a 1024, con los pasos 1 a 3 del informe:
   - quita los `Identity` de pesos;
   - pasa las 20 convoluciones deformables a `DeformConv` y sube el opset a 19;
   - deja los pesos fp32 como datos externos y los redondea a fp16.
3. **Comprueba el resultado:**
   - que los pesos de 512 y de 1024 son idénticos, porque se comparten;
   - que no queda ningún `Identity` de pesos y hay 20 `DeformConv`;
   - con onnxruntime, en dos imágenes sintéticas deterministas a 512, que la salida no cambia: el grafo nuevo con pesos fp32 da una diferencia máxima ≤ 1e-4 contra el original, y con pesos fp16 una IoU ≥ 0,999.

   A 1024 no se compara contra el original: ese necesita más de 5 GB.

   *Después de la revisión final (decisión de Claude):*
   - las salidas tienen que ser finitas;
   - al menos una imagen tiene que tener un sujeto (entre 1 % y 99 % de primer plano), porque con una máscara vacía la IoU da 1,0 sin medir nada;
   - el grafo de 1024 se ejecuta una vez con los pesos fp16 y tiene que encontrar el disco;
   - el script relee cada grafo y comprueba que sus pesos externos son float32, contiguos y suman el tamaño de `pesos.bin`.
4. **Comprime, parte y escribe** los trozos en `public/modelo/`, el manifiesto y los `LICENSE.txt`. Borra las carpetas de `public/modelo/` que ya no están en el manifiesto.

Lo corre el usuario, con un límite de memoria, porque instala paquetes de Python en la caché de `uv` y baja ~440 MB.

### SHA-256 esperados
- **El informe fijó los SHA-256 de los archivos armados.** El script intenta reproducirlos.
  - Si coinciden, mejor.
  - Si no (*decisión de Claude*), vale la comprobación del paso 3, y los SHA-256 nuevos quedan en el manifiesto. Un SHA-256 distinto no es un error: el informe no guardó su script, y el orden de los nodos cambia los bytes.
- **Los trozos comprimidos pueden variar** si cambia la versión de zlib. Lo que se tiene que reproducir es el archivo armado.

### Chequeo en `pnpm verify`
`scripts/check-model.ts`, después de `pnpm build`, sobre `dist/modelo/`:
- ningún archivo pasa de 25 MiB;
- cada trozo del manifiesto existe, con su tamaño y su SHA-256;
- no hay archivos fuera del manifiesto, salvo los `LICENSE.txt`, y cada carpeta tiene uno, igual a uno de `scripts/model/licenses/`;
- si `dist/modelo/` no existe, lo dice en vez de caerse;
- cada archivo armado da el tamaño y el SHA-256 del manifiesto, armado con `encoding`.

Deshacer el byte shuffle va en `src/model/shuffle.ts` (`unshuffle16`). *Decisión de Claude:* lo usan el chequeo ahora y el navegador en el #51, así que no se escribe dos veces.

### Zonas y herramientas
- `src/model/` guarda el manifiesto y `shuffle.ts`. `ui` no lo importa (dependency-cruiser ya lo prohíbe).
- `package.json`: `verify` suma `node scripts/check-model.ts`. No está en la lista de configuración protegida, pero cambia la verificación, así que lo cuento.
- **Caché de `/modelo/*`:** *aprobada por el usuario (2026-11-30):* `Cache-Control: public, max-age=31536000, immutable`, como `/assets/*`. Los nombres llevan el SHA-256, así que nunca cambian de contenido.

## Lo que queda para quien construya
- Los nombres internos del script.
- Cómo el script deja el manifiesto con el formato de Prettier.

## Cómo se verifica
- **Vitest (Node):**
  - `unshuffle16`: un caso conocido, uno vacío y uno de largo impar (error);
  - `check-model` con un `dist` de prueba armado en el test:
    - pasa;
    - falla con un trozo cambiado, un trozo que falta, trozos en otro orden, un nombre que no es su SHA-256, un archivo o una carpeta de más, una carpeta sin `LICENSE.txt` o con otra licencia, y un archivo de 25 MiB + 1 byte;
    - dice que falta `dist/modelo/` sin caerse;
  - el manifiesto real: todos los trozos menos el último pesan 24 MiB, cada nombre es su SHA-256, y `qualities` solo nombra archivos que existen.
- **`LICENSE.txt` va con caché `immutable`,** aunque su nombre no cambia con el texto (*decisión de Claude*). Una licencia que cambia sin que cambie el modelo es muy rara, y una regla aparte complica `_headers` y su lector.
- **`pnpm verify`** corre `check-model` sobre el `dist` real.
- **El script** muestra la diferencia máxima, la IoU y los SHA-256 armados. El resultado va al PR.
- **Sin test automático del script en Python** (*decisión de Claude*): sumar pytest a un proyecto en TypeScript por un script que se corre a mano cuesta más de lo que protege. Las comprobaciones del paso 3 hacen de test y fallan con código distinto de 0. Se declara en el PR.
