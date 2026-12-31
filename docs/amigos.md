# Amigos y rutas compartidas

Añade a alguien por su nombre de usuario exacto. La otra cuenta debe aceptar la solicitud. Cada ruta sincronizada es privada hasta que su propietario active **Compartir con amigos** desde el detalle. El acceso incluye título, fecha, duración, distancia y trazado validado. La API de amigos no entrega correo, velocidad, GPS original, GPX, garaje, ni estadísticas privadas. Quitar la amistad o desactivar el interruptor retira el acceso.

## Actualización del VPS con Valhalla

Sube el paquete del backend y descomprímelo en el directorio de RoadLife. El paquete lleva el código y la migración de amistades. Conserva los archivos Compose y variables del VPS.

~~~sh
cd ~/web-systems/roadlife-backend
tar -xzf ~/roadlife-backend-social.tar.gz
docker compose --env-file .env --env-file routing-data/roadlife-routing.env \
  -f docker-compose.yml -f compose.production.yml -f compose.nginx.yml \
  -f compose.valhalla.yml --profile routing up -d --build --wait
curl -fsS https://api-roadlife.davidfidalgo.dev/health
~~~

Con el backend actualizado, instala la APK 0.1.3 sobre la anterior. Para comprobar la privacidad, envía una solicitud entre dos cuentas, acéptala, comparte una ruta sincronizada y ábrela desde la otra cuenta. Revoca el acceso y vuelve a abrirla para comprobar que desapareció.

