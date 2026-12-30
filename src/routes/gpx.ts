import type { Coordinate, Sample } from '../geospatial/process-gps.js';

function escape(value:string) {
  return value.replace(/[<>&"']/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[char] ?? char));
}

export function exportGpx(title:string,parts:Coordinate[][] | Sample[][]):string {
  const segments=parts.map(part=>'<trkseg>'+part.map(point=>{
    if(Array.isArray(point)) return `<trkpt lat="${point[1]}" lon="${point[0]}"/>`;
    return `<trkpt lat="${point.latitude}" lon="${point.longitude}">${point.altitude==null?'':`<ele>${point.altitude}</ele>`}<time>${escape(point.timestamp)}</time></trkpt>`;
  }).join('')+'</trkseg>').join('');
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="RoadLife" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${escape(title)}</name>${segments}</trk></gpx>`;
}
