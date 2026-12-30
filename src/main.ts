import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { readPort } from './config/port.js';
import { configureValidation } from './config/validation.js';
import { DatabaseErrors } from './config/database-errors.js';

async function bootstrap(): Promise<void> {
  const port = readPort(process.env.PORT, 3000, 'PORT');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.useBodyParser('json', { limit: '512kb' });
  configureValidation(app);
  app.useGlobalFilters(new DatabaseErrors());
  app.enableShutdownHooks();
  await app.listen(port, process.env.HOST ?? '127.0.0.1');
}

void bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
