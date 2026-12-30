# Distancia GPS, elevación y tramos sin señal

La grabadora y el procesador acumulan desplazamiento desde el último punto contabilizado. Así conservan pasos cortos consecutivos sin sumar cada oscilación del GPS. Las pausas y pérdidas de señal de más de 12 segundos cortan el trazado. Los datos originales se conservan.

El desnivel y su gráfica se calculan sobre un mismo perfil de elevación GPS filtrado. La mediana reduce picos aislados y el umbral de cambio se ajusta a la precisión vertical. Los cortes de señal o de precisión vertical separan el perfil. Una subida seguida de una bajada puede sumar desnivel en ambas direcciones aunque se vuelva a la cota inicial.

En **Mi mapa**, el trazado azul y la distancia GPS corresponden a grabaciones guardadas. Si se recorre dos veces la misma calle, ambas grabaciones contribuyen a esa distancia. Las vías confirmadas en verde se calculan con el grafo y el catálogo, deduplicando por tramo. Las calles residenciales pueden contar si el grafo las incluye y el recorrido se ajusta de forma fiable. El filtro **Solo vías confirmadas** oculta los recorridos GPS.

Con Valhalla configurado, el worker pide una ruta entre dos posiciones fiables de un intervalo acotado y descarta rutas alternativas, extremos alejados o distancias incompatibles con la duración y el desplazamiento. Las estimaciones aparecen como líneas ámbar discontinuas en **Preferente**. No se incorporan a la distancia medida, las vías descubiertas ni el GPX original. [API de rutas de Valhalla](https://valhalla.github.io/valhalla/api/route/api-reference/)

La migración de elevación encola las rutas guardadas con puntos sincronizados para recalcularlas sin volver a recorrerlas. El mapa base y el grafo de vías son servicios distintos. [Configurar Valhalla y el catálogo](recorridos.md)

## Reprocesar al activar el grafo regional

Tras activar Valhalla, puedes volver a encolar las rutas procesadas sin proveedor. Desde el backend, usa la misma combinación de archivos Compose del despliegue. Si cambiaste `POSTGRES_USER` o `POSTGRES_DB`, sustituye los valores de este ejemplo.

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

