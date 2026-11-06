'use client';
import { useEffect, useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { VegaBrand } from './vega-brand';
import { ForgotPassword, ResetPassword } from './password-recovery';
export function LocalLogin({ reload }: { reload: () => Promise<void> }) {
  const [setup, setSetup] = useState<boolean | null>(null), [tokenRequired, setTokenRequired] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [retry, setRetry] = useState(0), [passwordChanged, setPasswordChanged] = useState(false), [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login'), [resetToken, setResetToken] = useState('');
  const id = useId();
  useEffect(() => {
    let active = true;
    void fetch('/api/local-auth', { cache: 'no-store' }).then(async (r) => {
      const data = await r.json() as { setupNeeded: boolean; setupTokenRequired?: boolean; error?: string };
      if (!r.ok) throw new Error(data.error || 'No se pudo comprobar el acceso local.');
      if (active) {
        setSetup(data.setupNeeded); setTokenRequired(data.setupTokenRequired === true); setError('');
        const url = new URL(window.location.href);
        // A reset link carries its token once; it leaves the address bar (and history) right away.
        const reset = url.searchParams.get('reset');
        if (reset) {
          if (/^[a-f0-9]{64}$/.test(reset)) { setResetToken(reset); setMode('reset'); }
          url.searchParams.delete('reset');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }
        if (url.searchParams.get('access') === 'changed') {
          setPasswordChanged(true);
          url.searchParams.delete('access');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }
      }
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Sin conexión.'); });
    return () => { active = false; };
  }, [retry]);
  async function submit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget));
    if (setup && data.password !== data.confirm) { setError('Las contraseñas no coinciden.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/local-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: setup ? 'setup' : 'login', email: data.email, name: data.name, password: data.password, setupToken: data.setupToken }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || 'No se pudo iniciar sesión.');
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  }
  return <main className="local-login"><div className="local-login__layout"><aside className="local-login__identity"><div className="sidebar-brand-row login-brand-row"><VegaBrand /></div><div><p>Tu operación en orden</p><h2>Ventas, cilindros y caja en un solo lugar.</h2><span>Gestión local para tu empresa de gases.</span></div><small>VegaFact · Acceso seguro</small></aside><section className="panel form-panel"><h1>{setup ? 'Configura tu acceso a VegaFact' : mode === 'forgot' ? 'Recupera tu contraseña' : mode === 'reset' ? 'Elige una contraseña nueva' : 'Inicia sesión en VegaFact'}</h1><p>{setup ? 'Crea la contraseña del administrador de esta empresa. Tus registros existentes se conservarán.' : mode === 'forgot' ? 'Te enviaremos un enlace al correo de tu cuenta para elegir una contraseña nueva.' : mode === 'reset' ? 'El enlace sirve una sola vez.' : 'Utiliza el correo y la contraseña asignados por el administrador.'}</p>
    {passwordChanged && <output className="info-note">Contraseña actualizada. Inicia sesión con la nueva contraseña.</output>}
    {error && <p role="alert" className="rental-charge-error">{error}</p>}
    {!setup && mode === 'forgot' ? <ForgotPassword back={() => setMode('login')} /> : !setup && mode === 'reset' ? <ResetPassword token={resetToken} done={() => { setMode('login'); setResetToken(''); setPasswordChanged(true); }} /> : setup === null ? <>{error ? <Button onClick={() => { setError(''); setRetry((n) => n + 1); }}>Reintentar conexión</Button> : <output>Comprobando la configuración local…</output>}</> : <form className="record-form" aria-busy={busy} onSubmit={(e) => { void submit(e); }}>
      {setup && <label htmlFor={id + '-name'}>Nombre del administrador<Input id={id + '-name'} name="name" maxLength={100} autoComplete="name" required disabled={busy} /></label>}
      {setup && tokenRequired && <label htmlFor={id + '-token'}>Código de instalación<Input id={id + '-token'} name="setupToken" type="password" maxLength={256} autoComplete="off" required disabled={busy} /><small>Es el valor de VEGA_SETUP_TOKEN en el archivo .env del servidor.</small></label>}
      <label htmlFor={id + '-email'}>Correo<Input id={id + '-email'} name="email" type="email" maxLength={254} autoComplete="username" required disabled={busy} /></label>
      <label htmlFor={id + '-password'}>Contraseña<Input id={id + '-password'} name="password" type="password" minLength={setup ? 12 : undefined} maxLength={128} autoComplete={setup ? 'new-password' : 'current-password'} required disabled={busy} /></label>
      {setup && <label htmlFor={id + '-confirm'}>Repite la contraseña<Input id={id + '-confirm'} name="confirm" type="password" minLength={12} maxLength={128} autoComplete="new-password" required disabled={busy} /></label>}
      <p className="info-note">{setup ? 'Usa una frase de al menos 12 caracteres y guárdala en un lugar seguro. ' : ''}{process.env.NEXT_PUBLIC_VEGA_CLOUD === '1' ? 'Datos y documentos guardados en el servidor de tu empresa.' : 'Datos y documentos guardados en este equipo.'}</p>
      <div className="form-actions">{!setup && <Button type="button" variant="ghost" onClick={() => { setError(''); setMode('forgot'); }}>¿Olvidaste tu contraseña?</Button>}<Button type="submit" disabled={busy}>{busy ? 'Verificando…' : setup ? 'Crear acceso y entrar' : 'Entrar'}</Button></div>
    </form>}
  </section></div></main>;
}
