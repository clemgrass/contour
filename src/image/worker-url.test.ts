import { describe, expect, it } from 'vitest';
import { isAllowedWorkerUrl } from './worker-url';

// La política de Trusted Types `contour-worker` (public/_headers) solo deja
// crear workers con scripts del propio sitio, bajo /assets/.
const ORIGIN = 'https://contour.example.dev';

describe('isAllowedWorkerUrl', () => {
  it('accepts a built worker of the site', () => {
    expect(
      isAllowedWorkerUrl('/assets/compose.worker-Ab12.js', ORIGIN, false),
    ).toBe(true);
    expect(
      isAllowedWorkerUrl(`${ORIGIN}/assets/compose.worker.js`, ORIGIN, false),
    ).toBe(true);
  });

  it('rejects another origin', () => {
    expect(
      isAllowedWorkerUrl('https://otro.example/assets/w.js', ORIGIN, false),
    ).toBe(false);
    expect(
      isAllowedWorkerUrl('//otro.example/assets/w.js', ORIGIN, false),
    ).toBe(false);
  });

  // El service worker sin conexión (#53): solo esa ruta exacta.
  it('accepts exactly /sw.js', () => {
    expect(isAllowedWorkerUrl('/sw.js', ORIGIN, false)).toBe(true);
    expect(isAllowedWorkerUrl('/sw.js?x=1', ORIGIN, false)).toBe(false);
    expect(isAllowedWorkerUrl('/otro/sw.js', ORIGIN, false)).toBe(false);
    expect(
      isAllowedWorkerUrl('https://otro.example/sw.js', ORIGIN, false),
    ).toBe(false);
  });

  it('rejects a path outside /assets/ and non-http schemes', () => {
    expect(isAllowedWorkerUrl('/theme.js', ORIGIN, false)).toBe(false);
    expect(isAllowedWorkerUrl('/assets/../theme.js', ORIGIN, false)).toBe(
      false,
    );
    expect(isAllowedWorkerUrl('data:text/javascript,1', ORIGIN, false)).toBe(
      false,
    );
    expect(isAllowedWorkerUrl('blob:https://x/1', ORIGIN, false)).toBe(false);
  });

  it('accepts the dev server path only in development', () => {
    const dev = '/src/image/compose.worker.ts?worker_file&type=module';
    expect(isAllowedWorkerUrl(dev, ORIGIN, true)).toBe(true);
    expect(isAllowedWorkerUrl(dev, ORIGIN, false)).toBe(false);
  });
});
