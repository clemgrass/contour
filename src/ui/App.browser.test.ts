import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import App from './App.svelte';

test('renders the app title', async () => {
  const app = mount(App, { target: document.body });
  await expect
    .element(page.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Contour');
  await unmount(app);
});
