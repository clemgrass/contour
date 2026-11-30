import { describe, expect, it } from 'vitest';
import {
  describeError,
  fillTemplate,
  outDirFor,
  PREVIEW_SITE_URL,
  resolveSiteUrl,
  robotsTxt,
  sitemapXml,
} from '../scripts/prerender.ts';

const TEMPLATE = [
  '<!doctype html>',
  '<html lang="es">',
  '<head><!--app-head--></head>',
  '<body><div id="app"><!--app-body--></div></body>',
  '</html>',
].join('\n');

describe('resolveSiteUrl', () => {
  it('strips the trailing slash', () => {
    expect(resolveSiteUrl({ SITE_URL: ' https://contour.example.dev/ ' })).toBe(
      'https://contour.example.dev',
    );
  });

  it('defaults to localhost:4173 outside Workers Builds', () => {
    expect(resolveSiteUrl({})).toBe('http://localhost:4173');
    expect(resolveSiteUrl({ SITE_URL: '' })).toBe('http://localhost:4173');
  });

  it('fails on the production branch without SITE_URL', () => {
    const main = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' };
    expect(() => resolveSiteUrl(main)).toThrow(/SITE_URL/);
    expect(() => resolveSiteUrl({ ...main, SITE_URL: ' ' })).toThrow(/README/);
  });

  it('fails in Workers Builds when the branch is unknown', () => {
    expect(() => resolveSiteUrl({ WORKERS_CI: '1' })).toThrow(/SITE_URL/);
    expect(() =>
      resolveSiteUrl({ WORKERS_CI: '1', WORKERS_CI_BRANCH: '' }),
    ).toThrow(/SITE_URL/);
  });

  // Cloudflare no pasa las variables de build a las ramas que no son de
  // producción (cloudflare/developer-platform#94).
  it('uses contour.invalid on a preview branch without SITE_URL', () => {
    expect(
      resolveSiteUrl({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'feat/x' }),
    ).toBe(PREVIEW_SITE_URL);
    expect(PREVIEW_SITE_URL).toBe('https://contour.invalid');
  });

  it('uses SITE_URL on a preview branch when it is set', () => {
    expect(
      resolveSiteUrl({
        WORKERS_CI: '1',
        WORKERS_CI_BRANCH: 'feat/x',
        SITE_URL: 'https://contour.example.dev',
      }),
    ).toBe('https://contour.example.dev');
  });

  it.each([
    'https://contour.example.dev/app',
    'https://contour.example.dev/?a=1',
    'https://contour.example.dev/#x',
    'ftp://contour.example.dev',
    'contour.example.dev',
  ])('rejects %s', (value) => {
    expect(() => resolveSiteUrl({ SITE_URL: value })).toThrow(/SITE_URL/);
  });
});

describe('fillTemplate', () => {
  it('sets the language and fills head and body', () => {
    const html = fillTemplate(TEMPLATE, 'en', {
      head: '<title>T</title>',
      body: '<h1>H</h1>',
    });
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<head><title>T</title></head>');
    expect(html).toContain('<div id="app"><h1>H</h1></div>');
    expect(html).not.toContain('<!--app-');
  });

  it("keeps $& and $' in the body as written", () => {
    const html = fillTemplate(TEMPLATE, 'es', {
      head: '<title>$&</title>',
      body: "<p>$&$'$`</p>",
    });
    expect(html).toContain("<p>$&$'$`</p>");
    expect(html).toContain('<title>$&</title>');
  });

  it.each([
    ['without the lang attribute', TEMPLATE.replace(' lang="es"', '')],
    ['without the head marker', TEMPLATE.replace('<!--app-head-->', '')],
    ['without the body marker', TEMPLATE.replace('<!--app-body-->', '')],
    ['with a repeated marker', `${TEMPLATE}<!--app-body-->`],
  ])('fails %s', (_, template) => {
    expect(() => fillTemplate(template, 'es', { head: '', body: '' })).toThrow(
      /index\.html/,
    );
  });
});

describe('robotsTxt', () => {
  it('allows everything and points to the sitemap', () => {
    expect(robotsTxt('https://contour.example.dev')).toBe(
      [
        'User-agent: *',
        'Allow: /',
        '',
        'Sitemap: https://contour.example.dev/sitemap.xml',
        '',
      ].join('\n'),
    );
  });
});

describe('sitemapXml', () => {
  it('lists each URL without lastmod', () => {
    expect(
      sitemapXml([
        'https://contour.example.dev/',
        'https://contour.example.dev/en/',
      ]),
    ).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url><loc>https://contour.example.dev/</loc></url>',
        '  <url><loc>https://contour.example.dev/en/</loc></url>',
        '</urlset>',
        '',
      ].join('\n'),
    );
  });

  it('escapes & in a URL', () => {
    expect(sitemapXml(['https://a.dev/?x=1&y=2'])).toContain(
      '<loc>https://a.dev/?x=1&amp;y=2</loc>',
    );
  });
});

describe('describeError', () => {
  it('keeps the stack, so a build log shows the file and line', () => {
    const error = new Error('window is not defined');
    expect(describeError(error)).toBe(error.stack);
    expect(describeError(error)).toContain('prerender.test.ts');
  });

  it('prints what was thrown when it is not an Error', () => {
    expect(describeError('texto')).toBe('texto');
  });
});

describe('outDirFor', () => {
  it('writes production to dist and e2e apart', () => {
    expect(outDirFor(undefined)).toBe('dist');
    expect(outDirFor('production')).toBe('dist');
    expect(outDirFor('e2e')).toBe('node_modules/.contour-e2e');
  });

  it('rejects an unknown mode', () => {
    expect(() => outDirFor('staging')).toThrow(/staging/);
  });
});
