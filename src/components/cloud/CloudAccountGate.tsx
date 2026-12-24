import React,{useContext,useEffect,useState,createContext} from 'react';
import {Cloud, LockKeyhole, ShieldCheck, Unplug, LogIn, UserPlus, RefreshCw, LogOut, Download} from 'lucide-react';
import {setAccountScope} from '../../db/indexedDb';
import {adoptCloudVersion,cloudRequest,downloadLocalCloudBackup,syncWorkspace,type CloudAccount,type SyncResult} from '../../services/cloudSync';
import {useCRM} from '../../context/CRMContext';
import {disableBackgroundPush} from '../../services/pushNotifications';

const CACHE='mulkpro_cloud_account_cache_v1';
const MODE='mulkpro_cloud_mode_v1';
type Session={account:CloudAccount|null;offline:boolean};
const CloudSession=createContext<Session>({account:null,offline:false});
type Status={enabled:boolean;setupAvailable?:boolean;account?:CloudAccount|null};
function cachedAccount():CloudAccount|null{try{return JSON.parse(localStorage.getItem(CACHE)||'null');}catch{return null;}}
function enterAccount(account:CloudAccount){setAccountScope(account.id);localStorage.setItem(CACHE,JSON.stringify(account));localStorage.setItem(MODE,'cloud');}

export function CloudAccountGate({children}:{children:React.ReactNode}){
 const [status,setStatus]=useState<Status|null>(null);
 const [session,setSession]=useState<Session|null>(null);
 const [offline,setOffline]=useState(false);
 const [register,setRegister]=useState(false);
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [token,setToken]=useState('');
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState('');
 const bootstrap=async()=>{
   setBusy(true);setError('');
   try{
     const info=await cloudRequest<Status>('status');setStatus(info);
     if(!info.enabled){localStorage.setItem(MODE,'local');setSession({account:null,offline:false});return;}
     localStorage.setItem(MODE,'cloud');
     if(info.account){enterAccount(info.account);await syncWorkspace(info.account,true);setSession({account:info.account,offline:false});}
     else {setRegister(Boolean(info.setupAvailable));localStorage.removeItem(CACHE);}
   }catch{
     if(!navigator.onLine&&localStorage.getItem(MODE)==='local'){setAccountScope(null);setSession({account:null,offline:true});}
     else {setOffline(true);setError('Sunucuya bağlanılamadı. İnternet bağlantısını kontrol edin.');}
   }finally{setBusy(false);}
 };
 useEffect(()=>{void bootstrap();},[]);
 const submit=async(e:React.FormEvent)=>{
   e.preventDefault();if(busy)return;setBusy(true);setError('');
   try{
     const result=await cloudRequest<{account:CloudAccount}>(register?'register':'login','POST',{email,password,...(register?{token}: {})});
     enterAccount(result.account);
     await syncWorkspace(result.account,true);
     setSession({account:result.account,offline:false});setPassword('');setToken('');
   }catch(err:any){setError(err.message||'Giriş yapılamadı.');}finally{setBusy(false);}
 };
 if(session)return <CloudSession.Provider value={session}>{children}</CloudSession.Provider>;
 const cache=cachedAccount();
 return <main className="min-h-[100dvh] bg-[#F5F7FA] dark:bg-[#0B131E] flex items-center justify-center px-5 py-8 pt-safe pb-safe">
 <div className="w-full max-w-md">
   <div className="mb-6 text-center"><div className="mx-auto w-16 h-16 rounded-2xl bg-[#122B40] flex items-center justify-center"><img src="/icon.svg" alt="MülkPro" className="w-12 h-12 rounded-xl"/></div>
     <h1 className="text-3xl font-bold mt-4 text-[#122B40]">MülkPro</h1><p className="text-sm text-slate-500">Gayrimenkul çalışma alanınız</p>
   </div>
   <section className="rounded-3xl bg-white shadow-sm border border-slate-200 p-6 space-y-4">
     <div className="flex items-center gap-3"><span className="rounded-xl bg-teal-50 p-2.5 text-[#167D70]"><LockKeyhole size={20}/></span><div><h2 className="font-bold text-lg">{register?'Hesabınızı oluşturun':'Hesabınıza giriş yapın'}</h2><p className="text-xs text-slate-500">Portföyleriniz ve müşterileriniz hesabınıza özel.</p></div></div>
     {error&&<div role="alert" className="rounded-xl bg-amber-50 text-amber-900 px-3 py-2 text-sm">{error}</div>}
     {offline?<div className="space-y-3">
       <button type="button" disabled={busy} onClick={()=>{setOffline(false);void bootstrap();}} className="w-full min-h-[46px] bg-[#167D70] rounded-xl text-white font-semibold">Tekrar bağlan</button>
       {cache&&<button type="button" onClick={()=>{enterAccount(cache);setSession({account:cache,offline:true});}} className="w-full min-h-[46px] border border-slate-200 rounded-xl text-sm font-semibold">Bu cihazda çevrimdışı aç</button>}
       {cache&&<p className="text-xs text-slate-500">Çevrimdışı modda sunucu oturumu doğrulanamaz. Yalnızca güvendiğiniz kişisel cihazda kullanın.</p>}
     </div>:<form onSubmit={submit} className="space-y-3">
       <label className="block text-xs font-semibold">E-posta<input autoComplete="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="block w-full rounded-xl border p-3 mt-1 text-base"/></label>
       <label className="block text-xs font-semibold">Şifre<input autoComplete={register?'new-password':'current-password'} type="password" required minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} className="block w-full rounded-xl border p-3 mt-1 text-base"/></label>
       {register&&<label className="block text-xs font-semibold">Kurulum / davet kodu<input autoComplete="off" required minLength={32} value={token} onChange={e=>setToken(e.target.value)} className="block w-full rounded-xl border p-3 mt-1 text-base"/></label>}
       <button disabled={busy} className="w-full min-h-[48px] rounded-xl bg-[#167D70] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-50">{register?<UserPlus size={17}/>:<LogIn size={17}/>} {busy?'Bağlanıyor...':register?'Hesap oluştur':'Giriş yap'}</button>
       <button type="button" disabled={busy} className="w-full text-sm font-semibold text-[#167D70]" onClick={()=>{setRegister(v=>!v);setError('');}}>{register?'Zaten hesabım var':'Davet koduyla hesap oluştur'}</button>
     </form>}
     <div className="flex items-center gap-2 text-xs text-slate-500"><ShieldCheck size={16} className="text-[#167D70]"/> Sunucudaki portföy arşiviniz şifreli tutulur.</div>
   </section>
 </div></main>;
}

export function CloudSyncBar(){
 const {account,offline}=useContext(CloudSession);
 const crm=useCRM();
 const [sync,setSync]=useState<SyncResult>({state:'offline',message:'Eşitleme hazırlanıyor...'});
 const [busy,setBusy]=useState(false);
 const [expanded,setExpanded]=useState(false);
 const [invite,setInvite]=useState('');
 const editing=crm.wizardState.open||crm.quickAppointmentModalOpen||crm.quickCustomerModalOpen||crm.quickNoteModalOpen||crm.isLocked;
 const ready=crm.ready;
 async function run(){
   if(!account||!ready||busy)return;
   setBusy(true);
   try{setSync(await syncWorkspace(account,!editing,crm.refreshWorkspace));}finally{setBusy(false);}
 }
 useEffect(()=>{
   if(!account||!ready||editing)return;
   const id=window.setTimeout(()=>void run(),1200);
   return ()=>window.clearTimeout(id);
 },[account?.id,ready,editing,crm.agency,crm.properties.length,crm.customers.length,crm.appointments.length,crm.quickNotes.length,crm.drafts.length,crm.syncQueue.length]);
 useEffect(()=>{
   if(!account||!ready)return;
   const timer=window.setInterval(()=>void run(),15000);
   const online=()=>void run();window.addEventListener('online',online);
   return ()=>{window.clearInterval(timer);window.removeEventListener('online',online);};
 },[account?.id,ready,editing,busy]);
 if(!account)return null;
 async function logout(){
   if(!account)return;
   const result=await syncWorkspace(account,false);
   if(result.state!=='synced'&&!window.confirm('Sunucuda olmayan yerel kayıtlar bu cihazda kalacak. Çıkış yapılsın mı?'))return;
   try{
     await Promise.race([disableBackgroundPush().catch(()=>{}),new Promise(r=>setTimeout(r,1800))]);
     await cloudRequest('logout','POST',{});localStorage.removeItem(CACHE);location.reload();
   }catch{setSync({state:'error',message:'Sunucuya ulaşılmadan güvenli çıkış yapılamadı.'});}
 }
 return <section className="relative bg-[#122B40] text-white text-xs px-3 pt-safe">
   <div className="min-h-[36px] flex items-center gap-2 justify-between">
      <button onClick={()=>setExpanded(v=>!v)} className="min-w-0 flex items-center gap-1.5 text-left" title={sync.message}>{sync.state==='synced'?<Cloud size={15} className="text-teal-300"/>:<Unplug size={15} className="text-amber-300"/>}<span className="truncate">{busy?'Eşitleniyor...':sync.message}</span></button>
      <button type="button" title="Eşitle" onClick={()=>void run()} className="p-2 shrink-0" disabled={busy||editing}><RefreshCw size={15}/></button>
      <button onClick={()=>void logout()} type="button" title="Çıkış yap" className="p-2 shrink-0"><LogOut size={15}/></button>
   </div>
   {(expanded||sync.state==='conflict'||sync.state==='session')&&<div className="space-y-2 pb-3 border-t border-white/20">
      <p className="pt-2 text-white/80">{account.email}{offline?' · çevrimdışı':''}</p>
      {sync.state==='conflict'&&<><p className="text-amber-200">{sync.message}</p><button className="rounded-lg bg-white/15 px-3 py-2" onClick={()=>void downloadLocalCloudBackup()}>Yerel kopyayı indir</button>
      <button disabled={editing||busy} className="ml-2 rounded-lg bg-white/15 px-3 py-2" onClick={async()=>{if(!window.confirm('Bu cihazın kayıtları sunucudaki sürümle değiştirilecek. Önce yerel kopyanızı indirdiğinizden emin olun. Devam?'))return;try{setBusy(true);await adoptCloudVersion(account);await crm.refreshWorkspace();setSync({state:'synced',message:'Sunucu sürümü alındı.'});}catch(e:any){setSync({state:'error',message:e.message});}finally{setBusy(false);}}}>Sunucudaki sürümü al</button></>}
      {sync.state==='session'&&<button onClick={()=>location.reload()} className="rounded-lg bg-white/15 px-3 py-2">Yeniden giriş yap</button>}
      {account.role==='owner'&&<><button onClick={async()=>{try{const r=await cloudRequest<{token:string}>('invite','POST',{});setInvite(r.token);}catch{setInvite('Davet oluşturulamadı.');}}} className="rounded-lg bg-white/15 px-3 py-2">Ayrı hesap daveti oluştur</button>
      {invite&&<p className="break-all text-teal-200 select-all">{invite} · 24 saat / tek kullanım</p>}</>}
   </div>}
 </section>;
}
