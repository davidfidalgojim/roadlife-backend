# Perfil, garaje y correo

La [guía de producción](produccion.md) explica el correo SMTP real con `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD` y `MAIL_FROM`. En desarrollo puedes rellenar los mismos campos. Los enlaces se generan con `PUBLIC_API_URL`, caducan y solo se usan una vez. Los usuarios pendientes pueden solicitar otro desde la app.

## Integración automatizada

Las pruebas usan un servidor SMTP exclusivo para pruebas y el mismo transporte SMTP de la API. Arranca un proyecto Compose de desarrollo separado. Si 3000 ya está ocupado, establece `PORT=3300` y `ROADLIFE_TEST_API_URL=http://127.0.0.1:3300`. Usa el mismo `COMPOSE_PROJECT_NAME=roadlife-mvp-check` para los comandos de Compose y npm.

~~~sh
docker compose -f docker-compose.yml -f compose.test-smtp.yml up -d --build --wait
npm run test:integration
npm run test:routes
~~~

La captura SMTP de pruebas escucha solo en la interfaz local del PC. [API de Mailpit](https://mailpit.axllent.org/docs/api-v1/)

