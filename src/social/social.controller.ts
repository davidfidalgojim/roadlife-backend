import {projectRoute, RoutePrivacy} from './route-privacy.js';
import {
  BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, NotFoundException,
  Param, ParseUUIDPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {IsBoolean} from 'class-validator';
import {DataSource} from 'typeorm';
import {CurrentUser} from '../auth/decorators/current-user.decorator.js';
import {AccountThrottleGuard} from '../auth/guards/account-throttle.guard.js';
import {JwtAuthGuard} from '../auth/guards/jwt-auth.guard.js';
import type {UserProfile} from '../users/dto/user-profile.dto.js';

class RouteSharing {
  @IsBoolean() declare enabled: boolean;
}

const accepted = `EXISTS (
  SELECT 1 FROM friendships f
  WHERE f.accepted_at IS NOT NULL AND
    LEAST(f.requester,f.recipient)=LEAST($1::uuid,$2::uuid) AND
    GREATEST(f.requester,f.recipient)=GREATEST($1::uuid,$2::uuid)
)`;

const routeSummary = `r.id,r.title,r.started_at AS "startedAt",r.hidden_share_fields AS "hiddenFields",
  (r.statistics->>'distanceMeters')::float8 AS "distanceMeters",
  (r.statistics->>'elapsedTimeSeconds')::float8 AS "durationSeconds"`;

@Controller('social')
@UseGuards(JwtAuthGuard, AccountThrottleGuard)
export class SocialController {
  constructor(@InjectDataSource() private readonly db:DataSource) {}

  @Get('friends')
  @Header('Cache-Control','private, no-store')
  async friends(@CurrentUser() user:UserProfile) {
    const data=await this.db.query(`
      SELECT u.id,u.username,u.display_name AS "displayName",
        CASE WHEN f.accepted_at IS NOT NULL THEN 'friend'
             WHEN f.recipient=$1 THEN 'incoming' ELSE 'outgoing' END AS status
      FROM friendships f JOIN users u ON u.id=CASE WHEN f.requester=$1 THEN f.recipient ELSE f.requester END
      WHERE (f.requester=$1 OR f.recipient=$1) AND u.is_active AND u.email_verified_at IS NOT NULL
      ORDER BY (f.accepted_at IS NOT NULL),f.requested_at DESC,u.id
    `,[user.id]);
    return {data};
  }

  @Post('friends/:username')
  @HttpCode(200)
  async invite(@CurrentUser() user:UserProfile,@Param('username') input:string) {
    const username=input.trim().toLowerCase();
    if(!/^[a-z0-9._-]{3,32}$/.test(username)) throw new BadRequestException('Introduce un nombre de usuario válido.');
    const [target]=await this.db.query(
      'SELECT id FROM users WHERE username=$1 AND is_active AND email_verified_at IS NOT NULL AND id<>$2',
      [username,user.id],
    );
    if(!target) throw new NotFoundException('Usuario no encontrado.');
    await this.db.query('INSERT INTO friendships(requester,recipient) VALUES($1,$2) ON CONFLICT DO NOTHING',[user.id,target.id]);
    return {data:{id:target.id}};
  }

  @Patch('friends/:id/accept')
  @HttpCode(204)
  async accept(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) other:string) {
    const rows=await this.db.query(`
      WITH changed AS (
        UPDATE friendships SET accepted_at=COALESCE(accepted_at,now())
        WHERE recipient=$1 AND requester=$2 AND EXISTS (
          SELECT 1 FROM users WHERE id=$2 AND is_active AND email_verified_at IS NOT NULL
        ) RETURNING requester
      ) SELECT requester FROM changed
    `,[user.id,other]);
    if(!rows.length) throw new NotFoundException();
  }

  @Delete('friends/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) other:string) {
    await this.db.query(
      'DELETE FROM friendships WHERE (requester=$1 AND recipient=$2) OR (requester=$2 AND recipient=$1)',
      [user.id,other],
    );
  }

  @Patch('routes/:id')
  @HttpCode(204)
  async share(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string,@Body() dto:RouteSharing) {
    const rows=await this.db.query(`
      WITH changed AS (
        UPDATE driving_routes SET share_with_friends=$3,public_share_id=NULL WHERE user_id=$1 AND id=$2 AND sync_status='synced'
        RETURNING id
      ) SELECT id FROM changed
    `,[user.id,id,dto.enabled]);
    if(!rows.length) throw new NotFoundException();
  }

  @Patch('routes/:id/privacy')
  @HttpCode(204)
  async privacy(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string,@Body() dto:RoutePrivacy) {
    const rows=await this.db.query(`
      WITH changed AS (
        UPDATE driving_routes SET share_with_friends=($3='friends'),hidden_share_fields=$4::text[],
          public_share_id=CASE WHEN $3='public' THEN COALESCE(public_share_id,gen_random_uuid()) ELSE NULL END
        WHERE user_id=$1 AND id=$2 AND sync_status='synced' RETURNING id
      ) SELECT id FROM changed
    `,[user.id,id,dto.audience,dto.hiddenFields]);
    if(!rows.length) throw new NotFoundException();
  }

  @Get('friends/:id/routes')
  @Header('Cache-Control','private, no-store')
  async routes(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) owner:string) {
    const [friend]=await this.db.query(`
      SELECT id,username,display_name AS "displayName"
      FROM users WHERE id=$2 AND is_active AND email_verified_at IS NOT NULL AND ${accepted}
    `,[user.id,owner]);
    if(!friend) throw new NotFoundException();
    const routes: Parameters<typeof projectRoute>[0][]=await this.db.query(`
      SELECT ${routeSummary} FROM driving_routes r
      WHERE r.user_id=$2 AND r.sync_status='synced' AND r.share_with_friends AND ${accepted}
      ORDER BY r.started_at DESC,r.id DESC LIMIT 50
    `,[user.id,owner]);
    return {data:{friend,routes:routes.map(row=>projectRoute(row))}};
  }

  @Get('friends/:owner/routes/:id')
  @Header('Cache-Control','private, no-store')
  async sharedRoute(@CurrentUser() user:UserProfile,@Param('owner',ParseUUIDPipe) owner:string,@Param('id',ParseUUIDPipe) id:string) {
    const [route]=await this.db.query(`
      SELECT ${routeSummary},u.username,u.display_name AS "displayName",
        CASE WHEN NOT ('map'=ANY(r.hidden_share_fields)) THEN ST_AsGeoJSON(ST_SimplifyPreserveTopology(g.geometry,0.000035),6)::jsonb END AS geometry
      FROM driving_routes r JOIN users u ON u.id=r.user_id
      LEFT JOIN route_geometries g ON g.route_id=r.id AND g.kind='validated'
      WHERE r.user_id=$2 AND r.id=$3 AND r.sync_status='synced' AND r.share_with_friends AND ${accepted}
        AND u.is_active AND u.email_verified_at IS NOT NULL
    `,[user.id,owner,id]);
    if(!route) throw new NotFoundException();
    return {data:projectRoute(route)};
  }
}
