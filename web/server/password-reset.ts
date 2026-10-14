import { createHash, randomBytes } from 'node:crypto';
import { AppError } from './core.ts';
import { pool, rateAllowed } from './db.ts';
import { clientAddress } from './deployment.ts';
import { passwordHash } from './local-auth.ts';
import { mailConfigured, sendMail } from './mail.ts';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

async function resetService(action: string, data: Record<string, unknown>) {
  try {
    return (await pool().query('SELECT vega.password_reset_service($1,$2::jsonb) AS result', [action, JSON.stringify(data)])).rows[0].result as Record<string, unknown>;
  } catch (error) {
    if (String(error).includes('reset_invalid')) throw new AppError('El enlace no es válido, ya se usó o venció. Solicita uno nuevo.', 400);
    throw error;
  }
}

/**
 * Emails a one-time link to reset the password. The answer is the same whether or not the address
 * belongs to an account, and the mail is sent in the background so timing does not reveal it either.
 */
export async function requestPasswordReset(input: Record<string, unknown>, headers: Headers, origin: string) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new AppError('Correo inválido.');
  if (!(await rateAllowed('address', clientAddress(headers), 20)) || !(await rateAllowed('reset', email, 3)))
    throw new AppError('Demasiadas solicitudes. Espera un minuto.', 429);
  if (!mailConfigured())
    throw new AppError('La recuperación por correo no está disponible. Pide al administrador que cambie tu contraseña desde Mi acceso.', 503);
  const raw = randomBytes(32).toString('hex');
  const found = await resetService('request', { email, token: sha256(raw) });
  if (typeof found.name === 'string') {
    const link = `${origin}/?reset=${raw}`;
    void sendMail({
      to: email,
      subject: 'Restablece tu contraseña de VegaFact',
      text: `Hola ${found.name}:\n\nRecibimos una solicitud para restablecer tu contraseña de VegaFact. Abre este enlace en los próximos 30 minutos para elegir una nueva:\n\n${link}\n\nSi no fuiste tú, ignora este correo; tu contraseña no cambia. El enlace sirve una sola vez.`,
    }).catch((error: unknown) => console.error('password reset mail failed', error instanceof Error ? error.message : error));
  }
  return { ok: true };
}

/** Sets a new password with a valid link; every open session of the account ends. */
export async function completePasswordReset(input: Record<string, unknown>, headers: Headers) {
  if (!(await rateAllowed('address', clientAddress(headers), 20))) throw new AppError('Demasiados intentos. Espera un minuto.', 429);
  const token = typeof input.token === 'string' && /^[a-f0-9]{64}$/.test(input.token) ? input.token : '';
  if (!token) throw new AppError('El enlace no es válido, ya se usó o venció. Solicita uno nuevo.', 400);
  await resetService('complete', { token: sha256(token), hash: passwordHash(input.password) });
  return { ok: true };
}
