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

Una venta con comprobante electrónico no se anula como documento interno: primero se anula el comprobante ante SUNAT, con una **nota de crédito total** o con su **baja** (ver abajo).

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

## Notas de crédito y de débito

Modifican una factura o boleta ya aceptada por SUNAT. Las emiten el administrador y el contador con **Nota** en la fila del comprobante:

| Nota | Motivo | Qué indica el usuario |
| --- | --- | --- |
| Crédito total | `01` anulación de la operación, `06` devolución total | Sustento y si los productos vuelven al almacén. ApiFact copia las partidas. |
| Crédito por ítem | `07` devolución por ítem | Unidades devueltas de cada partida, a su valor vendido (con su descuento repartido). |
| Crédito por valor | `09` disminución en el valor | Rebaja por unidad, sin IGV, de cada partida; no puede superar su valor. |
| Débito | `01` intereses por mora, `02` aumento en el valor, `03` penalidades | Conceptos nuevos con su importe sin IGV y su afectación (gravado, exonerado o inafecto). |

- **Cálculo previo:** una nota parcial o de débito se **calcula** con ApiFact antes de emitirla, y se emite con los importes mostrados. Si cambian, ApiFact la rechaza sin usar número.
- **Topes:** no se devuelven más unidades que las vendidas, contando las notas anteriores que siguen vigentes. ApiFact limita además el crédito acumulado al importe del comprobante. Una anulación total no se admite si ya hay notas de crédito parciales.
- **Series:** las notas de facturas usan una serie que empieza con F y las de boletas una que empieza con B. Las notas de crédito y de débito tienen series propias (por ejemplo FC01, BC01, FD01, BD01), configuradas en Configuración → Series con su propio correlativo.
- **Respuesta perdida:** si se corta la conexión, el reintento recupera la nota ya registrada en ApiFact sin usar otro número, y avisa que se recuperó.

Solo la **nota de crédito total** anula la venta en VegaFact, con el retorno de existencias elegido. Si ese paso falla, se repite desde Ventas → Anulaciones. Una **nota parcial o de débito no cambia la venta**: el reembolso, el cobro adicional o la devolución de existencias se registran aparte.

Las notas de **facturas** se envían a SUNAT desde la lista, como las facturas. Las de **boletas** se informan en el resumen diario de su fecha, junto con las boletas. El PDF de la nota indica el comprobante que modifica, el motivo y sus propias partidas.

## Bajas y anulación de boletas

Dejan sin efecto ante SUNAT un comprobante aceptado, **dentro de los 7 días** siguientes a su emisión. Pasado ese plazo se usa una nota de crédito total.

- **Facturas y sus notas** (serie F): **Dar de baja** prepara una comunicación de baja (RA-AAAAMMDD-n) con el motivo. Se envía desde **Comunicaciones de baja**, SUNAT devuelve un ticket y **Consultar estado** trae el resultado. Si la factura tiene notas vigentes, primero se dan de baja las notas y, cuando SUNAT las acepta, la factura. Una nota de crédito total no se da de baja.
- **Boletas**: **Anular boleta** prepara un resumen diario de anulación (condición 3) con la boleta. Se envía y se consulta desde **Resúmenes diarios**. SUNAT no recibe motivo; VegaFact guarda el que se indicó. Las notas de boletas no se anulan: se compensan con otra nota.
- Mientras una baja o anulación no sea rechazada, el comprobante no admite notas ni otra baja. Si SUNAT la rechaza, se puede intentar de nuevo.
- Cuando SUNAT **acepta** la baja o la anulación, el comprobante aparece como "Anulado ante SUNAT" y la venta se puede anular en Ventas → Anulaciones. El comprobante conserva su propio estado.
- Las bajas con ticket en proceso también se consultan solas cada minuto mientras la pantalla está abierta. Lo registrado no se puede cambiar ni borrar.

## Pendiente de esta etapa

- Conciliación programada en el servidor, sin la pantalla abierta.
- Que una nota parcial o de débito ajuste el saldo por cobrar de la venta.
- Emisión en producción.

## Pruebas

Contra un ApiFact simulado con sus reglas:

- emisión de factura, envío, consulta y XML;
- duplicado y anulación interna bloqueados;
- serie no editable tras emitir;
- diferencia de IGV que bloquea sin consumir número;
- respuesta perdida recuperada sin duplicar;
- boleta derivada al resumen, resumen idempotente, envío con ticket y resultado copiado a las boletas;
- notas de crédito totales, por ítem y por valor, y notas de débito: topes de unidades y de valor, cálculo previo obligatorio, importes cambiados rechazados, series propias y PDF;
- bajas de notas y facturas: orden notas → factura, motivo, plazo, baja en curso, envío con ticket, respuesta perdida recuperada y unidades liberadas al dar de baja una devolución;
- anulación de boletas por resumen: notas bloqueadas mientras está en curso y venta anulable solo cuando SUNAT la acepta;
- carga del certificado (rechazo de archivos que no son PEM);
- permisos, inmutabilidad y aislamiento entre empresas.

**Contra el ApiFact real** en modo local (`APIFACT_E2E_URL` y `APIFACT_E2E_ADMIN_KEY` en `npm run test:postgres`): alta de emisor, factura y boleta creadas, diferencia de IGV detectada con la previsualización real, mensaje claro con envío deshabilitado, descarga del XML sin firmar y carga de un certificado de prueba generado con openssl (ApiFact lo acepta y rechaza una clave que no le corresponde). Esa prueba encontró tres diferencias de contrato que el simulador no tenía, ya corregidas:

- la previsualización de integración rechaza totales distintos en lugar de devolver los suyos;
- el envío exige `confirmBeta: true`;
- los errores de validación llegan en `errors`.
