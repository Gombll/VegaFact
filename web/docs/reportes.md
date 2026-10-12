# Reportes

En **Reportes**, Administrador, Vendedor y Contador eligen un periodo (por defecto, el mes en curso) y obtienen:

- **Resumen:** ventas vigentes del periodo con su impuesto, lo cobrado, los ingresos por cargos de alquiler, los comprobantes anulados y el saldo por cobrar a la fecha final.
- **Rentabilidad por producto y por cliente:** cantidad e ingresos sin impuesto. Administrador y Contador ven además el costo estimado, la utilidad y el margen. El costo es el promedio ponderado de las compras vigentes hasta la fecha final, sin descontar devoluciones; un producto sin compras, o un concepto sin producto, muestra «—». Es una estimación de gestión, no un costo contable.
- **Ventas por día.**
- **Cuentas por cobrar por antigüedad** (0–30, 31–60, 61–90 y más de 90 días, contados desde la fecha del comprobante), con el detalle de cada documento.
- **Botellas:** cantidad por estado y lista de dañadas, retiradas de servicio o perdidas.
- **Rotación de botellas:** alquileres y días alquilada de cada botella dentro del periodo.
- **Garantías pendientes de devolver**, con el estado del alquiler.

**Exportar Excel** descarga un libro `.xlsx` con una hoja por sección. Los textos se guardan como texto, nunca como fórmulas. **Imprimir** usa la impresión del navegador sin la barra lateral ni los controles, y permite guardar como PDF. **Exportar ventas y saldos** conserva la exportación CSV de todas las fechas.

Los cálculos se hacen en el servidor sobre los comprobantes internos. La emisión electrónica SUNAT y sus reportes tributarios quedan para la etapa de facturación.

Pruebas: la suma diaria es igual al total del periodo; los ingresos por producto y por cliente suman el subtotal; la antigüedad suma el detalle por cobrar; la utilidad es igual a ingresos menos costo; la rotación cuenta los alquileres; Vendedor no recibe costos y Técnico no tiene acceso. El libro Excel se verificó abriéndolo en Microsoft Excel.
