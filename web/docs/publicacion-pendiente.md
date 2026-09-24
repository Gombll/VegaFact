# Diagnóstico de publicación pendiente

El usuario eligió continuar con la versión local mientras se resuelve Sites. Hay un iniciador `Iniciar VegaFact.cmd` en la raíz del proyecto. La preparación temporal de diagnóstico remoto fue revertida: los archivos de migración originales se conservaron y no se publicó el endpoint temporal.

8 de septiembre de 2026. El backend y los documentos funcionan en las pruebas locales. La actualización alojada **no está publicada**.

## Resultado verificable

- Fuente guardada y enviada: `f172d73764785c68dc31cab8494ef2dc093bc323`.
- Versión de Sites guardada: 2.
- Publicación privada iniciada y terminada con estado `failed`.
- Error exacto: `incomplete input: SQLITE_ERROR`.
- Consulta de base de datos de Sites posterior al fallo: sin bindings ni tablas visibles. Esto no demuestra que ninguna migración se haya aplicado.
- No se reescribieron migraciones, reinició la base ni repitió el mismo despliegue tras el error.

## Datos para soporte de Sites

Proyecto: `appgprj_6a9dcf8f25308191be79ffc2a96fe2a6`.

Versión: `appgprj_6a9dcf8f25308191be79ffc2a96fe2a6~appgver_dd8aa8151f3c819192e7655f6837bc03`.

Despliegue: `appgdep_6aa02a56dbc4819189db1c1dd9cd6ead`.

Hora del fallo: `2026-09-08T15:31:45.362391+00:00`.

Solicitud: identificar el archivo y sentencia de migración fallidos; confirmar las migraciones registradas como aplicadas y si hubo aplicación parcial; permitir consultar el esquema de la base creada durante este despliegue. Confirmar cómo el ejecutor divide sentencias `CREATE TRIGGER ... BEGIN ... END` que contienen punto y coma en el cuerpo.

La migración `0001_integrity_guards.sql` contiene triggers y es una candidata para revisar por diferencias en el separador de sentencias. Esto es una hipótesis, no una identificación confirmada del fallo. Las migracio nes 0000–0004 sí se aplicaron correctamente con Wrangler local; no modificar la 0001 sin conocer el estado remoto.

## Reproducción adicional

`npm run db:check` ejecuta cada sentencia tal como la extrae el lector de migraciones de Drizzle, en una base en memoria. Resultado: cinco migraciones, 45 sentencias y cinco triggers válidos, sin errores de claves foráneas. El mismo comprobador demuestra que dividir por cada `;` produce exactamente `incomplete input` en `0001_integrity_guards`. No se ha podido inspeccionar el algoritmo del ejecutor alojado, por lo que esto reproduce una causa posible, no confirma su implementación.

Corrección propuesta para el ejecutor, si se confirma esa causa: utilizar las sentencias devueltas por `readMigrationFiles`/los separadores `--> statement-breakpoint`, conservar íntegro cada bloque `CREATE TRIGGER ... BEGIN ... END`, ejecutar una migración de forma transaccional y registrar su aplicación solo tras completarla. No eliminar los triggers: protegen concurrencia, pagos e historial. El adaptador de las pruebas de VegaFact ya ejecuta cada sentencia con esos mismos límites y una transacción por migración.

## Siguiente paso seguro

Con el archivo fallido y el límite de aplicación confirmados, corregir exclusivamente la migración aún no aplicada (o el ejecutor si el SQL es válido), probar sobre una copia que reproduzca ese estado, generar una nueva versión y publicarla. No intentar resolverlo creando otro proyecto, borrando tablas, modificando una migración aplicada ni trasladando creación de esquema al código de arranque.

## Entrega local

Se completaron renovaciones, edición de clientes, conversión de cotizaciones, correcciones de saldos/indicadores y gas compatible en recargas. Las 15 pruebas, tipos, lint de la aplicación y compilación pasaron. La prueba HTTP aislada verificó creación, guardado, idempotencia, acceso y descarga de los cuatro tipos de PDF. El plan de SUNAT está en `plan-sunat.md`; la integración fiscal todavía necesita proveedor y configuración de la empresa.
