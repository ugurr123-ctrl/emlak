export type LensDevice={deviceId:string;label:string};
export type LensRange={min:number;max:number;step?:number};
export const isUltraWideLabel=(label:string)=>{
  const s=label.toLocaleLowerCase('en-US').replace(/[-_]/g,' ');
  // Never infer an ultrawide lens from device order, number, or "back camera".
  return /ultra\s*(wide|geniş|genis|weitwinkel|grand angle|gran angular|amplio)|超広角|超广角|超廣角|초광각/.test(s);
};
export function findUltraWide(devices:readonly LensDevice[]){
  return devices.find(d=>Boolean(d.deviceId)&&isUltraWideLabel(d.label)&&!/(front|selfie|ön kamera)/i.test(d.label));
}
export function findStandardRear(devices:readonly LensDevice[]){
  return devices.find(d=>Boolean(d.deviceId)&&!isUltraWideLabel(d.label)&&!/(telephoto|telefoto|dual|triple|front|selfie|ön kamera)/i.test(d.label)&&/(back|rear|environment|arka|wide angle|geniş açı)/i.test(d.label));
}
export function acceptsHalfZoom(range:LensRange|undefined){
  if(!range||!Number.isFinite(range.min)||!Number.isFinite(range.max)||range.min>0.5||range.max<1)return false;
  if(!range.step||range.step<=0)return true;
  const n=(0.5-range.min)/range.step;
  return Math.abs(n-Math.round(n))<0.06;
}
export function effectiveCameraZoom(base:number,digital:number){
  return Math.round(base*digital*10)/10;
}
