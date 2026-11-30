import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { checkModel, MAX_FILE_BYTES } from '../scripts/check-model.ts';
import type { ModelEncoding, ModelFile } from '../src/model/types.ts';

// Un `modelo/` chico con la misma forma que el real: un archivo `gzip` en un
// trozo y uno `gzip-shuffle16` en tres.

const sha256 = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

// Lo inverso de unshuffle16: todos los bytes bajos y después los altos.
function shuffle16(bytes: Uint8Array): Uint8Array {
  const half = bytes.length / 2;
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < half; i++) {
    out[i] = bytes[2 * i]!;
    out[half + i] = bytes[2 * i + 1]!;
  }
  return out;
}

// Bytes deterministas que gzip casi no comprime.
function noise(size: number, seed: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let state = seed;
  for (let i = 0; i < size; i++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    bytes[i] = state >>> 24;
  }
  return bytes;
}

function addFile(
  root: string,
  assembled: Uint8Array,
  encoding: ModelEncoding,
  chunkBytes: number,
): ModelFile {
  const sha = sha256(assembled);
  const dir = sha.slice(0, 8);
  mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, dir, 'LICENSE.txt'), 'MIT\n');
  const packed = gzipSync(
    encoding === 'gzip-shuffle16' ? shuffle16(assembled) : assembled,
  );
  const chunks = [];
  for (let at = 0; at < packed.length; at += chunkBytes) {
    const data = packed.subarray(at, at + chunkBytes);
    const chunkSha = sha256(data);
    const name = `${chunkSha.slice(0, 16)}.bin`;
    writeFileSync(join(root, dir, name), data);
    chunks.push({ name, sha256: chunkSha, bytes: data.length });
  }
  return { dir, sha256: sha, bytes: assembled.length, encoding, chunks };
}

// Los textos de licencia conocidos: cada LICENSE.txt tiene que ser uno.
const LICENSES = ['MIT\n'];

function fixture() {
  const root = join(mkdtempSync(join(tmpdir(), 'contour-model-')), 'modelo');
  const files = {
    graph: addFile(root, noise(3000, 1), 'gzip', 4096),
    weights: addFile(root, noise(6000, 2), 'gzip-shuffle16', 2500),
  };
  return { root, manifest: { files } };
}

describe('checkModel', () => {
  it('passes a valid model dir', () => {
    const { root, manifest } = fixture();
    expect(manifest.files.weights.chunks).toHaveLength(3);
    expect(checkModel(root, manifest, LICENSES)).toEqual([]);
  });

  it('fails when a chunk changed', () => {
    const { root, manifest } = fixture();
    const { dir, chunks } = manifest.files.weights;
    const chunk = chunks[1]!;
    const data = noise(chunk.bytes, 9);
    writeFileSync(join(root, dir, chunk.name), data);
    expect(checkModel(root, manifest, LICENSES).join('\n')).toContain(
      chunk.name,
    );
  });

  it('fails when a chunk is missing', () => {
    const { root, manifest } = fixture();
    const { dir, chunks } = manifest.files.weights;
    rmSync(join(root, dir, chunks[2]!.name));
    expect(checkModel(root, manifest, LICENSES).join('\n')).toMatch(
      new RegExp(`falta el trozo .*${chunks[2]!.name}`),
    );
  });

  it('fails when chunks are out of order', () => {
    const { root, manifest } = fixture();
    const chunks = manifest.files.weights.chunks;
    [chunks[1], chunks[2]] = [chunks[2]!, chunks[1]!];
    expect(checkModel(root, manifest, LICENSES).join('\n')).toMatch(
      /weights: el archivo armado no coincide/,
    );
  });

  it('fails when a chunk name is not its hash', () => {
    const { root, manifest } = fixture();
    const { dir, chunks } = manifest.files.graph;
    const chunk = chunks[0]!;
    renameSync(join(root, dir, chunk.name), join(root, dir, 'otro.bin'));
    chunk.name = 'otro.bin';
    expect(checkModel(root, manifest, LICENSES).join('\n')).toMatch(
      /graph: el trozo otro\.bin no se llama como su SHA-256/,
    );
  });

  it('fails when a dir is not the file hash', () => {
    const { root, manifest } = fixture();
    const file = manifest.files.graph;
    renameSync(join(root, file.dir), join(root, 'deadbeef'));
    file.dir = 'deadbeef';
    expect(checkModel(root, manifest, LICENSES).join('\n')).toMatch(
      /graph: la carpeta deadbeef no se llama como el SHA-256/,
    );
  });

  it('fails on an extra file', () => {
    const { root, manifest } = fixture();
    const dir = manifest.files.graph.dir;
    writeFileSync(join(root, dir, 'viejo.bin'), 'x');
    expect(checkModel(root, manifest, LICENSES)).toEqual([
      `${dir}/viejo.bin: sobra, no está en el manifiesto.`,
    ]);
  });

  it('fails on a stale dir', () => {
    const { root, manifest } = fixture();
    mkdirSync(join(root, '0badc0de'));
    writeFileSync(join(root, '0badc0de', 'LICENSE.txt'), 'MIT\n');
    expect(checkModel(root, manifest, LICENSES)).toEqual([
      '0badc0de/: sobra, no está en el manifiesto.',
    ]);
  });

  it('fails when a dir has no LICENSE.txt', () => {
    const { root, manifest } = fixture();
    const dir = manifest.files.weights.dir;
    rmSync(join(root, dir, 'LICENSE.txt'));
    expect(checkModel(root, manifest, LICENSES)).toEqual([
      `${dir}/: falta LICENSE.txt.`,
    ]);
  });

  it('fails on a file over 25 MiB', () => {
    const { root, manifest } = fixture();
    writeFileSync(join(root, 'grande.bin'), new Uint8Array(MAX_FILE_BYTES + 1));
    expect(checkModel(root, manifest, LICENSES)).toContain(
      `grande.bin: pesa ${MAX_FILE_BYTES + 1} bytes, más que el máximo de 25 MiB.`,
    );
  });
});

describe('checkModel, licenses and missing dirs', () => {
  it('fails when a LICENSE.txt is not one of the known licenses', () => {
    const { root, manifest } = fixture();
    const dir = manifest.files.graph.dir;
    writeFileSync(join(root, dir, 'LICENSE.txt'), '');
    expect(checkModel(root, manifest, LICENSES)).toEqual([
      `${dir}/LICENSE.txt: no es ninguna de las licencias de scripts/model/licenses/.`,
    ]);
  });

  it('reports a missing model dir instead of crashing', () => {
    const { manifest } = fixture();
    expect(checkModel('/no/existe/modelo', manifest, LICENSES)).toEqual([
      '/no/existe/modelo: no existe. ¿Corriste `pnpm build`?',
    ]);
  });
});
