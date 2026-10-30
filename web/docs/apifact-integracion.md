# Estado de la integración VegaFact ↔ ApiFact

Revisión del código local: 29 de septiembre de 2026. Esta guía describe lo que hacen los dos proyectos en sus carpetas actuales. Configurar las variables **no activa la emisión electrónica** de VegaFact.

## Preparar los dos servicios locales

VegaFact usa `127.0.0.1:3000` en `npm run start:local`; ApiFact debe usar otro puerto, por ejemplo `HOST=127.0.0.1` y `PORT=3001`. Mantén `APIFACT_BASE_URL` igual al host y puerto en el `.env` de ApiFact. En la configuración local revisada ambos archivos ya señalan el puerto 3001 para ApiFact. No cambies el puerto de PostgreSQL por este motivo: es otro servicio.

ApiFact necesita su propia base de datos, `ADMIN_API_KEY_HASH`, `ENCRYPTION_KEY` y `SUNAT_MODE`. Su clave administrativa original se guarda aparte del hash. En la instalación Windows actual, `npm run admin-key -- --show` permite al titular de la cuenta verla de forma interactiva; no copies el hash a VegaFact. La API permanece en `SUNAT_MODE=disabled` hasta que se preparen los emisores para pruebas beta; esta versión no habilita producción.

Configura en `web/.env.local`, solo en el servidor de VegaFact:

```dotenv
APIFACT_BASE_URL=http://127.0.0.1:3001
APIFACT_ADMIN_KEY=<clave_administrativa_original_de_ApiFact>
APIFACT_ENCRYPTION_KEY=<64_caracteres_hexadecimales_aleatorios>
```

`APIFACT_ENCRYPTION_KEY` es una clave propia de VegaFact para cifrar las claves de los emisores que guarda en PostgreSQL; no es la `ENCRYPTION_KEY` de ApiFact. Debe permanecer estable y respaldada de forma segura. Perderla impide recuperar esas claves; cambiarla sin migrarlas las vuelve ilegibles. Nunca uses variables `NEXT_PUBLIC_` para estos secretos ni los agregues a Git. El indicador de la consola comprueba formato de variables, no conectividad; crear o vincular un emisor hace la primera solicitud real.

Los endpoints `/api` de VegaFact que manejan ventas, inventario, caja, usuarios y documentos internos siguen siendo necesarios. ApiFact solo recibe las operaciones fiscales; no reemplaza el backend operativo ni comparte su base de datos.

Hoy están conectados **crear o vincular un emisor** desde `/platform` y la **emisión beta de facturas y boletas desde una venta** (ver `facturacion-electronica.md`). Para el emisor, VegaFact llama a `POST /v1/admin/issuers` o, al recuperar uno, `GET /v1/admin/issuers/{id}` y `POST /v1/admin/issuers/{id}/api-key`, usando `X-Api-Key` administrativa. Comprueba el RUC, cifra la clave de emisor recibida y guarda la asociación por empresa. La acción de recuperación rota la clave del emisor en ApiFact, por lo que se deben actualizar otros consumidores de esa clave si existen. Los PDF de VegaFact siguen siendo internos.

## Operaciones de ApiFact aún sin conectar

| Flujo | Contrato disponible en ApiFact | Situación en VegaFact |
| --- | --- | --- |
| Estado del servicio y capacidades | `GET /v1/health`, `GET /v1/issuer`, `GET /v1/issuer/capabilities` | **Conectado (capacidades)**: Configuración muestra el modo, el certificado y si se pueden enviar comprobantes y guías. |
| Credenciales del emisor | `PUT /v1/issuer/credentials`, `PUT /v1/issuer/sunat-api-credentials` | **Conectado**: certificado de beta (MODDATOS) y credenciales API de SUNAT para guías. Falta el usuario SOL de producción. |
| Búsqueda de RUC para autocompletar | `GET /v1/lookup/ruc/{ruc}` | **Conectado**: `/api/clients/ruc` lo usa como proxy de servidor con la clave del emisor. |
| Previsualizar y crear CPE desde una venta | `POST /v1/documents/preview`, `POST /v1/integration/documents` | **Conectado (ventas)**: serie y correlativo propios por empresa (`fiscal_series`), comparación de importes antes de emitir, `Idempotency-Key` y vínculo único venta–comprobante (`fiscal_document`). La previsualización usa la ruta genérica porque la de integración rechaza totales distintos sin devolver los suyos. Falta emitir desde cargos de alquiler. |
| Conciliar por origen y consultar resultado | `GET /v1/integration/documents/{kind}/{reference}`, `GET /v1/documents/{id}`, `GET /v1/documents/{id}/events` | **Conectado**: antes de crear se busca por origen para recuperar una respuesta perdida; "Consultar estado" sincroniza el estado. Falta consulta automática programada y eventos. |
| Enviar y conservar archivos | `POST /v1/documents/{id}/submit`, `GET /v1/documents/{id}/files/{kind}` | **Conectado (facturas)**: envío con `confirmBeta` y descarga de XML (o XML sin firmar antes del envío) y CDR a demanda. Falta guardar copia en el almacenamiento privado y la representación impresa con QR. |
| Boletas y trabajos pendientes | Rutas de `/v1/summaries` y `/v1/jobs` | **Conectado (resúmenes)**: boletas y sus notas (`documentIds`) y anulación de boletas aceptadas (`annulDocumentIds`, condición 3). Falta `/v1/jobs` para la consulta programada en el servidor. |
| Notas de crédito y débito | `POST /v1/notes`, `POST /v1/notes/preview`, `GET /v1/documents/{id}/notes` | **Conectado**: crédito 01, 06, 07 y 09, y débito 01, 02 y 03. Las parciales se calculan con `/preview` y se emiten con `expectedTotals`. |
| Comunicaciones de baja | `POST /v1/voids`, `/v1/voids/{id}/submit` y `/refresh` | **Conectado**: una factura o nota de serie F por comunicación. La baja y la anulación en curso se recuperan desde `void` y `annulment` del documento. |
| Guías de remisión | Rutas de `/v1/despatches` | **Conectado**: ver `guias-remision.md`. ApiFact solo las envía cuando su operador lo activa. |
| Rotar o revocar acceso | `POST /v1/admin/issuers/{id}/api-key` y `/api-key/revoke` | Solo se usa rotación al vincular un emisor existente; falta operación administrada para rotación posterior o revocación. |
| Catálogos y contrato | `GET /v1/catalogs/supported`, `GET /v1/catalogs/ubigeos`, `GET /v1/openapi.json` | No se consumen desde VegaFact; sirven para validar datos y mantener el adaptador, pero no son llamadas obligatorias por cada emisión. |

ApiFact mantiene los endpoints genéricos `/v1/documents` por compatibilidad, pero la integración nueva de VegaFact debe usar `/v1/integration/documents`, que exige `source`, `payment` y `expectedTotals`. ApiFact **no asigna** correlativos fiscales ni convierte un HTTP 200 en aceptación SUNAT. La emisión productiva todavía no está habilitada. Por eso no debe cambiarse el estado de una venta a “aceptado” solo por registrar un emisor o guardar un PDF interno.
