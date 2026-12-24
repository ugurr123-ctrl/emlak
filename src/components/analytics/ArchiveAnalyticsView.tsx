import React, { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import { formatCurrency } from '../../constants/catalog';
import type { CurrencyCode } from '../../types/crm';
import { PortfolioAnalyticsCharts } from './PortfolioAnalyticsCharts';

export const ArchiveAnalyticsView: React.FC = () => {
  const { properties, customers, setSelectedPropertyId, setActiveTab } = useCRM();
  const { t, statusLabel } = useI18n();
  const [currency, setCurrency] = useState<CurrencyCode>('TRY');

  const archived = useMemo(
    () => properties.filter((p) => ['satildi', 'kiralandi', 'arsiv'].includes(p.status)),
    [properties]
  );

  const soldList = useMemo(() => properties.filter((p) => p.status === 'satildi'), [properties]);

  const analytics = useMemo(() => {
    const totalCommission = archived.filter(p => p.pricing.currency === currency).reduce(
      (sum, p) => sum + (p.pricing.realizedCommission || 0),
      0
    );

    const daysOnMarketArr = archived
      .filter((p) => p.soldOrRentedAt)
      .map((p) =>
        Math.max(
          1,
          Math.round(
            (new Date(p.soldOrRentedAt!).getTime() - new Date(p.createdAt).getTime()) / 86400000
          )
        )
      );
    const avgDaysOnMarket =
      daysOnMarketArr.length > 0
        ? Math.round(daysOnMarketArr.reduce((a, b) => a + b, 0) / daysOnMarketArr.length)
        : null;

    // Separate Listing m² vs Realized Sale m² by neighborhood
    const neighborhoodMap: Record<
      string,
      { listingPerSqm: number[]; realizedPerSqm: number[] }
    > = {};

    for (const p of properties) {
      if (!p.transactionType.includes('satilik') || p.pricing.currency !== currency) continue;
      const sqm = p.netSqm || p.grossSqm;
      if (!sqm || sqm <= 0) continue;
      const key =
        [p.location.district, p.location.neighborhood].filter(Boolean).join(' / ') || 'Belirtilmemiş';
      if (!neighborhoodMap[key]) {
        neighborhoodMap[key] = { listingPerSqm: [], realizedPerSqm: [] };
      }
      if (p.pricing.listingPrice) {
        neighborhoodMap[key].listingPerSqm.push(Math.round(p.pricing.listingPrice / sqm));
      }
      if (p.status === 'satildi' && p.pricing.actualSalePrice) {
        neighborhoodMap[key].realizedPerSqm.push(Math.round(p.pricing.actualSalePrice / sqm));
      }
    }

    const neighborhoodStats = Object.entries(neighborhoodMap).map(([region, vals]) => ({
      region,
      listingCount: vals.listingPerSqm.length,
      avgListingSqm:
        vals.listingPerSqm.length > 0
          ? Math.round(vals.listingPerSqm.reduce((a, b) => a + b, 0) / vals.listingPerSqm.length)
          : null,
      realizedCount: vals.realizedPerSqm.length,
      avgRealizedSqm:
        vals.realizedPerSqm.length > 0
          ? Math.round(vals.realizedPerSqm.reduce((a, b) => a + b, 0) / vals.realizedPerSqm.length)
          : null,
    }));

    // Customer conversion rate
    const convertedCustomers = customers.filter((c) => c.status === 'satis_tamamlandi').length;
    const conversionRate =
      customers.length >= 3 ? Math.round((convertedCustomers / customers.length) * 100) : null;

    // Most demanded regions from customers
    const demandCounts: Record<string, number> = {};
    for (const c of customers) {
      for (const r of c.desiredRegions) {
        const clean = r.trim();
        if (clean) demandCounts[clean] = (demandCounts[clean] || 0) + 1;
      }
    }
    const topDemandedRegions = Object.entries(demandCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    // Monthly sales performance
    const monthlyMap: Record<string, { count: number; volume: number }> = {};
    for (const p of soldList) {
      if (p.pricing.currency !== currency || !p.soldOrRentedAt) continue;
      const mKey = p.soldOrRentedAt.slice(0, 7);
      if (!monthlyMap[mKey]) monthlyMap[mKey] = { count: 0, volume: 0 };
      monthlyMap[mKey].count++;
      monthlyMap[mKey].volume += p.pricing.actualSalePrice || 0;
    }
    const monthlyPerformance = Object.entries(monthlyMap).sort((a, b) => b[0].localeCompare(a[0]));

    return {
      totalCommission,
      avgDaysOnMarket,
      neighborhoodStats,
      conversionRate,
      topDemandedRegions,
      monthlyPerformance,
    };
  }, [properties, customers, archived, soldList, currency]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#182230] dark:text-white tracking-tight">
          {t('analytics.title')}
        </h1>
        <p className="text-xs text-[#718096] dark:text-slate-400 mt-1 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 text-[#167D70]" />
          <span>{t('analytics.info')}</span>
        </p>
      </div>

      {/* Advanced Interactive Portfolio & Price Distribution Charts */}
      <PortfolioAnalyticsCharts />

      <label className="flex gap-2 items-center text-sm font-semibold">Arşiv fiyatları ve komisyon para birimi
        <select value={currency} onChange={e => setCurrency(e.target.value as CurrencyCode)} className="rounded-lg border p-2">
          {(['TRY','USD','EUR','GBP'] as const).map(c => <option key={c}>{c}</option>)}
        </select>
      </label>
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096]">{t('analytics.archivedDeals')}</p>
          <p className="text-2xl font-bold font-mono-num mt-1">{archived.length}</p>
        </div>
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096]">{t('analytics.commission')}</p>
          <p className="text-xl font-bold font-mono-num text-[#167D70] mt-1">
            {analytics.totalCommission > 0
              ? formatCurrency(analytics.totalCommission, currency)
              : '—'}
          </p>
        </div>
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096]">{t('analytics.avgDays')}</p>
          <p className="text-xl font-bold font-mono-num mt-1">
            {analytics.avgDaysOnMarket !== null ? `${analytics.avgDaysOnMarket}` : '—'}
          </p>
        </div>
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096]">{t('analytics.conversion')}</p>
          <p className="text-xl font-bold font-mono-num mt-1">
            {analytics.conversionRate !== null ? `%${analytics.conversionRate}` : '—'}
          </p>
        </div>
      </div>

      {/* Neighborhood m² Comparison (Listing vs Realized separated!) */}
      <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div>
          <h2 className="text-base font-bold text-[#182230] dark:text-white">
            Mahalle Bazlı m² Fiyatları (İlan vs. Gerçekleşen Satış)
          </h2>
          <p className="text-xs text-[#718096] mt-0.5">
            İlan fiyatları ile gerçekleşmiş satış fiyatları birbirine karıştırılmadan ayrı hesaplanır.
          </p>
        </div>

        {analytics.neighborhoodStats.length === 0 ? (
          <p className="text-sm text-[#718096] py-3">
            Analiz için metrekare ve fiyat bilgisi girilmiş satılık portföy gereklidir.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-[#718096]">
                  <th className="py-2.5 pr-4">Bölge / Mahalle</th>
                  <th className="py-2.5 px-3 text-right">Ort. İlan m² Fiyatı</th>
                  <th className="py-2.5 pl-3 text-right">Gerçekleşen Satış m²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {analytics.neighborhoodStats.map((row) => (
                  <tr key={row.region}>
                    <td className="py-3 pr-4 font-semibold">{row.region}</td>
                    <td className="py-3 px-3 text-right font-mono-num">
                      {row.avgListingSqm ? (
                        <>
                          {formatCurrency(row.avgListingSqm, currency)}/m²{' '}
                          <span className="text-xs text-[#718096]">({row.listingCount})</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono-num text-[#167D70] font-semibold">
                      {row.avgRealizedSqm ? (
                        <>
                          {formatCurrency(row.avgRealizedSqm, currency)}/m²{' '}
                          <span className="text-xs opacity-75">({row.realizedCount})</span>
                        </>
                      ) : (
                        <span className="text-xs text-[#718096] font-normal">Henüz satış yok</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Demand & Monthly Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="text-base font-bold text-[#182230] dark:text-white">
            En Çok Talep Edilen Bölgeler
          </h2>
          {analytics.topDemandedRegions.length === 0 ? (
            <p className="text-sm text-[#718096]">Henüz bölge talebi girilmiş müşteri yok.</p>
          ) : (
            <div className="space-y-2.5">
              {analytics.topDemandedRegions.map(([reg, count]) => (
                <div key={reg} className="flex items-center justify-between text-sm">
                  <span className="font-medium">{reg}</span>
                  <span className="font-mono-num font-bold text-[#167D70]">{count} müşteri</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="text-base font-bold text-[#182230] dark:text-white">
            Aylık Satış Performansı
          </h2>
          {analytics.monthlyPerformance.length === 0 ? (
            <p className="text-sm text-[#718096]">
              Yeterli veri yok. Tamamlanan satışlar kaydedildikçe aylık performans burada oluşur.
            </p>
          ) : (
            <div className="space-y-2.5">
              {analytics.monthlyPerformance.map(([month, info]) => (
                <div key={month} className="flex items-center justify-between text-sm">
                  <span className="font-mono-num font-semibold">{month}</span>
                  <span className="font-mono-num">
                    {info.count} satış ·{' '}
                    <strong className="text-[#167D70]">{formatCurrency(info.volume, currency)}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Closed Deals Archive Table */}
      <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="text-base font-bold text-[#182230] dark:text-white">
          Satılan ve Kiralanan Portföy Arşivi
        </h2>
        {archived.length === 0 ? (
          <p className="text-sm text-[#718096] py-3">
            Henüz tamamlanmış işlem arşivi bulunmuyor.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {archived.map((p) => {
              const firstPrice = p.pricing.priceHistory[0]?.price;
              const lastPrice = p.pricing.listingPrice;
              const days = p.soldOrRentedAt
                ? Math.max(
                    1,
                    Math.round(
                      (new Date(p.soldOrRentedAt).getTime() - new Date(p.createdAt).getTime()) /
                        86400000
                    )
                  )
                : null;
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    setSelectedPropertyId(p.id);
                    setActiveTab('portfolios');
                  }}
                  className="w-full py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs text-[#718096]">
                      {p.portfolioNo} · {statusLabel(p.status)}
                      {days ? ` · ${days}d` : ''}
                    </p>
                    <p className="text-sm font-bold text-[#182230] dark:text-white mt-0.5">
                      {p.title}
                    </p>
                    <p className="text-xs text-[#718096] font-mono-num mt-0.5">
                      İlk İlan: {formatCurrency(firstPrice, p.pricing.currency)} · Son İlan:{' '}
                      {formatCurrency(lastPrice, p.pricing.currency)}
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <p className="text-sm font-bold font-mono-num text-[#16A34A]">
                      Gerçekleşen: {p.pricing.actualSalePrice !== undefined ? formatCurrency(p.pricing.actualSalePrice, p.pricing.currency) : 'Belirtilmedi'}
                    </p>
                    {p.pricing.realizedCommission && (
                      <p className="text-xs font-mono-num text-[#718096]">
                        Komisyon: {formatCurrency(p.pricing.realizedCommission, p.pricing.currency)}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
