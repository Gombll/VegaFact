'use client';
import { Receipt, KeyRound, Cylinder, Wrench, Wallet, ArrowUpRight, Clock, Package } from 'lucide-react';
import { balance } from '@/lib/operations';
import { inspectionAlerts, overdueText } from '@/lib/maintenance';
import { cash, Badge, Data } from './shared';
import type { HomeContext } from './use-home-context';

export function DashboardView(ctx: HomeContext) {
  const { ops, bottles, rentals, sales, D, summary, go, available, pending } = ctx;
  const inspections = inspectionAlerts(bottles, summary.today, 30);
  const lowStock = ops.products.filter((p) => p.kind !== 'Servicio' && p.stock < p.minimum);
  return (
    <>
      <section className="metrics">
        {[
          [
            'Ventas de hoy',
            cash(summary.daily),
            summary.count +
              ' documentos · mes: ' +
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
            rentals.filter((r) => r.state === 'Vencido').length +
              ' devolución fuera de plazo',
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
            <span className="count">4</span>
          </div>
          {[
            [
              `${lowStock.length} productos bajo mínimo`,
              lowStock.length ? lowStock.slice(0, 3).map((p) => p.name).join(', ') + (lowStock.length > 3 ? '…' : '') : 'Existencias por encima del mínimo',
              'Ver inventario',
              'Inventario',
              Package,
            ],
            [
              `${rentals.filter((r) => r.state === 'Vencido').length} devoluciones vencidas`,
              'Revisa las botellas pendientes de retorno',
              'Revisar alquiler',
              'Alquileres',
              Clock,
            ],
            [
              `${inspections.items.length} pruebas e inspecciones`,
              inspections.overdue.length
                ? `${overdueText(inspections.overdue.length)} · ${inspections.upcoming.length} en los próximos 30 días`
                : 'Vencen en los próximos 30 días',
              'Ver mantenimiento',
              'Mantenimiento',
              Wrench,
            ],
            [
              `${sales.filter((s) => balance(s, ops.payments) > 0).length} comprobantes por cobrar`,
              'Revisa los saldos de tus clientes',
              'Gestionar cobros',
              'Cobros',
              Wallet,
            ],
          ].map(([title, sub, link, target, Icon]) => {
            const I = Icon as typeof Clock;
            return (
              <button
                key={String(title)}
                onClick={() => go(String(target))}
              >
                <span className="alert-icon">
                  <I size={19} />
                </span>
                <div>
                  <strong>{String(title)}</strong>
                  <p>{String(sub)}</p>
                  <small>
                    {String(link)} <ArrowUpRight size={13} />
                  </small>
                </div>
              </button>
            );
          })}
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
