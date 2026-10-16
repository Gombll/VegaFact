import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import { clean } from './pdf.ts';
import { AppError } from './core.ts';
import type { Database } from './core.ts';
import { findUbigeo, ubigeoLabel } from './ubigeo.ts';
import { guideModalities, guideReasons, guideUnits } from '../lib/guides.ts';
import { isAcceptedStatus, statusText } from '../lib/sunat-status.ts';
import { drawQr } from './technical-pdf.ts';
// Rows from transport_guide and company_settings.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

const A4: [number, number] = [595.28, 841.89];
const navy = rgb(0.08, 0.15, 0.25), blue = rgb(0.18, 0.35, 0.8), muted = rgb(0.39, 0.45, 0.55),
  line = rgb(0.85, 0.88, 0.92), warn = rgb(0.6, 0.35, 0.02), warnBg = rgb(1, 0.95, 0.85), red = rgb(0.72, 0.13, 0.13);

/**
 * Printed guide. A draft says plainly that it is not the electronic guide SUNAT requires; an issued guide
 * shows its number, and once SUNAT accepts it, the QR with the link SUNAT returned.
 */
export async function guidePdf(db: Database, id: string) {
  const g = await db.prepare('SELECT * FROM transport_guide WHERE id=?').bind(id).first<Row>();
  if (!g) throw new AppError('Guía inexistente.', 404);
  const company = (await db.prepare("SELECT name,ruc,address FROM company_settings WHERE id='main'").first<Row>()) ?? {};
  const lines = (typeof g.lines === 'string' ? JSON.parse(g.lines) : g.lines) as { code: string; description: string; quantity: number; unit: string }[];

  const pdf = await PDFDocument.create();
  const issued = g.status === 'Emitida', valid = issued && isAcceptedStatus(String(g.sunat_status));
  const label = issued ? `${g.series}-${g.number}` : '';
  pdf.setTitle(issued ? `Guía de remisión electrónica ${label}` : `Guía de remisión (borrador) ${g.id}`);
  pdf.setAuthor(String(company.name ?? ''));
  pdf.setSubject(issued ? 'Representación impresa de la guía de remisión electrónica remitente' : 'Borrador de guía de remisión generado por VegaFact');
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages: PDFPage[] = [];
  let page = pdf.addPage(A4), y = 0;
  pages.push(page);
  const text = (value: unknown, x: number, yy: number, size = 9, strong = false, color = navy) =>
    page.drawText(clean(value), { x, y: yy, size, font: strong ? bold : font, color });
  const fit = (value: unknown, width: number, size: number) => {
    let v = clean(value);
    while (v.length > 1 && font.widthOfTextAtSize(v, size) > width) v = v.slice(0, -2) + '…';
    return v;
  };
  const ensure = (needed: number) => {
    if (y - needed >= 90) return;
    page = pdf.addPage(A4); pages.push(page); y = 790;
  };
  const section = (title: string) => {
    ensure(40); y -= 8;
    text(title, 40, y, 10.5, true, blue); y -= 7;
    page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.5, color: line }); y -= 15;
  };
  const facts = (pairs: [string, string][]) => {
    for (let i = 0; i < pairs.length; i += 2) {
      ensure(16);
      for (const [column, pair] of [pairs[i], pairs[i + 1]].entries()) {
        if (!pair) continue;
        const x = column === 0 ? 40 : 300;
        text(pair[0], x, y, 8, false, muted);
        text(fit(pair[1] || '—', 160, 9), x + 92, y, 9, true);
      }
      y -= 15;
    }
  };

  text(company.name ?? '', 40, 790, 15, true);
  text(`RUC ${company.ruc || 'sin registrar'}${company.address ? ' · ' + company.address : ''}`, 40, 773, 8.5, false, muted);
  page.drawRectangle({ x: 345, y: 742, width: 210, height: 62, borderColor: navy, borderWidth: 1 });
  text(issued ? 'GUÍA DE REMISIÓN ELECTRÓNICA' : 'GUÍA DE REMISIÓN REMITENTE', 357, 784, 10.5, true, blue);
  text(issued ? label : 'BORRADOR', 357, 766, 13, true, g.status === 'Anulada' ? red : navy);
  text(issued ? 'REMITENTE' : g.status === 'Anulada' ? 'ANULADA' : 'Sin número SUNAT', 357, 751, 8.5, false, muted);
  y = 722;
  if (!valid) {
    page.drawRectangle({ x: 40, y: y - 9, width: 515, height: 24, color: warnBg });
    text(issued ? `${statusText(String(g.sunat_status), 'production')} · Antes del traslado, la guía debe estar aceptada por SUNAT.` : 'BORRADOR · No válido para el traslado: emite la guía electrónica antes de mover los bienes.', 48, y - 1, 8.5, true, warn);
    y -= 34;
  }

  section('Traslado');
  facts([
    ['Motivo', `${g.reason} · ${guideReasons[g.reason] ?? ''}`],
    ['Fecha de emisión', issued ? g.issued_on : g.issue_date],
    ['Detalle', g.reason_note],
    ['Inicio del traslado', g.start_date],
    ['Modalidad', guideModalities[g.modality] ?? g.modality],
    ['Peso bruto total', `${Number(g.gross_weight_kg).toLocaleString('en-US')} kg`],
    ['Bultos', g.packages ? String(g.packages) : '—'],
    ['Venta relacionada', g.sale_id ?? '—'],
  ]);

  section('Destinatario');
  facts([[g.recipient_doc_type === '6' ? 'RUC' : 'DNI', g.recipient_doc], ['Nombre', g.recipient_name]]);

  section('Puntos de partida y llegada');
  for (const [title, address, ubigeo] of [['Partida', g.origin_address, g.origin_ubigeo], ['Llegada', g.destination_address, g.destination_ubigeo]]) {
    ensure(30);
    text(title, 40, y, 8, false, muted);
    text(fit(address, 420, 9), 132, y, 9, true); y -= 12;
    text(`${ubigeoLabel(findUbigeo(ubigeo))} · ubigeo ${ubigeo}`, 132, y, 8, false, muted); y -= 17;
  }

  section('Transporte');
  facts(g.modality === '01'
    ? [['Transportista', g.carrier_name], ['RUC', g.carrier_ruc], ['Registro MTC', g.carrier_mtc || '—']]
    : [['Vehículo (placa)', g.vehicle_plate], ['Conductor', g.driver_name], ['Documento', g.driver_doc], ['Licencia', g.driver_license]]);

  section('Bienes trasladados');
  ensure(24);
  page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 19, color: rgb(0.94, 0.95, 0.97) });
  text('Código', 46, y, 8, true, muted); text('Descripción', 140, y, 8, true, muted); text('Unidad', 440, y, 8, true, muted); text('Cantidad', 500, y, 8, true, muted);
  y -= 20;
  for (const l of lines) {
    ensure(18);
    text(fit(l.code || '—', 90, 8.5), 46, y, 8.5);
    text(fit(l.description, 290, 8.5), 140, y, 8.5);
    text(guideUnits[l.unit] ?? l.unit, 440, y, 8.5);
    text(String(l.quantity), 500, y, 8.5, true);
    y -= 8; page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.4, color: line }); y -= 11;
  }
  if (g.note) { ensure(24); y -= 4; text('Observaciones: ' + g.note, 40, y, 8.5, false, muted); y -= 16; }
  if (g.status === 'Anulada') { ensure(20); text(`Anulada: ${g.cancel_reason ?? ''}`, 40, y, 9, true, red); y -= 18; }

  // SUNAT's QR goes on the printed guide once it is accepted.
  if (valid && g.qr_link) {
    ensure(110); y -= 6;
    drawQr(page, String(g.qr_link), 40, y - 90, 90);
    text('Representación impresa de la guía de remisión electrónica.', 140, y - 30, 8.5, true);
    text('Consulte su validez escaneando el código QR o en www.sunat.gob.pe.', 140, y - 44, 8, false, muted);
    y -= 100;
  }
  ensure(80); y -= 46;
  page.drawLine({ start: { x: 45, y }, end: { x: 250, y }, thickness: 0.5, color: muted });
  page.drawLine({ start: { x: 320, y }, end: { x: 550, y }, thickness: 0.5, color: muted });
  text('Despacho (almacén)', 100, y - 14, 9); text('Recepción (destinatario)', 375, y - 14, 9);

  pages.forEach((p, i) => {
    p.drawLine({ start: { x: 40, y: 60 }, end: { x: 555, y: 60 }, thickness: 0.5, color: line });
    p.drawText(clean(issued ? `Guía ${label} · VegaFact` : `Borrador de guía ${g.id} · VegaFact`), { x: 40, y: 44, size: 7.5, font, color: muted });
    p.drawText(`${i + 1} / ${pages.length}`, { x: 520, y: 44, size: 8, font, color: muted });
  });
  return { bytes: await pdf.save(), filename: issued ? `guia-${label}.pdf` : `guia-borrador-${String(g.id).slice(4, 12)}.pdf` };
}
