'use client';
import { Receipt, KeyRound, Cylinder, Wrench, Wallet, ArrowUpRight, Clock, Package, FileBadge, CheckCircle2 } from 'lucide-react';
import { isRejectedStatus } from '@/lib/sunat-status';
import { balance } from '@/lib/operations';
import { inspectionAlerts, overdueText } from '@/lib/maintenance';
import { cash, Badge, Data } from './shared';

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
  return (
    <>
      <section className="metrics">
        {[
          [
            'Ventas de hoy',
            cash(summary.daily),
            plural(summary.count, 'documento', 'documentos') +
              ' · mes: ' +
              cash(summary.monthly),
            Receipt,
          ],
          [
            'Cuentas por cobrar',
            cash(pending),
            'Saldos pendientes de clientes',
            Wallet,
          ],
          [
            'Botellas disponibles',
            available.length + ' / ' + bottles.length,
            'Listas para una nueva entrega',
            Cylinder,
          ],
          [
            'Alquileres activos',
            String(
              rentals.filter(
                (r) => !['Devuelto', 'Cancelado'].includes(r.state),
              ).length,
            ),
            overdueRentals ? plural(overdueRentals, 'devolución fuera de plazo', 'devoluciones fuera de plazo') : 'Todas dentro de plazo',
            KeyRound,
          ],
        ].map(([title, val, note, Icon]) => {
          const I = Icon as typeof Receipt;
          return (
            <div className="metric" key={String(title)}>
              <div>
                <span>{String(title)}</span>
                <I size={18} />
              </div>
              <strong>{String(val)}</strong>
              <small>{String(note)}</small>
            </div>
          );
        })}
      </section>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Ventas de la semana</h2>
              <p>Importe de ventas registradas · últimos 7 días</p>
            </div>
            <span className="period">Últimos 7 días</span>
          </div>
          <div className="chart-legend">
            <span>
              <i /> Ventas
            </span>
            <strong>{cash(summary.weekly)}</strong>
          </div>
          {/* The grouped bars are a composite chart, not a raster image. */}
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
          <div role="img"
            className="bar-chart"
            aria-label="Ventas registradas en los últimos siete días."
          >
            <div className="axis">
              <span>Máx.</span>
              <span />
              <span />
              <span>0</span>
            </div>
            <div className="bars">
              {summary.days.map(({ total: n, label, date }, i) => (
                <div
                  className="bar-column"
                  key={date}
                  title={date + ': ' + cash(n)}
                >
                  <div
                    className={'bar ' + (i === 6 ? 'today' : '')}
                    style={{
                      height:
                        Math.min(100, (n / summary.maximum) * 100) +
                        '%',
                    }}
                  />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="panel attention">
          <div className="section-heading">
            <h2>Necesita tu atención</h2>
            {attention.length > 0 && <span className="count">{attention.length}</span>}
          </div>
          {attention.map(({ title, sub, link, target, Icon, tone }) => (
            <button key={target} data-tone={tone} onClick={() => go(target)}>
              <span className="alert-icon">
                <Icon size={19} />
              </span>
              <div>
                <strong>{title}</strong>
                <p>{sub}</p>
                <small>
                  {link} <ArrowUpRight size={13} />
                </small>
              </div>
            </button>
          ))}
          {!attention.length && (
            <div className="attention-clear">
              <span className="alert-icon"><CheckCircle2 size={19} /></span>
              <div><strong>Todo en orden</strong><p>No hay stock bajo, devoluciones vencidas, inspecciones ni cobros pendientes.</p></div>
            </div>
          )}
        </section>
      </div>
      <div className="dashboard-grid lower">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Estado de las botellas</h2>
              <p>Ubicación y disponibilidad actual</p>
            </div>
            <button
              className="text-button"
              onClick={() => go('Botellas')}
            >
              Ver botellas <ArrowUpRight size={15} />
            </button>
          </div>
          <Data
            heads={['Botella', 'Gas / ubicación', 'Estado']}
            rows={bottles.slice(0, 4).map((b) => [
              <button
                key="cell-27540"
                className="code-link"
                onClick={() => D(b)}
              >
                {b.id}
              </button>,
              <div key="cell-27678">
                <strong>{b.gas}</strong>
                <small>{b.location}</small>
              </div>,
              <Badge key="cell-27837" s={b.state} />,
            ])}
          />
        </section>
        <section className="panel gas-panel">
          <div className="section-heading">
            <h2>Stock de gases</h2>
            <button
              className="text-button"
              aria-label="Ver inventario"
              onClick={() => go('Inventario')}
            >
              <ArrowUpRight size={17} />
            </button>
          </div>
          {ops.products
            .filter((p) => p.kind === 'Gas')
            .slice(0, 4)
            .map((p) => [
              p.name.slice(0, 2),
              p.name,
              `${p.stock} ${p.unit}`,
              Math.min(
                100,
                (p.stock / Math.max(1, p.minimum * 3)) * 100,
              ),
            ])
            .map(([f, g, q, n]) => (
              <div className="gas-row" key={g}>
                <span className="gas-symbol">{f}</span>
                <div>
                  <div>
                    <strong>{g}</strong>
                    <span>{q}</span>
                  </div>
                  <div className="stock-track">
                    <i style={{ width: n + '%' }} />
                  </div>
                </div>
              </div>
            ))}
          <p className="stock-note">
            Gas disponible · Inventario registrado
          </p>
        </section>
      </div>
    </>
  );
}
