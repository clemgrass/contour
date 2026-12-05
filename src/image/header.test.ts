import { describe, expect, it } from 'vitest';
import { readDimensions } from './dimensions';
import { sniffType } from './sniff';

// Cabeceras sintéticas de cada formato (spec de la app, "Entrada"): el tipo
// sale de los bytes y las medidas de la cabecera, sin decodificar.

const bytes = (...parts: (number[] | string | Uint8Array)[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === 'string'
        ? [...part].map((char) => char.charCodeAt(0))
        : [...part],
    ),
  );
const u16be = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u16le = (n: number) => [n & 0xff, (n >> 8) & 0xff];
const u24le = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
const u32be = (n: number) => [
  (n >>> 24) & 0xff,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff,
];

// Un segmento JPEG: FF, marcador, largo (incluye los 2 bytes del largo) y datos.
const segment = (marker: number, data: number[]) => [
  0xff,
  marker,
  ...u16be(data.length + 2),
  ...data,
];
const sof = (marker: number, width: number, height: number) =>
  segment(marker, [8, ...u16be(height), ...u16be(width), 3, 1, 0x11, 0]);

const jpeg = (...segments: number[][]) =>
  bytes([0xff, 0xd8], ...segments, [0xff, 0xd9]);
const png = (width: number, height: number) =>
  bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    u32be(13),
    'IHDR',
    u32be(width),
    u32be(height),
    [8, 6, 0, 0, 0],
  );
const riff = (chunk: string, data: number[]) =>
  bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [0, 0, 0, 0], data);

describe('sniffType', () => {
  it('recognizes JPEG, PNG and WebP by their bytes', () => {
    expect(sniffType(jpeg(sof(0xc0, 10, 10)))).toBe('jpeg');
    expect(sniffType(png(10, 10))).toBe('png');
    expect(sniffType(riff('VP8X', new Array<number>(10).fill(0)))).toBe('webp');
  });

  it('trusts the content, not the name', () => {
    // Un "foto.jpg" que en realidad es PNG: no hay nombre que mirar.
    expect(sniffType(png(1, 1))).toBe('png');
  });

  it('spots HEIC only to explain the error', () => {
    expect(sniffType(bytes(u32be(24), 'ftyp', 'heic', [0, 0, 0, 0]))).toBe(
      'heic',
    );
    expect(sniffType(bytes(u32be(24), 'ftyp', 'mif1', [0, 0, 0, 0]))).toBe(
      'heic',
    );
  });

  it('rejects anything else and short files', () => {
    expect(sniffType(bytes('hola, no soy una foto'))).toBeNull();
    expect(
      sniffType(bytes(u32be(24), 'ftyp', 'isom', [0, 0, 0, 0])),
    ).toBeNull();
    expect(sniffType(bytes([0xff, 0xd8]))).toBeNull();
    expect(sniffType(new Uint8Array())).toBeNull();
  });
});

describe('readDimensions', () => {
  it('reads a baseline and a progressive JPEG', () => {
    expect(readDimensions(jpeg(sof(0xc0, 640, 480)), 'jpeg')).toEqual({
      width: 640,
      height: 480,
    });
    expect(readDimensions(jpeg(sof(0xc2, 4000, 3000)), 'jpeg')).toEqual({
      width: 4000,
      height: 3000,
    });
  });

  it('finds the SOF after a 60 KB EXIF', () => {
    const exif = segment(0xe1, new Array<number>(60_000).fill(0x45));
    const tables = segment(0xc4, [0, 1, 2]); // DHT no es un SOF
    expect(
      readDimensions(jpeg(exif, tables, sof(0xc0, 8160, 6120)), 'jpeg'),
    ).toEqual({ width: 8160, height: 6120 });
  });

  it('reads a PNG', () => {
    expect(readDimensions(png(9000, 9000), 'png')).toEqual({
      width: 9000,
      height: 9000,
    });
  });

  it('reads lossy, lossless and extended WebP', () => {
    const vp8 = riff('VP8 ', [
      0,
      0,
      0,
      0x9d,
      0x01,
      0x2a,
      ...u16le(1920),
      ...u16le(1080),
    ]);
    expect(readDimensions(vp8, 'webp')).toEqual({ width: 1920, height: 1080 });

    // VP8L: firma 0x2F y 14 bits de ancho - 1 y 14 de alto - 1.
    const packed = (1920 - 1) | ((1080 - 1) << 14);
    const vp8l = riff('VP8L', [
      0x2f,
      packed & 0xff,
      (packed >> 8) & 0xff,
      (packed >> 16) & 0xff,
      (packed >>> 24) & 0xff,
    ]);
    expect(readDimensions(vp8l, 'webp')).toEqual({ width: 1920, height: 1080 });

    const vp8x = riff('VP8X', [0, 0, 0, 0, ...u24le(7999), ...u24le(5999)]);
    expect(readDimensions(vp8x, 'webp')).toEqual({ width: 8000, height: 6000 });
  });

  it('gives null when the header is cut short', () => {
    expect(readDimensions(png(10, 10).subarray(0, 20), 'png')).toBeNull();
    const cut = jpeg(sof(0xc0, 640, 480)).subarray(0, 8);
    expect(readDimensions(cut, 'jpeg')).toBeNull();
    expect(readDimensions(riff('VP8 ', [0, 0, 0]), 'webp')).toBeNull();
  });

  it('gives null for a JPEG without a SOF', () => {
    expect(readDimensions(jpeg(segment(0xe0, [1, 2, 3])), 'jpeg')).toBeNull();
  });
});

// Orientación EXIF (auditoría visual, V1): el marco se reserva con estas
// medidas antes de decodificar, y `createImageBitmap` aplica la orientación.
// Con 5 a 8 la foto queda girada 90°, así que ancho y alto se cambian.
describe('readDimensions with EXIF orientation', () => {
  const u32le = (n: number) => [
    n & 0xff,
    (n >> 8) & 0xff,
    (n >> 16) & 0xff,
    (n >>> 24) & 0xff,
  ];
  // APP1 con "Exif\0\0", cabecera TIFF y un IFD con una sola entrada: la
  // orientación (0x0112, SHORT, 1 valor).
  const exif = (orientation: number, littleEndian = false) => {
    const u16 = littleEndian ? u16le : u16be;
    const u32 = littleEndian ? u32le : u32be;
    return segment(0xe1, [
      ...[...'Exif'].map((c) => c.charCodeAt(0)),
      0,
      0,
      ...(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]),
      ...u16(42),
      ...u32(8),
      ...u16(1),
      ...u16(0x0112),
      ...u16(3),
      ...u32(1),
      ...u16(orientation),
      0,
      0,
      ...u32(0),
    ]);
  };

  it('swaps width and height when the photo is rotated 90°', () => {
    expect(readDimensions(jpeg(exif(6), sof(0xc0, 400, 300)), 'jpeg')).toEqual({
      width: 300,
      height: 400,
    });
  });

  it('reads little-endian EXIF too', () => {
    expect(
      readDimensions(jpeg(exif(8, true), sof(0xc0, 400, 300)), 'jpeg'),
    ).toEqual({ width: 300, height: 400 });
  });

  it('keeps the size without rotation', () => {
    for (const orientation of [1, 2, 3, 4]) {
      expect(
        readDimensions(jpeg(exif(orientation), sof(0xc0, 400, 300)), 'jpeg'),
      ).toEqual({ width: 400, height: 300 });
    }
  });

  it('ignores a broken EXIF and keeps the SOF size', () => {
    const broken = segment(0xe1, [
      ...[...'Exif'].map((c) => c.charCodeAt(0)),
      0,
      0,
      0x4d,
    ]);
    expect(readDimensions(jpeg(broken, sof(0xc0, 400, 300)), 'jpeg')).toEqual({
      width: 400,
      height: 300,
    });
  });
});
