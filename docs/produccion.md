# Publicar RoadLife

Crea un registro DNS A para `api-roadlife.davidfidalgo.dev` con la IP pública del servidor. Añade AAAA si el servidor también sirve IPv6. Con un proxy HTTPS existente, da de alta el dominio y apunta a `http://127.0.0.1:3000`. Si los puertos 80 y 443 están libres, puedes usar Caddy con el tercer fichero Compose indicado abajo. [HTTPS automático en Caddy](https://caddyserver.com/docs/automatic-https)

Copia `.env.example` a `.env` en la primera instalación. En Linux aplica `chmod 600 .env`. Genera dos valores independientes con `openssl rand -hex 32` para `POSTGRES_PASSWORD` y `JWT_SECRET`. Conserva la contraseña de PostgreSQL si reutilizas su volumen.

Rellena los mismos campos que en Challenger y miniOS con los datos SMTP de tu proveedor:

~~~dotenv
MAIL_HOST=smtp.tu-proveedor.example
MAIL_PORT=587
MAIL_USER=tu-usuario-smtp
MAIL_PASSWORD='tu-clave-smtp'
MAIL_FROM='RoadLife <correo-autorizado@tudominio.example>'
PUBLIC_API_URL=https://api-roadlife.davidfidalgo.dev
~~~

El puerto 587 usa STARTTLS y el 465 usa TLS desde la conexión. RoadLife valida el certificado. Para una CA privada puedes configurar `MAIL_TLS_CA_PEM`. Autoriza el remitente y publica los registros SPF y DKIM indicados por el proveedor. Comprueba que el servidor pueda salir al puerto SMTP. El enlace de registro se envía por SMTP y apunta a la API pública.

## Arranque

Con un proxy HTTPS existente:

~~~sh
docker compose -f docker-compose.yml -f compose.production.yml config --quiet
docker compose -f docker-compose.yml -f compose.production.yml up -d --build --wait
docker compose -f docker-compose.yml -f compose.production.yml ps --all
curl --fail --silent https://api-roadlife.davidfidalgo.dev/health
~~~

Con el Caddy incluido:

~~~sh
docker compose -f docker-compose.yml -f compose.production.yml -f compose.caddy.yml config --quiet
docker compose -f docker-compose.yml -f compose.production.yml -f compose.caddy.yml up -d --build --wait
curl --fail --silent https://api-roadlife.davidfidalgo.dev/health
~~~

Usa la misma combinación de archivos en arranques posteriores. `migrate` aplica las migraciones TypeORM y debe terminar con código 0. La API, el worker y PostgreSQL deben estar sanos. Protege y respalda los volúmenes de base de datos y fotografías. Conserva el volumen de Caddy si lo usas. Comprueba el registro con un correo que controles y abre el enlace HTTPS recibido antes de salir a probar la APK.

La grabación GPS y los recorridos validados funcionan con el Compose principal. La corrección contra carreteras y la exploración por tramos reales requieren el grafo regional, su catálogo y el perfil descrito en la [guía de recorridos](recorridos.md).

