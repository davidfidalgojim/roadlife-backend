export type Coordinate = [number,number];
export type Sample = {
  sequenceNumber:number; timestamp:string; latitude:number; longitude:number;
  altitude?:number|null; speed?:number|null; speedAccuracy?:number|null;
  horizontalAccuracy?:number|null; verticalAccuracy?:number|null;
};
export type Pause = {startedAt:string;finishedAt:string};

export function haversine(a:Coordinate,b:Coordinate):number {
  const rad=Math.PI/180;
  const h=Math.sin((b[1]-a[1])*rad/2)**2 + Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin((b[0]-a[0])*rad/2)**2;
  return 12742017.6*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}

export function coordinate(point:Sample):Coordinate { return [point.longitude,point.latitude]; }

export function processGps(samples:Sample[],pauses:Pause[],startedAt:Date,finishedAt:Date) {
  const limits=pauses.map(pause=>[Date.parse(pause.startedAt),Date.parse(pause.finishedAt)] as const);
  const raw:Coordinate[][]=[];
  const validated:Sample[][]=[];
  const quality:{seq:number;reason:string}[]=[];
  let previousOriginal:Sample|undefined;
  let previous:Sample|undefined;
  let previousTime=-Infinity;
  let pauseIndex=0;
  let breakAfterPause=false;
  let altAnchor:number|null=null;
  let distance=0,moving=0,gain=0,loss=0,unknown=0,validAltitudes=0,altitudePairs=0,speedCount=0;
  let minAltitude:number|null=null,maxAltitude:number|null=null,maxSpeed:number|null=null;
  const maxAccuracy=Number(process.env.GPS_FILTER_MAX_ACCURACY_METERS ?? 35) || 35;
  const elapsed=Math.max(0,(finishedAt.getTime()-startedAt.getTime())/1000);
  const paused=limits.reduce((total,[start,end])=>total+(end-start)/1000,0);
  for(const sample of samples) {
    const time=Date.parse(sample.timestamp);
    let overlapsPause=false;
    const previousTs=previous ? Date.parse(previous.timestamp) : time;
    while(limits[pauseIndex] && limits[pauseIndex][1]<=time) {
      if(limits[pauseIndex][1]>previousTs) overlapsPause=true;
      pauseIndex++;
    }
    const inPause=Boolean(limits[pauseIndex] && limits[pauseIndex][0]<=time && time<limits[pauseIndex][1]);
    const originalGap=previousOriginal ? (time-Date.parse(previousOriginal.timestamp))/1000 : 0;
    if(!previousOriginal || originalGap>12 || originalGap<=0 || inPause || overlapsPause ||
      Math.abs(previousOriginal.longitude-sample.longitude)>180) raw.push([]);
    raw.at(-1)?.push(coordinate(sample));
    previousOriginal=sample;
    breakAfterPause ||= inPause || overlapsPause;
    const rejection=inPause ? 'pause' :
      time<=previousTime || time<startedAt.getTime()-2000 || time>finishedAt.getTime()+2000 ? 'timestamp' :
      !sample.horizontalAccuracy || sample.horizontalAccuracy>maxAccuracy ? 'accuracy' : null;
    if(rejection) {
      quality.push({seq:sample.sequenceNumber,reason:rejection});
      continue;
    }
    const gap=previous ? (time-previousTs)/1000 : 0;
    const split=!previous || gap>12 || breakAfterPause || Math.abs(previous.longitude-sample.longitude)>180;
    const step=previous && !split ? haversine(coordinate(previous),coordinate(sample)) : 0;
    if(!split && step/gap>75) {
      quality.push({seq:sample.sequenceNumber,reason:'outlier'});
      continue;
    }
    if(split) {
      if(previous && !breakAfterPause) unknown+=gap;
      validated.push([]);
      altAnchor=null;
    } else if(step>=Math.max(2,Math.min(sample.horizontalAccuracy ?? 35,previous?.horizontalAccuracy ?? 35)*.45)) {
      distance+=step; moving+=gap;
    }
    quality.push({seq:sample.sequenceNumber,reason:split && previous ? 'gap_start':'accepted'});
    validated.at(-1)?.push(sample);
    previous=sample;
    breakAfterPause=false;
    previousTime=time;
    const altitude=sample.altitude;
    if(altitude!=null && sample.verticalAccuracy!=null && sample.verticalAccuracy>0 && sample.verticalAccuracy<=12) {
      validAltitudes++;
      minAltitude=Math.min(minAltitude ?? altitude,altitude);
      maxAltitude=Math.max(maxAltitude ?? altitude,altitude);
      if(altAnchor!=null) {
        altitudePairs++;
        if(Math.abs(altitude-altAnchor)>=5) {
          gain+=Math.max(0,altitude-altAnchor);
          loss+=Math.max(0,altAnchor-altitude);
          altAnchor=altitude;
        }
      } else {
        altAnchor=altitude;
      }
    }
    if(sample.speed!=null && sample.speed<=75 && sample.speedAccuracy!=null && sample.speedAccuracy<=3) {
      speedCount++;
      maxSpeed=Math.max(maxSpeed ?? 0,sample.speed);
    }
  }
  return {
    raw:raw.filter(chunk=>chunk.length>=2),
    validated:validated.filter(chunk=>chunk.length>=2),
    quality,
    stats:{
      distanceMeters:distance,elapsedTimeSeconds:elapsed,movingTimeSeconds:moving,pausedTimeSeconds:paused,
      unknownTimeSeconds:unknown,gpsPointCount:samples.length,
      acceptedPointCount:quality.filter(point=>['accepted','gap_start'].includes(point.reason)).length,
      averageSpeedMetersPerSecond:moving>0 ? distance/moving : null,
      maxSpeedMetersPerSecond:speedCount>=3 ? maxSpeed : null,
      minAltitudeMeters:validAltitudes>=3 ? minAltitude : null,maxAltitudeMeters:validAltitudes>=3 ? maxAltitude : null,
      elevationGainMeters:altitudePairs>=3 ? gain : null,elevationLossMeters:altitudePairs>=3 ? loss : null,
    },
  };
}
