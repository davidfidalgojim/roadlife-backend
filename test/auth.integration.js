import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import sharp from 'sharp';

const base = process.env.ROADLIFE_TEST_API_URL ?? 'http://127.0.0.1:3000';
const password = 'Local-integration-test-Only1!';

async function request(path,{method='POST',data,token,file}={}) {
  const headers = token ? {Authorization:'Bearer '+token} : {};
  let body;
  if(file) {
    body = new FormData();
    body.append('file',new Blob([file],{type:'image/png'}),'upload.png');
  } else if(data) {
    headers['Content-Type']='application/json';
    body = JSON.stringify(data);
  }
  const response = await fetch(new URL(path,base),{method,headers,body});
  const kind = response.headers.get('content-type') ?? '';
  return {status:response.status, data:kind.includes('json') ? await response.json() :
    kind.startsWith('image/') ? Buffer.from(await response.arrayBuffer()) : await response.text()};
}

function compose(...args) {
  return execFileSync('docker',['compose','exec','-T',...args],{encoding:'utf8'}).trim();
}

async function tokenFor(email, old = '') {
  const origin = process.env.ROADLIFE_TEST_SMTP_API_URL ?? 'http://127.0.0.1:8025';
  const search = new URL('/api/v1/search', origin);
  search.searchParams.set('query', 'to:' + email);
  for (let i = 0; i < 30; i++) {
    const response = await fetch(search);
    assert.ok(response.ok, 'Start the SMTP fixture with compose.test-smtp.yml.');
    const {messages} = await response.json();
    for (const {ID, Subject} of messages ?? []) {
      if (Subject !== 'Verifica tu correo') continue;
      const message = await fetch(new URL('/api/v1/message/' + ID, origin));
      assert.ok(message.ok);
      const {Text, To} = await message.json();
      assert.ok(To.some(recipient => recipient.Address === email));
      const token = Text.match(/verify-email\?token=([a-f0-9]{64})/)?.[1];
      if (token && token !== old) return token;
    }
    await sleep(200);
  }
  throw new Error('Verification did not arrive over test SMTP');
}

async function account({testResend=false}={}) {
  const username = 'garage_'+randomUUID().slice(0,8);
  const email = username+'@example.com';
  const registration = await request('/auth/register',{data:{username,email,password,acceptedTerms:true}});
  assert.equal(registration.status,201,JSON.stringify(registration.data));
  const id = registration.data.data.id;
  assert.equal(registration.data.data.emailVerified,false);
  assert.equal(registration.data.data.verificationEmailSent,true);
  assert.equal((await request('/auth/login',{data:{email,password}})).data.code,'EMAIL_NOT_VERIFIED');
  const first = await tokenFor(email);
  let token = first;
  if(testResend) {
    // Limit this fixture change to the freshly registered account.
    assert.match(id,/^[a-f0-9-]{36}$/);
    compose('db','psql','-U',process.env.POSTGRES_USER ?? 'roadlife','-d',process.env.POSTGRES_DB ?? 'roadlife','-v','ON_ERROR_STOP=1','-c',
      `UPDATE email_verifications SET expires_at=now()-interval '1 second',issued_at=now()-interval '2 minutes' WHERE user_id='${id}'`);
    assert.equal((await request('/auth/verify-email?token='+first,{method:'GET'})).status,400);
    assert.equal((await request('/auth/resend-verification',{data:{email}})).status,202);
    token = await tokenFor(email,first);
  }
  assert.equal((await request('/auth/verify-email?token='+token,{method:'GET'})).status,200);
  assert.equal((await request('/auth/verify-email?token='+token,{method:'GET'})).status,400);
  const login = await request('/auth/login',{data:{email,password}});
  assert.equal(login.status,200);
  return login.data.data;
}

test('Verification, profile, garage ownership, photos, modifications and session', async () => {
  const owner = await account({testResend:true});
  const stranger = await account();
  const token = owner.accessToken;
  const call = (path, options={}) => request(path,{...options,token});
  const get = path => call(path,{method:'GET'});
  assert.equal((await request('/users/me',{method:'GET'})).status,401);
  assert.equal((await get('/users/me')).data.data.emailVerified,true);
  assert.equal((await call('/users/me',{method:'PATCH',data:{emailVerified:false}})).status,400);
  assert.equal((await call('/users/me',{method:'PATCH',data:{displayName:'Piloto',bio:'Rutas de montaña'}})).data.data.displayName,'Piloto');
  assert.equal((await call('/users/me',{method:'PATCH',data:{}})).status,200);
  assert.deepEqual((await get('/vehicles')).data.data,[]);
  assert.equal((await get('/vehicles/active')).data.data,null);
  assert.equal((await call('/vehicles',{data:{brand:'Seat',model:'León',userId:randomUUID()}})).status,400);
  const [a,b] = await Promise.all(['León','Ibiza'].map(model => call('/vehicles',{data:{brand:'Seat',model}})));
  assert.equal(a.status,201,JSON.stringify(a.data));
  assert.equal(b.status,201,JSON.stringify(b.data));
  const [first,second] = [a.data.data,b.data.data].sort((x,y) => Number(y.isActive)-Number(x.isActive));
  assert.equal(first.isActive,true);
  assert.equal(second.isActive,false);
  const path = '/vehicles/'+second.id;
  assert.equal((await request(path,{method:'GET',token:stranger.accessToken})).status,404);
    const updated = await call(path,{method:'PATCH',data:{powerKw:110,color:'Verde'}});
  assert.equal(updated.status,200);
  assert.equal(updated.data.data.brand,'Seat');
  assert.equal(updated.data.data.color,'Verde');
  assert.equal((await call(path+'/activate',{method:'PATCH'})).status,200);
  assert.equal((await get('/vehicles/active')).data.data.id,second.id);

  const picture = await sharp({create:{width:12,height:12,channels:3,background:'#42e8aa'}}).withMetadata().png().toBuffer();
  const uploaded = await call(path+'/images',{file:picture});
  assert.equal(uploaded.status,201,JSON.stringify(uploaded.data));
  const imageId = uploaded.data.data.id;
  assert.equal(uploaded.data.data.storageKey,undefined);
  const content = path+'/images/'+imageId+'/content';
  const image = await get(content);
  assert.equal(image.status,200);
  const metadata = await sharp(image.data).metadata();
  assert.equal(metadata.format,'webp');
  assert.equal(metadata.exif,undefined);
  assert.equal((await request(content,{method:'GET',token:stranger.accessToken})).status,404);
  const secondImage = (await call(path+'/images',{file:picture})).data.data.id;
  assert.equal((await call(path+'/images/'+secondImage+'/primary',{method:'PATCH'})).status,200);
  assert.equal((await get(path)).data.data.primaryImageId,secondImage);
  assert.equal((await call(path+'/images/'+secondImage,{method:'DELETE'})).status,204);
  assert.equal((await get(path)).data.data.primaryImageId,imageId);
  assert.equal((await call('/users/me/avatar',{method:'PUT',file:picture})).status,200);
  assert.equal((await get('/users/me/avatar')).status,200);
  assert.equal((await call('/users/me/avatar',{method:'DELETE'})).status,200);
  assert.equal((await get('/users/me/avatar')).status,404);

  const modified = await call(path+'/modifications',{data:{name:'Pastillas',category:'brakes',cost:120,currency:'EUR'}});
  assert.equal(modified.status,201,JSON.stringify(modified.data));
  const modPath = path+'/modifications/'+modified.data.data.id;
  assert.equal((await request(modPath,{method:'GET',token:stranger.accessToken})).status,404);
  assert.equal((await call(modPath,{method:'PATCH',data:{manufacturer:'Ejemplo'}})).data.data.manufacturer,'Ejemplo');
  assert.equal((await call(modPath,{method:'DELETE'})).status,204);
  assert.deepEqual((await get(path+'/modifications')).data.data,[]);
  assert.equal((await call(path,{method:'DELETE'})).status,204);
  assert.equal((await get('/vehicles/active')).data.data.id,first.id);

  const refresh = () => request('/auth/refresh',{data:{refreshToken:owner.refreshToken}});
  const rotations = await Promise.all([refresh(),refresh()]);
  assert.deepEqual(rotations.map(result => result.status).sort(),[200,401]);
  const rotated = rotations.find(result => result.status === 200).data.data;
  assert.equal((await request('/auth/logout',{data:{refreshToken:rotated.refreshToken}})).status,204);
  assert.equal((await get('/users/me')).status,401);
});
