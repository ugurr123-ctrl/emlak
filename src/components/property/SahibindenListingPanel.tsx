import React,{useMemo,useState} from 'react';
import {Check,Copy,Download,ExternalLink,ImagePlus,ClipboardList} from 'lucide-react';
import type {PropertyRecord,AgencyProfile} from '../../types/crm';
import {buildSahibindenListing,portalFieldsText,portalRichHtml} from '../../services/sahibindenListing';

type Props={property:PropertyRecord;agency:AgencyProfile;downloadPhotos:()=>void;selectPhotos:()=>void;busy:boolean;onCopy:(text:string,label:string)=>Promise<boolean>};
export function SahibindenListingPanel({property,agency,downloadPhotos,selectPhotos,busy,onCopy}:Props){
  const result=useMemo(()=>buildSahibindenListing(property,agency),[property,agency]);
  const [title,setTitle]=useState<string|null>(null),[description,setDescription]=useState<string|null>(null),[copied,setCopied]=useState<string[]>([]),[notice,setNotice]=useState('');
  const listingTitle=title??result.title,listingText=description??result.description;
  const copy=async(value:string,label:string,key:string)=>{if(!await onCopy(value,label))return;setCopied(prev=>prev.includes(key)?prev:[...prev,key]);};
  const rich=async()=>{try{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('unsupported');await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([listingText],{type:'text/plain'}),'text/html':new Blob([portalRichHtml(listingText)],{type:'text/html'})})]);setNotice('Biçimlendirilmiş açıklama kopyalandı. Sahibinden düzenleyicisine yapıştırabilirsiniz.');}catch{const ok=await onCopy(listingText,'Açıklama');setNotice(ok?'Tarayıcı biçimlendirilmiş kopyayı desteklemiyor. Düz metin kopyalandı.':'Panoya kopyalanamadı. Açıklama alanındaki metni manuel olarak seçin.');}};
  return <section aria-label="Sahibinden ilan hazırlığı" className="space-y-4 min-w-0">
    <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:bg-[#30291D] dark:border-amber-900 p-4 space-y-2">
      <div className="flex items-center gap-2"><ClipboardList className="w-5 h-5 text-amber-700"/><h3 className="font-bold">Sahibinden ilan hazırlığı</h3><span className="ml-auto text-xs rounded-full bg-white/70 dark:bg-black/20 px-2 py-1">{result.ready}/{result.total} alan dolu</span></div>
      <p className="text-xs">Portföydeki bilgileri Sahibinden ilan formunun sırasına göre hazırla. Bu bir resmi entegrasyon değildir; ilan otomatik gönderilmez.</p>
      {!result.publishable&&<p className="text-xs text-amber-900 dark:text-amber-300 font-semibold">Yayınlamadan önce portföyün aktif olduğunu, il/ilçe/mahalle ve gerçek fiyat bilgilerini kontrol edin.</p>}
      <div className="flex flex-wrap gap-2"><a href="https://www.sahibinden.com/" target="_blank" rel="noopener noreferrer" className="inline-flex gap-1.5 items-center bg-[#F5BD42] text-slate-900 px-3 py-2.5 rounded-xl text-xs font-bold">Sahibinden’i aç <ExternalLink size={14}/></a><a href="https://yardim.sahibinden.com/hc/tr/articles/115004690274-Nas%C4%B1l-%C4%B0lan-Verebilirim" target="_blank" rel="noopener noreferrer" className="rounded-xl border border-amber-300 px-3 py-2.5 text-xs font-semibold">İlan verme rehberi</a></div>
    </div>
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
      <label className="block text-sm font-bold">İlan başlığı<input value={listingTitle} onChange={e=>setTitle(e.target.value)} className="block w-full bg-slate-50 dark:bg-slate-900 border rounded-xl px-3 py-2.5 mt-1 text-base" /></label>
      <div className="flex items-center justify-between"><span className="text-xs text-slate-500">{listingTitle.length} karakter</span><button type="button" onClick={()=>void copy(listingTitle,'Sahibinden başlığı','title')} className="rounded-lg bg-[#122B40] text-white px-3 py-2 text-xs font-semibold flex items-center gap-1">{copied.includes('title')?<Check size={14}/>:<Copy size={14}/>} Başlığı kopyala</button></div>
      <label className="block text-sm font-bold">İlan açıklaması<textarea rows={9} value={listingText} onChange={e=>setDescription(e.target.value)} className="block w-full bg-slate-50 dark:bg-slate-900 border rounded-xl p-3 mt-1 text-base leading-relaxed"/></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="min-h-10 rounded-xl bg-[#167D70] text-white px-3 text-xs font-semibold" onClick={()=>void rich()}>Renkli açıklamayı kopyala</button>
        <button type="button" className="min-h-10 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold" onClick={()=>void copy(listingText,'Sahibinden açıklaması','description')}>Düz metni kopyala</button>
        <button type="button" className="min-h-10 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold" onClick={()=>{setTitle(null);setDescription(null);setCopied([]);setNotice('Portföy bilgilerinden yeniden oluşturuldu.');}}>Yeniden oluştur</button>
      </div>
      {notice&&<p role="status" className="text-xs text-[#167D70] dark:text-teal-300">{notice}</p>}
      <p className="text-xs text-slate-500">Telefon numarası, mülk sahibi ve gizli danışman bilgileri otomatik eklenmez. Düzenlediğiniz metni yayınlamadan önce kontrol edin.</p>
    </div>
    {result.groups.map(group=><div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden" key={group.title}>
      <div className="flex justify-between gap-2 items-center px-3 py-2.5 bg-slate-50 dark:bg-slate-900"><h4 className="font-bold text-sm">{group.title}</h4><button type="button" onClick={()=>void copy(portalFieldsText([group]),group.title,group.title)} className="text-xs text-[#167D70] dark:text-teal-300 font-semibold flex items-center gap-1"><Copy size={14}/> Bölümü kopyala</button></div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">{group.fields.map(f=><div key={f.key} className="flex gap-2 items-center px-3 py-2">
        <div className="flex-1 min-w-0"><p className="text-[11px] text-slate-500">{f.label}</p><p className={'text-sm font-semibold break-words '+(!f.value?'text-amber-700 dark:text-amber-300':'')}>{f.value||'Portföyde belirtilmemiş'}</p></div>
        {f.value&&<button type="button" aria-label={f.label+' kopyala'} onClick={()=>void copy(f.value,f.label,f.key)} className="min-h-9 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 px-2 flex gap-1 items-center text-xs">{copied.includes(f.key)?<Check size={14}/>:<Copy size={14}/>} Kopyala</button>}
      </div>)}</div>
    </div>)}
    <button type="button" onClick={()=>void copy(portalFieldsText(result.groups),'Tüm ilan alanları','all')} className="w-full min-h-11 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center justify-center gap-1"><Copy size={15}/> Tüm dolu alanları kopyala</button>
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
      <h4 className="font-bold">İlan fotoğrafları ({result.photoIds.length})</h4>
      <p className="text-xs text-slate-500">Yalnız portföy fotoğrafları indirilir; tapu, sözleşme veya diğer belgeler eklenmez. Yüklemeden önce görselleri kontrol edin.</p>
      <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!result.photoIds.length} onClick={downloadPhotos} className="min-h-11 rounded-xl bg-[#167D70] text-white px-3 text-xs font-semibold flex items-center gap-2 disabled:opacity-50"><Download size={15}/> Fotoğrafları ZIP indir</button><button type="button" onClick={selectPhotos} className="min-h-11 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold flex items-center gap-2"><ImagePlus size={15}/> Fotoğrafları seç</button></div>
    </div>
    <p className="text-xs text-slate-500">Emlak ilanında EİDS yetkisini ve ilan verme kurallarını portalda doğrulayın. Yayına alma ve varsa ücret işlemi Sahibinden hesabınızdan yapılır.</p>
  </section>;
}
