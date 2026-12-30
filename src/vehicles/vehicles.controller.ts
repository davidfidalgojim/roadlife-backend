import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { imageUpload, type UploadedImage } from '../storage/image-storage.js';
import type { UserProfile } from '../users/dto/user-profile.dto.js';
import { CreateVehicleDto, UpdateVehicleDto } from './vehicle.dto.js';
import { CreateVehicleModificationDto, UpdateVehicleModificationDto } from './vehicle-modification.dto.js';
import { VehiclesService } from './vehicles.service.js';

@Controller('vehicles')
@UseGuards(JwtAuthGuard)
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get('')
  async list(@CurrentUser() owner: UserProfile) {
    return {data: await this.vehicles.list(owner.id)};
  }

  @Get('active')
  async active(@CurrentUser() owner: UserProfile) {
    return {data: await this.vehicles.active(owner.id)};
  }

  @Post('')
  async create(@CurrentUser() owner: UserProfile, @Body() body: CreateVehicleDto) {
    return {data: await this.vehicles.create(owner.id, body)};
  }

  @Get(':id')
  async get(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string) {
    return {data: await this.vehicles.get(owner.id, id)};
  }

  @Patch(':id')
  async edit(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateVehicleDto) {
    return {data: await this.vehicles.edit(owner.id, id, body)};
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string) {
    await this.vehicles.remove(owner.id, id);
  }

  @Patch(':id/activate')
  async activate(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string) {
    return {data: await this.vehicles.activate(owner.id, id)};
  }

  @Get(':id/modifications')
  async modifications(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string) {
    return {data: await this.vehicles.modifications(owner.id, id)};
  }

  @Post(':id/modifications')
  async addModification(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Body() body: CreateVehicleModificationDto) {
    return {data: await this.vehicles.addModification(owner.id, id, body)};
  }

  @Get(':id/modifications/:modificationId')
  async modification(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Param('modificationId', ParseUUIDPipe) modificationId: string) {
    return {data: await this.vehicles.modification(owner.id, id, modificationId)};
  }

  @Patch(':id/modifications/:modificationId')
  async editModification(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Param('modificationId', ParseUUIDPipe) modificationId: string, @Body() body: UpdateVehicleModificationDto) {
    return {data: await this.vehicles.editModification(owner.id, id, modificationId, body)};
  }

  @Delete(':id/modifications/:modificationId')
  @HttpCode(204)
  async removeModification(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Param('modificationId', ParseUUIDPipe) modificationId: string) {
    await this.vehicles.removeModification(owner.id, id, modificationId);
  }

  @Get(':id/images')
  async images(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string) {
    return {data: await this.vehicles.images(owner.id, id)};
  }

  @Post(':id/images')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  async addImage(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedImage) {
    return {data: await this.vehicles.addImage(owner.id, id, file)};
  }

  @Patch(':id/images/:imageId/primary')
  async primary(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string) {
    return {data: await this.vehicles.primary(owner.id, id, imageId)};
  }

  @Delete(':id/images/:imageId')
  @HttpCode(204)
  async removeImage(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string) {
    await this.vehicles.removeImage(owner.id, id, imageId);
  }

  @Get(':id/images/:imageId/content')
  @Header('Cache-Control', 'private, no-store')
  async imageContent(@CurrentUser() owner: UserProfile, @Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string) {
    return new StreamableFile(await this.vehicles.imageContent(owner.id, id, imageId), {type:'image/webp'});
  }
}
