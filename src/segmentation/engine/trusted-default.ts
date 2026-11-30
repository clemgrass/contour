// La política `default` de Trusted Types del worker del motor (ADR 0015).
// ORT crea sus hilos con `new Worker(url)` sin política propia; con
// `require-trusted-types-for 'script'`, el navegador pasa esa URL por la
// política `default`. Solo acepta scripts del mismo origen bajo /assets/, que
// es donde Vite deja el chunk de ORT. Rechaza todo lo demás.

export function checkEngineScriptUrl(url: string, base: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url, base);
  } catch {
    throw new TypeError(`URL de script no permitida en el motor: ${url}`);
  }
  const origin = new URL(base).origin;
  if (parsed.origin !== origin || !parsed.pathname.startsWith('/assets/')) {
    throw new TypeError(`URL de script no permitida en el motor: ${url}`);
  }
  return url;
}

interface TrustedTypesLike {
  defaultPolicy: unknown;
  createPolicy(
    name: string,
    rules: { createScriptURL: (url: string) => string },
  ): unknown;
}

// Se llama antes de cargar ORT. Sin Trusted Types (Firefox, por ahora) no
// hace falta; si la política ya existe, no se crea otra.
export function installDefaultPolicy(): void {
  const trustedTypes = (globalThis as { trustedTypes?: TrustedTypesLike })
    .trustedTypes;
  if (!trustedTypes || trustedTypes.defaultPolicy) return;
  trustedTypes.createPolicy('default', {
    createScriptURL: (url) => checkEngineScriptUrl(url, self.location.href),
  });
}
