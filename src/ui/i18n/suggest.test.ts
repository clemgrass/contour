import { describe, expect, it } from 'vitest';
import { firstSupported, suggestedLang } from './suggest';

describe('firstSupported', () => {
  it('reads es-CL and EN-us', () => {
    expect(firstSupported(['es-CL'])).toBe('es');
    expect(firstSupported(['EN-us'])).toBe('en');
  });

  it("skips fr to find en in ['fr', 'en']", () => {
    expect(firstSupported(['fr', 'en'])).toBe('en');
  });

  it('does not take a language that only starts like one', () => {
    expect(firstSupported(['est', 'eng'])).toBeNull();
  });

  it('returns null for an empty list', () => {
    expect(firstSupported([])).toBeNull();
  });
});

describe('suggestedLang', () => {
  it('suggests English on / for an English browser', () => {
    expect(suggestedLang('es', ['en-US', 'es'], null)).toBe('en');
  });

  it('suggests Spanish on /en/ for a Spanish browser', () => {
    expect(suggestedLang('en', ['es-CL'], null)).toBe('es');
  });

  it('stays quiet for a Spanish browser on /', () => {
    expect(suggestedLang('es', ['es-CL', 'en'], null)).toBeNull();
  });

  it('stays quiet when the saved choice is the page language', () => {
    expect(suggestedLang('es', ['en-US'], 'es')).toBeNull();
  });

  it('still suggests when the saved choice is the other language', () => {
    expect(suggestedLang('es', ['en-US'], 'en')).toBe('en');
  });

  it("stays quiet for ['fr'] and []", () => {
    expect(suggestedLang('es', ['fr'], null)).toBeNull();
    expect(suggestedLang('en', [], null)).toBeNull();
  });
});
