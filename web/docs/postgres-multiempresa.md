# PostgreSQL y multiempresa

Actualizado: 24/09/2026. PostgreSQL es el único motor operativo. Las rutas HTTP, sesiones, comandos y documentos utilizan el nuevo backend Node.js; se retiraron D1, Wrangler, Drizzle y los ejecutores SQLite.

## Migración realizada

Se trasladaron 91 registros de 40 tablas originales y 10 archivos. Se compararon los campos originales, las referencias y los hashes de los documentos. Las credenciales conservan su hash original; las sesiones anteriores se revocaron. El historial de acceso fue incorporado a auth_event antes de retirar las tablas de autenticación antiguas.

La empresa migrada tiene el identificador empresa-principal. No se crearon operaciones financieras ficticias en esa empresa. Los escenarios de pruebas se ejecutan en bases temporales que se eliminan al terminar.

## Aislamiento

company_id forma parte de claves primarias, restricciones únicas y claves foráneas. RLS limita consultas y escrituras a la cuenta y empresa autenticadas. Los roles se obtienen de la membresía; no se aceptan del navegador. Las 49 reglas operativas originales se trasladaron a PL/pgSQL y se agregó protección contra cambios de empresa.

El pool usa transacciones con contexto local y bloqueo por empresa. Dos conexiones no pueden sobrepagar una deuda. Las operaciones de caja, stock e historial conservan sus reglas. La autenticación global usa funciones restringidas; el rol operativo no puede leer directamente hashes ni tablas de sesiones.

## Estructura

- db/postgres/0001_structure.sql a 0009_apifact_issuer_link.sql: historial de migraciones PostgreSQL; no editar migraciones ya aplicadas.
- server/db.ts: conexión, contexto por solicitud y autenticación de sesión.
- server/postgres-database.ts: adaptador de consultas parametrizadas y lotes transaccionales.
- server/postgres-auth.ts: acceso y cambio de contraseña.
- server/file-storage.ts: archivos privados separados por empresa.
- scripts/migrate-postgres.mjs: migraciones con checksum y bloqueo de ejecución.
- scripts/postgres-backup.mjs: pg_dump, hashes de archivos y restauración confirmada.

## Validación y alcance

Pruebas PostgreSQL de aislamiento, duplicados, claves cruzadas, pagos simultáneos, caja, garantías, alquileres, reparto, compras, devoluciones y transferencias. El backend real fue probado para ventas, pagos, compras, stock, PDF y reintentos. Se comprobaron por HTTP la sesión, los datos migrados y la descarga de un PDF original. El respaldo se restauró en una base desechable y se verificaron registros, credenciales y hashes.

La consola `/platform` reserva el alta de clientes a la cuenta propietaria creada en la configuración inicial local. El rol Administrador de una empresa ya no puede crear otras. El alta recoge RUC, razón social, ubicación y el nombre/correo del administrador del cliente; prepara configuración, almacén y membresía en una transacción. La cuenta propietaria no se agrega a la nueva empresa ni se cambia su sesión. Si el administrador aún no tiene contraseña, se muestra una sola vez un enlace de invitación de siete días; puede renovarse desde la consola. No se envía correo automáticamente. Quienes pertenecen a varias empresas pueden cambiar la empresa activa desde el selector. Los registros comerciales y archivos siguen separados por empresa. La empresa existente conserva sus datos.

ApiFact está en una carpeta local independiente y usa emisores (`issuers`) identificados por RUC e ID propio. VegaFact adapta sus campos fiscales públicos. Desde `/platform`, el propietario puede crear el emisor mediante `POST /v1/admin/issuers` o vincular uno existente tras verificar su RUC; esta segunda opción rota la clave de API anterior. El ID queda en `fiscal_profile.apifact_issuer_id` y la clave del emisor se guarda cifrada con AES-256-GCM en `apifact_connection`, fuera del acceso SQL del rol de aplicación. La clave de administración nunca se envía al navegador. VegaFact y ApiFact mantienen bases separadas.

Para activar el botón de conexión, configurar **solo en el servidor** `APIFACT_BASE_URL` (HTTPS o localhost HTTP), `APIFACT_ADMIN_KEY` y `APIFACT_ENCRYPTION_KEY` (32 bytes aleatorios en 64 caracteres hexadecimales). Mantener la clave de cifrado estable y respaldada de forma segura; perderla impide recuperar las claves de emisores guardadas. No colocar secretos en `.env.example` ni en el repositorio. Si ApiFact crea el emisor pero falla el enlace local, usar el ID mostrado en la opción de vincular emisor existente. No repetir el alta con el mismo RUC.

El vínculo del emisor **no habilita emisión fiscal**. Faltan las credenciales por RUC, series, envío, seguimiento, XML/CDR, representación y recuperación de errores. ApiFact declara `productionEnabled: false` y solo acepta credenciales beta en la versión local consultada.
