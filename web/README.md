# VegaFact

Gestión de ventas de gases, alquileres y trazabilidad de cilindros. React/TypeScript y backend Node.js con **PostgreSQL como única base operativa**. Documentos PDF y evidencias en archivos privados por empresa.

## Inicio local

Abre **Iniciar VegaFact.cmd** en la carpeta superior o ejecuta `npm run start:local`. El iniciador comprueba PostgreSQL 18 y las migraciones versionadas antes de abrir http://127.0.0.1:3000. Conserva la ventana abierta mientras trabajas.

La instalación administrada guarda el clúster en data/postgres, la configuración privada en data/postgres-local.json y la conexión de la aplicación en .env.local. Los archivos viven en data/documents. No publiques esas carpetas ni las borres.

La aplicación usa un usuario PostgreSQL sin privilegios de superusuario ni BYPASSRLS. Cada solicitud autenticada se ejecuta en una transacción con la empresa seleccionada y su membresía. Las claves compuestas y RLS impiden relaciones y acceso cruzados.

## Verificación

- npm test: reglas puras y contexto transaccional.
- npm run test:postgres: aislamiento, reglas financieras, concurrencia, comandos reales, PDF y autenticación en bases desechables PostgreSQL.
- npm run typecheck, npm run lint:app y npm run build.
- npm run db:check: conexión y restricciones de la instalación local.

## Respaldo

Utiliza Respaldar VegaFact.cmd y Restaurar VegaFact.cmd. El respaldo combina pg_dump y archivos con SHA-256; la restauración requiere confirmación explícita y conserva una copia previa. Ver docs/respaldo-local.md.

Los registros originales se migraron y verificaron. Las copias históricas del motor anterior están aisladas en backups y no se usan al arrancar. No existe fallback a otro motor.

SUNAT continúa pendiente. Los comprobantes actuales son documentos internos. Para preparar la conexión privada y ver qué operaciones de ApiFact están integradas, consulta [la guía de integración](docs/apifact-integracion.md). Ver también docs/plan-sunat.md y docs/backend-y-cobertura.md.
