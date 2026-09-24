# Compras, proveedores y cuentas por pagar

Disponible en **Compras** para Administrador y Contador. Los demás roles no reciben los costos, deudas ni documentos de compras en el estado ni pueden descargar sus PDF.

1. En **Proveedores**, registra documento, razón social y contacto. Puedes editar los datos conservando su identidad y sus compras.
2. Crea los productos o servicios en **Inventario** si todavía no existen.
3. En **Nueva compra**, selecciona proveedor, comprobante, fecha y vencimiento. Añade partidas con cantidades y costos netos; introduce el impuesto total que figura en el comprobante. No se determina automáticamente el tratamiento tributario de la compra.
4. Confirma únicamente productos ya recibidos. El backend registra partidas, deuda e ingreso de existencias en una transacción. Los servicios no modifican stock. Las partidas repetidas de un producto se agrupan para el movimiento de almacén.
5. Abre **Ver compra** para consultar partidas, registrar pagos parciales o totales y generar el PDF interno de compra o pago. Puedes descargarlo, guardarlo e imprimirlo con los controles habituales.

Los pagos no pueden exceder el saldo ni preceder la compra. Los pagos en efectivo requieren caja abierta de hoy y efectivo suficiente; generan una salida automática, sin registrar otra salida manual. Transferencia, tarjeta y Yape/Plin requieren referencia y no modifican el efectivo físico. El sistema registra pagos ya realizados, no ejecuta transferencias.

El resumen distingue deuda pendiente y vencida en fecha de Lima. **Exportar cuentas por pagar** descarga los saldos vigentes en CSV. Las compras anuladas no generan deuda.

La anulación total está disponible para compras sin pagos. Exige motivo, confirmación de devolución física y existencias suficientes; revierte el ingreso y conserva las partidas y el historial. El comprobante permanece reservado para ese proveedor aun después de anularse. No se borran pagos ni documentos. Los PDF ya generados permanecen históricos; genera una nueva versión para reflejar una anulación.

Límites de esta etapa: recepción completa en el almacén principal, moneda PEN, sin órdenes de compra previas, recepción parcial, devoluciones parciales, anulación de pagos o compras pagadas, adjunto del comprobante original, costos promedio ni conciliación bancaria. La edición de datos del proveedor afecta los PDF nuevos; los ya guardados conservan los datos anteriores. Multi almacén y transferencias siguen pendientes.

Pruebas: recepción y agrupación, servicios sin stock, reintentos sin duplicados, comprobante repetido, pago excesivo, caja cerrada o insuficiente con reversión completa, pagos parciales, permisos, PDF persistido, anulación sin pagos, stock insuficiente e historial inmutable.
