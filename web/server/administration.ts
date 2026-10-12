import { AppError, choice, newId } from './core.ts';
import type { CommandContext } from './command-context.ts';
import { validRuc } from '../lib/company.ts';

export const administrationActions: readonly string[] = ['Usuario', 'Estado usuario', 'Empresa'];

export async function administrationCommand(ctx: CommandContext) {
  const { action, add, p, actor, company, s, n, one } = ctx;
  if (action === 'Usuario') {
    const email = s('email', 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new AppError('Correo inválido.');
    const role = choice(
      p.role,
      ['Administrador', 'Vendedor', 'Almacenero', 'Técnico', 'Contador'],
      'Rol',
    );
    if (p.target) {
      const u = await one('SELECT * FROM app_user WHERE id=?', s('target'));
      if (u.id === 'owner' && role !== 'Administrador')
        throw new AppError('El propietario conserva el rol administrador.');
      if (u.subject && u.email !== email)
        throw new AppError(
          'No puedes cambiar el correo de una identidad vinculada.',
        );
      add(
        'UPDATE app_user SET name=?,email=?,role=? WHERE id=?',
        s('name'),
        email,
        role,
        u.id,
      );
    } else
      add(
        'INSERT INTO app_user (id,name,email,role,state) VALUES (?,?,?,?,?)',
        newId('USR'),
        s('name'),
        email,
        role,
        'Activo',
      );
  } else if (action === 'Estado usuario') {
    const u = await one('SELECT * FROM app_user WHERE id=?', s('target'));
    if (u.id === actor.id || u.id === 'owner')
      throw new AppError('No puedes desactivar tu cuenta ni al propietario.');
    add(
      'UPDATE app_user SET state=? WHERE id=?',
      u.state === 'Activo' ? 'Inactivo' : 'Activo',
      u.id,
    );
    // Sessions are checked against the user's state on every request (auth_service), so access ends immediately.
  } else if (action === 'Empresa') {
    const ruc = s('ruc', 11);
    if (!validRuc(ruc))
      throw new AppError('Ingresa un RUC válido de 11 dígitos (revisa el dígito verificador).');
    const series = s('series', 4).toUpperCase();
    if (!/^[A-Z]\d{3}$/.test(series)) throw new AppError('Serie inválida.');
    if (series !== company.series && company.next_sale > 1)
      throw new AppError(
        'No se puede cambiar la serie después de registrar ventas.',
      );
    add(
      'UPDATE company_settings SET name=?,ruc=?,address=?,warehouse=?,series=?,tax=?,contract_terms=? WHERE id=?',
      s('name'),
      ruc,
      s('address', 500),
      s('warehouse'),
      series,
      n('tax', 0, 100),
      // Older clients do not send the terms: keep the current text instead of clearing it.
      p.contractTerms === undefined ? company.contract_terms : s('contractTerms', 4000, true),
      'main',
    );
  }
}
