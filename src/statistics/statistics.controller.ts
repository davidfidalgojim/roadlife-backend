import { AccountThrottleGuard } from '../auth/guards/account-throttle.guard.js';
import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ExplorationService } from '../exploration/exploration.service.js';
import type { UserProfile } from '../users/dto/user-profile.dto.js';

const aggregates=`
  count(*)::int AS "routeCount",
  COALESCE(sum((statistics->>'distanceMeters')::float8),0)::float8 AS "distanceMeters",
  COALESCE(sum((statistics->>'movingTimeSeconds')::float8),0)::float8 AS "movingTimeSeconds",
  COALESCE(sum((statistics->>'elapsedTimeSeconds')::float8 - (statistics->>'pausedTimeSeconds')::float8),0)::float8 AS "drivingTimeSeconds",
  COALESCE(sum((statistics->>'elapsedTimeSeconds')::float8),0)::float8 AS "elapsedTimeSeconds",
  sum((statistics->>'elevationGainMeters')::float8)::float8 AS "elevationGainMeters",
  COALESCE(max((statistics->>'distanceMeters')::float8),0)::float8 AS "longestRouteMeters",
  COALESCE(avg((statistics->>'elapsedTimeSeconds')::float8),0)::float8 AS "averageDurationSeconds",
  min(started_at) AS "firstRouteAt",max(started_at) AS "lastRouteAt"
`;

@Controller()
@UseGuards(JwtAuthGuard, AccountThrottleGuard)
export class StatisticsController {
  constructor(@InjectDataSource() private readonly db:DataSource,private readonly exploration:ExplorationService) {}

  private async summary(owner:string,vehicle?:string) {
    const [counts]=await this.db.query(`
      SELECT ${aggregates},
        COALESCE(sum((statistics->>'distanceMeters')::float8) FILTER(WHERE started_at>=date_trunc('day',now(),'UTC')),0)::float8 AS "todayMeters",
        COALESCE(sum((statistics->>'distanceMeters')::float8) FILTER(WHERE started_at>=date_trunc('week',now(),'UTC')),0)::float8 AS "weekMeters",
        COALESCE(sum((statistics->>'distanceMeters')::float8) FILTER(WHERE started_at>=date_trunc('month',now(),'UTC')),0)::float8 AS "monthMeters",
        COALESCE(sum((statistics->>'distanceMeters')::float8) FILTER(WHERE started_at>=date_trunc('year',now(),'UTC')),0)::float8 AS "yearMeters",
        count(*) FILTER(WHERE started_at>=date_trunc('month',now(),'UTC'))::int AS "monthRoutes",
        COALESCE(sum((statistics->>'elapsedTimeSeconds')::float8) FILTER(WHERE started_at>=date_trunc('month',now(),'UTC')),0)::float8 AS "monthSeconds"
      FROM driving_routes WHERE user_id=$1 AND sync_status='synced' AND ($2::uuid IS NULL OR vehicle_id=$2)
    `,[owner,vehicle??null]);
    return {data:{...counts,exploration:await this.exploration.stats(owner,vehicle)}};
  }

  private async periods(owner:string,unit:'month'|'year',vehicle?:string) {
    return this.db.query(`
      SELECT date_trunc($2, started_at AT TIME ZONE 'UTC') AS period,${aggregates}
      FROM driving_routes
      WHERE user_id=$1 AND sync_status='synced' AND ($3::uuid IS NULL OR vehicle_id=$3)
      GROUP BY 1 ORDER BY 1 DESC LIMIT 60
    `,[owner,unit,vehicle??null]);
  }

  @Get('stats/me')
  personal(@CurrentUser() user:UserProfile) { return this.summary(user.id); }

  @Get('stats/me/monthly')
  async monthly(@CurrentUser() user:UserProfile) { return {data:await this.periods(user.id,'month')}; }

  @Get('stats/me/yearly')
  async yearly(@CurrentUser() user:UserProfile) { return {data:await this.periods(user.id,'year')}; }

  @Get('stats/me/exploration')
  async explored(@CurrentUser() user:UserProfile) { return {data:await this.exploration.stats(user.id)}; }

  @Get('vehicles/:id/stats')
  async vehicle(@CurrentUser() user:UserProfile,@Param('id',ParseUUIDPipe) id:string) {
    await this.exploration.ensureVehicle(user.id,id);
    const summary=await this.summary(user.id,id);
    return {data:{...summary.data,monthly:await this.periods(user.id,'month',id)}};
  }
}
