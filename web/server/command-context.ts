import { AppError, newId, text, number, cents, date, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';

// SQL projections vary by operation; incoming request fields are validated by each handler.
// oxlint-disable-next-line typescript/no-explicit-any
export type Row = Record<string, any>;

export type CommandContext = ReturnType<typeof createCommandContext>;

/** Shared helpers for one command: field readers, lookups and queued statements. */
export function createCommandContext(
  db: Database,
  actor: Actor,
  action: string,
  p: Record<string, unknown>,
  revision: number,
  company: Row,
  statements: Statement[],
) {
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
  /** Reserves the next internal document number and queues the counter update. */
  /** The record the command created, returned to the screen (e.g. sale:F001-00000012). */
  const result = { created: '' };
  const nextSaleId = () => {
    add('UPDATE company_settings SET next_sale=next_sale+1 WHERE id=?', 'main');
    const id = company.series + '-' + String(company.next_sale).padStart(8, '0');
    result.created = 'sale:' + id;
    return id;
  };
  return { db, actor, action, p, revision, company, add, s, n, m, dt, one, client, log, movement, nextSaleId, result };
}
