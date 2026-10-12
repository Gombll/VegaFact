import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportArea, inkLength, isSignature } from './signature.ts';

void test('a tap or a tiny mark is not a signature; a real stroke is', () => {
  assert.equal(isSignature([]), false);
  assert.equal(isSignature([[{ x: 10, y: 10 }]]), false);
  assert.equal(isSignature([[{ x: 0, y: 0 }, { x: 30, y: 0 }]]), false);
  assert.equal(isSignature([[{ x: 0, y: 0 }, { x: 30, y: 0 }], [{ x: 0, y: 10 }, { x: 0, y: 40 }]]), true);
  assert.equal(inkLength([[{ x: 0, y: 0 }, { x: 3, y: 4 }]]), 5);
});

void test('export area crops to the strokes with padding and bounded resolution', () => {
  assert.equal(exportArea([]), null);
  const area = exportArea([[{ x: 100, y: 50 }, { x: 300, y: 90 }]], { padding: 10 })!;
  assert.deepEqual([area.left, area.top, area.width, area.height, area.scale], [90, 40, 220, 60, 2]);
  assert.deepEqual([area.pixelWidth, area.pixelHeight], [440, 120]);
  const wide = exportArea([[{ x: 0, y: 0 }, { x: 2000, y: 10 }]], { padding: 0 })!;
  assert.equal(wide.pixelWidth, 1200);
  assert.ok(wide.pixelHeight >= 1);
});
