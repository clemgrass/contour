import { describe, expect, it } from 'vitest';
import { checkEngineScriptUrl, installDefaultPolicy } from './trusted-default';

const BASE = 'http://localhost:4174/assets/engine.worker-1.js';

describe('checkEngineScriptUrl', () => {
  it('accepts same-origin scripts under /assets/', () => {
    expect(checkEngineScriptUrl('/assets/ort.wasm-abc.mjs', BASE)).toBe(
      '/assets/ort.wasm-abc.mjs',
    );
    expect(
      checkEngineScriptUrl('http://localhost:4174/assets/x.mjs', BASE),
    ).toBe('http://localhost:4174/assets/x.mjs');
  });

  it.each([
    'https://evil.example/assets/x.mjs',
    'data:text/javascript,1',
    'blob:http://localhost:4174/0b6c1f3e',
    '/modelo/x.bin',
    '/assets/../src/x.js',
  ])('rejects %s', (url) => {
    expect(() => checkEngineScriptUrl(url, BASE)).toThrow(TypeError);
  });
});

describe('installDefaultPolicy', () => {
  it('does nothing without Trusted Types', () => {
    expect(() => installDefaultPolicy()).not.toThrow();
  });
});
