import 'reflect-metadata';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { readPort } from '../config/port.js';

const password = process.env.POSTGRES_PASSWORD;
if (!password) {
  throw new Error('POSTGRES_PASSWORD is required to use the database.');
}

export default new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST ?? '127.0.0.1',
  port: readPort(process.env.POSTGRES_PORT, 5432, 'POSTGRES_PORT'),
  username: process.env.POSTGRES_USER ?? 'roadlife',
  password,
  database: process.env.POSTGRES_DB ?? 'roadlife',
  entities: [],
  migrations: [join(import.meta.dirname, 'migrations', '*.js')],
  synchronize: false,
  migrationsRun: false,
  installExtensions: false,
});
