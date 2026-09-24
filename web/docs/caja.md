# Caja de efectivo

En el menú **Caja**, Administrador o Contador puede abrir una caja con el efectivo contado, registrar ingresos/retiros y cerrarla. Vendedor puede consultar y registrar cobros desde Ventas/Cobros cuando exista una caja de hoy.

Solo puede existir una caja abierta para toda la empresa. Se permiten varios turnos en un día, cerrando el anterior. Cada apertura requiere contar y registrar el fondo inicial: el saldo de un cierre anterior no se copia automáticamente.

## Movimientos automáticos

- Pagos y ventas al contado en Efectivo: entrada.
- Reembolsos realizados en Efectivo: salida. Anular una venta por sí solo no mueve efectivo.
- Nuevas garantías recibidas en Efectivo: entrada. Al devolver una garantía parcial o totalmente, se elige el medio realmente utilizado y se genera una salida si es efectivo. Aplicar una garantía a una deuda no genera entrada nueva de efectivo.
- Transferencias, Tarjeta y Yape/Plin no modifican el efectivo físico y se consultan en Cobros.

Se requiere una caja abierta con fecha de hoy (Lima); los cobros y garantías en efectivo deben registrarse con fecha de hoy. Una caja de días anteriores se puede cerrar, pero no recibir nuevos movimientos. Si falta caja o efectivo, se revierte toda la operación, incluyendo pago/reembolso/garantía, para evitar saldos incompletos.

Los registros anteriores a esta actualización no se importan al libro de caja. El fondo inicial debe reflejar el efectivo real existente. Las garantías antiguas figuran con medio de recepción «Sin registrar»; al devolverlas ahora se elige expresamente el medio de devolución. Si es efectivo, Caja registra la salida: no dupliques el retiro manualmente.

## Arqueo y cierre

Saldo esperado = fondo inicial + entradas − salidas. Registra el total contado en billetes y monedas. Si hay diferencia, escribe la explicación; el cierre conserva esperado, contado, diferencia y observación. No altera artificialmente los movimientos para cuadrar.

No se permiten retiros ni devoluciones que dejen saldo negativo. Los movimientos no se editan ni borran. Para corregir un movimiento manual, registra un movimiento compensatorio con referencia al original mientras la caja esté abierta. Los cierres son definitivos y no se reabren.

El historial permite consultar movimientos, exportar CSV y generar un acta PDF del cierre para guardar, descargar o imprimir. Las aplicaciones/devoluciones parciales de garantías y los cargos de penalidad se gestionan desde Cobros con confirmación expresa.
