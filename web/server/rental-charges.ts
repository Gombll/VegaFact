import { AppError, authorize, date, choice, text, today } from './core.ts';
import type { Actor, Database } from './core.ts';
import { rentalAccrual } from '../lib/rental-billing.ts';
import type { PartialPolicy } from '../lib/rental-billing.ts';

export async function previewRentalCharge(
  db: Database,
  actor: Actor,
  input: Record<string, unknown>,
) {
  authorize(actor, 'Cargo de alquiler');
  const rental = text(input.rental, 'Alquiler');
  const cutoff = date(input.cutoff, 'Fecha de corte');
  const policy = choice(
    input.policy,
    ['proporcional', 'completo'],
    'Período incompleto',
  ) as PartialPolicy;
  if (cutoff > today())
    throw new AppError('La fecha de corte no puede estar en el futuro.');
  const r = await db
    .prepare(`SELECT r.*,c.name AS client,
    (SELECT MIN(COALESCE(d.confirmed_date,d.date)) FROM delivery d WHERE d.rental_id=r.id AND d.state IN ('Entregada','Cerrada')) AS delivered,
    (SELECT MIN(d.date) FROM delivery d WHERE d.rental_id=r.id AND d.state='Devuelto') AS returned,
    (SELECT MAX(rc.through_date) FROM rental_charge rc JOIN sale s ON s.id=rc.sale_id WHERE rc.rental_id=r.id AND s.state<>'Anulado') AS chargedThrough,
    (SELECT MAX(rc.is_final) FROM rental_charge rc JOIN sale s ON s.id=rc.sale_id WHERE rc.rental_id=r.id AND s.state<>'Anulado') AS finalized
    FROM rental r JOIN client c ON c.id=r.client_id WHERE r.id=?`)
    .bind(rental)
    .first<{
      id: string;
      client_id: string;
      client: string;
      bottle_id: string;
      state: string;
      delivered: string | null;
      returned: string | null;
      chargedThrough: string | null;
      finalized: number | null;
      rate_cents: number;
      period: string;
    }>();
  if (!r) throw new AppError('Alquiler inexistente.', 404);
  if (!r.delivered || r.state === 'Cancelado')
    throw new AppError('Confirma la entrega antes de generar cargos.');
  if (r.finalized)
    throw new AppError('Este alquiler ya tiene su liquidación final.');
  if (r.returned && r.returned < r.delivered)
    throw new AppError(
      'Revisa las fechas de entrega y devolución del alquiler.',
    );
  const company = await db
    .prepare("SELECT tax,revision FROM company_settings WHERE id='main'")
    .first<{ tax: number; revision: number }>();
  if (!company) throw new AppError('Empresa sin configurar.');
  const result = rentalAccrual({
    start: r.delivered,
    cutoff,
    returned: r.returned,
    chargedThrough: r.chargedThrough,
    rate: r.rate_cents,
    period: r.period,
    policy,
  });
  if (result.subtotal <= 0)
    throw new AppError(
      'No hay períodos vencidos pendientes de cargo para esa fecha.',
    );
  const tax = Math.round((result.subtotal * company.tax) / 100);
  return {
    ...result,
    rental,
    clientId: r.client_id,
    client: r.client,
    bottle: r.bottle_id,
    rate: r.rate_cents,
    period: r.period,
    policy,
    cutoff,
    tax,
    taxRate: company.tax,
    total: result.subtotal + tax,
    revision: company.revision,
  };
}
