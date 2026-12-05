import type { InputError } from '../image';
import type { Quality } from '../segmentation';
import type { Messages } from './i18n';

// Los errores al bajar la calidad. Con `out-of-memory` al cargarla, son los
// errores de la calidad: pausan sus fotos en cola (#52,
// docs/specs/2026-12-02-errores-motor.md).
export type DownloadErrorKind =
  'offline' | 'download-failed' | 'integrity-failed';

// El error de una foto. `out-of-memory` lleva la calidad: con Rápido no se
// sugiere Rápido. `loading`: pasó al cargar la calidad, así que es de la
// calidad y pausa la cola (revisión final del #52).
export type PhotoError =
  | InputError
  | { kind: 'unexpected' }
  | { kind: 'no-subject' }
  | { kind: DownloadErrorKind }
  | { kind: 'out-of-memory'; quality: Quality; loading?: true };

// Un error de la calidad, no de la foto: pausa la cola, se reintenta en su
// lugar y sigue al chip.
export function isQualityError(error: PhotoError | undefined): boolean {
  if (!error) return false;
  if (error.kind === 'out-of-memory') return error.loading === true;
  return (
    error.kind === 'offline' ||
    error.kind === 'download-failed' ||
    error.kind === 'integrity-failed'
  );
}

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

// El mensaje completo de cualquier error de una foto, para la vista grande.
export function photoErrorMessage(
  error: PhotoError,
  messages: Messages,
): string {
  switch (error.kind) {
    case 'unexpected':
      return messages.errorUnexpected;
    // Máscara vacía: sugiere otra calidad (ADR 0024).
    case 'no-subject':
      return messages.errorNoSubject;
    case 'offline':
      return messages.errorOffline;
    case 'download-failed':
      return messages.errorDownloadFailed;
    case 'integrity-failed':
      return messages.errorIntegrity;
    case 'out-of-memory':
      return error.quality === 'fast'
        ? messages.errorOutOfMemoryFast
        : messages.errorOutOfMemory;
    default:
      return inputErrorMessage(error, messages);
  }
}

// El mensaje de la fila del lote: corto para los errores del motor y los de
// entrada; los demás ya son cortos y quedan iguales.
export function photoErrorShort(error: PhotoError, messages: Messages): string {
  switch (error.kind) {
    case 'offline':
      return messages.shortOffline;
    case 'download-failed':
      return messages.shortDownloadFailed;
    case 'integrity-failed':
      return messages.shortIntegrity;
    case 'out-of-memory':
      return messages.shortOutOfMemory;
    // Los de entrada, hasta el primer punto: "Formato no compatible."
    // (auditoría visual, V12). La foto abierta da el mensaje completo.
    case 'unsupported-type':
    case 'too-large':
    case 'decode-failed':
      return firstSentence(inputErrorMessage(error, messages));
    default:
      return photoErrorMessage(error, messages);
  }
}

function firstSentence(text: string): string {
  const end = text.indexOf('. ');
  return end === -1 ? text : text.slice(0, end + 1);
}

// Una foto en cola de una calidad en pausa: "En pausa · Sin conexión".
export function pausedStatus(error: PhotoError, messages: Messages): string {
  return messages.statusPaused.replace(
    '{reason}',
    photoErrorShort(error, messages),
  );
}
