import { describe, expect, it } from 'vitest';
import { LANGS } from './i18n';
import { BROWSER_HELP, LICENSES_PATH, privacyId, REPO_URL } from './privacy';

// Sección de privacidad (#75, docs/specs/2026-12-03-privacidad.md).

const SPANISH_HELP = /hl=es|\/es-es\/|\/es\//;

describe('privacyId', () => {
  it('names the anchor in the language of the page', () => {
    expect(privacyId('es')).toBe('privacidad');
    expect(privacyId('en')).toBe('privacy');
  });
});

describe('links', () => {
  it('points to the repository and the licenses file', () => {
    expect(REPO_URL).toBe('https://github.com/clemgrass/contour');
    expect(LICENSES_PATH).toBe('/licencias.txt');
  });
});

describe('BROWSER_HELP', () => {
  it('lists the seven browsers of the spec, in order', () => {
    expect(BROWSER_HELP.map((browser) => browser.name.en)).toEqual([
      'Chrome (computer)',
      'Edge',
      'Firefox',
      'Safari (Mac)',
      'Safari (iPhone)',
      'Chrome (Android)',
      'Samsung Internet',
    ]);
  });

  it.each(LANGS)('links official help over https (%s)', (lang) => {
    for (const browser of BROWSER_HELP) {
      expect(browser.help[lang], browser.name.en).toMatch(/^https:\/\//);
    }
  });

  it.each(LANGS)('writes paths with the arrow in the font (%s)', (lang) => {
    for (const browser of BROWSER_HELP) {
      expect(browser.path[lang], browser.name.en).toContain('→');
      expect(browser.path[lang], browser.name.en).not.toMatch(/[›⋮]/);
    }
  });

  it('links the help in the language of the page when it exists', () => {
    for (const browser of BROWSER_HELP) {
      if (browser.vendor === 'Samsung') {
        expect(browser.help.es).toBe(browser.help.en);
        continue;
      }
      expect(browser.help.es, browser.name.en).toMatch(SPANISH_HELP);
      expect(browser.help.en, browser.name.en).not.toMatch(SPANISH_HELP);
    }
  });

  it('says when the only way deletes every site', () => {
    const everySite = BROWSER_HELP.filter((browser) =>
      browser.path.en.includes('every site'),
    ).map((browser) => browser.name.en);
    expect(everySite).toEqual(['Safari (iPhone)', 'Samsung Internet']);
    for (const browser of BROWSER_HELP) {
      expect(browser.path.es.includes('todos los sitios')).toBe(
        browser.path.en.includes('every site'),
      );
    }
  });
});
