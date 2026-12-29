# ADR 0001. API modular y esquema administrado por migraciones

**Estado** — Aceptado.

RoadLife necesita una API REST que pueda crecer por funcionalidades y que en el futuro almacene datos espaciales. Se adopta NestJS por su organización modular con controladores y servicios. PostgreSQL y PostGIS proporcionan una base para los futuros datos geográficos. TypeORM mantiene la configuración preparada para migraciones explícitas y versionadas.

El esquema se administrará con migraciones revisadas. TypeORM tiene desactivadas la sincronización del esquema, la ejecución automática de migraciones y la instalación automática de extensiones. La imagen de PostGIS prepara sus extensiones durante la inicialización de un volumen nuevo. El endpoint de salud verifica la disponibilidad HTTP. Las comprobaciones de dependencias se incorporarán cuando existan operaciones que dependan de ellas.
