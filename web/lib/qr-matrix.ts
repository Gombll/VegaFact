import qrcode from 'qrcode-generator';

// Byte mode defaults to Latin-1; scanners (and jsQR) read UTF-8, so codes such as "Ñ" must be encoded as UTF-8.
qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s));

/** QR module matrix (true = dark) with medium error correction, enough for scuffed labels. */
export function qrMatrix(value: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(value, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => qr.isDark(row, col)));
}
