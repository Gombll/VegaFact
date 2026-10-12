# Evidencia de entrega

En **Entregas**, después de la lista operativa, está el bloque **Evidencia de recepción**. Administración y Almacén pueden registrar evidencia de una entrega confirmada, o cerrada después de una devolución. Los usuarios autenticados que consultan las entregas pueden abrir sus constancias y adjuntos.

Selecciona la entrega, indica el nombre de quien recibió y agrega observaciones. El receptor es obligatorio; la fotografía y la firma son opcionales.

## Firma de quien recibe

La firma se traza en el recuadro blanco con el dedo, un lápiz o el mouse. **Deshacer** quita el último trazo y **Borrar** limpia el recuadro. Un toque o una marca muy corta no cuentan como firma: el estado indica «Firma lista» cuando el trazo es suficiente. Se guarda una imagen PNG recortada a la firma, con fondo blanco.

Si el cliente firmó en papel, **Adjuntar una imagen de la firma en su lugar** permite subir una foto o un escaneo (PNG o JPEG de hasta 1 MB). La fotografía de la entrega admite hasta 2 MB. Cada imagen admite hasta 12 megapíxeles y 6000 píxeles por lado.

Cada evidencia registra el origen de la firma: **trazada en pantalla** o **imagen adjunta**. Los registros anteriores a esta versión con firma se muestran como imagen adjunta.

La firma es una imagen de conformidad de recepción. No verifica la identidad de quien firma ni es una firma digital certificada. Trazar no requiere teclado, así que quien no pueda dibujar puede adjuntar una imagen o dejar solo su nombre.

## Constancia y archivos

**Guardar evidencia y constancia** conserva el registro, el PDF y los archivos originales. El PDF incluye empresa, entrega, cliente, dirección, botella, alquiler, receptor, responsable, fecha de registro y observaciones. La firma trazada aparece en la primera página, bajo el nombre de quien recibió. La fotografía y una firma adjunta ocupan una página cada una. Los controles permiten abrir o imprimir el PDF, descargarlo y ver cada imagen.

Un fallo de conexión conserva el envío para reintentarlo sin duplicar. Los registros guardados son inmutables: una corrección se agrega como nueva evidencia con su explicación. La evidencia no confirma automáticamente una entrega ni modifica el contrato. La fecha de entrega procede del registro operativo; la fecha de creación de la evidencia queda registrada por separado.

Los archivos se guardan en los documentos privados de la empresa (`data/documents`) y se incluyen en el respaldo completo. Las rutas de descarga requieren sesión y no exponen claves de almacenamiento.

Pruebas (PostgreSQL): firma trazada incrustada en la primera página, firma adjunta en página propia, registro del origen, rechazo de una firma trazada que no sea PNG y compatibilidad con clientes que no envían el origen. Pruebas unitarias: un toque no es una firma y el recorte de la imagen.
