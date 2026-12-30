import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { DataSource, type EntityManager } from 'typeorm';
import { configuredMatcher, type EstimatedGap, type MapMatcher, type MatchedTrace } from '../geospatial/matcher.js';
import { coordinate, processGps, type Coordinate, type Pause, type Sample } from '../geospatial/process-gps.js';

const algorithm='gps-v3';

type Claim={route_id:string;attempts:number;lease_token:string};
type Route={started_at:Date;finished_at:Date;pauses:Pause[]};

async function storeGeometry(manager:EntityManager,id:string,kind:string,coordinates:Coordinate[][],match?:MatchedTrace) {
  await manager.query('DELETE FROM route_geometries WHERE route_id=$1 AND kind=$2',[id,kind]);
  if(!coordinates.length) return;
  await manager.query(`
    INSERT INTO route_geometries(route_id,kind,geometry,confidence,network_version,algorithm_version)
    VALUES($1,$2,ST_SetSRID(ST_GeomFromGeoJSON($3),4326),$4,$5,$6)
  `,[id,kind,JSON.stringify({type:'MultiLineString',coordinates}),match?.confidence??null,match?.networkVersion??null,algorithm]);
}

export class RouteWorker {
  constructor(private readonly db:DataSource,private readonly matcher:MapMatcher|null=configuredMatcher()) {}

  async runOne():Promise<boolean> {
    const [job]=await this.db.query(`
      WITH due AS (
        SELECT route_id FROM route_jobs WHERE available_at<=now() AND (lease_until IS NULL OR lease_until<now())
        ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT 1
      ), claimed AS (
        UPDATE route_jobs j SET lease_until=now()+interval '20 minutes',lease_token=$1,attempts=j.attempts+1
        FROM due WHERE j.route_id=due.route_id RETURNING j.route_id,j.lease_token,j.attempts
      ) SELECT * FROM claimed
    `,[randomUUID()]) as Claim[];
    if(!job) return false;
    const id=job.route_id;
    try {
      await this.db.query("UPDATE driving_routes SET processing_status='processing' WHERE id=$1 AND sync_status='synced'",[id]);
      const [route]=await this.db.query("SELECT started_at,finished_at,pauses FROM driving_routes WHERE id=$1 AND sync_status='synced'",[id]) as Route[];
      if(!route) {
        await this.db.query('DELETE FROM route_jobs WHERE route_id=$1 AND lease_token=$2',[id,job.lease_token]);
        return true;
      }
      const rows=await this.db.query('SELECT original FROM route_gps_points WHERE route_id=$1 ORDER BY sequence',[id]) as {original:Sample}[];
      const results=processGps(rows.map(row=>row.original),route.pauses,route.started_at,route.finished_at);
      const current=await this.commit(job,async manager=>{
        if(results.quality.length) {
          await manager.query(`
            UPDATE route_gps_points p SET quality=q.reason
            FROM jsonb_to_recordset($2::jsonb) q(seq integer,reason text)
            WHERE p.route_id=$1 AND p.sequence=q.seq
          `,[id,JSON.stringify(results.quality)]);
        }
        await manager.query(
          'UPDATE route_gps_points SET filtered_altitude=NULL WHERE route_id=$1 AND filtered_altitude IS NOT NULL',
          [id],
        );
        if(results.elevations.length) await manager.query(`
          UPDATE route_gps_points p SET filtered_altitude=h.meters
          FROM jsonb_to_recordset($2::jsonb) h(sequence integer,meters double precision)
          WHERE p.route_id=$1 AND p.sequence=h.sequence
        `,[id,JSON.stringify(results.elevations)]);
        await storeGeometry(manager,id,'raw',results.raw);
        await storeGeometry(manager,id,'validated',results.validated.map(chunk=>chunk.map(coordinate)));
        await manager.query('UPDATE driving_routes SET statistics=$2::jsonb WHERE id=$1',[id,JSON.stringify(results.stats)]);
      });
      if(!current) return true;
      const matches:MatchedTrace[]=[];
      let parts=0;
      if(this.matcher) {
        for(const chunk of results.validated) {
          for(let offset=0;offset<chunk.length-1;offset+=399) {
            parts++;
            const match=await this.matcher.match(chunk.slice(offset,offset+400));
            if(match) matches.push(match);
          }
        }
      }
      const estimates:EstimatedGap[]=[];
      if(this.matcher?.estimateGap) {
        for(const gap of results.gaps.slice(0,12)) {
          const estimate=await this.matcher.estimateGap(gap).catch(()=>null);
          if(estimate) estimates.push(estimate);
        }
      }
      await this.commit(job,async manager=>{
        await manager.query('DELETE FROM route_road_segments WHERE route_id=$1',[id]);
        await storeGeometry(manager,id,'estimated',estimates.map(estimate=>estimate.line));
        const first=matches[0];
        await storeGeometry(manager,id,'matched',matches.map(match=>match.line),first && {
          ...first,confidence:Math.min(...matches.map(match=>match.confidence)),
        });
        if(first) {
          const edges=matches.flatMap(match=>match.edges.map(edge=>({...edge,confidence:match.confidence})));
          await manager.query(`
            INSERT INTO route_road_segments(route_id,segment_id,sequence,direction,start_offset,end_offset,confidence)
            SELECT $1,directed.segment_id,edges.ordinality::int,directed.direction,
              round((CASE WHEN directed.direction=1 THEN (edge->>'start')::float8 ELSE 1-(edge->>'end')::float8 END)*1000000000)::bigint,
              round((CASE WHEN directed.direction=1 THEN (edge->>'end')::float8 ELSE 1-(edge->>'start')::float8 END)*1000000000)::bigint,
              (edge->>'confidence')::float8
            FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS edges(edge,ordinality)
            JOIN road_graph_edges directed ON directed.network_version=$3 AND directed.directed_id=edge->>'edgeId'
            WHERE round((edge->>'end')::float8*1000000000)>round((edge->>'start')::float8*1000000000)
          `,[id,JSON.stringify(edges),first.networkVersion]);
        }
        const matchingStatus=!this.matcher?'unconfigured':matches.length===0?'unmatched':matches.length===parts?'matched':'partial';
        await manager.query(`
          UPDATE driving_routes SET processing_status='processed',
            statistics=statistics || jsonb_build_object('matchingStatus',$2::text,'matchedParts',$3::int,'matchingParts',$4::int,
              'estimatedDistanceMeters',$5::float8,'estimatedGapSeconds',$6::float8,'estimatedGapCount',$7::int)
          WHERE id=$1
        `,[id,matchingStatus,matches.length,parts,
          estimates.reduce((total,estimate)=>total+estimate.distanceMeters,0),
          estimates.reduce((total,estimate)=>total+estimate.seconds,0),estimates.length]);
        await manager.query('DELETE FROM route_jobs WHERE route_id=$1',[id]);
      });
    } catch {
      await this.commit(job,async manager=>{
        if(job.attempts>=5) {
          await manager.query("UPDATE driving_routes SET processing_status='failed',statistics=statistics || '{\"matchingStatus\":\"failed\"}'::jsonb WHERE id=$1",[id]);
          await manager.query('DELETE FROM route_jobs WHERE route_id=$1',[id]);
        } else {
          await manager.query("UPDATE driving_routes SET processing_status='pending' WHERE id=$1",[id]);
          await manager.query(`
            UPDATE route_jobs SET lease_until=NULL,lease_token=NULL,available_at=now()+$2::int*interval '1 second'
            WHERE route_id=$1
          `,[id,Math.min(900,2**job.attempts*10)]);
        }
      });
    }
    return true;
  }

  private async commit(job:Claim,operation:(manager:EntityManager)=>Promise<void>):Promise<boolean> {
    return this.db.transaction(async manager=>{
      const [route]=await manager.query("SELECT id FROM driving_routes WHERE id=$1 AND sync_status='synced' FOR UPDATE",[job.route_id]);
      if(!route) return false;
      const [lease]=await manager.query('SELECT route_id FROM route_jobs WHERE route_id=$1 AND lease_token=$2 FOR UPDATE',[job.route_id,job.lease_token]);
      if(!lease) return false;
      await operation(manager);
      return true;
    });
  }
}

export async function runWorker(db:DataSource) {
  const worker=new RouteWorker(db);
  let stop=false;
  process.once('SIGINT',()=>{stop=true;});
  process.once('SIGTERM',()=>{stop=true;});
  while(!stop) {
    try {
      if(!await worker.runOne()) await sleep(2000);
    } catch {
      console.error('RoadLife route worker could not claim a job.');
      await sleep(5000);
    }
  }
}
