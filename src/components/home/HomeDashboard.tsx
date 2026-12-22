import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronRight,
  Eye,
  EyeOff,
  FileEdit,
  Phone,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCheck,
  AlertTriangle,
  TrendingDown,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import { MediaImage } from '../common/MediaImage';
import { formatCurrency, toLocalDateKey } from '../../constants/catalog';
import { findAllRecentMatches } from '../../services/matchingEngine';
import { DashboardSectionConfig } from '../../types/crm';
import { PortfolioDistributionSnapshot } from '../analytics/PortfolioAnalyticsCharts';

export const HomeDashboard: React.FC = () => {
  const {
    agency,
    properties,
    customers,
    appointments,
    drafts,
    hasDemoData,
    updateAgency,
    setActiveTab,
    setMenuSubView,
    setSelectedPropertyId,
    setSelectedCustomerId,
    openPortfoliosWithFilter,
    openPropertyWizard,
    deleteDraft,
    loadDemoWorkspace,
    removeDemoWorkspace,
  } = useCRM();

  const {
    t,
    locale,
    categoryLabel,
    transactionLabel,
    statusLabel,
    appointmentTypeLabel,
    dashboardSectionLabel,
  } = useI18n();

  const [customizeOpen, setCustomizeOpen] = useState(false);

  const todayStr = toLocalDateKey(new Date());
  const nowMs = Date.now();

  const stats = useMemo(() => {
    const active = properties.filter((p) => p.status === 'aktif' || p.status === 'rezerve');
    const forSale = active.filter((p) => p.transactionType.includes('satilik'));
    const forRent = active.filter((p) => p.transactionType.includes('kiralik'));
    const activeCusts = customers.filter((c) => c.status !== 'satis_tamamlandi');
    return {
      activeCount: active.length,
      forSaleCount: forSale.length,
      forRentCount: forRent.length,
      activeCustomerCount: activeCusts.length,
    };
  }, [properties, customers]);

  const todaysAppointments = useMemo(
    () => appointments.filter((a) => !a.completed && toLocalDateKey(a.dateTime) === todayStr),
    [appointments, todayStr]
  );

  const callsToMake = useMemo(
    () =>
      customers
        .filter((c) => c.nextCallDate && toLocalDateKey(c.nextCallDate) <= todayStr)
        .slice(0, 5),
    [customers, todayStr]
  );

  const expiringMandates = useMemo(() => {
    return properties
      .filter((p) => p.status === 'aktif' && p.mandateEndDate)
      .map((p) => ({
        property: p,
        daysLeft: Math.ceil((new Date(p.mandateEndDate!).getTime() - nowMs) / 86400000),
      }))
      .filter((x) => x.daysLeft <= 21)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 5);
  }, [properties, nowMs]);

  const priceReviews = useMemo(() => {
    return properties
      .filter((p) => {
        if (p.status !== 'aktif') return false;
        const refDate = p.pricing.lastPriceReviewAt || p.createdAt;
        const daysSince = Math.floor((nowMs - new Date(refDate).getTime()) / 86400000);
        return daysSince >= 30;
      })
      .slice(0, 5);
  }, [properties, nowMs]);

  const recentMatches = useMemo(
    () => findAllRecentMatches(properties, customers).slice(0, 4),
    [properties, customers]
  );

  const recentProperties = useMemo(() => properties.slice(0, 6), [properties]);

  const moveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= agency.dashboardSections.length) return;
    const next = [...agency.dashboardSections];
    [next[index], next[target]] = [next[target], next[index]];
    updateAgency({ dashboardSections: next });
  };

  const toggleSection = (id: DashboardSectionConfig['id']) => {
    const next = agency.dashboardSections.map((s) =>
      s.id === id ? { ...s, visible: !s.visible } : s
    );
    updateAgency({ dashboardSections: next });
  };

  const renderSection = (sec: DashboardSectionConfig) => {
    if (!sec.visible) return null;

    switch (sec.id) {
      case 'appointments':
        return (
          <section
            key={sec.id}
            className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5"
          >
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#167D70]" />
                <h2 className="text-base font-bold text-[#182230] dark:text-white">
                  {t('home.todayAppts')}
                </h2>
              </div>
              <button
                onClick={() => {
                  setActiveTab('menu');
                  setMenuSubView('calendar');
                }}
                className="text-xs font-semibold text-[#167D70] dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                {t('home.goToCalendar')}
              </button>
            </div>
            {todaysAppointments.length === 0 ? (
              <p className="text-sm text-[#718096] dark:text-slate-400 py-2">
                {t('home.noApptsToday')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {todaysAppointments.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      setActiveTab('menu');
                      setMenuSubView('calendar');
                    }}
                    className="w-full py-3 flex items-center justify-between gap-3 text-start hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#182230] dark:text-white truncate">
                        {a.title}
                      </p>
                      <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                        {appointmentTypeLabel(a.type)}
                        {a.locationNote ? ` · ${a.locationNote}` : ''}
                      </p>
                    </div>
                    <span className="text-xs font-mono-num font-semibold text-[#122B40] dark:text-teal-300 shrink-0">
                      {new Date(a.dateTime).toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );

      case 'calls':
        return (
          <section
            key={sec.id}
            className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5"
          >
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#167D70]" />
                <h2 className="text-base font-bold text-[#182230] dark:text-white">
                  {t('home.callsToMake')}
                </h2>
              </div>
              <button
                onClick={() => setActiveTab('customers')}
                className="text-xs font-semibold text-[#167D70] dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                {t('home.allCustomers')}
              </button>
            </div>
            {callsToMake.length === 0 ? (
              <p className="text-sm text-[#718096] dark:text-slate-400 py-2">
                {t('home.noCallsToday')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {callsToMake.map((c) => (
                  <div
                    key={c.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <button
                      onClick={() => {
                        setSelectedCustomerId(c.id);
                        setActiveTab('customers');
                      }}
                      className="min-w-0 text-left flex-1"
                    >
                      <p className="text-sm font-semibold text-[#182230] dark:text-white truncate">
                        {c.fullName}
                      </p>
                      <p className="text-xs text-[#718096] dark:text-slate-400 truncate mt-0.5">
                        {c.desiredRegions.join(', ') || 'Bölge belirtilmedi'} · {c.phone}
                      </p>
                    </button>
                    <a
                      href={`tel:${c.phone.replace(/\s+/g, '')}`}
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-[#167D70]/12 text-[#167D70] dark:text-teal-300 flex items-center justify-center shrink-0 hover:bg-[#167D70]/20"
                      aria-label={`${c.fullName} ara`}
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'drafts':
        if (drafts.length === 0) return null;
        return (
          <section
            key={sec.id}
            className="bg-white dark:bg-[#131E2C] rounded-2xl border border-amber-200 dark:border-amber-900/50 p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FileEdit className="w-4 h-4 text-[#F59E0B]" />
                <h2 className="text-base font-bold text-[#182230] dark:text-white">
                  {t('home.incompleteDrafts')}
                </h2>
              </div>
              <span className="text-xs font-mono-num text-[#F59E0B] font-semibold">
                {t('nav.draftsCount', { count: drafts.length })}
              </span>
            </div>
            <div className="space-y-2">
              {drafts.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20"
                >
                  <button
                    onClick={() => openPropertyWizard({ mode: d.mode, draftId: d.id })}
                    className="min-w-0 flex-1 text-start"
                  >
                    <p className="text-sm font-semibold text-[#182230] dark:text-white truncate">
                      {d.data.title ||
                        `${d.data.location?.district || ''} ${
                          d.data.category ? categoryLabel(d.data.category) : ''
                        }`.trim()}
                    </p>
                    <p className="text-xs text-[#718096] dark:text-slate-400">
                      {d.currentStep}/8 ·{' '}
                      {new Date(d.updatedAt).toLocaleString(locale, {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => openPropertyWizard({ mode: d.mode, draftId: d.id })}
                      className="px-3 py-1.5 rounded-lg bg-[#122B40] text-white text-xs font-semibold"
                    >
                      {t('home.continue')}
                    </button>
                    <button
                      onClick={() => deleteDraft(d.id)}
                      aria-label={t('common.delete')}
                      className="p-2 text-slate-400 hover:text-[#DC2626]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

      case 'mandates':
        return (
          <section
            key={sec.id}
            className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5"
          >
            <div className="flex items-center gap-2 mb-3.5">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                {t('home.expiringMandates')}
              </h2>
            </div>
            {expiringMandates.length === 0 ? (
              <p className="text-sm text-[#718096] dark:text-slate-400 py-2">
                {t('home.noMandates')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {expiringMandates.map(({ property, daysLeft }) => (
                  <button
                    key={property.id}
                    onClick={() => {
                      setSelectedPropertyId(property.id);
                      setActiveTab('portfolios');
                    }}
                    className="w-full py-3 flex items-center justify-between gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#182230] dark:text-white truncate">
                        {property.title}
                      </p>
                      <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                        {property.portfolioNo}{property.ownerName ? ` · ${property.ownerName}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        daysLeft <= 3 ? 'text-[#DC2626]' : 'text-[#F59E0B]'
                      }`}
                    >
                      {daysLeft < 0
                        ? t('notif.mandateExpired')
                        : t('notif.mandateDaysLeft', { days: daysLeft })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );

      case 'price_reviews':
        return (
          <section
            key={sec.id}
            className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5"
          >
            <div className="flex items-center gap-2 mb-3.5">
              <TrendingDown className="w-4 h-4 text-[#122B40] dark:text-sky-400" />
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                {t('home.priceReviews')}
              </h2>
            </div>
            {priceReviews.length === 0 ? (
              <p className="text-sm text-[#718096] dark:text-slate-400 py-2">
                {t('home.noPriceReviews')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {priceReviews.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedPropertyId(p.id);
                      setActiveTab('portfolios');
                    }}
                    className="w-full py-3 flex items-center justify-between gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#182230] dark:text-white truncate">
                        {p.title}
                      </p>
                      <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                        {p.portfolioNo} · {p.location.district} {p.location.neighborhood}
                      </p>
                    </div>
                    <span className="text-xs font-mono-num font-semibold text-[#182230] dark:text-slate-200 shrink-0">
                      {formatCurrency(p.pricing.listingPrice, p.pricing.currency)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );

      case 'matches':
        return (
          <section
            key={sec.id}
            className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5"
          >
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#16A34A]" />
                <h2 className="text-base font-bold text-[#182230] dark:text-white">
                  {t('home.recentMatches')}
                </h2>
              </div>
              <span className="text-xs text-[#718096] dark:text-slate-400">
                {t('home.autoMatch')}
              </span>
            </div>
            {recentMatches.length === 0 ? (
              <p className="text-sm text-[#718096] dark:text-slate-400 py-2">
                {t('home.noMatches')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentMatches.map((m) => (
                  <button
                    key={`${m.property.id}_${m.customer.id}`}
                    onClick={() => {
                      setSelectedCustomerId(m.customer.id);
                      setActiveTab('customers');
                    }}
                    className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#182230] dark:text-white truncate">
                        {m.customer.fullName} ↔ {m.property.title}
                      </p>
                      <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5 truncate">
                        {m.matchedReasons.slice(0, 3).join(' · ')}
                      </p>
                    </div>
                    <span className="text-xs font-mono-num font-bold text-[#16A34A] shrink-0">
                      %{m.score} uyumlu
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );

      case 'recent_properties':
        return (
          <section key={sec.id} className="lg:col-span-2">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="text-lg font-bold text-[#182230] dark:text-white">
                {t('home.recentProperties')}
              </h2>
              {properties.length > 0 && (
                <button
                  onClick={() => setActiveTab('portfolios')}
                  className="text-sm font-semibold text-[#167D70] dark:text-teal-400 flex items-center gap-1 hover:underline"
                >
                  <span>{t('common.all')}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            {recentProperties.length === 0 ? (
              <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center">
                <p className="text-base font-bold text-[#182230] dark:text-white">
                  {t('home.emptyPropsTitle')}
                </p>
                <p className="text-sm text-[#718096] dark:text-slate-400 mt-1 max-w-md mx-auto">
                  {t('home.emptyPropsSub')}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={() => openPropertyWizard({ mode: 'detailed' })}
                    className="min-h-[46px] px-5 rounded-xl bg-[#122B40] text-white text-sm font-semibold flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    {t('home.addFirstProp')}
                  </button>
                  <button
                    onClick={loadDemoWorkspace}
                    className="min-h-[46px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#182230] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-[#167D70]" />
                    {t('home.loadDemo')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {recentProperties.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedPropertyId(p.id);
                      setActiveTab('portfolios');
                    }}
                    className="group bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden text-start hover:border-[#167D70]/60 transition-colors"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
                      <MediaImage
                        mediaId={p.coverMediaId}
                        alt={p.title}
                        fallbackLabel={`${p.location.district || categoryLabel(p.category)}`}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between text-white">
                        <span className="text-base font-bold font-mono-num tracking-tight">
                          {formatCurrency(p.pricing.listingPrice, p.pricing.currency)}
                        </span>
                        <span className="text-xs font-medium opacity-90">
                          {transactionLabel(p.transactionType)}
                        </span>
                      </div>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
                        {p.portfolioNo} · {statusLabel(p.status)}
                      </p>
                      <h3 className="text-sm font-bold text-[#182230] dark:text-white mt-1 line-clamp-1">
                        {p.title}
                      </h3>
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
                ))}
              </div>
            )}
          </section>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Greeting & Customize Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230] dark:text-white tracking-tight">
            {t('home.title')}
          </h1>
          <p className="text-sm text-[#718096] dark:text-slate-400 mt-0.5">
            {new Date().toLocaleDateString(locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasDemoData && (
            <button
              onClick={removeDemoWorkspace}
              className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-100 whitespace-nowrap"
            >
              {t('home.clearDemo')}
            </button>
          )}
          <button
            onClick={() => setCustomizeOpen(true)}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131E2C] text-xs font-semibold text-[#182230] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{t('home.customize')}</span>
          </button>
        </div>
      </div>

      {/* 4 Clean Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: t('home.kpiActive'),
            value: stats.activeCount,
            onClick: () => openPortfoliosWithFilter({ status: 'aktif' }),
          },
          {
            label: t('home.kpiForSale'),
            value: stats.forSaleCount,
            onClick: () =>
              openPortfoliosWithFilter({ transactionType: 'satilik', status: 'aktif' }),
          },
          {
            label: t('home.kpiForRent'),
            value: stats.forRentCount,
            onClick: () =>
              openPortfoliosWithFilter({ transactionType: 'kiralik', status: 'aktif' }),
          },
          {
            label: t('home.kpiCustomers'),
            value: stats.activeCustomerCount,
            onClick: () => setActiveTab('customers'),
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            onClick={kpi.onClick}
            className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 text-start hover:border-[#167D70]/60 transition-colors"
          >
            <p className="text-xs font-medium text-[#718096] dark:text-slate-400">{kpi.label}</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono-num text-[#182230] dark:text-white mt-1.5">
              {kpi.value}
            </p>
          </button>
        ))}
      </div>

      {/* Compact Portfolio & Price Distribution Snapshot */}
      <PortfolioDistributionSnapshot />

      {/* Reorderable & Toggleable Daily Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {agency.dashboardSections.map((sec) => renderSection(sec))}
      </div>

      {/* Customize Home Sections Modal */}
      {customizeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setCustomizeOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#131E2C] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 pb-safe animate-sheet-up"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-[#182230] dark:text-white">
                  {t('home.sectionsTitle')}
                </h2>
                <p className="text-xs text-[#718096] dark:text-slate-400">
                  {t('home.sectionsSub')}
                </p>
              </div>
              <button
                onClick={() => setCustomizeOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#718096]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {agency.dashboardSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                >
                  <button
                    onClick={() => toggleSection(sec.id)}
                    className="flex items-center gap-2.5 text-start flex-1 min-w-0"
                  >
                    {sec.visible ? (
                      <Eye className="w-4 h-4 text-[#167D70] shrink-0" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span
                      className={`text-sm font-medium truncate ${
                        sec.visible
                          ? 'text-[#182230] dark:text-white'
                          : 'text-slate-400 line-through'
                      }`}
                    >
                      {dashboardSectionLabel(sec.id)}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => moveSection(idx, -1)}
                      disabled={idx === 0}
                      className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      aria-label="Up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => moveSection(idx, 1)}
                      disabled={idx === agency.dashboardSections.length - 1}
                      className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      aria-label="Down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              onClick={() => setCustomizeOpen(false)}
              className="mt-4 w-full min-h-[46px] rounded-xl bg-[#122B40] text-white text-sm font-semibold"
            >
              {t('common.ok')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
