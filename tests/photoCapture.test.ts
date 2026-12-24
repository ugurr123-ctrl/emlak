import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraCrop,normalizePhotoFile,MAX_PHOTO_BYTES,cameraError} from '../src/services/photoCapture';
test('camera capture geometry preserves aspect and rotation without stretching',()=>{
  const raw=cameraCrop(1920,1080,1,0,'full');assert.equal(raw.outputW,1920);assert.equal(raw.outputH,1080);
  const rotated=cameraCrop(1920,1080,2,90,'full');assert.equal(rotated.outputW,540);assert.equal(rotated.outputH,960);assert.equal(rotated.x,480);assert.equal(rotated.y,270);
  const frame=cameraCrop(1920,1080,1,0,'4:3');assert.deepEqual([frame.outputW,frame.outputH],[1440,1080]);assert.equal(frame.x,240);
  const portrait=cameraCrop(1920,1080,1,90,'3:4');assert.deepEqual([portrait.outputW,portrait.outputH],[1080,1440]);
  const square=cameraCrop(640,480,2,270,'1:1');assert.equal(square.outputW,240);assert.equal(square.outputH,240);
  assert.throws(()=>cameraCrop(0,480,1,0,'full'));
  assert.equal(cameraCrop(6000,4000,1,0,'full').outputW,4096);
});
test('photo imports allow camera and image extensions with missing MIME; reject invalid and empty',()=>{
  const bytes=new Uint8Array([1,2,3]);
  const heic=normalizePhotoFile(new File([bytes],'IMG_1.HEIC'));assert.equal(heic.type,'image/heic');assert.equal(heic.size,3);
  const jpg=normalizePhotoFile(new File([bytes],'IMG_2.jpg',{type:'application/octet-stream'}));assert.equal(jpg.type,'image/jpeg');
  const webp=new File([bytes],'img.webp',{type:'image/webp'});assert.equal(normalizePhotoFile(webp),webp);
  assert.throws(()=>normalizePhotoFile(new File([],'empty.jpg')));
  assert.throws(()=>normalizePhotoFile(new File([bytes],'x.exe',{type:'application/octet-stream'})));
  assert.throws(()=>normalizePhotoFile(new File([bytes],'x.svg',{type:'image/svg+xml'})));
  const tooLarge={size:MAX_PHOTO_BYTES+1,type:'image/jpeg',name:'x.jpg'} as File;
  assert.throws(()=>normalizePhotoFile(tooLarge),/128 MB/);
  assert.match(cameraError(new DOMException('deny','NotAllowedError')),/izni/);
});
