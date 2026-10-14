'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Building2, Check, CircleAlert, Copy, Plus, Search, ShieldCheck } from 'lucide-react';
import { VegaBrand } from '../vega-brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ThemeControl } from '../theme-control';

type Company = {
  id: string; name: string; ruc: string; active: boolean; plan: string;
  subscription: string; adminName: string | null; adminEmail: string | null;
  issuerLinked: boolean; invitationPending: boolean; credentialConfigured: boolean;
};
type Created = { id: string; name: string; invitationRequired: boolean; invitationUrl: string | null };

export default function PlatformPage() {
  const id = useId();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [apiFactConfigured, setApiFactConfigured] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [recoverId, setRecoverId] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    const response = await fetch('/api/platform/companies', { cache: 'no-store' });
    const result = await response.json() as { companies?: Company[]; error?: string };
    if (!response.ok) throw new Error(result.error || 'No se pudo cargar la plataforma.');
    setCompanies(result.companies ?? []);
    const configResponse = await fetch('/api/platform/issuers', { cache: 'no-store' });
    if (configResponse.ok) setApiFactConfigured(((await configResponse.json()) as { configured: boolean }).configured);
  }
  useEffect(() => {
    void fetch('/api/platform/companies', { cache: 'no-store' }).then(async response => {
      const result = await response.json() as { companies?: Company[]; error?: string };
      if (!response.ok) { if (response.status === 401 || response.status === 403) setDenied(true); throw new Error(result.error || 'No se pudo cargar la plataforma.'); }
      setCompanies(result.companies ?? []);
      const configResponse = await fetch('/api/platform/issuers', { cache: 'no-store' });
      if (configResponse.ok) setApiFactConfigured(((await configResponse.json()) as { configured: boolean }).configured);
    }).catch(cause => setError(cause instanceof Error ? cause.message : 'Sin conexión.')).finally(() => setLoading(false));
  }, []);
  const visible = useMemo(() => companies.filter(company => `${company.name} ${company.ruc}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [companies, query]);
  const current = companies.find(company => company.id === selected) ?? null;
  async function create(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const input = Object.fromEntries(new FormData(event.currentTarget));
      const response = await fetch('/api/platform/companies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      const result = await response.json() as { company?: Created; error?: string };
      if (!response.ok || !result.company) throw new Error(result.error || 'No se pudo crear la empresa.');
      setCreated(result.company); setCreating(false); setSelected(result.company.id); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo crear la empresa.'); }
    finally { setBusy(false); }
  }
  async function copyInvitation() {
    if (!created?.invitationUrl) return;
    try { await navigator.clipboard.writeText(created.invitationUrl); setCopied(true); }
    catch { setError('No se pudo copiar. Selecciona y copia el enlace manualmente.'); }
  }
  async function renewInvitation() {
    if (!current) return;
    setBusy(true); setError(''); setCopied(false);
    try {
      const response = await fetch('/api/platform/invitation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company: current.id }) });
      const result = await response.json() as { invitationUrl?: string; error?: string };
      if (!response.ok || !result.invitationUrl) throw new Error(result.error || 'No se pudo generar la invitación.');
      setCreated({ id: current.id, name: current.name, invitationRequired: true, invitationUrl: result.invitationUrl });
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo generar la invitación.'); }
    finally { setBusy(false); }
  }
  async function linkIssuer(action: 'create' | 'recover') {
    if (!current) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/platform/issuers', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company: current.id, action, ...(action === 'recover' ? { issuerId: recoverId.trim() } : {}) }) });
      const result = await response.json() as { issuerId?: string; error?: string };
      if (!response.ok || !result.issuerId) throw new Error(result.error || 'No se pudo vincular el emisor.');
      setNotice(`Emisor ${result.issuerId} vinculado. La emisión productiva aún requiere habilitación en ApiFact.`);
      setRecovering(false); setRecoverId(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo vincular el emisor.'); }
    finally { setBusy(false); }
  }
  return <main className="platform-page">
    <header className="platform-header"><div><VegaBrand /><span>Plataforma</span></div><div className="platform-header__actions"><ThemeControl /><Link href="/"><ArrowLeft size={16} /> Volver a VegaFact</Link></div></header>
    <div className="platform-wrap">
      <div className="platform-heading"><div><h1>Empresas</h1><p>Da de alta a cada cliente con su propio RUC, administrador y espacio de trabajo.</p></div>{!denied && <Button onClick={() => { setCreating(true); setCreated(null); setError(''); }}><Plus size={16} /> Nueva empresa</Button>}</div>
      {denied ? <section className="platform-access"><ShieldCheck size={28} /><h2>Acceso reservado</h2><p>Inicia sesión con la cuenta propietaria de VegaFact para gestionar empresas.</p><Link href="/">Ir al acceso</Link></section> : <>
      {error && <p className="platform-error" role="alert">{error}</p>}
      {notice && <output className="platform-success"><Check size={19} />{notice}</output>}
      <div className="platform-layout">
        <section className="platform-list" aria-label="Empresas registradas">
          <label className="platform-search" htmlFor={id + '-search'}><Search size={17} /><Input id={id + '-search'} value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por nombre o RUC" /></label>
          {loading ? <p className="platform-empty">Cargando empresas…</p> : visible.length === 0 ? <p className="platform-empty">{query ? 'No hay empresas que coincidan.' : 'Aún no hay empresas registradas.'}</p> :
            <div className="platform-rows">{visible.map(company => <button key={company.id} type="button" className={`platform-row ${selected === company.id ? 'is-selected' : ''}`} onClick={() => { setSelected(company.id); setCreating(false); setCreated(null); }}>
              <span className="platform-row__icon"><Building2 size={18} /></span><span className="platform-row__name"><strong>{company.name}</strong><small>{company.ruc || 'RUC pendiente'}</small></span>
              <span className="platform-row__status">{company.active ? company.subscription : 'Inactiva'}</span>
            </button>)}</div>}
        </section>
        <section className="platform-detail" aria-label={creating ? 'Crear empresa' : 'Detalle de empresa'}>
          {creating ? <><div className="platform-detail__head"><h2>Alta del cliente</h2><p>Estos datos crean una empresa independiente. La emisión SUNAT se configurará después.</p></div>
            <form className="platform-form" onSubmit={event => { void create(event); }}>
              <h3>Empresa</h3>
              <label htmlFor={id + '-name'}>Nombre en VegaFact<Input id={id + '-name'} name="name" maxLength={100} required disabled={busy} /></label>
              <div className="platform-form__row"><label htmlFor={id + '-ruc'}>RUC<Input id={id + '-ruc'} name="ruc" inputMode="numeric" pattern="[0-9]{11}" maxLength={11} required disabled={busy} /></label><label htmlFor={id + '-legal'}>Razón social<Input id={id + '-legal'} name="legalName" maxLength={200} required disabled={busy} /></label></div>
              <label htmlFor={id + '-trade'}>Nombre comercial (opcional)<Input id={id + '-trade'} name="tradeName" maxLength={200} disabled={busy} /></label>
              <label htmlFor={id + '-address'}>Dirección fiscal<Input id={id + '-address'} name="address" maxLength={200} required disabled={busy} /></label>
              <div className="platform-form__row"><label htmlFor={id + '-ubigeo'}>Ubigeo<Input id={id + '-ubigeo'} name="ubigeo" inputMode="numeric" pattern="[0-9]{6}" required disabled={busy} /></label><label htmlFor={id + '-establishment'}>Establecimiento<Input id={id + '-establishment'} name="establishmentCode" inputMode="numeric" pattern="[0-9]{4}" defaultValue="0000" required disabled={busy} /></label></div>
              <div className="platform-form__row"><label htmlFor={id + '-department'}>Departamento<Input id={id + '-department'} name="department" maxLength={100} required disabled={busy} /></label><label htmlFor={id + '-province'}>Provincia<Input id={id + '-province'} name="province" maxLength={100} required disabled={busy} /></label></div>
              <label htmlFor={id + '-district'}>Distrito<Input id={id + '-district'} name="district" maxLength={100} required disabled={busy} /></label>
              <h3>Administrador del cliente</h3>
              <p>Esta persona administrará su empresa. Tu cuenta no se añadirá a ella. {process.env.NEXT_PUBLIC_VEGA_CLOUD === '1' ? 'Envíale el enlace de invitación por un canal seguro.' : 'Mientras VegaFact sea local, el enlace de invitación solo funcionará en este equipo.'}</p>
              <div className="platform-form__row"><label htmlFor={id + '-admin-name'}>Nombre<Input id={id + '-admin-name'} name="adminName" maxLength={100} required disabled={busy} /></label><label htmlFor={id + '-admin-email'}>Correo<Input id={id + '-admin-email'} name="adminEmail" type="email" maxLength={254} required disabled={busy} /></label></div>
              <div className="platform-form__actions"><Button type="button" variant="outline" onClick={() => setCreating(false)} disabled={busy}>Cancelar</Button><Button type="submit" disabled={busy}>{busy ? 'Creando…' : 'Crear empresa'}</Button></div>
            </form></> : current ? <><div className="platform-detail__head"><h2>{current.name}</h2><p>RUC {current.ruc || 'pendiente'} · {current.active ? current.subscription : 'Inactiva'}</p></div>
            {created?.id === current.id && <output className="platform-success"><Check size={19} /><span><strong>Enlace preparado</strong>{created.invitationUrl ? <><p>Comparte este enlace de un solo uso con el administrador por un canal seguro. Vence en 7 días.</p><span className="platform-invite"><input aria-label="Enlace de invitación" readOnly value={created.invitationUrl} onFocus={event => event.target.select()} /><Button variant="outline" onClick={() => { void copyInvitation(); }}><Copy size={14} /> {copied ? 'Copiado' : 'Copiar'}</Button></span></> : <p>El administrador ya tiene una cuenta: puede iniciar sesión con sus credenciales existentes.</p>}</span></output>}
            <div className="platform-facts"><div><span>Administrador</span><strong>{current.adminName || 'Pendiente'}</strong><small>{current.adminEmail || 'Sin correo'}</small></div><div><span>Acceso</span><strong>{current.credentialConfigured ? 'Cuenta configurada' : current.invitationPending ? 'Invitación pendiente' : 'Invitación vencida o no enviada'}</strong>{!current.credentialConfigured && <Button variant="outline" size="sm" disabled={busy} onClick={() => { void renewInvitation(); }}>Generar enlace nuevo</Button>}</div><div><span>ApiFact</span><strong>{current.issuerLinked ? 'Emisor vinculado' : 'Emisor sin vincular'}</strong><small>La emisión productiva aún no está disponible.</small></div></div>
            {!current.issuerLinked && <section className="platform-readiness"><ShieldCheck size={20} /><div><h3>Conectar con ApiFact</h3><p>{apiFactConfigured ? 'Las variables tienen un formato válido. Al crear o vincular se comprobará el acceso al servicio. La clave del emisor quedará cifrada en el servidor.' : 'Configura APIFACT_BASE_URL, APIFACT_ADMIN_KEY y APIFACT_ENCRYPTION_KEY en el servidor para habilitar esta operación.'}</p>{apiFactConfigured && <div className="platform-form__actions"><Button disabled={busy} onClick={() => { void linkIssuer('create'); }}>{busy ? 'Conectando…' : 'Crear emisor en ApiFact'}</Button><Button variant="outline" disabled={busy} onClick={() => setRecovering(value => !value)}>Vincular emisor existente</Button></div>}{recovering && apiFactConfigured && <div className="platform-form"><label htmlFor={id + '-issuer'}>ID de emisor en ApiFact<Input id={id + '-issuer'} value={recoverId} onChange={event => setRecoverId(event.target.value)} placeholder="UUID del emisor" /></label><Button disabled={busy || !recoverId.trim()} onClick={() => { void linkIssuer('recover'); }}>Verificar RUC y vincular</Button><small>Esta acción rota la clave anterior de ese emisor en ApiFact.</small></div>}</div></section>}
            <div className="platform-readiness"><ShieldCheck size={20} /><div><h3>Preparación para facturar</h3><p>La empresa puede configurar ventas internas. Para emitir CPE faltan las credenciales por RUC, series y la validación productiva de ApiFact.</p></div></div>
          </> : <div className="platform-placeholder"><CircleAlert size={24} /><h2>Selecciona una empresa</h2><p>Verás su administrador y el estado de preparación para facturar.</p></div>}
        </section>
      </div>
      </>}
    </div>
  </main>;
}
