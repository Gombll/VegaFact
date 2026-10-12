# Compras, proveedores y cuentas por pagar

Disponible en **Compras** para Administrador y Contador. Los demás roles no reciben los costos, deudas ni documentos de compras en el estado ni pueden descargar sus PDF.

## Proveedores y productos

En **Proveedores**, registra documento, razón social y contacto. Puedes editar los datos conservando su identidad y sus compras. Crea los productos o servicios en **Inventario** si todavía no existen.

## Órdenes de compra

En **Órdenes** registra lo pedido al proveedor: fecha, entrega esperada y partidas con cantidad y costo pactado. Una orden no ingresa existencias ni genera deuda.

**Registrar recepción** abre **Nueva compra** con las cantidades pendientes de la orden. Ajusta lo que realmente llegó y el costo al del comprobante; no puedes recibir más de lo pendiente. Cada recepción es una compra normal, vinculada a la orden. El estado de la orden avanza solo:

- *Abierta*: sin recepciones. Se puede **anular** con motivo.
- *Parcial*: recibida en parte. Se puede **cerrar** con motivo cuando el resto ya no llegará.
- *Recibida*: todo lo pedido llegó.

Si anulas una recepción, la orden vuelve a esperar lo que esa recepción había ingresado. La lista marca como atrasadas las órdenes abiertas o parciales con la entrega esperada vencida.

## Compras y recepciones

Puedes registrar una compra sin orden. Selecciona proveedor, comprobante, fecha y vencimiento, añade partidas con cantidades y costos netos, e introduce el impuesto total del comprobante. No se determina automáticamente el tratamiento tributario de la compra.

El backend registra partidas, deuda e ingreso de existencias en una transacción. Los servicios no modifican stock, y las partidas repetidas de un producto se agrupan para el movimiento de almacén.

## Pagos

Abre **Ver compra** para consultar partidas y registrar pagos parciales o totales. Los pagos no pueden exceder el saldo ni preceder la compra. Los pagos en efectivo requieren caja abierta de hoy y efectivo suficiente, y generan una salida automática. Transferencia, tarjeta y Yape/Plin requieren referencia y no modifican el efectivo físico. El sistema registra pagos ya realizados, no ejecuta transferencias.

## Devoluciones al proveedor

**Devolver productos al proveedor** permite devolver parte de cualquier partida recibida, con fecha y motivo. Retira las existencias (tiene que haber stock suficiente) y reduce lo adeudado. El importe es el costo de lo devuelto más la parte proporcional del impuesto del comprobante. No se puede devolver más de lo recibido menos lo ya devuelto.

Si la compra ya estaba pagada, la devolución deja un **saldo a favor**. **Registrar reembolso recibido** anota lo que el proveedor devuelve: un reembolso en efectivo entra a la caja de hoy, y los demás medios piden la referencia, por ejemplo la nota de crédito o la operación. El reembolso no puede superar el saldo a favor. Las devoluciones y los reembolsos no se editan ni se borran.

## Saldos, precios y anulación

El resumen distingue la deuda pendiente, la vencida y el saldo a favor por cobrar a proveedores. **Exportar cuentas por pagar** descarga los saldos vigentes en CSV, con lo devuelto.

**Precios** muestra, por producto, el historial de costos de las compras vigentes: fecha, proveedor, comprobante, cantidad y costo unitario. Incluye el último costo, el promedio ponderado, el mínimo, el máximo y la variación frente a la compra anterior.

La **anulación total** está disponible para compras sin pagos ni devoluciones. Exige motivo, confirmación de devolución física y existencias suficientes. Revierte el ingreso y conserva las partidas y el historial. El comprobante permanece reservado para ese proveedor aun después de anularse. Para una compra pagada, registra una devolución en lugar de anularla.

El PDF de la compra incluye la orden de origen, las devoluciones, los reembolsos y el total después de devoluciones. Los PDF ya generados permanecen históricos; genera una nueva versión para reflejar cambios.

## Límites

Recepción en el almacén principal, moneda PEN, sin corrección o anulación de pagos registrados, sin adjunto del comprobante original, sin costo promedio contable de inventario ni conciliación bancaria.

## Pruebas (PostgreSQL)

Recepción y agrupación, servicios sin stock, comprobante repetido, pago excesivo, caja cerrada o insuficiente con reversión completa, pagos parciales, permisos y anulación sin pagos. Además: orden recibida en partes con exceso rechazado, anulación de una recepción que reabre la orden, cierre de orden, devolución con la parte del impuesto, devolución que excede lo recibido, pago bloqueado tras saldar, reembolso dentro y fuera del saldo a favor, anulación bloqueada con pagos, historial inmutable y aislamiento entre empresas.
