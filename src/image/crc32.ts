// CRC-32 (IEEE 802.3, el de ZIP y PNG) con tabla. `previous` permite
// calcularlo por partes: crc32(b, crc32(a)) === crc32(a + b).

const TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array, previous = 0): number {
  let crc = ~previous >>> 0;
  // Bucle con índice: con for…of y `?? 0` es unas 3,5 veces más lento, y
  // corre sobre PNG de hasta ~100 MB (revisión final, #45).
  for (let i = 0, n = bytes.length; i < n; i++) {
    crc = TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return ~crc >>> 0;
}
