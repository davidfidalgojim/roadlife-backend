import { AccountThrottleGuard } from '../auth/guards/account-throttle.guard.js';
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import type { UserProfile } from '../users/dto/user-profile.dto.js';
import { BatchPointsDto, CompleteRouteDto, CreateRouteDto, UpdateRouteDto } from './route.dto.js';
import { RoutesService, utc } from './routes.service.js';

class HistoryQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(50) limit=20;
  @IsOptional() @IsISO8601() declare before?:string;
  @IsOptional() @IsUUID() declare cursor?:string;
  @IsOptional() @IsISO8601() declare from?:string;
  @IsOptional() @IsISO8601() declare to?:string;
  @Transform(({value}: {value:unknown})=>value === '' ? undefined : value)
  @IsOptional() @IsUUID() declare vehicleId?:string;
}

@Controller('routes')
@UseGuards(JwtAuthGuard, AccountThrottleGuard)
export class RoutesController {
  constructor(private readonly routes: RoutesService) {}

  @Post()
  async create(@CurrentUser() user:UserProfile,@Body() dto:CreateRouteDto) {
    return {data:await this.routes.create(user.id,dto)};
  }

  @Get()
  async list(@CurrentUser() user:UserProfile,@Query() query:HistoryQuery) {
    return {data:await this.routes.list(user.id,{
      ...query,from:query.from?utc(query.from):undefined,to:query.to?utc(query.to):undefined,
      before:query.before?utc(query.before):undefined,
    })};
  }

  @Get(':id')
  async get(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string) {
    return {data:await this.routes.get(user.id,id)};
  }

  @Patch(':id')
  async patch(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string,@Body() dto:UpdateRouteDto) {
    return {data:await this.routes.patch(user.id,id,dto)};
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string) {
    await this.routes.remove(user.id,id);
  }

  @Post(':id/points/batch')
  @HttpCode(200)
  async batch(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string,@Body() dto:BatchPointsDto) {
    return {data:await this.routes.batch(user.id,id,dto)};
  }

  @Post(':id/complete')
  @HttpCode(200)
  async complete(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string,@Body() dto:CompleteRouteDto) {
    return {data:await this.routes.complete(user.id,id,dto)};
  }

  @Get([':id/sync-status',':id/processing-status'])
  async status(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string) {
    return {data:await this.routes.status(user.id,id)};
  }

  @Get(':id/geometry')
  async geometry(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string,
    @Query('type') kind='best',@Query('preview') preview?:string) {
    return {data:await this.routes.geometry(user.id,id,kind,preview==='true')};
  }
  @Get(':id/series')
  async series(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string) {
    return {data:await this.routes.series(user.id,id)};
  }

  @Get(':id/export/gpx')
  @Header('Content-Type','application/gpx+xml; charset=utf-8')
  @Header('Content-Disposition','attachment; filename="roadlife.gpx"')
  @Header('Cache-Control','private, no-store')
  gpx(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string,@Query('type') kind='raw') {
    return this.routes.gpx(user.id,id,kind);
  }
}
