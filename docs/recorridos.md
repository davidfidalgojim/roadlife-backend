# Recorridos y procesamiento

```mermaid
flowchart LR
  GPS --> SQLite --> Subida[Cola persistente] --> API
  API --> Originales[Originales en PostGIS]
  API --> Trabajos[Cola PostgreSQL]
  Trabajos --> Worker
  Originales --> Worker
  Worker --> Validado[Geometría validada]
  Worker --> Valhalla[Valhalla opcional]
  Valhalla --> Corregido[Geometría corregida]
  Valhalla --> Cobertura[Intervalos por tramo]
  Cobertura --> Visualización[Área visible, estadísticas y MVT]
```

La app persiste las observaciones, pausas, rutas interrumpidas y progreso de subida en SQLite por cuenta. La API valida el contenido y confirma lotes repetidos sin duplicar puntos. El worker reclama trabajos con arrendamientos y reintenta fallos recuperables. Conserva los GPS originales y separa discontinuidades, pausas y tramos de baja calidad. [Valhalla trace_attributes](https://valhalla.github.io/valhalla/api/map-matching/api-reference/)

## Configurar el grafo regional

1. Prepara un grafo Valhalla y su archivo `valhalla.json`. Exporta del mismo grafo un NDJSON con el tramo canónico y los IDs dirigidos de las aristas. La extracción desde las teselas del grafo se provisiona externamente. El repositorio incluye el importador.
2. Monta la carpeta de datos con `VALHALLA_DATA_DIR`. Las rutas de `valhalla.json` deben existir bajo `/data`. Fija `VALHALLA_IMAGE` a una versión compatible y define `MAP_MATCHING_NETWORK_VERSION` con el mismo identificador que uses al importar.
3. Cada línea del NDJSON contiene `externalId`, `coordinates` como lista WGS84 de longitud y latitud en el sentido canónico y `edges` como lista de objetos con `id` en texto decimal y `direction` de 1 o -1. Usa una versión nueva si recompilas el grafo.

```sh
docker compose cp ./catalog.ndjson route-worker:/tmp/roadlife-catalog.ndjson
docker compose exec -T route-worker node dist/exploration/import-catalog.js VERSION /tmp/roadlife-catalog.ndjson
docker compose -f docker-compose.yml -f compose.valhalla.yml --profile routing up -d --wait
```

Para un motor externo configura `MAP_MATCHING_PROVIDER=valhalla`, `MAP_MATCHING_BASE_URL` y `MAP_MATCHING_NETWORK_VERSION`. Con Valhalla deshabilitado se conservan la geometría validada y las estadísticas GPS. La exploración requiere tramos identificados en el catálogo.

## Escala y despliegue

PostGIS cruza el área visible con un índice GiST. PostgreSQL une intervalos canónicos por tramo para contar cada porción una vez, aunque se recorra varias veces o en ambos sentidos. La frecuencia cuenta rutas que aportan cobertura. El backend sirve consultas por área visible y teselas vectoriales autenticadas. El cliente cancela solicitudes obsoletas. Cualquier caché intermedia debe mantener aisladas cuentas y filtros. [PostGIS ST_AsMVT](https://postgis.net/docs/ST_AsMVT.html)

En PowerShell, ejecuta `Get-Content test/spatial-benchmark.sql -Raw | docker compose exec -T db psql -U roadlife -d roadlife` para reproducir la carga sintética en tablas temporales. Para un piloto regional, 2 vCPU y 4 GB sirven como punto de partida para medir, no como capacidad validada. Presupuesta cómputo, PostgreSQL, copias, disco del grafo y cartografía. El tamaño del extracto y el tráfico determinan el coste. Para publicar, configura HTTPS, correo y almacenamiento persistente, prueba una restauración y comprueba salud de API y worker tras aplicar las migraciones. Los recorridos son datos privados de ubicación.


### Verificación local de rendimiento

Una ejecución con Docker Desktop midió 0,028 ms para una página de historial y 0,231 ms para la agregación sobre 1.000 rutas de prueba. Consultar una página de 500 puntos sobre un millón de observaciones tomó 0,223 ms. La consulta de área visible con unión de intervalos alcanzó 0,759 ms sobre un catálogo sintético de 150.000 segmentos. Son tiempos de ejecución SQL y excluyen HTTP, red, dibujo del mapa y concurrencia. Los endpoints de rutas, exploración y estadísticas aplican límites de frecuencia por cuenta y endpoint dentro de cada instancia de API.