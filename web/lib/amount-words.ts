// Amount in words for printed electronic documents: "CIENTO CUARENTA Y UNO CON 60/100 SOLES".

const units = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ',
  'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE',
  'VEINTIUNO', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const tens = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const hundreds = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

/** 0–999 in words; "UNO" stays as is (apocope to "UN" is applied by the caller before MIL/MILLONES). */
function upTo999(n: number): string {
  if (n === 100) return 'CIEN';
  const h = Math.floor(n / 100), rest = n % 100;
  const low = rest < 30 ? units[rest] : tens[Math.floor(rest / 10)] + (rest % 10 ? ' Y ' + units[rest % 10] : '');
  return [hundreds[h], low].filter(Boolean).join(' ');
}

/** "UNO"/"VEINTIUNO" become "UN"/"VEINTIÚN" before "MIL" or "MILLONES". */
const apocope = (words: string) => words.replace(/VEINTIUNO$/, 'VEINTIÚN').replace(/UNO$/, 'UN');

/** Whole number in words, up to 999 999 999 999. */
export function integerWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999_999) throw new RangeError('Importe fuera de rango');
  if (n === 0) return 'CERO';
  const millions = Math.floor(n / 1_000_000), thousands = Math.floor((n % 1_000_000) / 1000), rest = n % 1000;
  const parts: string[] = [];
  if (millions) parts.push(millions === 1 ? 'UN MILLÓN' : apocope(integerWords(millions)) + ' MILLONES');
  if (thousands) parts.push(thousands === 1 ? 'MIL' : apocope(upTo999(thousands)) + ' MIL');
  if (rest) parts.push(upTo999(rest));
  return parts.join(' ');
}

/** Amount in cents as the legend printed on Peruvian invoices. */
export function amountInWords(cents: number, currency = 'SOLES') {
  const whole = Math.floor(Math.round(cents) / 100), fraction = Math.round(cents) % 100;
  return `${integerWords(whole)} CON ${String(fraction).padStart(2, '0')}/100 ${currency}`;
}
