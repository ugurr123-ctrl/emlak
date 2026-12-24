import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {allowedCRMPath,nativeCRMRequest,blobBase64} from '../src/services/nativePlatform';
import {digestSHA256,secureUUID} from '../src/services/secureDigest';
import {reminderSchedule} from '../src/services/nativeReminders';
test('native CRM bridge confines requests to exact first-party paths',async()=>{
 for(const valid of ['/api/cloud/status','/api/cloud/login','/api/cloud/workspace/version','/api/cloud/media/'+'a'.repeat(64),'/api/cloud/office/members/11111111-1111-1111-1111-111111111111','/api/cloud/office/join','/api/cloud/office/members/11111111-1111-1111-1111-111111111111/role','/api/cloud/office/invites/11111111-1111-1111-1111-111111111111/role','/api/cloud/office/members/11111111-1111-1111-1111-111111111111/profile'])assert(allowedCRMPath(valid),valid);
 for(const bad of ['https://evil.invalid/api/cloud/status','//evil.invalid/api/cloud/status','/api/cloud/status?https://evil.invalid','/api/cloud/../status','/api/cloud/status#foo','/api/cloud/media/missing/../../x','/api/push/reminders','/api/cloud/status\n'])assert(!allowedCRMPath(bad),bad);
 let called=false;
 await assert.rejects(nativeCRMRequest('https://evil.invalid/',{}, {request:async()=>{called=true;return {status:200,contentType:'text/plain'};}}));
 assert(!called);
});
test('native transport forwards JSON and approved workspace headers, never cookie or host',async()=>{
 const result=await nativeCRMRequest('/api/cloud/workspace',{method:'PUT',headers:{'Content-Type':'application/json','X-MulkPro-Account':'account-id','X-MulkPro-Workspace':'office-id','Cookie':'unsafe','Origin':'https://evil.invalid',Host:'evil.invalid'},body:JSON.stringify({baseVersion:12})},{request:async req=>{
  assert.deepEqual(req,{path:'/api/cloud/workspace',method:'PUT',headers:{'content-type':'application/json','x-mulkpro-account':'account-id','x-mulkpro-workspace':'office-id'},bodyText:'{"baseVersion":12}'});
  return {status:409,contentType:'application/json',bodyText:'{"error":"Conflict"}'};
 }});
 assert.equal(result.status,409);assert.deepEqual(await result.json(),{error:'Conflict'});assert.equal(result.headers.get('Set-Cookie'),null);
});
test('native binary roundtrip preserves byte-exact media across base64 chunk boundaries',async()=>{
 const bytes=new Uint8Array(200003).map((_,i)=>i%256);const blob=new Blob([bytes]);const expected=Buffer.from(bytes).toString('base64');
 assert.equal(await blobBase64(blob),expected);
 const result=await nativeCRMRequest('/api/cloud/media/'+'a'.repeat(64),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:blob},{request:async req=>{assert.equal(req.bodyBase64,expected);return {status:200,contentType:'application/octet-stream',bodyBase64:expected};}});
 assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes);
});
test('digest matches server SHA256 and UUID format',async()=>{
 const data=new TextEncoder().encode('MülkPro sentetik fotoğraf');
 assert.equal(Buffer.from(await digestSHA256(data)).toString('hex'),createHash('sha256').update(data).digest('hex'));
 assert.match(secureUUID(),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
test('native reminders schedule earliest 60 future events and omit private names/locations',()=>{
 const now=new Date('2030-01-01T12:00:00Z').getTime(),a:any=Array.from({length:65},(_,i)=>({id:'appt-'+i,dateTime:new Date(now+(i+1)*60000+60*60000).toISOString(),type:'randevu',reminderMinutesBefore:30,title:'PRIVATE NAME',locationNote:'PRIVATE ADDRESS'}));
 a.push({id:'past',dateTime:new Date(now-5000).toISOString(),type:'randevu',reminderMinutesBefore:30});
 a.push({id:'completed',dateTime:new Date(now+5000000).toISOString(),completed:true,type:'randevu'});
 const notifications=reminderSchedule(a,'tr',now);
 assert.equal(notifications.length,60);assert.equal(new Set(notifications.map(n=>n.id)).size,60);assert(!JSON.stringify(notifications).includes('PRIVATE'));assert(notifications.every(n=>n.schedule?.at&&Number(n.schedule.at)>now));
});
