'use client';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { Snapshot } from './use-vega-state';
export function LocalPasswords({ state, reload, notice }: { state: Snapshot; reload: () => Promise<void>; notice: (text: string) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const id = useId();
  const users = state.user.role === 'Administrador' ? state.ops.users : [state.user];
  async function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget, data = Object.fromEntries(new FormData(form));
    if (data.password !== data.confirm) { setError('Las contraseñas nuevas no coinciden.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/local-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'password', target: data.target, currentPassword: data.currentPassword, password: data.password }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || 'No se pudo guardar la contraseña.');
      form.reset(); await reload(); notice('Contraseña guardada. Las sesiones anteriores de ese usuario fueron cerradas.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  }
  return <section className="panel form-panel"><h2>Contraseñas de acceso local</h2><p>{state.user.role === 'Administrador' ? 'Crea primero los usuarios y sus roles en Configuración. Aquí puedes asignarles una contraseña o cambiar la tuya.' : 'Puedes cambiar tu contraseña. Necesitarás la contraseña actual para confirmar.'}</p>
    {error && <p role="alert" className="rental-charge-error">{error}</p>}
    <form className="record-form" onSubmit={(e) => { void submit(e); }}>
      <label>Usuario<select name="target" defaultValue={state.user.id} required disabled={busy}>{users.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.email}</option>)}</select></label>
      <label htmlFor={id + '-current'}>Tu contraseña actual ({state.user.email})<Input id={id + '-current'} name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required disabled={busy} /></label>
      <label htmlFor={id + '-new'}>Nueva contraseña del usuario seleccionado<Input id={id + '-new'} name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} /></label>
      <label htmlFor={id + '-confirm'}>Repite la nueva contraseña<Input id={id + '-confirm'} name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} /></label>
      <div className="form-actions"><Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</Button></div>
    </form>
  </section>;
}
