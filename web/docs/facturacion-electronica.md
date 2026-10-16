# Comprobantes electrónicos (SUNAT beta vía ApiFact)

VegaFact emite facturas y boletas electrónicas a través de ApiFact, **en el entorno de pruebas (beta) de SUNAT**. Estos comprobantes no tienen validez tributaria. La emisión productiva queda bloqueada hasta que ApiFact la habilite y se valide el flujo fiscal completo con el contador (ver `plan-sunat.md`).

## Preparación

1. **Conexión con ApiFact** en el servidor (`APIFACT_BASE_URL`, `APIFACT_ADMIN_KEY`, `APIFACT_ENCRYPTION_KEY`) y el **emisor vinculado** a la empresa desde `/platform`. Ver `apifact-integracion.md`.
2. **Certificado de firma beta** en **Configuración → Integraciones → Certificado de firma**, solo para Administrador. El certificado y la clave privada se suben en PEM. ApiFact los valida (RSA de 2048 bits o más, vigentes y que coincidan) y los guarda cifrados; VegaFact no guarda copia. En beta se usa el usuario público MODDATOS. La misma pantalla muestra el modo de ApiFact y si ya se puede enviar.
3. **Series** en **Configuración → Integraciones → Series de comprobantes electrónicos**: una serie F (facturas, por ejemplo F001) y una serie B (boletas, por ejemplo B001). Si ya emitías con otro sistema, el *siguiente número* continúa el último usado. Después de emitir ya no puede cambiar. Una serie se puede desactivar.
4. **Tratamiento del IGV** de cada producto en Inventario: gravado (18 %), exonerado o inafecto. Por defecto es gravado. Confírmalo con tu contador. Las partidas sin producto (períodos de alquiler, penalidades, conceptos libres) se emiten como servicio gravado.

No confundas la serie de los documentos internos de VegaFact (los números de venta, como `F001-00000012`) con la serie fiscal (`F001-100`). Son numeraciones distintas.

## Emitir

En **Ventas → Comprobantes electrónicos**, Administrador o Contador elige una venta sin comprobante y pulsa **Previsualizar**:

- El tipo se decide por el cliente: **factura** si tiene RUC válido y **boleta** si tiene DNI.
- Se muestran la serie y el número que se usarían, y los importes de la venta junto al **cálculo fiscal** de ApiFact.
- Una venta al crédito con saldo pendiente se emite con una cuota por ese saldo. El vencimiento se propone a 30 días y se puede cambiar. Si ya está pagada, se emite al contado.

ApiFact calcula el IGV **por partida**, y VegaFact lo calculaba sobre el subtotal. Con varias partidas puede haber un céntimo de diferencia. **Si los importes no coinciden, no se emite** y no se usa ningún número. Para corregirlo, anula la venta y regístrala de nuevo, o consulta a tu contador. El sistema nunca ajusta importes en silencio.

**Emitir** reserva el número, registra el comprobante en ApiFact y lo vincula a la venta en una sola operación. Si se corta la conexión, no queda nada a medias. Al reintentar, si ApiFact ya lo había creado, VegaFact lo recupera con su número en lugar de emitir otro: cada venta tiene como máximo un comprobante.

Una venta con comprobante electrónico no se anula como documento interno: primero se emite su **nota de crédito** (ver abajo).

## Seguimiento

| Estado | Significado |
| --- | --- |
| Registrado en ApiFact, sin enviar | Creado y numerado; todavía no se envió a SUNAT. |
| Enviando / Resultado incierto | No reenviar: **Consultar estado** hasta conocer el resultado. |
| Aceptado (beta) / Aceptado con observaciones (beta) | SUNAT beta devolvió su constancia (CDR). No equivale a aceptación en producción. |
| Rechazado por SUNAT (beta) | Revisa el mensaje; la venta necesita corrección. |
| En resumen diario | Boleta agrupada en un resumen. |

- Los resultados pendientes o inciertos (facturas "Enviando" o "Resultado incierto" y resúmenes con ticket en proceso) se **consultan solos cada minuto** mientras la pantalla de Ventas está abierta. Solo se consulta: nada se reenvía automáticamente.
- **Enviar a SUNAT** solo aplica a facturas. ApiFact debe tener `SUNAT_MODE=beta` y las credenciales del emisor; si no, el mensaje lo indica.
- Las **boletas** se informan con el **resumen diario** (ver abajo).
- **PDF** descarga la representación impresa: datos del emisor y del cliente, partidas, operaciones gravadas, exoneradas o inafectas, IGV, total, importe en letras, cuotas si es a crédito y el **QR de SUNAT** (RUC, tipo, serie, número, IGV, total, fecha y documento del cliente). Se genera en VegaFact con lo que se emitió, sin consultar a ApiFact, y lleva la franja "SIN VALOR TRIBUTARIO" mientras se trabaje en beta.
- **XML** descarga el XML firmado. Antes del envío descarga el XML sin firmar, marcado como tal. **CDR** descarga la constancia de SUNAT cuando existe.

## Resumen diario de boletas

Debajo de la lista de comprobantes aparecen las fechas con boletas sin informar. **Crear resumen** agrupa todas las boletas pendientes de esa fecha (hasta 500) en un resumen de ApiFact (código RC-AAAAMMDD-n) y las marca "En resumen diario". Si la respuesta se pierde, el reintento devuelve el mismo resumen, porque las mismas boletas producen la misma clave de idempotencia. **Enviar a SUNAT** lo envía y SUNAT devuelve un ticket. **Consultar estado** pregunta por ese ticket; cuando SUNAT responde, el resultado (aceptado, observado o rechazado en beta) se copia a cada boleta del resumen. Lo que cubre un resumen no se puede cambiar ni borrar.

## Notas de crédito

Anulan **por completo** una factura o boleta ya aceptada por SUNAT. Las emiten el administrador y el contador con **Nota de crédito** en la fila del comprobante:

- **Motivo:** `01` anulación de la operación o `06` devolución total, con su sustento.
- **Productos:** se indica si los productos vuelven al almacén.
- **Serie:** las notas de facturas usan una serie que empieza con F y las de boletas una que empieza con B, por ejemplo FC01 y BC01. Se configuran en Configuración → Series, con su propio correlativo.
- **Contenido:** ApiFact copia el cliente y las partidas del comprobante original. Un comprobante admite una sola nota.
- **Respuesta perdida:** si se corta la conexión, el reintento recupera la nota ya registrada sin usar otro número.

Registrada la nota, la venta se **anula en VegaFact** con el retorno de existencias elegido. Si ese paso falla, se repite desde Ventas → Anulaciones, que ahora lista las ventas con nota de crédito.

Las notas de **facturas** se envían a SUNAT desde la lista, como las facturas. Las de **boletas** se informan en el resumen diario de su fecha, junto con las boletas. El PDF de la nota indica el comprobante que modifica y el motivo.

## Pendiente de esta etapa

- Notas parciales: devolución por ítem (07) o disminución de valor (09).
- Notas de débito.
- Comunicaciones de baja.
- Conciliación programada en el servidor, sin la pantalla abierta.
- Emisión en producción.

## Pruebas

Contra un ApiFact simulado con sus reglas:

- emisión de factura, envío, consulta y XML;
- duplicado y anulación interna bloqueados;
- serie no editable tras emitir;
- diferencia de IGV que bloquea sin consumir número;
- respuesta perdida recuperada sin duplicar;
- boleta derivada al resumen, resumen idempotente, envío con ticket y resultado copiado a las boletas;
- carga del certificado (rechazo de archivos que no son PEM);
- permisos, inmutabilidad y aislamiento entre empresas.

**Contra el ApiFact real** en modo local (`APIFACT_E2E_URL` y `APIFACT_E2E_ADMIN_KEY` en `npm run test:postgres`): alta de emisor, factura y boleta creadas, diferencia de IGV detectada con la previsualización real, mensaje claro con envío deshabilitado, descarga del XML sin firmar y carga de un certificado de prueba generado con openssl (ApiFact lo acepta y rechaza una clave que no le corresponde). Esa prueba encontró tres diferencias de contrato que el simulador no tenía, ya corregidas:

- la previsualización de integración rechaza totales distintos en lugar de devolver los suyos;
- el envío exige `confirmBeta: true`;
- los errores de validación llegan en `errors`.
