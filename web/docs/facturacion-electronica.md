# Comprobantes electrónicos (SUNAT beta vía ApiFact)

VegaFact emite facturas y boletas electrónicas a través de ApiFact, **en el entorno de pruebas (beta) de SUNAT**. Estos comprobantes no tienen validez tributaria. La emisión productiva queda bloqueada hasta que ApiFact la habilite y se valide el flujo fiscal completo con el contador (ver `plan-sunat.md`).

## Preparación

1. **Conexión con ApiFact** en el servidor (`APIFACT_BASE_URL`, `APIFACT_ADMIN_KEY`, `APIFACT_ENCRYPTION_KEY`) y el **emisor vinculado** a la empresa desde `/platform`. Ver `apifact-integracion.md`.
2. **Certificado y credenciales beta del emisor** cargados en ApiFact. VegaFact todavía no tiene esa pantalla.
3. **Series** en **Configuración → Series de comprobantes electrónicos**: una serie F (facturas, por ejemplo F001) y una serie B (boletas, por ejemplo B001). Si ya emitías con otro sistema, el *siguiente número* continúa el último usado. Después de emitir ya no puede cambiar. Una serie se puede desactivar.
4. **Tratamiento del IGV** de cada producto en Inventario: gravado (18 %), exonerado o inafecto. Por defecto es gravado. Confírmalo con tu contador. Las partidas sin producto (períodos de alquiler, penalidades, conceptos libres) se emiten como servicio gravado.

No confundas la serie de los documentos internos de VegaFact (los números de venta, como `F001-00000012`) con la serie fiscal (`F001-100`). Son numeraciones distintas.

## Emitir

En **Ventas → Comprobantes electrónicos**, Administrador o Contador elige una venta sin comprobante y pulsa **Previsualizar**:

- El tipo se decide por el cliente: **factura** si tiene RUC válido y **boleta** si tiene DNI.
- Se muestran la serie y el número que se usarían, y los importes de la venta junto al **cálculo fiscal** de ApiFact.
- Una venta al crédito con saldo pendiente se emite con una cuota por ese saldo. El vencimiento se propone a 30 días y se puede cambiar. Si ya está pagada, se emite al contado.

ApiFact calcula el IGV **por partida**, y VegaFact lo calculaba sobre el subtotal. Con varias partidas puede haber un céntimo de diferencia. **Si los importes no coinciden, no se emite** y no se usa ningún número. Para corregirlo, anula la venta y regístrala de nuevo, o consulta a tu contador. El sistema nunca ajusta importes en silencio.

**Emitir** reserva el número, registra el comprobante en ApiFact y lo vincula a la venta en una sola operación. Si se corta la conexión, no queda nada a medias. Al reintentar, si ApiFact ya lo había creado, VegaFact lo recupera con su número en lugar de emitir otro: cada venta tiene como máximo un comprobante.

Una venta con comprobante electrónico ya no se puede anular como documento interno. Se corrige con una nota de crédito, todavía pendiente.

## Seguimiento

| Estado | Significado |
| --- | --- |
| Registrado en ApiFact, sin enviar | Creado y numerado; todavía no se envió a SUNAT. |
| Enviando / Resultado incierto | No reenviar: **Consultar estado** hasta conocer el resultado. |
| Aceptado (beta) / Aceptado con observaciones (beta) | SUNAT beta devolvió su constancia (CDR). No equivale a aceptación en producción. |
| Rechazado por SUNAT (beta) | Revisa el mensaje; la venta necesita corrección. |
| En resumen diario | Boleta agrupada en un resumen. |

- **Enviar a SUNAT** solo aplica a facturas. ApiFact debe tener `SUNAT_MODE=beta` y las credenciales del emisor; si no, el mensaje lo indica.
- Las **boletas** se informan con el resumen diario, pendiente en VegaFact.
- **XML** descarga el XML firmado. Antes del envío descarga el XML sin firmar, marcado como tal. **CDR** descarga la constancia de SUNAT cuando existe.

## Pendiente de esta etapa

Pantalla de certificado y credenciales del emisor, resumen diario de boletas, notas de crédito y débito, comunicaciones de baja, guías de remisión, representación impresa con QR, cola de reintentos y conciliación automática, y emisión en producción.

## Pruebas

Contra un ApiFact simulado con sus reglas:

- emisión de factura, envío, consulta y XML;
- duplicado y anulación interna bloqueados;
- serie no editable tras emitir;
- diferencia de IGV que bloquea sin consumir número;
- respuesta perdida recuperada sin duplicar;
- boleta derivada al resumen;
- permisos, inmutabilidad y aislamiento entre empresas.

**Contra el ApiFact real** en modo local (`APIFACT_E2E_URL` y `APIFACT_E2E_ADMIN_KEY` en `npm run test:postgres`): alta de emisor, factura y boleta creadas, diferencia de IGV detectada con la previsualización real, mensaje claro con envío deshabilitado y descarga del XML sin firmar. Esa prueba encontró tres diferencias de contrato que el simulador no tenía, ya corregidas:

- la previsualización de integración rechaza totales distintos en lugar de devolver los suyos;
- el envío exige `confirmBeta: true`;
- los errores de validación llegan en `errors`.
