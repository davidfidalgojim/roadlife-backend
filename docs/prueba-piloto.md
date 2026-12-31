# Prueba piloto de RoadLife 0.1.5

## Actualizar el VPS

Extrae el paquete sobre `~/web-systems/roadlife-backend`. Conserva
`.env`, `compose.nginx.yml`, `routing-data/` y los volúmenes de Docker.

```bash
cd ~/web-systems/roadlife-backend
docker compose --env-file .env --env-file routing-data/roadlife-routing.env \
  -f docker-compose.yml -f compose.production.yml -f compose.nginx.yml \
  -f compose.valhalla.yml --profile routing up -d --build --wait
curl -fsS https://api-roadlife.davidfidalgo.dev/health && echo
```

Instala después la APK ARM64 en el teléfono Android con la misma firma piloto.

## Pruebas en la calle

| Caso | Qué comprobar |
| --- | --- |
| 400–500 m por una urbanización | Compara una distancia de referencia con el registro en directo, el resumen local y el resumen sincronizado. |
| Ida y vuelta por la misma vía | La distancia GPS suma ambos sentidos. La longitud descubierta se cuenta una vez en los tramos confirmados. |
| Pantalla bloqueada y modo avión | Comprueba que se siguen guardando puntos, que se puede finalizar sin red y que al reconectar aparece una única ruta sincronizada. |
| Túnel | Observa el estado de señal, la desaparición de velocidad/rumbo obsoletos y la recuperación al salir. Comprueba el hueco en el trazado GPS. |
| Recuperación | Cierra el proceso durante la grabación. Al volver, prueba reanudar y en otra sesión guardar directamente lo recuperado. |

En una ruta sincronizada, abre **Privacidad de la ruta**, muestra el trazado y
elige el recorte de ambos extremos. Comprueba el enlace en una sesión sin cuenta.
El recorte conserva solo puntos válidos dentro del intervalo restante, por lo que
puede ocultar algo más de la distancia seleccionada. Un recorrido demasiado corto
puede quedarse sin línea compartida. En **Mi mapa**, compara el mismo periodo en
los modos GPS y vías confirmadas.
