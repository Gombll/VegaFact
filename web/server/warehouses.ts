import { AppError, text, number, newId, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
export async function warehouseCommand(db: Database, actor: Actor, action: string, data: Record<string, unknown>): Promise<Statement[]> {
  if (action === 'Almacén') {
    const name = text(data.name, 'Nombre', 150), address = text(data.address ?? '', 'Dirección', 500, true);
    if (await db.prepare('SELECT id FROM warehouse WHERE lower(name)=lower(?)').bind(name).first()) throw new AppError('Ya existe un almacén con ese nombre.', 409);
    return [db.prepare('INSERT INTO warehouse (id,name,address) VALUES (?,?,?)').bind(newId('ALM'), name, address)];
  }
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
