import { readDimensions } from './dimensions';
import { sniffType, type PhotoType } from './sniff';

// Valida y decodifica una foto (ADR 0010; spec de la app, "Entrada"). Las
// fotos son entrada no confiable: tipo por contenido, peso y megapíxeles se
// revisan antes de decodificar. Los errores esperados vuelven como resultado
// con tipo (ADR 0005), nunca como excepción.

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type InputError =
  | { kind: 'unsupported-type'; heic: boolean }
  | { kind: 'too-large'; megapixels?: number }
  | { kind: 'decode-failed' };

export interface Photo {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  name: string;
}

// En unidades decimales, como se muestran: 100 MB y 50 MP.
export const MAX_BYTES = 100 * 1000 * 1000;
export const MAX_PIXELS = 50 * 1000 * 1000;

// Lo que se lee del archivo para validar: alcanza para un JPEG con un EXIF
// grande antes del SOF.
const HEAD_BYTES = 1024 * 1024;

export function checkHeader(
  head: Uint8Array,
  size: number,
): Result<{ type: PhotoType; width: number; height: number }, InputError> {
  const type = sniffType(head);
  if (type === null || type === 'heic') {
    return {
      ok: false,
      error: { kind: 'unsupported-type', heic: type === 'heic' },
    };
  }
  if (size > MAX_BYTES) return { ok: false, error: { kind: 'too-large' } };
  const dimensions = readDimensions(head, type);
  if (dimensions === null)
    return { ok: false, error: { kind: 'decode-failed' } };
  const pixels = dimensions.width * dimensions.height;
  if (pixels > MAX_PIXELS) {
    return {
      ok: false,
      error: { kind: 'too-large', megapixels: Math.round(pixels / 1_000_000) },
    };
  }
  return { ok: true, value: { type, ...dimensions } };
}

// `onSize` recibe ancho y alto apenas se valida la cabecera, antes de
// decodificar, ya con la orientación del EXIF aplicada: con eso la vista
// reserva el marco de la foto (auditoría visual, V1).
export async function readPhoto(
  file: File,
  onSize?: (size: { width: number; height: number }) => void,
): Promise<Result<Photo, InputError>> {
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  } catch {
    // Una carpeta soltada, o un archivo que ya no se puede leer.
    return { ok: false, error: { kind: 'decode-failed' } };
  }
  const checked = checkHeader(head, file.size);
  if (!checked.ok) return checked;
  onSize?.({ width: checked.value.width, height: checked.value.height });
  let bitmap: ImageBitmap;
  try {
    // Con la orientación del EXIF ya aplicada (spec de la app, "Salida").
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return { ok: false, error: { kind: 'decode-failed' } };
  }
  return {
    ok: true,
    value: {
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      name: file.name,
    },
  };
}
