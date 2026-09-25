'use client';

import { useEffect, useId, useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

type Company = { id: string; name: string };
type Session = { company: string; companies: Company[]; error?: string };

export function CompanySwitcher({ name, warehouse, canCreate }: { name: string; warehouse: string; canCreate: boolean }) {
  const formId = useId();
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/session', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudieron cargar las empresas.');
      const value = await response.json() as Session;
      setSession(value);
    }).catch(() => { if (!controller.signal.aborted) setError('No se pudieron cargar las empresas.'); });
    return () => controller.abort();
  }, []);
  const companies = session?.companies ?? [];
  const current = session?.company ?? '';

  async function switchCompany(id: string) {
    if (!id || id === current) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/local-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'switch', company: id }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || 'No se pudo cambiar de empresa.');
      window.location.assign('/');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cambiar de empresa.'); setBusy(false); }
  }

  async function create(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget));
      const response = await fetch('/api/companies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || 'No se pudo crear la empresa.');
      window.location.assign('/');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo crear la empresa.'); setBusy(false); }
  }

  return <>
    <div className="company-switcher">
      <span className="company-switcher__icon" aria-hidden="true"><Building2 size={18} /></span>
      <div className="company-switcher__body">
        <small>Empresa activa</small>
        {companies.length > 1 ? <select aria-label="Cambiar de empresa" value={current} disabled={busy} onChange={event => { void switchCompany(event.target.value); }}>
          {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select> : <strong>{name}</strong>}
        <small>{warehouse}</small>
      </div>
    </div>
    {canCreate && <button className="company-create-link" type="button" onClick={() => { setError(''); setOpen(true); }}><Plus size={14} /> Nueva empresa</button>}
    {error && !open && <p className="company-switcher__error" role="alert">{error}</p>}
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className="company-create-sheet">
        <SheetHeader>
          <SheetTitle>Nueva empresa</SheetTitle>
          <SheetDescription>Sus ventas, caja, inventario y usuarios quedarán separados. Los datos fiscales preparan el registro del emisor en ApiFact más adelante.</SheetDescription>
        </SheetHeader>
        <form className="company-create-form" onSubmit={event => { void create(event); }}>
          <label htmlFor={formId + '-name'}>Nombre en VegaFact<Input id={formId + '-name'} name="name" maxLength={100} required disabled={busy} /></label>
          <label htmlFor={formId + '-ruc'}>RUC<Input id={formId + '-ruc'} name="ruc" inputMode="numeric" pattern="[0-9]{11}" minLength={11} maxLength={11} required disabled={busy} /></label>
          <label htmlFor={formId + '-legal'}>Razón social<Input id={formId + '-legal'} name="legalName" maxLength={200} required disabled={busy} /></label>
          <label htmlFor={formId + '-trade'}>Nombre comercial <span className="form-optional">Opcional</span><Input id={formId + '-trade'} name="tradeName" maxLength={200} disabled={busy} /></label>
          <label htmlFor={formId + '-address'}>Dirección fiscal<Input id={formId + '-address'} name="address" maxLength={200} required disabled={busy} /></label>
          <div className="company-create-form__row">
            <label htmlFor={formId + '-ubigeo'}>Ubigeo<Input id={formId + '-ubigeo'} name="ubigeo" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required disabled={busy} /></label>
            <label htmlFor={formId + '-establishment'}>Código de establecimiento<Input id={formId + '-establishment'} name="establishmentCode" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} defaultValue="0000" required disabled={busy} /></label>
          </div>
          <label htmlFor={formId + '-department'}>Departamento<Input id={formId + '-department'} name="department" maxLength={100} required disabled={busy} /></label>
          <label htmlFor={formId + '-province'}>Provincia<Input id={formId + '-province'} name="province" maxLength={100} required disabled={busy} /></label>
          <label htmlFor={formId + '-district'}>Distrito<Input id={formId + '-district'} name="district" maxLength={100} required disabled={busy} /></label>
          {error && <p className="company-switcher__error" role="alert">{error}</p>}
          <Button type="submit" disabled={busy}>{busy ? 'Creando empresa…' : 'Crear empresa'}</Button>
        </form>
      </SheetContent>
    </Sheet>
  </>;
}
