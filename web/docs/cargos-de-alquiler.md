# Cargos de alquiler

Disponible en Alquileres y Cobros. Selecciona el alquiler, la fecha de corte y cómo liquidar un período incompleto. Calcula, revisa los importes y pulsa Generar cargo. Se crea una deuda en Cobros y una venta interna; admite abonos, pago completo y PDF guardado para descargar o imprimir.

- Base: tarifa por botella antes de IGV; se añade el porcentaje configurado en Empresa y mostrado en la vista previa.
- Inicio: fecha real de confirmación de entrega. Para entregas anteriores a esta actualización, que no guardaban una fecha de confirmación separada, se usa la fecha registrada en la entrega. Revisa esa fecha antes de generar cargos históricos.
- Corte: se cuentan días transcurridos, excluyendo la fecha de corte/devolución. Una devolución el mismo día tiene un mínimo de un día. Por ejemplo, del 1 al 4 son tres días.
- Día: períodos de un día. Semana: siete días. Mes: aniversarios de la fecha de entrega, ajustando al último día si el mes no tiene ese día; no se convierten los meses en bloques de 30 días.
- Durante el alquiler se cobran únicamente períodos completos vencidos. El vencimiento previsto del contrato no interrumpe el cálculo mientras la botella siga fuera.
- Al devolver, se cobra el resto proporcionalmente a los días del período o como período completo, según la opción elegida expresamente en el formulario. En el prorrateo se redondea a céntimos al terminar el período parcial.
- Los períodos de cargos vigentes se excluyen. La base de datos bloquea intervalos superpuestos vigentes y modificaciones del registro de cargos. La renovación mantiene el calendario original y no genera deuda por sí sola.
- No se permite una devolución anterior a períodos ya cobrados. Para corregir un cargo interno, anula primero el último cargo vigente en Ventas o Cobros y vuelve a calcularlo. El cargo anterior queda en el historial como Anulado. Si tenía pagos, se registran como dinero pendiente de reembolso, sin aplicarlos automáticamente al nuevo cargo.
- El cargo se registra a crédito porque corresponde a uso ya realizado; no se bloquea por límite de crédito. No consume stock ni aplica garantías o penalidades automáticamente.
- Roles autorizados: Administrador, Vendedor y Contador. Cambios entre el cálculo y la confirmación exigen recalcular. Los reintentos de una misma operación no duplican deuda.

La generación es manual. SUNAT queda para una fase posterior; estos documentos son internos.
