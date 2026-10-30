'use client';
import { Wrench, Wallet, ArrowUpRight, Clock, Package, FileBadge } from 'lucide-react';
import { isRejectedStatus } from '@/lib/sunat-status';
import { balance } from '@/lib/operations';
import { inspectionAlerts, overdueText } from '@/lib/maintenance';
import { cash, Badge, Data, GasRider, gasKey, gasSymbol } from './shared';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
import type { HomeContext } from './use-home-context';

export function DashboardView(ctx: HomeContext) {
  const { state, ops, bottles, rentals, sales, D, summary, go, available, pending } = ctx;
  const inspections = inspectionAlerts(bottles, summary.today, 30);
  const lowStock = ops.products.filter((p) => p.kind !== 'Servicio' && p.stock < p.minimum);
  const overdueRentals = rentals.filter((r) => r.state === 'Vencido').length;
  const unpaid = sales.filter((s) => balance(s, ops.payments) > 0).length;
  const fiscal = state.fiscalDocuments;
  const rejected = fiscal.filter((d) => isRejectedStatus(d.status)).length;
  const unsent = fiscal.filter((d) => d.status === 'CREATED').length;
  // Only what needs action; each kind keeps its own color.
  const attention = [
    { count: lowStock.length, title: plural(lowStock.length, 'producto bajo mínimo', 'productos bajo mínimo'), sub: lowStock.slice(0, 3).map((p) => p.name).join(', ') + (lowStock.length > 3 ? '…' : ''), link: 'Ver inventario', target: 'Inventario', Icon: Package, tone: 'warning' },
    { count: overdueRentals, title: plural(overdueRentals, 'devolución vencida', 'devoluciones vencidas'), sub: 'Revisa las botellas pendientes de retorno', link: 'Revisar alquileres', target: 'Alquileres', Icon: Clock, tone: 'purple' },
    { count: inspections.items.length, title: plural(inspections.items.length, 'prueba o inspección', 'pruebas e inspecciones'), sub: inspections.overdue.length ? `${overdueText(inspections.overdue.length)} · ${inspections.upcoming.length} en los próximos 30 días` : 'Vencen en los próximos 30 días', link: 'Ver mantenimiento', target: 'Mantenimiento', Icon: Wrench, tone: 'info' },
    { count: unpaid, title: plural(unpaid, 'venta por cobrar', 'ventas por cobrar'), sub: 'Revisa los saldos de tus clientes', link: 'Gestionar cobros', target: 'Cobros', Icon: Wallet, tone: 'success' },
    { count: rejected + unsent, title: plural(rejected + unsent, 'comprobante electrónico por atender', 'comprobantes electrónicos por atender'), sub: [rejected && plural(rejected, 'rechazado', 'rechazados'), unsent && plural(unsent, 'sin enviar', 'sin enviar')].filter(Boolean).join(' · '), link: 'Ver comprobantes', target: 'Comprobantes', Icon: FileBadge, tone: 'danger' },
  ].filter((a) => a.count > 0);
  const activeRentals = rentals.filter((r) => !['Devuelto', 'Cancelado'].includes(r.state)).length;
  // Bottles counted by state, in the order a warehouse reads its tray.
  const byState = Object.entries(bottles.reduce<Record<string, number>>((acc, b) => ({ ...acc, [b.state]: (acc[b.state] ?? 0) + 1 }), {}))
    .sort((x, y) => y[1] - x[1]);
  const gases = ops.products.filter((p) => p.kind === 'Gas');
  return (
    <div className="ledger-desk">
      <section className="panel ledger" aria-labelledby="ledger-title">
        <div className="section-heading">
          <h2 id="ledger-title">Libro del día</h2>
          <span className="period">{summary.today}</span>
        </div>
        <dl className="ledger-lines ledger-lines--figures">
          <div><dt>Ventas de hoy<small>{plural(summary.count, 'documento', 'documentos')}</small></dt><dd>{cash(summary.daily)}</dd></div>
          <div><dt>Ventas del mes</dt><dd>{cash(summary.monthly)}</dd></div>
          <div><dt>Por cobrar<small>Saldos pendientes de clientes</small></dt><dd>{cash(pending)}</dd></div>
          <div><dt>Botellas disponibles<small>Listas para una nueva entrega</small></dt><dd>{available.length}<span className="ledger-of"> de {bottles.length}</span></dd></div>
          <div><dt>Alquileres activos<small>{overdueRentals ? plural(overdueRentals, 'devolución fuera de plazo', 'devoluciones fuera de plazo') : 'Todas dentro de plazo'}</small></dt><dd>{activeRentals}</dd></div>
        </dl>
      </section>
      <section className="panel attention" aria-labelledby="attention-title">
        <div className="section-heading">
          <h2 id="attention-title">Necesita tu atención</h2>
          {attention.length > 0 && <span className="count">{attention.length}</span>}
        </div>
        {attention.map(({ title, sub, link, target, Icon, tone }) => (
          <button key={target} data-tone={tone} onClick={() => go(target)}>
            <span className="alert-icon">
              <Icon size={18} aria-hidden="true" />
            </span>
            <div>
              <strong>{title}</strong>
              {sub && <p>{sub}</p>}
            </div>
            <small>
              {link} <ArrowUpRight size={14} aria-hidden="true" />
            </small>
          </button>
        ))}
        {!attention.length && (
          <div className="attention-clear">
            <span className="stamp green">Al día</span>
            <p>No hay stock bajo, devoluciones vencidas, inspecciones, cobros ni comprobantes pendientes.</p>
          </div>
        )}
      </section>
      <section className="panel week" aria-labelledby="week-title">
        <div className="section-heading">
          <div>
            <h2 id="week-title">Ventas de la semana</h2>
            <p>Importe registrado en los últimos 7 días</p>
          </div>
          <strong className="week__total">{cash(summary.weekly)}</strong>
        </div>
        {/* The bars are one composite chart, read as a whole. */}
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
        <div role="img" className="bar-chart" aria-label={'Ventas de los últimos siete días: ' + summary.days.map((d) => `${d.label} ${cash(d.total)}`).join(', ')}>
          {summary.days.map(({ total: n, label, date }, i) => (
            <div className="bar-column" key={date} title={date + ': ' + cash(n)}>
              <div className={'bar' + (i === 6 ? ' today' : '')} style={{ height: Math.max(n ? 2 : 0, Math.min(100, (n / summary.maximum) * 100)) + '%' }} />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="panel tray-count" aria-labelledby="tray-title">
        <div className="section-heading">
          <h2 id="tray-title">Botellas por estado</h2>
          <button className="text-button" onClick={() => go('Botellas')}>
            Ver botellas <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
        {byState.length ? (
          <dl className="ledger-lines">
            {byState.map(([st, n]) => (
              <div key={st}><dt><Badge s={st} /></dt><dd>{n}</dd></div>
            ))}
          </dl>
        ) : <p className="info-note">Aún no hay botellas registradas. Regístralas desde Botellas para ver aquí dónde está cada una.</p>}
        {bottles.length > 0 && (
          <div className="recent-cards">
            <h3>Últimas fichas</h3>
            <Data
              heads={['Botella', 'Gas / ubicación', 'Estado']}
              rows={bottles.slice(0, 4).map((b) => [
                <button key="id" className="code-link" onClick={() => D(b)}>{b.id}</button>,
                <div key="gas" className="gas-cell"><GasRider symbol={b.symbol} gas={b.gas} /><div>{b.gas}<small>{b.location}</small></div></div>,
                <Badge key="state" s={b.state} />,
              ])}
            />
          </div>
        )}
      </section>
      <section className="panel gas-panel" aria-labelledby="gas-title">
        <div className="section-heading">
          <h2 id="gas-title">Stock de gases</h2>
          <button className="text-button" onClick={() => go('Inventario')}>
            Ver inventario <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
        {gases.length ? gases.slice(0, 6).map((p) => (
          <div className="gas-row" key={p.id ?? p.name} data-low={p.stock < p.minimum || undefined}>
            <GasRider symbol={gasSymbol(p.name)} gas={p.name} />
            <div>
              <div>
                <strong>{p.name}</strong>
                <span>{p.stock} {p.unit}</span>
              </div>
              <div className="stock-track" data-gas={gasKey(p.name)}>
                <i style={{ width: Math.min(100, (p.stock / Math.max(1, p.minimum * 3)) * 100) + '%' }} />
                <b style={{ left: Math.min(100, 100 / 3) + '%' }} title={`Mínimo: ${p.minimum} ${p.unit}`} />
              </div>
            </div>
          </div>
        )) : <p className="info-note">No hay productos de tipo gas en el inventario.</p>}
        {gases.length > 0 && <p className="stock-note">La marca vertical es el stock mínimo de cada gas.</p>}
      </section>
    </div>
  );
}
