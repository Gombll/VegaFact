'use client';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { limaDate } from '@/lib/dashboard';
import { safeCsv } from '@/lib/operations';
import { DocumentActions } from './document-actions';
import type { Command, Snapshot } from './use-vega-state';
const money = (n: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(n);
const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
type Line = { key: string; product: string; quantity: string; price: string; orderLine?: string };
const blank = (): Line => ({ key: crypto.randomUUID(), product: '', quantity: '1', price: '' });
type Purchase = Snapshot['purchases'][number];
/** What is still owed to the supplier (negative: the supplier owes the company). */
const balance = (p: Purchase) => r2(p.total - p.returned - p.paid + p.refunded);

function LinesEditor({ lines, setLines, products, saving, prefix, fixed }: { lines: Line[]; setLines: (fn: (all: Line[]) => Line[]) => void; products: Snapshot['ops']['products']; saving: boolean; prefix: string; fixed?: boolean }) {
  const setLine = (key: string, field: keyof Line, value: string) => setLines((all) => all.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  return <div className="purchase-lines"><h3>Partidas</h3>{lines.map((line, index) => <fieldset key={line.key} disabled={saving} className="purchase-line"><legend>Partida {index + 1}</legend>
    <label>Producto o servicio<select value={line.product} required disabled={fixed} onChange={(e) => setLine(line.key, 'product', e.target.value)}><option value="" disabled>Selecciona</option>{products.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name} ({p.unit})</option>)}</select></label>
    <label htmlFor={prefix + '-qty-' + line.key}>Cantidad<Input id={prefix + '-qty-' + line.key} type="number" min="0.001" max="1000000" step="0.001" value={line.quantity} required onChange={(e) => setLine(line.key, 'quantity', e.target.value)} /></label>
    <label htmlFor={prefix + '-price-' + line.key}>Costo unitario sin impuesto<Input id={prefix + '-price-' + line.key} type="number" min="0" step="0.01" value={line.price} required onChange={(e) => setLine(line.key, 'price', e.target.value)} /></label>
    <Button type="button" variant="outline" onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}>Quitar partida {index + 1}</Button>
  </fieldset>)}{!fixed && <Button type="button" variant="outline" disabled={saving || lines.length >= 100} onClick={() => setLines((all) => [...all, blank()])}>Añadir partida</Button>}</div>;
}

export function Purchases({ state, command, saving, reload, notice }: { state: Snapshot; command: Command; saving: boolean; reload: () => Promise<void>; notice: (s: string) => void }) {
  const [tab, setTab] = useState('Compras'), [error, setError] = useState(''), [selected, setSelected] = useState(''), [editing, setEditing] = useState('');
  const [lines, setLines] = useState<Line[]>([]), [tax, setTax] = useState('0'), [receiving, setReceiving] = useState('');
  const [orderLines, setOrderLines] = useState<Line[]>([]), [orderView, setOrderView] = useState(''), [priceProduct, setPriceProduct] = useState('');
  const [returning, setReturning] = useState<Record<string, string>>({});
  const prefix = useId();
  const purchase = state.purchases.find((p) => p.id === selected);
  const supplier = state.suppliers.find((s) => s.id === editing);
  const order = state.purchaseOrders.find((o) => o.id === orderView), receivingOrder = state.purchaseOrders.find((o) => o.id === receiving);
  const pending = state.purchases.filter((p) => p.state === 'Registrada' && balance(p) > 0.005);
  const debt = pending.reduce((sum, p) => sum + balance(p), 0);
  const overdue = pending.filter((p) => p.due < limaDate()).reduce((sum, p) => sum + balance(p), 0);
  const credit = state.purchases.filter((p) => p.state === 'Registrada' && balance(p) < -0.005).reduce((sum, p) => sum - balance(p), 0);
  const subtotal = lines.reduce((sum, l) => sum + Math.round(Number(l.quantity) * Math.round(Number(l.price) * 100)), 0) / 100;
  const orderTotal = orderLines.reduce((sum, l) => sum + Math.round(Number(l.quantity) * Math.round(Number(l.price) * 100)), 0) / 100;
  const linesOf = (id: string) => state.purchaseOrderLines.filter((l) => l.order === id);

  async function submit(event: React.SyntheticEvent<HTMLFormElement>, action: string, extra: Record<string, unknown> = {}) {
    event.preventDefault(); const form = event.currentTarget, data: Record<string, unknown> = { ...Object.fromEntries(new FormData(form)), ...extra };
    if (action === 'Compra') { data.lines = lines.map(({ product, quantity, price, orderLine }) => ({ product, quantity, price, orderLine })); data.tax = tax; if (receiving) { data.order = receiving; data.supplier = receivingOrder?.supplierId; } }
    if (action === 'Orden de compra') data.lines = orderLines.map(({ product, quantity, price }) => ({ product, quantity, price }));
    setError('');
    try {
      await command(action, data); form.reset();
      if (action === 'Compra') { setLines([]); setTax('0'); setReceiving(''); setTab('Compras'); }
      if (action === 'Orden de compra') setOrderLines([]);
      if (action === 'Devolución a proveedor') setReturning({});
      if (action === 'Proveedor') setEditing('');
      notice(action + ': operación guardada.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
  }
  function receive(id: string) {
    setReceiving(id);
    setLines(linesOf(id).filter((l) => l.quantity - l.received > 0.0005).map((l) => ({ key: crypto.randomUUID(), product: l.product, quantity: String(r3(l.quantity - l.received)), price: String(l.price), orderLine: l.id })));
    setTab('Nueva compra'); setError('');
  }
  function csv() {
    const rows = pending.map((p) => ({ compra: p.id, proveedor: p.supplier, comprobante: p.reference, fecha: p.date, vencimiento: p.due, total: p.total, devuelto: p.returned, pagado: p.paid, pendiente: balance(p) }));
    const url = URL.createObjectURL(new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'cuentas-por-pagar.csv'; a.click(); URL.revokeObjectURL(url);
  }
  // Price history: received lines of purchases that were not cancelled, newest first.
  const priceRows = state.purchaseLines
    .filter((l) => l.product === priceProduct)
    .map((l) => ({ line: l, purchase: state.purchases.find((p) => p.id === l.purchase)! }))
    .filter((x) => x.purchase && x.purchase.state === 'Registrada')
    .sort((a, b) => b.purchase.date.localeCompare(a.purchase.date));
  const priceQty = priceRows.reduce((n, x) => n + x.line.quantity, 0);
  const average = priceQty ? priceRows.reduce((n, x) => n + x.line.quantity * x.line.price, 0) / priceQty : 0;

  return <>
    <section className="panel simple-panel"><h2>Compras y cuentas por pagar</h2><p>Por pagar: <strong>{money(debt)}</strong> · Vencido: <strong>{money(overdue)}</strong>{credit > 0.005 && <> · Saldo a favor por cobrar a proveedores: <strong>{money(credit)}</strong></>}</p><p>Las órdenes de compra se reciben en una o varias entregas; cada recepción ingresa existencias al almacén principal y genera su deuda.</p>
      <div className="form-actions"><Button variant="outline" onClick={csv} disabled={!pending.length}>Exportar cuentas por pagar</Button><Button onClick={() => { setTab('Nueva compra'); setError(''); if (!receiving) setLines([]); }}>Nueva compra</Button></div>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
    </section>
    <Tabs value={tab} onValueChange={(value) => { setTab(String(value)); setError(''); }}>
      <TabsList>{['Compras', 'Órdenes', 'Proveedores', 'Precios'].map((name) => <TabsTrigger key={name} value={name}>{name}</TabsTrigger>)}</TabsList>
    </Tabs>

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

    {tab === 'Órdenes' && <>
      <section className="panel form-panel"><h2>Nueva orden de compra</h2><p>Registra lo pedido al proveedor. No ingresa existencias ni genera deuda hasta que lo recibas.</p>
        {!state.suppliers.length || !state.ops.products.length ? <p>Primero registra un proveedor y los productos en Inventario.</p> : <form className="record-form" onSubmit={(e) => { void submit(e, 'Orden de compra'); }}>
          <label>Proveedor<select name="supplier" required disabled={saving} defaultValue=""><option value="" disabled>Selecciona un proveedor</option>{state.suppliers.map((s) => <option key={s.id} value={s.id}>{s.doc} · {s.name}</option>)}</select></label>
          <label htmlFor={prefix + '-odate'}>Fecha<Input id={prefix + '-odate'} name="date" type="date" required max={limaDate()} defaultValue={limaDate()} disabled={saving} /></label>
          <label htmlFor={prefix + '-oexp'}>Entrega esperada<Input id={prefix + '-oexp'} name="expected" type="date" required defaultValue={limaDate()} disabled={saving} /></label>
          <label htmlFor={prefix + '-onote'}>Observación<Input id={prefix + '-onote'} name="note" maxLength={1000} disabled={saving} /></label>
          <LinesEditor lines={orderLines} setLines={setOrderLines} products={state.ops.products} saving={saving} prefix={prefix + '-o'} />
          <p className="info-note" aria-live="polite">Total estimado sin impuesto: <strong>{money(orderTotal)}</strong></p>
          <div className="form-actions"><Button type="submit" disabled={saving || !orderLines.length}>Guardar orden</Button></div>
        </form>}
      </section>
      <section className="panel table-panel"><Table><TableHeader><TableRow><TableHead>Orden / proveedor</TableHead><TableHead>Fecha</TableHead><TableHead>Entrega esperada</TableHead><TableHead>Recibido</TableHead><TableHead>Estado</TableHead><TableHead>Detalle</TableHead></TableRow></TableHeader><TableBody>{state.purchaseOrders.map((o) => { const ls = linesOf(o.id), ordered = ls.reduce((n, l) => n + l.quantity, 0), got = ls.reduce((n, l) => n + l.received, 0); return <TableRow key={o.id}><TableCell>{o.id}<br />{o.supplier}</TableCell><TableCell>{o.date}</TableCell><TableCell>{o.expected}{['Abierta', 'Parcial'].includes(o.state) && o.expected < limaDate() ? ' · atrasada' : ''}</TableCell><TableCell>{r3(got)} de {r3(ordered)}</TableCell><TableCell>{o.state}</TableCell><TableCell><Button variant="outline" onClick={() => setOrderView(o.id)}>Ver orden</Button></TableCell></TableRow>; })}{!state.purchaseOrders.length && <TableRow><TableCell colSpan={6}>Todavía no hay órdenes de compra.</TableCell></TableRow>}</TableBody></Table></section>
      {order && <section className="panel form-panel"><h2>{order.id} · {order.supplier}</h2><p>{order.date} · Entrega esperada {order.expected} · {order.state}{order.note ? ' · ' + order.note : ''}{order.closeReason ? ' · ' + order.closeReason : ''}</p>
        <Table><TableHeader><TableRow><TableHead>Producto</TableHead><TableHead>Pedido</TableHead><TableHead>Recibido</TableHead><TableHead>Pendiente</TableHead><TableHead>Costo pactado</TableHead></TableRow></TableHeader><TableBody>{linesOf(order.id).map((l) => <TableRow key={l.id}><TableCell>{l.description}</TableCell><TableCell>{l.quantity}</TableCell><TableCell>{l.received}</TableCell><TableCell>{r3(Math.max(0, l.quantity - l.received))}</TableCell><TableCell>{money(l.price)}</TableCell></TableRow>)}</TableBody></Table>
        <p>Recepciones: {state.purchases.filter((p) => p.orderId === order.id).map((p) => `${p.reference} (${p.date}${p.state === 'Anulada' ? ', anulada' : ''})`).join(' · ') || 'ninguna todavía'}</p>
        {['Abierta', 'Parcial'].includes(order.state) && <div className="form-actions"><Button disabled={saving} onClick={() => receive(order.id)}>Registrar recepción</Button></div>}
        {['Abierta', 'Parcial'].includes(order.state) && <details><summary>{order.state === 'Abierta' ? 'Anular orden' : 'Cerrar con pendientes'}</summary><form className="record-form" onSubmit={(e) => { void submit(e, order.state === 'Abierta' ? 'Anular orden' : 'Cerrar orden', { order: order.id }); }}><label htmlFor={prefix + '-oreason'}>Motivo<Input id={prefix + '-oreason'} name="reason" maxLength={1000} required disabled={saving} /></label><p className="info-note">{order.state === 'Abierta' ? 'La orden queda anulada; no se recibió nada.' : 'Lo pendiente deja de esperarse; lo recibido se conserva.'}</p><div className="form-actions"><Button type="submit" variant="outline" disabled={saving}>{order.state === 'Abierta' ? 'Anular orden' : 'Cerrar orden'}</Button></div></form></details>}
      </section>}
    </>}

    {tab === 'Nueva compra' && <section className="panel form-panel"><h2>{receivingOrder ? `Recepción de la orden ${receivingOrder.id}` : 'Registrar compra recibida'}</h2><p>{receivingOrder ? `Proveedor ${receivingOrder.supplier}. Ajusta las cantidades a lo que llegó y el costo al del comprobante; no puedes superar lo pendiente.` : 'Usa los costos netos de cada partida y el impuesto total del comprobante del proveedor. La recepción y la deuda se guardan juntas; registra los pagos después.'}</p>
      {!state.suppliers.length || !state.ops.products.length ? <p>Primero registra un proveedor y los productos o servicios en Inventario.</p> : <form key={receiving || 'free'} className="record-form" onSubmit={(e) => { void submit(e, 'Compra'); }}>
        {receivingOrder ? <p className="info-note">Proveedor: <strong>{receivingOrder.supplier}</strong> <Button type="button" variant="link" onClick={() => { setReceiving(''); setLines([]); }}>Registrar una compra sin orden</Button></p> : <label>Proveedor<select name="supplier" required disabled={saving} defaultValue=""><option value="" disabled>Selecciona un proveedor</option>{state.suppliers.map((s) => <option key={s.id} value={s.id}>{s.doc} · {s.name}</option>)}</select></label>}
        <label htmlFor={prefix + '-ref'}>Comprobante del proveedor<Input id={prefix + '-ref'} name="reference" required maxLength={80} placeholder="F001-000123" disabled={saving} /></label>
        <label htmlFor={prefix + '-date'}>Fecha de recepción<Input id={prefix + '-date'} name="date" type="date" required max={limaDate()} defaultValue={limaDate()} disabled={saving} /></label>
        <label htmlFor={prefix + '-due'}>Vencimiento<Input id={prefix + '-due'} name="due" type="date" required defaultValue={limaDate()} disabled={saving} /></label>
        {state.warehouses.length > 1 && <label>Almacén de recepción<select name="warehouse" defaultValue="main" disabled={saving}>{state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
        <LinesEditor lines={lines} setLines={setLines} products={state.ops.products} saving={saving} prefix={prefix} fixed={!!receivingOrder} />
        <label htmlFor={prefix + '-tax'}>Impuesto total del comprobante<Input id={prefix + '-tax'} type="number" min="0" step="0.01" value={tax} required disabled={saving} onChange={(e) => setTax(e.target.value)} /></label>
        <label htmlFor={prefix + '-note'}>Observación<Input id={prefix + '-note'} name="note" maxLength={1000} disabled={saving} /></label>
        <p className="info-note" aria-live="polite">Subtotal: {money(subtotal)} · Total por pagar: <strong>{money(subtotal + Number(tax || 0))}</strong></p>
        <div className="form-actions"><Button type="submit" disabled={saving || !lines.length}>{saving ? 'Guardando…' : 'Registrar compra y recibir existencias'}</Button></div>
      </form>}
    </section>}

    {tab === 'Precios' && <section className="panel form-panel"><h2>Historial de precios de compra</h2><p>Costos netos por unidad de las compras vigentes, de la más reciente a la más antigua.</p>
      <label>Producto<select value={priceProduct} onChange={(e) => setPriceProduct(e.target.value)}><option value="">Selecciona un producto</option>{state.ops.products.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}</select></label>
      {priceProduct && (priceRows.length ? <>
        <p className="info-note">Último costo: <strong>{money(priceRows[0].line.price)}</strong> · Promedio ponderado: <strong>{money(average)}</strong> · Mínimo {money(Math.min(...priceRows.map((x) => x.line.price)))} · Máximo {money(Math.max(...priceRows.map((x) => x.line.price)))}{priceRows.length > 1 && priceRows[1].line.price > 0 ? ` · Variación frente a la compra anterior: ${(((priceRows[0].line.price - priceRows[1].line.price) / priceRows[1].line.price) * 100).toFixed(1)} %` : ''}</p>
        <Table><TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Proveedor</TableHead><TableHead>Comprobante</TableHead><TableHead>Cantidad</TableHead><TableHead>Costo unitario</TableHead></TableRow></TableHeader><TableBody>{priceRows.map(({ line, purchase: p }) => <TableRow key={line.id}><TableCell>{p.date}</TableCell><TableCell>{p.supplier}</TableCell><TableCell>{p.reference}</TableCell><TableCell>{line.quantity}</TableCell><TableCell>{money(line.price)}</TableCell></TableRow>)}</TableBody></Table>
      </> : <p>No hay compras vigentes de este producto.</p>)}
    </section>}

    {tab === 'Compras' && <>
      <section className="panel table-panel"><Table><TableHeader><TableRow><TableHead>Compra / proveedor</TableHead><TableHead>Comprobante</TableHead><TableHead>Vencimiento</TableHead><TableHead>Total</TableHead><TableHead>Pendiente</TableHead><TableHead>Estado</TableHead><TableHead>Detalle</TableHead></TableRow></TableHeader><TableBody>{state.purchases.map((p) => { const b = balance(p); return <TableRow key={p.id}><TableCell>{p.id}<br />{p.supplier}</TableCell><TableCell>{p.reference}</TableCell><TableCell>{p.due}</TableCell><TableCell>{money(p.total)}{p.returned ? <small> · devuelto {money(p.returned)}</small> : null}</TableCell><TableCell>{money(p.state === 'Anulada' ? 0 : Math.max(0, b))}</TableCell><TableCell>{p.state === 'Anulada' ? 'Anulada' : b < -0.005 ? 'Saldo a favor' : b <= 0.005 ? 'Pagada' : p.due < limaDate() ? 'Vencida' : p.paid ? 'Pago parcial' : 'Pendiente'}</TableCell><TableCell><Button variant="outline" onClick={() => { setSelected(p.id); setReturning({}); }}>Ver compra</Button></TableCell></TableRow>; })}{!state.purchases.length && <TableRow><TableCell colSpan={7}>Todavía no hay compras. Registra una compra recibida para ingresar existencias y su saldo.</TableCell></TableRow>}</TableBody></Table></section>
      {purchase && (() => { const b = balance(purchase), purchaseLines = state.purchaseLines.filter((l) => l.purchase === purchase.id), returnable = purchaseLines.filter((l) => l.quantity - l.returned > 0.0005); return <section className="panel form-panel"><h2>{purchase.id} · {purchase.supplier}</h2><p>{purchase.reference} · {purchase.date} · Total {money(purchase.total)}{purchase.returned ? ` · Devuelto ${money(purchase.returned)}` : ''} · Pagado {money(purchase.paid)}{purchase.refunded ? ` · Reembolsado ${money(purchase.refunded)}` : ''}{purchase.orderId ? ` · Orden ${purchase.orderId}` : ''}</p><p>{purchase.note}{purchase.cancelReason ? ' · Anulación: ' + purchase.cancelReason : ''}</p>
        <Table><TableHeader><TableRow><TableHead>Partida</TableHead><TableHead>Cantidad</TableHead><TableHead>Devuelto</TableHead><TableHead>Costo</TableHead><TableHead>Total neto</TableHead></TableRow></TableHeader><TableBody>{purchaseLines.map((l) => <TableRow key={l.id}><TableCell>{l.description}</TableCell><TableCell>{l.quantity}</TableCell><TableCell>{l.returned || '—'}</TableCell><TableCell>{money(l.price)}</TableCell><TableCell>{money(l.total)}</TableCell></TableRow>)}</TableBody></Table>
        <DocumentActions kind="purchase" sourceId={purchase.id} documents={state.documents} onSaved={reload} onError={setError} />
        {purchase.state === 'Registrada' && b > 0.005 && <form key={purchase.id} className="record-form" onSubmit={(e) => { void submit(e, 'Pago a proveedor'); }}><h3>Registrar pago realizado</h3><input type="hidden" name="purchase" value={purchase.id} />
          <label htmlFor={prefix + '-amount'}>Importe<Input id={prefix + '-amount'} name="amount" type="number" min="0.01" step="0.01" max={(b + 0.00001).toFixed(2)} required disabled={saving} /></label>
          <label htmlFor={prefix + '-pay-date'}>Fecha<Input id={prefix + '-pay-date'} name="date" type="date" min={purchase.date} max={limaDate()} defaultValue={limaDate()} required disabled={saving} /></label>
          <label>Medio<select name="method" required disabled={saving}>{['Transferencia', 'Efectivo', 'Tarjeta', 'Yape/Plin'].map((m) => <option key={m}>{m}</option>)}</select></label>
          <label htmlFor={prefix + '-pay-ref'}>Referencia del pago<Input id={prefix + '-pay-ref'} name="reference" maxLength={300} disabled={saving} /></label>
          <p className="info-note">El efectivo requiere caja abierta de hoy y saldo suficiente. Para otros medios indica la referencia de la operación. El sistema no envía dinero al proveedor.</p><div className="form-actions"><Button type="submit" disabled={saving}>Guardar pago</Button></div>
        </form>}
        {purchase.state === 'Registrada' && b < -0.005 && <form key={purchase.id + '-refund'} className="record-form" onSubmit={(e) => { void submit(e, 'Reembolso de proveedor'); }}><h3>Registrar reembolso recibido · saldo a favor {money(-b)}</h3><input type="hidden" name="purchase" value={purchase.id} />
          <label htmlFor={prefix + '-ref-amount'}>Importe<Input id={prefix + '-ref-amount'} name="amount" type="number" min="0.01" step="0.01" max={(-b + 0.00001).toFixed(2)} defaultValue={(-b).toFixed(2)} required disabled={saving} /></label>
          <label htmlFor={prefix + '-ref-date'}>Fecha<Input id={prefix + '-ref-date'} name="date" type="date" min={purchase.date} max={limaDate()} defaultValue={limaDate()} required disabled={saving} /></label>
          <label>Medio<select name="method" required disabled={saving}>{['Transferencia', 'Efectivo', 'Tarjeta', 'Yape/Plin'].map((m) => <option key={m}>{m}</option>)}</select></label>
          <label htmlFor={prefix + '-ref-ref'}>Referencia (nota de crédito, operación)<Input id={prefix + '-ref-ref'} name="reference" maxLength={300} disabled={saving} /></label>
          <p className="info-note">Un reembolso en efectivo entra a la caja abierta de hoy.</p><div className="form-actions"><Button type="submit" disabled={saving}>Guardar reembolso</Button></div>
        </form>}
        <h3>Pagos y reembolsos</h3>{state.purchasePayments.filter((p) => p.purchase === purchase.id).map((p) => <div key={p.id} className="purchase-payment"><p>Pago · {p.date} · {money(p.amount)} · {p.method} · {p.reference || 'Sin referencia'}</p><DocumentActions kind="purchase-payment" sourceId={p.id} documents={state.documents} onSaved={reload} onError={setError} /></div>)}{state.supplierRefunds.filter((r) => r.purchase === purchase.id).map((r) => <p key={r.id}>Reembolso · {r.date} · {money(r.amount)} · {r.method} · {r.reference || 'Sin referencia'}</p>)}{!purchase.paid && <p>Sin pagos registrados.</p>}
        {state.purchaseReturns.some((r) => r.purchase === purchase.id) && <><h3>Devoluciones</h3>{state.purchaseReturns.filter((r) => r.purchase === purchase.id).map((r) => <p key={r.id}>{r.date} · {money(r.total)} · {r.reason} · {r.actor}</p>)}</>}
        {purchase.state === 'Registrada' && returnable.length > 0 && <details><summary>Devolver productos al proveedor</summary><form className="record-form" onSubmit={(e) => { void submit(e, 'Devolución a proveedor', { purchase: purchase.id, lines: Object.entries(returning).filter(([, q]) => Number(q) > 0).map(([line, quantity]) => ({ line, quantity })) }); }}>
          {returnable.map((l) => <label key={l.id} htmlFor={prefix + '-ret-' + l.id}>{l.description} · disponible {r3(l.quantity - l.returned)}<Input id={prefix + '-ret-' + l.id} type="number" min="0" max={r3(l.quantity - l.returned)} step="0.001" value={returning[l.id] ?? ''} onChange={(e) => setReturning((all) => ({ ...all, [l.id]: e.target.value }))} disabled={saving} /></label>)}
          <label htmlFor={prefix + '-ret-date'}>Fecha<Input id={prefix + '-ret-date'} name="date" type="date" min={purchase.date} max={limaDate()} defaultValue={limaDate()} required disabled={saving} /></label>
          <label htmlFor={prefix + '-ret-reason'}>Motivo<Input id={prefix + '-ret-reason'} name="reason" maxLength={1000} required disabled={saving} /></label>
          <p className="info-note">Retira las existencias y reduce la deuda por su costo más la parte proporcional del impuesto. Si la compra ya estaba pagada, queda un saldo a favor que el proveedor debe reembolsar.</p>
          <div className="form-actions"><Button type="submit" variant="outline" disabled={saving || !Object.values(returning).some((q) => Number(q) > 0)}>Registrar devolución</Button></div>
        </form></details>}
        {purchase.state === 'Registrada' && !purchase.paid && !purchase.returned && <details><summary>Anular compra sin pagos</summary><form className="record-form" onSubmit={(e) => { void submit(e, 'Anular compra'); }}><input type="hidden" name="purchase" value={purchase.id} /><label htmlFor={prefix + '-reason'}>Motivo<Input id={prefix + '-reason'} name="reason" maxLength={1000} required disabled={saving} /></label><label><input type="checkbox" name="returned" required disabled={saving} /> Confirmo que las existencias se devolvieron al proveedor o que solo se registraron servicios.</label><p>Se descontarán las existencias recibidas y se conservará el historial de la compra anulada.{purchase.orderId ? ' La orden de compra vuelve a esperar lo recibido en esta recepción.' : ''}</p><div className="form-actions"><Button type="submit" variant="outline" disabled={saving}>Anular compra y retirar existencias</Button></div></form></details>}
      </section>; })()}
    </>}
  </>;
}
