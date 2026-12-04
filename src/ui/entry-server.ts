import { render } from 'svelte/server';
import App from './App.svelte';
import PrivacyPage from './PrivacyPage.svelte';
import type { Lang } from './i18n';
import { seoHead, type Page } from './seo';
import { appLinks } from './web-manifest';

// Entrada del build SSR (ADR 0020). La usa solo scripts/prerender.ts, en el
// build: nunca llega al navegador.

export { LANGS } from './i18n';
export { PAGES, pagePath } from './seo';
// El manifest de la app, uno por idioma (#72).
export { manifestPath, webManifest } from './web-manifest';

export function renderPage(
  lang: Lang,
  origin: string,
  page: Page = 'home',
): { head: string; body: string } {
  const root = page === 'home' ? App : PrivacyPage;
  const { head, body } = render(root, { props: { lang } });
  return {
    head: `${seoHead(lang, origin, page)}\n    ${appLinks(lang)}${head}`,
    body,
  };
}
