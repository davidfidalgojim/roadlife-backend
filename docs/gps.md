# Distancia GPS y tramos sin señal

La grabadora y el procesador acumulan desplazamiento desde el último punto contabilizado. Esto conserva pasos cortos consecutivos sin sumar cada oscilación del GPS. Los originales se conservan. Se conserva el corte en pausas y en pérdidas de señal de más de 12 segundos. La migración de GPS v2 encola los recorridos ya procesados para recalcularlos desde sus puntos originales.

Los tramos sin señal se cuentan como tiempo GPS desconocido. Con Valhalla configurado, el worker pide una ruta entre dos posiciones fiables de un intervalo acotado y descarta rutas alternativas, extremos alejados o distancias incompatibles con el recorrido y su duración. No se asigna automáticamente la causa de la interrupción. En el mapa, las estimaciones aparecen como líneas ámbar discontinuas en **Preferente**. Son adicionales a la distancia medida y no cuentan como carretera descubierta ni aparecen en el GPX original.

Con un grafo regional, sigue la [guía de Valhalla y del catálogo](recorridos.md). El proveedor puede ser el contenedor del perfil regional o un servicio privado administrado por ti. El mapa base de OpenFreeMap y el grafo de carreteras son servicios distintos. [API de rutas de Valhalla](https://valhalla.github.io/valhalla/api/route/api-reference/)

Tras activar Valhalla, puedes volver a encolar las rutas procesadas sin proveedor. Desde el directorio del backend en el VPS, usa la misma combinación de archivos Compose del despliegue. Si cambiaste `POSTGRES_USER` o `POSTGRES_DB`, sustituye los valores de este ejemplo.

~~~sh
docker compose -f docker-compose.yml -f compose.production.yml -f compose.nginx.yml exec -T db psql -v ON_ERROR_STOP=1 -U roadlife -d roadlife <<'SQL'
WITH queued AS (
  INSERT INTO route_jobs(route_id)
  SELECT id FROM driving_routes
  WHERE sync_status='synced' AND finished_at IS NOT NULL
    AND processing_status='processed'
    AND statistics->>'matchingStatus'='unconfigured'
  ON CONFLICT DO NOTHING
  RETURNING route_id
)
UPDATE driving_routes SET processing_status='pending'
WHERE id IN (SELECT route_id FROM queued);
SQL
~~~

