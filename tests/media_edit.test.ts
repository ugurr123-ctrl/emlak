import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {getDb,commitPropertyMediaEdit,discardUnreferencedPropertyMedia} from '../src/db/indexedDb';
import type {PropertyRecord,MediaAssetRecord,PropertyDraftRecord} from '../src/types/crm';
const agencyId='media-edit-office',propertyId='media-edit-property',now=new Date().toISOString();
const record={id:propertyId,agencyId,title:'Original title',pricing:{listingPrice:100},photoRooms:[{id:'room',name:'Salon',mediaIds:['old']}],coverMediaId:'old',videoMediaIds:['vid'],deed:{documents:[{mediaId:'doc'}]},updatedAt:now} as unknown as PropertyRecord;
const media=(id:string,kind:MediaAssetRecord['kind']='photo',scope=agencyId):MediaAssetRecord=>({id,agencyId:scope,propertyId,kind,fileName:id+'.jpg',mimeType:'image/jpeg',size:1,originalBlob:new Blob(['a']),createdAt:now});
async function seed(){
 const db=await getDb();await db.put('properties',structuredClone(record));
 for(const a of [media('old'),media('new'),media('cancelled'),media('vid','video'),media('doc','document'),media('foreign','photo','other-office'),media('draft-photo')])await db.put('mediaBlobs',a);
 return db;
}
test('photo-only commit merges current non-media edits, normalizes cover, queues sync and removes only unreferenced scoped media',async()=>{
 const db=await seed();await db.put('properties',{...record,title:'Updated by coworker',pricing:{...record.pricing,listingPrice:250}});
 const after={photoRooms:[{...record.photoRooms[0],mediaIds:['new']}],videoMediaIds:['vid'],coverMediaId:'old'};
 await commitPropertyMediaEdit(agencyId,propertyId,record,after);
 const p=await db.get('properties',propertyId);assert.equal(p?.title,'Updated by coworker');assert.equal(p?.pricing.listingPrice,250);assert.equal(p?.coverMediaId,'new');
 assert.ok((await db.getAll('syncQueue')).some(q=>q.entityId===propertyId&&q.action==='upsert'));
 await discardUnreferencedPropertyMedia(agencyId,propertyId,['old','new','vid','doc','foreign']);
 assert.equal(await db.get('mediaBlobs','old'),undefined);
 for(const id of ['new','vid','doc','foreign'])assert.ok(await db.get('mediaBlobs',id));
});
test('stale and foreign/invalid new photo edit rejected without changing property',async()=>{
 const db=await seed();
 const stale={...record,photoRooms:[{...record.photoRooms[0],mediaIds:['new']}]};
 await assert.rejects(commitPropertyMediaEdit(agencyId,propertyId,stale,record),/başka bir cihazda/);
 for(const mid of ['missing','foreign','doc'])await assert.rejects(commitPropertyMediaEdit(agencyId,propertyId,record,{...record,photoRooms:[{...record.photoRooms[0],mediaIds:[mid]}]}),/yerel kasada/);
 await assert.rejects(commitPropertyMediaEdit('bad-office',propertyId,record,record),/mevcut değil/);
 assert.deepEqual((await db.get('properties',propertyId))?.photoRooms,record.photoRooms);
});
test('cancel cleanup never deletes saved old photo, drafts, other offices or documents',async()=>{
 const db=await seed();
 await db.put('drafts',{id:'draft',agencyId,mode:'detailed',currentStep:5,data:{id:propertyId,photoRooms:[{...record.photoRooms[0],mediaIds:['draft-photo']}]},updatedAt:now} as PropertyDraftRecord);
 assert.equal(await discardUnreferencedPropertyMedia(agencyId,propertyId,['old','draft-photo','cancelled','doc','foreign']),1);
 for(const mid of ['old','draft-photo','doc','foreign'])assert.ok(await db.get('mediaBlobs',mid));
 assert.equal(await db.get('mediaBlobs','cancelled'),undefined);
});
