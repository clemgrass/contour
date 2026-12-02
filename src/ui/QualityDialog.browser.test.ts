import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import QualityDialog from './QualityDialog.svelte';

// El diálogo de calidad (docs/specs/2026-12-02-cambiar-calidad.md): modal,
// y la elección se aplica solo con el botón.

let app: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (app) await unmount(app);
  app = undefined;
});

function open(redoName?: string) {
  const onchoose = vi.fn();
  const onclose = vi.fn();
  app = mount(QualityDialog, {
    target: document.body,
    props: {
      lang: 'es',
      recommended: 'normal',
      current: 'fast',
      redoName,
      onchoose,
      onclose,
    },
  });
  return { onchoose, onclose };
}

test('opens as a modal with the current quality checked', async () => {
  open();
  const dialog = page.getByRole('dialog', { name: 'Calidad' });
  await expect.element(dialog).toBeVisible();
  expect(document.querySelector('dialog')?.matches(':modal')).toBe(true);
  await expect
    .element(page.getByRole('radio', { name: /^Rápido/ }))
    .toBeChecked();
});

// El alto reservado para el aviso de Máximo detalle evita saltos en la
// pantalla vacía; en el diálogo solo dejaría un hueco.
test('leaves no empty note when there is no warning', async () => {
  open();
  await expect.element(page.getByRole('dialog')).toBeVisible();
  expect(document.querySelector('dialog p:empty')).toBeNull();
});

test('applies only with the button', async () => {
  const { onchoose, onclose } = open();
  await page.getByRole('radio', { name: /^Normal/ }).click();
  expect(onchoose).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Usar esta calidad' }).click();
  expect(onchoose).toHaveBeenCalledExactlyOnceWith('normal');
  await vi.waitFor(() => expect(onclose).toHaveBeenCalledOnce());
});

test('disables the button for the current quality', async () => {
  open();
  const apply = page.getByRole('button', { name: 'Usar esta calidad' });
  await expect.element(apply).toBeDisabled();
  await page.getByRole('radio', { name: /^Normal/ }).click();
  await expect.element(apply).toBeEnabled();
  await page.getByRole('radio', { name: /^Rápido/ }).click();
  await expect.element(apply).toBeDisabled();
});

test('Escape closes without choosing', async () => {
  const { onchoose, onclose } = open();
  await expect.element(page.getByRole('dialog')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(onclose).toHaveBeenCalledOnce());
  expect(onchoose).not.toHaveBeenCalled();
});

test('Cancelar closes without choosing', async () => {
  const { onchoose, onclose } = open();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await vi.waitFor(() => expect(onclose).toHaveBeenCalledOnce());
  expect(onchoose).not.toHaveBeenCalled();
});

test('redo mode names the photo', async () => {
  const { onchoose } = open('a.png');
  await expect
    .element(page.getByRole('dialog', { name: 'Rehacer “a.png” con…' }))
    .toBeVisible();
  await page.getByRole('radio', { name: /^Máximo detalle/ }).click();
  await page.getByRole('button', { name: 'Rehacer', exact: true }).click();
  expect(onchoose).toHaveBeenCalledExactlyOnceWith('detail');
});
