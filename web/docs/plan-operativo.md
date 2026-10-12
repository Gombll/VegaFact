# Plan de desarrollo operativo

SUNAT se implementará al final, según la prioridad indicada por la empresa.

**PostgreSQL y multiempresa activados (24/09/2026):** esquema, reglas, backend HTTP, autenticación y respaldos usan PostgreSQL. Datos reales y archivos migrados y verificados. La cuenta propietaria de plataforma da de alta clientes y sus administradores desde `/platform`; los miembros de varias empresas pueden cambiar entre ellas. El propietario puede crear o vincular el emisor correspondiente en ApiFact tras configurar la conexión privada. La emisión fiscal queda para la etapa SUNAT. Ver `postgres-multiempresa.md`.

1. **Completado: cargos de alquiler.** Períodos vencidos, liquidación parcial al devolver, prevención de duplicados, cuenta por cobrar y PDF.
2. **Completado: anulación total de documentos internos y reembolsos.** Motivo y responsable, reposición opcional de existencias recibidas, corrección del último cargo de alquiler, pagos conservados, reembolsos parciales/completos y constancia PDF. No incluye notas fiscales ni ajustes parciales de partidas.
3. **Completado: caja y liquidación de garantías.** Apertura, movimientos manuales, arqueo/cierre inmutable, CSV y acta PDF. Cobros, reembolsos y garantías en efectivo vinculados automáticamente. Aplicación de garantías a deudas, devoluciones parciales y penalidades con cargo explícito e historial.
4. **Completado: respaldo y acceso local.** Respaldo completo de PostgreSQL y archivos privados con verificación y restauración probada. Correo y contraseña por usuario, configuración inicial del administrador conservando datos, permisos por rol, cierre de sesión y revocación al cambiar contraseñas o restaurar. No incluye recuperación por correo ni autenticación de equipos en red.
5. **Compras, proveedores y almacenes implementados (ver 5b).** Compras recibidas, cuentas por pagar, pagos parciales vinculados a caja, CSV, PDF y anulación sin pagos. Almacenes con saldos separados y transferencias inmediatas de productos, historial y CSV; operaciones comerciales desde el principal. Pendientes: devoluciones de compras pagadas/parciales, corrección de pagos, órdenes y recepción parcial; selección de almacén en ventas/compras, tránsito y traslado individual de botellas.
5b. **Completado: órdenes de compra, recepción parcial, devoluciones y precios.** Órdenes recibidas en partes, devoluciones por partida con saldo a favor y reembolsos, e historial de precios por producto. Ver `compras-y-proveedores.md`. Pendiente: corrección de pagos y selección de almacén en compras.
5c. **Completado: almacén elegible, conteo físico, kardex y alertas de mínimo.** Ventas y compras desde cualquier almacén con traslado automático, conteos físicos con ajuste por almacén, kardex por producto y alerta de stock bajo mínimo. Ver `almacenes-y-transferencias.md`.
5d. **Completado: ficha y estado de cuenta del cliente.** Direcciones de entrega sugeridas, estado de cuenta con saldo corrido y PDF, uso del límite de crédito y condiciones generales en los contratos. Ver `clientes.md`.
6. **Reparto y evidencia implementados; siguiente: QR y captura directa de firma.** Conductores, rutas, asignación única, orden de visita, inicio, seguimiento, cierre y CSV. Evidencia con receptor, observaciones, fotografía e imagen de firma adjuntas, PDF e historial inmutable. Pendientes: incidencias/reprogramación, QR y firma dibujada en pantalla; ver `reparto.md` y `evidencia-de-entrega.md`.
6b. **Completado: mantenimiento e inspecciones.** Listas de verificación por trabajo, mediciones de la prueba hidrostática, rechazo con reparación o retiro definitivo, vencimientos hidrostáticos separados de las inspecciones periódicas, alertas a 30 días e historial técnico por botella. Ver `mantenimiento-e-inspecciones.md`.
6c. **Completado: etiquetas QR, escaneo e informe técnico.** Hojas A4 de etiquetas 70 × 37 mm, escaneo con cámara o lectora en búsqueda, alquiler y órdenes técnicas, y orden de trabajo o informe técnico en PDF. Ver `etiquetas-qr.md`. Punto 6 completo (ver 6e).
6d. **Completado: firma trazada en pantalla.** Panel táctil en la evidencia de entrega, origen de la firma registrado e incrustado en la constancia. Ver `evidencia-de-entrega.md`.
6e. **Completado: vehículos, carga, incidencias y reprogramación.** Capacidad por vehículo, botellas en transporte durante la ruta, incidencias por parada con retorno al almacén y reprogramación de entregas. Ver `reparto.md`.
7. **Completado: reportes ampliados.** Resumen del periodo, rentabilidad estimada por producto y cliente, antigüedad de cuentas por cobrar, botellas, rotación y garantías, con exportación Excel e impresión. Ver `reportes.md`. Pendiente: conciliación bancaria.
8. **Último: SUNAT.** Seguir `plan-sunat.md` cuando se complete la preparación operativa.

## Uso de las anulaciones

Ventas y Cobros separan ahora las operaciones mediante paneles con títulos, iconos y cabeceras: documentos en azul, anulación en rojo suave, dinero pendiente en ámbar e historial en gris. El color acompaña al texto y no es el único indicador. La separación no cambia las reglas de pagos ni anulaciones.

En Ventas o Cobros, abre Anulaciones y reembolsos. Elige el documento, indica si los productos se recibieron físicamente y escribe un motivo. Confirmar elimina el saldo exigible y conserva los importes y pagos como historial. Solo Administrador y Contador pueden anular o registrar reembolsos.

Si hubo pagos, el dinero queda pendiente de devolución. Registra cada reembolso cuando se haya realizado; el sistema no ejecuta transferencias bancarias. El total no puede exceder lo pagado. La constancia se puede guardar, descargar e imprimir.

Los documentos y cargos anulados no se borran ni reactivan. Solo se anula el último cargo vigente de cada alquiler; para corregir uno anterior, se anulan sus sucesores primero. La cotización original permanece vinculada a la venta anulada y no se reconvierte automáticamente. Para reemplazar una venta se registra una nueva.

Los PDF anteriores son copias históricas e inmutables. Genera una nueva versión del comprobante anulado para obtener el título ANULADO y su motivo; las copias descargadas previamente no se modifican.
