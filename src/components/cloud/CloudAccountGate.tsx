import {isNativeIOS} from '../../services/nativePlatform';
import {clearNativeReminders} from '../../services/nativeReminders';
import React,{useContext,useEffect,useState} from 'react';
import {Cloud, LockKeyhole, ShieldCheck, Unplug, LogIn, UserPlus, RefreshCw, LogOut, Download, X, Mail} from 'lucide-react';
import {setAccountScope} from '../../db/indexedDb';
import {adoptCloudVersion,cloudRequest,downloadLocalCloudBackup,syncWorkspace,type CloudAccount,type SyncResult,cloudScopeId,isOfficeStaff,setCloudRequestScope} from '../../services/cloudSync';
import {useCRM} from '../../context/CRMContext';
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
function enterAccount(account:CloudAccount){const prior=cachedAccount();if(isNativeIOS()&&(!prior||cloudScopeId(prior)!==cloudScopeId(account)||isOfficeStaff(account)))void clearNativeReminders();setAccountScope(cloudScopeId(account));setCloudRequestScope(account);if(isOfficeStaff(account))localStorage.setItem(scopedStorageKey('mulkpro_onboarding_done'),'1');localStorage.setItem(CACHE,JSON.stringify(account));localStorage.setItem(MODE,'cloud');}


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
 const [invite,setInvite]=useState('');
 const staff=isOfficeStaff(account);
 const [officeEmail,setOfficeEmail]=useState('');
 const [joinCode,setJoinCode]=useState('');
 const [officeMessage,setOfficeMessage]=useState('');
 const [officeToken,setOfficeToken]=useState('');
 const [inviteRecipient,setInviteRecipient]=useState('');
 const [inviteBusy,setInviteBusy]=useState(false);
 const [officeMembers,setOfficeMembers]=useState<{id:string;email:string;created:number}[]>([]);
 const [officeInvites,setOfficeInvites]=useState<{id:string;email:string;expires:number}[]>([]);
 const [offices,setOffices]=useState(account?.offices||[]);
 async function refreshMembers(){
   if(staff)return;
   const r=await cloudRequest<{members:typeof officeMembers;invites:typeof officeInvites}>('office/members');
   setOfficeMembers(r.members);setOfficeInvites(r.invites);
 }
 async function refreshOffices(){
   try{const r=await cloudRequest<Status>('status');if(r.account?.id===account?.id)setOffices(r.account?.offices||[]);if(!staff)await refreshMembers();}catch(e:any){setOfficeMessage(e.message);}
 }
 useEffect(()=>{if(expanded&&account)void refreshOffices();},[expanded,account?.id]);
 async function switchWorkspace(id:string){
   if(!account||busy||editing)return;
   if(id===(account.workspaceId||account.id))return;
   const result=await syncWorkspace(account,false);
   if(result.state!=='synced'&&!window.confirm('Eşitlenmemiş kayıtlar var. Bu alandan çıkmak istediğinize emin misiniz?'))return;
   if(!staff)await Promise.race([disableBackgroundPush().catch(()=>{}),new Promise(r=>setTimeout(r,1800))]);
   localStorage.setItem(choiceKey(account.id),id);location.reload();
 }
 async function createOfficeInvite(){
   if(inviteBusy)return;
   if(!window.confirm('Davetli çalışan bu hesabın ortak ofisindeki portföyleri, müşterileri, fotoğrafları ve randevuları görebilir ve düzenleyebilir. Devam edilsin mi?'))return;
   try{setInviteBusy(true);setOfficeToken('');setInviteRecipient('');const r=await cloudRequest<{token:string;email:string}>('office/invite','POST',{email:officeEmail});setOfficeToken(r.token);setInviteRecipient(r.email);setOfficeMessage('Davet hazır. Kodu yalnızca ilgili çalışana iletin.');setOfficeEmail('');await refreshMembers();}catch(e:any){setOfficeMessage(e.message);}finally{setInviteBusy(false);}
 }
 async function joinOffice(){
   try{const r=await cloudRequest<{workspaceId:string;account:CloudAccount}>('office/join','POST',{token:joinCode.trim()});setOffices(r.account.offices||[]);setJoinCode('');setOfficeMessage('Ofis üyeliği aktif. Aşağıdan ortak ofisi seçin.');}catch(e:any){setOfficeMessage(e.message);}
 }
 async function revokeMembership(id:string){if(!window.confirm('Bu çalışanın ortak ofise sunucu erişimi kaldırılacak. Önceden aldığı ekran görüntüleri veya dış kopyaları silinemez. Emin misiniz?'))return;try{await cloudRequest('office/members/'+id,'DELETE');await refreshMembers();setOfficeMessage('Çalışanın ofis erişimi kaldırıldı.');}catch(e:any){setOfficeMessage(e.message);}}
 async function cancelInvite(id:string){try{await cloudRequest('office/invites/'+id,'DELETE');setOfficeToken('');await refreshMembers();}catch(e:any){setOfficeMessage(e.message);}}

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
 return <section className="relative bg-[#122B40] text-white text-xs px-3 pt-safe w-full lg:w-auto lg:ms-64 max-w-full overflow-x-clip">
   <div className="min-h-[36px] flex items-center gap-1 sm:gap-2 justify-between min-w-0">
      <button onClick={()=>setExpanded(v=>!v)} className="min-w-0 flex-1 flex items-center gap-1.5 text-left" title={sync.message}>{sync.state==='synced'?<Cloud size={15} className="text-teal-300"/>:<Unplug size={15} className="text-amber-300"/>}<span className="truncate">{busy?'Eşitleniyor...':sync.message}</span></button>
      <button type="button" disabled={crm.isLocked} onClick={()=>setExpanded(v=>!v)} className="rounded-lg bg-white/15 px-2 py-2 shrink-0">Ofis / Ekip</button>
      <button type="button" title="Eşitle" onClick={()=>void run()} className="p-2 shrink-0" disabled={busy||editing}><RefreshCw size={15}/></button>
      <button onClick={()=>void logout()} type="button" title="Çıkış yap" className="p-2 shrink-0"><LogOut size={15}/></button>
   </div>
   {expanded&&!crm.isLocked&&<div className="fixed inset-0 z-[85] bg-slate-950/55 flex items-center justify-center p-3 pt-safe pb-safe" onClick={()=>setExpanded(false)}>
    <div role="dialog" aria-modal="true" aria-label="Ofis ve ekip yönetimi" className="w-full min-w-0 max-w-xl max-h-[88dvh] bg-[#122B40] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-sm" onClick={e=>e.stopPropagation()}>
     <div className="flex items-center justify-between border-b border-white/20 px-4 py-3 shrink-0"><h2 className="text-base font-bold">Ofis ve ekip yönetimi</h2><button type="button" aria-label="Ofis panelini kapat" onClick={()=>setExpanded(false)} className="rounded-lg bg-white/10 p-2"><X size={20}/></button></div>
     <div className="space-y-3 px-4 py-3 overflow-y-auto overflow-x-hidden min-h-0 overscroll-contain">
      <p className="pt-2 text-white/80 break-words">{account.email}{offline?' · çevrimdışı':''} · {staff?'Çalışan / ortak ofis':'Ofis yöneticisi / kişisel alan'}</p>
      {sync.state==='conflict'&&<><p className="text-amber-200">{sync.message}</p>{!staff&&<button className="rounded-lg bg-white/15 px-3 py-2" onClick={()=>void downloadLocalCloudBackup()}>Yerel kopyayı indir</button>}
      <button disabled={editing||busy} className="ml-2 rounded-lg bg-white/15 px-3 py-2" onClick={async()=>{if(!window.confirm('Bu cihazın kayıtları sunucudaki sürümle değiştirilecek. Önce yerel kopyanızı indirdiğinizden emin olun. Devam?'))return;try{setBusy(true);await adoptCloudVersion(account);await crm.refreshWorkspace();setSync({state:'synced',message:'Sunucu sürümü alındı.'});}catch(e:any){setSync({state:'error',message:e.message});}finally{setBusy(false);}}}>Sunucudaki sürümü al</button></>}
      {sync.state==='session'&&<button onClick={()=>location.reload()} className="rounded-lg bg-white/15 px-3 py-2">Yeniden giriş yap</button>}
      {!staff&&account.role==='owner'&&<><button onClick={async()=>{try{const r=await cloudRequest<{token:string}>('invite','POST',{});setInvite(r.token);}catch{setInvite('Davet oluşturulamadı.');}}} className="rounded-lg bg-white/15 px-3 py-2">Ayrı hesap daveti oluştur</button>
      {invite&&<p className="break-all text-teal-200 select-all">{invite} · 24 saat / tek kullanım</p>}</>}
      <div className="rounded-xl border border-white/20 p-3 space-y-3 min-w-0">
        <h3 className="font-bold text-sm">Çalışma alanları</h3>
        <button disabled={busy||editing} onClick={()=>void switchWorkspace(account.id)} className="block w-full text-left rounded-lg bg-white/10 px-3 py-2">Kendi alanım {!staff?' · Aktif':''}</button>
        {offices.map(o=><button key={o.id} disabled={busy||editing} onClick={()=>void switchWorkspace(o.id)} className="block w-full text-left rounded-lg bg-white/10 px-3 py-2 break-all">Ortak ofis: {o.email}{account.workspaceId===o.id?' · Aktif':''}</button>)}
        {staff?<><p className="text-white/70">Kayıtları görüntüleyebilir ve düzenleyebilirsiniz. Üyelik, ofis ayarları ve kalıcı silme yöneticiye aittir.</p>{crm.agencies.length>1&&<label className="block">Ofis içi birim<select value={crm.agency.id} onChange={e=>void crm.switchAgency(e.target.value)} className="block w-full mt-1 rounded-lg p-2 bg-white text-slate-900">{crm.agencies.map(a=><option key={a.id} value={a.id}>{a.agencyName}</option>)}</select></label>}</>:<>
         <h3 className="font-bold text-sm">Ofis ekibi</h3>
         <p className="text-white/70">Kendi hesabınıza ait çalışma alanını ekibinizle paylaşabilirsiniz. Her çalışan kendi e-postası ve şifresiyle giriş yapar; bağımsız kişisel hesabı ayrı kalır.</p>
         <label className="block">Çalışan e-postası<input type="email" value={officeEmail} onChange={e=>setOfficeEmail(e.target.value)} className="block w-full mt-1 min-h-10 rounded-lg bg-white text-slate-900 px-3 text-base" placeholder="calisan@ornek.com"/></label>
         <button disabled={!officeEmail.trim()||inviteBusy} onClick={()=>void createOfficeInvite()} className="w-full rounded-lg bg-[#167D70] px-3 py-2 font-semibold disabled:opacity-50">Çalışan daveti oluştur</button>
         {officeToken&&<div className="rounded-xl bg-white/10 p-3 space-y-3"><p className="text-xs text-white/80 break-words">Davet edilen: {inviteRecipient}</p><p data-testid="office-invite-code" className="text-3xl font-mono font-bold tracking-[0.18em] text-center text-teal-200 select-all">{officeToken}</p><div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><button onClick={()=>void navigator.clipboard.writeText(officeToken).then(()=>setOfficeMessage('Davet kodu kopyalandı.')).catch(()=>setOfficeMessage('Kodu seçerek kopyalayabilirsiniz.'))} className="rounded-lg bg-white/15 py-2 font-semibold">Kodu kopyala</button><a href={'mailto:'+encodeURIComponent(inviteRecipient).replace('%40','@')+'?subject='+encodeURIComponent('MülkPro ofis daveti')+'&body='+encodeURIComponent(`MülkPro ofisine davet edildiniz.
https://mulkpro.keyubu.link/
Davet kodunuz: ${officeToken}
Kendi e-posta adresinizle hesap oluşturun. Kod 24 saat geçerlidir ve tek kullanımlıktır.`)} className="rounded-lg bg-[#167D70] py-2 flex items-center justify-center gap-2 font-semibold"><Mail size={15}/>E-posta taslağı aç</a></div><p className="text-xs text-white/70">24 saat geçerli, tek kullanımlık ve e-postaya bağlı. E-posta kendiliğinden gönderilmez.</p></div>}
         <h4 className="font-semibold">Aktif çalışanlar ({officeMembers.length})</h4>
         {officeMembers.length===0&&<p className="text-white/60">Henüz çalışan eklenmedi.</p>}
         {officeMembers.map(m=><div key={m.id} className="flex items-center gap-2 rounded-lg bg-white/10 p-2"><span className="break-all flex-1 min-w-0">{m.email}<small className="block text-white/60">Çalışan</small></span><button onClick={()=>void revokeMembership(m.id)} className="rounded-lg px-2 py-2 bg-red-900/60 shrink-0">Kaldır</button></div>)}
         {officeInvites.length>0&&<h4 className="font-semibold">Bekleyen davetler</h4>}{officeInvites.map(i=><div key={i.id} className="flex gap-2 items-center"><span className="flex-1 min-w-0 break-all">{i.email}</span><button onClick={()=>void cancelInvite(i.id)} className="underline">İptal</button></div>)}
         <label className="block border-t border-white/20 pt-3">Başka ofise katıl<input value={joinCode} onChange={e=>setJoinCode(e.target.value)} className="block w-full mt-1 min-h-10 rounded-lg bg-white text-slate-900 px-3 text-base" placeholder="Davet kodu"/></label>
         <button disabled={!joinCode.trim()} onClick={()=>void joinOffice()} className="w-full rounded-lg bg-white/15 px-3 py-2 disabled:opacity-50">Davet kodunu kullan</button>
        </>}
        {officeMessage&&<p role="status" className="text-teal-200 break-words">{officeMessage}</p>}
      </div>
   </div></div></div>}
 </section>;
}
