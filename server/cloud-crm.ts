import {assignPropertyAuthors} from './property-attribution.ts';
import express, {type Request, type Response, type NextFunction} from 'express';
import {DatabaseSync} from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const hash = (v: string) => crypto.createHash('sha256').update(v).digest('hex');
const random = () => crypto.randomBytes(32).toString('base64url');
const stores = ['agencies','properties','owners','customers','appointments','quickNotes','savedFilters','drafts','mediaBlobs'] as const;
const maxBytes = 16 * 1024 * 1024;
const maxMedia = 128 * 1024 * 1024;
type OfficeRole='viewer'|'editor';
const isOfficeRole=(r:unknown):r is OfficeRole=>r==='viewer'||r==='editor';
const digestOK=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
type Account = {id:string;email:string;role:string;password_hash:string;salt:string};
interface Workspace {schema:2;records:Record<string,unknown[]>}
function isWorkspace(value:unknown):value is Workspace {
  if (!value || typeof value !== 'object') return false;
  const x=value as Workspace;
  if (x.schema!==2 || !x.records || Object.keys(x.records).some(k=>!stores.includes(k as typeof stores[number]))) return false;
  if (stores.some(k=>!Array.isArray(x.records[k])||x.records[k].length>50000)) return false;
  const agencyIds = new Set((x.records.agencies as any[]).map(a=>a?.id));
  return stores.every(k=>{
    const ids=new Set<string>();
    return (x.records[k] as any[]).every(r=>{
      if (!r||typeof r!=='object'||typeof r.id!=='string'||!r.id||r.id.length>160||ids.has(r.id))return false;
      ids.add(r.id);
      if(k!=='agencies'&&!agencyIds.has(r.agencyId))return false;
      if(k==='mediaBlobs'&&(!digestOK(r.originalRef)||(r.thumbnailRef!==undefined&&!digestOK(r.thumbnailRef))||!Number.isSafeInteger(r.size)||r.size<0||r.size>maxMedia))return false;
      return true;
    });
  });
}
function emailNorm(value:unknown) {
  return typeof value==='string' && value.trim().length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? value.trim().toLowerCase() : '';
}
function passwordOK(p:unknown):p is string {return typeof p==='string'&&p.length>=12&&p.length<=128;}
function equal(a:string,b:string){const aa=Buffer.from(a);const bb=Buffer.from(b);return aa.length===bb.length&&crypto.timingSafeEqual(aa,bb);}
function makeError(res:Response,status:number,error:string){return res.status(status).json({error});}

export function installCloudCRM(app:express.Express,dataDir:string){
  const enabled=process.env.MULKPRO_CLOUD==='1';
  if(!enabled){app.get('/api/cloud/status',(_req,res)=>res.set('Cache-Control','no-store').json({enabled:false}));return;}
  const origin=new URL(process.env.MULKPRO_ORIGIN||'');
  const secure=origin.protocol==='https:';
  if(!secure&&!(process.env.MULKPRO_TEST_HTTP==='1'&&['127.0.0.1','localhost'].includes(origin.hostname)))throw Error('MülkPro cloud requires HTTPS origin');
  // Permit explicitly configured HTTPS aliases so previously installed iOS
  // builds remain usable when the browser moves to a new hostname.
  const allowedOrigins=new Set([origin.origin]);
  for(const raw of (process.env.MULKPRO_ORIGIN_ALIASES||'').split(',').map(s=>s.trim()).filter(Boolean)){
    const alias=new URL(raw);
    if(alias.protocol!=='https:'||alias.origin!==raw||alias.username||alias.password)throw Error('MülkPro origin aliases must be exact HTTPS origins');
    allowedOrigins.add(alias.origin);
  }
  const cookieName=secure?'__Host-mulkpro_session':'mulkpro_test_session';
  app.use((_req,res,next)=>{
    res.set('X-Content-Type-Options','nosniff');
    res.set('Referrer-Policy','strict-origin-when-cross-origin');
    res.set('Content-Security-Policy',"frame-ancestors 'none'");
    if(secure)res.set('Strict-Transport-Security','max-age=31536000');
    next();
  });
  const directory=path.join(dataDir,'crm');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const dbPath=path.join(directory,'crm.sqlite');
  const keyPath=path.join(directory,'workspace.key');
  if(!fs.existsSync(keyPath)){
    if(fs.existsSync(dbPath))throw Error('Workspace key missing: restore it from backup before starting');
    fs.writeFileSync(keyPath,crypto.randomBytes(32),{flag:'wx',mode:0o600});
  }
  const key=fs.readFileSync(keyPath);if(key.length!==32)throw Error('Invalid workspace key');
  const db=new DatabaseSync(dbPath);
  fs.chmodSync(dbPath,0o600);
  db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,role TEXT NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS workspaces(user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,version INTEGER NOT NULL,iv BLOB NOT NULL,tag BLOB NOT NULL,ciphertext BLOB NOT NULL,updated INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS workspace_history(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,version INTEGER NOT NULL,iv BLOB NOT NULL,tag BLOB NOT NULL,ciphertext BLOB NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(user_id,version));
  CREATE TABLE IF NOT EXISTS media_objects(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,digest TEXT NOT NULL,size INTEGER NOT NULL,iv BLOB NOT NULL,tag BLOB NOT NULL,ciphertext BLOB NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(user_id,digest));
  CREATE TABLE IF NOT EXISTS invites(token_hash TEXT PRIMARY KEY,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS office_memberships(owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,member_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,created INTEGER NOT NULL,PRIMARY KEY(owner_id,member_id),CHECK(owner_id<>member_id));
  CREATE TABLE IF NOT EXISTS office_invites(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE NOT NULL,owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,email TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS office_invite_attempts(email_key TEXT PRIMARY KEY,failures INTEGER NOT NULL,expires INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS office_member_idx ON office_memberships(member_id);
  CREATE INDEX IF NOT EXISTS office_invite_idx ON office_invites(owner_id,expires);`);
  // Legacy grants implicitly allowed editing. Preserve that access exactly; all new grants receive an explicit role.
  for(const table of ['office_memberships','office_invites'] as const){
    const columns=db.prepare(`PRAGMA table_info(${table})`).all() as {name:string}[];
    if(!columns.some(c=>c.name==='office_role'))db.exec(`ALTER TABLE ${table} ADD COLUMN office_role TEXT NOT NULL DEFAULT 'editor' CHECK(office_role IN ('viewer','editor'))`);
  }
  const memberColumns = db.prepare('PRAGMA table_info(office_memberships)').all() as {name:string}[];
  if(!memberColumns.some(c=>c.name==='display_name'))db.exec("ALTER TABLE office_memberships ADD COLUMN display_name TEXT NOT NULL DEFAULT ''");
  if(!memberColumns.some(c=>c.name==='photo_blob'))db.exec('ALTER TABLE office_memberships ADD COLUMN photo_blob BLOB');
  const now=()=>Date.now();
  const cookieOptions={httpOnly:true,secure,sameSite:'strict' as const,path:'/',maxAge:7*86400000};
  const router=express.Router();
  router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  function sameOrigin(req:Request,res:Response,next:NextFunction){
    if(!['GET','HEAD'].includes(req.method)&&!allowedOrigins.has(req.get('origin')||''))return void makeError(res,403,'İstek kaynağı geçersiz.');
    next();
  }
  router.use(sameOrigin);
  const attempts=new Map<string,{count:number;until:number}>();
  function rate(req:Request,res:Response,next:NextFunction){
    const at=now(),id=req.ip||'unknown';let v=attempts.get(id);
    if(!v||v.until<=at){if(attempts.size>10000)for(const [k,r] of attempts)if(r.until<=at)attempts.delete(k);if(attempts.size>10000)return void makeError(res,429,'Daha sonra deneyin.');v={count:0,until:at+15*60000};attempts.set(id,v);}
    if(++v.count>15)return void makeError(res,429,'Çok fazla giriş denemesi. Daha sonra deneyin.');
    next();
  }
  function sessionToken(req:Request) {
    const c=(req.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='));
    const val=c?.slice(cookieName.length+1)||'';return /^[A-Za-z0-9_-]{43}$/.test(val)?val:'';
  }
  function getAccount(req:Request):Account|undefined{
    const token=sessionToken(req);if(!token)return;
    return db.prepare('SELECT a.* FROM accounts a JOIN sessions s ON s.user_id=a.id WHERE s.token_hash=? AND s.expires>?').get(hash(token),now()) as unknown as Account|undefined;
  }
  function requireAccount(req:Request,res:Response,next:NextFunction){
    const acc=getAccount(req);if(!acc)return void makeError(res,401,'Oturum açın.');
    res.locals.account=acc;next();
  }
  function publicAccount(acc:Account){
    const offices=db.prepare('SELECT o.owner_id AS id,a.email,o.office_role AS role FROM office_memberships o JOIN accounts a ON a.id=o.owner_id WHERE o.member_id=? ORDER BY o.created,o.owner_id').all(acc.id);
    return {id:acc.id,email:acc.email,role:acc.role,offices};
  }
  function requireWorkspace(req:Request,res:Response,next:NextFunction){
    requireAccount(req,res,()=>{
      const acc=res.locals.account as Account,claimed=req.get('x-mulkpro-account'),workspace=req.get('x-mulkpro-workspace')||acc.id;
      if(claimed&&claimed!==acc.id)return void makeError(res,401,'Bu oturum başka hesaba ait. Yeniden giriş yapın.');
      const membership=workspace===acc.id?undefined:db.prepare('SELECT office_role FROM office_memberships WHERE owner_id=? AND member_id=?').get(workspace,acc.id) as {office_role:OfficeRole}|undefined;
      if(workspace!==acc.id&&(!claimed||!membership||!isOfficeRole(membership.office_role)))return void makeError(res,403,'Bu ofise erişiminiz yok.');
      res.locals.workspaceId=workspace;res.locals.officeStaff=workspace!==acc.id;res.locals.officeRole=membership?.office_role||'owner';next();
    });
  }
  function ownerOnly(req:Request,res:Response,next:NextFunction){
    requireWorkspace(req,res,()=>{if(res.locals.officeStaff)return void makeError(res,403,'Bu işlem ofis yöneticisine aittir.');next();});
  }
  function requireEditor(req:Request,res:Response,next:NextFunction){
    requireWorkspace(req,res,()=>{if(res.locals.officeRole==='viewer')return void makeError(res,403,'Yalnızca görüntüleme yetkiniz var. Kayıt değiştiremezsiniz.');next();});
  }
  const sixDigits=(token:string)=>/^\d{6}$/.test(token);
  const officeTokenHash=(token:string,email:string)=>sixDigits(token)?crypto.createHmac('sha256',key).update('office-invite-v2:'+email+':'+token).digest('hex'):hash(token);
  const inviteEmailKey=(email:string)=>crypto.createHmac('sha256',key).update('office-attempt-v2:'+email).digest('hex');
  function inviteLocked(email:string){
    db.prepare('DELETE FROM office_invite_attempts WHERE expires<=?').run(now());
    const entry=db.prepare('SELECT failures,expires FROM office_invite_attempts WHERE email_key=?').get(inviteEmailKey(email)) as {failures:number,expires:number}|undefined;
    return entry?entry.expires>now()&&entry.failures>=5:Number((db.prepare('SELECT count(*) AS n FROM office_invite_attempts').get() as any).n)>=10000;
  }
  function inviteFailed(email:string){
    const at=now();
    db.prepare('DELETE FROM office_invite_attempts WHERE expires<=?').run(at);
    if(Number((db.prepare('SELECT count(*) AS n FROM office_invite_attempts').get() as any).n)>=10000)return;
    db.prepare('INSERT INTO office_invite_attempts VALUES(?,1,?) ON CONFLICT(email_key) DO UPDATE SET failures=failures+1').run(inviteEmailKey(email),at+3600000);
  }
  function officeInvite(token:string,email:string){return db.prepare('SELECT id,owner_id,office_role FROM office_invites WHERE token_hash=? AND email=? AND expires>? AND used=0').get(officeTokenHash(token,email),email,now()) as {id:string;owner_id:string;office_role:OfficeRole}|undefined;}

  function acceptOffice(invite:{id:string;owner_id:string;office_role:OfficeRole},memberId:string){
    if(invite.owner_id===memberId)throw Error('own office');
    if(Number((db.prepare('SELECT count(*) AS n FROM office_memberships WHERE owner_id=?').get(invite.owner_id) as any).n)>=100&&!db.prepare('SELECT 1 FROM office_memberships WHERE owner_id=? AND member_id=?').get(invite.owner_id,memberId))throw Error('office full');
    // Re-read the owner's current choice inside this transaction: registration performs async password hashing.
    const fresh=db.prepare('SELECT office_role FROM office_invites WHERE id=? AND owner_id=? AND expires>? AND used=0').get(invite.id,invite.owner_id,now()) as {office_role:OfficeRole}|undefined;
    if(!fresh||!isOfficeRole(fresh.office_role)||Number(db.prepare('UPDATE office_invites SET used=1 WHERE id=? AND expires>? AND used=0').run(invite.id,now()).changes)!==1)throw Error('invite consumed');
    db.prepare('INSERT OR IGNORE INTO office_memberships(owner_id,member_id,created,office_role) VALUES(?,?,?,?)').run(invite.owner_id,memberId,now(),fresh.office_role);
  }
  function issueSession(acc:Account,res:Response){
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(now());
    const token=random();db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token),acc.id,now()+7*86400000);
    res.cookie(cookieName,token,cookieOptions);
    res.json({account:publicAccount(acc)});
  }
  const count=()=>Number((db.prepare('SELECT count(*) AS n FROM accounts').get() as any).n);
  const setupToken=process.env.MULKPRO_SETUP_TOKEN||'';
  router.get('/status',(req,res)=>{const acc=getAccount(req);res.json({enabled:true,setupAvailable:count()===0&&setupToken.length>=32,account:acc?publicAccount(acc):null});});
  router.post('/register',rate,express.json({limit:'8kb'}),async(req,res)=>{
    const email=emailNorm(req.body?.email),password=req.body?.password,token=typeof req.body?.token==='string'?req.body.token:'';
    if(!email||!passwordOK(password)||(!sixDigits(token)&&(token.length<32||token.length>128)))return makeError(res,400,'E-posta, en az 12 karakterli şifre ve davet kodu gerekli.');
    if(sixDigits(token)&&inviteLocked(email))return makeError(res,429,'Çok fazla davet kodu denemesi. Daha sonra tekrar deneyin.');
    const first=count()===0&&setupToken.length>=32&&equal(token,setupToken);
    const shared=!first?officeInvite(token,email):undefined;
    if(sixDigits(token)&&!shared){inviteFailed(email);return makeError(res,403,'Davet kodu geçersiz veya süresi dolmuş.');}
    if(!first&&!shared&&!db.prepare('SELECT 1 FROM invites WHERE token_hash=? AND expires>? AND used=0').get(hash(token),now()))return makeError(res,403,'Kurulum/davet kodu geçersiz.');
    try{
      const salt=crypto.randomBytes(16).toString('hex');
      const derived=await scrypt(password,salt,64) as Buffer;
      const acc={id:crypto.randomUUID(),email,role:first?'owner':'member',salt,password_hash:derived.toString('hex')};
      db.exec('BEGIN IMMEDIATE');
      try{
        if(first&&count()!==0)throw Error('setup consumed');
        if(!first&&!shared&&Number(db.prepare('UPDATE invites SET used=1 WHERE token_hash=? AND expires>? AND used=0').run(hash(token),now()).changes)!==1)throw Error('invite consumed');
        db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?,?)').run(acc.id,acc.email,acc.role,acc.salt,acc.password_hash,now());
        if(shared){acceptOffice(shared,acc.id);db.prepare('DELETE FROM office_invite_attempts WHERE email_key=?').run(inviteEmailKey(email));}
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');return makeError(res,409,'Hesap oluşturulamadı veya kod kullanıldı.');}
      issueSession(acc,res);
    }catch{makeError(res,500,'Hesap oluşturulamadı.');}
  });
  router.post('/login',rate,express.json({limit:'8kb'}),async(req,res)=>{
    const email=emailNorm(req.body?.email),password=req.body?.password;
    if(!email||!passwordOK(password))return makeError(res,401,'E-posta veya şifre yanlış.');
    const acc=db.prepare('SELECT * FROM accounts WHERE email=?').get(email) as unknown as Account|undefined;
    const derived=await scrypt(password,acc?.salt||'00000000000000000000000000000000',64) as Buffer;
    if(!acc||!equal(derived.toString('hex'),acc.password_hash))return makeError(res,401,'E-posta veya şifre yanlış.');
    issueSession(acc,res);
  });
  router.post('/logout',(req,res)=>{const token=sessionToken(req);if(token)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token));res.clearCookie(cookieName,{path:'/',secure,sameSite:'strict',httpOnly:true});res.json({ok:true});});
  router.post('/invite',ownerOnly,(req,res)=>{
    if(res.locals.account.role!=='owner')return makeError(res,403,'Yalnızca kurucu davet oluşturabilir.');
    const token=random();db.prepare('INSERT INTO invites VALUES (?,?,0)').run(hash(token),now()+86400000);res.json({token,expiresInHours:24});
  });
  const avatarMax=48*1024;
  function decodeAvatar(value:unknown):Buffer|null|undefined{
    if(value===null)return null;
    if(typeof value!=='string')return undefined;
    const match=/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if(!match||match[1].length>Math.ceil(avatarMax/3)*4)return undefined;
    const bytes=Buffer.from(match[1],'base64');
    if(bytes.length<16||bytes.length>avatarMax||bytes.toString('base64')!==match[1]||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[bytes.length-2]!==0xff||bytes[bytes.length-1]!==0xd9)return undefined;
    // Check actual JPEG frame dimensions, not only its extension or declared MIME.
    let offset=2,validFrame=false;
    while(offset+3<bytes.length){
      if(bytes[offset++]!==0xff)return undefined;
      while(offset<bytes.length&&bytes[offset]===0xff)offset++;
      const marker=bytes[offset++];
      if(marker===0xda){return validFrame?bytes:undefined;}
      if(marker===0xd9||marker===0xd8||marker===0x00||offset+2>bytes.length)return undefined;
      const len=bytes.readUInt16BE(offset);if(len<2||offset+len>bytes.length)return undefined;
      if([0xc0,0xc1,0xc2].includes(marker)){
        if(validFrame||len<8)return undefined;
        const h=bytes.readUInt16BE(offset+3),w=bytes.readUInt16BE(offset+5);
        if(w<1||h<1||w>256||h>256)return undefined;
        validFrame=true;
      }
      offset+=len;
    }
    return undefined;
  }
  function sealAvatar(owner:string,member:string,photo:Buffer){
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(owner+':office-avatar:'+member));
    const encrypted=Buffer.concat([cipher.update(photo),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
  }
  function openAvatar(owner:string,member:string,raw:Uint8Array|null){
    if(!raw)return null;
    try{const bytes=Buffer.from(raw),d=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAAD(Buffer.from(owner+':office-avatar:'+member));d.setAuthTag(bytes.subarray(12,28));return 'data:image/jpeg;base64,'+Buffer.concat([d.update(bytes.subarray(28)),d.final()]).toString('base64');}catch{return null;}
  }
  router.get('/office/members',ownerOnly,(_req,res)=>{
    const id=res.locals.account.id;
    const rows=db.prepare('SELECT a.id,a.email,m.created,m.office_role AS role,m.display_name AS displayName,m.photo_blob FROM office_memberships m JOIN accounts a ON a.id=m.member_id WHERE m.owner_id=? ORDER BY m.created').all(id) as unknown as {id:string;email:string;created:number;role:OfficeRole;displayName:string;photo_blob:Uint8Array|null}[];
    const members=rows.map(({photo_blob,...m})=>({...m,photo:openAvatar(id,m.id,photo_blob)}));
    const invites=db.prepare('SELECT id,email,expires,office_role AS role FROM office_invites WHERE owner_id=? AND used=0 AND expires>? ORDER BY expires').all(id,now());
    res.json({members,invites});
  });
  router.post('/office/invite',express.json({limit:'8kb'}),ownerOnly,(req,res)=>{
    const acc=res.locals.account as Account,email=emailNorm(req.body?.email),role=req.body?.role===undefined?'viewer':req.body.role;
    if(!isOfficeRole(role))return makeError(res,400,'Geçerli bir çalışan yetkisi seçin.');
    if(!email||email===acc.email)return makeError(res,400,'Çalışanın farklı e-posta adresini girin.');
    if(db.prepare('SELECT 1 FROM office_memberships m JOIN accounts a ON m.member_id=a.id WHERE m.owner_id=? AND a.email=?').get(acc.id,email))return makeError(res,409,'Bu çalışan zaten ofis üyesi.');
    const row=getRow(acc.id);
    if(!row||!decrypt(row,acc.id).records.agencies?.length)return makeError(res,409,'Önce ofis kayıtlarınızı sunucuya eşitleyin.');
    if(Number((db.prepare('SELECT count(*) AS n FROM office_memberships WHERE owner_id=?').get(acc.id) as any).n)>=100)return makeError(res,409,'Ofis çalışan sınırı 100 kişi.');
    let token='';const expires=now()+24*3600000;
    db.exec('BEGIN IMMEDIATE');try{
      db.prepare('DELETE FROM office_invites WHERE owner_id=? AND (email=? OR expires<=?)').run(acc.id,email,now());
      if(Number((db.prepare('SELECT count(*) AS n FROM office_invites WHERE owner_id=? AND used=0 AND expires>?').get(acc.id,now()) as any).n)>=100){db.exec('ROLLBACK');return makeError(res,429,'Bekleyen davet sınırına ulaşıldı.');}
      for(let i=0;i<25;i++){const candidate=String(crypto.randomInt(0,1000000)).padStart(6,'0');if(!db.prepare('SELECT 1 FROM office_invites WHERE token_hash=?').get(officeTokenHash(candidate,email))){token=candidate;break;}}
      if(!token)throw Error('code collision');
      db.prepare('INSERT INTO office_invites(id,token_hash,owner_id,email,expires,used,office_role) VALUES (?,?,?,?,?,0,?)').run(crypto.randomUUID(),officeTokenHash(token,email),acc.id,email,expires,role);db.exec('COMMIT');
    }catch{db.exec('ROLLBACK');return makeError(res,500,'Davet oluşturulamadı.');}
    res.json({token,expiresInHours:24,email,role});
  });
  router.post('/office/join',rate,express.json({limit:'8kb'}),requireAccount,(req,res)=>{
    const acc=res.locals.account as Account,token=typeof req.body?.token==='string'?req.body.token:'';
    if(!sixDigits(token)&&token.length!==43)return makeError(res,400,'Geçerli davet kodu girin.');
    if(sixDigits(token)&&inviteLocked(acc.email))return makeError(res,429,'Çok fazla davet kodu denemesi. Daha sonra tekrar deneyin.');
    const invite=officeInvite(token,acc.email);if(!invite||invite.owner_id===acc.id){if(sixDigits(token))inviteFailed(acc.email);return makeError(res,403,'Davet geçersiz, süresi doldu veya başka e-posta adresine ait.');}
    db.exec('BEGIN IMMEDIATE');try{acceptOffice(invite,acc.id);db.prepare('DELETE FROM office_invite_attempts WHERE email_key=?').run(inviteEmailKey(acc.email));db.exec('COMMIT');}catch{db.exec('ROLLBACK');return makeError(res,409,'Davet kullanılamadı.');}
    res.json({account:publicAccount(acc),workspaceId:invite.owner_id});
  });
  router.put('/office/members/:id/profile',ownerOnly,express.json({limit:'80kb'}),ownerOnly,(req,res)=>{
    const owner=res.locals.account.id,member=req.params.id,body=req.body;
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['displayName','photo'].includes(k)))return makeError(res,400,'Geçersiz çalışan profili.');
    const current=db.prepare('SELECT display_name,photo_blob FROM office_memberships WHERE owner_id=? AND member_id=?').get(owner,member) as {display_name:string;photo_blob:Uint8Array|null}|undefined;
    if(!current)return makeError(res,404,'Çalışan bulunamadı.');
    if(body.displayName!==undefined&&(typeof body.displayName!=='string'||body.displayName.length>100||[...body.displayName.trim()].length>60||/[\x00-\x1f\x7f]/.test(body.displayName)))return makeError(res,400,'İsim en fazla 60 karakter olabilir.');
    const displayName=body.displayName===undefined?current.display_name:body.displayName.trim().normalize('NFC');
    let photo=current.photo_blob;
    if(body.photo!==undefined){const decoded=decodeAvatar(body.photo);if(decoded===undefined)return makeError(res,400,'Fotoğraf geçersiz. En fazla 256×256 JPEG ve 48 KB olmalı.');photo=decoded===null?null:sealAvatar(owner,member,decoded);}
    db.prepare('UPDATE office_memberships SET display_name=?,photo_blob=? WHERE owner_id=? AND member_id=?').run(displayName,photo,owner,member);
    res.json({ok:true,displayName,photo:openAvatar(owner,member,photo)});
  });
  router.put('/office/members/:id/role',ownerOnly,express.json({limit:'8kb'}),ownerOnly,(req,res)=>{
    const role=req.body?.role;if(!isOfficeRole(role))return makeError(res,400,'Geçerli bir çalışan yetkisi seçin.');
    const changed=Number(db.prepare('UPDATE office_memberships SET office_role=? WHERE owner_id=? AND member_id=?').run(role,res.locals.account.id,req.params.id).changes);
    if(changed!==1)return makeError(res,404,'Çalışan bulunamadı.');
    res.json({ok:true,role});
  });
  router.put('/office/invites/:id/role',ownerOnly,express.json({limit:'8kb'}),ownerOnly,(req,res)=>{
    const role=req.body?.role;if(!isOfficeRole(role))return makeError(res,400,'Geçerli bir çalışan yetkisi seçin.');
    if(Number(db.prepare('UPDATE office_invites SET office_role=? WHERE owner_id=? AND id=? AND used=0 AND expires>?').run(role,res.locals.account.id,req.params.id,now()).changes)!==1)return makeError(res,404,'Bekleyen davet bulunamadı.');
    res.json({ok:true,role});
  });
  router.delete('/office/invites/:id',ownerOnly,(req,res)=>{
    db.prepare('DELETE FROM office_invites WHERE id=? AND owner_id=? AND used=0').run(req.params.id,res.locals.account.id);res.json({ok:true});
  });
  router.delete('/office/members/:id',ownerOnly,(req,res)=>{
    const id=res.locals.account.id;
    db.exec('BEGIN IMMEDIATE');try{
      db.prepare('DELETE FROM office_invites WHERE owner_id=? AND email=(SELECT email FROM accounts WHERE id=?) AND used=0').run(id,req.params.id);
      db.prepare('DELETE FROM office_memberships WHERE owner_id=? AND member_id=?').run(id,req.params.id);db.exec('COMMIT');
    }catch{db.exec('ROLLBACK');return makeError(res,500,'Üyelik kaldırılamadı.');}
    res.json({ok:true});
  });
  const getRow=(id:string)=>db.prepare('SELECT * FROM workspaces WHERE user_id=?').get(id) as any;
  function decrypt(row:any,id:string){
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,row.iv);
    decipher.setAAD(Buffer.from(id+':'+row.version));decipher.setAuthTag(row.tag);
    return JSON.parse(Buffer.concat([decipher.update(row.ciphertext),decipher.final()]).toString('utf8'));
  }
  router.post('/media/missing',requireWorkspace,express.json({limit:'2mb'}),requireWorkspace,(req,res)=>{
    const refs=req.body?.refs;
    if(!Array.isArray(refs)||refs.length>20000||!refs.every(digestOK))return makeError(res,400,'Geçersiz medya listesi.');
    const exists=db.prepare('SELECT 1 FROM media_objects WHERE user_id=? AND digest=?');
    res.json({missing:[...new Set<string>(refs)].filter(ref=>!exists.get(res.locals.workspaceId,ref))});
  });
  router.put('/media/:digest',requireEditor,express.raw({type:'application/octet-stream',limit:maxMedia}),requireEditor,(req,res)=>{
    const id=res.locals.workspaceId,ref=req.params.digest,bytes=req.body;
    if(!digestOK(ref)||!Buffer.isBuffer(bytes)||hashBytes(bytes)!==ref)return makeError(res,400,'Geçersiz medya veya içerik özeti.');
    if(db.prepare('SELECT 1 FROM media_objects WHERE user_id=? AND digest=?').get(id,ref))return res.json({ok:true});
    const used=Number((db.prepare('SELECT COALESCE(sum(size),0) AS n FROM media_objects WHERE user_id=?').get(id) as any).n);
    if(used+bytes.length>5*1024*1024*1024)return makeError(res,413,'Hesap medya kotası 5 GB.');
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(id+':media:'+ref));const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
    db.prepare('INSERT OR IGNORE INTO media_objects VALUES(?,?,?,?,?,?,?)').run(id,ref,bytes.length,iv,cipher.getAuthTag(),encrypted,now());
    res.json({ok:true});
  });
  router.get('/media/:digest',requireWorkspace,(req,res)=>{
    const id=res.locals.workspaceId,ref=req.params.digest;if(!digestOK(ref))return makeError(res,400,'Geçersiz medya.');
    const row=db.prepare('SELECT * FROM media_objects WHERE user_id=? AND digest=?').get(id,ref) as any;
    if(!row)return makeError(res,404,'Medya bulunamadı.');
    try{const d=crypto.createDecipheriv('aes-256-gcm',key,row.iv);d.setAAD(Buffer.from(id+':media:'+ref));d.setAuthTag(row.tag);
      const plain=Buffer.concat([d.update(row.ciphertext),d.final()]);res.type('application/octet-stream').send(plain);}
    catch{makeError(res,500,'Medya okunamadı.');}
  });
  function hashBytes(b:Buffer){return crypto.createHash('sha256').update(b).digest('hex');}
  function checkMedia(id:string,workspace:Workspace){
    const q=db.prepare('SELECT size FROM media_objects WHERE user_id=? AND digest=?');
    return (workspace.records.mediaBlobs as any[]).every(m=>{
      const original=q.get(id,m.originalRef) as any;
      return original&&original.size===m.size&&(!m.thumbnailRef||q.get(id,m.thumbnailRef));
    });
  }
  router.get('/workspace/version',requireWorkspace,(_req,res)=>{
    const row=db.prepare('SELECT version,updated FROM workspaces WHERE user_id=?').get(res.locals.workspaceId) as any;
    res.json({version:row?.version||0,updatedAt:row?.updated||null,officeRole:res.locals.officeRole});
  });
  const staffAgencies=(rows:unknown[])=>rows.map((a:any)=>{const {pinCodeHash,...safe}=a;return {...safe,pinLockEnabled:false};});
  router.get('/workspace',requireWorkspace,(_req,res)=>{
    const id=res.locals.workspaceId,row=getRow(id);
    try{
      if(!row)return res.json({version:0,workspace:null});
      const workspace=decrypt(row,id) as Workspace;
      if(res.locals.officeStaff)workspace.records.agencies=staffAgencies(workspace.records.agencies);
      res.json({version:row.version,workspace});
    }catch{makeError(res,500,'Sunucu yedeği okunamadı.');}
  });
  router.put('/workspace',requireEditor,express.json({limit:maxBytes}),requireEditor, (req,res)=>{
    const id=res.locals.workspaceId,base=req.body?.baseVersion,workspace=req.body?.workspace;
    if(!Number.isSafeInteger(base)||base<0||!isWorkspace(workspace))return makeError(res,400,'Geçersiz veri veya sürüm.');
    if(!checkMedia(id,workspace))return makeError(res,400,'Medya yüklemesi tamamlanmadı.');
    const row=getRow(id);const current=row?.version||0;
    if(current!==base)return res.status(409).json({error:'Başka cihaz değişiklik yaptı.',version:current});
    if(res.locals.officeStaff){
      if(!row)return makeError(res,403,'Ofis alanını önce yönetici oluşturmalıdır.');
      try{
        const previous=decrypt(row,id) as Workspace;
        // Employees may manage records but cannot change company settings, remove offices, or permanently delete portfolios/customers.
        const sorted=(rows:unknown[])=>JSON.stringify([...rows].sort((a:any,b:any)=>a.id.localeCompare(b.id)));
        if(sorted(staffAgencies(previous.records.agencies))!==sorted(workspace.records.agencies))return makeError(res,403,'Ofis ayarlarını yalnızca yönetici değiştirebilir.');
        for(const k of ['properties','customers']){
          const ids=new Set(workspace.records[k].map((r:any)=>r.id));
          if(previous.records[k].some((r:any)=>!ids.has(r.id)))return makeError(res,403,'Kalıcı silme yalnızca yöneticinin yetkisindedir.');
        }
        workspace.records.agencies=previous.records.agencies;
      }catch{return makeError(res,500,'Ofis yetkileri doğrulanamadı.');}
    }
    // Never trust the sender's author fields. Existing records retain their original
    // attribution (or remain unknown); newly inserted ids belong to the authenticated actor.
    const account=res.locals.account as Account;
    let propertyAttribution;
    try{const previous=row?decrypt(row,id) as Workspace:null;propertyAttribution=assignPropertyAuthors(workspace.records.properties as any[],(previous?.records.properties||[]) as any[],{id:account.id,email:account.email,name:res.locals.officeStaff?(db.prepare('SELECT display_name FROM office_memberships WHERE owner_id=? AND member_id=?').get(id,account.id) as {display_name?:string}|undefined)?.display_name||undefined:undefined});}
    catch{return makeError(res,500,'Portföy sahibi doğrulanamadı.');}
    const raw=Buffer.from(JSON.stringify(workspace));if(raw.length>maxBytes-1024)return makeError(res,413,'Kayıt bilgileri 16 MB sınırını aşıyor.');
    const version=current+1,iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(id+':'+version));const ciphertext=Buffer.concat([cipher.update(raw),cipher.final()]),tag=cipher.getAuthTag();
    db.exec('BEGIN IMMEDIATE');try{
      if(row)db.prepare('INSERT INTO workspace_history VALUES(?,?,?,?,?,?)').run(id,row.version,row.iv,row.tag,row.ciphertext,row.updated);
      db.prepare('INSERT INTO workspaces VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET version=excluded.version,iv=excluded.iv,tag=excluded.tag,ciphertext=excluded.ciphertext,updated=excluded.updated').run(id,version,iv,tag,ciphertext,now());
      db.prepare('DELETE FROM workspace_history WHERE user_id=? AND version<?').run(id,Math.max(0,version-3));db.exec('COMMIT');
    }catch{db.exec('ROLLBACK');return makeError(res,500,'Sunucu kaydı başarısız.');}
    res.json({version,propertyAttribution});
  });
  router.use((err: any,_req: Request,res: Response,_next:NextFunction)=>makeError(res,err?.type==='entity.too.large'?413:400,err?.type==='entity.too.large'?'İstek boyut sınırını aşıyor.':'Geçersiz istek.'));
  app.use('/api/cloud',router);
  app.use('/api/push',sameOrigin,ownerOnly);
}
