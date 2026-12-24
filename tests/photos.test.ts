import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {getDb,deletePropertyPhotos} from '../src/db/indexedDb';
import {buildPropertyPhotosZip} from '../src/services/exportService';
import type {PropertyRecord,MediaAssetRecord} from '../src/types/crm';

const now=new Date().toISOString(),agency='photo-qa-agency',pid='photo-qa-port';
const property={id:pid,agencyId:agency,portfolioNo:'PHOTO-QA',photoRooms:[{id:'a',name:'Salon',mediaIds:['photo-a','photo-b','foreign','doc']},{id:'b',name:'Mutfak',mediaIds:['photo-c','photo-a']}],coverMediaId:'photo-a',videoMediaIds:['video'],deed:{documents:[{mediaId:'doc'}]},updatedAt:now} as unknown as PropertyRecord;
const asset=(id:string,type:string,propertyId=pid,kind:MediaAssetRecord['kind']='photo'):MediaAssetRecord=>({id,agencyId:agency,propertyId,kind,fileName:id+'.raw',mimeType:type,size:new Blob([id]).size,originalBlob:new Blob([id],{type}),createdAt:now});
test('ZIP selects only requested photos, preserves extensions and excludes foreign media',async()=>{
 const db=await getDb();await db.put('properties',property);
 for(const a of [asset('photo-a','image/heic'),asset('photo-b','image/png'),asset('photo-c','image/webp'),asset('foreign','image/jpeg','other'),asset('doc','application/pdf',pid,'document'),asset('video','video/mp4',pid,'video')])await db.put('mediaBlobs',a);
 const zip=await buildPropertyPhotosZip(property,'original',['photo-a','photo-c']);
 assert.equal(zip.count,2);assert.equal(zip.missing,0);assert.ok(zip.blob);
 const decoded=await JSZip.loadAsync(await zip.blob!.arrayBuffer());
 const files=Object.keys(decoded.files).filter(key=>!decoded.files[key].dir);
 assert.deepEqual(files,['01_Salon/01_Salon_1.heic','02_Mutfak/02_Mutfak_1.webp']);
 assert.equal(await decoded.file(files[0])!.async('string'),'photo-a');
 const empty=await buildPropertyPhotosZip(property,'original',[]);assert.equal(empty.count,0);
 const corrupt=await buildPropertyPhotosZip(property,'original',['foreign','doc']);assert.equal(corrupt.count,0);assert.equal(corrupt.missing,2);
});
test('bulk removes only selected matching photos atomically, reassigns cover and keeps other data',async()=>{
 const db=await getDb();
 assert.equal(await deletePropertyPhotos('wrong-office',pid,['photo-a']),0);
 assert.equal(await deletePropertyPhotos(agency,pid,['photo-a','doc','foreign','video','nonref']),1);
 const after=await db.get('properties',pid);
 assert.deepEqual(after?.photoRooms.map(r=>r.mediaIds),[['photo-b','foreign','doc'],['photo-c']]);assert.equal(after?.coverMediaId,'photo-b');
 assert.equal(await db.get('mediaBlobs','photo-a'),undefined);
 for(const id of ['photo-b','photo-c','foreign','doc','video'])assert.ok(await db.get('mediaBlobs',id));
 assert.equal(await deletePropertyPhotos(agency,pid,[]),0);
});
