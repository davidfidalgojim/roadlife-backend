import { Module } from '@nestjs/common';
import { ExplorationModule } from '../exploration/exploration.module.js';
import { StatisticsController } from './statistics.controller.js';

@Module({imports:[ExplorationModule],controllers:[StatisticsController]})
export class StatisticsModule {}
