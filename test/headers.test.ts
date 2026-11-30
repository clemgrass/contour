import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  cspReportsMiddleware,
  headersFor,
  headersMiddleware,
  parseHeaders,
  previewRules,
  withReportUri,
} from '../scripts/headers.ts';

// La CSP de la ADR 0010, tal como la fija el spec del chequeo completo, con
// la política de Trusted Types `contour-worker` para el worker de
// composición (autorizada por el usuario, issue 38).
const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types svelte-trusted-html contour-worker default";

// Lo que Cloudflare debe servir según public/_headers. NEL y Report-To no
// están: Cloudflare los agrega en workers.dev y no se pueden quitar (ADR 0017).
const EXPECTED = new Map<string, string | null>([
  ['Content-Security-Policy', CSP],
  // Aislamiento para los hilos de ORT (ADR 0015).
  ['Cross-Origin-Opener-Policy', 'same-origin'],
  ['Cross-Origin-Embedder-Policy', 'require-corp'],
  ['Cross-Origin-Resource-Policy', 'same-origin'],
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

  it('caches the model chunks forever', () => {
    expect(headersFor(realRules(), '/modelo/c94f9646/abc.bin')).toEqual(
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

describe('headersMiddleware', () => {
  // Como en `vite preview`: el middleware corre antes que sirv, que pone sus
  // cabeceras después con setHeader o con writeHead.
  async function respond(
    rules: string,
    handler: Parameters<typeof createServer>[1],
  ): Promise<Headers> {
    const middleware = headersMiddleware(parseHeaders(rules));
    const server = createServer((req, res) => {
      middleware(req, res, () => handler?.(req, res));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const { port } = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${port}/`);
      await response.text();
      return response.headers;
    } finally {
      await new Promise((done) => server.close(done));
    }
  }

  it('sets the headers of the path', async () => {
    const headers = await respond('/*\n  X-A: 1\n', (_req, res) => res.end());
    expect(headers.get('x-a')).toBe('1');
  });

  it('removes a header added later with setHeader', async () => {
    const headers = await respond('/*\n  ! X-Gone\n', (_req, res) => {
      res.setHeader('X-Gone', '1');
      res.end();
    });
    expect(headers.get('x-gone')).toBeNull();
  });

  it('removes a header added later with writeHead', async () => {
    const headers = await respond('/*\n  ! X-Gone\n', (_req, res) => {
      res.writeHead(200, { 'x-gone': '1', 'x-kept': '2' });
      res.end();
    });
    expect(headers.get('x-gone')).toBeNull();
    expect(headers.get('x-kept')).toBe('2');
  });
});

// Solo en `vite preview`: la CSP manda sus violaciones, también las de los
// workers, a un endpoint local que leen los tests (spec del #50).
describe('CSP reports in vite preview', () => {
  it('adds report-uri once', () => {
    const once = withReportUri("default-src 'self'");
    expect(once).toBe("default-src 'self'; report-uri /__csp-report");
    expect(withReportUri(once)).toBe(once);
  });

  it('adds report-uri only to the CSP', () => {
    const rules = previewRules(
      parseHeaders(
        "/*\n  Content-Security-Policy: default-src 'self'\n  X-A: 1\n",
      ),
    );
    expect(headersFor(rules, '/')).toEqual(
      new Map([
        [
          'Content-Security-Policy',
          "default-src 'self'; report-uri /__csp-report",
        ],
        ['X-A', '1'],
      ]),
    );
  });

  async function serve() {
    const { middleware, reports } = cspReportsMiddleware();
    const server = createServer((req, res) => {
      middleware(req, res, () => {
        res.statusCode = 404;
        res.end();
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    return {
      url: `http://127.0.0.1:${port}`,
      reports,
      close: () => new Promise((done) => server.close(done)),
    };
  }

  it('collects reports and lists them', async () => {
    const server = await serve();
    try {
      const body = {
        'csp-report': { 'blocked-uri': 'https://example.invalid/x' },
      };
      const posted = await fetch(`${server.url}/__csp-report`, {
        method: 'POST',
        headers: { 'content-type': 'application/csp-report' },
        body: JSON.stringify(body),
      });
      expect(posted.status).toBe(204);
      const listed = await fetch(`${server.url}/__csp-reports`);
      expect(await listed.json()).toEqual([body['csp-report']]);
    } finally {
      await server.close();
    }
  });

  it('serves the probe worker as JavaScript', async () => {
    const server = await serve();
    try {
      const response = await fetch(`${server.url}/__csp-probe-worker.js`);
      expect(response.headers.get('content-type')).toMatch(/javascript/);
      expect(await response.text()).toContain(
        'example.invalid/contour-csp-probe',
      );
    } finally {
      await server.close();
    }
  });

  it('passes other requests through', async () => {
    const server = await serve();
    try {
      expect((await fetch(`${server.url}/otra`)).status).toBe(404);
    } finally {
      await server.close();
    }
  });
});
