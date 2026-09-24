# VegaFact local con PostgreSQL

1. Abre **Iniciar VegaFact.cmd**.
2. Espera la dirección **http://127.0.0.1:3000** y ábrela.
3. Entra con tu correo y contraseña habituales. La migración conserva las credenciales, pero debes iniciar una nueva sesión.
4. Mantén abierta la ventana del servidor; Ctrl+C detiene la aplicación.

PostgreSQL 18 es la única base operativa. El iniciador comprueba el servidor y aplica migraciones pendientes sin reiniciar los datos. El clúster y sus credenciales privadas están en web/data; los documentos en web/data/documents. No borres ni publiques esas carpetas o .env.local.

Usa **Respaldar VegaFact.cmd** para una copia completa de PostgreSQL y los documentos. **Restaurar VegaFact.cmd** pide elegir un respaldo y escribir RESTAURAR; conserva una copia previa. Más detalles en web/docs/respaldo-local.md.

La migración verificó 91 registros originales y 10 archivos. Sus copias históricas están en web/backups y ya no son usadas por el sistema. SUNAT sigue pendiente; los PDF actuales son documentos internos.
