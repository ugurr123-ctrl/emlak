export type PropertyCategory =
  | 'daire'
  | 'dubleks'
  | 'villa'
  | 'mustakil_ev'
  | 'rezidans'
  | 'arsa'
  | 'tarla'
  | 'dukkan'
  | 'ofis'
  | 'depo'
  | 'bina'
  | 'diger';

export type TransactionType =
  | 'satilik'
  | 'kiralik'
  | 'devren_satilik'
  | 'devren_kiralik';

export type PropertyStatus =
  | 'taslak'
  | 'aktif'
  | 'rezerve'
  | 'kapora_alindi'
  | 'satildi'
  | 'kiralandi'
  | 'pasif'
  | 'arsiv';

export type CurrencyCode = 'TRY' | 'USD' | 'EUR' | 'GBP';

export type FeatureState = 'yes' | 'no' | 'unknown';

export type DeedStatus =
  | 'kat_mulkiyeti'
  | 'kat_irtifaki'
  | 'hisseli_tapu'
  | 'mustakil_tapulu'
  | 'arsa_tapulu'
  | 'bilinmiyor';

export type UsageStatus = 'bos' | 'kiracili' | 'mulk_sahibi' | 'bilinmiyor';

export type HeatingType =
  | 'kombi_dogalgaz'
  | 'yerden_isitma'
  | 'merkezi_payolcer'
  | 'merkezi'
  | 'klima'
  | 'soba'
  | 'yok'
  | 'bilinmiyor';

export type KitchenType = 'kapali' | 'amerikan' | 'acik' | 'cift_mutfak' | 'yok' | 'bilinmiyor';

export interface PriceHistoryEntry {
  id: string;
  price: number;
  currency: CurrencyCode;
  date: string; // ISO
  note?: string;
}

export interface PhotoRoomGroup {
  id: string;
  name: string;
  floorLevel?: 'alt_kat' | 'ust_kat' | 'genel';
  mediaIds: string[];
  required?: boolean;
}

export interface PropertyDocument {
  id: string;
  mediaId: string;
  name: string;
  mimeType: string;
  size: number;
  category: 'tapu' | 'yetki_sozlesmesi' | 'iskan' | 'diger';
  uploadedAt: string;
}

export interface PropertyLocation {
  lat?: number;
  lng?: number;
  city: string;
  district: string;
  neighborhood: string;
  street: string;
  avenue?: string;
  buildingNo?: string;
  apartmentNo?: string;
  siteName?: string;
  blockName?: string;
  fullAddress: string;
  isExactPrivate: boolean;
}

export interface PropertyPricing {
  listingPrice?: number;
  ownerAskingPrice?: number;
  minimumSalePrice?: number;
  actualSalePrice?: number;
  currency: CurrencyCode;
  negotiable: 'evet' | 'hayir' | 'sinirli' | 'bilinmiyor';
  commissionRate?: string;
  realizedCommission?: number;
  estimatedRent?: number;
  currentRent?: number;
  priceHistory: PriceHistoryEntry[];
  lastPriceReviewAt?: string;
}

export interface PropertyDeedInfo {
  deedStatus: DeedStatus;
  occupancyPermit: 'var' | 'yok' | 'basvuruldu' | 'bilinmiyor';
  creditEligible: 'evet' | 'hayir' | 'bilinmiyor';
  ada?: string;
  parsel?: string;
  independentSection?: string;
  zoningStatus?: string; // imar durumu
  documents: PropertyDocument[];
  privateDeedNotes?: string;
}

export interface PropertyRecord {
  id: string;
  agencyId: string;
  advisorId: string;
  /** Server-verified account that first added this shared portfolio. */
  createdByAccountId?: string;
  createdByEmail?: string;
  createdByName?: string;
  portfolioNo: string; // e.g., MP-2026-1001
  title: string;
  category: PropertyCategory;
  transactionType: TransactionType;
  status: PropertyStatus;
  isFavorite: boolean;
  isDemo?: boolean;

  location: PropertyLocation;

  // Step 3: Core specs
  roomCount?: string; // e.g., "3+1"
  livingRoomCount?: number;
  grossSqm?: number;
  netSqm?: number;
  buildingAge?: number;
  floorNumber?: string;
  totalFloors?: number;
  bathroomCount?: number;
  wcCount?: number;
  balconyCount?: number;
  hasTerrace?: FeatureState;
  kitchenType?: KitchenType;
  heatingType?: HeatingType;
  usageStatus?: UsageStatus;
  furnished?: FeatureState;
  facade?: string[]; // Kuzey, Güney, Doğu, Batı
  viewTypes?: string[]; // Deniz, Doğa, Şehir, Orman, Önü Açık
  dues?: number; // Aidat
  inSite?: FeatureState;

  // Step 4: Features (yes / no / unknown)
  features: Record<string, FeatureState>;
  customFeatures: string[];

  // Step 5: Media & Room groups
  photoRooms: PhotoRoomGroup[];
  coverMediaId?: string;
  videoMediaIds: string[];

  // Step 6: Pricing & Owner
  pricing: PropertyPricing;
  ownerId?: string;
  ownerName?: string;
  ownerPhone?: string;
  ownerAltPhone?: string;
  ownerNotes?: string;
  mandateStartDate?: string;
  mandateEndDate?: string;
  keyLocation?: string;

  // Step 7: Deed
  deed: PropertyDeedInfo;

  // Notes & generated content
  shortNote?: string;
  privateNotes?: string;
  savedListingDescription?: string;

  // Archive / lifecycle
  soldOrRentedAt?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string; // Soft delete for Trash
}

export interface OwnerRecord {
  id: string;
  agencyId: string;
  fullName: string;
  phone: string;
  altPhone?: string;
  email?: string;
  notes?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type CustomerType = 'alici' | 'kiraci' | 'mulk_sahibi' | 'yatirimci' | 'is_ortagi';

export type CustomerSource =
  | 'instagram'
  | 'whatsapp'
  | 'telefon'
  | 'sahibinden'
  | 'referans'
  | 'ofis'
  | 'diger';

export type CustomerStatus =
  | 'yeni'
  | 'gorusuldu'
  | 'portfoy_gonderildi'
  | 'daire_gosterildi'
  | 'teklif_verdi'
  | 'satis_tamamlandi'
  | 'beklemede';

export interface CommunicationLog {
  id: string;
  date: string;
  channel: 'telefon' | 'whatsapp' | 'yuz_yuze' | 'gosterim' | 'not';
  summary: string;
  propertyId?: string;
}

export interface CustomerPropertyInteraction {
  propertyId: string;
  sentAt?: string;
  reaction?: 'liked' | 'rejected' | 'pending';
  note?: string;
}

export interface CustomerRecord {
  id: string;
  agencyId: string;
  advisorId: string;
  fullName: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  source: CustomerSource;
  status: CustomerStatus;
  isDemo?: boolean;

  // Criteria
  transactionPreference: TransactionType;
  minBudget?: number;
  maxBudget?: number;
  currency: CurrencyCode;
  desiredRegions: string[]; // cities / districts / neighborhoods
  desiredCategories: PropertyCategory[];
  desiredRooms: string[];
  minSqm?: number;
  maxSqm?: number;
  floorPreference?: string;
  mandatoryFeatures: string[];
  preferredFeatures: string[];

  // Follow-up
  notes?: string;
  lastContactDate?: string;
  nextCallDate?: string;
  communications: CommunicationLog[];
  propertyInteractions: Record<string, CustomerPropertyInteraction>;

  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type AppointmentType =
  | 'daire_gosterimi'
  | 'musteri_aramasi'
  | 'tapu_randevusu'
  | 'fotograf_cekimi'
  | 'yetki_bitisi'
  | 'fiyat_guncelleme'
  | 'mulk_sahibi_gorusmesi'
  | 'ozel_gorev';

export interface AppointmentRecord {
  id: string;
  agencyId: string;
  advisorId: string;
  title: string;
  type: AppointmentType;
  dateTime: string; // ISO
  durationMinutes: number;
  propertyId?: string;
  customerId?: string;
  locationNote?: string;
  notes?: string;
  completed: boolean;
  reminderMinutesBefore?: number;
  notified?: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface QuickNoteRecord {
  id: string;
  agencyId: string;
  content: string;
  propertyId?: string;
  customerId?: string;
  createdAt: string;
  deletedAt?: string;
}

export interface MediaAssetRecord {
  id: string;
  agencyId: string;
  propertyId: string;
  kind: 'photo' | 'video' | 'document' | 'logo' | 'avatar';
  fileName: string;
  mimeType: string;
  size: number;
  originalBlob: Blob;
  thumbnailBlob?: Blob;
  createdAt: string;
}

export interface SavedFilterRecord {
  id: string;
  agencyId: string;
  name: string;
  query: string;
  filters: PropertyFilterState;
  createdAt: string;
}

export interface PropertyFilterState {
  createdByAccountId?: string; // empty/all or specific account, unknown sentinel for legacy

  transactionType: TransactionType | 'all';
  category: PropertyCategory | 'all';
  status: PropertyStatus | 'all';
  city: string;
  district: string;
  neighborhood: string;
  roomCount: string;
  minPrice?: number;
  maxPrice?: number;
  minSqm?: number;
  maxSqm?: number;
  maxBuildingAge?: number;
  floorNumber: string;
  ownerName: string;
  requiredFeatures: string[];
  onlyFavorites: boolean;
  dateFrom?: string;
}

export interface PropertyDraftRecord {
  id: string;
  agencyId: string;
  mode: 'quick' | 'detailed';
  currentStep: number;
  data: Partial<PropertyRecord>;
  updatedAt: string;
}

export type SubscriptionPlan = 'ucretsiz' | 'profesyonel' | 'ofis' | 'kurumsal';
export type UserRole = 'firma_sahibi' | 'yonetici' | 'danisman' | 'asistan';

export interface DashboardSectionConfig {
  id:
    | 'appointments'
    | 'calls'
    | 'drafts'
    | 'mandates'
    | 'price_reviews'
    | 'matches'
    | 'recent_properties';
  label: string;
  visible: boolean;
}

export interface AgencyProfile {
  id: string;
  agencyName: string;
  advisorName: string;
  advisorTitle: string;
  phone: string;
  email: string;
  address: string;
  primaryColor: string;
  secondaryColor: string;
  logoMediaId?: string;
  avatarMediaId?: string;
  plan: SubscriptionPlan;
  role: UserRole;
  defaultCurrency: CurrencyCode;
  listingSignature: string;
  pinLockEnabled: boolean;
  pinCodeHash?: string; // SHA-256 hash of 4-digit PIN
  dashboardSections: DashboardSectionConfig[];
  theme: 'light' | 'dark';
  updatedAt: string;
}

export interface SyncQueueItem {
  id: string;
  agencyId: string;
  entity: string;
  entityId: string;
  action: 'upsert' | 'delete';
  timestamp: string;
  synced: boolean;
}

export interface MatchResult {
  property: PropertyRecord;
  customer: CustomerRecord;
  score: number; // 0..100
  isExactMandatoryMatch: boolean;
  matchedReasons: string[];
  missingReasons: string[];
  alreadySent: boolean;
  reaction?: 'liked' | 'rejected' | 'pending';
}

export type MainTab = 'home' | 'portfolios' | 'customers' | 'menu';
export type MenuSubView =
  | 'hub'
  | 'map'
  | 'calendar'
  | 'analytics'
  | 'export'
  | 'trash'
  | 'agency'
  | 'security'
  | 'notes'
  | 'plans';
