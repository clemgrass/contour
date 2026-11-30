import type { InputError } from '../image';
import type { Messages } from './i18n';

// El mensaje completo de cada error de entrada (spec de la app, "Errores").
export function inputErrorMessage(
  error: InputError,
  messages: Messages,
): string {
  switch (error.kind) {
    case 'unsupported-type':
      return error.heic ? messages.errorHeic : messages.errorUnsupported;
    case 'too-large':
      return error.megapixels === undefined
        ? messages.errorTooHeavy
        : messages.errorTooLarge.replace('{mp}', String(error.megapixels));
    case 'decode-failed':
      return messages.errorDecode;
  }
}

// El mensaje de cualquier error de una foto, también el inesperado.
export function photoErrorMessage(
  error: InputError | { kind: 'unexpected' } | { kind: 'no-subject' },
  messages: Messages,
): string {
  if (error.kind === 'unexpected') return messages.errorUnexpected;
  // Máscara vacía: sugiere otra calidad (ADR 0024).
  if (error.kind === 'no-subject') return messages.errorNoSubject;
  return inputErrorMessage(error, messages);
}
