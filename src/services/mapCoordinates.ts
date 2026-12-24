export type Coordinates={lat:number;lng:number};
export function validCoordinates(lat:unknown,lng:unknown):boolean{
  return typeof lat==='number'&&typeof lng==='number'&&Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
}
const pair=(s:string):Coordinates|null=>{
  const m=s.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,; ]\s*([+-]?\d+(?:\.\d+)?)$/);
  if(!m)return null;
  const lat=Number(m[1]),lng=Number(m[2]);
  return validCoordinates(lat,lng)?{lat,lng}:null;
};
// Parse only user-supplied coordinates and explicit map URLs. No remote lookup.
export function parseMapCoordinates(input:string):Coordinates|null{
  const direct=pair(input);if(direct)return direct;
  try {
    const url=new URL(input.trim());
    if(url.protocol!=='https:'||url.username||url.password)return null;
    const host=url.hostname;
    if(!['google.com','www.google.com','maps.google.com','google.com.tr','www.google.com.tr','maps.google.com.tr','openstreetmap.org','www.openstreetmap.org'].includes(host))return null;
    if(host.endsWith('openstreetmap.org')){
      const lat=url.searchParams.get('mlat'),lng=url.searchParams.get('mlon');
      if(lat!==null&&lng!==null)return pair(lat+','+lng);
      const map=url.hash.match(/^#map=\d+\/([+-]?[\d.]+)\/([+-]?[\d.]+)/);
      return map?pair(map[1]+','+map[2]):null;
    }
    // A marker in the URL is more precise than the map's viewport centre.
    const marker=url.pathname.match(/!3d([+-]?[\d.]+)!4d([+-]?[\d.]+)/);
    if(marker)return pair(marker[1]+','+marker[2]);
    for(const key of ['query','q','destination','ll','center']){
      const value=url.searchParams.get(key);if(value){const found=pair(value);if(found)return found;}
    }
    const view=url.pathname.match(/@([+-]?[\d.]+),([+-]?[\d.]+),/);
    return view?pair(view[1]+','+view[2]):null;
  } catch{return null;}
}
export function inMapBounds(lat:number,lng:number,b:{north:number;south:number;east:number;west:number}){
  if(!validCoordinates(lat,lng)||lat>b.north||lat<b.south)return false;
  if(b.east-b.west>=360)return true;
  const wrap=(v:number)=>((v+180)%360+360)%360-180;
  const w=wrap(b.west),e=wrap(b.east),v=wrap(lng);
  return w<=e?v>=w&&v<=e:v>=w||v<=e;
}
