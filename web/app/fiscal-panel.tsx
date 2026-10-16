'use client';
import { useEffect, useId, useState } from 'react';
import { FileBadge, Hash, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { limaDate } from '@/lib/dashboard';
import { creditReasons, isAcceptedStatus, isFinalStatus, statusText, statusTone } from '@/lib/sunat-status';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Snapshot, Command } from './use-vega-state';

const money = (n: number | string) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(n));
const typeName = (t: string) => (t === '01' ? 'Factura' : t === '07' ? 'Nota de crédito' : t === '09' ? 'Guía de remisión' : 'Boleta');
/** Summary states before SUNAT answers; afterwards statusText. */
const summaryLabel: Record<string, string> = {
  CREATED: 'Creado, sin enviar',
  PENDING: 'Enviado; SUNAT procesa el ticket',
  CHECKING: 'Consultando ticket',
  UNKNOWN: 'Resultado incierto: consulta el estado',
};
const tone = statusTone;

type Preview = {
  type: string; series: string; number: number; customer: { documentNumber: string; name: string };
  payment: { condition: string }; totals: Record<string, string>; expected: Record<string, string>;
  matches: boolean; differences: { field: string; sale: string; apifact: string }[];
};

async function call(body: Record<string, unknown>) {
  const response = await fetch('/api/fiscal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = (await response.json()) as Record<string, unknown> & { error?: string };
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
  return result;
}

export function FiscalPanel({ state, reload, notice, command }: { state: Snapshot; reload: () => Promise<void>; notice: (s: string) => void; command: Command }) {
  const [crediting, setCrediting] = useState<Snapshot['fiscalDocuments'][number] | null>(null);
  const noteOf = (d: Snapshot['fiscalDocuments'][number]) => state.fiscalDocuments.find((n) => n.type === '07' && n.reference === d.id);
  const referenceOf = (n: Snapshot['fiscalDocuments'][number]) => state.fiscalDocuments.find((d) => d.id === n.reference);
  const [sale, setSale] = useState(''), [preview, setPreview] = useState<Preview | null>(null), [due, setDue] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const id = useId();
  const can = ['Administrador', 'Contador'].includes(state.user.role);
  const issued = new Set(state.fiscalDocuments.map((d) => d.sale));
  const pending = state.sales.filter((s) => s.state !== 'Anulado' && !issued.has(s.id));
  // Receipts not yet in a summary, by issue date.
  const pendingDays = [...state.fiscalDocuments.filter((d) => d.series.startsWith('B') && d.status === 'CREATED')
    .reduce((m, d) => m.set(d.date, (m.get(d.date) ?? 0) + 1), new Map<string, number>())].sort(([a], [b]) => a.localeCompare(b));
  // Results SUNAT has not settled yet are checked again every minute while this screen is open.
  // Only queries: nothing is ever resent automatically.
  const unsettled: Record<string, string>[] = [
    ...state.fiscalDocuments.filter((d) => ['SENDING', 'UNKNOWN'].includes(d.status)).map((d) => ({ action: 'refresh', document: d.id })),
    ...state.fiscalSummaries.filter((s) => s.ticket && ['PENDING', 'CHECKING', 'UNKNOWN'].includes(s.status)).map((s) => ({ action: 'summary-refresh', summary: s.id })),
  ];
  const unsettledKey = JSON.stringify(unsettled);
  useEffect(() => {
    const checks = JSON.parse(unsettledKey) as Record<string, string>[];
    if (!can || !checks.length) return;
    const timer = setInterval(() => { void Promise.allSettled(checks.map((body) => call(body))).then(() => reload()); }, 60000);
    return () => clearInterval(timer);
  }, [unsettledKey, can, reload]);
  const run = async (key: string, body: Record<string, unknown>, done: (r: Record<string, unknown>) => string) => {
    setBusy(key); setError('');
    try { const result = await call(body); notice(done(result)); await reload(); return result; }
    catch (e) { setError(e instanceof Error ? e.message : 'Error de conexión.'); return null; }
    finally { setBusy(''); }
  };
  const credit = preview?.payment.condition === 'Credito';
  const ask = async (target: string, dueDate = due) => {
    setSale(target); setPreview(null); setError(''); setBusy('preview');
    try { setPreview((await call({ action: 'preview', sale: target, dueDate: dueDate || undefined })) as unknown as Preview); }
    catch (e) {
      const message = e instanceof Error ? e.message : '';
      // A credit sale needs the installment due date before ApiFact can compute it.
      if (/Vencimiento/.test(message) && !dueDate) {
        const d = new Date(limaDate() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 30);
        const next = d.toISOString().slice(0, 10); setDue(next); setBusy(''); return ask(target, next);
      }
      setError(message || 'No se pudo calcular el comprobante.');
    } finally { setBusy(''); }
  };

  return (
    <section className="panel operation-panel"><header className="operation-panel-heading"><FileBadge aria-hidden="true" /><div><h2>Comprobantes electrónicos (SUNAT beta)</h2><p>Factura para clientes con RUC y boleta para clientes con DNI, emitidas por ApiFact en el entorno de pruebas de SUNAT. No tienen validez tributaria hasta habilitar producción.</p></div></header>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      {can && unsettled.length > 0 && <p className="info-note" aria-live="polite">{unsettled.length === 1 ? 'Hay 1 resultado pendiente de SUNAT' : `Hay ${unsettled.length} resultados pendientes de SUNAT`}; se consulta solo cada minuto mientras esta pantalla esté abierta.</p>}
      {!state.apiFactReady && <p className="info-note">El servidor no tiene configurada la conexión con ApiFact. Consulta docs/apifact-integracion.md.</p>}
      {can && state.apiFactReady && <>
        {!state.fiscalSeries.some((s) => s.active) && <p className="info-note">Configura las series fiscales (F001, B001…) en Configuración antes de emitir.</p>}
        <div className="fiscal-issue">
          <label htmlFor={id + '-sale'}>Venta sin comprobante electrónico
            <select id={id + '-sale'} value={sale} onChange={(e) => { setPreview(null); setDue(''); setSale(e.target.value); }} disabled={!!busy}>
              <option value="">Selecciona una venta</option>
              {pending.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.client} · {money(s.total)}</option>)}
            </select>
          </label>
          <Button variant="outline" disabled={!sale || !!busy} onClick={() => { void ask(sale); }}>{busy === 'preview' ? 'Calculando…' : 'Previsualizar'}</Button>
        </div>
        {preview && <div className="fiscal-preview">
          <p><strong>{typeName(preview.type)} {preview.series}-{preview.number}</strong> · {preview.customer.name} ({preview.customer.documentNumber}) · {credit ? 'Crédito' : 'Contado'}</p>
          <Table><TableHeader><TableRow><TableHead /><TableHead>Venta</TableHead><TableHead>Cálculo fiscal</TableHead></TableRow></TableHeader><TableBody>{(['subtotal', 'tax', 'total'] as const).map((k) => <TableRow key={k} className={preview.expected[k] !== preview.totals[k] ? 'fiscal-diff' : ''}><TableCell>{k === 'subtotal' ? 'Subtotal' : k === 'tax' ? 'IGV' : 'Total'}</TableCell><TableCell>{money(preview.expected[k])}</TableCell><TableCell>{money(preview.totals[k])}</TableCell></TableRow>)}</TableBody></Table>
          {credit && <label htmlFor={id + '-due'}>Vencimiento de la cuota<Input id={id + '-due'} type="date" min={limaDate()} value={due} onChange={(e) => setDue(e.target.value)} /></label>}
          {preview.matches
            ? <div className="form-actions"><Button disabled={!!busy || (credit && !due)} onClick={() => { void run('issue', { action: 'issue', sale, dueDate: due || undefined }, (r) => `Comprobante ${String(r.series)}-${String(r.number)} registrado en ApiFact.`).then((r) => { if (r) { setPreview(null); setSale(''); } }); }}>{busy === 'issue' ? 'Emitiendo…' : `Emitir ${typeName(preview.type).toLowerCase()}`}</Button></div>
            : <p role="alert" className="rental-charge-error">El IGV se calcula por partida y no coincide con el de la venta. No se emite: anula la venta y regístrala de nuevo, o consulta a tu contador. No se usó ningún número.</p>}
        </div>}
      </>}
      <Table><TableHeader><TableRow><TableHead>Comprobante</TableHead><TableHead>Venta / cliente</TableHead><TableHead>Total</TableHead><TableHead>Estado</TableHead><TableHead>Acciones</TableHead></TableRow></TableHeader><TableBody>
        {state.fiscalDocuments.map((d) => <TableRow key={d.id}>
          <TableCell><strong>{typeName(d.type)} {d.series}-{d.number}</strong><small>{d.date}</small></TableCell>
          <TableCell>{d.type === '07' ? <>Anula {referenceOf(d) ? `${referenceOf(d)!.series}-${referenceOf(d)!.number}` : ''}<small>{creditReasons[d.reason ?? ''] ?? ''} · {d.customer}</small></> : <>{d.sale}<small>{d.customer} · {d.customerDoc}{noteOf(d) ? ` · anulada con ${noteOf(d)!.series}-${noteOf(d)!.number}` : ''}</small></>}</TableCell>
          <TableCell>{money(d.total)}</TableCell>
          <TableCell><span className={'status ' + tone(d.status)}><i />{statusText(d.status)}</span>{d.message && <small>{d.message}</small>}</TableCell>
          <TableCell><div className="row-actions">
            {can && d.type !== '07' && isAcceptedStatus(d.status) && !noteOf(d) && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setCrediting(d)}>Nota de crédito</Button>}
            {can && d.series.startsWith('F') && d.status === 'CREATED' && <Button size="sm" disabled={!!busy} onClick={() => { void run(d.id, { action: 'submit', document: d.id }, (r) => `Envío: ${statusText(String(r.status))}.`); }}>{busy === d.id ? 'Enviando…' : 'Enviar a SUNAT'}</Button>}
            {can && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { void run(d.id + '-r', { action: 'refresh', document: d.id }, (r) => `Estado: ${statusText(String(r.status))}.`); }}>Consultar estado</Button>}
            <a className="evidence-link" href={`/api/fiscal/${d.id}/files/pdf`}>PDF</a>
            <a className="evidence-link" href={`/api/fiscal/${d.id}/files/xml`}>XML</a>
            {isFinalStatus(d.status) && <a className="evidence-link" href={`/api/fiscal/${d.id}/files/cdr`}>CDR</a>}
          </div></TableCell>
        </TableRow>)}
        {!state.fiscalDocuments.length && <TableRow><TableCell colSpan={5}>Todavía no hay comprobantes electrónicos.</TableCell></TableRow>}
      </TableBody></Table>
      <CreditNote doc={crediting} close={() => setCrediting(null)} reload={reload} notice={notice} command={command} />
      {(can && (pendingDays.length > 0 || state.fiscalSummaries.length > 0)) && <div className="fiscal-summaries">
        <h3>Resúmenes diarios de boletas</h3>
        <p className="info-note">Las boletas y sus notas de crédito se informan a SUNAT agrupadas por fecha de emisión, como máximo 7 días después.</p>
        {pendingDays.map(([day, count]) => <div key={day} className="fiscal-summary-pending">
          <span><strong>{day}</strong> · {count} {count === 1 ? 'comprobante pendiente' : 'comprobantes pendientes'}</span>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { void run('rc-' + day, { action: 'summary', date: day }, (r) => `Resumen ${String(r.code)} creado.`); }}>{busy === 'rc-' + day ? 'Creando…' : 'Crear resumen'}</Button>
        </div>)}
        {state.fiscalSummaries.length > 0 && <Table><TableHeader><TableRow><TableHead>Resumen</TableHead><TableHead>Boletas</TableHead><TableHead>Estado</TableHead><TableHead>Acciones</TableHead></TableRow></TableHeader><TableBody>
          {state.fiscalSummaries.map((s) => <TableRow key={s.id}>
            <TableCell><strong>{s.code}</strong><small>Del {s.date}</small></TableCell>
            <TableCell>{s.documents}</TableCell>
            <TableCell><span className={'status ' + tone(s.status)}><i />{summaryLabel[s.status] || statusText(s.status)}</span>{s.message && <small>{s.message}</small>}</TableCell>
            <TableCell><div className="row-actions">
              {s.status === 'CREATED' && <Button size="sm" disabled={!!busy} onClick={() => { void run(s.id, { action: 'summary-submit', summary: s.id }, (r) => `Resumen: ${summaryLabel[String(r.status)]}.`); }}>{busy === s.id ? 'Enviando…' : 'Enviar a SUNAT'}</Button>}
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { void run(s.id + '-r', { action: 'summary-refresh', summary: s.id }, (r) => `Resumen: ${summaryLabel[String(r.status)]}.`); }}>Consultar estado</Button>
            </div></TableCell>
          </TableRow>)}
        </TableBody></Table>}
      </div>}
    </section>
  );
}

/**
 * Credit note that annuls an accepted invoice or receipt in full. Once ApiFact registers it, the sale is
 * cancelled in VegaFact with the chosen stock return; if that step fails it can be repeated from Ventas.
 */
function CreditNote({ doc, close, reload, notice, command }: { doc: Snapshot['fiscalDocuments'][number] | null; close: () => void; reload: () => Promise<void>; notice: (s: string) => void; command: Command }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const id = useId();
  const submit = async (form: HTMLFormElement) => {
    if (!doc) return;
    const data = new FormData(form), text = data.get('description'), description = typeof text === 'string' ? text : '';
    setBusy(true); setError('');
    try {
      const note = await call({ action: 'credit-note', document: doc.id, reason: data.get('reason'), description });
      const label = `${String(note.series)}-${String(note.number)}`;
      try {
        await command('Anular venta', { sale: doc.sale, reason: `Nota de crédito ${label}: ${description}`, stock: data.get('stock') });
        notice(`Nota de crédito ${label} registrada y venta ${doc.sale} anulada.`);
      } catch (e) {
        notice(`Nota de crédito ${label} registrada. La venta no se anuló: ${e instanceof Error ? e.message : 'error'}. Anúlala desde Ventas.`);
      }
      await reload(); close();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo emitir la nota.'); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={!!doc} onOpenChange={(open) => { if (!open) { setError(''); close(); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nota de crédito para {doc ? `${typeName(doc.type).toLowerCase()} ${doc.series}-${doc.number}` : ''}</DialogTitle>
          <DialogDescription>Anula el comprobante completo ({doc ? money(doc.total) : ''}). {doc?.series.startsWith('F') ? 'Después la envías a SUNAT desde esta lista.' : 'Se informa en el resumen diario de su fecha.'} La venta queda anulada en VegaFact.</DialogDescription></DialogHeader>
        <form className="record-form quick-client-form" onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget); }}>
          {error && <p role="alert" className="rental-charge-error">{error}</p>}
          <label htmlFor={id + '-reason'}>Motivo
            <select id={id + '-reason'} name="reason" required disabled={busy}>{Object.entries(creditReasons).map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</select>
          </label>
          <label htmlFor={id + '-desc'}>Sustento<Input id={id + '-desc'} name="description" minLength={3} maxLength={250} required disabled={busy} placeholder="Ej. Cliente desistió de la compra" /></label>
          <label htmlFor={id + '-stock'}>Productos vendidos
            <select id={id + '-stock'} name="stock" required disabled={busy}><option value="recibido">Volvieron al almacén</option><option value="sin-retorno">No vuelven</option></select>
          </label>
          <div className="form-actions"><Button type="button" variant="outline" onClick={close}>Volver</Button><Button type="submit" disabled={busy}>{busy ? 'Emitiendo…' : 'Emitir nota de crédito'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Fiscal series per document type, with the next number to use (continuing any previous system). */
export function FiscalSeries({ state, command, saving, notice }: { state: Snapshot; command: Command; saving: boolean; notice: (s: string) => void }) {
  const [error, setError] = useState('');
  const id = useId();
  const run = async (data: Record<string, unknown>, form?: HTMLFormElement) => {
    setError('');
    try { await command('Serie fiscal', data); form?.reset(); notice('Serie fiscal guardada.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
  };
  const used = (s: Snapshot['fiscalSeries'][number]) => state.fiscalDocuments.some((d) => d.type === s.type && d.series === s.series);
  return (
    <section className="panel operation-panel"><header className="operation-panel-heading"><Hash aria-hidden="true" /><div><h2>Series de comprobantes electrónicos</h2><p>Facturas con serie F (F001), boletas con serie B (B001), notas de crédito con F o B según lo que anulan (FC01, BC01) y guías de remisión con serie T (T001). Si ya emitías con otro sistema, el siguiente número debe continuar el último usado; después de emitir ya no puede cambiar.</p></div></header>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      <form className="record-form" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; void run(Object.fromEntries(new FormData(form)), form); }}>
        <label htmlFor={id + '-type'}>Tipo<select id={id + '-type'} name="type" required disabled={saving}><option value="01">Factura</option><option value="03">Boleta</option><option value="07">Nota de crédito</option><option value="09">Guía de remisión</option></select></label>
        <label htmlFor={id + '-series'}>Serie<Input id={id + '-series'} name="series" maxLength={4} pattern="[FBTfbt][A-Za-z0-9]{3}" placeholder="F001" required disabled={saving} /></label>
        <label htmlFor={id + '-next'}>Siguiente número<Input id={id + '-next'} name="next" type="number" min={1} step={1} defaultValue={1} required disabled={saving} /></label>
        <div className="form-actions"><Button type="submit" disabled={saving}>Agregar serie</Button></div>
      </form>
      <Table><TableHeader><TableRow><TableHead>Tipo</TableHead><TableHead>Serie</TableHead><TableHead>Siguiente número</TableHead><TableHead>Estado</TableHead><TableHead /></TableRow></TableHeader><TableBody>
        {state.fiscalSeries.map((s) => <TableRow key={s.id}><TableCell>{typeName(s.type)}</TableCell><TableCell>{s.series}</TableCell><TableCell>{s.next}{used(s) ? <small> · con comprobantes</small> : null}</TableCell><TableCell>{s.active ? 'Activa' : 'Inactiva'}</TableCell><TableCell><Button size="sm" variant="outline" disabled={saving} onClick={() => { void run({ target: s.id, next: s.next, active: !s.active }); }}>{s.active ? 'Desactivar' : 'Activar'}</Button></TableCell></TableRow>)}
        {!state.fiscalSeries.length && <TableRow><TableCell colSpan={5}>Sin series configuradas.</TableCell></TableRow>}
      </TableBody></Table>
    </section>
  );
}

type FiscalStatus = { mode: string; credentialsConfigured: boolean; canSubmit: boolean; productionEnabled: boolean; guides?: { enabled: boolean; apiCredentialsConfigured: boolean; canSubmit: boolean } };

/** Beta signing certificate for the issuer. ApiFact validates and stores it encrypted; VegaFact keeps no copy. */
export function FiscalCredentials({ notice }: { notice: (s: string) => void }) {
  const [status, setStatus] = useState<FiscalStatus | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const id = useId();
  useEffect(() => {
    let live = true;
    call({ action: 'status' }).then((r) => { if (live) setStatus(r as unknown as FiscalStatus); }, (e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'No se pudo consultar ApiFact.'); });
    return () => { live = false; };
  }, []);
  const saveApi = async (form: HTMLFormElement) => {
    const data = new FormData(form);
    setBusy(true); setError('');
    try {
      await call({ action: 'api-credentials', clientId: data.get('clientId'), clientSecret: data.get('clientSecret') });
      notice('Credenciales API de SUNAT guardadas en ApiFact.');
      form.reset(); setStatus((await call({ action: 'status' })) as unknown as FiscalStatus);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron guardar las credenciales.'); }
    finally { setBusy(false); }
  };
  const submit = async (form: HTMLFormElement) => {
    const data = new FormData(form), read = (name: string) => (data.get(name) as File | null)?.text() ?? Promise.resolve('');
    setBusy(true); setError('');
    try {
      const result = await call({ action: 'credentials', certificate: await read('certificate'), privateKey: await read('privateKey') });
      notice(`Certificado cargado${typeof result.expiresAt === 'string' ? `; vence el ${result.expiresAt}` : ''}.`);
      form.reset(); setStatus((await call({ action: 'status' })) as unknown as FiscalStatus);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar el certificado.'); }
    finally { setBusy(false); }
  };
  return (
    <section className="panel operation-panel"><header className="operation-panel-heading"><KeyRound aria-hidden="true" /><div><h2>Certificado de firma (SUNAT beta)</h2><p>ApiFact firma los comprobantes con este certificado y lo guarda cifrado. En beta se usa el usuario público MODDATOS; las credenciales de producción aún no se aceptan.</p></div></header>
      {/* An unlinked issuer is a setup step, not a failure. */}
      {error && (/emisor ApiFact vinculado/.test(error)
        ? <p className="info-note">Primero vincula el emisor ApiFact de esta empresa desde la consola de plataforma (Gestionar clientes SaaS).</p>
        : <p role="alert" className="rental-charge-error">{error}</p>)}
      {status && <p className="info-note">
        Modo de ApiFact: <strong>{status.mode === 'beta' ? 'SUNAT beta' : status.mode === 'disabled' ? 'envíos deshabilitados' : status.mode}</strong> ·
        Certificado: <strong>{status.credentialsConfigured ? 'cargado' : 'sin cargar'}</strong> ·
        {status.canSubmit ? ' Listo para enviar facturas a SUNAT beta.' : ' Todavía no se pueden enviar comprobantes.'}
      </p>}
      {!/emisor ApiFact vinculado/.test(error) && <form className="record-form" onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget); }}>
        <label htmlFor={id + '-cert'}>Certificado (.pem, .crt)<Input id={id + '-cert'} name="certificate" type="file" accept=".pem,.crt,.cer" required disabled={busy} /></label>
        <label htmlFor={id + '-key'}>Clave privada (.pem, .key)<Input id={id + '-key'} name="privateKey" type="file" accept=".pem,.key" required disabled={busy} /></label>
        <p className="info-note">Si tu certificado está en .pfx o .p12, conviértelo a PEM (certificado y clave por separado) con tu proveedor o tu contador. Debe ser RSA de 2048 bits o más y estar vigente.</p>
        <div className="form-actions"><Button type="submit" disabled={busy}>{busy ? 'Validando…' : status?.credentialsConfigured ? 'Reemplazar certificado' : 'Cargar certificado'}</Button></div>
      </form>}
      {status?.guides && <>
        <h3>Guías de remisión electrónicas</h3>
        <p className="info-note">
          Las guías se envían por la plataforma de SUNAT con las credenciales API que genera tu usuario principal en Menú SOL (Empresas → Credenciales de API SUNAT). Credenciales: <strong>{status.guides.apiCredentialsConfigured ? 'cargadas' : 'sin cargar'}</strong> ·
          {status.guides.enabled ? (status.guides.canSubmit ? ' Listo para enviar guías.' : ' Faltan datos para enviar guías.') : ' ApiFact todavía no envía guías: SUNAT no tiene entorno de pruebas para ellas y su operador debe activarlo. Puedes emitirlas y numerarlas desde ya.'}
        </p>
        <form className="record-form" onSubmit={(e) => { e.preventDefault(); void saveApi(e.currentTarget); }}>
          <label htmlFor={id + '-client'}>client_id<Input id={id + '-client'} name="clientId" autoComplete="off" spellCheck={false} maxLength={64} required disabled={busy} /></label>
          <label htmlFor={id + '-secret'}>client_secret<Input id={id + '-secret'} name="clientSecret" type="password" autoComplete="new-password" maxLength={200} required disabled={busy} /></label>
          <div className="form-actions"><Button type="submit" disabled={busy}>{status.guides.apiCredentialsConfigured ? 'Reemplazar credenciales' : 'Guardar credenciales'}</Button></div>
        </form>
      </>}
    </section>
  );
}
