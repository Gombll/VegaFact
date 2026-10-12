import { AppError, text, number, cents, date, choice, newId, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
import { chosenWarehouse, TRANSFER_SQL } from './warehouses.ts';
type Product = { id: string; name: string; kind: string; stock: number };
type OrderLine = { id: string; product_id: string; quantity: number; price_cents: number; received: number };

export const purchaseActions: readonly string[] = [
  'Proveedor',
  'Orden de compra',
  'Cerrar orden',
  'Anular orden',
  'Compra',
  'Pago a proveedor',
  'Anular compra',
  'Devolución a proveedor',
  'Reembolso de proveedor',
];

const methods = ['Efectivo', 'Transferencia', 'Tarjeta', 'Yape/Plin'];
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const threeDecimals = (quantity: number) => {
  if (Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.00001) throw new AppError('Usa como máximo tres decimales en cantidades.');
};
const rawLines = (value: unknown) => {
  if (!Array.isArray(value) || !value.length || value.length > 100) throw new AppError('Agrega entre 1 y 100 partidas.');
  return value.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AppError('Partida inválida.');
    return raw as Record<string, unknown>;
  });
};
/** Order lines with the quantity already received in purchases that are not cancelled. */
const ORDER_LINES =
  "SELECT ol.id,ol.product_id,ol.quantity,ol.price_cents,COALESCE((SELECT SUM(pl.quantity) FROM purchase_line pl JOIN purchase p ON p.id=pl.purchase_id WHERE pl.order_line_id=ol.id AND p.state='Registrada'),0) AS received FROM purchase_order_line ol WHERE ol.order_id=? ORDER BY ol.rowid";

/** State of an open order once `extra` (order line → quantity) is added to what was received. */
function receptionState(lines: OrderLine[], extra: Map<string, number>) {
  const received = lines.map((l) => round3(l.received + (extra.get(l.id) || 0)));
  if (received.every((r) => r === 0)) return 'Abierta';
  return lines.every((l, i) => received[i] >= Number(l.quantity)) ? 'Recibida' : 'Parcial';
}

export async function purchaseCommand(db: Database, actor: Actor, action: string, p: Record<string, unknown>): Promise<Statement[]> {
  const statements: Statement[] = [];
  const add = (sql: string, ...values: unknown[]) => { statements.push(db.prepare(sql).bind(...values)); };
  const products = new Map<string, Product>();
  const product = async (productId: string) => {
    let found = products.get(productId);
    if (!found) {
      found = (await db.prepare('SELECT id,name,kind,stock FROM product WHERE id=?').bind(productId).first<Product>()) ?? undefined;
      if (!found) throw new AppError('Producto inexistente.');
      products.set(productId, found);
    }
    return found;
  };
  /** Stock movement per product; quantities of the same product are grouped. */
  const moveStock = (quantities: Map<string, number>, type: 'Entrada' | 'Salida', on: string, reference: string, insufficient: string) => {
    for (const [productId, qty] of quantities) {
      const item = products.get(productId)!;
      if (item.kind === 'Servicio') continue;
      const quantity = round3(qty), balance = round3(Number(item.stock) + (type === 'Entrada' ? quantity : -quantity));
      if (balance < 0) throw new AppError(insufficient);
      add('UPDATE product SET stock=? WHERE id=?', balance, productId);
      add('INSERT INTO movement (id,product_id,date,type,quantity,balance,reference,actor_id) VALUES (?,?,?,?,?,?,?,?)', newId('MOV'), productId, on, type, quantity, balance, reference, actor.id);
      item.stock = balance;
    }
  };

  if (action === 'Proveedor') {
    const doc = text(p.doc, 'Documento', 11), name = text(p.name, 'Razón social', 200);
    if (!/^\d{8}(\d{3})?$/.test(doc)) throw new AppError('El documento debe tener 8 u 11 dígitos.');
    const contact = text(p.contact ?? '', 'Contacto', 200, true), address = text(p.address ?? '', 'Dirección', 500, true), email = text(p.email ?? '', 'Correo', 254, true).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('Correo inválido.');
    if (p.target) {
      const target = text(p.target, 'Proveedor', 100);
      if (!await db.prepare('SELECT id FROM supplier WHERE id=?').bind(target).first()) throw new AppError('Proveedor inexistente.', 404);
      add('UPDATE supplier SET doc=?,name=?,contact=?,address=?,email=? WHERE id=?', doc, name, contact, address, email, target);
    } else add('INSERT INTO supplier (id,doc,name,contact,address,email) VALUES (?,?,?,?,?,?)', newId('PRO'), doc, name, contact, address, email);
    return statements;
  }

  if (action === 'Orden de compra') {
    const supplier = text(p.supplier, 'Proveedor', 100);
    if (!await db.prepare('SELECT id FROM supplier WHERE id=?').bind(supplier).first()) throw new AppError('Selecciona un proveedor registrado.');
    const on = date(p.date, 'Fecha'), expected = date(p.expected, 'Entrega esperada');
    if (on > today() || expected < on) throw new AppError('La orden no puede tener fecha futura ni entrega anterior a su fecha.');
    const id = newId('OC');
    const lines = [];
    for (const row of rawLines(p.lines)) {
      const item = await product(text(row.product, 'Producto', 100)), quantity = number(row.quantity, 'Cantidad', 0.001, 1e6), price = cents(row.price, 'Costo unitario');
      threeDecimals(quantity);
      lines.push({ item, quantity, price });
    }
    add('INSERT INTO purchase_order (id,supplier_id,date,expected_date,note,actor_id) VALUES (?,?,?,?,?,?)', id, supplier, on, expected, text(p.note ?? '', 'Nota', 1000, true), actor.id);
    for (const line of lines) add('INSERT INTO purchase_order_line (id,order_id,product_id,quantity,price_cents) VALUES (?,?,?,?,?)', newId('OCL'), id, line.item.id, line.quantity, line.price);
    return statements;
  }

  if (action === 'Cerrar orden' || action === 'Anular orden') {
    const id = text(p.order, 'Orden de compra', 100), reason = text(p.reason, 'Motivo', 1000);
    const order = await db.prepare('SELECT state FROM purchase_order WHERE id=?').bind(id).first<{ state: string }>();
    if (!order) throw new AppError('Orden de compra inexistente.', 404);
    if (action === 'Anular orden' && order.state !== 'Abierta') throw new AppError('Solo se anula una orden sin recepciones. Si ya recibiste parte, ciérrala.');
    if (action === 'Cerrar orden' && order.state !== 'Parcial') throw new AppError('Solo se cierra una orden recibida en parte; una orden sin recepciones se anula.');
    add('UPDATE purchase_order SET state=?,close_reason=? WHERE id=?', action === 'Anular orden' ? 'Anulada' : 'Cerrada', reason, id);
    return statements;
  }

  if (action === 'Compra') {
    const supplier = text(p.supplier, 'Proveedor', 100), reference = text(p.reference, 'Comprobante del proveedor', 80).toUpperCase();
    if (!await db.prepare('SELECT id FROM supplier WHERE id=?').bind(supplier).first()) throw new AppError('Selecciona un proveedor registrado.');
    if (await db.prepare('SELECT id FROM purchase WHERE supplier_id=? AND reference=?').bind(supplier, reference).first()) throw new AppError('Ese comprobante ya está registrado para el proveedor.', 409);
    const on = date(p.date, 'Fecha'), due = date(p.due, 'Vencimiento');
    if (on > today() || due < on) throw new AppError('La fecha no puede ser futura ni el vencimiento anterior a la compra.');
    // A reception of a purchase order: each line points to an order line and cannot exceed what is pending.
    const orderId = p.order ? text(p.order, 'Orden de compra', 100) : null;
    let orderLines: OrderLine[] = [];
    if (orderId) {
      const order = await db.prepare('SELECT supplier_id,state,date FROM purchase_order WHERE id=?').bind(orderId).first<{ supplier_id: string; state: string; date: string }>();
      if (!order || !['Abierta', 'Parcial'].includes(order.state)) throw new AppError('La orden de compra no admite recepciones.');
      if (order.supplier_id !== supplier) throw new AppError('La recepción debe ser del mismo proveedor de la orden.');
      if (on < order.date) throw new AppError('La recepción no puede ser anterior a la orden.');
      orderLines = (await db.prepare(ORDER_LINES).bind(orderId).all<OrderLine>()).results;
    }
    const quantities = new Map<string, number>(), receivedNow = new Map<string, number>();
    const lines: { item: Product; quantity: number; price: number; total: number; orderLine: string | null }[] = [];
    let subtotal = 0;
    for (const row of rawLines(p.lines)) {
      const item = await product(text(row.product, 'Producto', 100));
      const quantity = number(row.quantity, 'Cantidad', 0.001, 1e6), price = cents(row.price, 'Costo unitario');
      threeDecimals(quantity);
      let orderLine: string | null = null;
      if (orderId) {
        orderLine = text(row.orderLine, 'Partida de la orden', 100);
        const target = orderLines.find((l) => l.id === orderLine);
        if (!target || target.product_id !== item.id) throw new AppError('La partida no corresponde a la orden de compra.');
        const pending = round3(Number(target.quantity) - Number(target.received) - (receivedNow.get(orderLine) || 0));
        if (quantity > pending + 0.0005) throw new AppError(`${item.name}: la recepción supera lo pendiente de la orden (${pending}).`);
        receivedNow.set(orderLine, round3((receivedNow.get(orderLine) || 0) + quantity));
      }
      const total = Math.round(quantity * price); subtotal += total;
      if (!Number.isSafeInteger(subtotal) || subtotal > 100000000000) throw new AppError('El importe de compra supera el máximo permitido.');
      lines.push({ item, quantity, price, total, orderLine });
      quantities.set(item.id, (quantities.get(item.id) || 0) + quantity);
    }
    const tax = cents(p.tax ?? 0, 'Impuesto del comprobante');
    if (subtotal + tax <= 0 || subtotal + tax > 100000000000) throw new AppError('El total debe ser mayor a cero y estar dentro del máximo permitido.');
    const id = newId('COM');
    add('INSERT INTO purchase (id,supplier_id,reference,date,due_date,subtotal_cents,tax_cents,total_cents,note,actor_id,order_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, supplier, reference, on, due, subtotal, tax, subtotal + tax, text(p.note ?? '', 'Nota', 1000, true), actor.id, orderId);
    for (const line of lines) add('INSERT INTO purchase_line (id,purchase_id,product_id,description,quantity,price_cents,total_cents,affects_stock,order_line_id) VALUES (?,?,?,?,?,?,?,?,?)', newId('PCL'), id, line.item.id, line.item.name, line.quantity, line.price, line.total, line.item.kind === 'Servicio' ? 0 : 1, line.orderLine);
    moveStock(quantities, 'Entrada', on, 'Compra ' + id + ' · ' + reference, 'Stock inválido.');
    // Received into another warehouse: the entry lands in the main one and moves on in the same transaction.
    const warehouse = await chosenWarehouse(db, p.warehouse);
    if (warehouse !== 'main')
      for (const [productId, qty] of quantities)
        if (products.get(productId)!.kind !== 'Servicio') add(TRANSFER_SQL, newId('TRA'), 'main', warehouse, productId, round3(qty), today(), 'Recepción de la compra ' + id, actor.id);
    if (orderId) add('UPDATE purchase_order SET state=? WHERE id=?', receptionState(orderLines, receivedNow), orderId);
    return statements;
  }

  const id = text(p.purchase, 'Compra', 100);
  const purchase = await db
    .prepare(
      'SELECT p.*,COALESCE((SELECT SUM(amount_cents) FROM purchase_payment WHERE purchase_id=p.id),0) AS paid,COALESCE((SELECT SUM(total_cents) FROM purchase_return WHERE purchase_id=p.id),0) AS returned,COALESCE((SELECT SUM(amount_cents) FROM supplier_refund WHERE purchase_id=p.id),0) AS refunded FROM purchase p WHERE id=?',
    )
    .bind(id)
    .first<{ state: string; total_cents: number; subtotal_cents: number; tax_cents: number; paid: number; returned: number; refunded: number; date: string; order_id: string | null }>();
  if (!purchase || purchase.state !== 'Registrada') throw new AppError('Selecciona una compra vigente.');
  const owed = purchase.total_cents - purchase.returned, netPaid = purchase.paid - purchase.refunded;

  if (action === 'Pago a proveedor') {
    const amount = cents(p.amount, 'Importe', 0.01), on = date(p.date, 'Fecha');
    if (amount > owed - netPaid) throw new AppError('El pago supera el saldo pendiente.');
    if (on < purchase.date || on > today()) throw new AppError('La fecha del pago debe estar entre la compra y hoy.');
    const method = choice(p.method, methods, 'Medio de pago');
    add('INSERT INTO purchase_payment (id,purchase_id,amount_cents,date,method,reference,actor_id) VALUES (?,?,?,?,?,?,?)', newId('PPR'), id, amount, on, method, text(p.reference ?? '', 'Referencia', 300, method === 'Efectivo'), actor.id);
  } else if (action === 'Reembolso de proveedor') {
    const amount = cents(p.amount, 'Importe', 0.01), on = date(p.date, 'Fecha');
    if (amount > netPaid - owed) throw new AppError('El reembolso supera el saldo a favor de la empresa.');
    if (on < purchase.date || on > today()) throw new AppError('La fecha del reembolso debe estar entre la compra y hoy.');
    const method = choice(p.method, methods, 'Medio de reembolso');
    add('INSERT INTO supplier_refund (id,purchase_id,amount_cents,date,method,reference,actor_id) VALUES (?,?,?,?,?,?,?)', newId('RPR'), id, amount, on, method, text(p.reference ?? '', 'Referencia', 300, method === 'Efectivo'), actor.id);
  } else if (action === 'Devolución a proveedor') {
    const on = date(p.date, 'Fecha'), reason = text(p.reason, 'Motivo de la devolución', 1000);
    if (on < purchase.date || on > today()) throw new AppError('La fecha de la devolución debe estar entre la compra y hoy.');
    const received = (
      await db
        .prepare('SELECT pl.id,pl.product_id,pl.quantity,pl.price_cents,COALESCE((SELECT SUM(quantity) FROM purchase_return_line WHERE purchase_line_id=pl.id),0) AS returned FROM purchase_line pl WHERE pl.purchase_id=?')
        .bind(id)
        .all<{ id: string; product_id: string; quantity: number; price_cents: number; returned: number }>()
    ).results;
    const quantities = new Map<string, number>(), chosen = new Map<string, number>();
    const lines: { line: string; quantity: number; total: number }[] = [];
    let subtotal = 0;
    for (const row of rawLines(p.lines)) {
      const lineId = text(row.line, 'Partida', 100), line = received.find((l) => l.id === lineId);
      if (!line) throw new AppError('La partida no pertenece a la compra.');
      const quantity = number(row.quantity, 'Cantidad', 0.001, 1e6);
      threeDecimals(quantity);
      const available = round3(Number(line.quantity) - Number(line.returned) - (chosen.get(lineId) || 0));
      if (quantity > available + 0.0005) throw new AppError(`La devolución supera lo recibido y no devuelto (${available}).`);
      chosen.set(lineId, round3((chosen.get(lineId) || 0) + quantity));
      const total = Math.round(quantity * line.price_cents);
      subtotal += total;
      lines.push({ line: lineId, quantity, total });
      await product(line.product_id);
      quantities.set(line.product_id, (quantities.get(line.product_id) || 0) + quantity);
    }
    // The return credits its share of the receipt's tax, never beyond what is still owed after earlier returns.
    const tax = purchase.subtotal_cents ? Math.round((purchase.tax_cents * subtotal) / purchase.subtotal_cents) : 0;
    const total = Math.min(subtotal + tax, purchase.total_cents - purchase.returned);
    if (total <= 0) throw new AppError('La devolución debe tener un importe positivo.');
    const returnId = newId('DPR');
    add('INSERT INTO purchase_return (id,purchase_id,date,reason,total_cents,created_at,actor_id) VALUES (?,?,?,?,?,?,?)', returnId, id, on, reason, total, new Date().toISOString(), actor.id);
    for (const line of lines) add('INSERT INTO purchase_return_line (id,return_id,purchase_line_id,quantity,total_cents) VALUES (?,?,?,?,?)', newId('DPL'), returnId, line.line, line.quantity, line.total);
    moveStock(quantities, 'Salida', on, 'Devolución a proveedor ' + returnId, 'No hay existencias suficientes para devolver esa cantidad.');
  } else if (action === 'Anular compra') {
    if (purchase.paid) throw new AppError('Esta compra tiene pagos. Registra una devolución al proveedor en lugar de anularla.');
    if (purchase.returned) throw new AppError('Esta compra tiene devoluciones registradas y no puede anularse.');
    if (p.returned !== true && p.returned !== 'on') throw new AppError('Confirma la devolución física de las existencias al proveedor.');
    const reason = text(p.reason, 'Motivo de anulación', 1000);
    const lines = await db.prepare('SELECT product_id AS id,SUM(quantity) AS quantity FROM purchase_line WHERE purchase_id=? AND affects_stock=1 GROUP BY product_id').bind(id).all<{ id: string; quantity: number }>();
    const quantities = new Map<string, number>();
    for (const line of lines.results) { await product(line.id); quantities.set(line.id, Number(line.quantity)); }
    moveStock(quantities, 'Salida', today(), 'Anulación de compra ' + id, 'No hay existencias suficientes para anular esta compra.');
    add("UPDATE purchase SET state='Anulada',cancelled_at=?,cancel_reason=?,cancelled_by=? WHERE id=?", new Date().toISOString(), reason, actor.id, id);
    // The cancelled reception no longer counts as received for its purchase order.
    if (purchase.order_id) {
      const order = await db.prepare('SELECT state FROM purchase_order WHERE id=?').bind(purchase.order_id).first<{ state: string }>();
      if (order && ['Parcial', 'Recibida'].includes(order.state)) {
        const orderLines = (await db.prepare(ORDER_LINES).bind(purchase.order_id).all<OrderLine>()).results;
        const mine = (await db.prepare('SELECT order_line_id AS id,SUM(quantity) AS quantity FROM purchase_line WHERE purchase_id=? AND order_line_id IS NOT NULL GROUP BY order_line_id').bind(id).all<{ id: string; quantity: number }>()).results;
        add('UPDATE purchase_order SET state=? WHERE id=?', receptionState(orderLines, new Map(mine.map((m) => [m.id, -Number(m.quantity)]))), purchase.order_id);
      }
    }
  }
  return statements;
}
