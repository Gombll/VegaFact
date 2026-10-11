'use client';
import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { VegaBrand } from '../vega-brand';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ThemeControl } from '../theme-control';

export default function InvitationPage() {
  const id = useId();
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('token') ?? '';
    void fetch(`/api/invitation?token=${encodeURIComponent(value)}`, { cache: 'no-store' }).then(async response => {
      const result = await response.json() as { company?: string; email?: string; error?: string };
      if (!response.ok) throw new Error(result.error || 'Invitación inválida.');
      setCompany(result.company ?? ''); setEmail(result.email ?? '');
    }).catch(cause => setError(cause instanceof Error ? cause.message : 'No se pudo verificar la invitación.'));
  }, []);
  async function accept(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get('password') !== data.get('confirm')) { setError('Las contraseñas no coinciden.'); return; }
    setBusy(true); setError('');
    try {
      const token = new URLSearchParams(window.location.search).get('token') ?? '';
      const response = await fetch('/api/invitation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password: data.get('password') }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || 'No se pudo activar el acceso.');
      setDone(true); window.history.replaceState(null, '', '/invitation');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo activar el acceso.'); }
    finally { setBusy(false); }
  }
  return <main className="invitation-page"><header><VegaBrand /><ThemeControl /></header><section className="invitation-panel">
    {done ? <><h1>Acceso preparado</h1><p>Ya puedes iniciar sesión con tu correo y nueva contraseña.</p><Link className="signin-link" href="/">Ir a VegaFact</Link></> : <><h1>Activa tu acceso</h1><p>{company ? <>Te invitaron a administrar <strong>{company}</strong> con el correo <strong>{email}</strong>.</> : 'Verificando la invitación…'}</p>
      {error && <p className="platform-error" role="alert">{error}</p>}
      {company && <form onSubmit={event => { void accept(event); }}><label htmlFor={id + '-password'}>Contraseña nueva<Input id={id + '-password'} name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} /></label><label htmlFor={id + '-confirm'}>Repite la contraseña<Input id={id + '-confirm'} name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} /></label><Button type="submit" disabled={busy}>{busy ? 'Activando…' : 'Activar cuenta'}</Button></form>}</>}
  </section></main>;
}
