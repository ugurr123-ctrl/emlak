import {test} from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {setAccountScope,getDb,loadAgencyWorkspace} from '../src/db/indexedDb';
import {syncWorkspace,cloudScopeId,isOfficeViewer,officeRole,markOfficeRoleReview,officeReviewPending,acceptOfficeRoleReview,type CloudAccount} from '../src/services/cloudSync';

test('viewer scope is separately cached and unknown staff roles fail closed',()=>{
 const base={id:'staff',email:'test@example.invalid',role:'member',workspaceId:'office'};
 const viewer:CloudAccount={...base,offices:[{id:'office',email:'office@example.invalid',role:'viewer'}]};
 const editor:CloudAccount={...base,offices:[{id:'office',email:'office@example.invalid',role:'editor'}]};
 assert.equal(officeRole(viewer),'viewer');assert.equal(officeRole(editor),'editor');
 assert(isOfficeViewer({...base,offices:[{id:'office',email:'office@example.invalid'}]}));
 assert.notEqual(cloudScopeId(viewer),cloudScopeId(editor));
});
test('empty viewer workspace opens, pulls latest records, writes no records to server',async()=>{
 const originalFetch=globalThis.fetch,storage=new Map<string,string>(),originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>storage.get(k)||null,setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)}});
 const viewer:CloudAccount={id:'test-viewer',email:'v@example.invalid',role:'member',workspaceId:'test-office',offices:[{id:'test-office',email:'owner@example.invalid',role:'viewer'}]};
 const editor={...viewer,offices:[{id:'test-office',email:'owner@example.invalid',role:'editor' as const}]};
 setAccountScope(cloudScopeId(viewer));
 let version=0;const calls:string[]=[];
 const snapshot={schema:2,records:{agencies:[{id:'agency_primary',agencyName:'Viewer fixture'}],properties:[{id:'p1',agencyId:'agency_primary',title:'Viewer fixture property',updatedAt:new Date().toISOString()}],owners:[],customers:[],appointments:[],quickNotes:[],savedFilters:[],drafts:[],mediaBlobs:[]}};
 globalThis.fetch=async(input,options)=>{const path=String(input);calls.push((options?.method||'GET')+' '+path);if(path.endsWith('/workspace/version'))return Response.json({version,officeRole:'viewer'});if(path.endsWith('/workspace'))return Response.json({version,workspace:version?snapshot:null});throw Error('Unexpected viewer upload '+path);};
 try{
   assert.equal((await syncWorkspace(viewer)).state,'synced');
   assert.equal((await loadAgencyWorkspace('agency_primary',false)).agencies.length,0);
   assert.equal(await (await getDb()).count('agencies'),0);
   version=1;assert.equal((await syncWorkspace(viewer)).state,'synced');
   assert.equal((await (await getDb()).get('properties','p1'))?.title,'Viewer fixture property');
   assert(calls.every(c=>c.startsWith('GET ')));
   markOfficeRoleReview(viewer);assert(officeReviewPending(editor));assert(!officeReviewPending(viewer));acceptOfficeRoleReview(editor);assert(!officeReviewPending(editor));
 }finally{globalThis.fetch=originalFetch;if(originalNavigator)Object.defineProperty(globalThis,'navigator',originalNavigator);if(originalStorage)Object.defineProperty(globalThis,'localStorage',originalStorage);else delete (globalThis as any).localStorage;}
});
