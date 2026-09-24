'use client';
import { useId, useState } from 'react';
import { Truck, Users, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { limaDate } from '@/lib/dashboard';
import { safeCsv } from '@/lib/operations';
import type { Snapshot, Command } from './use-vega-state';
export function Dispatch({ state, command, saving, notice, openDeliveries }: { state: Snapshot; command: Command; saving: boolean; notice: (text: string) => void; openDeliveries: () => void }) {
  const [error, setError] = useState(''), [selected, setSelected] = useState<string[]>([]), [view, setView] = useState('');
  const id = useId(), can = state.actions.includes('Ruta de reparto');
  const available = state.ops.deliveries.filter((d) => d.state === 'Programada' && !state.routeStops.some((s) => s.delivery === d.id && state.routes.find((r) => r.id === s.route)?.state !== 'Cancelada'));
  const route = state.routes.find((r) => r.id === view), stops = state.routeStops.filter((s) => s.route === view);
  const completed = stops.filter((s) => ['Entregada', 'Cerrada'].includes(state.ops.deliveries.find((d) => d.id === s.delivery)?.state || '')).length;
  const driverName = (key: string) => state.drivers.find((d) => d.id === key)?.name || key;
  async function run(action: string, data: Record<string, unknown>) {
    setError(''); try { await command(action, data); notice(action + ': operación guardada.'); return true; } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); return false; }
  }
  async function submit(e: React.SyntheticEvent<HTMLFormElement>, action: string) {
    e.preventDefault(); const form = e.currentTarget, data: Record<string, unknown> = Object.fromEntries(new FormData(form));
    if (action === 'Ruta de reparto') data.deliveries = selected;
    if (await run(action, data)) { form.reset(); setSelected([]); }
  }
  function exportRoute() {
    const rows = stops.map((s) => { const d = state.ops.deliveries.find((d) => d.id === s.delivery); return { orden: s.position, entrega: s.delivery, cliente: d?.client || '', direccion: d?.address || '', botella: d?.bottle || '', estado: d?.state || '', conductor: driverName(route?.driver || ''), placa: route?.vehicle || '', fecha: route?.date || '' }; });
    const url = URL.createObjectURL(new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = 'ruta-' + view + '.csv'; a.click(); URL.revokeObjectURL(url);
  }
  return <div className="cancellation-workspace">
    {error && <p role="alert" className="rental-charge-error">{error}</p>}
    <section className="panel operation-panel"><header className="operation-panel-heading"><Truck aria-hidden="true" /><div><h2>Planificar el reparto</h2><p>Agrupa entregas programadas por conductor y vehículo. Selecciónalas en el orden de visita.</p></div></header>
      {can ? <form className="record-form rental-charge-form" onSubmit={(e) => { void submit(e, 'Ruta de reparto'); }}>
        <label>Conductor<select name="driver" required disabled={saving} defaultValue=""><option value="" disabled>Selecciona conductor</option>{state.drivers.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.license}</option>)}</select></label>
        <label htmlFor={id + '-date'}>Fecha<Input id={id + '-date'} name="date" type="date" min={limaDate()} defaultValue={limaDate()} required disabled={saving} /></label>
        <label htmlFor={id + '-vehicle'}>Vehículo / placa<Input id={id + '-vehicle'} name="vehicle" maxLength={30} required disabled={saving} /></label>
        <label htmlFor={id + '-note'}>Indicaciones<Input id={id + '-note'} name="note" maxLength={1000} disabled={saving} /></label>
        <fieldset className="dispatch-choices" disabled={saving}><legend>Entregas disponibles · {selected.length} seleccionadas</legend>{available.map((d) => <label key={d.id}><input type="checkbox" checked={selected.includes(d.id)} onChange={(e) => setSelected((all) => e.target.checked ? [...all, d.id] : all.filter((key) => key !== d.id))} /><span>{selected.includes(d.id) ? 'Parada ' + (selected.indexOf(d.id) + 1) + ' · ' : ''}{d.client} · {d.bottle}<small>{d.address} · Programada: {d.date}</small></span></label>)}{!available.length && <p>No hay entregas pendientes sin ruta. Regístralas desde Entregas.</p>}</fieldset>
        <div className="form-actions"><Button type="submit" disabled={saving || !selected.length || !state.drivers.length}>Guardar ruta</Button><Button type="button" variant="outline" onClick={openDeliveries}>Ir a entregas</Button></div>
      </form> : <p className="rental-charge-note">Consulta las rutas abajo. Administración y Almacén pueden planificar el reparto.</p>}
    </section>
    <section className="panel operation-panel operation-panel--history"><header className="operation-panel-heading"><History aria-hidden="true" /><div><h2>Rutas y seguimiento</h2><p>Iniciar una ruta no confirma sus entregas. Cada recepción se confirma desde Entregas.</p></div></header>
      <Table><TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Conductor / vehículo</TableHead><TableHead>Estado</TableHead><TableHead>Detalle</TableHead></TableRow></TableHeader><TableBody>{state.routes.map((r) => <TableRow key={r.id}><TableCell>{r.date}</TableCell><TableCell>{driverName(r.driver)} · {r.vehicle}</TableCell><TableCell>{r.state}</TableCell><TableCell><Button variant="outline" onClick={() => setView(r.id)}>Ver ruta</Button></TableCell></TableRow>)}{!state.routes.length && <TableRow><TableCell colSpan={4}>Aún no hay rutas registradas.</TableCell></TableRow>}</TableBody></Table>
      {route && <div className="dispatch-detail"><h3>{route.id} · {driverName(route.driver)}</h3><p>{route.note || 'Sin indicaciones adicionales.'} · Entregas confirmadas: {completed} de {stops.length}</p><ol>{stops.map((s) => { const d = state.ops.deliveries.find((d) => d.id === s.delivery); return <li key={s.id}>{d?.client} · {d?.bottle} · <strong>{d?.state}</strong><small>{d?.address}</small></li>; })}</ol>
        <div className="form-actions"><Button variant="outline" onClick={exportRoute}>Exportar hoja de ruta CSV</Button>{can && route.state === 'Planificada' && <><Button disabled={saving || route.date > limaDate()} onClick={() => { void run('Iniciar reparto', { route: route.id }); }}>Iniciar reparto</Button><Button variant="outline" disabled={saving} onClick={() => { void run('Cancelar ruta', { route: route.id }); }}>Cancelar planificación</Button></>}{can && route.state === 'En reparto' && <><Button variant="outline" onClick={openDeliveries}>Confirmar entregas</Button><Button disabled={saving || completed !== stops.length} onClick={() => { void run('Finalizar reparto', { route: route.id }); }}>Finalizar ruta</Button></>}</div>
      </div>}
    </section>
    {can && <section className="panel operation-panel"><header className="operation-panel-heading"><Users aria-hidden="true" /><div><h2>Conductores</h2><p>Registra al responsable para asignarle rutas.</p></div></header><form className="record-form rental-charge-form" onSubmit={(e) => { void submit(e, 'Conductor'); }}><label htmlFor={id + '-name'}>Nombre<Input id={id + '-name'} name="name" maxLength={150} required disabled={saving} /></label><label htmlFor={id + '-doc'}>Documento<Input id={id + '-doc'} name="doc" minLength={6} maxLength={20} required disabled={saving} /></label><label htmlFor={id + '-license'}>Licencia<Input id={id + '-license'} name="license" maxLength={50} required disabled={saving} /></label><label htmlFor={id + '-phone'}>Teléfono<Input id={id + '-phone'} name="phone" type="tel" maxLength={30} disabled={saving} /></label><div className="form-actions"><Button disabled={saving} type="submit">Guardar conductor</Button></div></form><Table><TableHeader><TableRow><TableHead>Nombre</TableHead><TableHead>Documento</TableHead><TableHead>Licencia</TableHead><TableHead>Teléfono</TableHead></TableRow></TableHeader><TableBody>{state.drivers.map((d) => <TableRow key={d.id}><TableCell>{d.name}</TableCell><TableCell>{d.doc}</TableCell><TableCell>{d.license}</TableCell><TableCell>{d.phone || '—'}</TableCell></TableRow>)}{!state.drivers.length && <TableRow><TableCell colSpan={4}>Registra el primer conductor para planificar rutas.</TableCell></TableRow>}</TableBody></Table></section>}
  </div>;
}
