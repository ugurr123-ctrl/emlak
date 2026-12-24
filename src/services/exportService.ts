import {shareFile} from './nativePlatform';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import {
  CATEGORY_LABELS,
  DEED_LABELS,
  HEATING_LABELS,
  KITCHEN_LABELS,
  STATUS_LABELS,
  TRANSACTION_LABELS,
  buildDefaultPhotoRooms,
  formatCurrency,
  generatePortfolioNo,
  generateId,
  toLocalDateKey,
} from '../constants/catalog';
import {
  AgencyProfile,
  AppointmentRecord,
  CurrencyCode,
  CustomerRecord,
  OwnerRecord,
  MediaAssetRecord,
  PropertyCategory,
  PropertyDraftRecord,
  PropertyRecord,
  PropertyStatus,
  QuickNoteRecord,
  SavedFilterRecord,
  TransactionType,
} from '../types/crm';
import { blobToDataUrl, getDb, getMediaAsset, decodeStoredMedia, encodeMediaForStorage, type StoredMediaAsset } from '../db/indexedDb';

export interface SharePrivacyOptions {
  includePhotos: boolean;
  includePrice: boolean;
  includeDescription: boolean;
  includeFeatures: boolean;
  locationMode: 'approximate' | 'exact' | 'none';
  includeAgencyBranding: boolean;
  photoQuality: 'optimized' | 'original';
  customDescription?: string;
}

export const DEFAULT_SHARE_OPTIONS: SharePrivacyOptions = {
  includePhotos: true,
  includePrice: true,
  includeDescription: true,
  includeFeatures: true,
  locationMode: 'approximate',
  includeAgencyBranding: true,
  photoQuality: 'optimized',
};

// Keep internal notes and unchecked fields out of customer-facing text.
export function buildShareDescription(property: PropertyRecord, options: SharePrivacyOptions): string {
  const details = [property.roomCount, property.netSqm ? `${property.netSqm} m² net` : property.grossSqm ? `${property.grossSqm} m² brüt` : '', property.floorNumber ? `Kat: ${property.floorNumber}` : ''].filter(Boolean);
  const lines = [details.join(' · ')];
  if (options.includeFeatures) {
    const features = [...Object.entries(property.features).filter(([,v]) => v === 'yes').map(([k]) => k), ...property.customFeatures];
    if (features.length) lines.push(`Özellikler: ${features.join(', ')}`);
  }
  return lines.filter(Boolean).join('\n');
}

export function buildShareTitle(property: PropertyRecord, options: SharePrivacyOptions): string {
  const location = options.locationMode === 'none' ? [] : [property.location.district, property.location.neighborhood];
  return [...location, property.roomCount, TRANSACTION_LABELS[property.transactionType], CATEGORY_LABELS[property.category]].filter(Boolean).join(' ');
}

async function triggerDownload(blob: Blob, filename: string) {await shareFile(blob, filename);}

/**
 * Transliterates Turkish chars safely for built-in jsPDF Helvetica font to prevent garbled glyphs.
 */
function pdfSafe(text: string): string {
  return text
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'U')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'C')
    .replace(/₺/g, 'TL')
    .replace(/·/g, '|');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [18, 43, 64];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function detectPdfImageFormat(dataUrl: string): 'PNG' | 'WEBP' | 'JPEG' {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

/**
 * Generates a branded PDF presentation respecting all privacy settings.
 * Sensitive owner data, minimum sale price, commission, private notes, deed docs, key location
 * are NEVER included in client-facing PDFs.
 */
export async function exportPropertyPresentationPdf(
  property: PropertyRecord,
  agency: AgencyProfile,
  options: SharePrivacyOptions = DEFAULT_SHARE_OPTIONS
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const [pr, pg, pb] = hexToRgb(agency.primaryColor || '#122B40');
  const [sr, sg, sb] = hexToRgb(agency.secondaryColor || '#167D70');

  // Top Brand Header Bar
  doc.setFillColor(pr, pg, pb);
  doc.rect(0, 0, 210, 32, 'F');

  let headerTextX = 16;
  if (options.includeAgencyBranding && agency.logoMediaId) {
    const logoAsset = await getMediaAsset(agency.logoMediaId);
    if (logoAsset) {
      try {
        const dataUrl = await blobToDataUrl(logoAsset.thumbnailBlob || logoAsset.originalBlob);
        doc.addImage(dataUrl, detectPdfImageFormat(dataUrl), 14, 6, 20, 20);
        headerTextX = 38;
      } catch {
        // Ignore logo decode error
      }
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(
    pdfSafe(options.includeAgencyBranding ? agency.agencyName : 'Gayrimenkul Portfoy Sunumu'),
    headerTextX,
    15
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const subHeader = options.includeAgencyBranding
    ? [agency.advisorName, agency.phone, agency.email].filter(Boolean).join(' | ')
    : `Portfoy No: ${property.portfolioNo}`;
  doc.text(pdfSafe(subHeader), headerTextX, 23);

  // Portfolio badge right
  doc.setFontSize(9);
  doc.text(pdfSafe(property.portfolioNo), 194, 15, { align: 'right' });

  let y = 42;

  // Title & Price
  doc.setTextColor(24, 34, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  const titleLines = doc.splitTextToSize(pdfSafe(buildShareTitle(property, options)), 125);
  doc.text(titleLines, 16, y);

  if (options.includePrice && property.pricing.listingPrice) {
    doc.setTextColor(sr, sg, sb);
    doc.setFontSize(15);
    doc.text(
      pdfSafe(formatCurrency(property.pricing.listingPrice, property.pricing.currency)),
      194,
      y,
      { align: 'right' }
    );
  }
  y += titleLines.length * 6.5 + 3;

  // Location line (strictly honoring approximate vs exact privacy)
  if (options.locationMode !== 'none') {
    doc.setTextColor(113, 128, 150);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const locText =
      options.locationMode === 'exact' && property.location.fullAddress
        ? property.location.fullAddress
        : [property.location.city, property.location.district, property.location.neighborhood]
            .filter(Boolean)
            .join(' / ') || 'Yaklasik Konum Paylasimi';
    doc.text(pdfSafe(`Konum: ${locText}`), 16, y);
    y += 8;
  }

  // Cover & Gallery Photos
  if (options.includePhotos) {
    const allMediaIds = [
      ...(property.coverMediaId ? [property.coverMediaId] : []),
      ...property.photoRooms.flatMap((r) => r.mediaIds).filter((id) => id !== property.coverMediaId),
    ].slice(0, 4);

    if (allMediaIds.length > 0) {
      const firstAsset = await getMediaAsset(allMediaIds[0]);
      if (firstAsset) {
        try {
          const blob =
            options.photoQuality === 'original'
              ? firstAsset.originalBlob
              : firstAsset.thumbnailBlob || firstAsset.originalBlob;
          const dataUrl = await blobToDataUrl(blob);
          doc.addImage(dataUrl, detectPdfImageFormat(dataUrl), 16, y, 178, 86);
          y += 92;
        } catch {
          // ignore
        }
      }
      if (allMediaIds.length > 1) {
        const subIds = allMediaIds.slice(1, 4);
        const w = 57;
        for (let i = 0; i < subIds.length; i++) {
          const asset = await getMediaAsset(subIds[i]);
          if (asset) {
            try {
              const dataUrl = await blobToDataUrl(asset.thumbnailBlob || asset.originalBlob);
              doc.addImage(dataUrl, detectPdfImageFormat(dataUrl), 16 + i * (w + 3.5), y, w, 36);
            } catch {
              // ignore
            }
          }
        }
        y += 42;
      }
    }
  }

  // Specs Table
  doc.setDrawColor(226, 232, 240);
  doc.line(16, y, 194, y);
  y += 7;

  doc.setTextColor(pr, pg, pb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Temel Ozellikler', 16, y);
  y += 6;

  const specs: [string, string][] = [
    ['Islem / Tip', `${TRANSACTION_LABELS[property.transactionType]} ${CATEGORY_LABELS[property.category]}`],
  ];
  if (property.roomCount) specs.push(['Oda Sayisi', property.roomCount]);
  if (property.grossSqm) specs.push(['Brut Alan', `${property.grossSqm} m2`]);
  if (property.netSqm) specs.push(['Net Alan', `${property.netSqm} m2`]);
  if (property.floorNumber) {
    specs.push([
      'Kat',
      `${property.floorNumber}${property.totalFloors ? ` / ${property.totalFloors}` : ''}`,
    ]);
  }
  if (property.buildingAge !== undefined) specs.push(['Bina Yasi', String(property.buildingAge)]);
  if (options.includeFeatures && property.heatingType && property.heatingType !== 'bilinmiyor') {
    specs.push(['Isitma', HEATING_LABELS[property.heatingType]]);
  }
  if (options.includeFeatures && property.kitchenType && property.kitchenType !== 'bilinmiyor') {
    specs.push(['Mutfak', KITCHEN_LABELS[property.kitchenType]]);
  }
  if (options.includeFeatures && property.deed.deedStatus && property.deed.deedStatus !== 'bilinmiyor') {
    specs.push(['Tapu', DEED_LABELS[property.deed.deedStatus]]);
  }
  if (options.includeFeatures && property.deed.creditEligible === 'evet') specs.push(['Kredi', 'Uygun']);

  doc.setFontSize(9.5);
  for (let i = 0; i < specs.length; i += 2) {
    if (y > 268) {
      doc.addPage();
      y = 20;
    }
    const [k1, v1] = specs[i];
    doc.setTextColor(113, 128, 150);
    doc.setFont('helvetica', 'normal');
    doc.text(pdfSafe(k1), 16, y);
    doc.setTextColor(24, 34, 48);
    doc.setFont('helvetica', 'bold');
    doc.text(pdfSafe(v1), 50, y);

    if (specs[i + 1]) {
      const [k2, v2] = specs[i + 1];
      doc.setTextColor(113, 128, 150);
      doc.setFont('helvetica', 'normal');
      doc.text(pdfSafe(k2), 108, y);
      doc.setTextColor(24, 34, 48);
      doc.setFont('helvetica', 'bold');
      doc.text(pdfSafe(v2), 142, y);
    }
    y += 6.5;
  }

  // Confirmed features
  if (options.includeFeatures) {
    const confirmed = [
      ...Object.entries(property.features)
        .filter(([, v]) => v === 'yes')
        .map(([k]) => k),
      ...property.customFeatures,
    ];
    if (confirmed.length > 0) {
      y += 4;
      if (y > 260) {
        doc.addPage();
        y = 20;
      }
      doc.setTextColor(pr, pg, pb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('One Cikan Ozellikler', 16, y);
      y += 5.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(24, 34, 48);
      const featLines = doc.splitTextToSize(pdfSafe(confirmed.join('  |  ')), 178);
      doc.text(featLines, 16, y);
      y += featLines.length * 5 + 4;
    }
  }

  // Description
  if (options.includeDescription) {
    const desc = buildShareDescription(property, options);
    if (desc) {
      if (y > 245) {
        doc.addPage();
        y = 20;
      }
      doc.setTextColor(pr, pg, pb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('Aciklama', 16, y);
      y += 5.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(24, 34, 48);
      const lines: string[] = doc.splitTextToSize(pdfSafe(desc), 178);
      for (const line of lines) {
        if (y > 276) {
          doc.addPage();
          y = 20;
        }
        doc.text(line, 16, y);
        y += 5;
      }
    }
  }

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(113, 128, 150);
  doc.text(
    pdfSafe(`${options.includeAgencyBranding ? agency.agencyName + ' - ' : ''}Olusturulma: ${new Date().toLocaleDateString('tr-TR')}`),
    16,
    288
  );

  await triggerDownload(doc.output('blob'),`${property.portfolioNo}_Sunum.pdf`);
}

/**
 * Exports all photos of a property grouped in room folders inside a ZIP archive.
 */
/** Preserve the actual media extension and avoid filename collisions. */
function photoExtension(blob:Blob,asset:MediaAssetRecord):string{
  const types:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif','image/gif':'gif','image/avif':'avif','image/tiff':'tiff','image/bmp':'bmp'};
  const ext=types[blob.type]||types[asset.mimeType];if(ext)return ext;
  const fromName=asset.fileName.match(/\.([a-z0-9]{1,6})$/i)?.[1];return fromName||'img';
}
export async function buildPropertyPhotosZip(property:PropertyRecord,quality:'original'|'optimized'='original',selectedIds?:readonly string[]){
  const zip=new JSZip(),wanted=selectedIds?new Set(selectedIds):null,seen=new Set<string>();let count=0,bytes=0,missing=0;
  for(let i=0;i<property.photoRooms.length;i++){
    const room=property.photoRooms[i];
    const folderName=`${String(i+1).padStart(2,'0')}_${room.name.replace(/[/\\:*?"<>|\x00-\x1f]/g,'-')}`;
    for(let j=0;j<room.mediaIds.length;j++){
      const id=room.mediaIds[j];if(seen.has(id)||wanted&&!wanted.has(id))continue;seen.add(id);
      const asset=await getMediaAsset(id);
      if(!asset||asset.kind!=='photo'||asset.propertyId!==property.id||asset.agencyId!==property.agencyId){missing++;continue;}
      const blob=quality==='original'?asset.originalBlob:asset.thumbnailBlob||asset.originalBlob;
      bytes+=blob.size;if(bytes>200*1024*1024)throw Error('Seçilen fotoğraflar 200 MB sınırını aşıyor. Daha küçük gruplar halinde indirebilirsiniz.');
      // Blob input for the browser, Uint8Array keeps archives interoperable in tests.
      zip.file(`${folderName}/${folderName}_${j+1}.${photoExtension(blob,asset)}`,new Uint8Array(await blob.arrayBuffer()));count++;
    }
  }
  return {count,missing,blob:count?await zip.generateAsync({type:'blob',compression:'STORE'}):null};
}
export async function exportPropertyPhotosZip(property:PropertyRecord,quality:'original'|'optimized'='original',selectedIds?:readonly string[]):Promise<number>{
  const {count,missing,blob}=await buildPropertyPhotosZip(property,quality,selectedIds);
  if(missing)throw Error(`${missing} fotoğraf yerel kasada bulunamadı. Önce eşitlemeyi tamamlayın.`);
  if(blob)await triggerDownload(blob,`${property.portfolioNo}_Fotograflar.zip`);
  return count;
}

/**
 * Exports properties list to CSV with UTF-8 BOM (Excel Turkish compatible)
 */
export async function exportPropertiesCsv(properties: PropertyRecord[]): Promise<void> {
  const headers = [
    'Portföy No',
    'Başlık',
    'Durum',
    'İşlem',
    'Tip',
    'İl',
    'İlçe',
    'Mahalle',
    'Oda',
    'Brüt m²',
    'Net m²',
    'Kat',
    'İlan Fiyatı',
    'Para Birimi',
    'Mülk Sahibi',
    'Telefon',
    'Kayıt Tarihi',
  ];

  const escape = (v: unknown) => {
    const raw = String(v ?? '');
    const s = (/^[\s]*[=+@-]/.test(raw) && typeof v !== 'number' ? "'" + raw : raw).replace(/"/g, '""');
    return `"${s}"`;
  };

  const rows = properties
    .filter((p) => !p.deletedAt)
    .map((p) =>
      [
        p.portfolioNo,
        p.title,
        STATUS_LABELS[p.status],
        TRANSACTION_LABELS[p.transactionType],
        CATEGORY_LABELS[p.category],
        p.location.city,
        p.location.district,
        p.location.neighborhood,
        p.roomCount || '',
        p.grossSqm ?? '',
        p.netSqm ?? '',
        p.floorNumber || '',
        p.pricing.listingPrice ?? '',
        p.pricing.currency,
        p.ownerName || '',
        p.ownerPhone || '',
        new Date(p.createdAt).toLocaleDateString('tr-TR'),
      ]
        .map(escape)
        .join(';')
    );

  const csvContent = '\uFEFF' + [headers.map(escape).join(';'), ...rows].join('\r\n');
  await triggerDownload(
    new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
    `MulkPro_Portfoyler_${toLocalDateKey(new Date())}.csv`
  );
}

/**
 * Exports properties & customers to Excel-readable HTML spreadsheet (.xls)
 */
export async function exportPropertiesExcel(properties: PropertyRecord[]): Promise<void> {
  const active = properties.filter((p) => !p.deletedAt);
  const escapeCell = (value: unknown) => {
    const raw = String(value ?? '');
    const v = typeof value !== 'number' && /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
    return v.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);
  };
  const rowsHtml = active
    .map(
      (p) => `<tr>
      <td>${escapeCell(p.portfolioNo)}</td>
      <td>${escapeCell(p.title)}</td>
      <td>${escapeCell(STATUS_LABELS[p.status])}</td>
      <td>${escapeCell(TRANSACTION_LABELS[p.transactionType])}</td>
      <td>${escapeCell(CATEGORY_LABELS[p.category])}</td>
      <td>${escapeCell(p.location.city)}</td>
      <td>${escapeCell(p.location.district)}</td>
      <td>${escapeCell(p.location.neighborhood)}</td>
      <td>${escapeCell(p.roomCount || '')}</td>
      <td>${escapeCell(p.grossSqm ?? '')}</td>
      <td>${escapeCell(p.netSqm ?? '')}</td>
      <td>${escapeCell(p.pricing.listingPrice ?? '')}</td>
      <td>${escapeCell(p.pricing.currency)}</td>
      <td>${escapeCell(p.ownerName || '')}</td>
      <td>${escapeCell(p.ownerPhone || '')}</td>
    </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8" /></head><body>
    <table border="1">
      <thead>
        <tr>
          <th>Portföy No</th><th>Başlık</th><th>Durum</th><th>İşlem</th><th>Tip</th>
          <th>İl</th><th>İlçe</th><th>Mahalle</th><th>Oda</th><th>Brüt m²</th><th>Net m²</th>
          <th>Fiyat</th><th>Para Birimi</th><th>Mülk Sahibi</th><th>Telefon</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </body></html>`;

  await triggerDownload(
    new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' }),
    `MulkPro_Portfoyler_${toLocalDateKey(new Date())}.xls`
  );
}

/**
 * Creates a full portable JSON backup archive (including agency, properties, owners, customers, appointments, notes)
 */
type BackupMedia = Omit<MediaAssetRecord, 'originalBlob' | 'thumbnailBlob'> & {
  originalData: string;
  thumbnailData?: string;
};
type BackupPayload = {
  version: 1 | 2;
  agencyId: string;
  agency?: AgencyProfile;
  properties?: PropertyRecord[];
  owners?: OwnerRecord[];
  customers?: CustomerRecord[];
  appointments?: AppointmentRecord[];
  quickNotes?: QuickNoteRecord[];
  savedFilters?: SavedFilterRecord[];
  drafts?: PropertyDraftRecord[];
  media?: BackupMedia[];
};

export async function exportFullBackupJson(agencyId: string): Promise<void> {
  const db = await getDb();
  const [agency, properties, owners, customers, appointments, quickNotes, savedFilters, drafts, media] =
    await Promise.all([
      db.get('agencies', agencyId),
      db.getAllFromIndex('properties', 'by-agency', agencyId),
      db.getAllFromIndex('owners', 'by-agency', agencyId),
      db.getAllFromIndex('customers', 'by-agency', agencyId),
      db.getAllFromIndex('appointments', 'by-agency', agencyId),
      db.getAllFromIndex('quickNotes', 'by-agency', agencyId),
      db.getAllFromIndex('savedFilters', 'by-agency', agencyId),
      db.getAllFromIndex('drafts', 'by-agency', agencyId),
      db.getAllFromIndex('mediaBlobs', 'by-agency', agencyId),
    ]);
  const mediaBackup: BackupMedia[] = [];
  for (const stored of media) {
    const {originalBlob,thumbnailBlob,...meta}=decodeStoredMedia(stored);
    mediaBackup.push({...meta, originalData: await blobToDataUrl(originalBlob),
      thumbnailData: thumbnailBlob ? await blobToDataUrl(thumbnailBlob) : undefined});
  }
  const payload: BackupPayload & {exportedAt: string} = {
    version: 2, exportedAt: new Date().toISOString(), agencyId,
    agency, properties, owners, customers, appointments, quickNotes, savedFilters, drafts,
    media: mediaBackup,
  };
  await triggerDownload(new Blob([JSON.stringify(payload)], { type: 'application/json' }),
    `MulkPro_TamYedek_${toLocalDateKey(new Date())}.json`);
}

// Decode only embedded binary data. Never fetch a URL found inside a backup.
function decodeMediaData(value: unknown): Blob {
  if (typeof value !== 'string') throw new Error('Geçersiz medya');
  const match = /^data:([^;,]*);base64,([A-Za-z0-9+/=]*)$/.exec(value);
  if (!match) throw new Error('Geçersiz medya');
  const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
  return new Blob([bytes], {type: match[1] || 'application/octet-stream'});
}

export async function restoreFromBackupJson(
  file: File,
  targetAgencyId: string
): Promise<{ properties: number; customers: number; appointments: number; media: number; legacy: boolean }> {
  const parsed = JSON.parse(await file.text()) as BackupPayload;
  if (!parsed || ![1,2].includes(parsed.version) || typeof parsed.agencyId !== 'string' || !parsed.agencyId) {
    throw new Error('Geçersiz yedek sürümü');
  }
  const stores = ['properties','owners','customers','appointments','quickNotes','savedFilters','drafts'] as const;
  for (const key of stores) {
    const list = parsed[key];
    if (list !== undefined && (!Array.isArray(list) || list.some(r =>
      !r || typeof r.id !== 'string' || r.agencyId !== parsed.agencyId))) throw new Error('Geçersiz kayıt');
  }
  if (!parsed.agency || parsed.agency.id !== parsed.agencyId || typeof parsed.agency.agencyName !== 'string') throw new Error('Geçersiz ofis');
  for (const prop of parsed.properties || []) {
    if (!prop.location || !prop.pricing || !Array.isArray(prop.photoRooms) || !prop.deed ||
      !prop.features || !Array.isArray(prop.customFeatures) || !Array.isArray(prop.pricing.priceHistory))
      throw new Error('Eksik portföy verisi');
  }
  if (parsed.version === 2 && !Array.isArray(parsed.media)) throw new Error('Medya arşivi eksik');
  const media: StoredMediaAsset[] = [];
  for(const m of parsed.media||[]){
    if (!m || typeof m.id !== 'string' || m.agencyId !== parsed.agencyId || typeof m.propertyId !== 'string')
      throw new Error('Geçersiz medya kaydı');
    const {originalData, thumbnailData, ...meta} = m;
    const originalBlob = decodeMediaData(originalData);
    if (originalBlob.size !== meta.size) throw new Error('Medya boyutu uyuşmuyor');
    media.push(await encodeMediaForStorage({...meta, agencyId: targetAgencyId,
      propertyId: meta.propertyId === parsed.agencyId ? targetAgencyId : meta.propertyId,
      originalBlob, thumbnailBlob: thumbnailData ? decodeMediaData(thumbnailData) : undefined}));
  }
  const db = await getDb();
  const tx = db.transaction(['agencies', ...stores, 'mediaBlobs'] as const, 'readwrite');
  try {
    // Reject IDs belonging to another existing office; all-or-nothing restore.
    for (const key of stores) {
      const store = tx.objectStore(key);
      for (const record of parsed[key] || []) {
        const existing = await store.get(record.id);
        if (existing && existing.agencyId !== targetAgencyId) throw new Error('Başka ofise ait kayıt');
      }
    }
    const mediaStore = tx.objectStore('mediaBlobs');
    for (const record of media) {
      const existing = await mediaStore.get(record.id);
      if (existing && existing.agencyId !== targetAgencyId) throw new Error('Başka ofise ait medya');
    }
    await tx.objectStore('agencies').put({...parsed.agency, id: targetAgencyId});
    for (const record of parsed.properties || []) await tx.objectStore('properties').put({...record, agencyId: targetAgencyId});
    for (const record of parsed.owners || []) await tx.objectStore('owners').put({...record, agencyId: targetAgencyId});
    for (const record of parsed.customers || []) await tx.objectStore('customers').put({...record, agencyId: targetAgencyId});
    for (const record of parsed.appointments || []) await tx.objectStore('appointments').put({...record, agencyId: targetAgencyId});
    for (const record of parsed.quickNotes || []) await tx.objectStore('quickNotes').put({...record, agencyId: targetAgencyId});
    for (const record of parsed.savedFilters || []) await tx.objectStore('savedFilters').put({...record, agencyId: targetAgencyId});
    for (const record of parsed.drafts || []) await tx.objectStore('drafts').put({...record, agencyId: targetAgencyId});
    for (const record of media) await mediaStore.put(record);
    await tx.done;
  } catch (error) {
    try { tx.abort(); } catch {}
    await tx.done.catch(() => {});
    throw error;
  }
  return { properties: parsed.properties?.length ?? 0, customers: parsed.customers?.length ?? 0,
    appointments: parsed.appointments?.length ?? 0, media: media.length, legacy: parsed.version === 1 };
}

function splitCsvLine(line: string, sep: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeTr(value: string): string {
  return value.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
}

function parseCategoryFromText(val: string | undefined): PropertyCategory {
  if (!val) return 'daire';
  const norm = normalizeTr(val);
  for (const [key, label] of Object.entries(CATEGORY_LABELS) as [PropertyCategory, string][]) {
    if (norm === key || norm === normalizeTr(label)) return key;
  }
  if (norm.includes('dubleks')) return 'dubleks';
  if (norm.includes('villa')) return 'villa';
  if (norm.includes('arsa')) return 'arsa';
  if (norm.includes('tarla')) return 'tarla';
  if (norm.includes('dükkan') || norm.includes('dukkan') || norm.includes('mağaza')) return 'dukkan';
  if (norm.includes('ofis')) return 'ofis';
  if (norm.includes('depo')) return 'depo';
  if (norm.includes('bina')) return 'bina';
  if (norm.includes('rezidans')) return 'rezidans';
  if (norm.includes('müstakil') || norm.includes('mustakil')) return 'mustakil_ev';
  if (norm.includes('diğer') || norm.includes('diger')) return 'diger';
  return 'daire';
}

function parseStatusFromText(val: string | undefined): PropertyStatus {
  if (!val) return 'aktif';
  const norm = normalizeTr(val);
  for (const [key, label] of Object.entries(STATUS_LABELS) as [PropertyStatus, string][]) {
    if (norm === key || norm === normalizeTr(label)) return key;
  }
  return 'aktif';
}

function parseTransactionFromText(val: string | undefined): TransactionType {
  if (!val) return 'satilik';
  const norm = normalizeTr(val);
  for (const [key, label] of Object.entries(TRANSACTION_LABELS) as [TransactionType, string][]) {
    if (norm === key || norm === normalizeTr(label)) return key;
  }
  if (norm.includes('devren') && norm.includes('kira')) return 'devren_kiralik';
  if (norm.includes('devren')) return 'devren_satilik';
  if (norm.includes('kira')) return 'kiralik';
  return 'satilik';
}

function parseCurrencyFromText(val: string | undefined): CurrencyCode {
  if (!val) return 'TRY';
  const up = val.trim().toUpperCase();
  if (up === 'USD' || up === '$') return 'USD';
  if (up === 'EUR' || up === '€') return 'EUR';
  if (up === 'GBP' || up === '£') return 'GBP';
  return 'TRY';
}

/**
 * Bulk CSV import for properties — header-aware and compatible with exportPropertiesCsv()
 */
export async function importPropertiesFromCsv(
  file: File,
  agencyId: string
): Promise<number> {
  const text = await file.text();
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return 0;

  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = splitCsvLine(lines[0], sep).map(normalizeTr);

  const findCol = (keywords: string[], fallbackIdx: number): number => {
    const exact = headers.findIndex((h) => keywords.includes(h));
    if (exact >= 0) return exact;
    const partial = headers.findIndex((h) =>
      keywords.some((kw) => kw.length >= 3 && h.includes(kw))
    );
    return partial >= 0 ? partial : -1;
  };

  const idxNo = findCol(['portföy no', 'portfoy no', 'kod'], 0);
  const idxTitle = findCol(['başlık', 'baslik', 'title'], 1);
  const idxStatus = findCol(['durum', 'status'], 2);
  const idxTx = findCol(['işlem', 'islem', 'transaction'], 3);
  const idxCat = findCol(['tip', 'kategori', 'category'], 4);
  const idxCity = findCol(['il', 'şehir', 'sehir', 'city'], 5);
  const idxDistrict = findCol(['ilçe', 'ilce', 'district'], 6);
  const idxNeighborhood = findCol(['mahalle', 'neighborhood'], 7);
  const idxRoom = findCol(['oda', 'room'], 8);
  const idxGross = findCol(['brüt', 'brut', 'gross'], 9);
  const idxNet = findCol(['net'], 10);
  const idxFloor = findCol(['kat', 'floor'], 11);
  const idxPrice = findCol(['ilan fiyatı', 'fiyat', 'price'], 12);
  const idxCurrency = findCol(['para birimi', 'döviz', 'currency'], 13);
  const idxOwner = findCol(['mülk sahibi', 'mulk sahibi', 'sahip', 'owner'], 14);
  const idxPhone = findCol(['telefon', 'tel', 'phone'], 15);

  const db = await getDb();
  if (idxTitle < 0 && idxNo < 0) throw new Error('Başlık veya portföy numarası sütunu gerekli');
  const seen = new Set((await db.getAllFromIndex('properties','by-agency',agencyId)).map(p=>p.portfolioNo));
  let imported = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], sep);
    if (cols.length < 2) continue;

    const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : '');
    const now = new Date().toISOString();

    const category = parseCategoryFromText(get(idxCat));
    const status = parseStatusFromText(get(idxStatus));
    const transactionType = parseTransactionFromText(get(idxTx));
    const currency = parseCurrencyFromText(get(idxCurrency));
    const roomCount = get(idxRoom) || undefined;

    const rawPrice = get(idxPrice).replace(/[^\d]/g, '');
    const price = rawPrice ? Number(rawPrice) : undefined;
    const grossSqm = Number(get(idxGross).replace(/[^\d.]/g, '')) || undefined;
    const netSqm = Number(get(idxNet).replace(/[^\d.]/g, '')) || undefined;
    const city = get(idxCity);
    const district = get(idxDistrict);
    const neighborhood = get(idxNeighborhood);

    const portfolioNo = get(idxNo) || generatePortfolioNo(imported);
    if (seen.has(portfolioNo)) continue;
    if (!get(idxTitle) && !get(idxNo)) continue;
    const record: PropertyRecord = {
      id: generateId('prop_imp'),
      agencyId,
      advisorId: 'advisor_1',
      portfolioNo,
      title: get(idxTitle) || `${district || 'Portföy'} ${CATEGORY_LABELS[category]}`,
      status,
      transactionType,
      category,
      isFavorite: false,
      location: {
        city,
        district,
        neighborhood,
        street: '',
        fullAddress: [city, district, neighborhood].filter(Boolean).join(', '),
        isExactPrivate: true,
      },
      roomCount,
      grossSqm,
      netSqm,
      floorNumber: get(idxFloor) || undefined,
      features: {},
      customFeatures: [],
      photoRooms: buildDefaultPhotoRooms(category, roomCount),
      videoMediaIds: [],
      pricing: {
        listingPrice: price,
        currency,
        negotiable: 'bilinmiyor',
        priceHistory: price
          ? [{ id: `ph_${i}`, price, currency, date: now, note: 'CSV içe aktarım' }]
          : [],
      },
      ownerName: get(idxOwner) || undefined,
      ownerPhone: get(idxPhone) || undefined,
      deed: {
        deedStatus: 'bilinmiyor',
        occupancyPermit: 'bilinmiyor',
        creditEligible: 'bilinmiyor',
        documents: [],
      },
      createdAt: now,
      updatedAt: now,
    };

    await db.put('properties', record);
    seen.add(portfolioNo);
    imported++;
  }

  return imported;
}
