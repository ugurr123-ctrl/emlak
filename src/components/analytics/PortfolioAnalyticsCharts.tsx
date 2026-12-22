import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { ChevronRight, Plus, Sparkles } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import { formatCurrency } from '../../constants/catalog';
import {
  CurrencyCode,
  PropertyCategory,
  PropertyFilterState,
  PropertyRecord,
  PropertyStatus,
  TransactionType,
} from '../../types/crm';

// Curated architectural palette matching MülkPro's Deep Navy & Teal identity
const CHART_COLORS = [
  '#167D70', // Architectural Teal
  '#122B40', // Deep Navy
  '#2563EB', // Cobalt Blue
  '#D97706', // Amber
  '#0F766E', // Pine Teal
  '#475569', // Slate
  '#0284C7', // Sky Steel
  '#64748B', // Cool Gray
];

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  TRY: '₺',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

function formatCompactPrice(value: number, currency: CurrencyCode): string {
  const sym = CURRENCY_SYMBOLS[currency] || '₺';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B ${sym}`;
  }
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M ${sym}`;
  }
  if (abs >= 1_000) {
    return `${Math.round(value / 1_000)}K ${sym}`;
  }
  return `${Math.round(value)} ${sym}`;
}

function niceRoundStep(rawStep: number): number {
  if (rawStep <= 0) return 1000;
  const exp = Math.floor(Math.log10(rawStep));
  const base = Math.pow(10, exp);
  const frac = rawStep / base;
  let nice = 1;
  if (frac <= 1) nice = 1;
  else if (frac <= 2) nice = 2;
  else if (frac <= 2.5) nice = 2.5;
  else if (frac <= 5) nice = 5;
  else nice = 10;
  return nice * base;
}

function computeMedian(sortedAsc: number[]): number {
  if (sortedAsc.length === 0) return 0;
  const mid = Math.floor(sortedAsc.length / 2);
  return sortedAsc.length % 2 === 0
    ? Math.round((sortedAsc[mid - 1] + sortedAsc[mid]) / 2)
    : sortedAsc[mid];
}

interface PriceBucket {
  label: string;
  min: number;
  max: number;
  count: number;
  totalValue: number;
  avgSqmPrice: number | null;
}

function buildPriceHistogram(
  items: PropertyRecord[],
  currency: CurrencyCode
): PriceBucket[] {
  const priced = items
    .filter((p) => (p.pricing.listingPrice ?? 0) > 0)
    .map((p) => ({
      price: p.pricing.listingPrice!,
      sqm: p.netSqm || p.grossSqm || 0,
    }));

  if (priced.length === 0) return [];

  const prices = priced.map((x) => x.price);
  const minVal = Math.min(...prices);
  const maxVal = Math.max(...prices);

  if (minVal === maxVal) {
    const sqmItems = priced.filter((x) => x.sqm > 0);
    return [
      {
        label: formatCompactPrice(minVal, currency),
        min: minVal,
        max: maxVal,
        count: priced.length,
        totalValue: prices.reduce((a, b) => a + b, 0),
        avgSqmPrice:
          sqmItems.length > 0
            ? Math.round(
                sqmItems.reduce((s, x) => s + x.price / x.sqm, 0) / sqmItems.length
              )
            : null,
      },
    ];
  }

  const bucketCount = Math.min(6, Math.max(4, Math.ceil(Math.sqrt(priced.length)) + 1));
  const step = niceRoundStep((maxVal - minVal) / bucketCount);
  const start = Math.floor(minVal / step) * step;
  const end = Math.ceil(maxVal / step) * step;

  const buckets: PriceBucket[] = [];
  for (let low = start; low < end; low += step) {
    const high = low + step;
    const isLast = high >= end;
    const matches = priced.filter((x) =>
      isLast ? x.price >= low && x.price <= high : x.price >= low && x.price < high
    );
    const sqmItems = matches.filter((x) => x.sqm > 0);
    buckets.push({
      label: `${formatCompactPrice(low, currency)}–${formatCompactPrice(high, currency)}`,
      min: low,
      max: high,
      count: matches.length,
      totalValue: matches.reduce((s, x) => s + x.price, 0),
      avgSqmPrice:
        sqmItems.length > 0
          ? Math.round(
              sqmItems.reduce((s, x) => s + x.price / x.sqm, 0) / sqmItems.length
            )
          : null,
    });
  }

  // Trim completely empty trailing/leading edges while keeping contiguous distribution
  while (buckets.length > 1 && buckets[0].count === 0) buckets.shift();
  while (buckets.length > 1 && buckets[buckets.length - 1].count === 0) buckets.pop();

  return buckets;
}

type TxScope = 'all' | 'satilik' | 'kiralik';
type StatusScope = 'all' | 'active' | 'closed';
type BreakdownMode = 'category' | 'status' | 'transaction';
type DistrictMetric = 'avgPrice' | 'avgSqm' | 'listingVsSold';

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, unknown>;
}

const ChartTooltipBox: React.FC<{
  title?: string;
  lines: { label: string; value: string; accent?: string }[];
  hint?: string;
}> = ({ title, lines, hint }) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0D1622]/95 px-3.5 py-2.5 shadow-lg text-xs max-w-[260px]">
    {title && (
      <p className="font-bold text-[#182230] dark:text-white mb-1.5 leading-snug">{title}</p>
    )}
    <div className="space-y-1">
      {lines.map((line) => (
        <div key={line.label} className="flex items-center justify-between gap-4">
          <span className="text-[#718096] dark:text-slate-400 truncate">{line.label}</span>
          <span
            className="font-mono-num font-bold text-[#182230] dark:text-white shrink-0"
            style={line.accent ? { color: line.accent } : undefined}
          >
            {line.value}
          </span>
        </div>
      ))}
    </div>
    {hint && (
      <p className="text-[11px] text-[#167D70] dark:text-teal-400 mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
        {hint}
      </p>
    )}
  </div>
);

export const PortfolioAnalyticsCharts: React.FC = () => {
  const {
    properties,
    setSelectedPropertyId,
    setActiveTab,
    openPortfoliosWithFilter,
    openPropertyWizard,
    loadDemoWorkspace,
  } = useCRM();
  const { t, categoryLabel, statusLabel, transactionLabel } = useI18n();

  const availableCurrencies = useMemo(() => {
    const counts = new Map<CurrencyCode, number>();
    for (const p of properties) {
      if ((p.pricing.listingPrice ?? 0) > 0) {
        const cur = p.pricing.currency || 'TRY';
        counts.set(cur, (counts.get(cur) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([c]) => c);
  }, [properties]);

  const [txScope, setTxScope] = useState<TxScope>('all');
  const [statusScope, setStatusScope] = useState<StatusScope>('all');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode | null>(null);
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('category');
  const [districtMetric, setDistrictMetric] = useState<DistrictMetric>('avgPrice');

  const activeCurrency: CurrencyCode =
    selectedCurrency && availableCurrencies.includes(selectedCurrency)
      ? selectedCurrency
      : availableCurrencies[0] || 'TRY';

  const scopedProperties = useMemo(() => {
    return properties.filter((p) => {
      if (txScope === 'satilik' && !p.transactionType.includes('satilik')) return false;
      if (txScope === 'kiralik' && !p.transactionType.includes('kiralik')) return false;
      if (statusScope === 'active' && !['aktif', 'rezerve', 'kapora_alindi'].includes(p.status)) {
        return false;
      }
      if (statusScope === 'closed' && !['satildi', 'kiralandi', 'arsiv'].includes(p.status)) {
        return false;
      }
      return true;
    });
  }, [properties, txScope, statusScope]);

  const pricedProperties = useMemo(
    () =>
      scopedProperties.filter(
        (p) => (p.pricing.listingPrice ?? 0) > 0 && (p.pricing.currency || 'TRY') === activeCurrency
      ),
    [scopedProperties, activeCurrency]
  );

  const priceSummary = useMemo(() => {
    if (pricedProperties.length === 0) {
      return {
        totalValue: 0,
        avgPrice: 0,
        medianPrice: 0,
        minPrice: 0,
        maxPrice: 0,
        avgSqmPrice: null as number | null,
      };
    }
    const sortedPrices = pricedProperties
      .map((p) => p.pricing.listingPrice!)
      .sort((a, b) => a - b);
    const totalValue = sortedPrices.reduce((a, b) => a + b, 0);
    const sqmList = pricedProperties
      .map((p) => {
        const sqm = p.netSqm || p.grossSqm || 0;
        return sqm > 0 ? p.pricing.listingPrice! / sqm : null;
      })
      .filter((v): v is number => v !== null);

    return {
      totalValue,
      avgPrice: Math.round(totalValue / sortedPrices.length),
      medianPrice: computeMedian(sortedPrices),
      minPrice: sortedPrices[0],
      maxPrice: sortedPrices[sortedPrices.length - 1],
      avgSqmPrice:
        sqmList.length > 0
          ? Math.round(sqmList.reduce((a, b) => a + b, 0) / sqmList.length)
          : null,
    };
  }, [pricedProperties]);

  const histogramData = useMemo(
    () => buildPriceHistogram(pricedProperties, activeCurrency),
    [pricedProperties, activeCurrency]
  );

  const breakdownData = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        count: number;
        totalValue: number;
        filterPatch: Partial<PropertyFilterState>;
      }
    >();

    for (const p of scopedProperties) {
      let key = '';
      let name = '';
      let filterPatch: Partial<PropertyFilterState> = {};

      if (breakdownMode === 'category') {
        key = p.category;
        name = categoryLabel(p.category);
        filterPatch = { category: p.category as PropertyCategory };
      } else if (breakdownMode === 'status') {
        key = p.status;
        name = statusLabel(p.status);
        filterPatch = { status: p.status as PropertyStatus };
      } else {
        key = p.transactionType;
        name = transactionLabel(p.transactionType);
        filterPatch = { transactionType: p.transactionType as TransactionType };
      }

      const prev = map.get(key) || { key, name, count: 0, totalValue: 0, filterPatch };
      prev.count += 1;
      if ((p.pricing.currency || 'TRY') === activeCurrency && p.pricing.listingPrice) {
        prev.totalValue += p.pricing.listingPrice;
      }
      map.set(key, prev);
    }

    const total = scopedProperties.length || 1;
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .map((item, idx) => ({
        ...item,
        share: Math.round((item.count / total) * 100),
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
  }, [scopedProperties, breakdownMode, activeCurrency, categoryLabel, statusLabel, transactionLabel]);

  const scatterData = useMemo(() => {
    return pricedProperties
      .map((p) => {
        const sqm = p.netSqm || p.grossSqm || 0;
        if (sqm <= 0) return null;
        const price = p.pricing.listingPrice!;
        return {
          id: p.id,
          title: p.title,
          portfolioNo: p.portfolioNo,
          location: [p.location.district, p.location.neighborhood].filter(Boolean).join(' / '),
          roomCount: p.roomCount || '',
          category: categoryLabel(p.category),
          tx: p.transactionType,
          txLabel: transactionLabel(p.transactionType),
          sqm,
          price,
          pricePerSqm: Math.round(price / sqm),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [pricedProperties, categoryLabel, transactionLabel]);

  const districtData = useMemo(() => {
    const map = new Map<
      string,
      {
        region: string;
        prices: number[];
        sqmPrices: number[];
        soldSqmPrices: number[];
      }
    >();

    for (const p of pricedProperties) {
      const region =
        p.location.neighborhood || p.location.district || p.location.city || '—';
      const cur = map.get(region) || {
        region,
        prices: [],
        sqmPrices: [],
        soldSqmPrices: [],
      };
      cur.prices.push(p.pricing.listingPrice!);
      const sqm = p.netSqm || p.grossSqm || 0;
      if (sqm > 0) {
        cur.sqmPrices.push(Math.round(p.pricing.listingPrice! / sqm));
        if (p.status === 'satildi' && p.pricing.actualSalePrice) {
          cur.soldSqmPrices.push(Math.round(p.pricing.actualSalePrice / sqm));
        }
      }
      map.set(region, cur);
    }

    return Array.from(map.values())
      .map((entry) => ({
        region: entry.region.length > 18 ? `${entry.region.slice(0, 17)}…` : entry.region,
        fullRegion: entry.region,
        count: entry.prices.length,
        avgPrice: Math.round(entry.prices.reduce((a, b) => a + b, 0) / entry.prices.length),
        avgSqm:
          entry.sqmPrices.length > 0
            ? Math.round(entry.sqmPrices.reduce((a, b) => a + b, 0) / entry.sqmPrices.length)
            : 0,
        soldSqm:
          entry.soldSqmPrices.length > 0
            ? Math.round(
                entry.soldSqmPrices.reduce((a, b) => a + b, 0) / entry.soldSqmPrices.length
              )
            : 0,
      }))
      .sort((a, b) =>
        districtMetric === 'avgPrice' ? b.avgPrice - a.avgPrice : b.avgSqm - a.avgSqm
      )
      .slice(0, 8);
  }, [pricedProperties, districtMetric]);

  const roomData = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const p of pricedProperties) {
      const room = p.roomCount?.trim();
      if (!room) continue;
      const list = map.get(room) || [];
      list.push(p.pricing.listingPrice!);
      map.set(room, list);
    }

    return Array.from(map.entries())
      .map(([room, prices]) => {
        const sorted = [...prices].sort((a, b) => a - b);
        const avg = Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length);
        return {
          room,
          count: sorted.length,
          minPrice: sorted[0],
          avgPrice: avg,
          maxPrice: sorted[sorted.length - 1],
        };
      })
      .sort((a, b) => a.room.localeCompare(b.room, undefined, { numeric: true }));
  }, [pricedProperties]);

  const handleOpenProperty = (id: string) => {
    setSelectedPropertyId(id);
    setActiveTab('portfolios');
  };

  if (properties.length === 0) {
    return (
      <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center">
        <p className="text-base font-bold text-[#182230] dark:text-white">
          {t('analytics.emptyChartsTitle')}
        </p>
        <p className="text-sm text-[#718096] dark:text-slate-400 mt-1 max-w-lg mx-auto">
          {t('analytics.emptyChartsSub')}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => openPropertyWizard({ mode: 'detailed' })}
            className="min-h-[44px] px-5 rounded-xl bg-[#122B40] text-white text-sm font-semibold flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{t('home.addFirstProp')}</span>
          </button>
          <button
            type="button"
            onClick={loadDemoWorkspace}
            className="min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#182230] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-[#167D70]" />
            <span>{t('home.loadDemo')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Interactive Filter Toolbar */}
      <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Transaction Segmented Control */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
            {(
              [
                ['all', t('analytics.scopeAll')],
                ['satilik', t('home.kpiForSale')],
                ['kiralik', t('home.kpiForRent')],
              ] as [TxScope, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTxScope(val)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  txScope === val
                    ? 'bg-white dark:bg-[#167D70] text-[#122B40] dark:text-white shadow-xs'
                    : 'text-[#718096] dark:text-slate-400 hover:text-[#182230] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Status Scope Segmented Control */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
            {(
              [
                ['all', t('analytics.scopeAll')],
                ['active', t('analytics.scopeActive')],
                ['closed', t('analytics.scopeClosed')],
              ] as [StatusScope, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusScope(val)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  statusScope === val
                    ? 'bg-white dark:bg-[#122B40] text-[#122B40] dark:text-white shadow-xs'
                    : 'text-[#718096] dark:text-slate-400 hover:text-[#182230] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {availableCurrencies.length > 1 && (
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              {availableCurrencies.map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setSelectedCurrency(cur)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-mono-num font-bold transition-colors ${
                    activeCurrency === cur
                      ? 'bg-[#122B40] dark:bg-[#167D70] text-white'
                      : 'text-[#718096] dark:text-slate-400'
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          )}
          <span className="text-xs font-mono-num text-[#718096] dark:text-slate-400 whitespace-nowrap">
            {t('analytics.listingsCount', { count: scopedProperties.length })}
          </span>
        </div>
      </div>

      {/* Valuation Summary Strip (4 Tabular KPIs) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096] dark:text-slate-400">{t('analytics.totalValue')}</p>
          <p className="text-lg sm:text-xl font-bold font-mono-num text-[#182230] dark:text-white mt-1 truncate">
            {priceSummary.totalValue > 0
              ? formatCurrency(priceSummary.totalValue, activeCurrency)
              : '—'}
          </p>
        </div>
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096] dark:text-slate-400">{t('analytics.avgPrice')}</p>
          <p className="text-lg sm:text-xl font-bold font-mono-num text-[#167D70] dark:text-teal-400 mt-1 truncate">
            {priceSummary.avgPrice > 0
              ? formatCurrency(priceSummary.avgPrice, activeCurrency)
              : '—'}
          </p>
        </div>
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096] dark:text-slate-400">{t('analytics.medianPrice')}</p>
          <p className="text-lg sm:text-xl font-bold font-mono-num text-[#182230] dark:text-white mt-1 truncate">
            {priceSummary.medianPrice > 0
              ? formatCurrency(priceSummary.medianPrice, activeCurrency)
              : '—'}
          </p>
        </div>
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-[#718096] dark:text-slate-400">{t('analytics.avgSqmPrice')}</p>
          <p className="text-lg sm:text-xl font-bold font-mono-num text-[#182230] dark:text-white mt-1 truncate">
            {priceSummary.avgSqmPrice
              ? `${formatCurrency(priceSummary.avgSqmPrice, activeCurrency)}/m²`
              : '—'}
          </p>
        </div>
      </div>

      {/* Primary Row: Price Distribution Histogram (7 cols) + Portfolio Composition Donut (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 1. Property Price Distribution Histogram */}
        <section className="lg:col-span-7 bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div className="mb-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                {t('analytics.priceDistTitle')}
              </h2>
              {priceSummary.minPrice > 0 && (
                <p className="text-xs font-mono-num text-[#718096] dark:text-slate-400">
                  {t('analytics.minPrice')}: {formatCompactPrice(priceSummary.minPrice, activeCurrency)}
                  {' · '}
                  {t('analytics.maxPrice')}: {formatCompactPrice(priceSummary.maxPrice, activeCurrency)}
                </p>
              )}
            </div>
            <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
              {t('analytics.priceDistSub')}
            </p>
          </div>

          {histogramData.length === 0 ? (
            <p className="text-sm text-[#718096] py-12 text-center">
              {t('analytics.emptyChartsSub')}
            </p>
          ) : (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={histogramData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1', strokeOpacity: 0.4 }}
                  />
                  <YAxis
                    yAxisId="count"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="sqm"
                    orientation="right"
                    tickFormatter={(v) => formatCompactPrice(Number(v), activeCurrency)}
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    tickLine={false}
                    axisLine={false}
                    hide={!histogramData.some((d) => d.avgSqmPrice !== null)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(22, 125, 112, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const b = payload[0].payload as PriceBucket;
                      const lines = [
                        {
                          label: t('portfolio.title'),
                          value: t('analytics.listingsCount', { count: b.count }),
                          accent: '#167D70',
                        },
                        {
                          label: t('analytics.totalValue'),
                          value: formatCurrency(b.totalValue, activeCurrency),
                        },
                      ];
                      if (b.avgSqmPrice) {
                        lines.push({
                          label: t('analytics.avgSqmPrice'),
                          value: `${formatCurrency(b.avgSqmPrice, activeCurrency)}/m²`,
                          accent: '#D97706',
                        });
                      }
                      return (
                        <ChartTooltipBox
                          title={b.label}
                          lines={lines}
                          hint={t('analytics.clickToInspect')}
                        />
                      );
                    }}
                  />
                  <Bar
                    yAxisId="count"
                    dataKey="count"
                    fill="#167D70"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={48}
                    className="cursor-pointer"
                    onClick={(entry) => {
                      const b = entry as unknown as PriceBucket;
                      if (!b) return;
                      openPortfoliosWithFilter({
                        minPrice: b.min,
                        maxPrice: b.max,
                        ...(txScope !== 'all' ? { transactionType: txScope } : {}),
                      });
                    }}
                  />
                  {histogramData.some((d) => d.avgSqmPrice !== null) && (
                    <Line
                      yAxisId="sqm"
                      type="monotone"
                      dataKey="avgSqmPrice"
                      stroke="#D97706"
                      strokeWidth={2.2}
                      dot={{ r: 3.5, fill: '#D97706', strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                      connectNulls
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* 2. Portfolio Composition Donut & Breakdown */}
        <section className="lg:col-span-5 bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                {t('analytics.portfolioDistTitle')}
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                {t('analytics.portfolioDistSub')}
              </p>
            </div>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              {(
                [
                  ['category', t('analytics.byCategory')],
                  ['status', t('analytics.byStatus')],
                  ['transaction', t('analytics.byTransaction')],
                ] as [BreakdownMode, string][]
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBreakdownMode(m)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    breakdownMode === m
                      ? 'bg-white dark:bg-[#167D70] text-[#122B40] dark:text-white shadow-xs'
                      : 'text-[#718096] dark:text-slate-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {breakdownData.length === 0 ? (
            <p className="text-sm text-[#718096] py-12 text-center">—</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center flex-1">
              <div className="sm:col-span-5 h-[190px] relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={breakdownData}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={2}
                      stroke="none"
                      onClick={(_, index) => {
                        const seg = breakdownData[index];
                        if (seg) openPortfoliosWithFilter(seg.filterPatch);
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {breakdownData.map((seg) => (
                        <Cell key={seg.key} fill={seg.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const seg = payload[0].payload as (typeof breakdownData)[number];
                        return (
                          <ChartTooltipBox
                            title={seg.name}
                            lines={[
                              {
                                label: t('portfolio.title'),
                                value: `${seg.count} (${seg.share}%)`,
                                accent: seg.color,
                              },
                              ...(seg.totalValue > 0
                                ? [
                                    {
                                      label: t('analytics.totalValue'),
                                      value: formatCompactPrice(seg.totalValue, activeCurrency),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold font-mono-num text-[#182230] dark:text-white">
                    {scopedProperties.length}
                  </span>
                  <span className="text-[11px] text-[#718096] dark:text-slate-400">
                    {t('portfolio.title')}
                  </span>
                </div>
              </div>

              <div className="sm:col-span-7 divide-y divide-slate-100 dark:divide-slate-800 max-h-[210px] overflow-y-auto">
                {breakdownData.map((seg) => (
                  <button
                    key={seg.key}
                    type="button"
                    onClick={() => openPortfoliosWithFilter(seg.filterPatch)}
                    className="w-full py-2 px-1.5 flex items-center justify-between gap-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="text-xs font-semibold text-[#182230] dark:text-slate-200 truncate">
                        {seg.name}
                      </span>
                    </div>
                    <div className="text-end shrink-0 font-mono-num text-xs">
                      <span className="font-bold text-[#182230] dark:text-white">{seg.count}</span>
                      <span className="text-[#718096] dark:text-slate-400 ms-1.5">
                        {seg.share}%
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Secondary Row: Price vs. Area Scatter Plot (6 cols) + District Comparison (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 3. Price vs. Area Scatter Plot */}
        <section className="lg:col-span-6 bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div className="mb-3">
            <h2 className="text-base font-bold text-[#182230] dark:text-white">
              {t('analytics.scatterTitle')}
            </h2>
            <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
              {t('analytics.scatterSub')}
            </p>
          </div>

          {scatterData.length === 0 ? (
            <p className="text-sm text-[#718096] py-12 text-center">—</p>
          ) : (
            <div className="h-[275px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                  <XAxis
                    type="number"
                    dataKey="sqm"
                    name="m²"
                    unit=" m²"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1', strokeOpacity: 0.4 }}
                  />
                  <YAxis
                    type="number"
                    dataKey="price"
                    tickFormatter={(v) => formatCompactPrice(Number(v), activeCurrency)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                  />
                  <ZAxis range={[64, 140]} />
                  {priceSummary.medianPrice > 0 && (
                    <ReferenceLine
                      y={priceSummary.medianPrice}
                      stroke="#D97706"
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                    />
                  )}
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3', stroke: '#167D70' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = (payload[0] as TooltipPayloadEntry).payload as
                        | (typeof scatterData)[number]
                        | undefined;
                      if (!pt) return null;
                      return (
                        <ChartTooltipBox
                          title={pt.title}
                          lines={[
                            {
                              label: pt.location || pt.category,
                              value: pt.roomCount || pt.txLabel,
                            },
                            {
                              label: t('analytics.avgPrice').replace(/Ortalama |Average /i, ''),
                              value: formatCurrency(pt.price, activeCurrency),
                              accent: '#167D70',
                            },
                            {
                              label: 'm²',
                              value: `${pt.sqm} m²`,
                            },
                            {
                              label: t('analytics.avgSqmPrice'),
                              value: `${formatCurrency(pt.pricePerSqm, activeCurrency)}/m²`,
                              accent: '#D97706',
                            },
                          ]}
                          hint={t('analytics.clickToInspect')}
                        />
                      );
                    }}
                  />
                  <Scatter
                    data={scatterData}
                    fill="#167D70"
                    className="cursor-pointer"
                    onClick={(entry) => {
                      const pt = entry as unknown as { id?: string };
                      if (pt?.id) handleOpenProperty(pt.id);
                    }}
                  >
                    {scatterData.map((pt) => (
                      <Cell
                        key={pt.id}
                        fill={pt.tx.includes('kiralik') ? '#2563EB' : '#167D70'}
                        fillOpacity={0.82}
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* 4. District / Neighborhood Price Comparison */}
        <section className="lg:col-span-6 bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                {t('analytics.districtTitle')}
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                {t('analytics.districtSub')}
              </p>
            </div>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              {(
                [
                  ['avgPrice', t('analytics.metricAvgPrice')],
                  ['avgSqm', t('analytics.metricSqmPrice')],
                  ['listingVsSold', t('analytics.metricListingVsSold')],
                ] as [DistrictMetric, string][]
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDistrictMetric(m)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    districtMetric === m
                      ? 'bg-white dark:bg-[#167D70] text-[#122B40] dark:text-white shadow-xs'
                      : 'text-[#718096] dark:text-slate-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {districtData.length === 0 ? (
            <p className="text-sm text-[#718096] py-12 text-center">—</p>
          ) : (
            <div className="h-[275px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={districtData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => formatCompactPrice(Number(v), activeCurrency)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1', strokeOpacity: 0.4 }}
                  />
                  <YAxis
                    type="category"
                    dataKey="region"
                    width={108}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(22, 125, 112, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as (typeof districtData)[number];
                      const lines = [
                        {
                          label: t('portfolio.title'),
                          value: t('analytics.listingsCount', { count: row.count }),
                        },
                        {
                          label: t('analytics.avgPrice'),
                          value: formatCurrency(row.avgPrice, activeCurrency),
                          accent: '#122B40',
                        },
                      ];
                      if (row.avgSqm > 0) {
                        lines.push({
                          label: t('analytics.avgSqmPrice'),
                          value: `${formatCurrency(row.avgSqm, activeCurrency)}/m²`,
                          accent: '#167D70',
                        });
                      }
                      if (row.soldSqm > 0) {
                        lines.push({
                          label: t('analytics.metricListingVsSold'),
                          value: `${formatCurrency(row.soldSqm, activeCurrency)}/m²`,
                          accent: '#D97706',
                        });
                      }
                      return <ChartTooltipBox title={row.fullRegion} lines={lines} />;
                    }}
                  />
                  {districtMetric === 'avgPrice' && (
                    <Bar dataKey="avgPrice" fill="#122B40" radius={[0, 6, 6, 0]} maxBarSize={22} />
                  )}
                  {districtMetric === 'avgSqm' && (
                    <Bar dataKey="avgSqm" fill="#167D70" radius={[0, 6, 6, 0]} maxBarSize={22} />
                  )}
                  {districtMetric === 'listingVsSold' && (
                    <>
                      <Bar dataKey="avgSqm" fill="#167D70" radius={[0, 5, 5, 0]} maxBarSize={14} />
                      <Bar dataKey="soldSqm" fill="#D97706" radius={[0, 5, 5, 0]} maxBarSize={14} />
                    </>
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* 5. Room Layout Price Range Chart */}
      {roomData.length > 0 && (
        <section className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="mb-3">
            <h2 className="text-base font-bold text-[#182230] dark:text-white">
              {t('analytics.roomTitle')}
            </h2>
            <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
              {t('analytics.roomSub')}
            </p>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={roomData}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
                <XAxis
                  dataKey="room"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1', strokeOpacity: 0.4 }}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactPrice(Number(v), activeCurrency)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(22, 125, 112, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof roomData)[number];
                    return (
                      <ChartTooltipBox
                        title={`${row.room} · ${t('analytics.listingsCount', { count: row.count })}`}
                        lines={[
                          {
                            label: t('analytics.minPrice'),
                            value: formatCurrency(row.minPrice, activeCurrency),
                          },
                          {
                            label: t('analytics.avgPrice'),
                            value: formatCurrency(row.avgPrice, activeCurrency),
                            accent: '#167D70',
                          },
                          {
                            label: t('analytics.maxPrice'),
                            value: formatCurrency(row.maxPrice, activeCurrency),
                            accent: '#2563EB',
                          },
                        ]}
                        hint={t('analytics.clickToInspect')}
                      />
                    );
                  }}
                />
                <Bar
                  dataKey="minPrice"
                  fill="#94A3B8"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={24}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const row = entry as unknown as { room?: string };
                    if (row?.room) openPortfoliosWithFilter({ roomCount: row.room });
                  }}
                />
                <Bar
                  dataKey="avgPrice"
                  fill="#167D70"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={24}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const row = entry as unknown as { room?: string };
                    if (row?.room) openPortfoliosWithFilter({ roomCount: row.room });
                  }}
                />
                <Bar
                  dataKey="maxPrice"
                  fill="#122B40"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={24}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const row = entry as unknown as { room?: string };
                    if (row?.room) openPortfoliosWithFilter({ roomCount: row.room });
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
};

/**
 * Compact executive price & portfolio distribution preview for the Home Dashboard.
 */
export const PortfolioDistributionSnapshot: React.FC = () => {
  const {
    properties,
    setActiveTab,
    setMenuSubView,
    openPortfoliosWithFilter,
  } = useCRM();
  const { t, categoryLabel } = useI18n();

  const primaryCurrency: CurrencyCode = useMemo(() => {
    const counts = new Map<CurrencyCode, number>();
    for (const p of properties) {
      if ((p.pricing.listingPrice ?? 0) > 0) {
        const c = p.pricing.currency || 'TRY';
        counts.set(c, (counts.get(c) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'TRY';
  }, [properties]);

  const priced = useMemo(
    () =>
      properties.filter(
        (p) => (p.pricing.listingPrice ?? 0) > 0 && (p.pricing.currency || 'TRY') === primaryCurrency
      ),
    [properties, primaryCurrency]
  );

  const histogram = useMemo(
    () => buildPriceHistogram(priced, primaryCurrency),
    [priced, primaryCurrency]
  );

  const topCategories = useMemo(() => {
    const counts = new Map<PropertyCategory, number>();
    for (const p of properties) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    const total = properties.length || 1;
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cat, count], idx) => ({
        cat,
        label: categoryLabel(cat),
        count,
        share: Math.round((count / total) * 100),
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
  }, [properties, categoryLabel]);

  if (properties.length === 0) return null;

  const totalValue = priced.reduce((sum, p) => sum + (p.pricing.listingPrice || 0), 0);
  const avgPrice = priced.length > 0 ? Math.round(totalValue / priced.length) : 0;

  return (
    <section className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-base font-bold text-[#182230] dark:text-white">
            {t('analytics.priceDistTitle')}
          </h2>
          <p className="text-xs font-mono-num text-[#718096] dark:text-slate-400 mt-0.5">
            {t('analytics.totalValue')}: {formatCompactPrice(totalValue, primaryCurrency)}
            {avgPrice > 0
              ? ` · ${t('analytics.avgPrice')}: ${formatCompactPrice(avgPrice, primaryCurrency)}`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setActiveTab('menu');
            setMenuSubView('analytics');
          }}
          className="text-xs font-semibold text-[#167D70] dark:text-teal-400 flex items-center gap-1 hover:underline whitespace-nowrap"
        >
          <span>{t('analytics.openFullAnalytics')}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-8 h-[195px]">
          {histogram.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={histogram} margin={{ top: 6, right: 6, left: -18, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1', strokeOpacity: 0.4 }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(22, 125, 112, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const b = payload[0].payload as PriceBucket;
                    return (
                      <ChartTooltipBox
                        title={b.label}
                        lines={[
                          {
                            label: t('portfolio.title'),
                            value: t('analytics.listingsCount', { count: b.count }),
                            accent: '#167D70',
                          },
                          {
                            label: t('analytics.totalValue'),
                            value: formatCurrency(b.totalValue, primaryCurrency),
                          },
                        ]}
                      />
                    );
                  }}
                />
                <Bar
                  dataKey="count"
                  fill="#167D70"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const b = entry as unknown as PriceBucket;
                    if (b) openPortfoliosWithFilter({ minPrice: b.min, maxPrice: b.max });
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-xs text-[#718096] py-12 text-center">
              {t('analytics.emptyChartsSub')}
            </p>
          )}
        </div>

        <div className="lg:col-span-4 space-y-2.5">
          <p className="text-xs font-semibold text-[#718096] dark:text-slate-400">
            {t('analytics.portfolioDistTitle')}
          </p>
          {topCategories.map((item) => (
            <button
              key={item.cat}
              type="button"
              onClick={() => openPortfoliosWithFilter({ category: item.cat })}
              className="w-full text-start group"
            >
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-[#182230] dark:text-slate-200 group-hover:text-[#167D70] truncate">
                  {item.label}
                </span>
                <span className="font-mono-num text-[#718096] dark:text-slate-400 shrink-0">
                  {item.count} · {item.share}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(6, item.share)}%`, backgroundColor: item.color }}
                />
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
