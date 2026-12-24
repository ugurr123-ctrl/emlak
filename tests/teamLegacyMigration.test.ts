import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import type {AddressInfo} from 'node:net';
import {installCloudCRM} from '../server/cloud-crm';

test('additive team roles migration preserves existing members, pending invitations, and encrypted workspace',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mulkpro-legacy-role-')),crm=path.join(directory,'crm');fs.mkdirSync(crm);
 const key=crypto.randomBytes(32);fs.writeFileSync(path.join(crm,'workspace.key'),key,{mode:0o600});
 const db=new DatabaseSync(path.join(crm,'crm.sqlite'));
 const owner=crypto.randomUUID(),member=crypto.randomUUID(),pendingId=crypto.randomUUID(),pendingEmail='legacy-pending@example.invalid',code='764951',pass='legacy-role-password-123';
 const oldWorkspace={schema:2,records:{agencies:[{id:'agency_primary',agencyName:'LEGACY OFFICE'}],properties:[{id:'legacy-property',agencyId:'agency_primary',title:'LEGACY PROPERTY'}],owners:[],customers:[],appointments:[],quickNotes:[],savedFilters:[],drafts:[],mediaBlobs:[]}};
 db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,role TEXT NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE workspaces(user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,version INTEGER NOT NULL,iv BLOB NOT NULL,tag BLOB NOT NULL,ciphertext BLOB NOT NULL,updated INTEGER NOT NULL);
 CREATE TABLE office_memberships(owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,member_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,created INTEGER NOT NULL,PRIMARY KEY(owner_id,member_id),CHECK(owner_id<>member_id));
 CREATE TABLE office_invites(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE NOT NULL,owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,email TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);`);
 for(const [id,email,role] of [[owner,'legacy-owner@example.invalid','owner'],[member,'legacy-member@example.invalid','member']]){
  const salt=crypto.randomBytes(16).toString('hex');db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?)').run(id,email,role,salt,crypto.scryptSync(pass,salt,64).toString('hex'),Date.now());
 }
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(owner+':1'));const encrypted=Buffer.concat([cipher.update(Buffer.from(JSON.stringify(oldWorkspace))),cipher.final()]);
 db.prepare('INSERT INTO workspaces VALUES(?,?,?,?,?,?)').run(owner,1,iv,cipher.getAuthTag(),encrypted,Date.now());
 db.prepare('INSERT INTO office_memberships VALUES(?,?,?)').run(owner,member,Date.now());
 const hash=crypto.createHmac('sha256',key).update('office-invite-v2:'+pendingEmail+':'+code).digest('hex');
 db.prepare('INSERT INTO office_invites VALUES(?,?,?,?,?,0)').run(pendingId,hash,owner,pendingEmail,Date.now()+3600000);db.close();
 const app=express(),server=await new Promise<ReturnType<typeof app.listen>>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
 process.env.MULKPRO_CLOUD='1';process.env.MULKPRO_TEST_HTTP='1';process.env.MULKPRO_ORIGIN=base;
 installCloudCRM(app,directory);
 async function post(route:string,body:unknown,cookie?:string){
  const r=await fetch(base+'/api/cloud/'+route,{method:'POST',headers:{'Content-Type':'application/json',Origin:base,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
  assert.equal(r.status,200,await r.clone().text());return {r,data:await r.json() as any,cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 async function get(route:string,cookie:string,account?:string){
  const r=await fetch(base+'/api/cloud/'+route,{headers:{Cookie:cookie,...(account?{'X-MulkPro-Account':account,'X-MulkPro-Workspace':owner}:{})}});
  assert.equal(r.status,200,await r.clone().text());return r.json() as Promise<any>;
 }
 try{
  const a=await post('login',{email:'legacy-owner@example.invalid',password:pass}),b=await post('login',{email:'legacy-member@example.invalid',password:pass});
  assert.equal(b.data.account.offices[0].role,'editor');
  const listing=await get('office/members',a.cookie!);assert.equal(listing.members[0].role,'editor');assert.equal(listing.members[0].displayName,'');assert.equal(listing.members[0].photo,null);assert.equal(listing.invites[0].role,'editor');
  assert.deepEqual((await get('workspace',a.cookie!)).workspace,oldWorkspace);
  assert.equal((await get('workspace',b.cookie!,member)).workspace.records.properties[0].title,'LEGACY PROPERTY');
  const c=await post('register',{email:pendingEmail,password:pass,token:code});assert.equal(c.data.account.offices[0].role,'editor');
  assert.equal((await get('workspace/version',c.cookie!,c.data.account.id)).officeRole,'editor');
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));fs.rmSync(directory,{recursive:true,force:true});}
});
