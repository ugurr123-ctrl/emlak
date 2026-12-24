import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {getMediaAsset,getDb,createDefaultAgency,loadAgencyWorkspace} from '../src/db/indexedDb';
import {evaluateMatch} from '../src/services/matchingEngine';
import {generateOfflineListing} from '../src/services/listingGenerator';
import {parseSmartQuery} from '../src/services/smartSearch';
import {buildShareDescription,buildShareTitle,DEFAULT_SHARE_OPTIONS,restoreFromBackupJson} from '../src/services/exportService';
import type {PropertyRecord,CustomerRecord} from '../src/types/crm';

const now = new Date().toISOString();
const property = {
 id:'p-qa1',agencyId:'agency-qa1',advisorId:'qa',portfolioNo:'QA1',title:'QA PORTFÖY',
 category:'daire',transactionType:'satilik',status:'aktif',roomCount:'3+1',netSqm:100,
 location:{city:'Kocaeli',district:'Darıca',neighborhood:'QA',street:'',fullAddress:'PRIVATE_ADDRESS',isExactPrivate:true},
 pricing:{listingPrice:4500000,currency:'TRY',priceHistory:[],negotiable:'bilinmiyor'},
 features:{Asansör:'yes'},customFeatures:[],photoRooms:[],deed:{documents:[],deedStatus:'bilinmiyor'},
 ownerPhone:'PRIVATE_PHONE',shortNote:'PRIVATE_NOTE',privateNotes:'PRIVATE_NOTE',createdAt:now,updatedAt:now,
} as unknown as PropertyRecord;
const customer = {
 id:'c-qa1',agencyId:property.agencyId,customerType:'alici',transactionPreference:'satilik',
 currency:'TRY',minBudget:4000000,maxBudget:5000000,desiredCategories:['daire'],desiredRegions:['Darıca'],
 desiredRooms:['3+1'],mandatoryFeatures:['Asansör'],preferredFeatures:[],minSqm:90,maxSqm:150,
} as unknown as CustomerRecord;

test('exact match and incorrect currency, area, rooms, agency, features',()=>{
 assert.equal(evaluateMatch(property,customer)?.score,100);
 for (const c of [
 {...customer,currency:'EUR'}, {...customer,desiredRooms:['2+1']}, {...customer,maxSqm:80},
 {...customer,maxBudget:4400000}, {...customer,mandatoryFeatures:['Havuz']},
 ] as CustomerRecord[]) {
  const candidate=evaluateMatch(property,c);
  assert.ok(candidate===null || (!candidate.isExactMandatoryMatch && candidate.score<75));
 }
 assert.equal(evaluateMatch(property,{...customer,agencyId:'other'}),null);
 assert.equal(evaluateMatch({...property,status:'satildi'},customer),null);
});
test('listing HTML escapes user text and never includes internal notes',()=>{
 const agency={...createDefaultAgency(property.agencyId),agencyName:'<script>QA</script>'};
 const result=generateOfflineListing(property,agency,'profesyonel');
 assert.ok(!result.coloredHtml.includes('<script>'));
 assert.ok(result.coloredHtml.includes('&lt;script&gt;QA'));
 assert.ok(!result.description.includes('PRIVATE_NOTE'));
 assert.ok(!result.description.includes('PRIVATE_PHONE'));
});
test('sharing hides deselected location/features and private notes',()=>{
 const opts={...DEFAULT_SHARE_OPTIONS,includeFeatures:false,includePrice:false,locationMode:'none' as const,includeAgencyBranding:false};
 const text=buildShareTitle(property,opts)+' '+buildShareDescription(property,opts);
 for (const val of ['Darıca','4500000','Asansör','PRIVATE_']) assert.ok(!text.includes(val),text);
});
test('Turkish natural language query',()=>{
 const parsed=parseSmartQuery('Darıca 3+1 8 milyona kadar asansörlü');
 assert.equal(parsed.maxPrice,8000000);assert.equal(parsed.roomCount,'3+1');assert.ok(parsed.matchedFeatures.includes('Asansör'));assert.ok(parsed.locationTokens.includes('darica'));
});
test('complete backup restores original media, rejects invalid input and cross-office collisions atomically',async()=>{
 const db=await getDb();
 const target='agency-qa-restored';const agency=createDefaultAgency(property.agencyId);
 const payload={version:2,agencyId:property.agencyId,agency,properties:[property],media:[{
  id:'m-qa1',agencyId:property.agencyId,propertyId:property.id,kind:'document',fileName:'test.txt',mimeType:'text/plain',
  size:3,createdAt:now,originalData:'data:text/plain;base64,YWJj'
 }]};
 const file=(obj:unknown)=>new File([JSON.stringify(obj)],'test.json',{type:'application/json'});
 const count=await restoreFromBackupJson(file(payload),target);
 assert.equal(count.properties,1);assert.equal(count.media,1);
 assert.equal((await db.get('properties',property.id))?.agencyId,target);
 assert.equal(await (await getMediaAsset('m-qa1'))?.originalBlob.text(),'abc');
 const other='agency-other';
 await assert.rejects(()=>restoreFromBackupJson(file(payload),other));
 assert.equal(await db.get('agencies',other),undefined);
 assert.equal((await db.get('properties',property.id))?.agencyId,target);
 await assert.rejects(()=>restoreFromBackupJson(file({...payload,media:[{...payload.media[0],originalData:'https://example.invalid/private'}]}),target));
 assert.equal(await (await getMediaAsset('m-qa1'))?.originalBlob.text(),'abc');
 assert.equal((await loadAgencyWorkspace(target)).properties.length,1);
});
