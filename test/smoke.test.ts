import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { parseHeaders } from '../scripts/headers.ts';
import {
  parseArgs,
  runChecks,
  waitForCommit,
  type CheckResult,
  type WaitOptions,
} from '../scripts/smoke.ts';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const OLD = 'fedcba9876543210fedcba9876543210fedcba98';
const FAST: WaitOptions = {
  intervalMs: 10,
  timeoutMs: 300,
  requestTimeoutMs: 200,
};
const IMMUTABLE = 'public, max-age=31536000, immutable';

// Un `_headers` sintético con lo mismo que usa el real: una regla general,
// un `!` y una regla para los assets.
const RULES = parseHeaders(
  [
    '/*',
    '  X-A: 1',
    '  ! NEL',
    '/assets/*',
    `  Cache-Control: ${IMMUTABLE}`,
  ].join('\n'),
);

interface Route {
  status: number;
  headers?: Record<string, string>;
  body?: string;
  // Corta la conexión sin responder: el fetch del smoke lanza un error de red.
  destroy?: boolean;
}
type Routes = Record<string, Route | (() => Route)>;

// Un sitio que cumple todo: lo que Cloudflare debería servir.
function goodSite(): Routes {
  const assets =
    '<script type="module" src="/assets/app.js"></script>' +
    '<link rel="stylesheet" href="/assets/app.css">';
  const html = `<link rel="canonical" href="{origin}/">${assets}`;
  const htmlEn = `<link rel="canonical" href="{origin}/en/">${assets}`;
  return {
    '/': {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'x-a': '1' },
      body: html,
    },
    '/assets/app.js': {
      status: 200,
      headers: {
        'content-type': 'text/javascript',
        'x-a': '1',
        'cache-control': IMMUTABLE,
      },
      body: '',
    },
    '/assets/app.css': {
      status: 200,
      headers: {
        'content-type': 'text/css',
        'x-a': '1',
        'cache-control': IMMUTABLE,
      },
      body: '',
    },
    '/version.json': {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ commit: SHA }),
    },
    // Páginas por idioma y archivos para buscadores (ADR 0019,
    // docs/specs/2026-11-29-seo.md). `{origin}` es la URL del servidor.
    '/en/': {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'x-a': '1' },
      body: htmlEn,
    },
    '/en': { status: 307, headers: { location: '/en/' } },
    '/robots.txt': {
      status: 200,
      headers: { 'content-type': 'text/plain' },
      body: 'User-agent: *\nAllow: /\n\nSitemap: {origin}/sitemap.xml\n',
    },
    '/sitemap.xml': {
      status: 200,
      headers: { 'content-type': 'application/xml' },
      body: '<url><loc>{origin}/</loc></url><url><loc>{origin}/en/</loc></url>',
    },
  };
}

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((s) => new Promise((done) => s.close(done))),
  );
});

async function serve(routes: Routes): Promise<string> {
  let origin = '';
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const entry = routes[path];
    const route = typeof entry === 'function' ? entry() : entry;
    if (route?.destroy) {
      req.socket.destroy();
      return;
    }
    res.writeHead(route?.status ?? 404, route?.headers ?? {});
    res.end((route?.body ?? '').replaceAll('{origin}', origin));
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return origin;
}

// Una secuencia de respuestas; la última se repite.
function sequence(...routes: Route[]): () => Route {
  let i = 0;
  return () => routes[Math.min(i++, routes.length - 1)] as Route;
}

const version = (commit: string): Route => ({
  status: 200,
  body: JSON.stringify({ commit }),
});

const failures = (results: CheckResult[]) => results.filter((r) => !r.ok);

describe('waitForCommit', () => {
  it('resolves when the commit is served', async () => {
    const url = await serve(goodSite());
    await expect(waitForCommit(url, SHA, FAST)).resolves.toBeUndefined();
  });

  it('waits while an old commit is served', async () => {
    const url = await serve({
      '/version.json': sequence(version(OLD), version(OLD), version(SHA)),
    });
    await expect(waitForCommit(url, SHA, FAST)).resolves.toBeUndefined();
  });

  it('keeps polling after a network error, a 503 and invalid JSON', async () => {
    const url = await serve({
      '/version.json': sequence(
        { status: 0, destroy: true },
        { status: 503 },
        { status: 200, body: 'no es json' },
        version(SHA),
      ),
    });
    await expect(waitForCommit(url, SHA, FAST)).resolves.toBeUndefined();
  });

  it('times out with the last commit seen', async () => {
    const url = await serve({ '/version.json': version(OLD) });
    await expect(waitForCommit(url, SHA, FAST)).rejects.toThrow(OLD);
  });

  it('times out with the last error when nothing answers', async () => {
    const url = await serve({ '/version.json': { status: 503 } });
    await expect(waitForCommit(url, SHA, FAST)).rejects.toThrow(/503/);
  });

  it('frees the connection after an answer that is not 200', async () => {
    // Un cuerpo grande que el fetch no lee solo: si el smoke no lo descarta,
    // la conexión queda ocupada y cada consulta abre otra.
    const busy: Route = { status: 503, body: 'x'.repeat(512 * 1024) };
    const url = await serve({
      '/version.json': sequence(busy, busy, busy, version(SHA)),
    });
    let connections = 0;
    servers.at(-1)?.on('connection', () => connections++);
    await waitForCommit(url, SHA, FAST);
    expect(connections).toBe(1);
  });

  it('fails at once on a redirect and shows where it points', async () => {
    let requests = 0;
    const url = await serve({
      '/version.json': () => {
        requests++;
        return {
          status: 301,
          headers: { location: 'https://contour.example.test/version.json' },
        };
      },
    });
    await expect(waitForCommit(url, SHA, FAST)).rejects.toThrow(
      /301.*https:\/\/contour\.example\.test/,
    );
    expect(requests).toBe(1);
  });

  it('asks past caches', async () => {
    const url = await serve({ '/version.json': version(SHA) });
    let rawUrl = '';
    servers.at(-1)?.prependListener('request', (req) => {
      rawUrl = req.url ?? '';
    });
    await waitForCommit(url, SHA, FAST);
    expect(rawUrl).toMatch(/^\/version\.json\?t=\d+$/);
  });
});

describe('runChecks', () => {
  it('passes when everything is served as expected', async () => {
    const url = await serve(goodSite());
    const results = await runChecks(url, RULES, 200);
    expect(failures(results)).toEqual([]);
    // Revisó la página, los dos assets y los tres archivos que no se publican.
    expect(results.length).toBeGreaterThanOrEqual(6);
  });

  it('fails when a header is missing', async () => {
    const site = goodSite();
    site['/'] = { status: 200, headers: { 'content-type': 'text/html' } };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.detail).join('\n')).toMatch(/X-A/);
  });

  it('fails when NEL is present', async () => {
    const site = goodSite();
    const home = site['/'] as Route;
    home.headers = { ...home.headers, nel: '{"report_to":"cf-nel"}' };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.detail).join('\n')).toMatch(/NEL/);
  });

  it('fails with Cache-Control combined', async () => {
    const site = goodSite();
    const js = site['/assets/app.js'] as Route;
    js.headers = {
      ...js.headers,
      'cache-control': `public, max-age=0, must-revalidate, ${IMMUTABLE}`,
    };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(/assets\/app\.js/);
    expect(failed.map((f) => f.detail).join('\n')).toMatch(/Cache-Control/);
  });

  it('fails when index.html loads no script', async () => {
    const site = goodSite();
    site['/'] = {
      ...(site['/'] as Route),
      body: '<link rel="canonical" href="{origin}/"><p>sin scripts</p>',
    };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name)).toEqual(['index.html carga sus scripts']);
  });

  it('fails when _headers is served', async () => {
    const site = goodSite();
    site['/_headers'] = { status: 200, body: '/*' };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(/_headers/);
  });

  it('fails when an asset has the wrong content-type', async () => {
    const site = goodSite();
    const css = site['/assets/app.css'] as Route;
    css.headers = { ...css.headers, 'content-type': 'text/plain' };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.detail).join('\n')).toMatch(/text\/plain/);
  });

  it('fails when the page carries X-Robots-Tag', async () => {
    const site = goodSite();
    const en = site['/en/'] as Route;
    en.headers = { ...en.headers, 'x-robots-tag': 'noindex' };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.detail).join('\n')).toMatch(/noindex/);
  });

  it('fails when robots.txt lacks the sitemap of this origin', async () => {
    const site = goodSite();
    site['/robots.txt'] = {
      status: 200,
      body: 'Sitemap: https://otro.example.test/sitemap.xml\n',
    };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(/robots\.txt/);
  });

  it('fails when the sitemap lacks the English page', async () => {
    const site = goodSite();
    site['/sitemap.xml'] = { status: 200, body: '<loc>{origin}/</loc>' };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(/sitemap\.xml/);
  });

  it('fails when /en/ serves the Spanish page', async () => {
    const site = goodSite();
    site['/en/'] = { ...(site['/'] as Route) };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(
      /GET \/en\/ contiene .*canonical/,
    );
  });

  it('fails when the canonical points to another origin', async () => {
    const site = goodSite();
    const home = site['/'] as Route;
    home.body = (home.body ?? '').replace('{origin}', 'https://otro.test');
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(
      /GET \/ contiene .*canonical/,
    );
  });

  it('fails when /en/ does not answer 200', async () => {
    const site = goodSite();
    site['/en/'] = { status: 404 };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(/GET \/en\//);
  });

  it('fails when /en does not redirect to /en/', async () => {
    const site = goodSite();
    site['/en'] = { status: 200, body: '' };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.name).join('\n')).toMatch(/GET \/en →/);
  });

  it('fails when the page does not answer 200', async () => {
    const site = goodSite();
    site['/'] = { status: 500 };
    const failed = failures(await runChecks(await serve(site), RULES, 200));
    expect(failed.map((f) => f.detail).join('\n')).toMatch(/500/);
  });
});

describe('parseArgs', () => {
  it('accepts a URL and a commit, without the trailing slash', () => {
    expect(parseArgs(['https://contour.example.workers.dev/', SHA])).toEqual({
      baseUrl: 'https://contour.example.workers.dev',
      sha: SHA,
    });
  });

  it('rejects an empty URL and points to PRODUCTION_URL', () => {
    expect(() => parseArgs(['', SHA])).toThrow(/PRODUCTION_URL/);
  });

  it('rejects a short sha', () => {
    expect(() => parseArgs(['https://x.test', 'abc123'])).toThrow(
      /40 caracteres/,
    );
  });

  it('rejects an ftp URL', () => {
    expect(() => parseArgs(['ftp://x.test', SHA])).toThrow(/http/);
  });
});
