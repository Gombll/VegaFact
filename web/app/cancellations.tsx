'use client';
import { useId, useState } from 'react';
import type { Command, Snapshot } from './use-vega-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DocumentActions } from './document-actions';
import { limaDate } from '@/lib/dashboard';
import { CircleX, HandCoins, History } from 'lucide-react';
const money = (value: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    value,
  );
export function Cancellations({
  state,
  command,
  saving,
  reload,
  notice,
}: {
  state: Snapshot;
  command: Command;
  saving: boolean;
  reload: () => Promise<void>;
  notice: (text: string) => void;
}) {
  const [selected, setSelected] = useState('');
  const [refundSale, setRefundSale] = useState('');
  const [error, setError] = useState('');
  const prefix = useId();
  const paid = (id: string) =>
    state.ops.payments
      .filter((p) => p.sale === id)
      .reduce((n, p) => n + p.amount, 0);
  const due = (id: string) =>
    Math.round(
      (paid(id) -
        state.refunds
          .filter((r) => r.sale === id)
          .reduce((n, r) => n + r.amount, 0)) *
        100,
    ) / 100;
  const sale = state.sales.find((s) => s.id === selected);
  const refundable = state.cancellations.filter((c) => due(c.sale) > 0);
  async function submit(
    event: React.SyntheticEvent<HTMLFormElement>,
    action: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    setError('');
    try {
      await command(action, Object.fromEntries(new FormData(form)));
      form.reset();
      setSelected('');
      setRefundSale('');
      notice(
        action === 'Reembolso'
          ? 'Reembolso guardado. Puedes descargar su constancia.'
          : 'Documento anulado; el motivo y sus pagos permanecen en el historial.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  }
  return (
    <div className="cancellation-workspace">
      <div className="section-heading">
        <div>
          <h2>Anulaciones y reembolsos</h2>
          <p>
            Corrige documentos internos y controla las devoluciones de dinero.
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="rental-charge-error">
          {error}
        </p>
      )}
      <section className="panel rental-charges operation-panel operation-panel--danger" aria-labelledby={prefix + '-cancel'}>
      <header className="operation-panel-heading"><CircleX aria-hidden="true" size={22} /><div><h3 id={prefix + '-cancel'}>Anular un documento</h3><p>Corrige una venta. Esta acción retira su saldo por cobrar y conserva el registro.</p></div></header>
      {state.actions.includes('Anular venta') && (
        <form
          className="record-form rental-charge-form"
          onSubmit={(e) => {
            void submit(e, 'Anular venta');
          }}
        >
          <label>
            Documento a anular
            <select
              name="sale"
              required
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              disabled={saving}
            >
              <option value="">Selecciona un documento vigente</option>
              {state.sales
                .filter(
                  (s) => s.state !== 'Anulado' && s.electronic === 'No emitido',
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.client} · {money(s.total)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Existencias
            <select name="stock" required defaultValue="" disabled={saving}>
              <option value="" disabled>
                Indica si se recuperó el producto
              </option>
              <option value="sin-retorno">
                No reponer stock (servicio, alquiler o sin retorno)
              </option>
              <option value="recibido">
                Producto recibido: reponer existencias
              </option>
            </select>
          </label>
          <label>
            Motivo de la anulación
            <textarea
              name="reason"
              required
              maxLength={1000}
              rows={3}
              disabled={saving}
            />
          </label>
          {sale && (
            <p className="rental-charge-note">
              {sale.id} · {sale.concept}. Se elimina el saldo por cobrar de este
              documento. Pagos recibidos: {money(paid(sale.id))}; quedarán
              pendientes de reembolso. Solo se reponen productos que hayas
              recibido físicamente. El último cargo de alquiler anulado podrá
              recalcularse.
            </p>
          )}
          <p className="rental-charge-note">
            La anulación conserva el historial y no se revierte. Los PDF
            descargados anteriormente conservan su contenido; genera una nueva
            versión para mostrar la anulación.
          </p>
          <div className="form-actions">
            <Button type="submit" variant="destructive" disabled={saving || !sale}>
              {saving ? 'Guardando…' : 'Confirmar anulación'}
            </Button>
          </div>
        </form>
      )}
      {!state.actions.includes('Anular venta') && <p className="rental-charge-note">Solo Administración y Contabilidad pueden anular documentos.</p>}
      </section>
      <section className="panel rental-charges operation-panel operation-panel--pending" aria-labelledby={prefix + '-refund'}>
      <header className="operation-panel-heading"><HandCoins aria-hidden="true" size={22} /><div><h3 id={prefix + '-refund'}>Dinero pendiente de devolver</h3><p>Pagos recibidos por ventas anuladas. Registra aquí la devolución cuando la realices.</p></div><strong className="operation-panel-total">{money(refundable.reduce((sum, c) => sum + due(c.sale), 0))}</strong></header>
      {refundable.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Documento / cliente</TableHead>
              <TableHead>Pendiente de reembolso</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {refundable.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  {c.sale} · {state.sales.find((s) => s.id === c.sale)?.client}
                </TableCell>
                <TableCell>{money(due(c.sale))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="rental-charge-note">No hay reembolsos pendientes.</p>
      )}
      {state.actions.includes('Reembolso') && refundable.length > 0 && (
        <form
          className="record-form rental-charge-form"
          onSubmit={(e) => {
            void submit(e, 'Reembolso');
          }}
        >
          <label>
            Documento
            <select
              name="sale"
              required
              value={refundSale}
              onChange={(e) => setRefundSale(e.target.value)}
              disabled={saving}
            >
              <option value="">Selecciona el pago a devolver</option>
              {refundable.map((c) => (
                <option key={c.id} value={c.sale}>
                  {c.sale} · Pendiente {money(due(c.sale))}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={prefix + '-amount'}>
            Importe devuelto
            <Input
              id={prefix + '-amount'}
              name="amount"
              type="number"
              min="0.01"
              max={refundSale ? due(refundSale) : undefined}
              step="0.01"
              required
              disabled={saving}
            />
          </label>
          <label htmlFor={prefix + '-date'}>
            Fecha de devolución
            <Input
              id={prefix + '-date'}
              name="date"
              type="date"
              defaultValue={limaDate()}
              min={state.cancellations.find((c) => c.sale === refundSale)?.date}
              max={limaDate()}
              required
              disabled={saving}
            />
          </label>
          <label>
            Medio
            <select name="method" disabled={saving}>
              {['Efectivo', 'Transferencia', 'Tarjeta', 'Yape / Plin'].map(
                (m) => (
                  <option key={m}>{m}</option>
                ),
              )}
            </select>
          </label>
          <label htmlFor={prefix + '-reference'}>
            Referencia de devolución
            <Input
              id={prefix + '-reference'}
              name="reference"
              maxLength={300}
              disabled={saving}
            />
          </label>
          <p className="rental-charge-note">
            Registra solo dinero que ya hayas devuelto. Esta acción no realiza
            transferencias.
          </p>
          <div className="form-actions">
            <Button type="submit" disabled={saving || !refundSale}>
              {saving ? 'Guardando…' : 'Registrar reembolso realizado'}
            </Button>
          </div>
        </form>
      )}
      </section>
      <section className="panel rental-charges operation-panel operation-panel--history" aria-labelledby={prefix + '-history'}>
      <header className="operation-panel-heading"><History aria-hidden="true" size={22} /><div><h3 id={prefix + '-history'}>Historial de operaciones realizadas</h3><p>Consulta motivos, responsables y constancias. Estos registros ya fueron guardados.</p></div></header>
      <div className="section-heading"><h4>Documentos anulados</h4></div>
      <Table>
        <TableHeader>
          <TableRow>
            {[
              'Documento',
              'Fecha / responsable',
              'Motivo',
              'Stock',
              'PDF actualizado',
            ].map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {state.cancellations.length ? (
            state.cancellations.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.sale}</TableCell>
                <TableCell>
                  {c.date} · {c.actor}
                </TableCell>
                <TableCell>{c.reason}</TableCell>
                <TableCell>
                  {c.restoreStock ? 'Reposición registrada' : 'Sin reposición'}
                </TableCell>
                <TableCell>
                  <DocumentActions
                    kind="sale"
                    sourceId={c.sale}
                    documents={state.documents}
                    onSaved={reload}
                    onError={notice}
                  />
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={5}>No hay documentos anulados.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {state.refunds.length > 0 && (
        <>
          <div className="section-heading">
            <h3>Reembolsos realizados</h3>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                {[
                  'Documento',
                  'Fecha',
                  'Importe',
                  'Medio / referencia',
                  'Constancia',
                ].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.refunds.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.sale}</TableCell>
                  <TableCell>{r.date}</TableCell>
                  <TableCell>{money(r.amount)}</TableCell>
                  <TableCell>
                    {r.method} · {r.reference}
                  </TableCell>
                  <TableCell>
                    <DocumentActions
                      kind="refund"
                      sourceId={r.id}
                      documents={state.documents}
                      onSaved={reload}
                      onError={notice}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      </section>
    </div>
  );
}
