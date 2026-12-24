import {
  CATEGORY_LABELS,
  DEED_LABELS,
  HEATING_LABELS,
  KITCHEN_LABELS,
  TRANSACTION_LABELS,
  USAGE_LABELS,
  formatCurrency,
} from '../constants/catalog';
import { AgencyProfile, PropertyRecord } from '../types/crm';

export type ListingStyle = 'profesyonel' | 'luks' | 'sade' | 'aile' | 'yatirim';

export const LISTING_STYLE_LABELS: Record<ListingStyle, string> = {
  profesyonel: 'Profesyonel',
  luks: 'Lüks',
  sade: 'Sade',
  aile: 'Aile Odaklı',
  yatirim: 'Yatırım Odaklı',
};

export interface GeneratedListingBundle {
  title: string;
  description: string;
  coloredHtml: string;
  whatsappText: string;
  instagramCaption: string;
  shortSocial: string;
}

/**
 * Modular AI Service Interfaces prepared for future AI expansion
 * (offline template generator runs with zero internet in v1).
 */
export interface AIListingProvider {
  name: string;
  generate(property: PropertyRecord, agency: AgencyProfile, style: ListingStyle): Promise<GeneratedListingBundle>;
}

export interface AIPhotoEnhancementProvider {
  name: string;
  enhance(blob: Blob, preset: 'daylight' | 'hdr' | 'sky_fix' | 'straighten'): Promise<Blob>;
}

function getConfirmedFeatures(property: PropertyRecord): string[] {
  const confirmed = Object.entries(property.features)
    .filter(([, state]) => state === 'yes')
    .map(([name]) => name);
  return [...confirmed, ...property.customFeatures];
}

/**
 * Generates strictly truthful Turkish real estate listing copy from entered data ONLY.
 * Never fabricates features or specs that were not entered by the user.
 */
export function generateOfflineListing(
  property: PropertyRecord,
  agency: AgencyProfile,
  style: ListingStyle
): GeneratedListingBundle {
  const catLabel = CATEGORY_LABELS[property.category];
  const txLabel = TRANSACTION_LABELS[property.transactionType];
  const locShort = [property.location.district, property.location.neighborhood]
    .filter(Boolean)
    .join(' ');
  const locFull = [property.location.city, property.location.district, property.location.neighborhood]
    .filter(Boolean)
    .join(' / ');
  const priceStr = property.pricing.listingPrice
    ? formatCurrency(property.pricing.listingPrice, property.pricing.currency)
    : '';
  const sqmStr = property.netSqm
    ? `${property.netSqm} m² net`
    : property.grossSqm
      ? `${property.grossSqm} m² brüt`
      : '';
  const features = getConfirmedFeatures(property);

  // Build title strictly from verified fields
  const titleParts: string[] = [];
  if (locShort) titleParts.push(locShort);
  if (property.roomCount) titleParts.push(property.roomCount);
  titleParts.push(`${txLabel} ${catLabel}`);
  if (property.features['Deniz'] === 'yes') titleParts.push('Deniz Manzaralı');
  else if (property.features['Asansör'] === 'yes') titleParts.push('Asansörlü');
  else if (property.inSite === 'yes') titleParts.push('Site İçi');

  const stylePrefix: Record<ListingStyle, string> = {
    profesyonel: '',
    luks: 'Seçkin Portföy · ',
    sade: '',
    aile: 'Aile Yaşamına Uygun · ',
    yatirim: 'Yatırım Fırsatı · ',
  };

  const title = `${stylePrefix[style]}${titleParts.join(' · ')}`.trim();

  // Intro sentence by style (no hallucinated attributes)
  const introMap: Record<ListingStyle, string> = {
    profesyonel: `${locFull || 'Konum bilgisi paylaşılan'} bölgesinde yer alan ${property.roomCount ? `${property.roomCount} ` : ''}${txLabel.toLocaleLowerCase('tr-TR')} ${catLabel.toLocaleLowerCase('tr-TR')} portföyümüz satışa/kiralamaya sunulmuştur.`,
    luks: `${locFull || 'Seçkin lokasyonda'} konumlanan bu özel ${property.roomCount ? `${property.roomCount} ` : ''}${catLabel.toLocaleLowerCase('tr-TR')}, özenli planlaması ve nitelikli özellikleriyle yeni sahibini bekliyor.`,
    sade: `${locFull ? `${locFull} bölgesinde ` : ''}${property.roomCount ? `${property.roomCount} ` : ''}${txLabel.toLocaleLowerCase('tr-TR')} ${catLabel.toLocaleLowerCase('tr-TR')}.`,
    aile: `${locFull ? `${locFull} bölgesinde ` : ''}konforlu bir yaşam alanı arayanlar için öne çıkan ${property.roomCount ? `${property.roomCount} ` : ''}${txLabel.toLocaleLowerCase('tr-TR')} ${catLabel.toLocaleLowerCase('tr-TR')} portföyümüz.`,
    yatirim: `${locFull ? `${locFull} bölgesinde ` : ''}değerini koruyan lokasyonuyla dikkat çeken ${property.roomCount ? `${property.roomCount} ` : ''}${txLabel.toLocaleLowerCase('tr-TR')} ${catLabel.toLocaleLowerCase('tr-TR')}.`,
  };

  // Verified specification lines (only included if populated!)
  const specLines: string[] = [];
  specLines.push(`Portföy No: ${property.portfolioNo}`);
  if (priceStr) specLines.push(`Fiyat: ${priceStr}`);
  if (property.roomCount) specLines.push(`Oda Sayısı: ${property.roomCount}`);
  if (property.grossSqm) specLines.push(`Brüt Alan: ${property.grossSqm} m²`);
  if (property.netSqm) specLines.push(`Net Alan: ${property.netSqm} m²`);
  if (property.floorNumber) {
    specLines.push(
      `Bulunduğu Kat: ${property.floorNumber}${property.totalFloors ? ` / ${property.totalFloors}` : ''}`
    );
  }
  if (property.buildingAge !== undefined) {
    specLines.push(`Bina Yaşı: ${property.buildingAge === 0 ? 'Sıfır' : `${property.buildingAge} Yaşında`}`);
  }
  if (property.bathroomCount !== undefined && property.bathroomCount > 0) {
    specLines.push(`Banyo Sayısı: ${property.bathroomCount}`);
  }
  if (property.balconyCount !== undefined && property.balconyCount > 0) {
    specLines.push(`Balkon Sayısı: ${property.balconyCount}`);
  }
  if (property.kitchenType && property.kitchenType !== 'bilinmiyor') {
    specLines.push(`Mutfak Tipi: ${KITCHEN_LABELS[property.kitchenType]}`);
  }
  if (property.heatingType && property.heatingType !== 'bilinmiyor') {
    specLines.push(`Isıtma: ${HEATING_LABELS[property.heatingType]}`);
  }
  if (property.usageStatus && property.usageStatus !== 'bilinmiyor') {
    specLines.push(`Kullanım Durumu: ${USAGE_LABELS[property.usageStatus]}`);
  }
  if (property.furnished === 'yes') specLines.push('Eşya Durumu: Eşyalı');
  if (property.furnished === 'no') specLines.push('Eşya Durumu: Eşyasız / Boş');
  if (property.facade && property.facade.length > 0) {
    specLines.push(`Cephe: ${property.facade.join(', ')}`);
  }
  if (property.dues !== undefined && property.dues > 0) {
    specLines.push(`Aidat: ${formatCurrency(property.dues, property.pricing.currency)}`);
  }
  if (property.deed.deedStatus && property.deed.deedStatus !== 'bilinmiyor') {
    specLines.push(`Tapu Durumu: ${DEED_LABELS[property.deed.deedStatus]}`);
  }
  if (property.deed.creditEligible === 'evet') specLines.push('Krediye Uygun: Evet');
  if (property.deed.occupancyPermit === 'var') specLines.push('İskan: Mevcut');
  if (style === 'yatirim' && property.pricing.estimatedRent) {
    specLines.push(
      `Tahmini Kira Getirisi: ${formatCurrency(property.pricing.estimatedRent, property.pricing.currency)} / ay`
    );
  }

  const featureBlock =
    features.length > 0
      ? `\nÖne Çıkan Özellikler:\n• ${features.join('\n• ')}`
      : '';

  const advisorBlock = [
    agency.listingSignature,
    `${agency.agencyName}`,
    [agency.advisorName, agency.phone].filter(Boolean).join(' · '),
  ]
    .filter(Boolean)
    .join('\n');

  const description = [
    introMap[style],
    '',
    'Temel Bilgiler:',
    ...specLines.map((l) => `- ${l}`),
    featureBlock,
    '',
    advisorBlock,
  ]
    .filter((block, idx, arr) => !(block === '' && arr[idx - 1] === ''))
    .join('\n');

  const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]!);
  const safeColor = (v: string, fallback: string) => /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  const primary = safeColor(agency.primaryColor, '#122B40');
  const secondary = safeColor(agency.secondaryColor, '#167D70');
  // Colored HTML listing description (for Sahibinden / portal editors)
  const coloredHtml = `<div style="font-family: Arial, sans-serif; color: #182230; line-height: 1.6;">
  <h2 style="color: ${primary}; margin-bottom: 8px;">${escapeHtml(title)}</h2>
  <p>${escapeHtml(introMap[style])}</p>
  <h3 style="color: ${secondary}; margin-top: 16px;">Temel Bilgiler</h3>
  <ul>
    ${specLines.map((l) => `<li><strong>${escapeHtml(l.split(':')[0])}:</strong>${escapeHtml(l.split(':').slice(1).join(':'))}</li>`).join('\n    ')}
  </ul>
  ${
    features.length > 0
      ? `<h3 style="color: ${secondary}; margin-top: 16px;">Özellikler</h3>
  <p>${escapeHtml(features.join(' · '))}</p>`
      : ''
  }
  <hr style="border: none; border-top: 1px solid #E2E8F0; margin: 16px 0;" />
  <p style="color: ${primary}; font-weight: bold;">${escapeHtml(agency.agencyName)}${agency.advisorName ? ` — ${escapeHtml(agency.advisorName)}` : ''}${agency.phone ? ` | ${escapeHtml(agency.phone)}` : ''}</p>
</div>`;

  // WhatsApp share text
  const whatsappText = [
    `*${title}*`,
    priceStr ? `*Fiyat:* ${priceStr}` : '',
    locFull ? `*Konum:* ${locFull}` : '',
    [property.roomCount, sqmStr, property.floorNumber ? `${property.floorNumber}. Kat` : '']
      .filter(Boolean)
      .join(' · '),
    features.length > 0 ? `*Özellikler:* ${features.slice(0, 8).join(', ')}` : '',
    `Portföy No: ${property.portfolioNo}`,
    '',
    agency.listingSignature,
    [agency.agencyName, agency.advisorName, agency.phone].filter(Boolean).join(' | '),
  ]
    .filter(Boolean)
    .join('\n');

  // Instagram caption
  const tags = [
    `#${txLabel.toLocaleLowerCase('tr-TR').replace(/\s+/g, '')}`,
    `#${catLabel.toLocaleLowerCase('tr-TR').replace(/\s+/g, '')}`,
    property.location.district ? `#${property.location.district.toLocaleLowerCase('tr-TR').replace(/\s+/g, '')}` : '',
    property.location.city ? `#${property.location.city.toLocaleLowerCase('tr-TR').replace(/\s+/g, '')}` : '',
    '#gayrimenkul',
    '#emlak',
  ].filter(Boolean);

  const instagramCaption = [
    title,
    '',
    introMap[style],
    '',
    priceStr ? `Fiyat: ${priceStr}` : '',
    [property.roomCount, sqmStr].filter(Boolean).join(' · '),
    features.length > 0 ? `Öne çıkanlar: ${features.slice(0, 6).join(' · ')}` : '',
    '',
    `İletişim: ${[agency.agencyName, agency.phone].filter(Boolean).join(' · ')}`,
    '',
    tags.join(' '),
  ]
    .filter(Boolean)
    .join('\n');

  // Short social copy
  const shortSocial = [
    `${locShort || locFull} — ${[property.roomCount, `${txLabel} ${catLabel}`, sqmStr].filter(Boolean).join(' ')}`,
    priceStr ? `Fiyat: ${priceStr}` : '',
    features.length > 0 ? features.slice(0, 4).join(' · ') : '',
    agency.phone ? `Bilgi: ${agency.phone}` : agency.agencyName,
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    title,
    description,
    coloredHtml,
    whatsappText,
    instagramCaption,
    shortSocial,
  };
}
