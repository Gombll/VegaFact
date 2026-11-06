'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Download, ExternalLink, Mail, MessageCircle, Printer, Send } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Created, Snapshot } from './use-vega-state';

/** A document ready to show and send: an electronic one (fiscal) or a stored internal PDF. */
export type ReadyDocument = { kind: 'fiscal' | 'document'; id: string; title: string; clientId?: string };
/** What the dialog opens with: the record a command just created, or a document that already exists. */
export type DocumentRequest = { created: Created } | { ready: ReadyDocument };

type Phase = 'working' | 'due' | 'ready' | 'failed';
const fiscalRoles = ['Administrador', 'Contador'];
const fiscalTitle = (type: string) => (type === '01' ? 'Factura electrónica' : 'Boleta de venta electrónica');
const plusDays = (days: number) => {
  const d = new Date(Date.now() - 5 * 3600_000 + days * 86400_000);
  return d.toISOString().slice(0, 10);
};

async function post(url: string, body: Record<string, unknown>) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'No se pudo completar la operación.');
  return result;
}

/** Local readable form of a stored mobile: 51987654321 → +51 987 654 321. */
const showPhone = (digits: string) => (/^51\d{9}$/.test(digits) ? `+51 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}` : digits ? '+' + digits : '');

/**
 * After a sale: issues its factura or boleta when the company and the role allow it (otherwise it
 * prepares the internal receipt), shows the PDF and lets the user download, print or send it by
 * e-mail or WhatsApp without leaving the screen. It also opens existing documents to send them.
 */
export function DocumentDialog({ request, state, reload, close }: { request: DocumentRequest | null; state: Snapshot; reload: () => Promise<void>; close: () => void }) {
  const [phase, setPhase] = useState<Phase>('working');
  const [doc, setDoc] = useState<ReadyDocument | null>(null);
  const [step, setStep] = useState('');
  const [warning, setWarning] = useState('');
  const [due, setDue] = useState(plusDays(30));
  const started = useRef<string | null>(null);
  const requestId = useRef<string | null>(null);
  const id = useId();

  const created = request && 'created' in request ? request.created : null;
  const sale = created?.kind === 'sale' ? state.sales.find((s) => s.id === created.id) : undefined;
  const quote = created?.kind === 'quote' ? state.quotes.find((q) => q.id === created.id) : undefined;
  const clientId = doc?.clientId ?? sale?.clientId ?? quote?.clientId;
  const client = state.clients.find((c) => c.id === clientId);
  const existingFiscal = created ? state.fiscalDocuments.find((d) => d.sale === created.id && !d.reference) : undefined;
  const canIssue = !!created && created.kind === 'sale' && state.apiFactReady && fiscalRoles.includes(state.user.role)
    && !!client && /^(\d{8}|\d{11})$/.test(client.doc);

  // The internal PDF of a sale or quote, kept like any other generated document.
  const internal = useCallback(async (record: Created, reason: string) => {
    setStep('Preparando el comprobante interno…');
    requestId.current ??= crypto.randomUUID();
    const result = await post('/api/documents', { kind: record.kind, sourceId: record.id, requestId: requestId.current });
    requestId.current = null;
    await reload();
    setDoc({ kind: 'document', id: String(result.id), title: `${record.kind === 'quote' ? 'Cotización' : 'Comprobante interno'} ${record.id}` });
    setWarning(reason);
    setPhase('ready');
  }, [reload]);

  const issue = useCallback(async (record: Created, dueDate?: string) => {
    setPhase('working'); setWarning('');
    try {
      setStep('Emitiendo el comprobante electrónico…');
      const issued = await post('/api/fiscal', { action: 'issue', sale: record.id, ...(dueDate ? { dueDate } : {}) });
      const series = String(issued.series), code = `${series}-${String(issued.number).padStart(8, '0')}`;
      const invoice = series.startsWith('F');
      let note = '';
      // Invoices go to SUNAT one by one; receipts travel later in the daily summary.
      if (invoice) {
        setStep('Enviando la factura a SUNAT…');
        try { await post('/api/fiscal', { action: 'submit', document: issued.id }); }
        catch (e) { note = `La factura quedó emitida, pero no se envió a SUNAT: ${e instanceof Error ? e.message : 'error desconocido'} Envíala desde Comprobantes electrónicos.`; }
      } else note = 'La boleta se informa a SUNAT en el resumen diario.';
      await reload();
      setDoc({ kind: 'fiscal', id: String(issued.id), title: `${fiscalTitle(invoice ? '01' : '03')} ${code}` });
      setWarning(note);
      setPhase('ready');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo emitir.';
      try { await internal(record, `No se emitió el comprobante electrónico: ${message}`); setPhase('failed'); }
      catch (inner) { setWarning(`${message} ${inner instanceof Error ? inner.message : ''}`); setPhase('failed'); }
    }
  }, [internal, reload]);

  useEffect(() => {
    if (!request) { started.current = null; return; }
    const key = 'created' in request ? `${request.created.kind}:${request.created.id}` : `${request.ready.kind}:${request.ready.id}`;
    if (started.current === key) return;
    started.current = key;
    void Promise.resolve().then(async () => {
      setWarning(''); setDoc(null); requestId.current = null;
      if ('ready' in request) { setDoc(request.ready); setPhase('ready'); return; }
      const record = request.created;
      if (existingFiscal) {
        setDoc({ kind: 'fiscal', id: existingFiscal.id, title: `${fiscalTitle(existingFiscal.type)} ${existingFiscal.series}-${String(existingFiscal.number).padStart(8, '0')}` });
        setPhase('ready'); return;
      }
      if (canIssue) {
        // A credit sale with a balance needs the due date of its instalment before issuing.
        if (sale?.state === 'Pendiente') { setPhase('due'); return; }
        await issue(record);
        return;
      }
      setPhase('working');
      const reason = record.kind === 'quote' ? ''
        : !state.apiFactReady ? 'La facturación electrónica no está conectada; se preparó el comprobante interno.'
        : !fiscalRoles.includes(state.user.role) ? 'Tu rol no emite comprobantes electrónicos: un administrador o contador emite la factura o boleta desde Comprobantes.'
        : 'El cliente necesita DNI (8 dígitos) o RUC (11 dígitos) para emitir; se preparó el comprobante interno.';
      try { await internal(record, reason); }
      catch (e) { setWarning(e instanceof Error ? e.message : 'No se pudo preparar el documento.'); setPhase('failed'); }
    });
  }, [request, existingFiscal, canIssue, sale?.state, state.apiFactReady, state.user.role, issue, internal]);

  const view = doc ? (doc.kind === 'fiscal' ? `/api/fiscal/${doc.id}/files/pdf?inline` : `/api/documents/${doc.id}`) : '';
  const download = doc ? (doc.kind === 'fiscal' ? `/api/fiscal/${doc.id}/files/pdf` : `/api/documents/${doc.id}?download`) : '';
  const frame = useRef<HTMLIFrameElement>(null);
  const print = () => {
    try { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }
    catch { window.open(view, '_blank', 'noopener'); }
  };
  const title = doc?.title ?? (created ? (created.kind === 'quote' ? `Cotización ${created.id}` : `Venta ${created.id}`) : '');

  return (
    <Dialog open={!!request} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="document-dialog sm:max-w-[min(1120px,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {created ? (created.kind === 'quote' ? 'Cotización registrada.' : 'Venta registrada.') + ' ' : ''}
            {client ? `Cliente: ${client.name}.` : ''}
          </DialogDescription>
        </DialogHeader>

        {phase === 'working' && <output className="document-dialog__status" aria-live="polite"><span className="document-dialog__spinner" aria-hidden="true" />{step || 'Preparando…'}</output>}

        {phase === 'due' && created && (
          <form className="document-dialog__due" onSubmit={(e) => { e.preventDefault(); void issue(created, due); }}>
            <p>Es una venta al crédito: indica el vencimiento de la cuota para emitir el comprobante.</p>
            <label htmlFor={id + '-due'}>Vencimiento<Input id={id + '-due'} type="date" value={due} min={plusDays(1)} onChange={(e) => setDue(e.currentTarget.value)} required /></label>
            <div className="form-actions">
              <Button type="button" variant="outline" onClick={() => void internal(created, 'Sin emitir: el comprobante electrónico se emite después desde Comprobantes.')}>Solo comprobante interno</Button>
              <Button type="submit">Emitir comprobante</Button>
            </div>
          </form>
        )}

        {warning && <p className={phase === 'failed' ? 'rental-charge-error' : 'document-dialog__note'} role={phase === 'failed' ? 'alert' : 'status'}>{warning}</p>}
        {phase === 'failed' && created && canIssue && !existingFiscal && (
          <div className="document-dialog__retry"><Button type="button" variant="outline" size="sm" onClick={() => void issue(created, sale?.state === 'Pendiente' ? due : undefined)}>Reintentar emisión</Button></div>
        )}

        {doc && (
          <div className="document-dialog__body">
            <div className="document-dialog__preview">
              <iframe ref={frame} key={view} src={view} title={`Vista previa: ${doc.title}`} />
              <a className="document-dialog__open" href={view} target="_blank" rel="noopener">Abrir el PDF <ExternalLink size={14} aria-hidden="true" /></a>
            </div>
            <aside className="document-dialog__side">
              <div className="document-dialog__actions">
                <a className={buttonVariants()} href={download}><Download size={16} aria-hidden="true" /> Descargar</a>
                <Button type="button" variant="outline" onClick={print}><Printer size={16} aria-hidden="true" /> Imprimir</Button>
              </div>
              <SendForm key={doc.kind + doc.id} doc={doc} state={state} defaults={{ email: client?.email ?? '', phone: client?.phone ?? '' }} />
            </aside>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Sends the PDF to the customer by e-mail or WhatsApp, with an optional message. */
function SendForm({ doc, state, defaults }: { doc: ReadyDocument; state: Snapshot; defaults: { email: string; phone: string } }) {
  const [channel, setChannel] = useState<'email' | 'whatsapp'>(state.delivery.whatsapp && !defaults.email && defaults.phone ? 'whatsapp' : 'email');
  const [to, setTo] = useState({ email: defaults.email, whatsapp: showPhone(defaults.phone) });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const id = useId();
  const ready = channel === 'email' ? state.delivery.email : state.delivery.whatsapp;
  const admin = state.user.role === 'Administrador';
  const unavailable = channel === 'email'
    ? 'El correo saliente no está configurado en el servidor (SMTP_URL y MAIL_FROM).'
    : admin ? 'Conecta el número de WhatsApp Business de la empresa en Configuración › Empresa.' : 'Pide al administrador que conecte el WhatsApp Business de la empresa.';

  const send = async () => {
    setBusy(true); setResult(null);
    try {
      await post('/api/deliveries', { action: 'send', channel, to: to[channel], message, target: { kind: doc.kind, id: doc.id } });
      setResult({ ok: true, text: channel === 'email' ? `Enviado a ${to.email}.` : `Enviado por WhatsApp a ${to.whatsapp}.` });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : 'No se pudo enviar.' });
    } finally { setBusy(false); }
  };

  return (
    <form className="document-send" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <h3><Send size={15} aria-hidden="true" /> Enviar al cliente</h3>
      <fieldset className="document-send__channels">
        <legend className="sr-only">Canal de envío</legend>
        {(['email', 'whatsapp'] as const).map((c) => (
          <label key={c} className="document-send__channel">
            <input type="radio" name={id + '-channel'} value={c} checked={channel === c} onChange={() => { setChannel(c); setResult(null); }} />
            {c === 'email' ? <Mail size={16} aria-hidden="true" /> : <MessageCircle size={16} aria-hidden="true" />}
            {c === 'email' ? 'Correo' : 'WhatsApp'}
          </label>
        ))}
      </fieldset>
      {!ready && <p className="document-send__hint">{unavailable}</p>}
      <label htmlFor={id + '-to'}>{channel === 'email' ? 'Correo del cliente' : 'Celular del cliente'}
        <Input id={id + '-to'} type={channel === 'email' ? 'email' : 'tel'} inputMode={channel === 'email' ? 'email' : 'tel'} autoComplete={channel === 'email' ? 'email' : 'tel'}
          value={to[channel]} onChange={(e) => { const v = e.currentTarget.value; setTo((t) => ({ ...t, [channel]: v })); }}
          placeholder={channel === 'email' ? 'cliente@empresa.pe' : '987 654 321'} maxLength={channel === 'email' ? 254 : 30} required disabled={!ready || busy} />
      </label>
      <label htmlFor={id + '-message'}>Mensaje <span className="document-send__optional">(opcional)</span>
        <textarea id={id + '-message'} value={message} onChange={(e) => setMessage(e.currentTarget.value)} maxLength={500} rows={3} disabled={!ready || busy}
          placeholder="Gracias por su compra." />
      </label>
      {result && <p className={result.ok ? 'document-send__ok' : 'rental-charge-error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
      <Button type="submit" disabled={!ready || busy || !to[channel].trim()}>{busy ? 'Enviando…' : channel === 'email' ? 'Enviar por correo' : 'Enviar por WhatsApp'}</Button>
      {channel === 'whatsapp' && ready && <p className="document-send__hint">Si el cliente no le escribió a la empresa en las últimas 24 horas, WhatsApp solo entrega mensajes con una plantilla aprobada (configúrala en Configuración).</p>}
    </form>
  );
}
