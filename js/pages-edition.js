/* LibreTV Pages Edition: search relevance and local favorites. */
(function(){'use strict';
const createModel = function createModel(map) {
  const string = v => String(v ?? "").trim();
  const simplified = v => Array.from(string(v).normalize("NFKC")).map(c=>Object.prototype.hasOwnProperty.call(map,c)?map[c]:c).join("");
  const normal = v => simplified(v).toLowerCase().replace(/[\p{P}\p{S}\s]+/gu,"");
  const year = v => (/^(18|19|20|21)\d{2}$/.test(string(v))?string(v):"");
  function kind(v) {
    const s=normal(v);
    if (/动漫|动画|anime/.test(s)) return "動畫";
    if (/综艺|真人秀/.test(s)) return "綜藝";
    if (/纪录/.test(s)) return "紀錄片";
    if (/电视剧|连续剧|剧集|短剧|国产剧|港台剧|日韩剧|欧美剧|韩国剧|日本剧|美国剧|香港剧|台湾剧|韩剧|日剧|美剧|港剧|台剧|泰剧|海外剧|网剧|^tv$/.test(s)) return "電視劇";
    if (/电影|动作片|喜剧片|爱情片|科幻片|恐怖片|剧情片|战争片|悬疑片|犯罪片|^movie$/.test(s)) return "電影";
    return "其他";
  }
  function score(title,q,fuzzy=false) {
    const a=normal(title),b=normal(q);
    if(!a||!b)return 0;
    if(a===b)return 100;
    if(a.includes(b))return a.startsWith(b)?90:85;
    if(!fuzzy||b.length<3)return 0;
    const words=simplified(q).toLowerCase().split(/[\p{P}\s]+/u).filter(x=>x.length>1);
    if(words.length>1 && words.every(w=>a.includes(normal(w))))return 65;
    // A contiguous common substring must cover most of the query; do not match a lone character.
    const aa=Array.from(a),bb=Array.from(b);let longest=0,previous=new Array(bb.length+1).fill(0);
    if(aa.length>240||bb.length>120)return 0;
    for(const ch of aa){const next=[0];for(let j=1;j<=bb.length;j++){next[j]=ch===bb[j-1]?previous[j-1]+1:0;longest=Math.max(longest,next[j]);}previous=next;}
    return longest>=3&&longest/bb.length>=0.7&&longest/aa.length>=0.45?55:0;
  }
  const itemKey = item => JSON.stringify([normal(item.title),year(item.year),item.kind||"其他",item.disambiguator||""]);
  function groups(rows,q,fuzzy=false) {
    const result=new Map(),seen=new Set();
    for(const r of rows||[]) {
      if(!r||!score(r.vod_name,q,fuzzy))continue;
      const id=string(r.vod_id),code=string(r.source_code),api=string(r.api_url);
      if(!/^[\w-]+$/.test(id)||!/^[\w-]+$/.test(code))continue;
      const sourceKey=JSON.stringify([code,api,id]);
      if(seen.has(sourceKey))continue;seen.add(sourceKey);
      const g={title:string(r.vod_name).slice(0,240),year:year(r.vod_year),kind:kind(r.type_name),cover:string(r.vod_pic).slice(0,2048),remarks:string(r.vod_remarks).slice(0,200),sources:[],score:score(r.vod_name,q,fuzzy)};
      // Without year or category, do not assume that two same-name films are the same work.
      if(!g.year||g.kind==="其他")g.disambiguator=sourceKey;
      const key=itemKey(g);
      const entry=result.get(key)||g;
      entry.sources.push({id,code,api,name:string(r.source_name||code).slice(0,120)});
      if(!entry.cover)entry.cover=g.cover;
      result.set(key,entry);
    }
    return [...result.values()].sort((a,b)=>b.score-a.score||Number(b.year)-Number(a.year)||a.title.localeCompare(b.title,"zh-Hant"));
  }
  function cleanItem(v) {
    if(!v||typeof v.title!=="string"||!v.title.trim())return null;
    const g={title:v.title.trim().slice(0,240),year:year(v.year),kind:["電影","電視劇","動畫","綜藝","紀錄片","其他"].includes(v.kind)?v.kind:"其他",cover:string(v.cover).slice(0,2048),remarks:string(v.remarks).slice(0,200),disambiguator:string(v.disambiguator).slice(0,3000),savedAt:Number(v.savedAt)||Date.now(),sources:[]};
    const seen=new Set();
    for(const s of Array.isArray(v.sources)?v.sources.slice(0,50):[]) {
      if(!s||!/^[\w-]+$/.test(string(s.id))||!/^[\w-]+$/.test(string(s.code)))continue;
      const src={id:string(s.id).slice(0,200),code:string(s.code).slice(0,100),api:string(s.api).slice(0,2048),name:string(s.name).slice(0,120)};
      const key=JSON.stringify([src.code,src.api,src.id]);if(!seen.has(key)){seen.add(key);g.sources.push(src);}
    }
    return g;
  }
  function variants(q){return [...new Set([string(q),simplified(q)])].filter(Boolean);}
  return {normal,simplified,year,kind,score,groups,itemKey,cleanItem,variants};
};
const mount = function mount(M) {
  const STORE="libretv.pages.favorites.v1", CURRENT="libretv.pages.selected.v1";
  const state={rows:[],query:"",mode:"precise",year:"",kind:"",sort:"relevance"};
  const buttonClass="px-3 py-2 rounded-lg border border-gray-700 bg-[#222] text-sm hover:bg-[#333] text-white";
  const filterClass="px-2 py-2 rounded-lg border border-gray-700 bg-[#222] text-sm text-white";
  let dialog=null,dialogBody=null,favFilter=null,homeButton=null,searchControls=null,choice=null;
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const button=(text,fn,cls=buttonClass)=>{const e=node("button",cls,text);e.type="button";e.addEventListener("click",fn);return e;};
  function notify(msg,type="info"){if(typeof showToast==="function")showToast(msg,type);else console.info(msg);}
  function authorized(){if(typeof window.isPasswordProtected==="function"&&window.isPasswordProtected()&&!window.isPasswordVerified?.()){if(typeof showPasswordModal==="function")showPasswordModal();return false;}return true;}
  let cloudItems=[],cloudRevision=0,cloudReady=false,cloudBusy=false;
  const cloud=()=>window.LibreTVAccount;
  function read(){
    if(cloud())return cloudItems.map(M.cleanItem).filter(Boolean);
    try {const value=JSON.parse(localStorage.getItem(STORE)||"[]");return Array.isArray(value)?value.map(M.cleanItem).filter(Boolean).slice(0,1000):[];}catch{return [];}
  }
  function repaint(){refreshHearts();if(dialog?.open)renderFavorites();}
  async function refreshCloud(){
    if(!cloud())return true;
    if(cloudBusy)return false;
    cloudBusy=true;
    try{
      const r=await cloud().request('/account/favorites');if(!r.ok)throw Error();
      const d=await r.json();cloudRevision=d.revision;cloudItems=(d.items||[]).map(M.cleanItem).filter(Boolean);cloudReady=true;repaint();return true;
    }catch{notify("無法讀取雲端收藏，請確認連線後重試","error");return false;}
    finally{cloudBusy=false;}
  }
  async function write(items){
    if(cloud()){
      if(cloudBusy||!cloudReady){notify("收藏尚未同步，請稍後再試","warning");return false;}
      cloudBusy=true;let conflict=false;
      try{
        const r=await cloud().request('/account/favorites',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:cloudRevision,items:items.slice(0,1000)})});
        if(r.status===409){conflict=true;return false;}
        if(!r.ok)throw Error();
        const d=await r.json();cloudRevision=d.revision;cloudItems=d.items.map(M.cleanItem).filter(Boolean);repaint();return true;
      }catch{notify("雲端收藏儲存失敗，原有資料未被本機覆蓋","error");return false;}
      finally{cloudBusy=false;if(conflict){await refreshCloud();notify("其他裝置已更新收藏，已重新讀取，請再操作一次","warning");}}
    }
    try{localStorage.setItem(STORE,JSON.stringify(items.slice(0,1000)));repaint();return true;}catch{notify("無法儲存收藏，請確認瀏覽器儲存空間","error");return false;}
  }
  async function toggle(item){
    if(!authorized())return;
    if(cloud()&&!cloudReady&&!await refreshCloud())return;
    if(cloudBusy){notify("收藏同步中，請稍後再試","info");return;}
    const value=M.cleanItem(item);if(!value)return;const list=read(),key=M.itemKey(value),i=list.findIndex(x=>M.itemKey(x)===key);
    if(i>=0){list.splice(i,1);if(await write(list))notify("已取消收藏","success");}
    else{if(list.length>=1000){notify("收藏已達 1000 部，請先移除部分收藏","warning");return;}list.unshift(value);if(await write(list))notify("已加入我的最愛","success");}
  }
  function heart(item){
    const b=button("♡ 收藏",e=>{e.stopPropagation();toggle(item);});
    b.dataset.pagesFavorite=M.itemKey(item);b.setAttribute("aria-label","收藏 "+item.title);refreshHeart(b,new Set(read().map(M.itemKey)));return b;
  }
  function refreshHeart(b,keys){const yes=keys.has(b.dataset.pagesFavorite);b.textContent=yes?"♥ 已收藏":"♡ 收藏";b.setAttribute("aria-pressed",String(yes));b.style.color=yes?"#f472b6":"";}
  function refreshHearts(){const list=read(),keys=new Set(list.map(M.itemKey));document.querySelectorAll("[data-pages-favorite]").forEach(b=>refreshHeart(b,keys));if(homeButton)homeButton.textContent="♥ 我的最愛 ("+list.length+")";}
  function imageUrl(raw){
    try{if(!/^https?:\/\//i.test(String(raw||"")))return "";const u=new URL(raw);if(/^img\d*\.doubanio\.com$/i.test(u.hostname))return "/proxy/"+encodeURIComponent(u.href)+"?v=pages11";return u.protocol==="https:"&&u.origin!==location.origin?u.href:"";}catch{return "";}
  }
  function poster(item){
    const box=node("div","relative w-full aspect-[2/3] bg-[#242936] overflow-hidden");
    const fallback=node("div","absolute inset-0 flex items-center justify-center text-center p-3 text-gray-400 text-sm","暫無封面");box.append(fallback);
    const url=imageUrl(item.cover);if(url){const im=node("img","absolute inset-0 w-full h-full object-cover");im.alt=item.title;im.loading="lazy";im.referrerPolicy="no-referrer";im.addEventListener("error",()=>im.remove(),{once:true});im.src=url;box.append(im);}
    return box;
  }
  function searchTitle(item){if(!authorized())return;dialog?.close();const input=document.getElementById("searchInput");if(input&&typeof search==="function"){input.value=item.title;search();}else location.href="/s="+encodeURIComponent(item.title);}
  function resolveSource(s){
    if(s.code.startsWith("custom_")){
      if(typeof customAPIs==="undefined"||!s.api)return null;
      const i=customAPIs.findIndex(a=>a.url===s.api);return i>=0?"custom_"+i:null;
    }
    return typeof API_SITES!=="undefined"&&Object.prototype.hasOwnProperty.call(API_SITES,s.code)?s.code:null;
  }
  function openSource(item,s){if(!authorized())return;const code=resolveSource(s);if(!code||typeof showDetails!=="function"){searchTitle(item);return;}choice?.close();dialog?.close();try{sessionStorage.setItem(CURRENT,JSON.stringify({item,source:{...s,code}}));}catch{}showDetails(s.id,item.title,code);}
  function choose(item){
    if(!authorized())return;
    const sources=(item.sources||[]).filter(s=>resolveSource(s));
    if(!sources.length){searchTitle(item);return;}
    if(sources.length===1){openSource(item,sources[0]);return;}
    if(choice){choice.remove();choice=null;}
    choice=node("dialog","bg-[#151922] text-white border border-gray-700 rounded-xl p-5 w-[92vw] max-w-md max-h-[80vh] overflow-auto");
    choice.style.zIndex="1000";
    choice.append(node("h2","font-bold text-lg mb-3",item.title+" — 選擇來源"));
    for(const s of sources)choice.append(button(s.name,()=>openSource(item,s),"block w-full text-left "+buttonClass+" mb-2"));
    choice.append(button("取消",()=>choice.close()));document.body.append(choice);choice.addEventListener("close",()=>{choice?.remove();choice=null;},{once:true});choice.showModal();
  }
  function continuation(item){
    try{
      const history=JSON.parse(localStorage.getItem("viewingHistory")||"[]");
      if(!Array.isArray(history))return null;
      for(const h of history){
        if(!item.sources?.some(s=>s.id===String(h.vod_id||"")&&resolveSource(s)===h.sourceCode))continue;
        const u=new URL(h.url,location.origin);
        if(u.origin===location.origin&&u.pathname==="/player.html")return {href:u.href,episode:Number(h.episodeIndex)+1};
      }
    }catch{}return null;
  }
  function card(item,inFavorites=false){
    const e=node("article","bg-[#111] rounded-lg overflow-hidden border border-gray-800 flex flex-col");
    const pic=poster(item);pic.style.cursor="pointer";pic.addEventListener("click",()=>choose(item));e.append(pic);
    const detail=node("div","p-2 flex flex-col gap-2 flex-1");
    const title=button(item.title,()=>choose(item),"text-white text-sm font-semibold text-left break-words hover:text-pink-400");title.title=item.title;detail.append(title);
    detail.append(node("div","text-xs text-gray-400",[item.year||"年份未明",item.kind,item.sources?.length?item.sources.length+" 個來源":""].filter(Boolean).join(" · ")));
    if(item.remarks)detail.append(node("div","text-xs text-gray-400 line-clamp-2",item.remarks));
    const bar=node("div","flex flex-wrap gap-1 mt-auto");bar.append(heart(item),button(item.sources?.length>1?"選擇來源":"查看影片",()=>choose(item)));
    if(inFavorites){const resume=continuation(item);if(resume)bar.append(button("繼續觀看"+(Number.isFinite(resume.episode)?" 第 "+resume.episode+" 集":""),()=>{if(authorized())location.href=resume.href;}));}
    detail.append(bar);e.append(detail);return e;
  }
  function select(label,options,fn,value){
    const el=node("select",filterClass);el.setAttribute("aria-label",label);
    for(const [v,t] of options){const opt=node("option","",t);opt.value=v;el.append(opt);}el.value=value;el.addEventListener("change",()=>fn(el.value));return el;
  }
  function renderSearch(){
    const results=document.getElementById("results");if(!results)return;
    results.className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3";
    let groups=M.groups(state.rows,state.query,state.mode==="fuzzy");
    const years=[...new Set(groups.map(g=>g.year).filter(Boolean))].sort((a,b)=>Number(b)-Number(a));
    const kinds=[...new Set(groups.map(g=>g.kind))];
    if(!years.includes(state.year))state.year="";if(!kinds.includes(state.kind))state.kind="";
    if(!searchControls){searchControls=node("div","flex flex-wrap gap-2 mb-3 items-center");results.before(searchControls);}
    searchControls.replaceChildren(
      select("搜尋模式",[["precise","精準搜尋"],["fuzzy","模糊搜尋"]],v=>{state.mode=v;renderSearch();},state.mode),
      select("年份",[["","全部年份"],...years.map(y=>[y,y])],v=>{state.year=v;renderSearch();},state.year),
      select("類型",[["","全部類型"],...kinds.map(k=>[k,k])],v=>{state.kind=v;renderSearch();},state.kind),
      select("排序",[["relevance","相關性"],["year","年份由新至舊"],["title","片名"]],v=>{state.sort=v;renderSearch();},state.sort)
    );
    groups=groups.filter(g=>(!state.year||g.year===state.year)&&(!state.kind||g.kind===state.kind));
    if(state.sort==="year")groups.sort((a,b)=>Number(b.year)-Number(a.year)||b.score-a.score);
    if(state.sort==="title")groups.sort((a,b)=>a.title.localeCompare(b.title,"zh-Hant")||Number(b.year)-Number(a.year));
    const count=document.getElementById("searchResultsCount");if(count)count.textContent=String(groups.length);
    results.replaceChildren();
    if(!groups.length){results.append(node("div","col-span-full text-center py-16 text-gray-400",state.mode==="precise"?"找不到符合片名的影片，可切換模糊搜尋或改用其他關鍵字。":"找不到相關影片，請調整關鍵字或篩選條件。"));return;}
    const frag=document.createDocumentFragment();groups.forEach(g=>frag.append(card(g)));results.append(frag);
  }
  function showSearch(rows,query){state.rows=Array.isArray(rows)?rows:[];state.query=query;state.year="";state.kind="";renderSearch();}
  function renderFavorites(){
    if(!dialogBody)return;const q=M.normal(favFilter?.value||"");let list=read();
    const type=document.getElementById("pagesFavType")?.value||"",order=document.getElementById("pagesFavSort")?.value||"recent";
    list=list.filter(x=>(!q||M.normal(x.title).includes(q))&&(!type||x.kind===type));
    list.sort((a,b)=>order==="title"?a.title.localeCompare(b.title,"zh-Hant"):b.savedAt-a.savedAt);
    dialogBody.replaceChildren();if(!list.length){dialogBody.append(node("p","col-span-full py-8 text-center text-gray-400","目前沒有符合條件的收藏"));return;}
    list.forEach(g=>dialogBody.append(card(g,true)));
  }
  async function exportFavorites(){
    if(!authorized())return;
    if(cloud()&&!cloudReady&&!await refreshCloud())return;
    const u=URL.createObjectURL(new Blob([JSON.stringify({format:"LibreTV-favorites-v1",items:read()},null,2)],{type:"application/json"}));const a=node("a");a.href=u;a.download="LibreTV-favorites.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
  }
  async function importFavorites(file){
    if(!file||!authorized())return;
    try{if(file.size>4*1024*1024)throw Error("檔案過大");const data=JSON.parse(await file.text());if(data.format!=="LibreTV-favorites-v1"||!Array.isArray(data.items))throw Error("格式不符");
      if(cloud()&&!cloudReady&&!await refreshCloud())return;
      if(cloudBusy){notify("收藏同步中，請稍後再試","info");return;}
      const list=read(),keys=new Set(list.map(M.itemKey));let n=0;
      for(const raw of data.items.slice(0,1000)){const x=M.cleanItem(raw);if(!x||keys.has(M.itemKey(x))||list.length>=1000)continue;keys.add(M.itemKey(x));list.push(x);n++;}
      if(await write(list))notify("已匯入 "+n+" 部收藏","success");
    }catch(e){notify("匯入失敗："+e.message,"error");}
  }
  async function openFavorites(){
    if(!authorized())return;
    if(cloud()&&!await refreshCloud()&&!cloudReady)return;
    if(!dialog){
      dialog=node("dialog","bg-[#151922] text-white rounded-xl border border-gray-700 p-4 w-[94vw] max-w-6xl max-h-[90vh] overflow-auto");
      const header=node("div","flex items-center justify-between mb-4");header.append(node("h2","font-bold text-xl","♥ 我的最愛"),button("關閉",()=>dialog.close()));dialog.append(header);
      dialog.append(node("p","text-xs text-gray-400 mb-3",cloud()?"收藏儲存在個人帳號，跨裝置登入可同步；支援 JSON 備份。":"收藏儲存在目前瀏覽器與網域，可匯出備份或在其他裝置匯入。"));
      const bar=node("div","flex flex-wrap gap-2 mb-4");favFilter=node("input",filterClass);favFilter.placeholder="搜尋收藏片名";favFilter.setAttribute("aria-label","搜尋收藏");favFilter.addEventListener("input",renderFavorites);
      const type=select("收藏類型",[["","全部類型"],...["電影","電視劇","動畫","綜藝","紀錄片","其他"].map(x=>[x,x])],renderFavorites,"");type.id="pagesFavType";
      const sort=select("收藏排序",[["recent","最近收藏"],["title","片名"]],renderFavorites,"recent");sort.id="pagesFavSort";
      const file=node("input");file.type="file";file.accept=".json,application/json";file.hidden=true;file.addEventListener("change",()=>{importFavorites(file.files[0]);file.value="";});
      bar.append(favFilter,type,sort,button("匯出",exportFavorites),button("匯入",()=>file.click()),file);dialog.append(bar);
      dialogBody=node("div","grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3");dialog.append(dialogBody);document.body.append(dialog);
    }
    renderFavorites();if(!dialog.open)dialog.showModal();
  }
  function addDoubanHeart(cardEl,item,type){
    const title=String(item.title||"").trim();if(!title)return;
    const g={title,year:M.year(item.year),kind:type==="tv"?"電視劇":"電影",cover:String(item.cover||""),sources:[]};
    const b=heart(g);b.className="absolute top-2 right-2 z-10 bg-black/80 text-white rounded px-2 py-1 text-xs";const image=cardEl.firstElementChild;if(image)image.append(b);
    const im=image?.querySelector("img");if(im){im.onerror=null;im.addEventListener("error",()=>{im.remove();const fallback=node("div","absolute inset-0 flex items-center justify-center text-xs text-gray-400","暫無封面");image.prepend(fallback);},{once:true});} 
  }
  function playerItem(){
    const p=new URLSearchParams(location.search),title=p.get("title")||(typeof currentVideoTitle!=="undefined"?currentVideoTitle:"");const id=p.get("id")||"",code=p.get("source_code")||p.get("source")||"";
    if(!title)return null;
    try{const saved=JSON.parse(sessionStorage.getItem(CURRENT)||"null");if(saved?.source?.id===id&&saved.source.code===code&&M.normal(saved.item.title)===M.normal(title))return saved.item;}catch{}
    const source=code.startsWith("custom_")&&typeof customAPIs!=="undefined"?customAPIs[Number(code.slice(7))]:null;
    const src=/^[\w-]+$/.test(id)&&/^[\w-]+$/.test(code)?[{id,code,api:source?.url||"",name:source?.name||code}]:[];
    return {title,year:"",kind:"其他",cover:"",sources:src,disambiguator:src.length?JSON.stringify([code,src[0].api,id]):""};
  }
  function init(){
    const history=document.getElementById("recentSearches");if(history){homeButton=button("♥ 我的最愛",openFavorites);homeButton.className=buttonClass+" mb-2";const bar=node("div","mt-3 flex justify-end");bar.append(homeButton);history.before(bar);}
    const video=document.getElementById("videoTitle");if(video){const item=playerItem();if(item){const b=heart(item);video.after(b);}}
    refreshHearts();
    if(cloud())refreshCloud();
  }
  window.addEventListener("focus",()=>{if(cloud())refreshCloud();});
  window.addEventListener("storage",e=>{if(e.key===STORE){refreshHearts();if(dialog?.open)renderFavorites();}});
  document.addEventListener("DOMContentLoaded",init);
  return {showSearch,addDoubanHeart,variants:M.variants,openFavorites};
};
window.PagesEdition = mount(createModel(window.LibreTVTraditionalMap||{}));
})();
