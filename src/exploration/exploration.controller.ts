import { AccountThrottleGuard } from '../auth/guards/account-throttle.guard.js';
import { BadRequestException, Controller, Get, Header, Param, ParseIntPipe, ParseUUIDPipe, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import type { UserProfile } from '../users/dto/user-profile.dto.js';
import { bbox, ExplorationService } from './exploration.service.js';

function startDate(value?:string) {
  if(value===undefined) return undefined;
  const parsed=new Date(value);
  if(!Number.isFinite(parsed.getTime()) || parsed.toISOString()!==value) {
    throw new BadRequestException('Fecha inicial no válida.');
  }
  return value;
}

@Controller('exploration')
@UseGuards(JwtAuthGuard, AccountThrottleGuard)
export class ExplorationController {
  constructor(private readonly exploration:ExplorationService) {}

  @Get('stats')
  async stats(@CurrentUser() user:UserProfile,@Query('vehicleId',new ParseUUIDPipe({optional:true})) vehicleId?:string,@Query('from') from?:string) {
    return {data:await this.exploration.stats(user.id,vehicleId,startDate(from))};
  }

  @Get('segments')
  @Header('Cache-Control','private, no-store')
  async segments(@CurrentUser() user:UserProfile,@Query('bbox') area='',@Query('zoom',ParseIntPipe) zoom:number,
    @Query('vehicleId',new ParseUUIDPipe({optional:true})) vehicleId?:string,@Query('includeGps') includeGps?:string,@Query('from') from?:string) {
    return {data:await this.exploration.segments(user.id,bbox(area,zoom),zoom,vehicleId,includeGps==='true',startDate(from))};
  }

  @Get('tiles/:z/:x/:y')
  @Header('Cache-Control','private, max-age=30')
  async tile(@CurrentUser() user:UserProfile,@Param('z',ParseIntPipe) z:number,
    @Param('x',ParseIntPipe) x:number,@Param('y',ParseIntPipe) y:number,
    @Query('vehicleId',new ParseUUIDPipe({optional:true})) vehicleId?:string) {
    return new StreamableFile(await this.exploration.tile(user.id,z,x,y,vehicleId),{type:'application/vnd.mapbox-vector-tile'});
  }
}
