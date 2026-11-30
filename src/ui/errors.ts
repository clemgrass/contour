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
