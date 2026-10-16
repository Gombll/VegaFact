import { AppError, text, number, date, newId, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
import { ubigeoField } from './ubigeo.ts';

export const warehouseActions: readonly string[] = ['Almacén', 'Transferencia de stock', 'Conteo físico'];

/** Records an immediate transfer; the stock_transfer trigger moves both warehouse balances. */
export const TRANSFER_SQL = 'INSERT INTO stock_transfer (id,origin_id,destination_id,product_id,quantity,date,note,actor_id) VALUES (?,?,?,?,?,?,?,?)';

/** Validated warehouse for an operation; the main warehouse when none is chosen. */
export async function chosenWarehouse(db: Database, value: unknown) {
  if (value === undefined || value === null || value === '' || value === 'main') return 'main';
  const id = text(value, 'Almacén', 100);
  if (!await db.prepare('SELECT id FROM warehouse WHERE id=?').bind(id).first()) throw new AppError('Almacén inexistente.');
  return id;
}
export async function warehouseCommand(db: Database, actor: Actor, action: string, data: Record<string, unknown>): Promise<Statement[]> {
  if (action === 'Almacén') {
    const name = text(data.name, 'Nombre', 150), address = text(data.address ?? '', 'Dirección', 500, true);
    const ubigeo = ubigeoField(data.ubigeo, 'Ubigeo del almacén');
    // With a target, updates an existing warehouse: guides need its address and district.
    if (data.target) {
      const id = text(data.target, 'Almacén', 100);
      if (!await db.prepare('SELECT id FROM warehouse WHERE id=?').bind(id).first()) throw new AppError('Almacén inexistente.', 404);
      if (await db.prepare('SELECT id FROM warehouse WHERE lower(name)=lower(?) AND id<>?').bind(name, id).first()) throw new AppError('Ya existe un almacén con ese nombre.', 409);
      return [db.prepare('UPDATE warehouse SET name=?,address=?,ubigeo=? WHERE id=?').bind(name, address, ubigeo, id)];
    }
    if (await db.prepare('SELECT id FROM warehouse WHERE lower(name)=lower(?)').bind(name).first()) throw new AppError('Ya existe un almacén con ese nombre.', 409);
    return [db.prepare('INSERT INTO warehouse (id,name,address,ubigeo) VALUES (?,?,?,?)').bind(newId('ALM'), name, address, ubigeo)];
  }
  if (action === 'Conteo físico') return physicalCount(db, actor, data);
  const origin = text(data.origin, 'Origen', 100), destination = text(data.destination, 'Destino', 100), product = text(data.product, 'Producto', 100);
  if (origin === destination) throw new AppError('Selecciona dos almacenes diferentes.');
  const quantity = number(data.quantity, 'Cantidad', 0.001, 1e6);
  if (Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.00001) throw new AppError('Usa como máximo tres decimales.');
  const note = text(data.note, 'Referencia del traslado', 500);
  const item = await db.prepare('SELECT kind FROM product WHERE id=?').bind(product).first<{ kind: string }>();
  if (!item || item.kind === 'Servicio') throw new AppError('Selecciona un producto con existencias.');
  for (const id of [origin, destination]) if (!await db.prepare('SELECT id FROM warehouse WHERE id=?').bind(id).first()) throw new AppError('Almacén inexistente.');
  const stock = await db.prepare('SELECT quantity FROM warehouse_stock WHERE warehouse_id=? AND product_id=?').bind(origin, product).first<{ quantity: number }>();
  if (!stock || stock.quantity + 0.0000001 < quantity) throw new AppError('Stock insuficiente en el almacén de origen.');
  // The trigger moves both balances in the command transaction; total stock is unchanged.
  return [db.prepare('INSERT INTO stock_transfer (id,origin_id,destination_id,product_id,quantity,date,note,actor_id) VALUES (?,?,?,?,?,?,?,?)').bind(newId('TRA'), origin, destination, product, quantity, today(), note, actor.id)];
}

/**
 * Physical count of a warehouse: each counted product is adjusted to the counted quantity.
 * Adjustments happen in the main warehouse (the only one product stock moves); for another
 * warehouse they are paired with an automatic transfer so only that warehouse changes.
 */
async function physicalCount(db: Database, actor: Actor, data: Record<string, unknown>): Promise<Statement[]> {
  const statements: Statement[] = [];
  const add = (sql: string, ...values: unknown[]) => { statements.push(db.prepare(sql).bind(...values)); };
  const warehouse = await chosenWarehouse(db, data.warehouse), on = date(data.date, 'Fecha del conteo');
  if (on > today()) throw new AppError('El conteo no puede tener fecha futura.');
  if (!Array.isArray(data.lines) || !data.lines.length || data.lines.length > 500) throw new AppError('Cuenta entre 1 y 500 productos.');
  const id = newId('CNT'), note = text(data.note ?? '', 'Observación', 1000, true), seen = new Set<string>();
  add('INSERT INTO inventory_count (id,warehouse_id,date,note,created_at,actor_id) VALUES (?,?,?,?,?,?)', id, warehouse, on, note, new Date().toISOString(), actor.id);
  for (const raw of data.lines) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AppError('Partida inválida.');
    const row = raw as Record<string, unknown>, productId = text(row.product, 'Producto', 100);
    if (seen.has(productId)) throw new AppError('No repitas productos en el conteo.');
    seen.add(productId);
    const product = await db.prepare('SELECT id,kind,stock FROM product WHERE id=?').bind(productId).first<{ id: string; kind: string; stock: number }>();
    if (!product || product.kind === 'Servicio') throw new AppError('Solo se cuentan productos con existencias.');
    const counted = number(row.counted, 'Cantidad contada', 0, 1e9);
    if (Math.abs(counted * 1000 - Math.round(counted * 1000)) > 0.00001) throw new AppError('Usa como máximo tres decimales.');
    const expected = Number((await db.prepare('SELECT quantity FROM warehouse_stock WHERE warehouse_id=? AND product_id=?').bind(warehouse, productId).first<{ quantity: number }>())?.quantity ?? 0);
    const difference = Math.round((counted - expected) * 1000) / 1000;
    add('INSERT INTO inventory_count_line (id,count_id,product_id,expected,counted,difference) VALUES (?,?,?,?,?,?)', newId('CNL'), id, productId, expected, counted, difference);
    if (!difference) continue;
    const quantity = Math.abs(difference), balance = Math.round((Number(product.stock) + difference) * 1000) / 1000, reference = 'Conteo físico ' + id;
    if (balance < 0) throw new AppError('El conteo dejaría el stock total en negativo.');
    if (difference < 0 && warehouse !== 'main') add(TRANSFER_SQL, newId('TRA'), warehouse, 'main', productId, quantity, today(), reference, actor.id);
    add('UPDATE product SET stock=? WHERE id=?', balance, productId);
    add('INSERT INTO movement (id,product_id,date,type,quantity,balance,reference,actor_id) VALUES (?,?,?,?,?,?,?,?)', newId('MOV'), productId, on, difference > 0 ? 'Ajuste positivo' : 'Ajuste negativo', quantity, balance, reference, actor.id);
    if (difference > 0 && warehouse !== 'main') add(TRANSFER_SQL, newId('TRA'), 'main', warehouse, productId, quantity, today(), reference, actor.id);
  }
  return statements;
}
