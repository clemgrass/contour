import { readFileSync } from 'node:fs';
import { initialAssets } from './check-size.ts';
import { headersFor, parseHeaders, type HeaderRule } from './headers.ts';

// Smoke de un deploy (ADR 0001 y 0010): espera a que la URL sirva el commit
// dado (version.json) y revisa la página, sus assets y sus cabeceras contra
// public/_headers. Corre con Node sin node_modules: solo importa módulos de
// Node y archivos de scripts/.
// Uso: node scripts/smoke.ts <url-base> <sha>

const COMMIT = /^[0-9a-f]{40}$/;

export interface WaitOptions {
  intervalMs: number;
  timeoutMs: number;
  requestTimeoutMs: number;
}

// Workers Builds tarda unos minutos en compilar y desplegar.
export const DEFAULT_WAIT: WaitOptions = {
  intervalMs: 15_000,
  timeoutMs: 600_000,
  requestTimeoutMs: 10_000,
};

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

// Archivos que están en dist/ pero Cloudflare no debe servir.
const NOT_PUBLISHED = ['/_headers', '/.assetsignore', '/.vite/license.json'];

const HTML = /^text\/html\b/;

const CONTENT_TYPES: Record<string, RegExp> = {
  '.js': /^(text|application)\/javascript\b/,
  '.css': /^text\/css\b/,
};

export function parseArgs(argv: string[]): { baseUrl: string; sha: string } {
  const [rawUrl = '', sha = ''] = argv;
  if (rawUrl.trim() === '') {
    throw new Error(
      'Falta la URL. En GitHub sale de la variable PRODUCTION_URL ' +
        '(Settings > Secrets and variables > Actions > Variables). ' +
        'Uso: node scripts/smoke.ts <url-base> <sha>',
    );
  }
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`URL inválida: "${rawUrl}"`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`La URL tiene que ser http o https: "${rawUrl}"`);
  }
  if (!COMMIT.test(sha)) {
    throw new Error(
      `El commit tiene que tener 40 caracteres hexadecimales en minúscula: "${sha}"`,
    );
  }
  return { baseUrl: rawUrl.replace(/\/+$/, ''), sha };
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // El fetch de Node envuelve el error de red en `cause`.
  const cause = error.cause instanceof Error ? `: ${error.cause.message}` : '';
  return `${error.message}${cause}`;
}

// Pide sin pasar por cachés: el parámetro cambia en cada consulta y la
// cabecera le pide a cualquier intermediario que revalide.
function get(url: string, timeoutMs: number): Promise<Response> {
  return fetch(url, {
    headers: { 'cache-control': 'no-cache' },
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
}

class RedirectError extends Error {}

export async function waitForCommit(
  baseUrl: string,
  sha: string,
  options: WaitOptions,
): Promise<void> {
  const deadline = Date.now() + options.timeoutMs;
  let last: string;
  for (;;) {
    try {
      const response = await get(
        `${baseUrl}/version.json?t=${Date.now()}`,
        options.requestTimeoutMs,
      );
      if (response.status === 200) {
        const data = (await response.json()) as { commit?: unknown };
        if (data.commit === sha) return;
        last = `sirve el commit ${String(data.commit)}`;
      } else {
        // Se lee el cuerpo para que la conexión vuelva al pool y se reutilice.
        await response.text();
        // Una redirección no se arregla esperando: casi siempre es una URL
        // http que debería ser https.
        if (response.status >= 300 && response.status < 400) {
          throw new RedirectError(
            `version.json respondió HTTP ${response.status} hacia ${response.headers.get('location') ?? '(sin Location)'}: revisa la URL`,
          );
        }
        last = `version.json respondió HTTP ${response.status}`;
      }
    } catch (error) {
      if (error instanceof RedirectError) throw error;
      // Red caída, tiempo agotado o JSON inválido: todavía no está.
      last = describeError(error);
    }
    if (Date.now() + options.intervalMs > deadline) {
      throw new Error(
        `${baseUrl} no sirvió ${sha} en ${options.timeoutMs / 1000} s. Último estado: ${last}`,
      );
    }
    await new Promise((done) => setTimeout(done, options.intervalMs));
  }
}

function headerProblems(
  rules: HeaderRule[],
  path: string,
  headers: Headers,
): string[] {
  const problems: string[] = [];
  for (const [name, expected] of headersFor(rules, path)) {
    const actual = headers.get(name);
    if (expected === null && actual !== null) {
      problems.push(`${name} no debía venir y vino "${actual}"`);
    } else if (expected !== null && actual !== expected) {
      problems.push(
        `${name}: se esperaba "${expected}" y llegó ${actual === null ? 'nada' : `"${actual}"`}`,
      );
    }
  }
  return problems;
}

export async function runChecks(
  baseUrl: string,
  rules: HeaderRule[],
  requestTimeoutMs: number,
): Promise<CheckResult[]> {
  const results: CheckResult[] = [];

  async function check(
    name: string,
    run: () => Promise<string | undefined>,
  ): Promise<void> {
    try {
      const problem = await run();
      results.push({ name, ok: problem === undefined, detail: problem ?? '' });
    } catch (error) {
      results.push({ name, ok: false, detail: describeError(error) });
    }
  }

  // Cloudflare redirige la ruta sin barra final (`auto-trailing-slash`).
  const checkRedirect = (path: string, target: string) =>
    check(`GET ${path} → ${target}`, async () => {
      const response = await get(baseUrl + path, requestTimeoutMs);
      await response.body?.cancel();
      const location = response.headers.get('location') ?? '';
      const redirects = response.status >= 300 && response.status < 400;
      return redirects && location.endsWith(target)
        ? undefined
        : `respondió HTTP ${response.status} hacia "${location}"`;
    });

  const checkContains = (path: string, expected: string) =>
    check(`GET ${path} contiene ${expected}`, async () => {
      const response = await get(baseUrl + path, requestTimeoutMs);
      const body = await response.text();
      if (response.status !== 200) return `respondió HTTP ${response.status}`;
      return body.includes(expected) ? undefined : 'no lo contiene';
    });

  // Revisa estado 200, tipo y cabeceras. Una página HTML, además, no puede
  // traer `X-Robots-Tag`: la dejaría fuera de Google
  // (docs/specs/2026-11-29-seo.md). Devuelve el cuerpo si respondió.
  async function checkFile(
    path: string,
    type: RegExp | undefined,
  ): Promise<string | undefined> {
    const name = `GET ${path}`;
    try {
      const response = await get(baseUrl + path, requestTimeoutMs);
      const body = await response.text();
      const problems: string[] = [];
      if (response.status !== 200) {
        problems.push(`respondió HTTP ${response.status}`);
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (type && !type.test(contentType)) {
        problems.push(`Content-Type inesperado: "${contentType}"`);
      }
      problems.push(...headerProblems(rules, path, response.headers));
      const robotsTag = response.headers.get('x-robots-tag');
      if (type === HTML && robotsTag !== null) {
        problems.push(`X-Robots-Tag no debía venir y vino "${robotsTag}"`);
      }
      results.push({
        name,
        ok: problems.length === 0,
        detail: problems.join('; '),
      });
      return body;
    } catch (error) {
      results.push({ name, ok: false, detail: describeError(error) });
      return undefined;
    }
  }

  const html = await checkFile('/', HTML);
  const assets = html === undefined ? [] : initialAssets(html);
  const hasScript = assets.some((path) => path.endsWith('.js'));
  results.push({
    name: 'index.html carga sus scripts',
    ok: hasScript,
    detail: hasScript
      ? ''
      : 'no encontré ningún script: el smoke no revisaría los assets',
  });
  for (const asset of assets) {
    const extension = asset.slice(asset.lastIndexOf('.'));
    await checkFile(`/${asset}`, CONTENT_TYPES[extension]);
  }

  // Páginas por idioma y archivos para buscadores (ADR 0019).
  await checkFile('/en/', HTML);
  // Cada página apunta a sí misma con el origen de producción: si `/en/`
  // sirviera la página en español, o SITE_URL estuviera mal, se nota aquí.
  await checkContains('/', `<link rel="canonical" href="${baseUrl}/">`);
  await checkContains('/en/', `<link rel="canonical" href="${baseUrl}/en/">`);
  await checkRedirect('/en', '/en/');
  await checkContains('/robots.txt', `Sitemap: ${baseUrl}/sitemap.xml`);
  await checkContains('/sitemap.xml', `<loc>${baseUrl}/en/</loc>`);

  for (const path of NOT_PUBLISHED) {
    const name = `GET ${path} → 404`;
    try {
      const response = await get(baseUrl + path, requestTimeoutMs);
      await response.body?.cancel();
      results.push({
        name,
        ok: response.status === 404,
        detail:
          response.status === 404 ? '' : `respondió HTTP ${response.status}`,
      });
    } catch (error) {
      results.push({ name, ok: false, detail: describeError(error) });
    }
  }
  return results;
}

if (import.meta.main) {
  try {
    const { baseUrl, sha } = parseArgs(process.argv.slice(2));
    const rules = parseHeaders(
      readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'),
    );
    console.log(`Esperando que ${baseUrl} sirva ${sha}…`);
    await waitForCommit(baseUrl, sha, DEFAULT_WAIT);
    console.log(`✓ version.json sirve ${sha}`);
    const results = await runChecks(
      baseUrl,
      rules,
      DEFAULT_WAIT.requestTimeoutMs,
    );
    for (const { name, ok, detail } of results) {
      console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
    }
    const passed = results.filter((result) => result.ok).length;
    console.log(`${passed} de ${results.length} chequeos pasaron`);
    if (passed !== results.length) process.exitCode = 1;
  } catch (error) {
    console.error(describeError(error));
    process.exitCode = 1;
  }
}
