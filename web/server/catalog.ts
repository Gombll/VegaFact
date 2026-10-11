import { AppError, cents, choice, today } from './core.ts';
import type { CommandContext } from './command-context.ts';

export const catalogActions: readonly string[] = ['Cliente', 'Botella', 'Producto', 'Movimiento'];

export async function catalogCommand(ctx: CommandContext) {
  const { action, add, p, company, s, n, m, dt, one, log, movement } = ctx;
  if (action === 'Cliente') {
    const doc = s('doc', 11);
    if (!/^(\d{8}|\d{11})$/.test(doc))
      throw new AppError('DNI de 8 dígitos o RUC de 11 dígitos requerido.');
    const name = s('name'),
      contact = s('contact', 200, true),
      address = s('address', 500, true),
      email = s('email', 254, true);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new AppError('Correo inválido.');
    const credit = cents(p.credit ?? 0, 'Límite de crédito');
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
        'UPDATE client SET name=?,contact=?,address=?,email=?,credit_cents=? WHERE id=?',
        name,
        contact,
        address,
        email,
        credit,
        s('target'),
      );
    } else
      add(
        'INSERT INTO client (id,doc,name,contact,address,email,credit_cents) VALUES (?,?,?,?,?,?,?)',
        doc,
        doc,
        name,
        contact,
        address,
        email,
        credit,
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
      'INSERT INTO bottle (id,gas,symbol,capacity,state,location,date,serial,brand,owner,manufactured,last_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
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
        'UPDATE product SET name=?,minimum=?,price_cents=?,gas=? WHERE id=?',
        s('name'),
        n('minimum'),
        m('price'),
        gas,
        old.id,
      );
    } else
      add(
        'INSERT INTO product (id,name,unit,stock,minimum,price_cents,kind,gas) VALUES (?,?,?,0,?,?,?,?)',
        code,
        s('name'),
        unit,
        n('minimum'),
        m('price'),
        kind,
        gas,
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
