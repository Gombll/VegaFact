Para un facturador y gestor de una empresa dedicada a la venta de gases y alquiler de botellas/cilindros, necesitas controlar no solo ventas, sino también el movimiento individual de cada botella, sus devoluciones, recargas, mantenimiento y deudas del cliente.

## Vistas principales

### 1. Inicio de sesión y usuarios

* Inicio de sesión.
* Recuperación de contraseña.
* Gestión de usuarios.
* Roles y permisos: administrador, vendedor, almacenero, técnico y contador.

### 2. Dashboard

Debe mostrar rápidamente:

* Ventas del día y del mes.
* Facturas y pagos pendientes.
* Botellas disponibles, alquiladas y en mantenimiento.
* Alquileres próximos a vencer.
* Devoluciones atrasadas.
* Stock de gases.
* Clientes con deuda.
* Alertas de inspección o prueba hidrostática.

### 3. Clientes

* Lista y búsqueda de clientes.
* Registro de personas y empresas.
* Datos fiscales: DNI, RUC, razón social y dirección.
* Contactos y direcciones de entrega.
* Historial de compras y alquileres.
* Estado de cuenta.
* Límite de crédito.
* Documentos y contratos asociados.

### 4. Productos y servicios

Aquí se registrarían:

* Tipos de gases: oxígeno, nitrógeno, argón, CO₂, acetileno, etc.
* Presentaciones y capacidades.
* Venta de gas.
* Recarga de botellas.
* Alquiler por día, semana o mes.
* Transporte.
* Mantenimiento e inspección.
* Accesorios y repuestos.
* Precios, impuestos y unidades de medida.

### 5. Gestión de botellas o cilindros

Esta sería una de las vistas más importantes.

Cada botella debería tener:

* Código interno o número de serie.
* Código QR o código de barras.
* Tipo de gas permitido.
* Capacidad.
* Marca y fabricante.
* Propietario: empresa, cliente o tercero.
* Fecha de fabricación.
* Fecha de última y próxima prueba hidrostática.
* Estado físico.
* Ubicación actual.
* Historial de movimientos.

Estados recomendados:

* Disponible.
* Llena.
* Vacía.
* Alquilada.
* Entregada a cliente.
* En transporte.
* En recarga.
* En inspección.
* En mantenimiento.
* Dañada.
* Retirada de servicio.
* Perdida.

### 6. Inventario y almacenes

* Existencias de gases.
* Botellas llenas y vacías.
* Accesorios y repuestos.
* Inventario por almacén o sucursal.
* Entradas, salidas y transferencias.
* Ajustes de inventario.
* Kardex.
* Conteo físico.
* Alertas de stock mínimo.
* Trazabilidad de cada movimiento.

Conviene separar el stock de “gas disponible” del inventario de “envases o botellas”.

### 7. Ventas y facturación

* Nueva venta.
* Cotizaciones.
* Pedidos.
* Guías de remisión.
* Boletas y facturas.
* Notas de crédito y débito.
* Selección de condición de pago.
* Venta al contado o crédito.
* Descuentos e impuestos.
* Consulta y descarga de comprobantes.
* Envío del comprobante al cliente.
* Estado de emisión electrónica.

Si funcionará en Perú, debe contemplar integración con SUNAT mediante un proveedor de facturación electrónica o una conexión propia.

### 8. Alquileres

La vista de nuevo alquiler debería permitir:

* Seleccionar al cliente.
* Elegir una o varias botellas específicas.
* Registrar fecha de entrega.
* Definir plazo del alquiler.
* Establecer tarifa diaria, semanal o mensual.
* Registrar garantía o depósito.
* Añadir condiciones del contrato.
* Programar fecha esperada de devolución.
* Designar responsable y dirección de entrega.

Además:

* Lista de alquileres activos.
* Próximos a vencer.
* Vencidos.
* Renovados.
* Devueltos.
* Cancelados.
* Botellas no devueltas.

### 9. Entrega y devolución de botellas

En la entrega:

* Escaneo del código de la botella.
* Confirmación del estado.
* Registro de presión, peso o nivel, si corresponde.
* Fotografías de evidencia.
* Firma del cliente.
* Dirección, fecha y responsable de entrega.

En la devolución:

* Botellas recibidas.
* Fecha real de devolución.
* Estado de cada botella.
* Identificación de daños o pérdida.
* Cantidad de gas residual.
* Penalidades.
* Devolución o aplicación de la garantía.
* Envío de la botella a recarga, inspección o mantenimiento.

### 10. Recargas y operaciones

* Orden de recarga.
* Botellas pendientes de recarga.
* Registro del gas y cantidad cargada.
* Lote utilizado.
* Operario responsable.
* Fecha y hora.
* Control de calidad.
* Botellas aprobadas y rechazadas.
* Cambio de estado de vacía a llena.

### 11. Mantenimiento e inspecciones

* Orden de mantenimiento.
* Inspección visual.
* Prueba de válvulas.
* Prueba de fugas.
* Prueba hidrostática.
* Reparaciones realizadas.
* Costos de mantenimiento.
* Evidencias y documentos.
* Próxima fecha de inspección.
* Historial técnico por botella.

### 12. Cobros y cuentas por cobrar

* Registro de pagos.
* Facturas pendientes.
* Cuotas.
* Anticipos.
* Garantías recibidas.
* Devolución de garantías.
* Deudas por alquiler.
* Penalidades por retraso.
* Cargos por daños o pérdida.
* Estado de cuenta del cliente.
* Caja diaria.

### 13. Compras y proveedores

* Registro de proveedores.
* Órdenes de compra.
* Compra de gases, botellas y accesorios.
* Recepción de productos.
* Comprobantes de compra.
* Cuentas por pagar.
* Historial de precios.
* Devoluciones a proveedores.

### 14. Repartos y transporte

* Programación de entregas y recojos.
* Rutas.
* Vehículos.
* Conductores.
* Botellas cargadas en cada vehículo.
* Confirmación de entrega.
* Firma y evidencia fotográfica.
* Estado del reparto.
* Botellas que regresaron al almacén.

### 15. Reportes

Reportes imprescindibles:

* Ventas por periodo.
* Rentabilidad por producto o gas.
* Alquileres activos y vencidos.
* Botellas por estado y ubicación.
* Botellas asignadas a cada cliente.
* Rotación de botellas.
* Botellas perdidas o dañadas.
* Próximas inspecciones.
* Stock de gases.
* Kardex.
* Cuentas por cobrar.
* Garantías pendientes de devolver.
* Historial de movimientos.
* Utilidad por cliente.
* Exportación a Excel o PDF.

### 16. Configuración

* Datos de la empresa.
* Sucursales y almacenes.
* Series y correlativos.
* Tipos de comprobante.
* Impuestos.
* Monedas.
* Métodos de pago.
* Tarifas de alquiler.
* Penalidades.
* Estados de botellas.
* Plantillas de contratos.
* Integración con SUNAT.
* Copias de seguridad y auditoría.

## Menú recomendado

```text
Dashboard
├── Comercial
│   ├── Clientes
│   ├── Cotizaciones
│   ├── Pedidos
│   └── Ventas y comprobantes
├── Alquileres
│   ├── Nuevo alquiler
│   ├── Alquileres activos
│   ├── Entregas
│   ├── Devoluciones
│   └── Contratos
├── Inventario
│   ├── Productos y gases
│   ├── Botellas
│   ├── Almacenes
│   ├── Movimientos
│   └── Kardex
├── Operaciones
│   ├── Recargas
│   ├── Inspecciones
│   ├── Mantenimiento
│   └── Repartos
├── Finanzas
│   ├── Caja
│   ├── Cobros
│   ├── Cuentas por cobrar
│   └── Garantías
├── Compras
├── Reportes
└── Configuración
```

## Vistas mínimas para una primera versión

Para un MVP funcional empezaría con:

1. Inicio de sesión.
2. Dashboard.
3. Clientes.
4. Productos y servicios.
5. Registro individual de botellas.
6. Inventario y movimientos.
7. Cotizaciones.
8. Ventas y facturación.
9. Nuevo alquiler.
10. Alquileres activos y vencidos.
11. Entrega y devolución.
12. Registro de pagos y garantías.
13. Mantenimiento e inspecciones.
14. Reportes básicos.
15. Usuarios y configuración.

La regla central del sistema debería ser que **cada botella tenga identidad propia y un historial completo**. No basta con registrar “10 botellas de oxígeno”: debe conocerse qué botella se entregó, a qué cliente, cuándo debe regresar, en qué condición volvió y cuándo requiere inspección.
