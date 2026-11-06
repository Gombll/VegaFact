import { BrandPdf, displayDate, money } from './pdf-brand.ts';
import type { Brand } from './pdf-brand.ts';
import { drawQr } from './technical-pdf.ts';
import { amountInWords } from '../lib/amount-words.ts';
import { statusText } from '../lib/sunat-status.ts';

export type FiscalLine = { description: string; unitCode: string; quantity: string; unitValue: string; discount?: string; taxCategory: string };
export type FiscalPdfSource = {
  company: Brand;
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
const soles = (c: number) => 'S/ ' + money(c / 100);

/** SUNAT's QR content for printed documents: RUC|type|series|number|IGV|total|date|customer doc type|customer doc|. */
export function fiscalQr(s: Pick<FiscalPdfSource, 'company' | 'type' | 'series' | 'number' | 'issueDate' | 'customer' | 'taxCents' | 'totalCents'>) {
  return [s.company.ruc, s.type, s.series, s.number, (s.taxCents / 100).toFixed(2), (s.totalCents / 100).toFixed(2), s.issueDate, s.customer.documentType, s.customer.documentNumber, ''].join('|');
}

/** Printed representation of an electronic invoice, receipt, credit or debit note, with the SUNAT QR. */
export async function buildFiscalPdf(s: FiscalPdfSource) {
  const name = s.type === '01' ? 'FACTURA ELECTRÓNICA' : s.type === '07' ? 'NOTA DE CRÉDITO ELECTRÓNICA' : s.type === '08' ? 'NOTA DE DÉBITO ELECTRÓNICA' : 'BOLETA DE VENTA ELECTRÓNICA';
  const code = `${s.series}-${String(s.number).padStart(8, '0')}`;
  const doc = await BrandPdf.create(s.company, { label: name, code }, { title: `${name} ${code}`, subject: 'Representación impresa de comprobante electrónico' });
  if (s.beta) doc.banner('SIN VALOR TRIBUTARIO · Comprobante emitido en el entorno de pruebas (beta) de SUNAT');

  // Customer and terms.
  doc.facts([
    [s.customer.documentType === '6' ? 'RUC' : 'DNI', s.customer.documentNumber],
    ['Fecha de emisión', displayDate(s.issueDate)],
    ['Cliente', s.customer.name],
    ['Moneda', 'Soles (PEN)'],
    ['Dirección', s.customer.address || '—'],
    s.note ? ['Modifica a', s.note.reference] : ['Forma de pago', s.payment.condition === 'Credito' ? 'Crédito' : 'Contado'],
  ], { labelWidth: 80 });
  if (s.note) {
    doc.y -= 2;
    doc.text(`Motivo ${s.note.reasonCode} · ${s.note.reason}`, 40, doc.y, { size: 8.5, strong: true });
    doc.y -= 13;
    doc.paragraph(s.note.description, { size: 8, color: doc.muted });
  } else {
    doc.text(`Venta interna ${s.sale}`, 40, doc.y, { size: 7.5, color: doc.muted });
    doc.y -= 12;
  }
  doc.y -= 12;

  // Lines; right edges for the numeric columns.
  const cols = { qty: 40, unit: 84, desc: 134, value: 412, discount: 466, total: 547 };
  const head = () => {
    doc.page.drawRectangle({ x: 40, y: doc.y - 7, width: 515, height: 21, color: doc.tint });
    const o = { size: 7.5, strong: true, color: doc.accentText };
    doc.text('CANT.', cols.qty + 8, doc.y, o);
    doc.text('UNIDAD', cols.unit, doc.y, o);
    doc.text('DESCRIPCIÓN', cols.desc, doc.y, o);
    doc.right('V. UNITARIO', cols.value, doc.y, o);
    doc.right('DSCTO.', cols.discount, doc.y, o);
    doc.right('VALOR DE VENTA', cols.total, doc.y, o);
    doc.y -= 24;
  };
  head();
  doc.continueWith(head);
  s.lines.forEach((l, index) => {
    const description = doc.wrap(l.description + (l.taxCategory === '20' ? ' (exonerado)' : l.taxCategory === '30' ? ' (inafecto)' : ''), 225, { size: 8.5 }).slice(0, 6);
    const height = description.length * 11.5 + 9;
    doc.ensure(height);
    if (index % 2 === 1) doc.page.drawRectangle({ x: 40, y: doc.y - height + 12, width: 515, height, color: doc.zebra });
    const value = Math.round(Number(l.quantity) * cents(l.unitValue)) - cents(l.discount);
    doc.text(l.quantity, cols.qty + 8, doc.y, { size: 8.5 });
    doc.text(unitNames[l.unitCode] ?? l.unitCode, cols.unit, doc.y, { size: 8.5 });
    description.forEach((d, i) => doc.text(d, cols.desc, doc.y - i * 11.5, { size: 8.5 }));
    doc.right(money(Number(l.unitValue)), cols.value, doc.y, { size: 8.5 });
    doc.right(l.discount && Number(l.discount) ? money(Number(l.discount)) : '—', cols.discount, doc.y, { size: 8.5, color: l.discount && Number(l.discount) ? doc.ink : doc.muted });
    doc.right(money(value / 100), cols.total, doc.y, { size: 8.5, strong: true });
    doc.y -= height;
  });
  doc.continueWith(null);
  doc.line(doc.y + 6);

  // Totals by tax treatment, with the amount in words beside them.
  const base = (category: string) => s.lines.filter((l) => l.taxCategory === category)
    .reduce((n, l) => n + Math.round(Number(l.quantity) * cents(l.unitValue)) - cents(l.discount), 0);
  const totals: [string, number][] = [
    ['Op. gravadas', base('10')],
    ...(base('20') ? [['Op. exoneradas', base('20')] as [string, number]] : []),
    ...(base('30') ? [['Op. inafectas', base('30')] as [string, number]] : []),
    ['IGV (18 %)', s.taxCents],
    ['Importe total', s.totalCents],
  ];
  doc.ensure(totals.length * 17 + 40);
  doc.y -= 12;
  const words = doc.wrap('SON: ' + amountInWords(s.totalCents), 270, { size: 8.5, strong: true }).slice(0, 3);
  words.forEach((w, i) => doc.text(w, 40, doc.y - i * 12, { size: 8.5, strong: true }));
  totals.forEach(([label, amount], i) => {
    if (i === totals.length - 1) {
      doc.y -= 6;
      doc.page.drawRectangle({ x: 340, y: doc.y - 8, width: 215, height: 24, color: doc.tint });
      doc.text(label.toUpperCase(), 352, doc.y, { size: 9.5, strong: true, color: doc.accentText });
      doc.right(soles(amount), 547, doc.y, { size: 11, strong: true });
      doc.y -= 30;
    } else {
      doc.text(label, 352, doc.y, { size: 9, color: doc.muted });
      doc.right(soles(amount), 547, doc.y, { size: 9 });
      doc.y -= 17;
    }
  });

  if (s.payment.condition === 'Credito' && s.payment.installments?.length) {
    doc.section('Información del crédito');
    s.payment.installments.forEach((q, i) => {
      doc.ensure(13);
      doc.text(`Cuota ${String(i + 1).padStart(3, '0')}`, 40, doc.y, { size: 8.5 });
      doc.text(`Vence ${displayDate(q.dueDate)}`, 120, doc.y, { size: 8.5 });
      doc.right(soles(cents(q.amount)), 300, doc.y, { size: 8.5, strong: true });
      doc.y -= 13;
    });
    doc.y -= 6;
  }
  doc.closing({ bankAccounts: s.type === '01' || s.type === '03', note: true });

  // QR and legal text.
  doc.ensure(104);
  doc.y -= 6;
  drawQr(doc.page, fiscalQr(s), 40, doc.y - 86, 86);
  [
    `Representación impresa de la ${name}.`,
    `Estado: ${statusText(s.status, s.beta ? 'beta' : 'production')}.`,
    s.beta ? 'Documento de prueba: no sustenta costo, gasto ni crédito fiscal.' : 'Consulte su validez en www.sunat.gob.pe.',
  ].forEach((n, i) => doc.text(n, 140, doc.y - 22 - i * 13, { size: 8.5, strong: i === 0, color: i === 0 ? doc.ink : doc.muted }));
  doc.y -= 96;

  return doc.save(`${name} ${code} · ${s.company.legalName || s.company.name} · R.U.C. ${s.company.ruc}`);
}
