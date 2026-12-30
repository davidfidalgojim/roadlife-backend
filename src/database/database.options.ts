import { Vehicle } from '../vehicles/vehicle.entity.js';
import { VehicleImage } from '../vehicles/vehicle-image.entity.js';
import { VehicleModification } from '../vehicles/vehicle-modification.entity.js';
import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { RefreshToken } from '../auth/entities/refresh-token.entity.js';
import { readPort } from '../config/port.js';
import { User } from '../users/entities/user.entity.js';

export function databaseOptions(env: NodeJS.ProcessEnv): DataSourceOptions {
  if (!env.POSTGRES_PASSWORD) {
    throw new Error('POSTGRES_PASSWORD is required.');
  }
  return {
    type: 'postgres',
    host: env.POSTGRES_HOST ?? '127.0.0.1',
    port: readPort(env.POSTGRES_PORT, 5432, 'POSTGRES_PORT'),
    username: env.POSTGRES_USER ?? 'roadlife',
    password: env.POSTGRES_PASSWORD,
    database: env.POSTGRES_DB ?? 'roadlife',
    entities: [User, RefreshToken, Vehicle, VehicleImage, VehicleModification],
    migrations: [join(import.meta.dirname, 'migrations', '*.js')],
    uuidExtension: 'pgcrypto',
    synchronize: false,
    migrationsRun: false,
    installExtensions: false,
  };
}
