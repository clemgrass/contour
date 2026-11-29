import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headersFor, parseHeaders } from '../scripts/headers.ts';

// La CSP de la ADR 0010, tal como la fija el spec del chequeo completo.
const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types svelte-trusted-html";

// Lo que Cloudflare debe servir según public/_headers. NEL y Report-To no
// están: Cloudflare los agrega en workers.dev y no se pueden quitar (ADR 0017).
const EXPECTED = new Map<string, string | null>([
  ['Content-Security-Policy', CSP],
  ['Referrer-Policy', 'no-referrer'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
  ['X-Content-Type-Options', 'nosniff'],
]);

const realRules = () => parseHeaders(readFileSync('public/_headers', 'utf8'));

describe('parseHeaders and headersFor', () => {
  it('parses the real _headers file', () => {
    expect(headersFor(realRules(), '/')).toEqual(EXPECTED);
  });

  it('applies splat rules to nested paths', () => {
    expect(headersFor(realRules(), '/assets/index-abc.js')).toEqual(
      new Map([
        ...EXPECTED,
        ['Cache-Control', 'public, max-age=31536000, immutable'],
      ]),
    );
  });

  it('ignores comments and blank lines', () => {
    const rules = parseHeaders('# comentario\n\n/*\n  # otro\n  X-A: 1\n\n');
    expect(headersFor(rules, '/')).toEqual(new Map([['X-A', '1']]));
  });

  it('combines an exact path with the splat rule', () => {
    const rules = parseHeaders('/*\n  X-A: 1\n/exact\n  X-B: 2\n');
    expect(headersFor(rules, '/exact')).toEqual(
      new Map([
        ['X-A', '1'],
        ['X-B', '2'],
      ]),
    );
    expect(headersFor(rules, '/other')).toEqual(new Map([['X-A', '1']]));
  });

  it('joins a repeated header with a comma, like Cloudflare', () => {
    const rules = parseHeaders('/*\n  X-A: 1\n/b\n  X-A: 2\n');
    expect(headersFor(rules, '/b')).toEqual(new Map([['X-A', '1, 2']]));
  });

  it('detach removes an earlier value', () => {
    const rules = parseHeaders('/*\n  X-A: 1\n/b\n  ! X-A\n  X-A: 2\n');
    expect(headersFor(rules, '/b')).toEqual(new Map([['X-A', '2']]));
  });

  it('detach is case-insensitive', () => {
    const rules = parseHeaders('/*\n  x-a: 1\n/b\n  ! X-A\n');
    expect(headersFor(rules, '/b')).toEqual(new Map([['X-A', null]]));
  });

  it('applies the detaches of a rule before its values, like Cloudflare', () => {
    const rules = parseHeaders('/*\n  X-A: 1\n  ! X-A\n');
    expect(headersFor(rules, '/')).toEqual(new Map([['X-A', '1']]));
  });

  it('rejects a detach without the space Cloudflare requires', () => {
    expect(() => parseHeaders('/*\n  !NEL\n')).toThrow(/línea 2: .*"! Nombre"/);
  });

  it('detach of a header never set marks it absent', () => {
    const rules = parseHeaders('/*\n  ! NEL\n');
    expect(headersFor(rules, '/')).toEqual(new Map([['NEL', null]]));
  });

  it('rejects a header before any path', () => {
    expect(() => parseHeaders('  X-A: 1\n')).toThrow(/línea 1/);
  });

  it('rejects a malformed header line', () => {
    expect(() => parseHeaders('/*\n  sin-dos-puntos\n')).toThrow(/línea 2/);
  });

  it('rejects a detach without a name', () => {
    expect(() => parseHeaders('/*\n  !\n')).toThrow(
      /línea 2: falta el nombre de la cabecera después de "!"/,
    );
  });
});
