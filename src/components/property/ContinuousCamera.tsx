import React, {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Camera,Check,X,RotateCcw,ImagePlus} from 'lucide-react';

type Props={title:string;onShot:(file:File)=>Promise<void>;onClose:()=>void;onFallback?:()=>void};
export function ContinuousCamera({title,onShot,onClose,onFallback}:Props){
  const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null);
  const mounted=useRef(true),inFlight=useRef(false);
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[count,setCount]=useState(0),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    mounted.current=true;let cancelled=false;
    const stop=()=>{stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;};
    const hidden=()=>{if(document.hidden){cancelled=true;stop();if(mounted.current){setState('error');setMessage('Kamera duraklatıldı. Yeniden açabilirsiniz.');}}};
    async function start(){
      if(!navigator.mediaDevices?.getUserMedia){setState('error');setMessage('Bu cihaz seri kamera çekimini desteklemiyor. Tekli çekimi kullanabilirsiniz.');return;}
      try{
        const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1920}},audio:false});
        if(cancelled||!mounted.current){acquired.getTracks().forEach(t=>t.stop());return;}
        stream.current=acquired;
        if(!video.current){stop();throw Error('Kamera görünümü açılamadı.');}
        video.current.srcObject=acquired;await video.current.play();
        if(!cancelled&&mounted.current){setState('ready');setMessage('');}
      }catch(e){
        stop();if(!cancelled&&mounted.current){setState('error');setMessage('Kamera açılamadı. Kamera iznini kontrol edin veya tekli çekimi kullanın.');}
      }
    }
    document.addEventListener('visibilitychange',hidden);void start();
    return ()=>{cancelled=true;mounted.current=false;document.removeEventListener('visibilitychange',hidden);stop();};
  },[attempt]);
  async function capture(){
    if(inFlight.current||state!=='ready'||!video.current||video.current.readyState<2)return;
    const v=video.current;if(!v.videoWidth||!v.videoHeight)return;
    inFlight.current=true;setBusy(true);setMessage('');
    try{
      const canvas=document.createElement('canvas');canvas.width=v.videoWidth;canvas.height=v.videoHeight;
      const ctx=canvas.getContext('2d');if(!ctx)throw Error('Fotoğraf oluşturulamadı.');
      ctx.drawImage(v,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Fotoğraf oluşturulamadı.')),'image/jpeg',.95));
      canvas.width=canvas.height=1;
      await onShot(new File([blob],`foto_${Date.now()}_${count+1}.jpg`,{type:'image/jpeg'}));
      if(mounted.current)setCount(n=>n+1);
    }catch{if(mounted.current)setMessage('Fotoğraf kaydedilemedi. Önceki çekimler korunuyor; tekrar deneyin.');}
    finally{inFlight.current=false;if(mounted.current)setBusy(false);}
  }
  return createPortal(<div role="dialog" aria-modal="true" aria-label="Seri fotoğraf çekimi" className="fixed inset-0 z-[100] bg-[#080F19] text-white flex flex-col overflow-hidden" style={{paddingTop:'env(safe-area-inset-top)',paddingBottom:'env(safe-area-inset-bottom)'}}>
    <header className="flex items-center justify-between p-4 gap-3 shrink-0">
      <div className="min-w-0"><p className="font-bold truncate">{title}</p><p aria-live="polite" className="text-xs text-teal-300 mt-1">{count} fotoğraf kaydedildi · Seri çekim</p></div>
      <button disabled={busy} onClick={onClose} type="button" aria-label="Kamerayı kapat" className="p-3 rounded-xl bg-white/10 disabled:opacity-40"><X className="w-5 h-5"/></button>
    </header>
    <div className="relative min-h-0 flex-1 bg-black flex items-center justify-center">
      <video ref={video} autoPlay muted playsInline className={`w-full h-full object-contain ${state==='ready'?'':'opacity-0'}`}/>
      {state!=='ready'&&<div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-4">
        <Camera className="w-12 h-12 text-slate-400"/>
        <p className="text-sm">{state==='loading'?'Kamera açılıyor…':message}</p>
        {state==='error'&&<><button type="button" onClick={()=>{setState('loading');setMessage('');setAttempt(a=>a+1);}} className="px-4 py-3 rounded-xl bg-white/10 flex gap-2 items-center"><RotateCcw className="w-4 h-4"/> Yeniden aç</button>{onFallback&&<button type="button" onClick={onFallback} className="px-4 py-3 rounded-xl bg-white/10 flex gap-2 items-center"><ImagePlus className="w-4 h-4"/> Tekli kamera ile çek</button>}</>}
      </div>}
    </div>
    <footer className="shrink-0 px-4 pb-4 pt-3 bg-[#080F19]">
      {state==='ready'&&message&&<p role="alert" className="text-amber-300 text-xs text-center mb-2">{message}</p>}
      <div className="flex items-center justify-between gap-3 max-w-lg mx-auto">
        <span className="text-xs text-slate-400 flex-1">{busy?'Kaydediliyor…':'Her basışta yeni fotoğraf'}</span>
        <button type="button" disabled={state!=='ready'||busy} onClick={capture} aria-label="Fotoğraf çek" className="w-[72px] h-[72px] rounded-full border-4 border-white bg-white/20 flex items-center justify-center disabled:opacity-40"><span className="w-14 h-14 rounded-full bg-white flex items-center justify-center text-[#167D70]"><Camera className="w-6 h-6"/></span></button>
        <div className="flex-1 flex justify-end"><button type="button" disabled={busy} onClick={onClose} className="px-4 py-3 rounded-xl font-semibold bg-[#167D70] flex items-center gap-1 disabled:opacity-40"><Check className="w-4 h-4"/> Bitir</button></div>
      </div>
    </footer>
  </div>,document.body);
}
