import { AppError, date, today } from './core.ts';
import type { Actor, Database } from './core.ts';
// Aggregations built in SQL; numeric columns arrive as numbers through the database adapter.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

const cents = (n: unknown) => Math.round(Number(n || 0)) / 100;

/**
 * Management report for a date range. Revenue counts valid internal documents (not annulled);
 * costs are estimated with the weighted average purchase cost up to the end of the range and
 * are only returned to roles that may see purchase prices.
 */
export async function buildReport(db: Database, actor: Actor, input: { from?: unknown; to?: unknown }) {
  if (!['Administrador', 'Vendedor', 'Contador'].includes(actor.role)) throw new AppError('Tu rol no permite ver reportes financieros.', 403);
  const to = input.to ? date(input.to, 'Hasta') : today();
  const from = input.from ? date(input.from, 'Desde') : to.slice(0, 8) + '01';
  if (from > to) throw new AppError('La fecha inicial debe ser anterior a la final.');
  const costs = ['Administrador', 'Contador'].includes(actor.role);
  const all = async (sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<Row>()).results;

  const [totals] = await all(
    "SELECT COUNT(*) AS count,COALESCE(SUM(subtotal_cents),0) AS subtotal,COALESCE(SUM(tax_cents),0) AS tax,COALESCE(SUM(total_cents),0) AS total FROM sale WHERE state<>'Anulado' AND date BETWEEN ? AND ?",
    from, to,
  );
  const [annulled] = await all("SELECT COUNT(*) AS count,COALESCE(SUM(total_cents),0) AS total FROM sale WHERE state='Anulado' AND date BETWEEN ? AND ?", from, to);
  const [collected] = await all('SELECT COALESCE(SUM(amount_cents),0) AS total FROM payment WHERE date BETWEEN ? AND ?', from, to);
  const [rentalIncome] = await all(
    "SELECT COALESCE(SUM(rc.subtotal_cents),0) AS total,COUNT(*) AS count FROM rental_charge rc JOIN sale s ON s.id=rc.sale_id WHERE s.state<>'Anulado' AND s.date BETWEEN ? AND ?",
    from, to,
  );
  const daily = await all(
    "SELECT date,COUNT(*) AS count,SUM(total_cents) AS total FROM sale WHERE state<>'Anulado' AND date BETWEEN ? AND ? GROUP BY date ORDER BY date",
    from, to,
  );

  // Weighted average purchase cost per product up to the end of the range (returns not deducted).
  const averageCost = new Map(
    (
      await all(
        "SELECT pl.product_id AS product,SUM(pl.total_cents)/NULLIF(SUM(pl.quantity),0) AS cost FROM purchase_line pl JOIN purchase p ON p.id=pl.purchase_id WHERE p.state='Registrada' AND p.date<=? GROUP BY pl.product_id",
        to,
      )
    ).map((r) => [r.product, Number(r.cost)]),
  );
  const lines = await all(
    "SELECT COALESCE(sl.product_id,'') AS product,COALESCE(p.name,'Otros conceptos') AS name,s.client_id AS client,c.name AS client_name,SUM(sl.quantity) AS quantity,SUM(sl.total_cents) AS revenue FROM sale_line sl JOIN sale s ON s.id=sl.sale_id JOIN client c ON c.id=s.client_id LEFT JOIN product p ON p.id=sl.product_id WHERE s.state<>'Anulado' AND s.date BETWEEN ? AND ? GROUP BY 1,2,3,4",
    from, to,
  );
  const costOf = (l: Row) => (l.product && averageCost.has(l.product) ? Number(l.quantity) * averageCost.get(l.product)! : null);
  const group = (key: (l: Row) => string, label: (l: Row) => string) => {
    const map = new Map<string, { key: string; name: string; quantity: number; revenue: number; cost: number | null }>();
    for (const l of lines) {
      const k = key(l), row = map.get(k) ?? { key: k, name: label(l), quantity: 0, revenue: 0, cost: 0 };
      row.quantity += Number(l.quantity);
      row.revenue += Number(l.revenue);
      const c = costOf(l);
      row.cost = row.cost === null || c === null ? null : row.cost + c;
      map.set(k, row);
    }
    return [...map.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .map((r) => ({
        key: r.key,
        name: r.name,
        quantity: Math.round(r.quantity * 1000) / 1000,
        revenue: cents(r.revenue),
        ...(costs ? { cost: r.cost === null ? null : cents(r.cost), margin: r.cost === null ? null : cents(r.revenue - r.cost), marginRate: r.cost === null || !r.revenue ? null : Math.round(((r.revenue - r.cost) / r.revenue) * 1000) / 10 } : {}),
      }));
  };

  // Receivables by age of the document, as of the end of the range.
  const receivables = (
    await all(
      "SELECT s.id,s.date,c.name AS client,s.total_cents-COALESCE((SELECT SUM(amount_cents) FROM payment WHERE sale_id=s.id),0) AS balance FROM sale s JOIN client c ON c.id=s.client_id WHERE s.state<>'Anulado' AND s.date<=?",
      to,
    )
  ).filter((r) => Number(r.balance) > 0);
  const age = (d: string) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(d + 'T12:00:00Z')) / 86400000);
  const buckets = [['0-30 días', 0, 30], ['31-60 días', 31, 60], ['61-90 días', 61, 90], ['Más de 90 días', 91, Infinity]] as const;
  const aging = buckets.map(([label, min, max]) => {
    const rows = receivables.filter((r) => age(r.date) >= min && age(r.date) <= max);
    return { label, count: rows.length, total: cents(rows.reduce((n, r) => n + Number(r.balance), 0)) };
  });

  const bottlesByState = (await all('SELECT state,COUNT(*) AS count FROM bottle GROUP BY state ORDER BY count DESC')).map((r) => ({ state: r.state, count: Number(r.count) }));
  const attention = await all("SELECT id,gas,capacity,state,location FROM bottle WHERE state IN ('Dañada','Retirada de servicio','Perdida') ORDER BY state,id");
  // Rotation: rentals and rented days that overlap the range, per cylinder.
  const rotation = (
    await all(
      "SELECT r.bottle_id AS bottle,b.gas,COUNT(*) AS rentals,SUM(GREATEST(0,(LEAST(r.end_date,?)::date-GREATEST(r.start_date,?)::date)+1)) AS days FROM rental r JOIN bottle b ON b.id=r.bottle_id WHERE r.start_date<=? AND r.end_date>=? AND r.state<>'Cancelado' GROUP BY r.bottle_id,b.gas ORDER BY days DESC,rentals DESC",
      to, from, to, from,
    )
  ).map((r) => ({ bottle: r.bottle, gas: r.gas, rentals: Number(r.rentals), days: Number(r.days) }));
  const guarantees = (
    await all(
      "SELECT g.id,c.name AS client,g.rental_id AS rental,g.date,g.amount_cents-COALESCE((SELECT SUM(amount_cents) FROM guarantee_transaction WHERE guarantee_id=g.id),0) AS remaining,r.state AS rental_state FROM guarantee g JOIN client c ON c.id=g.client_id JOIN rental r ON r.id=g.rental_id WHERE g.state='Retenida' ORDER BY g.date",
    )
  ).map((g) => ({ id: g.id, client: g.client, rental: g.rental, date: g.date, remaining: cents(g.remaining), rentalState: g.rental_state }));

  return {
    from,
    to,
    costs,
    summary: {
      documents: Number(totals.count),
      subtotal: cents(totals.subtotal),
      tax: cents(totals.tax),
      total: cents(totals.total),
      collected: cents(collected.total),
      annulled: Number(annulled.count),
      annulledTotal: cents(annulled.total),
      rentalIncome: cents(rentalIncome.total),
      rentalCharges: Number(rentalIncome.count),
    },
    daily: daily.map((d) => ({ date: d.date, count: Number(d.count), total: cents(d.total) })),
    products: group((l) => l.product || 'otros', (l) => (l.product ? `${l.product} · ${l.name}` : l.name)),
    clients: group((l) => l.client, (l) => l.client_name),
    aging,
    receivables: receivables.map((r) => ({ id: r.id, date: r.date, client: r.client, days: age(r.date), balance: cents(r.balance) })).sort((a, b) => b.days - a.days),
    bottlesByState,
    attention: attention.map((b) => ({ id: b.id, gas: b.gas, capacity: b.capacity, state: b.state, location: b.location })),
    rotation,
    guarantees,
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;
