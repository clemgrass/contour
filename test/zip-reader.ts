// Lector mínimo de ZIP para los tests (sin dependencias): recorre el
// directorio central y lee cada cabecera local y sus datos. Solo entiende lo
// que escribe src/image/zip.ts: STORE, sin comentario ni ZIP64.

export interface ReadEntry {
  name: string;
  flags: number;
  method: number;
  crc: number;
  size: number;
  time: number;
  date: number;
  data: Uint8Array;
}

export function readZip(bytes: Uint8Array): ReadEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.byteLength - 22;
  if (view.getUint32(end, true) !== 0x06054b50) {
    throw new Error('Falta el fin del directorio central');
  }
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries: ReadEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) {
      throw new Error('Entrada del directorio central inválida');
    }
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const offset = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(
      bytes.subarray(at + 46, at + 46 + nameLength),
    );
    if (view.getUint32(offset, true) !== 0x04034b50) {
      throw new Error('Cabecera local inválida');
    }
    const localName = view.getUint16(offset + 26, true);
    const localExtra = view.getUint16(offset + 28, true);
    const size = view.getUint32(offset + 22, true);
    const start = offset + 30 + localName + localExtra;
    entries.push({
      name,
      flags: view.getUint16(offset + 6, true),
      method: view.getUint16(offset + 8, true),
      time: view.getUint16(offset + 10, true),
      date: view.getUint16(offset + 12, true),
      crc: view.getUint32(offset + 14, true),
      size,
      data: bytes.subarray(start, start + size),
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
