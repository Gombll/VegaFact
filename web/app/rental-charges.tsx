'use client';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { limaDate } from '@/lib/dashboard';
import { balance } from '@/lib/operations';
import type { Snapshot, Command } from './use-vega-state';
import type { previewRentalCharge } from '@/server/rental-charges';
import { DocumentActions } from './document-actions';
type Preview = Awaited<ReturnType<typeof previewRentalCharge>>;
const money = (cents: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    cents / 100,
  );

export function RentalCharges({
  state,
  command,
  saving,
  reload,
  notice,
  collect,
}: {
  state: Snapshot;
  command: Command;
  saving: boolean;
  reload: () => Promise<void>;
  notice: (message: string) => void;
  collect: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState('');
  const cutoffId = useId();
  const allowed = state.actions.includes('Cargo de alquiler');
  if (!allowed) return null;
  const candidates = state.rentals.filter(
    (r) =>
      r.state !== 'Cancelado' &&
      !state.rentalCharges.some(
        (c) => c.rental === r.id && c.final && c.state !== 'Anulado',
      ),
  );
  async function calculate(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(event.currentTarget))
      if (typeof v === 'string') params.set(k, v);
    setCalculating(true);
    setError('');
    setPreview(null);
    try {
      const response = await fetch('/api/rental-charges/preview?' + params, {
        cache: 'no-store',
      });
      const data = (await response.json()) as Preview & { error?: string };
      if (!response.ok)
        throw new Error(data.error || 'No se pudo calcular el cargo.');
      setPreview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión.');
    } finally {
      setCalculating(false);
    }
  }
  async function generate() {
    if (!preview) return;
    try {
      await command('Cargo de alquiler', {
        rental: preview.rental,
        cutoff: preview.cutoff,
        policy: preview.policy,
        previewRevision: preview.revision,
        total: preview.total,
      });
      setPreview(null);
      setError('');
      notice('Cargo registrado. Ya puedes cobrarlo y guardar su PDF.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el cargo.');
    }
  }
  return (
    <section className="panel rental-charges">
      <div className="section-heading">
        <div>
          <h2>Cargos de alquiler</h2>
          <p>
            Calcula los períodos pendientes y registra la deuda del cliente.
          </p>
        </div>
      </div>
      {candidates.length ? (
        <form
          className="record-form rental-charge-form"
          onSubmit={calculate}
          onChange={() => {
            setPreview(null);
            setError('');
          }}
        >
          <label>
            Alquiler
            <select
              name="rental"
              required
              defaultValue=""
              disabled={calculating || saving}
            >
              <option value="" disabled>
                Selecciona una botella y su cliente
              </option>
              {candidates.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.bottle} · {r.client} · {r.start} · {r.state}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={cutoffId}>
            Fecha de corte
            <Input
              id={cutoffId}
              name="cutoff"
              type="date"
              required
              defaultValue={limaDate()}
              max={limaDate()}
              disabled={calculating || saving}
            />
          </label>
          <label>
            Período incompleto al devolver
            <select
              name="policy"
              required
              defaultValue=""
              disabled={calculating || saving}
            >
              <option value="" disabled>
                Selecciona cómo liquidarlo
              </option>
              <option value="proporcional">
                Proporcional a los días utilizados
              </option>
              <option value="completo">Cobrar el período completo</option>
            </select>
          </label>
          <div className="form-actions">
            <Button
              type="submit"
              variant="outline"
              disabled={calculating || saving}
            >
              {calculating ? 'Calculando…' : 'Calcular cargo'}
            </Button>
          </div>
          <p className="rental-charge-note">
            Se cobra desde la entrega confirmada. Mientras la botella está
            fuera, solo se generan períodos completos vencidos; al devolverla se
            liquida el resto. El día de corte o devolución se excluye, con un
            mínimo de un día si se devuelve el mismo día. La tarifa del contrato
            es la base antes de IGV.
          </p>
        </form>
      ) : (
        <p className="rental-charge-note">
          No hay alquileres pendientes de liquidación. Registra un alquiler y
          confirma su entrega para comenzar.
        </p>
      )}
      {error && (
        <p className="rental-charge-error" role="alert">
          {error}
        </p>
      )}
      {preview && (
        <div className="rental-charge-preview" aria-live="polite">
          <h3>
            {preview.final ? 'Liquidación final' : 'Períodos vencidos'} ·{' '}
            {preview.bottle}
          </h3>
          <p>
            {preview.client} · Desde {preview.from} hasta {preview.through} (fin
            excluido).
          </p>
          <p>
            {preview.fullPeriods} períodos completos
            {preview.partialDays
              ? ` y ${preview.partialDays} días del último período (${preview.policy})`
              : ''}
            . Tarifa: {money(preview.rate)} por {preview.period}.
          </p>
          <dl>
            <div>
              <dt>Base del alquiler</dt>
              <dd>{money(preview.subtotal)}</dd>
            </div>
            <div>
              <dt>IGV ({preview.taxRate} %)</dt>
              <dd>{money(preview.tax)}</dd>
            </div>
            <div>
              <dt>Total por cobrar</dt>
              <dd>
                <strong>{money(preview.total)}</strong>
              </dd>
            </div>
          </dl>
          <Button
            disabled={saving || preview.revision !== state.revision}
            onClick={() => {
              void generate();
            }}
          >
            {saving
              ? 'Guardando…'
              : 'Generar cargo por ' + money(preview.total)}
          </Button>
          {preview.revision !== state.revision && (
            <output>
              Los datos cambiaron. Vuelve a calcular antes de generar.
            </output>
          )}
        </div>
      )}
      <div className="section-heading">
        <h3>Cargos registrados</h3>
        <Button variant="outline" onClick={collect}>
          Ir a cobros
        </Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            {[
              'Cliente / botella',
              'Período (fin excluido)',
              'Documento',
              'Total',
              'Saldo',
              'PDF',
            ].map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {state.rentalCharges.length ? (
            state.rentalCharges.map((c) => {
              const rental = state.rentals.find((r) => r.id === c.rental),
                sale = state.sales.find((s) => s.id === c.sale);
              return (
                <TableRow key={c.id}>
                  <TableCell>
                    {rental?.client} · {rental?.bottle}
                  </TableCell>
                  <TableCell>
                    {c.start} → {c.end}
                    {c.state === 'Anulado'
                      ? ' · Anulado'
                      : c.final
                        ? ' · Final'
                        : ''}
                  </TableCell>
                  <TableCell>{c.sale}</TableCell>
                  <TableCell>{money(c.total * 100)}</TableCell>
                  <TableCell>
                    {sale
                      ? money(balance(sale, state.ops.payments) * 100)
                      : '—'}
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
              );
            })
          ) : (
            <TableRow>
              <TableCell colSpan={6}>
                Todavía no se han generado cargos de alquiler.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
