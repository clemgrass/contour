import { LANGS, t, type Lang } from './i18n';

// Metadatos de SEO de cada página (docs/specs/2026-11-29-seo.md). Es un
// string que el prerender escribe en el <head>: Svelte no lo hidrata y nunca
// se inyecta con JS, así que no pasa por Trusted Types (ADR 0020).

const PATHS: Record<Lang, '/' | '/en/'> = { es: '/', en: '/en/' };

// `x-default` apunta a la versión en inglés (ADR 0019).
const DEFAULT_LANG: Lang = 'en';

export function pagePath(lang: Lang): '/' | '/en/' {
  return PATHS[lang];
}

// Imagen de la vista previa al compartir, una por idioma (scripts/og.ts).
export function ogImagePath(lang: Lang): '/og-es.png' | '/og-en.png' {
  return lang === 'es' ? '/og-es.png' : '/og-en.png';
}

// `origin` llega sin barra final.
export function pageUrl(lang: Lang, origin: string): string {
  return origin + pagePath(lang);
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

export function seoHead(lang: Lang, origin: string): string {
  const messages = t(lang);
  const url = pageUrl(lang, origin);
  const attr = escapeHtml;
  const metaTag = (kind: 'name' | 'property', key: string, value: string) =>
    `<meta ${kind}="${key}" content="${attr(value)}">`;
  const alternates = [
    ...LANGS.map((other) => [other, pageUrl(other, origin)] as const),
    ['x-default', pageUrl(DEFAULT_LANG, origin)] as const,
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
    `<title>${attr(messages.metaTitle)}</title>`,
    metaTag('name', 'description', messages.metaDescription),
    `<link rel="canonical" href="${attr(url)}">`,
    ...alternates,
    metaTag('property', 'og:type', 'website'),
    metaTag('property', 'og:site_name', 'Contour'),
    metaTag('property', 'og:title', messages.metaTitle),
    metaTag('property', 'og:description', messages.metaDescription),
    metaTag('property', 'og:url', url),
    metaTag('property', 'og:image', origin + ogImagePath(lang)),
    metaTag('property', 'og:image:width', '1200'),
    metaTag('property', 'og:image:height', '630'),
    metaTag('property', 'og:image:alt', messages.ogImageAlt),
    metaTag('name', 'twitter:card', 'summary_large_image'),
    `<script type="application/ld+json">${jsonLd(website)}</script>`,
  ].join('\n    ');
}
