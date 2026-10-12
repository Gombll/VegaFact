# Reparto, vehículos e incidencias

La vista **Reparto** permite registrar conductores y vehículos, planificar rutas, seguir la carga de cada vehículo, registrar entregas no realizadas y reprogramarlas. Administración y Almacén pueden operar; los demás roles tienen consulta.

## Planificar

1. Registra el **conductor** (documento, licencia, teléfono) y el **vehículo** (placa, descripción, capacidad en cilindros). Los datos del conductor son de referencia: no se verifica la vigencia de la licencia.
2. Programa las entregas de alquiler desde **Entregas**.
3. En **Reparto**, elige conductor, fecha y vehículo, y marca las entregas en el orden de visita. La selección no puede superar la capacidad del vehículo, y cada botella debe estar reservada en el almacén. Una entrega no puede pertenecer a dos rutas vigentes.

Un vehículo desactivado deja de aparecer para rutas nuevas. No se puede desactivar mientras tenga rutas planificadas o en reparto. Las rutas anteriores a esta versión conservan la placa escrita a mano.

## Durante el reparto

- **Iniciar reparto** (cuando llega la fecha) carga el vehículo: las botellas pendientes pasan a *En transporte* con la ubicación «Vehículo PLACA». Un conductor y un vehículo solo pueden tener una ruta en reparto a la vez.
- Cada recepción se confirma desde **Entregas**: la botella pasa a *Alquilada* en la ubicación del cliente.
- Si una entrega no se realiza, usa **Registrar incidencia** en su parada. Motivos: cliente ausente, dirección incorrecta, rechazo del cliente, acceso restringido, falla del vehículo u otro (este último exige detalle). Puedes reprogramarla para una fecha posterior en el mismo paso. Las incidencias no se editan ni se borran.
- Una botella en tránsito no puede registrarse como devuelta.

## Finalizar

**Finalizar ruta** requiere que cada parada esté confirmada o tenga su incidencia. Al finalizar, las botellas no entregadas vuelven al almacén como *Reservada* para su alquiler. La entrega queda libre para otra ruta.

## Reprogramar

**Reprogramar una entrega** cambia la fecha de una entrega programada que no esté en una ruta vigente. Para mover una entrega que ya está en una ruta, cancela la planificación (antes de iniciarla) o registra su incidencia. Cada carga, incidencia, retorno y reprogramación queda en el historial de la botella.

## Historial y exportación

Se puede cancelar una planificación antes de iniciarla: sus paradas se conservan como historial y las entregas quedan libres. No se borran rutas, paradas ni incidencias, y las rutas iniciadas no se cancelan ni reabren.

**Exportar hoja de ruta CSV** incluye orden, cliente, dirección, botella, estado, incidencia, conductor, placa y fecha.

Pendiente: edición de conductores, cambio de paradas de una ruta planificada, mapas u optimización de recorridos, portal móvil para conductores y guías de remisión SUNAT (etapa de facturación). La evidencia de recepción, con firma y fotografía, está en `evidencia-de-entrega.md`.

Validación automatizada (PostgreSQL): capacidad del vehículo, carga al iniciar, bloqueo de devolución en tránsito, cierre exigiendo confirmación o incidencia, incidencia única e inmutable incluso para el administrador de la base, reprogramación con la incidencia, retorno al almacén, reasignación de la entrega fallida, bloqueo de la reprogramación mientras está en ruta, desactivación del vehículo y aislamiento entre empresas.
