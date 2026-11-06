# Despliegue en la nube

VegaFact funciona de dos formas:

- **Local** (por defecto): una sola computadora, accesible solo en `127.0.0.1`. Es lo que abre `Iniciar VegaFact.cmd`.
- **Nube** (`VEGA_DEPLOYMENT=cloud`): un servidor con dominio propio y HTTPS, para que varias personas entren desde cualquier lugar.

Esta guía cubre el modo nube con Docker en un servidor (VPS) con Linux.

## Qué se instala

| Servicio | Función |
| --- | --- |
| `db` | PostgreSQL 18. Guarda todo, con aislamiento por empresa (RLS). |
| `migrate` | Aplica las migraciones pendientes con el rol dueño y termina. |
| `app` | VegaFact (`vinext start`). Solo es accesible desde Caddy. |
| `caddy` | HTTPS con certificado automático, cabeceras de seguridad y proxy hacia `app`. |
| `backup` | Copia diaria de la base y de los documentos, con retención configurable. |

La aplicación se conecta con un **rol restringido** (`vegafact_app`: sin superusuario y sin BYPASSRLS), así que las políticas de aislamiento siempre se aplican. Solo `migrate` usa el rol dueño.

## Requisitos

- Un servidor con Docker y Docker Compose, con los puertos 80 y 443 abiertos.
- Un dominio o subdominio (por ejemplo `vegafact.tuempresa.pe`) con un registro DNS A apuntando al servidor.

## Primera instalación

```sh
git clone <repositorio> && cd VegaFact/web/deploy
cp .env.example .env
# Completa .env: VEGA_DOMAIN, POSTGRES_PASSWORD, VEGA_RUNTIME_PASSWORD y VEGA_SETUP_TOKEN (openssl rand -hex 32)
docker compose up -d --build
docker compose logs -f migrate app
```

Al abrir `https://<VEGA_DOMAIN>` aparece la configuración inicial del administrador. A diferencia de la versión local, pide el **código de instalación**: el valor de `VEGA_SETUP_TOKEN` del archivo `.env`. Así nadie más puede reclamar la cuenta de administrador aunque el sitio ya sea público.

## Pasar los datos de la versión local

1. En la PC, cierra VegaFact y ejecuta `Respaldar VegaFact.cmd` (o `npm run backup:local`). Se crea `web/backups/postgres-<fecha>/` con `database.dump` y la carpeta `documents/`.
2. Copia esa carpeta al servidor, por ejemplo a `~/respaldo`.
3. En el servidor, levanta solo la base y restaura **antes** de arrancar la aplicación:

```sh
docker compose up -d db
docker compose run --rm -v ~/respaldo/database.dump:/restore.dump:ro --entrypoint pg_restore backup \
  -h db -U vegafact_owner -d vegafact --no-owner --no-privileges --exit-on-error /restore.dump
docker compose run --rm -v ~/respaldo/documents:/source:ro --entrypoint sh app \
  -c 'cp -a /source/. /app/data/documents/'
docker compose up -d
```

`migrate` aplica después las migraciones que falten y vuelve a otorgar los permisos. Las sesiones locales no sirven en la nube, así que cada persona inicia sesión de nuevo.

## Actualizar

```sh
git pull
cd web/deploy && docker compose up -d --build
```

`migrate` se ejecuta en cada arranque. Una migración ya aplicada que haya cambiado detiene el arranque, en lugar de aplicarse a medias.

## Respaldos y restauración

`backup` deja una carpeta por día en el volumen `vegafact_backups`, con `vegafact.dump` y `documents.tar.gz`, y borra las que superan `BACKUP_KEEP_DAYS`. **Esos respaldos están en el mismo servidor.** Copia el volumen fuera con frecuencia, por ejemplo con `rclone` hacia un almacenamiento externo.

Para restaurar un día:

```sh
docker compose stop app
docker compose exec backup pg_restore -h db -U vegafact_owner -d vegafact \
  --clean --if-exists --no-owner --no-privileges --single-transaction /backups/<fecha>/vegafact.dump
docker run --rm -v vegafact_documents:/documents -v vegafact_backups:/backups alpine:3.20.3 \
  sh -c 'rm -rf /documents/* && tar -C /documents -xzf /backups/<fecha>/documents.tar.gz'
docker compose up -d
```

Haz un simulacro de restauración en un servidor de prueba antes de depender de los respaldos.

## PostgreSQL administrado (en lugar del contenedor `db`)

Si se usa un servicio administrado (RDS, Cloud SQL, Neon, etc.):

- **Rol dueño:** `NOSUPERUSER` con **`BYPASSRLS`**. Es dueño de las tablas y ejecuta las migraciones. Las funciones de alta de empresas y de sesiones corren con sus permisos y necesitan ver todas las empresas. Se comprobó corriendo toda la batería con un dueño sin superusuario: con BYPASSRLS pasa, sin él falla.
- **Rol de la aplicación:** `LOGIN NOSUPERUSER NOBYPASSRLS`, creado de antemano.
- En `migrate` usa `MIGRATION_DATABASE_URL` (dueño, con `?sslmode=require`) y `VEGA_RUNTIME_ROLE`. En `app` usa `DATABASE_URL` con el rol de la aplicación.

## Variables de la aplicación

| Variable | Uso |
| --- | --- |
| `VEGA_DEPLOYMENT=cloud` | Activa el modo nube. Ya viene en la imagen. |
| `VEGA_SETUP_TOKEN` | Código de instalación que pide la configuración inicial (32 caracteres o más). |
| `APP_ORIGIN` | `https://dominio`. Solo se atiende ese host. Las escrituras deben venir de ese origen y los enlaces de invitación se arman con él, nunca con cabeceras de la petición. |
| `VEGA_TRUST_PROXY=1` | La IP del cliente es la última entrada de `X-Forwarded-For` (la que agrega Caddy). Se usa para los límites de inicio de sesión. |
| `DATABASE_URL` | Conexión con el rol restringido. |
| `VEGA_DOCUMENTS_PATH` | Carpeta de PDF, firmas y fotos (`/app/data/documents`, en un volumen). |
| `SMTP_URL`, `MAIL_FROM` | Correo saliente para recuperar la contraseña (`smtps://usuario:clave@servidor:465`; con `smtp://…:587` STARTTLS es obligatorio). Sin ellos, la opción avisa que se pida el cambio al administrador. |
| `APIFACT_*` | Facturación electrónica; ver `apifact-integracion.md`. `APIFACT_INTERNAL_HOST` permite `http://` solo hacia ese host de la red interna. |

## Seguridad incluida

- La cookie de sesión es `HttpOnly`, `SameSite=Strict` y `Secure` en la nube.
- Límites de inicio de sesión por minuto: 20 por IP, 8 por cuenta y 300 en total. Así un solo cliente no puede bloquear a los demás.
- La aplicación no se publica directamente: solo Caddy expone los puertos 80 y 443.
- Cabeceras de seguridad en Caddy: HSTS, `nosniff`, `DENY` para marcos y sin cabecera `Server`.
- `GET /api/health` responde si la base está accesible; no requiere sesión ni devuelve datos.

## Recuperar la contraseña

En el inicio de sesión, **¿Olvidaste tu contraseña?** pide el correo y envía un enlace de un solo uso que vence en 30 minutos. La respuesta es la misma exista o no la cuenta, y el envío se hace en segundo plano, para que tampoco el tiempo de respuesta lo revele. Se envían como máximo tres enlaces por cuenta y hora. Al abrir el enlace, el token sale de inmediato de la barra de direcciones. Al guardar la contraseña nueva se cierran todas las sesiones de esa cuenta. En la base solo se guarda el hash del token, y el rol de la aplicación no puede leer esa tabla.

## Verificado y pendiente

Verificado en esta etapa:

- **Modo nube con el build de producción** y solo dependencias de producción (lo mismo que lleva la imagen):
  - salud de la base;
  - rechazo de un host ajeno;
  - rechazo de escrituras sin origen o con origen `http`;
  - alta del administrador con cookie `Secure`;
  - sesión y comandos con el origen `https`.
- **Pruebas automáticas** de origen, host, proxy, cookie y límites por IP y por cuenta.
- **Batería completa** con un dueño sin superusuario.

**No se construyó la imagen Docker**, porque Docker no está instalado en el equipo de desarrollo. La primera ejecución de `docker compose up --build` en el servidor es la prueba real.

Pendiente:

- enviar las invitaciones por correo (hoy se copia el enlace);
- almacenamiento de documentos en un bucket S3;
- copia automática de los respaldos fuera del servidor;
- registros estructurados y alertas;
- habilitar ApiFact en producción.
