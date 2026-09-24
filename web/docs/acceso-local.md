# Acceso local

Abre http://127.0.0.1:3000 con el iniciador habitual. La primera vez introduce nombre, correo y una contraseña de 12 a 128 caracteres para el administrador. La identidad `owner` se conserva junto con los registros existentes. La configuración inicial solo se permite una vez.

En Configuración, el administrador crea usuarios y asigna sus roles. En Mi acceso selecciona un usuario, confirma con su propia contraseña actual y establece la nueva contraseña del usuario seleccionado. Cada usuario puede cambiar su propia contraseña. Desactivar un usuario invalida sus sesiones; los permisos se consultan en cada petición.

Las sesiones caducan a las 12 horas. Cerrar sesión revoca la sesión actual; cambiar la contraseña revoca todas las sesiones del usuario afectado. Una restauración revoca las sesiones del respaldo y mantiene sus contraseñas. No existe recuperación por correo: conserva el acceso del administrador en un gestor de contraseñas.

El servidor Node.js escucha solamente en este equipo y utiliza PostgreSQL para cuentas y sesiones. Las contraseñas de la empresa migrada se conservan; después de la migración debes iniciar sesión nuevamente. No se ha configurado acceso desde otros equipos ni HTTPS para una red.

Detalles de implementación: PBKDF2-HMAC-SHA256 con 600000 iteraciones y sal aleatoria; tokens aleatorios almacenados como SHA-256; cookie HttpOnly y SameSite=Strict; verificación del origen en escrituras y límite global de 10 intentos por minuto. Las credenciales no forman parte de la respuesta de estado. Los respaldos contienen hashes y datos de la empresa y deben guardarse de forma privada.

Una cuenta puede pertenecer a varias empresas. Un administrador de una empresa no puede restablecer la contraseña de una cuenta compartida entre empresas; su titular puede cambiarla con su contraseña actual. El servidor comprueba la membresía al acceder a cada empresa. La interfaz para crear y seleccionar empresas sigue pendiente.

Validación automatizada sobre PostgreSQL: configuración inicial y su estado, inicio/cierre, contraseña incorrecta, cambio de contraseña y revocación de sesiones, rechazo del cambio a una empresa no autorizada y prohibición de leer credenciales directamente con el rol operativo. Las pruebas usan bases temporales y no crean credenciales de prueba en los datos reales.
