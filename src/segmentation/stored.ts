// Lo que Contour guarda del modelo en OPFS (ADR 0018, 0023). Vive fuera del
// motor: la página de privacidad lo cuenta y lo borra sin cargarlo (#76,
// docs/specs/2026-12-04-boton-borrar.md).

// La carpeta de OPFS donde el motor guarda el modelo (model-store.ts).
export const MODELS_DIR = 'modelo';

type Root = () => Promise<FileSystemDirectoryHandle | null>;

// OPFS de la página; null si el navegador no lo tiene o no lo deja usar.
async function opfs(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await globalThis.navigator?.storage?.getDirectory()) ?? null;
  } catch {
    return null;
  }
}

const notFound = (error: unknown) =>
  error instanceof DOMException && error.name === 'NotFoundError';

async function hasFile(folder: FileSystemDirectoryHandle): Promise<boolean> {
  for await (const entry of folder.values()) {
    if (entry.kind === 'file') return true;
    if (await hasFile(entry)) return true;
  }
  return false;
}

// Hay al menos un archivo del modelo guardado.
export async function hasStoredModels(root: Root = opfs): Promise<boolean> {
  try {
    const base = await root();
    if (!base) return false;
    return await hasFile(await base.getDirectoryHandle(MODELS_DIR));
  } catch {
    return false;
  }
}

// Borra todo lo guardado del modelo. Que no existiera no es un error; los
// demás errores sí se informan.
export async function clearStoredModels(root: Root = opfs): Promise<void> {
  const base = await root();
  if (!base) return;
  try {
    await base.removeEntry(MODELS_DIR, { recursive: true });
  } catch (error) {
    if (!notFound(error)) throw error;
  }
}
