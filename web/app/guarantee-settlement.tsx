'use client';
import { useId, useState } from 'react';
import type { Snapshot, Command } from './use-vega-state';
import { DocumentActions } from './document-actions';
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
const money = (n: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    n,
  );
export function GuaranteeSettlement({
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
  const [error, setError] = useState('');
  const reasonId = useId();
  const pending = state.ops.deliveries.filter(
    (d) =>
      d.state === 'Devuelto' &&
      d.penalty > 0 &&
      !state.penaltyCharges.some(
        (p) => p.delivery === d.id && p.state !== 'Anulado',
      ),
  );
  const delivery = pending.find((d) => d.id === selected);
  async function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!delivery) return;
    const form = e.currentTarget;
    setError('');
    try {
      await command('Generar penalidad', {
        delivery: delivery.id,
        amount: delivery.penalty,
        reason: new FormData(form).get('reason'),
      });
      setSelected('');
      form.reset();
      notice(
        'Penalidad registrada como deuda. Puedes cobrarla o aplicar una garantía desde Cobros.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el cargo.');
    }
  }
  return (
    <>
      <section className="panel simple-panel rental-charges">
        <h2>Penalidades por cobrar</h2>
        <p>
          Genera el cargo a partir del importe registrado al recibir la botella.
          La garantía se aplica por separado, con confirmación.
        </p>
        {error && (
          <p className="rental-charge-error" role="alert">
            {error}
          </p>
        )}
        {pending.length && state.actions.includes('Generar penalidad') ? (
          <form
            className="record-form"
            onSubmit={(e) => {
              void submit(e);
            }}
          >
            <label>
              Devolución con penalidad
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
                disabled={saving}
                required
              >
                <option value="">Selecciona una devolución</option>
                {pending.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.bottle} · {d.client} · {d.date} · {money(d.penalty)}
                  </option>
                ))}
              </select>
            </label>
            <label htmlFor={reasonId}>
              Motivo del cargo
              <Input
                id={reasonId}
                name="reason"
                maxLength={1000}
                required
                disabled={saving}
              />
            </label>
            <p className="info-note">
              Total a registrar: {money(delivery?.penalty || 0)}. Se conserva el
              importe indicado en la devolución, sin impuesto adicional. Es un
              cargo interno; no se emite ni clasifica un comprobante tributario.
            </p>
            <div className="form-actions">
              <Button disabled={saving || !delivery} type="submit">
                {saving ? 'Guardando…' : 'Confirmar cargo de penalidad'}
              </Button>
            </div>
          </form>
        ) : (
          <p>
            {pending.length
              ? 'El administrador o contador puede generar los cargos pendientes.'
              : 'No hay penalidades pendientes de generar.'}
          </p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              {['Documento', 'Motivo', 'Total', 'Estado', 'PDF'].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.penaltyCharges.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.sale}</TableCell>
                <TableCell>{p.reason}</TableCell>
                <TableCell>{money(p.total)}</TableCell>
                <TableCell>{p.state}</TableCell>
                <TableCell>
                  <DocumentActions
                    kind="sale"
                    sourceId={p.sale}
                    documents={state.documents}
                    onSaved={reload}
                    onError={notice}
                  />
                </TableCell>
              </TableRow>
            ))}
            {!state.penaltyCharges.length && (
              <TableRow>
                <TableCell colSpan={5}>
                  Todavía no se han generado cargos de penalidad.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
      <section className="panel simple-panel rental-charges">
        <h2>Historial de liquidación de garantías</h2>
        <p>
          Cada aplicación o devolución conserva su importe, responsable y
          constancia.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              {[
                'Fecha / cliente',
                'Operación',
                'Importe',
                'Destino / medio',
                'Referencia / responsable',
                'Constancia',
              ].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.guaranteeTransactions.map((t) => (
              <TableRow key={t.id}>
                <TableCell>
                  {t.date} ·{' '}
                  {
                    state.ops.guarantees.find((g) => g.id === t.guarantee)
                      ?.client
                  }
                </TableCell>
                <TableCell>{t.kind}</TableCell>
                <TableCell>{money(t.amount)}</TableCell>
                <TableCell>{t.sale || t.method}</TableCell>
                <TableCell>
                  {t.note} · {t.actor}
                </TableCell>
                <TableCell>
                  <DocumentActions
                    kind="guarantee"
                    sourceId={t.id}
                    documents={state.documents}
                    onSaved={reload}
                    onError={notice}
                  />
                </TableCell>
              </TableRow>
            ))}
            {!state.guaranteeTransactions.length && (
              <TableRow>
                <TableCell colSpan={6}>
                  Sin aplicaciones ni devoluciones parciales registradas. Las
                  devoluciones antiguas conservan su estado en el listado de
                  garantías.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </>
  );
}
