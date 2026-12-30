import { Module } from '@nestjs/common';
import { ExplorationController } from './exploration.controller.js';
import { ExplorationService } from './exploration.service.js';

@Module({controllers:[ExplorationController],providers:[ExplorationService],exports:[ExplorationService]})
export class ExplorationModule {}
