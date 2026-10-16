import { AppError, text, number, choice, date, newId, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';

export const dispatchActions: readonly string[] = [
  'Conductor',
  'Vehículo',
  'Ruta de reparto',
  'Iniciar reparto',
  'Incidencia de entrega',
  'Reprogramar entrega',
  'Finalizar reparto',
  'Cancelar ruta',
];

export const incidentReasons = ['Cliente ausente', 'Dirección incorrecta', 'Rechazo del cliente', 'Acceso restringido', 'Falla del vehículo', 'Otro'];

type Route = { id: string; state: string; date: string; driver_id: string; vehicle: string; vehicle_id: string | null };
type Stop = { delivery_id: string; bottle_id: string; delivery_state: string; bottle_state: string; incident: string | null };

/** Deliveries assigned to a route that is not cancelled and where they did not fail (no incident). */
const ACTIVE_ASSIGNMENT =
  "SELECT s.id FROM dispatch_stop s JOIN dispatch_route r ON r.id=s.route_id WHERE s.delivery_id=? AND r.state<>'Cancelada' AND NOT EXISTS (SELECT 1 FROM dispatch_incident i WHERE i.route_id=r.id AND i.delivery_id=s.delivery_id)";

export async function dispatchCommand(db: Database, actor: Actor, action: string, p: Record<string, unknown>): Promise<Statement[]> {
  const statements: Statement[] = [];
  const add = (sql: string, ...values: unknown[]) => { statements.push(db.prepare(sql).bind(...values)); };
  const log = (bottle: string, what: string, location: string, note: string) =>
    add('INSERT INTO bottle_history (id,bottle_id,date,action,location,note,actor_id) VALUES (?,?,?,?,?,?,?)', newId('HIS'), bottle, today(), what, location, note, actor.id);

  if (action === 'Conductor') {
    // Given names and surnames apart, as electronic guides require; name is how screens show the driver.
    const names = p.firstName !== undefined || p.target
      ? { first: text(p.firstName, 'Nombres', 100), family: text(p.familyName, 'Apellidos', 100) } : null;
    const name = names ? `${names.first} ${names.family}` : text(p.name, 'Nombre', 150);
    if (p.target) {
      const target = text(p.target, 'Conductor', 100);
      if (!await db.prepare('SELECT id FROM driver WHERE id=?').bind(target).first()) throw new AppError('Conductor inexistente.', 404);
      add('UPDATE driver SET name=?,first_name=?,family_name=?,license=? WHERE id=?', name, names!.first, names!.family, text(p.license, 'Licencia', 50), target);
      return statements;
    }
    const doc = text(p.doc, 'Documento', 20); if (!/^[a-zA-Z0-9-]{6,20}$/.test(doc)) throw new AppError('Documento de conductor inválido.');
    add('INSERT INTO driver (id,name,first_name,family_name,doc,phone,license) VALUES (?,?,?,?,?,?,?)', newId('CHO'), name, names?.first ?? '', names?.family ?? '', doc.toUpperCase(), text(p.phone ?? '', 'Teléfono', 30, true), text(p.license, 'Licencia', 50));
    return statements;
  }
  if (action === 'Vehículo') {
    const capacity = number(p.capacity, 'Capacidad (cilindros)', 1, 500);
    if (!Number.isInteger(capacity)) throw new AppError('La capacidad es un número entero de cilindros.');
    const description = text(p.description ?? '', 'Descripción', 150, true);
    if (p.target) {
      const target = text(p.target, 'Vehículo', 100);
      const current = await db.prepare('SELECT id FROM vehicle WHERE id=?').bind(target).first();
      if (!current) throw new AppError('Vehículo inexistente.', 404);
      const active = p.active === undefined ? true : p.active === true || p.active === 'true';
      if (!active && await db.prepare("SELECT id FROM dispatch_route WHERE vehicle_id=? AND state IN ('Planificada','En reparto')").bind(target).first())
        throw new AppError('El vehículo tiene rutas planificadas o en reparto.');
      add('UPDATE vehicle SET description=?,capacity=?,active=? WHERE id=?', description, capacity, active, target);
    } else {
      const plate = text(p.plate, 'Placa', 15).toUpperCase().replace(/\s+/g, '');
      if (!/^[A-Z0-9-]{5,15}$/.test(plate)) throw new AppError('Placa inválida.');
      add('INSERT INTO vehicle (id,plate,description,capacity) VALUES (?,?,?,?)', newId('VEH'), plate, description, capacity);
    }
    return statements;
  }
  if (action === 'Reprogramar entrega') {
    const delivery = text(p.delivery, 'Entrega', 100), on = date(p.date, 'Nueva fecha');
    const row = await db.prepare("SELECT d.id,d.date,d.bottle_id FROM delivery d WHERE d.id=? AND d.state='Programada'").bind(delivery).first<{ date: string; bottle_id: string }>();
    if (!row) throw new AppError('Solo puedes reprogramar entregas programadas.');
    if (on < today() || on === row.date) throw new AppError('Elige una fecha distinta, de hoy en adelante.');
    if (await db.prepare(ACTIVE_ASSIGNMENT).bind(delivery).first())
      throw new AppError('La entrega pertenece a una ruta vigente. Registra una incidencia o cancela la planificación primero.');
    add('UPDATE delivery SET date=? WHERE id=?', on, delivery);
    log(row.bottle_id, 'Entrega reprogramada', 'Sin cambio', `${row.date} → ${on}. ${text(p.note ?? '', 'Motivo', 500, true)}`.trim());
    return statements;
  }
  if (action === 'Ruta de reparto') {
    const driver = text(p.driver, 'Conductor', 100), on = date(p.date, 'Fecha');
    if (on < today()) throw new AppError('La ruta debe programarse para hoy o una fecha posterior.');
    if (!await db.prepare('SELECT id FROM driver WHERE id=?').bind(driver).first()) throw new AppError('Conductor inexistente.');
    const vehicle = await db.prepare('SELECT id,plate,capacity,active FROM vehicle WHERE id=?').bind(text(p.vehicle, 'Vehículo', 100)).first<{ id: string; plate: string; capacity: number; active: boolean }>();
    if (!vehicle || !vehicle.active) throw new AppError('Selecciona un vehículo activo.');
    if (!Array.isArray(p.deliveries) || !p.deliveries.length || p.deliveries.length > 100) throw new AppError('Selecciona entre 1 y 100 entregas.');
    const ids = p.deliveries.map((id) => text(id, 'Entrega', 100));
    if (new Set(ids).size !== ids.length) throw new AppError('No repitas entregas.');
    if (ids.length > vehicle.capacity) throw new AppError(`El vehículo ${vehicle.plate} lleva hasta ${vehicle.capacity} cilindros; seleccionaste ${ids.length}.`);
    for (const id of ids) {
      const delivery = await db.prepare("SELECT d.id,b.state AS bottle_state FROM delivery d JOIN bottle b ON b.id=d.bottle_id WHERE d.id=? AND d.state='Programada'").bind(id).first<{ bottle_state: string }>();
      if (!delivery) throw new AppError('Solo puedes asignar entregas programadas.');
      if (delivery.bottle_state !== 'Reservada') throw new AppError('Una botella seleccionada no está reservada en el almacén.');
      if (await db.prepare(ACTIVE_ASSIGNMENT).bind(id).first()) throw new AppError('La entrega ya pertenece a una ruta.', 409);
    }
    const route = newId('RUT');
    add('INSERT INTO dispatch_route (id,driver_id,date,vehicle,vehicle_id,note,actor_id) VALUES (?,?,?,?,?,?,?)', route, driver, on, vehicle.plate, vehicle.id, text(p.note ?? '', 'Indicaciones', 1000, true), actor.id);
    ids.forEach((id, i) => add('INSERT INTO dispatch_stop (id,route_id,delivery_id,position) VALUES (?,?,?,?)', newId('PAR'), route, id, i + 1));
    return statements;
  }

  const id = text(p.route, 'Ruta', 100), route = await db.prepare('SELECT * FROM dispatch_route WHERE id=?').bind(id).first<Route>();
  if (!route) throw new AppError('Ruta inexistente.');
  const stops = (
    await db
      .prepare(
        'SELECT s.delivery_id,d.bottle_id,d.state AS delivery_state,b.state AS bottle_state,i.id AS incident FROM dispatch_stop s JOIN delivery d ON d.id=s.delivery_id JOIN bottle b ON b.id=d.bottle_id LEFT JOIN dispatch_incident i ON i.route_id=s.route_id AND i.delivery_id=s.delivery_id WHERE s.route_id=? ORDER BY s.position',
      )
      .bind(id)
      .all<Stop>()
  ).results;
  const where = 'Vehículo ' + route.vehicle;

  if (action === 'Iniciar reparto') {
    if (route.state !== 'Planificada' || route.date > today()) throw new AppError('Solo puedes iniciar una ruta planificada cuya fecha haya llegado.');
    if (await db.prepare("SELECT id FROM dispatch_route WHERE driver_id=? AND state='En reparto'").bind(route.driver_id).first()) throw new AppError('El conductor ya tiene una ruta en reparto.');
    if (route.vehicle_id && await db.prepare("SELECT id FROM dispatch_route WHERE vehicle_id=? AND state='En reparto'").bind(route.vehicle_id).first()) throw new AppError(`El vehículo ${route.vehicle} ya está en reparto.`);
    add("UPDATE dispatch_route SET state='En reparto',started_at=? WHERE id=?", new Date().toISOString(), id);
    // Loading the vehicle: the reserved cylinders of pending stops leave the warehouse.
    for (const stop of stops.filter((s) => s.delivery_state === 'Programada' && s.bottle_state === 'Reservada')) {
      add("UPDATE bottle SET state='En transporte',location=? WHERE id=?", where, stop.bottle_id);
      log(stop.bottle_id, 'Carga en vehículo', where, 'Ruta ' + id);
    }
    return statements;
  }
  if (action === 'Incidencia de entrega') {
    if (route.state !== 'En reparto') throw new AppError('Las incidencias se registran durante el reparto.');
    const delivery = text(p.delivery, 'Entrega', 100), stop = stops.find((s) => s.delivery_id === delivery);
    if (!stop) throw new AppError('La entrega no pertenece a esta ruta.');
    if (stop.incident) throw new AppError('Esta parada ya tiene una incidencia.', 409);
    if (stop.delivery_state !== 'Programada') throw new AppError('La entrega ya fue confirmada.');
    const reason = choice(p.reason, incidentReasons, 'Motivo'), note = text(p.note ?? '', 'Detalle', 1000, reason !== 'Otro');
    const rescheduled = p.rescheduled ? date(p.rescheduled, 'Nueva fecha') : '';
    if (rescheduled && rescheduled <= today()) throw new AppError('La nueva fecha debe ser posterior a hoy.');
    add('INSERT INTO dispatch_incident (id,route_id,delivery_id,reason,note,rescheduled_date,created_at,actor_id) VALUES (?,?,?,?,?,?,?,?)', newId('INC'), id, delivery, reason, note, rescheduled, new Date().toISOString(), actor.id);
    if (rescheduled) add('UPDATE delivery SET date=? WHERE id=?', rescheduled, delivery);
    log(stop.bottle_id, 'Entrega no realizada · ' + reason, where, [note, rescheduled && 'Reprogramada para ' + rescheduled].filter(Boolean).join(' · '));
    return statements;
  }
  if (action === 'Finalizar reparto') {
    if (route.state !== 'En reparto') throw new AppError('Primero inicia el reparto.');
    if (stops.some((s) => !['Entregada', 'Cerrada'].includes(s.delivery_state) && !s.incident))
      throw new AppError('Confirma cada entrega o registra su incidencia antes de finalizar la ruta.');
    add("UPDATE dispatch_route SET state='Finalizada',closed_at=? WHERE id=?", new Date().toISOString(), id);
    // Cylinders that were not delivered come back to the warehouse, still reserved for their rental.
    const returning = stops.filter((s) => s.incident && s.bottle_state === 'En transporte');
    if (returning.length) {
      const company = await db.prepare("SELECT warehouse FROM company_settings WHERE id='main'").first<{ warehouse: string }>();
      for (const stop of returning) {
        add("UPDATE bottle SET state='Reservada',location=? WHERE id=?", company!.warehouse, stop.bottle_id);
        log(stop.bottle_id, 'Retorno al almacén', company!.warehouse, 'Entrega no realizada en la ruta ' + id);
      }
    }
    return statements;
  }
  if (route.state !== 'Planificada') throw new AppError('Solo puedes cancelar rutas que aún no se iniciaron.');
  add("UPDATE dispatch_route SET state='Cancelada',closed_at=? WHERE id=?", new Date().toISOString(), id);
  return statements;
}
