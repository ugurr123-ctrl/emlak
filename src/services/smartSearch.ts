import {creatorKey} from './propertyAttribution';
import { ALL_STANDARD_FEATURES, CATEGORY_LABELS } from '../constants/catalog';
import { PropertyFilterState, PropertyRecord } from '../types/crm';

export interface ParsedSmartQuery {
  roomCount?: string;
  maxPrice?: number;
  minPrice?: number;
  transactionType?: 'satilik' | 'kiralik';
  category?: string;
  matchedFeatures: string[];
  locationTokens: string[];
}

function normalizeTr(str: string): string {
  return str
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

const FEATURE_SYNONYMS: Record<string, string> = {
  asansorlu: 'Asansör',
  asansor: 'Asansör',
  otoparkli: 'Kapalı Otopark',
  'kapali otopark': 'Kapalı Otopark',
  'acik otopark': 'Açık Otopark',
  havuzlu: 'Havuz',
  havuz: 'Havuz',
  bahceli: 'Bahçe',
  bahce: 'Bahçe',
  guvenlikli: 'Güvenlik',
  guvenlik: 'Güvenlik',
  'yerden isitma': 'Yerden Isıtma',
  'yerden isitmali': 'Yerden Isıtma',
  klimali: 'Klima',
  klima: 'Klima',
  'deniz manzarali': 'Deniz',
  deniz: 'Deniz',
  ebeveyn: 'Ebeveyn Banyosu',
  ankastre: 'Ankastre Mutfak',
  metro: 'Metro',
  marmaray: 'Marmaray',
  sahil: 'Sahil',
};

/**
 * Parses natural-language Turkish real estate searches such as:
 * "Darıca 3+1 8 milyona kadar asansörlü"
 */
export function parseSmartQuery(rawQuery: string): ParsedSmartQuery {
  const norm = normalizeTr(rawQuery.trim());
  if (!norm) return { matchedFeatures: [], locationTokens: [] };

  let working = norm;
  const result: ParsedSmartQuery = {
    matchedFeatures: [],
    locationTokens: [],
  };

  // 1. Room count (e.g., 3+1, 2+1, 4+2)
  const roomMatch = working.match(/\b(\d\+\d)\b/);
  if (roomMatch) {
    result.roomCount = roomMatch[1];
    working = working.replace(roomMatch[0], ' ');
  }

  // 2. Price expressions: "8 milyona kadar", "8m", "45 bine kadar", "5000000 altı"
  const millionMax = working.match(
    /(\d+(?:[.,]\d+)?)\s*(?:milyon(?:a|dan)?|mn|m)\s*(?:kadar|alti|altinda|ve alti|max|en fazla)?/
  );
  if (millionMax) {
    const num = parseFloat(millionMax[1].replace(',', '.'));
    if (Number.isFinite(num)) {
      if (working.includes('uzeri') || working.includes('ustu') || working.includes('en az')) {
        result.minPrice = Math.round(num * 1_000_000);
      } else {
        result.maxPrice = Math.round(num * 1_000_000);
      }
      working = working.replace(millionMax[0], ' ');
    }
  }

  const thousandMax = working.match(
    /(\d+(?:[.,]\d+)?)\s*(?:bin(?:e|den)?|b)\s*(?:kadar|alti|altinda|en fazla)?/
  );
  if (thousandMax && !result.maxPrice) {
    const num = parseFloat(thousandMax[1].replace(',', '.'));
    if (Number.isFinite(num)) {
      result.maxPrice = Math.round(num * 1_000);
      working = working.replace(thousandMax[0], ' ');
    }
  }

  // 3. Transaction type
  if (working.includes('kiralik')) {
    result.transactionType = 'kiralik';
    working = working.replace(/\bkiralik\b/g, ' ');
  } else if (working.includes('satilik')) {
    result.transactionType = 'satilik';
    working = working.replace(/\bsatilik\b/g, ' ');
  }

  // 4. Features
  for (const [syn, canonical] of Object.entries(FEATURE_SYNONYMS)) {
    if (working.includes(syn)) {
      if (!result.matchedFeatures.includes(canonical)) {
        result.matchedFeatures.push(canonical);
      }
      working = working.replace(new RegExp(syn, 'g'), ' ');
    }
  }

  for (const feat of ALL_STANDARD_FEATURES) {
    const fNorm = normalizeTr(feat);
    if (working.includes(fNorm) && !result.matchedFeatures.includes(feat)) {
      result.matchedFeatures.push(feat);
      working = working.replace(fNorm, ' ');
    }
  }

  // 5. Category
  for (const [key, label] of Object.entries(CATEGORY_LABELS)) {
    const lNorm = normalizeTr(label);
    if (working.includes(lNorm)) {
      result.category = key;
      working = working.replace(lNorm, ' ');
      break;
    }
  }

  // 6. Remaining meaningful tokens = location / title / portfolioNo
  const stopWords = new Set(['kadar', 'alti', 've', 'ile', 'olan', 'tl', 'try', 'icin', 'en', 'fazla', 'az']);
  result.locationTokens = working
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  return result;
}

export function filterProperties(
  properties: PropertyRecord[],
  query: string,
  filters: PropertyFilterState
): { items: PropertyRecord[]; parsed: ParsedSmartQuery } {
  const parsed = parseSmartQuery(query);

  const items = properties.filter((p) => {
    if (p.deletedAt) return false;

    if(filters.createdByAccountId && creatorKey(p)!==filters.createdByAccountId)return false;
    // Structured filters
    if (filters.transactionType !== 'all' && p.transactionType !== filters.transactionType) return false;
    if (filters.category !== 'all' && p.category !== filters.category) return false;
    if (filters.status !== 'all' && p.status !== filters.status) return false;
    if (filters.onlyFavorites && !p.isFavorite) return false;

    if (filters.city && !normalizeTr(p.location.city).includes(normalizeTr(filters.city))) return false;
    if (filters.district && !normalizeTr(p.location.district).includes(normalizeTr(filters.district)))
      return false;
    if (
      filters.neighborhood &&
      !normalizeTr(p.location.neighborhood).includes(normalizeTr(filters.neighborhood))
    )
      return false;
    if (filters.roomCount && p.roomCount !== filters.roomCount) return false;

    const price = p.pricing.listingPrice;
    if (filters.minPrice !== undefined && (price === undefined || price < filters.minPrice)) return false;
    if (filters.maxPrice !== undefined && (price === undefined || price > filters.maxPrice)) return false;

    const sqm = p.netSqm ?? p.grossSqm;
    if (filters.minSqm !== undefined && (sqm === undefined || sqm < filters.minSqm)) return false;
    if (filters.maxSqm !== undefined && (sqm === undefined || sqm > filters.maxSqm)) return false;

    if (
      filters.maxBuildingAge !== undefined &&
      (p.buildingAge === undefined || p.buildingAge > filters.maxBuildingAge)
    )
      return false;

    if (filters.floorNumber && !normalizeTr(p.floorNumber || '').includes(normalizeTr(filters.floorNumber)))
      return false;

    if (filters.ownerName && !normalizeTr(p.ownerName || '').includes(normalizeTr(filters.ownerName)))
      return false;

    if (filters.dateFrom && p.createdAt < filters.dateFrom) return false;

    for (const reqFeat of filters.requiredFeatures) {
      const hasStandard = p.features[reqFeat] === 'yes';
      const hasCustom = p.customFeatures.some((cf) => normalizeTr(cf) === normalizeTr(reqFeat));
      if (!hasStandard && !hasCustom) return false;
    }

    // Smart query filters
    if (parsed.roomCount && p.roomCount !== parsed.roomCount) return false;
    if (parsed.transactionType && !p.transactionType.includes(parsed.transactionType)) return false;
    if (parsed.category && p.category !== parsed.category) return false;
    if (parsed.maxPrice !== undefined && (price === undefined || price > parsed.maxPrice)) return false;
    if (parsed.minPrice !== undefined && (price === undefined || price < parsed.minPrice)) return false;

    for (const feat of parsed.matchedFeatures) {
      const hasFeat =
        p.features[feat] === 'yes' ||
        p.customFeatures.some((cf) => normalizeTr(cf).includes(normalizeTr(feat))) ||
        (feat === 'Kapalı Otopark' && p.features['Açık Otopark'] === 'yes');
      if (!hasFeat) return false;
    }

    if (parsed.locationTokens.length > 0) {
      const haystack = normalizeTr(
        [
          p.portfolioNo,
          p.title,
          p.location.city,
          p.location.district,
          p.location.neighborhood,
          p.location.street,
          p.location.siteName,
          p.ownerName,
          p.shortNote,
        ]
          .filter(Boolean)
          .join(' ')
      );
      for (const token of parsed.locationTokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });

  return { items, parsed };
}
