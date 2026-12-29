# RoadLife Backend

**Life happens on the road.**

API REST independiente con NestJS, TypeScript y una base local PostgreSQL 17 con PostGIS 3.5. TypeORM dispone de una fuente de datos para futuras migraciones. `GET /health` comprueba que la API responde y devuelve `{"status":"ok"}`. El arranque de la API y su prueba de salud son independientes de la base de datos.

## Requisitos y desarrollo

Node.js 24 LTS (24.11 o posterior), npm y, para los contenedores, Docker con Compose. Copia `.env.example` a `.env` y sustituye la contraseña ilustrativa antes de iniciar PostgreSQL.

```sh
npm ci
npm run start:dev
npm run build
npm run lint
npm run test
```

Por defecto, el endpoint local está en `http://127.0.0.1:3000/health`.

```sh
docker compose config --quiet
docker compose up --build
docker compose exec db psql -U roadlife -d roadlife -c "SELECT PostGIS_Full_Version();"
docker compose down
```

Si cambias el usuario o el nombre de la base, usa tus valores en el comando `psql`. Compose publica solo la API en loopback. PostgreSQL se alcanza por el nombre `db` desde la red de Compose y conserva sus datos en un volumen gestionado por Docker.

## Estructura y convenciones

- `src/common/` reserva infraestructura transversal.
- `src/config/` contiene la configuración de arranque.
- `src/database/` contiene la fuente de datos y reserva el directorio de migraciones.
- `test/` verifica el contrato HTTP de salud. `docs/` recoge decisiones de arquitectura.

Las futuras funcionalidades se distribuirán en módulos NestJS con sus controladores, servicios, DTO y entidades cuando proceda. Los entornos development, testing y production se configuran mediante variables de entorno. Para producción se prevé un VPS de OVHcloud y la URL `https://roadlife-api.davidfidalgo.dev`.

El alcance actual es la base de ejecución y desarrollo. La autenticación JWT, el garaje, los recorridos y las estadísticas se incorporarán en fases posteriores. Consulta el [ADR 0001](docs/adr/0001-modular-api.md).
