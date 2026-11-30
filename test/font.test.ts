import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS, t } from '../src/ui/i18n/index.ts';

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

// Lee las etiquetas de la tabla de directorio de un WOFF2
// (https://www.w3.org/TR/WOFF2/#table_dir_format).
function woff2Tables(data: Buffer): string[] {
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
  const tags: string[] = [];
  for (let i = 0; i < count; i++) {
    const flags = data[offset++] ?? 0;
    let tag = KNOWN_TAGS[flags & 0x3f] ?? '';
    if ((flags & 0x3f) === 0x3f) {
      tag = data.toString('latin1', offset, offset + 4);
      offset += 4;
    }
    readBase128();
    const transform = (flags >> 6) & 0x03;
    const transformed =
      tag === 'glyf' || tag === 'loca' ? transform === 0 : transform !== 0;
    if (transformed) readBase128();
    tags.push(tag);
  }
  return tags;
}

describe('Figtree subset', () => {
  it.each(LANGS)('covers every character of the dictionary (%s)', (lang) => {
    const missing = new Set<string>();
    for (const text of Object.values(t(lang))) {
      for (const char of text) if (!CHARS.has(char)) missing.add(char);
    }
    expect([...missing]).toEqual([]);
  });

  it('ships a woff2 within 60 KB', () => {
    expect(readFileSync(WOFF2).subarray(0, 4).toString('latin1')).toBe('wOF2');
    expect(statSync(WOFF2).size).toBeLessThanOrEqual(61_440);
  });

  // Sin las instrucciones de hinting, Chrome en Linux y Android separa
  // letras como "t" y "f" en tamaños chicos ("Grat is"). Se vio en las
  // capturas de celular del #26.
  it('keeps the hinting tables', () => {
    expect(woff2Tables(readFileSync(WOFF2))).toEqual(
      expect.arrayContaining(['gasp', 'prep']),
    );
  });

  it('keeps ≈ out until #35 decides', () => {
    expect(CHARS.has('≈')).toBe(false);
  });
});
