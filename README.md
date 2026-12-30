# RoadLife Backend

**Life happens on the road.**

API REST de RoadLife. NestJS, Passport JWT, TypeORM y PostgreSQL 17 con PostGIS 3.5. La autenticación adapta el módulo de miniOS a cuentas particulares. `src/auth/` gestiona credenciales y sesiones, `src/users/` gestiona cuentas y perfiles, y `src/database/migrations/` controla el esquema de PostgreSQL.

Para el servidor público, sigue la [guía de producción](docs/produccion.md).

## Iniciar el entorno

Requiere Docker Desktop con Compose. Node.js 24 LTS (24.11 o posterior) y npm se necesitan para ejecutar las comprobaciones en el host.

En PowerShell, desde este directorio, genera un `.env` local solo si aún no existe:

```powershell
if (!(Test-Path .env)) {
  $jwt = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
  $db = node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
  (Get-Content .env.example) -replace '^JWT_SECRET=$', "JWT_SECRET=$jwt" -replace '^POSTGRES_PASSWORD=$', "POSTGRES_PASSWORD=$db" | Set-Content -Encoding utf8 .env
}
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps --all
Invoke-RestMethod http://127.0.0.1:3000/health
```

`PORT` es el puerto de la API en el host y `API_BIND_ADDRESS` controla su interfaz de escucha. El valor predeterminado es `127.0.0.1`. PostgreSQL usa la red privada de Compose y el volumen `postgres-data`. Mantén las credenciales de un volumen existente, ya que las variables de inicialización no cambian su contraseña posteriormente.

La imagen de PostGIS habilita la extensión al inicializar un volumen nuevo. El servicio `migrate` aplica las migraciones versionadas después del health check de PostgreSQL y antes de arrancar la API. Su salida normal es código 0. Para consultar la versión y el historial:

```powershell
docker compose exec -T db psql -U roadlife -d roadlife -c "SELECT PostGIS_Lib_Version(); SELECT name FROM migrations;"
```

`npm run build` y `npm run migration:run` permiten aplicar las migraciones desde el host si `POSTGRES_HOST` y el resto de parámetros apuntan a una instancia accesible. El backend también puede arrancar con `npm run start:dev` apuntando a una base ya migrada.

Si la red de desarrollo usa una CA corporativa, la imagen acepta un secreto opcional de BuildKit llamado `npm_ca`. Para reconstruir en esa red, define temporalmente ese secreto en la configuración de build de `api` y `migrate` y apunta a un PEM de confianza del equipo. Si la imagen local ya está construida, puedes arrancarla con `docker compose up -d --no-build --wait`.

## Contrato de autenticación

Las respuestas con datos usan `{ code, data }`. El perfil contiene solo `id`, `username`, `email`, `avatarUrl`, `createdAt` y `updatedAt`.

| Método y ruta | Entrada | Resultado |
| --- | --- | --- |
| `POST /auth/register` | `username`, `email`, `password`, `acceptedTerms: true` | `201` con perfil y `verificationEmailSent`. Se verifica el correo antes de iniciar sesión. |
| `POST /auth/login` | `email`, `password` | `200` con `accessToken`, `refreshToken` y `expiresIn` en segundos. |
| `POST /auth/refresh` | `refreshToken` | `200` con tokens y rotación del refresh anterior. |
| `POST /auth/logout` | `refreshToken` | `204` y revocación de la sesión. |
| `GET /users/me` | `Authorization: Bearer <accessToken>` | `200` con perfil. |
| `GET /health` | — | `200` con `{"status":"ok"}` si la base responde. |

`400` indica datos inválidos, `401` credenciales o sesión inválidas, `409` correo o usuario duplicado y `429` demasiados intentos. El nombre de usuario acepta de 3 a 32 letras ASCII, números, puntos, guiones y guiones bajos. Correo y usuario se normalizan a minúsculas.

Las contraseñas usan bcrypt con costo 12 y el límite de entrada de 72 bytes se comprueba antes del hashing. Passport comprueba el JWT, su emisor, audiencia y la sesión asociada. El JWT dura 15 minutos. El refresh es opaco, se guarda como hash SHA-256, rota con una actualización condicional y vence 30 días después del inicio de sesión. El cierre de sesión invalida también el acceso con el JWT de esa sesión. La configuración requiere `JWT_SECRET` y `POSTGRES_PASSWORD` propios de cada entorno.

## Pruebas y alcance

```powershell
npm ci
npm run build
npm run lint
npm run test
npm run test:integration
```

La integración ejercita HTTP y PostgreSQL reales y crea cuentas de prueba en la instancia que escucha en `http://127.0.0.1:3000`. Usa `ROADLIFE_TEST_API_URL` para otra instancia de desarrollo. La autenticación social y la recuperación de contraseña quedan pendientes.

La producción está prevista en OVHcloud con HTTPS en `https://api-roadlife.davidfidalgo.dev`. El [ADR 0002](docs/adr/0002-backend-and-authentication.md) explica la decisión de arquitectura.

## Perfil, garaje y verificación de correo

El registro crea una cuenta pendiente de verificación. Las cuentas anteriores pueden solicitar su enlace desde Flutter. Consulta la [guía de perfil, garaje y correo](docs/phase-garage-profile-mail.md) para configurar SMTP, levantar Docker, revisar los endpoints y ejecutar las pruebas de integración SMTP.

## Rutas y geoprocesamiento

Compose aplica las migraciones y ejecuta el servicio `route-worker`. La [guía de recorridos](docs/recorridos.md) cubre el flujo offline, Valhalla, la importación del catálogo, el benchmark y el despliegue. Con la API local activa, `npm run test:routes` prueba el flujo HTTP contra PostgreSQL/PostGIS de desarrollo.