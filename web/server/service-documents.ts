import { AppError } from './core.ts';
import type { Database } from './core.ts';
import { buildServiceReport } from './technical-pdf.ts';
import type { ServiceReport } from './technical-pdf.ts';
import { checklists, maxPermanentExpansion } from '../lib/maintenance.ts';
import type { WorkType } from '../lib/maintenance.ts';
import { loadBrand } from './pdf-brand.ts';
import type { Storage } from './documents.ts';
// Projections of service_order, bottle and company_settings rows.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

export async function serviceOrderPdf(db: Database, id: string, storage: Storage | null = null) {
  const company = await db.prepare("SELECT * FROM company_settings WHERE id='main'").first<Row>();
  if (!company) throw new AppError('Empresa sin configurar.', 503);
  const order = await db.prepare('SELECT * FROM service_order WHERE id=?').bind(id).first<Row>();
  if (!order) throw new AppError('Orden técnica no encontrada.', 404);
  const bottle = await db.prepare('SELECT * FROM bottle WHERE id=?').bind(order.bottle_id).first<Row>();
  if (!bottle) throw new AppError('Botella no encontrada.', 404);
  const recorded: { item: string; result: string }[] = Array.isArray(order.checks) ? order.checks : [];
  const template = checklists[order.type as WorkType] ?? [];
  // Pending orders print the blank template; closed orders print what was recorded (older orders have none).
  const checklist =
    order.state === 'Pendiente'
      ? template.map((item) => ({ item, result: null }))
      : recorded.length
        ? recorded
        : template.map((item) => ({ item, result: null }));
  const source: ServiceReport = {
    company: await loadBrand(db, storage),
    order: {
      id: order.id,
      type: order.type,
      technician: order.technician,
      date: order.date,
      state: order.state,
      result: order.result,
      completedDate: order.completed_date,
      disposition: order.disposition,
      nextDate: order.next_date,
      testPressure: order.test_pressure,
      permanentExpansion: order.permanent_expansion,
      lot: order.lot,
      gasQuantity: Number(order.gas_quantity),
    },
    bottle: {
      id: bottle.id,
      gas: bottle.gas,
      capacity: bottle.capacity,
      serial: bottle.serial,
      brand: bottle.brand,
      owner: bottle.owner,
      manufactured: bottle.manufactured,
      lastTest: bottle.last_test,
      date: bottle.date,
      nextInspection: bottle.next_inspection,
    },
    checklist,
    hydrostatic: order.type === 'Prueba hidrostática',
    maxExpansion: maxPermanentExpansion,
  };
  return { bytes: await buildServiceReport(source), revision: Number(company.revision) };
}
