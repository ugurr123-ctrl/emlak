import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getMediaAsset,getDb} from '../src/db/indexedDb';
import {savePropertyPhotosToGallery,type GalleryBridge,PHOTO_GALLERY_MAX_BYTES} from '../src/services/galleryService';
import type {PropertyRecord,MediaAssetRecord} from '../src/types/crm';

const property={id:'gallery-p',agencyId:'gallery-agency',photoRooms:[{id:'room1',mediaIds:['a','b','foreign','doc','missing','other-agency','too-big']},{id:'room2',mediaIds:['a','c']}]} as unknown as PropertyRecord;
const binary=new Uint8Array(120003).map((_,i)=>i%251);
const asset=(id:string,options:Partial<MediaAssetRecord>={}):MediaAssetRecord=>({
  id,agencyId:property.agencyId,propertyId:property.id,kind:'photo',fileName:id+'.jpg',
  mimeType:'image/jpeg',size:binary.length,originalBlob:new Blob([binary],{type:'image/jpeg'}),createdAt:new Date().toISOString(),...options,
});
async function seed(){
 const db=await getDb();
 for(const row of [asset('a'),asset('b'),asset('c'),asset('foreign',{propertyId:'other-p'}),asset('doc',{kind:'document'}),asset('other-agency',{agencyId:'other-agency'}),asset('too-big',{originalBlob:new Blob([new Uint8Array(PHOTO_GALLERY_MAX_BYTES+1)])})]){
  await db.put('mediaBlobs',row);
 }
}
test('selected gallery saving is byte-exact, serial, deduplicated and excludes out-of-property IDs',async()=>{
 await seed();
 let permissionCalls=0,active=0,maxActive=0,calls=0;const progress:string[]=[];
 const bridge:GalleryBridge={authorize:async()=>{permissionCalls++;return {granted:true};},savePhoto:async req=>{
  active++;maxActive=Math.max(active,maxActive);calls++;
  assert.deepEqual(Buffer.from(req.dataBase64,'base64'),Buffer.from(binary));await new Promise(r=>setTimeout(r,5));active--;return {saved:true};
 }};
 const result=await savePropertyPhotosToGallery(property,['a','b','a','nonref'],(done,total)=>progress.push(done+'/'+total),bridge);
 assert.deepEqual(result,{saved:['a','b'],failed:[],denied:false});
 assert.equal(permissionCalls,1);assert.equal(calls,2);assert.equal(maxActive,1);assert.deepEqual(progress,['0/2','1/2','2/2']);
});
test('denied add-only authorization makes no save call; empty selection never prompts',async()=>{
 await seed();let calls=0;
 const bridge:GalleryBridge={authorize:async()=>{calls++;return {granted:false};},savePhoto:async()=>{throw Error('must not read or write');}};
 assert.deepEqual(await savePropertyPhotosToGallery(property,['a','b'],undefined,bridge),{saved:[],failed:['a','b'],denied:true});
 assert.deepEqual(await savePropertyPhotosToGallery(property,[],undefined,bridge),{saved:[],failed:[],denied:false});assert.equal(calls,1);
});
test('reports only native confirmations and failed IDs, excludes documents and other offices; preserves CRM assets',async()=>{
 await seed();let attempted=0;
 const bridge:GalleryBridge={authorize:async()=>({granted:true}),savePhoto:async()=>{attempted++;if(attempted===2)throw Error('native Photos rejected');return {saved:attempted!==3};}};
 const result=await savePropertyPhotosToGallery(property,undefined,undefined,bridge);
 assert.equal(attempted,3);assert.deepEqual(result,{saved:['a'],failed:['b','foreign','doc','missing','other-agency','too-big','c'],denied:false});
 const db=await getDb();assert.equal((await getMediaAsset('b'))?.originalBlob.size,binary.length);
});
test('native bridge is registered, requests only Photos add access and preserves image resource bytes',()=>{
 const swift=readFileSync('ios/App/App/AppDelegate.swift','utf8'),plist=readFileSync('ios/App/App/Info.plist','utf8');
 assert.match(swift,/registerPluginInstance\(MulkProGalleryPlugin\(\)\)/);
 assert.match(swift,/requestAuthorization\(for: \.addOnly\)/);
 assert.match(swift,/addResource\(with: \.photo, data: data, options: options\)/);
 assert.match(swift,/imageType\.conforms\(to: \.image\)/);
 assert.doesNotMatch(swift,/PHAsset\.fetchAssets|requestAuthorization\(for: \.readWrite\)/);
 assert.match(plist,/<key>NSPhotoLibraryAddUsageDescription<\/key>/);
});
