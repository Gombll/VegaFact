import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
export type PdfSource = {
  kind: string;
  title: string;
  id: string;
  date: string;
  company: { name: string; ruc: string; address: string };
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
export const clean = (s: unknown) =>
  (typeof s === 'string' || typeof s === 'number' ? String(s) : '')
    .replace(/[\u2080-\u2089]/g, (c) => String(c.charCodeAt(0) - 0x2080))
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[^\x20-\x7e\xa0-\xff\n]/g, ' ');
export async function buildPdf(source: PdfSource) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${source.title} ${source.id}`);
  pdf.setAuthor(source.company.name);
  pdf.setSubject('Documento generado por VegaFact');
  const font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.08, 0.15, 0.25),
    blue = rgb(0.18, 0.35, 0.8),
    muted = rgb(0.39, 0.45, 0.55);
  const pages: ReturnType<typeof pdf.addPage>[] = [];
  let page = pdf.addPage([595.28, 841.89]),
    y = 790;
  pages.push(page);
  const wrap = (value: unknown, width: number, size = 10, strong = false) => {
    const f = strong ? bold : font;
    const lines: string[] = [];
    for (const paragraph of clean(value).split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        if (
          f.widthOfTextAtSize((line ? line + ' ' : '') + word, size) > width
        ) {
          if (line) {
            lines.push(line);
            line = '';
          }
          let remaining = word;
          while (f.widthOfTextAtSize(remaining, size) > width) {
            let i = 1;
            while (
              i < remaining.length &&
              f.widthOfTextAtSize(remaining.slice(0, i + 1), size) <= width
            )
              i++;
            lines.push(remaining.slice(0, i));
            remaining = remaining.slice(i);
          }
          line = remaining;
        } else line += (line ? ' ' : '') + word;
      }
      lines.push(line);
    }
    return lines;
  };
  const text = (
    value: unknown,
    x: number,
    yy: number,
    size = 10,
    strong = false,
    color = navy,
  ) =>
    page.drawText(clean(value), {
      x,
      y: yy,
      size,
      font: strong ? bold : font,
      color,
    });
  const header = (continued = false) => {
    page.drawRectangle({
      x: 0,
      y: 815,
      width: 595.28,
      height: 27,
      color: blue,
    });
    text('VegaFact', 40, 779, 22, true, blue);
    text(source.title, 40, 746, 16, true);
    const idLines = wrap(source.id, 510, 11, true);
    for (let i = 0; i < idLines.length; i++)
      text(idLines[i], 40, 726 - i * 15, 11, true);
    y = 700 - (idLines.length - 1) * 15;
    if (continued) {
      text('Continuación', 40, y, 9, false, muted);
      y -= 25;
    }
  };
  const nextPage = () => {
    page = pdf.addPage([595.28, 841.89]);
    pages.push(page);
    header(true);
  };
  const ensure = (height: number) => {
    if (y - height < 78) nextPage();
  };
  const paragraph = (
    value: unknown,
    size = 10,
    strong = false,
    color = navy,
  ) => {
    for (const line of wrap(value, 515, size, strong)) {
      ensure(size + 8);
      text(line, 40, y, size, strong, color);
      y -= size + 5;
    }
    y -= 5;
  };
  header();
  paragraph(source.company.name, 12, true);
  paragraph('RUC: ' + (source.company.ruc || 'Sin configurar'), 10);
  if (source.company.address) paragraph(source.company.address);
  y -= 7;
  paragraph('Fecha: ' + source.date, 10, true);
  paragraph((source.kind === 'cash' ? 'Responsable de apertura: ' : source.kind.startsWith('purchase') ? 'Proveedor: ' : 'Cliente: ') + source.client.name, 11, true);
  if (source.kind !== 'cash') paragraph('Documento: ' + source.client.doc);
  if (source.client.address) paragraph('Dirección: ' + source.client.address);
  y -= 10;
  // Cash reports and statements list amounts only (no quantity, unit price or discount).
  const amountOnly = ['cash', 'client-statement'].includes(source.kind);
  const tableHeader = () => {
    ensure(32);
    page.drawRectangle({
      x: 40,
      y: y - 12,
      width: 515,
      height: 27,
      color: rgb(0.93, 0.95, 0.98),
    });
    text('Descripción', 48, y - 2, 9, true);
    if (!amountOnly) {
      text('Cant.', 330, y - 2, 9, true);
      text('P. unit.', 383, y - 2, 9, true);
      text('Desc.', 440, y - 2, 9, true);
    }
    text('Importe', 497, y - 2, 9, true);
    y -= 35;
  };
  const amount = (n: number) => n.toFixed(2);
  tableHeader();
  for (const row of source.rows) {
    const lines = wrap(row.description, amountOnly ? 420 : 268, 9);
    const height = lines.length * 14 + 18;
    if (y - height < 95) {
      nextPage();
      tableHeader();
    }
    for (let index = 0; index < lines.length; index++) {
      if (y < 96) {
        nextPage();
        tableHeader();
      }
      text(lines[index], 48, y, 9);
      if (index === 0) {
        if (!amountOnly) {
          text(String(row.quantity), 330, y, 9);
          text(amount(row.price), 383, y, 9);
          text(amount(row.discount), 440, y, 9);
        }
        text(amount(row.total), 497, y, 9);
      }
      y -= 14;
    }
    y -= 8;
    page.drawLine({
      start: { x: 40, y },
      end: { x: 555, y },
      thickness: 0.5,
      color: rgb(0.85, 0.88, 0.92),
    });
    y -= 13;
  }
  ensure(115);
  y -= 5;
  const summary = (label: string, value: number, strong = false) => {
    text(label, 350, y, 11, strong);
    text('S/ ' + amount(value), 460, y, 11, strong);
    y -= 23;
  };
  if (source.summary) source.summary.forEach(([label, value], i, all) => summary(label, value, i === all.length - 1));
  else if (source.kind === 'cash') summary('Saldo esperado', source.total, true);
  else {
    summary('Subtotal', source.subtotal);
    summary('Impuesto', source.tax);
    summary('TOTAL', source.total, true);
  }
  y -= 12;
  for (const note of source.notes) paragraph(note, 9, false, muted);
  if (source.kind === 'rental') {
    ensure(80);
    y -= 45;
    page.drawLine({
      start: { x: 45, y },
      end: { x: 250, y },
      thickness: 0.5,
      color: muted,
    });
    page.drawLine({
      start: { x: 320, y },
      end: { x: 550, y },
      thickness: 0.5,
      color: muted,
    });
    text('Responsable de la empresa', 75, y - 17, 9);
    text('Cliente / conformidad', 370, y - 17, 9);
  }
  pages.forEach((p, index) => {
    p.drawLine({
      start: { x: 40, y: 60 },
      end: { x: 555, y: 60 },
      thickness: 0.5,
      color: rgb(0.85, 0.88, 0.92),
    });
    p.drawText('VegaFact - Documento interno. No enviado a SUNAT.', {
      x: 40,
      y: 44,
      size: 8,
      font,
      color: muted,
    });
    p.drawText(`${index + 1} / ${pages.length}`, {
      x: 520,
      y: 44,
      size: 8,
      font,
      color: muted,
    });
  });
  return pdf.save();
}
