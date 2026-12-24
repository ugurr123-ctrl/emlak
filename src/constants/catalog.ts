import {secureUUID} from '../services/secureDigest';
import {
  AppointmentType,
  CurrencyCode,
  CustomerSource,
  CustomerStatus,
  CustomerType,
  DashboardSectionConfig,
  DeedStatus,
  HeatingType,
  KitchenType,
  PhotoRoomGroup,
  PropertyCategory,
  PropertyFilterState,
  PropertyStatus,
  TransactionType,
  UsageStatus,
} from '../types/crm';

export const CATEGORY_LABELS: Record<PropertyCategory, string> = {
  daire: 'Daire',
  dubleks: 'Dubleks',
  villa: 'Villa',
  mustakil_ev: 'Müstakil Ev',
  rezidans: 'Rezidans',
  arsa: 'Arsa',
  tarla: 'Tarla',
  dukkan: 'Dükkan',
  ofis: 'Ofis',
  depo: 'Depo',
  bina: 'Bina',
  diger: 'Diğer',
};

export const LAND_CATEGORIES: PropertyCategory[] = ['arsa', 'tarla'];
export const COMMERCIAL_CATEGORIES: PropertyCategory[] = ['dukkan', 'ofis', 'depo', 'bina'];
export const RESIDENTIAL_CATEGORIES: PropertyCategory[] = [
  'daire',
  'dubleks',
  'villa',
  'mustakil_ev',
  'rezidans',
];

export const TRANSACTION_LABELS: Record<TransactionType, string> = {
  satilik: 'Satılık',
  kiralik: 'Kiralık',
  devren_satilik: 'Devren Satılık',
  devren_kiralik: 'Devren Kiralık',
};

export const STATUS_LABELS: Record<PropertyStatus, string> = {
  taslak: 'Taslak',
  aktif: 'Aktif',
  rezerve: 'Rezerve',
  kapora_alindi: 'Kapora Alındı',
  satildi: 'Satıldı',
  kiralandi: 'Kiralandı',
  pasif: 'Pasif',
  arsiv: 'Arşiv',
};

export const ROOM_OPTIONS = ['1+0', '1+1', '2+1', '3+1', '4+1', '4+2', '5+1', '5+2'];

export const FACADE_OPTIONS = ['Kuzey', 'Güney', 'Doğu', 'Batı'];

export const HEATING_LABELS: Record<HeatingType, string> = {
  kombi_dogalgaz: 'Kombi (Doğalgaz)',
  yerden_isitma: 'Yerden Isıtma',
  merkezi_payolcer: 'Merkezi (Pay Ölçer)',
  merkezi: 'Merkezi Sistem',
  klima: 'Klima',
  soba: 'Soba',
  yok: 'Isıtma Yok',
  bilinmiyor: 'Bilinmiyor',
};

export const KITCHEN_LABELS: Record<KitchenType, string> = {
  kapali: 'Kapalı Mutfak',
  amerikan: 'Amerikan Mutfak',
  acik: 'Açık Mutfak',
  cift_mutfak: 'Çift Mutfak',
  yok: 'Yok',
  bilinmiyor: 'Bilinmiyor',
};

export const USAGE_LABELS: Record<UsageStatus, string> = {
  bos: 'Boş',
  kiracili: 'Kiracılı',
  mulk_sahibi: 'Mülk Sahibi Oturuyor',
  bilinmiyor: 'Bilinmiyor',
};

export const DEED_LABELS: Record<DeedStatus, string> = {
  kat_mulkiyeti: 'Kat Mülkiyeti',
  kat_irtifaki: 'Kat İrtifakı',
  hisseli_tapu: 'Hisseli Tapu',
  mustakil_tapulu: 'Müstakil Tapulu',
  arsa_tapulu: 'Arsa Tapulu',
  bilinmiyor: 'Bilinmiyor',
};

export const FEATURE_GROUPS: {
  id: string;
  title: string;
  items: string[];
}[] = [
  {
    id: 'ic',
    title: 'İç Özellikler',
    items: [
      'Yerden Isıtma',
      'Ankastre Mutfak',
      'Amerikan Mutfak',
      'Kapalı Mutfak',
      'Ebeveyn Banyosu',
      'Giyinme Odası',
      'Spot Aydınlatma',
      'Akıllı Ev',
      'Klima',
      'Görüntülü Diafon',
      'Çelik Kapı',
      'Duşakabin',
      'Parke',
      'Fiber İnternet',
      'Çift Mutfak',
      'Çift Giriş',
    ],
  },
  {
    id: 'dis',
    title: 'Dış Özellikler',
    items: [
      'Asansör',
      'Açık Otopark',
      'Kapalı Otopark',
      'Güvenlik',
      'Bahçe',
      'Havuz',
      'Spor Salonu',
      'Çocuk Parkı',
      'Jeneratör',
      'Isı Yalıtımı',
    ],
  },
  {
    id: 'konum',
    title: 'Konum Özellikleri',
    items: [
      'Metro',
      'Marmaray',
      'Toplu Taşıma',
      'Hastane',
      'Okul',
      'Market',
      'Sahil',
      'Ana Cadde',
      'Alışveriş Merkezi',
      'Park',
    ],
  },
  {
    id: 'manzara',
    title: 'Manzara',
    items: ['Deniz', 'Doğa', 'Şehir', 'Orman', 'Önü Açık'],
  },
];

export const ALL_STANDARD_FEATURES = FEATURE_GROUPS.flatMap((g) => g.items);

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  alici: 'Alıcı',
  kiraci: 'Kiracı',
  mulk_sahibi: 'Mülk Sahibi',
  yatirimci: 'Yatırımcı',
  is_ortagi: 'İş Ortağı',
};

export const CUSTOMER_SOURCE_LABELS: Record<CustomerSource, string> = {
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  telefon: 'Telefon',
  sahibinden: 'Sahibinden',
  referans: 'Referans',
  ofis: 'Ofis',
  diger: 'Diğer',
};

export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  yeni: 'Yeni',
  gorusuldu: 'Görüşüldü',
  portfoy_gonderildi: 'Portföy Gönderildi',
  daire_gosterildi: 'Daire Gösterildi',
  teklif_verdi: 'Teklif Verdi',
  satis_tamamlandi: 'Satış Tamamlandı',
  beklemede: 'Beklemede',
};

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
  daire_gosterimi: 'Daire Gösterimi',
  musteri_aramasi: 'Müşteri Araması',
  tapu_randevusu: 'Tapu Randevusu',
  fotograf_cekimi: 'Fotoğraf Çekimi',
  yetki_bitisi: 'Yetki Sözleşmesi Bitişi',
  fiyat_guncelleme: 'Fiyat Güncelleme',
  mulk_sahibi_gorusmesi: 'Mülk Sahibi Görüşmesi',
  ozel_gorev: 'Özel Görev',
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  TRY: '₺',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export const DEFAULT_DASHBOARD_SECTIONS: DashboardSectionConfig[] = [
  { id: 'appointments', label: 'Bugünkü Randevular', visible: true },
  { id: 'calls', label: 'Aranması Gereken Müşteriler', visible: true },
  { id: 'drafts', label: 'Yarım Kalan Portföyler', visible: true },
  { id: 'mandates', label: 'Yaklaşan Yetki Bitiş Tarihleri', visible: true },
  { id: 'price_reviews', label: 'Fiyatı Güncellenmesi Gereken İlanlar', visible: true },
  { id: 'matches', label: 'Yeni Müşteri Eşleşmeleri', visible: true },
  { id: 'recent_properties', label: 'Son Eklenen Portföyler', visible: true },
];

export const EMPTY_FILTER_STATE: PropertyFilterState = {
  transactionType: 'all',
  category: 'all',
  status: 'all',
  city: '',
  district: '',
  neighborhood: '',
  roomCount: '',
  minPrice: undefined,
  maxPrice: undefined,
  minSqm: undefined,
  maxSqm: undefined,
  maxBuildingAge: undefined,
  floorNumber: '',
  ownerName: '',
  requiredFeatures: [],
  onlyFavorites: false,
  dateFrom: undefined,
};

export function formatCurrency(amount?: number, currency: CurrencyCode = 'TRY'): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return 'Belirtilmedi';
  const formatted = new Intl.NumberFormat('tr-TR', {
    maximumFractionDigits: 0,
  }).format(amount);
  return `${formatted} ${CURRENCY_SYMBOLS[currency]}`;
}

export function formatCompactPrice(amount?: number, currency: CurrencyCode = 'TRY'): string {
  if (!amount) return 'Fiyat Yok';
  const sym = CURRENCY_SYMBOLS[currency];
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1).replace('.', ',')}M ${sym}`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}B ${sym}`;
  }
  return `${amount} ${sym}`;
}

export function parseNumericInput(raw: string): number | undefined {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return undefined;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function formatInputThousands(val?: number): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '';
  return new Intl.NumberFormat('tr-TR').format(val);
}

/**
 * Generates an automatic room photo checklist based on property category and room count.
 * Supports duplex floor grouping (Alt Kat / Üst Kat).
 */
export function buildDefaultPhotoRooms(
  category: PropertyCategory,
  roomCount?: string
): PhotoRoomGroup[] {
  const mk = (
    id: string,
    name: string,
    floorLevel: PhotoRoomGroup['floorLevel'] = 'genel',
    required = true
  ): PhotoRoomGroup => ({
    id,
    name,
    floorLevel,
    mediaIds: [],
    required,
  });

  if (LAND_CATEGORIES.includes(category)) {
    return [
      mk('parsel_genel', 'Parsel Genel Görünüm'),
      mk('yol_cephe', 'Yol Cephesi ve Ulaşım'),
      mk('cevre', 'Çevre ve Komşu Parseller'),
      mk('manzara', 'Manzara', 'genel', false),
    ];
  }

  if (COMMERCIAL_CATEGORIES.includes(category)) {
    return [
      mk('dis_cephe', 'Dış Cephe ve Tabela Alanı'),
      mk('giris', 'Giriş ve Vitrin'),
      mk('ana_alan', 'Ana Kullanım Alanı'),
      mk('mutfak_wc', 'Mutfak / WC', 'genel', false),
      mk('otopark', 'Otopark / Yükleme Alanı', 'genel', false),
    ];
  }

  const parsedRooms = roomCount ? parseInt(roomCount.split('+')[0] || '2', 10) : 2;
  const bedroomTotal = Number.isFinite(parsedRooms) && parsedRooms > 0 ? Math.min(parsedRooms, 7) : 2;

  if (category === 'dubleks') {
    const altRooms = Math.max(1, Math.floor(bedroomTotal / 2));
    const ustRooms = Math.max(1, bedroomTotal - altRooms);
    const list: PhotoRoomGroup[] = [
      mk('bina_dis', 'Bina Dış Cephe', 'genel'),
      mk('bina_giris', 'Bina Girişi', 'genel'),
      mk('alt_antre', 'Antre / Hol', 'alt_kat'),
      mk('alt_salon', 'Salon', 'alt_kat'),
      mk('alt_mutfak', 'Mutfak', 'alt_kat'),
    ];
    for (let i = 1; i <= altRooms; i++) {
      list.push(mk(`alt_oda_${i}`, i === 1 ? 'Alt Kat Oda 1' : `Alt Kat Oda ${i}`, 'alt_kat'));
    }
    list.push(mk('alt_banyo', 'Alt Kat Banyo', 'alt_kat'));
    list.push(mk('alt_balkon', 'Alt Kat Balkon', 'alt_kat', false));

    list.push(mk('ust_hol', 'Üst Kat Hol / Merdiven', 'ust_kat'));
    list.push(mk('ust_yatak', 'Ebeveyn Yatak Odası', 'ust_kat'));
    for (let i = 2; i <= ustRooms; i++) {
      list.push(mk(`ust_oda_${i}`, `Üst Kat Oda ${i}`, 'ust_kat'));
    }
    list.push(mk('ust_banyo', 'Üst Kat Banyo / Ebeveyn', 'ust_kat'));
    list.push(mk('ust_teras', 'Teras', 'ust_kat'));
    list.push(mk('manzara', 'Manzara', 'genel', false));
    list.push(mk('otopark', 'Otopark', 'genel', false));
    return list;
  }

  // Standard Residential (Daire, Rezidans, Villa, Müstakil Ev)
  const list: PhotoRoomGroup[] = [
    mk('bina_dis', 'Bina Dış Cephe'),
    mk('bina_giris', 'Bina Girişi'),
    mk('antre', 'Antre'),
    mk('salon', 'Salon'),
    mk('mutfak', 'Mutfak'),
  ];

  if (bedroomTotal >= 1) {
    list.push(mk('yatak_odasi', 'Yatak Odası'));
  }
  for (let i = 1; i < bedroomTotal; i++) {
    list.push(mk(`oda_${i}`, `Oda ${i}`));
  }

  list.push(mk('banyo', 'Banyo'));
  if (bedroomTotal >= 3 || category === 'villa' || category === 'mustakil_ev') {
    list.push(mk('ebeveyn_banyo', 'Ebeveyn Banyosu', 'genel', false));
  }
  list.push(mk('balkon', 'Balkon', 'genel', false));
  if (category === 'villa' || category === 'mustakil_ev') {
    list.push(mk('bahce', 'Bahçe / Havuz', 'genel', false));
  }
  list.push(mk('manzara', 'Manzara', 'genel', false));
  list.push(mk('otopark', 'Otopark', 'genel', false));
  return list;
}

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generatePortfolioNo(_existingCount: number): string {
  const year = new Date().getFullYear();
  const seq = secureUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
  return `MP-${year}-${seq}`;
}

/**
 * Formats Turkish or international phone numbers into valid wa.me digits (e.g. 0532... -> 90532...).
 */
export function formatWhatsAppPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('90') && digits.length >= 12) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `9${digits}`;
  if (digits.length === 10 && digits.startsWith('5')) return `90${digits}`;
  return digits;
}

/**
 * Returns local-timezone YYYY-MM-DD string so dates in UTC+3 never shift to previous day.
 */
export function toLocalDateKey(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

