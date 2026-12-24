import {secureUUID} from './secureDigest';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {Geolocation} from '@capacitor/geolocation';
import {Filesystem,Directory} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';

export const isNativeIOS=()=>Capacitor.getPlatform()==='ios'&&Capacitor.isNativePlatform();
export const CRM_ORIGIN='https://mulkpro.keyubu.link';
const API_PATH=/^\/api\/cloud\/(?:status|register|login|logout|invite|office\/(?:members(?:\/[a-f0-9-]{36}(?:\/(?:role|profile))?)?|invites\/[a-f0-9-]{36}(?:\/role)?|invite|join)|media\/(?:missing|[a-f0-9]{64})|workspace(?:\/version)?)$/;
export function allowedCRMPath(path:string){return API_PATH.test(path);}
export type CRMRequest={path:string;method:string;headers:Record<string,string>;bodyText?:string;bodyBase64?:string};
export type CRMResponse={status:number;contentType:string;bodyText?:string;bodyBase64?:string};
interface NativeCRMPlugin{request(options:CRMRequest):Promise<CRMResponse>}
const NativeCRM=registerPlugin<NativeCRMPlugin>('MulkProCRM');
const apiHeaders=(headers:HeadersInit|undefined)=>{
 const result:Record<string,string>={};new Headers(headers).forEach((value,key)=>{if(['content-type','x-mulkpro-account','x-mulkpro-workspace'].includes(key))result[key]=value;});return result;
};
export async function blobBase64(blob:Blob){
 const array=new Uint8Array(await blob.arrayBuffer());const chunks:string[]=[];
 for(let i=0;i<array.length;i+=49152)chunks.push(btoa(String.fromCharCode(...array.subarray(i,i+49152))));
 return chunks.join('');
}
function fromBase64(raw:string){const bytes=new Uint8Array(Math.floor(raw.length*3/4)-(raw.endsWith('==')?2:raw.endsWith('=')?1:0));let offset=0;for(let i=0;i<raw.length;i+=65536){const part=atob(raw.slice(i,i+65536));for(let j=0;j<part.length;j++)bytes[offset++]=part.charCodeAt(j);}return bytes;}
export async function nativeCRMRequest(path:string,init:RequestInit={},bridge:NativeCRMPlugin=NativeCRM){
 if(!allowedCRMPath(path))throw Error('Geçersiz MülkPro sunucu yolu.');
 const method=(init.method||'GET').toUpperCase();if(!['GET','POST','PUT','DELETE'].includes(method))throw Error('Geçersiz sunucu işlemi.');
 const req:CRMRequest={path,method,headers:apiHeaders(init.headers)};
 if(typeof init.body==='string')req.bodyText=init.body;
 else if(init.body instanceof Blob)req.bodyBase64=await blobBase64(init.body);
 else if(init.body!=null)throw Error('Geçersiz istek içeriği.');
 const res=await bridge.request(req);
 if(!Number.isInteger(res.status)||res.status<200||res.status>599)throw Error('Sunucu yanıtı okunamadı.');
 if(res.bodyBase64!==undefined&&res.bodyText!==undefined)throw Error('Geçersiz sunucu yanıtı.');
 return new Response(res.status===204||res.status===304?null:res.bodyBase64!==undefined?fromBase64(res.bodyBase64):res.bodyText||'',{status:res.status,headers:{'Content-Type':res.contentType||'application/octet-stream'}});
}
export function deadlineSignal(ms:number){if(typeof AbortSignal.timeout==='function')return AbortSignal.timeout(ms);const controller=new AbortController();setTimeout(()=>controller.abort(),ms);return controller.signal;}
export function crmFetch(path:string,init:RequestInit={}){return isNativeIOS()?nativeCRMRequest(path,init):fetch(path,init);}
export function canGetLocation(){return isNativeIOS()||typeof navigator!=='undefined'&&Boolean(navigator.geolocation);}
export function getCurrentLocation(success:(position:{coords:{latitude:number;longitude:number}})=>void,error:(err:{code:number;PERMISSION_DENIED:number})=>void,options?:PositionOptions){
 if(!isNativeIOS()){navigator.geolocation.getCurrentPosition(success,error,options);return;}
 void (async()=>{
   try {
     const permissions=await Geolocation.checkPermissions();
     if(permissions.location!=='granted'&&permissions.coarseLocation!=='granted'){
       const grant=await Geolocation.requestPermissions({permissions:['location']});
       if(grant.location!=='granted'&&grant.coarseLocation!=='granted'){error({code:1,PERMISSION_DENIED:1});return;}
     }
     const position=await Geolocation.getCurrentPosition({enableHighAccuracy:options?.enableHighAccuracy??true,timeout:options?.timeout??15000,maximumAge:options?.maximumAge??0});success(position);
   } catch(e:any){error({code:e?.code==='OS-PLUG-GLOC-0003'||String(e?.message||'').toLowerCase().includes('denied')?1:2,PERMISSION_DENIED:1});}
 })();
}
export async function shareFile(blob:Blob,filename:string):Promise<void>{
 if(!isNativeIOS()){
   const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);return;
 }
 const name=(filename.replace(/[\\/\x00-\x1f\x7f]/g,'_').replace(/^\.+/,'')||'MulkPro-Dosya').slice(0,180);
 const dir='mulkpro-share-'+secureUUID(),path=dir+'/'+name;
 try{
   const result=await Filesystem.writeFile({path,data:await blobBase64(blob),directory:Directory.Cache,recursive:true});
   await Share.share({title:name,files:[result.uri],dialogTitle:'Dosyayı paylaş veya kaydet'});
 }finally{
   await Filesystem.deleteFile({path,directory:Directory.Cache}).catch(()=>{});
   await Filesystem.rmdir({path:dir,directory:Directory.Cache,recursive:false}).catch(()=>{});
 }
}
