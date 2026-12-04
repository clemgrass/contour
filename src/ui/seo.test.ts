import { describe, expect, it } from 'vitest';
import { escapeHtml, jsonLd, pagePath, pageUrl, seoHead } from './seo';

const ORIGIN = 'https://contour.example.workers.dev';

// Devuelve el `href` de cada <link> que calza con el selector de atributos.
function links(head: string, rel: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [tag] of head.matchAll(/<link\b[^>]*>/g)) {
    if (!tag.includes(`rel="${rel}"`)) continue;
    const href = /href="([^"]*)"/.exec(tag)?.[1] ?? '';
    const lang = /hreflang="([^"]*)"/.exec(tag)?.[1] ?? rel;
    found.set(lang, href);
  }
  return found;
}

function meta(head: string, key: string): string | undefined {
  const pattern = new RegExp(
    `<meta (?:name|property)="${key}" content="([^"]*)"`,
  );
  return pattern.exec(head)?.[1];
}

describe('pagePath and pageUrl', () => {
  it('puts Spanish at the root and English under /en/', () => {
    expect(pagePath('es')).toBe('/');
    expect(pagePath('en')).toBe('/en/');
    expect(pageUrl('en', ORIGIN)).toBe(`${ORIGIN}/en/`);
  });

  // Privacidad en su propia página (#80).
  it('puts the privacy page in each language', () => {
    expect(pagePath('es', 'privacy')).toBe('/privacidad/');
    expect(pagePath('en', 'privacy')).toBe('/en/privacy/');
    expect(pageUrl('es', ORIGIN, 'privacy')).toBe(`${ORIGIN}/privacidad/`);
  });
});

describe('seoHead of the privacy page', () => {
  it.each([
    ['es', `${ORIGIN}/privacidad/`, 'Privacidad · Contour'],
    ['en', `${ORIGIN}/en/privacy/`, 'Privacy · Contour'],
  ] as const)(
    'points to itself, with its own title (%s)',
    (lang, url, title) => {
      const head = seoHead(lang, ORIGIN, 'privacy');
      expect(links(head, 'canonical').get('canonical')).toBe(url);
      expect(meta(head, 'og:url')).toBe(url);
      expect(head).toContain(`<title>${title}</title>`);
      expect(meta(head, 'og:title')).toBe(title);
    },
  );

  it('lists the privacy pages as alternates, with x-default to English', () => {
    const expected = new Map([
      ['es', `${ORIGIN}/privacidad/`],
      ['en', `${ORIGIN}/en/privacy/`],
      ['x-default', `${ORIGIN}/en/privacy/`],
    ]);
    expect(links(seoHead('es', ORIGIN, 'privacy'), 'alternate')).toEqual(
      expected,
    );
  });

  it('has its own description and no app JSON-LD', () => {
    const head = seoHead('es', ORIGIN, 'privacy');
    expect(meta(head, 'description')).toMatch(
      /^Qué hace Contour con tus fotos/,
    );
    expect(head).not.toContain('application/ld+json');
  });
});

describe('seoHead', () => {
  it.each([
    ['es', `${ORIGIN}/`],
    ['en', `${ORIGIN}/en/`],
  ] as const)(
    'points canonical and og:url to the page itself (%s)',
    (lang, url) => {
      const head = seoHead(lang, ORIGIN);
      expect(links(head, 'canonical').get('canonical')).toBe(url);
      expect(meta(head, 'og:url')).toBe(url);
    },
  );

  it('lists the same hreflang trio on both pages, with x-default to /en/', () => {
    const expected = new Map([
      ['es', `${ORIGIN}/`],
      ['en', `${ORIGIN}/en/`],
      ['x-default', `${ORIGIN}/en/`],
    ]);
    expect(links(seoHead('es', ORIGIN), 'alternate')).toEqual(expected);
    expect(links(seoHead('en', ORIGIN), 'alternate')).toEqual(expected);
  });

  it('never points canonical to the other language', () => {
    expect(links(seoHead('en', ORIGIN), 'canonical').get('canonical')).not.toBe(
      `${ORIGIN}/`,
    );
  });

  it('writes the title, the description and the social tags of the page', () => {
    const head = seoHead('en', ORIGIN);
    expect(head).toContain(
      '<title>Remove Background from Photos Free, No Upload · Contour</title>',
    );
    expect(meta(head, 'description')).toMatch(/^Remove the background/);
    expect(meta(head, 'og:title')).toMatch(/^Remove Background/);
    expect(meta(head, 'og:type')).toBe('website');
    expect(meta(head, 'og:site_name')).toBe('Contour');
    expect(meta(head, 'twitter:card')).toBe('summary_large_image');
  });

  it.each([
    ['es', `${ORIGIN}/og-es.png`],
    ['en', `${ORIGIN}/og-en.png`],
  ] as const)('points og:image to the image of the page (%s)', (lang, url) => {
    expect(meta(seoHead(lang, ORIGIN), 'og:image')).toBe(url);
  });

  it('declares the image size and alt', () => {
    const head = seoHead('es', ORIGIN);
    expect(meta(head, 'og:image:width')).toBe('1200');
    expect(meta(head, 'og:image:height')).toBe('630');
    expect(meta(head, 'og:image:alt')).toBe(
      'Contour: quita el fondo de tus fotos en el navegador',
    );
  });

  it('writes the WebSite JSON-LD with the root URL', () => {
    const block = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(
      seoHead('en', ORIGIN),
    )?.[1];
    expect(JSON.parse(block ?? 'null')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Contour',
      url: `${ORIGIN}/`,
    });
  });
});

describe('escaping', () => {
  it('escapes quotes, ampersands and angle brackets', () => {
    expect(escapeHtml('a "b" & <c>')).toBe('a &quot;b&quot; &amp; &lt;c&gt;');
  });

  it('keeps </script> out of JSON-LD', () => {
    const text = jsonLd({ x: '</script><b>' });
    expect(text).not.toContain('</script>');
    expect(JSON.parse(text)).toEqual({ x: '</script><b>' });
  });
});
