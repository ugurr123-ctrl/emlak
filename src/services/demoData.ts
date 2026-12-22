import { buildDefaultPhotoRooms, generateId } from '../constants/catalog';
import { getDb, saveMediaAsset } from '../db/indexedDb';
import {
  AppointmentRecord,
  CustomerRecord,
  OwnerRecord,
  PropertyRecord,
} from '../types/crm';

/**
 * Generates a crisp architectural cover illustration Blob on an offscreen canvas
 * so opt-in demo properties have real binary media stored in IndexedDB (never external URLs).
 */
async function createArchitecturalCardBlob(
  palette: [string, string, string],
  title: string,
  subtitle: string
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 960, 640);
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(1, palette[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 640);

  // Architectural geometric silhouette
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(110, 150, 290, 490);
  ctx.fillRect(420, 90, 250, 550);
  ctx.fillRect(690, 210, 190, 430);

  // Subtle window grid
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillRect(145 + col * 78, 195 + row * 68, 48, 36);
    }
  }
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillRect(450 + col * 68, 130 + row * 68, 42, 34);
    }
  }

  // Accent bar
  ctx.fillStyle = palette[2];
  ctx.fillRect(72, 480, 76, 6);

  // Typography
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(title, 72, 535);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '500 24px sans-serif';
  ctx.fillText(subtitle, 72, 575);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || new Blob()), 'image/jpeg', 0.88);
  });
}

/**
 * Explicitly opt-in demo loader (tagged with isDemo: true so it is strictly separated
 * from user records and removable with 1 click).
 */
export async function seedOptInDemoData(agencyId: string): Promise<void> {
  const db = await getDb();
  const now = new Date();
  const iso = (daysOffset: number, hours = 10) => {
    const d = new Date(now);
    d.setDate(d.getDate() + daysOffset);
    d.setHours(hours, 0, 0, 0);
    return d.toISOString();
  };

  // Owners
  const owner1: OwnerRecord = {
    id: generateId('owner'),
    agencyId,
    fullName: 'Mehmet Yılmaz (Örnek)',
    phone: '0532 411 22 33',
    notes: 'Hafta içi 18:00 sonrası aranmak istiyor.',
    isDemo: true,
    createdAt: iso(-40),
    updatedAt: iso(-40),
  };
  const owner2: OwnerRecord = {
    id: generateId('owner'),
    agencyId,
    fullName: 'Selin Aksoy (Örnek)',
    phone: '0533 890 44 10',
    notes: 'Tapu hazır, takas düşünmüyor.',
    isDemo: true,
    createdAt: iso(-25),
    updatedAt: iso(-25),
  };
  await db.put('owners', owner1);
  await db.put('owners', owner2);

  // Properties with real binary Blob covers
  const p1Id = generateId('prop');
  const p2Id = generateId('prop');
  const p3Id = generateId('prop');
  const p4Id = generateId('prop');

  const blob1 = await createArchitecturalCardBlob(
    ['#122B40', '#1E4361', '#167D70'],
    'Darıca Bayramoğlu · 3+1',
    'Örnek Portföy · Deniz Manzaralı Daire'
  );
  const blob2 = await createArchitecturalCardBlob(
    ['#167D70', '#0F524A', '#F59E0B'],
    'Kadıköy Suadiye · 2+1',
    'Örnek Portföy · Kiralık Rezidans'
  );
  const blob3 = await createArchitecturalCardBlob(
    ['#1E293B', '#334155', '#16A34A'],
    'Ataşehir Barbaros · 4+1',
    'Örnek Portföy · Satılık Dubleks'
  );
  const blob4 = await createArchitecturalCardBlob(
    ['#0F2937', '#1C4B47', '#38BDF8'],
    'Gebze Merkez · 3+1',
    'Örnek Arşiv · Satışı Tamamlanan Daire'
  );

  const m1 = await saveMediaAsset({
    agencyId,
    propertyId: p1Id,
    kind: 'photo',
    file: blob1,
    fileName: 'salon_ornek.jpg',
    mimeType: 'image/jpeg',
  });
  const m2 = await saveMediaAsset({
    agencyId,
    propertyId: p2Id,
    kind: 'photo',
    file: blob2,
    fileName: 'rezidans_ornek.jpg',
    mimeType: 'image/jpeg',
  });
  const m3 = await saveMediaAsset({
    agencyId,
    propertyId: p3Id,
    kind: 'photo',
    file: blob3,
    fileName: 'dubleks_ornek.jpg',
    mimeType: 'image/jpeg',
  });
  const m4 = await saveMediaAsset({
    agencyId,
    propertyId: p4Id,
    kind: 'photo',
    file: blob4,
    fileName: 'arsiv_ornek.jpg',
    mimeType: 'image/jpeg',
  });

  const rooms1 = buildDefaultPhotoRooms('daire', '3+1');
  rooms1[3].mediaIds = [m1.id];

  const rooms2 = buildDefaultPhotoRooms('rezidans', '2+1');
  rooms2[3].mediaIds = [m2.id];

  const rooms3 = buildDefaultPhotoRooms('dubleks', '4+1');
  rooms3[3].mediaIds = [m3.id];

  const rooms4 = buildDefaultPhotoRooms('daire', '3+1');
  rooms4[3].mediaIds = [m4.id];

  const properties: PropertyRecord[] = [
    {
      id: p1Id,
      agencyId,
      advisorId: 'advisor_1',
      portfolioNo: 'MP-2026-1001',
      title: 'Darıca Bayramoğlu Deniz Manzaralı 3+1 Site İçi Daire',
      category: 'daire',
      transactionType: 'satilik',
      status: 'aktif',
      isFavorite: true,
      isDemo: true,
      location: {
        lat: 40.7689,
        lng: 29.3665,
        city: 'Kocaeli',
        district: 'Darıca',
        neighborhood: 'Bayramoğlu',
        street: 'Fatih Sultan Mehmet Cd.',
        siteName: 'Mavi Kıyı Sitesi',
        blockName: 'B Blok',
        fullAddress: 'Bayramoğlu Mah. Fatih Sultan Mehmet Cd. Mavi Kıyı Sitesi B Blok No:14/8 Darıca/Kocaeli',
        isExactPrivate: true,
      },
      roomCount: '3+1',
      livingRoomCount: 1,
      grossSqm: 145,
      netSqm: 122,
      buildingAge: 4,
      floorNumber: '4',
      totalFloors: 6,
      bathroomCount: 2,
      wcCount: 2,
      balconyCount: 2,
      hasTerrace: 'no',
      kitchenType: 'kapali',
      heatingType: 'yerden_isitma',
      usageStatus: 'bos',
      furnished: 'no',
      facade: ['Güney', 'Batı'],
      viewTypes: ['Deniz', 'Önü Açık'],
      dues: 1850,
      inSite: 'yes',
      features: {
        'Yerden Isıtma': 'yes',
        'Ankastre Mutfak': 'yes',
        'Ebeveyn Banyosu': 'yes',
        Asansör: 'yes',
        'Kapalı Otopark': 'yes',
        Güvenlik: 'yes',
        Sahil: 'yes',
        Deniz: 'yes',
        Marmaray: 'yes',
      },
      customFeatures: ['Elektrikli Panjur'],
      photoRooms: rooms1,
      coverMediaId: m1.id,
      videoMediaIds: [],
      pricing: {
        listingPrice: 7450000,
        ownerAskingPrice: 7250000,
        minimumSalePrice: 7100000,
        currency: 'TRY',
        negotiable: 'sinirli',
        commissionRate: '%2 + %2',
        estimatedRent: 34000,
        priceHistory: [
          { id: generateId('ph'), price: 7750000, currency: 'TRY', date: iso(-45), note: 'İlk kayıt fiyatı' },
          { id: generateId('ph'), price: 7450000, currency: 'TRY', date: iso(-12), note: 'Piyasa güncellemesi' },
        ],
        lastPriceReviewAt: iso(-35),
      },
      ownerId: owner1.id,
      ownerName: owner1.fullName,
      ownerPhone: owner1.phone,
      mandateStartDate: iso(-82),
      mandateEndDate: iso(8),
      keyLocation: 'Ofis Anahtar Panosu #14',
      deed: {
        deedStatus: 'kat_mulkiyeti',
        occupancyPermit: 'var',
        creditEligible: 'evet',
        ada: '412',
        parsel: '18',
        documents: [],
      },
      shortNote: 'Hemen teslim, önü kapanmaz güney-batı cephe.',
      createdAt: iso(-45),
      updatedAt: iso(-2),
    },
    {
      id: p2Id,
      agencyId,
      advisorId: 'advisor_1',
      portfolioNo: 'MP-2026-1002',
      title: 'Kadıköy Suadiye Bağdat Caddesi Yakını 2+1 Kiralık Rezidans',
      category: 'rezidans',
      transactionType: 'kiralik',
      status: 'aktif',
      isFavorite: false,
      isDemo: true,
      location: {
        lat: 40.9628,
        lng: 29.0803,
        city: 'İstanbul',
        district: 'Kadıköy',
        neighborhood: 'Suadiye',
        street: 'Plaj Yolu Sk.',
        siteName: 'Suadiye Park Residence',
        fullAddress: 'Suadiye Mah. Plaj Yolu Sk. No:22/11 Kadıköy/İstanbul',
        isExactPrivate: true,
      },
      roomCount: '2+1',
      livingRoomCount: 1,
      grossSqm: 105,
      netSqm: 86,
      buildingAge: 2,
      floorNumber: '7',
      totalFloors: 12,
      bathroomCount: 1,
      wcCount: 1,
      balconyCount: 1,
      kitchenType: 'amerikan',
      heatingType: 'merkezi_payolcer',
      usageStatus: 'bos',
      furnished: 'yes',
      facade: ['Güney'],
      dues: 3200,
      inSite: 'yes',
      features: {
        'Ankastre Mutfak': 'yes',
        Klima: 'yes',
        Asansör: 'yes',
        'Kapalı Otopark': 'yes',
        Güvenlik: 'yes',
        'Spor Salonu': 'yes',
        Marmaray: 'yes',
        Sahil: 'yes',
      },
      customFeatures: [],
      photoRooms: rooms2,
      coverMediaId: m2.id,
      videoMediaIds: [],
      pricing: {
        listingPrice: 52000,
        ownerAskingPrice: 50000,
        currency: 'TRY',
        negotiable: 'evet',
        commissionRate: '1 Kira + KDV',
        priceHistory: [{ id: generateId('ph'), price: 52000, currency: 'TRY', date: iso(-10), note: 'İlk kayıt' }],
        lastPriceReviewAt: iso(-10),
      },
      ownerId: owner2.id,
      ownerName: owner2.fullName,
      ownerPhone: owner2.phone,
      mandateStartDate: iso(-15),
      mandateEndDate: iso(75),
      keyLocation: 'Mülk Sahibinde',
      deed: {
        deedStatus: 'kat_mulkiyeti',
        occupancyPermit: 'var',
        creditEligible: 'evet',
        documents: [],
      },
      shortNote: 'Kurumsal çalışan kiracı tercih edilmektedir.',
      createdAt: iso(-10),
      updatedAt: iso(-1),
    },
    {
      id: p3Id,
      agencyId,
      advisorId: 'advisor_1',
      portfolioNo: 'MP-2026-1003',
      title: 'Ataşehir Barbaros Teraslı 4+1 Satılık Dubleks',
      category: 'dubleks',
      transactionType: 'satilik',
      status: 'rezerve',
      isFavorite: true,
      isDemo: true,
      location: {
        lat: 40.9923,
        lng: 29.1012,
        city: 'İstanbul',
        district: 'Ataşehir',
        neighborhood: 'Barbaros',
        street: 'Lale Sk.',
        siteName: 'Vadi Konakları',
        fullAddress: 'Barbaros Mah. Lale Sk. Vadi Konakları A Blok No:5/24 Ataşehir/İstanbul',
        isExactPrivate: true,
      },
      roomCount: '4+1',
      livingRoomCount: 1,
      grossSqm: 215,
      netSqm: 180,
      buildingAge: 6,
      floorNumber: '10',
      totalFloors: 10,
      bathroomCount: 3,
      wcCount: 3,
      balconyCount: 2,
      hasTerrace: 'yes',
      kitchenType: 'cift_mutfak',
      heatingType: 'kombi_dogalgaz',
      usageStatus: 'mulk_sahibi',
      furnished: 'no',
      facade: ['Güney', 'Doğu'],
      dues: 2900,
      inSite: 'yes',
      features: {
        'Ebeveyn Banyosu': 'yes',
        'Giyinme Odası': 'yes',
        'Çift Mutfak': 'yes',
        Asansör: 'yes',
        'Kapalı Otopark': 'yes',
        Havuz: 'yes',
        Güvenlik: 'yes',
        Metro: 'yes',
        Şehir: 'yes',
      },
      customFeatures: ['Kış Bahçesi'],
      photoRooms: rooms3,
      coverMediaId: m3.id,
      videoMediaIds: [],
      pricing: {
        listingPrice: 14800000,
        ownerAskingPrice: 14500000,
        minimumSalePrice: 14200000,
        currency: 'TRY',
        negotiable: 'sinirli',
        commissionRate: '%2 + %2',
        estimatedRent: 68000,
        priceHistory: [{ id: generateId('ph'), price: 14800000, currency: 'TRY', date: iso(-22) }],
        lastPriceReviewAt: iso(-22),
      },
      ownerId: owner2.id,
      ownerName: owner2.fullName,
      ownerPhone: owner2.phone,
      mandateStartDate: iso(-22),
      mandateEndDate: iso(68),
      keyLocation: 'Randevu ile gösterim',
      deed: {
        deedStatus: 'kat_mulkiyeti',
        occupancyPermit: 'var',
        creditEligible: 'evet',
        documents: [],
      },
      createdAt: iso(-22),
      updatedAt: iso(-3),
    },
    {
      id: p4Id,
      agencyId,
      advisorId: 'advisor_1',
      portfolioNo: 'MP-2026-0988',
      title: 'Darıca Nenehatun 3+1 Satılık Daire (Tamamlandı)',
      category: 'daire',
      transactionType: 'satilik',
      status: 'satildi',
      isFavorite: false,
      isDemo: true,
      location: {
        lat: 40.7825,
        lng: 29.389,
        city: 'Kocaeli',
        district: 'Darıca',
        neighborhood: 'Nenehatun',
        street: 'Atatürk Cd.',
        fullAddress: 'Nenehatun Mah. Atatürk Cd. Darıca/Kocaeli',
        isExactPrivate: true,
      },
      roomCount: '3+1',
      grossSqm: 130,
      netSqm: 112,
      buildingAge: 7,
      floorNumber: '3',
      totalFloors: 5,
      bathroomCount: 1,
      features: { Asansör: 'yes', 'Açık Otopark': 'yes' },
      customFeatures: [],
      photoRooms: rooms4,
      coverMediaId: m4.id,
      videoMediaIds: [],
      pricing: {
        listingPrice: 5350000,
        actualSalePrice: 5150000,
        realizedCommission: 206000,
        currency: 'TRY',
        negotiable: 'evet',
        priceHistory: [
          { id: generateId('ph'), price: 5600000, currency: 'TRY', date: iso(-78), note: 'İlk fiyat' },
          { id: generateId('ph'), price: 5350000, currency: 'TRY', date: iso(-45), note: 'İndirim' },
        ],
      },
      ownerId: owner1.id,
      ownerName: owner1.fullName,
      ownerPhone: owner1.phone,
      deed: {
        deedStatus: 'kat_mulkiyeti',
        occupancyPermit: 'var',
        creditEligible: 'evet',
        documents: [],
      },
      soldOrRentedAt: iso(-18),
      createdAt: iso(-78),
      updatedAt: iso(-18),
    },
  ];

  for (const p of properties) {
    await db.put('properties', p);
  }

  // Customers
  const c1Id = generateId('cust');
  const c2Id = generateId('cust');
  const customers: CustomerRecord[] = [
    {
      id: c1Id,
      agencyId,
      advisorId: 'advisor_1',
      fullName: 'Burak Demir (Örnek)',
      phone: '0544 321 67 89',
      email: 'burak.demir@ornek.com',
      customerType: 'alici',
      source: 'sahibinden',
      status: 'gorusuldu',
      isDemo: true,
      transactionPreference: 'satilik',
      minBudget: 6000000,
      maxBudget: 8000000,
      currency: 'TRY',
      desiredRegions: ['Darıca', 'Bayramoğlu'],
      desiredCategories: ['daire', 'dubleks'],
      desiredRooms: ['3+1'],
      minSqm: 110,
      floorPreference: 'Ara kat',
      mandatoryFeatures: ['Asansör'],
      preferredFeatures: ['Kapalı Otopark', 'Deniz'],
      notes: 'Kredi ön onayı hazır, ay sonuna kadar karar vermek istiyor.',
      lastContactDate: iso(-3),
      nextCallDate: iso(0, 14),
      communications: [
        {
          id: generateId('log'),
          date: iso(-3, 15),
          channel: 'telefon',
          summary: 'İlk görüşme yapıldı. Darıca Bayramoğlu tarafında 3+1 asansörlü daire arıyor.',
        },
      ],
      propertyInteractions: {},
      createdAt: iso(-5),
      updatedAt: iso(-3),
    },
    {
      id: c2Id,
      agencyId,
      advisorId: 'advisor_1',
      fullName: 'Ece Karahan (Örnek)',
      phone: '0535 771 19 04',
      customerType: 'kiraci',
      source: 'instagram',
      status: 'yeni',
      isDemo: true,
      transactionPreference: 'kiralik',
      minBudget: 40000,
      maxBudget: 60000,
      currency: 'TRY',
      desiredRegions: ['Kadıköy', 'Suadiye'],
      desiredCategories: ['rezidans', 'daire'],
      desiredRooms: ['2+1'],
      minSqm: 80,
      mandatoryFeatures: ['Asansör', 'Güvenlik'],
      preferredFeatures: ['Kapalı Otopark', 'Marmaray'],
      notes: 'Eşyalı ve Marmaray yürüme mesafesinde arıyor.',
      nextCallDate: iso(0, 16),
      communications: [
        {
          id: generateId('log'),
          date: iso(-1, 11),
          channel: 'whatsapp',
          summary: 'Instagram ilanından ulaştı, hafta sonu gösterim talep etti.',
        },
      ],
      propertyInteractions: {},
      createdAt: iso(-1),
      updatedAt: iso(-1),
    },
  ];

  for (const c of customers) {
    await db.put('customers', c);
  }

  // Appointments
  const appointments: AppointmentRecord[] = [
    {
      id: generateId('appt'),
      agencyId,
      advisorId: 'advisor_1',
      title: 'Bayramoğlu 3+1 Daire Gösterimi — Burak Demir',
      type: 'daire_gosterimi',
      dateTime: iso(0, 14),
      durationMinutes: 45,
      propertyId: p1Id,
      customerId: c1Id,
      locationNote: 'Mavi Kıyı Sitesi B Blok önü',
      notes: 'Anahtar ofisten alınacak (#14).',
      completed: false,
      reminderMinutesBefore: 30,
      isDemo: true,
      createdAt: iso(-1),
      updatedAt: iso(-1),
    },
    {
      id: generateId('appt'),
      agencyId,
      advisorId: 'advisor_1',
      title: 'Suadiye Kiralık Rezidans Görüşmesi — Ece Karahan',
      type: 'musteri_aramasi',
      dateTime: iso(0, 16),
      durationMinutes: 20,
      propertyId: p2Id,
      customerId: c2Id,
      completed: false,
      reminderMinutesBefore: 15,
      isDemo: true,
      createdAt: iso(-1),
      updatedAt: iso(-1),
    },
    {
      id: generateId('appt'),
      agencyId,
      advisorId: 'advisor_1',
      title: 'Yetki Sözleşmesi Yenileme Görüşmesi — Mehmet Yılmaz',
      type: 'yetki_bitisi',
      dateTime: iso(3, 11),
      durationMinutes: 30,
      propertyId: p1Id,
      completed: false,
      isDemo: true,
      createdAt: iso(-1),
      updatedAt: iso(-1),
    },
  ];

  for (const a of appointments) {
    await db.put('appointments', a);
  }
}

export async function clearDemoData(agencyId: string): Promise<void> {
  const db = await getDb();
  const [props, owners, custs, appts] = await Promise.all([
    db.getAllFromIndex('properties', 'by-agency', agencyId),
    db.getAllFromIndex('owners', 'by-agency', agencyId),
    db.getAllFromIndex('customers', 'by-agency', agencyId),
    db.getAllFromIndex('appointments', 'by-agency', agencyId),
  ]);

  for (const p of props.filter((x) => x.isDemo)) {
    const mediaList = await db.getAllFromIndex('mediaBlobs', 'by-property', p.id);
    for (const m of mediaList) await db.delete('mediaBlobs', m.id);
    await db.delete('properties', p.id);
  }
  for (const o of owners.filter((x) => x.isDemo)) await db.delete('owners', o.id);
  for (const c of custs.filter((x) => x.isDemo)) await db.delete('customers', c.id);
  for (const a of appts.filter((x) => x.isDemo)) await db.delete('appointments', a.id);
}
