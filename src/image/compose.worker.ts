import { composeOnto, encodePng, shrink } from './compose';
import { crc32 } from './crc32';
import type { ComposeRequest, ComposeResponse } from './compose-protocol';

// Worker de composición: decodifica el original con la orientación del EXIF,
// compone, codifica el PNG y devuelve una vista previa. Fuera del hilo
// principal, para no trabar la página con una foto de 50 MP.

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ComposeRequest>) => void) | null;
  postMessage(message: ComposeResponse, transfer?: Transferable[]): void;
};

// El CRC del PNG por trozos de 8 MiB: un PNG de 100 MB nunca se copia
// entero en la memoria del worker.
const CHUNK = 8 * 2 ** 20;
async function pngCrc(png: Blob): Promise<number> {
  let crc = 0;
  for (let at = 0; at < png.size; at += CHUNK) {
    const part = await png.slice(at, at + CHUNK).arrayBuffer();
    crc = crc32(new Uint8Array(part), crc);
  }
  return crc;
}

async function handle({
  id,
  file,
  mask,
  background,
  previewMax,
}: ComposeRequest): Promise<void> {
  let photo: ImageBitmap | undefined;
  try {
    photo = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = composeOnto(photo, mask, background);
    const { width, height } = canvas;
    photo.close();
    photo = undefined;
    const png = await encodePng(canvas);
    const preview = shrink(canvas, previewMax);
    // Suelta la memoria del canvas completo antes de responder.
    canvas.width = 0;
    const crc = await pngCrc(png);
    scope.postMessage({ id, ok: true, png, preview, width, height, crc }, [
      preview,
    ]);
  } catch {
    photo?.close();
    scope.postMessage({ id, ok: false });
  }
}

scope.onmessage = ({ data }) => void handle(data);
