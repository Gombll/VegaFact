import { AppError } from './core.ts';
import { pool, tokenHash } from './db.ts';
import { parseNewCompany } from '../lib/company.ts';
import { createHash, randomBytes } from 'node:crypto';

export async function createCompany(input: Record<string, unknown>, headers: Headers, origin: string) {
  const token = tokenHash(headers);
  if (!token) throw new AppError('Inicia sesión.', 401);
  let company, adminName: string, adminEmail: string;
  try {
    company = parseNewCompany(input);
    adminName = typeof input.adminName === 'string' ? input.adminName.trim() : '';
    adminEmail = typeof input.adminEmail === 'string' ? input.adminEmail.trim().toLowerCase() : '';
    if (!adminName || adminName.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) || adminEmail.length > 254)
      throw new Error('Revisa el nombre y correo del administrador del cliente.');
  }
  catch (error) { throw new AppError(error instanceof Error ? error.message : 'Datos de empresa inválidos.'); }
  const invitationToken = randomBytes(32).toString('hex');
  const invitationHash = createHash('sha256').update(invitationToken).digest('hex');
  try {
    const result = await pool().query('SELECT vega.create_company($1::jsonb) AS company', [JSON.stringify({ ...company, adminName, adminEmail, invitationHash, token })]);
    const created = result.rows[0].company as { id: string; name: string; invitationRequired: boolean };
    return { ...created, invitationUrl: created.invitationRequired ? new URL(`/invitation?token=${invitationToken}`, origin).toString() : null };
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    const message = String(error);
    if (message.includes('platform_access_denied')) throw new AppError('Solo el propietario de VegaFact puede crear empresas.', 403);
    if (message.includes('platform_owner_cannot_be_tenant_admin')) throw new AppError('Designa el correo del administrador del cliente, no tu propia cuenta.');
    if (message.includes('invalid_company_profile')) throw new AppError('Revisa los datos fiscales de la empresa.');
    if (code === '23505') throw new AppError('Ya existe una empresa con ese RUC.', 409);
    throw error;
  }
}
