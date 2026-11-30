import { describe, expect, it } from 'vitest';
import { t } from './i18n';
import { inputErrorMessage, photoErrorMessage } from './errors';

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
