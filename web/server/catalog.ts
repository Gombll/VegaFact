import { AppError, cents, choice, newId, today } from './core.ts';
import type { CommandContext } from './command-context.ts';
import { ubigeoField } from './ubigeo.ts';

/**
 * Mobile number for WhatsApp in international digits. Spaces, dashes and brackets are ignored;
 * a 9-digit Peruvian mobile (9xxxxxxxx) gets the country code 51. Empty clears it.
 */
export function mobileField(value: unknown) {
  if (typeof value !== 'string') throw new AppError('Celular inválido.');
  const raw = value.trim();
  if (!raw) return '';
  if (raw.length > 30 || !/^\+?[\d\s().-]+$/.test(raw)) throw new AppError('Celular inválido: usa solo números, con código de país si no es de Perú.');
  const digits = raw.replace(/\D/g, '');
  const full = /^9\d{8}$/.test(digits) ? '51' + digits : digits;
  if (!/^\d{10,15}$/.test(full)) throw new AppError('Celular inválido: ingresa 9 dígitos (Perú) o el número con código de país.');
  return full;
}

/** Optional weight in kg: empty keeps it unknown. */
export function weightField(value: unknown, label: string) {
  if (value === undefined || value === null || value === '') return null;
  const kg = Number(value);
  if (!Number.isFinite(kg) || kg <= 0 || kg > 100000) throw new AppError(`${label}: ingresa un peso en kg mayor que cero.`);
  return Math.round(kg * 1000) / 1000;
}

export const catalogActions: readonly string[] = ['Cliente', 'Dirección de cliente', 'Quitar dirección', 'Botella', 'Producto', 'Movimiento'];

export async function catalogCommand(ctx: CommandContext) {
  const { action, add, p, db, company, s, n, m, dt, one, log, movement } = ctx;
  if (action === 'Dirección de cliente') {
    const client = await one('SELECT id FROM client WHERE id=?', s('client', 100));
    const label = s('label', 80);
    if (await db.prepare('SELECT id FROM client_address WHERE client_id=? AND lower(label)=lower(?) AND active').bind(client.id, label).first())
      throw new AppError('El cliente ya tiene una dirección con ese nombre.', 409);
    add(
      'INSERT INTO client_address (id,client_id,label,address,contact,phone,ubigeo) VALUES (?,?,?,?,?,?,?)',
      newId('DIR'),
      client.id,
      label,
      s('address', 500),
      s('contact', 150, true),
      s('phone', 30, true),
      ubigeoField(p.ubigeo, 'Ubigeo de la dirección'),
    );
  } else if (action === 'Quitar dirección') {
    // Addresses are kept for history; removing one only hides it from new operations.
    const address = await one('SELECT id,active FROM client_address WHERE id=?', s('target', 100));
    if (!address.active) throw new AppError('La dirección ya fue quitada.');
    add('UPDATE client_address SET active=false WHERE id=?', address.id);
  } else if (action === 'Cliente') {
    const doc = s('doc', 11);
    if (!/^(\d{8}|\d{11})$/.test(doc))
      throw new AppError('DNI de 8 dígitos o RUC de 11 dígitos requerido.');
    const name = s('name'),
      contact = s('contact', 200, true),
      address = s('address', 500, true),
      email = s('email', 254, true);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new AppError('Correo inválido.');
    // Mobile for WhatsApp: forms that do not send it keep the stored one.
    const phone = p.phone === undefined ? null : mobileField(p.phone);
    const credit = cents(p.credit ?? 0, 'Límite de crédito');
    // Forms that do not send the ubigeo keep the stored one.
    const ubigeo = p.ubigeo === undefined ? null : ubigeoField(p.ubigeo, 'Ubigeo de la dirección');
    if (p.target) {
      const existing = await one(
        'SELECT id,doc FROM client WHERE id=?',
        s('target'),
      );
      if (existing.doc !== doc)
        throw new AppError(
          'El documento de un cliente registrado no puede cambiar.',
        );
      add(
        'UPDATE client SET name=?,contact=?,address=?,email=?,credit_cents=?,ubigeo=COALESCE(?,ubigeo),phone=COALESCE(?,phone) WHERE id=?',
        name,
        contact,
        address,
        email,
        credit,
        ubigeo,
        phone,
        s('target'),
      );
    } else
      add(
        'INSERT INTO client (id,doc,name,contact,address,email,credit_cents,ubigeo,phone) VALUES (?,?,?,?,?,?,?,?,?)',
        doc,
        doc,
        name,
        contact,
        address,
        email,
        credit,
        ubigeo ?? '',
        phone ?? '',
      );
  } else if (action === 'Botella') {
    const code = s('code', 60).toUpperCase(),
      gas = choice(
        p.gas,
        ['Oxígeno', 'Argón', 'Nitrógeno', 'Dióxido de carbono', 'Acetileno'],
        'Gas',
      ),
      next = dt('date');
    if (next < today())
      throw new AppError('La prueba hidrostática está vencida.');
    const symbols: Record<string, string> = {
      Oxígeno: 'O₂',
      Argón: 'Ar',
      Nitrógeno: 'N₂',
      'Dióxido de carbono': 'CO₂',
      Acetileno: 'C₂H₂',
    };
    const state = choice(
      p.state ?? 'Vacía',
      ['Disponible', 'Vacía'],
      'Estado inicial',
    );
    const lastTest = p.lastTest ? dt('lastTest') : '';
    if (lastTest && (lastTest > today() || lastTest >= next))
      throw new AppError('La última prueba debe ser pasada y anterior a la próxima.');
    add(
      'INSERT INTO bottle (id,gas,symbol,capacity,state,location,date,serial,brand,owner,manufactured,last_test,gross_weight_kg) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      code,
      gas,
      symbols[gas],
      s('capacity', 60),
      state,
      company.warehouse,
      next,
      s('serial', 100, true) || null,
      s('brand', 100, true),
      choice(
        p.owner ?? 'Empresa',
        ['Empresa', 'Cliente', 'Tercero'],
        'Propietario',
      ),
      p.manufactured ? dt('manufactured') : '',
      lastTest,
      weightField(p.grossWeight, 'Peso de la botella llena'),
    );
    log(
      code,
      'Registro de botella · ' + state,
      company.warehouse,
      'Alta individual',
    );
  } else if (action === 'Producto') {
    const code = s('code', 60).toUpperCase(),
      kind = choice(p.kind, ['Gas', 'Accesorio', 'Servicio'], 'Tipo'),
      unit = choice(
        p.unit,
        ['m³', 'kg', 'unidad', 'día', 'semana', 'mes', 'servicio'],
        'Unidad',
      );
    const gas =
      kind === 'Gas'
        ? choice(
            p.gas,
            [
              'Oxígeno',
              'Argón',
              'Nitrógeno',
              'Dióxido de carbono',
              'Acetileno',
            ],
            'Gas permitido',
          )
        : null;
    // SUNAT IGV treatment: 10 taxed, 20 exempt, 30 unaffected. Decided with the accountant per product.
    const taxCategory = choice(p.taxCategory ?? '10', ['10', '20', '30'], 'Tratamiento del IGV');
    if (p.target) {
      const old = await one('SELECT * FROM product WHERE id=?', s('target'));
      if (old.id !== code || old.kind !== kind || old.unit !== unit)
        throw new AppError(
          'Código, tipo y unidad no pueden cambiar en un producto existente.',
        );
      if (old.gas && old.gas !== gas)
        throw new AppError(
          'El gas de un producto existente no puede cambiar; registra otro producto.',
        );
      add(
        'UPDATE product SET name=?,minimum=?,price_cents=?,gas=?,tax_category=?,unit_weight_kg=? WHERE id=?',
        s('name'),
        n('minimum'),
        m('price'),
        gas,
        p.taxCategory === undefined ? old.tax_category : taxCategory,
        p.unitWeight === undefined ? old.unit_weight_kg : weightField(p.unitWeight, 'Peso por unidad'),
        old.id,
      );
    } else
      add(
        'INSERT INTO product (id,name,unit,stock,minimum,price_cents,kind,gas,tax_category,unit_weight_kg) VALUES (?,?,?,0,?,?,?,?,?,?)',
        code,
        s('name'),
        unit,
        n('minimum'),
        m('price'),
        kind,
        gas,
        taxCategory,
        weightField(p.unitWeight, 'Peso por unidad'),
      );
  } else if (action === 'Movimiento') {
    const product = await one('SELECT * FROM product WHERE id=?', s('product'));
    movement(
      product,
      choice(
        p.type,
        ['Entrada', 'Salida', 'Ajuste positivo', 'Ajuste negativo'],
        'Tipo',
      ),
      n('quantity', 0.001),
      s('reference', 500),
      dt('date'),
    );
  }
}
