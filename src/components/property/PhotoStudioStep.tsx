import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  FolderInput,
  ImagePlus,
  Pencil,
  Plus,
  Star,
  Trash2,
  Video,
  X,
  Maximize2,
} from 'lucide-react';
import { PhotoRoomGroup, PropertyCategory } from '../../types/crm';
import { generateId } from '../../constants/catalog';
import { saveMediaAsset } from '../../db/indexedDb';
import { MediaImage, MediaVideo } from '../common/MediaImage';
import { ContinuousCamera } from './ContinuousCamera';
import { normalizePhotoFile } from '../../services/photoCapture';

interface PhotoStudioStepProps {
  agencyId: string;
  propertyId: string;
  category: PropertyCategory;
  photoRooms: PhotoRoomGroup[];
  coverMediaId?: string;
  videoMediaIds: string[];
  onChangeRooms: (rooms: PhotoRoomGroup[]) => void;
  onChangeCover: (mediaId?: string) => void;
  onChangeVideos: (videoIds: string[]) => void;
  onBusyChange: (busy:boolean)=>void;
  onMediaAdded: (id:string)=>void;
  onMediaRemoved: (id:string)=>void;
}

export const PhotoStudioStep: React.FC<PhotoStudioStepProps> = ({
  agencyId,
  propertyId,
  category,
  photoRooms,
  coverMediaId,
  videoMediaIds,
  onChangeRooms,
  onChangeCover,
  onChangeVideos,
  onBusyChange,onMediaAdded,onMediaRemoved,
}) => {
  const [activeRoomId, setActiveRoomId] = useState<string>(photoRooms[0]?.id || '');
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomFloor, setNewRoomFloor] = useState<PhotoRoomGroup['floorLevel']>('genel');
  const [renamingRoomId, setRenamingRoomId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [movingMedia, setMovingMedia] = useState<{ mediaId: string; fromRoomId: string } | null>(null);
  const [lightboxMediaId, setLightboxMediaId] = useState<string | null>(null);

  const [cameraRoomId,setCameraRoomId]=useState<string|null>(null);
  const [cameraMode,setCameraMode]=useState<'single'|'series'>('series');
  const pendingPhotoRoom=useRef<string|null>(null);
  const [photoError,setPhotoError]=useState('');
  const processing=useRef(false);
  const roomRef=useRef(photoRooms);roomRef.current=photoRooms;
  const coverRef=useRef(coverMediaId);coverRef.current=coverMediaId;
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const activeRoom = photoRooms.find((r) => r.id === activeRoomId) || photoRooms[0];
  const totalPhotos = photoRooms.reduce((sum, r) => sum + r.mediaIds.length, 0);
  const missingRequiredRooms = photoRooms.filter((r) => r.required && r.mediaIds.length === 0);

  const addPhotoFiles = async (files: File[],roomId:string) => {
    if(!files.length)return;
    if(processing.current)throw Error('Önceki fotoğraflar kaydediliyor. Lütfen bekleyin.');
    processing.current=true;onBusyChange(true);
    setPhotoError('');setUploadProgress({done:0,total:files.length});
    let failures=0,saved=0,lastFailure='';
    try{
      for(let i=0;i<files.length;i++){
        try{
          if(!roomRef.current.some(r=>r.id===roomId))throw Error('Çekim alanı bulunamadı.');
          const file=normalizePhotoFile(files[i]),asset=await saveMediaAsset({agencyId,propertyId,kind:'photo',file,fileName:file.name,mimeType:file.type});
          onMediaAdded(asset.id);
          const updated=roomRef.current.map(r=>r.id===roomId?{...r,mediaIds:[...r.mediaIds,asset.id]}:r);
          roomRef.current=updated;onChangeRooms(updated);
          if(!coverRef.current){coverRef.current=asset.id;onChangeCover(asset.id);}
          saved++;
        }catch(e){failures++;lastFailure=e instanceof Error?e.message:'Dosya kaydedilemedi.';}
        setUploadProgress({done:i+1,total:files.length});
      }
      if(failures){const msg=`${saved} fotoğraf kaydedildi, ${failures} eklenemedi. ${lastFailure}`;setPhotoError(msg);throw Error(msg);}
    }finally{processing.current=false;onBusyChange(false);setUploadProgress(null);}
  };
  const handlePhotoFiles=(files:FileList|null)=>{
    const roomId=pendingPhotoRoom.current||activeRoom?.id;pendingPhotoRoom.current=null;
    if(!roomId||!files?.length)return;
    const selected=Array.from(files);
    void addPhotoFiles(selected,roomId).catch(e=>setPhotoError(e instanceof Error?e.message:'Fotoğraf eklenemedi.'));
  };

  const handleVideoFiles = async (files: FileList | null) => {
    if (!files?.length||processing.current) return;
    const list=Array.from(files).filter(f=>f.type.startsWith('video/'));
    if(!list.length)return;
    processing.current=true;onBusyChange(true);setUploadProgress({done:0,total:list.length});setPhotoError('');
    const newIds=[...videoMediaIds];
    try{
      for(let i=0;i<list.length;i++){
        const file=list[i],asset=await saveMediaAsset({agencyId,propertyId,kind:'video',file,fileName:file.name||`video_${Date.now()}.mp4`,mimeType:file.type});
        onMediaAdded(asset.id);newIds.push(asset.id);onChangeVideos([...newIds]);setUploadProgress({done:i+1,total:list.length});
      }
    }catch{setPhotoError('Video kaydedilemedi. Önceki kayıtlar korunuyor.');}
    finally{processing.current=false;onBusyChange(false);setUploadProgress(null);}
  };

  // Only change the editor's references. Original files remain until Save;
  // cancelling an edit can never delete the existing portfolio's photos.
  const handleDeletePhoto = (roomId:string,mediaId:string)=>{
    if(processing.current)return;
    const updated=photoRooms.map(r=>r.id===roomId?{...r,mediaIds:r.mediaIds.filter(id=>id!==mediaId)}:r);
    onMediaRemoved(mediaId);onChangeRooms(updated);
    if(coverMediaId===mediaId&&!updated.some(r=>r.mediaIds.includes(mediaId)))onChangeCover(updated.flatMap(r=>r.mediaIds)[0]);
  };
  const handleDeleteVideo=(mediaId:string)=>{
    if(processing.current)return;
    onMediaRemoved(mediaId);onChangeVideos(videoMediaIds.filter(id=>id!==mediaId));
  };

  const handleReorderPhoto = (roomId: string, index: number, delta: -1 | 1) => {
    const room = photoRooms.find((r) => r.id === roomId);
    if (!room) return;
    const target = index + delta;
    if (target < 0 || target >= room.mediaIds.length) return;
    const nextIds = [...room.mediaIds];
    [nextIds[index], nextIds[target]] = [nextIds[target], nextIds[index]];
    onChangeRooms(photoRooms.map((r) => (r.id === roomId ? { ...r, mediaIds: nextIds } : r)));
  };

  const handleMovePhotoToRoom = (targetRoomId: string) => {
    if (!movingMedia || movingMedia.fromRoomId === targetRoomId) {
      setMovingMedia(null);
      return;
    }
    const updated = photoRooms.map((r) => {
      if (r.id === movingMedia.fromRoomId) {
        return { ...r, mediaIds: r.mediaIds.filter((id) => id !== movingMedia.mediaId) };
      }
      if (r.id === targetRoomId) {
        return { ...r, mediaIds: [...r.mediaIds, movingMedia.mediaId] };
      }
      return r;
    });
    onChangeRooms(updated);
    setMovingMedia(null);
  };

  const handleAddRoom = () => {
    if (!newRoomName.trim()) return;
    const created: PhotoRoomGroup = {
      id: generateId('room'),
      name: newRoomName.trim(),
      floorLevel: category === 'dubleks' ? newRoomFloor : 'genel',
      mediaIds: [],
      required: false,
    };
    onChangeRooms([...photoRooms, created]);
    setActiveRoomId(created.id);
    setNewRoomName('');
  };

  const handleDeleteRoom = (roomId: string) => {
    if (photoRooms.length <= 1||processing.current) return;
    const room=photoRooms.find(r=>r.id===roomId);
    if(room?.mediaIds.length&&!window.confirm(`${room.name} alanı ve ${room.mediaIds.length} fotoğrafı kayıttan çıkarılsın mı? Kaydetmeden önce vazgeçebilirsiniz.`))return;
    room?.mediaIds.forEach(onMediaRemoved);
    const next = photoRooms.filter((r) => r.id !== roomId);
    if(coverMediaId&&!next.some(r=>r.mediaIds.includes(coverMediaId)))onChangeCover(next.flatMap(r=>r.mediaIds)[0]);
    onChangeRooms(next);
    if (activeRoomId === roomId) {
      setActiveRoomId(next[0].id);
    }
  };

  const handleSaveRename = (roomId: string) => {
    if (!renameText.trim()) {
      setRenamingRoomId(null);
      return;
    }
    onChangeRooms(
      photoRooms.map((r) => (r.id === roomId ? { ...r, name: renameText.trim() } : r))
    );
    setRenamingRoomId(null);
  };

  const floorSections =
    category === 'dubleks'
      ? [
          { key: 'genel', label: 'Genel / Dış Cephe' },
          { key: 'alt_kat', label: 'Alt Kat' },
          { key: 'ust_kat', label: 'Üst Kat' },
        ]
      : [{ key: 'all', label: 'Çekim Listesi' }];

  return (
    <div className="space-y-5">
      {cameraRoomId&&<ContinuousCamera mode={cameraMode} title={photoRooms.find(r=>r.id===cameraRoomId)?.name||'Portföy fotoğrafı'} onShot={file=>addPhotoFiles([file],cameraRoomId)} onClose={()=>setCameraRoomId(null)} onFallback={()=>{pendingPhotoRoom.current=cameraRoomId;setCameraRoomId(null);cameraInputRef.current?.click();}}/>}
      {photoError&&<p role="alert" className="text-sm text-red-600">{photoError}</p>}
      {/* Progress & Missing checklist banner */}
      <div className="bg-slate-50 dark:bg-slate-900/70 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-[#182230] dark:text-white">
            Toplam {totalPhotos} Fotoğraf · {videoMediaIds.length} Video
          </p>
          <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
            {missingRequiredRooms.length === 0
              ? 'Temel çekim alanlarının tamamı fotoğraflandı.'
              : `${missingRequiredRooms.length} önerilen alan henüz çekilmedi: ${missingRequiredRooms
                  .slice(0, 3)
                  .map((r) => r.name)
                  .join(', ')}${missingRequiredRooms.length > 3 ? '...' : ''}`}
          </p>
        </div>
        <span className="text-xs text-[#167D70] dark:text-teal-400 font-medium">
          Orijinal dosyalar saklanır
        </span>
      </div>

      {/* Upload Progress */}
      {uploadProgress && (
        <div className="p-3.5 rounded-xl bg-[#122B40] text-white flex items-center justify-between text-xs font-medium">
          <span>
            Fotoğraflar / videolar kaydediliyor ({uploadProgress.done} /{' '}
            {uploadProgress.total})...
          </span>
          <span className="font-mono-num">
            %{Math.round((uploadProgress.done / uploadProgress.total) * 100)}
          </span>
        </div>
      )}

      {activeRoom&&<div className="rounded-2xl border border-teal-200 dark:border-teal-900 bg-white dark:bg-[#131E2C] p-3.5 space-y-3">
        <div><p className="text-[11px] uppercase tracking-wider font-semibold text-[#167D70]">Çekim alanı</p><p className="font-bold text-base">{activeRoom.name} <span className="text-xs font-medium text-slate-500">· {activeRoom.mediaIds.length} fotoğraf</span></p><p className="text-xs text-slate-500 mt-1">Aşağıdan alanı seç, kamerayı aç ve istediğin kadar fotoğraf çek.</p></div>
            {/* Main capture controls */}
            <div className="flex flex-wrap gap-2 w-full">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handlePhotoFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*,.heic,.heif,.avif,.jpg,.jpeg,.png,.webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  handlePhotoFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  handleVideoFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              <button type="button" disabled={!!uploadProgress} onClick={()=>{setCameraMode('single');setCameraRoomId(activeRoom.id);}} className="min-h-[52px] flex-1 basis-[120px] px-3 rounded-xl border border-teal-300 bg-teal-50 text-[#167D70] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40">
                <Camera className="w-4 h-4"/> Tek Fotoğraf Çek
              </button>
              <button
                type="button"
                onClick={() => {setCameraMode('series');setCameraRoomId(activeRoom.id);}}
                disabled={!!uploadProgress}
                className="flex-1 basis-[120px] min-h-[52px] px-3 rounded-xl bg-[#167D70] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <Camera className="w-4 h-4" />
                <span>Seri Fotoğraf Çek</span>
              </button>
              <button
                type="button"
                onClick={() => {pendingPhotoRoom.current=activeRoom.id;galleryInputRef.current?.click();}}
                disabled={!!uploadProgress}
                className="flex-1 basis-[120px] min-h-[52px] px-3 rounded-xl bg-[#122B40] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Galeriden Toplu Seç</span>
              </button>
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                disabled={!!uploadProgress}
                className="min-h-[44px] w-full px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#182230] dark:text-slate-200 flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <Video className="w-4 h-4" />
                <span>Video Ekle</span>
              </button>
            </div>
      </div>}
      {/* Room Checklist Groups (Duplex supports Alt Kat / Üst Kat grouping) */}
      <div className="space-y-3">
        {floorSections.map((section) => {
          const list =
            section.key === 'all'
              ? photoRooms
              : photoRooms.filter((r) => (r.floorLevel || 'genel') === section.key);
          if (list.length === 0) return null;
          return (
            <div key={section.key}>
              <p className="text-xs font-semibold text-[#718096] dark:text-slate-400 mb-2">
                {section.label}
              </p>
              <div className="flex flex-wrap gap-2">
                {list.map((room) => {
                  const selected = activeRoom?.id === room.id;
                  const hasPhotos = room.mediaIds.length > 0;
                  return (
                    <button
                      key={room.id}
                      type="button"
                      disabled={!!uploadProgress}
                      onClick={() => setActiveRoomId(room.id)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                        selected
                          ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70] dark:border-[#167D70]'
                          : hasPhotos
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                            : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-700 text-[#182230] dark:text-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {hasPhotos && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      <span>{room.name}</span>
                      <span className="font-mono-num opacity-75">({room.mediaIds.length})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Add Custom Room */}
        <div className="flex flex-wrap gap-2 pt-1">
          <input
            type="text"
            value={newRoomName}
            onChange={(e) => setNewRoomName(e.target.value)}
            placeholder="Yeni alan ekle (ör. Kiler, Havuz Başı)"
            className="flex-1 min-w-[180px] min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#182230] dark:text-white"
          />
          {category === 'dubleks' && (
            <select
              value={newRoomFloor}
              onChange={(e) => setNewRoomFloor(e.target.value as PhotoRoomGroup['floorLevel'])}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#182230] dark:text-white"
            >
              <option value="alt_kat">Alt Kat</option>
              <option value="ust_kat">Üst Kat</option>
              <option value="genel">Genel</option>
            </select>
          )}
          <button
            type="button"
            disabled={!!uploadProgress}
            onClick={handleAddRoom}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#122B40] dark:text-white flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Alan Ekle</span>
          </button>
        </div>
      </div>

      {/* Active Room Capture & Management Panel */}
      {activeRoom && (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {renamingRoomId === activeRoom.id ? (
              <div className="flex items-center gap-2 flex-1">
                <input
                  type="text"
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  className="flex-1 min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => handleSaveRename(activeRoom.id)}
                  className="px-3 py-2 rounded-lg bg-[#122B40] text-white text-xs font-semibold"
                >
                  Kaydet
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-[#182230] dark:text-white">
                  {activeRoom.name}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingRoomId(activeRoom.id);
                    setRenameText(activeRoom.name);
                  }}
                  aria-label="Alan adını düzenle"
                  className="p-1.5 text-slate-400 hover:text-[#122B40] dark:hover:text-white"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {photoRooms.length > 1 && (
                  <button
                    type="button"
                    disabled={!!uploadProgress}
                    onClick={() => handleDeleteRoom(activeRoom.id)}
                    aria-label="Alanı sil"
                    className="p-1.5 text-slate-400 hover:text-[#DC2626]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}


          </div>

          {activeRoom.mediaIds.length === 0 ? (
            <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center">
              <Camera className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-medium text-[#182230] dark:text-white">
                "{activeRoom.name}" için henüz fotoğraf eklenmedi
              </p>
              <p className="text-xs text-[#718096] dark:text-slate-400 mt-1">
                Kamerayla doğrudan çekebilir veya galeriden birden fazla fotoğraf yükleyebilirsiniz.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {activeRoom.mediaIds.map((mId, idx) => {
                const isCover = coverMediaId === mId;
                return (
                  <div
                    key={mId}
                    className={`rounded-xl overflow-hidden border ${
                      isCover
                        ? 'border-[#167D70] ring-2 ring-[#167D70]/30'
                        : 'border-slate-200 dark:border-slate-700'
                    } bg-slate-50 dark:bg-slate-900 flex flex-col`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden">
                      <MediaImage mediaId={mId} alt={`${activeRoom.name} ${idx + 1}`} />
                      <button
                        type="button"
                        onClick={() => setLightboxMediaId(mId)}
                        aria-label="Tam Ekran"
                        className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/55 text-white flex items-center justify-center"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                      {isCover && (
                        <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-[#167D70] text-white text-[10px] font-bold">
                          Kapak
                        </span>
                      )}
                    </div>

                    <div className="p-1.5 flex items-center justify-between gap-1 bg-white dark:bg-[#131E2C]">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleReorderPhoto(activeRoom.id, idx, -1)}
                          disabled={!!uploadProgress||idx === 0}
                          className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                          title="Sola Taşı"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorderPhoto(activeRoom.id, idx, 1)}
                          disabled={!!uploadProgress||idx === activeRoom.mediaIds.length - 1}
                          className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                          title="Sağa Taşı"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={!!uploadProgress}
                          onClick={() => onChangeCover(mId)}
                          className={`p-1.5 rounded-md ${
                            isCover ? 'text-[#F59E0B]' : 'text-slate-400 hover:text-[#F59E0B]'
                          }`}
                          title="Kapak Yap"
                        >
                          <Star className="w-3.5 h-3.5" fill={isCover ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          disabled={!!uploadProgress}
                          onClick={() => setMovingMedia({ mediaId: mId, fromRoomId: activeRoom.id })}
                          className="p-1.5 rounded-md text-slate-400 hover:text-[#122B40] dark:hover:text-white"
                          title="Başka Odaya Taşı"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePhoto(activeRoom.id, mId)}
                          disabled={!!uploadProgress}
                          aria-label="Fotoğrafı kaldır"
                          className="p-2 rounded-md text-slate-400 hover:text-[#DC2626] disabled:opacity-40"
                          title="Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Uploaded Videos Panel */}
      {videoMediaIds.length > 0 && (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#182230] dark:text-white flex items-center gap-2">
            <Video className="w-4 h-4 text-[#167D70]" />
            <span>Eklenen Videolar ({videoMediaIds.length})</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {videoMediaIds.map((vId, idx) => (
              <div
                key={vId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50 dark:bg-slate-900 space-y-2"
              >
                <MediaVideo mediaId={vId} />
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="font-medium text-[#718096]">Video #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteVideo(vId)}
                    className="text-[#DC2626] hover:underline flex items-center gap-1 font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Sil</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Move to Room Modal */}
      {movingMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setMovingMedia(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#131E2C] rounded-2xl p-5 border border-slate-200 dark:border-slate-800"
          >
            <h4 className="text-sm font-bold text-[#182230] dark:text-white mb-3">
              Fotoğrafı Başka Alana Taşı
            </h4>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {photoRooms
                .filter((r) => r.id !== movingMedia.fromRoomId)
                .map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleMovePhotoToRoom(r.id)}
                    className="w-full min-h-[42px] px-3 rounded-xl text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 text-[#182230] dark:text-white"
                  >
                    {r.name}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxMediaId && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxMediaId(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxMediaId(null)}
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-6 h-6" />
          </button>
          <div className="max-w-4xl max-h-[88vh] w-full flex items-center justify-center">
            <MediaImage
              mediaId={lightboxMediaId}
              preferOriginal
              alt="Tam Ekran Fotoğraf"
              className="max-w-full max-h-[85vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
