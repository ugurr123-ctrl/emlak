import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Edit3,
  FileDown,
  FolderArchive,
  Heart,
  Lock,
  MessageCircle,
  Phone,
  Share2,
  Trash2,
  Users,
  X,
  FileText,
  Sparkles,
  Video,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  CATEGORY_LABELS,
  DEED_LABELS,
  HEATING_LABELS,
  KITCHEN_LABELS,
  STATUS_LABELS,
  TRANSACTION_LABELS,
  USAGE_LABELS,
  formatCurrency,
  formatInputThousands,
  formatWhatsAppPhone,
  generateId,
  parseNumericInput,
} from '../../constants/catalog';
import { PropertyDocument, PropertyStatus } from '../../types/crm';
import { MediaImage, MediaVideo } from '../common/MediaImage';
import { getMediaAsset } from '../../db/indexedDb';
import { findMatchesForProperty } from '../../services/matchingEngine';
import {
  LISTING_STYLE_LABELS,
  ListingStyle,
  generateOfflineListing,
} from '../../services/listingGenerator';
import {
  DEFAULT_SHARE_OPTIONS,
  buildShareTitle,
  buildShareDescription,
  SharePrivacyOptions,
  exportPropertyPhotosZip,
  exportPropertyPresentationPdf,
} from '../../services/exportService';

export const PropertyDetail: React.FC<{ propertyId: string }> = ({ propertyId }) => {
  const {
    agency,
    properties,
    customers,
    setSelectedPropertyId,
    setSelectedCustomerId,
    setActiveTab,
    openPropertyWizard,
    saveProperty,
    saveCustomer,
    softDeleteProperty,
    toggleFavoriteProperty,
    showToast,
  } = useCRM();

  const property = properties.find((p) => p.id === propertyId);

  const [subTab, setSubTab] = useState<'overview' | 'photos' | 'matches' | 'listing' | 'share'>(
    'overview'
  );
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [listingStyle, setListingStyle] = useState<ListingStyle>('profesyonel');
  const [listingFormat, setListingFormat] = useState<
    'description' | 'coloredHtml' | 'whatsappText' | 'instagramCaption' | 'shortSocial'
  >('description');
  const [editedCopy, setEditedCopy] = useState<string>('');
  const [shareOpts, setShareOpts] = useState<SharePrivacyOptions>(DEFAULT_SHARE_OPTIONS);
  const [closeDealModal, setCloseDealModal] = useState<null | 'satildi' | 'kiralandi'>(null);
  const [actualSalePrice, setActualSalePrice] = useState<number | undefined>();
  const [realizedCommission, setRealizedCommission] = useState<number | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const matches = useMemo(
    () => (property ? findMatchesForProperty(property, customers) : []),
    [property, customers]
  );

  const generated = useMemo(
    () => (property ? generateOfflineListing(property, agency, listingStyle) : null),
    [property, agency, listingStyle]
  );

  useEffect(() => {
    setEditedCopy('');
    setSubTab('overview');
  }, [propertyId]);

  if (!property || !generated) return null;

  const activeCopy = editedCopy || generated[listingFormat];

  const handleDownloadDocument = async (doc: PropertyDocument) => {
    const asset = await getMediaAsset(doc.mediaId);
    if (!asset) {
      showToast('Belge dosyası yerel kasada bulunamadı.', 'warning');
      return;
    }
    const url = URL.createObjectURL(asset.originalBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.name || asset.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(`"${doc.name}" indirildi.`, 'success');
  };

  const allPhotos = property.photoRooms.flatMap((r) =>
    r.mediaIds.map((mId) => ({ mediaId: mId, roomName: r.name }))
  );

  const confirmedFeatures = [
    ...Object.entries(property.features)
      .filter(([, v]) => v === 'yes')
      .map(([k]) => k),
    ...property.customFeatures,
  ];

  const handleStatusChange = async (nextStatus: PropertyStatus) => {
    if (nextStatus === 'satildi' || nextStatus === 'kiralandi') {
      setActualSalePrice(property.pricing.actualSalePrice);
      setRealizedCommission(property.pricing.realizedCommission);
      setCloseDealModal(nextStatus);
      return;
    }
    await saveProperty({ ...property, status: nextStatus });
    showToast(`Durum "${STATUS_LABELS[nextStatus]}" olarak güncellendi.`, 'success');
  };

  const handleConfirmCloseDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeDealModal) return;
    await saveProperty({
      ...property,
      status: closeDealModal,
      soldOrRentedAt: new Date().toISOString(),
      pricing: {
        ...property.pricing,
        actualSalePrice,
        realizedCommission,
      },
    });
    setCloseDealModal(null);
    showToast(
      `Portföy "${STATUS_LABELS[closeDealModal]}" olarak arşive kaydedildi (silinmedi).`,
      'success'
    );
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} panoya kopyalandı.`, 'success');
    } catch {
      showToast('Panoya kopyalanamadı. Metni seçip kopyalayabilirsiniz.', 'warning');
    }
  };

  const handleExportZip = async () => {
    const count = await exportPropertyPhotosZip(property, shareOpts.photoQuality);
    if (count === 0) {
      showToast('Dışa aktarılacak fotoğraf bulunmuyor.', 'warning');
    } else {
      showToast(`${count} fotoğraf odalara göre klasörlenmiş ZIP olarak indirildi.`, 'success');
    }
  };

  const handleExportPdf = async () => {
    await exportPropertyPresentationPdf(property, agency, {
      ...shareOpts,

    });
    showToast('Firma logolu PDF portföy sunumu indirildi.', 'success');
  };

  const markSentToCustomer = async (customerId: string) => {
    const c = customers.find((x) => x.id === customerId);
    if (!c) return;
    const prev = c.propertyInteractions?.[property.id];
    await saveCustomer({
      ...c,
      status: c.status === 'yeni' ? 'portfoy_gonderildi' : c.status,
      lastContactDate: new Date().toISOString(),
      propertyInteractions: {
        ...c.propertyInteractions,
        [property.id]: {
          propertyId: property.id,
          sentAt: new Date().toISOString(),
          reaction: prev?.reaction || 'pending',
        },
      },
      communications: [
        {
          id: generateId('log'),
          date: new Date().toISOString(),
          channel: 'whatsapp',
          summary: `${property.portfolioNo} (${property.title}) portföyü gönderildi.`,
          propertyId: property.id,
        },
        ...c.communications,
      ],
    });
    showToast(`${c.fullName} için gönderildi olarak işaretlendi.`, 'success');
  };

  const buildSharePreviewText = () => {
    const lines: string[] = [];
    lines.push(buildShareTitle(property, shareOpts));
    if (shareOpts.includePrice && property.pricing.listingPrice) {
      lines.push(`Fiyat: ${formatCurrency(property.pricing.listingPrice, property.pricing.currency)}`);
    }
    if (shareOpts.locationMode === 'exact' && property.location.fullAddress) {
      lines.push(`Adres: ${property.location.fullAddress}`);
    } else if (shareOpts.locationMode === 'approximate') {
      lines.push(
        `Bölge: ${[property.location.city, property.location.district, property.location.neighborhood]
          .filter(Boolean)
          .join(' / ')}`
      );
    }
    if (shareOpts.includeFeatures && confirmedFeatures.length > 0) {
      lines.push(`Özellikler: ${confirmedFeatures.slice(0, 10).join(', ')}`);
    }
    if (shareOpts.includeDescription) {
      lines.push('');
      lines.push(buildShareDescription(property, shareOpts));
    }
    if (shareOpts.includeAgencyBranding) {
      lines.push('');
      lines.push(`${agency.agencyName} · ${agency.advisorName} ${agency.phone}`);
    }
    return lines.join('\n');
  };

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          onClick={() => setSelectedPropertyId(null)}
          className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-sm font-semibold flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Portföylere Dön</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={() => toggleFavoriteProperty(property.id)}
            className="min-w-[42px] min-h-[42px] rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 flex items-center justify-center"
            aria-label="Favori"
          >
            <Heart
              className="w-4 h-4"
              fill={property.isFavorite ? '#F43F5E' : 'none'}
              color={property.isFavorite ? '#F43F5E' : 'currentColor'}
            />
          </button>
          <button
            onClick={() => openPropertyWizard({ mode: 'detailed', editPropertyId: property.id })}
            className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center gap-1.5"
          >
            <Edit3 className="w-4 h-4" />
            <span>Düzenle</span>
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            className="min-w-[42px] min-h-[42px] rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-[#DC2626] flex items-center justify-center"
            aria-label="Sil"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Hero Photo & Core Header */}
      <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 relative aspect-[16/10] lg:aspect-auto lg:min-h-[260px] bg-slate-100 dark:bg-slate-900">
            <MediaImage
              mediaId={property.coverMediaId || allPhotos[0]?.mediaId}
              alt={property.title}
              fallbackLabel={CATEGORY_LABELS[property.category]}
              className="w-full h-full object-cover"
            />
            {allPhotos.length > 0 && (
              <button
                onClick={() => setSubTab('photos')}
                className="absolute bottom-3 right-3 px-3 py-1.5 rounded-xl bg-black/65 text-white text-xs font-semibold"
              >
                {allPhotos.length} Fotoğrafı Gör
              </button>
            )}
          </div>

          <div className="lg:col-span-7 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-mono-num text-[#718096] dark:text-slate-400">
                  {property.portfolioNo} · {TRANSACTION_LABELS[property.transactionType]} ·{' '}
                  {CATEGORY_LABELS[property.category]}
                </p>
                <select
                  value={property.status}
                  onChange={(e) => handleStatusChange(e.target.value as PropertyStatus)}
                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-[#122B40] dark:text-teal-300"
                >
                  {(Object.keys(STATUS_LABELS) as PropertyStatus[]).map((st) => (
                    <option key={st} value={st}>
                      Durum: {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              <h1 className="text-xl font-bold text-[#182230] dark:text-white mt-2">
                {property.title}
              </h1>
              <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
                {[property.location.city, property.location.district, property.location.neighborhood]
                  .filter(Boolean)
                  .join(' / ')}
              </p>

              <div className="mt-4 flex flex-wrap items-baseline gap-4">
                <span className="text-2xl font-bold font-mono-num text-[#122B40] dark:text-teal-300">
                  {formatCurrency(property.pricing.listingPrice, property.pricing.currency)}
                </span>
                {property.pricing.listingPrice && (property.netSqm || property.grossSqm) && (
                  <span className="text-xs font-mono-num text-[#718096]">
                    {formatCurrency(
                      Math.round(
                        property.pricing.listingPrice / (property.netSqm || property.grossSqm || 1)
                      ),
                      property.pricing.currency
                    )}{' '}
                    / m²
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setSubTab('listing')}
                className="min-h-[42px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>İlan Oluştur</span>
              </button>
              <button
                onClick={() => setSubTab('share')}
                className="min-h-[42px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                <span>Paylaş / PDF</span>
              </button>
              <button
                onClick={handleExportZip}
                className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5"
              >
                <FolderArchive className="w-4 h-4" />
                <span>Foto ZIP</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['overview', 'Genel Bilgiler'],
            ['photos', `Fotoğraflar (${allPhotos.length})`],
            ['matches', `Eşleşen Müşteriler (${matches.length})`],
            ['listing', 'İlan Oluşturucu'],
            ['share', 'Profesyonel Paylaşım'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === id
                ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                : 'bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-[#718096] dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Technical Specs */}
          <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold text-[#182230] dark:text-white">
              Teknik Özellikler
            </h2>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
              {[
                ['Oda Sayısı', property.roomCount],
                ['Brüt / Net m²', property.grossSqm || property.netSqm ? `${property.grossSqm ?? '—'} / ${property.netSqm ?? '—'} m²` : undefined],
                ['Bulunduğu Kat', property.floorNumber ? `${property.floorNumber}${property.totalFloors ? ` / ${property.totalFloors}` : ''}` : undefined],
                ['Bina Yaşı', property.buildingAge !== undefined ? `${property.buildingAge}` : undefined],
                ['Banyo / Balkon', property.bathroomCount || property.balconyCount ? `${property.bathroomCount ?? 0} / ${property.balconyCount ?? 0}` : undefined],
                ['Isıtma', property.heatingType && property.heatingType !== 'bilinmiyor' ? HEATING_LABELS[property.heatingType] : undefined],
                ['Mutfak', property.kitchenType && property.kitchenType !== 'bilinmiyor' ? KITCHEN_LABELS[property.kitchenType] : undefined],
                ['Kullanım', property.usageStatus && property.usageStatus !== 'bilinmiyor' ? USAGE_LABELS[property.usageStatus] : undefined],
                ['Aidat', property.dues ? formatCurrency(property.dues, property.pricing.currency) : undefined],
                ['Tapu', property.deed.deedStatus !== 'bilinmiyor' ? DEED_LABELS[property.deed.deedStatus] : undefined],
                ['Krediye Uygun', property.deed.creditEligible === 'evet' ? 'Evet' : property.deed.creditEligible === 'hayir' ? 'Hayır' : undefined],
                ['Ada / Parsel', property.deed.ada || property.deed.parsel ? `${property.deed.ada || '—'} / ${property.deed.parsel || '—'}` : undefined],
              ]
                .filter(([, val]) => Boolean(val))
                .map(([k, v]) => (
                  <div key={String(k)}>
                    <dt className="text-xs text-[#718096] dark:text-slate-400">{k}</dt>
                    <dd className="font-semibold text-[#182230] dark:text-white font-mono-num mt-0.5">
                      {v}
                    </dd>
                  </div>
                ))}
            </dl>

            {confirmedFeatures.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-[#718096] mb-1.5">Onaylı Özellikler</p>
                <p className="text-sm text-[#182230] dark:text-slate-200 leading-relaxed">
                  {confirmedFeatures.join(' · ')}
                </p>
              </div>
            )}
          </div>

          {/* Private Owner, Pricing History & Sensitive Info */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-amber-200/80 dark:border-amber-900/50 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#182230] dark:text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#F59E0B]" />
                  <span>Gizli Danışman Bilgileri</span>
                </h2>
                <span className="text-[11px] font-semibold text-[#F59E0B]">Paylaşılmaz</span>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-[#718096]">Mülk Sahibi</dt>
                  <dd className="font-semibold">{property.ownerName || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#718096]">Telefon</dt>
                  <dd className="font-semibold font-mono-num">
                    {property.ownerPhone ? (
                      <a
                        href={`tel:${property.ownerPhone.replace(/\s+/g, '')}`}
                        className="text-[#167D70] hover:underline"
                      >
                        {property.ownerPhone}
                      </a>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#718096]">Min. Satış Fiyatı</dt>
                  <dd className="font-semibold font-mono-num">
                    {property.pricing.minimumSalePrice
                      ? formatCurrency(property.pricing.minimumSalePrice, property.pricing.currency)
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#718096]">Komisyon</dt>
                  <dd className="font-semibold">{property.pricing.commissionRate || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#718096]">Anahtar Yeri</dt>
                  <dd className="font-semibold">{property.keyLocation || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#718096]">Yetki Bitiş</dt>
                  <dd className="font-semibold font-mono-num">
                    {property.mandateEndDate
                      ? new Date(property.mandateEndDate).toLocaleDateString('tr-TR')
                      : '—'}
                  </dd>
                </div>
              </dl>
              {property.location.fullAddress && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs text-[#718096]">Açık Adres</p>
                  <p className="text-xs font-medium mt-0.5">{property.location.fullAddress}</p>
                </div>
              )}
              {property.deed.documents.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs text-[#718096] mb-1.5">Tapu & Sözleşme Belgeleri</p>
                  <div className="space-y-1.5">
                    {property.deed.documents.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => handleDownloadDocument(d)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center justify-between gap-2 text-[#167D70] transition-colors"
                      >
                        <span className="flex items-center gap-1.5 min-w-0 truncate">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{d.name}</span>
                        </span>
                        <Download className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Price History */}
            <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
              <h2 className="text-base font-bold text-[#182230] dark:text-white mb-3">
                Fiyat Geçmişi
              </h2>
              {property.pricing.priceHistory.length === 0 ? (
                <p className="text-xs text-[#718096]">Kayıtlı fiyat hareketi yok.</p>
              ) : (
                <div className="space-y-2.5">
                  {[...property.pricing.priceHistory].reverse().map((h) => (
                    <div key={h.id} className="flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold font-mono-num text-[#182230] dark:text-white">
                          {formatCurrency(h.price, h.currency)}
                        </p>
                        {h.note && <p className="text-[#718096]">{h.note}</p>}
                      </div>
                      <span className="font-mono-num text-[#718096]">
                        {new Date(h.date).toLocaleString('tr-TR', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ROOM PHOTO & VIDEO GALLERY */}
      {subTab === 'photos' && (
        <div className="space-y-4">
          {allPhotos.length === 0 && property.videoMediaIds.length === 0 ? (
            <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center">
              <p className="text-sm font-semibold">Bu portföy için henüz fotoğraf veya video yüklenmemiş.</p>
              <button
                onClick={() => openPropertyWizard({ mode: 'detailed', editPropertyId: property.id })}
                className="mt-3 min-h-[42px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold"
              >
                Fotoğraf / Video Ekle
              </button>
            </div>
          ) : (
            <>
              {property.photoRooms
                .filter((r) => r.mediaIds.length > 0)
                .map((room) => (
                  <div
                    key={room.id}
                    className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4"
                  >
                    <h3 className="text-sm font-bold text-[#182230] dark:text-white mb-3">
                      {room.name} ({room.mediaIds.length})
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {room.mediaIds.map((mId) => (
                        <button
                          key={mId}
                          onClick={() => setLightboxId(mId)}
                          className="aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900"
                        >
                          <MediaImage mediaId={mId} alt={room.name} />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

              {property.videoMediaIds.length > 0 && (
                <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-[#182230] dark:text-white flex items-center gap-2">
                    <Video className="w-4 h-4 text-[#167D70]" />
                    <span>Portföy Videoları ({property.videoMediaIds.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {property.videoMediaIds.map((vId) => (
                      <MediaVideo key={vId} mediaId={vId} />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: AUTOMATIC CUSTOMER MATCHES */}
      {subTab === 'matches' && (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#182230] dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#167D70]" />
              <span>Uygun Müşteriler</span>
            </h2>
            <span className="text-xs text-[#718096]">
              Zorunlu kriterleri karşılamayanlar tam eşleşme sayılmaz
            </span>
          </div>

          {matches.length === 0 ? (
            <p className="text-sm text-[#718096] py-4">
              Bu portföyün kriterlerine uyan aktif müşteri bulunamadı.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {matches.map((m) => (
                <div key={m.customer.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        onClick={() => {
                          setSelectedCustomerId(m.customer.id);
                          setActiveTab('customers');
                        }}
                        className="text-sm font-bold text-[#182230] dark:text-white hover:underline"
                      >
                        {m.customer.fullName}
                      </button>
                      <span
                        className={`text-xs font-mono-num font-bold ${
                          m.isExactMandatoryMatch ? 'text-[#16A34A]' : 'text-[#F59E0B]'
                        }`}
                      >
                        %{m.score} uyumlu {!m.isExactMandatoryMatch && '(Kısmi)'}
                      </span>
                      {m.alreadySent && (
                        <span className="text-xs text-[#167D70] font-semibold">· Daha önce gönderildi</span>
                      )}
                    </div>
                    <p className="text-xs text-[#16A34A] dark:text-emerald-400">
                      {m.matchedReasons.join(' · ')}
                    </p>
                    {m.missingReasons.length > 0 && (
                      <p className="text-xs text-[#718096] dark:text-slate-400">
                        Eksik: {m.missingReasons.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`tel:${m.customer.phone.replace(/\s+/g, '')}`}
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Ara</span>
                    </a>
                    <a
                      href={`https://wa.me/${formatWhatsAppPhone(m.customer.phone)}?text=${encodeURIComponent(
                        generated.whatsappText
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markSentToCustomer(m.customer.id)}
                      className="min-h-[38px] px-3 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp Gönder</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: OFFLINE LISTING GENERATOR */}
      {subTab === 'listing' && (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                Otomatik İlan Oluşturucu (Çevrimdışı)
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400">
                Yalnızca girilen gerçek verilerden üretilir; girilmeyen özellikler eklenmez.
              </p>
            </div>
          </div>

          {/* 5 Writing Styles */}
          <div className="flex flex-wrap gap-2">
            {(Object.keys(LISTING_STYLE_LABELS) as ListingStyle[]).map((st) => (
              <button
                key={st}
                onClick={() => {
                  setListingStyle(st);
                  setEditedCopy('');
                }}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border ${
                  listingStyle === st
                    ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {LISTING_STYLE_LABELS[st]}
              </button>
            ))}
          </div>

          {/* Generated Title */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#718096]">Oluşturulan İlan Başlığı</p>
              <p className="text-sm font-bold text-[#182230] dark:text-white mt-0.5">
                {generated.title}
              </p>
            </div>
            <button
              onClick={() => handleCopy(generated.title, 'İlan başlığı')}
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Kopyala</span>
            </button>
          </div>

          {/* Format Selector */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['description', 'Profesyonel Açıklama'],
                ['coloredHtml', 'Renkli HTML'],
                ['whatsappText', 'WhatsApp Metni'],
                ['instagramCaption', 'Instagram Açıklaması'],
                ['shortSocial', 'Kısa Sosyal Medya'],
              ] as const
            ).map(([fmt, lbl]) => (
              <button
                key={fmt}
                onClick={() => {
                  setListingFormat(fmt);
                  setEditedCopy('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  listingFormat === fmt
                    ? 'bg-[#167D70] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-[#718096] dark:text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <textarea
            rows={12}
            value={activeCopy}
            onChange={(e) => setEditedCopy(e.target.value)}
            className="w-full p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-sans leading-relaxed"
          />

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleCopy(activeCopy, 'İlan metni')}
              className="min-h-[44px] px-5 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center gap-2"
            >
              <Copy className="w-4 h-4" />
              <span>Metni Kopyala</span>
            </button>
            <button
              onClick={async () => {
                await saveProperty({ ...property, savedListingDescription: activeCopy });
                showToast('Açıklama portföye kaydedildi.', 'success');
              }}
              className="min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2"
            >
              <Check className="w-4 h-4 text-[#167D70]" />
              <span>Portföye Kaydet</span>
            </button>
            <button
              onClick={handleExportPdf}
              className="min-h-[44px] px-5 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-2"
            >
              <FileDown className="w-4 h-4" />
              <span>PDF Portföy Sunumu İndir</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 5: PROFESSIONAL PRIVACY-CONTROLLED SHARING */}
      {subTab === 'share' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="text-base font-bold text-[#182230] dark:text-white">
              Paylaşım Gizlilik Ayarları
            </h2>
            <p className="text-xs text-[#718096] dark:text-slate-400">
              Mülk sahibi bilgileri, minimum satış fiyatı, komisyon, tapu belgeleri, anahtar yeri ve özel notlar paylaşılmaz. Metin, aşağıdaki seçimlerden otomatik oluşturulur; WhatsApp yalnızca metni, PDF seçilen fotoğrafları da içerir.
            </p>

            <div className="space-y-2.5 text-sm">
              {(
                [
                  ['includePhotos', 'Fotoğrafları dahil et'],
                  ['includePrice', 'İlan fiyatını göster'],
                  ['includeDescription', 'İlan açıklamasını ekle'],
                  ['includeFeatures', 'Onaylı özellikleri listele'],
                  ['includeAgencyBranding', 'Firma logosu ve danışman bilgilerini ekle'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-3 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={shareOpts[key]}
                    onChange={(e) => setShareOpts((o) => ({ ...o, [key]: e.target.checked }))}
                    className="w-4 h-4 accent-[#167D70]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-[#718096] mb-1">
                  Konum Paylaşımı
                </label>
                <select
                  value={shareOpts.locationMode}
                  onChange={(e) =>
                    setShareOpts((o) => ({
                      ...o,
                      locationMode: e.target.value as SharePrivacyOptions['locationMode'],
                    }))
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                >
                  <option value="approximate">Yaklaşık Konum (Mahalle/İlçe)</option>
                  <option value="exact">Tam Açık Adres</option>
                  <option value="none">Konum Paylaşma</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#718096] mb-1">
                  Fotoğraf Kalitesi
                </label>
                <select
                  value={shareOpts.photoQuality}
                  onChange={(e) =>
                    setShareOpts((o) => ({
                      ...o,
                      photoQuality: e.target.value as SharePrivacyOptions['photoQuality'],
                    }))
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                >
                  <option value="optimized">Optimize (Hızlı Paylaşım)</option>
                  <option value="original">Orijinal Yüksek Kalite</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                onClick={handleExportPdf}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Logolu PDF İndir</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(buildSharePreviewText())}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp ile Paylaş</span>
              </a>
            </div>
          </div>

          {/* Live Share Preview */}
          <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#182230] dark:text-white">
                Paylaşım Önizlemesi
              </h3>
              <button
                onClick={() => handleCopy(buildSharePreviewText(), 'Paylaşım metni')}
                className="text-xs font-semibold text-[#167D70] flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Kopyala</span>
              </button>
            </div>
            <pre className="whitespace-pre-wrap text-xs text-[#182230] dark:text-slate-200 bg-slate-50 dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 font-sans leading-relaxed max-h-[360px] overflow-y-auto">
              {buildSharePreviewText()}
            </pre>
          </div>
        </div>
      )}

      {/* Close Deal Modal (Satıldı / Kiralandı archive capture) */}
      {closeDealModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setCloseDealModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmCloseDeal}
            className="w-full max-w-md bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-[#182230] dark:text-white">
              {closeDealModal === 'satildi' ? 'Satış Arşiv Bilgisi' : 'Kiralama Arşiv Bilgisi'}
            </h3>
            <p className="text-xs text-[#718096]">
              Kayıt silinmez. Gerçek fiyatı biliyorsanız girin; bilinmiyorsa boş bırakın.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                Gerçekleşen {closeDealModal === 'satildi' ? 'Satış' : 'Kira'} Fiyatı (
                {property.pricing.currency})
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={formatInputThousands(actualSalePrice)}
                onChange={(e) => setActualSalePrice(parseNumericInput(e.target.value))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                Gerçekleşen Komisyon ({property.pricing.currency})
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={formatInputThousands(realizedCommission)}
                onChange={(e) => setRealizedCommission(parseNumericInput(e.target.value))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCloseDealModal(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] rounded-xl bg-[#167D70] text-white text-xs font-semibold"
              >
                Arşive Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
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
              Portföy Çöp Kutusuna Taşınsın mı?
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
                  await softDeleteProperty(property.id);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#DC2626] text-white text-xs font-semibold"
              >
                Çöp Kutusuna Taşı
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxId && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxId(null)}
        >
          <button
            onClick={() => setLightboxId(null)}
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-6 h-6" />
          </button>
          <MediaImage
            mediaId={lightboxId}
            preferOriginal
            alt="Tam Ekran Fotoğraf"
            className="max-w-full max-h-[85vh] object-contain rounded-xl"
          />
        </div>
      )}
    </div>
  );
};
