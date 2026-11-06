import { AppError, authorize, readState, text, number } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
import { createCommandContext } from './command-context.ts';
import type { CommandContext, Row } from './command-context.ts';
import { purchaseActions, purchaseCommand } from './purchases.ts';
import { warehouseActions, warehouseCommand } from './warehouses.ts';
import { dispatchActions, dispatchCommand } from './dispatch.ts';
import { guideActions, guideCommand } from './transport-guides.ts';
import { cashActions, cashCommand } from './cash-register.ts';
import { catalogActions, catalogCommand } from './catalog.ts';
import { salesActions, salesCommand } from './sales.ts';
import { rentalActions, rentalCommand } from './rentals.ts';
import { serviceOrderActions, serviceOrderCommand } from './service-orders.ts';
import { administrationActions, administrationCommand } from './administration.ts';

const handlers: [readonly string[], (ctx: CommandContext) => Promise<void>][] = [
  [cashActions, cashCommand],
  [catalogActions, catalogCommand],
  [salesActions, salesCommand],
  [rentalActions, rentalCommand],
  [serviceOrderActions, serviceOrderCommand],
  [administrationActions, administrationCommand],
];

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
    return { ...(await readState(db, actor)), created: createdRecord(prior.result) };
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
  // The log row carries the record the command created, so a retried request answers the same.
  const now = new Date().toISOString();
  const logRow = (result: string | null) =>
    db
      .prepare('INSERT INTO command_log (id,actor_id,action,payload_hash,expected_revision,created_at,result) VALUES (?,?,?,?,?,?,?)')
      .bind(id, actor.id, action, hash, revision, now, result);
  const statements: Statement[] = [logRow(null)];
  let created = '';
  if (dispatchActions.includes(action)) {
    statements.push(...await dispatchCommand(db, actor, action, p));
  } else if (guideActions.includes(action)) {
    statements.push(...await guideCommand(db, actor, action, p));
  } else if (warehouseActions.includes(action)) {
    statements.push(...await warehouseCommand(db, actor, action, p));
  } else if (purchaseActions.includes(action)) {
    statements.push(...await purchaseCommand(db, actor, action, p));
  } else {
    const handler = handlers.find(([actions]) => actions.includes(action));
    if (handler) {
      const ctx = createCommandContext(db, actor, action, p, revision, company, statements);
      await handler[1](ctx);
      created = ctx.result.created;
    }
  }
  if (created) statements[0] = logRow(created);
  statements.push(db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'").bind());
  try {
    await db.batch(statements);
  } catch (error) {
    const message = String(error);
    if (message.includes('warehouse_stock_nonnegative') || message.includes('warehouse_insufficient')) throw new AppError('Stock insuficiente en el almacén de origen. Las ventas, compras, ajustes y recargas operan en el principal.');
    if (message.includes('cash_open_required'))
      throw new AppError(
        'Abre una caja de hoy y registra el movimiento en efectivo con fecha de hoy.',
      );
    if (message.includes('company_ruc_locked')) throw new AppError('El RUC ya no puede cambiar: la empresa tiene un emisor electrónico vinculado o comprobantes emitidos.');
    if (message.includes('company_ruc_platform_managed')) throw new AppError('El RUC de la empresa lo registra el administrador de la plataforma VegaFact.', 403);
    if (message.includes('invalid_company_ruc')) throw new AppError('Ingresa un RUC válido de 11 dígitos (revisa el dígito verificador).');
    if (message.includes('guide_history_immutable')) throw new AppError('Una guía no se modifica: anúlala y prepara una nueva.');
    if (message.includes('sale_has_fiscal_document')) throw new AppError('La venta tiene un comprobante electrónico: se corrige con una nota de crédito, no con una anulación interna.');
    if (message.includes('purchase_return_exceeds')) throw new AppError('La devolución supera lo recibido y no devuelto.');
    if (message.includes('supplier_refund_exceeds')) throw new AppError('El reembolso supera el saldo a favor de la empresa.');
    if (message.includes('dispatch_incident_invalid'))
      throw new AppError('La incidencia debe corresponder a una entrega pendiente de una ruta en reparto.');
    if (message.includes('dispatch_assignment_invalid') || message.includes('dispatch_incomplete'))
      throw new AppError('La ruta cambió en otra sesión. Actualiza los datos y revisa sus entregas.', 409);
    if (message.includes('bottle_withdrawn'))
      throw new AppError('La botella fue retirada de servicio y no puede volver a operar.');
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
  return { ...(await readState(db, actor)), created: createdRecord(created) };
}

/** 'sale:F001-00000012' becomes { kind: 'sale', id: 'F001-00000012' }. */
function createdRecord(value: unknown) {
  const m = typeof value === 'string' ? /^(sale|quote):(.+)$/.exec(value) : null;
  return m ? { kind: m[1] as 'sale' | 'quote', id: m[2] } : null;
}
