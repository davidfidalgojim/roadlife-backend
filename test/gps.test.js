import assert from 'node:assert/strict';
import { test } from 'node:test';
import { processGps } from '../dist/geospatial/process-gps.js';
import { decodePolyline, ValhallaMatcher } from '../dist/geospatial/matcher.js';

function sample(index,time,longitude,accuracy=3) {
  return {sequenceNumber:index,timestamp:new Date(time*1000).toISOString(),latitude:40.4,
    longitude,horizontalAccuracy:accuracy,altitude:700+index,verticalAccuracy:4};
}

test('GPS filtering preserves raw observations and breaks unknown intervals',()=>{
  const points=[sample(0,1,-3.7),sample(1,2,-3.6999),sample(2,3,-3),
    sample(3,4,-3.6998),sample(4,5,-3.6997,200),sample(5,35,-3.69),sample(6,36,-3.6899)];
  const result=processGps(points,[],new Date(1000),new Date(37000));
  assert.equal(result.raw.length,2);
  assert.equal(result.validated.length,2);
  assert.equal(result.quality[2].reason,'outlier');
  assert.equal(result.quality[4].reason,'accuracy');
  assert.ok(result.stats.distanceMeters<40);
  assert.equal(result.stats.unknownTimeSeconds,31);
});

test('Valhalla rejects discontinuities and does not infer a road from the nearest point',async()=>{
  assert.deepEqual(decodePolyline('????'),[[0,0],[0,0]]);
  assert.throws(()=>decodePolyline('~'),/incomplete/);
  const send=async()=>new Response(JSON.stringify({
    shape:'????',edges:[{id:12}],matched_points:[
      {type:'matched',distance_from_trace_point:0},
      {type:'matched',distance_from_trace_point:0,begin_route_discontinuity:true},
      {type:'matched',distance_from_trace_point:0},
    ],
  }),{status:200});
  const matcher=new ValhallaMatcher(new URL('http://127.0.0.1:8002/'),'test-network',send);
  assert.equal(await matcher.match([sample(0,1,-3.7),sample(1,2,-3.6999),sample(2,3,-3.6998)]),null);
});


test('287 slow GPS observations preserve a 470-metre walk',()=>{
  const seconds=286;
  const points=Array.from({length:seconds+1},(_,i)=>({
    ...sample(i,i+1,-3.7,8),latitude:40.4+(i*1.65)/111195,speed:1.65,speedAccuracy:.6,
  }));
  const result=processGps(points,[],new Date(1000),new Date((seconds+2)*1000));
  assert.equal(result.stats.acceptedPointCount,287);
  assert.ok(result.stats.distanceMeters>455 && result.stats.distanceMeters<480);
  assert.ok(result.stats.movingTimeSeconds>270);
});

test('stationary readings do not add jitter and pauses are not signal loss',()=>{
  const points=Array.from({length:21},(_,i)=>({
    ...sample(i,i+1,-3.7+(i%2)*.000035,7),speed:0,speedAccuracy:.3,
  }));
  const result=processGps(points,[{startedAt:new Date(7000).toISOString(),
    finishedAt:new Date(17000).toISOString()}],new Date(1000),new Date(22000));
  assert.equal(result.stats.distanceMeters,0);
  assert.equal(result.stats.movingTimeSeconds,0);
  assert.equal(result.stats.unknownTimeSeconds,0);
  assert.equal(result.stats.pausedTimeSeconds,10);
  assert.equal(result.gaps.length,0);
});

test('signal loss at the start and end is reported, without a fabricated connection',()=>{
  const result=processGps([sample(0,21,-3.7),sample(1,22,-3.6999)],
    [],new Date(1000),new Date(42000));
  assert.equal(result.stats.unknownTimeSeconds,40);
  assert.equal(result.stats.gpsGapCount,2);
  assert.equal(result.gaps.length,0);
});

function polyline(points) {
  let last=[0,0];
  return points.map(([lon,lat])=>{
    const current=[Math.round(lat*1e6),Math.round(lon*1e6)];
    const encoded=current.map((coordinate,index)=>{
      const delta=coordinate-last[index];
      let value=delta>=0 ? delta*2 : -delta*2-1;
      let part='';
      while(value>=32) {
        part+=String.fromCharCode((value%32)+95);
        value=Math.floor(value/32);
      }
      return part+String.fromCharCode(value+63);
    }).join('');
    last=current;
    return encoded;
  }).join('');
}

test('cartographic gap estimates use a bounded route and reject alternative roads', async()=>{
  const before=sample(0,1,-3.7);
  const after=sample(1,41,-3.698);
  const gap={before,after,seconds:40};
  const shape=polyline([[-3.7,40.4],[-3.699,40.4],[-3.698,40.4]]);
  const trip={status:0,legs:[{shape}]};
  const endpoint=new URL('http://127.0.0.1:8002/');
  const response=(body)=>async (url,options)=>{
    assert.equal(url.pathname,'/route');
    assert.equal(JSON.parse(options.body).alternates,2);
    return Response.json(body);
  };
  const matcher=new ValhallaMatcher(endpoint,'test-network',response({trip}));
  const estimate=await matcher.estimateGap(gap);
  assert.ok(estimate.distanceMeters>160 && estimate.distanceMeters<180);
  assert.equal(estimate.seconds,40);
  assert.equal(await matcher.estimateGap({...gap,seconds:400}),null);
  const ambiguous=new ValhallaMatcher(endpoint,'test-network',response({trip,alternates:[{trip}]}));
  assert.equal(await ambiguous.estimateGap(gap),null);
  const result=processGps([before,after],[],new Date(1000),new Date(41000));
  assert.equal(result.stats.distanceMeters,0);
  assert.equal(result.stats.unknownTimeSeconds,40);
  assert.equal(result.gaps.length,1);
});

test('Valhalla preserves partial edges and does not default unknown endpoints to full coverage', async()=>{
  const points=[sample(0,1,-3.7),sample(1,2,-3.6999),sample(2,3,-3.6998)];
  const shape=polyline(points.map(point=>[point.longitude,point.latitude]));
  const matched_points=points.map((_,i)=>({type:i===1?'interpolated':'matched',distance_from_trace_point:1}));
  const matcher=(edge)=>new ValhallaMatcher(new URL('http://127.0.0.1:8002/'),'test-network',
    async(_url,options)=>{
      assert.ok(JSON.parse(options.body).filters.attributes.includes('edge.source_percent_along'));
      return Response.json({shape,matched_points,edges:[edge]});
    });
  assert.deepEqual((await matcher({id:'42',source_percent_along:.2,target_percent_along:.7}).match(points)).edges,
    [{edgeId:'42',start:.2,end:.7}]);
  assert.deepEqual((await matcher({id:'42'}).match(points)).edges,[]);
});

test('elevation uses the same smoothed profile for a small climb and descent',()=>{
  const altitudes=[100,100,100,101,102,103,104,104,104,103,102,101,100,100,100];
  const points=altitudes.map((altitude,i)=>({...sample(i,i+1,-3.7+i*.00002,6),altitude}));
  const result=processGps(points,[],new Date(1000),new Date(16000));
  assert.equal(result.stats.elevationGainMeters,4);
  assert.equal(result.stats.elevationLossMeters,4);
  assert.equal(result.stats.maxAltitudeMeters,104);
  assert.equal(Math.max(...result.elevations.map(point=>point.meters)),104);
});

test('elevation rejects a one-point spike and never counts a jump across a GPS gap',()=>{
  const points=[...Array.from({length:5},(_,i)=>({...sample(i,i+1,-3.7+i*.00002),altitude:i===2?130:100})),
    ...Array.from({length:5},(_,i)=>({...sample(i+5,i+30,-3.69+i*.00002),altitude:115}))];
  const result=processGps(points,[],new Date(1000),new Date(35000));
  assert.equal(result.stats.elevationGainMeters,0);
  assert.equal(result.stats.elevationLossMeters,0);
  assert.equal(result.stats.maxAltitudeMeters,115);
});

test('shared-route trimming measures recorded lines across gaps and keeps the gap',async()=>{
  const {trimRoute}=await import('../dist/social/route-privacy.js');
  const first=[[0,0],[.001,0],[.002,0]];
  const second=[[.1,0],[.101,0],[.102,0]];
  const geometry={type:'MultiLineString',coordinates:[first,second]};
  assert.deepEqual(trimRoute(geometry,100)?.coordinates,[first.slice(1),second.slice(0,2)]);
  assert.equal(trimRoute(geometry,250),null);
  assert.deepEqual(trimRoute(geometry,0),geometry);
});

test('an out-and-back adds both measured directions',()=>{
  const points=Array.from({length:61},(_,i)=>
    sample(i,i+1,-3.7+Math.min(i,60-i)*.0001));
  const result=processGps(points,[],new Date(1000),new Date(61000));
  assert.ok(result.stats.distanceMeters>490 && result.stats.distanceMeters<530);
});
