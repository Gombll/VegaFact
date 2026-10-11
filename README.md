# VegaFact

Sistema de gestión para empresas de venta de gases: ventas, alquileres y trazabilidad de cilindros, caja, compras, almacenes y reparto. La aplicación usa Node.js, React, TypeScript y PostgreSQL. Los documentos PDF y evidencias se guardan en archivos privados separados por empresa.

## Inicio local en Windows

1. Instala Node.js 22.13 o posterior y PostgreSQL 18.
2. En `web`, ejecuta `npm ci`.
3. Ejecuta `Iniciar VegaFact.cmd` desde esta carpeta. El iniciador prepara la base local y aplica las migraciones.
4. Abre http://127.0.0.1:3000 y configura el primer acceso o entra con tus credenciales existentes.

Los datos, archivos, contraseñas de conexión y respaldos locales están excluidos de Git. Nunca uses un respaldo de una empresa real para poblar un repositorio o una base de pruebas pública. Consulta [la guía de la aplicación](web/README.md) y [la guía de respaldos](web/docs/respaldo-local.md).

## Comprobaciones

Desde `web`: `npm test`, `npm run test:postgres`, `npm run typecheck`, `npm run lint:app` y `npm run build`. Las pruebas de PostgreSQL usan bases temporales y requieren PostgreSQL 18 disponible localmente.

## Estado

Los PDF actuales son documentos internos. La emisión electrónica SUNAT sigue pendiente; [la guía de ApiFact](web/docs/apifact-integracion.md) explica qué está conectado y cómo preparar sus variables. También quedan por completar la interfaz de administración de varias empresas y las ampliaciones descritas en [el plan operativo](web/docs/plan-operativo.md).
