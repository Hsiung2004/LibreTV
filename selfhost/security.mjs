import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { isIP } from 'node:net';
const derive=promisify(scrypt);
const params={N:131072,r:8,p:1,maxmem:192*1024*1024};
export const digest=v=>createHash('sha256').update(v).digest('hex');
export const token=()=>randomBytes(32).toString('base64url');
export function validUsername(v){return typeof v==='string'&&/^[a-z0-9][a-z0-9_.-]{2,63}$/.test(v);}
export function validPassword(v){return typeof v==='string'&&v.length>=12&&Buffer.byteLength(v)<=256;}
export async function hashPassword(password){
 if(!validPassword(password))throw Error('Password must be 12+ characters and at most 256 UTF-8 bytes');
 const salt=randomBytes(16);const key=await derive(password,salt,64,params);
 return 'scrypt$'+salt.toString('hex')+'$'+key.toString('hex');
}
export async function checkPassword(password,encoded){
 if(typeof password!=='string'||Buffer.byteLength(password)>256)return false;
 const parts=String(encoded||'').split('$');
 const valid=parts.length===3&&parts[0]==='scrypt'&&/^[0-9a-f]{32}$/.test(parts[1])&&/^[0-9a-f]{128}$/.test(parts[2]);
 const salt=valid?Buffer.from(parts[1],'hex'):Buffer.alloc(16);
 const expected=valid?Buffer.from(parts[2],'hex'):Buffer.alloc(64);
 const actual=await derive(password,salt,64,params);
 return timingSafeEqual(expected,actual)&&valid;
}
export function publicIPv4(ip){
 if(isIP(ip)!==4)return false;
 const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
export function allowedTarget(raw,hosts){
 const u=new URL(raw);
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.hash||u.port||isIP(u.hostname)||!hosts.has(u.hostname.toLowerCase()))throw Error('Target not approved');
 return u;
}
export function safeOrigin(v,local){
 const u=new URL(v);
 if(u.pathname!=='/'||u.search||u.hash||u.username||u.password||!(u.protocol==='https:'||local&&u.protocol==='http:'&&u.hostname==='127.0.0.1'))throw Error('PUBLIC_ORIGIN must be HTTPS or explicitly enabled loopback HTTP');
 return u.origin;
}
export function validateFavorites(items){
 if(!Array.isArray(items)||items.length>1000)throw Error('Invalid favorites');
 const str=(v,n)=>typeof v==='string'?v.slice(0,n):'';
 return items.map(v=>{
 if(!v||typeof v.title!=='string'||!v.title.trim())throw Error('Invalid favorite');
 return {title:str(v.title,240),year:str(v.year,4),kind:str(v.kind,20),cover:str(v.cover,2048),remarks:str(v.remarks,200),disambiguator:str(v.disambiguator,3000),savedAt:Number.isSafeInteger(v.savedAt)?v.savedAt:Date.now(),sources:(Array.isArray(v.sources)?v.sources:[]).slice(0,50).filter(x=>x&&/^[\w-]{1,200}$/.test(String(x.id))&&/^[\w-]{1,100}$/.test(String(x.code))).map(x=>({id:str(String(x.id),200),code:str(String(x.code),100),api:str(x.api,2048),name:str(x.name,120)}))};
 });
}
