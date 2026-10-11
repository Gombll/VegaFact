import { AppError, choice, newId, today } from './core.ts';
import type { CommandContext } from './command-context.ts';

export const serviceOrderActions: readonly string[] = ['Mantenimiento', 'Resultado técnico'];

export async function serviceOrderCommand(ctx: CommandContext) {
  const { action, add, p, company, s, n, m, dt, one, log, movement } = ctx;
  if (action === 'Mantenimiento') {
    const b = await one('SELECT * FROM bottle WHERE id=?', s('bottle'));
    if (
      ![
        'En mantenimiento',
        'En inspección',
        'Disponible',
        'Vacía',
        'En recarga',
      ].includes(b.state)
    )
      throw new AppError('La botella no está disponible para trabajo técnico.');
    const type = choice(
      p.type,
      [
        'Inspección visual',
        'Prueba hidrostática',
        'Prueba de válvulas',
        'Prueba de fugas',
        'Reparación',
        'Recarga',
      ],
      'Trabajo',
    );
    add(
      'INSERT INTO service_order (id,bottle_id,type,technician,date,state) VALUES (?,?,?,?,?,?)',
      newId('OT'),
      b.id,
      type,
      s('technician'),
      dt('date'),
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
    const order = await one(
      'SELECT * FROM service_order WHERE id=?',
      s('target'),
    );
    if (order.state !== 'Pendiente')
      throw new AppError('La orden ya está cerrada.');
    const result = choice(p.result, ['Aprobado', 'Rechazado'], 'Resultado'),
      on = dt('date'),
      next = dt('nextDate');
    if (next <= on || on < order.date || on > today())
      throw new AppError(
        'Revisa las fechas del resultado y de la próxima inspección.',
      );
    let productId = null,
      quantity = 0,
      lot = '';
    if (order.type === 'Recarga' && result === 'Aprobado') {
      const product = await one(
        'SELECT * FROM product WHERE id=?',
        s('gasProduct'),
      );
      if (product.kind !== 'Gas')
        throw new AppError('Selecciona un producto de gas.');
      const bottle = await one(
        'SELECT gas FROM bottle WHERE id=?',
        order.bottle_id,
      );
      if (!product.gas || product.gas !== bottle.gas)
        throw new AppError(
          'El gas del producto no coincide con el permitido por la botella. Configura el gas en Inventario.',
        );
      quantity = n('gasQuantity', 0.001);
      lot = s('lot', 100);
      movement(product, 'Salida', quantity, order.id, on);
      productId = product.id;
    }
    add(
      'UPDATE service_order SET state=?,result=?,cost_cents=?,next_date=?,gas_product_id=?,gas_quantity=?,lot=? WHERE id=?',
      'Completada',
      result + ' · ' + s('notes', 1000),
      m('cost'),
      next,
      productId,
      quantity,
      lot,
      order.id,
    );
    const state =
      result === 'Rechazado'
        ? 'Dañada'
        : order.type === 'Recarga'
          ? 'Disponible'
          : 'Vacía';
    add(
      'UPDATE bottle SET state=?,location=?,date=? WHERE id=?',
      state,
      company.warehouse,
      next,
      order.bottle_id,
    );
    log(
      order.bottle_id,
      order.type + ' · ' + result,
      company.warehouse,
      s('notes', 1000),
      on,
    );
  }
}
