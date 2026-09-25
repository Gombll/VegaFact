# Backend y cobertura actual

23/09/2026: backend Node.js con PostgreSQL, autenticación por correo/contraseña, transacciones por empresa, RLS, claves compuestas y almacenamiento privado de documentos. SQLite/D1 no participa en la aplicación, el arranque ni los respaldos.

Operaciones disponibles: clientes, ventas y cotizaciones, conversión, pagos parciales, cargos de alquiler, garantías, anulaciones internas y reembolsos, caja, productos, cilindros, recargas, compras y proveedores, almacenes y transferencias, rutas de reparto y evidencia de entrega. Generación/descarga/impresión de PDF internos, búsquedas y CSV.

Pruebas: npm test, npm run test:postgres, typecheck, lint:app y build. La batería PostgreSQL cubre aislamiento y concurrencia, reglas financieras, comandos reales, documentos y autenticación. Las antiguas pruebas que dependían de otro motor están archivadas; no cuentan como pruebas actuales.

Administración multiempresa: el administrador puede crear otra empresa con perfil fiscal compatible con los datos de emisor de ApiFact; las cuentas con varias membresías pueden cambiar la empresa activa. VegaFact y ApiFact mantienen bases y secretos separados. El vínculo con un emisor real y la emisión SUNAT siguen pendientes.

Pendientes: reportes ampliados, recepción/devolución parcial de compras, incidencias de reparto y otras ampliaciones del plan operativo. Emisión SUNAT, notas fiscales y GRE aún no implementadas.

Detalles de migración y evidencias: postgres-multiempresa.md. Respaldo/restauración: respaldo-local.md.
