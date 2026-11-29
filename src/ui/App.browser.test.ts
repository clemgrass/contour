import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import App from './App.svelte';

test('renders the Spanish heading', async () => {
  const app = mount(App, { target: document.body, props: { lang: 'es' } });
  await expect
    .element(page.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Quita el fondo de tus fotos.');
  await unmount(app);
});

test('renders the English heading', async () => {
  const app = mount(App, { target: document.body, props: { lang: 'en' } });
  await expect
    .element(page.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Remove the background from your photos.');
  await unmount(app);
});
