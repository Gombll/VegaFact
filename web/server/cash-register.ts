import { AppError, choice, newId, today } from './core.ts';
import type { CommandContext } from './command-context.ts';

export const cashActions: readonly string[] = ['Abrir caja', 'Movimiento de caja', 'Cerrar caja'];

export async function cashCommand(ctx: CommandContext) {
  const { action, add, p, db, actor, s, m, one } = ctx;
  if (action === 'Abrir caja') {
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
  }
}
