import {canGetLocation,getCurrentLocation} from '../../services/nativePlatform';
import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  MapMouseEvent,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, MapPin, Search } from 'lucide-react';
import { LocalMap } from './LocalMap';
import { parseMapCoordinates, validCoordinates } from '../../services/mapCoordinates';
import { PropertyLocation } from '../../types/crm';

interface LocationPickerMapProps {
  location: PropertyLocation;
  onChange: (patch: Partial<PropertyLocation>) => void;
}

const DEFAULT_CENTER = { lat: 40.9862, lng: 29.0282 }; // İstanbul / Marmara

function MapCameraSync({ center }: { center: { lat: number; lng: number } }) {
  const map = useMap();
  const prevRef = useRef<string>('');
  useEffect(() => {
    const key = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;
    if (map && prevRef.current !== key) {
      prevRef.current = key;
      map.panTo(center);
    }
  }, [map, center.lat, center.lng]);
  return null;
}

interface PlaceAddressComponent {
  types?: string[];
  longText?: string | null;
}

interface PlaceDetailsResult {
  formattedAddress?: string | null;
  location?: { lat: () => number; lng: () => number } | null;
  addressComponents?: PlaceAddressComponent[] | null;
}

interface PlaceAutocompleteSuggestionItem {
  placePrediction?: {
    text: { text: string };
    toPlace: () => PlaceDetailsResult & {
      fetchFields: (req: { fields: string[] }) => Promise<unknown>;
    };
  } | null;
}

interface PlacesLibraryApi {
  AutocompleteSessionToken: new () => unknown;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (request: {
      input: string;
      includedRegionCodes?: string[];
      language?: string;
      sessionToken?: unknown;
    }) => Promise<{ suggestions?: PlaceAutocompleteSuggestionItem[] }>;
  };
}

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({ location, onChange }) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibraryApi | null;

  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceAutocompleteSuggestionItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [coordinateText,setCoordinateText]=useState('');
  const [coordinateNotice,setCoordinateNotice]=useState('');
  const [flyTarget,setFlyTarget]=useState<{lat:number;lng:number;zoom:number}|null>(null);

  const sessionTokenRef = useRef<unknown>(null);
  const lastKeyRef = useRef<string>('');

  const currentPos =
    validCoordinates(location.lat,location.lng)
      ? { lat: location.lat!, lng: location.lng! }
      : DEFAULT_CENTER;

  // Debounced Places API (New) AutocompleteSuggestion
  useEffect(() => {
    if (!placesLib) return;
    const trimmed = searchText.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      return;
    }
    if (lastKeyRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      lastKeyRef.current = trimmed;
      setIsSearching(true);
      try {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          includedRegionCodes: ['tr'],
          language: 'tr',
          sessionToken: sessionTokenRef.current,
        });
        if (!cancelled) {
          setSuggestions(res.suggestions || []);
        }
      } catch (err) {
        const msg = String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchText]);

  const handleSelectSuggestion = async (suggestion: PlaceAutocompleteSuggestionItem) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'addressComponents', 'displayName'],
      });
      sessionTokenRef.current = null; // End session after fetchFields
      setSuggestions([]);
      setSearchText(place.formattedAddress || prediction.text.text);

      const patch: Partial<PropertyLocation> = {
        fullAddress: place.formattedAddress || location.fullAddress,
      };
      if (place.location) {
        patch.lat = place.location.lat();
        patch.lng = place.location.lng();
      }
      if (place.addressComponents) {
        for (const comp of place.addressComponents) {
          const types = comp.types || [];
          if (types.includes('administrative_area_level_1')) patch.city = comp.longText || '';
          if (types.includes('administrative_area_level_2')) patch.district = comp.longText || '';
          if (types.includes('administrative_area_level_4') || types.includes('sublocality_level_1')) {
            patch.neighborhood = comp.longText || '';
          }
          if (types.includes('route')) patch.street = comp.longText || '';
          if (types.includes('street_number')) patch.buildingNo = comp.longText || '';
        }
      }
      onChange(patch);
    } catch (err) {
      const msg = String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  const handleLocateGps = () => {
    if (!canGetLocation()) {
      setGpsStatus('Cihazınız konum servisini desteklemiyor.');
      return;
    }
    setCoordinateNotice('');
    setGpsStatus('GPS konumu alınıyor...');
    getCurrentLocation(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onChange({ lat, lng });
        setFlyTarget({lat,lng,zoom:17});
        setGpsStatus(`Konum alındı. Haritaya dokunarak hassas ayar yapabilirsiniz.`);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('Konum izni reddedildi. Tarayıcı ayarlarından konum izni verebilir veya haritadan seçebilirsiniz.');
        } else {
          setGpsStatus('GPS sinyali alınamadı. Harita üzerinden doğrudan işaretleyebilirsiniz.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapClick = (ev: MapMouseEvent) => {
    const ll = ev.detail.latLng;
    if (ll) {
      onChange({
        lat: Number(ll.lat.toFixed(6)),
        lng: Number(ll.lng.toFixed(6)),
      });
    }
  };

  return (
    <div className="space-y-3">
      {/* Search + GPS Controls */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1" style={apiKey?undefined:{display:"none"}}>
          <Search className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            disabled={!apiKey}
            placeholder={apiKey ? "Mahalle, cadde veya site adı ara..." : "Adres aramak için harita bağlantısını kullanın"}
            className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#182230] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#167D70]"
          />
          {suggestions.length > 0 && (
            <div className="absolute z-30 left-0 right-0 mt-1 bg-white dark:bg-[#131E2C] rounded-xl border border-slate-200 dark:border-slate-700 shadow-lg overflow-hidden">
              {suggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectSuggestion(s)}
                  className="w-full px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800 border-b last:border-b-0 border-slate-100 dark:border-slate-800 flex items-start gap-2"
                >
                  <MapPin className="w-4 h-4 text-[#167D70] shrink-0 mt-0.5" />
                  <span className="text-[#182230] dark:text-slate-100">
                    {s.placePrediction?.text.text}
                  </span>
                </button>
              ))}
            </div>
          )}
          {isSearching && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#718096]">
              Aranıyor...
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleLocateGps}
          className="min-h-[46px] px-4 rounded-xl bg-[#167D70] hover:bg-[#13695E] text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
        >
          <Crosshair className="w-4 h-4" />
          <span>Mevcut GPS Konumu</span>
        </button>
      </div>

      {gpsStatus && (
        <p className="text-xs text-[#718096] dark:text-slate-400">{gpsStatus}</p>
      )}

      {/* Interactive Google Map */}
      <div className="w-full h-[280px] sm:h-[320px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900">
        {apiKey ? (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={currentPos}
            defaultZoom={location.lat ? 15 : 11}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            onClick={handleMapClick}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            <MapCameraSync center={currentPos} />
            {location.lat !== undefined && location.lng !== undefined && (
              <AdvancedMarker
                position={{ lat: location.lat, lng: location.lng }}
                draggable
                onDragEnd={(ev) => {
                  const ll = ev.latLng;
                  if (ll) {
                    onChange({
                      lat: Number(ll.lat().toFixed(6)),
                      lng: Number(ll.lng().toFixed(6)),
                    });
                  }
                }}
              >
                <div className="px-2.5 py-1.5 rounded-xl bg-[#122B40] text-white text-xs font-bold shadow-lg flex items-center gap-1 border-2 border-white">
                  <MapPin className="w-3.5 h-3.5 text-teal-300" />
                  <span>Portföy Konumu</span>
                </div>
              </AdvancedMarker>
            )}
          </GoogleMap>
        ) : (
          <LocalMap center={currentPos} zoom={location.lat !== undefined ? 15 : 11} flyTarget={flyTarget}
            pins={location.lat !== undefined && location.lng !== undefined ? [{...currentPos,id:'property',label:'Portföy Konumu'}] : []}
            onPick={onChange}/>
        )}
      </div>

      <p className="text-xs text-[#718096] dark:text-slate-400">
        Haritaya dokunarak konumu düzeltebilirsiniz.
        {location.lat !== undefined && location.lng !== undefined && (
          <span className="font-mono-num ml-1.5 text-[#122B40] dark:text-teal-300">
            ({location.lat.toFixed(5)}, {location.lng.toFixed(5)})
          </span>
        )}
      </p>
      {!apiKey && <div className="rounded-xl border border-slate-200 bg-white dark:bg-slate-900 p-3 space-y-2">
        <label className="text-xs font-semibold block">Koordinat veya harita bağlantısı
          <input value={coordinateText} onChange={e=>setCoordinateText(e.target.value)} placeholder="40.915, 29.21 veya Google Maps bağlantısı" className="block w-full mt-1 min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-base"/>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!coordinateText.trim()} onClick={()=>{const point=parseMapCoordinates(coordinateText);if(!point){setCoordinateNotice('Geçerli koordinat veya koordinat içeren tam harita bağlantısı girin. Kısa bağlantılar desteklenmez.');return;}onChange(point);setFlyTarget({...point,zoom:17});setGpsStatus("");setCoordinateNotice('Konum işaretlendi.');}} className="rounded-lg px-3 py-2 bg-[#167D70] text-white text-xs font-semibold disabled:opacity-50">Konumu işaretle</button>
          <a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer" className="rounded-lg px-3 py-2 border border-slate-200 text-xs font-semibold">Google Haritalar’da adres ara</a>
        </div>
        {coordinateNotice&&<p role="status" className="text-xs text-slate-600 dark:text-slate-300">{coordinateNotice}</p>}
      </div>}
    </div>
  );
};
