import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Heart,
  LayoutGrid,
  List,
  Map as MapIcon,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import {
  ALL_STANDARD_FEATURES,
  CATEGORY_LABELS,
  EMPTY_FILTER_STATE,
  ROOM_OPTIONS,
  TRANSACTION_LABELS,
  formatCurrency,
  formatInputThousands,
  generateId,
  parseNumericInput,
} from '../../constants/catalog';
import { filterProperties } from '../../services/smartSearch';
import {creatorLabel,creatorOptions} from '../../services/propertyAttribution';
import {
  PropertyCategory,
  PropertyFilterState,
  PropertyStatus,
  TransactionType,
} from '../../types/crm';
import { MediaImage } from '../common/MediaImage';
import { SmartMapView } from '../map/SmartMapView';

export const PortfolioView: React.FC = () => {
  const {
    agency,
    properties,
    savedFilters,
    saveFilter,
    deleteSavedFilter,
    toggleFavoriteProperty,
    setSelectedPropertyId,
    openPropertyWizard,
    portfolioFilterPreset,
    setPortfolioFilterPreset,
  } = useCRM();

  const { t, categoryLabel, transactionLabel, statusLabel } = useI18n();

  const [viewMode, setViewMode] = useState<'cards' | 'list' | 'map'>('cards');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<PropertyFilterState>(EMPTY_FILTER_STATE);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [saveFilterName, setSaveFilterName] = useState('');

  useEffect(() => {
    if (!portfolioFilterPreset) return;
    setQuery('');
    setFilters({ ...EMPTY_FILTER_STATE, ...portfolioFilterPreset });
    setPortfolioFilterPreset(null);
  }, [portfolioFilterPreset, setPortfolioFilterPreset]);

  const { items: filtered, parsed } = useMemo(
    () => filterProperties(properties, query, filters),
    [properties, query, filters]
  );

  const creators=useMemo(()=>creatorOptions(properties),[properties]);
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if(filters.createdByAccountId)count++;
    if (filters.transactionType !== 'all') count++;
    if (filters.category !== 'all') count++;
    if (filters.status !== 'all') count++;
    if (filters.city) count++;
    if (filters.district) count++;
    if (filters.neighborhood) count++;
    if (filters.roomCount) count++;
    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) count++;
    if (filters.minSqm !== undefined || filters.maxSqm !== undefined) count++;
    if (filters.maxBuildingAge !== undefined) count++;
    if (filters.ownerName) count++;
    if (filters.onlyFavorites) count++;
    count += filters.requiredFeatures.length;
    return count;
  }, [filters]);

  const handleSaveCurrentFilter = async () => {
    if (!saveFilterName.trim()) return;
    await saveFilter({
      id: generateId('flt'),
      agencyId: agency.id,
      name: saveFilterName.trim(),
      query,
      filters,
      createdAt: new Date().toISOString(),
    });
    setSaveFilterName('');
  };

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230] dark:text-white tracking-tight">
            {t('portfolio.title')}
          </h1>
          <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5 font-mono-num">
            {t('portfolio.showing', { shown: filtered.length, total: properties.length })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* 3 View Modes */}
          <div className="flex items-center p-1 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setViewMode('cards')}
              aria-label={t('portfolio.cards')}
              className={`min-w-[38px] min-h-[36px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'cards'
                  ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                  : 'text-[#718096]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="hidden sm:inline">{t('portfolio.cards')}</span>
            </button>
            <button
              onClick={() => setViewMode('list')}
              aria-label={t('portfolio.list')}
              className={`min-w-[38px] min-h-[36px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'list'
                  ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                  : 'text-[#718096]'
              }`}
            >
              <List className="w-4 h-4" />
              <span className="hidden sm:inline">{t('portfolio.list')}</span>
            </button>
            <button
              onClick={() => setViewMode('map')}
              aria-label={t('portfolio.map')}
              className={`min-w-[38px] min-h-[36px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'map'
                  ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                  : 'text-[#718096]'
              }`}
            >
              <MapIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('portfolio.map')}</span>
            </button>
          </div>

          <button
            onClick={() => openPropertyWizard({ mode: 'detailed' })}
            className="min-h-[42px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('portfolio.new')}</span>
          </button>
        </div>
      </div>

      {/* Smart Natural-Language Search Bar + Filter Trigger */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#718096] absolute start-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('portfolio.searchPlaceholder')}
            className="w-full min-h-[46px] ps-10 pe-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131E2C] text-sm text-[#182230] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#167D70]"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          onClick={() => setFilterDrawerOpen(true)}
          className={`min-h-[46px] px-4 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
            activeFilterCount > 0
              ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70]'
              : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-800 text-[#182230] dark:text-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{t('common.filter')}</span>
          {activeFilterCount > 0 && <span className="font-mono-num">({activeFilterCount})</span>}
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131E2C] px-3 py-2.5 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold text-[#122B40] dark:text-slate-100"><UserRound size={17} className="text-[#167D70]"/> Portföyü ekleyen</span>
        <select aria-label="Portföyü ekleyen çalışan" value={filters.createdByAccountId||''} onChange={e=>setFilters(f=>({...f,createdByAccountId:e.target.value||undefined}))} className="flex-1 min-w-0 w-full sm:w-auto min-h-10 rounded-lg border border-slate-200 dark:border-slate-700 px-2 bg-slate-50 dark:bg-slate-900 text-sm font-medium">
          <option value="">Tüm çalışanlar ({properties.length})</option>
          {creators.map(c=><option key={c.id} value={c.id}>{c.label} ({c.count})</option>)}
        </select>
        {filters.createdByAccountId&&<button type="button" aria-label="Çalışan filtresini temizle" onClick={()=>setFilters(f=>({...f,createdByAccountId:undefined}))} className="rounded-lg p-2 text-slate-400"><X size={16}/></button>}
      </div>
      {/* Parsed Smart Search Interpretation Line */}
      {query.trim() &&
        (parsed.roomCount ||
          parsed.maxPrice ||
          parsed.matchedFeatures.length > 0 ||
          parsed.locationTokens.length > 0) && (
          <p className="text-xs text-[#167D70] dark:text-teal-400">
            Anlaşılan kriterler:{' '}
            {[
              parsed.locationTokens.length > 0 ? `Bölge: ${parsed.locationTokens.join(' ')}` : '',
              parsed.roomCount ? `Oda: ${parsed.roomCount}` : '',
              parsed.maxPrice ? `Maks: ${formatCurrency(parsed.maxPrice, 'TRY')}` : '',
              parsed.matchedFeatures.length > 0
                ? `Özellik: ${parsed.matchedFeatures.join(', ')}`
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

      {/* Quick Filter Tabs & Saved Filters */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['all', t('common.all')],
            ['aktif', statusLabel('aktif')],
            ['taslak', statusLabel('taslak')],
            ['rezerve', statusLabel('rezerve')],
            ['satildi', statusLabel('satildi')],
            ['kiralandi', statusLabel('kiralandi')],
          ] as [PropertyStatus | 'all', string][]
        ).map(([st, lbl]) => (
          <button
            key={st}
            onClick={() => setFilters((f) => ({ ...f, status: st }))}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
              filters.status === st
                ? 'bg-[#122B40] text-white border-[#122B40] dark:bg-[#167D70] dark:border-[#167D70]'
                : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-800 text-[#718096] dark:text-slate-300'
            }`}
          >
            {lbl}
          </button>
        ))}

        <button
          onClick={() => setFilters((f) => ({ ...f, onlyFavorites: !f.onlyFavorites }))}
          className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border flex items-center gap-1.5 ${
            filters.onlyFavorites
              ? 'bg-rose-600 text-white border-rose-600'
              : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-800 text-[#718096]'
          }`}
        >
          <Heart className="w-3.5 h-3.5" />
          <span>{t('portfolio.favorites')}</span>
        </button>

        {savedFilters.map((sf) => (
          <div
            key={sf.id}
            className="inline-flex items-center rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/30 shrink-0"
          >
            <button
              onClick={() => {
                setQuery(sf.query);
                setFilters(sf.filters);
              }}
              className="min-h-[36px] pl-3 pr-2 text-xs font-semibold text-[#167D70] dark:text-teal-300 flex items-center gap-1 whitespace-nowrap"
            >
              <Bookmark className="w-3 h-3" />
              <span>{sf.name}</span>
            </button>
            <button
              onClick={() => deleteSavedFilter(sf.id)}
              aria-label="Kayıtlı filtreyi sil"
              className="pr-2.5 text-teal-600/60 hover:text-[#DC2626]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Main Content by View Mode */}
      {viewMode === 'map' ? (
        <SmartMapView
          properties={filtered}
          onSelectProperty={(id) => setSelectedPropertyId(id)}
        />
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <p className="text-base font-bold text-[#182230] dark:text-white">
            {t('portfolio.noMatchTitle')}
          </p>
          <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
            {t('portfolio.noMatchSub')}
          </p>
          {(query || activeFilterCount > 0) && (
            <button
              onClick={() => {
                setQuery('');
                setFilters(EMPTY_FILTER_STATE);
              }}
              className="mt-4 min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              {t('portfolio.resetFilters')}
            </button>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        /* Photo Card Grid */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="group bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden hover:border-[#167D70]/60 transition-colors flex flex-col"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
                <button
                  onClick={() => setSelectedPropertyId(p.id)}
                  className="w-full h-full block text-start"
                >
                  <MediaImage
                    mediaId={p.coverMediaId}
                    alt={p.title}
                    fallbackLabel={`${p.location.district || categoryLabel(p.category)}`}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                  <div className="absolute bottom-2.5 left-3.5 right-3.5 flex items-end justify-between text-white">
                    <span className="text-base font-bold font-mono-num">
                      {formatCurrency(p.pricing.listingPrice, p.pricing.currency)}
                    </span>
                    <span className="text-xs font-medium opacity-90">
                      {transactionLabel(p.transactionType)}
                    </span>
                  </div>
                </button>
                <button
                  onClick={() => toggleFavoriteProperty(p.id)}
                  aria-label={t('portfolio.favorites')}
                  className="absolute top-2.5 end-2.5 w-9 h-9 rounded-full bg-black/45 backdrop-blur-xs text-white flex items-center justify-center hover:bg-black/65"
                >
                  <Heart
                    className="w-4 h-4"
                    fill={p.isFavorite ? '#F43F5E' : 'none'}
                    color={p.isFavorite ? '#F43F5E' : '#FFFFFF'}
                  />
                </button>
              </div>

              <button
                onClick={() => setSelectedPropertyId(p.id)}
                className="p-4 text-start flex-1 flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
                    {p.portfolioNo} · {statusLabel(p.status)} · {categoryLabel(p.category)}
                  </p>
                  <h3 className="text-sm font-bold text-[#182230] dark:text-white mt-1 line-clamp-1">
                    {p.title}
                  </h3>
                  <p title={creatorLabel(p)} className="mt-2 flex items-center gap-1.5 text-xs text-[#167D70] dark:text-teal-300 min-w-0"><UserRound size={13} className="shrink-0"/><span className="truncate">Ekleyen: {creatorLabel(p)}</span></p>
                  <p className="text-xs text-[#718096] dark:text-slate-400 mt-1.5 truncate">
                    {[
                      p.location.neighborhood || p.location.district,
                      p.roomCount,
                      p.netSqm ? `${p.netSqm} m²` : p.grossSqm ? `${p.grossSqm} m²` : '',
                      p.floorNumber ? `F${p.floorNumber}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </button>
            </div>
          ))}
        </div>
      ) : (
        /* Compact List View */
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="p-3.5 flex items-center gap-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
            >
              <button
                onClick={() => setSelectedPropertyId(p.id)}
                className="w-16 h-14 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-900"
              >
                <MediaImage mediaId={p.coverMediaId} alt={p.title} />
              </button>
              <button
                onClick={() => setSelectedPropertyId(p.id)}
                className="flex-1 min-w-0 text-start"
              >
                <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
                  {p.portfolioNo} · {statusLabel(p.status)} · {transactionLabel(p.transactionType)}
                </p>
                <p className="text-sm font-bold text-[#182230] dark:text-white truncate">
                  {p.title}
                </p>
                <p title={creatorLabel(p)} className="mt-1 flex items-center gap-1 text-xs text-[#167D70] dark:text-teal-300"><UserRound size={12} className="shrink-0"/><span className="truncate">Ekleyen: {creatorLabel(p)}</span></p>
                <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
                  {[
                    p.location.district,
                    p.location.neighborhood,
                    p.roomCount,
                    p.grossSqm ? `${p.grossSqm} m²` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </button>
              <div className="text-right shrink-0 flex items-center gap-2">
                <span className="text-sm font-bold font-mono-num text-[#122B40] dark:text-teal-300">
                  {formatCurrency(p.pricing.listingPrice, p.pricing.currency)}
                </span>
                <button
                  onClick={() => toggleFavoriteProperty(p.id)}
                  className="p-2 text-slate-400 hover:text-rose-500"
                >
                  <Heart
                    className="w-4 h-4"
                    fill={p.isFavorite ? '#F43F5E' : 'none'}
                    color={p.isFavorite ? '#F43F5E' : 'currentColor'}
                  />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detailed Filter Drawer */}
      {filterDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
          onClick={() => setFilterDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#131E2C] h-full flex flex-col border-l border-slate-200 dark:border-slate-800"
          >
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                {t('portfolio.detailedFilter')}
              </h2>
              <button
                onClick={() => setFilterDrawerOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#718096]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">İşlem</label>
                  <select
                    value={filters.transactionType}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        transactionType: e.target.value as TransactionType | 'all',
                      }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  >
                    <option value="all">{t('common.all')}</option>
                    {(Object.keys(TRANSACTION_LABELS) as TransactionType[]).map((k) => (
                      <option key={k} value={k}>
                        {transactionLabel(k)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Tip</label>
                  <select
                    value={filters.category}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        category: e.target.value as PropertyCategory | 'all',
                      }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  >
                    <option value="all">{t('common.all')}</option>
                    {(Object.keys(CATEGORY_LABELS) as PropertyCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {categoryLabel(k)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Min Fiyat</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatInputThousands(filters.minPrice)}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, minPrice: parseNumericInput(e.target.value) }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Maks Fiyat</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatInputThousands(filters.maxPrice)}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, maxPrice: parseNumericInput(e.target.value) }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">İlçe</label>
                  <input
                    type="text"
                    value={filters.district}
                    onChange={(e) => setFilters((f) => ({ ...f, district: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Mahalle</label>
                  <input
                    type="text"
                    value={filters.neighborhood}
                    onChange={(e) => setFilters((f) => ({ ...f, neighborhood: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Oda</label>
                  <select
                    value={filters.roomCount}
                    onChange={(e) => setFilters((f) => ({ ...f, roomCount: e.target.value }))}
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  >
                    <option value="">Tümü</option>
                    {ROOM_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Min m²</label>
                  <input
                    type="number"
                    value={filters.minSqm ?? ''}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        minSqm: e.target.value ? Number(e.target.value) : undefined,
                      }))
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#718096] mb-1">Maks Yaş</label>
                  <input
                    type="number"
                    value={filters.maxBuildingAge ?? ''}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        maxBuildingAge: e.target.value ? Number(e.target.value) : undefined,
                      }))
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#718096] mb-1">
                  Mülk Sahibi Adı
                </label>
                <input
                  type="text"
                  value={filters.ownerName}
                  onChange={(e) => setFilters((f) => ({ ...f, ownerName: e.target.value }))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#718096] mb-2">
                  Özellik Filtreleri
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_STANDARD_FEATURES.map((feat) => {
                    const active = filters.requiredFeatures.includes(feat);
                    return (
                      <button
                        key={feat}
                        type="button"
                        onClick={() =>
                          setFilters((f) => ({
                            ...f,
                            requiredFeatures: active
                              ? f.requiredFeatures.filter((x) => x !== feat)
                              : [...f.requiredFeatures, feat],
                          }))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                          active
                            ? 'bg-[#167D70] text-white border-[#167D70]'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {feat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Save Filter */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <label className="block text-xs font-semibold text-[#718096]">
                  Bu Filtreyi Kaydet
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={saveFilterName}
                    onChange={(e) => setSaveFilterName(e.target.value)}
                    placeholder="Örn: Darıca 3+1 Fırsatları"
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCurrentFilter}
                    className="px-3.5 rounded-xl bg-[#167D70] text-white text-xs font-semibold"
                  >
                    {t('common.save')}
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2.5 pb-safe">
              <button
                onClick={() => setFilters(EMPTY_FILTER_STATE)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('common.clear')}</span>
              </button>
              <button
                onClick={() => setFilterDrawerOpen(false)}
                className="flex-[1.5] min-h-[44px] rounded-xl bg-[#122B40] text-white text-xs font-semibold"
              >
                {t('portfolio.showCount', { count: filtered.length })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
