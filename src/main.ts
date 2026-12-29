import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { readPort } from './config/port.js';
import { configureValidation } from './config/validation.js';

async function bootstrap(): Promise<void> {
  const port = readPort(process.env.PORT, 3000, 'PORT');
  const app = await NestFactory.create(AppModule);
  configureValidation(app);
  app.enableShutdownHooks();
  await app.listen(port, process.env.HOST ?? '127.0.0.1');
}

void bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
