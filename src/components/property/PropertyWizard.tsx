import {canGetLocation,getCurrentLocation} from '../../services/nativePlatform';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building,
  Building2,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Home,
  Landmark,
  Layers,
  MapPin,
  Minus,
  Plus,
  Save,
  ShieldAlert,
  Store,
  Trees,
  Upload,
  Warehouse,
  X,
  Briefcase,
  HelpCircle,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  CATEGORY_LABELS,
  DEED_LABELS,
  FACADE_OPTIONS,
  FEATURE_GROUPS,
  HEATING_LABELS,
  KITCHEN_LABELS,
  LAND_CATEGORIES,
  ROOM_OPTIONS,
  TRANSACTION_LABELS,
  USAGE_LABELS,
  buildDefaultPhotoRooms,
  formatCurrency,
  formatInputThousands,
  generateId,
  generatePortfolioNo,
  parseNumericInput,
} from '../../constants/catalog';
import {
  CurrencyCode,
  DeedStatus,
  FeatureState,
  HeatingType,
  KitchenType,
  OwnerRecord,
  PropertyCategory,
  PropertyDocument,
  PropertyRecord,
  TransactionType,
  UsageStatus,
} from '../../types/crm';
import { LocationPickerMap } from '../map/LocationPickerMap';
import { PhotoStudioStep } from './PhotoStudioStep';
import { ContinuousCamera } from './ContinuousCamera';
import { normalizePhotoFile } from '../../services/photoCapture';
import { deleteMediaAsset, saveMediaAsset, commitPropertyMediaEdit,discardUnreferencedPropertyMedia } from '../../db/indexedDb';

const CATEGORY_CARDS: { id: PropertyCategory; label: string; icon: React.ElementType }[] = [
  { id: 'daire', label: 'Daire', icon: Building2 },
  { id: 'dubleks', label: 'Dubleks', icon: Layers },
  { id: 'villa', label: 'Villa', icon: Home },
  { id: 'mustakil_ev', label: 'Müstakil Ev', icon: Home },
  { id: 'rezidans', label: 'Rezidans', icon: Building },
  { id: 'arsa', label: 'Arsa', icon: Landmark },
  { id: 'tarla', label: 'Tarla', icon: Trees },
  { id: 'dukkan', label: 'Dükkan', icon: Store },
  { id: 'ofis', label: 'Ofis', icon: Briefcase },
  { id: 'depo', label: 'Depo', icon: Warehouse },
  { id: 'bina', label: 'Bina', icon: Building },
  { id: 'diger', label: 'Diğer', icon: HelpCircle },
];

const STEP_TITLES = [
  'Gayrimenkul Tipi',
  'Konum',
  'Temel Özellikler',
  'Ek Özellikler',
  'Fotoğraf ve Video',
  'Fiyat ve Mülk Sahibi',
  'Tapu ve Belgeler',
  'Özet ve Kayıt',
];

function StepperField({
  label,
  value,
  onChange,
  min = 0,
  max = 50,
}: {
  label: string;
  value?: number;
  onChange: (val: number | undefined) => void;
  min?: number;
  max?: number;
}) {
  const num = value ?? 0;
  return (
    <div className="bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
      <span className="text-sm font-medium text-[#182230] dark:text-slate-200">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(num > min ? num - 1 : undefined)}
          className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[#182230] dark:text-white active:scale-95"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span className="w-9 text-center font-mono-num text-sm font-bold text-[#182230] dark:text-white">
          {value === undefined ? '—' : value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value === undefined ? 1 : num + 1))}
          className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[#182230] dark:text-white active:scale-95"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export const PropertyWizard: React.FC = () => {
  const {
    agency,
    properties,
    owners,
    drafts,
    wizardState,
    closePropertyWizard,
    saveProperty,
    refreshWorkspace,
    saveOwner,
    saveDraft,
    deleteDraft,
    setSelectedPropertyId,
    setActiveTab,
    showToast,
  } = useCRM();

  const isQuick = wizardState.mode === 'quick';
  const editingProp = wizardState.editPropertyId
    ? properties.find((p) => p.id === wizardState.editPropertyId)
    : undefined;
  const mediaOnly=Boolean(editingProp&&wizardState.initialStep===5);
  const existingDraft = wizardState.draftId
    ? drafts.find((d) => d.id === wizardState.draftId)
    : undefined;

  const [draftId] = useState<string>(existingDraft?.id || generateId('draft'));
  const [step, setStep] = useState<number>(existingDraft?.currentStep || wizardState.initialStep || 1);
  const [customFeatureInput, setCustomFeatureInput] = useState('');
  const [customRoomMode, setCustomRoomMode] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const savedRef = useRef(false);
  const draftTimerRef = useRef<number | null>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const quickCamRef = useRef<HTMLInputElement>(null);
  const quickGalleryRef=useRef<HTMLInputElement>(null);
  const [quickCamera,setQuickCamera]=useState(false);
  const [quickCameraMode,setQuickCameraMode]=useState<'single'|'series'>('series');
  const [quickPhotoBusy,setQuickPhotoBusy]=useState(false);
  const [mediaBusy,setMediaBusy]=useState(false);
  const mediaBusyRef=useRef(false);
  const addedMedia=useRef(new Set<string>()),removedMedia=useRef(new Set<string>());
  const updateMediaBusy=(busy:boolean)=>{mediaBusyRef.current=busy;setMediaBusy(busy);};

  const [form, setForm] = useState<PropertyRecord>(() => {
    const now = new Date().toISOString();
    if (editingProp) return { ...editingProp };
    if (existingDraft?.data) {
      const d = existingDraft.data;
      return {
        id: d.id || generateId('prop'),
        agencyId: agency.id,
        advisorId: 'advisor_1',
        portfolioNo: d.portfolioNo || generatePortfolioNo(properties.length),
        title: d.title || '',
        category: d.category || 'daire',
        transactionType: d.transactionType || 'satilik',
        status: d.status || 'aktif',
        isFavorite: d.isFavorite || false,
        location: d.location || {
          city: '',
          district: '',
          neighborhood: '',
          street: '',
          fullAddress: '',
          isExactPrivate: true,
        },
        roomCount: d.roomCount,
        livingRoomCount: d.livingRoomCount,
        grossSqm: d.grossSqm,
        netSqm: d.netSqm,
        buildingAge: d.buildingAge,
        floorNumber: d.floorNumber,
        totalFloors: d.totalFloors,
        bathroomCount: d.bathroomCount,
        wcCount: d.wcCount,
        balconyCount: d.balconyCount,
        hasTerrace: d.hasTerrace || 'unknown',
        kitchenType: d.kitchenType || 'bilinmiyor',
        heatingType: d.heatingType || 'bilinmiyor',
        usageStatus: d.usageStatus || 'bilinmiyor',
        furnished: d.furnished || 'unknown',
        facade: d.facade || [],
        viewTypes: d.viewTypes || [],
        dues: d.dues,
        inSite: d.inSite || 'unknown',
        features: d.features || {},
        customFeatures: d.customFeatures || [],
        photoRooms: d.photoRooms || buildDefaultPhotoRooms(d.category || 'daire', d.roomCount),
        coverMediaId: d.coverMediaId,
        videoMediaIds: d.videoMediaIds || [],
        pricing: d.pricing || {
          currency: agency.defaultCurrency || 'TRY',
          negotiable: 'bilinmiyor',
          priceHistory: [],
        },
        ownerId: d.ownerId,
        ownerName: d.ownerName,
        ownerPhone: d.ownerPhone,
        ownerAltPhone: d.ownerAltPhone,
        ownerNotes: d.ownerNotes,
        mandateStartDate: d.mandateStartDate,
        mandateEndDate: d.mandateEndDate,
        keyLocation: d.keyLocation,
        deed: d.deed || {
          deedStatus: 'bilinmiyor',
          occupancyPermit: 'bilinmiyor',
          creditEligible: 'bilinmiyor',
          documents: [],
        },
        shortNote: d.shortNote,
        privateNotes: d.privateNotes,
        createdAt: d.createdAt || now,
        updatedAt: now,
      };
    }

    return {
      id: generateId('prop'),
      agencyId: agency.id,
      advisorId: 'advisor_1',
      portfolioNo: generatePortfolioNo(properties.length),
      title: '',
      category: 'daire',
      transactionType: 'satilik',
      status: 'aktif',
      isFavorite: false,
      location: {
        city: '',
        district: '',
        neighborhood: '',
        street: '',
        fullAddress: '',
        isExactPrivate: true,
      },
      hasTerrace: 'unknown',
      kitchenType: 'bilinmiyor',
      heatingType: 'bilinmiyor',
      usageStatus: 'bilinmiyor',
      furnished: 'unknown',
      facade: [],
      viewTypes: [],
      inSite: 'unknown',
      features: {},
      customFeatures: [],
      photoRooms: buildDefaultPhotoRooms('daire', '3+1'),
      videoMediaIds: [],
      pricing: {
        currency: agency.defaultCurrency || 'TRY',
        negotiable: 'bilinmiyor',
        priceHistory: [],
      },
      deed: {
        deedStatus: 'bilinmiyor',
        occupancyPermit: 'bilinmiyor',
        creditEligible: 'bilinmiyor',
        documents: [],
      },
      createdAt: now,
      updatedAt: now,
    };
  });

  const baselineMedia=useRef({photoRooms:form.photoRooms,videoMediaIds:form.videoMediaIds,coverMediaId:form.coverMediaId});
  const isLand = LAND_CATEGORIES.includes(form.category);
  const quickPhotoCount = form.photoRooms.reduce((s, r) => s + r.mediaIds.length, 0);

  // Automatic debounced draft auto-save on every edit (only when creating a new property)
  useEffect(() => {
    if (editingProp || savedRef.current) return;
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      if (savedRef.current) return;
      void saveDraft({
        id: draftId,
        agencyId: agency.id,
        mode: wizardState.mode,
        currentStep: step,
        data: form,
        updatedAt: new Date().toISOString(),
      }).catch(() => showToast('Taslak kaydedilemedi. Depolama alanını kontrol edin.', 'error'));
    }, 900);
    return () => {
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    };
  }, [form, step, draftId, agency.id, wizardState.mode, editingProp, saveDraft, showToast]);

  const handleClose = async () => {
    if (saving||mediaBusyRef.current||quickPhotoBusy) return;
    if (editingProp) {
      if (!window.confirm('Kaydedilmemiş değişikliklerden çıkılsın mı? Mevcut portföy fotoğrafları korunur.'))return;
      try{await discardUnreferencedPropertyMedia(agency.id,form.id,[...addedMedia.current]);}catch{showToast('Geçici dosyalar daha sonra temizlenebilir.','warning');}
      closePropertyWizard();
      return;
    }
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    try {
      await saveDraft({id: draftId, agencyId: agency.id, mode: wizardState.mode,
        currentStep: step, data: form, updatedAt: new Date().toISOString()});
      await discardUnreferencedPropertyMedia(agency.id,form.id,[...removedMedia.current]).catch(()=>{});
      closePropertyWizard();
    } catch {
      showToast('Taslak kaydedilemedi. Bilgileri korumak için ekran açık tutuldu.', 'error');
    }
  };

  // Keep room checklist aligned when category or roomCount changes (only if no photos uploaded yet)
  const syncPhotoRoomsIfEmpty = (nextCat: PropertyCategory, nextRoom?: string) => {
    const hasAnyPhotos = form.photoRooms.some((r) => r.mediaIds.length > 0);
    if (!hasAnyPhotos) {
      setForm((prev) => ({
        ...prev,
        photoRooms: buildDefaultPhotoRooms(nextCat, nextRoom),
      }));
    }
  };

  // Auto-calculated m² unit price
  const pricePerSqm = useMemo(() => {
    const price = form.pricing.listingPrice;
    const sqm = form.netSqm || form.grossSqm;
    if (!price || !sqm || sqm <= 0) return null;
    return Math.round(price / sqm);
  }, [form.pricing.listingPrice, form.netSqm, form.grossSqm]);

  // Missing info summary (informational only — NEVER blocks saving!)
  const missingInfoList = useMemo(() => {
    const list: string[] = [];
    if (!form.location.district && !form.location.neighborhood) list.push('İlçe / Mahalle konumu');
    if (!form.pricing.listingPrice) list.push('İlan fiyatı');
    if (!isLand && !form.roomCount) list.push('Oda sayısı');
    if (!form.grossSqm && !form.netSqm) list.push('Metrekare bilgisi');
    if (!form.ownerName && !form.ownerPhone) list.push('Mülk sahibi iletişim bilgisi');
    const photoTotal = form.photoRooms.reduce((s, r) => s + r.mediaIds.length, 0);
    if (photoTotal === 0) list.push('Portföy fotoğrafı');
    return list;
  }, [form, isLand]);

  const cycleFeature = (name: string) => {
    setForm((prev) => {
      const curr = prev.features[name] || 'unknown';
      const next: FeatureState = curr === 'unknown' ? 'yes' : curr === 'yes' ? 'no' : 'unknown';
      return { ...prev, features: { ...prev.features, [name]: next } };
    });
  };

  const handleQuickPhotoUpload = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    if(mediaBusyRef.current)throw Error('Önceki fotoğraflar kaydediliyor. Lütfen bekleyin.');
    updateMediaBusy(true);let saved=0,failed=0,lastFailure='';
    try{for (const source of Array.from(files)) {
      try{
        const file=normalizePhotoFile(source);
        const asset = await saveMediaAsset({agencyId:agency.id,propertyId:form.id,kind:'photo',file,fileName:file.name,mimeType:file.type});
        addedMedia.current.add(asset.id);
        setForm((prev) => {
          const rooms = [...prev.photoRooms];
          if (!rooms.length) rooms.push({id:'genel',name:'Genel',mediaIds:[asset.id]});
          else rooms[0] = {...rooms[0],mediaIds:[...rooms[0].mediaIds,asset.id]};
          return {...prev,photoRooms:rooms,coverMediaId:prev.coverMediaId||asset.id};
        });saved++;
      }catch(e){failed++;lastFailure=e instanceof Error?e.message:'Dosya kaydedilemedi.';}
    }if(failed)throw Error(`${saved} fotoğraf kaydedildi, ${failed} eklenemedi. ${lastFailure}`);}
    finally{updateMediaBusy(false);}
  };

  const handleDocumentUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const addedDocs: PropertyDocument[] = [];
    for (const file of Array.from(files)) {
      const asset = await saveMediaAsset({
        agencyId: agency.id,
        propertyId: form.id,
        kind: 'document',
        file,
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
      });
      addedDocs.push({
        id: generateId('doc'),
        mediaId: asset.id,
        name: file.name,
        mimeType: asset.mimeType,
        size: asset.size,
        category: 'tapu',
        uploadedAt: new Date().toISOString(),
      });
    }
    setForm((prev) => ({
      ...prev,
      deed: { ...prev.deed, documents: [...prev.deed.documents, ...addedDocs] },
    }));
  };

  const handleFinalSave = async (targetStatus: 'aktif' | 'taslak') => {
    if (savedRef.current || saving || mediaBusyRef.current || quickPhotoBusy) return;
    savedRef.current = true;
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    setSaving(true);
    try {
      if(mediaOnly){
        await commitPropertyMediaEdit(agency.id,form.id,baselineMedia.current,form);
        await discardUnreferencedPropertyMedia(agency.id,form.id,[...removedMedia.current,...addedMedia.current]).catch(()=>{});
        await refreshWorkspace();
        closePropertyWizard();
        showToast('Portföy fotoğrafları güncellendi.','success');
        return;
      }
      const now = new Date().toISOString();
      // Auto-build clean title if left blank
      const autoTitle =
        form.title.trim() ||
        [
          form.location.district || form.location.city,
          form.location.neighborhood,
          form.roomCount,
          TRANSACTION_LABELS[form.transactionType],
          CATEGORY_LABELS[form.category],
        ]
          .filter(Boolean)
          .join(' ') ||
        `${TRANSACTION_LABELS[form.transactionType]} ${CATEGORY_LABELS[form.category]}`;

      // Track price change in history with timestamp
      const nextHistory = [...form.pricing.priceHistory];
      const latestPrice = nextHistory[nextHistory.length - 1]?.price;
      if (form.pricing.listingPrice && (form.pricing.listingPrice !== latestPrice || nextHistory.at(-1)?.currency !== form.pricing.currency)) {
        nextHistory.push({
          id: generateId('ph'),
          price: form.pricing.listingPrice,
          currency: form.pricing.currency,
          date: now,
          note: nextHistory.length === 0 ? 'İlk kayıt fiyatı' : 'Fiyat güncellemesi',
        });
      }

      // Auto-link or create Owner record so one owner can hold multiple properties
      let resolvedOwnerId = form.ownerId;
      if (!resolvedOwnerId && (form.ownerName?.trim() || form.ownerPhone?.trim())) {
        const existingOwner = owners.find(
          (o) =>
            (form.ownerPhone?.trim() && o.phone.replace(/\s+/g, '') === form.ownerPhone.replace(/\s+/g, ''))
        );
        if (existingOwner) {
          resolvedOwnerId = existingOwner.id;
        } else {
          const newOwner: OwnerRecord = {
            id: generateId('owner'),
            agencyId: agency.id,
            fullName: form.ownerName?.trim() || 'Mülk Sahibi',
            phone: form.ownerPhone?.trim() || '',
            altPhone: form.ownerAltPhone?.trim(),
            notes: form.ownerNotes?.trim(),
            createdAt: now,
            updatedAt: now,
          };
          await saveOwner(newOwner);
          resolvedOwnerId = newOwner.id;
        }
      }

      const finalRecord: PropertyRecord = {
        ...form,
        title: autoTitle,
        status: editingProp ? editingProp.status : targetStatus,
        ownerId: resolvedOwnerId,
        pricing: {
          ...form.pricing,
          priceHistory: nextHistory,
          lastPriceReviewAt: now,
        },
        updatedAt: now,
      };

      await saveProperty(finalRecord);
      if (!editingProp) {
        await deleteDraft(draftId);
      }
      await discardUnreferencedPropertyMedia(agency.id,form.id,[...removedMedia.current,...addedMedia.current]).catch(()=>{});
      closePropertyWizard();
      setSelectedPropertyId(finalRecord.id);
      setActiveTab('portfolios');
      showToast(
        targetStatus === 'taslak'
          ? `${finalRecord.portfolioNo} taslak olarak kaydedildi.`
          : `${finalRecord.portfolioNo} aktif portföy olarak kaydedildi.`,
        'success'
      );
    } catch(error) {
      savedRef.current = false;
      showToast(mediaOnly&&error instanceof Error?error.message:'Portföy kaydedilemedi. Bilgileriniz ekranda duruyor; yeniden deneyin.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!wizardState.open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#F5F7FA] dark:bg-[#0B131E] flex flex-col overflow-hidden">
      {quickCamera&&<ContinuousCamera mode={quickCameraMode} title="Hızlı portföy fotoğrafı" onShot={file=>handleQuickPhotoUpload([file])} onClose={()=>setQuickCamera(false)} onFallback={()=>{setQuickCamera(false);quickCamRef.current?.click();}}/>}
      {/* Top Wizard Header */}
      <header className="min-h-14 pt-safe bg-white dark:bg-[#131E2C] border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={saving||mediaBusy||quickPhotoBusy}
            aria-label="Düzenlemeyi kapat"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#182230] dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[#182230] dark:text-white truncate">
              {mediaOnly ? "Fotoğrafları düzenle" : editingProp
                ? `Portföy Düzenle · ${editingProp.portfolioNo}`
                : isQuick
                  ? 'Hızlı Gayrimenkul Kaydı'
                  : `Adım ${step}/8 — ${STEP_TITLES[step - 1]}`}
            </h1>
            {!editingProp && (
              <p className="text-[11px] text-[#167D70] dark:text-teal-400">
                Otomatik taslak kaydı aktif
              </p>
            )}
          </div>
        </div>

        {!mediaOnly&&<button
          type="button"
          onClick={() => handleFinalSave('taslak')}
          disabled={saving||mediaBusy||quickPhotoBusy}
          className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#182230] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          {editingProp ? "Değişiklikleri kaydet" : "Taslak Kaydet"}
        </button>}
      </header>

      {/* Step Progress Bar (Detailed mode) */}
      {!isQuick && !mediaOnly && (
        <div className="bg-white dark:bg-[#131E2C] border-b border-slate-200/80 dark:border-slate-800 px-4 lg:px-8 py-2.5 shrink-0">
          <div className="max-w-4xl mx-auto">
            <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#167D70] transition-all duration-300"
                style={{ width: `${(step / 8) * 100}%` }}
              />
            </div>
            <div className="mt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {STEP_TITLES.map((t, idx) => {
                const sNum = idx + 1;
                const active = step === sNum;
                const done = step > sNum;
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={saving||mediaBusy||quickPhotoBusy}
                    onClick={() => setStep(sNum)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                        : done
                          ? 'text-[#167D70] dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          : 'text-[#718096] dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {sNum}. {t}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 lg:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-6 pb-8">
          {/* ================ MODE A: QUICK ENTRY ================ */}
          {isQuick ? (
            <div className="space-y-5">
              {/* Quick Photo & GPS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  ref={quickCamRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const files=Array.from(e.target.files||[]);e.target.value='';
                    if(files.length){setQuickPhotoBusy(true);void handleQuickPhotoUpload(files).catch(e=>showToast(e instanceof Error?e.message:'Bazı fotoğraflar kaydedilemedi. Önceki çekimler korundu.','warning')).finally(()=>setQuickPhotoBusy(false));}
                  }}
                />
                <input ref={quickGalleryRef} type="file" accept="image/*,.heic,.heif,.avif,.jpg,.jpeg,.png,.webp" multiple className="hidden" onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length){setQuickPhotoBusy(true);void handleQuickPhotoUpload(files).catch(e=>showToast(e instanceof Error?e.message:'Bazı fotoğraflar kaydedilemedi. Önceki çekimler korundu.','warning')).finally(()=>setQuickPhotoBusy(false));}}}/>
                <div className="grid grid-cols-2 gap-2"><button type="button" disabled={quickPhotoBusy||mediaBusy} onClick={()=>{setQuickCameraMode('single');setQuickCamera(true);}} className="min-h-[52px] px-2 rounded-2xl border border-teal-200 bg-teal-50 text-xs font-bold text-[#167D70]"><Camera className="w-4 h-4 mx-auto"/> Tek Fotoğraf Çek</button><button
                  type="button"
                  disabled={quickPhotoBusy||mediaBusy}
                  onClick={() => {setQuickCameraMode('series');setQuickCamera(true);}}
                  className="min-h-[64px] px-4 rounded-2xl border-2 border-dashed border-[#167D70]/50 bg-white dark:bg-[#131E2C] flex items-center justify-center gap-2.5 text-sm font-semibold text-[#167D70] dark:text-teal-300"
                >
                  <Camera className="w-5 h-5" />
                  <span>
                    {quickPhotoCount > 0 ? `${quickPhotoCount} Fotoğraf (+)` : 'Seri Çekim'}
                  </span>
                </button><button type="button" disabled={quickPhotoBusy||mediaBusy} onClick={()=>quickGalleryRef.current?.click()} className="col-span-2 min-h-[44px] px-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131E2C] text-xs font-semibold">Galeriden Seç</button></div>

                <button
                  type="button"
                  disabled={gpsLoading}
                  onClick={() => {
                    if (!canGetLocation()) {
                      showToast('Tarayıcınız GPS konum servisini desteklemiyor.', 'warning');
                      return;
                    }
                    setGpsLoading(true);
                    getCurrentLocation(
                      (pos) => {
                        setForm((prev) => ({
                          ...prev,
                          location: {
                            ...prev.location,
                            lat: Number(pos.coords.latitude.toFixed(6)),
                            lng: Number(pos.coords.longitude.toFixed(6)),
                          },
                        }));
                        setGpsLoading(false);
                        showToast('GPS konumu kaydedildi.', 'success');
                      },
                      (err) => {
                        setGpsLoading(false);
                        if (err.code === err.PERMISSION_DENIED) {
                          showToast('Konum izni reddedildi. İl/ilçe alanlarını manuel girebilirsiniz.', 'warning');
                        } else {
                          showToast('GPS sinyali alınamadı. Daha sonra haritadan seçebilirsiniz.', 'warning');
                        }
                      },
                      { enableHighAccuracy: true, timeout: 10000 }
                    );
                  }}
                  className="min-h-[64px] px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131E2C] flex items-center justify-center gap-2.5 text-sm font-semibold text-[#122B40] dark:text-white disabled:opacity-60"
                >
                  <MapPin className="w-5 h-5 text-[#167D70]" />
                  <span>
                    {gpsLoading
                      ? 'GPS Alınıyor...'
                      : form.location.lat
                        ? `GPS Alındı (${form.location.lat.toFixed(3)}, ${form.location.lng?.toFixed(3)})`
                        : 'Mevcut Konumu Kaydet'}
                  </span>
                </button>
              </div>

              {/* Transaction & Category */}
              <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-2">İşlem Tipi</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(TRANSACTION_LABELS) as TransactionType[]).map((tx) => (
                      <button
                        key={tx}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, transactionType: tx }))}
                        className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                          form.transactionType === tx
                            ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70] dark:border-[#167D70]'
                            : 'border-slate-200 dark:border-slate-700 text-[#182230] dark:text-slate-200'
                        }`}
                      >
                        {TRANSACTION_LABELS[tx]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-2">
                    Gayrimenkul Tipi
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORY_CARDS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setForm((p) => ({ ...p, category: c.id }));
                          syncPhotoRoomsIfEmpty(c.id, form.roomCount);
                        }}
                        className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border ${
                          form.category === c.id
                            ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70] dark:border-[#167D70]'
                            : 'border-slate-200 dark:border-slate-700 text-[#182230] dark:text-slate-200'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Essential Inputs */}
              <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">İl</label>
                    <input
                      type="text"
                      value={form.location.city}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, location: { ...p.location, city: e.target.value } }))
                      }
                      placeholder="Örn: Kocaeli"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">İlçe</label>
                    <input
                      type="text"
                      value={form.location.district}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          location: { ...p.location, district: e.target.value },
                        }))
                      }
                      placeholder="Örn: Darıca"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">Mahalle</label>
                    <input
                      type="text"
                      value={form.location.neighborhood}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          location: { ...p.location, neighborhood: e.target.value },
                        }))
                      }
                      placeholder="Örn: Bayramoğlu"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">
                      Fiyat ({form.pricing.currency})
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatInputThousands(form.pricing.listingPrice)}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          pricing: { ...p.pricing, listingPrice: parseNumericInput(e.target.value) },
                        }))
                      }
                      placeholder="Örn: 7.500.000"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">
                      Metrekare (m²)
                    </label>
                    <input
                      type="number"
                      value={form.grossSqm ?? ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          grossSqm: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      placeholder="Örn: 135"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                    />
                  </div>
                </div>

                {!isLand && (
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1.5">
                      Oda Sayısı
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ROOM_OPTIONS.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, roomCount: r }))}
                          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border ${
                            form.roomCount === r
                              ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">
                      Mülk Sahibi Adı
                    </label>
                    <input
                      type="text"
                      value={form.ownerName || ''}
                      onChange={(e) => setForm((p) => ({ ...p, ownerName: e.target.value }))}
                      placeholder="Ad Soyad"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">
                      Mülk Sahibi Telefonu
                    </label>
                    <input
                      type="tel"
                      value={form.ownerPhone || ''}
                      onChange={(e) => setForm((p) => ({ ...p, ownerPhone: e.target.value }))}
                      placeholder="05XX XXX XX XX"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Kısa Not</label>
                  <textarea
                    rows={3}
                    value={form.shortNote || ''}
                    onChange={(e) => setForm((p) => ({ ...p, shortNote: e.target.value }))}
                    placeholder="Sahada öne çıkan detaylar... Eksik bilgileri daha sonra tamamlayabilirsiniz."
                    className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
              </div>
            </div>
          ) : (
            /* ================ MODE B: 8-STEP DETAILED WIZARD ================ */
            <>
              {/* STEP 1 — GAYRİMENKUL TİPİ */}
              {step === 1 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-bold text-[#182230] dark:text-white mb-1">
                      İşlem Tipini Seçin
                    </h2>
                    <p className="text-xs text-[#718096] dark:text-slate-400 mb-3">
                      Seçiminize göre sonraki adımlar otomatik uyarlanır.
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(Object.keys(TRANSACTION_LABELS) as TransactionType[]).map((tx) => (
                        <button
                          key={tx}
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, transactionType: tx }))}
                          className={`min-h-[48px] px-4 rounded-2xl text-sm font-semibold border transition-colors ${
                            form.transactionType === tx
                              ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70] dark:border-[#167D70]'
                              : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-700 text-[#182230] dark:text-slate-200'
                          }`}
                        >
                          {TRANSACTION_LABELS[tx]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h2 className="text-lg font-bold text-[#182230] dark:text-white mb-3">
                      Gayrimenkul Tipini Seçin
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {CATEGORY_CARDS.map((card) => {
                        const Icon = card.icon;
                        const active = form.category === card.id;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => {
                              setForm((p) => ({ ...p, category: card.id }));
                              syncPhotoRoomsIfEmpty(card.id, form.roomCount);
                            }}
                            className={`p-4 rounded-2xl border text-left transition-all flex flex-col items-start gap-2.5 ${
                              active
                                ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70] dark:border-[#167D70]'
                                : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-800 text-[#182230] dark:text-slate-200 hover:border-[#167D70]/60'
                            }`}
                          >
                            <Icon className="w-6 h-6" strokeWidth={1.7} />
                            <span className="text-sm font-bold">{card.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2 — KONUM */}
              {step === 2 && (
                <div className="space-y-5">
                  <LocationPickerMap
                    location={form.location}
                    onChange={(patch) =>
                      setForm((prev) => ({ ...prev, location: { ...prev.location, ...patch } }))
                    }
                  />

                  <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">İl</label>
                        <input
                          type="text"
                          value={form.location.city}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              location: { ...p.location, city: e.target.value },
                            }))
                          }
                          placeholder="İstanbul / Kocaeli"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">İlçe</label>
                        <input
                          type="text"
                          value={form.location.district}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              location: { ...p.location, district: e.target.value },
                            }))
                          }
                          placeholder="Darıca / Kadıköy"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Mahalle
                        </label>
                        <input
                          type="text"
                          value={form.location.neighborhood}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              location: { ...p.location, neighborhood: e.target.value },
                            }))
                          }
                          placeholder="Bayramoğlu"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Cadde / Sokak
                        </label>
                        <input
                          type="text"
                          value={form.location.street}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              location: { ...p.location, street: e.target.value },
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Site Adı / Blok
                        </label>
                        <input
                          type="text"
                          value={form.location.siteName || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              location: { ...p.location, siteName: e.target.value },
                            }))
                          }
                          placeholder="Site adı ve blok (opsiyonel)"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Bina No
                        </label>
                        <input
                          type="text"
                          value={form.location.buildingNo || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              location: { ...p.location, buildingNo: e.target.value },
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Daire No
                        </label>
                        <input
                          type="text"
                          value={form.location.apartmentNo || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              location: { ...p.location, apartmentNo: e.target.value },
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        Açık Adres (Varsayılan olarak gizlidir)
                      </label>
                      <textarea
                        rows={2}
                        value={form.location.fullAddress}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            location: { ...p.location, fullAddress: e.target.value },
                          }))
                        }
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>

                    <label className="flex items-center gap-2.5 text-xs text-[#718096] dark:text-slate-400 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.location.isExactPrivate}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            location: { ...p.location, isExactPrivate: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-[#167D70] rounded"
                      />
                      <span>
                        Tam açık adres ve kesin koordinatlar gizli tutulsun (paylaşımda yaklaşık konum kullanılır)
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* STEP 3 — TEMEL ÖZELLİKLER */}
              {step === 3 && (
                <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5">
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">
                      Portföy Başlığı (Boş bırakılırsa otomatik oluşturulur)
                    </label>
                    <input
                      type="text"
                      value={form.title}
                      onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder="Örn: Darıca Bayramoğlu Deniz Manzaralı 3+1 Daire"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>

                  {/* Dynamic: Hide room/bathroom fields when Arsa or Tarla */}
                  {!isLand && (
                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-2">
                        Oda Sayısı
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {ROOM_OPTIONS.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              setCustomRoomMode(false);
                              setForm((p) => ({ ...p, roomCount: r }));
                              syncPhotoRoomsIfEmpty(form.category, r);
                            }}
                            className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold border ${
                              form.roomCount === r && !customRoomMode
                                ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setCustomRoomMode(true)}
                          className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold border ${
                            customRoomMode
                              ? 'bg-[#122B40] text-white border-[#122B40]'
                              : 'border-slate-200 dark:border-slate-700 text-[#718096]'
                          }`}
                        >
                          Özel Giriş
                        </button>
                      </div>
                      {customRoomMode && (
                        <input
                          type="text"
                          value={form.roomCount || ''}
                          onChange={(e) => setForm((p) => ({ ...p, roomCount: e.target.value }))}
                          placeholder="Örn: 6+2 veya Açık Plan"
                          className="mt-2.5 w-full sm:w-64 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        {isLand ? 'Toplam Alan (m²)' : 'Brüt m²'}
                      </label>
                      <input
                        type="number"
                        value={form.grossSqm ?? ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            grossSqm: e.target.value ? Number(e.target.value) : undefined,
                          }))
                        }
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                      />
                    </div>
                    {!isLand && (
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Net m²
                        </label>
                        <input
                          type="number"
                          value={form.netSqm ?? ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              netSqm: e.target.value ? Number(e.target.value) : undefined,
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                        />
                      </div>
                    )}
                  </div>

                  {!isLand && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <StepperField
                          label="Bina Yaşı"
                          value={form.buildingAge}
                          onChange={(v) => setForm((p) => ({ ...p, buildingAge: v }))}
                          max={99}
                        />
                        <StepperField
                          label="Toplam Kat Sayısı"
                          value={form.totalFloors}
                          onChange={(v) => setForm((p) => ({ ...p, totalFloors: v }))}
                          min={1}
                          max={80}
                        />
                        <StepperField
                          label="Banyo Sayısı"
                          value={form.bathroomCount}
                          onChange={(v) => setForm((p) => ({ ...p, bathroomCount: v }))}
                          max={10}
                        />
                        <StepperField
                          label="WC Sayısı"
                          value={form.wcCount}
                          onChange={(v) => setForm((p) => ({ ...p, wcCount: v }))}
                          max={10}
                        />
                        <StepperField
                          label="Balkon Sayısı"
                          value={form.balconyCount}
                          onChange={(v) => setForm((p) => ({ ...p, balconyCount: v }))}
                          max={10}
                        />
                        <div className="bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-[#182230] dark:text-slate-200">
                            Bulunduğu Kat
                          </span>
                          <input
                            type="text"
                            value={form.floorNumber || ''}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, floorNumber: e.target.value }))
                            }
                            placeholder="Örn: 3, Bahçe"
                            className="w-28 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-right"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#718096] mb-1">
                            Isıtma Tipi
                          </label>
                          <select
                            value={form.heatingType || 'bilinmiyor'}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, heatingType: e.target.value as HeatingType }))
                            }
                            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                          >
                            {(Object.keys(HEATING_LABELS) as HeatingType[]).map((k) => (
                              <option key={k} value={k}>
                                {HEATING_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#718096] mb-1">
                            Mutfak Tipi
                          </label>
                          <select
                            value={form.kitchenType || 'bilinmiyor'}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, kitchenType: e.target.value as KitchenType }))
                            }
                            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                          >
                            {(Object.keys(KITCHEN_LABELS) as KitchenType[]).map((k) => (
                              <option key={k} value={k}>
                                {KITCHEN_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#718096] mb-1">
                            Kullanım Durumu
                          </label>
                          <select
                            value={form.usageStatus || 'bilinmiyor'}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, usageStatus: e.target.value as UsageStatus }))
                            }
                            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                          >
                            {(Object.keys(USAGE_LABELS) as UsageStatus[]).map((k) => (
                              <option key={k} value={k}>
                                {USAGE_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#718096] mb-1">
                            Eşyalı mı?
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ['yes', 'Evet'],
                                ['no', 'Hayır'],
                                ['unknown', 'Belirsiz'],
                              ] as [FeatureState, string][]
                            ).map(([st, lbl]) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setForm((p) => ({ ...p, furnished: st }))}
                                className={`min-h-[40px] rounded-xl text-xs font-semibold border ${
                                  form.furnished === st
                                    ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                                    : 'border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#718096] mb-1">
                            Site İçerisinde mi?
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ['yes', 'Evet'],
                                ['no', 'Hayır'],
                                ['unknown', 'Belirsiz'],
                              ] as [FeatureState, string][]
                            ).map(([st, lbl]) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setForm((p) => ({ ...p, inSite: st }))}
                                className={`min-h-[40px] rounded-xl text-xs font-semibold border ${
                                  form.inSite === st
                                    ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                                    : 'border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#718096] mb-1">
                            Aidat ({form.pricing.currency})
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={formatInputThousands(form.dues)}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, dues: parseNumericInput(e.target.value) }))
                            }
                            placeholder="Örn: 1.500"
                            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1.5">
                          Cephe
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {FACADE_OPTIONS.map((f) => {
                            const selected = form.facade?.includes(f);
                            return (
                              <button
                                key={f}
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    facade: selected
                                      ? (p.facade || []).filter((x) => x !== f)
                                      : [...(p.facade || []), f],
                                  }))
                                }
                                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border ${
                                  selected
                                    ? 'bg-[#167D70] text-white border-[#167D70]'
                                    : 'border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {f}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* STEP 4 — EK ÖZELLİKLER (Evet / Hayır / Bilinmiyor) */}
              {step === 4 && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-xs text-[#718096] dark:text-slate-400">
                    Dokunarak seçin: <strong>1. dokunuş = Var (Evet)</strong> ·{' '}
                    <strong>2. dokunuş = Yok (Hayır)</strong> ·{' '}
                    <strong>3. dokunuş = Bilinmiyor</strong>. Bilinmeyen bilgiler ilanda uydurulmaz.
                  </div>

                  {FEATURE_GROUPS.map((group) => {
                    if (isLand && group.id === 'ic') return null;
                    return (
                      <div
                        key={group.id}
                        className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4"
                      >
                        <h3 className="text-sm font-bold text-[#182230] dark:text-white mb-3">
                          {group.title}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {group.items.map((item) => {
                            const state = form.features[item] || 'unknown';
                            return (
                              <button
                                key={item}
                                type="button"
                                onClick={() => cycleFeature(item)}
                                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                                  state === 'yes'
                                    ? 'bg-[#167D70] text-white border-[#167D70]'
                                    : state === 'no'
                                      ? 'bg-red-50 dark:bg-red-950/30 text-[#DC2626] border-red-200 dark:border-red-900 line-through'
                                      : 'bg-slate-50 dark:bg-slate-900 text-[#182230] dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {state === 'yes' && <Check className="w-3.5 h-3.5" />}
                                {state === 'no' && <X className="w-3.5 h-3.5" />}
                                <span>{item}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {/* Custom Features */}
                  <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-[#182230] dark:text-white">
                      Özel Özellik Ekle
                    </h3>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={customFeatureInput}
                        onChange={(e) => setCustomFeatureInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && customFeatureInput.trim()) {
                            e.preventDefault();
                            setForm((p) => ({
                              ...p,
                              customFeatures: [...p.customFeatures, customFeatureInput.trim()],
                            }));
                            setCustomFeatureInput('');
                          }
                        }}
                        placeholder="Örn: Elektrikli Araç Şarj, Şömine, Kış Bahçesi"
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!customFeatureInput.trim()) return;
                          setForm((p) => ({
                            ...p,
                            customFeatures: [...p.customFeatures, customFeatureInput.trim()],
                          }));
                          setCustomFeatureInput('');
                        }}
                        className="min-h-[44px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold"
                      >
                        Ekle
                      </button>
                    </div>
                    {form.customFeatures.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {form.customFeatures.map((cf, i) => (
                          <span
                            key={`${cf}_${i}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#167D70]/12 text-[#167D70] dark:text-teal-300 text-xs font-semibold"
                          >
                            {cf}
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({
                                  ...p,
                                  customFeatures: p.customFeatures.filter((_, idx) => idx !== i),
                                }))
                              }
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 5 — FOTOĞRAF VE VİDEO */}
              {step === 5 && (
                <PhotoStudioStep
                  agencyId={agency.id}
                  propertyId={form.id}
                  category={form.category}
                  photoRooms={form.photoRooms}
                  coverMediaId={form.coverMediaId}
                  videoMediaIds={form.videoMediaIds}
                  onChangeRooms={(rooms) => setForm((p) => ({ ...p, photoRooms: rooms }))}
                  onChangeCover={(id) => setForm((p) => ({ ...p, coverMediaId: id }))}
                  onChangeVideos={(ids) => setForm((p) => ({ ...p, videoMediaIds: ids }))}
                  onBusyChange={updateMediaBusy}
                  onMediaAdded={id=>addedMedia.current.add(id)}
                  onMediaRemoved={id=>removedMedia.current.add(id)}
                />
              )}

              {/* STEP 6 — FİYAT VE MÜLK SAHİBİ */}
              {step === 6 && (
                <div className="space-y-5">
                  <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-[#182230] dark:text-white">
                        Fiyat Bilgileri
                      </h3>
                      <select
                        value={form.pricing.currency}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            pricing: { ...p.pricing, currency: e.target.value as CurrencyCode },
                          }))
                        }
                        className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
                      >
                        <option value="TRY">TRY (₺)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          İlan Fiyatı
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatInputThousands(form.pricing.listingPrice)}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pricing: {
                                ...p.pricing,
                                listingPrice: parseNumericInput(e.target.value),
                              },
                            }))
                          }
                          placeholder="0"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Mülk Sahibi İstediği (Gizli)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatInputThousands(form.pricing.ownerAskingPrice)}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pricing: {
                                ...p.pricing,
                                ownerAskingPrice: parseNumericInput(e.target.value),
                              },
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Minimum Satış Fiyatı (Gizli)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatInputThousands(form.pricing.minimumSalePrice)}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pricing: {
                                ...p.pricing,
                                minimumSalePrice: parseNumericInput(e.target.value),
                              },
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                        />
                      </div>
                    </div>

                    {pricePerSqm && (
                      <p className="text-xs font-medium text-[#167D70] dark:text-teal-400 font-mono-num">
                        Hesaplanan Birim Fiyat: {formatCurrency(pricePerSqm, form.pricing.currency)} / m²
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Pazarlık Durumu
                        </label>
                        <select
                          value={form.pricing.negotiable}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pricing: {
                                ...p.pricing,
                                negotiable: e.target.value as PropertyRecord['pricing']['negotiable'],
                              },
                            }))
                          }
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        >
                          <option value="bilinmiyor">Belirtilmedi</option>
                          <option value="evet">Pazarlığa Açık</option>
                          <option value="sinirli">Sınırlı Pazarlık</option>
                          <option value="hayir">Pazarlıksız</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Komisyon (Gizli)
                        </label>
                        <input
                          type="text"
                          value={form.pricing.commissionRate || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pricing: { ...p.pricing, commissionRate: e.target.value },
                            }))
                          }
                          placeholder="Örn: %2 + %2"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Tahmini Kira Getirisi
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatInputThousands(form.pricing.estimatedRent)}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pricing: {
                                ...p.pricing,
                                estimatedRent: parseNumericInput(e.target.value),
                              },
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Owner & Mandate (Private by default) */}
                  <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-[#182230] dark:text-white">
                        Mülk Sahibi ve Yetki (Gizli Alan)
                      </h3>
                      {owners.length > 0 && (
                        <select
                          value={form.ownerId || ''}
                          onChange={(e) => {
                            const found = owners.find((o) => o.id === e.target.value);
                            if (found) {
                              setForm((p) => ({
                                ...p,
                                ownerId: found.id,
                                ownerName: found.fullName,
                                ownerPhone: found.phone,
                                ownerAltPhone: found.altPhone,
                              }));
                            } else {
                              setForm((p) => ({ ...p, ownerId: undefined }));
                            }
                          }}
                          className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                        >
                          <option value="">Kayıtlı Mülk Sahibinden Seç</option>
                          {owners.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.fullName} ({o.phone})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Mülk Sahibi Ad Soyad
                        </label>
                        <input
                          type="text"
                          value={form.ownerName || ''}
                          onChange={(e) => setForm((p) => ({ ...p, ownerName: e.target.value }))}
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Telefon
                        </label>
                        <input
                          type="tel"
                          value={form.ownerPhone || ''}
                          onChange={(e) => setForm((p) => ({ ...p, ownerPhone: e.target.value }))}
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Alternatif Telefon
                        </label>
                        <input
                          type="tel"
                          value={form.ownerAltPhone || ''}
                          onChange={(e) => setForm((p) => ({ ...p, ownerAltPhone: e.target.value }))}
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Yetki Başlangıç
                        </label>
                        <input
                          type="date"
                          value={form.mandateStartDate?.slice(0, 10) || ''}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, mandateStartDate: e.target.value || undefined }))
                          }
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Yetki Bitiş
                        </label>
                        <input
                          type="date"
                          value={form.mandateEndDate?.slice(0, 10) || ''}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, mandateEndDate: e.target.value || undefined }))
                          }
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          Anahtarın Bulunduğu Yer
                        </label>
                        <input
                          type="text"
                          value={form.keyLocation || ''}
                          onChange={(e) => setForm((p) => ({ ...p, keyLocation: e.target.value }))}
                          placeholder="Örn: Ofis Panosu #12"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        Mülk Sahibi / Özel Danışman Notları
                      </label>
                      <textarea
                        rows={2}
                        value={form.ownerNotes || ''}
                        onChange={(e) => setForm((p) => ({ ...p, ownerNotes: e.target.value }))}
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 7 — TAPU VE BELGELER */}
              {step === 7 && (
                <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5">
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Tapu belgeleri, yetki sözleşmeleri ve özel notlar hassas bilgi olarak işaretlenir ve müşteri paylaşımlarına kesinlikle dahil edilmez.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        Tapu Durumu
                      </label>
                      <select
                        value={form.deed.deedStatus}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            deed: { ...p.deed, deedStatus: e.target.value as DeedStatus },
                          }))
                        }
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      >
                        {(Object.keys(DEED_LABELS) as DeedStatus[]).map((k) => (
                          <option key={k} value={k}>
                            {DEED_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>

                    {!isLand && (
                      <div>
                        <label className="block text-xs font-semibold text-[#718096] mb-1">
                          İskan Durumu
                        </label>
                        <select
                          value={form.deed.occupancyPermit}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              deed: {
                                ...p.deed,
                                occupancyPermit: e.target.value as PropertyRecord['deed']['occupancyPermit'],
                              },
                            }))
                          }
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                        >
                          <option value="bilinmiyor">Bilinmiyor</option>
                          <option value="var">İskanlı</option>
                          <option value="yok">İskansız</option>
                          <option value="basvuruldu">Başvuruldu</option>
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        Krediye Uygunluk
                      </label>
                      <select
                        value={form.deed.creditEligible}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            deed: {
                              ...p.deed,
                              creditEligible: e.target.value as PropertyRecord['deed']['creditEligible'],
                            },
                          }))
                        }
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      >
                        <option value="bilinmiyor">Bilinmiyor</option>
                        <option value="evet">Krediye Uygun</option>
                        <option value="hayir">Krediye Uygun Değil</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">Ada</label>
                      <input
                        type="text"
                        value={form.deed.ada || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, deed: { ...p.deed, ada: e.target.value } }))
                        }
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        Parsel
                      </label>
                      <input
                        type="text"
                        value={form.deed.parsel || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, deed: { ...p.deed, parsel: e.target.value } }))
                        }
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        Bağımsız Bölüm
                      </label>
                      <input
                        type="text"
                        value={form.deed.independentSection || ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            deed: { ...p.deed, independentSection: e.target.value },
                          }))
                        }
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#718096] mb-1">
                        İmar Durumu
                      </label>
                      <input
                        type="text"
                        value={form.deed.zoningStatus || ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            deed: { ...p.deed, zoningStatus: e.target.value },
                          }))
                        }
                        placeholder="Konut / Ticari"
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>
                  </div>

                  {/* Document Upload */}
                  <div>
                    <input
                      ref={docInputRef}
                      type="file"
                      accept="application/pdf,image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        handleDocumentUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => docInputRef.current?.click()}
                      className="w-full min-h-[54px] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#167D70] flex items-center justify-center gap-2 text-sm font-semibold text-[#122B40] dark:text-slate-200"
                    >
                      <Upload className="w-4 h-4 text-[#167D70]" />
                      <span>Tapu / Yetki Sözleşmesi PDF veya Fotoğraf Yükle</span>
                    </button>

                    {form.deed.documents.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {form.deed.documents.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="w-4 h-4 text-[#167D70] shrink-0" />
                              <span className="text-xs font-medium truncate">{doc.name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteMediaAsset(doc.mediaId);
                                setForm((p) => ({
                                  ...p,
                                  deed: {
                                    ...p.deed,
                                    documents: p.deed.documents.filter((d) => d.id !== doc.id),
                                  },
                                }));
                              }}
                              className="text-slate-400 hover:text-[#DC2626] p-1"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#718096] mb-1">
                      Özel Tapu / Sözleşme Notları
                    </label>
                    <textarea
                      rows={2}
                      value={form.deed.privateDeedNotes || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          deed: { ...p.deed, privateDeedNotes: e.target.value },
                        }))
                      }
                      className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                </div>
              )}

              {/* STEP 8 — ÖZET VE KAYIT */}
              {step === 8 && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <p className="text-xs font-mono-num font-semibold text-[#167D70]">
                          Otomatik Portföy No: {form.portfolioNo}
                        </p>
                        <h2 className="text-lg font-bold text-[#182230] dark:text-white mt-0.5">
                          {form.title ||
                            `${form.location.district || 'Yeni'} ${form.roomCount || ''} ${
                              TRANSACTION_LABELS[form.transactionType]
                            } ${CATEGORY_LABELS[form.category]}`}
                        </h2>
                        <p className="text-xs text-[#718096] mt-1">
                          {[form.location.city, form.location.district, form.location.neighborhood]
                            .filter(Boolean)
                            .join(' / ') || 'Konum bilgisi girilmedi'}
                        </p>
                      </div>
                      <p className="text-xl font-bold font-mono-num text-[#122B40] dark:text-teal-300">
                        {formatCurrency(form.pricing.listingPrice, form.pricing.currency)}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <p className="text-[#718096]">Tip / İşlem</p>
                        <p className="font-semibold mt-0.5">
                          {CATEGORY_LABELS[form.category]} · {TRANSACTION_LABELS[form.transactionType]}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Oda / Alan</p>
                        <p className="font-semibold mt-0.5 font-mono-num">
                          {[form.roomCount, form.grossSqm ? `${form.grossSqm} m²` : '']
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Fotoğraf / Belge</p>
                        <p className="font-semibold mt-0.5 font-mono-num">
                          {form.photoRooms.reduce((s, r) => s + r.mediaIds.length, 0)} foto ·{' '}
                          {form.deed.documents.length} belge
                        </p>
                      </div>
                      <div>
                        <p className="text-[#718096]">Mülk Sahibi</p>
                        <p className="font-semibold mt-0.5 truncate">
                          {form.ownerName || form.ownerPhone || '—'}
                        </p>
                      </div>
                    </div>

                    {missingInfoList.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
                        <p className="font-bold mb-1">
                          Eksik Bilgiler (Kayıt işlemini engellemez, sonradan tamamlanabilir):
                        </p>
                        <p>{missingInfoList.join(' · ')}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Sticky Action Footer */}
      <footer className="bg-white dark:bg-[#131E2C] border-t border-slate-200 dark:border-slate-800 px-4 lg:px-8 py-3 pb-safe shrink-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          {mediaOnly ? (<><button type="button" onClick={handleClose} disabled={saving||mediaBusy} className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold disabled:opacity-40">Vazgeç</button><button type="button" disabled={saving||mediaBusy} onClick={()=>handleFinalSave('aktif')} className="flex-1 min-h-[48px] rounded-xl bg-[#167D70] text-white flex justify-center items-center gap-2 font-bold disabled:opacity-40"><Check className="w-5 h-5"/>{saving?"Kaydediliyor…":"Fotoğrafları Kaydet"}</button></>) : isQuick ? (
            <>
              <button
                type="button"
                onClick={() => handleFinalSave('taslak')}
                disabled={saving||mediaBusy||quickPhotoBusy}
                className="flex-1 min-h-[48px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#182230] dark:text-slate-200"
              >
                Taslak Kaydet
              </button>
              <button
                type="button"
                onClick={() => handleFinalSave('aktif')}
                disabled={saving||mediaBusy||quickPhotoBusy}
                className="flex-[1.4] min-h-[48px] rounded-xl bg-[#167D70] hover:bg-[#13695E] text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Kaydediliyor...' : editingProp ? 'Değişiklikleri kaydet' : 'Aktif Portföy Kaydet'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                disabled={step === 1||saving||mediaBusy}
                className="min-h-[48px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#182230] dark:text-slate-200 disabled:opacity-40 flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Geri</span>
              </button>

              {step < 8 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(8, s + 1))}
                  disabled={saving||mediaBusy}
                  className="min-h-[48px] px-7 rounded-xl bg-[#122B40] dark:bg-[#167D70] text-white text-sm font-semibold flex items-center gap-1.5"
                >
                  <span>İleri</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleFinalSave('aktif')}
                  disabled={saving||mediaBusy||quickPhotoBusy}
                  className="min-h-[48px] px-7 rounded-xl bg-[#167D70] hover:bg-[#13695E] text-white text-sm font-semibold flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'Kaydediliyor...' : editingProp ? 'Değişiklikleri kaydet' : 'Aktif Portföy Olarak Kaydet'}</span>
                </button>
              )}
            </>
          )}
        </div>
      </footer>
    </div>
  );
};
