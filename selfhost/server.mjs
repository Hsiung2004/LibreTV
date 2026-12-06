import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import { makePool, audit } from './db.mjs';
import { digest, token, validUsername, checkPassword, safeOrigin, validateFavorites } from './security.mjs';
import { proxyRequest } from './proxy.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const e=process.env, port=Number(e.PORT||18090);
const origin=safeOrigin(e.PUBLIC_ORIGIN||'http://127.0.0.1:18090',e.ALLOW_LOCAL_HTTP==='1');
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid PORT');
const secure=origin.startsWith('https:'), cookie=secure?'__Host-libretv':'libretv-local';
const hours=Math.min(24,Math.max(1,Number(e.SESSION_HOURS)||12));
const approved=new Set(String(e.PROXY_HOSTS||'').split(',').map(x=>x.trim().toLowerCase()).filter(x=>/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(x)));
const pool=makePool();
let loginActive=0,globalWindow=Date.now(),globalAttempts=0;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.svg':'image/svg+xml','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf'};
function headers(res){
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','SAMEORIGIN');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Content-Security-Policy',"frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:");
 if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
}
function reply(res,code,body,type='text/plain; charset=utf-8'){res.writeHead(code,{'Content-Type':type});res.end(body);}
function json(res,code,obj){reply(res,code,JSON.stringify(obj),'application/json; charset=utf-8');}
function redirect(res,to){res.writeHead(303,{Location:to});res.end();}
function setCookie(res,value,age){res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; SameSite=Strict'+(secure?'; Secure':''));}
function credential(req){const s=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='));const t=s?.slice(cookie.length+1)||'';return /^[A-Za-z0-9_-]{43}$/.test(t)?digest(t):null;}
function sameOrigin(req){return req.headers.origin===origin;}
async function body(req,max=4096){
 const size=Number(req.headers['content-length']||0);if(size>max)throw Object.assign(Error('body too large'),{status:413});
 let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>max)throw Object.assign(Error('body too large'),{status:413});chunks.push(chunk);}return Buffer.concat(chunks).toString('utf8');
}
async function getUser(req){
 const t=credential(req);if(!t)return null;
 const a=await pool.query('SELECT u.id,u.username,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3) AND u.active=1',[t]);return a[0]||null;
}
function loginPage(error=false){
 return '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LibreTV 安全登入</title><style>body{margin:0;background:#101521;color:#eef4ff;font:16px system-ui;display:grid;place-items:center;min-height:100vh}main{box-sizing:border-box;width:min(92vw,430px);padding:32px;background:#1b2333;border:1px solid #37465f;border-radius:18px}label{display:block;margin:16px 0 6px}input,button{box-sizing:border-box;width:100%;padding:13px;border:1px solid #53627c;border-radius:8px;font:inherit}input{background:#101521;color:#fff}button{margin-top:24px;background:#2563eb;color:#fff;cursor:pointer}h1{color:#67d8ff}small{color:#a8b4c8}.err{color:#fda4af}</style><main><small>SELF-HOSTED EDITION · V2.0</small><h1>LibreTV</h1><p>個人帳號 · 安全登入</p>'+(error?'<p class="err">登入失敗或暫時受限，請稍後重試。</p>':'')+'<form method="post" action="/login"><label for="username">帳號</label><input id="username" name="username" autocomplete="username" required maxlength="64"><label for="password">密碼</label><input type="password" id="password" name="password" autocomplete="current-password" required maxlength="256"><button>登入</button></form></main></html>';
}
async function login(req,res){
 if(!sameOrigin(req)){reply(res,403,'Origin denied');return;}
 if(!String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded')){reply(res,415,'Unsupported login format');return;}
 const form=new URLSearchParams(await body(req));const username=(form.get('username')||'').trim().toLowerCase(),password=form.get('password')||'';
 if(!validUsername(username)||Buffer.byteLength(password)>256){reply(res,401,loginPage(true),mime['.html']);return;}
 if(Date.now()-globalWindow>60000){globalWindow=Date.now();globalAttempts=0;}
 if(loginActive>=2||globalAttempts>=30){reply(res,429,loginPage(true),mime['.html']);return;}
 loginActive++;globalAttempts++;
 try{
  const key=digest(username);
  await pool.query('INSERT INTO login_limits(login_key,failures,reset_at) VALUES (?,1,DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE)) ON DUPLICATE KEY UPDATE failures=IF(reset_at<=UTC_TIMESTAMP(3),1,failures+1),reset_at=IF(reset_at<=UTC_TIMESTAMP(3),DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 15 MINUTE),reset_at)',[key]);
  const limits=await pool.query('SELECT failures FROM login_limits WHERE login_key=?',[key]);
  if(Number(limits[0].failures)>8){reply(res,429,loginPage(true),mime['.html']);return;}
  const rows=await pool.query('SELECT id,username,role,active,password_hash FROM users WHERE username=?',[username]);const u=rows[0];
  const ok=await checkPassword(password,u?.password_hash);
  if(!ok||!u?.active){await audit(pool,u?.id,'login_failed');reply(res,401,loginPage(true),mime['.html']);return;}
  const raw=token();const conn=await pool.getConnection();
  try{
   await conn.beginTransaction();
   // Recheck identity state under lock to avoid minting a session during password reset/disable.
   const now=await conn.query('SELECT active,password_hash FROM users WHERE id=? FOR UPDATE',[u.id]);
   if(!now[0]?.active||now[0].password_hash!==u.password_hash){await conn.rollback();reply(res,401,loginPage(true),mime['.html']);return;}
   const old=credential(req);if(old)await conn.query('DELETE FROM sessions WHERE token_hash=?',[old]);
   await conn.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? SECOND))',[digest(raw),u.id,Math.floor(hours*3600)]);
   await conn.query('UPDATE users SET last_login=UTC_TIMESTAMP(3) WHERE id=?',[u.id]);
   await conn.query('DELETE FROM login_limits WHERE login_key=?',[key]);
   await conn.query('INSERT INTO audit_log(user_id,action) VALUES (?,?)',[u.id,'login_success']);
   await conn.commit();
  }catch(err){await conn.rollback();throw err;}finally{conn.release();}
  setCookie(res,raw,Math.floor(hours*3600));redirect(res,'/');
 }finally{loginActive--;}
}
function pageIdentity(user){return JSON.stringify({id:user.id,username:user.username,role:user.role}).replace(/</g,'\\u003c');}
async function sendPage(res,name,user){
 let html=await readFile(path.join(root,name),'utf8');
 html=html.replace(/<head(?:\s[^>]*)?>/i,m=>m+'<script>window.__SELFHOST__='+pageIdentity(user)+';</script><script src="/selfhost-client.js?v=2"></script>');
 html=html.replaceAll('{{PASSWORD}}','').replaceAll('{{ADMINPASSWORD}}','');
 html=html.replaceAll('Pages Edition V1.1 · 自訂維護版','Self-Hosted Edition V2.0 R1');
 html=html.replace(/<script\s+src="js\/version-check\.js(?:\?[^\"]*)?"\s*><\/script>/gi,'');
 reply(res,200,html,mime['.html']);
}
async function staticFile(req,res,p){
 let rel;
 if(p==='/selfhost-client.js')rel='selfhost/client.js';
 else if(p==='/js/password.js')rel='selfhost/password-compat.js';
 else if(['/VERSION.txt','/manifest.json','/service-worker.js','/favicon.ico'].includes(p))rel=p.slice(1);
 else if(/^\/(?:js|css|image|libs)\/[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.split('/').some(x=>x==='..'||x==='.'||x.startsWith('.')))rel=p.slice(1);
 else {reply(res,404,'Not found');return;}
 const file=path.join(root,rel),type=mime[path.extname(file).toLowerCase()];if(!type){reply(res,404,'Not found');return;}
 try{if(!(await stat(file)).isFile())throw Error();const data=await readFile(file);res.writeHead(200,{'Content-Type':type});res.end(req.method==='HEAD'?undefined:data);}catch{reply(res,404,'Not found');}
}
async function favoriteAPI(req,res,u){
 if(req.method==='GET'){
  const rows=await pool.query('SELECT revision,items FROM favorites WHERE user_id=?',[u.id]);const r=rows[0];
  json(res,200,{revision:Number(r?.revision||0),items:r?JSON.parse(r.items):[]});return;
 }
 if(req.method!=='PUT'){reply(res,405,'Method not allowed');return;}
 if(!sameOrigin(req)){json(res,403,{error:'Origin denied'});return;}
 if(!String(req.headers['content-type']||'').startsWith('application/json')){json(res,415,{error:'JSON required'});return;}
 let data,items;try{data=JSON.parse(await body(req,2*1024*1024));items=validateFavorites(data.items);if(!Number.isSafeInteger(data.revision)||data.revision<0||data.revision>=4294967295)throw Error();}catch(err){json(res,err.status||400,{error:'Invalid favorites'});return;}
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  await conn.query('INSERT IGNORE INTO favorites(user_id,revision,items) VALUES (?,0,?)',[u.id,'[]']);
  const result=await conn.query('UPDATE favorites SET items=?,revision=revision+1,updated_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revision=?',[JSON.stringify(items),u.id,data.revision]);
  if(Number(result.affectedRows)!==1){await conn.rollback();json(res,409,{error:'Favorites changed on another device'});return;}
  await conn.commit();json(res,200,{revision:data.revision+1,items});
 }catch(err){await conn.rollback();throw err;}finally{conn.release();}
}
async function handler(req,res){
 headers(res);let url;try{url=new URL(req.url,'http://localhost');}catch{reply(res,400,'Invalid URL');return;}
 const p=url.pathname,method=req.method;
 if(p==='/healthz'&&method==='GET'){await pool.query('SELECT 1');json(res,200,{status:'ok',version:'2.0.0'});return;}
 if(p==='/login'&&method==='GET'){reply(res,200,loginPage(),mime['.html']);return;}
 if(p==='/login'&&method==='POST'){await login(req,res);return;}
 const user=await getUser(req);
 if(!user){if(method==='GET'&&(p==='/'||p==='/index.html'||p==='/player.html'||p==='/watch.html'||p==='/about.html'||p.startsWith('/s=')))redirect(res,'/login');else json(res,401,{error:'Login required'});return;}
 if(p.startsWith('/account/')&&req.headers['x-libretv-account']!==user.id){json(res,412,{error:'Account changed; reload required'});return;}
 if(p==='/account/me'&&method==='GET'){json(res,200,user);return;}
 if(p==='/account/logout'&&method==='POST'){
  if(!sameOrigin(req)){reply(res,403,'Origin denied');return;}
  await pool.query('DELETE FROM sessions WHERE token_hash=?',[credential(req)]);
  await audit(pool,user.id,'logout');setCookie(res,'',0);json(res,200,{ok:true});return;
 }
 if(p==='/account/favorites'){await favoriteAPI(req,res,user);return;}
 if(p.startsWith('/proxy/')&&method==='GET'){
  let raw;try{raw=decodeURIComponent(p.slice(7));}catch{reply(res,400,'Invalid proxy path');return;}
  await proxyRequest(raw,res,approved);return;
 }
 if(method!=='GET'&&method!=='HEAD'){reply(res,405,'Method not allowed');return;}
 if(p==='/'||p==='/index.html'||p.startsWith('/s=')){await sendPage(res,'index.html',user);return;}
 if(['/player.html','/watch.html','/about.html'].includes(p)){await sendPage(res,p.slice(1),user);return;}
 await staticFile(req,res,p);
}
await pool.query('SELECT 1 FROM users LIMIT 1');
const server=http.createServer((req,res)=>handler(req,res).catch(err=>{console.error('Request failed:',err.code||err.name);if(!res.headersSent)json(res,err.status||500,{error:'Request failed'});else res.destroy();}));
server.requestTimeout=30000;server.headersTimeout=15000;server.maxHeadersCount=80;
server.listen(port,'127.0.0.1',()=>console.log('LibreTV Self-Hosted V2.0: http://127.0.0.1:'+port+' (public origin '+origin+')'));
const cleanup=setInterval(async()=>{try{await pool.query('DELETE FROM sessions WHERE expires_at<=UTC_TIMESTAMP(3)');await pool.query('DELETE FROM login_limits WHERE reset_at<=UTC_TIMESTAMP(3)');}catch{console.warn('Session cleanup failed');}},60*60*1000);cleanup.unref();
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{server.close(async()=>{await pool.end();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();});
