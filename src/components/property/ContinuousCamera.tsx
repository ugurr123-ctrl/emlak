import React, {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Camera,Check,X,RotateCcw,ImagePlus,SwitchCamera,RotateCw,Grid3X3,Flashlight} from 'lucide-react';
import {cameraCrop,captureFrame,cameraError,FRAMINGS,type Framing,type Rotation} from '../../services/photoCapture';
import {isUltraWideLabel,findUltraWide,findStandardRear,acceptsHalfZoom,effectiveCameraZoom,type LensRange} from '../../services/cameraLens';

type Props={title:string;mode?:'single'|'series';onShot:(file:File)=>Promise<void>;onClose:()=>void;onFallback?:()=>void};
type CameraCapabilities=MediaTrackCapabilities&{torch?:boolean;focusMode?:string[];zoom?:LensRange};
type CameraConstraints=MediaTrackConstraintSet&{torch?:boolean;focusMode?:string;zoom?:number};
type CameraSettings=MediaTrackSettings&{zoom?:number};

export function ContinuousCamera({title,mode='series',onShot,onClose,onFallback}:Props){
  const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),preview=useRef<HTMLDivElement>(null);
  const mounted=useRef(true),inFlight=useRef(false),generation=useRef(0);
  const [state,setState]=useState<'loading'|'ready'|'waiting'|'error'>('loading');
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[count,setCount]=useState(0),[attempt,setAttempt]=useState(0);
  const [facing,setFacing]=useState<'environment'|'user'>('environment'),[deviceId,setDeviceId]=useState('');
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [lensBase,setLensBase]=useState(1),[physicalUltra,setPhysicalUltra]=useState(false),[hardwareRange,setHardwareRange]=useState<LensRange|undefined>(),[lensChanging,setLensChanging]=useState(false);
  const [activeDevice,setActiveDevice]=useState('');const rearMainRef=useRef('');
  const [dimensions,setDimensions]=useState({width:640,height:480});
  const [available,setAvailable]=useState({width:0,height:0});
  const [zoom,setZoom]=useState(1),[rotation,setRotation]=useState<Rotation>(0),[framing,setFraming]=useState<Framing>('full');
  const [grid,setGrid]=useState(true),[torchAvailable,setTorchAvailable]=useState(false),[torch,setTorch]=useState(false),[flash,setFlash]=useState(false);
  const lastFile=useRef<string|null>(null);const [lastPreview,setLastPreview]=useState<string|null>(null);
  const pinch=useRef<{distance:number;zoom:number}|null>(null);
  const touches=useRef(new Map<number,{x:number;y:number}>());
  const stopStream=()=>{stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;const v=video.current;if(v){v.pause();v.srcObject=null;}};
  useEffect(()=>{
    mounted.current=true;
    const prev=document.body.style.overflow;document.body.style.overflow='hidden';
    const observer=new ResizeObserver(entries=>{const r=entries[0]?.contentRect;if(r)setAvailable({width:r.width,height:r.height});});
    if(preview.current)observer.observe(preview.current);
    return()=>{mounted.current=false;observer.disconnect();document.body.style.overflow=prev;if(lastFile.current)URL.revokeObjectURL(lastFile.current);};
  },[]);
  useEffect(()=>{
    const id=++generation.current;let cancelled=false,timeout:number|undefined;
    const active=()=>!cancelled&&mounted.current&&generation.current===id;
    const stop=()=>{if(timeout!==undefined)window.clearTimeout(timeout);stopStream();};
    const fail=(reason:unknown)=>{if(!active())return;cancelled=true;stop();setState('error');setMessage(cameraError(reason));};
    const hidden=()=>{if(document.hidden&&active()){cancelled=true;stop();setState('error');setMessage('Kamera duraklatıldı. Önceki fotoğraflarınız korundu. Yeniden açabilirsiniz.');}};
    const onEnded=()=>{if(active()){cancelled=true;stop();setState('error');setMessage('Kamera bağlantısı kesildi. Yeniden açabilirsiniz.');}};
    const v=video.current;
    const updateSize=()=>{if(v&&active()&&v.videoWidth>0&&v.videoHeight>0)setDimensions({width:v.videoWidth,height:v.videoHeight});};
    const ready=()=>{if(v&&active()&&v.videoWidth>0&&v.videoHeight>0&&v.readyState>=2&&!v.paused){updateSize();if(timeout!==undefined)window.clearTimeout(timeout);setState('ready');setMessage('');}};
    async function start(){
      setMessage('');setState('loading');setTorch(false);setTorchAvailable(false);setHardwareRange(undefined);setLensChanging(false);setPhysicalUltra(false);setLensBase(1);setActiveDevice('');stopStream();
      if(!navigator.mediaDevices?.getUserMedia){fail(Error('Kamera desteği yok'));return;}
      const timeError=new Error('Kamera zaman aşımı');timeError.name='CameraTimeout';
      timeout=window.setTimeout(()=>fail(timeError),25000);
      try{
        const base:MediaTrackConstraints={width:{ideal:2560},height:{ideal:1920},frameRate:{ideal:24,max:30}};
        let acquired:MediaStream;
        try{acquired=await navigator.mediaDevices.getUserMedia({video:{...base,...(deviceId?{deviceId:{exact:deviceId}}:{facingMode:{ideal:facing}})},audio:false});}
        catch(e){if(!active())return;if(!deviceId&&['OverconstrainedError','NotFoundError'].includes((e as Error).name)){acquired=await navigator.mediaDevices.getUserMedia({video:true,audio:false});}else throw e;}
        if(!active()){acquired.getTracks().forEach(t=>t.stop());return;}
        stream.current=acquired;const track=acquired.getVideoTracks()[0];
        if(!track||!v)throw Error('Kamera görüntüsü açılamadı.');
        track.addEventListener('ended',onEnded,{once:true});
        const settings=track.getSettings?.() as CameraSettings|undefined;
        const actualId=settings?.deviceId||deviceId;
        const actualLabel=track.label||devices.find(d=>d.deviceId===actualId)?.label||'';
        const actualUltra=isUltraWideLabel(actualLabel)||Boolean(actualId&&devices.some(d=>d.deviceId===actualId&&isUltraWideLabel(d.label)));
        setActiveDevice(actualId||'');setPhysicalUltra(actualUltra);
        setLensBase(actualUltra?0.5:typeof settings?.zoom==='number'&&settings.zoom>=0.5&&settings.zoom<=4?settings.zoom:1);
        if(facing==='environment'&&!actualUltra&&actualId&&settings?.facingMode!=='user')rearMainRef.current=actualId;
        try{const caps=track.getCapabilities?.() as CameraCapabilities|undefined;setHardwareRange(caps?.zoom);setTorchAvailable(caps?.torch===true);if(caps?.focusMode?.includes('continuous'))void track.applyConstraints({advanced:[{focusMode:'continuous'} as CameraConstraints]}).catch(()=>{});}catch{/* optional hardware controls must never prevent camera use */}
        v.muted=true;v.defaultMuted=true;v.playsInline=true;v.srcObject=acquired;
        try{await v.play();if(active())ready();}catch(e){if(!active())return;if((e as Error).name==='NotAllowedError'){if(timeout!==undefined)window.clearTimeout(timeout);setState('waiting');setMessage('Canlı görüntüyü başlatmak için dokunun.');}else throw e;}
        if(navigator.mediaDevices.enumerateDevices)void navigator.mediaDevices.enumerateDevices().then(items=>{if(active())setDevices(items.filter(d=>d.kind==='videoinput'&&d.deviceId));}).catch(()=>{});
      }catch(e){fail(e);}
    }
    v?.addEventListener('loadeddata',ready);v?.addEventListener('playing',ready);v?.addEventListener('resize',updateSize);
    document.addEventListener('visibilitychange',hidden);void start();
    return()=>{cancelled=true;document.removeEventListener('visibilitychange',hidden);v?.removeEventListener('loadeddata',ready);v?.removeEventListener('playing',ready);v?.removeEventListener('resize',updateSize);stop();};
  },[attempt,facing,deviceId]);
  const restart=()=>{if(busy)return;setAttempt(a=>a+1);};
  const resumePreview=()=>{const v=video.current;if(!v)return;void v.play().then(()=>{if(v.videoWidth&&v.videoHeight&&v.readyState>=2){setDimensions({width:v.videoWidth,height:v.videoHeight});setState('ready');setMessage('');}}).catch(()=>{setState('error');setMessage('Kamera önizlemesi açılamadı. Yeniden açın veya cihaz kamerasından seçin.');});};
  const switchCamera=()=>{if(busy||lensChanging)return;const next=facing==='environment'?'user':'environment';setZoom(1);setDeviceId('');setFacing(next);};
  const ultraDevice=findUltraWide(devices);
  const halfAvailable=facing==='environment'&&(physicalUltra||Boolean(ultraDevice)||acceptsHalfZoom(hardwareRange));
  async function selectLens(preset:0.5|1|2|3|4){
    if(busy||lensChanging||state!=='ready')return;
    setMessage('');
    if(preset===0.5){
      if(!halfAvailable)return;
      setZoom(1);
      if(physicalUltra||lensBase===0.5)return;
      if(ultraDevice&&ultraDevice.deviceId!==activeDevice){setState('loading');setDeviceId(ultraDevice.deviceId);return;}
      const track=stream.current?.getVideoTracks()[0];
      if(!track||!acceptsHalfZoom(hardwareRange))return;
      setLensChanging(true);
      try{
        await track.applyConstraints({advanced:[{zoom:0.5} as CameraConstraints]});
        if(stream.current?.getVideoTracks()[0]!==track)return;
        const actual=(track.getSettings() as CameraSettings).zoom;
        if(typeof actual!=='number'||Math.abs(actual-0.5)>0.05)throw Error('not confirmed');
        setLensBase(actual);
      }catch{setMessage('Tarayıcı 0.5× kamera geçişini doğrulamadı. Cihaz kamerasını kullanabilirsiniz.');}
      finally{setLensChanging(false);}
      return;
    }
    if(physicalUltra){
      const standard=rearMainRef.current||findStandardRear(devices)?.deviceId||'';
      if(standard&&standard!==activeDevice){setZoom(preset);setState('loading');setDeviceId(standard);return;}
      if(deviceId){setZoom(preset);setState('loading');setDeviceId('');return;}
      setZoom(Math.min(4,preset/0.5));return;
    }
    if(Math.abs(lensBase-1)>0.05&&hardwareRange){
      const track=stream.current?.getVideoTracks()[0];if(!track)return;
      setLensChanging(true);
      try{
        await track.applyConstraints({advanced:[{zoom:1} as CameraConstraints]});
        if(stream.current?.getVideoTracks()[0]!==track)return;
        const actual=(track.getSettings() as CameraSettings).zoom;
        if(typeof actual!=='number'||Math.abs(actual-1)>0.05)throw Error('not confirmed');
        setLensBase(actual);setZoom(preset);
      }catch{setMessage('Kamera zoomu sıfırlanamadı; yeniden açılıyor.');setZoom(preset);setAttempt(x=>x+1);}
      finally{setLensChanging(false);}
      return;
    }
    setZoom(preset);
  }
  async function toggleTorch(){
    const track=stream.current?.getVideoTracks()[0];if(!track||!torchAvailable)return;
    try{await track.applyConstraints({advanced:[{torch:!torch} as CameraConstraints]});if(mounted.current)setTorch(v=>!v);}
    catch{setMessage('Bu kamera ışığı kontrol edilemiyor.');setTorchAvailable(false);}
  }
  async function capture(){
    if(inFlight.current||lensChanging)return;
    if(state!=='ready'||!video.current||video.current.readyState<2){setMessage('Kamera görüntüsü hazır değil. Yeniden açmayı deneyin.');return;}
    inFlight.current=true;setBusy(true);setMessage('');
    try{
      const blob=await captureFrame(video.current,zoom,rotation,framing);
      await onShot(new File([blob],`foto_${Date.now()}_${count+1}.jpg`,{type:'image/jpeg'}));
      if(mounted.current){
        setCount(n=>n+1);if(lastFile.current)URL.revokeObjectURL(lastFile.current);lastFile.current=URL.createObjectURL(blob);setLastPreview(lastFile.current);
        setFlash(true);window.setTimeout(()=>{if(mounted.current)setFlash(false);},130);
        if(mode==='single')onClose();
      }
    }catch(e){if(mounted.current)setMessage(e instanceof Error?e.message:'Fotoğraf kaydedilemedi. Önceki çekimler korunuyor; tekrar deneyin.');}
    finally{inFlight.current=false;if(mounted.current)setBusy(false);}
  }
  const crop=cameraCrop(dimensions.width,dimensions.height,zoom,rotation,framing);
  const stageW=Math.max(1,Math.min(available.width||1,(available.height||1)*crop.aspect));
  const stageH=stageW/crop.aspect;
  const scale=stageW/(rotation===90||rotation===270?crop.h:crop.w);
  const displayZoom=effectiveCameraZoom(lensBase,zoom);
  const changeZoom=(n:number)=>{if(busy||lensChanging)return;setZoom(Math.max(1,Math.min(4,Math.round(n*10)/10)));};
  const label=mode==='series'?'Seri fotoğraf çekimi':'Tekli fotoğraf çekimi';
  return createPortal(<div role="dialog" aria-modal="true" aria-label={label} className="mulk-camera-shell fixed inset-0 z-[100] bg-[#080F19] text-white overflow-hidden"
    style={{height:'100dvh',paddingTop:'env(safe-area-inset-top)',paddingBottom:'env(safe-area-inset-bottom)',paddingLeft:'env(safe-area-inset-left)',paddingRight:'env(safe-area-inset-right)'}}>
    <style>{`
      .mulk-camera-shell{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}
      .mulk-camera-head{grid-column:1/-1}
      .mulk-camera-controls{min-height:0;max-height:45dvh;overflow-y:auto}
      @media(orientation:landscape) and (max-height:600px){.mulk-camera-shell{grid-template-columns:minmax(0,1fr) minmax(164px,235px);grid-template-rows:auto minmax(0,1fr)}.mulk-camera-controls{max-height:none;overflow:auto}.mulk-camera-head{padding-top:5px!important;padding-bottom:5px!important}.mulk-camera-capture{flex-wrap:wrap;justify-content:center!important}.mulk-camera-zoom-controls{flex-wrap:wrap;justify-content:center!important}.mulk-camera-zoom-controls select{width:100%}}
      @media(max-height:550px) and (orientation:portrait){.mulk-camera-head{padding-top:5px!important;padding-bottom:5px!important}.mulk-camera-controls{max-height:47dvh}}
    `}</style>
    <header className="mulk-camera-head flex items-center justify-between px-3 py-3 gap-2">
      <div className="min-w-0"><p className="font-bold text-sm truncate">{title}</p><p aria-live="polite" className="text-xs text-teal-300 mt-0.5">{count} fotoğraf kaydedildi · {mode==='series'?'Seri çekim':'Tekli çekim'}</p></div>
      <button disabled={busy} onClick={onClose} type="button" aria-label="Kamerayı kapat" className="p-2.5 rounded-xl bg-white/10 disabled:opacity-40"><X className="w-5 h-5"/></button>
    </header>
    <div ref={preview} className="relative min-h-0 min-w-0 bg-black flex items-center justify-center overflow-hidden">
      <div data-testid="camera-frame" className="relative overflow-hidden rounded-lg" style={{width:stageW,height:stageH,touchAction:'none'}}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);touches.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touches.current.size===2){const [a,b]=[...touches.current.values()];pinch.current={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom};}}}
        onPointerMove={e=>{if(!touches.current.has(e.pointerId))return;touches.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch.current&&touches.current.size===2){const [a,b]=[...touches.current.values()];changeZoom(pinch.current.zoom*Math.hypot(a.x-b.x,a.y-b.y)/pinch.current.distance);}}}
        onPointerUp={e=>{touches.current.delete(e.pointerId);pinch.current=null;}} onPointerCancel={e=>{touches.current.delete(e.pointerId);pinch.current=null;}}>
        <video ref={video} autoPlay muted playsInline aria-label="Canlı kamera önizlemesi" className={state==='ready'?'':'opacity-0'}
          style={{position:'absolute',left:'50%',top:'50%',width:dimensions.width*scale,height:dimensions.height*scale,maxWidth:'none',maxHeight:'none',transform:`translate(-50%,-50%) rotate(${rotation}deg)`,pointerEvents:'none'}}/>
        {grid&&state==='ready'&&<div aria-hidden className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">{Array.from({length:9},(_,i)=><div key={i} className="border-[0.5px] border-white/30"/>)}</div>}
        {flash&&<div className="absolute inset-0 bg-white/60 pointer-events-none"/>}
      </div>
      {state==='ready'&&<span className="absolute top-2 left-2 rounded bg-black/65 text-xs px-2 py-1">{dimensions.width} × {dimensions.height}</span>}
      {state!=='ready'&&<div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center gap-2 overflow-auto">
        <Camera className="w-8 h-8 text-slate-400 shrink-0"/>
        <p className="text-xs sm:text-sm max-w-sm" role="status">{state==='loading'?'Kamera açılıyor…':message}</p>
        {state==='waiting'&&<button type="button" onClick={resumePreview} className="px-3 py-2 rounded-lg bg-[#167D70] font-semibold text-sm">Önizlemeyi başlat</button>}
        {state==='error'&&<button type="button" onClick={restart} className="px-3 py-2 rounded-lg bg-white/15 flex gap-1 items-center text-sm"><RotateCcw className="w-4 h-4"/> Yeniden aç</button>}
        {onFallback&&<button type="button" disabled={busy} onClick={()=>{stopStream();onFallback();}} className="px-3 py-2 rounded-lg bg-white/15 text-sm">Cihaz kamerası / dosya seç</button>}
      </div>}
    </div>
    <footer className="mulk-camera-controls px-3 py-2 bg-[#080F19] space-y-2">
      {state==='ready'&&message&&<p role="alert" className="text-amber-300 text-xs text-center">{message}</p>}
      <div className="flex flex-wrap justify-center gap-1.5">
        <button disabled={busy} type="button" onClick={switchCamera} aria-label="Ön arka kamerayı değiştir" className="rounded-lg bg-white/10 px-2 py-2 text-xs flex items-center gap-1"><SwitchCamera size={15}/> <span>{facing==='environment'?'Arka':'Ön'}</span></button>
        <button disabled={busy} type="button" aria-label="Fotoğrafı 90 derece döndür" onClick={()=>setRotation(r=>((r+90)%360) as Rotation)} className="rounded-lg bg-white/10 px-2 py-2 text-xs flex items-center gap-1"><RotateCw size={15}/> {rotation}°</button>
        <button type="button" aria-label="Izgarayı aç veya kapat" aria-pressed={grid} onClick={()=>setGrid(x=>!x)} className="rounded-lg bg-white/10 px-2 py-2 text-xs flex items-center gap-1"><Grid3X3 size={15}/> Izgara</button>
        {torchAvailable&&<button type="button" disabled={busy} onClick={()=>void toggleTorch()} aria-pressed={torch} className="rounded-lg bg-white/10 px-2 py-2 text-xs flex items-center gap-1"><Flashlight size={15}/> Işık</button>}
      </div>
      {devices.length>1&&<label className="flex items-center gap-2 text-xs">Kamera<select aria-label="Kamera cihazı" disabled={busy||lensChanging} value={deviceId} onChange={e=>{setZoom(1);setDeviceId(e.target.value);}} className="min-w-0 flex-1 rounded-lg bg-white/10 text-white px-2 py-1.5"><option value="" className="bg-slate-900">Otomatik kamera</option>{devices.map((d,i)=><option className="bg-slate-900" key={d.deviceId} value={d.deviceId}>{d.label||`Kamera ${i+1}`}</option>)}</select></label>}
      <div className="flex flex-wrap items-center gap-2 justify-center mulk-camera-zoom-controls">
        <div role="group" aria-label="Kamera lensleri" className="flex items-center gap-1 rounded-full bg-black/45 border border-white/10 px-2 py-1.5">
          {([0.5,1,2,3,4] as const).map(preset=>{
            const disabled=busy||lensChanging||state!=='ready'||(preset===0.5&&!halfAvailable);
            const selected=Math.abs(displayZoom-preset)<0.05&&!(preset===0.5&&!halfAvailable);
            return <button type="button" key={preset} aria-label={preset+'×'} aria-pressed={selected}
              title={preset===0.5&&!halfAvailable?'Bu cihaz veya tarayıcı ultra geniş kamerayı sunmuyor':preset===0.5?'Ultra geniş kamera / cihaz zoomu':preset===1?'Normal kamera':preset+'× dijital kadraj'}
              disabled={disabled} onClick={()=>void selectLens(preset)} className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full shrink-0 text-xs tabular-nums font-bold transition-colors disabled:opacity-30 ${selected?'bg-[#F7CD57] text-black ring-2 ring-[#F7CD57]/40':'bg-white/10 text-white'}`}>{preset}×</button>;
          })}
        </div>
        <select aria-label="Fotoğraf oranı" disabled={busy||lensChanging} value={framing} onChange={e=>setFraming(e.target.value as Framing)} className="rounded-lg bg-white/10 text-white px-2 py-2 text-xs">{Object.keys(FRAMINGS).map(f=><option value={f} key={f} className="bg-slate-900">{f==='full'?'Tam':f}</option>)}</select>
      </div>
      {state==='ready'&&facing==='environment'&&!halfAvailable&&<p className="text-[10px] text-center text-slate-400">0.5× yalnızca desteklenen ultra geniş kamerada kullanılabilir.</p>}
      <div className="mulk-camera-capture flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-2">{lastPreview&&<img src={lastPreview} alt="Son çekilen fotoğraf" className="w-10 h-10 object-cover rounded-lg shrink-0"/>}<span className="text-[10px] text-slate-400">{busy?'Kaydediliyor…':lensChanging?'Lens değişiyor…':physicalUltra&&zoom===1?'0.5× Ultra geniş':zoom>1?`${displayZoom}× Dijital`:`${displayZoom}× Kamera`}</span></div>
        <button type="button" disabled={state!=='ready'||busy||lensChanging} onClick={()=>void capture()} aria-label="Fotoğraf çek" className="w-14 h-14 shrink-0 rounded-full border-4 border-white bg-white/20 flex items-center justify-center disabled:opacity-40"><span className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-[#167D70]"><Camera className="w-5 h-5"/></span></button>
        <div className="flex-1 flex justify-end"><button type="button" disabled={busy} onClick={onClose} className="px-3 py-2 rounded-xl text-sm font-semibold bg-[#167D70] flex items-center gap-1 disabled:opacity-40"><Check className="w-4 h-4"/> Bitir</button></div>
      </div>
      {state==='ready'&&onFallback&&<button type="button" disabled={busy} onClick={()=>{stopStream();onFallback();}} className="w-full rounded-lg bg-white/10 py-2 text-xs font-semibold flex justify-center gap-1 items-center"><ImagePlus size={14}/> Cihaz kamerası / dosya seç</button>}
    </footer>
  </div>,document.body);
}
