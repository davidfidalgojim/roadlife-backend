# ADR 0002. Backend propio y autenticación adaptada de miniOS

**Estado** — Aceptado.

RoadLife necesita cuentas independientes y prevé consultas geoespaciales. Se adopta NestJS con PostgreSQL, PostGIS y TypeORM frente al planteamiento de Supabase. Esto permite desplegar la API y su esquema en el VPS previsto, usar migraciones versionadas y conservar las convenciones de los proyectos del equipo. La decisión deja a RoadLife a cargo de operar la base y gestionar secretos, correo y mantenimiento del servicio.

Se eligió miniOS como referencia porque su autenticación ESM usa correo, hash bcrypt, módulos NestJS con DTO, Passport JWT y renovación con tokens opacos persistidos como hashes. El guard se reutiliza directamente. Se adaptan el registro, el servicio de autenticación, el decorador de usuario, la estrategia JWT y la entidad de refresh. Challenger sirvió para contrastar la arquitectura y el runtime Docker no privilegiado.

RoadLife usa restricciones únicas de PostgreSQL y elimina las dependencias académicas, roles y correo de las cuentas. Cada JWT identifica una sesión que se valida en PostgreSQL. La rotación es condicional para impedir dos renovaciones simultáneas del mismo token y el cierre invalida la sesión. Compose aplica las migraciones antes de iniciar la API y PostGIS se inicializa mediante su imagen.
