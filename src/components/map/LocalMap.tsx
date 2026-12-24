import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type Point = {lat: number; lng: number};
export type MapBounds = {north: number; south: number; east: number; west: number};
type Pin = Point & {id: string; label: string; rent?: boolean; selected?: boolean};
interface Props {
  center: Point; zoom?: number; pins: Pin[];
  flyTarget?: (Point & {zoom?: number}) | null;
  onPick?: (point: Point) => void;
  onPin?: (id: string) => void;
  onBounds?: (bounds: MapBounds) => void;
}

export function LocalMap({center, zoom = 12, pins, flyTarget, onPick, onPin, onBounds}: Props) {
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinsRef = useRef<L.LayerGroup | null>(null);
  const callbacks = useRef({onPick,onPin,onBounds});
  callbacks.current = {onPick,onPin,onBounds};
  const [tiles, setTiles] = useState(false);
  const [tileError, setTileError] = useState(false);
  useEffect(() => {
    if (!element.current) return;
    const map = L.map(element.current, {zoomControl: true, maxZoom: 19, scrollWheelZoom: false, attributionControl: true});
    map.setView(center, zoom);
    mapRef.current = map;
    pinsRef.current = L.layerGroup().addTo(map);
    const updateBounds = () => {
      const b = map.getBounds();
      callbacks.current.onBounds?.({north:b.getNorth(),south:b.getSouth(),east:b.getEast(),west:b.getWest()});
    };
    map.on('moveend', updateBounds);
    map.on('click', e => callbacks.current.onPick?.({lat:Number(e.latlng.lat.toFixed(6)),lng:Number(e.latlng.wrap().lng.toFixed(6))}));
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(element.current);
    updateBounds();
    return () => {observer.disconnect(); map.remove(); mapRef.current = null; pinsRef.current = null;};
  }, []);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !tiles) return;
    const layer = L.tileLayer(import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      maxZoom:19, updateWhenIdle:true, keepBuffer:1,
    }).addTo(map);
    layer.on('tileerror', () => setTileError(true));
    layer.on('tileload', () => setTileError(false));
    return () => {layer.remove();};
  }, [tiles]);
  useEffect(() => {
    const layer = pinsRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const pin of pins) {
      if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng) || Math.abs(pin.lat)>90 || Math.abs(pin.lng)>180) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = pin.label;
      el.style.cssText = 'white-space:nowrap;border:2px solid white;border-radius:12px;padding:5px 8px;color:white;font-size:12px;font-weight:700;box-shadow:0 2px 7px #0004;background:'+(pin.selected?'#D97706':pin.rent?'#167D70':'#122B40');
      el.setAttribute('aria-label',pin.label);
      el.addEventListener('click', ev => {ev.stopPropagation(); callbacks.current.onPin?.(pin.id);});
      L.marker([pin.lat,pin.lng], {icon:L.divIcon({html:el,className:'mulkpro-map-pin',iconSize:[0,0]}),keyboard:true,bubblingMouseEvents:false}).addTo(layer);
    }
  }, [pins]);
  useEffect(() => {
    if (onPick && mapRef.current) mapRef.current.panTo(center);
  }, [center.lat, center.lng]);
  useEffect(() => {
    if (flyTarget && mapRef.current) mapRef.current.setView(flyTarget, flyTarget.zoom ?? 13);
  }, [flyTarget?.lat, flyTarget?.lng, flyTarget?.zoom]);
  return <div className="relative h-full w-full">
    <div ref={element} data-testid="local-map" className="h-full w-full bg-[#dfe8e3]" style={{zIndex:0}}/>
    <div className="absolute left-11 top-2 right-2 z-10 flex flex-wrap gap-1 justify-end pointer-events-none">
      <button type="button" className="pointer-events-auto rounded-lg bg-white border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-700 shadow" onClick={() => {setTileError(false);setTiles(v=>!v);}}>{tiles?'Sokak haritasını kapat':'Sokak haritasını göster'}</button>
      {!tiles && <span className="bg-white/90 rounded px-2 py-1 text-[10px] text-slate-700">Yerel koordinat görünümü · sokak haritası açılırsa harita sağlayıcısına bağlantı kurulur</span>}
      {tiles && tileError && <span className="bg-amber-100 rounded px-2 py-1 text-[10px] text-amber-900">Harita yüklenemedi; konum ve işaretler kullanılabilir.</span>}
    </div>
  </div>;
}
