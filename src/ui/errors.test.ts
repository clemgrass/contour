import { describe, expect, it } from 'vitest';
import { t } from './i18n';
import {
  inputErrorMessage,
  photoErrorMessage,
  photoErrorShort,
  pausedStatus,
  type PhotoError,
} from './errors';

describe('inputErrorMessage', () => {
  const es = t('es');

  it('explains each input error', () => {
    expect(
      inputErrorMessage({ kind: 'unsupported-type', heic: false }, es),
    ).toBe('Formato no compatible. Usa JPEG, PNG o WebP.');
    expect(
      inputErrorMessage({ kind: 'unsupported-type', heic: true }, es),
    ).toBe('Esta foto es HEIC. Expórtala como JPEG y vuelve a intentarlo.');
    expect(inputErrorMessage({ kind: 'decode-failed' }, es)).toBe(
      'No se pudo abrir la foto. Puede estar dañada.',
    );
  });

  it('puts the megapixels in the message', () => {
    expect(inputErrorMessage({ kind: 'too-large', megapixels: 64 }, es)).toBe(
      'La foto es muy grande (64 MP). El máximo es 50 MP.',
    );
    expect(
      inputErrorMessage({ kind: 'too-large', megapixels: 81 }, t('en')),
    ).toBe('This photo is too large (81 MP). The maximum is 50 MP.');
  });

  it('talks about the weight when there are no megapixels', () => {
    expect(inputErrorMessage({ kind: 'too-large' }, es)).toBe(
      'La foto pesa más de 100 MB. El máximo es 100 MB.',
    );
  });
});

// ADR 0024: una máscara vacía sugiere probar otra calidad.
describe('no-subject', () => {
  it('suggests another quality', () => {
    expect(photoErrorMessage({ kind: 'no-subject' }, t('es'))).toBe(
      'No encontramos un sujeto claro en esta foto. Prueba con otra calidad.',
    );
    expect(photoErrorMessage({ kind: 'no-subject' }, t('en'))).toBe(
      "We couldn't find a clear subject in this photo. Try another quality.",
    );
  });
});

// Errores del motor (#52; spec de la app, "Errores"): completo para la vista
// grande, corto para la fila.
describe('engine errors', () => {
  const cases: [PhotoError, string, string, string, string][] = [
    [
      { kind: 'offline' },
      'Sin conexión. La primera vez hace falta internet para descargar la calidad.',
      'Sin conexión',
      "You're offline. The first time, you need internet to download the quality.",
      'Offline',
    ],
    [
      { kind: 'download-failed' },
      'Se cortó la descarga. Retomamos donde quedó.',
      'Se cortó la descarga',
      "The download stopped. We'll pick up where it left off.",
      'Download stopped',
    ],
    [
      { kind: 'integrity-failed' },
      'La descarga llegó dañada. Vuelve a intentarlo más tarde.',
      'Descarga dañada',
      'The download arrived damaged. Try again later.',
      'Download damaged',
    ],
    [
      { kind: 'out-of-memory', quality: 'normal' },
      'Tu equipo se quedó sin memoria. Prueba con Rápido o cierra otras pestañas.',
      'Sin memoria',
      'Your device ran out of memory. Try Fast or close other tabs.',
      'Out of memory',
    ],
    // Con Rápido no tiene sentido sugerir Rápido.
    [
      { kind: 'out-of-memory', quality: 'fast' },
      'Tu equipo se quedó sin memoria. Cierra otras pestañas y vuelve a intentarlo.',
      'Sin memoria',
      'Your device ran out of memory. Close other tabs and try again.',
      'Out of memory',
    ],
  ];

  it.each(cases)('%o', (error, es, esShort, en, enShort) => {
    expect(photoErrorMessage(error, t('es'))).toBe(es);
    expect(photoErrorShort(error, t('es'))).toBe(esShort);
    expect(photoErrorMessage(error, t('en'))).toBe(en);
    expect(photoErrorShort(error, t('en'))).toBe(enShort);
  });

  // Los errores de entrada, solo la primera oración: la fila es angosta y
  // la foto abierta da el mensaje completo (auditoría visual, V12).
  it('shortens input errors to their first sentence', () => {
    const cases: [PhotoError, string, string][] = [
      [
        { kind: 'unsupported-type', heic: false },
        'Formato no compatible.',
        'Unsupported format.',
      ],
      [
        { kind: 'unsupported-type', heic: true },
        'Esta foto es HEIC.',
        'This photo is HEIC.',
      ],
      [
        { kind: 'too-large', megapixels: 81 },
        'La foto es muy grande (81 MP).',
        'This photo is too large (81 MP).',
      ],
      [
        { kind: 'too-large' },
        'La foto pesa más de 100 MB.',
        'This photo is over 100 MB.',
      ],
      [
        { kind: 'decode-failed' },
        'No se pudo abrir la foto.',
        "Couldn't open this photo.",
      ],
    ];
    for (const [error, es, en] of cases) {
      expect(photoErrorShort(error, t('es'))).toBe(es);
      expect(photoErrorShort(error, t('en'))).toBe(en);
    }
  });

  it('keeps the full message in the row for the other errors', () => {
    const others: PhotoError[] = [
      { kind: 'no-subject' },
      { kind: 'unexpected' },
    ];
    for (const error of others) {
      expect(photoErrorShort(error, t('es'))).toBe(
        photoErrorMessage(error, t('es')),
      );
    }
  });
});

// Revisión final del 52a: una foto en cola dice por qué espera.
describe('pausedStatus', () => {
  it('names the reason of the pause', () => {
    expect(pausedStatus({ kind: 'offline' }, t('es'))).toBe(
      'En pausa · Sin conexión',
    );
    expect(pausedStatus({ kind: 'download-failed' }, t('en'))).toBe(
      'Paused · Download stopped',
    );
  });

  it('uses the short message for out of memory while loading', () => {
    expect(
      pausedStatus(
        { kind: 'out-of-memory', quality: 'normal', loading: true },
        t('es'),
      ),
    ).toBe('En pausa · Sin memoria');
  });
});
