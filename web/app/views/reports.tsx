'use client';
import { useEffect, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { balance } from '@/lib/operations';
import { limaDate } from '@/lib/dashboard';
import { workbook } from '@/lib/xlsx';
import type { Cell } from '@/lib/xlsx';
import type { Report } from '@/server/reports';
import { money, Rows, DownloadRows } from './shared';
import type { ViewContext } from './shared';

const pct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toFixed(1) + ' %');
const amount = (n: number | null | undefined) => (n === null || n === undefined ? '—' : money(n));

function exportWorkbook(report: Report) {
  const product = (r: Report['products'][number]): Cell[] => [r.name, r.quantity, r.revenue, ...(report.costs ? [r.cost ?? null, r.margin ?? null, r.marginRate ?? null] : [])];
  const costHeads = report.costs ? ['Costo estimado (S/)', 'Utilidad estimada (S/)', 'Margen %'] : [];
  const s = report.summary;
  const bytes = workbook([
    { name: 'Resumen', rows: [['Indicador', 'Valor'], ['Desde', report.from], ['Hasta', report.to], ['Comprobantes vigentes', s.documents], ['Subtotal (S/)', s.subtotal], ['Impuesto (S/)', s.tax], ['Total (S/)', s.total], ['Cobrado en el periodo (S/)', s.collected], ['Ingresos por alquiler (S/)', s.rentalIncome], ['Comprobantes anulados', s.annulled], ['Importe anulado (S/)', s.annulledTotal]] },
    { name: 'Ventas por día', rows: [['Fecha', 'Comprobantes', 'Total (S/)'], ...report.daily.map((d) => [d.date, d.count, d.total])] },
    { name: 'Productos', rows: [['Producto', 'Cantidad', 'Ingresos sin impuesto (S/)', ...costHeads], ...report.products.map(product)] },
    { name: 'Clientes', rows: [['Cliente', 'Cantidad', 'Ingresos sin impuesto (S/)', ...costHeads], ...report.clients.map(product)] },
    { name: 'Cuentas por cobrar', rows: [['Documento', 'Fecha', 'Cliente', 'Días', 'Saldo (S/)'], ...report.receivables.map((r) => [r.id, r.date, r.client, r.days, r.balance])] },
    { name: 'Botellas', rows: [['Estado', 'Cantidad'], ...report.bottlesByState.map((b) => [b.state, b.count]), [], ['Botella', 'Gas', 'Capacidad', 'Estado', 'Ubicación'], ...report.attention.map((b) => [b.id, b.gas, b.capacity, b.state, b.location])] },
    { name: 'Rotación', rows: [['Botella', 'Gas', 'Alquileres', 'Días alquilada'], ...report.rotation.map((r) => [r.bottle, r.gas, r.rentals, r.days])] },
    { name: 'Garantías', rows: [['Garantía', 'Cliente', 'Alquiler', 'Fecha', 'Saldo (S/)', 'Estado del alquiler'], ...report.guarantees.map((g) => [g.id, g.client, g.rental, g.date, g.remaining, g.rentalState])] },
  ]);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `vegafact-reporte-${report.from}-a-${report.to}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsView(ctx: ViewContext) {
  const { ops, sales, documents } = ctx;
  const today = limaDate();
  const [from, setFrom] = useState(today.slice(0, 8) + '01'), [to, setTo] = useState(today);
  const [report, setReport] = useState<Report | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      setBusy(true);
      try {
        const response = await fetch(`/api/reports?from=${from}&to=${to}`, { cache: 'no-store' });
        const body = (await response.json()) as Report & { error?: string };
        if (!response.ok) throw new Error(body.error || 'No se pudo generar el reporte.');
        if (active) { setReport(body); setError(''); }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'No se pudo generar el reporte.');
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [from, to]);
  const costHeads = report?.costs ? ['Costo estimado', 'Utilidad', 'Margen'] : [];
  const productRow = (r: Report['products'][number]) => [r.name, r.quantity, money(r.revenue), ...(report?.costs ? [amount(r.cost), amount(r.margin), pct(r.marginRate)] : [])];

  return (
    <section className="panel reports">
      <div className="section-heading">
        <div>
          <h2>Resumen del periodo</h2>
          <p>Comprobantes internos vigentes del periodo. Los importes por producto y cliente no incluyen impuesto.</p>
        </div>
        <div className="heading-actions">
          <Button variant="outline" disabled={!report || busy} onClick={() => report && exportWorkbook(report)}>
            <FileSpreadsheet size={16} aria-hidden="true" />
            Exportar Excel
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Imprimir
          </Button>
        </div>
      </div>
      <div className="report-range">
        <label htmlFor="report-from">Desde<Input id="report-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
        <label htmlFor="report-to">Hasta<Input id="report-to" type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        <span aria-live="polite">{busy ? 'Calculando…' : ''}</span>
      </div>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      {report && <>
        <div className="report-tiles">
          {([
            ['Ventas del periodo', money(report.summary.total), `${report.summary.documents} ${report.summary.documents === 1 ? 'comprobante' : 'comprobantes'} · impuesto ${money(report.summary.tax)}`],
            ['Cobrado', money(report.summary.collected), 'Pagos registrados en el periodo'],
            ['Ingresos por alquiler', money(report.summary.rentalIncome), `${report.summary.rentalCharges} ${report.summary.rentalCharges === 1 ? 'cargo' : 'cargos'} de alquiler, sin impuesto`],
            ['Anulados', String(report.summary.annulled), money(report.summary.annulledTotal)],
            ['Por cobrar', money(report.aging.reduce((n, a) => n + a.total, 0)), `al ${report.to}`],
          ] as const).map(([label, value, note]) => <div key={label}><small>{label}</small><strong>{value}</strong><small>{note}</small></div>)}
        </div>

        <h3>Rentabilidad por producto</h3>
        {report.costs ? <p className="info-note">Costo estimado con el promedio ponderado de las compras vigentes hasta el {report.to} (sin descontar devoluciones). «—» indica productos sin compras registradas o conceptos sin producto.</p> : <p className="info-note">Los costos y márgenes solo los ven Administrador y Contador.</p>}
        <Rows heads={['Producto', 'Cantidad', 'Ingresos', ...costHeads]} rows={report.products.map(productRow)} />

        <h3>Rentabilidad por cliente</h3>
        <Rows heads={['Cliente', 'Cantidad', 'Ingresos', ...costHeads]} rows={report.clients.map(productRow)} />

        <h3>Ventas por día</h3>
        <Rows heads={['Fecha', 'Comprobantes', 'Total']} rows={report.daily.map((d) => [d.date, d.count, money(d.total)])} />

        <h3>Cuentas por cobrar por antigüedad</h3>
        <Rows heads={['Antigüedad', 'Documentos', 'Saldo']} rows={report.aging.map((a) => [a.label, a.count, money(a.total)])} />
        {report.receivables.length > 0 && <Rows heads={['Documento', 'Fecha', 'Cliente', 'Días', 'Saldo']} rows={report.receivables.map((r) => [r.id, r.date, r.client, r.days, money(r.balance)])} />}

        <h3>Botellas</h3>
        <Rows heads={['Estado', 'Cantidad']} rows={report.bottlesByState.map((b) => [b.state, b.count])} />
        {report.attention.length > 0 && <>
          <p className="info-note">Dañadas, retiradas de servicio o perdidas:</p>
          <Rows heads={['Botella', 'Gas', 'Capacidad', 'Estado', 'Ubicación']} rows={report.attention.map((b) => [b.id, b.gas, b.capacity, b.state, b.location])} />
        </>}
        <h3>Rotación de botellas en el periodo</h3>
        <Rows heads={['Botella', 'Gas', 'Alquileres', 'Días alquilada']} rows={report.rotation.map((r) => [r.bottle, r.gas, r.rentals, r.days])} />

        <h3>Garantías pendientes de devolver</h3>
        <Rows heads={['Cliente', 'Alquiler', 'Fecha', 'Saldo', 'Alquiler']} rows={report.guarantees.map((g) => [g.client, g.rental, g.date, money(g.remaining), g.rentalState])} />
      </>}

      <div className="section-heading">
        <h3>Ventas y saldos (todas las fechas)</h3>
        <DownloadRows rows={sales.map((s) => ({ ...s, balance: balance(s, ops.payments) }))} label="Exportar ventas y saldos" />
      </div>
      <div className="section-heading">
        <h3>Documentos guardados</h3>
      </div>
      <Rows
        heads={['Fecha', 'Archivo', 'Acciones']}
        rows={documents.map((d) => [
          new Date(d.created).toLocaleString('es-PE'),
          d.filename,
          <div key="actions" className="document-actions">
            <a href={'/api/documents/' + d.id + '?download'}>Descargar PDF</a>
            <a href={'/api/documents/' + d.id} target="_blank" rel="noreferrer">Abrir / imprimir</a>
          </div>,
        ])}
      />
    </section>
  );
}
