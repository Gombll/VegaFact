# PostgreSQL y multiempresa

Actualizado: 23/09/2026. PostgreSQL es el único motor operativo. Las rutas HTTP, sesiones, comandos y documentos utilizan el nuevo backend Node.js; se retiraron D1, Wrangler, Drizzle y los ejecutores SQLite.

## Migración realizada

Se trasladaron 91 registros de 40 tablas originales y 10 archivos. Se compararon los campos originales, las referencias y los hashes de los documentos. Las credenciales conservan su hash original; las sesiones anteriores se revocaron. El historial de acceso fue incorporado a auth_event antes de retirar las tablas de autenticación antiguas.

La empresa migrada tiene el identificador empresa-principal. No se crearon operaciones financieras ficticias en esa empresa. Los escenarios de pruebas se ejecutan en bases temporales que se eliminan al terminar.

## Aislamiento

company_id forma parte de claves primarias, restricciones únicas y claves foráneas. RLS limita consultas y escrituras a la cuenta y empresa autenticadas. Los roles se obtienen de la membresía; no se aceptan del navegador. Las 49 reglas operativas originales se trasladaron a PL/pgSQL y se agregó protección contra cambios de empresa.

El pool usa transacciones con contexto local y bloqueo por empresa. Dos conexiones no pueden sobrepagar una deuda. Las operaciones de caja, stock e historial conservan sus reglas. La autenticación global usa funciones restringidas; el rol operativo no puede leer directamente hashes ni tablas de sesiones.

## Estructura

- db/postgres/0001_structure.sql a 0005_retire_legacy_auth.sql: historial de migraciones PostgreSQL; no editar migraciones ya aplicadas.
- server/db.ts: conexión, contexto por solicitud y autenticación de sesión.
- server/postgres-database.ts: adaptador de consultas parametrizadas y lotes transaccionales.
- server/postgres-auth.ts: acceso y cambio de contraseña.
- server/file-storage.ts: archivos privados separados por empresa.
- scripts/migrate-postgres.mjs: migraciones con checksum y bloqueo de ejecución.
- scripts/postgres-backup.mjs: pg_dump, hashes de archivos y restauración confirmada.

## Validación y alcance

Pruebas PostgreSQL de aislamiento, duplicados, claves cruzadas, pagos simultáneos, caja, garantías, alquileres, reparto, compras, devoluciones y transferencias. El backend real fue probado para ventas, pagos, compras, stock, PDF y reintentos. Se comprobaron por HTTP la sesión, los datos migrados y la descarga de un PDF original. El respaldo se restauró en una base desechable y se verificaron registros, credenciales y hashes.

La base y el servidor permiten membresías de varias empresas; la interfaz administrativa para crear empresas y seleccionar entre ellas sigue pendiente. La empresa existente ya opera sobre PostgreSQL. SUNAT sigue pendiente.
