import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

const base=process.env.ROADLIFE_TEST_API_URL ?? 'http://127.0.0.1:3000';
const password='Local-integration-test-Only1!';

const sql = (statement) => execFileSync('docker', [
  'compose', 'exec', '-T', 'db', 'psql', '-v', 'ON_ERROR_STOP=1',
  '-U', process.env.POSTGRES_USER ?? 'roadlife', '-d', process.env.POSTGRES_DB ?? 'roadlife',
  '-Atc', statement,
], {encoding: 'utf8'}).trim();
function fixtures() {
  const sql="SELECT email FROM users WHERE username LIKE 'garage_%' AND email_verified_at IS NOT NULL ORDER BY created_at DESC LIMIT 2";
  return execFileSync('docker',['compose','exec','-T','db','psql','-U',process.env.POSTGRES_USER ?? 'roadlife',
    '-d',process.env.POSTGRES_DB ?? 'roadlife','-Atc',sql],{encoding:'utf8'}).trim().split(/\s+/);
}

async function request(path,{method='GET',token,body}={}) {
  const headers=token ? {Authorization:'Bearer '+token} : {};
  if(body) headers['Content-Type']='application/json';
  const response=await fetch(new URL(path,base),{method,headers,body:body?JSON.stringify(body):undefined});
  const kind=response.headers.get('content-type') ?? '';
  return {status:response.status,body:kind.includes('json')?await response.json():await response.text()};
}

test('Persistent batch upload, worker processing, private history and GPX',async()=>{
  const [email,other]=fixtures();
  assert.ok(email && other,'Run npm run test:integration with the SMTP fixture first.');
  async function login(identity) {
    const response=await request('/auth/login',{method:'POST',body:{email:identity,password}});
    assert.equal(response.status,200);
    return response.body.data.accessToken;
  }
  const owner=await login(email);
  const stranger=await login(other);
  const call=(path,options={})=>request(path,{...options,token:owner});
  const id=randomUUID();
  const start=Date.now()-65_000;
  const samples=[0,1,2,3,4,30,31,32].map((t,index)=>({
    id:randomUUID(),sequenceNumber:index,timestamp:new Date(start+t*1000).toISOString(),
    latitude:40.45,longitude:-3.7+(t<30?index:index+5)*.0001,
    horizontalAccuracy:5,altitude:720+index,verticalAccuracy:4,speed:9,speedAccuracy:1,
  }));
  const metadata={id,title:'Ruta <prueba>',startedAt:new Date(start).toISOString()};
  const path='/routes/'+id;
  const post=(path,body)=>call(path,{method:'POST',body});
  const before=await call('/stats/me');
  assert.equal(before.status,200);
  assert.equal((await post('/routes',metadata)).status,201);
  try {
    assert.equal((await post('/routes',metadata)).status,201);
    assert.equal((await request(path,{token:stranger})).status,404);
    assert.equal((await request(path)).status,401);
    const complete={finishedAt:new Date(start+33_000).toISOString(),pointCount:samples.length,pauses:[]};
    assert.equal((await post(path+'/complete',complete)).status,409);
    const batch=await post(path+'/points/batch',{points:samples.slice(0,4)});
    assert.equal(batch.status,200,JSON.stringify(batch.body));
    assert.equal(batch.body.data.accepted,4);
    assert.equal((await post(path+'/points/batch',{points:samples.slice(0,4)})).status,200);
    assert.equal((await post(path+'/points/batch',{points:[{...samples[0],latitude:42}]})).status,409);
    assert.equal((await post(path+'/complete',complete)).status,409);
    assert.equal((await post(path+'/points/batch',{points:samples.slice(4)})).status,200);
    assert.equal((await post(path+'/complete',complete)).body.data.received,samples.length);
    assert.equal((await post(path+'/complete',complete)).status,200);

    let status;
    for(let i=0;i<25;i++){
      status=(await call(path+'/processing-status')).body.data.processingStatus;
      if(status==='processed') break;
      await sleep(400);
    }
    assert.equal(status,'processed');
    const original=(await call(path+'/geometry?type=raw')).body.data.geometry;
    assert.equal(original.type,'MultiLineString');
    assert.equal(original.coordinates.length,2);
    const route=(await call(path)).body.data;
    assert.ok(route.statistics.distanceMeters>0 && route.statistics.distanceMeters<100);
    assert.ok(route.statistics.unknownTimeSeconds>=25);
    assert.equal((await call('/stats/me')).body.data.routeCount,before.body.data.routeCount+1);
    assert.equal((await call('/routes?limit=1')).body.data[0].id,id);
    const series = await call(path + '/series');
    assert.equal(series.status, 200);
    const coverageBefore = (await call('/exploration/stats')).body.data;
    const externalId = 'integration-' + id;
    try {
      sql(`
        INSERT INTO road_segments(network_version, external_id, geometry, length_meters)
        SELECT 'integration-test', '${externalId}', line, ST_Length(line::geography)
        FROM (SELECT ST_GeomFromText('LINESTRING(-3.701 40.449,-3.699 40.449)',4326) AS line) source;
        INSERT INTO route_road_segments(route_id,segment_id,sequence,direction,start_offset,end_offset,confidence)
        SELECT '${id}', road.id, part.seq, part.dir, part.start_pos, part.end_pos, 1
        FROM road_segments road CROSS JOIN
          (VALUES(0,1,0,600000000),(1,-1,400000000,1000000000)) part(seq,dir,start_pos,end_pos)
        WHERE road.external_id='${externalId}' AND road.network_version='integration-test';
      `);
      const length = Number(sql(`SELECT length_meters FROM road_segments
        WHERE external_id='${externalId}' AND network_version='integration-test'`));
      const coverage = (await call('/exploration/stats')).body.data;
      assert.equal(coverage.segmentCount, coverageBefore.segmentCount + 1);
      assert.ok(Math.abs(coverage.distanceMeters - coverageBefore.distanceMeters - length) < 0.1);
      const detail = (await call(path)).body.data;
      assert.ok(Math.abs(detail.statistics.newExploredDistanceMeters - length) < 0.1);
      const area = (await call('/exploration/segments?bbox=-3.702,40.448,-3.698,40.45&zoom=13')).body.data;
      assert.equal(area.features.length, 1);
      assert.equal(area.features[0].properties.visits, 1);
    } finally {
      sql(`DELETE FROM route_road_segments WHERE route_id='${id}';
        DELETE FROM road_segments WHERE external_id='${externalId}' AND network_version='integration-test';`);
    }
    const gpx=await call(path+'/export/gpx');
    assert.equal(gpx.status,200);
    assert.match(gpx.body,/Ruta &lt;prueba&gt;/);
    assert.equal((gpx.body.match(/<trkseg>/g) ?? []).length,2);
    assert.equal((gpx.body.match(/<time>/g) ?? []).length,samples.length);
    assert.equal((await call('/exploration/segments?bbox=-4,40,-3,41&zoom=12')).body.data.type,'FeatureCollection');
    assert.equal((await call('/exploration/segments?bbox=-180,-85,180,85&zoom=5')).status,400);
  } finally {
    await call(path,{method:'DELETE'});
  }
  assert.equal((await call(path)).status,404);
  assert.equal((await call('/stats/me')).body.data.routeCount,before.body.data.routeCount);
  assert.equal((await post('/routes',metadata)).status,409);
});


test('A slowly recorded walk retains its measured distance after syncing', async () => {
  const [email] = fixtures();
  const login = await request('/auth/login', {method:'POST',body:{email,password}});
  assert.equal(login.status,200);
  const token = login.body.data.accessToken;
  const id = randomUUID();
  const start = Date.now() - 300_000;
  const path = '/routes/' + id;
  const points = Array.from({length:287}, (_, index) => ({
    id:randomUUID(), sequenceNumber:index,
    timestamp:new Date(start + index * 1000).toISOString(),
    latitude:40.45 + index * 1.65 / 111195, longitude:-3.7,
    horizontalAccuracy:8, speed:1.65, speedAccuracy:.6,
    altitude:100 + Math.min(index,286-index,100)/20, verticalAccuracy:4,
  }));
  const post = (url, body) => request(url, {method:'POST',token,body});
  assert.equal((await post('/routes',{id,title:'GPS de prueba',startedAt:points[0].timestamp})).status,201);
  try {
    assert.equal((await post(path+'/points/batch',{points})).status,200);
    assert.equal((await post(path+'/complete',{
      finishedAt:new Date(start+287_000).toISOString(),pointCount:points.length,pauses:[],
    })).status,200);
    let route;
    for (let attempt=0;attempt<25;attempt++) {
      const response=await request(path,{token});
      assert.equal(response.status,200);
      route=response.body.data;
      if(route.processingStatus==='processed') break;
      await sleep(400);
    }
    assert.equal(route.processingStatus,'processed');
    assert.equal(route.statistics.acceptedPointCount,287);
    assert.ok(route.statistics.distanceMeters>455 && route.statistics.distanceMeters<480);
    assert.ok(route.statistics.movingTimeSeconds>270);
    const geometry=await request(path+'/geometry?type=best',{token});
    assert.equal(geometry.body.data.algorithmVersion,'gps-v3');
    assert.ok(route.statistics.elevationGainMeters>4.5);
    assert.ok(route.statistics.elevationLossMeters>4.5);
    const series=await request(path+'/series',{token});
    assert.ok(series.body.data.some(point=>point.altitude>=104.9));
    const stats=await request('/exploration/stats',{token});
    assert.ok(stats.body.data.recordedDistanceMeters>455);
    assert.ok(stats.body.data.unconfirmedRouteCount>=1);
    assert.ok(Array.isArray(stats.body.data.lastRecordedCenter));
    const visible='/exploration/segments?bbox=-3.71,40.44,-3.69,40.46&zoom=13';
    const gps=await request(visible+'&includeGps=true',{token});
    assert.ok(gps.body.data.features.some(feature=>feature.properties.source==='gps'));
    const future=encodeURIComponent(new Date(Date.now()+86400000).toISOString());
    const filtered=await request(visible+'&includeGps=true&from='+future,{token});
    assert.equal(filtered.status,200);
    assert.deepEqual(filtered.body.data.features,[]);
    const filteredStats=await request('/exploration/stats?from='+future,{token});
    assert.equal(filteredStats.status,200);
    assert.equal(filteredStats.body.data.recordedDistanceMeters,0);
    assert.equal(filteredStats.body.data.distanceMeters,0);
    const confirmed=await request(visible,{token});
    assert.ok(confirmed.body.data.features.every(feature=>feature.properties.source!=='gps'));
  } finally {
    await request(path,{method:'DELETE',token});
  }
});

test('shared routes require acceptance and disappear when visibility or friendship is revoked', async () => {
  const identities=fixtures();
  const accounts=await Promise.all(identities.map(async email=>{
    const login=await request('/auth/login',{method:'POST',body:{email,password}});
    assert.equal(login.status,200);
    const token=login.body.data.accessToken;
    const profile=await request('/users/me',{token});
    return {...profile.body.data,token};
  }));
  const [owner,friend]=accounts;
  const id=randomUUID();
  const personal='/routes/'+id;
  const sharing='/social/routes/'+id;
  const shared='/social/friends/'+owner.id+'/routes/'+id;
  const list='/social/friends/'+owner.id+'/routes';
  const manage='/social/friends/'+friend.id;
  const now=Date.now()-4000;
  try {
    assert.equal((await request('/routes',{method:'POST',token:owner.token,body:{
      id,title:'Prueba de privacidad',startedAt:new Date(now).toISOString(),
    }})).status,201);
    assert.equal((await request(personal+'/complete',{method:'POST',token:owner.token,body:{
      finishedAt:new Date(now+3000).toISOString(),pointCount:0,pauses:[],
    }})).status,200);
    assert.equal((await request('/social/friends/'+friend.username,{method:'POST',token:owner.token})).status,200);
    assert.equal((await request(manage+'/accept',{method:'PATCH',token:owner.token})).status,404);
    assert.equal((await request(shared,{token:friend.token})).status,404);
    assert.equal((await request('/social/friends/'+owner.id+'/accept',{method:'PATCH',token:friend.token})).status,204);
    assert.equal((await request(list,{token:friend.token})).body.data.routes.some(route=>route.id===id),false);
    assert.equal((await request(sharing,{method:'PATCH',token:friend.token,body:{enabled:true}})).status,404);
    assert.equal((await request(sharing,{method:'PATCH',token:owner.token,body:{enabled:true}})).status,204);
    const activity='/social/activity/'+id;
    const saved='/social/activity?saved=true';
    assert.equal((await request(activity+'/save',{method:'POST',token:friend.token})).status,204);
    assert.equal((await request(activity+'/save',{method:'POST',token:friend.token})).status,204);
    assert.ok((await request(saved,{token:friend.token})).body.data.routes.some(route=>route.id===id));
    const result=await request(shared,{token:friend.token});
    assert.equal(result.status,200);
    assert.equal(result.body.data.title,'Prueba de privacidad');
    assert.equal(result.body.data.statistics,undefined);
    assert.equal((await request(personal,{token:friend.token})).status,404);
    assert.equal((await request(sharing,{method:'PATCH',token:owner.token,body:{enabled:false}})).status,204);
    assert.equal((await request(shared,{token:friend.token})).status,404);
    assert.equal((await request(sharing,{method:'PATCH',token:owner.token,body:{enabled:true}})).status,204);
    assert.equal((await request(manage,{method:'DELETE',token:owner.token})).status,204);
    assert.equal((await request(activity,{token:friend.token})).status,404);
    assert.ok(!(await request(saved,{token:friend.token})).body.data.routes.some(route=>route.id===id));
    assert.equal((await request(shared,{token:friend.token})).status,404);
  } finally {
    await request(manage,{method:'DELETE',token:owner.token});
    await request(personal,{method:'DELETE',token:owner.token});
  }
});

test('public links are revocable and hidden values stay out of public and friend responses', async () => {
  const identities=fixtures();
  const accounts=await Promise.all(identities.map(async email=>{
    const login=await request('/auth/login',{method:'POST',body:{email,password}});
    assert.equal(login.status,200);
    const token=login.body.data.accessToken;
    const profile=await request('/users/me',{token});
    return {...profile.body.data,token};
  }));
  const [owner,friend]=accounts;
  const id=randomUUID();
  const own='/routes/'+id;
  const privacy='/social/routes/'+id+'/privacy';
  const shared='/social/friends/'+owner.id+'/routes/'+id;
  const manage='/social/friends/'+friend.id;
  const start=Date.now()-4000;
  const hiddenFields=['title','author','date','distance','duration','map'];
  const setPrivacy=(audience, fields=hiddenFields)=>request(privacy,{method:'PATCH',token:owner.token,body:{audience,hiddenFields:fields}});
  const publicId=async()=> (await request(own,{token:owner.token})).body.data.publicShareId;
  try {
    assert.equal((await request('/routes',{method:'POST',token:owner.token,body:{
      id,title:'SECRET-ROUTE-TITLE',startedAt:new Date(start).toISOString(),
    }})).status,201);
    const points=Array.from({length:3},(_,index)=>({
      id:randomUUID(),sequenceNumber:index,timestamp:new Date(start+index*1000).toISOString(),
      latitude:40.45,longitude:-3.7+index*.0001,horizontalAccuracy:4,speed:8,
    }));
    assert.equal((await request(own+'/points/batch',{method:'POST',token:owner.token,body:{points}})).status,200);
    assert.equal((await request(own+'/complete',{method:'POST',token:owner.token,body:{
      finishedAt:new Date(start+3000).toISOString(),pointCount:points.length,pauses:[],
    }})).status,200);
    assert.equal((await request(privacy,{method:'PATCH',token:friend.token,body:{audience:'public',hiddenFields}})).status,404);
    assert.equal((await setPrivacy('public',['unexpected'])).status,400);
    assert.equal((await setPrivacy('public')).status,204);
    const token=await publicId();
    assert.ok(token && token!==id);
    const page=await request('/r/'+token);
    assert.equal(page.status,200);
    assert.doesNotMatch(page.body,/SECRET-ROUTE-TITLE|<canvas|Distancia|Duración/);
    assert.ok(!page.body.includes(owner.username));
    assert.equal((await setPrivacy('public',hiddenFields.filter(field=>field!=='title'))).status,204);
    assert.equal(await publicId(),token);
    assert.match((await request('/r/'+token)).body,/SECRET-ROUTE-TITLE/);
    let processingStatus;
    for(let attempt=0;attempt<25;attempt++){
      processingStatus=(await request(own,{token:owner.token})).body.data.processingStatus;
      if(processingStatus==='processed') break;
      await sleep(400);
    }
    assert.equal(processingStatus,'processed');
    assert.equal((await setPrivacy('public',hiddenFields.filter(field=>field!=='map'))).status,204);
    assert.match((await request('/r/'+token)).body,/<canvas/);
    const trimmed=await request(privacy,{method:'PATCH',token:owner.token,body:{
      audience:'public',hiddenFields:hiddenFields.filter(field=>field!=='map'),trimMeters:100,
    }});
    assert.equal(trimmed.status,204);
    assert.doesNotMatch((await request('/r/'+token)).body,/<canvas|id="trace"/);
    assert.equal((await setPrivacy('public')).status,204);
    assert.doesNotMatch((await request('/r/'+token)).body,/<canvas|id="trace"/);
    assert.equal((await setPrivacy('friends')).status,204);
    assert.equal((await request('/r/'+token)).status,404);
    assert.equal((await request('/social/friends/'+friend.username,{method:'POST',token:owner.token})).status,200);
    assert.equal((await request('/social/friends/'+owner.id+'/accept',{method:'PATCH',token:friend.token})).status,204);
    assert.deepEqual((await request(shared,{token:friend.token})).body.data,{id});
    assert.equal((await setPrivacy('public')).status,204);
    assert.notEqual(await publicId(),token);
    assert.equal((await request(shared,{token:friend.token})).status,404);
  } finally {
    await request(manage,{method:'DELETE',token:owner.token});
    await request(own,{method:'DELETE',token:owner.token});
  }
});
