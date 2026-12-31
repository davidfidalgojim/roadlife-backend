import { SocialModule } from './social/social.module.js';
import { ExplorationModule } from './exploration/exploration.module.js';
import { StatisticsModule } from './statistics/statistics.module.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module.js';
import { databaseOptions } from './database/database.options.js';
import { HealthController } from './health.controller.js';
import { UsersModule } from './users/users.module.js';
import { VehiclesModule } from './vehicles/vehicles.module.js';
import { RoutesModule } from './routes/routes.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
    TypeOrmModule.forRootAsync({
      useFactory: () => ({ ...databaseOptions(process.env), retryAttempts: 3 }),
    }),
    AuthModule,
    UsersModule,
    VehiclesModule,
    RoutesModule,
    ExplorationModule,
    StatisticsModule,
    SocialModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
