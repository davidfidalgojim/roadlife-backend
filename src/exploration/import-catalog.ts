import 'reflect-metadata';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import database from '../database/data-source.js';

type Edge = {externalId:string;coordinates:number[][];edges:{id:string;direction:1|-1}[]};

const [version,path]=process.argv.slice(2);
if(!version || !/^[a-zA-Z0-9._-]{1,100}$/.test(version) || !path) {
  throw new Error('Uso: catalog:import <version> <catalog.ndjson>');
}
await database.initialize();
try {
  let imported=0;
  // A file is atomic. Split large graph exports into bounded regional files.
  await database.transaction(async manager=>{
    const lines=createInterface({input:createReadStream(path),crlfDelay:Infinity});
    for await(const line of lines) {
      if(!line.trim()) continue;
      if(line.length>1000000) throw new Error('catalog_line_too_large');
      const item=JSON.parse(line) as Edge;
      if(!/^[a-zA-Z0-9._:-]{1,180}$/.test(item.externalId) || !Array.isArray(item.coordinates) ||
        item.coordinates.length<2 || !item.coordinates.every(point=>Array.isArray(point) && point.length===2 &&
          point.every(Number.isFinite) && Math.abs(point[0])<=180 && Math.abs(point[1])<=90) ||
        !Array.isArray(item.edges) || item.edges.length<1 || item.edges.length>2 ||
        !item.edges.every(edge=>typeof edge.id==='string' && /^\d{1,20}$/.test(edge.id) && [-1,1].includes(edge.direction))) {
        throw new Error('invalid_catalog_line');
      }
      const geometry=JSON.stringify({type:'LineString',coordinates:item.coordinates});
      await manager.query(`
        INSERT INTO road_segments(network_version,external_id,geometry,length_meters)
        SELECT $1,$2,geom,ST_Length(geom::geography)
        FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON($3),4326) AS geom) input
        ON CONFLICT(network_version,external_id) DO NOTHING
      `,[version,item.externalId,geometry]);
      const [segment]=await manager.query(`
        SELECT id,ST_OrderingEquals(geometry,ST_SetSRID(ST_GeomFromGeoJSON($3),4326)) AS same
        FROM road_segments WHERE network_version=$1 AND external_id=$2
      `,[version,item.externalId,geometry]);
      if(!segment.same) throw new Error('catalog_version_geometry_conflict');
      for(const edge of item.edges) {
        await manager.query(`
          INSERT INTO road_graph_edges(network_version,directed_id,segment_id,direction)
          VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING
        `,[version,edge.id,segment.id,edge.direction]);
        const [saved]=await manager.query('SELECT segment_id,direction FROM road_graph_edges WHERE network_version=$1 AND directed_id=$2',[version,edge.id]);
        if(saved.segment_id!==segment.id || saved.direction!==edge.direction) throw new Error('catalog_version_edge_conflict');
      }
      imported++;
    }
  });
  console.log(`Road segments imported: ${imported}`);
} finally {
  await database.destroy();
}
