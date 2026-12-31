import {ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, Max, Min} from 'class-validator';

export const shareFields=['title','author','date','distance','duration','map'] as const;
export type ShareField=typeof shareFields[number];

export class RoutePrivacy {
  @IsIn(['private','friends','public'])
  declare audience:'private'|'friends'|'public';

  @IsArray() @ArrayUnique() @ArrayMaxSize(shareFields.length) @IsIn(shareFields,{each:true})
  declare hiddenFields:ShareField[];

  @IsOptional() @IsInt() @Min(0) @Max(10000)
  declare trimMeters?:number;
}

type SharedRecord = {
  id:string; title:string; username?:string; displayName?:string|null; startedAt:Date|string;
  distanceMeters:number|null; durationSeconds:number|null;
  geometry?:{type:string; coordinates:number[][][]} | null; trimMeters?:number; hiddenFields:ShareField[];
};

export function projectRoute(row:SharedRecord,publicLink=false) {
  const hidden=new Set(row.hiddenFields);
  const geometry=hidden.has('map') ? null : trimRoute(row.geometry,row.trimMeters??0);
  return {
    ...(!publicLink ? {id:row.id} : {}),
    ...(!hidden.has('title') ? {title:row.title} : {}),
    ...(!hidden.has('author') && row.username ? {username:row.username,displayName:row.displayName} : {}),
    ...(!hidden.has('date') ? {startedAt:new Date(row.startedAt).toISOString().slice(0,10)} : {}),
    ...(!hidden.has('distance') ? {distanceMeters:row.distanceMeters} : {}),
    ...(!hidden.has('duration') ? {durationSeconds:row.durationSeconds} : {}),
    ...(geometry ? {geometry} : {}),
  };
}

function distance([lonA,latA]:number[],[lonB,latB]:number[]) {
  const rad=Math.PI/180;
  const h=Math.sin((latB-latA)*rad/2)**2+
    Math.cos(latA*rad)*Math.cos(latB*rad)*Math.sin((lonB-lonA)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}

export function trimRoute(geometry:SharedRecord['geometry'],meters:number) {
  if(!geometry || !meters) return geometry;
  let traveled=0;
  const segments=geometry.coordinates.map(line=>line.map((point,index)=>{
    if(index) traveled+=distance(line[index-1],point);
    return {point,offset:traveled};
  }));
  if(traveled<=meters*2) return null;
  // Retain only original fixes inside the interval. This rounds cuts inward and preserves GPS gaps.
  const coordinates=segments.map(line=>line
    .filter(({offset})=>offset>=meters && offset<=traveled-meters)
    .map(({point})=>point)).filter(line=>line.length>=2);
  return coordinates.length ? {...geometry,coordinates} : null;
}
