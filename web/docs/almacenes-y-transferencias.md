# Almacenes y transferencias

La vista **Almacenes** muestra el saldo de cada producto por ubicación y el total de la empresa. El administrador puede crear almacenes con nombre y dirección; Administrador y Almacenero pueden registrar transferencias. Los demás roles tienen consulta.

La migración 0012 asigna las existencias anteriores al almacén principal conservando su total. Las entradas y salidas de ventas, compras, anulaciones, ajustes y recargas actualizan el principal automáticamente. El stock de Inventario sigue siendo el total de la empresa; una salida exige además saldo suficiente en el principal. Traslada primero desde otro almacén cuando sea necesario.

Para transferir selecciona origen, destino, producto, cantidad y referencia. Confirma solo cuando el destino haya recibido el producto. La salida y entrada se guardan juntas con la fecha actual de Lima y el responsable. Se permiten hasta tres decimales y se rechazan servicios, origen igual al destino y cantidades superiores a las disponibles. Reintentar una misma operación no duplica el traslado.

El historial se conserva y puede exportarse como CSV. Para corregir un traslado, registra otro en sentido inverso, con referencia al original y existencias suficientes; no se borra ni modifica el anterior. El nombre del principal sigue la configuración de empresa.

Alcance: transferencias inmediatas de productos entre almacenes de la misma empresa. No incluye tránsito pendiente de recepción, reservas por almacén, selección de almacén en ventas/compras, ubicaciones internas, edición o desactivación de almacenes secundarios ni traslado de botellas individuales. Las botellas mantienen sus operaciones e historial existentes. No genera una guía SUNAT; esa integración continúa al final.

Validación: saldos de origen/destino, conservación del total, reintento idempotente, regreso, bloqueo de salida y venta sin saldo en principal aunque exista stock global, reversión transaccional, permisos e historial inmutable.
