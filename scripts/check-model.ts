import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { unshuffle16 } from '../src/model/shuffle.ts';
import type { ModelFile } from '../src/model/types.ts';

// Revisa los trozos del modelo en `dist/modelo/` contra el manifiesto (ADR
// 0016, 0021; docs/specs/2026-11-30-artefactos-modelo.md). Devuelve los
// problemas encontrados; una lista vacía es que todo está bien.

// Cloudflare no sirve archivos estáticos de más de 25 MiB.
export const MAX_FILE_BYTES = 25 * 2 ** 20;

const LICENSE = 'LICENSE.txt';

const sha256 = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

function assemble(file: ModelFile, chunks: Uint8Array[]): Uint8Array {
  const packed = gunzipSync(Buffer.concat(chunks));
  return file.encoding === 'gzip-shuffle16' ? unshuffle16(packed) : packed;
}

function checkFile(modelDir: string, id: string, file: ModelFile): string[] {
  const problems: string[] = [];
  const chunks: Uint8Array[] = [];
  for (const chunk of file.chunks) {
    if (chunk.name !== `${chunk.sha256.slice(0, 16)}.bin`) {
      problems.push(
        `${id}: el trozo ${chunk.name} no se llama como su SHA-256.`,
      );
    }
    let data: Uint8Array;
    try {
      data = readFileSync(join(modelDir, file.dir, chunk.name));
    } catch {
      problems.push(`${id}: falta el trozo ${file.dir}/${chunk.name}.`);
      continue;
    }
    if (data.length !== chunk.bytes || sha256(data) !== chunk.sha256) {
      problems.push(
        `${id}: el trozo ${file.dir}/${chunk.name} no coincide con el manifiesto (tamaño o SHA-256).`,
      );
    }
    chunks.push(data);
  }
  if (file.dir !== file.sha256.slice(0, 8)) {
    problems.push(
      `${id}: la carpeta ${file.dir} no se llama como el SHA-256 del archivo armado.`,
    );
  }
  // Sin todos los trozos no hay nada que armar.
  if (chunks.length !== file.chunks.length) return problems;
  let assembled: Uint8Array;
  try {
    assembled = assemble(file, chunks);
  } catch (error) {
    problems.push(
      `${id}: el archivo armado no coincide con el manifiesto (no se pudo armar: ${(error as Error).message}).`,
    );
    return problems;
  }
  if (assembled.length !== file.bytes || sha256(assembled) !== file.sha256) {
    problems.push(
      `${id}: el archivo armado no coincide con el manifiesto (tamaño o SHA-256).`,
    );
  }
  return problems;
}

// `licenses` son los textos de scripts/model/licenses/: cada LICENSE.txt
// tiene que ser uno de ellos, no solo existir.
export function checkModel(
  modelDir: string,
  manifest: { files: Record<string, ModelFile> },
  licenses: readonly string[],
): string[] {
  if (!existsSync(modelDir)) {
    return [`${modelDir}: no existe. ¿Corriste \`pnpm build\`?`];
  }
  const problems: string[] = [];
  const files = Object.entries(manifest.files);

  for (const path of walk(modelDir)) {
    const size = statSync(path).size;
    if (size > MAX_FILE_BYTES) {
      problems.push(
        `${relative(modelDir, path)}: pesa ${size} bytes, más que el máximo de 25 MiB.`,
      );
    }
  }

  for (const [id, file] of files)
    problems.push(...checkFile(modelDir, id, file));

  // Lo que sobra: carpetas o archivos que el manifiesto no nombra.
  const expected = new Map<string, Set<string>>();
  for (const [, file] of files) {
    const names = expected.get(file.dir) ?? new Set([LICENSE]);
    for (const chunk of file.chunks) names.add(chunk.name);
    expected.set(file.dir, names);
  }
  for (const entry of readdirSync(modelDir, { withFileTypes: true })) {
    const names = expected.get(entry.name);
    if (!entry.isDirectory()) {
      problems.push(`${entry.name}: sobra, no está en el manifiesto.`);
    } else if (!names) {
      problems.push(`${entry.name}/: sobra, no está en el manifiesto.`);
    } else {
      const present = readdirSync(join(modelDir, entry.name));
      for (const name of present) {
        if (!names.has(name)) {
          problems.push(
            `${entry.name}/${name}: sobra, no está en el manifiesto.`,
          );
        }
      }
      if (!present.includes(LICENSE)) {
        problems.push(`${entry.name}/: falta ${LICENSE}.`);
      } else {
        const text = readFileSync(join(modelDir, entry.name, LICENSE), 'utf8');
        if (!licenses.includes(text)) {
          problems.push(
            `${entry.name}/${LICENSE}: no es ninguna de las licencias de scripts/model/licenses/.`,
          );
        }
      }
    }
  }
  return problems;
}

if (import.meta.main) {
  const manifest = JSON.parse(
    readFileSync('src/model/manifest.json', 'utf8'),
  ) as { files: Record<string, ModelFile> };
  const licenses = readdirSync('scripts/model/licenses').map((name) =>
    readFileSync(join('scripts/model/licenses', name), 'utf8'),
  );
  const problems = checkModel('dist/modelo', manifest, licenses);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
  const count = Object.values(manifest.files).reduce(
    (sum, file) => sum + file.chunks.length,
    0,
  );
  console.log(
    `Modelo: ${count} trozos y ${Object.keys(manifest.files).length} archivos armados coinciden con el manifiesto.`,
  );
}
