import { describe, expect, it } from 'vitest';
import { LANGS, parseLang, t } from './index';

// Límites de la spec de SEO: más largo, Google lo corta en los resultados.
const MAX_TITLE = 60;
const MAX_DESCRIPTION = 160;

describe('messages', () => {
  it.each(LANGS)('keeps titles within 60 characters (%s)', (lang) => {
    expect(t(lang).metaTitle.length).toBeLessThanOrEqual(MAX_TITLE);
  });

  it.each(LANGS)('keeps descriptions within 160 characters (%s)', (lang) => {
    expect(t(lang).metaDescription.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
    expect(t(lang).privacyMetaDescription.length).toBeLessThanOrEqual(
      MAX_DESCRIPTION,
    );
    expect(t(lang).privacyMetaTitle.length).toBeLessThanOrEqual(MAX_TITLE);
  });

  it.each(LANGS)('has no empty message (%s)', (lang) => {
    for (const [key, value] of Object.entries(t(lang))) {
      expect(value.trim(), key).not.toBe('');
    }
  });

  it('lists Spanish first', () => {
    expect(LANGS).toEqual(['es', 'en']);
  });
});

describe('parseLang', () => {
  it('accepts es and en', () => {
    expect(parseLang('es')).toBe('es');
    expect(parseLang('en')).toBe('en');
  });

  it.each(['', 'ES', 'es-CL', 'fr'])('rejects "%s"', (value) => {
    expect(() => parseLang(value)).toThrow(`"${value}"`);
  });
});
