import {registerPlugin} from '@capacitor/core';
import {blobBase64,isNativeIOS} from './nativePlatform';
import {getMediaAsset} from '../db/indexedDb';
import type {PropertyRecord} from '../types/crm';

export interface GalleryBridge {
  authorize():Promise<{granted:boolean}>;
  savePhoto(options:{dataBase64:string}):Promise<{saved:boolean}>;
}
const NativeGallery=registerPlugin<GalleryBridge>('MulkProGallery');
export const PHOTO_GALLERY_MAX_BYTES=32*1024*1024;
export const canSaveToGallery=()=>isNativeIOS();
export interface GalleryResult {saved:string[];failed:string[];denied:boolean}
export async function savePropertyPhotosToGallery(
  property:PropertyRecord,
  selectedIds?:readonly string[],
  onProgress?:(finished:number,total:number)=>void,
  bridge:GalleryBridge=NativeGallery,
):Promise<GalleryResult>{
  const selected=selectedIds?new Set(selectedIds):null;
  const ids=[...new Set(property.photoRooms.flatMap(r=>r.mediaIds))].filter(id=>!selected||selected.has(id));
  const result:GalleryResult={saved:[],failed:[],denied:false};
  if(!ids.length)return result;
  if(!(await bridge.authorize()).granted)return {...result,failed:ids,denied:true};
  onProgress?.(0,ids.length);
  // Only send one original file at a time. No full-library access or network transfer.
  for(const id of ids){
    try{
      const asset=await getMediaAsset(id);
      if(!asset||asset.kind!=='photo'||asset.propertyId!==property.id||asset.agencyId!==property.agencyId
        ||!asset.originalBlob.size||asset.originalBlob.size>PHOTO_GALLERY_MAX_BYTES)throw Error('Fotoğraf kullanılamıyor.');
      const saved=await bridge.savePhoto({dataBase64:await blobBase64(asset.originalBlob)});
      if(saved.saved!==true)throw Error('Fotoğraf kaydedilemedi.');
      result.saved.push(id);
    }catch{result.failed.push(id);}
    onProgress?.(result.saved.length+result.failed.length,ids.length);
  }
  return result;
}
