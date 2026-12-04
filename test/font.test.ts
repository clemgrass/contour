import { readFileSync, statSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { LANGS, t } from '../src/ui/i18n/index.ts';
import { BROWSER_HELP } from '../src/ui/privacy.ts';

// Figtree va recortada a scripts/font/chars.txt (spec de la base de la
// interfaz). Un texto con un carácter fuera del recorte se vería con la
// fuente de respaldo.
const CHARS = new Set(
  readFileSync('scripts/font/chars.txt', 'utf8').replace(/\n/g, ''),
);
const WOFF2 = 'src/ui/fonts/figtree.woff2';

// Etiquetas conocidas de WOFF2, en el orden de la especificación (§5.1).
const KNOWN_TAGS =
  'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
    .match(/.{4}\s?/g)
    ?.map((tag) => tag.slice(0, 4)) ?? [];

interface Woff2Table {
  tag: string;
  // Lo que ocupa la tabla en el flujo descomprimido.
  length: number;
}

// Lee la tabla de directorio de un WOFF2
// (https://www.w3.org/TR/WOFF2/#table_dir_format).
function woff2Directory(data: Buffer): { tables: Woff2Table[]; end: number } {
  const count = data.readUInt16BE(12);
  let offset = 48;
  const readBase128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = data[offset++] ?? 0;
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error('UIntBase128 inválido');
  };
  const tables: Woff2Table[] = [];
  for (let i = 0; i < count; i++) {
    const flags = data[offset++] ?? 0;
    let tag = KNOWN_TAGS[flags & 0x3f] ?? '';
    if ((flags & 0x3f) === 0x3f) {
      tag = data.toString('latin1', offset, offset + 4);
      offset += 4;
    }
    let length = readBase128();
    const transform = (flags >> 6) & 0x03;
    const transformed =
      tag === 'glyf' || tag === 'loca' ? transform === 0 : transform !== 0;
    if (transformed) length = readBase128();
    tables.push({ tag, length });
  }
  return { tables, end: offset };
}

// Los códigos que el cmap (Windows Unicode, formato 4) asigna a un glifo.
function woff2Codepoints(data: Buffer): Set<number> {
  const { tables, end } = woff2Directory(data);
  const stream = brotliDecompressSync(data.subarray(end));
  let start = 0;
  for (const table of tables) {
    if (table.tag === 'cmap') break;
    start += table.length;
  }
  const cmap = stream.subarray(start);
  const subtables = cmap.readUInt16BE(2);
  for (let i = 0; i < subtables; i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    const at = cmap.readUInt32BE(8 + i * 8);
    if (platform !== 3 || encoding !== 1 || cmap.readUInt16BE(at) !== 4) {
      continue;
    }
    const segments = cmap.readUInt16BE(at + 6) / 2;
    const ends = at + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const ranges = deltas + segments * 2;
    const codepoints = new Set<number>();
    for (let s = 0; s < segments; s++) {
      const last = cmap.readUInt16BE(ends + s * 2);
      const first = cmap.readUInt16BE(starts + s * 2);
      const delta = cmap.readInt16BE(deltas + s * 2);
      const range = cmap.readUInt16BE(ranges + s * 2);
      for (let code = first; code <= last && code !== 0xffff; code++) {
        let glyph = code;
        if (range !== 0) {
          const where = ranges + s * 2 + range + (code - first) * 2;
          glyph = cmap.readUInt16BE(where);
          if (glyph === 0) continue;
        }
        if ((glyph + delta) % 65536 !== 0) codepoints.add(code);
      }
    }
    return codepoints;
  }
  throw new Error('El woff2 no tiene un cmap de Windows Unicode, formato 4');
}

describe('Figtree subset', () => {
  it.each(LANGS)('covers every character of the dictionary (%s)', (lang) => {
    const missing = new Set<string>();
    for (const text of Object.values(t(lang))) {
      for (const char of text) if (!CHARS.has(char)) missing.add(char);
    }
    expect([...missing]).toEqual([]);
  });

  // Las ayudas de los navegadores viven fuera del diccionario (#75).
  it.each(LANGS)('covers every browser help line (%s)', (lang) => {
    const missing = new Set<string>();
    for (const browser of BROWSER_HELP) {
      const help = t(lang).privacyHelp.replace('{vendor}', browser.vendor);
      for (const text of [browser.name[lang], browser.path[lang], help]) {
        for (const char of text) if (!CHARS.has(char)) missing.add(char);
      }
    }
    expect([...missing]).toEqual([]);
  });

  // El woff2 es generado a mano (README, "Fuente"): si alguien agrega un
  // carácter a chars.txt y no lo regenera, se vería con la de respaldo.
  it('ships every character of chars.txt in the woff2', () => {
    const codepoints = woff2Codepoints(readFileSync(WOFF2));
    const missing = [...CHARS].filter(
      (char) => !codepoints.has(char.codePointAt(0) ?? 0),
    );
    expect(missing).toEqual([]);
  });

  it('ships a woff2 within 60 KB', () => {
    expect(readFileSync(WOFF2).subarray(0, 4).toString('latin1')).toBe('wOF2');
    expect(statSync(WOFF2).size).toBeLessThanOrEqual(61_440);
  });

  // Sin las instrucciones de hinting, Chrome en Linux y Android separa
  // letras como "t" y "f" en tamaños chicos ("Grat is"). Se vio en las
  // capturas de celular del #26.
  it('keeps the hinting tables', () => {
    expect(
      woff2Directory(readFileSync(WOFF2)).tables.map((t) => t.tag),
    ).toEqual(expect.arrayContaining(['gasp', 'prep']));
  });

  it('keeps ≈ out until #35 decides', () => {
    expect(CHARS.has('≈')).toBe(false);
  });
});
