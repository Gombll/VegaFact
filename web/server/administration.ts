import { AppError, choice, newId } from './core.ts';
import type { CommandContext } from './command-context.ts';
import { validRuc } from '../lib/company.ts';

export const administrationActions: readonly string[] = ['Usuario', 'Estado usuario', 'Empresa', 'Serie fiscal'];

export async function administrationCommand(ctx: CommandContext) {
  const { action, add, p, db, actor, company, s, n, one } = ctx;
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
  } else if (action === 'Serie fiscal') {
    // The first number continues the last one used outside VegaFact; it is fixed once a document exists.
    const next = n('next', 1, 99999999);
    if (!Number.isInteger(next)) throw new AppError('El correlativo es un número entero.');
    if (p.target) {
      const current = await one('SELECT * FROM fiscal_series WHERE id=?', s('target', 100));
      const used = current.type === '09'
        ? await db.prepare('SELECT id FROM transport_guide WHERE series=? LIMIT 1').bind(current.series).first()
        : await db.prepare('SELECT id FROM fiscal_document WHERE type=? AND series=? LIMIT 1').bind(current.type, current.series).first();
      if (used && next !== Number(current.next_number)) throw new AppError('El correlativo ya no puede cambiar: la serie tiene comprobantes emitidos.');
      add('UPDATE fiscal_series SET next_number=?,active=? WHERE id=?', next, p.active === false || p.active === 'false' ? false : true, current.id);
    } else {
      const type = choice(p.type, ['01', '03', '07', '08', '09'], 'Tipo de comprobante'), series = s('series', 4).toUpperCase();
      // Invoices F…, receipts B…, dispatch guides T…; credit and debit notes F… (of invoices) or B… (of receipts).
      const prefix = { '01': 'F', '03': 'B', '07': '[FB]', '08': '[FB]', '09': 'T' }[type], name = { '01': 'facturas', '03': 'boletas', '07': 'notas de crédito', '08': 'notas de débito', '09': 'guías de remisión' }[type];
      if (!new RegExp(`^${prefix}[A-Z0-9]{3}$`).test(series))
        throw new AppError(type === '07' || type === '08' ? `La serie de ${name} empieza con F (notas de facturas) o B (notas de boletas) y tiene 4 caracteres (ej. F${type === '07' ? 'C' : 'D'}01).` : `La serie de ${name} empieza con ${prefix} y tiene 4 caracteres (ej. ${prefix}001).`);
      if (await db.prepare('SELECT id FROM fiscal_series WHERE type=? AND series=?').bind(type, series).first()) throw new AppError('Esa serie ya está registrada.', 409);
      add('INSERT INTO fiscal_series (id,type,series,next_number) VALUES (?,?,?,?)', newId('SER'), type, series, next);
    }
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
    // Printed-document branding. Older clients do not send these fields: keep what is stored.
    const kept = (key: string, column: string, max: number) => (p[key] === undefined ? String(company[column] ?? '') : s(key, max, true));
    const color = p.brandColor === undefined ? String(company.brand_color) : s('brandColor', 7).toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color)) throw new AppError('Elige un color de marca válido.');
    const email = kept('documentEmail', 'email', 254).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('El correo de los documentos no es válido.');
    let website = kept('website', 'website', 200);
    if (website && !/^https?:\/\//i.test(website)) website = 'https://' + website;
    if (website && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(website)) throw new AppError('La página web no es válida.');
    const validity = p.quoteValidityDays === undefined ? Number(company.quote_validity_days) : n('quoteValidityDays', 1, 365);
    if (!Number.isInteger(validity)) throw new AppError('La validez de la cotización es un número entero de días (1 a 365).');
    add(
      'UPDATE company_settings SET brand_color=?,phone=?,email=?,website=?,bank_accounts=?,quote_validity_days=?,quote_terms=?,document_note=? WHERE id=?',
      color,
      kept('phone', 'phone', 60),
      email,
      website,
      kept('bankAccounts', 'bank_accounts', 600),
      validity,
      kept('quoteTerms', 'quote_terms', 1000),
      kept('documentNote', 'document_note', 500),
      'main',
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
