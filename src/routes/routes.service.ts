import { exportGpx } from './gpx.js';
import type { Sample, Coordinate, Pause } from '../geospatial/process-gps.js';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import type { BatchPointsDto, CompleteRouteDto, CreateRouteDto, UpdateRouteDto } from './route.dto.js';

const routeColumns = `id, vehicle_id AS "vehicleId", vehicle_name AS "vehicleName",
  title, description, started_at AS "startedAt", finished_at AS "finishedAt",
  sync_status AS "syncStatus", processing_status AS "processingStatus",
  expected_points AS "pointCount", share_with_friends AS "shareWithFriends", public_share_id AS "publicShareId", hidden_share_fields AS "hiddenShareFields", share_trim_meters AS "shareTrimMeters", statistics`;

type DatabaseRoute = {
  id:string; user_id:string; vehicle_id:string|null; started_at:Date; finished_at:Date|null;
  expected_points:number|null; pauses:unknown; sync_status:string; processing_status:string; title:string;
};

export function utc(value:string) {
  if(!/T.*(?:Z|[+-]\d\d:\d\d)$/i.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new BadRequestException('Las fechas deben incluir zona horaria.');
  }
  return new Date(value).toISOString();
}

@Injectable()
export class RoutesService {
  constructor(@InjectDataSource() private readonly database: DataSource) {}

  private async owned(manager: EntityManager, owner:string, id:string, lock=false):Promise<DatabaseRoute> {
    const [route] = await manager.query(
      `SELECT * FROM driving_routes WHERE id=$1 AND user_id=$2 AND sync_status<>'deleted' ${lock?'FOR UPDATE':''}`,
      [id,owner],
    ) as DatabaseRoute[];
    if(!route) throw new NotFoundException();
    return route;
  }

  async create(owner:string, dto:CreateRouteDto) {
    const start=utc(dto.startedAt);
    const title=dto.title.trim();
    if(!title || Date.parse(start)>Date.now()+60_000) throw new BadRequestException();
    await this.database.transaction(async manager => {
      const [existing] = await manager.query('SELECT user_id,sync_status,started_at FROM driving_routes WHERE id=$1',[dto.id]);
      if(existing) {
        this.checkExisting(existing,owner,start);
        return;
      }
      let name:string|null=null;
      if(dto.vehicleId) {
        const [vehicle]=await manager.query('SELECT brand,model FROM vehicles WHERE id=$1 AND user_id=$2 FOR KEY SHARE',[dto.vehicleId,owner]);
        if(!vehicle) throw new NotFoundException('Vehículo no disponible.');
        name=`${vehicle.brand} ${vehicle.model}`;
      }
      await manager.query(`INSERT INTO driving_routes(id,user_id,vehicle_id,vehicle_name,title,started_at)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING`,[dto.id,owner,dto.vehicleId??null,name,title,start]);
      const [saved]=await manager.query('SELECT user_id,sync_status,started_at FROM driving_routes WHERE id=$1',[dto.id]);
      this.checkExisting(saved,owner,start);
    });
    return this.get(owner,dto.id);
  }

  private checkExisting(route:Pick<DatabaseRoute,'user_id'|'sync_status'|'started_at'>, owner:string, start:string) {
    if(route.user_id!==owner) throw new NotFoundException();
    if(route.sync_status==='deleted' || route.started_at.toISOString()!==start) {
      throw new ConflictException('El identificador de ruta ya está reservado.');
    }
  }

  async list(owner:string, query:{limit:number; before?:string; cursor?:string; from?:string; to?:string; vehicleId?:string}) {
    return this.database.query(`
      SELECT ${routeColumns} FROM driving_routes
      WHERE user_id=$1 AND sync_status='synced'
        AND ($2::timestamptz IS NULL OR (started_at,id)<($2::timestamptz,COALESCE($3::uuid,'00000000-0000-0000-0000-000000000000')))
        AND ($4::timestamptz IS NULL OR started_at >= $4)
        AND ($5::timestamptz IS NULL OR started_at < $5)
        AND ($6::uuid IS NULL OR vehicle_id=$6)
      ORDER BY started_at DESC,id DESC LIMIT $7
    `,[owner,query.before??null,query.cursor??null,query.from??null,query.to??null,query.vehicleId??null,query.limit]);
  }

  async get(owner:string,id:string) {
    await this.owned(this.database.manager,owner,id);
    const [route]=await this.database.query(`SELECT ${routeColumns} FROM driving_routes WHERE id=$1 AND user_id=$2 AND sync_status<>'deleted'`,[id,owner]);
    if(!route) throw new NotFoundException();
    const [discovery]=await this.database.query(`
      WITH current AS (
        SELECT segment_id,range_agg(int8range(start_offset,end_offset,'[)')) AS covered
        FROM route_road_segments WHERE route_id=$1 GROUP BY segment_id
      )
      SELECT sum(parts.meters)::float8 AS meters
      FROM current JOIN road_segments segment ON segment.id=current.segment_id
      JOIN driving_routes target ON target.id=$1 AND target.user_id=$2
      LEFT JOIN LATERAL (
        SELECT range_agg(int8range(mark.start_offset,mark.end_offset,'[)')) AS covered
        FROM route_road_segments mark JOIN driving_routes prior ON prior.id=mark.route_id
        WHERE mark.segment_id=current.segment_id AND prior.user_id=target.user_id
         AND prior.sync_status='synced' AND (prior.started_at,prior.id)<(target.started_at,target.id)
      ) older ON true
      JOIN LATERAL (
        SELECT COALESCE(sum(ST_Length(ST_LineSubstring(segment.geometry,lower(part)/1e9,upper(part)/1e9)::geography)),0) AS meters
        FROM unnest(current.covered-COALESCE(older.covered,'{}'::int8multirange)) part
      ) parts ON true
    `,[id,owner]);
    return {...route,statistics:{...route.statistics,newExploredDistanceMeters:discovery.meters}};
  }

  async series(owner:string,id:string) {
    await this.owned(this.database.manager,owner,id);
    return this.database.query(`
      WITH reliable AS (
        SELECT sequence,recorded_at,original,filtered_altitude,
          count(*) FILTER(WHERE quality='gap_start') OVER(ORDER BY sequence) AS segment,
          row_number() OVER(ORDER BY sequence) AS number,count(*) OVER() AS total
        FROM route_gps_points
        WHERE route_id=$1 AND quality IN ('accepted','gap_start')
      )
      SELECT recorded_at AS time,segment::int,
        filtered_altitude AS altitude,
        CASE WHEN (original->>'speedAccuracy')::float8 BETWEEN 0 AND 3 AND (original->>'speed')::float8 BETWEEN 0 AND 75
          THEN (original->>'speed')::float8 END AS speed
      FROM reliable WHERE (number-1)%GREATEST(1,ceil(total/400.0)::int)=0 OR number=total
      ORDER BY sequence
    `,[id]);
  }

  async patch(owner:string,id:string,dto:UpdateRouteDto) {
    const title=dto.title?.trim();
    if(title==='') throw new BadRequestException('Indica un título.');
    await this.database.transaction(async manager => {
      await this.owned(manager,owner,id,true);
      await manager.query(`UPDATE driving_routes SET title=COALESCE($3,title),
        description=CASE WHEN $4::boolean THEN $5 ELSE description END,updated_at=now()
        WHERE id=$1 AND user_id=$2`,[id,owner,title??null,dto.description!==undefined,dto.description??null]);
    });
    return this.get(owner,id);
  }

  async remove(owner:string,id:string) {
    await this.database.transaction(async manager => {
      await this.owned(manager,owner,id,true);
      await manager.query("UPDATE driving_routes SET sync_status='deleted',deleted_at=now(),statistics='{}' WHERE id=$1",[id]);
      for(const table of ['route_gps_points','route_geometries','route_road_segments','route_jobs']) {
        await manager.query(`DELETE FROM ${table} WHERE route_id=$1`,[id]);
      }
    });
  }

  async batch(owner:string,id:string,dto:BatchPointsDto) {
    const points=dto.points.map(point => ({...point,timestamp:utc(point.timestamp)}));
    if(new Set(points.map(point=>point.sequenceNumber)).size!==points.length || new Set(points.map(point=>point.id)).size!==points.length) {
      throw new BadRequestException('El lote contiene identificadores repetidos.');
    }
    await this.database.transaction(async manager => {
      const route=await this.owned(manager,owner,id,true);
      if(points.some(point=>Date.parse(point.timestamp)<route.started_at.getTime()-2000 || Date.parse(point.timestamp)>Date.now()+60_000)) {
        throw new BadRequestException('La fecha de una muestra está fuera del intervalo permitido.');
      }
      const parameter=JSON.stringify(points);
      const [mismatch]=await manager.query(`
        SELECT count(*)::int AS count FROM jsonb_array_elements($2::jsonb) AS items(payload)
        LEFT JOIN route_gps_points saved ON saved.route_id=$1 AND saved.sequence=(payload->>'sequenceNumber')::int
        WHERE (saved.id IS NOT NULL AND saved.original<>payload)
           OR ($3::boolean AND saved.id IS NULL)
           OR EXISTS (SELECT 1 FROM route_gps_points reused WHERE reused.route_id=$1
             AND reused.id=(payload->>'id')::uuid AND reused.sequence<>(payload->>'sequenceNumber')::int)
      `,[id,parameter,route.sync_status==='synced']);
      if(mismatch.count>0) throw new ConflictException('Las muestras no coinciden con las ya confirmadas.');
      if(route.sync_status==='uploading') {
        await manager.query(`
          INSERT INTO route_gps_points(route_id,sequence,id,recorded_at,original,point)
          SELECT $1,(sample->>'sequenceNumber')::int,(sample->>'id')::uuid,(sample->>'timestamp')::timestamptz,
            sample, ST_SetSRID(ST_MakePoint((sample->>'longitude')::float8,(sample->>'latitude')::float8),4326)
          FROM jsonb_array_elements($2::jsonb) AS items(sample)
          ON CONFLICT(route_id,sequence) DO NOTHING`,[id,parameter]);
      }
    });
    return {accepted:points.length};
  }

  async complete(owner:string,id:string,dto:CompleteRouteDto) {
    const finished=utc(dto.finishedAt);
    await this.database.transaction(async manager => {
      const route=await this.owned(manager,owner,id,true);
      const start=route.started_at.getTime();
      const finish=Date.parse(finished);
      if(finish<start || finish> Date.now()+60_000 || finish-start>172800000) throw new BadRequestException('Duración no válida.');
      let boundary=start;
      const pauses=dto.pauses.map(pause=>{
        const startedAt=utc(pause.startedAt);
        const finishedAt=utc(pause.finishedAt);
        if(Date.parse(startedAt)<boundary || Date.parse(finishedAt)<Date.parse(startedAt) || Date.parse(finishedAt)>finish) {
          throw new BadRequestException('Intervalo de pausa no válido.');
        }
        boundary=Date.parse(finishedAt);
        return {startedAt,finishedAt};
      });
      if(route.sync_status==='synced') {
        const [same]=await manager.query('SELECT expected_points=$2 AND finished_at=$3 AND pauses=$4::jsonb AS ok FROM driving_routes WHERE id=$1',
          [id,dto.pointCount,finished,JSON.stringify(pauses)]);
        if(!same.ok) throw new ConflictException('La ruta ya se confirmó con otros datos.');
        return;
      }
      const [received]=await manager.query(`
        SELECT count(*)::int AS count,min(sequence) AS first,max(sequence) AS last,max(recorded_at) AS latest
        FROM route_gps_points WHERE route_id=$1`,[id]);
      if(received.count!==dto.pointCount || (dto.pointCount>0 &&
          (received.first!==0 || received.last!==dto.pointCount-1 || received.latest.getTime()>finish+2000))) {
        throw new ConflictException('La secuencia de muestras está incompleta o no coincide.');
      }
      await manager.query(`
        UPDATE driving_routes SET finished_at=$2,expected_points=$3,pauses=$4::jsonb,sync_status='synced',updated_at=now()
        WHERE id=$1`,[id,finished,dto.pointCount,JSON.stringify(pauses)]);
      await manager.query('INSERT INTO route_jobs(route_id) VALUES($1) ON CONFLICT DO NOTHING',[id]);
    });
    return this.status(owner,id);
  }

  async status(owner:string,id:string) {
    const route=await this.owned(this.database.manager,owner,id);
    const [points]=await this.database.query('SELECT count(*)::int AS count FROM route_gps_points WHERE route_id=$1',[id]);
    return {syncStatus:route.sync_status,processingStatus:route.processing_status,received:points.count,expected:route.expected_points};
  }

  async geometry(owner:string,id:string,kind:string,preview:boolean) {
    await this.owned(this.database.manager,owner,id);
    if(!['raw','validated','matched','estimated','best','gps'].includes(kind)) throw new BadRequestException('Tipo de geometría no válido.');
    const [geometry]=await this.database.query(`
      SELECT kind, confidence, network_version AS "networkVersion", algorithm_version AS "algorithmVersion",
        ST_AsGeoJSON(CASE WHEN $3::boolean THEN ST_SimplifyPreserveTopology(geometry,0.00015) ELSE geometry END,6)::jsonb AS geometry
      FROM route_geometries g
      WHERE route_id=$1 AND (kind=$2 OR ($2='gps' AND kind IN ('validated','raw')) OR ($2='best' AND (
        kind IN ('validated','raw') OR (kind='matched' AND EXISTS(
          SELECT 1 FROM driving_routes WHERE id=g.route_id AND statistics->>'matchingStatus'='matched'
        ))
      )))
      ORDER BY CASE kind WHEN 'matched' THEN 0 WHEN 'validated' THEN 1 ELSE 2 END LIMIT 1
    `,[id,kind,preview]);
    return geometry ?? null;
  }
  async gpx(owner:string,id:string,kind:string) {
    const route=await this.owned(this.database.manager,owner,id);
    if(kind==='matched') {
      const match=await this.geometry(owner,id,'matched',false);
      if(!match) throw new NotFoundException('No hay geometría corregida.');
      return exportGpx(route.title,match.geometry.coordinates as Coordinate[][]);
    }
    if(kind!=='raw') throw new BadRequestException('Tipo de exportación no válido.');
    const rows=await this.database.query('SELECT original FROM route_gps_points WHERE route_id=$1 ORDER BY sequence',[id]) as {original:Sample}[];
    const parts:Sample[][]=[];
    let previous:Sample|undefined;
    let pauseIndex=0;
    const pauses=route.pauses as Pause[];
    for(const {original:sample} of rows) {
      const time=Date.parse(sample.timestamp);
      const old=previous?Date.parse(previous.timestamp):time;
      let paused=false;
      while(pauses[pauseIndex] && Date.parse(pauses[pauseIndex].finishedAt)<=time) {
        if(Date.parse(pauses[pauseIndex].finishedAt)>old) paused=true;
        pauseIndex++;
      }
      if(!previous || paused || time<=old || time-old>12000) parts.push([]);
      parts.at(-1)?.push(sample);
      previous=sample;
    }
    return exportGpx(route.title,parts);
  }
}
