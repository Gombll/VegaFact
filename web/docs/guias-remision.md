# Guías de remisión (remitente)

Etapa 1 de 4: **datos y borrador**. VegaFact ya prepara la guía de cada traslado, la guarda y la imprime como **borrador de control**. Todavía **no la envía a SUNAT**: un borrador no es válido para trasladar mercadería. La emisión electrónica llega en las etapas siguientes, a través de ApiFact.

## Qué necesita una guía y dónde se registra

| Dato | Dónde |
| --- | --- |
| Dirección y distrito (ubigeo) del punto de partida | Inventario → Almacenes → Existencias → *Editar nombre, dirección y distrito* |
| Dirección y distrito del punto de llegada | Ficha del cliente (dirección fiscal) o sus direcciones de entrega |
| Vehículo (placa) y conductor (DNI y licencia) | Entregas → Reparto → Flota y transportistas |
| Transportista contratado (RUC y registro MTC) | Entregas → Reparto → Flota y transportistas |
| Peso | Peso lleno de cada botella (alta de botella) y peso por unidad de los productos (opcional) |
| Serie de guías (T001) | Configuración → Integraciones → Series de comprobantes electrónicos |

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

## Siguientes etapas

1. **ApiFact** (servicio general para varios rubros, no solo VegaFact):
   - construir y firmar la guía (*DespatchAdvice*, UBL 2.1);
   - enviarla por la API REST de la plataforma GRE de SUNAT, con token OAuth de las credenciales API del emisor;
   - recibir el ticket y consultar la constancia (CDR).

   El contrato debe ser **genérico**: remitente, destinatario, motivo, modalidad, puntos con ubigeo, transporte y bienes. Nada propio de gases ni de VegaFact. Se probará con un SUNAT simulado, como las facturas.
2. **Conexión**: emitir el borrador, asignar la serie T001 y su número, consultar el estado, y generar el PDF con QR y el CDR desde la misma pantalla.
3. **Prueba real** con las credenciales API SUNAT (client ID y secret del Menú SOL) y el usuario SOL. Antes hay que confirmar si SUNAT ofrece un entorno de pruebas para la GRE.

## Fuente del catálogo de distritos

Los ubigeos vienen de **INEI, UBIGEO 2022 (1 891 distritos)**, publicado en datosabiertos.gob.pe bajo la licencia **ODbL 1.0**. Es la misma edición que valida ApiFact. El archivo `server/catalogs/ubigeos.json` conserva su procedencia y su huella SHA-256.
