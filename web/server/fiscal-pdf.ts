import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import { clean } from './pdf.ts';
import { drawQr } from './technical-pdf.ts';
import { amountInWords } from '../lib/amount-words.ts';
import { statusText } from '../lib/sunat-status.ts';

const A4: [number, number] = [595.28, 841.89];
const navy = rgb(0.08, 0.15, 0.25),
  blue = rgb(0.18, 0.35, 0.8),
  muted = rgb(0.39, 0.45, 0.55),
  line = rgb(0.85, 0.88, 0.92),
  warn = rgb(0.6, 0.35, 0.02),
  warnBg = rgb(1, 0.95, 0.85);

export type FiscalLine = { description: string; unitCode: string; quantity: string; unitValue: string; discount?: string; taxCategory: string };
export type FiscalPdfSource = {
  company: { name: string; ruc: string; address: string };
  type: '01' | '03' | '07' | '08';
  series: string;
  number: number;
  issueDate: string;
  sale: string;
  customer: { documentType: string; documentNumber: string; name: string; address?: string };
  payment: { condition: string; installments?: { amount: string; dueDate: string }[] };
  lines: FiscalLine[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  status: string;
  /** Production documents are not supported yet; every printed document is marked as a test. */
  beta: boolean;
  /** Credit and debit notes: the document they modify and SUNAT's reason (catalog 09 or 10). */
  note?: { reference: string; reasonCode: string; reason: string; description: string };
};

const unitNames: Record<string, string> = { MTQ: 'm3', KGM: 'kg', NIU: 'unidad', DAY: 'día', MON: 'mes', ZZ: 'servicio' };
const cents = (value: string | undefined) => Math.round(Number(value || 0) * 100);
const soles = (c: number) => 'S/ ' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** SUNAT's QR content for printed documents: RUC|type|series|number|IGV|total|date|customer doc type|customer doc|. */
export function fiscalQr(s: Pick<FiscalPdfSource, 'company' | 'type' | 'series' | 'number' | 'issueDate' | 'customer' | 'taxCents' | 'totalCents'>) {
  return [s.company.ruc, s.type, s.series, s.number, (s.taxCents / 100).toFixed(2), (s.totalCents / 100).toFixed(2), s.issueDate, s.customer.documentType, s.customer.documentNumber, ''].join('|');
}

/** Wraps text to a width, in at most `max` lines. */
function wrap(font: PDFFont, value: string, size: number, width: number, max = 3) {
  const words = clean(value).split(/\s+/), lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? current + ' ' + word : word;
    if (font.widthOfTextAtSize(next, size) <= width) current = next;
    else { if (current) lines.push(current); current = word; }
  }
  if (current) lines.push(current);
  return lines.length > max ? [...lines.slice(0, max - 1), lines.slice(max - 1).join(' ').slice(0, 60) + '…'] : lines;
}

/** Printed representation of an electronic invoice, receipt, credit or debit note, with the SUNAT QR. */
export async function buildFiscalPdf(s: FiscalPdfSource) {
  const name = s.type === '01' ? 'FACTURA ELECTRÓNICA' : s.type === '07' ? 'NOTA DE CRÉDITO ELECTRÓNICA' : s.type === '08' ? 'NOTA DE DÉBITO ELECTRÓNICA' : 'BOLETA DE VENTA ELECTRÓNICA';
  const code = `${s.series}-${String(s.number).padStart(8, '0')}`;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${name} ${code}`);
  pdf.setAuthor(s.company.name);
  pdf.setSubject('Representación impresa generada por VegaFact');
  const font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages: PDFPage[] = [];
  let page = pdf.addPage(A4), y = 0;
  pages.push(page);
  const text = (value: unknown, x: number, yy: number, size = 9, strong = false, color = navy) =>
    page.drawText(clean(value), { x, y: yy, size, font: strong ? bold : font, color });
  const right = (value: string, x: number, yy: number, size = 9, strong = false, color = navy) =>
    text(value, x - (strong ? bold : font).widthOfTextAtSize(clean(value), size), yy, size, strong, color);

  // Issuer on the left, document box on the right.
  text(s.company.name, 40, 790, 15, true);
  wrap(font, s.company.address || '', 9, 300, 2).forEach((l, i) => text(l, 40, 772 - i * 12, 9, false, muted));
  page.drawRectangle({ x: 365, y: 735, width: 190, height: 72, borderColor: navy, borderWidth: 1 });
  [`RUC ${s.company.ruc}`, name, code].forEach((value, i) => {
    const size = i === 1 ? (s.type === '03' ? 9.5 : s.type === '07' || s.type === '08' ? 9 : 11) : 11;
    const w = bold.widthOfTextAtSize(clean(value), size);
    text(value, 460 - w / 2, 788 - i * 20, size, true, i === 1 ? blue : navy);
  });
  y = 715;
  if (s.beta) {
    page.drawRectangle({ x: 40, y: y - 8, width: 515, height: 22, color: warnBg });
    text('SIN VALOR TRIBUTARIO · Comprobante emitido en el entorno de pruebas (beta) de SUNAT', 48, y - 1, 8.5, true, warn);
    y -= 34;
  }

  // Customer and terms.
  const facts: [string, string][] = [
    [s.customer.documentType === '6' ? 'RUC' : 'DNI', s.customer.documentNumber],
    ['Fecha de emisión', s.issueDate],
    ['Cliente', s.customer.name],
    ['Moneda', 'Soles (PEN)'],
    ['Dirección', s.customer.address || '—'],
    s.note ? ['Modifica a', s.note.reference] : ['Forma de pago', s.payment.condition === 'Credito' ? 'Crédito' : 'Contado'],
  ];
  for (let i = 0; i < facts.length; i += 2) {
    for (const [column, pair] of [facts[i], facts[i + 1]].entries()) {
      const x = column === 0 ? 40 : 330;
      text(pair[0], x, y, 8, false, muted);
      wrap(font, pair[1], 9, column === 0 ? 210 : 165, 1).forEach((l) => text(l, x + 70, y, 9, true));
    }
    y -= 15;
  }
  if (s.note) {
    text(`Motivo ${s.note.reasonCode} · ${s.note.reason}`, 40, y, 8.5, true);
    y -= 12;
    wrap(font, s.note.description, 8, 515, 2).forEach((l) => { text(l, 40, y, 8, false, muted); y -= 11; });
    y -= 11;
  } else {
    text(`Venta interna ${s.sale}`, 40, y, 8, false, muted);
    y -= 22;
  }

  // Lines.
  // Right edges for the numeric columns.
  const cols = { qty: 40, unit: 88, desc: 136, value: 405, discount: 462, total: 551 };
  const head = () => {
    page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 20, color: rgb(0.94, 0.95, 0.97) });
    text('Cant.', cols.qty + 4, y, 8, true, muted);
    text('Unidad', cols.unit, y, 8, true, muted);
    text('Descripción', cols.desc, y, 8, true, muted);
    right('V. unitario', cols.value, y, 8, true, muted);
    right('Desc.', cols.discount, y, 8, true, muted);
    right('Valor de venta', cols.total, y, 8, true, muted);
    y -= 22;
  };
  const ensure = (needed: number) => {
    if (y - needed >= 90) return;
    page = pdf.addPage(A4);
    pages.push(page);
    y = 790;
    text(`${name} ${code} · continuación`, 40, y, 9, true, muted);
    y -= 26;
    head();
  };
  head();
  for (const l of s.lines) {
    const description = wrap(font, l.description + (l.taxCategory === '20' ? ' (exonerado)' : l.taxCategory === '30' ? ' (inafecto)' : ''), 8.5, 200);
    ensure(description.length * 11 + 8);
    const value = Math.round(Number(l.quantity) * cents(l.unitValue)) - cents(l.discount);
    text(l.quantity, cols.qty + 4, y, 8.5);
    text(unitNames[l.unitCode] ?? l.unitCode, cols.unit, y, 8.5);
    description.forEach((d, i) => text(d, cols.desc, y - i * 11, 8.5));
    right(Number(l.unitValue).toFixed(2), cols.value, y, 8.5);
    right(l.discount ? Number(l.discount).toFixed(2) : '—', cols.discount, y, 8.5);
    right((value / 100).toFixed(2), cols.total, y, 8.5, true);
    y -= description.length * 11 + 4;
    page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.4, color: line });
    y -= 13;
  }

  // Totals by tax treatment.
  const base = (category: string) => s.lines.filter((l) => l.taxCategory === category)
    .reduce((n, l) => n + Math.round(Number(l.quantity) * cents(l.unitValue)) - cents(l.discount), 0);
  const totals: [string, number, boolean][] = [
    ['Op. gravadas', base('10'), false],
    ...(base('20') ? [['Op. exoneradas', base('20'), false] as [string, number, boolean]] : []),
    ...(base('30') ? [['Op. inafectas', base('30'), false] as [string, number, boolean]] : []),
    ['IGV (18 %)', s.taxCents, false],
    ['Importe total', s.totalCents, true],
  ];
  ensure(totals.length * 16 + 120);
  y -= 4;
  for (const [label, amount, strong] of totals) {
    text(label, 380, y, strong ? 10 : 9, strong, strong ? navy : muted);
    right(soles(amount), 555, y, strong ? 10.5 : 9, strong);
    y -= strong ? 18 : 15;
  }
  const legend = wrap(bold, 'SON: ' + amountInWords(s.totalCents), 8.5, 515, 2);
  legend.forEach((l) => { text(l, 40, y, 8.5, true); y -= 12; });
  y -= 6;

  if (s.payment.condition === 'Credito' && s.payment.installments?.length) {
    ensure(20 + s.payment.installments.length * 13);
    text('Información del crédito', 40, y, 9, true, blue);
    y -= 14;
    s.payment.installments.forEach((q, i) => {
      text(`Cuota ${String(i + 1).padStart(3, '0')}`, 40, y, 8.5);
      text(`Vence ${q.dueDate}`, 120, y, 8.5);
      right(soles(cents(q.amount)), 300, y, 8.5, true);
      y -= 13;
    });
    y -= 6;
  }

  // QR and legal text.
  ensure(100);
  drawQr(page, fiscalQr(s), 40, y - 86, 86);
  const note = [
    `Representación impresa de la ${name}.`,
    `Estado: ${statusText(s.status, s.beta ? 'beta' : 'production')}.`,
    s.beta ? 'Documento de prueba: no sustenta costo, gasto ni crédito fiscal.' : 'Consulte su validez en www.sunat.gob.pe.',
  ];
  note.forEach((n, i) => text(n, 140, y - 20 - i * 13, 8.5, i === 0, i === 0 ? navy : muted));

  pages.forEach((p, index) => {
    p.drawLine({ start: { x: 40, y: 60 }, end: { x: 555, y: 60 }, thickness: 0.5, color: line });
    p.drawText(clean(`${name} ${code} · ${s.company.name}`), { x: 40, y: 44, size: 8, font, color: muted });
    p.drawText(`${index + 1} / ${pages.length}`, { x: 520, y: 44, size: 8, font, color: muted });
  });
  return pdf.save();
}
