import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module.js';
import { VehiclesController } from './vehicles.controller.js';
import { VehiclesService } from './vehicles.service.js';
@Module({imports:[StorageModule],controllers:[VehiclesController],providers:[VehiclesService]})
export class VehiclesModule {}
