import React,{useEffect,useState} from 'react';
import {Building2,Check,Clock3,Copy,Eye,Mail,PencilLine,RefreshCw,ShieldCheck,UserRound,Users,UserPlus,Search,ChevronRight,Trash2} from 'lucide-react';
import {cloudRequest,officeRole,isOfficeStaff,type CloudAccount,type OfficeRole,type Office} from '../../services/cloudSync';
import {prepareTeamAvatar} from '../../services/teamAvatar';
import {useCRM} from '../../context/CRMContext';

type Member={id:string;email:string;created:number;role:OfficeRole;displayName?:string;photo?:string|null};
type PendingInvite={id:string;email:string;expires:number;role:OfficeRole};
type Listing={members:Member[];invites:PendingInvite[]};
const labels:Record<OfficeRole,string>={viewer:'Görüntüleyici',editor:'Düzenleyici'};
const summary:Record<OfficeRole,string>={
 viewer:'Portföy, müşteri, randevu ve notları inceler. Kayıtları değiştiremez.',
 editor:'Kayıt ekleyebilir, düzenleyebilir ve çöp kutusuna taşıyabilir. Ofis ayarları, üyelik ve kalıcı silme yöneticiye aittir.'
};
const safeRole=(role:unknown):OfficeRole=>role==='editor'?'editor':'viewer';
const prettyDate=(timestamp:number)=>new Date(timestamp).toLocaleDateString('tr-TR',{day:'numeric',month:'short',year:'numeric'});
function RoleBadge({role}:{role:OfficeRole|'owner'}){
 const Icon=role==='owner'?ShieldCheck:role==='editor'?PencilLine:Eye;
 return <span className={'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold '+(role==='editor'?'bg-amber-50 text-amber-800':role==='viewer'?'bg-sky-50 text-sky-800':'bg-teal-50 text-teal-800')}><Icon size={13}/>{role==='owner'?'Yönetici':labels[role]}</span>;
}
function Avatar({email,photo}:{email:string;photo?:string|null}){return <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#122B40] flex shrink-0 items-center justify-center font-semibold text-sm overflow-hidden">{photo?.startsWith('data:image/jpeg;base64,')?<img src={photo} alt={email+' profil fotoğrafı'} className="w-full h-full object-cover"/>:<span aria-hidden="true">{email.trim().slice(0,2).toLocaleUpperCase('tr-TR')||'•'}</span>}</div>;}
function RoleControl({role,email,busy,onSave,onRemove,removeLabel}:{role:OfficeRole;email:string;busy:boolean;onSave:(r:OfficeRole)=>Promise<void>;onRemove:()=>void;removeLabel:string}){
 const [choice,setChoice]=useState(role);useEffect(()=>setChoice(role),[role]);
 return <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-end mt-3">
   <label className="block min-w-0 break-all text-[11px] font-semibold text-slate-500">Yetki · {email}<select aria-label={email+' yetkisi'} value={choice} onChange={e=>setChoice(safeRole(e.target.value))} disabled={busy} className="block w-full mt-1 min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-base text-slate-900"><option value="viewer">Görüntüleyici</option><option value="editor">Düzenleyici</option></select></label>
   <button type="button" disabled={choice===role||busy} onClick={()=>void onSave(choice)} aria-label={email+' yetkisini kaydet'} className="min-h-11 rounded-xl bg-[#167D70] px-3 text-sm font-bold text-white disabled:bg-slate-100 disabled:text-slate-400">Kaydet</button>
   <button type="button" disabled={busy} onClick={onRemove} className="col-span-2 justify-self-end inline-flex items-center gap-1.5 min-h-9 px-2 text-xs font-semibold text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50"><Trash2 size={14}/>{removeLabel}</button>
 </div>;
}
function ProfileControl({member,busy,onSave}:{member:Member;busy:boolean;onSave:(data:{displayName:string;photo?:string|null})=>Promise<void>}){
 const [open,setOpen]=useState(false),[name,setName]=useState(member.displayName||''),[photo,setPhoto]=useState<string|null|undefined>(undefined),[preparing,setPreparing]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setName(member.displayName||'');setPhoto(undefined);},[member.displayName,member.photo]);
 async function choose(file:File|undefined){if(!file)return;setPreparing(true);setError('');try{setPhoto(await prepareTeamAvatar(file));}catch(e:any){setError(e.message||'Fotoğraf hazırlanamadı.');}finally{setPreparing(false);}}
 return <div className="border-t border-slate-100 pt-2 mt-2 min-w-0">
    <button type="button" aria-label={member.email+' profilini düzenle'} onClick={()=>{setOpen(v=>!v);setError('');}} className="min-h-10 flex items-center gap-1.5 text-xs font-semibold text-[#167D70]"><UserRound size={15}/>{open?'Profili kapat':'Profil düzenle'}</button>
    {open&&<div className="rounded-xl bg-slate-50 p-3 space-y-3 min-w-0">
      <div className="flex items-center gap-3 min-w-0"><Avatar email={name||member.email} photo={photo===undefined?member.photo:photo}/><div className="min-w-0 flex-1"><label className="text-xs font-semibold block break-words">Çalışan fotoğrafı<input aria-label={member.email+' fotoğrafı'} type="file" accept="image/*" onChange={e=>{void choose(e.currentTarget.files?.[0]);e.currentTarget.value='';}} disabled={busy||preparing} className="block w-full text-xs mt-1 file:mr-1 file:px-2 file:py-2 file:border-0 file:rounded-lg file:bg-teal-100 file:text-teal-800 file:font-semibold"/></label></div></div>
      {(photo===undefined?member.photo:photo)&&<button type="button" disabled={busy||preparing} onClick={()=>setPhoto(null)} className="rounded-lg text-xs px-2 py-2 text-red-700 border border-red-200">Fotoğrafı kaldır</button>}
      <label className="block text-xs font-semibold">Görünen ad<input aria-label={member.email+' görünen adı'} value={name} onChange={e=>setName(e.target.value)} maxLength={60} placeholder="Örn. Ayşe Yılmaz" className="mt-1 bg-white border border-slate-200 rounded-xl min-h-11 w-full px-3 text-base"/></label>
      {error&&<p role="alert" className="text-red-700 text-xs">{error}</p>}
      <button type="button" disabled={busy||preparing||(name.trim()===(member.displayName||'')&&photo===undefined)} onClick={()=>void onSave({displayName:name.trim(),...(photo!==undefined?{photo}:{})}).then(()=>setOpen(false)).catch((e:any)=>setError(e.message||'Profil kaydedilemedi.'))} className="w-full min-h-11 rounded-xl bg-[#167D70] text-white font-bold text-sm disabled:opacity-50">{preparing?'Fotoğraf hazırlanıyor…':'Profili kaydet'}</button>
      <p className="text-[11px] text-slate-500">Profil fotoğrafı bu ofisin ekip yönetiminde görüntülenir. Başka hesaplarla paylaşılmaz.</p>
    </div>}
 </div>;
}
export function TeamManagementPanel({account,busy,onSwitch}:{account:CloudAccount;busy:boolean;onSwitch:(id:string)=>Promise<void>}){
 const crm=useCRM(),staff=isOfficeStaff(account),currentRole=officeRole(account);
 const [offices,setOffices]=useState<Office[]>(account.offices||[]);
 const [listing,setListing]=useState<Listing>({members:[],invites:[]});
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [email,setEmail]=useState(''),[newRole,setNewRole]=useState<OfficeRole>('viewer'),[job,setJob]=useState('');
 const [issued,setIssued]=useState<{token:string;email:string;role:OfficeRole}|null>(null);
 const [search,setSearch]=useState(''),[joinCode,setJoinCode]=useState(''),[separateInvite,setSeparateInvite]=useState('');
 async function reload(){
   setLoading(true);setError('');
   try{const status=await cloudRequest<{account:CloudAccount|null}>('status');if(status.account?.id!==account.id)throw Error('Oturumunuzu yeniden açın.');setOffices(status.account.offices||[]);if(!staff)setListing(await cloudRequest<Listing>('office/members'));}
   catch(e:any){setError(e.message||'Ekip bilgileri alınamadı.');}
   finally{setLoading(false);}
 }
 useEffect(()=>{void reload();},[account.id,account.workspaceId]);
 async function task(id:string,work:()=>Promise<void>){if(job)return;setJob(id);setError('');setMessage('');try{await work();}catch(e:any){setError(e.message||'İşlem tamamlanamadı.');}finally{setJob('');}}
 async function createInvite(e:React.FormEvent){e.preventDefault();if(job||!email.trim())return;
   if(!window.confirm('Bu kişiyi '+labels[newRole]+' olarak davet etmek istiyor musunuz? '+summary[newRole]))return;
   await task('invite',async()=>{const r=await cloudRequest<{token:string;email:string;role:OfficeRole}>('office/invite','POST',{email:email.trim(),role:newRole});setIssued(r);setEmail('');setNewRole('viewer');setMessage('Davet oluşturuldu. Kodu yalnızca davet edilen kişiye iletin.');await reload();});
 }
 async function changeRole(kind:'members'|'invites',person:{id:string;email:string;role:OfficeRole},next:OfficeRole){
   if(next===person.role||!window.confirm(person.email+' için yetki '+labels[next]+' olarak değiştirilsin mi? '+summary[next]))return;
   await task(person.id,async()=>{await cloudRequest('office/'+kind+'/'+person.id+'/role','PUT',{role:next});if(issued?.email===person.email)setIssued({...issued,role:next});setMessage('Yetki güncellendi: '+labels[next]+'.');await reload();});
 }
 async function remove(kind:'members'|'invites',person:{id:string;email:string}){
   if(!window.confirm(kind==='members'?person.email+' ortak ofise erişimini kaybedecek. Daha önce alınan dış kopyalar uzaktan silinemez. Devam edilsin mi?':'Bu davet iptal edilsin mi?'))return;
   await task(person.id,async()=>{await cloudRequest('office/'+kind+'/'+person.id,'DELETE');if(issued?.email===person.email)setIssued(null);setMessage(kind==='members'?'Çalışanın ofis erişimi kaldırıldı.':'Davet iptal edildi.');await reload();});
 }
 async function saveProfile(m:Member,data:{displayName:string;photo?:string|null}){
   if(job)throw Error('Başka bir ekip işlemi sürüyor.');setJob(m.id);setError('');setMessage('');
   try{await cloudRequest('office/members/'+m.id+'/profile','PUT',data);setMessage('Çalışan profili güncellendi.');await reload();}
   catch(e:any){setError(e.message||'Profil kaydedilemedi.');throw e;}
   finally{setJob('');}
 }
 async function join(e:React.FormEvent){e.preventDefault();await task('join',async()=>{const r=await cloudRequest<{workspaceId:string;account:CloudAccount}>('office/join','POST',{token:joinCode.trim()});setOffices(r.account.offices||[]);setJoinCode('');setMessage('Ofis üyeliği aktif. Çalışma alanından ofisi seçebilirsiniz.');});}
 const normalized=search.toLocaleLowerCase('tr-TR').trim();
 const members=listing.members.filter(m=>[m.email,m.displayName||''].some(v=>v.toLocaleLowerCase('tr-TR').includes(normalized))),invites=listing.invites.filter(i=>i.email.toLocaleLowerCase('tr-TR').includes(normalized));
 const disable=!!job||busy;
 return <div className="space-y-4 text-slate-900 min-w-0">
   <div className="rounded-2xl bg-[#122B40] text-white p-4 flex items-center gap-3 shadow-sm min-w-0">
     <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0">{staff?<UserRound size={22}/>:<Building2 size={22}/>}</div>
     <div className="flex-1 min-w-0"><p className="text-[11px] tracking-wide uppercase text-teal-200/90 font-semibold">{staff?'Ortak çalışma alanı':'Kendi ofisin'}</p><p className="font-bold text-base break-words">{crm.agency.agencyName||'MülkPro Ofisi'}</p><p className="text-xs text-white/65 break-all mt-0.5">{account.email}</p></div>
     <RoleBadge role={currentRole}/>
   </div>
   {error&&<p role="alert" className="p-3 rounded-xl bg-red-50 border border-red-100 text-red-800 text-sm break-words">{error}</p>}
   {message&&<p role="status" className="p-3 rounded-xl bg-teal-50 text-teal-800 text-sm flex gap-2"><Check size={17} className="shrink-0"/><span className="break-words min-w-0">{message}</span></p>}
   <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3.5 space-y-2 min-w-0">
     <h3 className="text-sm font-bold flex items-center gap-2"><Building2 size={17} className="text-[#167D70]"/> Çalışma alanları</h3>
     {[{id:account.id,email:'Kendi alanım',role:'owner' as const},...offices.map(o=>({...o,role:safeRole(o.role)}))].map(o=>{const active=(account.workspaceId||account.id)===o.id;return <button key={o.id} disabled={disable||active} type="button" onClick={()=>void onSwitch(o.id)} className={'w-full flex items-center gap-2 text-left rounded-xl border px-3 min-h-[54px] py-2 '+(active?'border-teal-300 bg-teal-50/70':'border-slate-100 bg-slate-50 hover:border-slate-300')}><div className="flex-1 min-w-0"><p className="text-sm font-semibold break-all">{o.id===account.id?'Kendi alanım':'Ortak ofis'}</p>{o.id!==account.id&&<p className="text-xs text-slate-500 break-all">{o.email}</p>}</div><RoleBadge role={o.role}/>{active?<Check size={16} className="text-[#167D70] shrink-0"/>:<ChevronRight size={16} className="text-slate-400 shrink-0"/>}</button>;})}
     {staff&&crm.agencies.length>1&&<label className="block text-xs font-semibold pt-1">Ofis içi birim<select value={crm.agency.id} onChange={e=>void crm.switchAgency(e.target.value)} className="block w-full mt-1 min-h-11 rounded-xl border border-slate-200 px-3 text-base bg-white">{crm.agencies.map(a=><option key={a.id} value={a.id}>{a.agencyName}</option>)}</select></label>}
   </section>
   {staff?<section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4"><h3 className="font-bold flex items-center gap-2"><ShieldCheck size={20} className="text-[#167D70]"/> Yetkiniz</h3><div className="mt-3"><RoleBadge role={currentRole}/></div><p className="mt-2 text-sm text-slate-600 leading-relaxed">{summary[safeRole(currentRole)]}</p><p className="mt-2 text-xs text-slate-500">Yetkinizi yalnızca çalışma alanının yöneticisi değiştirebilir.</p></section>:<>
     <div className="grid grid-cols-3 gap-2 min-w-0" aria-label="Ekip özeti">
       {[{icon:Users,label:'Çalışan',count:listing.members.length},{icon:PencilLine,label:'Düzenler',count:listing.members.filter(m=>m.role==='editor').length},{icon:Clock3,label:'Davet',count:listing.invites.length}].map(c=><div key={c.label} className="rounded-xl bg-white border border-slate-200 p-2.5 text-center min-w-0"><c.icon size={16} className="mx-auto text-[#167D70]"/><p className="mt-1 text-lg font-bold">{loading?'–':c.count}</p><p className="text-[10px] text-slate-500 leading-tight">{c.label}</p></div>)}
     </div>
     <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-3 min-w-0">
       <div className="flex gap-2 items-center"><UserPlus size={20} className="text-[#167D70] shrink-0"/><div><h3 className="font-bold">Çalışan ekle</h3><p className="text-xs text-slate-500 mt-0.5">Her çalışan kendi hesabıyla giriş yapar.</p></div></div>
       <form onSubmit={createInvite} className="space-y-3">
         <label className="block text-xs font-semibold">Çalışan e-postası<input type="email" autoComplete="off" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="calisan@ornek.com" className="block w-full mt-1 min-h-12 rounded-xl border border-slate-200 px-3 text-base bg-slate-50"/></label>
         <fieldset className="space-y-2"><legend className="text-xs font-bold mb-1">Çalışanın yetkisini seçin</legend>{(['viewer','editor'] as const).map(r=>{const active=newRole===r,Icon=r==='viewer'?Eye:PencilLine;return <label key={r} className={'flex items-start gap-3 p-3 rounded-xl border cursor-pointer '+(active?'border-[#167D70] bg-teal-50/70':'border-slate-200 bg-slate-50')}><input type="radio" name="officeRole" value={r} checked={active} onChange={()=>setNewRole(r)} className="mt-1 accent-[#167D70] shrink-0"/><Icon className="mt-0.5 text-[#167D70] shrink-0" size={19}/><span className="min-w-0"><span className="block text-sm font-bold">{labels[r]}</span><span className="block text-xs leading-relaxed mt-1 text-slate-600">{summary[r]}</span></span></label>;})}</fieldset>
         <button type="submit" disabled={disable||!email.trim()} className="w-full min-h-12 rounded-xl bg-[#167D70] text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50"><UserPlus size={18}/>{job==='invite'?'Oluşturuluyor…':'Çalışan daveti oluştur'}</button>
       </form>
       {issued&&<div className="rounded-2xl bg-teal-50 border border-teal-200 p-3 space-y-2 min-w-0"><div className="flex gap-2 items-start"><span className="text-xs text-slate-600 flex-1 break-all">{issued.email}</span><RoleBadge role={issued.role}/></div><p data-testid="office-invite-code" className="font-mono font-bold text-3xl text-center tracking-[0.13em] text-[#122B40] select-all">{issued.token}</p><div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><button type="button" onClick={()=>void navigator.clipboard.writeText(issued.token).then(()=>setMessage('Davet kodu kopyalandı.')).catch(()=>setMessage('Kodu seçerek kopyalayabilirsiniz.'))} className="min-h-11 rounded-xl bg-white border border-teal-200 font-bold text-[#167D70] flex items-center justify-center gap-2"><Copy size={16}/>Kodu kopyala</button><a href={'mailto:'+encodeURIComponent(issued.email).replace('%40','@')+'?subject='+encodeURIComponent('MülkPro ofis daveti')+'&body='+encodeURIComponent('MülkPro ofisine '+labels[issued.role]+' olarak davet edildiniz.\nhttps://mulkpro.keyubu.link/\nDavet kodunuz: '+issued.token+'\nKod 24 saat geçerlidir ve tek kullanımlıktır.')} className="min-h-11 rounded-xl bg-[#167D70] text-white flex items-center justify-center gap-2 font-bold"><Mail size={16}/>E-posta taslağı aç</a></div><p className="text-xs text-slate-600">24 saat geçerli, tek kullanımlık ve e-posta adresine bağlı. E-posta otomatik gönderilmez.</p></div>}
     </section>
     <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3.5 space-y-3 min-w-0">
       <div className="flex items-center justify-between gap-2"><h3 className="font-bold flex items-center gap-2"><Users size={18} className="text-[#167D70]"/> Ekip üyeleri</h3><button type="button" aria-label="Ekip listesini yenile" disabled={disable||loading} onClick={()=>void reload()} className="min-h-10 min-w-10 rounded-xl border border-slate-200 flex items-center justify-center text-[#167D70] disabled:opacity-50"><RefreshCw size={17}/></button></div>
       <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100"><Avatar email={account.email}/><div className="flex-1 min-w-0"><p className="font-bold break-all text-sm">{account.email}</p><p className="text-xs text-slate-500">Siz · ofis sahibi</p></div><RoleBadge role="owner"/></div>
       <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 min-h-11 bg-white"><Search size={17} className="text-slate-400 shrink-0"/><input type="search" aria-label="Ekipte ara" placeholder="E-posta ile ara" value={search} onChange={e=>setSearch(e.target.value)} className="w-full min-w-0 text-base outline-none bg-transparent"/></label>
       <h4 className="text-xs uppercase tracking-wide text-slate-500 font-bold">Aktif çalışanlar ({listing.members.length})</h4>
       {loading?<p className="text-sm text-slate-500">Yükleniyor…</p>:members.length===0?<p className="p-3 rounded-xl bg-slate-50 text-sm text-slate-500">{normalized?'Aramaya uygun üye yok.':'Henüz çalışan eklenmedi.'}</p>:members.map(m=><div key={m.id} className="rounded-xl border border-slate-200 p-3 min-w-0"><div className="flex items-start gap-2 flex-wrap"><Avatar email={m.displayName||m.email} photo={m.photo}/><div className="flex-1 min-w-[80px]"><p className="font-semibold text-sm break-all">{m.displayName||m.email}</p>{m.displayName&&<p className="text-xs text-slate-500 break-all">{m.email}</p>}<p className="text-xs text-slate-500 mt-1">Katılım: {prettyDate(m.created)}</p></div><RoleBadge role={safeRole(m.role)}/></div><RoleControl role={safeRole(m.role)} email={m.email} busy={disable} onSave={r=>changeRole('members',m,r)} onRemove={()=>void remove('members',m)} removeLabel="Kaldır"/><ProfileControl member={m} busy={disable} onSave={data=>saveProfile(m,data)}/></div>)}
       {listing.invites.length>0&&<h4 className="text-xs uppercase tracking-wide text-slate-500 font-bold pt-2">Bekleyen davetler ({listing.invites.length})</h4>}
       {invites.map(i=><div key={i.id} className="rounded-xl border border-amber-200 bg-amber-50/30 p-3 min-w-0"><div className="flex items-start gap-2 flex-wrap"><div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700 shrink-0"><Clock3 size={18}/></div><div className="flex-1 min-w-[80px]"><p className="font-semibold break-all text-sm">{i.email}</p><p className="text-xs text-slate-500 mt-1">Son kullanım: {prettyDate(i.expires)}</p></div><RoleBadge role={safeRole(i.role)}/></div><RoleControl role={safeRole(i.role)} email={i.email} busy={disable} onSave={r=>changeRole('invites',i,r)} onRemove={()=>void remove('invites',i)} removeLabel="İptal"/></div>)}
     </section>
     <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-3"><h3 className="font-bold text-sm">Başka ofise katıl</h3><form onSubmit={join} className="space-y-2"><label className="text-xs font-semibold block">Davet kodu<input value={joinCode} onChange={e=>setJoinCode(e.target.value)} placeholder="6 haneli davet kodu" autoComplete="off" maxLength={128} required className="mt-1 block w-full rounded-xl min-h-11 border border-slate-200 px-3 text-base"/></label><button disabled={disable||!joinCode.trim()} className="w-full min-h-11 rounded-xl border border-[#167D70] text-[#167D70] font-bold disabled:opacity-50">Davet kodunu kullan</button></form>
        {account.role==='owner'&&<details className="border-t border-slate-100 pt-3"><summary className="text-xs font-semibold text-slate-500 cursor-pointer">Bağımsız hesap daveti (ortak portföy erişimi vermez)</summary><button type="button" disabled={disable} onClick={()=>void task('separate',async()=>{const r=await cloudRequest<{token:string}>('invite','POST',{});setSeparateInvite(r.token);})} className="mt-3 min-h-11 px-3 rounded-xl border border-slate-200 font-semibold text-xs">Ayrı hesap daveti oluştur</button>{separateInvite&&<p className="mt-2 break-all text-xs text-[#167D70] select-all">{separateInvite} · 24 saat / tek kullanım</p>}</details>}
     </section>
   </>}
 </div>;
}
