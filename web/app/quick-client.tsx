'use client';
import { useId, useRef, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { validRuc } from '@/lib/company';
import type { Command } from './use-vega-state';

/**
 * Registers a client from inside a sale, quote or rental without leaving it. The dialog's form is
 * rendered in a portal; its submit stops propagating so the surrounding form is not submitted.
 */
export function QuickClient({ command, saving, onCreated, clients }: { command: Command; saving: boolean; onCreated: (doc: string, name: string, isNew: boolean) => void; clients: { doc: string; name: string }[] }) {
  const [open, setOpen] = useState(false), [doc, setDoc] = useState(''), [error, setError] = useState(''), [lookup, setLookup] = useState(''), [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  // A document already registered is offered for selection instead of failing on save.
  const existing = doc.length >= 8 ? clients.find((c) => c.doc === doc) : undefined;
  const reset = () => { setDoc(''); setError(''); setLookup(''); };

  const complete = async () => {
    setBusy(true); setLookup('Consultando el padrón RUC…');
    try {
      const response = await fetch(`/api/clients/ruc/${doc}`, { cache: 'no-store' });
      const result = (await response.json()) as { error?: string; name?: string | null; address?: string | null };
      if (!response.ok) throw new Error(result.error || 'No se pudo consultar el RUC.');
      const fields = form.current!.elements;
      if (result.name) (fields.namedItem('name') as HTMLInputElement).value = result.name;
      if (result.address) (fields.namedItem('address') as HTMLInputElement).value = result.address;
      setLookup(result.name ? 'Datos completados. Revísalos antes de guardar.' : 'El padrón no tiene todos los datos; complétalos.');
    } catch (e) {
      setLookup((e instanceof Error ? e.message : 'No se pudo consultar el RUC.') + ' Puedes escribir los datos.');
    } finally { setBusy(false); }
  };

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setError('');
    try {
      await command('Cliente', { ...data, doc, credit: 0 });
      onCreated(doc, data.name, true);
      setOpen(false); reset();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar el cliente.'); }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => { reset(); setOpen(true); }}>
        <UserPlus size={15} aria-hidden="true" /> Nuevo cliente
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="quick-client-dialog">
          <DialogHeader>
            <DialogTitle>Nuevo cliente</DialogTitle>
            <DialogDescription>Queda registrado y seleccionado en esta operación. El resto de datos se completa después en Clientes.</DialogDescription>
          </DialogHeader>
          <form ref={form} className="record-form quick-client-form" onSubmit={(e) => { void submit(e); }}>
            {error && <p role="alert" className="rental-charge-error">{error}</p>}
            <label htmlFor={id + '-doc'}>RUC o DNI
              <Input id={id + '-doc'} value={doc} inputMode="numeric" autoComplete="off" required pattern="[0-9]{8}|[0-9]{11}" title="DNI de 8 dígitos o RUC de 11 dígitos"
                onChange={(e) => { setDoc(e.currentTarget.value.replace(/\D/g, '').slice(0, 11)); setLookup(''); }} disabled={saving} />
            </label>
            {existing && (
              <div className="client-ruc-lookup">
                <output aria-live="polite">Ya está registrado como <strong>{existing.name}</strong>.</output>
                <Button type="button" size="sm" onClick={() => { onCreated(existing.doc, existing.name, false); setOpen(false); reset(); }}>Seleccionar este cliente</Button>
              </div>
            )}
            {!existing && validRuc(doc) && (
              <div className="client-ruc-lookup">
                <Button type="button" variant="outline" size="sm" onClick={() => { void complete(); }} disabled={busy}>{busy ? 'Consultando…' : 'Completar con el RUC'}</Button>
                {lookup && <output aria-live="polite">{lookup}</output>}
              </div>
            )}
            <label htmlFor={id + '-name'}>Razón social o nombre<Input id={id + '-name'} name="name" maxLength={200} required disabled={saving} /></label>
            <label htmlFor={id + '-address'}>Dirección<Input id={id + '-address'} name="address" maxLength={500} disabled={saving} /></label>
            <label htmlFor={id + '-contact'}>Contacto<Input id={id + '-contact'} name="contact" maxLength={200} disabled={saving} /></label>
            <label htmlFor={id + '-phone'}>Celular / WhatsApp<Input id={id + '-phone'} name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="987 654 321" disabled={saving} /></label>
            <label htmlFor={id + '-email'}>Correo electrónico<Input id={id + '-email'} name="email" type="email" maxLength={254} disabled={saving} /></label>
            <div className="form-actions">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving || !!existing}>{saving ? 'Guardando…' : 'Registrar y seleccionar'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
