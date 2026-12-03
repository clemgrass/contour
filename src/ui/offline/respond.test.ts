import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PAGE_TIMEOUT_MS,
  respondAsset,
  respondPage,
  routeFor,
  staleCaches,
} from './respond';

// Cómo responde el service worker (docs/specs/2026-12-03-sin-conexion.md).

const ORIGIN = 'https://contour.example';
const at = (path: string) => `${ORIGIN}${path}`;

describe('routeFor', () => {
  it.each([
    ['GET', at('/'), 'navigate', 'page'],
    ['GET', at('/en/?utm=x'), 'navigate', 'page'],
    // Revisión final: `/theme.js` bloquea el pintado; desde el caché no suma
    // otros 3 s con señal débil.
    ['GET', at('/theme.js'), 'no-cors', 'asset'],
    ['GET', at('/assets/index-Ab.js'), 'cors', 'asset'],
    ['GET', at('/modelo/a.bin'), 'cors', 'network'],
    ['GET', at('/version.json'), 'cors', 'network'],
    ['POST', at('/'), 'navigate', 'network'],
    ['GET', 'https://otro.example/assets/x.js', 'cors', 'network'],
  ])('%s %s (%s) → %s', (method, url, mode, route) => {
    expect(routeFor({ method, url, mode }, ORIGIN)).toBe(route);
  });
});

describe('respondPage', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const request = new Request(at('/'));
  // Una respuesta nueva cada vez: un cuerpo se lee una sola vez.
  const saved = () => Promise.resolve(new Response('guardada'));
  const none = () => Promise.resolve(undefined);
  const later = (ms: number, body: string) =>
    new Promise<Response>((resolve) =>
      setTimeout(() => resolve(new Response(body)), ms),
    );

  it('waits 3 s for the network', () => {
    expect(PAGE_TIMEOUT_MS).toBe(3000);
  });

  it('uses the network when it answers within 3 s', async () => {
    const response = respondPage(request, {
      fetch: () => later(2999, 'red'),
      cached: saved,
      timeoutMs: PAGE_TIMEOUT_MS,
    });
    await vi.advanceTimersByTimeAsync(2999);
    expect(await (await response).text()).toBe('red');
  });

  it('falls back to the saved copy after 3 s', async () => {
    const response = respondPage(request, {
      fetch: () => new Promise<Response>(() => {}),
      cached: saved,
      timeoutMs: PAGE_TIMEOUT_MS,
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await (await response).text()).toBe('guardada');
  });

  it('falls back to the saved copy when the network fails', async () => {
    const response = await respondPage(request, {
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
      cached: saved,
      timeoutMs: PAGE_TIMEOUT_MS,
    });
    expect(await response.text()).toBe('guardada');
  });

  it('waits for the network without a saved copy', async () => {
    const response = respondPage(request, {
      fetch: () => later(10_000, 'red'),
      cached: none,
      timeoutMs: PAGE_TIMEOUT_MS,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await (await response).text()).toBe('red');
  });

  it('returns a network error when both fail', async () => {
    const response = await respondPage(request, {
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
      cached: none,
      timeoutMs: PAGE_TIMEOUT_MS,
    });
    expect(response.type).toBe('error');
  });
});

describe('respondAsset', () => {
  const request = new Request(at('/assets/index-Ab.js'));

  it('uses the saved copy without the network', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response('red')));
    const response = await respondAsset(request, {
      fetch,
      cached: () => Promise.resolve(new Response('guardada')),
    });
    expect(await response.text()).toBe('guardada');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses the network without a saved copy', async () => {
    const response = await respondAsset(request, {
      fetch: () => Promise.resolve(new Response('red')),
      cached: () => Promise.resolve(undefined),
    });
    expect(await response.text()).toBe('red');
  });
});

describe('staleCaches', () => {
  it('lists only the old Contour caches', () => {
    expect(
      staleCaches(
        ['contour-offline-a', 'contour-offline-b', 'otro'],
        'contour-offline-b',
      ),
    ).toEqual(['contour-offline-a']);
  });

  // Revisión final: al instalar, el nuevo borra los que esperaban sin
  // activarse, pero no el del service worker activo, que una pestaña abierta
  // sigue usando. Así no se acumula un caché por deploy.
  it('keeps the caches still in use', () => {
    expect(
      staleCaches(
        ['contour-offline-a', 'contour-offline-b', 'contour-offline-c'],
        'contour-offline-c',
        ['contour-offline-a'],
      ),
    ).toEqual(['contour-offline-b']);
  });
});
