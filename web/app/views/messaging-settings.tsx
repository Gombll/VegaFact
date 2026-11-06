'use client';
import { useCallback, useEffect, useId, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Status = { email: boolean; whatsapp: { phoneId: string | null; template: string; language: string; updated: string } | null };

/**
 * Connects the company's own WhatsApp Business number (Meta Cloud API) so documents go out from
 * it. The token is checked with Meta, stored encrypted and never shown again.
 */
export function MessagingSettings({ reload, notice }: { reload: () => Promise<void>; notice: (text: string) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const id = useId();
  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/deliveries', { cache: 'no-store' });
      const body = (await response.json()) as Status & { error?: string };
      if (!response.ok) throw new Error(body.error || 'No se pudo consultar WhatsApp.');
      setStatus(body);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo consultar WhatsApp.'); }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const save = async (data: Record<string, unknown>, done: (body: Record<string, unknown>) => string) => {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/deliveries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'whatsapp', ...data }) });
      const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'No se pudo guardar.');
      await Promise.all([load(), reload()]);
      setEditing(false);
      notice(done(body));
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
    finally { setBusy(false); }
  };

  const connected = status?.whatsapp;
  return (
    <section className="panel simple-panel messaging-settings">
      <div className="section-heading">
        <h2><MessageCircle size={18} aria-hidden="true" /> WhatsApp Business</h2>
        {connected && !editing && (
          <div className="brand-actions">
            <Button variant="outline" disabled={busy} onClick={() => setEditing(true)}>Cambiar</Button>
            <Button variant="outline" disabled={busy} onClick={() => void save({ disconnect: true }, () => 'WhatsApp desconectado.')}>Desconectar</Button>
          </div>
        )}
      </div>
      <p className="info-note">
        Los documentos salen desde el número de WhatsApp Business de la empresa, con el PDF adjunto. Necesitas una cuenta de Meta Business verificada,
        un número registrado en la API de WhatsApp Cloud y un token de acceso permanente (usuario del sistema con permiso whatsapp_business_messaging).
        Meta cobra por conversación según su tarifa.
      </p>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      {connected && !editing ? (
        <dl className="brand-facts">
          <div><dt>Estado</dt><dd>Conectado</dd></div>
          <div><dt>Phone number ID</dt><dd>{connected.phoneId}</dd></div>
          <div><dt>Plantilla</dt><dd>{connected.template ? `${connected.template} (${connected.language})` : 'Sin plantilla: solo dentro de las 24 h de una conversación abierta por el cliente'}</dd></div>
        </dl>
      ) : status ? (
        <form className="record-form" onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          void save(data, (b) => {
            const number = typeof b.number === 'string' ? b.number : '', name = typeof b.name === 'string' ? b.name : '';
            return `WhatsApp conectado${number ? ` con ${number}` : ''}${name ? ` (${name})` : ''}.`;
          });
        }}>
          <label htmlFor={id + '-phone'}>Phone number ID<Input id={id + '-phone'} name="phoneId" inputMode="numeric" pattern="[0-9]{5,30}" required defaultValue={connected?.phoneId ?? ''} disabled={busy} /></label>
          <label htmlFor={id + '-token'}>Token de acceso{connected ? ' (vacío: conserva el actual)' : ''}<Input id={id + '-token'} name="token" type="password" autoComplete="off" required={!connected} disabled={busy} /></label>
          <label htmlFor={id + '-template'}>Plantilla aprobada (opcional)<Input id={id + '-template'} name="template" pattern="[a-z0-9_]*" placeholder="envio_comprobante" defaultValue={connected?.template ?? ''} disabled={busy} /></label>
          <label htmlFor={id + '-language'}>Idioma de la plantilla<Input id={id + '-language'} name="language" pattern="[a-z]{2,3}(_[A-Z]{2})?" defaultValue={connected?.language ?? 'es'} disabled={busy} /></label>
          <p className="info-note form-wide">
            La plantilla permite escribir a clientes que no te hablaron en las últimas 24 horas. Créala en Meta con encabezado de tipo Documento y un cuerpo con
            dos variables: {'{{1}}'} el nombre del cliente y {'{{2}}'} el documento (por ejemplo «Factura electrónica F001-00000012»).
          </p>
          <div className="form-actions">
            {connected && <Button type="button" variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>}
            <Button type="submit" disabled={busy}>{busy ? 'Verificando con Meta…' : 'Conectar WhatsApp'}</Button>
          </div>
        </form>
      ) : (
        <p className="info-note">Consultando…</p>
      )}
    </section>
  );
}
