import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSahibindenListing,portalFieldsText,portalRichHtml} from '../src/services/sahibindenListing';
import type {PropertyRecord,AgencyProfile} from '../src/types/crm';
const property={
  category:'daire',transactionType:'satilik',status:'aktif',location:{city:'Kocaeli',district:'Darıca',neighborhood:'Bağlarbaşı',fullAddress:'PRIVATE FULL ADDRESS',isExactPrivate:true,lat:40.1,lng:29.1},
  roomCount:'2+1',grossSqm:100,netSqm:85,buildingAge:0,bathroomCount:1,balconyCount:0,heatingType:'yerden_isitma',furnished:'no',features:{Asansör:'no','Açık Otopark':'yes',Havuz:'unknown'},customFeatures:['Fiber','<script>','0531 000 00 00'],
  pricing:{listingPrice:4250000,minimumSalePrice:3900000,currency:'TRY',commissionRate:'PRIVATE COMMISSION'},deed:{deedStatus:'kat_mulkiyeti',creditEligible:'evet',occupancyPermit:'var',privateDeedNotes:'PRIVATE NOTE'},ownerName:'PRIVATE OWNER',ownerPhone:'05320000000',privateNotes:'PRIVATE INTERNAL',photoRooms:[{mediaIds:['p1','p2','p1']}],videoMediaIds:[]
} as unknown as PropertyRecord;
const agency={agencyName:'İsabet Gayrimenkul',phone:'05330000000',listingSignature:'PRIVATE SIGNATURE'} as AgencyProfile;
test('portal facts, missing fields, price and image count, and no private data',()=>{
  const p=buildSahibindenListing(property,agency);
  assert.match(p.title,/Darıca Bağlarbaşı 2\+1 Satılık Daire/);
  assert.match(p.description,/Yerden Isıtma/);
  assert.match(p.description,/İsabet Gayrimenkul/);
  assert.equal(p.groups.flatMap(g=>g.fields).find(f=>f.key==='price')?.value,'4250000');
  assert.equal(p.groups.flatMap(g=>g.fields).find(f=>f.key==='elevator')?.value,'Yok');
  assert.deepEqual(p.photoIds,['p1','p2']);assert.equal(p.publishable,true);
  const content=p.title+p.description+portalFieldsText(p.groups);
  for(const forbidden of ['PRIVATE','05320000000','05330000000','0531 000','3900000','Havuz','40.1','29.1'])assert.ok(!content.includes(forbidden),forbidden);
  const html=portalRichHtml(p.description);assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));
});
test('land excludes residential specs and missing facts stay empty',()=>{
  const r=buildSahibindenListing({...property,category:'arsa',status:'satildi',pricing:{...property.pricing,listingPrice:undefined},deed:{...property.deed,zoningStatus:'Konut imarlı'}},agency);
  assert.equal(r.publishable,false);assert.equal(r.groups.flatMap(g=>g.fields).some(f=>f.key==='rooms'),false);
  assert.equal(r.groups.flatMap(g=>g.fields).find(f=>f.key==='price')?.value,'');
  assert.match(portalFieldsText(r.groups),/Konut imarlı/);
});
