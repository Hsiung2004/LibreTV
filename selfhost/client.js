(function(){
 'use strict';
 const user=window.__SELFHOST__;
 if(!user||!user.id){location.assign('/login');return;}
 // Legacy browser preferences and viewing history remain per-browser, partitioned by account.
 // This prevents accidental mixing, not malicious local access. Credentials are never stored here.
 const proto=Storage.prototype, get=proto.getItem,set=proto.setItem,remove=proto.removeItem,key=proto.key;
 const length=Object.getOwnPropertyDescriptor(proto,'length').get;
 const prefix='libretv.selfhost.'+user.id+'.';
 proto.getItem=function(k){return get.call(this,prefix+String(k));};
 proto.setItem=function(k,v){return set.call(this,prefix+String(k),v);};
 proto.removeItem=function(k){return remove.call(this,prefix+String(k));};
 proto.clear=function(){for(let i=length.call(this)-1;i>=0;i--){const k=key.call(this,i);if(k?.startsWith(prefix))remove.call(this,k);}};
 window.LibreTVAccount={user,async request(path,options={}){
  const headers=new Headers(options.headers||{});headers.set('X-LibreTV-Account',user.id);
  const r=await fetch(path,{...options,headers,credentials:'same-origin',cache:'no-store'});
  if(r.status===401||r.status===412){location.assign('/login');throw Error('Session expired or account changed');}
  return r;
 }};
 function safeReturn(){if(!location.pathname.startsWith('/player'))return;const p=new URLSearchParams(location.search);const r=p.get('returnUrl');if(!r)return;try{const u=new URL(decodeURIComponent(r),location.origin);if(u.origin===location.origin&&['http:','https:'].includes(u.protocol))return;}catch{}p.delete('returnUrl');history.replaceState(null,'',location.pathname+'?'+p.toString());}
 safeReturn();
 document.addEventListener('DOMContentLoaded',()=>{
  const bar=document.createElement('div');bar.style.cssText='position:fixed;left:12px;bottom:12px;z-index:50;display:flex;align-items:center;gap:9px;background:#151c2c;color:white;border:1px solid #44516a;padding:8px 12px;border-radius:10px;font:13px system-ui';
  const name=document.createElement('span');name.textContent=user.username+' · '+(user.role==='admin'?'管理員':'使用者');bar.append(name);
  const b=document.createElement('button');b.textContent='登出';b.type='button';b.style.cssText='padding:4px 8px;border-radius:6px;background:#334155;color:white';
  b.addEventListener('click',async()=>{try{const r=await window.LibreTVAccount.request('/account/logout',{method:'POST'});if(!r.ok)throw Error();location.replace('/login');}catch{alert('登出失敗，請重試');}});bar.append(b);document.body.append(bar);
 });
 window.addEventListener('pageshow',async e=>{if(e.persisted){try{const r=await window.LibreTVAccount.request('/account/me');if(!r.ok||(await r.json()).id!==user.id)location.reload();}catch{location.reload();}}});
})();
