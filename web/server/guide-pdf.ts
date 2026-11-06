import { rgb } from 'pdf-lib';
import { AppError } from './core.ts';
import type { Database } from './core.ts';
import type { Storage } from './documents.ts';
import { BrandPdf, displayDate, loadBrand } from './pdf-brand.ts';
import { findUbigeo, ubigeoLabel } from './ubigeo.ts';
import { guideModalities, guideReasons, guideUnits } from '../lib/guides.ts';
import { isAcceptedStatus, statusText } from '../lib/sunat-status.ts';
import { drawQr } from './technical-pdf.ts';
// Rows from transport_guide.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

/**
 * Printed guide. A draft says plainly that it is not the electronic guide SUNAT requires; an issued guide
 * shows its number, and once SUNAT accepts it, the QR with the link SUNAT returned.
 */
export async function guidePdf(db: Database, id: string, storage: Storage | null = null) {
  const g = await db.prepare('SELECT * FROM transport_guide WHERE id=?').bind(id).first<Row>();
  if (!g) throw new AppError('Guía inexistente.', 404);
  const brand = await loadBrand(db, storage);
  const lines = (typeof g.lines === 'string' ? JSON.parse(g.lines) : g.lines) as { code: string; description: string; quantity: number; unit: string }[];

  const issued = g.status === 'Emitida', valid = issued && isAcceptedStatus(String(g.sunat_status)), cancelled = g.status === 'Anulada';
  const label = issued ? `${g.series}-${g.number}` : '';
  const doc = await BrandPdf.create(brand, {
    label: issued ? 'GUÍA DE REMISIÓN ELECTRÓNICA REMITENTE' : 'GUÍA DE REMISIÓN REMITENTE',
    code: issued ? label : 'BORRADOR',
    detail: cancelled ? 'ANULADA' : issued ? '' : 'Sin número SUNAT',
    detailColor: cancelled ? rgb(0.72, 0.13, 0.13) : undefined,
  }, {
    title: issued ? `Guía de remisión electrónica ${label}` : `Guía de remisión (borrador) ${g.id}`,
    subject: issued ? 'Representación impresa de la guía de remisión electrónica remitente' : 'Borrador de guía de remisión',
  });
  if (!valid) doc.banner(issued ? `${statusText(String(g.sunat_status), 'production')} · Antes del traslado, la guía debe estar aceptada por SUNAT.` : 'BORRADOR · No válido para el traslado: emite la guía electrónica antes de mover los bienes.');

  doc.section('Traslado');
  doc.facts([
    ['Motivo', `${g.reason} · ${guideReasons[g.reason] ?? ''}`],
    ['Fecha de emisión', displayDate(issued ? g.issued_on : g.issue_date)],
    ['Detalle', g.reason_note],
    ['Inicio del traslado', displayDate(g.start_date)],
    ['Modalidad', guideModalities[g.modality] ?? g.modality],
    ['Peso bruto total', `${Number(g.gross_weight_kg).toLocaleString('en-US')} kg`],
    ['Bultos', g.packages ? String(g.packages) : '—'],
    ['Venta relacionada', g.sale_id ?? '—'],
  ], { labelWidth: 92 });

  doc.section('Destinatario');
  doc.facts([[g.recipient_doc_type === '6' ? 'RUC' : 'DNI', g.recipient_doc], ['Nombre', g.recipient_name]], { labelWidth: 92 });

  doc.section('Puntos de partida y llegada');
  for (const [title, address, ubigeo] of [['Partida', g.origin_address, g.origin_ubigeo], ['Llegada', g.destination_address, g.destination_ubigeo]]) {
    doc.ensure(30);
    doc.text(title, 40, doc.y, { size: 7.5, color: doc.muted });
    doc.text(address, 132, doc.y, { size: 9, strong: true, maxWidth: 423 });
    doc.y -= 12;
    doc.text(`${ubigeoLabel(findUbigeo(ubigeo))} · ubigeo ${ubigeo}`, 132, doc.y, { size: 8, color: doc.muted });
    doc.y -= 17;
  }

  doc.section('Transporte');
  doc.facts(g.modality === '01'
    ? [['Transportista', g.carrier_name], ['RUC', g.carrier_ruc], ['Registro MTC', g.carrier_mtc || '—']]
    : [['Vehículo (placa)', g.vehicle_plate], ['Conductor', g.driver_name], ['Documento', g.driver_doc], ['Licencia', g.driver_license]], { labelWidth: 92 });

  doc.section('Bienes trasladados');
  const head = () => {
    doc.page.drawRectangle({ x: 40, y: doc.y - 7, width: 515, height: 21, color: doc.tint });
    const o = { size: 7.5, strong: true, color: doc.accentText };
    doc.text('CÓDIGO', 50, doc.y, o); doc.text('DESCRIPCIÓN', 140, doc.y, o); doc.text('UNIDAD', 440, doc.y, o); doc.right('CANTIDAD', 547, doc.y, o);
    doc.y -= 24;
  };
  doc.ensure(50);
  head();
  doc.continueWith(head);
  lines.forEach((l, i) => {
    doc.ensure(19);
    if (i % 2 === 1) doc.page.drawRectangle({ x: 40, y: doc.y - 7, width: 515, height: 19, color: doc.zebra });
    doc.text(l.code || '—', 50, doc.y, { size: 8.5, maxWidth: 84 });
    doc.text(l.description, 140, doc.y, { size: 8.5, maxWidth: 290 });
    doc.text(guideUnits[l.unit] ?? l.unit, 440, doc.y, { size: 8.5 });
    doc.right(String(l.quantity), 547, doc.y, { size: 8.5, strong: true });
    doc.y -= 19;
  });
  doc.continueWith(null);
  doc.line(doc.y + 6);
  doc.y -= 8;
  if (g.note) doc.paragraph('Observaciones: ' + g.note, { size: 8.5, color: doc.muted });
  if (cancelled) doc.paragraph(`Anulada: ${g.cancel_reason ?? ''}`, { size: 9, strong: true, color: doc.danger });

  // SUNAT's QR goes on the printed guide once it is accepted.
  if (valid && g.qr_link) {
    doc.ensure(110); doc.y -= 6;
    drawQr(doc.page, String(g.qr_link), 40, doc.y - 90, 90);
    doc.text('Representación impresa de la guía de remisión electrónica.', 140, doc.y - 30, { size: 8.5, strong: true });
    doc.text('Consulte su validez escaneando el código QR o en www.sunat.gob.pe.', 140, doc.y - 44, { size: 8, color: doc.muted });
    doc.y -= 100;
  }
  doc.signatures('Despacho (almacén)', 'Recepción (destinatario)');
  const bytes = await doc.save(issued ? `Guía de remisión ${label} · ${brand.legalName || brand.name}` : `Borrador de guía ${g.id} · no válido para el traslado`);
  return { bytes, filename: issued ? `guia-${label}.pdf` : `guia-borrador-${String(g.id).slice(4, 12)}.pdf` };
}
