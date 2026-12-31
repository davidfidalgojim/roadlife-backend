import {ArrayMaxSize, ArrayUnique, IsArray, IsIn} from 'class-validator';

export const shareFields=['title','author','date','distance','duration','map'] as const;
export type ShareField=typeof shareFields[number];

export class RoutePrivacy {
  @IsIn(['private','friends','public'])
  declare audience:'private'|'friends'|'public';

  @IsArray() @ArrayUnique() @ArrayMaxSize(shareFields.length) @IsIn(shareFields,{each:true})
  declare hiddenFields:ShareField[];
}

type SharedRecord = {
  id:string; title:string; username?:string; displayName?:string|null; startedAt:Date|string;
  distanceMeters:number|null; durationSeconds:number|null;
  geometry?:{coordinates:number[][][]} | null; hiddenFields:ShareField[];
};

export function projectRoute(row:SharedRecord,publicLink=false) {
  const hidden=new Set(row.hiddenFields);
  return {
    ...(!publicLink ? {id:row.id} : {}),
    ...(!hidden.has('title') ? {title:row.title} : {}),
    ...(!hidden.has('author') && row.username ? {username:row.username,displayName:row.displayName} : {}),
    ...(!hidden.has('date') ? {startedAt:new Date(row.startedAt).toISOString().slice(0,10)} : {}),
    ...(!hidden.has('distance') ? {distanceMeters:row.distanceMeters} : {}),
    ...(!hidden.has('duration') ? {durationSeconds:row.durationSeconds} : {}),
    ...(!hidden.has('map') && row.geometry ? {geometry:row.geometry} : {}),
  };
}

