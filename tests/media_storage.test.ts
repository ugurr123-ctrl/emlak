import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import type {MediaAssetRecord} from '../src/types/crm';
import {getDb,getMediaAsset,encodeMediaForStorage,decodeStoredMedia,saveMediaAsset,captureCloudWorkspace,replaceCloudWorkspace,createDefaultAgency} from '../src/db/indexedDb';
const asset:MediaAssetRecord={id:'legacy-image',agencyId:'qa-storage',propertyId:'property-qa',kind:'photo',fileName:'original.jpeg',mimeType:'image/jpeg',size:4,originalBlob:new Blob([new Uint8Array([1,2,3,4])],{type:'image/jpeg'}),thumbnailBlob:new Blob([new Uint8Array([5,6])],{type:'image/png'}),createdAt:'2026-12-24T00:00:00Z'};
test('byte format keeps original and thumbnail exactly, legacy blobs remain readable',async()=>{
  const stored=await encodeMediaForStorage(asset);
  assert.ok(stored.originalBlob instanceof ArrayBuffer);assert.ok(stored.thumbnailBlob instanceof ArrayBuffer);
  assert.equal(stored.thumbnailMimeType,'image/png');
  const decoded=decodeStoredMedia(stored);
  assert.equal(decoded.originalBlob.type,'image/jpeg');assert.equal(decoded.thumbnailBlob?.type,'image/png');
  assert.deepEqual(new Uint8Array(await decoded.originalBlob.arrayBuffer()),new Uint8Array([1,2,3,4]));
  assert.deepEqual(new Uint8Array(await decoded.thumbnailBlob!.arrayBuffer()),new Uint8Array([5,6]));
  assert.equal(decodeStoredMedia(asset).originalBlob,asset.originalBlob);
  assert.throws(()=>decodeStoredMedia({...stored,size:5}));
});
test('WebKit-compatible media store, legacy and binary rows sync through same workspace format',async()=>{
  const db=await getDb();await db.put('agencies',createDefaultAgency('qa-storage'));await db.put('mediaBlobs',asset);
  const newAsset=await saveMediaAsset({agencyId:'qa-storage',propertyId:'property-qa',kind:'document',file:new Blob(['abc'],{type:'application/pdf'}),fileName:'abc.pdf'});
  assert.ok((await db.get('mediaBlobs',newAsset.id))?.originalBlob instanceof ArrayBuffer);
  const snap=await captureCloudWorkspace();const media=snap.workspace.records.mediaBlobs;assert.equal(media.length,2);
  assert.ok(media.every(m=>!('originalBlob' in m)&&!('thumbnailBlob' in m)&&!('thumbnailMimeType' in m)));
  await replaceCloudWorkspace(snap.workspace,snap.blobs);
  assert.ok((await db.get('mediaBlobs',asset.id))?.originalBlob instanceof ArrayBuffer);
  const read=await getMediaAsset(asset.id);assert.deepEqual(new Uint8Array(await read!.originalBlob.arrayBuffer()),new Uint8Array([1,2,3,4]));assert.equal(read?.thumbnailBlob?.type,'image/png');assert.equal(await (await getMediaAsset(newAsset.id))?.originalBlob.text(),'abc');
  assert.deepEqual((await captureCloudWorkspace()).workspace,snap.workspace);
});
