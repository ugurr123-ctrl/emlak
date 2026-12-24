import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assignPropertyAuthors} from '../server/property-attribution';
import {applyPropertyAttribution,creatorLabel,creatorOptions,UNKNOWN_CREATOR} from '../src/services/propertyAttribution';
import {filterProperties} from '../src/services/smartSearch';
import {EMPTY_FILTER_STATE} from '../src/constants/catalog';
import type {PropertyRecord} from '../src/types/crm';
const actor={id:'staff-1',email:'staff@example.invalid',name:'Deneme Çalışan'};
const previous=[{id:'legacy',title:'Old'},{id:'owner',createdByAccountId:'owner-1',createdByEmail:'owner@example.invalid'}];
test('author is server-authenticated on new properties and immutable on existing including legacy',()=>{
 const incoming=[{id:'legacy',createdByAccountId:'spoof'}, {id:'owner',title:'Edited',createdByAccountId:'staff-1'}, {id:'new',createdByEmail:'other@example.invalid'}];
 const changes=assignPropertyAuthors(incoming,previous,actor);assert.deepEqual(changes,[{id:'legacy'},{id:'owner',createdByAccountId:'owner-1',createdByEmail:'owner@example.invalid'},{id:'new',createdByAccountId:'staff-1',createdByEmail:'staff@example.invalid',createdByName:'Deneme Çalışan'}]);
 assert.ok(!Object.hasOwn(incoming[0],'createdByAccountId'));assert.equal(incoming[1].title,'Edited');
 assert.equal(assignPropertyAuthors(incoming,incoming.map(x=>({...x})),actor).length,0);
});
test('author update merges metadata without replacing current property edits',()=>{
 const record={id:'new',title:'edited during network request',createdByEmail:'old@example.invalid'};const updated=applyPropertyAttribution(record,{id:'new',createdByAccountId:'staff-1',createdByEmail:actor.email,createdByName:actor.name});
 assert.equal(updated.title,record.title);assert.equal(updated.createdByEmail,actor.email);assert.equal(record.createdByEmail,'old@example.invalid');assert.equal(creatorLabel(updated),'Deneme Çalışan');
});
test('creator filters combine with existing criteria and group by immutable account id',()=>{
 const common={category:'daire',transactionType:'satilik',status:'aktif',location:{city:'Kocaeli',district:'Darıca',neighborhood:'Test'},pricing:{listingPrice:1000000},features:{},customFeatures:[],createdAt:'2026-12-24',updatedAt:'2026-12-24'};
 const records=[{...common,id:'a',createdByAccountId:'staff-1',createdByEmail:actor.email,createdByName:actor.name},{...common,id:'b',createdByAccountId:'owner-1',createdByEmail:'owner@example.invalid'},{...common,id:'c'}] as unknown as PropertyRecord[];
 assert.equal(creatorOptions(records).length,3);assert.equal(creatorOptions(records).find(x=>x.id===UNKNOWN_CREATOR)?.count,1);
 for(const [id,expected] of [['staff-1','a'],['owner-1','b'],[UNKNOWN_CREATOR,'c']])assert.deepEqual(filterProperties(records,'',{...EMPTY_FILTER_STATE,createdByAccountId:id}).items.map(p=>p.id),[expected]);
 assert.equal(filterProperties(records,'',{...EMPTY_FILTER_STATE,createdByAccountId:'staff-1',city:'İstanbul'}).items.length,0);
});
