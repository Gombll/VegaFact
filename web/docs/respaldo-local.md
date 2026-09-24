# Respaldo PostgreSQL local

Abre **Respaldar VegaFact.cmd** o ejecuta npm run backup:local. El sistema pausa temporalmente nuevas operaciones, espera las transacciones activas, genera database.dump con pg_dump y copia los documentos con un manifiesto SHA-256. La carpeta resultante queda en web/backups/postgres-FECHA.

Para restaurar, abre **Restaurar VegaFact.cmd**, elige el nombre de un respaldo mostrado y escribe RESTAURAR. Se verifican los hashes y se crea una copia before-restore antes de reemplazar la base. La restauración SQL se ejecuta en una transacción y las sesiones quedan revocadas. Debes iniciar sesión otra vez.

Los documentos anteriores también se conservan. Si la base se restaura pero falla la reposición de archivos, el sistema mantiene data/maintenance.lock y muestra el error; no retires el bloqueo sin recuperar los documentos con el respaldo previo.

No sirven para este ejecutor los respaldos del motor anterior. Se conservaron como evidencia de migración en backups/cutover-* y backups/retired-d1-runtime, sin conexión con la aplicación actual. Las copias contienen datos privados y deben guardarse en un lugar protegido.
