import { LANGS, t, type Lang } from './i18n';

// Metadatos de SEO de cada página (docs/specs/2026-11-29-seo.md). Es un
// string que el prerender escribe en el <head>: Svelte no lo hidrata y nunca
// se inyecta con JS, así que no pasa por Trusted Types (ADR 0020).

// Las páginas del sitio: el inicio y la privacidad (#80).
export type Page = 'home' | 'privacy';
export const PAGES: readonly Page[] = ['home', 'privacy'];

const PATHS: Record<Page, Record<Lang, string>> = {
  home: { es: '/', en: '/en/' },
  privacy: { es: '/privacidad/', en: '/en/privacy/' },
};

// `x-default` apunta a la versión en inglés (ADR 0019).
const DEFAULT_LANG: Lang = 'en';

export function pagePath(lang: Lang, page: Page = 'home'): string {
  return PATHS[page][lang];
}

// Imagen de la vista previa al compartir, una por idioma (scripts/og.ts).
export function ogImagePath(lang: Lang): '/og-es.png' | '/og-en.png' {
  return lang === 'es' ? '/og-es.png' : '/og-en.png';
}

// `origin` llega sin barra final.
export function pageUrl(
  lang: Lang,
  origin: string,
  page: Page = 'home',
): string {
  return origin + pagePath(lang, page);
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// Con `<` escapado, ningún texto puede cerrar el <script> que lo contiene.
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}

export function seoHead(
  lang: Lang,
  origin: string,
  page: Page = 'home',
): string {
  const messages = t(lang);
  const url = pageUrl(lang, origin, page);
  const title =
    page === 'home' ? messages.metaTitle : messages.privacyMetaTitle;
  const description =
    page === 'home'
      ? messages.metaDescription
      : messages.privacyMetaDescription;
  const attr = escapeHtml;
  const metaTag = (kind: 'name' | 'property', key: string, value: string) =>
    `<meta ${kind}="${key}" content="${attr(value)}">`;
  const alternates = [
    ...LANGS.map((other) => [other, pageUrl(other, origin, page)] as const),
    ['x-default', pageUrl(DEFAULT_LANG, origin, page)] as const,
  ].map(
    ([hreflang, href]) =>
      `<link rel="alternate" hreflang="${hreflang}" href="${attr(href)}">`,
  );
  const website = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Contour',
    url: pageUrl('es', origin),
  };
  return [
    `<title>${attr(title)}</title>`,
    metaTag('name', 'description', description),
    `<link rel="canonical" href="${attr(url)}">`,
    ...alternates,
    metaTag('property', 'og:type', 'website'),
    metaTag('property', 'og:site_name', 'Contour'),
    metaTag('property', 'og:title', title),
    metaTag('property', 'og:description', description),
    metaTag('property', 'og:url', url),
    metaTag('property', 'og:image', origin + ogImagePath(lang)),
    metaTag('property', 'og:image:width', '1200'),
    metaTag('property', 'og:image:height', '630'),
    metaTag('property', 'og:image:alt', messages.ogImageAlt),
    metaTag('name', 'twitter:card', 'summary_large_image'),
    // El JSON-LD del sitio va solo en el inicio.
    ...(page === 'home'
      ? [`<script type="application/ld+json">${jsonLd(website)}</script>`]
      : []),
  ].join('\n    ');
}
