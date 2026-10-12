# Clientes, direcciones, estado de cuenta y contratos

En **Clientes**, cada cliente tiene **Estado de cuenta**, que abre su ficha con:

- **Saldo por cobrar** de sus comprobantes internos vigentes.
- **Límite de crédito**, con el porcentaje usado y lo disponible. Las ventas al crédito que lo superen se rechazan. Sin límite configurado, no se controla.
- **Alquileres activos** y botellas en su poder.
- **Garantías retenidas**, solo para Administrador, Vendedor y Contador. No se descuentan del saldo.

## Estado de cuenta

La tabla lista, del más antiguo al más reciente, los **cargos** (comprobantes vigentes) y los **abonos** (pagos aplicados a ellos), con el saldo después de cada movimiento. Los documentos anulados y sus reembolsos no se incluyen; se consultan en Ventas y Cobros.

Administrador, Vendedor y Contador pueden generar el **PDF del estado de cuenta**, con cargos, abonos y saldo, para enviarlo al cliente. Cada versión queda guardada como documento; las anteriores se conservan.

## Direcciones de entrega

Además de la dirección principal, se pueden registrar direcciones con nombre (por ejemplo «Planta Callao»), contacto y teléfono. Al registrar un alquiler o una entrega, el campo de dirección sugiere todas las direcciones conocidas, aunque se puede escribir otra. **Quitar** oculta una dirección para operaciones nuevas sin borrar su historial.

## Condiciones generales del contrato

En **Configuración → Empresa**, **Condiciones generales del contrato de alquiler** guarda un texto de hasta 4000 caracteres. Se imprime en cada contrato de alquiler, después de las condiciones propias del alquiler. Revísalo con tu asesor legal: el sistema no valida su contenido.

## Pruebas (PostgreSQL)

Alta de dirección, nombre duplicado rechazado, baja; condiciones generales que se conservan si un cliente antiguo no las envía, y que aparecen en el contrato; estado de cuenta igual al saldo de las ventas del cliente; PDF generado; acceso rechazado para roles no financieros.
