# Evidencia de entrega

En **Entregas**, después de la lista operativa, está el bloque **Evidencia de recepción**. Administración y Almacén pueden registrar evidencia de una entrega confirmada o cerrada después de una devolución. Los usuarios autenticados que consultan las entregas pueden abrir sus constancias y adjuntos.

Selecciona la entrega, indica el nombre de quien recibió y agrega observaciones. Puedes adjuntar una fotografía PNG/JPEG de hasta 2 MB y una imagen de firma de hasta 1 MB. Cada imagen admite hasta 12 megapíxeles y 6000 píxeles por lado. Los adjuntos son opcionales; el receptor es obligatorio.

**Guardar evidencia y constancia** conserva el registro, el PDF y los archivos originales. El PDF incluye empresa, entrega, cliente, dirección, botella, alquiler, receptor, responsable, fecha de registro y observaciones; cada imagen adjunta ocupa una página adicional. Los controles permiten abrir/imprimir el PDF, descargarlo y consultar cada imagen.

Un fallo de conexión conserva el envío para reintentarlo sin duplicar. Los registros guardados son inmutables; una corrección se agrega como nueva evidencia con su explicación. La evidencia no confirma automáticamente una entrega ni modifica el contrato. La fecha de entrega procede del registro operativo; la fecha de creación de la evidencia queda registrada por separado.

Los archivos se almacenan en R2 local junto con los documentos y se incluyen en el respaldo completo de `.wrangler/state`. Las rutas de descarga requieren sesión y no exponen claves de almacenamiento en el estado de la aplicación.

La firma adjunta es una imagen aportada por el operador. No se captura el trazo en pantalla, no se verifica la identidad del firmante y no constituye una firma digital certificada. No hay captura desde una aplicación móvil ni acceso de clientes externos. QR y captura directa de firma siguen pendientes.

Pruebas: permisos, rechazo antes de confirmar entrega, validación de tipo de imagen, PDF con adjuntos, reintento concurrente, rechazo de contenido diferente con el mismo identificador, limpieza ante fallo de almacenamiento, conservación del historial e integridad referencial. La primera página del PDF de prueba fue renderizada y revisada.
