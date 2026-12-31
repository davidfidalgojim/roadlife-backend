import {Controller, Get, NotFoundException, Param, ParseUUIDPipe, Res, UseGuards} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {ThrottlerGuard} from '@nestjs/throttler';
import {randomBytes} from 'node:crypto';
import type {Response} from 'express';
import {DataSource} from 'typeorm';
import {projectRoute} from './route-privacy.js';

function escape(value:string) {
  return value.replace(/[&<>"']/g,char=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char] ?? char));
}

const drawRoute=`
const lines=JSON.parse(document.getElementById('trace').textContent);
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d');
let south=Infinity,north=-Infinity,west=Infinity,east=-Infinity;
for(const line of lines) for(const [lon,lat] of line){
  south=Math.min(south,lat);north=Math.max(north,lat);
  west=Math.min(west,lon);east=Math.max(east,lon);
}
const aspect=Math.max(.01,Math.cos((south+north)*Math.PI/360));
const scale=Math.min(672/Math.max(.0000001,(east-west)*aspect),292/Math.max(.0000001,north-south));
const cx=(west+east)/2,cy=(south+north)/2;
ctx.strokeStyle='#42e8aa';ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round';
for(const line of lines){
  ctx.beginPath();
  line.forEach(([lon,lat],i)=>ctx[i?'lineTo':'moveTo'](360+(lon-cx)*scale*aspect,170-(lat-cy)*scale));
  ctx.stroke();
}
`;

@Controller('r')
@UseGuards(ThrottlerGuard)
export class PublicRouteController {
  constructor(@InjectDataSource() private readonly db:DataSource) {}

  @Get(':token')
  async route(@Param('token',ParseUUIDPipe) token:string,@Res() response:Response) {
    response.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});
    const [row]=await this.db.query(`
      SELECT r.id,r.title,r.started_at AS "startedAt",r.hidden_share_fields AS "hiddenFields",
        u.username,u.display_name AS "displayName",
        (r.statistics->>'distanceMeters')::float8 AS "distanceMeters",
        (r.statistics->>'elapsedTimeSeconds')::float8 AS "durationSeconds",
        CASE WHEN NOT ('map'=ANY(r.hidden_share_fields)) THEN
          ST_AsGeoJSON(ST_SimplifyPreserveTopology(g.geometry,0.00006),6)::jsonb END AS geometry
      FROM driving_routes r JOIN users u ON u.id=r.user_id
      LEFT JOIN route_geometries g ON g.route_id=r.id AND g.kind='validated'
      WHERE r.public_share_id=$1 AND r.sync_status='synced' AND u.is_active AND u.email_verified_at IS NOT NULL
    `,[token]);
    if(!row) throw new NotFoundException();
    const data=projectRoute(row,true);
    const title=escape(data.title??'Ruta compartida');
    const author=data.username?escape(data.displayName??data.username):null;
    const date=data.startedAt?new Intl.DateTimeFormat('es-ES',{dateStyle:'long',timeZone:'UTC'}).format(new Date(data.startedAt)):null;
    const distance=data.distanceMeters==null?null: new Intl.NumberFormat('es-ES',{maximumFractionDigits:2}).format(data.distanceMeters/1000)+' km';
    const duration=data.durationSeconds==null?null:Math.round(data.durationSeconds/60)+' min';
    const metrics=[['Distancia',distance],['Duración',duration]]
      .filter(([,value])=>value!==null).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
    const nonce=randomBytes(18).toString('base64');
    response.set('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`);
    const geometry=data.geometry?.coordinates;
    const graph=geometry?.length
      ? `<canvas width="720" height="340" role="img" aria-label="Trazado GPS"></canvas>
        <script nonce="${nonce}" type="application/json" id="trace">${JSON.stringify(geometry).replace(/</g,'\\u003c')}</script>
        <script nonce="${nonce}">${drawRoute}</script>`
      : '';
    response.type('html').send(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${title} · RoadLife</title><style nonce="${nonce}">
      :root{color-scheme:dark;font-family:system-ui,sans-serif;background:#101416;color:#f3f5f4}
      main{max-width:720px;margin:auto;padding:clamp(20px,5vw,56px)}header{color:#42e8aa;font-size:1.2rem;font-weight:800}
      h1{font-size:clamp(2rem,7vw,3.8rem);letter-spacing:-.04em;margin:.55em 0;overflow-wrap:anywhere}p{color:#b4c0bc}
      dl{display:flex;flex-wrap:wrap;gap:12px}dl div{padding:14px 20px;background:#1a2224;border-radius:12px}
      dt{font-size:.875rem;color:#bac6c2}dd{margin:4px 0 0;font-weight:700;font-size:1.3rem}
      canvas{display:block;width:100%;height:auto;background:#182321;border:1px solid #2b3c37;border-radius:14px;margin-top:24px}
      </style><main><header>RoadLife</header><h1>${title}</h1>
      ${author||date?`<p>${[author,date].filter(Boolean).join(' · ')}</p>`:''}
      ${metrics?`<dl>${metrics}</dl>`:''}${graph}</main></html>`);
  }
}
