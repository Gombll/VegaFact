'use client';
import { UbigeoPicker } from '../ubigeo-picker';
import { useId, useState } from 'react';
import { balance } from '@/lib/operations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DocumentActions } from '../document-actions';
import { cash, Data } from './shared';
import type { HomeContext } from './use-home-context';

/** Charges (valid documents) and credits (their payments), oldest first, with running balance. */
function ledger(ctx: HomeContext, clientId: string) {
  const { sales, ops } = ctx;
  const valid = sales.filter((s) => s.clientId === clientId && s.state !== 'Anulado');
  const entries = [
    ...valid.map((s) => ({ key: s.id, date: s.date || '', kind: 'Cargo', ref: s.id, detail: s.concept, amount: s.total, order: 0 })),
    ...ops.payments
      .filter((p) => valid.some((s) => s.id === p.sale))
      .map((p) => ({ key: p.id, date: p.date, kind: 'Abono', ref: p.sale, detail: p.method + (p.reference ? ' · ' + p.reference : ''), amount: -p.amount, order: 1 })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.ref.localeCompare(b.ref));
  let running = 0;
  return entries.map((e) => ({ ...e, balance: (running = Math.round((running + e.amount) * 100) / 100) }));
}

function ClientDetail(ctx: HomeContext & { clientId: string; close: () => void }) {
  const { state, ops, clients, rentals, bottles, saving, command, reload, N, can, clientId, close } = ctx;
  const [error, setError] = useState('');
  const id = useId();
  const client = clients.find((c) => (c.id || c.doc) === clientId);
  if (!client) return null;
  const rows = ledger(ctx, clientId), owed = rows.at(-1)?.balance ?? 0;
  const active = rentals.filter((r) => r.clientId === clientId && ['Activo', 'Vencido'].includes(r.state));
  const held = bottles.filter((b) => active.some((r) => r.bottle === b.id) && b.state === 'Alquilada');
  const guarantees = ops.guarantees.filter((g) => g.clientId === clientId && g.state === 'Retenida');
  const addresses = state.clientAddresses.filter((a) => a.client === clientId);
  const credit = client.credit || 0, finance = state.actions.includes('Pago');
  async function run(action: string, data: Record<string, unknown>, form?: HTMLFormElement) {
    setError('');
    try {
      await command(action, data);
      form?.reset();
      N(action + ': operación guardada.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  }
  return (
    <section className="panel form-panel client-detail">
      <div className="section-heading">
        <div>
          <h2>{client.name}</h2>
          <p>{client.doc}{client.contact ? ' · ' + client.contact : ''}{client.email ? ' · ' + client.email : ''}</p>
        </div>
        <Button variant="outline" onClick={close}>Cerrar</Button>
      </div>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      <div className="client-facts">
        <div><small>Saldo por cobrar</small><strong>{cash(owed)}</strong></div>
        <div><small>Límite de crédito</small><strong>{credit ? cash(credit) : 'Sin límite'}</strong>{credit > 0 && <small>{Math.round((owed / credit) * 100)} % usado · disponible {cash(Math.max(0, credit - owed))}</small>}</div>
        <div><small>Alquileres activos</small><strong>{active.length}</strong><small>{held.length} botellas en su poder</small></div>
        {finance && <div><small>Garantías retenidas</small><strong>{cash(guarantees.reduce((n, g) => n + (g.remaining ?? g.amount), 0))}</strong></div>}
      </div>

      <h3>Estado de cuenta</h3>
      {finance && <DocumentActions kind="client-statement" sourceId={clientId} documents={state.documents} onSaved={reload} onError={setError} />}
      <Data
        heads={['Fecha', 'Movimiento', 'Documento', 'Detalle', 'Importe', 'Saldo']}
        rows={rows.map((r) => [r.date, r.kind, r.ref, r.detail, cash(Math.abs(r.amount)), cash(r.balance)])}
      />
      {!rows.length && <p>Sin comprobantes vigentes.</p>}

      {active.length > 0 && <>
        <h3>Alquileres activos</h3>
        <Data heads={['Botella', 'Desde', 'Hasta', 'Estado']} rows={active.map((r) => [r.bottle, r.start || '—', r.end, r.state])} />
      </>}

      <h3>Direcciones de entrega</h3>
      <p className="info-note">Dirección principal: {client.address || 'sin registrar'}. Las direcciones adicionales se sugieren al registrar alquileres y entregas.</p>
      {addresses.map((a) => (
        <div key={a.id} className="client-address">
          <span><strong>{a.label}</strong> · {a.address}{a.ubigeo ? ' · ubigeo ' + a.ubigeo : ' · sin distrito'}{a.contact ? ' · ' + a.contact : ''}{a.phone ? ' · ' + a.phone : ''}</span>
          {can('Quitar dirección') && <Button variant="outline" size="sm" disabled={saving} onClick={() => { void run('Quitar dirección', { target: a.id }); }}>Quitar</Button>}
        </div>
      ))}
      {can('Dirección de cliente') && (
        <form className="record-form" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; void run('Dirección de cliente', { ...Object.fromEntries(new FormData(form)), client: clientId }, form); }}>
          <label htmlFor={id + '-label'}>Nombre de la dirección<Input id={id + '-label'} name="label" maxLength={80} placeholder="Ej. Planta Ate" required disabled={saving} /></label>
          <label htmlFor={id + '-address'}>Dirección<Input id={id + '-address'} name="address" maxLength={500} required disabled={saving} /></label>
          {/* Remounts after each new address so the district starts empty. */}
          <UbigeoPicker key={addresses.length} disabled={saving} />
          <label htmlFor={id + '-contact'}>Contacto en el lugar<Input id={id + '-contact'} name="contact" maxLength={150} disabled={saving} /></label>
          <label htmlFor={id + '-phone'}>Teléfono<Input id={id + '-phone'} name="phone" type="tel" maxLength={30} disabled={saving} /></label>
          <div className="form-actions"><Button type="submit" disabled={saving}>Agregar dirección</Button></div>
        </form>
      )}
    </section>
  );
}

export function ClientsView(ctx: HomeContext) {
  const { ops, clients, sales, Q, Form, setTarget, setClientRuc, setRucLookup, can, go, find } = ctx;
  const [open, setOpen] = useState('');
  return (
    <>
      <section className="panel">
        <Data
          heads={[
            'Cliente',
            'RUC / DNI',
            'Contacto',
            'Saldo por cobrar',
            'Acciones',
          ]}
          rows={clients
            .filter((c) => find(Object.values(c)))
            .map((c) => [
              <strong key="cell-33193">{c.name}</strong>,
              c.doc,
              c.contact,
              cash(
                sales
                  .filter((s) => s.clientId === (c.id || c.doc))
                  .reduce((n, s) => n + balance(s, ops.payments), 0),
              ),
              <div key="cell-33554" className="row-actions">
                <Button size="sm" variant="outline" onClick={() => setOpen(c.id || c.doc)}>
                  Estado de cuenta
                </Button>
                {can('Cliente') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setTarget(c.id || c.doc);
                      setClientRuc(c.doc);
                      setRucLookup('');
                      Form('Cliente');
                    }}
                  >
                    Editar
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    go('Cobros');
                    Q(c.name);
                  }}
                >
                  Ver por cobrar
                </Button>
              </div>,
            ])}
        />
      </section>
      {open && <ClientDetail {...ctx} clientId={open} close={() => setOpen('')} />}
    </>
  );
}
