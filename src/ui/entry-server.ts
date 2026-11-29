import { render } from 'svelte/server';
import App from './App.svelte';
import type { Lang } from './i18n';
import { seoHead } from './seo';

// Entrada del build SSR (ADR 0020). La usa solo scripts/prerender.ts, en el
// build: nunca llega al navegador.

export { LANGS } from './i18n';
export { pagePath } from './seo';

export function renderPage(
  lang: Lang,
  origin: string,
): { head: string; body: string } {
  const { head, body } = render(App, { props: { lang } });
  return { head: seoHead(lang, origin) + head, body };
}
