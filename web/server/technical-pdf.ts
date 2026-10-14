import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import { clean } from './pdf.ts';
import { qrMatrix } from '../lib/qr-matrix.ts';

const A4: [number, number] = [595.28, 841.89];
const mm = 72 / 25.4;
const navy = rgb(0.08, 0.15, 0.25),
  blue = rgb(0.18, 0.35, 0.8),
  muted = rgb(0.39, 0.45, 0.55),
  line = rgb(0.85, 0.88, 0.92),
  pass = rgb(0.06, 0.45, 0.25),
  fail = rgb(0.72, 0.13, 0.13);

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
  company: { name: string; ruc: string; address: string };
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
  const pdf = await PDFDocument.create();
  const pending = source.order.state === 'Pendiente';
  const title = pending ? 'Orden de trabajo técnico' : 'Informe técnico';
  pdf.setTitle(`${title} ${source.order.id}`);
  pdf.setAuthor(source.company.name);
  pdf.setSubject('Documento técnico generado por VegaFact');
  const font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages: PDFPage[] = [];
  let page = pdf.addPage(A4),
    y = 0;
  pages.push(page);
  const text = (value: unknown, x: number, yy: number, size = 10, strong = false, color = navy) =>
    page.drawText(clean(value), { x, y: yy, size, font: strong ? bold : font, color });
  const header = () => {
    page.drawRectangle({ x: 0, y: 815, width: A4[0], height: 27, color: blue });
    text('VegaFact', 40, 779, 22, true, blue);
    text(title, 40, 750, 16, true);
    text(source.order.id, 40, 731, 10, true, muted);
    y = 700;
  };
  const ensure = (needed: number) => {
    if (y - needed >= 80) return;
    page = pdf.addPage(A4);
    pages.push(page);
    header();
    text('Continuación', 40, y, 9, false, muted);
    y -= 22;
  };
  const section = (name: string) => {
    ensure(40);
    y -= 6;
    text(name, 40, y, 12, true, blue);
    y -= 8;
    page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.5, color: line });
    y -= 16;
  };
  // Two-column key/value facts.
  const facts = (pairs: [string, string][]) => {
    for (let i = 0; i < pairs.length; i += 2) {
      ensure(18);
      for (const [column, pair] of [pairs[i], pairs[i + 1]].entries()) {
        if (!pair) continue;
        const x = column === 0 ? 40 : 300;
        text(pair[0], x, y, 8.5, false, muted);
        text(pair[1] || '—', x + 110, y, 9.5, true);
      }
      y -= 17;
    }
  };
  header();
  drawQr(page, source.bottle.id, 475, 712, 80);
  text(source.company.name, 40, y, 11, true);
  y -= 15;
  text('RUC: ' + (source.company.ruc || 'Sin configurar') + (source.company.address ? ' · ' + source.company.address : ''), 40, y, 9, false, muted);
  y -= 20;

  section('Botella');
  facts([
    ['Código', source.bottle.id],
    ['Gas permitido', source.bottle.gas],
    ['Capacidad', source.bottle.capacity],
    ['Propietario', source.bottle.owner],
    ['Serie / marca', [source.bottle.serial, source.bottle.brand].filter(Boolean).join(' · ')],
    ['Fabricación', source.bottle.manufactured],
    ['Última prueba hidr.', source.bottle.lastTest],
    ['Vence prueba hidr.', source.bottle.date],
  ]);

  section('Trabajo');
  facts([
    ['Tipo', source.order.type],
    ['Técnico', source.order.technician],
    ['Programado', source.order.date],
    ['Realizado', pending ? '' : source.order.completedDate || source.order.date],
    ['Estado', source.order.state],
    ['Destino', source.order.disposition],
  ]);

  section('Lista de verificación');
  const options = ['Conforme', 'No conforme', 'No aplica'];
  for (const check of source.checklist) {
    ensure(22);
    text(check.item, 40, y, 9.5);
    if (pending) {
      options.forEach((option, i) => {
        const x = 370 + i * 62;
        page.drawRectangle({ x, y: y - 1, width: 8, height: 8, borderColor: navy, borderWidth: 0.7 });
        text(option, x + 11, y, 7.5, false, muted);
      });
    } else {
      const value = check.result ?? 'Sin registro';
      text(value, 450, y, 9.5, true, value === 'Conforme' ? pass : value === 'No conforme' ? fail : muted);
    }
    y -= 9;
    page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.4, color: line });
    y -= 13;
  }

  if (source.hydrostatic) {
    section('Mediciones de la prueba hidrostática');
    const blank = '______________';
    facts([
      ['Presión de prueba', source.order.testPressure != null ? `${source.order.testPressure} bar` : pending ? blank + ' bar' : ''],
      [
        'Expansión permanente',
        source.order.permanentExpansion != null ? `${source.order.permanentExpansion} %` : pending ? blank + ' %' : '',
      ],
    ]);
    ensure(14);
    text(`Límite de aprobación: expansión permanente de hasta ${source.maxExpansion} % de la expansión total.`, 40, y, 8.5, false, muted);
    y -= 18;
  }

  section(pending ? 'Resultado (completar)' : 'Resultado');
  if (pending) {
    for (const label of ['Resultado: Aprobado / Rechazado', 'Destino si se rechaza: Reparar / Retirar de servicio', 'Observaciones:']) {
      ensure(30);
      text(label, 40, y, 9.5);
      y -= 24;
      page.drawLine({ start: { x: 40, y: y + 8 }, end: { x: 555, y: y + 8 }, thickness: 0.4, color: muted });
    }
  } else {
    ensure(20);
    text(source.order.result, 40, y, 10.5, true, source.order.result.startsWith('Rechazado') ? fail : pass);
    y -= 20;
    facts([
      [source.hydrostatic ? 'Próxima prueba hidr.' : 'Próxima inspección', source.order.nextDate],
      ['Próxima inspección', source.hydrostatic ? source.bottle.nextInspection : ''],
      ...(source.order.lot ? ([['Lote de gas', source.order.lot], ['Cantidad cargada', String(source.order.gasQuantity)]] as [string, string][]) : []),
    ]);
  }

  ensure(90);
  y -= 50;
  page.drawLine({ start: { x: 45, y }, end: { x: 250, y }, thickness: 0.5, color: muted });
  page.drawLine({ start: { x: 320, y }, end: { x: 550, y }, thickness: 0.5, color: muted });
  text('Técnico responsable', 95, y - 15, 9);
  text('Supervisión / control de calidad', 360, y - 15, 9);

  pages.forEach((p, index) => {
    p.drawLine({ start: { x: 40, y: 60 }, end: { x: 555, y: 60 }, thickness: 0.5, color: line });
    p.drawText('VegaFact - Documento técnico interno.', { x: 40, y: 44, size: 8, font, color: muted });
    p.drawText(`${index + 1} / ${pages.length}`, { x: 520, y: 44, size: 8, font, color: muted });
  });
  return pdf.save();
}
