// Los pesos de BiRefNet viajan en fp16 y ORT los necesita en fp32 (ADR
// 0016). Con `Float16Array` lo hace el navegador; si no existe, se convierte
// en JS, bit a bit. Hay que conservar los subnormales: la comprobación del
// modelo se hizo con ellos (nota del #49 en el #51).

function checkLength(bytes: Uint8Array) {
  if (bytes.length % 2 !== 0) {
    throw new RangeError(
      `Los pesos fp16 necesitan un largo par (llegaron ${bytes.length} bytes).`,
    );
  }
}

function halfToFloat(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 0x1f;
  const fraction = bits & 0x3ff;
  // Cero o subnormal: fraction · 2^-24.
  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 0x1f) return fraction === 0 ? sign * Infinity : NaN;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

// Los 65.536 valores posibles, calculados una vez: convertir 44,6 millones
// de pesos es una búsqueda por peso.
let table: Float32Array | undefined;

// El valor de cada fp16 de 16 bits, little-endian.
export function fp16ToFp32Js(bytes: Uint8Array): Float32Array {
  checkLength(bytes);
  table ??= Float32Array.from({ length: 65536 }, (_, bits) =>
    halfToFloat(bits),
  );
  const out = new Float32Array(bytes.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = table[bytes[2 * i]! | (bytes[2 * i + 1]! << 8)]!;
  }
  return out;
}

export function fp16ToFp32(bytes: Uint8Array): Float32Array {
  checkLength(bytes);
  const Float16 = (
    globalThis as {
      Float16Array?: new (
        buffer: ArrayBufferLike,
        offset: number,
        length: number,
      ) => ArrayLike<number>;
    }
  ).Float16Array;
  if (!Float16 || bytes.byteOffset % 2 !== 0) return fp16ToFp32Js(bytes);
  // Convierte directo, sin pasar por un iterador de 44,6 millones de números.
  return new Float32Array(
    new Float16(bytes.buffer, bytes.byteOffset, bytes.length / 2),
  );
}
