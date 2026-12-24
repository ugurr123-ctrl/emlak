/** Encode chosen portrait at most 256×256 JPEG; canvas strips metadata. */
export async function prepareTeamAvatar(file:File):Promise<string>{
 if(file.size>20*1024*1024)throw Error('Fotoğraf en fazla 20 MB olabilir.');
 const input=URL.createObjectURL(file);
 try{
  const image=await new Promise<HTMLImageElement>((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Fotoğraf açılamadı. JPEG veya PNG seçebilirsiniz.'));im.src=input;});
  if(!image.naturalWidth||!image.naturalHeight)throw Error('Fotoğraf geçersiz.');
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Fotoğraf hazırlanamadı.');
  const side=Math.min(image.naturalWidth,image.naturalHeight),x=(image.naturalWidth-side)/2,y=(image.naturalHeight-side)/2;
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,256,256);ctx.drawImage(image,x,y,side,side,0,0,256,256);
  for(const quality of [0.88,0.78,0.68,0.58,0.45]){
   const result=canvas.toDataURL('image/jpeg',quality);
   if(result.startsWith('data:image/jpeg;base64,')&&result.length-23<=65536)return result;
  }
  throw Error('Fotoğraf küçültülemedi. Daha küçük bir fotoğraf seçin.');
 }finally{URL.revokeObjectURL(input);}
}
