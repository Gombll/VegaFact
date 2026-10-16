import { AppError, date, newId, text, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
import { validRuc } from '../lib/company.ts';
import { findUbigeo } from './ubigeo.ts';
import { weightField } from './catalog.ts';
// Rows from warehouse, vehicle, driver, carrier and sale.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

export const guideActions: readonly string[] = ['Transportista', 'Guía de remisión', 'Anular guía'];

/** SUNAT catalog 20: reasons for a transfer that a goods seller issues guides for. */
export const guideReasons: Record<string, string> = {
  '01': 'Venta',
  '02': 'Compra',
  '03': 'Venta con entrega a terceros',
  '04': 'Traslado entre establecimientos de la misma empresa',
  '05': 'Consignación',
  '06': 'Devolución',
  '13': 'Otros',
  '14': 'Venta sujeta a confirmación del comprador',
  '17': 'Traslado de bienes para transformación',
};
/** SUNAT catalog 18. */
export const guideModalities: Record<string, string> = { '01': 'Transporte público', '02': 'Transporte privado' };
/** Units printed on guides (SUNAT catalog 03 codes). */
export const guideUnits: Record<string, string> = { NIU: 'unidad', KGM: 'kg', MTQ: 'm³', ZZ: 'servicio' };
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
  const reason = typeof p.reason === 'string' && p.reason in guideReasons ? p.reason : null;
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
    driver = (await db.prepare('SELECT doc,name,license FROM driver WHERE id=?').bind(text(p.driver, 'Conductor', 100)).first<Row>()) ?? {};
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
      origin_warehouse_id,origin_address,origin_ubigeo,destination_address,destination_ubigeo,carrier_ruc,carrier_name,carrier_mtc,vehicle_plate,driver_doc,driver_name,driver_license,
      gross_weight_kg,packages,lines,note,created_at,actor_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    newId('GRE'), source, p.sourceId ? text(p.sourceId, 'Origen', 100) : null, sale?.id ?? null, today(), start, reason, reasonNote, modality,
    recipient.type, recipient.doc, text(p.recipientName, 'Destinatario', 200),
    warehouse.id, warehouse.address, warehouse.ubigeo, destinationAddress, destinationUbigeo,
    carrier.ruc ?? '', carrier.name ?? '', carrier.mtc ?? '', vehicle.plate ?? '', driver.doc ?? '', driver.name ?? '', driver.license ?? '',
    weight, packages, JSON.stringify(guideLines(p.lines)), text(p.note ?? '', 'Observaciones', 500, true), new Date().toISOString(), actor.id,
  )];
}
