import { coordinate, haversine, type Coordinate, type GpsGap, type Sample } from './process-gps.js';

export type EdgeCoverage = {edgeId:string;start:number;end:number};
export type MatchedTrace = {line:Coordinate[]; confidence:number; edges:EdgeCoverage[]; networkVersion:string};
export type EstimatedGap = {line:Coordinate[]; distanceMeters:number; seconds:number};
export interface MapMatcher {
  match(samples:Sample[]):Promise<MatchedTrace|null>;
  estimateGap?(gap:GpsGap):Promise<EstimatedGap|null>;
}

export function decodePolyline(encoded:string):Coordinate[] {
  const points:Coordinate[]=[];
  let index=0, latitude=0, longitude=0;
  function read() {
    let factor=1;
    let value=0;
    for(let i=0;i<7;i++) {
      if(index>=encoded.length) throw new Error('incomplete_polyline');
      const code=encoded.charCodeAt(index++)-63;
      if(code<0 || code>63) throw new Error('invalid_polyline');
      value+=(code%32)*factor;
      if(code<32) return value%2===1 ? -(value+1)/2 : value/2;
      factor*=32;
    }
    throw new Error('invalid_polyline');
  }
  while(index<encoded.length) {
    latitude+=read(); longitude+=read();
    if(Math.abs(latitude)>90000000 || Math.abs(longitude)>180000000) throw new Error('invalid_coordinates');
    points.push([longitude/1000000,latitude/1000000]);
  }
  return points;
}

type MatchPoint={type?:string;distance_from_trace_point?:number;begin_route_discontinuity?:boolean;end_route_discontinuity?:boolean};
type MatchEdge={id?:number|string;source_percent_along?:number;target_percent_along?:number};

export class ValhallaMatcher implements MapMatcher {
  constructor(private readonly endpoint:URL,private readonly networkVersion:string,private readonly send=fetch) {}

  async estimateGap({before,after,seconds}:GpsGap):Promise<EstimatedGap|null> {
    const direct=haversine(coordinate(before),coordinate(after));
    if(seconds<=12 || seconds>240 || direct<35 || direct>6500 || direct/seconds>55 ||
      (before.horizontalAccuracy??Infinity)>18 || (after.horizontalAccuracy??Infinity)>18) return null;

    function location(point:Sample) {
      const heading=point.bearing!=null && point.bearing>=0 && point.bearing<=360 &&
        (point.bearingAccuracy??Infinity)<=30 && (point.speed??0)>=2 ? point.bearing : undefined;
      return {lat:point.latitude,lon:point.longitude,radius:22,heading,heading_tolerance:40};
    }
    const response=await this.send(new URL('route',this.endpoint),{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
      body:JSON.stringify({locations:[location(before),location(after)],costing:'auto',
        alternates:2,units:'kilometers',directions_type:'none'}),
    });
    if(!response.ok) return null;
    const data=await response.json() as {
      trip?:{status?:number; legs?:{shape?:string}[]};
      alternates?:unknown[];
    };
    const trip=data.trip;
    if(trip?.status!==0 || trip.legs?.length!==1 || !trip.legs[0].shape || data.alternates?.length) return null;
    const line=decodePolyline(trip.legs[0].shape);
    if(line.length<2) return null;
    const startError=haversine(coordinate(before),line[0]);
    const endError=haversine(coordinate(after),line[line.length-1]);
    if(startError>24 || endError>24) return null;
    const distanceMeters=line.slice(1).reduce((sum,point,index)=>sum+haversine(line[index],point),0);
    if(distanceMeters<Math.max(20,direct-startError-endError-5) ||
      distanceMeters>Math.min(direct*1.65+30,seconds*55)) return null;
    return {line,distanceMeters,seconds};
  }

  async match(samples:Sample[]):Promise<MatchedTrace|null> {
    if(samples.length<3) return null;
    const ordered=samples.filter((sample,index)=>index===0 ||
      Math.floor(Date.parse(sample.timestamp)/1000)>Math.floor(Date.parse(samples[index-1].timestamp)/1000));
    if(ordered.length<3) return null;
    const accuracy=Math.max(5,Math.min(30,Math.ceil(ordered.reduce((sum,p)=>sum+(p.horizontalAccuracy ?? 20),0)/ordered.length)));
    const response=await this.send(new URL('trace_attributes',this.endpoint),{
      method:'POST',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.timeout(12000),
      body:JSON.stringify({
        costing:'auto',shape_match:'map_snap',use_timestamps:true,
        shape:ordered.map(p=>({lat:p.latitude,lon:p.longitude,time:Math.floor(Date.parse(p.timestamp)/1000)})),
        trace_options:{gps_accuracy:accuracy,search_radius:Math.min(65,accuracy*2),breakage_distance:300},
        filters:{action:'include',attributes:[
          'shape','edge.id','edge.length','edge.source_percent_along','edge.target_percent_along','matched.type','matched.distance_from_trace_point',
          'matched.begin_route_discontinuity','matched.end_route_discontinuity',
        ]},
      }),
    });
    if(response.status===400 || response.status===422) {
      const problem=await response.json().catch(()=>null) as {error_code?:number}|null;
      // Valhalla 443/444 are no-match/no-path results, not valid corrections.
      if(problem?.error_code===443 || problem?.error_code===444) return null;
    }
    if(!response.ok) throw new Error('matching_provider_unavailable');
    const data=await response.json() as {shape?:string; matched_points?:MatchPoint[];edges?:MatchEdge[]};
    if(!data.shape || !Array.isArray(data.matched_points) || data.matched_points.length!==ordered.length || !data.edges?.length) return null;
    if(data.matched_points.some(p=>!['matched','interpolated'].includes(p.type ?? '') || p.begin_route_discontinuity || p.end_route_discontinuity
      || typeof p.distance_from_trace_point!=='number' || p.distance_from_trace_point>Math.max(15,accuracy*1.5))) return null;
    const line=decodePolyline(data.shape);
    if(line.length<2) return null;
    const length=(points:Coordinate[])=>points.slice(1).reduce((sum,p,index)=>sum+haversine(points[index],p),0);
    const rawLength=length(ordered.map(coordinate));
    const matchedLength=length(line);
    if(rawLength<15 || matchedLength>rawLength*1.45+25 || matchedLength<rawLength*.5) return null;
    const deviation=data.matched_points.reduce((sum,p)=>sum+(p.distance_from_trace_point ?? 0),0)/ordered.length;
    const confidence=Math.max(0,1-deviation/(accuracy*2));
    if(confidence<.65) return null;
    const edges:EdgeCoverage[]=[];
    for(const [index,edge] of data.edges.entries()) {
      const id=typeof edge.id==='number' && Number.isSafeInteger(edge.id) || typeof edge.id==='string' && /^\d+$/.test(edge.id) ? String(edge.id) : null;
      const start=edge.source_percent_along ?? (index>0 ? 0 : undefined);
      const end=edge.target_percent_along ?? (index<data.edges.length-1 ? 1 : undefined);
      if(id && start!=null && end!=null && Number.isFinite(start) && Number.isFinite(end) && start>=0 && end<=1 && start<end) {
        edges.push({edgeId:id,start,end});
      }
    }
    return {line,confidence,edges,networkVersion:this.networkVersion};
  }
}

export function configuredMatcher():MapMatcher|null {
  const address=process.env.MAP_MATCHING_BASE_URL;
  const version=process.env.MAP_MATCHING_NETWORK_VERSION;
  const provider=process.env.MAP_MATCHING_PROVIDER ?? 'disabled';
  if(provider==='disabled') return null;
  if(provider!=='valhalla' || !address || !version) throw new Error('invalid_matching_configuration');
  const endpoint=new URL(address.endsWith('/') ? address : address+'/');
  if(!['http:','https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('invalid_matching_configuration');
  }
  return new ValhallaMatcher(endpoint,version);
}
