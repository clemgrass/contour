import { render } from 'svelte/server';
import App from './App.svelte';
import type { Lang } from './i18n';
import { seoHead } from './seo';
import { appLinks } from './web-manifest';

// Entrada del build SSR (ADR 0020). La usa solo scripts/prerender.ts, en el
// build: nunca llega al navegador.

export { LANGS } from './i18n';
export { pagePath } from './seo';
// El manifest de la app, uno por idioma (#72).
export { manifestPath, webManifest } from './web-manifest';

export function renderPage(
  lang: Lang,
  origin: string,
): { head: string; body: string } {
  const { head, body } = render(App, { props: { lang } });
  return {
    head: `${seoHead(lang, origin)}\n    ${appLinks(lang)}${head}`,
    body,
  };
}
