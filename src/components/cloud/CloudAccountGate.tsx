import {isNativeIOS} from '../../services/nativePlatform';
import {clearNativeReminders} from '../../services/nativeReminders';
import React,{useContext,useEffect,useState} from 'react';
import {Cloud, LockKeyhole, ShieldCheck, Unplug, LogIn, UserPlus, RefreshCw, LogOut, Download, X, Mail} from 'lucide-react';
import {setAccountScope} from '../../db/indexedDb';
import {adoptCloudVersion,cloudRequest,downloadLocalCloudBackup,syncWorkspace,type CloudAccount,type SyncResult,cloudScopeId,isOfficeStaff,isOfficeViewer,officeRole,markOfficeRoleReview,officeReviewPending,acceptOfficeRoleReview,setCloudRequestScope} from '../../services/cloudSync';
import {useCRM} from '../../context/CRMContext';
import {TeamManagementPanel} from './TeamManagementPanel';
import {disableBackgroundPush} from '../../services/pushNotifications';
import {CloudSession,type Session} from '../../services/cloudSession';
import {scopedStorageKey} from '../../db/indexedDb';

const CACHE='mulkpro_cloud_account_cache_v1';
const MODE='mulkpro_cloud_mode_v1';
type Status={enabled:boolean;setupAvailable?:boolean;account?:CloudAccount|null};
function cachedAccount():CloudAccount|null{try{return JSON.parse(localStorage.getItem(CACHE)||'null');}catch{return null;}}
const choiceKey=(id:string)=>'mulkpro_active_workspace:'+id;
function selectWorkspace(account:CloudAccount):CloudAccount{
 const preferred=localStorage.getItem(choiceKey(account.id));
 const workspaceId=preferred===account.id?account.id:account.offices?.find(o=>o.id===preferred)?.id||(!preferred?account.offices?.[0]?.id:undefined)||account.id;
 return {...account,workspaceId};
}
function enterAccount(account:CloudAccount){if(isOfficeViewer(account))markOfficeRoleReview(account);const prior=cachedAccount();if(isNativeIOS()&&(!prior||cloudScopeId(prior)!==cloudScopeId(account)||isOfficeStaff(account)))void clearNativeReminders();setAccountScope(cloudScopeId(account));setCloudRequestScope(account);if(isOfficeStaff(account))localStorage.setItem(scopedStorageKey('mulkpro_onboarding_done'),'1');localStorage.setItem(CACHE,JSON.stringify(account));localStorage.setItem(MODE,'cloud');}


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
     if(info.account){const selected=selectWorkspace(info.account);enterAccount(selected);const result=await syncWorkspace(selected,true);if(isOfficeStaff(selected)&&!['synced','conflict'].includes(result.state))throw Error('Ofis kayıtları doğrulanamadı.');setSession({account:selected,offline:false});}
     else {if(isNativeIOS())void clearNativeReminders();setRegister(Boolean(info.setupAvailable));localStorage.removeItem(CACHE);}
   }catch{
     // navigator.onLine can remain true on a failed network request. A workspace
     // previously confirmed as local-only may reopen its separate local database.
     // Never fall back this way for a cloud account or cached office session.
     if(localStorage.getItem(MODE)==='local'&&!cachedAccount()){setAccountScope(null);setSession({account:null,offline:true});}
     else {setOffline(true);setError('Sunucuya bağlanılamadı. İnternet bağlantısını kontrol edin.');}
   }finally{setBusy(false);}
 };
 useEffect(()=>{void bootstrap();},[]);
 const submit=async(e:React.FormEvent)=>{
   e.preventDefault();if(busy)return;setBusy(true);setError('');
   try{
     const result=await cloudRequest<{account:CloudAccount}>(register?'register':'login','POST',{email,password,...(register?{token:token.trim()}: {})});
     const selected=selectWorkspace(result.account);enterAccount(selected);
     const sync=await syncWorkspace(selected,true);if(isOfficeStaff(selected)&&!['synced','conflict'].includes(sync.state))throw Error('Ofis verisi doğrulanamadı. Tekrar giriş yapın.');
     setSession({account:selected,offline:false});setPassword('');setToken('');
   }catch(err:any){setError(err.message||'Giriş yapılamadı.');}finally{setBusy(false);}
 };
 const [officeBlocked,setOfficeBlocked]=useState(false);
 useEffect(()=>{
   if(!isOfficeStaff(session?.account))return;
   const account=session!.account!;
   let stopped=false;
   async function verify(){
     try{
       if(!navigator.onLine)throw Error('offline');
       const current=await cloudRequest<Status>('status');
       if(stopped)return;
       if(current.account?.id!==account.id||!current.account.offices?.some(o=>o.id===account.workspaceId)){
         localStorage.setItem(choiceKey(account.id),account.id);location.reload();return;
       }
       const currentAccount={...current.account,workspaceId:account.workspaceId};
       if(officeRole(currentAccount)!==officeRole(account)){if(isOfficeViewer(currentAccount))markOfficeRoleReview(account);location.reload();return;}
       setOfficeBlocked(false);
     }catch{if(!stopped)setOfficeBlocked(true);}
   }
   const onOffline=()=>setOfficeBlocked(true);
   const onVisible=()=>{if(document.visibilityState==='visible')void verify();};
   const timer=window.setInterval(()=>void verify(),10000);
   window.addEventListener('offline',onOffline);window.addEventListener('online',verify);document.addEventListener('visibilitychange',onVisible);
   return ()=>{stopped=true;window.clearInterval(timer);window.removeEventListener('offline',onOffline);window.removeEventListener('online',verify);document.removeEventListener('visibilitychange',onVisible);};
 },[session?.account?.id,session?.account?.workspaceId]);
 if(session&&officeBlocked&&isOfficeStaff(session.account))return <main className="min-h-[100dvh] bg-slate-100 flex items-center justify-center p-6"><div className="bg-white rounded-2xl p-6 max-w-sm text-center space-y-3"><LockKeyhole className="mx-auto text-[#167D70]"/><h2 className="font-bold">Ofis bağlantısı kesildi</h2><p className="text-sm">Ortak ofise erişimin devam etmesi için yetkinizin çevrimiçi doğrulanması gerekiyor.</p><button className="rounded-xl bg-[#167D70] text-white p-3 w-full" onClick={()=>location.reload()}>Tekrar bağlan</button></div></main>;
 if(session)return <CloudSession.Provider value={session}>{children}</CloudSession.Provider>;
 const cache=cachedAccount();
 return <main className="min-h-[100dvh] bg-[#F5F7FA] dark:bg-[#0B131E] flex items-center justify-center px-5 py-8 pt-safe pb-safe">
 <div className="w-full max-w-md">
   <div className="mb-6 text-center"><div className="mx-auto w-16 h-16 rounded-2xl bg-[#122B40] flex items-center justify-center"><img src="/pwa-192x192.png" alt="MülkPro" className="w-12 h-12 rounded-xl"/></div>
     <h1 className="text-3xl font-bold mt-4 text-[#122B40]">MülkPro</h1><p className="text-sm text-slate-500">Gayrimenkul çalışma alanınız</p>
   </div>
   <section className="rounded-3xl bg-white shadow-sm border border-slate-200 p-6 space-y-4">
     <div className="flex items-center gap-3"><span className="rounded-xl bg-teal-50 p-2.5 text-[#167D70]"><LockKeyhole size={20}/></span><div><h2 className="font-bold text-lg">{register?'Hesabınızı oluşturun':'Hesabınıza giriş yapın'}</h2><p className="text-xs text-slate-500">Kendi hesabınızla özel alanınıza veya davet edildiğiniz ofise erişin.</p></div></div>
     {error&&<div role="alert" className="rounded-xl bg-amber-50 text-amber-900 px-3 py-2 text-sm">{error}</div>}
     {offline?<div className="space-y-3">
       <button type="button" disabled={busy} onClick={()=>{setOffline(false);void bootstrap();}} className="w-full min-h-[46px] bg-[#167D70] rounded-xl text-white font-semibold">Tekrar bağlan</button>
       {cache&&!isOfficeStaff(cache)&&<button type="button" onClick={()=>{enterAccount(cache);setSession({account:cache,offline:true});}} className="w-full min-h-[46px] border border-slate-200 rounded-xl text-sm font-semibold">Bu cihazda çevrimdışı aç</button>}
       {cache&&!isOfficeStaff(cache)&&<p className="text-xs text-slate-500">Çevrimdışı modda sunucu oturumu doğrulanamaz. Yalnızca güvendiğiniz kişisel cihazda kullanın.</p>}
     </div>:<form onSubmit={submit} className="space-y-3">
       <label className="block text-xs font-semibold">E-posta<input autoComplete="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="block w-full rounded-xl border p-3 mt-1 text-base"/></label>
       <label className="block text-xs font-semibold">Şifre<input autoComplete={register?'new-password':'current-password'} type="password" required minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} className="block w-full rounded-xl border p-3 mt-1 text-base"/></label>
       {register&&<label className="block text-xs font-semibold">Kurulum / davet kodu<input autoComplete="off" required minLength={status?.setupAvailable?32:6} maxLength={128} value={token} placeholder={status?.setupAvailable?"Kurulum kodu":"6 haneli çalışan kodu"} onChange={e=>setToken(e.target.value)} className="block w-full rounded-xl border p-3 mt-1 text-base"/></label>}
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
 const staff=isOfficeStaff(account),viewer=isOfficeViewer(account);
 async function switchWorkspace(id:string){
   if(!account||busy||editing)return;
   if(id===(account.workspaceId||account.id))return;
   const result=await syncWorkspace(account,false);
   if(result.state!=='synced'&&!window.confirm('Eşitlenmemiş kayıtlar var. Bu alandan çıkmak istediğinize emin misiniz?'))return;
   if(!staff)await Promise.race([disableBackgroundPush().catch(()=>{}),new Promise(r=>setTimeout(r,1800))]);
   localStorage.setItem(choiceKey(account.id),id);location.reload();
 }
 useEffect(()=>{if(!expanded)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setExpanded(false);};window.addEventListener('keydown',key);return()=>{document.body.style.overflow=old;window.removeEventListener('keydown',key);};},[expanded]);
 useEffect(()=>{if(sync.state==='conflict'||sync.state==='session')setExpanded(true);},[sync.state]);
 const editing=crm.wizardState.open||crm.quickAppointmentModalOpen||crm.quickCustomerModalOpen||crm.quickNoteModalOpen||crm.isLocked;
 const ready=crm.ready;
 async function run(){
   if(!account||!ready||busy)return;
   setBusy(true);
   try{const result=await syncWorkspace(account,!editing,crm.refreshWorkspace);setSync(result);}finally{setBusy(false);}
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
     if(!staff)await Promise.race([disableBackgroundPush().catch(()=>{}),new Promise(r=>setTimeout(r,1800))]);
     await cloudRequest('logout','POST',{});localStorage.removeItem(CACHE);location.reload();
   }catch{setSync({state:'error',message:'Sunucuya ulaşılmadan güvenli çıkış yapılamadı.'});}
 }
 return <section className={"relative bg-[#122B40] text-white text-xs px-3 pt-safe w-full max-w-full overflow-x-clip "+(viewer?"":"lg:w-auto lg:ms-64")}>
   <div className="min-h-[36px] flex items-center gap-1 sm:gap-2 justify-between min-w-0">
      <button onClick={()=>setExpanded(v=>!v)} className="min-w-0 flex-1 flex items-center gap-1.5 text-left" title={sync.message}>{sync.state==='synced'?<Cloud size={15} className="text-teal-300"/>:<Unplug size={15} className="text-amber-300"/>}<span className="truncate">{busy?'Eşitleniyor...':sync.message}</span></button>
      <button type="button" disabled={crm.isLocked} onClick={()=>setExpanded(v=>!v)} className="rounded-lg bg-white/15 px-2 py-2 shrink-0">Ofis / Ekip</button>
      <button type="button" title="Eşitle" onClick={()=>void run()} className="p-2 shrink-0" disabled={busy||editing}><RefreshCw size={15}/></button>
      <button onClick={()=>void logout()} type="button" title="Çıkış yap" className="p-2 shrink-0"><LogOut size={15}/></button>
   </div>
   {expanded&&!crm.isLocked&&<div className="fixed inset-0 z-[85] bg-slate-950/55 flex items-center justify-center p-2 sm:p-4 pt-safe pb-safe" onClick={()=>setExpanded(false)}>
    <div role="dialog" aria-modal="true" aria-label="Ofis ve ekip yönetimi" className="w-full min-w-0 max-w-xl max-h-[90dvh] bg-[#F5F7FA] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-sm text-slate-900" onClick={e=>e.stopPropagation()}>
     <div className="flex items-center justify-between bg-[#122B40] text-white px-4 py-3 shrink-0"><div><h2 className="text-base font-bold">Ofis ve ekip yönetimi</h2><p className="text-xs text-white/60 mt-0.5">Kişiler · Roller · Davetler</p></div><button type="button" aria-label="Ofis panelini kapat" onClick={()=>setExpanded(false)} className="rounded-xl bg-white/10 p-2.5 min-w-11 min-h-11"><X size={20}/></button></div>
     <div className="space-y-3 px-3 sm:px-4 py-3 overflow-y-auto overflow-x-hidden min-h-0 overscroll-contain">
      {offline&&<p className="rounded-xl bg-amber-50 text-amber-800 p-3">Çevrimdışı · canlı ekip bilgileri için yeniden bağlanın.</p>}
      {sync.state==='conflict'&&<div className="rounded-xl bg-amber-50 text-amber-900 p-3 space-y-2"><p>{sync.message}</p>{!staff&&<button className="rounded-lg bg-white px-3 py-2" onClick={()=>void downloadLocalCloudBackup()}>Yerel kopyayı indir</button>}
      {officeReviewPending(account)&&<button disabled={editing||busy} className="block rounded-lg bg-[#167D70] text-white px-3 py-2 font-semibold" onClick={async()=>{if(!window.confirm('Önceki düzenleme yetkisi dönemindeki değişiklikler yeniden değerlendirilecek. Sunucu değişmişse hiçbir kayıt üzerine yazılmaz. Devam?'))return;acceptOfficeRoleReview(account);await run();}}>Önceki yerel değişiklikleri değerlendir</button>}
      <button disabled={editing||busy} className="rounded-lg bg-white px-3 py-2" onClick={async()=>{if(!window.confirm('Bu cihazın kayıtları sunucudaki sürümle değiştirilecek. Önce yerel kopyanızı indirdiğinizden emin olun. Devam?'))return;try{setBusy(true);await adoptCloudVersion(account);await crm.refreshWorkspace();setSync({state:'synced',message:'Sunucu sürümü alındı.'});}catch(e:any){setSync({state:'error',message:e.message});}finally{setBusy(false);}}}>Sunucudaki sürümü al</button></div>}
      {sync.state==='session'&&<button onClick={()=>location.reload()} className="rounded-lg bg-amber-50 text-amber-900 px-3 py-2">Yeniden giriş yap</button>}
      <TeamManagementPanel account={account} busy={busy||editing} onSwitch={switchWorkspace}/>
   </div></div></div>}
 </section>;
}
