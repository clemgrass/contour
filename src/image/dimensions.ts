import type { PhotoType } from './sniff';

// Ancho y alto leídos de la cabecera, antes de decodificar (ADR 0010): así
// una foto de 80 MP se rechaza sin reservar su memoria. `null` si la
// cabecera está incompleta o no trae las medidas.

export interface Dimensions {
  width: number;
  height: number;
}

// Los SOF de JPEG son C0–CF, salvo DHT (C4), JPG (C8) y DAC (CC).
const isSof = (marker: number) =>
  marker >= 0xc0 &&
  marker <= 0xcf &&
  marker !== 0xc4 &&
  marker !== 0xc8 &&
  marker !== 0xcc;

// Marcadores sin largo: TEM (01), RST0–RST7 (D0–D7).
const isStandalone = (marker: number) =>
  marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

// La orientación del EXIF de un segmento APP1 (`start` apunta a sus datos),
// o `null` si no está o el EXIF está incompleto. Con 5 a 8 la foto se ve
// girada 90°: `createImageBitmap` la endereza al decodificar.
function exifOrientation(
  view: DataView,
  start: number,
  end: number,
): number | null {
  const has = (at: number, size: number) => at >= start && at + size <= end;
  // "Exif" y dos ceros.
  if (!has(start, 6) || view.getUint32(start) !== 0x45786966) return null;
  const tiff = start + 6;
  if (!has(tiff, 8)) return null;
  const order = view.getUint16(tiff);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const little = order === 0x4949;
  const ifd = tiff + view.getUint32(tiff + 4, little);
  if (!has(ifd, 2)) return null;
  const count = view.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (!has(entry, 12)) return null;
    if (view.getUint16(entry, little) === 0x0112) {
      return view.getUint16(entry + 8, little);
    }
  }
  return null;
}

function jpegDimensions(bytes: Uint8Array): Dimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let orientation: number | null = null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xff) {
      // Relleno: varios FF seguidos antes del marcador.
      offset += 1;
      continue;
    }
    if (isStandalone(marker)) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // EOI o datos: sin SOF
    const length = view.getUint16(offset + 2);
    if (marker === 0xe1 && orientation === null) {
      orientation = exifOrientation(
        view,
        offset + 4,
        Math.min(offset + 2 + length, bytes.length),
      );
    }
    if (isSof(marker)) {
      if (offset + 9 > bytes.length) return null;
      const height = view.getUint16(offset + 5);
      const width = view.getUint16(offset + 7);
      const rotated =
        orientation !== null && orientation >= 5 && orientation <= 8;
      return rotated ? { width: height, height: width } : { width, height };
    }
    offset += 2 + length;
  }
  return null;
}

function pngDimensions(bytes: Uint8Array): Dimensions | null {
  if (bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function webpDimensions(bytes: Uint8Array): Dimensions | null {
  if (bytes.length < 16) return null;
  const chunk = String.fromCharCode(...bytes.subarray(12, 16));
  // VP8L trae sus medidas en los primeros 25 bytes; VP8 y VP8X, en 30.
  if (bytes.length < (chunk === 'VP8L' ? 25 : 30)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (chunk === 'VP8 ') {
    return {
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff,
    };
  }
  if (chunk === 'VP8L') {
    const bits = view.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    const u24 = (at: number) =>
      (bytes[at] ?? 0) |
      ((bytes[at + 1] ?? 0) << 8) |
      ((bytes[at + 2] ?? 0) << 16);
    return { width: u24(24) + 1, height: u24(27) + 1 };
  }
  return null;
}

export function readDimensions(
  bytes: Uint8Array,
  type: PhotoType,
): Dimensions | null {
  switch (type) {
    case 'jpeg':
      return jpegDimensions(bytes);
    case 'png':
      return pngDimensions(bytes);
    case 'webp':
      return webpDimensions(bytes);
  }
}
