import {useCloudSession} from '../../services/cloudSession';
import {isOfficeStaff} from '../../services/cloudSync';
import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  Calendar,
  Check,
  ChevronRight,
  CreditCard,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Globe,
  Lock,
  Map as MapIcon,
  Plus,
  RotateCcw,
  Send,
  Shield,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import { SmartMapView } from '../map/SmartMapView';
import { CalendarView } from '../calendar/CalendarView';
import { ArchiveAnalyticsView } from '../analytics/ArchiveAnalyticsView';
import {
  exportFullBackupJson,
  exportPropertiesCsv,
  exportPropertiesExcel,
  importPropertiesFromCsv,
  restoreFromBackupJson,
} from '../../services/exportService';
import { deleteMediaAsset, hashPin, saveMediaAsset } from '../../db/indexedDb';
import { MediaImage } from '../common/MediaImage';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { SubscriptionPlan, UserRole } from '../../types/crm';

const PLAN_DETAILS: {
  id: SubscriptionPlan;
  name: string;
  target: string;
  features: string[];
}[] = [
  {
    id: 'ucretsiz',
    name: 'Ücretsiz',
    target: 'Bireysel başlangıç için',
    features: ['Sınırsız yerel çevrimdışı kayıt', 'Fotoğraf çekim yardımcısı', 'Otomatik ilan metni'],
  },
  {
    id: 'profesyonel',
    name: 'Profesyonel',
    target: 'Bağımsız emlak danışmanları için',
    features: ['Bulut senkronizasyonu (hazır mimari)', 'Logolu PDF sunum & ZIP dışa aktarma', 'Akıllı eşleştirme'],
  },
  {
    id: 'ofis',
    name: 'Ofis',
    target: 'Emlak ofisleri ve ekipler için',
    features: ['Çoklu danışman ve rol yetkileri', 'Ofis bazlı tam veri izolasyonu', 'Ortak portföy havuzu'],
  },
  {
    id: 'kurumsal',
    name: 'Kurumsal',
    target: 'Çok şubeli gayrimenkul markaları için',
    features: ['Özel marka renkleri ve şablonlar', 'Gelişmiş arşiv & mahalle m² analizi', 'Özel entegrasyon API'],
  },
];

const ROLE_LABELS: Record<UserRole, string> = {
  firma_sahibi: 'Firma Sahibi',
  yonetici: 'Yönetici',
  danisman: 'Danışman',
  asistan: 'Asistan',
};

export const MenuAndSettings: React.FC = () => {
  const staff=isOfficeStaff(useCloudSession().account);
  const {
    agency,
    agencies,
    properties,
    customers,
    trashedProperties,
    trashedCustomers,
    quickNotes,
    syncQueue,
    hasDemoData,
    menuSubView,
    setMenuSubView,
    setSelectedPropertyId,
    setSelectedCustomerId,
    setActiveTab,
    setQuickNoteModalOpen,
    updateAgency,
    switchAgency,
    createNewAgency,
    restoreProperty,
    permanentlyDeleteProperty,
    restoreCustomer,
    permanentlyDeleteCustomer,
    deleteQuickNote,
    refreshWorkspace,
    lockApp,
    loadDemoWorkspace,
    removeDemoWorkspace,
    showToast,
    pushStatus,
    pushBusy,
    syncedReminderCount,
    enablePushAlerts,
    disablePushAlerts,
    sendTestPushAlert,
    setOnboardingOpen,
  } = useCRM();

  const { t, locale, lang, setLang, languages, roleLabel } = useI18n();

  const [newAgencyName, setNewAgencyName] = useState('');
  const [newAgencyAdvisor, setNewAgencyAdvisor] = useState('');
  const [pinDraft, setPinDraft] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const logoInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const csvImportRef = useRef<HTMLInputElement>(null);

  const handleUploadBrandAsset = async (
    files: FileList | null,
    kind: 'logo' | 'avatar'
  ) => {
    if (!files || !files[0]) return;
    const asset = await saveMediaAsset({
      agencyId: agency.id,
      propertyId: agency.id,
      kind,
      file: files[0],
      fileName: files[0].name,
    });
    await updateAgency(kind === 'logo' ? { logoMediaId: asset.id } : { avatarMediaId: asset.id });
    showToast(kind === 'logo' ? 'Firma logosu güncellendi.' : 'Profil fotoğrafı güncellendi.', 'success');
  };

  const handleRestoreBackup = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    try {
      if (!window.confirm("Yedek mevcut ofise birleştirilecek. Aynı kimlikli kayıtlar güncellenir. Devam edilsin mi?")) return;
      const counts = await restoreFromBackupJson(files[0], agency.id);
      await refreshWorkspace();
      showToast(
        `Yedek geri yüklendi: ${counts.properties} portföy, ${counts.customers} müşteri, ${counts.appointments} randevu, ${counts.media} medya.${counts.legacy ? " Eski yedek medya içermiyor." : ""}`,
        counts.legacy ? 'warning' : 'success'
      );
    } catch {
      showToast('Yedek dosyası okunamadı. Geçerli bir MülkPro JSON yedeği seçin.', 'error');
    }
  };

  const handleCsvImport = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    try {
      const count = await importPropertiesFromCsv(files[0], agency.id);
      await refreshWorkspace();
      showToast(`${count} portföy CSV dosyasından içe aktarıldı.`, 'success');
    } catch {
      showToast('CSV içe aktarılırken hata oluştu.', 'error');
    }
  };

  const handleEnablePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinDraft.length < 4) {
      showToast('PIN kodu en az 4 rakam olmalıdır.', 'warning');
      return;
    }
    if (pinDraft !== pinConfirm) {
      showToast('Girilen PIN kodları eşleşmiyor.', 'error');
      return;
    }
    const hashed = await hashPin(pinDraft);
    await updateAgency({ pinLockEnabled: true, pinCodeHash: hashed });
    setPinDraft('');
    setPinConfirm('');
    showToast('Uygulama güvenlik PIN kilidi etkinleştirildi.', 'success');
  };

  const renderBackBar = (title: string) => (
    <div className="flex items-center gap-3 mb-4">
      <button
        onClick={() => setMenuSubView('hub')}
        className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-sm font-semibold flex items-center gap-1.5"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t('nav.menu')}</span>
      </button>
      <h1 className="text-lg font-bold text-[#182230] dark:text-white truncate">{title}</h1>
    </div>
  );

  if (menuSubView === 'map') {
    return (
      <div>
        {renderBackBar(t('menu.mapTitle'))}
        <SmartMapView
          properties={properties}
          onSelectProperty={(id) => {
            setSelectedPropertyId(id);
            setActiveTab('portfolios');
          }}
        />
      </div>
    );
  }

  if (menuSubView === 'calendar') {
    return (
      <div>
        {renderBackBar(t('nav.calendar'))}
        <CalendarView />
      </div>
    );
  }

  if (menuSubView === 'analytics') {
    return (
      <div>
        {renderBackBar(t('menu.analyticsTitle'))}
        <ArchiveAnalyticsView />
      </div>
    );
  }

  if (menuSubView === 'notes') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          {renderBackBar(t('menu.notesTitle'))}
          <button
            onClick={() => setQuickNoteModalOpen(true)}
            className="min-h-[42px] px-3.5 mb-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t('menu.newNote')}</span>
          </button>
        </div>
        {quickNotes.length === 0 ? (
          <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-[#718096]">
            Henüz kayıtlı hızlı not bulunmuyor. Yukarıdaki "Yeni Not" veya alt menüdeki + butonundan anında not ekleyebilirsiniz.
          </div>
        ) : (
          <div className="space-y-2.5">
            {quickNotes.map((n) => {
              const linkedProp = n.propertyId
                ? properties.find((p) => p.id === n.propertyId)
                : undefined;
              const linkedCust = n.customerId
                ? customers.find((c) => c.id === n.customerId)
                : undefined;
              return (
                <div
                  key={n.id}
                  className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-[#182230] dark:text-white whitespace-pre-wrap">
                      {n.content}
                    </p>
                    {(linkedProp || linkedCust) && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {linkedProp && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPropertyId(linkedProp.id);
                              setActiveTab('portfolios');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-[#122B40] dark:text-teal-300 hover:bg-slate-200/80 dark:hover:bg-slate-700 max-w-full"
                          >
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {linkedProp.portfolioNo} · {linkedProp.title}
                            </span>
                          </button>
                        )}
                        {linkedCust && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomerId(linkedCust.id);
                              setActiveTab('customers');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-[11px] font-semibold text-[#167D70] dark:text-teal-300 max-w-full"
                          >
                            <Users className="w-3 h-3 shrink-0" />
                            <span className="truncate">{linkedCust.fullName}</span>
                          </button>
                        )}
                      </div>
                    )}
                    <p className="text-xs font-mono-num text-[#718096] mt-1.5">
                      {new Date(n.createdAt).toLocaleString(locale)}
                    </p>
                  </div>
                  <button
                    onClick={() => deleteQuickNote(n.id)}
                    className="p-2 text-slate-400 hover:text-[#DC2626] shrink-0"
                    aria-label="Notu Sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (menuSubView === 'export' && !staff) {
    return (
      <div className="space-y-4">
        {renderBackBar(t('menu.exportTitle'))}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold">Portföy Dışa Aktarma</h2>
            <p className="text-xs text-[#718096]">
              Tüm portföylerinizi Excel veya CSV formatında indirerek raporlayabilirsiniz.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={async() => {
                  try{await exportPropertiesExcel(properties);showToast('Excel (.xls) dosyası hazır.', 'success');}catch{showToast('Dosya paylaşılamadı veya işlem iptal edildi.','warning');}
                }}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Excel İndir</span>
              </button>
              <button
                onClick={async() => {
                  try{await exportPropertiesCsv(properties);showToast('CSV dosyası hazır.', 'success');}catch{showToast('Dosya paylaşılamadı veya işlem iptal edildi.','warning');}
                }}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>CSV İndir</span>
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold">Tam Yedekleme ve Cihaz Taşıma</h2>
            <p className="text-xs text-[#718096]">
              Telefon değişiminde kayıt, fotoğraf ve belgelerinizi taşıyın. Yedek dosyası kişisel bilgiler içerir; güvenli bir yerde saklayın.
            </p>
            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                handleRestoreBackup(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={csvImportRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                handleCsvImport(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={async () => {
                  try {
                    await exportFullBackupJson(agency.id);
                    showToast('Fotoğraf ve belgeler dahil tam yedek indirildi.', 'success');
                  } catch { showToast('Yedek oluşturulamadı. Depolama alanını kontrol edin.', 'error'); }
                }}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <DatabaseBackup className="w-4 h-4" />
                <span>Tam Yedek Al</span>
              </button>
              <button
                onClick={() => restoreInputRef.current?.click()}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                <span>Yedekten Yükle</span>
              </button>
            </div>
            <button
              onClick={() => csvImportRef.current?.click()}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#718096] hover:text-[#182230] dark:hover:text-white"
            >
              CSV Dosyasından Toplu Portföy İçe Aktar
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-xs text-[#718096] flex flex-wrap items-center justify-between gap-2">
          <span>
            Yerel değişiklik günlüğü (bulut senkronizasyonu henüz yok): <strong className="font-mono-num">{syncQueue.length}</strong> işlem yerel olarak güvende
          </span>
          <span>Ofis İzolasyon Kimliği: {agency.id}</span>
        </div>
      </div>
    );
  }

  if (menuSubView === 'trash') {
    return (
      <div className="space-y-4">
        {renderBackBar(t('menu.trashTitle'))}

        {trashedProperties.length === 0 && trashedCustomers.length === 0 ? (
          <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-[#718096]">
            Çöp kutunuz boş.
          </div>
        ) : (
          <div className="space-y-4">
            {trashedProperties.length > 0 && (
              <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h2 className="text-sm font-bold">Silinen Portföyler ({trashedProperties.length})</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {trashedProperties.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{p.title}</p>
                        <p className="text-xs text-[#718096]">{p.portfolioNo}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => restoreProperty(p.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Geri Yükle</span>
                        </button>
                        {!staff&&<button
                          onClick={() => permanentlyDeleteProperty(p.id)}
                          className="min-h-[36px] px-3 rounded-lg border border-red-200 text-[#DC2626] text-xs font-semibold"
                        >
                          Kalıcı Sil
                        </button>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {trashedCustomers.length > 0 && (
              <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h2 className="text-sm font-bold">Silinen Müşteriler ({trashedCustomers.length})</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {trashedCustomers.map((c) => (
                    <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{c.fullName}</p>
                        <p className="text-xs text-[#718096]">{c.phone}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => restoreCustomer(c.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-[#167D70] text-white text-xs font-semibold"
                        >
                          Geri Yükle
                        </button>
                        {!staff&&<button
                          onClick={() => permanentlyDeleteCustomer(c.id)}
                          className="min-h-[36px] px-3 rounded-lg border border-red-200 text-[#DC2626] text-xs font-semibold"
                        >
                          Kalıcı Sil
                        </button>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (menuSubView === 'agency' && !staff) {
    return (
      <div className="space-y-5">
        {renderBackBar(t('menu.agencyTitle'))}

        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleUploadBrandAsset(e.target.files, 'logo');
                e.target.value = '';
              }}
            />
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleUploadBrandAsset(e.target.files, 'avatar');
                e.target.value = '';
              }}
            />
            <div className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                onClick={() => logoInputRef.current?.click()}
                className="flex items-center gap-3 text-left hover:opacity-80"
              >
                <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#122B40] text-white flex items-center justify-center font-bold">
                  {agency.logoMediaId ? (
                    <MediaImage mediaId={agency.logoMediaId} alt="Logo" />
                  ) : (
                    'LOGO'
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold">Firma Logosu</p>
                  <p className="text-[11px] text-[#718096]">PDF ve üst barda görünür</p>
                </div>
              </button>
              {agency.logoMediaId && (
                <button
                  type="button"
                  onClick={async () => {
                    const oldId = agency.logoMediaId;
                    await updateAgency({ logoMediaId: undefined });
                    if (oldId) await deleteMediaAsset(oldId);
                    showToast('Firma logosu kaldırıldı.', 'info');
                  }}
                  aria-label="Logoyu Kaldır"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-[#DC2626]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                onClick={() => avatarInputRef.current?.click()}
                className="flex items-center gap-3 text-left hover:opacity-80"
              >
                <div className="w-12 h-12 rounded-full overflow-hidden bg-[#167D70] text-white flex items-center justify-center font-bold">
                  {agency.avatarMediaId ? (
                    <MediaImage mediaId={agency.avatarMediaId} alt="Profil" />
                  ) : (
                    agency.advisorName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold">Danışman Fotoğrafı</p>
                  <p className="text-[11px] text-[#718096]">Değiştirmek için dokunun</p>
                </div>
              </button>
              {agency.avatarMediaId && (
                <button
                  type="button"
                  onClick={async () => {
                    const oldId = agency.avatarMediaId;
                    await updateAgency({ avatarMediaId: undefined });
                    if (oldId) await deleteMediaAsset(oldId);
                    showToast('Profil fotoğrafı kaldırıldı.', 'info');
                  }}
                  aria-label="Profil Fotoğrafını Kaldır"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-[#DC2626]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Firma Adı</label>
              <input
                type="text"
                value={agency.agencyName}
                onChange={(e) => updateAgency({ agencyName: e.target.value })}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Danışman Adı</label>
              <input
                type="text"
                value={agency.advisorName}
                onChange={(e) => updateAgency({ advisorName: e.target.value })}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Telefon</label>
              <input
                type="tel"
                value={agency.phone}
                onChange={(e) => updateAgency({ phone: e.target.value })}
                placeholder="05XX XXX XX XX"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">E-posta</label>
              <input
                type="email"
                value={agency.email}
                onChange={(e) => updateAgency({ email: e.target.value })}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Kullanıcı Rolü</label>
              <select
                value={agency.role}
                onChange={(e) => updateAgency({ role: e.target.value as UserRole })}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#718096] mb-1">Ana Renk</label>
                <input
                  type="color"
                  value={agency.primaryColor}
                  onChange={(e) => updateAgency({ primaryColor: e.target.value })}
                  className="w-full h-[44px] p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#718096] mb-1">İkincil Renk</label>
                <input
                  type="color"
                  value={agency.secondaryColor}
                  onChange={(e) => updateAgency({ secondaryColor: e.target.value })}
                  className="w-full h-[44px] p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1">
              İlan Alt İmzası / Şablon Metni
            </label>
            <textarea
              rows={2}
              value={agency.listingSignature}
              onChange={(e) => updateAgency({ listingSignature: e.target.value })}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>
        </div>

        {/* Multi-Tenant Isolated Workspaces */}
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold">İzole Ofis Alanları (Çoklu Firma Mimarisi)</h2>
            <p className="text-xs text-[#718096] mt-0.5">
              Her ofisin portföy, müşteri ve belgeleri ayrı bir ofis kimliği altında tamamen izole saklanır.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {agencies.map((a) => (
              <button
                key={a.id}
                onClick={() => switchAgency(a.id)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border ${
                  a.id === agency.id
                    ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {a.agencyName}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <input
              type="text"
              value={newAgencyName}
              onChange={(e) => setNewAgencyName(e.target.value)}
              placeholder="Yeni ofis adı..."
              className="flex-1 min-w-[160px] min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <input
              type="text"
              value={newAgencyAdvisor}
              onChange={(e) => setNewAgencyAdvisor(e.target.value)}
              placeholder="Danışman adı..."
              className="flex-1 min-w-[140px] min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <button
              onClick={async () => {
                if (!newAgencyName.trim()) return;
                await createNewAgency(newAgencyName, newAgencyAdvisor);
                setNewAgencyName('');
                setNewAgencyAdvisor('');
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold"
            >
              Yeni İzole Ofis Aç
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (menuSubView === 'security' && !staff) {
    return (
      <div className="space-y-4">
        {renderBackBar(t('menu.securityTitle'))}

        {/* Background Push Notifications Card */}
        <div
          className={`rounded-2xl border p-5 space-y-3 ${
            pushStatus.subscribed
              ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60'
              : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  pushStatus.subscribed
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#122B40] dark:bg-[#167D70] text-white'
                }`}
              >
                {pushStatus.subscribed ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="text-base font-bold text-[#182230] dark:text-white">
                  {t('push.cardTitle')}
                </h2>
                <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                  {pushStatus.subscribed
                    ? `${t('push.activeDesc')} (${t('push.syncedCount', { count: syncedReminderCount })})`
                    : pushStatus.needsIosInstall
                      ? t('push.iosInstallDesc')
                      : pushStatus.permission === 'denied'
                        ? t('push.deniedDesc')
                        : !pushStatus.supported
                          ? t('push.unsupportedDesc')
                          : t('push.inactiveDesc')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pushStatus.subscribed ? (
                <>
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={sendTestPushAlert}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t('push.testBtn')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={disablePushAlerts}
                    className="min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-50"
                  >
                    {t('push.disableBtn')}
                  </button>
                </>
              ) : pushStatus.supported && !pushStatus.needsIosInstall ? (
                <button
                  type="button"
                  disabled={pushBusy || pushStatus.permission === 'denied'}
                  onClick={enablePushAlerts}
                  className="min-h-[40px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>{t('push.enableBtn')}</span>
                </button>
              ) : (
                <PWAInstallButton />
              )}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Uygulama PIN Kilidi</h2>
              <p className="text-xs text-[#718096] mt-0.5">
                PIN uygulama ekranına erişimi sınırlar. Yerel veritabanını ve yedek dosyalarını şifrelemez; cihazınızı ayrıca güvenli tutun.
              </p>
            </div>
            {agency.pinLockEnabled && (
              <button
                onClick={lockApp}
                className="min-h-[40px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Şimdi Kilitle</span>
              </button>
            )}
          </div>

          {agency.pinLockEnabled ? (
            <button
              onClick={async () => {
                await updateAgency({ pinLockEnabled: false, pinCodeHash: undefined });
                showToast('PIN kilidi devre dışı bırakıldı.', 'info');
              }}
              className="min-h-[42px] px-4 rounded-xl border border-red-200 text-[#DC2626] text-xs font-semibold"
            >
              PIN Kilidini Kaldır
            </button>
          ) : (
            <form onSubmit={handleEnablePin} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                placeholder="4-6 haneli PIN"
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
                placeholder="PIN tekrar"
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
              />
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#167D70] text-white text-xs font-semibold"
              >
                PIN Kilidini Etkinleştir
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (menuSubView === 'plans' && !staff) {
    return (
      <div className="space-y-4">
        {renderBackBar(t('menu.plansTitle'))}
        <p className="text-xs text-[#718096]">
          İlk geliştirme sürümünde ödeme zorunluluğu yoktur; tüm temel özellikler açık ve test edilebilir durumdadır.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PLAN_DETAILS.map((plan) => {
            const active = agency.plan === plan.id;
            return (
              <div
                key={plan.id}
                className={`bg-white dark:bg-[#131E2C] rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                  active
                    ? 'border-[#167D70] ring-2 ring-[#167D70]/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <h3 className="text-base font-bold">{plan.name}</h3>
                  <p className="text-xs text-[#718096] mt-0.5">{plan.target}</p>
                  <ul className="mt-4 space-y-2 text-xs text-[#182230] dark:text-slate-300">
                    {plan.features.map((f) => (
                      <li key={f}>· {f}</li>
                    ))}
                  </ul>
                </div>
                <button
                  onClick={async () => {
                    await updateAgency({ plan: plan.id });
                    showToast(`Aktif paket simülasyonu "${plan.name}" olarak seçildi.`, 'success');
                  }}
                  className={`w-full min-h-[40px] rounded-xl text-xs font-semibold ${
                    active
                      ? 'bg-[#167D70] text-white'
                      : 'border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {active ? 'Seçili Paket' : 'Paketi İncele'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Default Menu Hub
  const tiles: {
    id:
      | 'map'
      | 'calendar'
      | 'analytics'
      | 'notes'
      | 'export'
      | 'trash'
      | 'agency'
      | 'security'
      | 'plans';
    title: string;
    subtitle: string;
    icon: React.ElementType;
  }[] = [
    {
      id: 'map',
      title: t('menu.mapTitle'),
      subtitle: t('menu.mapSub'),
      icon: MapIcon,
    },
    {
      id: 'calendar',
      title: t('menu.calendarTitle'),
      subtitle: pushStatus.subscribed
        ? t('push.syncedCount', { count: syncedReminderCount })
        : t('menu.calendarSub'),
      icon: Calendar,
    },
    {
      id: 'analytics',
      title: t('menu.analyticsTitle'),
      subtitle: t('menu.analyticsSub'),
      icon: BarChart3,
    },
    {
      id: 'notes',
      title: t('menu.notesTitle'),
      subtitle: t('menu.notesSub', { count: quickNotes.length }),
      icon: StickyNote,
    },
    {
      id: 'export',
      title: t('menu.exportTitle'),
      subtitle: t('menu.exportSub'),
      icon: DatabaseBackup,
    },
    {
      id: 'trash',
      title: t('menu.trashTitle'),
      subtitle: t('menu.trashSub', {
        count: trashedProperties.length + trashedCustomers.length,
      }),
      icon: Trash2,
    },
    {
      id: 'agency',
      title: t('menu.agencyTitle'),
      subtitle: agency.agencyName,
      icon: Building2,
    },
    {
      id: 'security',
      title: t('menu.securityTitle'),
      subtitle: pushStatus.subscribed ? t('push.cardTitle') : agency.pinLockEnabled ? 'PIN ✓' : 'PIN',
      icon: Shield,
    },
    {
      id: 'plans',
      title: t('menu.plansTitle'),
      subtitle: `${roleLabel(agency.role)} · ${agency.plan}`,
      icon: CreditCard,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230] dark:text-white tracking-tight">
            {t('menu.title')}
          </h1>
          <p className="text-xs text-[#718096] mt-0.5">{t('menu.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!staff&&<button
            type="button"
            onClick={() => setOnboardingOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#182230] dark:text-slate-200 hover:border-[#167D70] transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#167D70] dark:text-teal-400" />
            {t('onboard.replayBtn')}
          </button>}
          <PWAInstallButton />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {tiles.filter(tile=>!staff||!['agency','export','security','plans'].includes(tile.id)).map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              onClick={() => setMenuSubView(tile.id)}
              className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3.5 text-start hover:border-[#167D70]/60 transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#122B40] dark:text-teal-300 flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-[#182230] dark:text-white truncate">
                  {tile.title}
                </p>
                <p className="text-xs text-[#718096] dark:text-slate-400 truncate mt-0.5">
                  {tile.subtitle}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          );
        })}
      </div>

      {/* 8-Language Selector Card */}
      <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#167D70]/12 text-[#167D70] dark:text-teal-300 flex items-center justify-center shrink-0">
            <Globe className="w-4.5 h-4.5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#182230] dark:text-white">
              {t('menu.languageTitle')}
            </p>
            <p className="text-xs text-[#718096] dark:text-slate-400">{t('menu.languageSub')}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {languages.map((item) => {
            const active = item.code === lang;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setLang(item.code)}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? 'bg-[#122B40] dark:bg-[#167D70] text-white border-transparent'
                    : 'border-slate-200 dark:border-slate-700 text-[#182230] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="truncate">
                  <span className="font-mono-num opacity-75 me-1.5">{item.shortLabel}</span>
                  {item.nativeName}
                </span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Explicit Demo Workspace Toggle (Never mixed silently with real data) */}
      <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Sparkles className="w-5 h-5 text-[#167D70] shrink-0" />
          <div>
            <p className="text-sm font-bold text-[#182230] dark:text-white">
              {t('menu.demoTitle')}
            </p>
            <p className="text-xs text-[#718096]">{t('menu.demoSub')}</p>
          </div>
        </div>
        {hasDemoData ? (
          <button
            onClick={removeDemoWorkspace}
            className="min-h-[40px] px-4 rounded-xl border border-amber-300 text-amber-900 dark:text-amber-300 text-xs font-semibold"
          >
            {t('home.clearDemo')}
          </button>
        ) : (
          <button
            onClick={loadDemoWorkspace}
            className="min-h-[40px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5" />
            <span>{t('menu.loadDemoBtn')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
