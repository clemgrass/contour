import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import PhotoView from './PhotoView.svelte';
import type { BatchPhoto } from './batch.svelte';

// La vista de una foto mientras se abre: el marco se reserva con el tamaño
// del encabezado, y sin ese tamaño todavía no se pintan la barra ni los
// pasos (auditoría visual, V1). "Cancelar" está siempre.

let app: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (app) await unmount(app);
  app = undefined;
});

const noop = () => {};

function show(photo: Partial<BatchPhoto>, inBatch = false) {
  const full: BatchPhoto = {
    id: 1,
    name: 'a.png',
    status: 'opening',
    quality: 'normal',
    ownQuality: false,
    steps: [],
    step: 'segment',
    fraction: 0,
    progress: 0,
    thumb: null,
    preview: null,
    size: null,
    result: null,
    composedWith: null,
    composing: false,
    downloaded: false,
    ...photo,
  };
  app = mount(PhotoView, {
    target: document.body,
    props: {
      lang: 'es',
      photo: full,
      background: { kind: 'transparent' },
      inBatch,
      autofocus: false,
      onbackground: noop,
      ondownload: noop,
      onremove: noop,
      onretry: noop,
      onredo: noop,
      onredofast: noop,
      onadd: noop,
    },
  });
}

const cancel = () => page.getByRole('button', { name: 'Cancelar' });
const bar = () => page.getByRole('progressbar');

test('reserves the frame with the header size', async () => {
  show({ size: { width: 600, height: 400 } });
  await expect.element(bar()).toBeVisible();
  const canvas = document.querySelector('canvas');
  expect([canvas?.width, canvas?.height]).toEqual([600, 400]);
});

test('opening without a size shows Cancel but not the bar', async () => {
  show({ status: 'opening' });
  await expect.element(cancel()).toBeVisible();
  expect(document.querySelector('[role="progressbar"]')).toBeNull();
  expect(document.querySelector('canvas')).toBeNull();
});

// Una foto sola puede esperar en cola, por ejemplo detrás de la
// decodificación de una que se quitó: ahí se ve su barra, como antes.
test('a queued single photo shows its bar and Cancel', async () => {
  show({ status: 'queued' });
  await expect.element(bar()).toBeVisible();
  await expect.element(cancel()).toBeVisible();
});
