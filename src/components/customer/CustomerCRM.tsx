import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Edit3,
  MessageCircle,
  Phone,
  Plus,
  Search,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import {
  ALL_STANDARD_FEATURES,
  CATEGORY_LABELS,
  CUSTOMER_SOURCE_LABELS,
  CUSTOMER_STATUS_LABELS,
  CUSTOMER_TYPE_LABELS,
  ROOM_OPTIONS,
  TRANSACTION_LABELS,
  formatCurrency,
  formatInputThousands,
  formatWhatsAppPhone,
  generateId,
  parseNumericInput,
} from '../../constants/catalog';
import {
  CommunicationLog,
  CustomerRecord,
  CurrencyCode,
  CustomerSource,
  CustomerStatus,
  CustomerType,
  PropertyCategory,
  PropertyRecord,
  TransactionType,
} from '../../types/crm';
import { findMatchesForCustomer } from '../../services/matchingEngine';
import { generateOfflineListing } from '../../services/listingGenerator';

interface CustomerFormModalProps {
  open: boolean;
  editing?: CustomerRecord;
  onClose: () => void;
}

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  open,
  editing,
  onClose,
}) => {
  const { agency, saveCustomer, showToast } = useCRM();
  const { t, customerTypeLabel, customerStatusLabel, transactionLabel, categoryLabel } = useI18n();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('alici');
  const [source, setSource] = useState<CustomerSource>('telefon');
  const [status, setStatus] = useState<CustomerStatus>('yeni');
  const [txPref, setTxPref] = useState<TransactionType>('satilik');
  const [currency, setCurrency] = useState<CurrencyCode>(agency.defaultCurrency || "TRY");
  const [maxSqm, setMaxSqm] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);
  const [minBudget, setMinBudget] = useState<number | undefined>();
  const [maxBudget, setMaxBudget] = useState<number | undefined>();
  const [regionsText, setRegionsText] = useState('');
  const [desiredCategories, setDesiredCategories] = useState<PropertyCategory[]>(['daire']);
  const [desiredRooms, setDesiredRooms] = useState<string[]>([]);
  const [minSqm, setMinSqm] = useState<number | undefined>();
  const [floorPref, setFloorPref] = useState('');
  const [mandatoryFeatures, setMandatoryFeatures] = useState<string[]>([]);
  const [preferredFeatures, setPreferredFeatures] = useState<string[]>([]);
  const [nextCallDate, setNextCallDate] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    setFullName(editing?.fullName || '');
    setPhone(editing?.phone || '');
    setEmail(editing?.email || '');
    setCustomerType(editing?.customerType || 'alici');
    setSource(editing?.source || 'telefon');
    setStatus(editing?.status || 'yeni');
    setTxPref(editing?.transactionPreference || 'satilik');
    setCurrency(editing?.currency || agency.defaultCurrency || "TRY");
    setMaxSqm(editing?.maxSqm);
    setMinBudget(editing?.minBudget);
    setMaxBudget(editing?.maxBudget);
    setRegionsText(editing?.desiredRegions.join(', ') || '');
    setDesiredCategories(editing?.desiredCategories || ['daire']);
    setDesiredRooms(editing?.desiredRooms || []);
    setMinSqm(editing?.minSqm);
    setFloorPref(editing?.floorPreference || '');
    setMandatoryFeatures(editing?.mandatoryFeatures || []);
    setPreferredFeatures(editing?.preferredFeatures || []);
    setNextCallDate(editing?.nextCallDate?.slice(0, 10) || '');
    setNotes(editing?.notes || '');
  }, [open, editing, agency.defaultCurrency]);

  if (!open) return null;

  const toggleItem = <T extends string>(list: T[], val: T, setter: (v: T[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showToast('Lütfen müşteri adını girin.', 'warning');
      return;
    }
    if (saving) return;
    if ((minBudget !== undefined && maxBudget !== undefined && minBudget > maxBudget) || (minSqm !== undefined && maxSqm !== undefined && minSqm > maxSqm)) {
      showToast('Minimum değer maksimumdan büyük olamaz.', 'warning'); return;
    }
    if ((minSqm !== undefined && minSqm < 0) || (maxSqm !== undefined && maxSqm < 0)) {showToast('Metrekare negatif olamaz.', 'warning'); return;}
    const now = new Date().toISOString();
    const record: CustomerRecord = {
      id: editing?.id || generateId('cust'),
      agencyId: agency.id,
      advisorId: 'advisor_1',
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      customerType,
      source,
      status,
      transactionPreference: customerType === 'kiraci' && !txPref.includes('kiralik') ? 'kiralik' : txPref,
      minBudget,
      maxBudget,
      currency,
      desiredRegions: regionsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      desiredCategories,
      desiredRooms,
      minSqm,
      maxSqm,
      floorPreference: floorPref.trim() || undefined,
      mandatoryFeatures,
      preferredFeatures,
      notes: notes.trim() || undefined,
      nextCallDate: nextCallDate ? new Date(`${nextCallDate}T10:00:00`).toISOString() : undefined,
      lastContactDate: editing?.lastContactDate || now,
      communications: editing?.communications || [
        {
          id: generateId('log'),
          date: now,
          channel: 'not',
          summary: 'Müşteri kaydı oluşturuldu.',
        },
      ],
      propertyInteractions: editing?.propertyInteractions || {},
      createdAt: editing?.createdAt || now,
      updatedAt: now,
    };
    setSaving(true);
    try {
      await saveCustomer(record);
      showToast(editing ? 'Müşteri bilgileri güncellendi.' : 'Yeni müşteri kaydedildi.', 'success');
      onClose();
    } catch {showToast('Müşteri kaydedilemedi. Lütfen yeniden deneyin.', 'error');}
    finally {setSaving(false);}
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full sm:max-w-2xl max-h-[92vh] bg-white dark:bg-[#131E2C] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden animate-sheet-up"
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-bold text-[#182230] dark:text-white">
            {editing ? 'Müşteri Düzenle' : 'Yeni Müşteri Kaydı'}
          </h2>
          <button type="button" onClick={onClose} className="p-2 text-[#718096]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Ad Soyad *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Telefon</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="05XX XXX XX XX"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">E-posta</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Müşteri Türü</label>
              <select
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((k) => (
                  <option key={k} value={k}>
                    {customerTypeLabel(k)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">İşlem</label>
              <select
                value={txPref}
                onChange={(e) => setTxPref(e.target.value as TransactionType)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                {(Object.keys(TRANSACTION_LABELS) as TransactionType[]).map((k) => (
                  <option key={k} value={k}>
                    {transactionLabel(k)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Kaynak</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as CustomerSource)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                {(Object.keys(CUSTOMER_SOURCE_LABELS) as CustomerSource[]).map((k) => (
                  <option key={k} value={k}>
                    {CUSTOMER_SOURCE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Durum</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CustomerStatus)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                {(Object.keys(CUSTOMER_STATUS_LABELS) as CustomerStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {customerStatusLabel(k)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="text-xs font-semibold">Bütçe Para Birimi
            <select value={currency} onChange={e=>setCurrency(e.target.value as CurrencyCode)} className="ml-2 p-2 border rounded-lg">
              {(['TRY','USD','EUR','GBP'] as const).map(c=><option key={c}>{c}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Min Bütçe</label>
              <input
                type="text"
                inputMode="numeric"
                value={formatInputThousands(minBudget)}
                onChange={(e) => setMinBudget(parseNumericInput(e.target.value))}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Maks Bütçe</label>
              <input
                type="text"
                inputMode="numeric"
                value={formatInputThousands(maxBudget)}
                onChange={(e) => setMaxBudget(parseNumericInput(e.target.value))}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                Sonraki Arama Tarihi
              </label>
              <input
                type="date"
                value={nextCallDate}
                onChange={(e) => setNextCallDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                İstenilen Bölgeler (virgülle ayırın)
              </label>
              <input
                type="text"
                value={regionsText}
                onChange={(e) => setRegionsText(e.target.value)}
                placeholder="Örn: Darıca, Bayramoğlu, Kadıköy"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">Min m² / Kat</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={minSqm ?? ''}
                  onChange={(e) => setMinSqm(e.target.value ? Number(e.target.value) : undefined)}
                  placeholder="Min m²"
                  min={0}
                  className="w-1/2 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
                <input type="number" min={0} value={maxSqm ?? ''} onChange={e=>setMaxSqm(e.target.value ? Number(e.target.value) : undefined)} placeholder="Max m²" className="w-1/3 min-h-[42px] px-2 rounded-xl border text-xs"/>
                <input
                  type="text"
                  value={floorPref}
                  onChange={(e) => setFloorPref(e.target.value)}
                  placeholder="Ara kat"
                  className="w-1/2 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1.5">
              İstenilen Gayrimenkul Türleri
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CATEGORY_LABELS) as PropertyCategory[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleItem(desiredCategories, c, setDesiredCategories)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                    desiredCategories.includes(c)
                      ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {categoryLabel(c)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1.5">Oda Tercihi</label>
            <div className="flex flex-wrap gap-1.5">
              {ROOM_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => toggleItem(desiredRooms, r, setDesiredRooms)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                    desiredRooms.includes(r)
                      ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1.5">
              Zorunlu Özellikler (Olmazsa tam eşleşme sayılmaz)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_STANDARD_FEATURES.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => toggleItem(mandatoryFeatures, f, setMandatoryFeatures)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${
                    mandatoryFeatures.includes(f)
                      ? 'bg-[#122B40] text-white border-[#122B40]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1.5">
              Tercih Edilen Özellikler
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_STANDARD_FEATURES.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => toggleItem(preferredFeatures, f, setPreferredFeatures)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${
                    preferredFeatures.includes(f)
                      ? 'bg-[#167D70] text-white border-[#167D70]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1">Görüşme Notları</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2.5 pb-safe shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="flex-[1.5] min-h-[46px] rounded-xl bg-[#167D70] text-white text-sm font-semibold"
          >
            {t('common.save')}
          </button>
        </div>
      </form>
    </div>
  );
};

export const CustomerCRM: React.FC = () => {
  const {
    agency,
    customers,
    properties,
    selectedCustomerId,
    setSelectedCustomerId,
    setSelectedPropertyId,
    setActiveTab,
    saveCustomer,
    softDeleteCustomer,
    setQuickCustomerModalOpen,
    showToast,
  } = useCRM();

  const { t, locale, customerTypeLabel, customerStatusLabel, transactionLabel } = useI18n();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<CustomerType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CustomerStatus | 'all'>('all');
  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [logChannel, setLogChannel] = useState<CommunicationLog['channel']>('telefon');
  const [logText, setLogText] = useState('');

  const selected = customers.find((c) => c.id === selectedCustomerId);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return customers.filter((c) => {
      if (typeFilter !== 'all' && c.customerType !== typeFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q) {
        const hay = `${c.fullName} ${c.phone} ${c.desiredRegions.join(' ')} ${c.notes || ''}`
          .toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [customers, search, typeFilter, statusFilter]);

  const customerMatches = useMemo(
    () => (selected ? findMatchesForCustomer(selected, properties) : []),
    [selected, properties]
  );

  const handleAddLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !logText.trim()) return;
    const now = new Date().toISOString();
    await saveCustomer({
      ...selected,
      lastContactDate: now,
      communications: [
        {
          id: generateId('log'),
          date: now,
          channel: logChannel,
          summary: logText.trim(),
        },
        ...selected.communications,
      ],
    });
    setLogText('');
    showToast('İletişim geçmişine eklendi.', 'success');
  };

  const handleReaction = async (
    propertyId: string,
    reaction: 'liked' | 'rejected',
    markSent = false
  ) => {
    if (!selected) return;
    const prev = selected.propertyInteractions?.[propertyId];
    await saveCustomer({
      ...selected,
      propertyInteractions: {
        ...selected.propertyInteractions,
        [propertyId]: {
          propertyId,
          sentAt: markSent ? new Date().toISOString() : prev?.sentAt,
          reaction,
        },
      },
    });
    showToast(
      reaction === 'liked' ? 'Beğenilen portföy olarak kaydedildi.' : 'Reddedilen olarak işaretlendi.',
      'info'
    );
  };

  const handleMarkPropertySent = async (prop: PropertyRecord) => {
    if (!selected) return;
    const now = new Date().toISOString();
    const prev = selected.propertyInteractions?.[prop.id];
    await saveCustomer({
      ...selected,
      status: selected.status === 'yeni' ? 'portfoy_gonderildi' : selected.status,
      lastContactDate: now,
      propertyInteractions: {
        ...selected.propertyInteractions,
        [prop.id]: {
          propertyId: prop.id,
          sentAt: now,
          reaction: prev?.reaction || 'pending',
        },
      },
      communications: [
        {
          id: generateId('log'),
          date: now,
          channel: 'whatsapp',
          summary: `${prop.portfolioNo} (${prop.title}) portföyü WhatsApp üzerinden gönderildi.`,
          propertyId: prop.id,
        },
        ...selected.communications,
      ],
    });
    showToast(`${prop.portfolioNo} gönderildi olarak işaretlendi.`, 'success');
  };

  if (selected) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => setSelectedCustomerId(null)}
            className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-sm font-semibold flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('customers.title')}</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setEditingCustomer(selected)}
              className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center gap-1.5"
            >
              <Edit3 className="w-4 h-4" />
              <span>{t('common.edit')}</span>
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              className="min-w-[42px] min-h-[42px] rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-[#DC2626] flex items-center justify-center"
              aria-label={t('common.delete')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Customer Header Card */}
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#718096] dark:text-slate-400">
              {customerTypeLabel(selected.customerType)} ·{' '}
              {CUSTOMER_SOURCE_LABELS[selected.source]} ·{' '}
              {transactionLabel(selected.transactionPreference)}
            </p>
            <h1 className="text-xl font-bold text-[#182230] dark:text-white mt-1">
              {selected.fullName}
            </h1>
            <p className="text-sm text-[#718096] dark:text-slate-400 mt-0.5 font-mono-num">
              {selected.phone}
              {selected.email ? ` · ${selected.email}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selected.status}
              onChange={(e) =>
                saveCustomer({ ...selected, status: e.target.value as CustomerStatus })
              }
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
            >
              {(Object.keys(CUSTOMER_STATUS_LABELS) as CustomerStatus[]).map((k) => (
                <option key={k} value={k}>
                  {customerStatusLabel(k)}
                </option>
              ))}
            </select>
            {selected.phone && (
              <>
                <a
                  href={`tel:${selected.phone.replace(/\s+/g, '')}`}
                  className="min-h-[42px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Phone className="w-4 h-4" />
                  <span>Ara</span>
                </a>
                <a
                  href={`https://wa.me/${formatWhatsAppPhone(selected.phone)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>
              </>
            )}
          </div>
        </div>

        {/* Criteria + Matches + Timeline Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Criteria & Automatic Property Matches */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h2 className="text-base font-bold text-[#182230] dark:text-white">Arama Kriterleri</h2>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <dt className="text-[#718096]">Bütçe Aralığı</dt>
                  <dd className="font-semibold font-mono-num mt-0.5">
                    {selected.minBudget || selected.maxBudget
                      ? `${selected.minBudget ? formatCurrency(selected.minBudget, selected.currency) : '0'} – ${selected.maxBudget ? formatCurrency(selected.maxBudget, selected.currency) : '∞'}`
                      : 'Belirtilmedi'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#718096]">Bölgeler</dt>
                  <dd className="font-semibold mt-0.5">
                    {selected.desiredRegions.join(', ') || 'Tümü'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#718096]">Oda / m²</dt>
                  <dd className="font-semibold mt-0.5">
                    {[
                      selected.desiredRooms.join(', '),
                      selected.minSqm ? `${selected.minSqm}+ m²` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Esnek'}
                  </dd>
                </div>
              </dl>
              {selected.mandatoryFeatures.length > 0 && (
                <p className="text-xs text-[#182230] dark:text-slate-200">
                  <strong className="text-[#718096]">Zorunlu:</strong>{' '}
                  {selected.mandatoryFeatures.join(' · ')}
                </p>
              )}
              {selected.preferredFeatures.length > 0 && (
                <p className="text-xs text-[#182230] dark:text-slate-200">
                  <strong className="text-[#718096]">Tercih:</strong>{' '}
                  {selected.preferredFeatures.join(' · ')}
                </p>
              )}
              {selected.notes && (
                <p className="text-xs text-[#718096] pt-2 border-t border-slate-100 dark:border-slate-800">
                  {selected.notes}
                </p>
              )}
            </div>

            {/* Automatic Property Matches */}
            <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                Otomatik Eşleşen Portföyler ({customerMatches.length})
              </h2>
              {customerMatches.length === 0 ? (
                <p className="text-sm text-[#718096] py-3">
                  Bu müşterinin kriterlerine uygun aktif portföy bulunamadı.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {customerMatches.map((m) => (
                    <div key={m.property.id} className="py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          onClick={() => {
                            setSelectedPropertyId(m.property.id);
                            setActiveTab('portfolios');
                          }}
                          className="text-left min-w-0"
                        >
                          <p className="text-sm font-bold text-[#182230] dark:text-white hover:underline">
                            {m.property.title}
                          </p>
                          <p className="text-xs font-mono-num text-[#718096] mt-0.5">
                            {formatCurrency(m.property.pricing.listingPrice, m.property.pricing.currency)}{' '}
                            · {m.property.location.district} {m.property.location.neighborhood}
                          </p>
                        </button>
                        <span
                          className={`text-xs font-mono-num font-bold shrink-0 ${
                            m.isExactMandatoryMatch ? 'text-[#16A34A]' : 'text-[#F59E0B]'
                          }`}
                        >
                          %{m.score} uyumlu
                        </span>
                      </div>

                      <p className="text-xs text-[#16A34A] dark:text-emerald-400">
                        {m.matchedReasons.join(' · ')}
                      </p>
                      {m.missingReasons.length > 0 && (
                        <p className="text-xs text-[#718096]">
                          Eksik: {m.missingReasons.join(' · ')}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {m.alreadySent && (
                          <span className="text-xs font-semibold text-[#167D70] flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            Gönderildi
                          </span>
                        )}
                        <a
                          href={`https://wa.me/${formatWhatsAppPhone(selected.phone)}?text=${encodeURIComponent(
                            generateOfflineListing(m.property, agency, 'profesyonel').whatsappText
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleMarkPropertySent(m.property)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp Gönder</span>
                        </a>
                        <button
                          onClick={() => handleReaction(m.property.id, 'liked', true)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border flex items-center gap-1 ${
                            m.reaction === 'liked'
                              ? 'bg-[#16A34A] text-white border-[#16A34A]'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>Beğendi</span>
                        </button>
                        <button
                          onClick={() => handleReaction(m.property.id, 'rejected')}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border flex items-center gap-1 ${
                            m.reaction === 'rejected'
                              ? 'bg-[#DC2626] text-white border-[#DC2626]'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                          <span>Reddetti</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Communication Timeline */}
          <div className="lg:col-span-5 bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="text-base font-bold text-[#182230] dark:text-white">
              İletişim Geçmişi
            </h2>

            <form onSubmit={handleAddLog} className="space-y-2.5">
              <div className="flex gap-1.5 flex-wrap">
                {(
                  [
                    ['telefon', 'Telefon'],
                    ['whatsapp', 'WhatsApp'],
                    ['yuz_yuze', 'Yüz Yüze'],
                    ['gosterim', 'Gösterim'],
                    ['not', 'Not'],
                  ] as const
                ).map(([ch, lbl]) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setLogChannel(ch)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      logChannel === ch
                        ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                        : 'bg-slate-100 dark:bg-slate-800 text-[#718096]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={logText}
                onChange={(e) => setLogText(e.target.value)}
                placeholder="Görüşme özeti ekleyin..."
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <button
                type="submit"
                disabled={!logText.trim()}
                className="w-full min-h-[40px] rounded-xl bg-[#122B40] disabled:opacity-40 text-white text-xs font-semibold"
              >
                Zaman Çizelgesine Ekle
              </button>
            </form>

            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              {selected.communications.map((log) => (
                <div key={log.id} className="text-xs space-y-0.5 pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between text-[#718096]">
                    <span className="font-semibold text-[#167D70] capitalize">
                      {log.channel.replace('_', ' ')}
                    </span>
                    <span className="font-mono-num">
                      {new Date(log.date).toLocaleString(locale, {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-sm text-[#182230] dark:text-slate-200">{log.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <CustomerFormModal
          open={Boolean(editingCustomer)}
          editing={editingCustomer}
          onClose={() => setEditingCustomer(undefined)}
        />

        {confirmDelete && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setConfirmDelete(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            >
              <h3 className="text-base font-bold text-[#182230] dark:text-white">
                Müşteri Çöp Kutusuna Taşınsın mı?
              </h3>
              <p className="text-xs text-[#718096]">
                Kayıt çöp kutusuna taşınacaktır. İstediğiniz zaman geri yükleyebilirsiniz.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Vazgeç
                </button>
                <button
                  onClick={async () => {
                    setConfirmDelete(false);
                    await softDeleteCustomer(selected.id);
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#DC2626] text-white text-xs font-semibold"
                >
                  Çöp Kutusuna Taşı
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230] dark:text-white tracking-tight">
            {t('customers.title')}
          </h1>
          <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5 font-mono-num">
            {t('customers.count', { count: filtered.length })}
          </p>
        </div>
        <button
          onClick={() => setQuickCustomerModalOpen(true)}
          className="min-h-[42px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>{t('customers.new')}</span>
        </button>
      </div>

      {/* Search & Filter Strip */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#718096] absolute start-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('customers.searchPlaceholder')}
            className="w-full min-h-[44px] ps-10 pe-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131E2C] text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as CustomerType | 'all')}
          className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131E2C] text-xs font-semibold"
        >
          <option value="all">{t('common.all')}</option>
          {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((k) => (
            <option key={k} value={k}>
              {customerTypeLabel(k)}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as CustomerStatus | 'all')}
          className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131E2C] text-xs font-semibold"
        >
          <option value="all">{t('common.all')}</option>
          {(Object.keys(CUSTOMER_STATUS_LABELS) as CustomerStatus[]).map((k) => (
            <option key={k} value={k}>
              {customerStatusLabel(k)}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <p className="text-base font-bold text-[#182230] dark:text-white">
            {t('customers.empty')}
          </p>
          <p className="text-sm text-[#718096] mt-1">
            {t('customers.emptySub')}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((c) => {
            const matchCount = findMatchesForCustomer(c, properties).length;
            return (
              <div
                key={c.id}
                className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <button
                  onClick={() => setSelectedCustomerId(c.id)}
                  className="flex-1 min-w-0 text-start"
                >
                  <p className="text-xs text-[#718096] dark:text-slate-400">
                    {customerTypeLabel(c.customerType)} · {customerStatusLabel(c.status)} ·{' '}
                    {CUSTOMER_SOURCE_LABELS[c.source]}
                  </p>
                  <p className="text-sm font-bold text-[#182230] dark:text-white mt-0.5 truncate">
                    {c.fullName}
                  </p>
                  <p className="text-xs text-[#718096] dark:text-slate-400 mt-1 truncate">
                    {[
                      c.desiredRegions.join(', '),
                      c.desiredRooms.join(', '),
                      c.maxBudget ? `${formatCurrency(c.maxBudget, c.currency)}` : '',
                      matchCount > 0 ? `${matchCount} ✓` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  {c.phone && (
                    <>
                      <a
                        href={`tel:${c.phone.replace(/\s+/g, '')}`}
                        className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#122B40] dark:text-white flex items-center justify-center"
                        aria-label="Ara"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                      <a
                        href={`https://wa.me/${formatWhatsAppPhone(c.phone)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-10 h-10 rounded-xl bg-[#167D70]/15 text-[#167D70] dark:text-teal-300 flex items-center justify-center"
                        aria-label="WhatsApp"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </a>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
