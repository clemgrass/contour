import { afterEach, describe, expect, it } from 'vitest';
import { clearStoredModels, hasStoredModels, MODELS_DIR } from './stored';

// Lo guardado del modelo en OPFS, sin cargar el motor (#76,
// docs/specs/2026-12-04-boton-borrar.md). OPFS real de Chromium.

const opfs = () => navigator.storage.getDirectory();

async function writeModel() {
  const models = await (
    await opfs()
  ).getDirectoryHandle(MODELS_DIR, {
    create: true,
  });
  const folder = await models.getDirectoryHandle('v1', { create: true });
  const file = await folder.getFileHandle('a.bin', { create: true });
  const writable = await file.createWritable();
  await writable.write(new Uint8Array([1, 2, 3]));
  await writable.close();
}

afterEach(async () => {
  await (
    await opfs()
  )
    .removeEntry(MODELS_DIR, { recursive: true })
    .catch(() => {});
});

describe('stored models', () => {
  it('finds nothing and clears without failing when there is no folder', async () => {
    expect(await hasStoredModels()).toBe(false);
    await expect(clearStoredModels()).resolves.toBeUndefined();
  });

  it('finds the saved model and clears it', async () => {
    await writeModel();
    expect(await hasStoredModels()).toBe(true);
    await clearStoredModels();
    expect(await hasStoredModels()).toBe(false);
  });

  it('counts an empty folder as nothing stored', async () => {
    await (await opfs()).getDirectoryHandle(MODELS_DIR, { create: true });
    expect(await hasStoredModels()).toBe(false);
  });

  it('does nothing without OPFS', async () => {
    const none = () => Promise.resolve(null);
    expect(await hasStoredModels(none)).toBe(false);
    await expect(clearStoredModels(none)).resolves.toBeUndefined();
  });

  it('reports other errors when clearing', async () => {
    const broken = () =>
      Promise.reject(new DOMException('No', 'NotAllowedError'));
    await expect(clearStoredModels(broken)).rejects.toThrow('No');
  });
});
