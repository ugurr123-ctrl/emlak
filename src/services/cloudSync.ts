import {applyPropertyAttribution,type PropertyAttribution} from './propertyAttribution';
import {digestSHA256} from './secureDigest';
import {crmFetch,shareFile,deadlineSignal} from './nativePlatform';
import {captureCloudWorkspace,replaceCloudWorkspace,applyCloudPropertyAttribution,blobDigest,blobToDataUrl,type CloudWorkspace} from '../db/indexedDb';
export type OfficeRole='viewer'|'editor';
export type Office={id:string;email:string;role?:OfficeRole};
export type CloudAccount={id:string;email:string;role:string;offices?:Office[];workspaceId?:string};
export const isOfficeStaff=(account:CloudAccount|null|undefined)=>Boolean(account?.workspaceId&&account.workspaceId!==account.id);
export const officeRole=(account:CloudAccount|null|undefined):OfficeRole|'owner'=>!isOfficeStaff(account)?'owner':account?.offices?.find(o=>o.id===account.workspaceId)?.role==='editor'?'editor':'viewer';
export const isOfficeViewer=(account:CloudAccount|null|undefined)=>officeRole(account)==='viewer';
// Isolate view-only cache so demotion never uploads or overwrites pending editor drafts.
export const cloudScopeId=(account:CloudAccount)=>isOfficeStaff(account)?`${account.id}_office_${account.workspaceId}${isOfficeViewer(account)?'_viewer':''}`:account.id;
let requestScope:CloudAccount|null=null;
export function setCloudRequestScope(account:CloudAccount|null){requestScope=account;}
export function cloudScopeHeaders():Record<string,string>{return requestScope?{'X-MulkPro-Account':requestScope.id,'X-MulkPro-Workspace':requestScope.workspaceId||requestScope.id}:{};}

export type SyncResult={state:'synced'|'conflict'|'offline'|'error'|'session';message:string};
type Meta={version:number;hash:string};
const key=(id:string)=>'mulkpro_cloud_sync_v2:'+id;
const roleReviewKey=(account:CloudAccount)=>'mulkpro_office_editor_review:'+account.id+':'+account.workspaceId;
export function markOfficeRoleReview(account:CloudAccount){if(isOfficeStaff(account))localStorage.setItem(roleReviewKey(account),'1');}
export function officeReviewPending(account:CloudAccount){return officeRole(account)==='editor'&&localStorage.getItem(roleReviewKey(account))==='1';}
export function acceptOfficeRoleReview(account:CloudAccount){if(officeRole(account)==='editor')localStorage.removeItem(roleReviewKey(account));}

export async function cloudRequest<T>(url:string,method='GET',data?:unknown):Promise<T>{
  const res=await crmFetch('/api/cloud/'+url,{method,credentials:'same-origin',cache:'no-store',signal:deadlineSignal(90000),headers:{...cloudScopeHeaders(),...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data)});
  const payload=await res.json();
  if(!res.ok)throw Object.assign(Error(payload.error||'Sunucu hatası'),{status:res.status});
  return payload;
}
async function digest(workspace:CloudWorkspace){
  const bytes=new TextEncoder().encode(JSON.stringify(workspace));
  const value=await digestSHA256(bytes);
  return Array.from(new Uint8Array(value),b=>b.toString(16).padStart(2,'0')).join('');
}
function readMeta(id:string):Meta|null{try{return JSON.parse(localStorage.getItem(key(id))||'null');}catch{return null;}}
function writeMeta(id:string,m:Meta){localStorage.setItem(key(id),JSON.stringify(m));}
const hasData=(w:CloudWorkspace)=>Object.values(w.records).some(rows=>rows.length>0);
async function uploadMedia(blobs:Map<string,Blob>){
 const refs=[...blobs.keys()];
 for(let offset=0;offset<refs.length;offset+=1000){
   const part=refs.slice(offset,offset+1000);
   const result=await cloudRequest<{missing:string[]}>('media/missing','POST',{refs:part});
   for(const ref of result.missing){
     const blob=blobs.get(ref);if(!blob)throw Error('Missing local media');
     const res=await crmFetch('/api/cloud/media/'+ref,{method:'PUT',credentials:'same-origin',headers:{...cloudScopeHeaders(),'Content-Type':'application/octet-stream'},body:blob,signal:deadlineSignal(180000)});
     if(!res.ok)throw Object.assign(Error('Medya yüklenemedi'),{status:res.status});
   }
 }
}
async function fetchMedia(workspace:CloudWorkspace,existing:Map<string,Blob>){
 const needed=new Map<string,Blob>();
 for(const m of workspace.records.mediaBlobs){
   for(const ref of [m.originalRef,m.thumbnailRef]){
     if(!ref||needed.has(ref))continue;
     if(existing.has(ref)){needed.set(ref,existing.get(ref)!);continue;}
     const res=await crmFetch('/api/cloud/media/'+ref,{credentials:'same-origin',cache:'no-store',headers:cloudScopeHeaders(),signal:deadlineSignal(180000)});
     if(!res.ok)throw Object.assign(Error('Medya indirilemedi'),{status:res.status});
     const blob=await res.blob();if(await blobDigest(blob)!==ref)throw Error('Medya doğrulaması başarısız.');
     needed.set(ref,blob);
   }
 }
 return needed;
}

let running:Promise<SyncResult>|null=null;
export async function syncWorkspace(account:CloudAccount,allowPull=true,onPull?:()=>Promise<void>):Promise<SyncResult>{
  if(running)return running;
  running=(async():Promise<SyncResult>=>{
    if(!navigator.onLine)return {state:'offline',message:'İnternet yok, kayıtlar cihazda.'};
    try{
      const local=await captureCloudWorkspace(),localHash=await digest(local.workspace),meta=readMeta(cloudScopeId(account));
      const remote=await cloudRequest<{version:number;officeRole?:OfficeRole|'owner'}>('workspace/version');
      if(isOfficeStaff(account)&&remote.officeRole&&remote.officeRole!==officeRole(account)){if(remote.officeRole==='viewer')markOfficeRoleReview(account);return {state:'session',message:'Ofis yetkiniz değişti. Güncel yetki için yeniden bağlanın.'};}
      if(isOfficeViewer(account)){
        // Read-only cache can be refreshed from the authoritative server, but must never upload anything.
        if(meta&&meta.version===remote.version&&meta.hash===localHash)return {state:'synced',message:'Salt okunur kayıtlar güncel.'};
        const pulled=await cloudRequest<{version:number;workspace:CloudWorkspace|null}>('workspace');
        if(!pulled.workspace&&pulled.version!==0)return {state:'error',message:'Ofis verisi doğrulanamadı.'};
        const snapshot:CloudWorkspace=pulled.workspace||{schema:2,records:{agencies:[],properties:[],owners:[],customers:[],appointments:[],quickNotes:[],savedFilters:[],drafts:[],mediaBlobs:[]}};
        const blobs=await fetchMedia(snapshot,local.blobs);
        await replaceCloudWorkspace(snapshot,blobs);
        writeMeta(cloudScopeId(account),{version:pulled.version,hash:await digest((await captureCloudWorkspace()).workspace)});
        await onPull?.();return {state:'synced',message:'Salt okunur kayıtlar güncel.'};
      }
      if(officeReviewPending(account)){
        if((meta&&meta.hash!==localHash)||(!meta&&hasData(local.workspace)))return {state:'conflict',message:'Önceki düzenleme döneminden yerel değişiklikler var. Siz onaylamadan sunucuya gönderilmeyecek.'};
        acceptOfficeRoleReview(account);
      }
      if(!meta){
        if(remote.version>0&&hasData(local.workspace))return {state:'conflict',message:'Bu cihazda ayrı kayıtlar var. Önce yedek alıp karşılaştırın.'};
        if(remote.version===0)writeMeta(cloudScopeId(account),{version:0,hash:localHash});
      }
      const base=readMeta(cloudScopeId(account));
      if(remote.version>(base?.version??0)||remote.version<(base?.version??0)){
        if((base&&base.hash!==localHash)||(!base&&hasData(local.workspace)))return {state:'conflict',message:'İki cihazda farklı değişiklikler var. Hiçbir kayıt üzerine yazılmadı.'};
        if(!allowPull)return {state:'offline',message:'Başka cihazda yeni kayıtlar var; açık düzenlemeyi bitirince eşitlenecek.'};
        const pulled=await cloudRequest<{version:number;workspace:CloudWorkspace|null}>('workspace');
        if(!pulled.workspace||pulled.version<1)return {state:'conflict',message:'Sunucu sürümü geriye dönmüş. Kayıtlarınız korunuyor.'};
        const blobs=await fetchMedia(pulled.workspace,local.blobs);
        if(await digest((await captureCloudWorkspace()).workspace)!==localHash)return {state:'conflict',message:'Eşitleme sırasında yerel kayıt değişti; üzerine yazılmadı.'};
        await replaceCloudWorkspace(pulled.workspace,blobs);
        const actual=await digest((await captureCloudWorkspace()).workspace);writeMeta(cloudScopeId(account),{version:pulled.version,hash:actual});
        await onPull?.();
        return {state:'synced',message:'Sunucudan güncel kayıtlar alındı.'};
      }
      if(base&&base.hash===localHash&&!(base.version===0&&hasData(local.workspace)))return {state:'synced',message:'Tüm kayıtlar güncel.'};
      await uploadMedia(local.blobs);
      const result=await cloudRequest<{version:number;propertyAttribution?:PropertyAttribution[]}>('workspace','PUT',{baseVersion:base?.version??0,workspace:local.workspace});
      const authors=result.propertyAttribution||[];
      if(authors.length){
        const byId=new Map(authors.map(a=>[a.id,a]));
        local.workspace.records.properties=local.workspace.records.properties.map(p=>byId.has(p.id)?applyPropertyAttribution(p,byId.get(p.id)!):p);
        await applyCloudPropertyAttribution(authors);
      }
      // Hash the sent snapshot with its canonical server authors, not a potentially newer local snapshot.
      writeMeta(cloudScopeId(account),{version:result.version,hash:authors.length?await digest(local.workspace):localHash});
      if(authors.length)await onPull?.();
      return {state:'synced',message:'Kayıtlar sunucuya yedeklendi.'};
    }catch(e:any){
      if(e?.status===409)return {state:'conflict',message:'Başka cihaz yeni kayıt ekledi; verileriniz korunuyor.'};
      if(e?.status===401)return {state:'session',message:'Oturum süresi doldu. Yeniden giriş yapın; yerel kayıtlar duruyor.'};
      return {state:navigator.onLine?'error':'offline',message:e?.status===403?e.message:e?.status===413?'Medya veya hesap boyut sınırı aşıldı. Yerel kayıtlar güvende.':'Eşitleme yapılamadı. Yerel kayıtlar korunuyor.'};
    }
  })();
  try{return await running;}finally{running=null;}
}
export async function downloadLocalCloudBackup(){
 const {workspace,blobs}=await captureCloudWorkspace();
 // Existing full-backup format per office, so recovery uses the app's normal restore tool.
 for(const agency of workspace.records.agencies){
   const payload:any={version:2,agencyId:agency.id,agency};
   for(const [k,rows] of Object.entries(workspace.records))if(k!=='agencies'&&k!=='mediaBlobs')payload[k]=rows.filter(r=>r.agencyId===agency.id);
   payload.media=[];
   for(const {originalRef,thumbnailRef,thumbnailMime,...m} of workspace.records.mediaBlobs.filter(r=>r.agencyId===agency.id)){
     payload.media.push({...m,originalData:await blobToDataUrl(blobs.get(originalRef)!),thumbnailData:thumbnailRef?await blobToDataUrl(blobs.get(thumbnailRef)!):undefined});
   }
   await shareFile(new Blob([JSON.stringify(payload)],{type:'application/json'}),'MulkPro-Cihaz-Yedegi-'+agency.id+'.json');
 }
}
export async function adoptCloudVersion(account:CloudAccount){
  if(running)await running;
  const result=await cloudRequest<{version:number;workspace:CloudWorkspace|null}>('workspace');
  if(!result.workspace||!result.version)throw Error('Sunucuda yedek yok.');
  const local=await captureCloudWorkspace(),blobs=await fetchMedia(result.workspace,local.blobs);
  await replaceCloudWorkspace(result.workspace,blobs);
  writeMeta(cloudScopeId(account),{version:result.version,hash:await digest((await captureCloudWorkspace()).workspace)});
  acceptOfficeRoleReview(account);
}
