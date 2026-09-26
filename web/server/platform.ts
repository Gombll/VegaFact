import { createHash, randomBytes } from 'node:crypto';
import { AppError } from './core.ts';
import { pool, tokenHash } from './db.ts';
import { passwordHash } from './local-auth.ts';

export async function platformService(action: 'status' | 'list', headers: Headers) {
  const token = tokenHash(headers);
  if (!token) throw new AppError('Inicia sesión.', 401);
  try {
    const result = await pool().query('SELECT vega.platform_service($1,$2::jsonb) AS result', [action, JSON.stringify({ token })]);
    return result.rows[0].result as unknown;
  } catch (error) {
    if (String(error).includes('platform_access_denied')) throw new AppError('Esta vista es exclusiva del propietario de VegaFact.', 403);
    throw error;
  }
}

export async function invitation(action: 'inspect' | 'accept', rawToken: string, password?: unknown) {
  if (!/^[a-f0-9]{64}$/.test(rawToken)) throw new AppError('La invitación no es válida.', 404);
  const tokenHashValue = createHash('sha256').update(rawToken).digest('hex');
  const data = { tokenHash: tokenHashValue, ...(action === 'accept' ? { passwordHash: passwordHash(password) } : {}) };
  try {
    const result = await pool().query('SELECT vega.platform_invitation($1,$2::jsonb) AS result', [action, JSON.stringify(data)]);
    return result.rows[0].result as unknown;
  } catch (error) {
    if (String(error).includes('invitation_invalid')) throw new AppError('Esta invitación venció o ya fue utilizada.', 404);
    throw error;
  }
}

export async function renewInvitation(company: string, headers: Headers, origin: string) {
  const token = tokenHash(headers);
  if (!token) throw new AppError('Inicia sesión.', 401);
  if (!/^[a-f0-9-]{36}$/.test(company)) throw new AppError('Empresa inválida.');
  const raw = randomBytes(32).toString('hex');
  const invitationHash = createHash('sha256').update(raw).digest('hex');
  try {
    await pool().query('SELECT vega.platform_service($1,$2::jsonb)', ['renew-invite', JSON.stringify({ token, company, invitationHash })]);
    return { invitationUrl: new URL(`/invitation?token=${raw}`, origin).toString() };
  } catch (error) {
    if (String(error).includes('platform_access_denied')) throw new AppError('Esta operación es exclusiva del propietario.', 403);
    if (String(error).includes('invitation_unavailable')) throw new AppError('La cuenta ya está activa o la empresa no está disponible.', 409);
    throw error;
  }
}
