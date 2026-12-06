import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { allowedTarget, publicIPv4 } from './security.mjs';

const MAX_BYTES=32*1024*1024;
const allowedType=/^(application\/(?:json|vnd\.apple\.mpegurl|x-mpegurl|octet-stream)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|image\/(?:jpeg|png|webp|gif|avif|bmp)|text\/(?:plain|vtt))$/i;
let active=0;
function hostLabel(raw){try{return new URL(raw).hostname;}catch{return 'invalid-host';}}
function proxyReason(e){
 if(e?.message==='Target not approved')return 'HOST_NOT_APPROVED';
 if(e?.message==='Nonpublic destination')return 'DNS_NONPUBLIC_OR_EMPTY';
 if(e?.message==='Too many redirects')return 'REDIRECT_LIMIT';
 if(e?.message==='Invalid redirect')return 'INVALID_REDIRECT';
 if(e?.message==='upstream deadline'||e?.message==='upstream timeout')return 'UPSTREAM_TIMEOUT';
 if(e?.message==='response size limit')return 'RESPONSE_TOO_LARGE';
 const code=String(e?.code||'');
 return /^[A-Z][A-Z0-9_]{1,60}$/.test(code)?code:'UPSTREAM_CONNECTION_ERROR';
}

function requestPinned(u,ip){
 return new Promise((resolve,reject)=>{
  const client=u.protocol==='https:'?https:http;
  const req=client.get(u,{agent:false,family:4,autoSelectFamily:false,lookup:(host,opts,cb)=>{
    if(opts?.all)cb(null,[{address:ip,family:4}]);else cb(null,ip,4);
  },headers:{'User-Agent':'LibreTV-SelfHosted/2.0','Accept':'application/json,image/*,video/*,audio/*,text/plain,*/*;q=0.5','Accept-Encoding':'identity'}},resolve);
  const timer=setTimeout(()=>req.destroy(Error('upstream deadline')),20000);
  req.on('close',()=>clearTimeout(timer));req.on('error',reject);
  req.setTimeout(10000,()=>req.destroy(Error('upstream timeout')));
 });
}
async function open(raw,hosts,depth=0){
 if(depth>3)throw Error('Too many redirects');
 const u=allowedTarget(raw,hosts);
 const rows=await lookup(u.hostname,{all:true,family:4,verbatim:true});
 if(!rows.length||rows.some(a=>!publicIPv4(a.address)))throw Error('Nonpublic destination');
 const response=await requestPinned(u,rows[0].address);
 if([301,302,303,307,308].includes(response.statusCode)){
  const location=response.headers.location;response.destroy();
  if(!location)throw Error('Invalid redirect');
  return open(new URL(location,u).href,hosts,depth+1);
 }
 return response;
}
export async function proxyRequest(raw,res,hosts){
 if(active>=12){res.writeHead(429,{'Retry-After':'3'});res.end('Proxy busy');return;}
 active++;
 let upstream;
 try{
  upstream=await open(raw,hosts);
  const code=upstream.statusCode||502;
  if(code<200||code>=300){upstream.destroy();console.warn('[LibreTV proxy] '+hostLabel(raw)+' UPSTREAM_HTTP_'+code);res.writeHead(code===429?429:502,{'Content-Type':'text/plain; charset=utf-8','X-LibreTV-Proxy-Reason':'UPSTREAM_HTTP_'+code});res.end('Upstream HTTP '+code);return;}
  const type=String(upstream.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  const len=Number(upstream.headers['content-length']);
  if(!allowedType.test(type)||len>MAX_BYTES||String(upstream.headers['content-encoding']||'identity')!=='identity'){
   upstream.destroy();res.writeHead(415,{'Content-Type':'text/plain; charset=utf-8'});res.end('Unsupported response');return;
  }
  const headers={'Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"};
  if(Number.isFinite(len)&&len>=0)headers['Content-Length']=String(len);
  // Preserve binary media bytes. Never forward upstream cookies, redirects or executable HTML/SVG.
  res.writeHead(200,headers);
  let total=0;
  const limiter=new Transform({transform(chunk,enc,cb){total+=chunk.length;if(total>MAX_BYTES)cb(Error('response size limit'));else cb(null,chunk);}});
  await pipeline(upstream,limiter,res);
 }catch(e){upstream?.destroy();const reason=proxyReason(e);console.warn('[LibreTV proxy] '+hostLabel(raw)+' '+reason);if(!res.headersSent){res.writeHead(502,{'Content-Type':'text/plain; charset=utf-8','X-LibreTV-Proxy-Reason':reason});res.end('Proxy failure: '+reason);}else res.destroy();}
 finally{active--;}
}
