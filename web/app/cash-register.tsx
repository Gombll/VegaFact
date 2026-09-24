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
import { safeCsv } from '@/lib/operations';
import type { Command, Snapshot } from './use-vega-state';
import { DocumentActions } from './document-actions';
const money = (value: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    value,
  );
export function CashRegister({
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
  notice: (message: string) => void;
}) {
  const [error, setError] = useState('');
  const [counted, setCounted] = useState('');
  const [selected, setSelected] = useState('');
  const prefix = useId();
  const open = state.cashSessions.find((s) => !s.closed);
  const viewing =
    state.cashSessions.find((s) => s.id === selected) ||
    open ||
    state.cashSessions[0];
  const entries = state.cashEntries.filter((e) => e.session === viewing?.id);
  const can = (action: string) => state.actions.includes(action);
  const difference =
    counted && open
      ? Math.round((Number(counted) - open.balance) * 100) / 100
      : 0;
  async function submit(
    event: React.SyntheticEvent<HTMLFormElement>,
    action: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setError('');
    try {
      await command(action, data);
      form.reset();
      setCounted('');
      setSelected('');
      notice(action + ': operación guardada.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  }
  function exportEntries() {
    const url = URL.createObjectURL(
      new Blob([safeCsv(entries)], { type: 'text/csv;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'caja-' + (viewing?.date || limaDate()) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <section className="panel simple-panel">
        <h2>{open ? 'Caja abierta · ' + open.date : 'Caja cerrada'}</h2>
        <p>
          Una caja de efectivo para la empresa. Cobros, ventas al contado,
          reembolsos, pagos a proveedores y nuevas garantías en efectivo se registran
          automáticamente. Transferencias, tarjetas y Yape/Plin se consultan en
          Cobros.
        </p>
        {error && (
          <p className="rental-charge-error" role="alert">
            {error}
          </p>
        )}
        {open ? (
          <>
            <p>
              Fondo inicial: <strong>{money(open.opening)}</strong> · Efectivo
              esperado: <strong>{money(open.balance)}</strong> · Abierta por{' '}
              {open.actor}.
            </p>
            {open.date !== limaDate() && (
              <p role="alert">
                Esta caja corresponde a un día anterior. Ciérrala antes de
                registrar nuevos movimientos en efectivo.
              </p>
            )}
          </>
        ) : can('Abrir caja') ? (
          <form
            className="record-form"
            onSubmit={(e) => {
              void submit(e, 'Abrir caja');
            }}
          >
            <label htmlFor={prefix + '-opening'}>
              Efectivo inicial contado (S/)
              <Input
                id={prefix + '-opening'}
                name="opening"
                type="number"
                min="0"
                step="0.01"
                required
                disabled={saving}
              />
            </label>
            <div className="form-actions">
              <Button disabled={saving} type="submit">
                {saving ? 'Guardando…' : 'Abrir caja de hoy'}
              </Button>
            </div>
            <p className="info-note">
              Cuenta el efectivo disponible. Los movimientos anteriores a la
              apertura no se importan; el fondo inicial debe incluir el dinero
              que ya está en caja.
            </p>
          </form>
        ) : (
          <p>
            Solicita la apertura al administrador o contador para registrar
            efectivo.
          </p>
        )}
      </section>
      {open && can('Movimiento de caja') && open.date === limaDate() && (
        <section className="panel simple-panel rental-charges">
          <h2>Ingreso o retiro de efectivo</h2>
          <p>
            Para fondos adicionales, depósitos al banco o gastos. No repitas
            cobros o devoluciones: se registran automáticamente.
          </p>
          <form
            className="record-form"
            onSubmit={(e) => {
              void submit(e, 'Movimiento de caja');
            }}
          >
            <input type="hidden" name="session" value={open.id} />
            <label>
              Tipo
              <select name="kind" disabled={saving}>
                <option>Ingreso manual</option>
                <option>Retiro manual</option>
              </select>
            </label>
            <label htmlFor={prefix + '-amount'}>
              Importe (S/)
              <Input
                id={prefix + '-amount'}
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                disabled={saving}
              />
            </label>
            <label htmlFor={prefix + '-note'}>
              Motivo / referencia
              <Input
                id={prefix + '-note'}
                name="note"
                maxLength={1000}
                required
                disabled={saving}
              />
            </label>
            <div className="form-actions">
              <Button type="submit" disabled={saving}>
                {saving ? 'Guardando…' : 'Registrar movimiento'}
              </Button>
            </div>
          </form>
        </section>
      )}
      {open && can('Cerrar caja') && (
        <section className="panel simple-panel rental-charges">
          <h2>Arqueo y cierre</h2>
          <p>
            Cuenta billetes y monedas. El cierre conserva los movimientos y no
            se puede editar ni reabrir.
          </p>
          <form
            className="record-form"
            onSubmit={(e) => {
              void submit(e, 'Cerrar caja');
            }}
          >
            <input type="hidden" name="session" value={open.id} />
            <label htmlFor={prefix + '-counted'}>
              Efectivo contado (S/)
              <Input
                id={prefix + '-counted'}
                name="counted"
                type="number"
                min="0"
                step="0.01"
                required
                value={counted}
                onChange={(e) => setCounted(e.target.value)}
                disabled={saving}
              />
            </label>
            <label htmlFor={prefix + '-closing-note'}>
              Observación{' '}
              {difference !== 0 ? '(obligatoria por diferencia)' : '(opcional)'}
              <Input
                id={prefix + '-closing-note'}
                name="note"
                maxLength={1000}
                required={difference !== 0}
                disabled={saving}
              />
            </label>
            <output className="info-note">
              {counted
                ? `Diferencia: ${money(difference)} · ${difference === 0 ? 'Caja cuadrada' : difference > 0 ? 'Sobrante' : 'Faltante'}`
                : 'Ingresa el total contado para comparar.'}
            </output>
            <div className="form-actions">
              <Button type="submit" disabled={saving || counted === ''}>
                {saving ? 'Guardando…' : 'Confirmar cierre de caja'}
              </Button>
            </div>
          </form>
        </section>
      )}
      <section className="panel simple-panel rental-charges">
        <div className="section-heading">
          <h2>Movimientos por caja</h2>
          <Button
            variant="outline"
            disabled={!entries.length}
            onClick={exportEntries}
          >
            Exportar CSV
          </Button>
        </div>
        <label>
          Caja a consultar
          <select
            value={viewing?.id || ''}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="" disabled>
              Sin cajas registradas
            </option>
            {state.cashSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.date} ·{' '}
                {new Date(s.opened).toLocaleTimeString('es-PE', {
                  timeZone: 'America/Lima',
                })}{' '}
                · {s.closed ? 'Cerrada' : 'Abierta'}
              </option>
            ))}
          </select>
        </label>
        <Table>
          <TableHeader>
            <TableRow>
              {['Hora', 'Operación', 'Referencia', 'Entrada', 'Salida'].map(
                (h) => (
                  <TableHead key={h}>{h}</TableHead>
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.length ? (
              entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>
                    {new Date(e.created).toLocaleString('es-PE', {
                      timeZone: 'America/Lima',
                    })}
                  </TableCell>
                  <TableCell>{e.kind}</TableCell>
                  <TableCell>{e.note}</TableCell>
                  <TableCell>{e.amount > 0 ? money(e.amount) : '—'}</TableCell>
                  <TableCell>{e.amount < 0 ? money(-e.amount) : '—'}</TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5}>
                  No hay movimientos en esta caja.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
      <section className="panel simple-panel rental-charges">
        <h2>Cierres registrados</h2>
        <Table>
          <TableHeader>
            <TableRow>
              {[
                'Fecha',
                'Esperado',
                'Contado',
                'Diferencia',
                'Observación',
                'Acta',
              ].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.cashSessions
              .filter((s) => s.closed)
              .map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{s.date}</TableCell>
                  <TableCell>{money(s.expected || 0)}</TableCell>
                  <TableCell>{money(s.counted || 0)}</TableCell>
                  <TableCell>
                    {money((s.counted || 0) - (s.expected || 0))}
                  </TableCell>
                  <TableCell>{s.note || 'Sin observaciones'}</TableCell>
                  <TableCell>
                    <DocumentActions
                      kind="cash"
                      sourceId={s.id}
                      documents={state.documents}
                      onSaved={reload}
                      onError={notice}
                    />
                  </TableCell>
                </TableRow>
              ))}
            {!state.cashSessions.some((s) => s.closed) && (
              <TableRow>
                <TableCell colSpan={6}>
                  El primer cierre aparecerá aquí.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </>
  );
}
