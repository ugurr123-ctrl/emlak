import {applyPropertyAttribution,type PropertyAttribution} from '../services/propertyAttribution';
import {digestSHA256} from '../services/secureDigest';
import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  AgencyProfile,
  AppointmentRecord,
  CustomerRecord,
  MediaAssetRecord,
  OwnerRecord,
  PropertyDraftRecord,
  PropertyRecord,
  QuickNoteRecord,
  SavedFilterRecord,
  SyncQueueItem,
} from '../types/crm';
import { DEFAULT_DASHBOARD_SECTIONS, generateId } from '../constants/catalog';

// Safari/WebKit can reject Blob/File structured cloning into IndexedDB with an
// UnknownError. New writes use immutable bytes; old Blob rows remain readable.
// This internal representation is never exported or sent to the cloud.
export type StoredMediaAsset = Omit<MediaAssetRecord,'originalBlob'|'thumbnailBlob'> & {
  originalBlob: Blob|ArrayBuffer;
  thumbnailBlob?: Blob|ArrayBuffer;
  thumbnailMimeType?: string;
};
async function readMediaBytes(blob:Blob):Promise<ArrayBuffer>{
  try{return await blob.arrayBuffer();}
  catch{
    if(typeof FileReader==='undefined')throw Error('Dosya okunamadı.');
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>reader.result instanceof ArrayBuffer?resolve(reader.result):reject(Error('Dosya okunamadı.'));
      reader.onerror=()=>reject(Error('Dosya okunamadı.'));
      reader.onabort=()=>reject(Error('Dosya okuma iptal edildi.'));
      reader.readAsArrayBuffer(blob);
    });
  }
}
export async function encodeMediaForStorage(asset:MediaAssetRecord):Promise<StoredMediaAsset>{
  const {originalBlob,thumbnailBlob,...meta}=asset;
  const original=await readMediaBytes(originalBlob);
  if(original.byteLength!==asset.size)throw Error('Fotoğraf veya dosya boyutu doğrulanamadı.');
  const thumbnail=thumbnailBlob?await readMediaBytes(thumbnailBlob):undefined;
  return {...meta,originalBlob:original,thumbnailBlob:thumbnail,thumbnailMimeType:thumbnailBlob?.type};
}
export function decodeStoredMedia(asset:StoredMediaAsset):MediaAssetRecord{
  const {originalBlob,thumbnailBlob,thumbnailMimeType,...meta}=asset;
  const original=originalBlob instanceof Blob?originalBlob:new Blob([originalBlob],{type:meta.mimeType||'application/octet-stream'});
  const thumbnail=thumbnailBlob instanceof Blob?thumbnailBlob:thumbnailBlob?new Blob([thumbnailBlob],{type:thumbnailMimeType||'image/jpeg'}):undefined;
  if(original.size!==meta.size)throw Error('Medya verisi eksik veya bozuk.');
  return {...meta,originalBlob:original,thumbnailBlob:thumbnail};
}

interface MulkProSchema extends DBSchema {
  agencies: {
    key: string;
    value: AgencyProfile;
  };
  properties: {
    key: string;
    value: PropertyRecord;
    indexes: { 'by-agency': string; 'by-status': string; 'by-updated': string };
  };
  owners: {
    key: string;
    value: OwnerRecord;
    indexes: { 'by-agency': string };
  };
  customers: {
    key: string;
    value: CustomerRecord;
    indexes: { 'by-agency': string; 'by-status': string };
  };
  appointments: {
    key: string;
    value: AppointmentRecord;
    indexes: { 'by-agency': string; 'by-date': string };
  };
  quickNotes: {
    key: string;
    value: QuickNoteRecord;
    indexes: { 'by-agency': string };
  };
  mediaBlobs: {
    key: string;
    value: StoredMediaAsset;
    indexes: { 'by-agency': string; 'by-property': string };
  };
  savedFilters: {
    key: string;
    value: SavedFilterRecord;
    indexes: { 'by-agency': string };
  };
  drafts: {
    key: string;
    value: PropertyDraftRecord;
    indexes: { 'by-agency': string };
  };
  syncQueue: {
    key: string;
    value: SyncQueueItem;
    indexes: { 'by-agency': string };
  };
}

const DB_NAME = 'mulkpro_offline_crm_v1';
let accountScope: string | null = null;
export function setAccountScope(id: string | null) {
  if (dbPromise && accountScope !== id) throw new Error('Database scope cannot change during a session');
  accountScope = id;
}
export const scopedStorageKey = (key: string) => accountScope ? `${key}:${accountScope}` : key;
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<MulkProSchema>> | null = null;

export function getDb(): Promise<IDBPDatabase<MulkProSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<MulkProSchema>(accountScope ? DB_NAME + '_' + accountScope : DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('agencies')) {
          db.createObjectStore('agencies', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('properties')) {
          const store = db.createObjectStore('properties', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
          store.createIndex('by-status', 'status');
          store.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('owners')) {
          const store = db.createObjectStore('owners', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
        }
        if (!db.objectStoreNames.contains('customers')) {
          const store = db.createObjectStore('customers', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
          store.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('appointments')) {
          const store = db.createObjectStore('appointments', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
          store.createIndex('by-date', 'dateTime');
        }
        if (!db.objectStoreNames.contains('quickNotes')) {
          const store = db.createObjectStore('quickNotes', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
        }
        if (!db.objectStoreNames.contains('mediaBlobs')) {
          const store = db.createObjectStore('mediaBlobs', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
          store.createIndex('by-property', 'propertyId');
        }
        if (!db.objectStoreNames.contains('savedFilters')) {
          const store = db.createObjectStore('savedFilters', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
        }
        if (!db.objectStoreNames.contains('drafts')) {
          const store = db.createObjectStore('drafts', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          const store = db.createObjectStore('syncQueue', { keyPath: 'id' });
          store.createIndex('by-agency', 'agencyId');
        }
      },
    });
  }
  return dbPromise;
}

export const DEFAULT_AGENCY_ID = 'agency_primary';

export function createDefaultAgency(id = DEFAULT_AGENCY_ID): AgencyProfile {
  return {
    id,
    agencyName: 'MülkPro Danışmanlık',
    advisorName: 'Gayrimenkul Danışmanı',
    advisorTitle: 'Lisanslı Gayrimenkul Uzmanı',
    phone: '',
    email: '',
    address: '',
    primaryColor: '#122B40',
    secondaryColor: '#167D70',
    plan: 'ucretsiz',
    role: 'firma_sahibi',
    defaultCurrency: 'TRY',
    listingSignature: 'Detaylı bilgi ve yerinde sunum için iletişime geçebilirsiniz.',
    pinLockEnabled: false,
    dashboardSections: DEFAULT_DASHBOARD_SECTIONS,
    theme: 'light',
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Generates an optimized thumbnail Blob from an image File/Blob while keeping original intact.
 * Photos are stored as binary Blobs in IndexedDB (never Base64 strings inside JSON records).
 */
export async function createImageThumbnail(
  file: Blob,
  maxDimension = 640,
  quality = 0.78
): Promise<Blob> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    let done=false;
    const finish=(blob:Blob)=>{if(done)return;done=true;window.clearTimeout(timer);img.onload=null;img.onerror=null;URL.revokeObjectURL(url);resolve(blob);};
    const timer=window.setTimeout(()=>finish(file),8000);
    img.onload = () => {
      if(done)return;
      try{
        let width=img.naturalWidth,height=img.naturalHeight;
        if(!width||!height){finish(file);return;}
        const ratio=Math.min(1,maxDimension/Math.max(width,height));width=Math.max(1,Math.round(width*ratio));height=Math.max(1,Math.round(height*ratio));
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d');if(!ctx){finish(file);return;}
        ctx.drawImage(img,0,0,width,height);
        canvas.toBlob(blob=>{canvas.width=canvas.height=1;finish(blob||file);},'image/jpeg',quality);
      }catch{finish(file);}
    };
    img.onerror=()=>finish(file);
    img.src=url;
  });
}

export async function saveMediaAsset(params: {
  agencyId: string;
  propertyId: string;
  kind: MediaAssetRecord['kind'];
  file: Blob;
  fileName: string;
  mimeType?: string;
}): Promise<MediaAssetRecord> {
  const db = await getDb();
  const mime = params.mimeType || params.file.type || 'application/octet-stream';
  let thumbnailBlob: Blob | undefined;
  if (params.kind === 'photo' || params.kind === 'logo' || params.kind === 'avatar') {
    if (mime.startsWith('image/')) {
      const thumbnail=await createImageThumbnail(params.file, params.kind === 'photo' ? 720 : 256);
      if(thumbnail!==params.file)thumbnailBlob=thumbnail;
    }
  }
  const record: MediaAssetRecord = {
    id: generateId('media'),
    agencyId: params.agencyId,
    propertyId: params.propertyId,
    kind: params.kind,
    fileName: params.fileName,
    mimeType: mime,
    size: params.file.size,
    originalBlob: params.file,
    thumbnailBlob,
    createdAt: new Date().toISOString(),
  };
  const stored=await encodeMediaForStorage(record);
  try{await db.put('mediaBlobs',stored);}catch(e){if((e as Error)?.name==='QuotaExceededError')throw Error('Cihazda yeterli depolama alanı yok. Önceki fotoğraflar korunuyor.');throw Error('Fotoğraf yerel depoya kaydedilemedi. Lütfen tekrar deneyin.');}
  return record;
}

export async function getMediaAsset(id: string): Promise<MediaAssetRecord | undefined> {
  const db = await getDb();
  const stored=await db.get('mediaBlobs',id);return stored?decodeStoredMedia(stored):undefined;
}

// In-memory ObjectURL cache for smooth scrolling in large photo archives
const thumbUrlCache: Record<string, string> = {};
const fullUrlCache: Record<string, string> = {};

function revokeMediaUrls(id:string){
  if(thumbUrlCache[id]){URL.revokeObjectURL(thumbUrlCache[id]);delete thumbUrlCache[id];}
  if(fullUrlCache[id]){URL.revokeObjectURL(fullUrlCache[id]);delete fullUrlCache[id];}
}

export async function deleteMediaAsset(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('mediaBlobs', id);
  revokeMediaUrls(id);
}

/** Only remove selected photo references belonging to this exact portfolio.
 * Property and original media changes commit in one IndexedDB transaction.
 */
export async function deletePropertyPhotos(agencyId:string,propertyId:string,selectedIds:readonly string[]):Promise<number>{
  const db=await getDb(), tx=db.transaction(['properties','mediaBlobs'],'readwrite');
  const properties=tx.objectStore('properties'),media=tx.objectStore('mediaBlobs');
  const property=await properties.get(propertyId);
  if(!property||property.agencyId!==agencyId||property.deletedAt){await tx.done;return 0;}
  const ids=new Set(property.photoRooms.flatMap(r=>r.mediaIds).filter(id=>selectedIds.includes(id)));
  const removed=new Set<string>();
  for(const id of ids){
    const asset=await media.get(id);
    // Never delete another portfolio's asset, a video, document, logo or avatar.
    if(asset&&(asset.agencyId!==agencyId||asset.propertyId!==propertyId||asset.kind!=='photo'))continue;
    if(property.videoMediaIds?.includes(id)||property.deed?.documents?.some(d=>d.mediaId===id))continue;
    if(asset)await media.delete(id);
    removed.add(id);
  }
  if(removed.size){
    const photoRooms=property.photoRooms.map(r=>({...r,mediaIds:r.mediaIds.filter(id=>!removed.has(id))}));
    const remaining=photoRooms.flatMap(r=>r.mediaIds);
    const coverMediaId=property.coverMediaId&&remaining.includes(property.coverMediaId)?property.coverMediaId:remaining[0];
    await properties.put({...property,photoRooms,coverMediaId,updatedAt:new Date().toISOString()});
  }
  await tx.done;
  removed.forEach(revokeMediaUrls);
  return removed.size;
}

type MediaEdit = Pick<PropertyRecord,'photoRooms'|'coverMediaId'|'videoMediaIds'>;
export function propertyMediaIds(p:Partial<PropertyRecord>|undefined):string[]{
  if(!p)return [];
  return [...new Set([...(p.photoRooms||[]).flatMap(r=>r.mediaIds),...(p.videoMediaIds||[]),...(p.coverMediaId?[p.coverMediaId]:[]),...(p.deed?.documents||[]).map(d=>d.mediaId)])];
}
const mediaSignature=(m:MediaEdit)=>JSON.stringify([m.photoRooms,m.coverMediaId||null,m.videoMediaIds]);
/** Commit a photo-only edit without replacing price, owner or other concurrent edits. */
export async function commitPropertyMediaEdit(agencyId:string,id:string,before:MediaEdit,after:MediaEdit):Promise<void>{
  const db=await getDb(),tx=db.transaction(['properties','mediaBlobs','syncQueue'],'readwrite');
  const ps=tx.objectStore('properties'),ms=tx.objectStore('mediaBlobs');
  const current=await ps.get(id);
  const fail=(message:string):never=>{tx.abort();void tx.done.catch(()=>{});throw Error(message);};
  if(!current||current.agencyId!==agencyId||current.deletedAt)return fail('Portföy artık mevcut değil.');
  if(mediaSignature(current)!==mediaSignature(before))return fail('Fotoğraflar başka bir cihazda değişti. Ekranı yeniden açıp güncel fotoğrafları kontrol edin.');
  const oldPhotos=new Set(before.photoRooms.flatMap(r=>r.mediaIds)),oldVideos=new Set(before.videoMediaIds);
  const newPhotos=[...new Set(after.photoRooms.flatMap(r=>r.mediaIds))],newVideos=[...new Set(after.videoMediaIds)];
  if(newPhotos.some(id=>newVideos.includes(id)))return fail('Fotoğraf ve video kayıtları çakışıyor.');
  for(const [ids,old,kind] of [[newPhotos,oldPhotos,'photo'],[newVideos,oldVideos,'video']] as const){
    for(const mid of ids){
      const asset=await ms.get(mid);
      if(!asset&&old.has(mid))continue; // A pre-existing unsynced reference is preserved, never mistaken for a new capture.
      if(!asset||asset.agencyId!==agencyId||asset.propertyId!==id||asset.kind!==kind)return fail('Yeni medya yerel kasada bulunamadı. Eşitlemeyi kontrol edin.');
    }
  }
  const coverMediaId=after.coverMediaId&&newPhotos.includes(after.coverMediaId)?after.coverMediaId:newPhotos[0];
  await ps.put({...current,photoRooms:after.photoRooms,videoMediaIds:newVideos,coverMediaId,updatedAt:new Date().toISOString()});
  await tx.objectStore('syncQueue').put({id:generateId('sync'),agencyId,entity:'properties',entityId:id,action:'upsert',timestamp:new Date().toISOString(),synced:false});
  await tx.done;
}
/** Remove only explicit staged media which no saved property or draft references. */
export async function discardUnreferencedPropertyMedia(agencyId:string,propertyId:string,ids:readonly string[]):Promise<number>{
  if(!ids.length)return 0;
  const db=await getDb(),tx=db.transaction(['properties','drafts','mediaBlobs'],'readwrite');
  const refs=new Set<string>();
  const properties=await tx.objectStore('properties').index('by-agency').getAll(agencyId);
  const drafts=await tx.objectStore('drafts').index('by-agency').getAll(agencyId);
  for(const p of properties)propertyMediaIds(p).forEach(mid=>refs.add(mid));
  for(const d of drafts)propertyMediaIds(d.data).forEach(mid=>refs.add(mid));
  const media=tx.objectStore('mediaBlobs'),removed:string[]=[];
  for(const mid of new Set(ids)){
    if(refs.has(mid))continue;
    const asset=await media.get(mid);
    if(asset?.agencyId===agencyId&&asset.propertyId===propertyId&&['photo','video'].includes(asset.kind)){
      await media.delete(mid);removed.push(mid);
    }
  }
  await tx.done;removed.forEach(revokeMediaUrls);return removed.length;
}

export async function getMediaObjectUrl(
  mediaId: string,
  preferOriginal = false
): Promise<string | null> {
  const cache = preferOriginal ? fullUrlCache : thumbUrlCache;
  if (cache[mediaId]) return cache[mediaId];
  const record = await getMediaAsset(mediaId);
  if (!record) return null;
  const blob = preferOriginal ? record.originalBlob : record.thumbnailBlob || record.originalBlob;
  const url = URL.createObjectURL(blob);
  cache[mediaId] = url;
  return url;
}

export async function enqueueSync(
  agencyId: string,
  entity: string,
  entityId: string,
  action: 'upsert' | 'delete'
): Promise<void> {
  const db = await getDb();
  const item: SyncQueueItem = {
    id: generateId('sync'),
    agencyId,
    entity,
    entityId,
    action,
    timestamp: new Date().toISOString(),
    synced: false,
  };
  await db.put('syncQueue', item);
}

export async function loadAgencyWorkspace(agencyId: string, createIfMissing=true) {
  const db = await getDb();
  let agency = await db.get('agencies', agencyId);
  if (!agency) {
    agency = createDefaultAgency(agencyId);
    if(createIfMissing)await db.put('agencies', agency);
  }
  const [
    agencies,
    properties,
    owners,
    customers,
    appointments,
    quickNotes,
    savedFilters,
    drafts,
    syncQueue,
  ] = await Promise.all([
    db.getAll('agencies'),
    db.getAllFromIndex('properties', 'by-agency', agencyId),
    db.getAllFromIndex('owners', 'by-agency', agencyId),
    db.getAllFromIndex('customers', 'by-agency', agencyId),
    db.getAllFromIndex('appointments', 'by-agency', agencyId),
    db.getAllFromIndex('quickNotes', 'by-agency', agencyId),
    db.getAllFromIndex('savedFilters', 'by-agency', agencyId),
    db.getAllFromIndex('drafts', 'by-agency', agencyId),
    db.getAllFromIndex('syncQueue', 'by-agency', agencyId),
  ]);

  return {
    agency,
    agencies,
    properties: properties.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    owners: owners.sort((a, b) => a.fullName.localeCompare(b.fullName, 'tr')),
    customers: customers.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    appointments: appointments.sort((a, b) => a.dateTime.localeCompare(b.dateTime)),
    quickNotes: quickNotes.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    savedFilters: savedFilters.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    drafts: drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    syncQueue,
  };
}

export async function hashPin(pin: string): Promise<string> {
  const encoded = new TextEncoder().encode(`mulkpro_pin_${pin}`);
  const buffer = await digestSHA256(encoded);
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export const CLOUD_STORES = ['agencies','properties','owners','customers','appointments','quickNotes','savedFilters','drafts','mediaBlobs'] as const;

export type CloudWorkspace = {schema:2;records:Record<typeof CLOUD_STORES[number],any[]>};
export async function blobDigest(blob:Blob):Promise<string>{
  const hash=await digestSHA256(await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function captureCloudWorkspace(): Promise<{workspace:CloudWorkspace;blobs:Map<string,Blob>}> {
  const db=await getDb();
  const tx=db.transaction(CLOUD_STORES,'readonly');
  const result=await Promise.all(CLOUD_STORES.map(k=>tx.objectStore(k).getAll()));
  await tx.done;
  const records = {} as CloudWorkspace['records'];
  const blobs=new Map<string,Blob>();
  for (let i=0;i<CLOUD_STORES.length;i++) {
    const k=CLOUD_STORES[i], rows=result[i].sort((a,b)=>a.id.localeCompare(b.id));
    if(k==='mediaBlobs'){
      records[k]=[];
      for(const stored of rows as StoredMediaAsset[]){
        const {originalBlob,thumbnailBlob,...meta}=decodeStoredMedia(stored);
        const originalRef=await blobDigest(originalBlob);blobs.set(originalRef,originalBlob);
        const thumbnailRef=thumbnailBlob?await blobDigest(thumbnailBlob):undefined;
        if(thumbnailRef&&thumbnailBlob)blobs.set(thumbnailRef,thumbnailBlob);
        records[k].push({...meta,originalRef,thumbnailRef,thumbnailMime:thumbnailBlob?.type});
      }
    }else records[k]=rows;
  }
  return {workspace:{schema:2,records},blobs};
}

export async function replaceCloudWorkspace(snapshot:CloudWorkspace,blobs:Map<string,Blob>):Promise<void>{
  if(!snapshot||snapshot.schema!==2||CLOUD_STORES.some(k=>!Array.isArray(snapshot.records?.[k])))throw Error('Invalid workspace');
  const rawMedia:StoredMediaAsset[]=[];
  for(const {originalRef,thumbnailRef,thumbnailMime,...meta} of snapshot.records.mediaBlobs){
    const original=blobs.get(originalRef);
    const thumb=thumbnailRef?blobs.get(thumbnailRef):undefined;
    if(!original || original.size!==meta.size || (thumbnailRef&&!thumb))throw Error('Eksik veya geçersiz medya');
    rawMedia.push(await encodeMediaForStorage({...meta,originalBlob:original.slice(0,original.size,meta.mimeType),thumbnailBlob:thumb?.slice(0,thumb.size,thumbnailMime||'image/jpeg')}));
  }
  const db=await getDb(); const tx=db.transaction([...CLOUD_STORES,'syncQueue'] as const,'readwrite');
  try{
    for(const k of CLOUD_STORES){
      const store=tx.objectStore(k);
      await store.clear();
      for(const r of k==='mediaBlobs'?rawMedia:snapshot.records[k])await store.put(r);
    }
    await tx.objectStore('syncQueue').clear();await tx.done;
  }catch(err){try{tx.abort();}catch{}await tx.done.catch(()=>{});throw err;}
  for(const cache of [thumbUrlCache,fullUrlCache])for(const id of Object.keys(cache)){URL.revokeObjectURL(cache[id]);delete cache[id];}
}

/** Apply only server-verified author metadata without replacing concurrent property edits. */
export async function applyCloudPropertyAttribution(changes:PropertyAttribution[]):Promise<void>{
  if(!changes.length)return;
  const db=await getDb();const tx=db.transaction('properties','readwrite');
  for(const change of changes){const row=await tx.store.get(change.id);if(row)await tx.store.put(applyPropertyAttribution(row as unknown as Record<string,unknown>,change) as unknown as PropertyRecord);}
  await tx.done;
}
