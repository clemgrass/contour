import { describe, expect, it } from 'vitest';
import { saveOne, type SaveOneDeps } from './save-one';

// Guardar una sola foto (decisión del usuario, 2026-11-30): en el celular,
// el menú de compartir, igual que "Guardar todo"; si no, la descarga.

function fakeDeps(options: { canShare: boolean; shareError?: string }) {
  const shared: File[][] = [];
  const downloaded: string[] = [];
  const deps: SaveOneDeps = {
    canShare: () => options.canShare,
    share: (files) => {
      shared.push(files);
      return options.shareError
        ? Promise.reject(new DOMException('fake', options.shareError))
        : Promise.resolve();
    },
    download: (_blob, name) => downloaded.push(name),
  };
  return { deps, shared, downloaded };
}

const png = new Blob([new Uint8Array([137, 80, 78, 71])], {
  type: 'image/png',
});

describe('saveOne', () => {
  it('opens the share menu with one PNG when it can share', async () => {
    const { deps, shared, downloaded } = fakeDeps({ canShare: true });
    expect(await saveOne(png, 'foto-sin-fondo.png', deps)).toBe('saved');
    expect(shared).toHaveLength(1);
    expect(shared[0]?.map((file) => [file.name, file.type])).toEqual([
      ['foto-sin-fondo.png', 'image/png'],
    ]);
    expect(downloaded).toEqual([]);
  });

  it('downloads when it cannot share', async () => {
    const { deps, shared, downloaded } = fakeDeps({ canShare: false });
    expect(await saveOne(png, 'foto-sin-fondo.png', deps)).toBe('saved');
    expect(shared).toEqual([]);
    expect(downloaded).toEqual(['foto-sin-fondo.png']);
  });

  it('does nothing when the menu is closed', async () => {
    const { deps, downloaded } = fakeDeps({
      canShare: true,
      shareError: 'AbortError',
    });
    expect(await saveOne(png, 'foto-sin-fondo.png', deps)).toBe('aborted');
    expect(downloaded).toEqual([]);
  });

  it('reports a failed share without downloading on its own', async () => {
    const { deps, downloaded } = fakeDeps({
      canShare: true,
      shareError: 'NotAllowedError',
    });
    expect(await saveOne(png, 'foto-sin-fondo.png', deps)).toBe('share-failed');
    expect(downloaded).toEqual([]);
  });
});
