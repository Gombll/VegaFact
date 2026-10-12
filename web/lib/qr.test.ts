import { test } from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { qrMatrix } from './qr-matrix.ts';
import { scannedBottleCode } from './qr.ts';

/** Rasterizes a QR matrix (with quiet zone) into RGBA pixels, as a camera frame would provide. */
function render(matrix: boolean[][], scale = 4) {
  const size = (matrix.length + 8) * scale;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (!dark) return;
      for (let y = 0; y < scale; y++)
        for (let x = 0; x < scale; x++) {
          const i = (((r + 4) * scale + y) * size + (c + 4) * scale + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
    }),
  );
  return { data, size };
}

void test('label QR codes decode back to the bottle code with the camera decoder', () => {
  for (const code of ['OX-1001', 'CO2/ALQ-000123', 'N2 ÑANDÚ 7']) {
    const { data, size } = render(qrMatrix(code));
    assert.equal(jsQR(data, size, size)?.data, code);
  }
});

void test('scanned text is normalized to a bottle code', () => {
  assert.equal(scannedBottleCode('  ox-1001\n'), 'OX-1001');
  assert.equal(scannedBottleCode(''), null);
  assert.equal(scannedBottleCode('A'.repeat(61)), null);
  assert.equal(scannedBottleCode('OX\u00071'), null);
});
