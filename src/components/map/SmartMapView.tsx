import {canGetLocation,getCurrentLocation} from '../../services/nativePlatform';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  MapCameraChangedEvent,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  Navigation,
  ScanSearch,
  X,
} from 'lucide-react';
import { LocalMap } from './LocalMap';
import { validCoordinates,inMapBounds } from '../../services/mapCoordinates';
import { PropertyRecord } from '../../types/crm';
import {
  CATEGORY_LABELS,
  TRANSACTION_LABELS,
  formatCompactPrice,
  formatCurrency,
} from '../../constants/catalog';
import { MediaImage } from '../common/MediaImage';

interface SmartMapViewProps {
  properties: PropertyRecord[];
  onSelectProperty: (id: string) => void;
}

const DEFAULT_CENTER = { lat: 40.915, lng: 29.21 };

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function MapFlyHelper({ target }: { target: { lat: number; lng: number; zoom?: number } | null }) {
  const map = useMap();
  const prevRef = useRef<string>('');
  useEffect(() => {
    if (!map || !target) return;
    const k = `${target.lat.toFixed(5)},${target.lng.toFixed(5)},${target.zoom || 13}`;
    if (prevRef.current !== k) {
      prevRef.current = k;
      map.panTo({ lat: target.lat, lng: target.lng });
      if (target.zoom) map.setZoom(target.zoom);
    }
  }, [map, target]);
  return null;
}

export const SmartMapView: React.FC<SmartMapViewProps> = ({ properties, onSelectProperty }) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const [txFilter, setTxFilter] = useState<'all' | 'satilik' | 'kiralik'>('all');
  const [regionQuery, setRegionQuery] = useState('');
  const [areaBoundsOnly, setAreaBoundsOnly] = useState(false);
  const [mapBounds, setMapBounds] = useState<{
    north: number;
    south: number;
    east: number;
    west: number;
  } | null>(null);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbyKm, setNearbyKm] = useState<number | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; zoom?: number } | null>(
    null
  );
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState('');
  const [fitRequest,setFitRequest]=useState(0);

  const mappable = useMemo(() => {
    return properties.filter((p) => {
      if (!validCoordinates(p.location.lat,p.location.lng)) return false;
      if (txFilter === 'satilik' && !p.transactionType.includes('satilik')) return false;
      if (txFilter === 'kiralik' && !p.transactionType.includes('kiralik')) return false;
      if (regionQuery.trim()) {
        const hay = `${p.location.city} ${p.location.district} ${p.location.neighborhood} ${p.title}`
          .toLocaleLowerCase('tr-TR');
        if (!hay.includes(regionQuery.trim().toLocaleLowerCase('tr-TR'))) return false;
      }
      if (areaBoundsOnly && mapBounds) {
        if(!inMapBounds(p.location.lat!,p.location.lng!,mapBounds))return false;
      }
      if (userPos && nearbyKm !== null) {
        const d = haversineKm(userPos.lat, userPos.lng, p.location.lat!, p.location.lng!);
        if (d > nearbyKm) return false;
      }
      return true;
    });
  }, [properties, txFilter, regionQuery, areaBoundsOnly, mapBounds, userPos, nearbyKm]);

  // Smoothly pan to the first matched marker when the user searches a region
  useEffect(() => {
    if (regionQuery.trim().length >= 2 && mappable.length > 0) {
      const first = mappable[0];
      if (first.location.lat !== undefined && first.location.lng !== undefined) {
        setFlyTarget({ lat: first.location.lat, lng: first.location.lng, zoom: 13 });
      }
    }
  }, [regionQuery]);

  const previewProp = useMemo(
    () => mappable.find((p) => p.id === previewId) || null,
    [mappable, previewId]
  );

  const initialCenter = useMemo(() => {
    const first = properties.find((p) => validCoordinates(p.location.lat,p.location.lng));
    if (first && first.location.lat !== undefined && first.location.lng !== undefined) {
      return { lat: first.location.lat, lng: first.location.lng };
    }
    return DEFAULT_CENTER;
  }, [properties]);

  const handleCameraChanged = (ev: MapCameraChangedEvent) => {
    const b = ev.detail.bounds;
    if (b) {
      setMapBounds({
        north: b.north,
        south: b.south,
        east: b.east,
        west: b.west,
      });
    }
  };

  const handleLocateMe = () => {
    if (!canGetLocation()) {
      setGpsNotice('Tarayıcınız konum servisini desteklemiyor.');
      return;
    }
    setGpsNotice('Konumunuz alınıyor...');
    getCurrentLocation(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserPos(pt);
        setNearbyKm(5);
        setAreaBoundsOnly(false);
        setFlyTarget({ ...pt, zoom: 13 });
        setGpsNotice('');
      },
      () => {
        setGpsNotice('Konum izni alınamadı. Haritada manuel gezinebilirsiniz.');
      }
    );
  };

  return (
    <div className="space-y-3">
      {/* Map Controls Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center p-1 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800">
          {(
            [
              ['all', 'Tümü'],
              ['satilik', 'Satılık'],
              ['kiralik', 'Kiralık'],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              onClick={() => setTxFilter(val)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                txFilter === val
                  ? val === 'kiralik'
                    ? 'bg-[#167D70] text-white'
                    : 'bg-[#122B40] text-white'
                  : 'text-[#718096] dark:text-slate-400'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={regionQuery}
          onChange={(e) => setRegionQuery(e.target.value)}
          placeholder="Bölge / mahalle filtrele..."
          className="flex-1 min-w-[160px] min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131E2C] text-xs"
        />

        <button
          onClick={() => setAreaBoundsOnly((v) => !v)}
          className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
            areaBoundsOnly
              ? 'bg-[#167D70] text-white border-[#167D70]'
              : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-800 text-[#182230] dark:text-slate-200'
          }`}
        >
          <ScanSearch className="w-3.5 h-3.5" />
          <span>Bu Alanda Ara</span>
        </button>

        <button
          onClick={handleLocateMe}
          className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#182230] dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
        >
          <Crosshair className="w-3.5 h-3.5 text-[#167D70]" />
          <span>Yakınımdakiler</span>
        </button>

        {userPos && (
          <select
            value={nearbyKm ?? ''}
            onChange={(e) => setNearbyKm(e.target.value ? Number(e.target.value) : null)}
            className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-xs"
          >
            <option value="">Mesafe Sınırı Yok</option>
            <option value="2">2 km içinde</option>
            <option value="5">5 km içinde</option>
            <option value="15">15 km içinde</option>
            <option value="50">50 km içinde</option>
          </select>
        )}
      </div>

      {!apiKey&&<button type="button" onClick={()=>{setAreaBoundsOnly(false);setNearbyKm(null);setTxFilter("all");setRegionQuery("");setFitRequest(x=>x+1);}} className="min-h-10 rounded-xl px-3 border border-slate-200 bg-white dark:bg-[#131E2C] text-xs font-semibold">Tüm portföyleri haritada göster</button>}
      {/* Color legend & count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#718096] dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-[#122B40] inline-block" />
            Satılık
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-[#167D70] inline-block" />
            Kiralık
          </span>
        </div>
        <span className="font-mono-num">
          Haritada {mappable.length} / {properties.length} portföy gösteriliyor
        </span>
      </div>

      {gpsNotice && <p className="text-xs text-[#F59E0B]">{gpsNotice}</p>}

      {/* Interactive Map Canvas */}
      <div className="relative w-full h-[58vh] min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
        {apiKey ? (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={initialCenter}
            defaultZoom={11}
            gestureHandling="greedy"
            streetViewControl={false}
            onCameraChanged={handleCameraChanged}
            onClick={() => setPreviewId(null)}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            <MapFlyHelper target={flyTarget} />

            {userPos && (
              <AdvancedMarker position={userPos}>
                <div className="w-4 h-4 rounded-full bg-sky-500 border-2 border-white shadow-md" />
              </AdvancedMarker>
            )}

            {mappable.map((p) => {
              const isRent = p.transactionType.includes('kiralik');
              const isSelected = previewId === p.id;
              return (
                <AdvancedMarker
                  key={p.id}
                  position={{ lat: p.location.lat!, lng: p.location.lng! }}
                  zIndex={isSelected ? 50 : 10}
                  onClick={() => setPreviewId(p.id)}
                >
                  <button
                    type="button"
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold font-mono-num shadow-md border-2 transition-transform whitespace-nowrap ${
                      isSelected
                        ? 'scale-110 bg-[#F59E0B] text-white border-white'
                        : isRent
                          ? 'bg-[#167D70] text-white border-white hover:scale-105'
                          : 'bg-[#122B40] text-white border-white hover:scale-105'
                    }`}
                  >
                    {formatCompactPrice(p.pricing.listingPrice, p.pricing.currency)}
                  </button>
                </AdvancedMarker>
              );
            })}
          </GoogleMap>
        ) : (
          <LocalMap center={initialCenter} flyTarget={flyTarget} fitRequest={fitRequest}
            pins={[...mappable.map(p => ({id:p.id,lat:p.location.lat!,lng:p.location.lng!,label:formatCompactPrice(p.pricing.listingPrice,p.pricing.currency),rent:p.transactionType.includes('kiralik'),selected:p.id === previewId})),...(userPos?[{...userPos,id:"user-location",label:"Konumunuz",user:true}]:[])]}
            onPin={setPreviewId} onBounds={setMapBounds}/>
        )}

        {/* Bottom Photo Info Card when a pin is tapped */}
        {previewProp && (
          <div className="absolute left-3 right-3 bottom-3 z-20 sm:max-w-md sm:left-4 sm:right-auto bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden animate-sheet-up">
            <div className="flex gap-3 p-3">
              <div className="w-24 h-24 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-900">
                <MediaImage
                  mediaId={previewProp.coverMediaId}
                  alt={previewProp.title}
                  fallbackLabel={CATEGORY_LABELS[previewProp.category]}
                />
              </div>
              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold font-mono-num text-[#122B40] dark:text-teal-300">
                      {formatCurrency(previewProp.pricing.listingPrice, previewProp.pricing.currency)}
                    </p>
                    <button
                      onClick={() => setPreviewId(null)}
                      className="p-1 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs font-bold text-[#182230] dark:text-white line-clamp-1 mt-0.5">
                    {previewProp.title}
                  </p>
                  <p className="text-[11px] text-[#718096] dark:text-slate-400 mt-0.5 truncate">
                    {[
                      TRANSACTION_LABELS[previewProp.transactionType],
                      previewProp.roomCount,
                      previewProp.netSqm ? `${previewProp.netSqm} m²` : '',
                      previewProp.location.neighborhood || previewProp.location.district,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-2">
                  <button
                    onClick={() => onSelectProperty(previewProp.id)}
                    className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#122B40] dark:bg-[#167D70] text-white text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <span>Detayı Aç</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${previewProp.location.lat},${previewProp.location.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#182230] dark:text-slate-200 flex items-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5 text-[#167D70]" />
                    <span>Yol Tarifi</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {mappable.length === 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 text-xs text-[#718096] flex items-center gap-2">
          <MapPin className="w-4 h-4 shrink-0" />
          <span>
            Seçili filtrelere uygun koordinatlı portföy bulunamadı. Portföy eklerken Adım 2'den harita konumu işaretleyebilirsiniz.
          </span>
        </div>
      )}
    </div>
  );
};
