'use client';
import { useEffect, useId, useState } from 'react';
import { FileText, Plus, Trash2, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { guideModalities, guideReasons, guideUnits, issuableReasons } from '@/lib/guides';
import { isAcceptedStatus, isFinalStatus, statusText, statusTone } from '@/lib/sunat-status';
import { UbigeoPicker } from './ubigeo-picker';
import type { Delivery, Sale } from '@/lib/operations';
import type { Snapshot, Command } from './use-vega-state';

type Line = { code: string; description: string; quantity: number | string; unit: string };
type Draft = {
  source: string; sourceId: string; reason: string; reasonNote: string; startDate: string; modality: string; originWarehouse: string;
  recipientDoc: string; recipientName: string; destinationAddress: string; destinationUbigeo: string; carrier: string; vehicle: string; driver: string;
  grossWeight: string; packages: number | string; sale: string; note: string; lines: Line[];
};
const sourceNames: Record<string, string> = { delivery: 'Entrega programada', sale: 'Venta', transfer: 'Transferencia entre almacenes', manual: 'En blanco' };
type Guide = Snapshot['transportGuides'][number];

async function call(body: Record<string, unknown>) {
  const response = await fetch('/api/fiscal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = (await response.json()) as Record<string, unknown> & { error?: string };
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
  return result;
}
/** One line for the state column: draft, cancelled, or the electronic state SUNAT reports. */
const guideState = (g: Guide) => g.status === 'Emitida' && g.sunatStatus
  ? { tone: statusTone(g.sunatStatus), text: statusText(g.sunatStatus, 'production') }
  : { tone: g.status === 'Anulada' ? 'red' : 'blue', text: g.status };

/** Draft dispatch guides: prepared from a delivery, sale or transfer, printed for control; not yet sent to SUNAT. */
export function TransportGuides({ state, command, saving, reload, notice, deliveries, sales }: {
  state: Snapshot; command: Command; saving: boolean; reload: () => Promise<void>; notice: (s: string) => void; deliveries: Delivery[]; sales: Sale[];
}) {
  const [draft, setDraft] = useState<Draft | null>(null), [source, setSource] = useState('delivery'), [sourceId, setSourceId] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(''), [sending, setSending] = useState<Guide | null>(null), [working, setWorking] = useState('');
  // Issuing and following guides is for the roles that handle electronic documents, once ApiFact is connected.
  const fiscal = state.apiFactReady && ['Administrador', 'Contador'].includes(state.user.role);
  const run = async (key: string, body: Record<string, unknown>, done: (r: Record<string, unknown>) => string) => {
    setWorking(key); setError('');
    try { const result = await call(body); notice(done(result)); await reload(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'Error de conexión.'); await reload(); return false; }
    finally { setWorking(''); }
  };
  // Tickets SUNAT has not answered are checked again every minute while this screen is open. Nothing is resent.
  const unsettledKey = state.transportGuides
    .filter((g) => g.status === 'Emitida' && g.sunatStatus && !['CREATED', 'SENDING'].includes(g.sunatStatus) && !isFinalStatus(g.sunatStatus))
    .map((g) => g.id).join(',');
  useEffect(() => {
    if (!fiscal || !unsettledKey) return;
    const timer = setInterval(() => { void Promise.allSettled(unsettledKey.split(',').map((guide) => call({ action: 'guide-refresh', guide }))).then(() => reload()); }, 60000);
    return () => clearInterval(timer);
  }, [unsettledKey, fiscal, reload]);
  const can = (action: string) => state.actions.includes(action);
  const warehouseName = (id: string) => state.warehouses.find((w) => w.id === id)?.name ?? id;
  const options =
    source === 'delivery' ? deliveries.filter((d) => d.state === 'Programada').map((d) => [d.id, `${d.date} · ${d.client} · ${d.bottle}`])
    : source === 'sale' ? sales.filter((s) => s.state !== 'Anulado').map((s) => [s.id, `${s.id} · ${s.client}`])
    : source === 'transfer' ? state.transfers.map((t) => [t.id, `${t.date} · ${warehouseName(t.origin)} → ${warehouseName(t.destination)} · ${t.quantity}`])
    : [];

  const prepare = async () => {
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/guides/suggest?source=${source}&id=${encodeURIComponent(sourceId)}`, { cache: 'no-store' });
      const result = (await response.json()) as Draft & { error?: string };
      if (!response.ok) throw new Error(result.error || 'No se pudo preparar la guía.');
      setDraft({ ...result, grossWeight: String(result.grossWeight ?? ''), lines: result.lines.length ? result.lines : [{ code: '', description: '', quantity: 1, unit: 'NIU' }] });
    } catch (e) { setError(e instanceof Error ? e.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  };

  if (draft) return <GuideForm state={state} command={command} saving={saving} draft={draft} close={(saved) => { setDraft(null); setSourceId(''); if (saved) notice('Guía guardada como borrador.'); }} />;

  return (
    <>
      <section className="panel operation-panel"><header className="operation-panel-heading"><Truck aria-hidden="true" /><div><h2>Guías de remisión</h2><p>Prepara la guía de cada traslado desde la entrega, la venta o la transferencia. Revisa el borrador con su PDF; al emitirlo recibe el número de la serie T y luego se envía a SUNAT. Los bienes viajan con la guía aceptada.</p></div></header>
        {error && <p role="alert" className="rental-charge-error">{error}</p>}
        {can('Guía de remisión') && (
          <div className="guide-start">
            <label>Preparar desde
              <select value={source} onChange={(e) => { setSource(e.target.value); setSourceId(''); }} disabled={busy}>
                {Object.entries(sourceNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {source !== 'manual' && (
              <label>{sourceNames[source]}
                <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} disabled={busy}>
                  <option value="">{options.length ? 'Selecciona' : 'No hay registros para elegir'}</option>
                  {options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
            )}
            <Button disabled={busy || (source !== 'manual' && !sourceId)} onClick={() => { void prepare(); }}><Plus size={16} aria-hidden="true" />{busy ? 'Preparando…' : 'Preparar guía'}</Button>
          </div>
        )}
        <Table><TableHeader><TableRow><TableHead>Guía</TableHead><TableHead>Destinatario</TableHead><TableHead>Motivo</TableHead><TableHead>Transporte y carga</TableHead><TableHead>Estado</TableHead><TableHead>Acciones</TableHead></TableRow></TableHeader><TableBody>
          {state.transportGuides.map((g) => <TableRow key={g.id}>
            <TableCell className="guide-number">{g.series ? <><strong>{g.series}-{g.number}</strong><small>Inicio {g.start}</small></> : <>{g.date}<small>Inicio {g.start}</small></>}</TableCell>
            <TableCell>{g.recipient}<small>{g.recipientDoc} · {g.destination}</small></TableCell>
            <TableCell>{guideReasons[g.reason] ?? g.reason}{g.reasonNote && <small>{g.reasonNote}</small>}</TableCell>
            <TableCell>{guideModalities[g.modality]}<small>{g.modality === '01' ? g.carrier : `${g.plate} · ${g.driver}`}</small><small>{Number(g.weight).toLocaleString('es-PE')} kg · {g.items} {Number(g.items) === 1 ? 'bien' : 'bienes'}{g.packages ? ` · ${g.packages} ${Number(g.packages) === 1 ? 'bulto' : 'bultos'}` : ''}</small></TableCell>
            <TableCell><span className={'status ' + guideState(g).tone}><i />{guideState(g).text}</span>{(g.cancelReason || (g.sunatStatus && g.sunatStatus !== 'CREATED' && !isAcceptedStatus(g.sunatStatus) && g.sunatMessage)) && <small className="guide-message">{g.cancelReason || g.sunatMessage}</small>}</TableCell>
            <TableCell><div className="row-actions">
              <a className="evidence-link" href={`/api/guides/${g.id}/pdf`}><FileText size={14} aria-hidden="true" /> PDF</a>
              {g.status === 'Borrador' && fiscal && <Button size="sm" disabled={!!working || saving} onClick={() => { void run(g.id, { action: 'guide-issue', guide: g.id }, (r) => `Guía ${String(r.series)}-${String(r.number)} emitida. Revisa el PDF y envíala a SUNAT.`); }}>{working === g.id ? 'Emitiendo…' : 'Emitir'}</Button>}
              {g.status === 'Emitida' && g.sunatStatus === 'CREATED' && fiscal && <Button size="sm" disabled={!!working} onClick={() => setSending(g)}>Enviar a SUNAT</Button>}
              {g.status === 'Emitida' && g.sunatStatus !== 'CREATED' && !isFinalStatus(g.sunatStatus ?? '') && fiscal && <Button size="sm" variant="outline" disabled={!!working} onClick={() => { void run(g.id + '-r', { action: 'guide-refresh', guide: g.id }, (r) => `Estado: ${statusText(String(r.status), 'production')}.`); }}>{working === g.id + '-r' ? 'Consultando…' : 'Consultar estado'}</Button>}
              {g.status === 'Emitida' && <a className="evidence-link" href={`/api/guides/${g.id}/files/xml`}>XML</a>}
              {g.status === 'Emitida' && isFinalStatus(g.sunatStatus ?? '') && <a className="evidence-link" href={`/api/guides/${g.id}/files/cdr`}>CDR</a>}
              {g.status === 'Borrador' && can('Anular guía') && <Button size="sm" variant="outline" disabled={saving} onClick={() => setCancelling(g.id)}>Anular</Button>}
            </div></TableCell>
          </TableRow>)}
          {!state.transportGuides.length && <TableRow><TableCell colSpan={6}>Todavía no hay guías. Prepara la primera desde una entrega programada.</TableCell></TableRow>}
        </TableBody></Table>
      </section>
      <CancelGuide id={cancelling} close={() => setCancelling('')} command={command} saving={saving} notice={notice} />
      <Dialog open={!!sending} onOpenChange={(open) => { if (!open) setSending(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Enviar la guía {sending?.series}-{sending?.number} a SUNAT</DialogTitle>
            <DialogDescription>SUNAT no tiene un entorno de pruebas para guías: se envía una guía real, que no se puede retirar desde VegaFact. Revisa antes el PDF.</DialogDescription></DialogHeader>
          <div className="form-actions">
            <Button type="button" variant="outline" onClick={() => setSending(null)}>Volver</Button>
            <Button type="button" disabled={!!working} onClick={() => { const g = sending; if (g) void run(g.id, { action: 'guide-submit', guide: g.id }, (r) => `Envío: ${statusText(String(r.status), 'production')}.`).then(() => setSending(null)); }}>{working ? 'Enviando…' : 'Enviar guía real'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CancelGuide({ id, close, command, saving, notice }: { id: string; close: () => void; command: Command; saving: boolean; notice: (s: string) => void }) {
  const [error, setError] = useState('');
  const fieldId = useId();
  return (
    <Dialog open={!!id} onOpenChange={(open) => { if (!open) { setError(''); close(); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Anular guía</DialogTitle><DialogDescription>La guía queda en el historial como anulada. Para corregirla, prepara una nueva.</DialogDescription></DialogHeader>
        <form className="record-form quick-client-form" onSubmit={(e) => {
          e.preventDefault(); e.stopPropagation();
          const reason = new FormData(e.currentTarget).get('reason');
          command('Anular guía', { target: id, reason }).then(() => { notice('Guía anulada.'); setError(''); close(); }, (err: unknown) => setError(err instanceof Error ? err.message : 'No se pudo anular.'));
        }}>
          {error && <p role="alert" className="rental-charge-error">{error}</p>}
          <label htmlFor={fieldId}>Motivo de la anulación<Input id={fieldId} name="reason" maxLength={300} required disabled={saving} /></label>
          <div className="form-actions"><Button type="button" variant="outline" onClick={close}>Volver</Button><Button type="submit" disabled={saving}>Anular guía</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GuideForm({ state, command, saving, draft, close }: { state: Snapshot; command: Command; saving: boolean; draft: Draft; close: (saved: boolean) => void }) {
  const [g, setG] = useState(draft), [error, setError] = useState('');
  const id = useId();
  const set = (patch: Partial<Draft>) => setG((current) => ({ ...current, ...patch }));
  const setLine = (i: number, patch: Partial<Line>) => set({ lines: g.lines.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
  const origin = state.warehouses.find((w) => w.id === g.originWarehouse);
  const carrier = state.carriers.find((c) => c.id === g.carrier);

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault(); setError('');
    try { await command('Guía de remisión', { ...g, lines: g.lines.map((l) => ({ ...l, quantity: Number(l.quantity) })) }); close(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar la guía.'); window.scrollTo({ top: 0 }); }
  };

  return (
    <section className="panel form-panel guide-form">
      <h2>Preparar guía de remisión</h2>
      <p>{sourceNames[g.source]}{g.sourceId ? ` · ${g.sourceId}` : ''}. Revisa los datos: se guardan tal como están y no se modifican después.</p>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      <form className="record-form" onSubmit={(e) => { void submit(e); }}>
        <fieldset className="guide-group"><legend>Traslado</legend>
          <label htmlFor={id + '-reason'}>Motivo
            <select id={id + '-reason'} value={g.reason} onChange={(e) => set({ reason: e.target.value })} required disabled={saving}>
              <option value="">Selecciona el motivo</option>
              {issuableReasons.map((k) => <option key={k} value={k}>{k} · {guideReasons[k]}</option>)}
            </select>
          </label>
          <label htmlFor={id + '-note'}>Detalle del motivo{g.reason === '13' ? '' : ' (opcional)'}<Input id={id + '-note'} value={g.reasonNote} onChange={(e) => set({ reasonNote: e.target.value })} maxLength={200} required={g.reason === '13'} disabled={saving} /></label>
          <label htmlFor={id + '-start'}>Fecha de inicio del traslado<Input id={id + '-start'} type="date" value={g.startDate} onChange={(e) => set({ startDate: e.target.value })} required disabled={saving} /></label>
        </fieldset>

        <fieldset className="guide-group"><legend>Destinatario y puntos</legend>
          <label htmlFor={id + '-doc'}>RUC o DNI del destinatario<Input id={id + '-doc'} value={g.recipientDoc} onChange={(e) => set({ recipientDoc: e.target.value.replace(/\D/g, '').slice(0, 11) })} inputMode="numeric" required disabled={saving} /></label>
          <label htmlFor={id + '-name'}>Nombre o razón social<Input id={id + '-name'} value={g.recipientName} onChange={(e) => set({ recipientName: e.target.value })} maxLength={200} required disabled={saving} /></label>
          <label htmlFor={id + '-origin'}>Punto de partida (almacén)
            <select id={id + '-origin'} value={g.originWarehouse} onChange={(e) => set({ originWarehouse: e.target.value })} disabled={saving}>
              {state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <small className={origin?.address && origin.ubigeo ? '' : 'guide-warning'}>{origin?.address && origin.ubigeo ? `${origin.address} · ubigeo ${origin.ubigeo}` : 'Falta la dirección o el distrito de este almacén: complétalos en Inventario → Almacenes.'}</small>
          </label>
          <label htmlFor={id + '-dest'}>Dirección de llegada<Input id={id + '-dest'} value={g.destinationAddress} onChange={(e) => set({ destinationAddress: e.target.value })} maxLength={500} required disabled={saving} /></label>
          <UbigeoPicker key={draft.destinationUbigeo} name="destinationUbigeo" label="Distrito de llegada" defaultValue={draft.destinationUbigeo} required disabled={saving} onChange={(code) => set({ destinationUbigeo: code })} />
        </fieldset>

        <fieldset className="guide-group"><legend>Transporte</legend>
          <div className="guide-modality" role="radiogroup" aria-label="Modalidad de transporte">
            {[['02', 'Vehículo propio', 'Transporte privado: placa, conductor y licencia.'], ['01', 'Transportista contratado', 'Transporte público: RUC y registro MTC del transportista.']].map(([value, title, hint]) => (
              <label key={value} htmlFor={id + '-mod-' + value} aria-label={title} className={'guide-modality__option' + (g.modality === value ? ' is-selected' : '')}>
                <input id={id + '-mod-' + value} type="radio" name="modality" value={value} checked={g.modality === value} onChange={() => set({ modality: value })} required disabled={saving} />
                <span><strong>{title}</strong><small>{hint}</small></span>
              </label>
            ))}
          </div>
          {g.modality === '02' && <>
            <label htmlFor={id + '-vehicle'}>Vehículo
              <select id={id + '-vehicle'} value={g.vehicle} onChange={(e) => set({ vehicle: e.target.value })} required disabled={saving}>
                <option value="">Selecciona el vehículo</option>
                {state.vehicles.filter((v) => v.active).map((v) => <option key={v.id} value={v.id}>{v.plate}{v.description ? ' · ' + v.description : ''}</option>)}
              </select>
            </label>
            <label htmlFor={id + '-driver'}>Conductor
              <select id={id + '-driver'} value={g.driver} onChange={(e) => set({ driver: e.target.value })} required disabled={saving}>
                <option value="">Selecciona el conductor</option>
                {state.drivers.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.doc}{d.license ? '' : ' (sin licencia)'}</option>)}
              </select>
            </label>
          </>}
          {g.modality === '01' && (
            <label htmlFor={id + '-carrier'}>Transportista
              <select id={id + '-carrier'} value={g.carrier} onChange={(e) => set({ carrier: e.target.value })} required disabled={saving}>
                <option value="">{state.carriers.some((c) => c.active) ? 'Selecciona el transportista' : 'Sin transportistas activos'}</option>
                {state.carriers.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.ruc}</option>)}
              </select>
              {!state.carriers.some((c) => c.active) && <small className="guide-warning">Regístralo en Entregas → Reparto → Flota y transportistas.</small>}
              {carrier && !carrier.mtc && <small className="guide-warning">Este transportista no tiene registro MTC; SUNAT lo pide cuando corresponde.</small>}
            </label>
          )}
        </fieldset>

        <fieldset className="guide-group guide-group--wide"><legend>Bienes</legend>
          <div className="guide-lines">
            {g.lines.map((l, i) => (
              <div key={i} className="guide-line">
                <label htmlFor={`${id}-l${i}-code`}>Código<Input id={`${id}-l${i}-code`} value={l.code} onChange={(e) => setLine(i, { code: e.target.value })} maxLength={60} disabled={saving} /></label>
                <label htmlFor={`${id}-l${i}-desc`}>Descripción<Input id={`${id}-l${i}-desc`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} maxLength={250} required disabled={saving} /></label>
                <label htmlFor={`${id}-l${i}-qty`}>Cantidad<Input id={`${id}-l${i}-qty`} type="number" min="0.001" step="0.001" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} required disabled={saving} /></label>
                <label htmlFor={`${id}-l${i}-unit`}>Unidad
                  <select id={`${id}-l${i}-unit`} value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} disabled={saving}>
                    {Object.entries(guideUnits).filter(([k]) => k !== 'ZZ').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <Button type="button" variant="ghost" size="sm" aria-label={`Quitar bien ${i + 1}`} disabled={saving || g.lines.length === 1} onClick={() => set({ lines: g.lines.filter((_, k) => k !== i) })}><Trash2 size={15} /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" disabled={saving || g.lines.length >= 200} onClick={() => set({ lines: [...g.lines, { code: '', description: '', quantity: 1, unit: 'NIU' }] })}>Añadir bien</Button>
          </div>
          <label htmlFor={id + '-weight'}>Peso bruto total (kg)<Input id={id + '-weight'} type="number" min="0.001" step="0.001" value={g.grossWeight} onChange={(e) => set({ grossWeight: e.target.value })} required disabled={saving} />
            {!draft.grossWeight && <small className="guide-warning">Sin peso registrado: ingrésalo o registra el peso de botellas y productos.</small>}
          </label>
          <label htmlFor={id + '-packages'}>Número de bultos (opcional)<Input id={id + '-packages'} type="number" min="0" step="1" value={g.packages} onChange={(e) => set({ packages: e.target.value })} disabled={saving} /></label>
          <label htmlFor={id + '-obs'}>Observaciones (opcional)<Input id={id + '-obs'} value={g.note} onChange={(e) => set({ note: e.target.value })} maxLength={500} disabled={saving} /></label>
        </fieldset>

        <div className="form-actions">
          <Button type="button" variant="outline" onClick={() => close(false)}>Cancelar</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar borrador'}</Button>
        </div>
      </form>
    </section>
  );
}
