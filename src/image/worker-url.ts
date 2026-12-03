// La CSP exige Trusted Types (`require-trusted-types-for 'script'`), y
// `new Worker(url)` es uno de sus puntos de control. La política
// `contour-worker`, nombrada en public/_headers, solo acepta scripts del
// propio sitio bajo /assets/ (los que genera el build) y el service worker
// `/sw.js`. No abre la CSP a ningún otro origen.

const POLICY = 'contour-worker';

export function isAllowedWorkerUrl(
  url: string,
  origin: string,
  dev: boolean,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url, origin);
  } catch {
    return false;
  }
  if (parsed.origin !== origin) return false;
  // El service worker sin conexión (#53): solo esa ruta exacta, sin query.
  if (parsed.pathname === '/sw.js') return parsed.search === '';
  // `vite dev` sirve el worker desde src/; ahí no hay CSP.
  return parsed.pathname.startsWith('/assets/') || dev;
}

interface TrustedTypesLike {
  createPolicy(
    name: string,
    rules: { createScriptURL: (url: string) => string },
  ): { createScriptURL: (url: string) => unknown };
}

let policy: { createScriptURL: (url: string) => unknown } | undefined;

// La URL lista para `new Worker`. Sin Trusted Types (Firefox, por ahora)
// vuelve el texto tal cual, después de la misma revisión.
export function trustedWorkerUrl(url: string): string {
  const check = (value: string) => {
    if (!isAllowedWorkerUrl(value, location.origin, import.meta.env.DEV)) {
      throw new Error(`URL de worker no permitida: ${value}`);
    }
    return value;
  };
  const trustedTypes = (globalThis as { trustedTypes?: TrustedTypesLike })
    .trustedTypes;
  if (!trustedTypes) return check(url);
  policy ??= trustedTypes.createPolicy(POLICY, { createScriptURL: check });
  // Un TrustedScriptURL: el constructor de Worker lo acepta como texto.
  return policy.createScriptURL(url) as string;
}
