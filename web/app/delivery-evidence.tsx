'use client';
import { useId, useState } from 'react';
import { Camera, FileCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Snapshot } from './use-vega-state';
import { SignaturePad } from './signature-pad';
async function readFile(file: File, max: number) {
  if (!file.size) return null;
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > max) throw new Error('Adjunta PNG o JPEG: fotografía hasta 2 MB y firma hasta 1 MB.');
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('No se pudo leer la imagen.')); reader.onerror = () => reject(new Error('No se pudo leer la imagen.')); reader.readAsDataURL(file); });
}
export function DeliveryEvidence({ state, reload, notice }: { state: Snapshot; reload: () => Promise<void>; notice: (s: string) => void }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [pending, setPending] = useState<string | null>(null), [filter, setFilter] = useState('');
  // Signature drawn on the pad (PNG data URL), or an attached image chosen instead.
  const [signature, setSignature] = useState<string | null>(null), [signatureMode, setSignatureMode] = useState<'pad' | 'file'>('pad'), [padKey, setPadKey] = useState(0);
  const id = useId(), can = ['Administrador', 'Almacenero'].includes(state.user.role);
  const deliveries = state.ops.deliveries.filter((d) => ['Entregada', 'Cerrada'].includes(d.state));
  async function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; setBusy(true); setError('');
    try {
      let body = pending;
      if (!body) { const data = new FormData(form); body = JSON.stringify({ id: crypto.randomUUID(), delivery: data.get('delivery'), receiver: data.get('receiver'), note: data.get('note'), photo: await readFile(data.get('photo') as File, 2 * 1024 * 1024), ...(await (async () => { const image = signatureMode === 'pad' ? signature : await readFile(data.get('signature') as File, 1024 * 1024); return image ? { signature: image, signatureMethod: signatureMode === 'pad' ? 'Trazada en pantalla' : 'Imagen adjunta' } : {}; })()) }); setPending(body); }
      const response = await fetch('/api/evidence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const result = await response.json() as { error?: string };
      if (!response.ok) { if (response.status < 500) setPending(null); throw new Error(result.error || 'No se pudo guardar.'); }
      setPending(null); form.reset(); setSignature(null); setPadKey((k) => k + 1); await reload(); notice('Evidencia guardada. La constancia PDF ya está disponible.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Error de conexión. Reintenta el mismo envío.'); }
    finally { setBusy(false); }
  }
  return <div className="cancellation-workspace">
    <section className="panel operation-panel"><header className="operation-panel-heading"><Camera aria-hidden="true" /><div><h2>Evidencia de recepción</h2><p>Agrega quién recibió, observaciones y los adjuntos de una entrega confirmada. Cada registro conserva su propia constancia.</p></div></header>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      {can && deliveries.length ? <form onSubmit={(e) => { void submit(e); }}>
        <fieldset className="record-form rental-charge-form" disabled={busy || !!pending}>
          <label>Entrega confirmada<select name="delivery" required defaultValue=""><option value="" disabled>Selecciona entrega</option>{deliveries.map((d) => <option key={d.id} value={d.id}>{d.client} · {d.bottle} · {d.id}</option>)}</select></label>
          <label htmlFor={id + '-receiver'}>Nombre de quien recibió<Input id={id + '-receiver'} name="receiver" maxLength={150} required /></label>
          <label htmlFor={id + '-note'}>Observaciones<Input id={id + '-note'} name="note" maxLength={1000} /></label>
          <label htmlFor={id + '-photo'}>Fotografía · opcional, hasta 2 MB<Input id={id + '-photo'} name="photo" type="file" accept="image/png,image/jpeg" /></label>
          <fieldset className="signature-field"><legend>Firma de quien recibe · opcional</legend>{signatureMode === 'pad' ? <SignaturePad key={padKey} onChange={setSignature} disabled={busy || !!pending} /> : <label htmlFor={id + '-signature'}>Imagen de la firma, hasta 1 MB<Input id={id + '-signature'} name="signature" type="file" accept="image/png,image/jpeg" /></label>}<Button type="button" variant="link" className="signature-field__switch" onClick={() => { setSignature(null); setSignatureMode(signatureMode === 'pad' ? 'file' : 'pad'); }}>{signatureMode === 'pad' ? 'Adjuntar una imagen de la firma en su lugar' : 'Firmar en la pantalla'}</Button></fieldset>
          <p className="info-note">Usa PNG o JPEG de hasta 12 megapíxeles y 6000 píxeles por lado. La firma trazada o adjunta es una imagen de conformidad de recepción; no es una firma digital certificada ni verifica la identidad de quien firma.</p>
        </fieldset><div className="form-actions evidence-submit"><Button type="submit" disabled={busy}>{busy ? 'Guardando evidencia…' : pending ? 'Reintentar el mismo envío' : 'Guardar evidencia y constancia'}</Button></div>
      </form> : <p className="rental-charge-note">{can ? 'Confirma una entrega para registrar su evidencia.' : 'Administración y Almacén pueden registrar evidencia de recepción.'}</p>}
    </section>
    <section className="panel operation-panel operation-panel--history"><header className="operation-panel-heading"><FileCheck aria-hidden="true" /><div><h2>Constancias y adjuntos guardados</h2><p>Los registros anteriores no se reemplazan. Una corrección se agrega como nueva evidencia con su explicación.</p></div></header>
      <div className="dispatch-detail"><label>Filtrar entrega<select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Todas las entregas</option>{deliveries.map((d) => <option key={d.id} value={d.id}>{d.client} · {d.bottle} · {d.id}</option>)}</select></label>
      {state.evidence.filter((e) => !filter || e.delivery === filter).map((e) => <article className="evidence-record" key={e.id}><h3>{e.receiver} · {state.ops.deliveries.find((d) => d.id === e.delivery)?.client}</h3><p>Entrega {e.delivery} · {new Date(e.created).toLocaleString('es-PE', { timeZone: 'America/Lima' })} · Registrado por {e.actor}</p><p>{e.note || 'Sin observaciones.'}</p><div className="form-actions"><a className="evidence-link" href={'/api/evidence/' + e.id} target="_blank" rel="noreferrer">Abrir / imprimir PDF</a><a className="evidence-link" href={'/api/evidence/' + e.id + '?download=1'}>Descargar PDF</a>{!!e.photo && <a className="evidence-link" href={'/api/evidence/' + e.id + '?asset=photo'} target="_blank" rel="noreferrer">Ver fotografía</a>}{!!e.signature && <a className="evidence-link" href={'/api/evidence/' + e.id + '?asset=signature'} target="_blank" rel="noreferrer">{e.signatureMethod === 'Trazada en pantalla' ? 'Ver firma trazada' : 'Ver firma adjunta'}</a>}</div></article>)}
      {!state.evidence.some((e) => !filter || e.delivery === filter) && <p>No hay evidencia guardada para esta selección.</p>}
      </div>
    </section>
  </div>;
}
