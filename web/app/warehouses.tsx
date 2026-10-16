'use client';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { safeCsv } from '@/lib/operations';
import type { Snapshot, Command } from './use-vega-state';
import { InventoryCount } from './inventory-count';
import { UbigeoPicker } from './ubigeo-picker';
export function Warehouses({ state, command, saving, notice }: { state: Snapshot; command: Command; saving: boolean; notice: (text: string) => void }) {
  const [error, setError] = useState(''), [origin, setOrigin] = useState('main'), [product, setProduct] = useState(''), [view, setView] = useState('main');
  const id = useId();
  const can = (action: string) => state.actions.includes(action);
  const warehouseName = (key: string) => state.warehouses.find((w) => w.id === key)?.name || key;
  const productName = (key: string) => state.ops.products.find((p) => p.id === key)?.name || key;
  const available = state.warehouseStock.find((s) => s.warehouse === origin && s.product === product)?.quantity || 0;
  const products = state.ops.products.filter((p) => p.kind !== 'Servicio');
  const current = state.warehouses.find((w) => w.id === view);
  async function submit(event: React.SyntheticEvent<HTMLFormElement>, action: string) {
    event.preventDefault(); const form = event.currentTarget, data = Object.fromEntries(new FormData(form)); setError('');
    try { await command(action, data); form.reset(); notice(action + ': operación guardada.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
  }
  function exportHistory() {
    const rows = state.transfers.map((t) => ({ fecha: t.date, traslado: t.id, origen: warehouseName(t.origin), destino: warehouseName(t.destination), producto: productName(t.product), cantidad: t.quantity, referencia: t.note, responsable: t.actor }));
    const url = URL.createObjectURL(new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = 'transferencias.csv'; a.click(); URL.revokeObjectURL(url);
  }
  return <>
    <Tabs defaultValue="existencias">
      <TabsList>
        <TabsTrigger value="existencias">Existencias</TabsTrigger>
        <TabsTrigger value="transferencias">Transferencias</TabsTrigger>
        <TabsTrigger value="conteo">Conteo físico</TabsTrigger>
        {can('Almacén') && <TabsTrigger value="nuevo">Nuevo almacén</TabsTrigger>}
      </TabsList>
    <TabsContent value="existencias">
    <section className="panel simple-panel"><h2>Existencias por almacén</h2><p>Ventas y compras pueden usar cualquier almacén: el sistema registra el traslado desde o hacia {warehouseName('main')} automáticamente. Los ajustes manuales, recargas, devoluciones y anulaciones operan desde {warehouseName('main')}; el conteo físico ajusta el almacén contado. El inventario general muestra el total de la empresa.</p><p>Las transferencias de esta vista registran productos ya recibidos en el destino. Las botellas individuales conservan su propio historial y no se trasladan aquí.</p>{error && <p role="alert" className="rental-charge-error">{error}</p>}
      <label>Consultar almacén<select value={view} onChange={(e) => setView(e.target.value)}>{state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <p>{current?.address || 'Dirección no registrada'}{current?.ubigeo ? ' · ubigeo ' + current.ubigeo : ' · sin distrito'}</p>
      {/* Guides leave from a warehouse: its address and district must be on record. */}
      {can('Almacén') && current && <details className="warehouse-edit" key={current.id + current.address + current.ubigeo}><summary>Editar nombre, dirección y distrito</summary>
        <form className="record-form" onSubmit={(e) => { void submit(e, 'Almacén'); }}>
          <input type="hidden" name="target" value={current.id} />
          <label htmlFor={id + '-edit-name'}>Nombre<Input id={id + '-edit-name'} name="name" defaultValue={current.name} maxLength={150} required disabled={saving} /></label>
          <label htmlFor={id + '-edit-address'}>Dirección<Input id={id + '-edit-address'} name="address" defaultValue={current.address} maxLength={500} required disabled={saving} /></label>
          <UbigeoPicker defaultValue={current.ubigeo} required disabled={saving} />
          <div className="form-actions"><Button type="submit" disabled={saving}>Guardar datos del almacén</Button></div>
        </form>
      </details>}
      <Table><TableHeader><TableRow><TableHead>Producto</TableHead><TableHead>Unidad</TableHead><TableHead>En este almacén</TableHead><TableHead>Total empresa</TableHead></TableRow></TableHeader><TableBody>{products.map((p) => <TableRow key={p.id}><TableCell>{p.id} · {p.name}</TableCell><TableCell>{p.unit}</TableCell><TableCell>{state.warehouseStock.find((s) => s.warehouse === view && s.product === p.id)?.quantity || 0}</TableCell><TableCell>{p.stock}</TableCell></TableRow>)}{!products.length && <TableRow><TableCell colSpan={4}>Registra productos y sus existencias desde Inventario o Compras.</TableCell></TableRow>}</TableBody></Table>
    </section>
    </TabsContent>
    <TabsContent value="conteo">
    <InventoryCount state={state} command={command} saving={saving} notice={notice} />
    </TabsContent>
    <TabsContent value="transferencias">
    {can('Transferencia de stock') && <section className="panel form-panel"><h2>Registrar transferencia recibida</h2>{state.warehouses.length < 2 ? <p>El administrador debe crear otro almacén antes de registrar una transferencia.</p> : <form className="record-form" onSubmit={(e) => { void submit(e, 'Transferencia de stock'); }}>
      <label>Origen<select name="origin" value={origin} onChange={(e) => setOrigin(e.target.value)} disabled={saving}>{state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <label>Destino<select name="destination" defaultValue="" required disabled={saving}><option value="" disabled>Selecciona el destino</option>{state.warehouses.filter((w) => w.id !== origin).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <label>Producto<select name="product" value={product} onChange={(e) => setProduct(e.target.value)} required disabled={saving}><option value="" disabled>Selecciona el producto</option>{products.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name} ({p.unit})</option>)}</select></label>
      <label htmlFor={id + '-qty'}>Cantidad · disponible {available}<Input id={id + '-qty'} name="quantity" type="number" min="0.001" max={Math.min(available, 1000000)} step="0.001" required disabled={saving} /></label>
      <label htmlFor={id + '-note'}>Referencia del traslado<Input id={id + '-note'} name="note" maxLength={500} required disabled={saving} /></label>
      <p className="info-note">La salida y la entrada se guardan juntas con fecha de hoy. Para corregir un traslado, registra uno de regreso con su referencia; el historial se conserva.</p><div className="form-actions"><Button type="submit" disabled={saving || !available}>Confirmar transferencia recibida</Button></div>
    </form>}</section>}
    <section className="panel simple-panel"><h2>Historial de transferencias</h2><Button variant="outline" onClick={exportHistory} disabled={!state.transfers.length}>Exportar CSV</Button><Table><TableHeader><TableRow><TableHead>Fecha / referencia</TableHead><TableHead>Origen → destino</TableHead><TableHead>Producto</TableHead><TableHead>Cantidad</TableHead><TableHead>Responsable</TableHead></TableRow></TableHeader><TableBody>{state.transfers.map((t) => <TableRow key={t.id}><TableCell>{t.date}<br />{t.note}<br /><small>{t.id}</small></TableCell><TableCell>{warehouseName(t.origin)} → {warehouseName(t.destination)}</TableCell><TableCell>{productName(t.product)}</TableCell><TableCell>{t.quantity}</TableCell><TableCell>{t.actor}</TableCell></TableRow>)}{!state.transfers.length && <TableRow><TableCell colSpan={5}>No hay transferencias registradas.</TableCell></TableRow>}</TableBody></Table></section>
    </TabsContent>
    {can('Almacén') && <TabsContent value="nuevo">
    {can('Almacén') && <section className="panel form-panel"><h2>Nuevo almacén</h2><form className="record-form" onSubmit={(e) => { void submit(e, 'Almacén'); }}><label htmlFor={id + '-name'}>Nombre<Input id={id + '-name'} name="name" maxLength={150} required disabled={saving} /></label><label htmlFor={id + '-address'}>Dirección<Input id={id + '-address'} name="address" maxLength={500} disabled={saving} /></label><UbigeoPicker key={state.warehouses.length} disabled={saving} /><div className="form-actions"><Button type="submit" disabled={saving}>Crear almacén</Button></div></form></section>}
    </TabsContent>}
    </Tabs>
  </>;
}
