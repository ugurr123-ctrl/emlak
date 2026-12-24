import {sha256} from '@noble/hashes/sha2.js';
export async function digestSHA256(input:ArrayBuffer|Uint8Array):Promise<Uint8Array>{
 const data=input instanceof Uint8Array?input:new Uint8Array(input);
 if(crypto.subtle){try{return new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(data)));}catch{/* local WebView schemes may not expose Web Crypto */}}
 return sha256(data);
}
export function secureUUID():string{
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;
 const s=Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
 return s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20);
}
