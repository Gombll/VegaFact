import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountInWords, integerWords } from './amount-words.ts';

void test('integers in Spanish words', () => {
  const cases: [number, string][] = [
    [0, 'CERO'], [1, 'UNO'], [15, 'QUINCE'], [21, 'VEINTIUNO'], [30, 'TREINTA'], [45, 'CUARENTA Y CINCO'],
    [100, 'CIEN'], [101, 'CIENTO UNO'], [141, 'CIENTO CUARENTA Y UNO'], [500, 'QUINIENTOS'], [999, 'NOVECIENTOS NOVENTA Y NUEVE'],
    [1000, 'MIL'], [1001, 'MIL UNO'], [2500, 'DOS MIL QUINIENTOS'], [21000, 'VEINTIÚN MIL'], [101000, 'CIENTO UN MIL'],
    [1_000_000, 'UN MILLÓN'], [2_000_001, 'DOS MILLONES UNO'], [21_000_000, 'VEINTIÚN MILLONES'],
  ];
  for (const [n, words] of cases) assert.equal(integerWords(n), words, String(n));
  assert.throws(() => integerWords(-1));
  assert.throws(() => integerWords(1.5));
});

void test('amount legend as printed on invoices', () => {
  assert.equal(amountInWords(14160), 'CIENTO CUARENTA Y UNO CON 60/100 SOLES');
  assert.equal(amountInWords(100), 'UNO CON 00/100 SOLES');
  assert.equal(amountInWords(5), 'CERO CON 05/100 SOLES');
  assert.equal(amountInWords(2100000), 'VEINTIÚN MIL CON 00/100 SOLES');
  assert.equal(amountInWords(123456789), 'UN MILLÓN DOSCIENTOS TREINTA Y CUATRO MIL QUINIENTOS SESENTA Y SIETE CON 89/100 SOLES');
});
