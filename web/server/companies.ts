import { AppError } from './core.ts';
import { pool, tokenHash } from './db.ts';
import { parseNewCompany } from '../lib/company.ts';

export async function createCompany(input: Record<string, unknown>, headers: Headers) {
  const token = tokenHash(headers);
  if (!token) throw new AppError('Inicia sesión.', 401);
  let company;
  try { company = parseNewCompany(input); }
  catch (error) { throw new AppError(error instanceof Error ? error.message : 'Datos de empresa inválidos.'); }
  try {
    const result = await pool().query('SELECT vega.create_company($1::jsonb) AS company', [JSON.stringify({ ...company, token })]);
    return result.rows[0].company as { id: string; name: string };
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    const message = String(error);
    if (message.includes('access_denied')) throw new AppError('Solo un administrador activo puede crear una empresa.', 403);
    if (message.includes('invalid_company_profile')) throw new AppError('Revisa los datos fiscales de la empresa.');
    if (code === '23505') throw new AppError('Ya existe una empresa con ese RUC.', 409);
    throw error;
  }
}
