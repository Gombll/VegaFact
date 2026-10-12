import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { workbook } from './xlsx.ts';

void test('workbook contains one valid sheet per entry with escaped text and numbers', () => {
  const files = unzipSync(workbook([
    { name: 'Ventas: <octubre>', rows: [['Producto', 'Total'], ['Oxígeno & Argón', 141.6], ['=HYPERLINK("x")', null]] },
    { name: 'Ventas: <octubre>', rows: [['Vacía']] },
  ]));
  assert.ok(files['[Content_Types].xml'] && files['xl/workbook.xml'] && files['xl/styles.xml']);
  const book = strFromU8(files['xl/workbook.xml']);
  assert.match(book, /name="Ventas  &lt;octubre&gt;"/);
  assert.match(book, /name="Ventas  &lt;octubre&gt; 2"/);
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /<t xml:space="preserve">Oxígeno &amp; Argón<\/t>/);
  assert.match(sheet, /<c r="B2"><v>141.6<\/v><\/c>/);
  // Formula-like text is stored as an inline string, never as a formula.
  assert.doesNotMatch(sheet, /<f>/);
  assert.match(sheet, /t="inlineStr"[^>]*><is><t xml:space="preserve">=HYPERLINK/);
});
