'use client';
import { useId, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { limaDate } from '@/lib/dashboard';
import type { Snapshot, Command } from './use-vega-state';

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Physical count of one warehouse: only the products given a counted quantity are adjusted. */
export function InventoryCount({ state, command, saving, notice }: { state: Snapshot; command: Command; saving: boolean; notice: (text: string) => void }) {
  const [warehouse, setWarehouse] = useState('main'), [counted, setCounted] = useState<Record<string, string>>({}), [error, setError] = useState(''), [view, setView] = useState('');
  const id = useId(), can = state.actions.includes('Conteo físico');
  const products = state.ops.products.filter((p) => p.kind !== 'Servicio');
  const expected = (product: string, where = warehouse) => state.warehouseStock.find((s) => s.warehouse === where && s.product === product)?.quantity || 0;
  const warehouseName = (key: string) => state.warehouses.find((w) => w.id === key)?.name || key;
  const productName = (key: string) => state.ops.products.find((p) => p.id === key)?.name || key;
  const entered = Object.entries(counted).filter(([, v]) => v.trim() !== '');
  const differences = entered.filter(([product, v]) => r3(Number(v) - expected(product)) !== 0).length;
  const shown = state.inventoryCounts.find((c) => c.id === view);

  async function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setError('');
    try {
      await command('Conteo físico', { ...data, warehouse, lines: entered.map(([product, value]) => ({ product, counted: value })) });
      setCounted({});
      notice('Conteo físico guardado. Las diferencias se ajustaron en ' + warehouseName(warehouse) + '.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el conteo.');
    }
  }

  return <>
    {can && <section className="panel operation-panel"><header className="operation-panel-heading"><ClipboardCheck aria-hidden="true" /><div><h2>Conteo físico</h2><p>Registra lo que hay realmente en un almacén. Las diferencias con el sistema se ajustan solo en ese almacén y quedan en el kardex con la referencia del conteo.</p></div></header>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      <form className="record-form" onSubmit={(e) => { void submit(e); }}>
        <label>Almacén<select value={warehouse} onChange={(e) => { setWarehouse(e.target.value); setCounted({}); }} disabled={saving}>{state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        <label htmlFor={id + '-date'}>Fecha del conteo<Input id={id + '-date'} name="date" type="date" max={limaDate()} defaultValue={limaDate()} required disabled={saving} /></label>
        <label htmlFor={id + '-note'}>Observación<Input id={id + '-note'} name="note" maxLength={1000} disabled={saving} /></label>
        <div className="count-table">
          <Table><TableHeader><TableRow><TableHead>Producto</TableHead><TableHead>Sistema</TableHead><TableHead>Contado</TableHead><TableHead>Diferencia</TableHead></TableRow></TableHeader><TableBody>{products.map((p) => {
            const value = counted[p.id] ?? '', difference = value.trim() === '' ? null : r3(Number(value) - expected(p.id));
            return <TableRow key={p.id}><TableCell>{p.id} · {p.name} ({p.unit})</TableCell><TableCell>{expected(p.id)}</TableCell><TableCell><Input aria-label={'Cantidad contada de ' + p.name} type="number" min="0" step="0.001" value={value} onChange={(e) => setCounted((all) => ({ ...all, [p.id]: e.target.value }))} disabled={saving} /></TableCell><TableCell className={difference ? (difference < 0 ? 'count-short' : 'count-over') : ''}>{difference === null ? '—' : difference > 0 ? '+' + difference : difference}</TableCell></TableRow>;
          })}</TableBody></Table>
        </div>
        <p className="info-note" aria-live="polite">{entered.length} productos contados · {differences} con diferencia. Los productos sin cantidad no se modifican.</p>
        <div className="form-actions"><Button type="submit" disabled={saving || !entered.length}>Guardar conteo y ajustar diferencias</Button></div>
      </form>
    </section>}
    <section className="panel simple-panel"><h2>Conteos registrados</h2>
      <Table><TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Almacén</TableHead><TableHead>Productos / diferencias</TableHead><TableHead>Responsable</TableHead><TableHead /></TableRow></TableHeader><TableBody>{state.inventoryCounts.map((c) => { const lines = state.inventoryCountLines.filter((l) => l.count === c.id); return <TableRow key={c.id}><TableCell>{c.date}{c.note ? <small> · {c.note}</small> : null}</TableCell><TableCell>{warehouseName(c.warehouse)}</TableCell><TableCell>{lines.length} / {lines.filter((l) => l.difference).length}</TableCell><TableCell>{c.actor}</TableCell><TableCell><Button variant="outline" size="sm" onClick={() => setView(view === c.id ? '' : c.id)}>{view === c.id ? 'Ocultar' : 'Ver detalle'}</Button></TableCell></TableRow>; })}{!state.inventoryCounts.length && <TableRow><TableCell colSpan={5}>Todavía no hay conteos físicos.</TableCell></TableRow>}</TableBody></Table>
      {shown && <Table><TableHeader><TableRow><TableHead>Producto</TableHead><TableHead>Sistema</TableHead><TableHead>Contado</TableHead><TableHead>Diferencia</TableHead></TableRow></TableHeader><TableBody>{state.inventoryCountLines.filter((l) => l.count === shown.id).map((l) => <TableRow key={l.id}><TableCell>{productName(l.product)}</TableCell><TableCell>{l.expected}</TableCell><TableCell>{l.counted}</TableCell><TableCell>{l.difference > 0 ? '+' + l.difference : l.difference}</TableCell></TableRow>)}</TableBody></Table>}
    </section>
  </>;
}
