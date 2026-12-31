# Privacidad de las rutas en RoadLife

En el detalle de una ruta sincronizada, abre **Privacidad de la ruta**.
Puedes mantenerla privada, compartirla con amigos aceptados o publicar un enlace
que se puede abrir sin cuenta. Las rutas públicas por enlace no se listan.

Al activar un enlace desde una ruta privada o de amigos, todos los campos
empiezan ocultos. Puedes mostrar título, autor, fecha, distancia, duración y
trazado GPS. El enlace se puede reenviar. Cambia la visibilidad para revocarlo.
Al volver a hacer pública una ruta se genera un enlace nuevo.

La página del enlace muestra un dibujo del trazado si habilitas el mapa.
Los archivos GPX, las velocidades, el vehículo y las notas son del propietario.

## Actualización en el VPS

Extrae el paquete sobre el backend existente y ejecuta desde su directorio:

```bash
docker compose --env-file .env --env-file routing-data/roadlife-routing.env \
  -f docker-compose.yml -f compose.production.yml -f compose.nginx.yml \
  -f compose.valhalla.yml --profile routing up -d --build --wait
curl -fsS https://api-roadlife.davidfidalgo.dev/health
```

Compose ejecuta la migración de privacidad. Instala después la APK actualizada.
