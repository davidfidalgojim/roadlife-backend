import { Module } from '@nestjs/common';
import { ImageStorage } from './image-storage.js';
@Module({providers:[ImageStorage],exports:[ImageStorage]})
export class StorageModule {}
