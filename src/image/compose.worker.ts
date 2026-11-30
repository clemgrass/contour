import { composeOnto, encodePng, shrink } from './compose';
import type { ComposeRequest, ComposeResponse } from './compose-protocol';

// Worker de composición: decodifica el original con la orientación del EXIF,
// compone, codifica el PNG y devuelve una vista previa. Fuera del hilo
// principal, para no trabar la página con una foto de 50 MP.

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ComposeRequest>) => void) | null;
  postMessage(message: ComposeResponse, transfer?: Transferable[]): void;
};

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
    scope.postMessage({ id, ok: true, png, preview, width, height }, [preview]);
  } catch {
    photo?.close();
    scope.postMessage({ id, ok: false });
  }
}

scope.onmessage = ({ data }) => void handle(data);
