import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { validCoordinates } from '../../services/mapCoordinates';

export type Point = {lat: number; lng: number};
export type MapBounds = {north: number; south: number; east: number; west: number};
type Pin = Point & {id: string; label: string; rent?: boolean; selected?: boolean; user?: boolean};
interface Props {
  center: Point; zoom?: number; pins: Pin[];
  flyTarget?: (Point & {zoom?: number}) | null;
  fitRequest?: number;
  onPick?: (point: Point) => void;
  onPin?: (id: string) => void;
  onBounds?: (bounds: MapBounds) => void;
}
const TILE_PREF='mulkpro.street-map.enabled.v1';
function preference(){try{return localStorage.getItem(TILE_PREF)==='yes';}catch{return false;}}
export function LocalMap({center, zoom = 12, pins, flyTarget, fitRequest, onPick, onPin, onBounds}: Props) {
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinsRef = useRef<L.LayerGroup | null>(null);
  const callbacks = useRef({onPick,onPin,onBounds});
  callbacks.current = {onPick,onPin,onBounds};
  const [tiles, setTiles] = useState(preference);
  const [tileStatus,setTileStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [retry,setRetry]=useState(0);
  const hasFit=useRef(false);
  const fit=(map:L.Map)=>{
    const points=pins.filter(p=>!p.user&&validCoordinates(p.lat,p.lng)).map(p=>L.latLng(p.lat,p.lng));
    if(points.length===1)map.setView(points[0],15);
    else if(points.length>1)map.fitBounds(L.latLngBounds(points),{padding:[36,50],maxZoom:15});
    else map.setView(center,zoom);
  };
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
    const observer = new ResizeObserver(() => {map.invalidateSize({pan:false});updateBounds();});
    observer.observe(element.current);
    updateBounds();
    return () => {observer.disconnect(); map.remove(); mapRef.current = null; pinsRef.current = null;};
  }, []);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !tiles) return;
    let errors=0,loaded=0;
    setTileStatus('loading');
    const layer = L.tileLayer(import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      maxZoom:19, updateWhenIdle:true, keepBuffer:1, referrerPolicy:'strict-origin-when-cross-origin',
    });
    layer.on('loading',()=>{errors=0;loaded=0;setTileStatus('loading');});
    layer.on('tileerror',()=>{errors++;setTileStatus('error');});
    layer.on('tileload',()=>{loaded++;});
    layer.on('load',()=>setTileStatus(errors>0||loaded===0?'error':'ready'));
    layer.addTo(map);
    const timeout=window.setTimeout(()=>setTileStatus(s=>s==='loading'?'error':s),12000);
    const onOnline=()=>setRetry(x=>x+1);
    window.addEventListener('online',onOnline);
    return () => {window.clearTimeout(timeout);window.removeEventListener('online',onOnline);layer.remove();};
  }, [tiles,retry]);
  useEffect(() => {
    const layer = pinsRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const pin of pins) {
      if (!validCoordinates(pin.lat,pin.lng)) continue;
      const el = document.createElement(pin.user?'span':'button');
      if(!pin.user)(el as HTMLButtonElement).type = 'button';
      el.textContent = pin.user?'●':pin.label;
      el.style.cssText = pin.user?'display:block;width:22px;height:22px;border-radius:50%;background:#2583eb;border:3px solid white;color:white;text-align:center;box-shadow:0 2px 7px #0004':'display:block;white-space:nowrap;border:2px solid white;border-radius:12px;padding:5px 8px;color:white;font-size:12px;font-weight:700;box-shadow:0 2px 7px #0004;background:'+(pin.selected?'#D97706':pin.rent?'#167D70':'#122B40')+';transform:translate(-50%,-50%)';
      el.setAttribute('aria-label',pin.label);
      if(!pin.user)el.addEventListener('click', ev => {ev.stopPropagation(); callbacks.current.onPin?.(pin.id);});
      L.marker([pin.lat,pin.lng], {icon:L.divIcon({html:el,className:'mulkpro-map-pin',iconSize:pin.user?[22,22]:[0,0]}),keyboard:!pin.user,interactive:!pin.user,bubblingMouseEvents:false}).addTo(layer);
    }
    if(!onPick&&!hasFit.current&&pins.some(p=>!p.user)&&mapRef.current){hasFit.current=true;fit(mapRef.current);}
  }, [pins]);
  useEffect(() => {
    if (onPick && mapRef.current) {
      mapRef.current.setView(center, pins.length?Math.max(mapRef.current.getZoom(),15):mapRef.current.getZoom());
    }
  }, [center.lat, center.lng]);
  useEffect(() => {
    if (flyTarget && mapRef.current) mapRef.current.setView(flyTarget, flyTarget.zoom ?? 13);
  }, [flyTarget]);
  useEffect(()=>{if(fitRequest&&mapRef.current)fit(mapRef.current);},[fitRequest]);
  const toggle=()=>{setTiles(value=>{const next=!value;try{localStorage.setItem(TILE_PREF,next?'yes':'no');}catch{}return next;});};
  return <div className="relative h-full w-full">
    <div ref={element} data-testid="local-map" className="h-full w-full bg-[#dfe8e3]" style={{zIndex:0}}/>
    <div className="absolute left-12 top-2 right-2 z-10 flex flex-wrap gap-1 justify-end pointer-events-none">
      <button type="button" className="pointer-events-auto rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow" onClick={toggle}>{tiles?'Sokak haritasını kapat':'Sokak haritasını aç'}</button>
      {tiles&&tileStatus==='loading'&&<span role="status" className="bg-white/90 rounded px-2 py-1 text-[10px] text-slate-700">Sokaklar yükleniyor…</span>}
      {tiles&&tileStatus==='error'&&<div className="pointer-events-auto bg-amber-50 rounded p-2 text-xs text-amber-900 max-w-[240px] shadow"><p>Sokak haritası yüklenemedi. Konum ve işaretler kullanılabilir.</p><button type="button" className="font-bold underline mt-1" onClick={()=>setRetry(x=>x+1)}>Tekrar dene</button></div>}
    </div>
    {!tiles&&<div className="absolute bottom-2 left-2 right-2 z-10 rounded-xl bg-white/95 border border-slate-200 p-3 shadow pointer-events-auto">
      <p className="text-xs font-bold text-[#122B40]">Gerçek sokak ve bina haritası</p>
      <p className="text-[11px] text-slate-600 mt-1">OpenStreetMap açıldığında görüntülenen harita bölgesi sağlayıcıya iletilir. Portföy kayıtlarınız gönderilmez. Seçiminiz bu cihazda hatırlanır.</p>
      <button type="button" onClick={toggle} className="mt-2 rounded-lg bg-[#167D70] text-white px-3 py-2 text-xs font-bold">Sokakları göster</button>
    </div>}
  </div>;
}
