'use client';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

async function call(body: Record<string, unknown>) {
  const response = await fetch('/api/password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la solicitud.');
}

/** Asks for a reset link. The answer never says whether the address has an account. */
export function ForgotPassword({ back }: { back: () => void }) {
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState('');
  const id = useId();
  return (
    <form className="record-form" aria-busy={busy} onSubmit={(e) => {
      e.preventDefault();
      const email = new FormData(e.currentTarget).get('email');
      setBusy(true); setError('');
      call({ action: 'request', email }).then(() => setSent(true), (err: unknown) => setError(err instanceof Error ? err.message : 'Error de conexión.')).finally(() => setBusy(false));
    }}>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      {sent
        ? <output className="info-note">Si el correo pertenece a una cuenta activa, te llegará un enlace en unos minutos. Revisa también la carpeta de spam. El enlace vence en 30 minutos.</output>
        : <label htmlFor={id + '-email'}>Correo de tu cuenta<Input id={id + '-email'} name="email" type="email" maxLength={254} autoComplete="username" required disabled={busy} /></label>}
      <div className="form-actions">
        <Button type="button" variant="outline" onClick={back}>Volver a iniciar sesión</Button>
        {!sent && <Button type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar enlace'}</Button>}
      </div>
    </form>
  );
}

/** Opened from the emailed link (?reset=…): sets the new password; every session ends. */
export function ResetPassword({ token, done }: { token: string; done: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const id = useId();
  return (
    <form className="record-form" aria-busy={busy} onSubmit={(e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.currentTarget));
      if (data.password !== data.confirm) { setError('Las contraseñas no coinciden.'); return; }
      setBusy(true); setError('');
      call({ action: 'complete', token, password: data.password }).then(done, (err: unknown) => setError(err instanceof Error ? err.message : 'Error de conexión.')).finally(() => setBusy(false));
    }}>
      {error && <p role="alert" className="rental-charge-error">{error}</p>}
      <label htmlFor={id + '-password'}>Nueva contraseña<Input id={id + '-password'} name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required disabled={busy} /></label>
      <label htmlFor={id + '-confirm'}>Repite la contraseña<Input id={id + '-confirm'} name="confirm" type="password" minLength={12} maxLength={128} autoComplete="new-password" required disabled={busy} /></label>
      <p className="info-note">Usa una frase de al menos 12 caracteres. Al guardarla se cerrarán las sesiones abiertas en otros dispositivos.</p>
      <div className="form-actions"><Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</Button></div>
    </form>
  );
}
