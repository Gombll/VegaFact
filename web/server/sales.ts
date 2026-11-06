import { AppError, text, number, cents, choice, newId, today } from './core.ts';
import type { CommandContext, Row } from './command-context.ts';
import { chosenWarehouse, TRANSFER_SQL } from './warehouses.ts';

export const salesActions: readonly string[] = ['Venta', 'Cotización', 'Convertir cotización', 'Anular venta', 'Reembolso', 'Pago'];

export async function salesCommand(ctx: CommandContext) {
  const { action, add, p, db, actor, company, s, m, dt, one, client, movement, nextSaleId, result } = ctx;
  // Goods sold from another warehouse move to the main one first, in the same transaction.
  const source = ['Venta', 'Convertir cotización'].includes(action) ? await chosenWarehouse(db, p.warehouse) : 'main';
  if (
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
      result.created = 'quote:' + quoteId;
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
      const saleId = nextSaleId();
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
          if (product.kind !== 'Servicio') {
            if (source !== 'main') add(TRANSFER_SQL, newId('TRA'), source, 'main', product.id, l.qty, today(), 'Venta ' + saleId, actor.id);
            movement(product, 'Salida', l.qty, saleId, on);
          }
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
  } else if (action === 'Anular venta') {
    const sale = await one('SELECT * FROM sale WHERE id=?', s('sale'));
    if (sale.state === 'Anulado')
      throw new AppError('El documento ya está anulado.');
    // A sale with an electronic document is cancelled here only after a total credit note, a baja or a
    // receipt annulment accepted by SUNAT annulled it.
    if (
      await db
        .prepare('SELECT d.id FROM fiscal_document d WHERE d.sale_id=? AND NOT fiscal_annulled(d.company_id,d.id)')
        .bind(sale.id)
        .first()
    )
      throw new AppError(
        'La venta tiene un comprobante electrónico vigente: anúlalo primero en Comprobantes con una nota de crédito total o su baja.',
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
  }
}
