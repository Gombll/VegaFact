# Almacenes, transferencias, conteo físico y kardex

La vista **Almacenes** muestra el saldo de cada producto por ubicación y el total de la empresa. El administrador puede crear almacenes con nombre y dirección; Administrador y Almacenero pueden registrar transferencias y conteos. Los demás roles tienen consulta.

## Cómo se mueven las existencias

El stock de Inventario es el total de la empresa. Las entradas y salidas se registran en el almacén principal. Cuando una operación usa otro almacén, el sistema registra en la misma transacción un traslado automático hacia o desde el principal, con la referencia de la operación:

- **Ventas** (y conversión de cotizaciones): con más de un almacén, el formulario muestra *Almacén de salida*. Se exige saldo suficiente en ese almacén.
- **Compras y recepciones de órdenes**: el formulario muestra *Almacén de recepción*.
- Los ajustes manuales, las recargas, las devoluciones a proveedor y las anulaciones operan desde el principal; traslada antes si hace falta.

## Transferencias

Selecciona origen, destino, producto, cantidad y referencia. Confirma solo cuando el destino haya recibido el producto. La salida y la entrada se guardan juntas con la fecha actual de Lima y el responsable. Se permiten hasta tres decimales y se rechazan servicios, origen igual al destino y cantidades superiores a las disponibles. Reintentar una misma operación no duplica el traslado.

El historial se conserva y puede exportarse como CSV. Para corregir un traslado, registra otro en sentido inverso, con referencia al original; no se borra ni modifica el anterior.

## Conteo físico

En **Conteo físico**, elige el almacén y la fecha y escribe la cantidad contada de cada producto revisado. La tabla muestra la cantidad del sistema y la diferencia antes de guardar. Los productos sin cantidad no se modifican.

Al guardar, cada diferencia se ajusta solo en ese almacén: aparece como *Ajuste positivo* o *Ajuste negativo* en el kardex, con la referencia del conteo. En un almacén distinto del principal va acompañada de su traslado automático. El conteo guarda, por producto, la cantidad del sistema, la contada y la diferencia, y no se puede editar ni borrar. Un conteo no puede dejar el stock total en negativo.

## Kardex y stock mínimo

En **Inventario → Movimientos / Kardex**, elige un producto para ver su kardex en orden cronológico: tipo, entrada, salida, saldo total después de cada movimiento y referencia. Se puede exportar a CSV.

En **Productos**, **Bajo mínimo** filtra los productos con stock inferior a su mínimo configurado. El Resumen muestra cuántos hay y los primeros nombres.

## Alcance

No incluye tránsito pendiente de recepción, reservas por almacén, ubicaciones internas, edición o desactivación de almacenes secundarios, ni saldo por almacén dentro del kardex: el kardex muestra el total de la empresa, y los saldos por almacén se consultan en esta vista. Las botellas individuales mantienen sus operaciones e historial. No genera guías SUNAT; esa integración queda para la etapa de facturación.

Validación (PostgreSQL): saldos de origen y destino, conservación del total, reintento idempotente, bloqueo de venta sin saldo, reversión transaccional, permisos e historial inmutable. Además: conteo en el principal y en un secundario ajustando solo el almacén contado, venta desde un secundario, compra recibida en un secundario, venta rechazada por falta de saldo en el almacén elegido, inmutabilidad del conteo y aislamiento entre empresas.
