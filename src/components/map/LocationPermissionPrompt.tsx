import React,{useEffect,useState} from 'react';
import { MapPin } from 'lucide-react';
import {canGetLocation,getCurrentLocation,isNativeIOS} from '../../services/nativePlatform';
import { useCRM } from '../../context/CRMContext';
const KEY='mulkpro.location.entry-asked.v1';
function wasAsked(){try{return localStorage.getItem(KEY)==='yes';}catch{return false;}}
export function LocationPermissionPrompt(){
  const {ready,onboardingOpen,isLocked}=useCRM();
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!ready||onboardingOpen||isLocked||wasAsked()||!canGetLocation())return;
    let alive=true;
    const check=async()=>{
      if(!isNativeIOS()&&navigator.permissions){try{const r=await navigator.permissions.query({name:'geolocation'});if(r.state!=='prompt'){try{localStorage.setItem(KEY,'yes');}catch{}return;}}catch{}}
      if(alive)setShow(true);
    };
    void check();return()=>{alive=false;};
  },[ready,onboardingOpen,isLocked]);
  const finish=()=>{try{localStorage.setItem(KEY,'yes');}catch{}setBusy(false);setShow(false);};
  if(!show||onboardingOpen||isLocked)return null;
  return <div role="region" aria-label="Konum izni" className="w-full lg:w-auto lg:ms-64 bg-teal-50 border-b border-teal-200 text-[#122B40] px-3 py-3 flex flex-wrap items-center gap-2">
    <MapPin className="text-[#167D70] shrink-0" size={22}/><div className="flex-1 min-w-[130px]"><p className="text-sm font-bold">Konum iznini aç</p><p className="text-xs">Portföyün konumunu tek dokunuşla kaydet. Konumun sadece istediğinde kullanılır.</p></div>
    <button type="button" disabled={busy} onClick={()=>{setBusy(true);getCurrentLocation(()=>finish(),()=>finish(),{enableHighAccuracy:false,timeout:10000,maximumAge:0});}} className="rounded-lg px-3 py-2 bg-[#167D70] text-white text-xs font-semibold">{busy?'İzin bekleniyor…':'Konuma izin ver'}</button>
    <button type="button" onClick={finish} className="rounded-lg px-3 py-2 text-xs font-semibold border border-teal-200">Şimdi değil</button>
  </div>;
}
