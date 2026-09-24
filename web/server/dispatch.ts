import { AppError, text, date, newId, today } from './core.ts';
import type { Actor, Database, Statement } from './core.ts';
export async function dispatchCommand(db: Database, actor: Actor, action: string, p: Record<string, unknown>): Promise<Statement[]> {
  if (action === 'Conductor') {
    const doc = text(p.doc, 'Documento', 20); if (!/^[a-zA-Z0-9-]{6,20}$/.test(doc)) throw new AppError('Documento de conductor inválido.');
    return [db.prepare('INSERT INTO driver (id,name,doc,phone,license) VALUES (?,?,?,?,?)').bind(newId('CHO'), text(p.name, 'Nombre', 150), doc.toUpperCase(), text(p.phone ?? '', 'Teléfono', 30, true), text(p.license, 'Licencia', 50))];
  }
  if (action === 'Ruta de reparto') {
    const driver = text(p.driver, 'Conductor', 100), on = date(p.date, 'Fecha');
    if (on < today()) throw new AppError('La ruta debe programarse para hoy o una fecha posterior.');
    if (!await db.prepare('SELECT id FROM driver WHERE id=?').bind(driver).first()) throw new AppError('Conductor inexistente.');
    if (!Array.isArray(p.deliveries) || !p.deliveries.length || p.deliveries.length > 100) throw new AppError('Selecciona entre 1 y 100 entregas.');
    const ids = p.deliveries.map((id) => text(id, 'Entrega', 100));
    if (new Set(ids).size !== ids.length) throw new AppError('No repitas entregas.');
    for (const id of ids) {
      const delivery = await db.prepare("SELECT id FROM delivery WHERE id=? AND state='Programada'").bind(id).first();
      if (!delivery) throw new AppError('Solo puedes asignar entregas programadas.');
      if (await db.prepare("SELECT s.id FROM dispatch_stop s JOIN dispatch_route r ON r.id=s.route_id WHERE s.delivery_id=? AND r.state<>'Cancelada'").bind(id).first()) throw new AppError('La entrega ya pertenece a una ruta.', 409);
    }
    const route = newId('RUT');
    return [db.prepare('INSERT INTO dispatch_route (id,driver_id,date,vehicle,note,actor_id) VALUES (?,?,?,?,?,?)').bind(route, driver, on, text(p.vehicle, 'Vehículo / placa', 30).toUpperCase(), text(p.note ?? '', 'Indicaciones', 1000, true), actor.id), ...ids.map((id, i) => db.prepare('INSERT INTO dispatch_stop (id,route_id,delivery_id,position) VALUES (?,?,?,?)').bind(newId('PAR'), route, id, i + 1))];
  }
  const id = text(p.route, 'Ruta', 100), route = await db.prepare('SELECT * FROM dispatch_route WHERE id=?').bind(id).first<{ state: string; date: string; driver_id: string }>();
  if (!route) throw new AppError('Ruta inexistente.');
  if (action === 'Iniciar reparto') {
    if (route.state !== 'Planificada' || route.date > today()) throw new AppError('Solo puedes iniciar una ruta planificada cuya fecha haya llegado.');
    if (await db.prepare("SELECT id FROM dispatch_route WHERE driver_id=? AND state='En reparto'").bind(route.driver_id).first()) throw new AppError('El conductor ya tiene una ruta en reparto.');
    return [db.prepare("UPDATE dispatch_route SET state='En reparto',started_at=? WHERE id=?").bind(new Date().toISOString(), id)];
  }
  if (action === 'Finalizar reparto') {
    if (route.state !== 'En reparto') throw new AppError('Primero inicia el reparto.');
    if (await db.prepare("SELECT s.id FROM dispatch_stop s JOIN delivery d ON d.id=s.delivery_id WHERE s.route_id=? AND d.state NOT IN ('Entregada','Cerrada')").bind(id).first()) throw new AppError('Confirma todas las entregas antes de finalizar la ruta.');
    return [db.prepare("UPDATE dispatch_route SET state='Finalizada',closed_at=? WHERE id=?").bind(new Date().toISOString(), id)];
  }
  if (route.state !== 'Planificada') throw new AppError('Solo puedes cancelar rutas que aún no se iniciaron.');
  return [db.prepare("UPDATE dispatch_route SET state='Cancelada',closed_at=? WHERE id=?").bind(new Date().toISOString(), id)];
}
