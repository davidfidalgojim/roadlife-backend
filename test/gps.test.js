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

