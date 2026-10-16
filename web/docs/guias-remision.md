# Guías de remisión (remitente)

Etapas 1 a 3 de 4 listas: **datos, borrador y emisión a través de ApiFact**. VegaFact prepara la guía de cada traslado, la emite con la serie T y su número, la envía a SUNAT y sigue su ticket. **Ninguna guía se ha enviado todavía a SUNAT**: SUNAT no tiene entorno de pruebas para guías y ApiFact solo las envía cuando su operador lo activa (ver "Activación").

## Qué necesita una guía y dónde se registra

| Dato | Dónde |
| --- | --- |
| Dirección y distrito (ubigeo) del punto de partida | Inventario → Almacenes → Existencias → *Editar nombre, dirección y distrito* |
| Dirección y distrito del punto de llegada | Ficha del cliente (dirección fiscal) o sus direcciones de entrega |
| Vehículo (placa) y conductor (DNI, nombres y apellidos por separado, licencia de 9 o 10 caracteres) | Entregas → Reparto → Flota y transportistas |
| Transportista contratado (RUC y registro MTC) | Entregas → Reparto → Flota y transportistas |
| Peso | Peso lleno de cada botella (alta de botella) y peso por unidad de los productos (opcional) |
| Serie de guías (T001) | Configuración → Integraciones → Series de comprobantes electrónicos |
| Credenciales API de SUNAT (client_id y client_secret, de Menú SOL) | Configuración → Integraciones → Certificado de firma |

El distrito se elige **buscándolo por su nombre**, por ejemplo "miraflores lima". El sistema guarda el código INEI y rechaza códigos que no existen.

## Preparar una guía

En **Entregas → Guías de remisión**, elige de dónde sale el traslado:

- **Entrega programada** (alquiler de cilindros):
  - destinatario: el cliente;
  - llegada: la dirección de la entrega;
  - bien: el cilindro, con su peso si está registrado;
  - transporte: el vehículo y el conductor de su ruta, si ya está en una.
- **Venta** (motivo 01): los bienes de la venta, sin servicios, y su peso si los productos lo tienen.
- **Transferencia entre almacenes** (motivo 04): destinatario, la propia empresa; partida y llegada, los dos almacenes.
- **En blanco**: para cualquier otro traslado.

Todo queda editable antes de guardar. La **modalidad** se elige en cada guía:

- **Vehículo propio** (transporte privado): placa, conductor y licencia.
- **Transportista contratado** (transporte público): RUC, razón social y registro MTC.

Una guía guardada **no se modifica**: si tiene un error, se **anula** con su motivo y se prepara otra. Las anuladas quedan en el historial. El **PDF** de control incluye los datos completos, las firmas de despacho y recepción, y la franja "BORRADOR · No válido para el traslado".

**Para definir con el contador:** el motivo de las entregas y recojos de cilindros en alquiler. Hoy se propone "13 · Otros" con el detalle "Entrega de cilindro en alquiler", y se puede cambiar.

## Emitir y enviar

Lo hacen el administrador y el contador, con el emisor ApiFact vinculado. En la lista de guías:

1. **Emitir**: ApiFact registra el borrador con el siguiente número de la serie T (por ejemplo T001-1). Todavía no va a SUNAT. Si la respuesta se pierde, el siguiente intento recupera la guía registrada sin gastar otro número.
2. **Enviar a SUNAT**: pide confirmación, porque es una guía real. ApiFact la firma, la envía y guarda el ticket. **Nunca se reenvía**.
3. **Consultar estado**: sigue el ticket hasta que SUNAT la acepta o la rechaza. Mientras la pantalla está abierta se consulta sola cada minuto.

Una guía emitida no se modifica ni se anula desde VegaFact. Con la guía aceptada, el **PDF** muestra el número, la leyenda de representación impresa y el **QR** con el enlace que devuelve SUNAT. Antes de aceptarse, el PDF indica que aún no es válida para el traslado. También se descargan el XML (sin firmar hasta el envío) y la constancia (CDR).

Antes de emitir se comprueba:

- que la fecha de inicio del traslado no haya pasado;
- que el motivo se pueda emitir: el **03** (venta con entrega a terceros) ya no se ofrece;
- que el conductor tenga **nombres y apellidos por separado**. Para los conductores registrados antes, se completan con *Editar* en Conductores, sin rehacer el borrador;
- que la licencia tenga 9 o 10 letras y dígitos;
- que las direcciones no pasen de 200 caracteres y las observaciones de 250.

Si la venta de la guía ya tiene factura o boleta electrónica, se envía como documento relacionado.

## Activación

1. En Configuración, carga las **credenciales API de SUNAT** de la empresa. Las genera el usuario principal en Menú SOL (Empresas → Credenciales de API SUNAT). ApiFact las guarda cifradas; VegaFact no conserva copia.
2. El operador de ApiFact activa el envío de guías (`GRE_MODE=sunat`), solo en su despliegue de producción, con la empresa activada en producción y su certificado y usuario SOL reales.
3. Antes del primer envío hay que confirmar las rutas de envío y de consulta del ticket con SUNAT (ver `docs/gre.md` en ApiFact) y hacer una primera guía controlada.

Hasta entonces, **Enviar a SUNAT** responde que ApiFact todavía no envía guías, y la guía conserva su número.

## Pendiente

- Prueba real con SUNAT (paso 3 de "Activación").
- Motivo 03 y código de establecimiento (anexo) en traslados entre locales.

## Fuente del catálogo de distritos

Los ubigeos vienen de **INEI, UBIGEO 2022 (1 891 distritos)**, publicado en datosabiertos.gob.pe bajo la licencia **ODbL 1.0**. Es la misma edición que valida ApiFact. El archivo `server/catalogs/ubigeos.json` conserva su procedencia y su huella SHA-256.
