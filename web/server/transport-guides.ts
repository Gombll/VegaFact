import { AppError, date, newId, text, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
import { validRuc } from '../lib/company.ts';
import { findUbigeo } from './ubigeo.ts';
import { weightField } from './catalog.ts';
import { issuableReasons, guideUnits } from '../lib/guides.ts';
// Rows from warehouse, vehicle, driver, carrier and sale.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

export const guideActions: readonly string[] = ['Transportista', 'Guía de remisión', 'Anular guía'];

const sources = ['delivery', 'route', 'transfer', 'sale', 'manual'];

/** Recipient document type from its number: 11 digits RUC (6), 8 digits DNI (1). */
function recipientDocument(value: unknown) {
  const doc = text(value, 'Documento del destinatario', 15).toUpperCase();
  if (/^\d{11}$/.test(doc)) { if (!validRuc(doc)) throw new AppError('El RUC del destinatario no es válido.'); return { type: '6', doc }; }
  if (/^\d{8}$/.test(doc)) return { type: '1', doc };
  throw new AppError('Destinatario: ingresa un RUC de 11 dígitos o un DNI de 8.');
}

function requiredUbigeo(value: unknown, label: string) {
  const code = typeof value === 'string' ? value.trim() : '';
  if (!findUbigeo(code)) throw new AppError(`${label}: elige el distrito (ubigeo) de la lista.`);
  return code;
}

function guideLines(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 200) throw new AppError('La guía debe tener entre 1 y 200 bienes.');
  return value.map((raw, i) => {
    const line = (raw ?? {}) as Record<string, unknown>;
    const quantity = Number(line.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1e7) throw new AppError(`Bien ${i + 1}: cantidad inválida.`);
    const unit = typeof line.unit === 'string' && line.unit in guideUnits ? line.unit : null;
    if (!unit) throw new AppError(`Bien ${i + 1}: unidad inválida.`);
    return {
      code: text(line.code ?? '', `Código del bien ${i + 1}`, 60, true),
      description: text(line.description, `Descripción del bien ${i + 1}`, 250),
      quantity: Math.round(quantity * 1000) / 1000,
      unit,
    };
  });
}

export async function guideCommand(db: Database, actor: Actor, action: string, p: Record<string, unknown>): Promise<Statement[]> {
  if (action === 'Transportista') {
    if (p.target) {
      const carrier = await db.prepare('SELECT id,active FROM carrier WHERE id=?').bind(text(p.target, 'Transportista', 100)).first<Row>();
      if (!carrier) throw new AppError('Transportista inexistente.', 404);
      return [db.prepare('UPDATE carrier SET active=? WHERE id=?').bind(!carrier.active, carrier.id)];
    }
    const ruc = text(p.ruc, 'RUC', 11);
    if (!validRuc(ruc)) throw new AppError('RUC del transportista inválido.');
    if (await db.prepare('SELECT id FROM carrier WHERE ruc=?').bind(ruc).first()) throw new AppError('Ese transportista ya está registrado.', 409);
    const mtc = text(p.mtc ?? '', 'Registro MTC', 20, true).toUpperCase();
    if (mtc && !/^[A-Z0-9-]{3,20}$/.test(mtc)) throw new AppError('Registro MTC inválido.');
    return [db.prepare('INSERT INTO carrier (id,ruc,name,mtc) VALUES (?,?,?,?)').bind(newId('TRA'), ruc, text(p.name, 'Razón social', 200), mtc)];
  }

  if (action === 'Anular guía') {
    const guide = await db.prepare('SELECT id,status FROM transport_guide WHERE id=?').bind(text(p.target, 'Guía', 100)).first<Row>();
    if (!guide) throw new AppError('Guía inexistente.', 404);
    if (guide.status !== 'Borrador') throw new AppError('Solo se anula una guía en borrador.');
    return [db.prepare("UPDATE transport_guide SET status='Anulada',cancelled_at=?,cancel_reason=? WHERE id=?").bind(new Date().toISOString(), text(p.reason, 'Motivo', 300), guide.id)];
  }

  // Guía de remisión (draft): every value is frozen as printed; later changes to masters do not alter it.
  const source = typeof p.source === 'string' && sources.includes(p.source) ? p.source : null;
  if (!source) throw new AppError('Origen de la guía inválido.');
  const reason = typeof p.reason === 'string' && issuableReasons.includes(p.reason) ? p.reason : null;
  if (!reason) throw new AppError('Elige el motivo del traslado.');
  const reasonNote = text(p.reasonNote ?? '', 'Detalle del motivo', 200, reason !== '13');
  const start = date(p.startDate, 'Fecha de inicio del traslado');
  if (start < today()) throw new AppError('La fecha de inicio del traslado no puede ser pasada.');
  const recipient = recipientDocument(p.recipientDoc);
  const warehouse = await db.prepare('SELECT id,name,address,ubigeo FROM warehouse WHERE id=?').bind(text(p.originWarehouse, 'Almacén de partida', 100)).first<Row>();
  if (!warehouse) throw new AppError('Almacén de partida inexistente.');
  if (!warehouse.address || !warehouse.ubigeo) throw new AppError(`Registra la dirección y el distrito de ${warehouse.name} en Inventario → Almacenes.`);
  const destinationUbigeo = requiredUbigeo(p.destinationUbigeo, 'Punto de llegada');
  const destinationAddress = text(p.destinationAddress, 'Dirección de llegada', 500);
  if (reason === '04' && destinationAddress.toLowerCase() === String(warehouse.address).toLowerCase() && destinationUbigeo === warehouse.ubigeo)
    throw new AppError('El punto de llegada debe ser distinto del de partida.');

  const modality = p.modality === '01' || p.modality === '02' ? p.modality : null;
  if (!modality) throw new AppError('Elige la modalidad de transporte.');
  let carrier: Row = {}, vehicle: Row = {}, driver: Row = {};
  if (modality === '01') {
    if (!p.carrier) throw new AppError('Elige un transportista activo.');
    carrier = (await db.prepare('SELECT ruc,name,mtc FROM carrier WHERE id=? AND active').bind(text(p.carrier, 'Transportista', 100)).first<Row>()) ?? {};
    if (!carrier.ruc) throw new AppError('Elige un transportista activo.');
  } else {
    if (!p.vehicle) throw new AppError('Elige un vehículo activo.');
    if (!p.driver) throw new AppError('Elige un conductor.');
    vehicle = (await db.prepare('SELECT plate FROM vehicle WHERE id=? AND active').bind(text(p.vehicle, 'Vehículo', 100)).first<Row>()) ?? {};
    driver = (await db.prepare('SELECT doc,name,first_name,family_name,license FROM driver WHERE id=?').bind(text(p.driver, 'Conductor', 100)).first<Row>()) ?? {};
    if (!vehicle.plate) throw new AppError('Elige un vehículo activo.');
    if (!driver.doc) throw new AppError('Elige un conductor.');
    if (!driver.license) throw new AppError('El conductor no tiene licencia registrada.');
  }
  const weight = weightField(p.grossWeight, 'Peso bruto total');
  if (weight === null) throw new AppError('Ingresa el peso bruto total en kg.');
  const packages = p.packages === undefined || p.packages === '' ? 0 : Number(p.packages);
  if (!Number.isInteger(packages) || packages < 0 || packages > 100000) throw new AppError('Número de bultos inválido.');
  const sale = p.sale ? await db.prepare('SELECT id FROM sale WHERE id=?').bind(text(p.sale, 'Venta', 100)).first<Row>() : null;
  if (p.sale && !sale) throw new AppError('Venta relacionada inexistente.');

  return [db.prepare(
    `INSERT INTO transport_guide (id,source_kind,source_id,sale_id,issue_date,start_date,reason,reason_note,modality,recipient_doc_type,recipient_doc,recipient_name,
      origin_warehouse_id,origin_address,origin_ubigeo,destination_address,destination_ubigeo,carrier_ruc,carrier_name,carrier_mtc,vehicle_plate,driver_doc,driver_name,driver_first_name,driver_family_name,driver_license,
      gross_weight_kg,packages,lines,note,created_at,actor_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    newId('GRE'), source, p.sourceId ? text(p.sourceId, 'Origen', 100) : null, sale?.id ?? null, today(), start, reason, reasonNote, modality,
    recipient.type, recipient.doc, text(p.recipientName, 'Destinatario', 200),
    warehouse.id, warehouse.address, warehouse.ubigeo, destinationAddress, destinationUbigeo,
    carrier.ruc ?? '', carrier.name ?? '', carrier.mtc ?? '', vehicle.plate ?? '', driver.doc ?? '', driver.name ?? '', driver.first_name ?? '', driver.family_name ?? '', driver.license ?? '',
    weight, packages, JSON.stringify(guideLines(p.lines)), text(p.note ?? '', 'Observaciones', 500, true), new Date().toISOString(), actor.id,
  )];
}

const guideUnit: Record<string, string> = { 'm³': 'MTQ', kg: 'KGM', unidad: 'NIU' };
const roundKg = (kg: number) => Math.round(kg * 1000) / 1000;

/**
 * Suggested guide for a delivery, a sale or a stock transfer, from the data already in VegaFact.
 * Everything can be corrected in the form; the accountant decides the reason for rentals.
 */
export async function suggestGuide(db: Database, source: string, id: string) {
  const empty = { source, sourceId: id, reason: '', reasonNote: '', startDate: today(), modality: '', originWarehouse: 'main', recipientDoc: '', recipientName: '', destinationAddress: '', destinationUbigeo: '', carrier: '', vehicle: '', driver: '', grossWeight: '', packages: 0, sale: '', note: '', lines: [] as { code: string; description: string; quantity: number; unit: string }[] };
  if (source === 'delivery') {
    const d = await db.prepare(`SELECT d.id,d.address,d.client_id,b.id AS bottle,b.gas,b.capacity,b.serial,b.gross_weight_kg,c.doc,c.name,c.ubigeo AS client_ubigeo,
      (SELECT a.ubigeo FROM client_address a WHERE a.client_id=d.client_id AND a.active AND lower(a.address)=lower(d.address) AND a.ubigeo<>'' LIMIT 1) AS address_ubigeo
      FROM delivery d JOIN bottle b ON b.id=d.bottle_id JOIN client c ON c.id=d.client_id WHERE d.id=?`).bind(id).first<Row>();
    if (!d) throw new AppError('Entrega inexistente.', 404);
    // The route that carries it (if any) gives vehicle and driver for private transport.
    const route = await db.prepare(`SELECT r.vehicle_id,r.driver_id FROM dispatch_stop s JOIN dispatch_route r ON r.id=s.route_id
      WHERE s.delivery_id=? AND r.state IN ('Planificada','En reparto') ORDER BY r.date DESC LIMIT 1`).bind(id).first<Row>();
    return {
      ...empty, reason: '13', reasonNote: 'Entrega de cilindro en alquiler', recipientDoc: d.doc, recipientName: d.name,
      destinationAddress: d.address, destinationUbigeo: d.address_ubigeo || d.client_ubigeo || '',
      modality: route ? '02' : '', vehicle: route?.vehicle_id ?? '', driver: route?.driver_id ?? '',
      grossWeight: d.gross_weight_kg ? String(Number(d.gross_weight_kg)) : '', packages: 1,
      lines: [{ code: d.bottle, description: `Cilindro de ${d.gas} ${d.capacity}${d.serial ? ` · serie ${d.serial}` : ''}`, quantity: 1, unit: 'NIU' }],
    };
  }
  if (source === 'sale') {
    const s = await db.prepare(`SELECT s.id,c.doc,c.name,c.address,c.ubigeo FROM sale s JOIN client c ON c.id=s.client_id WHERE s.id=? AND s.state<>'Anulado'`).bind(id).first<Row>();
    if (!s) throw new AppError('Venta inexistente o anulada.', 404);
    const lines = (await db.prepare(`SELECT l.product_id,l.description,l.quantity,p.unit,p.kind,p.unit_weight_kg FROM sale_line l LEFT JOIN product p ON p.id=l.product_id WHERE l.sale_id=? ORDER BY l.id`).bind(id).all<Row>()).results
      .filter((l) => l.kind !== 'Servicio' && l.product_id);
    if (!lines.length) throw new AppError('La venta no tiene bienes que trasladar.');
    const weights = lines.map((l) => (l.unit_weight_kg ? Number(l.unit_weight_kg) * Number(l.quantity) : null));
    return {
      ...empty, reason: '01', sale: s.id, recipientDoc: s.doc, recipientName: s.name, destinationAddress: s.address || '', destinationUbigeo: s.ubigeo || '',
      grossWeight: weights.every((w) => w !== null) ? String(roundKg(weights.reduce((a, w) => a + (w ?? 0), 0))) : '',
      lines: lines.map((l) => ({ code: l.product_id, description: l.description, quantity: Number(l.quantity), unit: guideUnit[l.unit] ?? 'NIU' })),
    };
  }
  if (source === 'transfer') {
    const t = await db.prepare(`SELECT t.id,t.origin_id,t.quantity,d.address,d.ubigeo,p.id AS product,p.name,p.unit,p.unit_weight_kg FROM stock_transfer t
      JOIN warehouse d ON d.id=t.destination_id JOIN product p ON p.id=t.product_id WHERE t.id=?`).bind(id).first<Row>();
    if (!t) throw new AppError('Transferencia inexistente.', 404);
    const company = await db.prepare("SELECT name,ruc FROM company_settings WHERE id='main'").first<Row>();
    return {
      ...empty, reason: '04', originWarehouse: t.origin_id, recipientDoc: company?.ruc ?? '', recipientName: company?.name ?? '',
      destinationAddress: t.address || '', destinationUbigeo: t.ubigeo || '',
      grossWeight: t.unit_weight_kg ? String(roundKg(Number(t.unit_weight_kg) * Number(t.quantity))) : '',
      lines: [{ code: t.product, description: t.name, quantity: Number(t.quantity), unit: guideUnit[t.unit] ?? 'NIU' }],
    };
  }
  if (source === 'manual') return { ...empty, sourceId: '' };
  throw new AppError('Origen de la guía inválido.');
}
