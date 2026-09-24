import {
  AppError,
  authorize,
  readState,
  text,
  number,
  cents,
  date,
  choice,
  newId,
  today,
} from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
import { previewRentalCharge } from './rental-charges.ts';
import { purchaseCommand } from './purchases.ts';
import { warehouseCommand } from './warehouses.ts';
import { dispatchCommand } from './dispatch.ts';
// SQL projections vary by operation; incoming request fields are validated below.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;
export async function executeCommand(
  db: Database,
  actor: Actor,
  input: unknown,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new AppError('Solicitud inválida.');
  const req = input as Record<string, unknown>;
  const action = text(req.action, 'Operación', 60);
  authorize(actor, action);
  const id = text(req.id, 'Identificador', 80);
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(id))
    throw new AppError('Identificador inválido.');
  const revision = number(req.revision, 'Revisión', 0, Number.MAX_SAFE_INTEGER);
  if (!Number.isInteger(revision)) throw new AppError('Revisión inválida.');
  if (!req.data || typeof req.data !== 'object' || Array.isArray(req.data))
    throw new AppError('Datos inválidos.');
  const p = req.data as Record<string, unknown>;
  const payload = JSON.stringify({ action, data: p });
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload)),
    ),
  )
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  const prior = await db
    .prepare('SELECT * FROM command_log WHERE id=?')
    .bind(id)
    .first<Row>();
  if (prior) {
    if (prior.actor_id !== actor.id || prior.payload_hash !== hash)
      throw new AppError('Este identificador pertenece a otra operación.', 409);
    return readState(db, actor);
  }
  const company = await db
    .prepare("SELECT * FROM company_settings WHERE id='main'")
    .first<Row>();
  if (!company) throw new AppError('Empresa sin configurar.', 503);
  if (company.revision !== revision)
    throw new AppError(
      'Los datos cambiaron en otra sesión. Actualiza y vuelve a intentarlo.',
      409,
    );
  const statements: Statement[] = [
    db
      .prepare(
        'INSERT INTO command_log (id,actor_id,action,payload_hash,expected_revision,created_at) VALUES (?,?,?,?,?,?)',
      )
      .bind(id, actor.id, action, hash, revision, new Date().toISOString()),
  ];
  const add = (sql: string, ...values: unknown[]) =>
    statements.push(db.prepare(sql).bind(...values));
  const s = (key: string, max = 300, optional = false) =>
      text(p[key] ?? (optional ? '' : undefined), key, max, optional),
    n = (key: string, min = 0, max = 1e9) => number(p[key], key, min, max),
    m = (key: string, min = 0) => cents(p[key], key, min),
    dt = (key: string) => date(p[key], key);
  const one = async (sql: string, ...values: unknown[]) => {
    const row = await db
      .prepare(sql)
      .bind(...values)
      .first<Row>();
    if (!row) throw new AppError('El registro seleccionado no existe.', 404);
    return row;
  };
  const client = async () => {
    const key = s('client');
    const exact = await db
      .prepare('SELECT * FROM client WHERE id=? OR doc=?')
      .bind(key, key)
      .first<Row>();
    if (exact) return exact;
    const rows = await db
      .prepare('SELECT * FROM client WHERE name=?')
      .bind(key)
      .all<Row>();
    if (rows.results.length !== 1)
      throw new AppError('Selecciona el cliente por su documento.');
    return rows.results[0];
  };
  const log = (
    bottle: string,
    actionText: string,
    location: string,
    note: string,
    on = today(),
  ) =>
    add(
      'INSERT INTO bottle_history (id,bottle_id,date,action,location,note,actor_id) VALUES (?,?,?,?,?,?,?)',
      newId('HIS'),
      bottle,
      on,
      actionText,
      location,
      note,
      actor.id,
    );
  const movement = (
    product: Row,
    type: string,
    qty: number,
    reference: string,
    on = today(),
  ) => {
    if (product.kind === 'Servicio')
      throw new AppError('Los servicios no tienen stock.');
    const next =
      Math.round(
        (Number(product.stock) +
          (['Entrada', 'Ajuste positivo'].includes(type) ? qty : -qty)) *
          1000,
      ) / 1000;
    if (next < 0)
      throw new AppError('Stock insuficiente para este movimiento.');
    add('UPDATE product SET stock=? WHERE id=?', next, product.id);
    add(
      'INSERT INTO movement (id,product_id,date,type,quantity,balance,reference,actor_id) VALUES (?,?,?,?,?,?,?,?)',
      newId('MOV'),
      product.id,
      on,
      type,
      qty,
      next,
      reference,
      actor.id,
    );
    product.stock = next;
  };
  if (['Conductor', 'Ruta de reparto', 'Iniciar reparto', 'Finalizar reparto', 'Cancelar ruta'].includes(action)) {
    statements.push(...await dispatchCommand(db, actor, action, p));
  } else if (['Almacén', 'Transferencia de stock'].includes(action)) {
    statements.push(...await warehouseCommand(db, actor, action, p));
  } else if (['Proveedor', 'Compra', 'Pago a proveedor', 'Anular compra'].includes(action)) {
    statements.push(...await purchaseCommand(db, actor, action, p));
  } else if (action === 'Abrir caja') {
    const open = await db
      .prepare('SELECT id FROM cash_session WHERE closed_at IS NULL')
      .first();
    if (open)
      throw new AppError('Cierra la caja abierta antes de iniciar otra.');
    add(
      'INSERT INTO cash_session (id,date,opened_at,opening_cents,actor_id) VALUES (?,?,?,?,?)',
      newId('CAJ'),
      today(),
      new Date().toISOString(),
      m('opening'),
      actor.id,
    );
  } else if (action === 'Movimiento de caja' || action === 'Cerrar caja') {
    const box = await one(
      'SELECT c.*,c.opening_cents+COALESCE((SELECT SUM(amount_cents) FROM cash_entry WHERE session_id=c.id),0) AS balance FROM cash_session c WHERE c.id=? AND c.closed_at IS NULL',
      s('session'),
    );
    if (action === 'Movimiento de caja') {
      if (box.date !== today())
        throw new AppError(
          'Cierra la caja del día anterior y abre una caja de hoy.',
        );
      const amount = m('amount', 0.01),
        kind = choice(
          p.kind,
          ['Ingreso manual', 'Retiro manual'],
          'Movimiento',
        );
      if (kind === 'Retiro manual' && amount > box.balance)
        throw new AppError('No hay efectivo suficiente en caja.');
      const source = newId('MAN');
      add(
        'INSERT INTO cash_entry (id,session_id,amount_cents,kind,source_id,note,created_at) VALUES (?,?,?,?,?,?,?)',
        newId('EFE'),
        box.id,
        kind === 'Retiro manual' ? -amount : amount,
        kind,
        source,
        s('note', 1000),
        new Date().toISOString(),
      );
    } else {
      const counted = m('counted'),
        note = s('note', 1000, true);
      if (counted !== box.balance && !note)
        throw new AppError(
          'Explica la diferencia entre el efectivo contado y el esperado.',
        );
      add(
        'UPDATE cash_session SET closed_at=?,expected_cents=?,counted_cents=?,note=? WHERE id=?',
        new Date().toISOString(),
        box.balance,
        counted,
        note,
        box.id,
      );
    }
  } else if (action === 'Cliente') {
    const doc = s('doc', 11);
    if (!/^(\d{8}|\d{11})$/.test(doc))
      throw new AppError('DNI de 8 dígitos o RUC de 11 dígitos requerido.');
    const name = s('name'),
      contact = s('contact', 200, true),
      address = s('address', 500, true),
      email = s('email', 254, true);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new AppError('Correo inválido.');
    const credit = cents(p.credit ?? 0, 'Límite de crédito');
    if (p.target) {
      const existing = await one(
        'SELECT id,doc FROM client WHERE id=?',
        s('target'),
      );
      if (existing.doc !== doc)
        throw new AppError(
          'El documento de un cliente registrado no puede cambiar.',
        );
      add(
        'UPDATE client SET name=?,contact=?,address=?,email=?,credit_cents=? WHERE id=?',
        name,
        contact,
        address,
        email,
        credit,
        s('target'),
      );
    } else
      add(
        'INSERT INTO client (id,doc,name,contact,address,email,credit_cents) VALUES (?,?,?,?,?,?,?)',
        doc,
        doc,
        name,
        contact,
        address,
        email,
        credit,
      );
  } else if (action === 'Botella') {
    const code = s('code', 60).toUpperCase(),
      gas = choice(
        p.gas,
        ['Oxígeno', 'Argón', 'Nitrógeno', 'Dióxido de carbono', 'Acetileno'],
        'Gas',
      ),
      next = dt('date');
    if (next < today())
      throw new AppError('La prueba hidrostática está vencida.');
    const symbols: Record<string, string> = {
      Oxígeno: 'O₂',
      Argón: 'Ar',
      Nitrógeno: 'N₂',
      'Dióxido de carbono': 'CO₂',
      Acetileno: 'C₂H₂',
    };
    const state = choice(
      p.state ?? 'Vacía',
      ['Disponible', 'Vacía'],
      'Estado inicial',
    );
    add(
      'INSERT INTO bottle (id,gas,symbol,capacity,state,location,date,serial,brand,owner,manufactured) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      code,
      gas,
      symbols[gas],
      s('capacity', 60),
      state,
      company.warehouse,
      next,
      s('serial', 100, true) || null,
      s('brand', 100, true),
      choice(
        p.owner ?? 'Empresa',
        ['Empresa', 'Cliente', 'Tercero'],
        'Propietario',
      ),
      p.manufactured ? dt('manufactured') : '',
    );
    log(
      code,
      'Registro de botella · ' + state,
      company.warehouse,
      'Alta individual',
    );
  } else if (action === 'Producto') {
    const code = s('code', 60).toUpperCase(),
      kind = choice(p.kind, ['Gas', 'Accesorio', 'Servicio'], 'Tipo'),
      unit = choice(
        p.unit,
        ['m³', 'kg', 'unidad', 'día', 'semana', 'mes', 'servicio'],
        'Unidad',
      );
    const gas =
      kind === 'Gas'
        ? choice(
            p.gas,
            [
              'Oxígeno',
              'Argón',
              'Nitrógeno',
              'Dióxido de carbono',
              'Acetileno',
            ],
            'Gas permitido',
          )
        : null;
    if (p.target) {
      const old = await one('SELECT * FROM product WHERE id=?', s('target'));
      if (old.id !== code || old.kind !== kind || old.unit !== unit)
        throw new AppError(
          'Código, tipo y unidad no pueden cambiar en un producto existente.',
        );
      if (old.gas && old.gas !== gas)
        throw new AppError(
          'El gas de un producto existente no puede cambiar; registra otro producto.',
        );
      add(
        'UPDATE product SET name=?,minimum=?,price_cents=?,gas=? WHERE id=?',
        s('name'),
        n('minimum'),
        m('price'),
        gas,
        old.id,
      );
    } else
      add(
        'INSERT INTO product (id,name,unit,stock,minimum,price_cents,kind,gas) VALUES (?,?,?,0,?,?,?,?)',
        code,
        s('name'),
        unit,
        n('minimum'),
        m('price'),
        kind,
        gas,
      );
  } else if (action === 'Movimiento') {
    const product = await one('SELECT * FROM product WHERE id=?', s('product'));
    movement(
      product,
      choice(
        p.type,
        ['Entrada', 'Salida', 'Ajuste positivo', 'Ajuste negativo'],
        'Tipo',
      ),
      n('quantity', 0.001),
      s('reference', 500),
      dt('date'),
    );
  } else if (
    action === 'Venta' ||
    action === 'Cotización' ||
    action === 'Convertir cotización'
  ) {
    const quote =
      action === 'Convertir cotización'
        ? await one('SELECT * FROM quote WHERE id=?', s('target'))
        : null;
    if (quote && (quote.sale_id || quote.state !== 'Borrador'))
      throw new AppError(
        'La cotización ya fue convertida o no está disponible.',
      );
    const c = quote
      ? await one('SELECT * FROM client WHERE id=?', quote.client_id)
      : await client();
    const on = p.date ? dt('date') : today();
    let items: Row[] = [];
    if (quote) {
      const stored = await db
        .prepare(
          'SELECT product_id AS product,description,quantity,unit_price_cents/100.0 AS price,discount_cents/100.0 AS discount FROM quote_line WHERE quote_id=? ORDER BY rowid',
        )
        .bind(quote.id)
        .all<Row>();
      if (!stored.results.length)
        throw new AppError(
          'La cotización no tiene partidas. Registra una nueva cotización con detalle.',
        );
      items = stored.results;
    } else if (Array.isArray(p.items)) {
      if (!p.items.length || p.items.length > 100)
        throw new AppError('Agrega entre 1 y 100 partidas.');
      items = p.items as Row[];
    } else
      items = [
        {
          description: s('concept', 500),
          quantity: 1,
          price: p.amount,
          discount: 0,
        },
      ];
    const lines: Row[] = [];
    let subtotal = 0;
    const productCache = new Map<string, Row>();
    for (const item of items) {
      if (!item || typeof item !== 'object')
        throw new AppError('Partida inválida.');
      const qty = number(item.quantity, 'Cantidad', 0.001, 1e6),
        price = cents(item.price, 'Precio'),
        discount = cents(item.discount ?? 0, 'Descuento');
      const lineTotal = Math.round(qty * price) - discount;
      if (lineTotal < 0)
        throw new AppError('El descuento supera el importe de la partida.');
      const productId = item.product
        ? text(item.product, 'Producto', 60)
        : null;
      if (productId && !productCache.has(productId))
        productCache.set(
          productId,
          await one('SELECT * FROM product WHERE id=?', productId),
        );
      lines.push({
        id: newId('LIN'),
        productId,
        description: text(
          item.description || productCache.get(productId || '')?.name,
          'Descripción',
          500,
        ),
        qty,
        price,
        discount,
        total: lineTotal,
      });
      subtotal += lineTotal;
    }
    const taxRate = number(
        p.taxRate ?? (Array.isArray(p.items) ? company.tax : 0),
        'Impuesto',
        0,
        100,
      ),
      tax = quote
        ? quote.total_cents - subtotal
        : Math.round((subtotal * taxRate) / 100),
      total = subtotal + tax;
    if (total <= 0 || !Number.isSafeInteger(total))
      throw new AppError('El documento debe tener importe positivo.');
    const concept = lines
      .map((x) => x.description)
      .join(' · ')
      .slice(0, 1000);
    if (action === 'Cotización') {
      const quoteId = newId('COT');
      add(
        'INSERT INTO quote (id,client_id,concept,total_cents,state,date) VALUES (?,?,?,?,?,?)',
        quoteId,
        c.id,
        concept,
        total,
        'Borrador',
        on,
      );
      for (const l of lines)
        add(
          'INSERT INTO quote_line (id,quote_id,product_id,description,quantity,unit_price_cents,discount_cents,total_cents) VALUES (?,?,?,?,?,?,?,?)',
          l.id,
          quoteId,
          l.productId,
          l.description,
          l.qty,
          l.price,
          l.discount,
          l.total,
        );
    } else {
      const condition = choice(
        p.condition ?? 'Crédito',
        ['Contado', 'Crédito'],
        'Condición de pago',
      );
      if (condition === 'Crédito' && c.credit_cents > 0) {
        const due = await db
          .prepare(
            "SELECT COALESCE(SUM(total_cents),0)-(SELECT COALESCE(SUM(p.amount_cents),0) FROM payment p JOIN sale s ON s.id=p.sale_id WHERE p.client_id=? AND s.state<>'Anulado') AS balance FROM sale WHERE client_id=? AND state<>?",
          )
          .bind(c.id, c.id, 'Anulado')
          .first<Row>();
        if (Number(due?.balance || 0) + total > c.credit_cents)
          throw new AppError(
            'La venta supera el límite de crédito del cliente.',
          );
      }
      const saleId =
        company.series + '-' + String(company.next_sale).padStart(8, '0');
      add(
        'UPDATE company_settings SET next_sale=next_sale+1 WHERE id=?',
        'main',
      );
      add(
        'INSERT INTO sale (id,client_id,concept,total_cents,subtotal_cents,tax_cents,state,date,payment_condition,electronic_status) VALUES (?,?,?,?,?,?,?,?,?,?)',
        saleId,
        c.id,
        concept,
        total,
        subtotal,
        tax,
        condition === 'Contado' ? 'Pagado' : 'Pendiente',
        on,
        condition,
        'No emitido',
      );
      if (quote)
        add(
          'UPDATE quote SET state=?,sale_id=? WHERE id=?',
          'Convertida',
          saleId,
          quote.id,
        );
      for (const l of lines) {
        add(
          'INSERT INTO sale_line (id,sale_id,product_id,description,quantity,unit_price_cents,discount_cents,total_cents) VALUES (?,?,?,?,?,?,?,?)',
          l.id,
          saleId,
          l.productId,
          l.description,
          l.qty,
          l.price,
          l.discount,
          l.total,
        );
        if (l.productId) {
          const product = productCache.get(l.productId)!;
          if (product.kind !== 'Servicio')
            movement(product, 'Salida', l.qty, saleId, on);
        }
      }
      if (condition === 'Contado')
        add(
          'INSERT INTO payment (id,date,sale_id,client_id,amount_cents,method,reference) VALUES (?,?,?,?,?,?,?)',
          newId('PAG'),
          on,
          saleId,
          c.id,
          total,
          choice(
            p.method ?? 'Efectivo',
            ['Efectivo', 'Transferencia', 'Tarjeta', 'Yape / Plin'],
            'Medio de pago',
          ),
          'Venta al contado',
        );
    }
  } else if (action === 'Alquiler') {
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
    const saleId =
      company.series + '-' + String(company.next_sale).padStart(8, '0');
    const concept = `Alquiler ${charge.bottle} · ${charge.from} a ${charge.through} (fin excluido) · ${charge.final ? 'Liquidación final' : 'Períodos vencidos'}`;
    add('UPDATE company_settings SET next_sale=next_sale+1 WHERE id=?', 'main');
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
  } else if (action === 'Anular venta') {
    const sale = await one('SELECT * FROM sale WHERE id=?', s('sale'));
    if (sale.state === 'Anulado')
      throw new AppError('El documento ya está anulado.');
    if (sale.electronic_status !== 'No emitido')
      throw new AppError(
        'Este documento requiere el procedimiento de anulación electrónica.',
      );
    const reason = s('reason', 1000);
    const restore = choice(
      p.stock,
      ['recibido', 'sin-retorno'],
      'Retorno de existencias',
    );
    const charge = await db
      .prepare('SELECT * FROM rental_charge WHERE sale_id=?')
      .bind(sale.id)
      .first<Row>();
    if (charge) {
      const later = await db
        .prepare(
          "SELECT c.id FROM rental_charge c JOIN sale s ON s.id=c.sale_id WHERE c.rental_id=? AND c.from_date>? AND s.state<>'Anulado' LIMIT 1",
        )
        .bind(charge.rental_id, charge.from_date)
        .first();
      if (later)
        throw new AppError(
          'Anula primero los cargos posteriores de este alquiler.',
        );
    }
    if (restore === 'recibido') {
      const lines = await db
        .prepare(
          'SELECT product_id,SUM(quantity) AS quantity FROM sale_line WHERE sale_id=? AND product_id IS NOT NULL GROUP BY product_id',
        )
        .bind(sale.id)
        .all<Row>();
      for (const line of lines.results) {
        const product = await one(
          'SELECT * FROM product WHERE id=?',
          line.product_id,
        );
        if (product.kind !== 'Servicio')
          movement(product, 'Entrada', line.quantity, 'Anulación ' + sale.id);
      }
    }
    add(
      'INSERT INTO sale_cancellation (id,sale_id,reason,date,restore_stock,actor_id) VALUES (?,?,?,?,?,?)',
      newId('ANU'),
      sale.id,
      reason,
      today(),
      Number(restore === 'recibido'),
      actor.id,
    );
    add("UPDATE sale SET state='Anulado' WHERE id=?", sale.id);
  } else if (action === 'Reembolso') {
    const sale = await one(
      "SELECT s.* FROM sale s JOIN sale_cancellation c ON c.sale_id=s.id WHERE s.id=? AND s.state='Anulado'",
      s('sale'),
    );
    const due = await one(
      'SELECT (SELECT COALESCE(SUM(amount_cents),0) FROM payment WHERE sale_id=?)-(SELECT COALESCE(SUM(amount_cents),0) FROM refund WHERE sale_id=?) AS amount',
      sale.id,
      sale.id,
    );
    const amount = m('amount', 0.01),
      on = dt('date');
    if (amount > due.amount)
      throw new AppError(
        'El reembolso supera el importe pendiente de devolver.',
      );
    const cancellation = await one(
      'SELECT date FROM sale_cancellation WHERE sale_id=?',
      sale.id,
    );
    if (on < cancellation.date || on > today())
      throw new AppError(
        'La fecha del reembolso debe estar entre la anulación y hoy.',
      );
    add(
      'INSERT INTO refund (id,sale_id,amount_cents,date,method,reference,actor_id) VALUES (?,?,?,?,?,?,?)',
      newId('REE'),
      sale.id,
      amount,
      on,
      choice(
        p.method,
        ['Efectivo', 'Transferencia', 'Tarjeta', 'Yape / Plin'],
        'Medio',
      ),
      s('reference', 300, true),
      actor.id,
    );
  } else if (action === 'Pago') {
    const sale = await one('SELECT * FROM sale WHERE id=?', s('sale'));
    if (sale.state === 'Anulado')
      throw new AppError('El comprobante está anulado.');
    const paid = await db
      .prepare(
        'SELECT COALESCE(SUM(amount_cents),0) AS n FROM payment WHERE sale_id=?',
      )
      .bind(sale.id)
      .first<Row>();
    const amount = m('amount', 0.01),
      remaining = sale.total_cents - Number(paid?.n || 0);
    if (amount > remaining)
      throw new AppError('El pago supera el saldo pendiente.');
    add(
      'INSERT INTO payment (id,date,sale_id,client_id,amount_cents,method,reference) VALUES (?,?,?,?,?,?,?)',
      newId('PAG'),
      dt('date'),
      sale.id,
      sale.client_id,
      amount,
      choice(
        p.method,
        ['Efectivo', 'Transferencia', 'Tarjeta', 'Yape / Plin'],
        'Medio',
      ),
      s('reference', 300, true),
    );
    add(
      'UPDATE sale SET state=? WHERE id=?',
      remaining === amount ? 'Pagado' : 'Pendiente',
      sale.id,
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
      saleId =
        company.series + '-' + String(company.next_sale).padStart(8, '0');
    const concept = 'Penalidad de devolución ' + d.bottle_id + ' · ' + reason;
    add('UPDATE company_settings SET next_sale=next_sale+1 WHERE id=?', 'main');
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
    if (['Devuelto', 'Cancelado'].includes(r.state) || b.state === 'Reservada')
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
  } else if (action === 'Mantenimiento') {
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
  } else if (action === 'Usuario') {
    const email = s('email', 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new AppError('Correo inválido.');
    const role = choice(
      p.role,
      ['Administrador', 'Vendedor', 'Almacenero', 'Técnico', 'Contador'],
      'Rol',
    );
    if (p.target) {
      const u = await one('SELECT * FROM app_user WHERE id=?', s('target'));
      if (u.id === 'owner' && role !== 'Administrador')
        throw new AppError('El propietario conserva el rol administrador.');
      if (u.subject && u.email !== email)
        throw new AppError(
          'No puedes cambiar el correo de una identidad vinculada.',
        );
      add(
        'UPDATE app_user SET name=?,email=?,role=? WHERE id=?',
        s('name'),
        email,
        role,
        u.id,
      );
    } else
      add(
        'INSERT INTO app_user (id,name,email,role,state) VALUES (?,?,?,?,?)',
        newId('USR'),
        s('name'),
        email,
        role,
        'Activo',
      );
  } else if (action === 'Estado usuario') {
    const u = await one('SELECT * FROM app_user WHERE id=?', s('target'));
    if (u.id === actor.id || u.id === 'owner')
      throw new AppError('No puedes desactivar tu cuenta ni al propietario.');
    add(
      'UPDATE app_user SET state=? WHERE id=?',
      u.state === 'Activo' ? 'Inactivo' : 'Activo',
      u.id,
    );
    if (u.state === 'Activo') add('DELETE FROM local_session WHERE user_id=?', u.id);
  } else if (action === 'Empresa') {
    const ruc = s('ruc', 11);
    if (!/^\d{11}$/.test(ruc))
      throw new AppError('El RUC debe tener 11 dígitos.');
    const series = s('series', 4).toUpperCase();
    if (!/^[A-Z]\d{3}$/.test(series)) throw new AppError('Serie inválida.');
    if (series !== company.series && company.next_sale > 1)
      throw new AppError(
        'No se puede cambiar la serie después de registrar ventas.',
      );
    add(
      'UPDATE company_settings SET name=?,ruc=?,address=?,warehouse=?,series=?,tax=? WHERE id=?',
      s('name'),
      ruc,
      s('address', 500),
      s('warehouse'),
      series,
      n('tax', 0, 100),
      'main',
    );
  }
  add("UPDATE company_settings SET revision=revision+1 WHERE id='main'");
  try {
    await db.batch(statements);
  } catch (error) {
    const message = String(error);
    if (message.includes('warehouse_stock_nonnegative') || message.includes('warehouse_insufficient')) throw new AppError('Stock insuficiente en el almacén de origen. Las ventas, compras, ajustes y recargas operan en el principal.');
    if (message.includes('cash_open_required'))
      throw new AppError(
        'Abre una caja de hoy y registra el movimiento en efectivo con fecha de hoy.',
      );
    if (message.includes('cash_insufficient'))
      throw new AppError(
        'No hay efectivo suficiente en caja para esta salida.',
      );
    if (message.includes('stale_revision') || message.includes('UNIQUE'))
      throw new AppError(
        'Otro registro o sesión entró en conflicto. Actualiza los datos antes de reintentar.',
        409,
      );
    if (
      message.includes('CHECK') ||
      message.includes('FOREIGN KEY') ||
      message.includes('payment_exceeds')
    )
      throw new AppError(
        'La operación no cumple las restricciones de integridad.',
      );
    throw error;
  }
  return readState(db, actor);
}
