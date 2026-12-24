export type Rotation=0|90|180|270;
export type Framing='full'|'4:3'|'3:4'|'16:9'|'1:1';
export const FRAMINGS:Record<Framing,number|null>={full:null,'4:3':4/3,'3:4':3/4,'16:9':16/9,'1:1':1};
export const MAX_PHOTO_BYTES=128*1024*1024;
export function cameraCrop(width:number,height:number,zoom:number,rotation:Rotation,framing:Framing){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error('Kamera görüntüsü henüz hazır değil.');
  const quarter=rotation===90||rotation===270;
  const natural=quarter?height/width:width/height;
  const aspect=FRAMINGS[framing]??natural;
  const sourceAspect=quarter?1/aspect:aspect;
  let w=width,h=height;
  if(w/h>sourceAspect)w=h*sourceAspect;
  else h=w/sourceAspect;
  const factor=Math.max(1,Math.min(4,Number.isFinite(zoom)?zoom:1));
  w/=factor;h/=factor;
  const scale=Math.min(1,4096/Math.max(w,h));
  return {x:(width-w)/2,y:(height-h)/2,w,h,rotation,aspect,
    outputW:Math.max(1,Math.round((quarter?h:w)*scale)),outputH:Math.max(1,Math.round((quarter?w:h)*scale))};
}
export function captureFrame(video:HTMLVideoElement,zoom:number,rotation:Rotation,framing:Framing):Promise<Blob>{
  if(video.readyState<2||video.paused)throw Error('Kamera görüntüsü hazır değil. Bir an bekleyip tekrar deneyin.');
  const crop=cameraCrop(video.videoWidth,video.videoHeight,zoom,rotation,framing);
  const canvas=document.createElement('canvas');canvas.width=crop.outputW;canvas.height=crop.outputH;
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('Fotoğraf oluşturulamadı.');
  const quarter=rotation===90||rotation===270;
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.rotate(rotation*Math.PI/180);
  const w=quarter?canvas.height:canvas.width,h=quarter?canvas.width:canvas.height;
  ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,-w/2,-h/2,w,h);
  return new Promise((resolve,reject)=>{
    let done=false;
    const finish=(blob:Blob|null)=>{if(done)return;done=true;window.clearTimeout(timer);canvas.width=canvas.height=1;if(blob?.size)resolve(blob);else reject(Error('Fotoğraf oluşturulamadı.'));};
    const timer=window.setTimeout(()=>finish(null),8000);
    try{canvas.toBlob(finish,'image/jpeg',0.95);}catch{finish(null);}
  });
}
const extensions:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',jfif:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif',avif:'image/avif',gif:'image/gif',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff'};
const supported=new Set(Object.values(extensions));
export function normalizePhotoFile(file:File):File{
  if(!file.size)throw Error('Boş fotoğraf dosyası.');
  if(file.size>MAX_PHOTO_BYTES)throw Error('Bir fotoğraf en fazla 128 MB olabilir.');
  const ext=file.name.split('.').pop()?.toLowerCase()||'';
  const declared=file.type.toLowerCase();
  const mime=supported.has(declared)?declared:(!declared||declared==='application/octet-stream')?extensions[ext]:undefined;
  if(!mime)throw Error('Desteklenmeyen fotoğraf biçimi.');
  const name=file.name||('foto_'+Date.now()+'.jpg');
  return file.type===mime&&file.name?file:new File([file],name,{type:mime,lastModified:file.lastModified});
}
export function cameraError(reason:unknown):string {
  const name=reason instanceof Error?reason.name:(reason as {name?:string}|null)?.name;
  switch(name){
    case 'NotAllowedError':case 'PermissionDeniedError':return 'Kamera izni kapalı. Tarayıcı veya cihaz ayarlarından kameraya izin verin; alternatif olarak dosya seçebilirsiniz.';
    case 'NotFoundError':case 'DevicesNotFoundError':return 'Bu cihazda erişilebilir kamera bulunamadı. Başka bir kamera seçin veya galeriden fotoğraf ekleyin.';
    case 'NotReadableError':case 'TrackStartError':case 'AbortError':return 'Kamera başka bir uygulama tarafından kullanılıyor olabilir. Kamerayı kapatıp tekrar açın.';
    case 'OverconstrainedError':return 'Kamera seçilen çözünürlüğü desteklemiyor. Başka kamera seçin veya tekrar deneyin.';
    default:return reason instanceof Error&&reason.name==='CameraTimeout'?'Kamera izni veya görüntüsü zamanında gelmedi. İzin istemini kontrol edip tekrar deneyin.':'Kamera açılamadı. Tekrar deneyin veya cihaz kamerasından/dosyadan fotoğraf ekleyin.';
  }
}
