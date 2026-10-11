'use client';
import { balance } from '@/lib/operations';
import { money, Rows, DownloadRows } from './shared';
import type { ViewContext } from './shared';

export function ReportsView(ctx: ViewContext) {
  const { ops, bottles, clients, rentals, sales, documents } = ctx;
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Resultados de la empresa</h2>
        <DownloadRows
          rows={sales.map((s) => ({
            ...s,
            balance: balance(s, ops.payments),
          }))}
          label="Exportar ventas y saldos"
        />
      </div>
      <Rows
        heads={['Indicador', 'Resultado']}
        rows={[
          [
            'Total facturado vigente',
            money(
              sales
                .filter((s) => s.state !== 'Anulado')
                .reduce((n, s) => n + s.total, 0),
            ),
          ],
          [
            'Cobros registrados',
            money(ops.payments.reduce((n, s) => n + s.amount, 0)),
          ],
          [
            'Saldo por cobrar',
            money(sales.reduce((n, s) => n + balance(s, ops.payments), 0)),
          ],
          [
            'Garantías retenidas',
            money(
              ops.guarantees
                .filter((g) => g.state === 'Retenida')
                .reduce((n, g) => n + (g.remaining ?? g.amount), 0),
            ),
          ],
          [
            'Alquileres activos',
            rentals.filter((r) => r.state !== 'Devuelto').length,
          ],
          [
            'Botellas disponibles',
            bottles.filter((b) => b.state === 'Disponible').length,
          ],
          ['Movimientos de inventario', ops.movements.length],
          ['Clientes registrados', clients.length],
        ]}
      />
      <div className="section-heading">
        <h2>Botellas por estado</h2>
        <DownloadRows rows={bottles} />
      </div>
      <Rows
        heads={['Estado', 'Cantidad']}
        rows={[...new Set(bottles.map((b) => b.state))].map((s) => [
          s,
          bottles.filter((b) => b.state === s).length,
        ])}
      />
      <div className="section-heading">
        <h2>Documentos guardados</h2>
      </div>
      <Rows
        heads={['Fecha', 'Archivo', 'Acciones']}
        rows={documents.map((d) => [
          new Date(d.created).toLocaleString('es-PE'),
          d.filename,
          <div key="cell-40447" className="document-actions">
            <a href={'/api/documents/' + d.id + '?download'}>Descargar PDF</a>
            <a
              href={'/api/documents/' + d.id}
              target="_blank"
              rel="noreferrer"
            >
              Abrir / imprimir
            </a>
          </div>,
        ])}
      />
    </section>
  );
}
