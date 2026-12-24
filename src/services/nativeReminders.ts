import {LocalNotifications,type LocalNotificationSchema} from '@capacitor/local-notifications';
import type {AppointmentRecord} from '../types/crm';
import {APPOINTMENT_TYPE_I18N,type LanguageCode} from '../i18n/translations';
import {scopedStorageKey} from '../db/indexedDb';
import type {PushStatusInfo} from './pushNotifications';
const flag=()=>scopedStorageKey('mulkpro_native_reminders_enabled');
const enabled=()=>localStorage.getItem(flag())==='1';
const idFromKey=(text:string)=>{let hash=2166136261;for(let i=0;i<text.length;i++){hash=Math.imul(hash^text.charCodeAt(i),16777619);}return (hash>>>0)%2147483645+1;};
export async function nativeReminderStatus():Promise<PushStatusInfo>{
 try{const r=await LocalNotifications.checkPermissions();return {supported:true,permission:r.display==='granted'?'granted':r.display==='denied'?'denied':'default',subscribed:r.display==='granted'&&enabled(),needsIosInstall:false,endpoint:null};}
 catch{return {supported:false,permission:'unsupported',subscribed:false,needsIosInstall:false,endpoint:null};}
}
export function reminderSchedule(appointments:AppointmentRecord[],lang:LanguageCode,now=Date.now()):LocalNotificationSchema[]{
 const labels=APPOINTMENT_TYPE_I18N[lang]||APPOINTMENT_TYPE_I18N.tr,ids=new Set<number>();
 return appointments.filter(a=>!a.completed&&!a.deletedAt).map(a=>({a,at:new Date(a.dateTime).getTime()-(a.reminderMinutesBefore??30)*60000})).filter(x=>Number.isFinite(x.at)&&x.at>now+3000).sort((a,b)=>a.at-b.at).slice(0,60).map(({a,at})=>{
   const key=a.id+':'+at+':'+lang;let id=idFromKey(key);while(ids.has(id))id=(id%2147483645)+1;ids.add(id);
   return {id,title:'MülkPro',body:labels[a.type]||a.type,schedule:{at:new Date(at)},extra:{mulkpro:true,key,openCalendar:true}};
 });
}
export async function clearNativeReminders(){
 try{const pending=await LocalNotifications.getPending();const reminders=pending.notifications.filter(r=>r.extra?.mulkpro===true).map(r=>({id:r.id}));if(reminders.length)await LocalNotifications.cancel({notifications:reminders});}catch{/* no sensitive data is sent to notification banner */}
}
let scheduling:Promise<number>=Promise.resolve(0);
export async function nativeSyncReminders(appointments:AppointmentRecord[],lang:LanguageCode):Promise<number>{
 const task=scheduling.catch(()=>0).then(async()=>{
   if(!enabled()||(await LocalNotifications.checkPermissions()).display!=='granted')return 0;
   const desired=reminderSchedule(appointments,lang),pending=(await LocalNotifications.getPending()).notifications.filter(r=>r.extra?.mulkpro===true&&!r.extra?.test);
   const matching=new Set(pending.filter(p=>desired.some(d=>d.id===p.id&&d.extra.key===p.extra?.key)).map(p=>p.id));
   const stale=pending.filter(p=>!matching.has(p.id));if(stale.length)await LocalNotifications.cancel({notifications:stale.map(p=>({id:p.id}))});
   const missing=desired.filter(d=>!matching.has(d.id));if(missing.length)await LocalNotifications.schedule({notifications:missing});
   return desired.length;
 });
 scheduling=task;try{return await task;}catch{return 0;}
}
export async function enableNativeReminders(appointments:AppointmentRecord[],lang:LanguageCode){
 const granted=await LocalNotifications.requestPermissions();if(granted.display==='granted'){localStorage.setItem(flag(),'1');await nativeSyncReminders(appointments,lang);}
 return nativeReminderStatus();
}
export async function disableNativeReminders(){
 localStorage.removeItem(flag());await scheduling.catch(()=>0);await clearNativeReminders();return nativeReminderStatus();
}
export async function testNativeReminder():Promise<boolean>{
 const status=await nativeReminderStatus();if(!status.subscribed)return false;
 const id=2147483646;await LocalNotifications.cancel({notifications:[{id}]}).catch(()=>{});
 await LocalNotifications.schedule({notifications:[{id,title:'MülkPro',body:'Hatırlatma bildirimi testi',schedule:{at:new Date(Date.now()+5000)},extra:{mulkpro:true,test:true,openCalendar:true}}]});return true;
}
export async function installNativeReminderListener(open:()=>void){return LocalNotifications.addListener('localNotificationActionPerformed',event=>{if(event.notification.extra?.openCalendar)open();});}
