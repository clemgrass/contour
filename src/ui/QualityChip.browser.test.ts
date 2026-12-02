import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import QualityChip from './QualityChip.svelte';

// El chip "Calidad: …" (docs/specs/2026-12-02-cambiar-calidad.md).

let app: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (app) await unmount(app);
  app = undefined;
});

test('names the quality and opens the dialog', async () => {
  const onopen = vi.fn();
  app = mount(QualityChip, {
    target: document.body,
    props: { lang: 'en', quality: 'detail', place: 'content', onopen },
  });
  const chip = page.getByRole('button', { name: 'Quality: Maximum detail' });
  await expect.element(chip).toHaveAttribute('aria-haspopup', 'dialog');
  await chip.click();
  expect(onopen).toHaveBeenCalledOnce();
});
