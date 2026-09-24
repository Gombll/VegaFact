# Reparto y conductores

La vista **Reparto** permite registrar conductores, planificar rutas con vehículo y fecha, asignar entregas en orden de visita y consultar su avance. Administración y Almacén pueden operar; los demás roles tienen consulta.

1. Registra el conductor con documento, licencia y teléfono. Estos datos se guardan como referencia; el sistema no verifica la vigencia de la licencia.
2. Programa las entregas de alquiler desde **Entregas**.
3. En **Reparto**, selecciona conductor, fecha, vehículo y las entregas disponibles en el orden de visita. Una entrega no puede pertenecer a dos rutas vigentes.
4. Inicia la ruta cuando llegue su fecha. Un conductor solo puede tener una ruta en reparto a la vez.
5. Confirma las recepciones desde **Entregas**. Iniciar el reparto no confirma entregas ni cambia automáticamente la ubicación de las botellas.
6. Finaliza la ruta cuando todas sus entregas estén confirmadas. Las entregas cerradas por una devolución posterior también cuentan como realizadas.

Se puede cancelar una planificación antes de iniciarla, conservando sus paradas como historial y liberando las entregas pendientes para otra ruta. No se borran rutas ni paradas. Las rutas iniciadas no se cancelan ni reabren en esta etapa.

**Exportar hoja de ruta CSV** incluye orden, cliente, dirección, botella, estado, conductor, placa y fecha. La ruta conserva su propio conductor; el responsable histórico de la entrega no se sobrescribe.

Pendiente: edición y desactivación de conductores, cambio de paradas, reprogramación, incidencias y entregas fallidas, comprobación de disponibilidad del vehículo, mapas/optimización, QR, fotografías y firmas de recepción. La aplicación continúa limitada al equipo local; no hay portal móvil para conductores ni guías SUNAT.

Validación automatizada: asignación única, reintentos idempotentes, cancelación y reasignación, inicio sin entrega automática, rechazo de cierre incompleto, confirmación y cierre, roles e historial inmutable.

Evidencia disponible desde Entregas: receptor, observaciones, fotografía e imagen de firma adjuntas y PDF. La captura directa de firma y QR siguen pendientes; consulta evidencia-de-entrega.md.
