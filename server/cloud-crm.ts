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
  CREATE TABLE IF NOT EXISTS invites(token_hash TEXT PRIMARY KEY,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);`);
  const now=()=>Date.now();
  const cookieOptions={httpOnly:true,secure,sameSite:'strict' as const,path:'/',maxAge:7*86400000};
  const router=express.Router();
  router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  function sameOrigin(req:Request,res:Response,next:NextFunction){
    if(!['GET','HEAD'].includes(req.method)&&req.get('origin')!==origin.origin)return void makeError(res,403,'İstek kaynağı geçersiz.');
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
  function issueSession(acc:Account,res:Response){
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(now());
    const token=random();db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token),acc.id,now()+7*86400000);
    res.cookie(cookieName,token,cookieOptions);
    res.json({account:{id:acc.id,email:acc.email,role:acc.role}});
  }
  const count=()=>Number((db.prepare('SELECT count(*) AS n FROM accounts').get() as any).n);
  const setupToken=process.env.MULKPRO_SETUP_TOKEN||'';
  router.get('/status',(req,res)=>{const acc=getAccount(req);res.json({enabled:true,setupAvailable:count()===0&&setupToken.length>=32,account:acc?{id:acc.id,email:acc.email,role:acc.role}:null});});
  router.post('/register',rate,express.json({limit:'8kb'}),async(req,res)=>{
    const email=emailNorm(req.body?.email),password=req.body?.password,token=typeof req.body?.token==='string'?req.body.token:'';
    if(!email||!passwordOK(password)||token.length<32||token.length>128)return makeError(res,400,'E-posta, en az 12 karakterli şifre ve davet kodu gerekli.');
    const first=count()===0&&setupToken.length>=32&&equal(token,setupToken);
    if(!first&&!db.prepare('SELECT 1 FROM invites WHERE token_hash=? AND expires>? AND used=0').get(hash(token),now()))return makeError(res,403,'Kurulum/davet kodu geçersiz.');
    try{
      const salt=crypto.randomBytes(16).toString('hex');
      const derived=await scrypt(password,salt,64) as Buffer;
      const acc={id:crypto.randomUUID(),email,role:first?'owner':'member',salt,password_hash:derived.toString('hex')};
      db.exec('BEGIN IMMEDIATE');
      try{
        if(first&&count()!==0)throw Error('setup consumed');
        if(!first&&Number(db.prepare('UPDATE invites SET used=1 WHERE token_hash=? AND expires>? AND used=0').run(hash(token),now()).changes)!==1)throw Error('invite consumed');
        db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?,?)').run(acc.id,acc.email,acc.role,acc.salt,acc.password_hash,now());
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
  router.post('/invite',requireAccount,(req,res)=>{
    if(res.locals.account.role!=='owner')return makeError(res,403,'Yalnızca kurucu davet oluşturabilir.');
    const token=random();db.prepare('INSERT INTO invites VALUES (?,?,0)').run(hash(token),now()+86400000);res.json({token,expiresInHours:24});
  });
  const getRow=(id:string)=>db.prepare('SELECT * FROM workspaces WHERE user_id=?').get(id) as any;
  function decrypt(row:any,id:string){
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,row.iv);
    decipher.setAAD(Buffer.from(id+':'+row.version));decipher.setAuthTag(row.tag);
    return JSON.parse(Buffer.concat([decipher.update(row.ciphertext),decipher.final()]).toString('utf8'));
  }
  router.post('/media/missing',requireAccount,express.json({limit:'2mb'}),(req,res)=>{
    const refs=req.body?.refs;
    if(!Array.isArray(refs)||refs.length>20000||!refs.every(digestOK))return makeError(res,400,'Geçersiz medya listesi.');
    const exists=db.prepare('SELECT 1 FROM media_objects WHERE user_id=? AND digest=?');
    res.json({missing:[...new Set<string>(refs)].filter(ref=>!exists.get(res.locals.account.id,ref))});
  });
  router.put('/media/:digest',requireAccount,express.raw({type:'application/octet-stream',limit:maxMedia}),(req,res)=>{
    const id=res.locals.account.id,ref=req.params.digest,bytes=req.body;
    if(!digestOK(ref)||!Buffer.isBuffer(bytes)||hashBytes(bytes)!==ref)return makeError(res,400,'Geçersiz medya veya içerik özeti.');
    if(db.prepare('SELECT 1 FROM media_objects WHERE user_id=? AND digest=?').get(id,ref))return res.json({ok:true});
    const used=Number((db.prepare('SELECT COALESCE(sum(size),0) AS n FROM media_objects WHERE user_id=?').get(id) as any).n);
    if(used+bytes.length>5*1024*1024*1024)return makeError(res,413,'Hesap medya kotası 5 GB.');
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(id+':media:'+ref));const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
    db.prepare('INSERT OR IGNORE INTO media_objects VALUES(?,?,?,?,?,?,?)').run(id,ref,bytes.length,iv,cipher.getAuthTag(),encrypted,now());
    res.json({ok:true});
  });
  router.get('/media/:digest',requireAccount,(req,res)=>{
    const id=res.locals.account.id,ref=req.params.digest;if(!digestOK(ref))return makeError(res,400,'Geçersiz medya.');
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
  router.get('/workspace/version',requireAccount,(_req,res)=>{
    const row=db.prepare('SELECT version,updated FROM workspaces WHERE user_id=?').get(res.locals.account.id) as any;
    res.json({version:row?.version||0,updatedAt:row?.updated||null});
  });
  router.get('/workspace',requireAccount,(_req,res)=>{
    const id=res.locals.account.id,row=getRow(id);
    try{res.json(row?{version:row.version,workspace:decrypt(row,id)}:{version:0,workspace:null});}catch{makeError(res,500,'Sunucu yedeği okunamadı.');}
  });
  router.put('/workspace',requireAccount,express.json({limit:maxBytes}), (req,res)=>{
    const id=res.locals.account.id,base=req.body?.baseVersion,workspace=req.body?.workspace;
    if(!Number.isSafeInteger(base)||base<0||!isWorkspace(workspace))return makeError(res,400,'Geçersiz veri veya sürüm.');
    const raw=Buffer.from(JSON.stringify(workspace));if(raw.length>maxBytes-1024)return makeError(res,413,'Kayıt bilgileri 16 MB sınırını aşıyor.');
    if(!checkMedia(id,workspace))return makeError(res,400,'Medya yüklemesi tamamlanmadı.');
    const row=getRow(id);const current=row?.version||0;
    if(current!==base)return res.status(409).json({error:'Başka cihaz değişiklik yaptı.',version:current});
    const version=current+1,iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(id+':'+version));const ciphertext=Buffer.concat([cipher.update(raw),cipher.final()]),tag=cipher.getAuthTag();
    db.exec('BEGIN IMMEDIATE');try{
      if(row)db.prepare('INSERT INTO workspace_history VALUES(?,?,?,?,?,?)').run(id,row.version,row.iv,row.tag,row.ciphertext,row.updated);
      db.prepare('INSERT INTO workspaces VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET version=excluded.version,iv=excluded.iv,tag=excluded.tag,ciphertext=excluded.ciphertext,updated=excluded.updated').run(id,version,iv,tag,ciphertext,now());
      db.prepare('DELETE FROM workspace_history WHERE user_id=? AND version<?').run(id,Math.max(0,version-3));db.exec('COMMIT');
    }catch{db.exec('ROLLBACK');return makeError(res,500,'Sunucu kaydı başarısız.');}
    res.json({version});
  });
  router.use((err: any,_req: Request,res: Response,_next:NextFunction)=>makeError(res,err?.type==='entity.too.large'?413:400,err?.type==='entity.too.large'?'İstek boyut sınırını aşıyor.':'Geçersiz istek.'));
  app.use('/api/cloud',router);
  app.use('/api/push',sameOrigin,requireAccount);
}
