import { AppError, text, number, choice, newId, today } from './core.ts';
import type { CommandContext } from './command-context.ts';
import { previewRentalCharge } from './rental-charges.ts';

export const rentalActions: readonly string[] = ['Alquiler', 'Renovar', 'Cargo de alquiler', 'Garantía', 'Devolver garantía', 'Aplicar garantía', 'Generar penalidad', 'Entrega', 'Confirmar entrega', 'Devolución'];

export async function rentalCommand(ctx: CommandContext) {
  const { action, add, p, db, actor, revision, company, s, n, m, dt, one, client, log, nextSaleId } = ctx;
  if (action === 'Alquiler') {
    const c = await client(),
      start = dt('start'),
      end = dt('date');
    if (start < today() || end < start)
      throw new AppError('Revisa las fechas del alquiler.');
    const ids = Array.isArray(p.bottles) ? p.bottles : [p.bottle];
    if (!ids.length || ids.length > 50 || new Set(ids).size !== ids.length)
      throw new AppError('Selecciona entre 1 y 50 botellas distintas.');
    const rate = m('rate', 0.01),
      period = choice(p.period, ['día', 'semana', 'mes'], 'Periodicidad'),
      address = s('address', 500),
      conditions = s('conditions', 2000, true),
      contract = newId('CON');
    for (const key of ids) {
      const b = await one(
        'SELECT * FROM bottle WHERE id=?',
        text(key, 'Botella', 60),
      );
      if (b.state !== 'Disponible' || b.date < end)
        throw new AppError(
          `${b.id}: no disponible o su inspección vence durante el alquiler.`,
        );
      const rentalId = newId('ALQ');
      add(
        'INSERT INTO rental (id,client_id,bottle_id,contract_id,start_date,end_date,state,rate_cents,period,address,conditions) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        rentalId,
        c.id,
        b.id,
        contract,
        start,
        end,
        'Activo',
        rate,
        period,
        address,
        conditions,
      );
      add('UPDATE bottle SET state=? WHERE id=?', 'Reservada', b.id);
      log(b.id, 'Reserva para alquiler', b.location, contract);
    }
  } else if (action === 'Renovar') {
    const r = await one('SELECT * FROM rental WHERE id=?', s('target'));
    if (['Devuelto', 'Cancelado'].includes(r.state))
      throw new AppError('El alquiler está cerrado.');
    const end = dt('date'),
      b = await one('SELECT * FROM bottle WHERE id=?', r.bottle_id);
    if (end <= r.end_date || end > b.date)
      throw new AppError(
        'La nueva fecha debe ampliar el plazo sin superar la inspección.',
      );
    add('UPDATE rental SET end_date=?,state=? WHERE id=?', end, 'Activo', r.id);
    log(b.id, 'Renovación de alquiler', b.location, 'Nueva devolución: ' + end);
  } else if (action === 'Cargo de alquiler') {
    const charge = await previewRentalCharge(db, actor, p);
    if (
      number(p.previewRevision, 'Revisión del cálculo') !== revision ||
      number(p.total, 'Total calculado') !== charge.total
    )
      throw new AppError(
        'Los datos cambiaron. Vuelve a calcular el cargo antes de confirmarlo.',
        409,
      );
    const saleId = nextSaleId();
    const concept = `Alquiler ${charge.bottle} · ${charge.from} a ${charge.through} (fin excluido) · ${charge.final ? 'Liquidación final' : 'Períodos vencidos'}`;
    add(
      'INSERT INTO sale (id,client_id,concept,total_cents,subtotal_cents,tax_cents,state,date,payment_condition,electronic_status) VALUES (?,?,?,?,?,?,?,?,?,?)',
      saleId,
      charge.clientId,
      concept,
      charge.total,
      charge.subtotal,
      charge.tax,
      'Pendiente',
      today(),
      'Crédito',
      'No emitido',
    );
    add(
      'INSERT INTO sale_line (id,sale_id,description,quantity,unit_price_cents,discount_cents,total_cents) VALUES (?,?,?,?,?,?,?)',
      newId('LIN'),
      saleId,
      `${concept} · Tarifa ${charge.rate / 100}/${charge.period} · Parcial ${charge.policy}`,
      1,
      charge.subtotal,
      0,
      charge.subtotal,
    );
    add(
      'INSERT INTO rental_charge (id,rental_id,sale_id,from_date,through_date,rate_cents,period,partial_policy,subtotal_cents,tax_cents,is_final) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      newId('CAR'),
      charge.rental,
      saleId,
      charge.from,
      charge.through,
      charge.rate,
      charge.period,
      charge.policy,
      charge.subtotal,
      charge.tax,
      Number(charge.final),
    );
  } else if (action === 'Garantía') {
    const r = await one('SELECT * FROM rental WHERE id=?', s('rental'));
    if (['Devuelto', 'Cancelado'].includes(r.state))
      throw new AppError('El alquiler está cerrado.');
    add(
      'INSERT INTO guarantee (id,rental_id,client_id,amount_cents,state,date,method) VALUES (?,?,?,?,?,?,?)',
      newId('GAR'),
      r.id,
      r.client_id,
      m('amount', 0.01),
      'Retenida',
      dt('date'),
      choice(
        p.method ?? 'Efectivo',
        ['Efectivo', 'Transferencia', 'Tarjeta', 'Yape / Plin'],
        'Medio',
      ),
    );
  } else if (action === 'Devolver garantía' || action === 'Aplicar garantía') {
    const g = await one('SELECT * FROM guarantee WHERE id=?', s('target')),
      r = await one('SELECT * FROM rental WHERE id=?', g.rental_id);
    if (g.state !== 'Retenida' || r.state !== 'Devuelto')
      throw new AppError('Recibe la botella antes de devolver la garantía.');
    const used = await one(
      'SELECT COALESCE(SUM(amount_cents),0) AS amount FROM guarantee_transaction WHERE guarantee_id=?',
      g.id,
    );
    const available = g.amount_cents - used.amount;
    const amount = p.amount === undefined ? available : m('amount', 0.01);
    if (amount <= 0 || amount > available)
      throw new AppError(
        'El importe supera el saldo disponible de la garantía.',
      );
    const on = today(),
      applying = action === 'Aplicar garantía';
    let paymentId: string | null = null;
    let method = 'Garantía';
    const note = s('note', 1000, true);
    if (applying) {
      const sale = await one('SELECT * FROM sale WHERE id=?', s('sale'));
      if (sale.client_id !== g.client_id)
        throw new AppError(
          'La deuda debe pertenecer al mismo cliente de la garantía.',
        );
      if (sale.state === 'Anulado')
        throw new AppError('El documento está anulado.');
      const paid = await one(
        'SELECT COALESCE(SUM(amount_cents),0) AS amount FROM payment WHERE sale_id=?',
        sale.id,
      );
      if (amount > sale.total_cents - paid.amount)
        throw new AppError(
          'El importe supera la deuda pendiente del comprobante.',
        );
      paymentId = newId('PAG');
      add(
        'INSERT INTO payment (id,date,sale_id,client_id,amount_cents,method,reference) VALUES (?,?,?,?,?,?,?)',
        paymentId,
        on,
        sale.id,
        g.client_id,
        amount,
        method,
        'Aplicación de garantía ' + g.id,
      );
      add(
        'UPDATE sale SET state=? WHERE id=?',
        paid.amount + amount === sale.total_cents ? 'Pagado' : 'Pendiente',
        sale.id,
      );
    } else {
      method = choice(
        p.method ?? g.method,
        ['Efectivo', 'Transferencia', 'Tarjeta', 'Yape / Plin'],
        'Medio de devolución',
      );
    }
    add(
      'INSERT INTO guarantee_transaction (id,guarantee_id,kind,amount_cents,payment_id,method,date,note,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',
      newId('GTR'),
      g.id,
      applying ? 'Aplicación' : 'Devolución',
      amount,
      paymentId,
      method,
      on,
      note,
      actor.id,
    );
    if (amount === available) {
      const applications = await one(
        "SELECT COUNT(*) AS n FROM guarantee_transaction WHERE guarantee_id=? AND kind='Aplicación'",
        g.id,
      );
      add(
        'UPDATE guarantee SET state=? WHERE id=?',
        applying || applications.n > 0 ? 'Liquidada' : 'Devuelta',
        g.id,
      );
    }
  } else if (action === 'Generar penalidad') {
    const d = await one(
      "SELECT * FROM delivery WHERE id=? AND state='Devuelto'",
      s('delivery'),
    );
    if (d.penalty_cents <= 0)
      throw new AppError('Esta devolución no tiene una penalidad registrada.');
    const priorCharge = await db
      .prepare(
        "SELECT pc.id FROM penalty_charge pc JOIN sale s ON s.id=pc.sale_id WHERE pc.delivery_id=? AND s.state<>'Anulado'",
      )
      .bind(d.id)
      .first();
    if (priorCharge)
      throw new AppError('La penalidad ya tiene un cargo vigente.');
    if (m('amount', 0.01) !== d.penalty_cents)
      throw new AppError(
        'El importe debe coincidir con la penalidad registrada en la devolución.',
      );
    const reason = s('reason', 1000),
      saleId = nextSaleId();
    const concept = 'Penalidad de devolución ' + d.bottle_id + ' · ' + reason;
    add(
      'INSERT INTO sale (id,client_id,concept,total_cents,subtotal_cents,tax_cents,state,date,payment_condition,electronic_status) VALUES (?,?,?,?,?,?,?,?,?,?)',
      saleId,
      d.client_id,
      concept,
      d.penalty_cents,
      d.penalty_cents,
      0,
      'Pendiente',
      today(),
      'Crédito',
      'No emitido',
    );
    add(
      'INSERT INTO sale_line (id,sale_id,description,quantity,unit_price_cents,discount_cents,total_cents) VALUES (?,?,?,?,?,?,?)',
      newId('LIN'),
      saleId,
      concept,
      1,
      d.penalty_cents,
      0,
      d.penalty_cents,
    );
    add(
      'INSERT INTO penalty_charge (id,delivery_id,sale_id,reason) VALUES (?,?,?,?)',
      newId('PEN'),
      d.id,
      saleId,
      reason,
    );
  } else if (action === 'Entrega') {
    const r = await one('SELECT * FROM rental WHERE id=?', s('rental'));
    if (['Devuelto', 'Cancelado'].includes(r.state))
      throw new AppError('El alquiler está cerrado.');
    const previous = await db
      .prepare(
        "SELECT id FROM delivery WHERE rental_id=? AND state IN ('Programada','Entregada')",
      )
      .bind(r.id)
      .first();
    if (previous) throw new AppError('Este alquiler ya tiene una entrega.');
    add(
      'INSERT INTO delivery (id,rental_id,bottle_id,client_id,address,responsible,date,state,condition) VALUES (?,?,?,?,?,?,?,?,?)',
      newId('ENT'),
      r.id,
      r.bottle_id,
      r.client_id,
      s('address', 500),
      s('responsible'),
      dt('date'),
      'Programada',
      choice(
        p.condition,
        ['Buen estado', 'Observaciones menores'],
        'Estado físico',
      ),
    );
  } else if (action === 'Confirmar entrega') {
    const d = await one('SELECT * FROM delivery WHERE id=?', s('target')),
      r = await one('SELECT * FROM rental WHERE id=?', d.rental_id),
      c = await one('SELECT * FROM client WHERE id=?', r.client_id);
    if (d.state !== 'Programada' || ['Devuelto', 'Cancelado'].includes(r.state))
      throw new AppError('La entrega ya no está pendiente.');
    if (today() < r.start_date)
      throw new AppError(
        'No puedes confirmar la entrega antes del inicio del contrato.',
      );
    add(
      'UPDATE delivery SET state=?,confirmed_date=? WHERE id=?',
      'Entregada',
      today(),
      d.id,
    );
    add(
      'UPDATE bottle SET state=?,location=? WHERE id=?',
      'Alquilada',
      c.name,
      d.bottle_id,
    );
    log(d.bottle_id, 'Entrega confirmada', c.name, d.address);
  } else if (action === 'Devolución') {
    const r = await one('SELECT * FROM rental WHERE id=?', s('target')),
      b = await one('SELECT * FROM bottle WHERE id=?', r.bottle_id);
    if (['Devuelto', 'Cancelado'].includes(r.state) || ['Reservada', 'En transporte'].includes(b.state))
      throw new AppError(
        'El alquiler no tiene una entrega pendiente de devolución.',
      );
    const on = dt('date');
    const lastCharge = await db
      .prepare(
        "SELECT MAX(c.through_date) AS throughDate FROM rental_charge c JOIN sale s ON s.id=c.sale_id WHERE c.rental_id=? AND s.state<>'Anulado'",
      )
      .bind(r.id)
      .first<{ throughDate: string | null }>();
    const delivered = await db
      .prepare(
        "SELECT MIN(COALESCE(confirmed_date,date)) AS date FROM delivery WHERE rental_id=? AND state='Entregada'",
      )
      .bind(r.id)
      .first<{ date: string | null }>();
    if (
      (lastCharge?.throughDate && on < lastCharge.throughDate) ||
      (delivered?.date && on < delivered.date)
    )
      throw new AppError(
        'La devolución no puede preceder a la entrega ni a un período ya cobrado.',
      );
    if (on < r.start_date || on > today())
      throw new AppError('Fecha de devolución fuera del período válido.');
    const condition = choice(
        p.condition,
        ['Buen estado', 'Con daños'],
        'Estado',
      ),
      state = condition === 'Con daños' ? 'En mantenimiento' : 'En inspección';
    add('UPDATE rental SET state=? WHERE id=?', 'Devuelto', r.id);
    add(
      'UPDATE bottle SET state=?,location=? WHERE id=?',
      state,
      company.warehouse,
      b.id,
    );
    add(
      "UPDATE delivery SET state='Cerrada' WHERE rental_id=? AND state IN ('Programada','Entregada')",
      r.id,
    );
    add(
      'INSERT INTO delivery (id,rental_id,bottle_id,client_id,address,responsible,date,state,condition,residual,penalty_cents) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      newId('DEV'),
      r.id,
      b.id,
      r.client_id,
      company.warehouse,
      s('responsible'),
      on,
      'Devuelto',
      condition,
      n('residual', 0, 100),
      m('penalty'),
    );
    log(
      b.id,
      'Devolución · ' + condition,
      company.warehouse,
      s('notes', 1000),
      on,
    );
  }
}
