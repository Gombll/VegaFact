import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { BrandPdf, displayDate } from './pdf-brand.ts';
import type { Brand } from './pdf-brand.ts';
import type { PDFFont, PDFPage } from 'pdf-lib';
import { clean } from './pdf.ts';
import { qrMatrix } from '../lib/qr-matrix.ts';

const A4: [number, number] = [595.28, 841.89];
const mm = 72 / 25.4;
const navy = rgb(0.08, 0.15, 0.25),
  muted = rgb(0.39, 0.45, 0.55);

/** Draws a QR code with its 4-module quiet zone inside a `size` × `size` square whose bottom-left is (x, y). */
export function drawQr(page: PDFPage, value: string, x: number, y: number, size: number) {
  const matrix = qrMatrix(value);
  const modules = matrix.length + 8,
    unit = size / modules;
  page.drawRectangle({ x, y, width: size, height: size, color: rgb(1, 1, 1) });
  matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark)
        page.drawRectangle({
          x: x + (c + 4) * unit,
          y: y + size - (r + 5) * unit,
          width: unit + 0.05,
          height: unit + 0.05,
          color: rgb(0, 0, 0),
        });
    }),
  );
}

/** Shrinks text to fit a width, down to a minimum size. */
function fitted(font: PDFFont, value: string, width: number, size: number, min = 6) {
  let s = size;
  while (s > min && font.widthOfTextAtSize(value, s) > width) s -= 0.5;
  return s;
}

export type LabelBottle = { id: string; gas: string; capacity: string; serial?: string | null; owner?: string };

/**
 * One label per cylinder on A4 sheets of 3 × 8 labels of 70 × 37 mm (common adhesive sheets),
 * printed at 100 % scale. The QR encodes only the bottle code.
 */
export async function buildBottleLabels(bottles: LabelBottle[], company: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Etiquetas de botellas');
  pdf.setAuthor(company);
  pdf.setSubject('Etiquetas QR generadas por VegaFact');
  const font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 70 * mm,
    height = 37 * mm,
    columns = 3,
    rows = 8,
    top = A4[1] - (A4[1] - rows * height) / 2;
  let page: PDFPage | null = null;
  bottles.forEach((bottle, index) => {
    const slot = index % (columns * rows);
    if (slot === 0) page = pdf.addPage(A4);
    const x = (slot % columns) * width,
      y = top - (Math.floor(slot / columns) + 1) * height;
    const qr = height - 12;
    drawQr(page!, bottle.id, x + 6, y + 6, qr);
    const textX = x + qr + 12,
      textWidth = width - qr - 18;
    const code = clean(bottle.id),
      put = (value: string, yy: number, size: number, f = font, color = navy) => {
        const v = clean(value);
        page!.drawText(v, { x: textX, y: yy, size: fitted(f, v, textWidth, size), font: f, color });
      };
    put(company, y + height - 16, 7, font, muted);
    page!.drawText(code, { x: textX, y: y + height - 36, size: fitted(bold, code, textWidth, 15), font: bold, color: navy });
    put(`${bottle.gas} · ${bottle.capacity}`, y + height - 52, 9);
    if (bottle.serial) put('Serie ' + bottle.serial, y + height - 66, 7.5, font, muted);
    if (bottle.owner && bottle.owner !== 'Empresa') put('Propietario: ' + bottle.owner, y + 10, 7, font, muted);
  });
  if (!bottles.length) pdf.addPage(A4);
  return pdf.save();
}

export type ServiceReport = {
  company: Brand;
  order: {
    id: string;
    type: string;
    technician: string;
    date: string;
    state: string;
    result: string;
    completedDate: string;
    disposition: string;
    nextDate: string;
    testPressure: number | null;
    permanentExpansion: number | null;
    lot: string;
    gasQuantity: number;
  };
  bottle: {
    id: string;
    gas: string;
    capacity: string;
    serial: string | null;
    brand: string;
    owner: string;
    manufactured: string;
    lastTest: string;
    date: string;
    nextInspection: string;
  };
  checklist: { item: string; result: string | null }[];
  hydrostatic: boolean;
  maxExpansion: number;
};

/**
 * Work order (pending: blank checklist to fill on paper) or technical report (completed:
 * recorded checklist, measurements and disposition) for one service order.
 */
export async function buildServiceReport(source: ServiceReport) {
  const pending = source.order.state === 'Pendiente';
  const title = pending ? 'Orden de trabajo técnico' : 'Informe técnico';
  const doc = await BrandPdf.create(source.company, { label: title.toUpperCase(), code: source.order.id, detail: source.order.state }, {
    title: `${title} ${source.order.id}`,
    subject: 'Documento técnico',
  });

  // The bottle's QR sits beside its facts, so the printed sheet can be matched to the cylinder.
  doc.section('Botella');
  const qrTop = doc.y + 8;
  drawQr(doc.page, source.bottle.id, 491, qrTop - 64, 64);
  doc.facts([
    ['Código', source.bottle.id],
    ['Gas permitido', source.bottle.gas],
    ['Capacidad', source.bottle.capacity],
    ['Propietario', source.bottle.owner],
    ['Serie / marca', [source.bottle.serial, source.bottle.brand].filter(Boolean).join(' · ')],
    ['Fabricación', displayDate(source.bottle.manufactured)],
    ['Última prueba hidr.', displayDate(source.bottle.lastTest)],
    ['Vence prueba hidr.', displayDate(source.bottle.date)],
  ], { columns: [40, 262], labelWidth: 92 });
  doc.y = Math.min(doc.y, qrTop - 72);

  doc.section('Trabajo');
  doc.facts([
    ['Tipo', source.order.type],
    ['Técnico', source.order.technician],
    ['Programado', displayDate(source.order.date)],
    ['Realizado', pending ? '' : displayDate(source.order.completedDate || source.order.date)],
    ['Estado', source.order.state],
    ['Destino', source.order.disposition],
  ]);

  doc.section('Lista de verificación');
  const options = ['Conforme', 'No conforme', 'No aplica'];
  for (const check of source.checklist) {
    doc.ensure(22);
    doc.text(check.item, 40, doc.y, { size: 9, maxWidth: pending ? 320 : 400 });
    if (pending) {
      options.forEach((option, i) => {
        const x = 372 + i * 62;
        doc.page.drawRectangle({ x, y: doc.y - 1, width: 8, height: 8, borderColor: doc.ink, borderWidth: 0.7 });
        doc.text(option, x + 11, doc.y, { size: 7.5, color: doc.muted });
      });
    } else {
      const value = check.result ?? 'Sin registro';
      doc.right(value, 555, doc.y, { size: 9, strong: true, color: value === 'Conforme' ? doc.ok : value === 'No conforme' ? doc.danger : doc.muted });
    }
    doc.y -= 9;
    doc.line();
    doc.y -= 13;
  }

  if (source.hydrostatic) {
    doc.section('Mediciones de la prueba hidrostática');
    const blank = '______________';
    doc.facts([
      ['Presión de prueba', source.order.testPressure != null ? `${source.order.testPressure} bar` : pending ? blank + ' bar' : ''],
      ['Expansión permanente', source.order.permanentExpansion != null ? `${source.order.permanentExpansion} %` : pending ? blank + ' %' : ''],
    ], { labelWidth: 110 });
    doc.paragraph(`Límite de aprobación: expansión permanente de hasta ${source.maxExpansion} % de la expansión total.`, { size: 8, color: doc.muted });
  }

  doc.section(pending ? 'Resultado (completar)' : 'Resultado');
  if (pending) {
    for (const label of ['Resultado: Aprobado / Rechazado', 'Destino si se rechaza: Reparar / Retirar de servicio', 'Observaciones:']) {
      doc.ensure(30);
      doc.text(label, 40, doc.y, { size: 9 });
      doc.y -= 24;
      doc.line(doc.y + 8, 40, 555, doc.muted, 0.4);
    }
  } else {
    doc.ensure(20);
    doc.text(source.order.result, 40, doc.y, { size: 10.5, strong: true, color: source.order.result.startsWith('Rechazado') ? doc.danger : doc.ok });
    doc.y -= 20;
    doc.facts([
      [source.hydrostatic ? 'Próxima prueba hidr.' : 'Próxima inspección', displayDate(source.order.nextDate)],
      ['Próxima inspección', source.hydrostatic ? displayDate(source.bottle.nextInspection) : ''],
      ...(source.order.lot ? ([['Lote de gas', source.order.lot], ['Cantidad cargada', String(source.order.gasQuantity)]] as [string, string][]) : []),
    ], { labelWidth: 110 });
  }

  doc.signatures('Técnico responsable', 'Supervisión · control de calidad');
  return doc.save(`${title} ${source.order.id} · Documento técnico interno.`);
}
