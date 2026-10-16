'use client';
import { useId, useState } from 'react';
import { Truck, Users, History, CalendarClock, Car, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { limaDate } from '@/lib/dashboard';
import { safeCsv } from '@/lib/operations';
import type { Snapshot, Command } from './use-vega-state';

const incidentReasons = ['Cliente ausente', 'Dirección incorrecta', 'Rechazo del cliente', 'Acceso restringido', 'Falla del vehículo', 'Otro'];
const tomorrow = () => {
  const d = new Date(limaDate() + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export function Dispatch({ state, command, saving, notice, openDeliveries }: { state: Snapshot; command: Command; saving: boolean; notice: (text: string) => void; openDeliveries: () => void }) {
  const [error, setError] = useState(''), [selected, setSelected] = useState<string[]>([]), [view, setView] = useState(''), [vehicle, setVehicle] = useState(''), [reporting, setReporting] = useState(''), [naming, setNaming] = useState('');
  const id = useId(), can = state.actions.includes('Ruta de reparto');
  const routeOf = (key: string) => state.routes.find((r) => r.id === key);
  const failed = (route: string, delivery: string) => state.incidents.find((i) => i.route === route && i.delivery === delivery);
  // A delivery is free when it is pending and every route it joined was cancelled or reported it as not delivered.
  const assigned = (delivery: string) => state.routeStops.some((s) => s.delivery === delivery && routeOf(s.route)?.state !== 'Cancelada' && !failed(s.route, delivery));
  const available = state.ops.deliveries.filter((d) => d.state === 'Programada' && !assigned(d.id));
  const route = routeOf(view), stops = state.routeStops.filter((s) => s.route === view);
  const deliveryOf = (key: string) => state.ops.deliveries.find((d) => d.id === key);
  const done = (key: string) => ['Entregada', 'Cerrada'].includes(deliveryOf(key)?.state || '');
  const resolved = stops.filter((s) => done(s.delivery) || failed(view, s.delivery)).length;
  const driverName = (key: string) => state.drivers.find((d) => d.id === key)?.name || key;
  const activeVehicles = state.vehicles.filter((v) => v.active), chosen = state.vehicles.find((v) => v.id === vehicle);
  const overCapacity = !!chosen && selected.length > chosen.capacity;

  async function run(action: string, data: Record<string, unknown>) {
    setError('');
    try {
      await command(action, data);
      notice(action + ': operación guardada.');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      return false;
    }
  }
  async function submit(e: React.SyntheticEvent<HTMLFormElement>, action: string, extra: Record<string, unknown> = {}) {
    e.preventDefault();
    const form = e.currentTarget, data: Record<string, unknown> = { ...Object.fromEntries(new FormData(form)), ...extra };
    if (action === 'Ruta de reparto') data.deliveries = selected;
    if (await run(action, data)) {
      form.reset();
      if (action === 'Ruta de reparto') { setSelected([]); setVehicle(''); }
      if (action === 'Incidencia de entrega') setReporting('');
    }
  }
  function exportRoute() {
    const rows = stops.map((s) => {
      const d = deliveryOf(s.delivery), incident = failed(view, s.delivery);
      return { orden: s.position, entrega: s.delivery, cliente: d?.client || '', direccion: d?.address || '', botella: d?.bottle || '', estado: incident ? 'No entregada' : d?.state || '', incidencia: incident ? incident.reason + (incident.note ? ' - ' + incident.note : '') : '', conductor: driverName(route?.driver || ''), placa: route?.vehicle || '', fecha: route?.date || '' };
    });
    const url = URL.createObjectURL(new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'ruta-' + view + '.csv'; a.click(); URL.revokeObjectURL(url);
  }

  return <div className="cancellation-workspace">
    {error && <p role="alert" className="rental-charge-error">{error}</p>}
    <Tabs defaultValue="rutas">
      <TabsList>
        <TabsTrigger value="rutas">Rutas</TabsTrigger>
        {can && <TabsTrigger value="reprogramar">Reprogramar</TabsTrigger>}
        {can && <TabsTrigger value="flota">Flota y transportistas</TabsTrigger>}
      </TabsList>
    <TabsContent value="rutas">
    <section className="panel operation-panel"><header className="operation-panel-heading"><Truck aria-hidden="true" /><div><h2>Planificar el reparto</h2><p>Agrupa entregas programadas por conductor y vehículo. Selecciónalas en el orden de visita; el vehículo limita la cantidad de cilindros.</p></div></header>
      {can ? <form className="record-form rental-charge-form" onSubmit={(e) => { void submit(e, 'Ruta de reparto'); }}>
        <label>Conductor<select name="driver" required disabled={saving} defaultValue=""><option value="" disabled>Selecciona conductor</option>{state.drivers.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.license}</option>)}</select></label>
        <label htmlFor={id + '-date'}>Fecha<Input id={id + '-date'} name="date" type="date" min={limaDate()} defaultValue={limaDate()} required disabled={saving} /></label>
        <label>Vehículo<select name="vehicle" required disabled={saving} value={vehicle} onChange={(e) => setVehicle(e.target.value)}><option value="" disabled>Selecciona vehículo</option>{activeVehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}{v.description ? ' · ' + v.description : ''} · {v.capacity} cil.</option>)}</select></label>
        <label htmlFor={id + '-note'}>Indicaciones<Input id={id + '-note'} name="note" maxLength={1000} disabled={saving} /></label>
        <fieldset className="dispatch-choices" disabled={saving}><legend>Entregas disponibles · {selected.length} seleccionadas{chosen ? ` de ${chosen.capacity} que admite ${chosen.plate}` : ''}</legend>
          {overCapacity && <p role="alert" className="dispatch-capacity">La selección supera la capacidad del vehículo.</p>}
          {available.map((d) => <label key={d.id}><input type="checkbox" checked={selected.includes(d.id)} onChange={(e) => setSelected((all) => e.target.checked ? [...all, d.id] : all.filter((key) => key !== d.id))} /><span>{selected.includes(d.id) ? 'Parada ' + (selected.indexOf(d.id) + 1) + ' · ' : ''}{d.client} · {d.bottle}<small>{d.address} · Programada: {d.date}</small></span></label>)}
          {!available.length && <p>No hay entregas pendientes sin ruta. Regístralas desde Entregas.</p>}
        </fieldset>
        <div className="form-actions"><Button type="submit" disabled={saving || !selected.length || !state.drivers.length || !activeVehicles.length || overCapacity}>Guardar ruta</Button><Button type="button" variant="outline" onClick={openDeliveries}>Ir a entregas</Button></div>
        {!activeVehicles.length && <p className="info-note">Registra un vehículo activo en la pestaña Flota y transportistas para planificar rutas.</p>}
      </form> : <p className="rental-charge-note">Consulta las rutas abajo. Administración y Almacén pueden planificar el reparto.</p>}
    </section>

    <section className="panel operation-panel operation-panel--history"><header className="operation-panel-heading"><History aria-hidden="true" /><div><h2>Rutas y seguimiento</h2><p>Al iniciar la ruta, las botellas se cargan al vehículo. Cada recepción se confirma desde Entregas; si una entrega no se realiza, registra la incidencia en su parada.</p></div></header>
      <Table><TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Conductor / vehículo</TableHead><TableHead>Estado</TableHead><TableHead>Detalle</TableHead></TableRow></TableHeader><TableBody>{state.routes.map((r) => <TableRow key={r.id}><TableCell>{r.date}</TableCell><TableCell>{driverName(r.driver)} · {r.vehicle}</TableCell><TableCell>{r.state}</TableCell><TableCell><Button variant="outline" onClick={() => { setView(r.id); setReporting(''); }}>Ver ruta</Button></TableCell></TableRow>)}{!state.routes.length && <TableRow><TableCell colSpan={4}>Aún no hay rutas registradas.</TableCell></TableRow>}</TableBody></Table>
      {route && <div className="dispatch-detail"><h3>{route.id} · {driverName(route.driver)} · {route.vehicle}</h3><p>{route.note || 'Sin indicaciones adicionales.'} · Paradas resueltas: {resolved} de {stops.length}</p>
        <ol className="dispatch-stops">{stops.map((s) => {
          const d = deliveryOf(s.delivery), incident = failed(view, s.delivery), pending = !done(s.delivery) && !incident;
          return <li key={s.id}><div><span>{d?.client} · {d?.bottle} · <strong>{incident ? 'No entregada' : d?.state}</strong></span><small>{d?.address}</small>
            {incident && <small className="dispatch-incident">{incident.reason}{incident.note ? ' · ' + incident.note : ''}{incident.rescheduled ? ' · Reprogramada para ' + incident.rescheduled : ''} · {incident.actor}</small>}</div>
            {can && route.state === 'En reparto' && pending && reporting !== s.delivery && <Button variant="outline" size="sm" disabled={saving} onClick={() => setReporting(s.delivery)}>Registrar incidencia</Button>}
            {reporting === s.delivery && <form className="record-form dispatch-incident-form" onSubmit={(e) => { void submit(e, 'Incidencia de entrega', { route: route.id, delivery: s.delivery }); }}>
              <label>Motivo<select name="reason" required defaultValue=""><option value="" disabled>Selecciona motivo</option>{incidentReasons.map((r) => <option key={r}>{r}</option>)}</select></label>
              <label htmlFor={id + '-inc-note'}>Detalle<Input id={id + '-inc-note'} name="note" maxLength={1000} placeholder="Obligatorio si el motivo es «Otro»" /></label>
              <label htmlFor={id + '-inc-date'}>Reprogramar para · opcional<Input id={id + '-inc-date'} name="rescheduled" type="date" min={tomorrow()} /></label>
              <div className="form-actions"><Button type="submit" disabled={saving}>Guardar incidencia</Button><Button type="button" variant="outline" onClick={() => setReporting('')}>Cancelar</Button></div>
            </form>}
          </li>;
        })}</ol>
        {route.state !== 'Planificada' && <p className="info-note">Carga del vehículo: {stops.map((s) => deliveryOf(s.delivery)?.bottle).filter(Boolean).join(', ') || '—'}. Las botellas no entregadas vuelven al almacén al finalizar la ruta.</p>}
        <div className="form-actions"><Button variant="outline" onClick={exportRoute}>Exportar hoja de ruta CSV</Button>
          {can && route.state === 'Planificada' && <><Button disabled={saving || route.date > limaDate()} onClick={() => { void run('Iniciar reparto', { route: route.id }); }}>Iniciar reparto</Button><Button variant="outline" disabled={saving} onClick={() => { void run('Cancelar ruta', { route: route.id }); }}>Cancelar planificación</Button></>}
          {can && route.state === 'En reparto' && <><Button variant="outline" onClick={openDeliveries}>Confirmar entregas</Button><Button disabled={saving || resolved !== stops.length} onClick={() => { void run('Finalizar reparto', { route: route.id }); }}>Finalizar ruta</Button></>}
        </div>
      </div>}
    </section>


    </TabsContent>
    {can && <TabsContent value="reprogramar">
    {can && <section className="panel operation-panel"><header className="operation-panel-heading"><CalendarClock aria-hidden="true" /><div><h2>Reprogramar una entrega</h2><p>Cambia la fecha de una entrega programada que no está en una ruta vigente. Queda registrado en el historial de la botella.</p></div></header>
      <form className="record-form rental-charge-form" onSubmit={(e) => { void submit(e, 'Reprogramar entrega'); }}>
        <label>Entrega<select name="delivery" required disabled={saving} defaultValue=""><option value="" disabled>Selecciona entrega</option>{available.map((d) => <option key={d.id} value={d.id}>{d.client} · {d.bottle} · {d.date}</option>)}</select></label>
        <label htmlFor={id + '-resched'}>Nueva fecha<Input id={id + '-resched'} name="date" type="date" min={limaDate()} required disabled={saving} /></label>
        <label htmlFor={id + '-resched-note'}>Motivo<Input id={id + '-resched-note'} name="note" maxLength={500} disabled={saving} /></label>
        <div className="form-actions"><Button type="submit" disabled={saving || !available.length}>Reprogramar</Button></div>
      </form>
    </section>}
    </TabsContent>}

    {can && <TabsContent value="flota">
    {can && <section className="panel operation-panel"><header className="operation-panel-heading"><Car aria-hidden="true" /><div><h2>Vehículos</h2><p>La capacidad es la cantidad de cilindros que lleva por ruta. Un vehículo no puede estar en dos rutas en reparto a la vez.</p></div></header>
      <form className="record-form rental-charge-form" onSubmit={(e) => { void submit(e, 'Vehículo'); }}>
        <label htmlFor={id + '-plate'}>Placa<Input id={id + '-plate'} name="plate" maxLength={15} required disabled={saving} /></label>
        <label htmlFor={id + '-desc'}>Descripción<Input id={id + '-desc'} name="description" maxLength={150} placeholder="Ej. Furgón, camión 4 t" disabled={saving} /></label>
        <label htmlFor={id + '-cap'}>Capacidad (cilindros)<Input id={id + '-cap'} name="capacity" type="number" min={1} max={500} step={1} required disabled={saving} /></label>
        <div className="form-actions"><Button disabled={saving} type="submit">Guardar vehículo</Button></div>
      </form>
      <Table><TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Descripción</TableHead><TableHead>Capacidad</TableHead><TableHead>Estado</TableHead><TableHead /></TableRow></TableHeader><TableBody>{state.vehicles.map((v) => <TableRow key={v.id}><TableCell>{v.plate}</TableCell><TableCell>{v.description || '—'}</TableCell><TableCell>{v.capacity} cil.</TableCell><TableCell>{v.active ? 'Activo' : 'Inactivo'}</TableCell><TableCell><Button variant="outline" size="sm" disabled={saving} onClick={() => { void run('Vehículo', { target: v.id, description: v.description, capacity: v.capacity, active: !v.active }); }}>{v.active ? 'Desactivar' : 'Activar'}</Button></TableCell></TableRow>)}{!state.vehicles.length && <TableRow><TableCell colSpan={5}>Registra el primer vehículo para planificar rutas.</TableCell></TableRow>}</TableBody></Table>
    </section>}

    {can && <section className="panel operation-panel"><header className="operation-panel-heading"><Users aria-hidden="true" /><div><h2>Conductores</h2><p>Registra al responsable para asignarle rutas. Las guías electrónicas piden nombres, apellidos y licencia (por ejemplo Q45678912).</p></div></header><form className="record-form rental-charge-form" onSubmit={(e) => { void submit(e, 'Conductor'); }}><label htmlFor={id + '-name'}>Nombres<Input id={id + '-name'} name="firstName" maxLength={100} required disabled={saving} /></label><label htmlFor={id + '-family'}>Apellidos<Input id={id + '-family'} name="familyName" maxLength={100} required disabled={saving} /></label><label htmlFor={id + '-doc'}>Documento<Input id={id + '-doc'} name="doc" minLength={6} maxLength={20} required disabled={saving} /></label><label htmlFor={id + '-license'}>Licencia<Input id={id + '-license'} name="license" maxLength={50} required disabled={saving} /></label><label htmlFor={id + '-phone'}>Teléfono<Input id={id + '-phone'} name="phone" type="tel" maxLength={30} disabled={saving} /></label><div className="form-actions"><Button disabled={saving} type="submit">Guardar conductor</Button></div></form><Table><TableHeader><TableRow><TableHead>Nombre</TableHead><TableHead>Documento</TableHead><TableHead>Licencia</TableHead><TableHead>Teléfono</TableHead><TableHead>Guías</TableHead></TableRow></TableHeader><TableBody>{state.drivers.map((d) => naming === d.id
  ? <TableRow key={d.id}><TableCell colSpan={5}><form className="record-form rental-charge-form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void run('Conductor', { target: d.id, firstName: f.get('firstName'), familyName: f.get('familyName'), license: f.get('license') }).then((ok) => { if (ok) setNaming(''); }); }}><label htmlFor={id + '-fn-' + d.id}>Nombres<Input id={id + '-fn-' + d.id} name="firstName" defaultValue={d.firstName} maxLength={100} required disabled={saving} /></label><label htmlFor={id + '-ln-' + d.id}>Apellidos<Input id={id + '-ln-' + d.id} name="familyName" defaultValue={d.familyName} maxLength={100} required disabled={saving} /></label><label htmlFor={id + '-li-' + d.id}>Licencia<Input id={id + '-li-' + d.id} name="license" defaultValue={d.license} maxLength={50} required disabled={saving} /></label><div className="form-actions"><Button type="button" variant="outline" onClick={() => setNaming('')}>Cancelar</Button><Button type="submit" disabled={saving}>Guardar {d.doc}</Button></div></form></TableCell></TableRow>
  : <TableRow key={d.id}><TableCell>{d.name}</TableCell><TableCell>{d.doc}</TableCell><TableCell>{d.license}</TableCell><TableCell>{d.phone || '—'}</TableCell><TableCell>{d.firstName && d.familyName ? 'Listo' : <span className="guide-warning">Faltan nombres y apellidos por separado</span>}{' '}<Button size="sm" variant="outline" disabled={saving} onClick={() => setNaming(d.id)}>Editar</Button></TableCell></TableRow>)}{!state.drivers.length && <TableRow><TableCell colSpan={5}>Registra el primer conductor para planificar rutas.</TableCell></TableRow>}</TableBody></Table></section>}
    {state.actions.includes('Transportista') && <section className="panel operation-panel"><header className="operation-panel-heading"><Building2 aria-hidden="true" /><div><h2>Transportistas contratados</h2><p>Para guías en transporte público: la empresa que traslada los bienes, con su RUC y su registro MTC.</p></div></header>
      <form className="record-form rental-charge-form" onSubmit={(e) => { void submit(e, 'Transportista'); }}>
        <label htmlFor={id + '-carrier-ruc'}>RUC<Input id={id + '-carrier-ruc'} name="ruc" inputMode="numeric" pattern="[0-9]{11}" maxLength={11} required disabled={saving} /></label>
        <label htmlFor={id + '-carrier-name'}>Razón social<Input id={id + '-carrier-name'} name="name" maxLength={200} required disabled={saving} /></label>
        <label htmlFor={id + '-carrier-mtc'}>Registro MTC<Input id={id + '-carrier-mtc'} name="mtc" maxLength={20} placeholder="Número de inscripción" disabled={saving} /></label>
        <div className="form-actions"><Button disabled={saving} type="submit">Guardar transportista</Button></div>
      </form>
      <Table><TableHeader><TableRow><TableHead>RUC</TableHead><TableHead>Razón social</TableHead><TableHead>Registro MTC</TableHead><TableHead>Estado</TableHead><TableHead /></TableRow></TableHeader><TableBody>{state.carriers.map((c) => <TableRow key={c.id}><TableCell>{c.ruc}</TableCell><TableCell>{c.name}</TableCell><TableCell>{c.mtc || '—'}</TableCell><TableCell>{c.active ? 'Activo' : 'Inactivo'}</TableCell><TableCell><Button variant="outline" size="sm" disabled={saving} onClick={() => { void run('Transportista', { target: c.id }); }}>{c.active ? 'Desactivar' : 'Activar'}</Button></TableCell></TableRow>)}{!state.carriers.length && <TableRow><TableCell colSpan={5}>Registra a los transportistas que contratan para trasladar mercadería.</TableCell></TableRow>}</TableBody></Table>
    </section>}
    </TabsContent>}
    </Tabs>
  </div>;
}
