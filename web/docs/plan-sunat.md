# Plan de emisión electrónica para VegaFact

Revisión: 7 de septiembre de 2026. Este es un plan de implementación; VegaFact todavía no emite comprobantes electrónicos. Sus PDF actuales son documentos internos.

## Decisión vigente para el desarrollo

La dirección elegida es integrar **VegaFact con ApiFact** para emisión directa por cada RUC. La consola de plataforma ya separa el alta del cliente y su administrador y permite crear/vincular el emisor en ApiFact si se configura la conexión privada. ApiFact todavía declara `productionEnabled: false` y solo admite credenciales beta. No cargar claves SOL reales ni habilitar comprobantes productivos hasta cerrar las diferencias funcionales y validar el flujo fiscal completo. Antes de comercializar la emisión en nombre de terceros, verificar la modalidad y las autorizaciones que correspondan. [Conceptos de SUNAT](https://cpe.sunat.gob.pe/informacion_general/conceptos_generales).

Alternativas:

| Modalidad | Uso en la empresa | Trabajo en VegaFact |
| --- | --- | --- |
| SEE SOL | Emitir en el portal de SUNAT mientras se termina la integración; el servicio es gratuito y requiere acceso SOL y cumplir sus condiciones | No equivale a una API conectada a VegaFact. Evitar duplicar la emisión de una misma venta |
| PSE con API | Alternativa si se decide delegar firma y transmisión según contrato | Adaptador API, estados, conciliación, archivos, manejo de errores y controles de duplicidad |
| ApiFact directo | Dirección elegida; exige completar y validar su soporte productivo por emisor | XML, firma, comunicaciones, reglas vigentes, seguridad de credenciales y operación continua; evaluar además las obligaciones aplicables al servicio |

Las condiciones y comprobantes disponibles en el portal están descritos en [SEE SOL](https://cpe.sunat.gob.pe/sistema_emision/see_sol). No se propone automatizar la navegación ni introducir la clave SOL en el frontend.

## Lo que debe preparar la empresa

1. **Ficha RUC actualizada:** número de RUC, razón social, domicilio fiscal, condición del domicilio, estado y régimen tributario. Confirmar con su contador que puede emitir los comprobantes necesarios y qué SEE le corresponde. Verificar su condición de emisor electrónico y obligaciones asignadas. Las condiciones varían según el sistema; no asumir que un trámite antiguo de homologación corresponde a todas las empresas. [Condiciones de incorporación vigentes publicadas por SUNAT](https://orientacion.sunat.gob.pe/01condiciones-para-ser-emisor-electronico-y-para-emitir-comprobantes-electronicos-0).
2. **Acceso SOL bajo control del representante:** se utilizará para las autorizaciones o altas que correspondan. Si el proveedor requiere un usuario secundario, asignar solo los permisos indicados por su procedimiento. No enviar la contraseña principal por chat ni guardarla en código. [Seguridad de la clave SOL](https://www.sunat.gob.pe/menu/ayuda/claveSOL.htm).
3. **Proveedor y contrato:** nombre, RUC, acreditación, API documentada, entorno de pruebas, precio por volumen, soporte, alcance CPE/GRE, quién firma, disponibilidad de XML y CDR, exportación al cancelar el servicio y conservación de archivos. Entregar al desarrollador la documentación pública; las credenciales se configuran como secretos del servidor.
4. **Certificado digital cuando corresponda:** en emisión propia se necesita firma digital; mediante PSE debe confirmarse el mecanismo y la autorización aplicables. Si se utiliza certificado de la empresa, controlar titular, vencimiento, contraseña y renovación. SUNAT ofrece un CDT gratuito sujeto a requisitos: comprobar elegibilidad, no asumir que toda empresa accede. [Certificado digital y requisitos del CDT](https://cpe.sunat.gob.pe/certificado-digital).
5. **Datos de operación:** establecimientos y ubigeos, correo de contacto, series disponibles y último correlativo por tipo. Informar si existe otro facturador para evitar colisiones. No reutilizar automáticamente los números de documentos internos de VegaFact como numeración fiscal.
6. **Criterios contables:** tipos de venta y servicio, afectación de IGV por partida, moneda, descuentos, redondeo, contado/crédito y cuotas. El contador debe determinar tratamientos aplicables a gas, recarga, alquiler, transporte, garantías y penalidades, incluidas detracciones o retenciones cuando correspondan. No asumir que todas las operaciones tienen el mismo tratamiento.
7. **Datos de clientes:** tipo y número de documento, razón social/nombre, dirección y correo. La factura requiere adquirente con RUC. Para boletas y operaciones particulares, implementar la identificación exigida por sus reglas aplicables. [Factura y documentos en SEE SOL](https://cpe.sunat.gob.pe/sistema_emision/see_sol).
8. **Traslado de cilindros:** definir transporte propio o contratado, remitente, destinatario, puntos de partida/llegada, motivo, fecha, peso, bultos y los datos de vehículo/conductor/transportista que correspondan. Una constancia interna de entrega no sustituye la GRE. [Tipos de guía de remisión](https://cpe.sunat.gob.pe/node/114).

## Implementación por etapas

### 1. Cerrar la operación interna

Completar renovaciones desde la interfaz, edición de clientes, coherencia de saldos por identificador, controles de recarga por gas, indicadores por fecha y reintentos seguros. Mantener venta, pago, reserva y devolución como operaciones transaccionales. Conservar el archivo SQL suministrado y aplicar migraciones incrementales sin reemplazar datos existentes.

### 2. Modelo fiscal y preparación

Crear una entidad fiscal separada de la venta interna con tipo, serie, correlativo, fecha de emisión, moneda, emisor y receptor congelados, líneas tributarias, cuotas, totales y documentos relacionados. Mantener numeración única por empresa/tipo/serie y asignación atómica; no reciclar correlativos ante errores de conexión.

Registrar configuración de ambiente y proveedor sin secretos visibles. Detectar datos faltantes antes de permitir emitir. Hasta completar pruebas, conservar la etiqueta de documento interno y no mostrar estados de aceptación simulados.

### 3. Conectar el proveedor elegido

Implementar el contrato real de su API: autenticación del servidor, envío, consulta de estado, descarga de XML firmado/CDR y, si ofrece, PDF. Añadir cola durable o trabajos persistentes, identificador idempotente, reintentos con espera y conciliación de resultados inciertos. Si se corta la conexión, consultar el mismo documento antes de reenviar. Validar firmas de notificaciones del proveedor cuando existan.

Guardar respuesta técnica y mensaje comprensible. Separar preparado, pendiente de envío, enviado/en proceso, aceptado, aceptado con observaciones, rechazado y baja solicitada/confirmada según el contrato real. Un HTTP 200 del proveedor no basta para mostrar “aceptado”.

### 4. Archivos y operaciones fiscales

Conservar XML firmado, CDR y representación PDF asociados al documento, con versiones inmutables y acceso autorizado. Generar el QR y los datos exigidos por la representación impresa. Incorporar consulta, descarga y entrega al cliente. El envío de correo requiere un servicio configurado.

Implementar factura, boleta, notas de crédito/débito y bajas/resúmenes según modalidad. Cada ajuste debe mantener su relación y motivo; no borrar una venta emitida para corregirla. Implementar GRE como flujo propio para los traslados que la requieran.

El equipo usará las versiones vigentes de los catálogos, XSD, manuales, plazos y reglas de validación al conectar el proveedor. La página oficial ya publica reglas actualizadas al 26/08/2026; no copiar una integración antigua sin contrastarlas. [Guías y manuales oficiales](https://cpe.sunat.gob.pe/guias-y-manuales).

### 5. Pruebas y salida a producción

- Probar factura y boleta, contado/crédito, descuentos, cuotas, redondeo y tratamientos realmente usados por la empresa.
- Probar rechazo, observación, credencial inválida, indisponibilidad, respuesta perdida, doble clic y dos emisiones concurrentes.
- Comprobar coherencia de importes entre operación, petición, XML y PDF; validar CDR y descarga posterior.
- Probar notas y bajas, y GRE si forma parte del arranque.
- Separar pruebas de producción. No emitir ventas ficticias en producción.
- Configurar secretos y series definitivas; registrar una venta real supervisada y verificar su aceptación y consulta.
- Entregar procedimiento de rechazo, contingencia, renovación de certificado, respaldo y restauración.

## Criterio de terminación

La integración estará terminada cuando una venta real autorizada produzca el CPE por la modalidad elegida, se confirme su resultado, se conserven sus archivos y el personal pueda consultar, descargar y corregir mediante el flujo permitido. Un PDF descargable por sí solo no cumple ese criterio.

## Datos pendientes para ejecutar la integración

Nombre del proveedor (o decisión de emisión propia), documentación de API, acceso de pruebas por canal seguro, ficha RUC y modalidad aplicable, series/correlativos, configuración tributaria revisada y confirmación de si se necesita GRE en el arranque. No se ha verificado el estado tributario de una empresa concreta porque no se recibió su ficha RUC.
