import { CATEGORY_LABELS } from '../constants/catalog';
import { CustomerRecord, MatchResult, PropertyRecord } from '../types/crm';

function norm(s: string): string {
  return s
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .trim();
}

export function evaluateMatch(property: PropertyRecord, customer: CustomerRecord): MatchResult | null {
  // Only match active/reserved listings against buyers/tenants/investors
  if (
    property.agencyId !== customer.agencyId ||
    property.deletedAt ||
    customer.deletedAt ||
    !['aktif', 'rezerve'].includes(property.status) ||
    !['alici', 'kiraci', 'yatirimci'].includes(customer.customerType)
  ) {
    return null;
  }

  // Transaction preference must align (satilik vs kiralik)
  if (property.transactionType !== customer.transactionPreference) return null;

  let totalWeight = 0;
  let earnedWeight = 0;
  let mandatoryFailed = false;
  const matchedReasons: string[] = [];
  const missingReasons: string[] = [];

  // 1. Property Category (Weight: 18)
  if (customer.desiredCategories.length > 0) {
    totalWeight += 18;
    if (customer.desiredCategories.includes(property.category)) {
      earnedWeight += 18;
      matchedReasons.push(`Tip uygun (${CATEGORY_LABELS[property.category]})`);
    } else {
      mandatoryFailed = true;
      missingReasons.push(`Tip farklı (${CATEGORY_LABELS[property.category]})`);
    }
  }

  // 2. Budget (Weight: 28)
  const price = property.pricing.listingPrice;
  if (customer.minBudget || customer.maxBudget) {
    totalWeight += 28;
    if (property.pricing.currency !== customer.currency) {
      mandatoryFailed = true;
      missingReasons.push('Para birimi farklı; otomatik kur dönüşümü yapılmadı');
    } else if (price !== undefined && price > 0) {
      const aboveMin = customer.minBudget ? price >= customer.minBudget : true;
      const belowMax = customer.maxBudget ? price <= customer.maxBudget : true;
      const nearMax = customer.maxBudget ? price <= customer.maxBudget * 1.07 : false;

      if (aboveMin && belowMax) {
        earnedWeight += 28;
        matchedReasons.push('Bütçe uygun');
      } else if (aboveMin && nearMax) {
        earnedWeight += 14;
        mandatoryFailed = true;
        missingReasons.push('Bütçenin hafif üzerinde (+%7 içinde)');
      } else {
        mandatoryFailed = true;
        missingReasons.push('Bütçe aralığı dışında');
      }
    } else {
      mandatoryFailed = true;
      missingReasons.push('İlan fiyatı belirtilmemiş');
    }
  }

  // 3. Location / Region (Weight: 22)
  if (customer.desiredRegions.length > 0) {
    totalWeight += 22;
    const locStr = norm(
      `${property.location.city} ${property.location.district} ${property.location.neighborhood}`
    );
    const regionHit = customer.desiredRegions.find((r) => locStr.includes(norm(r)));
    if (regionHit) {
      earnedWeight += 22;
      matchedReasons.push(`Bölge uygun (${property.location.neighborhood || property.location.district})`);
    } else {
      mandatoryFailed = true;
      missingReasons.push(`İstenen bölge dışında (${property.location.district || 'Konum yok'})`);
    }
  }

  // 4. Room Count (Weight: 14)
  if (customer.desiredRooms.length > 0) {
    totalWeight += 14;
    if (property.roomCount && customer.desiredRooms.includes(property.roomCount)) {
      earnedWeight += 14;
      matchedReasons.push(`Oda sayısı uygun (${property.roomCount})`);
    } else {
      mandatoryFailed = true;
      missingReasons.push(`Oda sayısı farklı (${property.roomCount || 'Belirtilmemiş'})`);
    }
  }

  // 5. Square meters (Weight: 10)
  const sqm = property.netSqm ?? property.grossSqm;
  if (customer.minSqm || customer.maxSqm) {
    totalWeight += 10;
    if (sqm !== undefined) {
      const okMin = customer.minSqm ? sqm >= customer.minSqm : true;
      const okMax = customer.maxSqm ? sqm <= customer.maxSqm : true;
      if (okMin && okMax) {
        earnedWeight += 10;
        matchedReasons.push(`Metrekare uygun (${sqm} m²)`);
      } else {
        mandatoryFailed = true;
        missingReasons.push(`Metrekare aralığı dışında (${sqm} m²)`);
      }
    } else {
      mandatoryFailed = true;
      missingReasons.push('Metrekare bilgisi eksik');
    }
  }

  if (customer.floorPreference?.trim()) {
    const preference = norm(customer.floorPreference);
    const floor = norm(property.floorNumber || '');
    const numeric = Number(floor);
    const midFloor = floor !== '' && Number.isFinite(numeric) && numeric > 0 && property.totalFloors !== undefined && numeric < property.totalFloors;
    totalWeight += 8;
    if (floor === preference || (preference === 'ara kat' && midFloor)) {
      earnedWeight += 8; matchedReasons.push('Kat tercihi uygun');
    } else missingReasons.push('Kat tercihi farklı veya belirtilmemiş');
  }

  // 6. Mandatory Features (Hard requirement!)
  for (const feat of customer.mandatoryFeatures) {
    totalWeight += 10;
    const hasFeat =
      property.features[feat] === 'yes' ||
      property.customFeatures.some((cf) => norm(cf) === norm(feat));
    if (hasFeat) {
      earnedWeight += 10;
      matchedReasons.push(`${feat} mevcut`);
    } else {
      mandatoryFailed = true;
      missingReasons.push(`${feat} bulunmuyor (zorunlu)`);
    }
  }

  // 7. Preferred Features (Soft bonus)
  for (const feat of customer.preferredFeatures) {
    totalWeight += 5;
    const hasFeat =
      property.features[feat] === 'yes' ||
      property.customFeatures.some((cf) => norm(cf) === norm(feat));
    if (hasFeat) {
      earnedWeight += 5;
      matchedReasons.push(`${feat} mevcut`);
    } else {
      missingReasons.push(`${feat} bulunmuyor`);
    }
  }

  if (totalWeight === 0) {
    return null;
  }

  let score = Math.round((earnedWeight / totalWeight) * 100);
  // Mandatory failure caps score below 75 so it is never presented as a full match
  if (mandatoryFailed && score > 74) {
    score = 74;
  }

  if (score < 45) return null;

  const interaction = customer.propertyInteractions?.[property.id];

  return {
    property,
    customer,
    score,
    isExactMandatoryMatch: !mandatoryFailed,
    matchedReasons,
    missingReasons,
    alreadySent: Boolean(interaction?.sentAt),
    reaction: interaction?.reaction,
  };
}

export function findMatchesForProperty(
  property: PropertyRecord,
  customers: CustomerRecord[]
): MatchResult[] {
  return customers
    .map((c) => evaluateMatch(property, c))
    .filter((m): m is MatchResult => m !== null)
    .sort((a, b) => {
      if (a.isExactMandatoryMatch !== b.isExactMandatoryMatch) {
        return a.isExactMandatoryMatch ? -1 : 1;
      }
      return b.score - a.score;
    });
}

export function findMatchesForCustomer(
  customer: CustomerRecord,
  properties: PropertyRecord[]
): MatchResult[] {
  return properties
    .map((p) => evaluateMatch(p, customer))
    .filter((m): m is MatchResult => m !== null)
    .sort((a, b) => {
      if (a.isExactMandatoryMatch !== b.isExactMandatoryMatch) {
        return a.isExactMandatoryMatch ? -1 : 1;
      }
      return b.score - a.score;
    });
}

export function findAllRecentMatches(
  properties: PropertyRecord[],
  customers: CustomerRecord[]
): MatchResult[] {
  const results: MatchResult[] = [];
  for (const p of properties) {
    for (const c of customers) {
      const m = evaluateMatch(p, c);
      if (m && m.score >= 65 && m.reaction !== 'rejected') {
        results.push(m);
      }
    }
  }
  return results.sort((a, b) => b.score - a.score);
}
