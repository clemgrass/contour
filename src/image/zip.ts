// ZIP sin compresión (STORE) para "Guardar todo"
// (docs/specs/2026-11-30-guardar-todo.md). Los PNG ya vienen comprimidos.
// El ZIP es un Blob hecho de las cabeceras y de los mismos Blob de los PNG:
// nada se copia ni se lee en el hilo principal. El CRC llega calculado.
// Formato: APPNOTE.TXT de PKWARE, secciones 4.3.7 (cabecera local),
// 4.3.12 (directorio central) y 4.3.16 (fin del directorio central).

export interface ZipEntry {
  name: string;
  data: Blob;
  crc: number;
}

// Sin ZIP64: hasta 4 GiB − 1 y 65.535 entradas. Lo que pase se parte en
// varios ZIP antes de llegar aquí (ui/save-plan.ts).
export const ZIP_MAX_BYTES = 0xffffffff;
const MAX_ENTRIES = 0xffff;
const UTF8 = 0x0800;

function dosDateTime(date: Date): { time: number; day: number } {
  return {
    time:
      (date.getHours() << 11) |
      (date.getMinutes() << 5) |
      Math.floor(date.getSeconds() / 2),
    day:
      ((date.getFullYear() - 1980) << 9) |
      ((date.getMonth() + 1) << 5) |
      date.getDate(),
  };
}

export function zipBlob(entries: ZipEntry[], date: Date): Blob {
  if (entries.length === 0) throw new Error('Un ZIP vacío no sirve');
  if (entries.length > MAX_ENTRIES) throw new Error('Demasiados archivos');
  const { time, day } = dosDateTime(date);
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const { name, data, crc } of entries) {
    const nameBytes = encoder.encode(name);
    const local = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true); // versión necesaria: 2.0
    view.setUint16(6, UTF8, true);
    view.setUint16(8, 0, true); // STORE
    view.setUint16(10, time, true);
    view.setUint16(12, day, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, data.size, true);
    view.setUint32(22, data.size, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    const record = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(record.buffer);
    cv.setUint32(0, 0x02014b50, true);
    // Hecho por: Unix (3), versión 2.0. Con MS-DOS, Info-ZIP unzip convierte
    // los nombres como CP437 aunque el flag UTF-8 esté puesto.
    cv.setUint16(4, (3 << 8) | 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, UTF8, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, day, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.size, true);
    cv.setUint32(24, data.size, true);
    cv.setUint16(28, nameBytes.length, true);
    // Extra, comentario, disco y atributos internos en 0. Los externos
    // llevan el modo Unix de un archivo común (0644): sin él, se extraería
    // sin permisos.
    cv.setUint32(38, (0o100644 << 16) >>> 0, true);
    cv.setUint32(42, offset, true);
    record.set(nameBytes, 46);

    parts.push(local, data);
    central.push(record);
    offset += local.length + data.size;
  }

  const centralSize = central.reduce((sum, record) => sum + record.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  if (offset + centralSize + end.length > ZIP_MAX_BYTES) {
    throw new Error('El ZIP pasa de 4 GiB');
  }
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
