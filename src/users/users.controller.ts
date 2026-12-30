import { Body, Controller, Delete, Get, Header, HttpCode, Patch, Put, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { imageUpload, type UploadedImage } from '../storage/image-storage.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import type { UserProfile } from './dto/user-profile.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: UserProfile) { return { code: 'AUTH_USER_RETRIEVED', data:user }; }

  @Patch('me')
  async update(@CurrentUser() user: UserProfile,@Body() dto:UpdateProfileDto) {
    return {data:await this.users.updateProfile(user.id,dto)};
  }

  @Put('me/avatar')
  @UseInterceptors(FileInterceptor('file',imageUpload))
  async avatar(@CurrentUser() user:UserProfile,@UploadedFile() file:UploadedImage) {
    return {data:await this.users.setAvatar(user.id,file)};
  }

  @Get('me/avatar')
  @Header('Cache-Control','private, no-store')
  async avatarContent(@CurrentUser() user: UserProfile) {
    return new StreamableFile(await this.users.avatarContent(user.id),{type:'image/webp'});
  }

  @Delete('me/avatar')
  @HttpCode(200)
  async deleteAvatar(@CurrentUser() user: UserProfile) {
    return {data:await this.users.setAvatar(user.id,null)};
  }
}
