import { BrandPdf, addDays, clean, displayDate, money } from './pdf-brand.ts';
import type { Brand } from './pdf-brand.ts';
export { clean } from './pdf-brand.ts';
export type PdfSource = {
  kind: string;
  title: string;
  id: string;
  date: string;
  company: Brand;
  client: { name: string; doc: string; address: string };
  rows: {
    description: string;
    quantity: number;
    price: number;
    discount: number;
    total: number;
  }[];
  subtotal: number;
  tax: number;
  total: number;
  notes: string[];
  /** Replaces the subtotal/tax/total block (e.g. charges, credits and balance of a statement). */
  summary?: [string, number][];
};

/** Documents handed to customers: they carry the payment accounts and the company's note. */
const customerKinds = ['sale', 'quote', 'rental', 'client-statement', 'payment', 'refund', 'guarantee'];
const partyLabel = (kind: string) => (kind === 'cash' ? 'Responsable de apertura' : kind.startsWith('purchase') ? 'Proveedor' : 'Cliente');

/** Internal documents (sale, quotation, contract, payments, cash closing, purchases, statements). */
export async function buildPdf(source: PdfSource) {
  const brand = source.company, quote = source.kind === 'quote';
  const doc = await BrandPdf.create(brand, { label: source.title.toUpperCase(), code: source.id }, {
    title: `${source.title} ${source.id}`,
    subject: quote ? 'Cotización' : 'Documento interno',
  });

  // Who the document is for, and its dates.
  const left: [string, string][] = [[partyLabel(source.kind), source.client.name]];
  if (source.kind !== 'cash') {
    if (source.client.doc) left.push([/^\d{11}$/.test(source.client.doc) ? 'RUC' : 'Documento', source.client.doc]);
    if (source.client.address) left.push(['Dirección', source.client.address]);
  }
  const right: [string, string][] = [['Fecha de emisión', displayDate(source.date)]];
  if (quote) {
    const until = addDays(String(source.date), brand.quoteValidityDays);
    if (until) right.push(['Válida hasta', `${displayDate(until)} (${brand.quoteValidityDays} días)`]);
  }
  right.push(['Moneda', 'Soles (PEN)']);
  // A quiet band: 12 pt above the first line, 10 pt below the last.
  const top = doc.y + 8, count = Math.max(left.length, right.length);
  doc.page.drawRectangle({ x: 40, y: top - 22 - (count - 1) * 15 - 10, width: 515, height: 22 + (count - 1) * 15 + 10, color: doc.zebra });
  doc.y = top - 20;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const a = left[i], b = right[i];
    if (a) { doc.text(a[0], 52, doc.y, { size: 7.5, color: doc.muted }); doc.text(a[1], 140, doc.y, { size: 9, strong: i === 0, maxWidth: 200 }); }
    if (b) { doc.text(b[0], 362, doc.y, { size: 7.5, color: doc.muted }); doc.text(b[1], 446, doc.y, { size: 9, strong: true, maxWidth: 102 }); }
    doc.y -= 15;
  }
  doc.y -= 22;

  // Lines. Cash reports and statements list amounts only.
  const amountOnly = ['cash', 'client-statement'].includes(source.kind);
  const cols = { qty: 352, price: 420, discount: 478, total: 547 };
  const head = () => {
    doc.page.drawRectangle({ x: 40, y: doc.y - 7, width: 515, height: 21, color: doc.tint });
    const o = { size: 7.5, strong: true, color: doc.accentText };
    doc.text('DESCRIPCIÓN', 50, doc.y, o);
    if (!amountOnly) { doc.right('CANT.', cols.qty, doc.y, o); doc.right('P. UNIT.', cols.price, doc.y, o); doc.right('DSCTO.', cols.discount, doc.y, o); }
    doc.right('IMPORTE', cols.total, doc.y, o);
    doc.y -= 24;
  };
  head();
  doc.continueWith(head);
  source.rows.forEach((row, index) => {
    const lines = doc.wrap(row.description, amountOnly ? 400 : 250, { size: 9 });
    const height = lines.length * 12.5 + 9;
    doc.ensure(Math.min(height, 200));
    if (index % 2 === 1) doc.page.drawRectangle({ x: 40, y: doc.y - height + 12, width: 515, height, color: doc.zebra });
    lines.forEach((l, i) => {
      if (i > 0 && doc.ensure(12.5)) { /* a very long description continues on the next page */ }
      doc.text(l, 50, doc.y, { size: 9 });
      if (i === 0) {
        if (!amountOnly) {
          doc.right(String(row.quantity), cols.qty, doc.y, { size: 9 });
          doc.right(money(row.price), cols.price, doc.y, { size: 9 });
          doc.right(row.discount ? money(row.discount) : '—', cols.discount, doc.y, { size: 9, color: row.discount ? doc.ink : doc.muted });
        }
        doc.right(money(row.total), cols.total, doc.y, { size: 9, strong: true });
      }
      doc.y -= 12.5;
    });
    doc.y -= 9;
  });
  doc.continueWith(null);
  doc.line(doc.y + 6);

  // Totals, right-aligned, with the final amount on the brand tint.
  const totals: [string, number][] = source.summary ?? (source.kind === 'cash'
    ? [['Saldo esperado', source.total]]
    : [['Subtotal', source.subtotal], ['Impuesto', source.tax], ['Total', source.total]]);
  doc.ensure(totals.length * 17 + 30);
  doc.y -= 10;
  totals.forEach(([label, value], i) => {
    const last = i === totals.length - 1;
    if (last) {
      if (i > 0) doc.y -= 6;
      doc.page.drawRectangle({ x: 340, y: doc.y - 8, width: 215, height: 24, color: doc.tint });
      doc.text(label.toUpperCase(), 352, doc.y, { size: 9.5, strong: true, color: doc.accentText });
      doc.right('S/ ' + money(value), 547, doc.y, { size: 11, strong: true });
      doc.y -= 30;
    } else {
      doc.text(label, 352, doc.y, { size: 9, color: doc.muted });
      doc.right('S/ ' + money(value), 547, doc.y, { size: 9 });
      doc.y -= 17;
    }
  });

  if (source.notes.length) {
    doc.y -= 2;
    for (const note of source.notes) doc.paragraph(note, { size: 8.5, color: doc.muted, gap: 2 });
    doc.y -= 6;
  }
  doc.closing({
    terms: quote ? { title: 'Condiciones de la cotización', text: brand.quoteTerms } : null,
    bankAccounts: ['sale', 'quote', 'rental', 'client-statement'].includes(source.kind),
    note: customerKinds.includes(source.kind),
  });
  if (source.kind === 'rental') doc.signatures('Por la empresa', 'Cliente · conformidad');

  return doc.save(
    quote
      ? `Cotización ${clean(source.id)} · Propuesta comercial sujeta a aceptación. No es un comprobante de pago.`
      : `${source.title} ${clean(source.id)} · Documento interno, no enviado a SUNAT. No reemplaza al comprobante electrónico.`,
  );
}
