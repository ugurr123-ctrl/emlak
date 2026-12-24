import type {PropertyRecord} from '../types/crm';
export type PropertyAttribution = {id:string;createdByAccountId?:string;createdByEmail?:string;createdByName?:string};
export const UNKNOWN_CREATOR='__unknown_creator__';
export const creatorKey=(p:Pick<PropertyRecord,'createdByAccountId'>)=>p.createdByAccountId||UNKNOWN_CREATOR;
export function creatorLabel(p:Pick<PropertyRecord,'createdByName'|'createdByEmail'|'createdByAccountId'>){return p.createdByName?.trim()||p.createdByEmail?.trim()||(p.createdByAccountId?'Çalışan':'Belirtilmemiş (eski kayıt)');}
export function applyPropertyAttribution<T extends Record<string,unknown>>(row:T,author:PropertyAttribution):T {
  const copy={...row} as Record<string,unknown>;
  for(const key of ['createdByAccountId','createdByEmail','createdByName'] as const){delete copy[key];if(author[key])copy[key]=author[key];}
  return copy as T;
}
export function creatorOptions(properties:PropertyRecord[]){
  const grouped=new Map<string,{id:string;label:string;count:number}>();
  for(const p of properties){if(p.deletedAt)continue;const id=creatorKey(p);const item=grouped.get(id);if(item)item.count++;else grouped.set(id,{id,label:creatorLabel(p),count:1});}
  return [...grouped.values()].sort((a,b)=>a.label.localeCompare(b.label,'tr'));
}
