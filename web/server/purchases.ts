import { AppError, text, number, cents, date, choice, newId, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
type Product = { id: string; name: string; kind: string; stock: number };
export async function purchaseCommand(db: Database, actor: Actor, action: string, p: Record<string, unknown>): Promise<Statement[]> {
  const statements: Statement[] = [];
  const add = (sql: string, ...values: unknown[]) => { statements.push(db.prepare(sql).bind(...values)); };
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
  if (action === 'Compra') {
    const supplier = text(p.supplier, 'Proveedor', 100), reference = text(p.reference, 'Comprobante del proveedor', 80).toUpperCase();
    if (!await db.prepare('SELECT id FROM supplier WHERE id=?').bind(supplier).first()) throw new AppError('Selecciona un proveedor registrado.');
    if (await db.prepare('SELECT id FROM purchase WHERE supplier_id=? AND reference=?').bind(supplier, reference).first()) throw new AppError('Ese comprobante ya está registrado para el proveedor.', 409);
    const on = date(p.date, 'Fecha'), due = date(p.due, 'Vencimiento');
    if (on > today() || due < on) throw new AppError('La fecha no puede ser futura ni el vencimiento anterior a la compra.');
    if (!Array.isArray(p.lines) || !p.lines.length || p.lines.length > 100) throw new AppError('Agrega entre 1 y 100 partidas.');
    const products = new Map<string, Product>(), quantities = new Map<string, number>();
    const lines: { product: Product; quantity: number; price: number; total: number }[] = [];
    let subtotal = 0;
    for (const raw of p.lines) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AppError('Partida inválida.');
      const row = raw as Record<string, unknown>, productId = text(row.product, 'Producto', 100);
      let product = products.get(productId);
      if (!product) { product = await db.prepare('SELECT id,name,kind,stock FROM product WHERE id=?').bind(productId).first<Product>() ?? undefined; if (!product) throw new AppError('Producto inexistente.'); products.set(productId, product); }
      const quantity = number(row.quantity, 'Cantidad', 0.001, 1e6), price = cents(row.price, 'Costo unitario');
      if (Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.00001) throw new AppError('Usa como máximo tres decimales en cantidades.');
      const total = Math.round(quantity * price); subtotal += total;
      if (!Number.isSafeInteger(subtotal) || subtotal > 100000000000) throw new AppError('El importe de compra supera el máximo permitido.');
      lines.push({ product, quantity, price, total });
      quantities.set(productId, (quantities.get(productId) || 0) + quantity);
    }
    const tax = cents(p.tax ?? 0, 'Impuesto del comprobante');
    if (subtotal + tax <= 0 || subtotal + tax > 100000000000) throw new AppError('El total debe ser mayor a cero y estar dentro del máximo permitido.');
    const id = newId('COM');
    add('INSERT INTO purchase (id,supplier_id,reference,date,due_date,subtotal_cents,tax_cents,total_cents,note,actor_id) VALUES (?,?,?,?,?,?,?,?,?,?)', id, supplier, reference, on, due, subtotal, tax, subtotal + tax, text(p.note ?? '', 'Nota', 1000, true), actor.id);
    for (const line of lines) add('INSERT INTO purchase_line (id,purchase_id,product_id,description,quantity,price_cents,total_cents,affects_stock) VALUES (?,?,?,?,?,?,?,?)', newId('PCL'), id, line.product.id, line.product.name, line.quantity, line.price, line.total, line.product.kind === 'Servicio' ? 0 : 1);
    for (const [productId, qty] of quantities) {
      const product = products.get(productId)!; if (product.kind === 'Servicio') continue;
      const quantity = Math.round(qty * 1000) / 1000, balance = Math.round((product.stock + quantity) * 1000) / 1000;
      add('UPDATE product SET stock=? WHERE id=?', balance, productId);
      add('INSERT INTO movement (id,product_id,date,type,quantity,balance,reference,actor_id) VALUES (?,?,?,?,?,?,?,?)', newId('MOV'), productId, on, 'Entrada', quantity, balance, 'Compra ' + id + ' · ' + reference, actor.id);
    }
    return statements;
  }
  const id = text(p.purchase, 'Compra', 100);
  const purchase = await db.prepare('SELECT p.*,COALESCE((SELECT SUM(amount_cents) FROM purchase_payment WHERE purchase_id=p.id),0) AS paid FROM purchase p WHERE id=?').bind(id).first<{ state: string; total_cents: number; paid: number; date: string }>();
  if (!purchase || purchase.state !== 'Registrada') throw new AppError('Selecciona una compra vigente.');
  if (action === 'Pago a proveedor') {
    const amount = cents(p.amount, 'Importe', 0.01), on = date(p.date, 'Fecha');
    if (amount > purchase.total_cents - purchase.paid) throw new AppError('El pago supera el saldo pendiente.');
    if (on < purchase.date || on > today()) throw new AppError('La fecha del pago debe estar entre la compra y hoy.');
    const method = choice(p.method, ['Efectivo', 'Transferencia', 'Tarjeta', 'Yape/Plin'], 'Medio de pago');
    add('INSERT INTO purchase_payment (id,purchase_id,amount_cents,date,method,reference,actor_id) VALUES (?,?,?,?,?,?,?)', newId('PPR'), id, amount, on, method, text(p.reference ?? '', 'Referencia', 300, method === 'Efectivo'), actor.id);
  } else if (action === 'Anular compra') {
    if (purchase.paid) throw new AppError('Esta compra tiene pagos. La anulación con devolución de pagos todavía no está disponible.');
    if (p.returned !== true && p.returned !== 'on') throw new AppError('Confirma la devolución física de las existencias al proveedor.');
    const reason = text(p.reason, 'Motivo de anulación', 1000);
    const lines = await db.prepare('SELECT product_id AS id,SUM(quantity) AS quantity FROM purchase_line WHERE purchase_id=? AND affects_stock=1 GROUP BY product_id').bind(id).all<{ id: string; quantity: number }>();
    for (const line of lines.results) {
      const product = await db.prepare('SELECT stock FROM product WHERE id=?').bind(line.id).first<{ stock: number }>();
      const next = Math.round(((product?.stock || 0) - line.quantity) * 1000) / 1000;
      if (next < 0) throw new AppError('No hay existencias suficientes para anular esta compra.');
      add('UPDATE product SET stock=? WHERE id=?', next, line.id);
      add('INSERT INTO movement (id,product_id,date,type,quantity,balance,reference,actor_id) VALUES (?,?,?,?,?,?,?,?)', newId('MOV'), line.id, today(), 'Salida', line.quantity, next, 'Anulación de compra ' + id, actor.id);
    }
    add("UPDATE purchase SET state='Anulada',cancelled_at=?,cancel_reason=?,cancelled_by=? WHERE id=?", new Date().toISOString(), reason, actor.id, id);
  }
  return statements;
}
