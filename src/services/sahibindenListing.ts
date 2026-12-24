import {CATEGORY_LABELS,TRANSACTION_LABELS,LAND_CATEGORIES,RESIDENTIAL_CATEGORIES,HEATING_LABELS,KITCHEN_LABELS,USAGE_LABELS,DEED_LABELS} from '../constants/catalog';
import type {AgencyProfile,PropertyRecord} from '../types/crm';
export type PortalField={key:string;label:string;value:string};
export type PortalGroup={title:string;fields:PortalField[]};
const safe=(v:unknown)=>typeof v==='string'?v.trim():typeof v==='number'&&Number.isFinite(v)?String(v):'';
const chosen=(v:unknown)=>v==='yes'?'Evet':v==='no'?'Hayır':'';
const enumValue=(v:unknown,labels:Record<string,string>)=>typeof v==='string'&&v!=='bilinmiyor'?labels[v]||'':'';
const positive=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0?String(v):'';
const stripContact=(text:string)=>text.replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.[\w]{2,}|(?:\+?90[\s().-]*)?0?5\d{2}[\s().-]*\d{3}[\s().-]*\d{2}[\s().-]*\d{2}/gi,'').replace(/\s+/g,' ').trim();
const field=(key:string,label:string,value:unknown):PortalField=>({key,label,value:safe(value)});
export function buildSahibindenListing(p:PropertyRecord,agency:AgencyProfile){
  const land=LAND_CATEGORIES.includes(p.category),residential=RESIDENTIAL_CATEGORIES.includes(p.category);
  const area=[p.location.city,p.location.district,p.location.neighborhood].map(v=>stripContact(safe(v))).filter(Boolean);
  const cat=CATEGORY_LABELS[p.category],tx=TRANSACTION_LABELS[p.transactionType];
  const features=[...Object.entries(p.features||{}).filter(([,v])=>v==='yes').map(([k])=>k),...(p.customFeatures||[])].map(stripContact).filter(Boolean);
  const baseTitle=[p.location.district,p.location.neighborhood,land?undefined:p.roomCount,tx,cat].map(v=>stripContact(safe(v))).filter(Boolean).join(' ');
  const detail=land?'':p.heatingType==='yerden_isitma'?'Yerden Isıtmalı':p.features?.Deniz==='yes'||p.viewTypes?.includes('Deniz')?'Deniz Manzaralı':p.features?.Asansör==='yes'?'Asansörlü':'';
  const title=[baseTitle,detail].filter(Boolean).join(' ').length<=75?[baseTitle,detail].filter(Boolean).join(' '):baseTitle;
  const groups:PortalGroup[]=[
    {title:'Kategori ve fiyat',fields:[
      field('type','Kategori önerisi',land?'Emlak / Arsa':residential?'Emlak / Konut':['dukkan','ofis','depo'].includes(p.category)?'Emlak / İşyeri':'Emlak / Uygun kategori seçin'),field('transaction','İlan türü',tx),field('propertyType','Taşınmaz tipi',cat),
      field('price','Fiyat',positive(p.pricing.listingPrice)),field('currency','Para birimi',p.pricing.currency==='TRY'?'TL':p.pricing.currency)
    ]},
    {title:'Konum',fields:[field('city','İl',stripContact(p.location.city||'')),field('district','İlçe',stripContact(p.location.district||'')),field('neighborhood','Mahalle',stripContact(p.location.neighborhood||''))]},
    {title:'Taşınmaz bilgileri',fields:land?[
      field('area','m²',positive(p.grossSqm)||positive(p.netSqm)),field('zoning','İmar durumu',stripContact(p.deed.zoningStatus||'')),field('unitPrice','m² fiyatı',p.pricing.listingPrice&&(p.grossSqm||p.netSqm)?String(Math.round(p.pricing.listingPrice/(p.grossSqm||p.netSqm||1))):'')
    ]:[field('gross','m² (Brüt)',positive(p.grossSqm)),field('net','m² (Net)',positive(p.netSqm)),field('rooms','Oda sayısı',p.roomCount),field('age','Bina yaşı',p.buildingAge===0?'0 (Yeni)':p.buildingAge),field('floor','Bulunduğu kat',p.floorNumber),field('floors','Kat sayısı',positive(p.totalFloors)),field('heat','Isıtma',enumValue(p.heatingType,HEATING_LABELS)),field('baths','Banyo sayısı',p.bathroomCount),field('kitchen','Mutfak',enumValue(p.kitchenType,KITCHEN_LABELS)),field('balcony','Balkon',p.balconyCount!==undefined?p.balconyCount>0?'Var':'Yok':''),field('elevator','Asansör',p.features?.Asansör==='yes'?'Var':p.features?.Asansör==='no'?'Yok':''),field('parking','Otopark',[p.features?.['Açık Otopark']==='yes'?'Açık':'',p.features?.['Kapalı Otopark']==='yes'?'Kapalı':''].filter(Boolean).join(' / ')),field('furnished','Eşyalı',chosen(p.furnished)),field('usage','Kullanım durumu',enumValue(p.usageStatus,USAGE_LABELS)),field('site','Site içerisinde',chosen(p.inSite)),field('dues','Aidat',p.dues),field('facade','Cephe',(p.facade||[]).map(stripContact).filter(Boolean).join(', ')),field('view','Manzara',(p.viewTypes||[]).map(stripContact).filter(Boolean).join(', '))]},
    {title:'Tapu ve finansman',fields:[field('deed','Tapu durumu',enumValue(p.deed.deedStatus,DEED_LABELS)),field('credit','Krediye uygun',p.deed.creditEligible==='evet'?'Evet':p.deed.creditEligible==='hayir'?'Hayır':''),field('occupancy','İskan',p.deed.occupancyPermit==='var'?'Var':p.deed.occupancyPermit==='yok'?'Yok':p.deed.occupancyPermit==='basvuruldu'?'Başvuruldu':'')]}
  ];
  const details=groups.slice(2).flatMap(g=>g.fields).filter(f=>f.value);
  const price=positive(p.pricing.listingPrice);
  const description=[area.length?area.join(' / ')+' bölgesinde '+tx.toLocaleLowerCase('tr-TR')+' '+cat.toLocaleLowerCase('tr-TR')+'.':tx+' '+cat+'.',
    '', 'GENEL ÖZELLİKLER',...details.map(f=>'• '+f.label+': '+f.value),
    ...(features.length?['','ÖNE ÇIKAN ÖZELLİKLER',...new Set(features.map(f=>'• '+f))]:[]),
    ...(price?['','FİYAT: '+Number(price).toLocaleString('tr-TR')+' '+(p.pricing.currency==='TRY'?'TL':p.pricing.currency)]:[]),
    '',stripContact(agency.agencyName||'')].filter((x,i,a)=>!(x===''&&a[i-1]==='')).join('\n').trim();
  const allFields=groups.flatMap(g=>g.fields);
  return {title,description,groups,ready:allFields.filter(f=>f.value).length,total:allFields.length,photoIds:[...new Set((p.photoRooms||[]).flatMap(r=>r.mediaIds))],publishable:p.status==='aktif'&&!p.isDemo&&Boolean(price)&&area.length===3};
}
export function portalFieldsText(groups:PortalGroup[]){
  return groups.map(g=>[g.title.toUpperCase(),...g.fields.filter(f=>f.value).map(f=>f.label+': '+f.value)].join('\n')).join('\n\n');
}
export function portalRichHtml(text:string){
  const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
  return '<div style="font-family:Arial,sans-serif;color:#182230;line-height:1.6">'+text.split('\n').map(line=>{
    const value=escape(line);
    return line.trim()===''?'<br>':line===line.toLocaleUpperCase('tr-TR')&&!line.startsWith('•')?'<p style="color:#167D70;font-weight:bold;margin:12px 0 4px">'+value+'</p>':'<p style="margin:2px 0">'+value+'</p>';
  }).join('')+'</div>';
}
