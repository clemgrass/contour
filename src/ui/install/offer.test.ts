import { describe, expect, it } from 'vitest';
import {
  detectPlatform,
  installOffer,
  readInstallOffer,
  writeInstallOffer,
} from './offer';

// Cuándo se ofrece instalar Contour (#72, docs/specs/2026-12-03-instalar.md,
// "Cuándo aparece la oferta" y "Qué es un celular").

const UA = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.0 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  pixel:
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};

describe('detectPlatform', () => {
  it.each([
    ['an iPhone', UA.iphone, 5, true, 'ios'],
    ['an old iPad', UA.ipad, 5, true, 'ios'],
    // El iPad con iPadOS 13 o más se presenta como un Mac.
    ['an iPad that says Mac', UA.mac, 5, true, 'ios'],
    ['a Mac', UA.mac, 0, false, 'desktop'],
    ['an Android phone', UA.pixel, 5, true, 'android'],
    ['a Windows PC without touch', UA.windows, 0, false, 'desktop'],
  ] as const)(
    'detects %s',
    (_name, userAgent, maxTouchPoints, coarsePointer, platform) => {
      expect(detectPlatform({ userAgent, maxTouchPoints, coarsePointer })).toBe(
        platform,
      );
    },
  );
});

describe('installOffer', () => {
  const base = {
    saveAnswer: true,
    platform: 'android',
    standalone: false,
    remembered: null,
    promptReady: true,
    storageFull: false,
  } as const;

  it('offers the Android button after Guardar with the event', () => {
    expect(installOffer(base)).toBe('android');
  });

  it('offers the iPhone steps without any event', () => {
    expect(installOffer({ ...base, platform: 'ios', promptReady: false })).toBe(
      'ios',
    );
  });

  it.each([
    ['before answering', { saveAnswer: null }],
    ['with No guardar', { saveAnswer: false }],
    ['on desktop', { platform: 'desktop' }],
    ['when it already runs as an app', { standalone: true }],
    ['after Ahora no', { remembered: 'dismissed' }],
    ['after installing', { remembered: 'installed' }],
    ['before Chrome sends the event', { promptReady: false }],
    // Sin espacio, la calidad no quedó guardada (spec, decisión de Claude).
    ['when storage is full', { storageFull: true }],
  ] as const)('offers nothing %s', (_name, change) => {
    expect(installOffer({ ...base, ...change })).toBe('none');
  });
});

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

// Como el localStorage de Safari en una ventana privada.
const throwing = {
  getItem: () => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
} as unknown as Storage;

describe('install offer preference', () => {
  it('remembers dismissed and installed', () => {
    const storage = memoryStorage();
    expect(readInstallOffer(storage)).toBeNull();
    writeInstallOffer('dismissed', storage);
    expect(readInstallOffer(storage)).toBe('dismissed');
    writeInstallOffer('installed', storage);
    expect(readInstallOffer(storage)).toBe('installed');
    expect(storage.getItem('contour:install-offer')).toBe('installed');
  });

  it('reads an unknown value as nothing', () => {
    const storage = memoryStorage();
    storage.setItem('contour:install-offer', 'quizás');
    expect(readInstallOffer(storage)).toBeNull();
  });

  it('works without storage', () => {
    expect(() => writeInstallOffer('dismissed', throwing)).not.toThrow();
    expect(readInstallOffer(throwing)).toBeNull();
  });
});
