import { AppError, choice, newId, today } from './core.ts';
import type { CommandContext } from './command-context.ts';
import {
  checklists,
  checkResults,
  rejectDispositions,
  resultProblem,
  serviceableStates,
  stateAfterWork,
  workTypes,
} from '../lib/maintenance.ts';
import type { WorkType } from '../lib/maintenance.ts';

export const serviceOrderActions: readonly string[] = ['Mantenimiento', 'Resultado técnico'];

export async function serviceOrderCommand(ctx: CommandContext) {
  const { action, add, p, company, s, n, m, dt, one, log, movement } = ctx;
  if (action === 'Mantenimiento') {
    const b = await one('SELECT * FROM bottle WHERE id=?', s('bottle'));
    if (!serviceableStates.includes(b.state))
      throw new AppError('La botella no está disponible para trabajo técnico.');
    const type = choice(p.type, workTypes, 'Trabajo') as WorkType,
      on = dt('date');
    if (type === 'Recarga' && b.state === 'Dañada')
      throw new AppError('Repara e inspecciona la botella antes de recargarla.');
    if (type === 'Recarga' && b.date < on)
      throw new AppError('La prueba hidrostática está vencida; prográmala antes de recargar.');
    add(
      'INSERT INTO service_order (id,bottle_id,type,technician,date,state) VALUES (?,?,?,?,?,?)',
      newId('OT'),
      b.id,
      type,
      s('technician'),
      on,
      'Pendiente',
    );
    add(
      'UPDATE bottle SET state=?,location=? WHERE id=?',
      type === 'Recarga' ? 'En recarga' : 'En mantenimiento',
      'Taller técnico',
      b.id,
    );
    log(b.id, 'Orden de ' + type, 'Taller técnico', s('technician'));
  } else if (action === 'Resultado técnico') {
    const order = await one('SELECT * FROM service_order WHERE id=?', s('target'));
    if (order.state !== 'Pendiente') throw new AppError('La orden ya está cerrada.');
    const type = order.type as WorkType;
    const result = choice(p.result, ['Aprobado', 'Rechazado'], 'Resultado') as 'Aprobado' | 'Rechazado',
      on = dt('date');
    if (on < order.date || on > today())
      throw new AppError('La fecha del resultado debe estar entre la orden y hoy.');
    const checks = (checklists[type] ?? []).map((item, i) => ({
      item,
      result: choice(p['check-' + i], checkResults, item) as (typeof checkResults)[number],
    }));
    const hydrostatic = type === 'Prueba hidrostática';
    const testPressure = hydrostatic ? n('testPressure', 0.01, 10000) : undefined,
      permanentExpansion = hydrostatic ? n('permanentExpansion', 0, 100) : undefined;
    const problem = resultProblem({ type, result, checks, testPressure, permanentExpansion });
    if (problem) throw new AppError(problem);
    const disposition =
      result === 'Rechazado'
        ? (choice(p.disposition, rejectDispositions, 'Destino de la botella') as (typeof rejectDispositions)[number])
        : undefined;
    const bottle = await one('SELECT * FROM bottle WHERE id=?', order.bottle_id);
    // Only an approved hydrostatic test moves the hydrostatic due date.
    let nextTest = bottle.date as string,
      lastTest = bottle.last_test as string,
      nextInspection = bottle.next_inspection as string;
    if (hydrostatic && result === 'Aprobado') {
      nextTest = dt('nextDate');
      if (nextTest <= on) throw new AppError('La próxima prueba hidrostática debe ser posterior a la fecha del trabajo.');
      lastTest = on;
    }
    if (p.nextInspection) {
      nextInspection = dt('nextInspection');
      if (nextInspection <= on) throw new AppError('La próxima inspección debe ser posterior a la fecha del trabajo.');
    }
    if (type === 'Recarga' && result === 'Aprobado' && nextTest < on)
      throw new AppError('La prueba hidrostática está vencida; la botella no puede quedar disponible.');
    let productId = null,
      quantity = 0,
      lot = '';
    if (type === 'Recarga' && result === 'Aprobado') {
      const product = await one('SELECT * FROM product WHERE id=?', s('gasProduct'));
      if (product.kind !== 'Gas') throw new AppError('Selecciona un producto de gas.');
      if (!product.gas || product.gas !== bottle.gas)
        throw new AppError(
          'El gas del producto no coincide con el permitido por la botella. Configura el gas en Inventario.',
        );
      quantity = n('gasQuantity', 0.001);
      lot = s('lot', 100);
      movement(product, 'Salida', quantity, order.id, on);
      productId = product.id;
    }
    const notes = s('notes', 1000);
    add(
      'UPDATE service_order SET state=?,result=?,cost_cents=?,next_date=?,gas_product_id=?,gas_quantity=?,lot=?,checks=?,test_pressure=?,permanent_expansion=?,disposition=?,completed_date=? WHERE id=?',
      'Completada',
      result + ' · ' + notes,
      m('cost'),
      hydrostatic && result === 'Aprobado' ? nextTest : nextInspection,
      productId,
      quantity,
      lot,
      JSON.stringify(checks),
      testPressure ?? null,
      permanentExpansion ?? null,
      disposition ?? '',
      on,
      order.id,
    );
    const state = stateAfterWork(type, result, disposition);
    add(
      'UPDATE bottle SET state=?,location=?,date=?,last_test=?,next_inspection=? WHERE id=?',
      state,
      company.warehouse,
      nextTest,
      lastTest,
      nextInspection,
      order.bottle_id,
    );
    log(
      order.bottle_id,
      type + ' · ' + result + (disposition ? ' · ' + disposition : ''),
      company.warehouse,
      notes,
      on,
    );
  }
}
