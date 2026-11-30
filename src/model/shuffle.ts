// Los pesos fp16 viajan con byte shuffle: primero todos los bytes bajos y
// después todos los altos, porque así gzip comprime un 5–7 % más (ADR 0016).
// Esto los vuelve a intercalar: [bajo0, alto0, bajo1, alto1…].
export function unshuffle16(bytes: Uint8Array): Uint8Array {
  if (bytes.length % 2 !== 0) {
    throw new RangeError(
      `El byte shuffle de 16 bits necesita un largo par (llegaron ${bytes.length} bytes).`,
    );
  }
  const half = bytes.length / 2;
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < half; i++) {
    out[2 * i] = bytes[i]!;
    out[2 * i + 1] = bytes[half + i]!;
  }
  return out;
}
