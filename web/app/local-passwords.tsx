'use client';
import { useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { Snapshot } from './use-vega-state';
export function LocalPasswords({ state, reload, notice }: { state: Snapshot; reload: () => Promise<void>; notice: (text: string) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [showPasswords, setShowPasswords] = useState(false), [match, setMatch] = useState<boolean | null>(null);
  const passwordInput = useRef<HTMLInputElement>(null), confirmInput = useRef<HTMLInputElement>(null);
  const id = useId();
  const users = state.user.role === 'Administrador' ? state.ops.users : [state.user];
  function checkMatch() {
    const password = passwordInput.current?.value ?? '';
    const confirm = confirmInput.current?.value ?? '';
    setMatch(confirm ? password === confirm : null);
    if (password === confirm) setError('');
  }
  async function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget, data = Object.fromEntries(new FormData(form));
    if (data.password !== data.confirm) {
      setMatch(false);
      setError('Las dos contraseñas nuevas deben ser idénticas, incluidos los espacios. Usa “Mostrar contraseñas” para comprobarlas.');
      confirmInput.current?.focus();
      return;
    }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/local-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'password', target: data.target, currentPassword: data.currentPassword, password: data.password }) });
      const result = await response.json() as { error?: string; reauthRequired?: boolean };
      if (!response.ok) throw new Error(result.error || 'No se pudo guardar la contraseña.');
      form.reset(); setMatch(null); setShowPasswords(false);
      if (result.reauthRequired) { window.location.assign('/?access=changed'); return; }
      await reload(); notice('Contraseña asignada. Las sesiones anteriores de ese usuario fueron cerradas.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  }
  return <section className="panel form-panel"><h2>Contraseñas de acceso local</h2><p>{state.user.role === 'Administrador' ? 'Crea primero los usuarios y sus roles en Configuración. Aquí puedes asignarles una contraseña o cambiar la tuya.' : 'Puedes cambiar tu contraseña. Necesitarás la contraseña actual para confirmar.'}</p>
    {error && <p role="alert" className="rental-charge-error">{error}</p>}
    <form className="record-form" onSubmit={(e) => { void submit(e); }}>
      <label htmlFor={id + '-target'}>Usuario cuya contraseña vas a establecer<select id={id + '-target'} name="target" defaultValue={users.length > 1 ? '' : state.user.id} required disabled={busy}>{users.length > 1 && <option value="" disabled>Selecciona un usuario</option>}{users.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.email}{u.id === state.user.id ? ' (tú)' : ''}</option>)}</select></label>
      <label htmlFor={id + '-current'}>Tu contraseña actual ({state.user.email})<Input id={id + '-current'} name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required disabled={busy} /></label>
      <label htmlFor={id + '-new'}>Nueva contraseña del usuario seleccionado<Input ref={passwordInput} id={id + '-new'} name="password" type={showPasswords ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} spellCheck={false} onInput={checkMatch} /></label>
      <label htmlFor={id + '-confirm'}>Repite la nueva contraseña<Input ref={confirmInput} id={id + '-confirm'} name="confirm" type={showPasswords ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} spellCheck={false} aria-invalid={match === false} onInput={checkMatch} />{match === false && <small className="access-match-error">Todavía no coinciden. Revisa mayúsculas y espacios.</small>}{match === true && <small className="access-match-success">Las contraseñas coinciden.</small>}</label>
      <div className="form-actions"><Button type="button" variant="outline" disabled={busy} aria-pressed={showPasswords} onClick={() => setShowPasswords(value => !value)}>{showPasswords ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}</Button><Button type="submit" disabled={busy || match === false}>{busy ? 'Guardando…' : 'Guardar contraseña'}</Button></div>
    </form>
  </section>;
}
