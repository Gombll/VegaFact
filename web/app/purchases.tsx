'use client';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { limaDate } from '@/lib/dashboard';
import { safeCsv } from '@/lib/operations';
import { DocumentActions } from './document-actions';
import type { Command, Snapshot } from './use-vega-state';
const money = (n: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(n);
type Line = { key: string; product: string; quantity: string; price: string };
const blank = (): Line => ({ key: crypto.randomUUID(), product: '', quantity: '1', price: '' });
export function Purchases({ state, command, saving, reload, notice }: { state: Snapshot; command: Command; saving: boolean; reload: () => Promise<void>; notice: (s: string) => void }) {
  const [tab, setTab] = useState('Compras'), [error, setError] = useState(''), [selected, setSelected] = useState(''), [editing, setEditing] = useState('');
  const [lines, setLines] = useState<Line[]>([]), [tax, setTax] = useState('0');
  const prefix = useId();
  const purchase = state.purchases.find((p) => p.id === selected);
  const supplier = state.suppliers.find((s) => s.id === editing);
  const pending = state.purchases.filter((p) => p.state === 'Registrada' && p.total - p.paid > 0.005);
  const debt = pending.reduce((sum, p) => sum + p.total - p.paid, 0);
  const overdue = pending.filter((p) => p.due < limaDate()).reduce((sum, p) => sum + p.total - p.paid, 0);
  const subtotal = lines.reduce((sum, l) => sum + Math.round(Number(l.quantity) * Math.round(Number(l.price) * 100)), 0) / 100;
  const setLine = (key: string, field: keyof Line, value: string) => setLines((all) => all.map((l) => l.key === key ? { ...l, [field]: value } : l));
  async function submit(event: React.SyntheticEvent<HTMLFormElement>, action: string) {
    event.preventDefault(); const form = event.currentTarget, data: Record<string, unknown> = Object.fromEntries(new FormData(form));
    if (action === 'Compra') { data.lines = lines.map(({ product, quantity, price }) => ({ product, quantity, price })); data.tax = tax; }
    setError('');
    try {
      await command(action, data); form.reset();
      if (action === 'Compra') { setLines([]); setTax('0'); }
      if (action === 'Proveedor') setEditing('');
      notice(action + ': operación guardada.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
  }
  function csv() {
    const rows = pending.map((p) => ({ compra: p.id, proveedor: p.supplier, comprobante: p.reference, fecha: p.date, vencimiento: p.due, total: p.total, pagado: p.paid, pendiente: Math.round((p.total - p.paid) * 100) / 100 }));
    const url = URL.createObjectURL(new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'cuentas-por-pagar.csv'; a.click(); URL.revokeObjectURL(url);
  }
  return <>
    <section className="panel simple-panel"><h2>Compras y cuentas por pagar</h2><p>Por pagar: <strong>{money(debt)}</strong> · Vencido: <strong>{money(overdue)}</strong></p><p>Registra productos recibidos en el almacén principal. Los servicios generan deuda y no modifican existencias.</p>
      <div className="form-actions">{['Compras', 'Nueva compra', 'Proveedores'].map((name) => <Button key={name} variant={tab === name ? 'default' : 'outline'} onClick={() => { setTab(name); setError(''); }} aria-pressed={tab === name}>{name}</Button>)}<Button variant="outline" onClick={csv} disabled={!pending.length}>Exportar cuentas por pagar</Button></div>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
    </section>
    {tab === 'Proveedores' && <>
      <section className="panel form-panel"><h2>{supplier ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
        <form key={editing || 'new'} className="record-form" onSubmit={(e) => { void submit(e, 'Proveedor'); }}>
          {supplier && <input type="hidden" name="target" value={supplier.id} />}
          <label htmlFor={prefix + '-doc'}>RUC o DNI<Input id={prefix + '-doc'} name="doc" required maxLength={11} pattern="[0-9]{8}([0-9]{3})?" defaultValue={supplier?.doc} disabled={saving} /></label>
          <label htmlFor={prefix + '-name'}>Razón social o nombre<Input id={prefix + '-name'} name="name" required maxLength={200} defaultValue={supplier?.name} disabled={saving} /></label>
          <label htmlFor={prefix + '-contact'}>Contacto<Input id={prefix + '-contact'} name="contact" maxLength={200} defaultValue={supplier?.contact} disabled={saving} /></label>
          <label htmlFor={prefix + '-email'}>Correo<Input id={prefix + '-email'} name="email" type="email" maxLength={254} defaultValue={supplier?.email} disabled={saving} /></label>
          <label htmlFor={prefix + '-address'}>Dirección<Input id={prefix + '-address'} name="address" maxLength={500} defaultValue={supplier?.address} disabled={saving} /></label>
          <div className="form-actions"><Button disabled={saving} type="submit">Guardar proveedor</Button>{supplier && <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing('')}>Cancelar edición</Button>}</div>
        </form>
      </section>
      <section className="panel table-panel"><Table><TableHeader><TableRow><TableHead>Proveedor</TableHead><TableHead>Documento</TableHead><TableHead>Contacto</TableHead><TableHead>Acciones</TableHead></TableRow></TableHeader><TableBody>{state.suppliers.map((s) => <TableRow key={s.id}><TableCell>{s.name}</TableCell><TableCell>{s.doc}</TableCell><TableCell>{s.contact || s.email || '—'}</TableCell><TableCell><Button variant="outline" disabled={saving} onClick={() => setEditing(s.id)}>Editar</Button></TableCell></TableRow>)}{!state.suppliers.length && <TableRow><TableCell colSpan={4}>Registra tu primer proveedor para ingresar una compra.</TableCell></TableRow>}</TableBody></Table></section>
    </>}
    {tab === 'Nueva compra' && <section className="panel form-panel"><h2>Registrar compra recibida</h2><p>Usa los costos netos de cada partida y el impuesto total del comprobante del proveedor. La recepción y la deuda se guardan juntas; registra los pagos después.</p>
      {!state.suppliers.length || !state.ops.products.length ? <p>Primero registra un proveedor y los productos o servicios en Inventario.</p> : <form className="record-form" onSubmit={(e) => { void submit(e, 'Compra'); }}>
        <label>Proveedor<select name="supplier" required disabled={saving} defaultValue=""><option value="" disabled>Selecciona un proveedor</option>{state.suppliers.map((s) => <option key={s.id} value={s.id}>{s.doc} · {s.name}</option>)}</select></label>
        <label htmlFor={prefix + '-ref'}>Comprobante del proveedor<Input id={prefix + '-ref'} name="reference" required maxLength={80} placeholder="F001-000123" disabled={saving} /></label>
        <label htmlFor={prefix + '-date'}>Fecha de compra<Input id={prefix + '-date'} name="date" type="date" required max={limaDate()} defaultValue={limaDate()} disabled={saving} /></label>
        <label htmlFor={prefix + '-due'}>Vencimiento<Input id={prefix + '-due'} name="due" type="date" required defaultValue={limaDate()} disabled={saving} /></label>
        <div className="purchase-lines"><h3>Partidas recibidas</h3>{lines.map((line, index) => <fieldset key={line.key} disabled={saving} className="purchase-line"><legend>Partida {index + 1}</legend>
          <label>Producto o servicio<select value={line.product} required onChange={(e) => setLine(line.key, 'product', e.target.value)}><option value="" disabled>Selecciona</option>{state.ops.products.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name} ({p.unit})</option>)}</select></label>
          <label htmlFor={prefix + '-qty-' + line.key}>Cantidad<Input id={prefix + '-qty-' + line.key} type="number" min="0.001" max="1000000" step="0.001" value={line.quantity} required onChange={(e) => setLine(line.key, 'quantity', e.target.value)} /></label>
          <label htmlFor={prefix + '-price-' + line.key}>Costo unitario sin impuesto<Input id={prefix + '-price-' + line.key} type="number" min="0" step="0.01" value={line.price} required onChange={(e) => setLine(line.key, 'price', e.target.value)} /></label>
          <Button type="button" variant="outline" onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}>Quitar partida {index + 1}</Button>
        </fieldset>)}<Button type="button" variant="outline" disabled={saving || lines.length >= 100} onClick={() => setLines((all) => [...all, blank()])}>Añadir partida</Button></div>
        <label htmlFor={prefix + '-tax'}>Impuesto total del comprobante<Input id={prefix + '-tax'} type="number" min="0" step="0.01" value={tax} required disabled={saving} onChange={(e) => setTax(e.target.value)} /></label>
        <label htmlFor={prefix + '-note'}>Observación<Input id={prefix + '-note'} name="note" maxLength={1000} disabled={saving} /></label>
        <p className="info-note" aria-live="polite">Subtotal: {money(subtotal)} · Total por pagar: <strong>{money(subtotal + Number(tax || 0))}</strong></p>
        <div className="form-actions"><Button type="submit" disabled={saving || !lines.length}>{saving ? 'Guardando…' : 'Registrar compra y recibir existencias'}</Button></div>
      </form>}
    </section>}
    {tab === 'Compras' && <>
      <section className="panel table-panel"><Table><TableHeader><TableRow><TableHead>Compra / proveedor</TableHead><TableHead>Comprobante</TableHead><TableHead>Vencimiento</TableHead><TableHead>Total</TableHead><TableHead>Pendiente</TableHead><TableHead>Estado</TableHead><TableHead>Detalle</TableHead></TableRow></TableHeader><TableBody>{state.purchases.map((p) => <TableRow key={p.id}><TableCell>{p.id}<br />{p.supplier}</TableCell><TableCell>{p.reference}</TableCell><TableCell>{p.due}</TableCell><TableCell>{money(p.total)}</TableCell><TableCell>{money(p.state === 'Anulada' ? 0 : p.total - p.paid)}</TableCell><TableCell>{p.state === 'Anulada' ? 'Anulada' : p.paid >= p.total ? 'Pagada' : p.due < limaDate() ? 'Vencida' : p.paid ? 'Pago parcial' : 'Pendiente'}</TableCell><TableCell><Button variant="outline" onClick={() => setSelected(p.id)}>Ver compra</Button></TableCell></TableRow>)}{!state.purchases.length && <TableRow><TableCell colSpan={7}>Todavía no hay compras. Registra una compra recibida para ingresar existencias y su saldo.</TableCell></TableRow>}</TableBody></Table></section>
      {purchase && <section className="panel form-panel"><h2>{purchase.id} · {purchase.supplier}</h2><p>{purchase.reference} · {purchase.date} · Total {money(purchase.total)} · Pagado {money(purchase.paid)}</p><p>{purchase.note}{purchase.cancelReason ? ' · Anulación: ' + purchase.cancelReason : ''}</p>
        <Table><TableHeader><TableRow><TableHead>Partida</TableHead><TableHead>Cantidad</TableHead><TableHead>Costo</TableHead><TableHead>Total neto</TableHead></TableRow></TableHeader><TableBody>{state.purchaseLines.filter((l) => l.purchase === purchase.id).map((l) => <TableRow key={l.id}><TableCell>{l.description}</TableCell><TableCell>{l.quantity}</TableCell><TableCell>{money(l.price)}</TableCell><TableCell>{money(l.total)}</TableCell></TableRow>)}</TableBody></Table>
        <DocumentActions kind="purchase" sourceId={purchase.id} documents={state.documents} onSaved={reload} onError={setError} />
        {purchase.state === 'Registrada' && purchase.total > purchase.paid && <form key={purchase.id} className="record-form" onSubmit={(e) => { void submit(e, 'Pago a proveedor'); }}><h3>Registrar pago realizado</h3><input type="hidden" name="purchase" value={purchase.id} />
          <label htmlFor={prefix + '-amount'}>Importe<Input id={prefix + '-amount'} name="amount" type="number" min="0.01" step="0.01" max={((purchase.total - purchase.paid) + 0.00001).toFixed(2)} required disabled={saving} /></label>
          <label htmlFor={prefix + '-pay-date'}>Fecha<Input id={prefix + '-pay-date'} name="date" type="date" min={purchase.date} max={limaDate()} defaultValue={limaDate()} required disabled={saving} /></label>
          <label>Medio<select name="method" required disabled={saving}>{['Transferencia', 'Efectivo', 'Tarjeta', 'Yape/Plin'].map((m) => <option key={m}>{m}</option>)}</select></label>
          <label htmlFor={prefix + '-pay-ref'}>Referencia del pago<Input id={prefix + '-pay-ref'} name="reference" maxLength={300} disabled={saving} /></label>
          <p className="info-note">El efectivo requiere caja abierta de hoy y saldo suficiente. Para otros medios indica la referencia de la operación. El sistema no envía dinero al proveedor.</p><div className="form-actions"><Button type="submit" disabled={saving}>Guardar pago</Button></div>
        </form>}
        <h3>Pagos registrados</h3>{state.purchasePayments.filter((p) => p.purchase === purchase.id).map((p) => <div key={p.id} className="purchase-payment"><p>{p.date} · {money(p.amount)} · {p.method} · {p.reference || 'Sin referencia'}</p><DocumentActions kind="purchase-payment" sourceId={p.id} documents={state.documents} onSaved={reload} onError={setError} /></div>)}{!purchase.paid && <p>Sin pagos registrados.</p>}
        {purchase.state === 'Registrada' && !purchase.paid && <details><summary>Anular compra sin pagos</summary><form className="record-form" onSubmit={(e) => { void submit(e, 'Anular compra'); }}><input type="hidden" name="purchase" value={purchase.id} /><label htmlFor={prefix + '-reason'}>Motivo<Input id={prefix + '-reason'} name="reason" maxLength={1000} required disabled={saving} /></label><label><input type="checkbox" name="returned" required disabled={saving} /> Confirmo que las existencias se devolvieron al proveedor o que solo se registraron servicios.</label><p>Se descontarán las existencias recibidas y se conservará el historial de la compra anulada.</p><div className="form-actions"><Button type="submit" variant="outline" disabled={saving}>Anular compra y retirar existencias</Button></div></form></details>}
      </section>}
    </>}
  </>;
}
