# Revisión de la primera implementación

Fecha: 2026-09-06. Alcance: las 15 vistas mínimas del documento original, no la puesta en producción del sistema completo.

## Hallazgos y cambios aplicados

| Vista | Hallazgo inicial | Situación actual |
|---|---|---|
| Acceso | Formulario de demostración sin autenticación | Vista disponible; autenticación y recuperación real pendientes |
| Dashboard | Saldos y stock parcialmente estáticos | Saldos, stock y recuentos conectados al estado; gráfico semanal explícitamente ilustrativo |
| Clientes | Solo nombre, documento y contacto; saldo fijo | Dirección, correo y límite de crédito en alta; saldo calculado por comprobantes |
| Productos y servicios | Lista fija | Alta y edición, unidad, precio y mínimo; identidad y unidad preservadas |
| Botellas | Historial ficticio para todas las botellas | Identidad y ubicación; movimientos de la sesión visibles; datos iniciales identificados como ejemplo |
| Inventario y movimientos | No existían movimientos | Entradas, salidas y ajustes con saldo, referencia y rechazo de stock negativo |
| Cotizaciones | Alta básica | Lista y registro básico de propuestas; partidas e impuestos pendientes |
| Ventas | Registrar pago total saltaba el historial de pagos | Acceso al flujo de pagos; ventas de prueba por concepto e importe |
| Nuevo alquiler | Sin tarifa ni fechas completas | Botella individual, fechas, tarifa, periodicidad, dirección y condiciones; se rechaza inspección vencida durante el plazo |
| Alquileres activos/vencidos | Devolución inmediata sin recepción | Lista y acceso a devolución detallada |
| Entrega y devolución | Entregas inexistentes | Programación, confirmación, recepción, condición, gas residual y penalidad; envases dañados pasan a mantenimiento |
| Pagos y garantías | Solo marcar como pagado; garantías vacías | Pagos parciales con medio y referencia, saldo, caja de sesión, recepción y devolución de garantías |
| Mantenimiento | Lista sin órdenes | Orden técnica, responsable, fecha, resultado, costo y próxima prueba; inspección aprobada deja envase vacío |
| Reportes | Exportaciones no correspondían a varias vistas | Exportación por conjunto visible y resumen conectado a saldos; CSV protegido contra fórmulas |
| Usuarios y configuración | Texto estático | Alta, edición y estado de usuarios; roles de ejemplo; edición de empresa y pantalla de integraciones |

## Límites que continúan abiertos

Esta entrega completa las pantallas operativas básicas; NO es un MVP de producción. Los datos siguen en memoria y se reinician al recargar. No hay backend, base de datos, autorización, concurrencia ni auditoría persistente. Las fechas de la demostración usan el 6 de septiembre de 2026.

Antes de tratar el sistema como funcional faltan: contratos de múltiples botellas y renovación; partidas de venta, descuentos, impuestos, crédito y emisión electrónica; catálogo de todos los estados, datos de fabricante y propiedad, QR; evidencias y firma; consumo de gas por recarga; tratamiento contable de penalidades y aplicación de garantías; múltiples almacenes y transferencias; consultas fiscales; documentos PDF/XLSX. Compras, proveedores, pedidos y reparto con vehículos pertenecen al alcance general y aún no están implementados.

El requisito condicional de avanzar al backend si no faltaba nada no se cumplía: había brechas importantes. Se corrigió primero la base de vistas y se registraron explícitamente los límites anteriores, sin presentar la demostración como un sistema terminado.

## Próxima etapa técnica

Modelo relacional para clientes, productos, cilindros, movimientos, alquileres y asignaciones, documentos/partidas, pagos, garantías y órdenes. Identidad y roles aplicados en servidor. Operaciones transaccionales con restricciones de disponibilidad, idempotencia de pagos y auditoría por movimiento. Migraciones y pruebas de integridad antes de integrar cada vista con API. SUNAT requiere seleccionar proveedor y credenciales reales.

## Validación

TypeScript, compilación de producción y respuesta HTTP de la aplicación. Pruebas automatizadas: inventario sin negativos, rechazo de cantidades inválidas, pagos parciales y sobrepagos, disponibilidad y fechas de alquiler, salida técnica y exportación CSV. No se realizó prueba visual o de interacción en navegador. WebMCP opcional no se validó en un contexto compatible.
