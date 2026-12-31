import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export function bbox(value:string,zoom:number) {
  const values=value.split(',').map(Number);
  const [west,south,east,north]=values;
  if(values.length!==4 || !values.every(Number.isFinite) || west< -180 || east>180 ||
    south< -85.0512 || north>85.0512 || east<=west || north<=south ||
    east-west>40 || north-south>25 || !Number.isInteger(zoom) || zoom<5 || zoom>22) {
    throw new BadRequestException('Acerca el mapa para consultar la zona visible.');
  }
  return values;
}

const ownerCoverage = `
  SELECT visited.segment_id,range_agg(int8range(visited.start_offset,visited.end_offset,'[)')) AS covered,
    count(DISTINCT r.id)::int AS visits
  FROM driving_routes r JOIN route_road_segments visited ON visited.route_id=r.id
  WHERE r.user_id=$1 AND r.sync_status='synced'
    AND ($2::uuid IS NULL OR r.vehicle_id=$2)
    AND ($3::timestamptz IS NULL OR r.started_at >= $3)
  GROUP BY visited.segment_id
`;

@Injectable()
export class ExplorationService {
  constructor(@InjectDataSource() private readonly database:DataSource) {}

  async ensureVehicle(owner:string,vehicleId?:string) {
    if(!vehicleId) return;
    const [item]=await this.database.query('SELECT id FROM vehicles WHERE user_id=$1 AND id=$2',[owner,vehicleId]);
    if(!item) throw new NotFoundException();
  }

  async stats(owner:string,vehicleId?:string,from?:string) {
    await this.ensureVehicle(owner,vehicleId);
    const [result]=await this.database.query(`
      WITH covered AS (${ownerCoverage})
      SELECT count(*)::int AS "segmentCount",COALESCE(sum(length.meters),0)::float8 AS "distanceMeters"
      FROM covered JOIN road_segments segment ON segment.id=covered.segment_id
      JOIN LATERAL (
        SELECT sum(ST_Length(ST_LineSubstring(segment.geometry,lower(part)/1e9,upper(part)/1e9)::geography)) AS meters
        FROM unnest(covered.covered) part
      ) length ON true
    `,[owner,vehicleId??null,from??null]);
    const [recorded]=await this.database.query(`
      SELECT count(*)::int AS "recordedRouteCount",
        COALESCE(sum((statistics->>'distanceMeters')::float8),0)::float8 AS "recordedDistanceMeters",
        count(*) FILTER(WHERE NOT EXISTS(
          SELECT 1 FROM route_road_segments WHERE route_id=r.id
        ))::int AS "unconfirmedRouteCount"
      FROM driving_routes r
      WHERE user_id=$1 AND sync_status='synced' AND statistics ? 'distanceMeters'
        AND ($2::uuid IS NULL OR vehicle_id=$2) AND ($3::timestamptz IS NULL OR r.started_at >= $3)
    `,[owner,vehicleId??null,from??null]);
    const [latest]=await this.database.query(`
      SELECT ST_AsGeoJSON(ST_EndPoint(ST_GeometryN(g.geometry,ST_NumGeometries(g.geometry))),6)::jsonb->'coordinates' AS center
      FROM driving_routes r JOIN route_geometries g ON g.route_id=r.id AND g.kind='validated'
      WHERE r.user_id=$1 AND r.sync_status='synced' AND ($2::uuid IS NULL OR r.vehicle_id=$2)
        AND ($3::timestamptz IS NULL OR r.started_at >= $3)
      ORDER BY r.started_at DESC,r.id DESC LIMIT 1
    `,[owner,vehicleId??null,from??null]);
    return {...result,...recorded,lastRecordedCenter:latest?.center??null};
  }

  private visibleSql(periodFilter = '') {
    return `
      SELECT segment.id, segment.geometry, range_agg(int8range(visited.start_offset,visited.end_offset,'[)')) AS covered,
        count(DISTINCT r.id)::int AS visits
      FROM road_segments segment
      JOIN route_road_segments visited ON visited.segment_id=segment.id
      JOIN driving_routes r ON r.id=visited.route_id
      WHERE segment.geometry && ST_MakeEnvelope($3,$4,$5,$6,4326)
        AND r.user_id=$1 AND r.sync_status='synced' AND ($2::uuid IS NULL OR r.vehicle_id=$2)
        ${periodFilter}
      GROUP BY segment.id ORDER BY segment.id LIMIT 2000
    `;
  }

  async segments(owner:string,area:number[],zoom:number,vehicleId?:string,includeGps=false,from?:string) {
    await this.ensureVehicle(owner,vehicleId);
    const rows=await this.database.query(`
      WITH visible AS (${this.visibleSql('AND ($8::timestamptz IS NULL OR r.started_at >= $8)')}), parts AS (
        SELECT visible.id,visible.visits,
          ST_SimplifyPreserveTopology(ST_ClipByBox2D(
            ST_LineSubstring(geometry,lower(part)/1e9,upper(part)/1e9),
            Box2D(ST_MakeEnvelope($3,$4,$5,$6,4326))), $7) AS geom
        FROM visible CROSS JOIN LATERAL unnest(visible.covered) part LIMIT 3000
      )
      SELECT id::text,visits, ST_AsGeoJSON(geom,6)::jsonb AS geometry
      FROM parts WHERE NOT ST_IsEmpty(geom) AND ST_Dimension(geom)=1
    `,[owner,vehicleId??null,...area,Math.min(.01,360/(256*(2**zoom))),from??null]);
    const features=rows.map((row:{id:string;visits:number;geometry:unknown})=>({
      type:'Feature',properties:{segmentId:row.id,visits:row.visits,source:'confirmed'},geometry:row.geometry,
    }));
    if(includeGps) {
      const traces=await this.database.query(`
        WITH candidates AS (
          SELECT g.geometry,ST_MakeEnvelope($3,$4,$5,$6,4326) AS bounds
          FROM route_geometries g JOIN driving_routes r ON r.id=g.route_id
          WHERE g.kind='validated' AND r.user_id=$1 AND r.sync_status='synced'
            AND ($2::uuid IS NULL OR r.vehicle_id=$2)
            AND ($8::timestamptz IS NULL OR r.started_at >= $8)
            AND g.geometry && ST_MakeEnvelope($3,$4,$5,$6,4326)
          ORDER BY r.started_at DESC,r.id DESC LIMIT 50
        ), clipped AS (
          SELECT ST_SimplifyPreserveTopology(ST_ClipByBox2D(geometry,Box2D(bounds)),$7) AS geom
          FROM candidates
        )
        SELECT ST_AsGeoJSON(geom,6)::jsonb AS geometry
        FROM clipped WHERE NOT ST_IsEmpty(geom) AND ST_Dimension(geom)=1
      `,[owner,vehicleId??null,...area,Math.min(.01,360/(256*(2**zoom))),from??null]) as {geometry:unknown}[];
      features.unshift(...traces.map(row=>({type:'Feature',properties:{segmentId:'',visits:0,source:'gps'},geometry:row.geometry})));
    }
    return {type:'FeatureCollection',features};
  }

  async tile(owner:string,z:number,x:number,y:number,vehicleId?:string):Promise<Buffer> {
    await this.ensureVehicle(owner,vehicleId);
    if(![z,x,y].every(Number.isInteger) || z<5 || z>20 || x<0 || y<0 || x>=2**z || y>=2**z) {
      throw new BadRequestException('Tesela no válida.');
    }
    const [bounds]=await this.database.query(`
      SELECT ST_XMin(box) west,ST_YMin(box) south,ST_XMax(box) east,ST_YMax(box) north
      FROM (SELECT ST_Transform(ST_TileEnvelope($1,$2,$3,margin=>0.015625),4326) AS box) target
    `,[z,x,y]);
    const [result]=await this.database.query(`
      WITH visible AS (${this.visibleSql()}), features AS (
        SELECT visible.id,visible.visits,
          ST_AsMVTGeom(ST_Transform(ST_LineSubstring(geometry,lower(part)/1e9,upper(part)/1e9),3857),
            ST_TileEnvelope($7,$8,$9),4096,64,true) AS geom
        FROM visible CROSS JOIN LATERAL unnest(visible.covered) part LIMIT 3000
      )
      SELECT ST_AsMVT(features,'explored',4096,'geom') AS tile FROM features
    `,[owner,vehicleId??null,bounds.west,bounds.south,bounds.east,bounds.north,z,x,y]);
    return result.tile as Buffer;
  }
}
