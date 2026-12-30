"use strict";
/* ---------- 共用 ---------- */
const $=i=>document.getElementById(i),GAS=!!(window.google&&google.script),LOCAL=location.protocol==="file:"&&!GAS,PWA=!GAS&&!LOCAL,CAN=!LOCAL;
const mq=matchMedia("(min-width:768px)"),wide=matchMedia("(min-width:1280px)");let DK=mq.matches;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
function gb(n){n=Math.abs(n);return n>=1e12?(n/1e12).toFixed(2)+" TB":n>=1e10?Math.round(n/1e9)+" GB":n>=1e9?(n/1e9).toFixed(1)+" GB":n>=1e6?Math.round(n/1e6)+" MB":n?Math.max(1,Math.round(n/1e3))+" KB":"0 KB"}
function ago(t){if(!t)return"還沒掃描";const m=Math.round((Date.now()/1000-t)/60);return m<1?"剛剛":m<60?m+" 分鐘前":m<1440?Math.round(m/60)+" 小時前":m<20160?Math.round(m/1440)+" 天前":m<86400?Math.round(m/10080)+" 週前":Math.round(m/43200)+" 個月前"}
function day(t,w){if(!t)return"";const d=new Date(t*1000),n=new Date(),p=x=>String(x).padStart(2,"0");if(w&&d.toDateString()===n.toDateString())return"今天 "+p(d.getHours())+":"+p(d.getMinutes());return d.getFullYear()+"/"+p(d.getMonth()+1)+"/"+p(d.getDate())}
function mid(s,max){const w=c=>c.charCodeAt(0)>0x2e7f?2:1,a=[...s];let t=0;a.forEach(c=>t+=w(c));if(t<=max)return s;let h="",e="",n=0,i=0,j=a.length-1;while(n<max*.6)n+=w(a[i]),h+=a[i++];while(n<max-1)n+=w(a[j]),e=a[j--]+e;return h+"…"+e}
/* ---------- 資料層 ---------- */
let D=null,F=null,QT=null,FX=[],J=[],PEND=[],S={jobs:{}},K=null,off=false,err="",ins=null,busyD=false,busyF=null;
let V={t:"dir",l:"mac",p:[]},IT=[],SEL=new Set(),anchor=-1,foc=-1,OPEN={},MODE=false,PAN="",shown=200,sig="",routeLock=false;
const T={waiting:"排隊中",copying:"複製中",uploading:"上傳中",stopped:"停下來了",done:"完成"};
function keyOf(h){try{const o=JSON.parse(decodeURIComponent(escape(atob(h.replace(/-/g,"+").replace(/_/g,"/")))));if(/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(o.api)&&/^[\w-]{30,}$/.test(o.key))return o}catch(e){}return null}
function script(n){return new Promise((ok,no)=>{const s=document.createElement("script");s.src=n+"?t="+Date.now();s.onload=()=>{s.remove();ok()};s.onerror=()=>{s.remove();no(new Error("讀不到目錄"))};document.head.appendChild(s)})}
function api(f,a){a=a||[];
 if(GAS)return new Promise((ok,no)=>{const r=google.script.run.withSuccessHandler(ok).withFailureHandler(e=>no(new Error("連不上雲端："+(e&&e.message||e))));r[f].apply(r,a)});
 return fetch(K.api,{method:"POST",credentials:"omit",headers:{"Content-Type":"text/plain"},body:JSON.stringify({k:K.key,f,a})}).then(r=>r.text()).then(t=>{let o;try{o=JSON.parse(t)}catch(e){throw new Error("雲端沒有回應，稍後再試")}
  if(o.error==="key"){K=null;try{localStorage.removeItem("sm_key")}catch(e){}draw();throw new Error("連線已失效，請重新連接")}if(o.error)throw new Error(o.error);if(off){off=false;ban()}return o.r})}
const keep=(n,t)=>{if(PWA&&window.caches)caches.open("sm-data").then(c=>c.put("/_d/"+n,new Response(t))).catch(()=>{})};
const kept=n=>PWA&&window.caches?caches.open("sm-data").then(c=>c.match("/_d/"+n)).then(r=>r?r.text():null).catch(()=>null):Promise.resolve(null);
window.SM_DATA=d=>{D=d;err="";quota();fix();draw()};
window.SM_PING=(v,c)=>{if(!D||v!==D.v)script("data.js").catch(fail);else{D.check=c;stamp()}};
window.SM_FILES=f=>{F=f;FX=f.files.map(x=>{const m=new Map();x.f.forEach(r=>{const d=x.d[r[0]];m.has(d)?m.get(d).push(r):m.set(d,[r])});return m});refresh(true)};
function fail(e){if(e instanceof TypeError){if(!off){off=true;ban()}}else{err=e.message;ban()}}
/* 清掉、取消：畫面先拿掉，雲端在背景處理；失敗才放回來 */
const GONE=new Set();
function quick(ids,f,a,msg){ids.forEach(i=>GONE.add(i));J=J.filter(j=>!GONE.has(j.id));refresh(true);if(msg)toast(msg);
 return api(f,a).then(t=>{ids.forEach(i=>GONE.delete(i));gotState(t)}).catch(e=>{ids.forEach(i=>GONE.delete(i));fail(e);poll()})}
function gotState(t){const o=JSON.parse(t);seen=Date.now();J=(o.q&&o.q.jobs||[]).filter(j=>!j.cancel&&!GONE.has(j.id));const ids=new Set(J.map(j=>j.id));J=J.concat(PEND.filter(j=>!ids.has(j.id)));S=o.s||{jobs:{}};keep("state",t);if(o.c)QT=o.c;quota();if(err){err="";ban()}if(!D||S.v&&S.v!==D.v&&(S.v!==wantV||Date.now()-wantT>180000)){wantV=S.v;wantT=Date.now();loadData()}if(!D)return;if(S.check)D.check=S.check;stamp();refresh()}
/* 雲端容量：整個 Google 帳戶的上限和用量，跟相簿、Gmail 共用 */
function quota(){if(D&&QT&&QT[0]>0){const l=D.locs.find(l=>l.kind==="cloud");if(l)l.vol=[QT[0],QT[1],Math.max(0,QT[0]-QT[1])]}}
function loadData(){if(LOCAL)return script("data.js").catch(fail);if(busyD)return;busyD=true;return api("getData").then(t=>{busyD=false;if(!t){err="還沒有目錄。請在 Mac 上開啟「儲存地圖」，第一次掃描完成後這裡就會出現。";ban();return}keep("data",t);const c=S.check;SM_DATA(JSON.parse(t));if(c)D.check=c;loadFiles()}).catch(e=>{busyD=false;fail(e)})}
/* 檔案清單是壓縮後送來的（約剩 1/5），在這裡解開 */
const unz=t=>{const o=JSON.parse(t);if(!o.z)return Promise.resolve(o);const b=Uint8Array.from(atob(o.z),c=>c.charCodeAt(0));return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text().then(JSON.parse)};
function loadFiles(){if(F&&D&&F.v===(D.fv||D.v)||busyF)return busyF||Promise.resolve();return busyF=(LOCAL?script("files.js"):api("getFiles").then(t=>{if(t){keep("files",t);return unz(t).then(SM_FILES)}}).catch(e=>F?null:kept("files").then(t=>{if(t)return unz(t).then(SM_FILES);throw e}))).catch(fail).then(()=>{busyF=null})}
let OKT=Date.now();
/* 網頁放著很久（整晚）時，Google 的連線可能卡住不回應：每次最多等 30 秒，連續 3 分鐘沒更新就整頁重新載入 */
const tmo=p=>Promise.race([p,new Promise((_,n)=>setTimeout(()=>n(new Error("timeout")),30000))]);
function poll(){if(document.hidden||PWA&&!K)return;if(LOCAL)return script("ping.js").catch(()=>{});if(Date.now()-OKT>180000&&!LOCAL){OKT=Date.now();if(PWA){location.reload();return}return tmo(api("getState")).then(t=>{OKT=Date.now();gotState(t);return loadData()}).catch(fail)}return tmo(api("getState")).then(t=>{OKT=Date.now();gotState(t)}).catch(fail)}
const li=id=>Math.max(0,D.locs.findIndex(l=>l.id===id)),st=j=>S.jobs&&S.jobs[j.id]||{state:"waiting"},isPkg=n=>/\.(app|bundle|photoslibrary|lrdata|lrcat-data|fcpbundle|musiclibrary|tvlibrary)$/i.test(n);
function node(i,p){let n=D.trees[i];for(const x of p){n=n[6].find(k=>k[0]===x);if(!n)return null}return n}
function delta(i){let d=0;J.forEach(j=>{const x=st(j),z=j.size||0;if(x.state==="done"||j.from===j.to)return;if(li(j.to)===i)d+=Math.max(0,z-(x.state==="copying"&&D.locs[i].kind!=="cloud"?x.done||0:x.state==="uploading"?z:0));if(li(j.from)===i&&j.mode==="move")d-=z});return d}
const jobOf=(i,p)=>{const s=p.join("/"),id=D.locs[i].id;return J.find(j=>j.from===id&&st(j).state!=="done"&&(j.path===s||s.startsWith(j.path+"/")))};
const EXT={v:["影片",/^(mp4|mov|mxf|mts|m2ts|avi|mkv|m4v|webm|wmv|lrf|insv)$/,"#8e5bd9"],i:["照片",/^(jpe?g|png|heic|heif|tiff?|raw|arw|cr[23]|dng|nef|gif|webp|bmp)$/,"#2f9e63"],a:["聲音",/^(mp3|wav|m4a|aac|aif+|flac|ogg)$/,"#d6457a"],p:["專案檔",/^(prproj|aep|aepx|psd|psb|ai|indd|drp|fcpxml|mogrt|aet|lrcat|xd|fig)$/,"#4656d8"],d:["文件",/^(pdf|docx?|pptx?|xlsx?|key|pages|numbers|txt|csv|srt|rtf|md)$/,"#c96a12"],z:["壓縮檔",/^(zip|rar|7z|gz|tar|dmg|pkg|iso|exe)$/,"#71717a"]};
function kind(n,dir){if(dir)return isPkg(n)?["App 套件","z"]:["資料夾","f"];const e=(n.match(/\.([^.]+)$/)||["",""])[1].toLowerCase();for(const k in EXT)if(EXT[k][1].test(e))return[EXT[k][0],k,e];return["檔案","z",e]}
const mk=(i,p,k)=>({i,p,dir:true,open:!isPkg(k[0]),name:k[0],size:k[1],n:k[2],t:k[3],only:k[4],dup:k[5],kids:k[6],id:i+"/"+p.join("/")});
function mkf(i,d,r){const p=(d?d.split("/"):[]).concat(r[1]);return{i,p,dir:false,name:r[1],size:r[2],n:1,t:r[4]||0,only:r[3]===1<<i?r[2]:0,dup:D.locs.map((x,j)=>j!==i&&r[3]>>j&1?r[2]:0),near:r[5]||0,id:i+"/"+p.join("/")}}
/* 目錄樹只到第 5 層，再深的資料夾用檔案清單拼出來 */
function synth(i,p){const s=p.join("/"),pre=s?s+"/":"",m={};if(!FX[i])return[];FX[i].forEach((a,d)=>{if(!d.startsWith(pre)||d===s)return;const nm=d.slice(pre.length).split("/")[0],k=m[nm]||(m[nm]=[nm,0,0,0,0,D.locs.map(()=>0),[]]);a.forEach(r=>{k[1]+=r[2];k[2]++;k[3]=Math.max(k[3],r[4]||0);if(r[3]===1<<i)k[4]+=r[2];else D.locs.forEach((x,j)=>{if(j!==i&&r[3]>>j&1)k[5][j]+=r[2]})})});return Object.values(m)}
function kids(i,p,only){const n=p.length<=5?node(i,p):null;let a=(n&&p.length<5?n[6]:synth(i,p)).map(k=>mk(i,p.concat(k[0]),k));if(!only&&FX[i]){const d=p.join("/");a=a.concat((FX[i].get(d)||[]).map(r=>mkf(i,d,r)))}return a}
function self(i,p){const n=p.length<=5?node(i,p):null;if(n)return mk(i,p,n);const k=synth(i,p.slice(0,-1)).find(x=>x[0]===p[p.length-1]);if(k)return mk(i,p,k);const d=p.slice(0,-1).join("/"),r=FX[i]&&(FX[i].get(d)||[]).find(x=>x[1]===p[p.length-1]);return r?mkf(i,d,r):null}
function where(it){const s=it.size||1,o=it.dup.map((b,j)=>[b/s,D.locs[j].name]).filter(x=>x[0]>.02).sort((a,b)=>b[0]-a[0]),u=it.only/s;return{o,u,t:o.map(x=>x[1]+(x[0]>.97?"":" "+Math.round(x[0]*100)+"%")).join("、"),one:u>.02?(o.length?gb(it.only)+" 只有這裡":"只有這裡"):""}}
const whereH=it=>{const w=where(it);return w.t||w.one?esc(w.t)+(w.one?(w.t?"，":"")+'<span class="one">'+w.one+"</span>":""):'<span class="mu">空的</span>'};
function jobT(it){const j=jobOf(it.i,it.p);return j?j.mode==="trash"?st(j).state==="stopped"?"刪除停下來了":"要丟到垃圾桶":(st(j).state==="waiting"?(j.mode==="copy"?"要複製到 ":"要搬到 "):T[st(j).state]+" → ")+D.locs[li(j.to)].name:""}
/* 備份狀態：只講三種，細節放在資訊裡 */
const short=n=>n.split(" ").pop();
function bk(it){if(!it.size)return null;if(it.near)return{c:"part",t:"同名但不同",w:"在 "+D.locs.filter((l,j)=>it.near>>j&1).map(l=>short(l.name)).join("、")};const q=1-it.only/it.size,W=m=>it.dup.map((b,j)=>b/it.size>m?short(D.locs[j].name):"").filter(Boolean).join("、"),w=W(.9)||W(.02);return q>.98?{c:"ok",t:"已備份",w:"在 "+w}:q<.02?{c:"no",t:"沒有備份",w:""}:{c:"part",t:"部分備份",w:Math.round(q*100)+"%"}}
const bkH=(it,x)=>{const b=bk(it);return b?'<span class="bk '+b.c+'"><i></i>'+b.t+"</span>"+(b.w&&!x?' <span class="mu">'+esc(b.w)+"</span>":""):'<span class="mu">空的</span>'};
/* 檢視與排序：每個資料夾各自記住，沒設定就沿用上一層 */
let PF=LS.get("sm_pref2",{}),FOLD=LS.get("sm_fold",{});try{localStorage.removeItem("sm_fav")}catch(e){}
const DEF=()=>({v:"list",s:"size",d:-1});
function pref(){const b=DEF();if(V.t!=="dir")return Object.assign(b,PF["#"+V.t]||{});const a=[V.l,...V.p];for(let n=a.length;n;n--){const x=PF[a.slice(0,n).join("/")];if(x)return Object.assign(b,x)}return b}
function setPref(o){const k=V.t==="dir"?[V.l,...V.p].join("/"):"#"+V.t;PF[k]=Object.assign(pref(),o);LS.set("sm_pref2",PF);body();bar()}
function sorted(a){const f=pref(),c={name:(x,y)=>x.name.localeCompare(y.name,"zh-Hant",{numeric:true}),kind:(x,y)=>kind(x.name,x.dir)[0].localeCompare(kind(y.name,y.dir)[0],"zh-Hant")||y.size-x.size,date:(x,y)=>x.t-y.t,size:(x,y)=>x.size-y.size}[f.s];return a.sort((x,y)=>c(x,y)*f.d)}
/* ---------- 網址 ---------- */
const enc=a=>a.map(encodeURIComponent).join("/");
const toHash=v=>v.t==="dir"?"b/"+enc([v.l,...v.p]):v.t==="search"?"s/"+enc([v.sc||"*",v.q]):v.t==="dupes"?"dupes/"+enc([v.sc||"*"]):v.t;
function fromHash(h){try{const a=String(h||"").replace(/^#/,"").split("/").map(decodeURIComponent);if(a[0]==="b"&&a[1])return{t:"dir",l:a[1],p:a.slice(2)};if(a[0]==="s")return{t:"search",sc:a[1]||"*",q:a[2]||""};if(a[0]==="dupes")return{t:"dupes",sc:a[1]||"*"};if(["recent","jobs","home","health"].includes(a[0]))return{t:a[0]}}catch(e){}return null}
function setUrl(v,rep){const h=toHash(v);if(GAS){if(google.script.history)google.script.history[rep?"replace":"push"]({y:0},null,h)}else history[rep?"replaceState":"pushState"]({},"","#"+h)}
function home0(){return{t:"home"}}
function fix(){if(!D)return;if(V.t==="dir"){if(!D.locs.some(l=>l.id===V.l))V=home0();while(V.p.length&&!self(li(V.l),V.p)&&F)V=Object.assign({},V,{p:V.p.slice(0,-1)})}}
const YS={};
function go(v,rep){YS[toHash(V)]=DK?$("body").scrollTop:scrollY;V=v;SEL.clear();anchor=foc=-1;MODE=false;shown=200;document.body.classList.remove("open");fix();setUrl(V,rep);menuOff();draw();top0(0)}
const top0=y=>{DK?$("body").scrollTop=y:scrollTo(0,y)};
function back(h){const v=fromHash(h)||home0();if(toHash(v)===toHash(V)&&!MODE)return;V=v;SEL.clear();anchor=foc=-1;MODE=false;shown=200;fix();menuOff();if($("dlg").open)$("dlg").close();draw();top0(YS[toHash(V)]||0)}
/* ---------- 外殼 ---------- */
function shell(){DK=mq.matches;document.body.className=DK?"d":"m";
 $("app").innerHTML=DK?'<nav id="side" aria-label="位置"></nav><main id="main"><div id="bar" role="toolbar" aria-label="工具列"></div><div id="ban"></div><div id="body"></div><div id="act" role="toolbar" aria-label="選取項目的動作" hidden></div></main><aside id="panel" hidden></aside>':'<header id="bar"></header><div id="ban"></div><main id="body"></main>';
 $("tabs").innerHTML="";if(DK)$("body").addEventListener("scroll",more)}
function draw(){if(PWA&&!K)return setup();if(!D){$("body").innerHTML='<div class="sks">'+'<div class="sk"></div>'.repeat(8)+"</div>";ban();return}fix();side();bar();ban();body();tabs();panel()}
function refresh(force){if(!D||PWA&&!K)return;const s=JSON.stringify([J,S.jobs,QT]);if(!force&&s===sig)return;const same=s===sig;sig=s;tabs();jobsBadge();appBadge();if(drag||!$("menu").hidden||band)return;side();keepBody();if(PAN)panel(true)}
function keepBody(){const y=DK?$("body").scrollTop:scrollY,f=document.activeElement&&document.activeElement.closest("[data-x]"),id=f&&IT[+f.dataset.x]&&IT[+f.dataset.x].id;if(document.activeElement&&document.activeElement.id==="q"&&!DK)list();else body();top0(y);if(id){const e=document.querySelector('[data-x="'+IT.findIndex(x=>x.id===id)+'"]');if(e)e.focus({preventScroll:true})}}
function setup(){$("tabs").innerHTML="";$("app").innerHTML='<div class="setup" id="body"><h1>儲存地圖</h1><p>這台裝置還沒連接你的目錄。</p><p class="mu">用這台裝置打開雲端版網頁，按「安裝手機 App」，就會自動連接。也可以把連接連結貼在這裡（在已連接的裝置打開「設定」，按「拷貝連接連結」）：</p><input id="lnk" placeholder="貼上連接連結" aria-label="連接連結" autocomplete="off"><button class="b1" id="cn">連接</button><p class="s mu" style="margin-top:16px">iPhone 和 iPad 請用 Safari 打開，連接後按分享按鈕，選「加入主畫面」。</p></div><div id="bar" hidden></div><div id="ban"></div>'}
function ban(){const b=$("ban");if(b)b.innerHTML=off?'<div class="ban" role="status">目前離線，顯示上次的內容。連上網路後才能排搬移。</div>':err?'<div class="ban err" role="alert"><span style="flex:1">'+esc(err)+'</span><button data-a="retry">重試</button></div>':""}
function stamp(){const e=$("stamp");if(e)e.textContent="Mac 上次回報："+ago(D.check)}
const LI={mac:"laptop",disk:"disk",cloud:"cloud"};
function capH(i){const v=D.locs[i].vol,d=delta(i);if(!v)return"";const u=v[1]/v[0]*100;return'<span class="cap'+(u+Math.max(0,d/v[0]*100)>90?" full":"")+'"><i style="width:'+(d<0?Math.max(0,u+d/v[0]*100):u)+'%"></i>'+(d?'<i class="p" style="width:'+Math.min(100-(d>0?u:0),Math.abs(d)/v[0]*100)+'%"></i>':"")+"</span>"}
const late=l=>l.kind==="disk"&&!l.on&&l.due&&Date.now()/1000>l.due;
const stOf=l=>l.kind==="disk"?l.on?'<span class="good">已接上 Mac</span>':late(l)?'<span class="one">'+ago(l.seen||l.scan).replace("前","")+"沒接上了</span>":"沒接上，"+ago(l.seen||l.scan):"";
/* 太久沒接上的硬碟：總覽上方提醒（Mac 也會跳通知） */
function remH(){const a=D.locs.filter(late);if(!a.length)return"";return'<div class="rem" role="status">'+ic("disk",DK?20:24)+'<span><b>'+esc(a.map(l=>l.name).join("、"))+" 該接上 Mac 了</b><br><span class=\"s mu\">"+(J.some(j=>st(j).state==="waiting"&&a.some(l=>l.id===j.from||l.id===j.to))?"有排好的搬移在等它。":"")+"接上幾分鐘，會確認裡面的檔案、更新目錄，之後就可以拔掉。</span></span></div>"}
function locH(i){const l=D.locs[i],v=l.vol,cur=V.t==="dir"&&V.l===l.id;
 return'<button class="si loc'+(l.kind==="disk"&&!l.on?" offl":"")+'" data-l="'+l.id+'" data-drop="'+l.id+'"'+(cur?' aria-current="page"':"")+' title="'+esc(l.name+(l.kind==="disk"?l.on?"，已接上 Mac":"，沒接上":""))+'">'+ic(LI[l.kind])+'<span class="t"><span class="r"><span class="n">'+esc(l.name)+'</span><span class="s mu">'+(v?"剩 "+gb(v[2]):gb(D.trees[i][1]))+"</span></span>"+capH(i)+"</span></button>"}
/* 總覽：每個位置一張卡 */
/* 大數字：「剩」和單位用一般字級，數字放大 */
const bigN=(p,z)=>{const m=String(z).match(/^([\d.,]+)\s*(.*)$/);return(p?'<span class="u">'+p+"</span>":"")+(m?m[1]+'<span class="u">'+m[2]+"</span>":esc(z))};
/* 容量地圖：容量條上，最大的幾個資料夾各佔一段，其餘已用一段，排好要搬進來的一段，剩下是空的 */
function mapH(i,top){const l=D.locs[i],v=l.vol,d=delta(i);if(!v)return capH(i);const T=v[0],used=v[1],sum=top.reduce((a,k)=>a+k[1],0),rest=Math.max(0,used-sum),pl=d>0?Math.min(d,Math.max(0,T-used)):0,w=x=>(x/T*100).toFixed(3)+"%";
 return'<span class="mapb'+(used/T>.9?" full":"")+'" role="img" aria-label="'+esc("已用 "+gb(used)+"，共 "+gb(T)+(top.length?"，最大的是 "+top.map(k=>k[0]+" "+gb(k[1])).join("、"):""))+'">'+top.map((k,j)=>'<i class="g'+j+'" style="width:'+w(k[1])+'"></i>').join("")+(rest?'<i class="gr" style="width:'+w(rest)+'"></i>':"")+(pl?'<i class="gp" style="width:'+w(pl)+'"></i>':"")+"</span>"}
function tile(i){const l=D.locs[i],v=l.vol,d=delta(i),t=D.trees[i],top=t[6].slice().sort((a,b)=>b[1]-a[1]).slice(0,DK?4:3),mx=top.length?top[0][1]:1,left=v?v[2]-d:0;
 if(!DK)return'<button class="card si tl2" data-l="'+l.id+'">'+ic(LI[l.kind],24)+'<span class="t"><span class="r"><b class="n">'+esc(l.name)+"</b><b>"+(v?"剩 "+gb(v[2]):gb(t[1]))+"</b></span>"+capH(i)+'<span class="r s mu"><span>'+(Math.abs(d)>1e6?v&&left<1e10?'<span class="one">排好的搬完會不夠放</span>':'<span class="to">搬完'+(v?"剩 "+gb(left):"共 "+gb(t[1]+d))+"</span>":v?"已用 "+gb(v[1])+" / "+gb(v[0]):"雲端硬碟裡的檔案")+"</span><span>"+(l.err?'<span class="one">'+esc(l.err)+"</span>":stOf(l))+"</span></span></span>"+ic("right",16)+"</button>";
 return'<section class="tile" data-drop="'+l.id+'"><button class="th" data-l="'+l.id+'"><span class="r"><span class="tn">'+ic(LI[l.kind])+esc(l.name)+"</span>"+ic("right",16)+'</span><span class="big1">'+(v?bigN("剩 ",gb(v[2])):bigN("",gb(t[1])))+"</span>"+mapH(i,top)+'<span class="r s mu"><span>'+(v?"已用 "+gb(v[1])+"，共 "+gb(v[0]):"雲端硬碟裡的檔案")+"</span><span>"+stOf(l)+"</span></span>"+
 (l.err?'<span class="s one">'+esc(l.err)+"</span>":"")+(Math.abs(d)>1e6?'<span class="s '+(v&&left<1e10?"one":"to")+'">'+(v&&left<1e10?"排好的搬完會不夠放":"排好的搬完後，"+(v?"剩 "+gb(left):"共 "+gb(t[1]+d)))+"</span>":"")+"</button>"+
 (top.length?'<div class="tops">'+top.map(k=>'<button data-l="'+l.id+'" data-fp="'+esc(JSON.stringify([k[0]]))+'"><i class="sw g'+top.indexOf(k)+'"></i><span class="n">'+esc(k[0])+'</span><span class="s mu">'+gb(k[1])+"</span></button>").join("")+"</div>":'<p class="s mu" style="padding:0 4px">接上 Mac 後會自動掃描</p>')+"</section>"}
function nowH(){const a=J.filter(j=>st(j).state!=="done");if(!a.length)return"";const b=a.filter(j=>busy(st(j))),e=a.filter(j=>st(j).state==="stopped").length,up=b.filter(j=>st(j).state==="uploading"),g=b.length&&up.length===b.length&&b.length>1;let t,u,p=null;
 if(g){const T0=up.reduce((s,j)=>s+(st(j).total||j.size||0),0),U=up.reduce((s,j)=>s+(st(j).up||0),0),R=up.reduce((s,j)=>s+(st(j).rate||0),0);t="上傳到 Google · "+up.length+" 項";u=gb(U)+" / "+gb(T0)+(R>1e4?" · "+gb(R)+"／秒 · 還要"+left((T0-U)/R):"");p=U/T0*100}
 else if(b.length){const c=b.find(j=>st(j).state==="copying")||b[0],q=prog(st(c),c);t=q.t+"「"+mid(c.path.split("/").pop(),24)+"」";u=q.a+(a.length>1?" · 另外還有 "+(a.length-1)+" 項":"");p=q.p}
 else{const w=st(a[0]).msg;t=e?e+" 項停下來了，需要看一下":w&&st(a[0]).done?"「"+a[0].path.split("/").pop()+"」等一下再繼續":a.length+" 項排隊中";u=w&&st(a[0]).done?w+"，1 分鐘內會接著做":waitT(a[0])}
 return'<button class="now" data-tab="jobs">'+ic("swap")+'<span class="t"><b>'+esc(t)+"</b>"+(p!=null?'<span class="cap run"><i style="width:'+p+'%"></i></span>':"")+'<span class="s mu">'+esc(u)+"</span></span>"+ic("right",16)+"</button>"}
/* 進行中的項目：速度、剩餘時間、目前檔案；兩次回報之間照速度往前推，畫面不會停住 */
let seen=0,wantV=0,wantT=0;
const busy=x=>x.state==="copying"||x.state==="uploading";
function left(s){s=Math.max(0,s);return s<90?"不到 2 分鐘":s<5400?"約 "+Math.round(s/60)+" 分鐘":"約 "+(s/3600).toFixed(s<36000?1:0)+" 小時"}
function prog(x,j){const up=x.state==="uploading",tot=x.total||j.size||1,base=up?x.up||0:x.done||0,age=Math.max(0,Date.now()/1000-(S.check||0)),r=x.rate||0,chk=!up&&x.act==="check",now=Math.min(tot,base+(up||chk?0:r*Math.min(25,(Date.now()-seen)/1000)));
 const a=[gb(now)+" / "+gb(tot)];if(r>1e4&&!chk)a.push(gb(r)+"／秒","還要"+left((tot-now)/r));
 const b=up?(x.left!=null?"還有 "+x.left.toLocaleString()+" 個檔案，共 "+x.n.toLocaleString()+" 個"+(r>=1e4?"":!x.up&&J.some(k=>k.id!==j.id&&st(k).state==="uploading"&&st(k).up)?"。還沒輪到，前面的先傳":"。大檔案整個傳完才會計入"):x.msg||""):x.file?(chk?"核對 ":"")+mid(x.file,DK?56:34)+(x.n?"（第 "+x.i.toLocaleString()+"／"+x.n.toLocaleString()+" 個）":""):"";
 return{p:now/tot*100,a:a.join(" · "),b,t:up?"上傳到 Google":chk?"核對中":"複製中",old:age>480?(Date.now()-OKT>90000?"網頁 "+Math.round((Date.now()-OKT)/6e4)+" 分鐘沒連上，畫面不是最新的":"Mac "+Math.round(age/60)+" 分鐘沒有回報了，可能在睡覺或關機"):"",age:Math.round(age)}}
const liveH=(x,j)=>{const q=prog(x,j);return'<div class="live" data-live="'+j.id+'"><div class="cap run'+(q.old?" off":"")+'"><i style="width:'+q.p+'%"></i></div><div class="s"><b class="lt"><span class="dot'+(q.old?" off":"")+'"></span>'+q.t+'</b> <span class="la">'+esc(q.a)+'</span></div><div class="s mu lb">'+esc(q.b)+'</div><div class="s '+(q.old?"one":"mu")+' lc">'+(q.old||q.age+" 秒前更新")+'</div><button class="lk lr" data-a="rel"'+(q.old?"":" hidden")+">重新載入</button></div>"};
/* 裝成 App 時，Dock 圖示上顯示搬移進度（百分比） */
let BADGE=-1;function appBadge(){if(!navigator.setAppBadge)return;const a=J.filter(j=>busy(st(j)));let d=0,t=0;a.forEach(j=>{const x=st(j);d+=x.done||0;t+=x.total||0});const p=t>0?Math.max(1,Math.min(99,Math.floor(d/t*100))):0;if(p===BADGE)return;BADGE=p;(p?navigator.setAppBadge(p):navigator.clearAppBadge()).catch(()=>{})}
function tickLive(){appBadge();document.querySelectorAll("[data-live]").forEach(e=>{const j=J.find(j=>j.id===e.dataset.live);if(!j||!busy(st(j)))return;const q=prog(st(j),j),g=c=>e.querySelector(c);g(".cap i").style.width=q.p+"%";g(".la").textContent=q.a;g(".lc").textContent=q.old||(q.age<90?q.age+" 秒前更新":Math.round(q.age/60)+" 分鐘前更新");const r=g(".lr");if(r)r.hidden=!q.old})}
function waitT(j){const cp=J.filter(k=>k.id!==j.id&&st(k).state==="copying");if(cp.length&&!(j.mode==="trash"&&cp.every(k=>![k.from,k.to].includes(j.from))))return"前面的跑完就開始";const o=[j.from,j.to].map(x=>D.locs[li(x)]).filter(l=>!l.on).map(l=>l.name);return o.length?"等 "+[...new Set(o)].join("、")+" 接上":"Mac 會在 1 分鐘內開始"}
const sec=(k,n)=>'<button class="sh" data-a="fold" data-k="'+k+'" aria-expanded="'+!FOLD[k]+'">'+n+ic("down",DK?16:20)+"</button>";
function side(){if(!DK)return;const a=document.activeElement,k=a&&a.closest("#side")&&(a.dataset.l||a.dataset.k);
 const nav=(t,i,n)=>'<button class="si" data-tab="'+t+'"'+(V.t===t?' aria-current="page"':"")+">"+ic(i)+'<span class="t">'+n+"</span>"+(t==="jobs"?'<em id="jb" hidden></em>':"")+"</button>";
 $("side").innerHTML='<div class="brand">儲存地圖</div>'+nav("home","home","總覽")+nav("recent","clock","最近修改")+nav("dupes","copy","重複檔案")+nav("health","pulse","硬碟健康")+(CAN?nav("jobs","swap","處理進度"):"")+sec("loc","位置")+(FOLD.loc?"":D.locs.map((l,i)=>locH(i)).join(""))+'<div class="foot s mu"><button class="si sset" data-a="set">'+ic("gear")+'<span class="t">設定</span></button><span id="stamp"></span>'+(GAS&&D.app?'<br><a target="_blank" rel="noreferrer" href="'+esc(D.app)+'">安裝手機 App</a>':"")+"</div>";jobsBadge();stamp();
 if(k){const e=$("side").querySelector('[data-l="'+k+'"],[data-k="'+k+'"]');if(e)e.focus()}}
const live=()=>J.filter(j=>st(j).state!=="done").length;
function jobsBadge(){const e=$("jb");if(e){const n=live();e.hidden=!n;e.textContent=n}}
function tabs(){if(DK||!D)return;const t=V.t==="dir"||V.t==="search"?"home":V.t,n=live();
 $("tabs").innerHTML=MODE?[["mv","move","搬移"],["cp","copy","複製"],["inf","info","資訊"],["del","trash","刪除"]].map(x=>'<button class="tab ac" data-a="'+x[0]+'"'+(SEL.size&&(CAN||x[0]==="inf")&&!(SEL.size>1&&x[0]==="inf")?"":" disabled")+">"+ic(x[1],24)+x[2]+"</button>").join(""):
 [["home","home","總覽"],["recent","clock","最近修改"],["dupes","copy","重複"],["health","pulse","健康"],["jobs","swap","處理進度"]].map(x=>'<button class="tab" data-tab="'+x[0]+'"'+(t===x[0]?' aria-current="page"':"")+">"+ic(x[1],24)+x[2]+(x[0]==="jobs"&&n?"<em>"+n+"</em>":"")+"</button>").join("")}
const title=()=>V.t==="dir"?V.p.length?V.p[V.p.length-1]:D.locs[li(V.l)].name:{recent:"最近修改",dupes:"重複檔案",health:"硬碟健康",jobs:"處理進度",home:"總覽",search:"搜尋"}[V.t];
const sfH=()=>'<label class="sf">'+ic("search",DK?16:20)+'<input id="q" type="search" placeholder="搜尋'+(DK?"":"檔案和資料夾")+'" aria-label="搜尋檔案和資料夾" autocomplete="off" enterkeyhint="search" value="'+esc(V.t==="search"?V.q:"")+'"><button type="button" data-a="clr" aria-label="清除搜尋"'+(V.t==="search"&&V.q?"":" hidden")+">"+ic("x",DK?16:20)+"</button></label>";
const VW=[["list","list","列表"],["icon","grid","圖示"],["map","map","分布圖"]],SO=[["name","名稱"],["kind","種類"],["date","日期"],["size","大小"]];
function bar(){if(!D)return;const f=pref(),dir=V.t==="dir",n=SEL.size;
 if(DK){const q=$("q"),had=q&&document.activeElement===q,pos=had&&q.selectionStart;
  const has=dir||V.t==="search"||V.t==="recent"||V.t==="dupes";let c="";
  if(dir){const a=[D.locs[li(V.l)].name,...V.p],cut=a.length>4;a.forEach((x,i)=>{if(cut&&i>0&&i<a.length-2){if(i===1)c+=ic("right",16)+'<button data-a="cm" aria-label="中間的資料夾">…</button>';return}c+=(i?ic("right",16):"")+'<button data-up="'+i+'" data-drop="'+V.l+'"'+(i===a.length-1?' aria-current="page"':"")+">"+esc(x)+"</button>"})}else c='<button aria-current="page">'+title()+"</button>";
  $("bar").innerHTML='<div class="grp"><button class="tb" id="tog" data-a="tog" aria-label="顯示側邊欄" title="顯示側邊欄">'+ic("side")+'</button><button class="tb hm2" data-tab="home" aria-label="回總覽" title="回總覽"'+(V.t==="home"?' aria-current="page"':"")+">"+ic("home")+'</button><button class="tb" data-a="upd" aria-label="回上一層" title="回上一層"'+(dir||V.t==="search"?"":" hidden")+">"+ic("left")+'</button></div><nav id="crumb" aria-label="路徑">'+c+"</nav>"+
   (has?'<div class="seg" role="group" aria-label="檢視方式">'+VW.filter(x=>dir||x[0]!=="map").map(x=>'<button data-vw="'+x[0]+'" aria-pressed="'+(f.v===x[0])+'">'+x[2]+"</button>").join("")+"</div>":"")+'<div class="grp">'+(dir||V.t==="search"?'<button class="sb" data-a="sort" aria-haspopup="menu" aria-label="排序方式：'+SO.find(x=>x[0]===f.s)[1]+'">'+ic("sort",16)+"依"+SO.find(x=>x[0]===f.s)[1]+"</button>":"")+(dir&&canF(li(V.l))?'<button class="tb" data-a="fhere" aria-label="在 Finder 中開啟這個資料夾" title="在 Finder 中開啟這個資料夾">'+ic("finder")+"</button>":"")+relB("tb")+"</div>"+sfH();acts();
  if(had){$("q").focus();try{$("q").setSelectionRange(pos,pos)}catch(e){}}}
 else{const bk=dir||V.t==="search",z=n&&picked().reduce((a,x)=>a+x.size,0);
  $("bar").innerHTML='<div class="mb">'+(MODE?'<button class="rt" data-a="all">'+(n===IT.length?"取消全選":"全選")+'</button><h1 class="ct">已選 '+n+" 項 · "+gb(z)+'</h1><button class="rt" data-a="fin"><b>完成</b></button>':
   (bk?'<button class="bk" data-a="upd" aria-label="回上一層">'+ic("left",24)+"</button>":"")+'<h1 class="'+(bk?"sub":"")+'">'+esc(title())+"</h1>"+relB("rt")+(V.t==="home"?'<button class="rt" data-a="set" aria-label="設定"><i>'+ic("gear")+"</i></button>":"")+(V.t==="jobs"||V.t==="home"||V.t==="health"?"":'<button class="rt" data-a="mm" aria-label="更多" aria-haspopup="menu"><i>'+ic("more")+"</i></button>"))+"</div>"}}
/* 選了東西才出現的動作列。從選單進來的（右鍵、每列的 ⋯）只用選單，不再疊一條 */
let VIA=false,HAD=false;
function viaMenu(x){const on=SEL.has(IT[x].id);HAD=on&&!VIA;VIA=true;if(on)acts();else pick(x,null,true)}
function acts(){const e=$("act");if(!e)return;const a=picked(),n=a.length;const on=n&&!VIA;document.body.classList.toggle("picked",!!on);e.hidden=!on;if(!n)VIA=false;if(!on)return;const b=(k,i,t,c)=>'<button class="'+c+'" data-a="'+k+'">'+ic(i,16)+t+"</button>";
 e.innerHTML='<span class="cnt"><b>'+(n>1?n+" 個項目":esc(mid(a[0].name,22)))+'</b> <span class="mu">'+gb(a.reduce((s,x)=>s+x.size,0))+"</span></span>"+(CAN?b("mv","move","搬移到…","b1")+b("cp","copy","複製到…","b2"):"")+(n===1&&canF(a[0].i)?b("fnd","finder","Finder","b2"):"")+b("inf","info","取得資訊","b2")+(CAN?b("del","trash","刪除","b2 red"):"")+'<button class="tb" data-a="none" aria-label="取消選取" title="取消選取">'+ic("x")+"</button>"}
/* 重新載入：請 Mac 馬上重掃，掃完自動換成新的目錄。手機和安裝的 App 沒有瀏覽器的重新整理，所以先整頁重開（順便換新版）再重掃 */
let REL=false,ASK=0,AT=0,LOUD=false,AV=0;
const relB=c=>'<button class="'+c+" rl"+(REL?" spin":"")+'" data-a="rel" aria-label="'+(REL?"正在重新掃描":"重新載入")+'" title="'+(REL?"正在重新掃描":"重新載入，並請 Mac 重新掃描")+'"'+(REL?" disabled":"")+">"+ic("rel")+(REL?'<span class="syn">同步中…</span>':"")+"</button>";
function relEnd(t){REL=false;bar();if(LOUD&&t)toast(t);LOUD=false}
function askScan(loud){if(LOCAL||PWA&&!K||ASK)return Promise.resolve();LOUD=loud;AT=Date.now();AV=D&&D.v;if(loud){REL=true;bar();toast("正在請 Mac 重新掃描…")}
 return api("askScan").then(t=>{ASK=JSON.parse(t).q.scan||0;gotState(t);if(!ASK)throw new Error("old")}).catch(e=>{ASK=0;return loud?api("getState").then(gotState).then(()=>loadData()).then(()=>relEnd("已更新。Mac "+ago(D.check)+"回報")).catch(x=>{relEnd("現在連不上，顯示的是上次的內容");fail(x)}):0})}
/* 掃完了沒（每 3 秒看一次） */
function askTick(){if(!ASK)return;if((S.asked||0)>=ASK){if(D&&S.v&&S.v!==D.v&&Date.now()-AT<150000)return loadData();const n=D&&D.v!==AV;ASK=0;loadFiles().then(()=>relEnd(n?"已重新掃描，目錄是最新的":"已重新掃描，沒有變動"));return}
 if(Date.now()-AT>(J.some(j=>st(j).state==="copying")?15000:120000)){const c=J.some(j=>st(j).state==="copying");ASK=0;relEnd(c?"Mac 正在搬檔案，搬完會自動重新掃描":"Mac 沒有回應，可能在睡眠或關機。醒來後會自動重新掃描")}}
setInterval(()=>{if(ASK&&!document.hidden)(poll()||Promise.resolve()).then(askTick)},3000);
function reload(){if(REL)return;if(LOCAL){REL=true;bar();return loadData().then(()=>loadFiles()).then(()=>{LOUD=true;relEnd("已更新")})}
 if(PWA&&!off&&navigator.onLine){try{sessionStorage.setItem("sm_re","1")}catch(e){}return location.reload()}ASK=0;askScan(true)}
/* ---------- 內容 ---------- */
const folderS='<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 15a4 4 0 0 1 4-4h13.500a4 4 0 0 1 3 1.400L31 17.500h23a4 4 0 0 1 4 4V49a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z" fill="var(--folder2)"/><path d="M6 25h52v24a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z" fill="var(--folder)"/></svg>';
function icon(it){const k=kind(it.name,it.dir);if(k[1]==="f")return'<span class="ic">'+folderS+"</span>";const e=(k[2]||"App").slice(0,5).toUpperCase();return'<span class="ic"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 5h25l13 13v37a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z" fill="var(--paper)" stroke="var(--paperL)" stroke-width="1.500"/><path d="M39 5l13 13H42a3 3 0 0 1-3-3z" fill="var(--paperL)"/><rect x="10" y="34" width="42" height="15" fill="'+EXT[k[1]][2]+'"/><text x="31" y="45.200" font-size="10.500" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui,sans-serif">'+esc(e)+"</text></svg></span>"}
const at=(x,it)=>' data-x="'+x+'" tabindex="'+(x===Math.max(0,foc)?0:-1)+'" aria-selected="'+SEL.has(it.id)+'"'+(DK&&CAN?' draggable="true"':"")+(it.dir&&it.open&&V.t==="dir"?' data-drop="'+D.locs[it.i].id+'"':"")+(it.g!=null?' data-g="'+it.g%2+'"':"");
const pathT=it=>[D.locs[it.i].name,...it.p.slice(0,-1)].join(" › ")+(D.locs[it.i].on?"":"（沒接上）");
const pathS=it=>{const a=[D.locs[it.i].name,...it.p.slice(0,-1)];return(a.length>3?[a[0],"…",a[a.length-1]]:a).join(" › ")};
const subT=it=>{const j=jobT(it);return j?'<span class="to">'+esc(j)+"</span>":V.t!=="dir"?esc(DK?pathT(it):pathS(it)):bkH(it)};
const ckB=x=>'<button class="ckb" data-ck="'+x+'" role="checkbox" tabindex="'+(x===Math.max(0,foc)?0:-1)+'" aria-label="勾選" aria-checked="'+SEL.has(IT[x].id)+'">'+ic("check",16)+"</button>";
const moB=x=>'<button class="mo" data-mo="'+x+'" tabindex="-1" aria-label="更多" aria-haspopup="menu">'+ic("more")+"</button>";
/* 重複檔案：同一個位置裡，檔名和大小都一樣的。浪費最多的排前面，同一組放在一起 */
const DUP_MIN=1e5;
function dupes(){const sc=V.sc||"*",G=[];FX.forEach((m,i)=>{if(sc!=="*"&&D.locs[i].id!==sc)return;const g=new Map();m.forEach((r,d)=>r.forEach(x=>{if(x[2]<DUP_MIN)return;const k=x[1].toLowerCase()+"\0"+x[2];let a=g.get(k);if(!a)g.set(k,a=[]);a.push([d,x])}));g.forEach(a=>{if(a.length>1)G.push([i,a])})});
 G.sort((x,y)=>y[1][0][1][2]*(y[1].length-1)-x[1][0][1][2]*(x[1].length-1));dupes.n=G.length;dupes.w=G.reduce((s,g)=>s+g[1][0][1][2]*(g[1].length-1),0);dupes.f=G.reduce((s,g)=>s+g[1].length,0);const o=[];
 G.forEach((g,k)=>g[1].sort((a,b)=>a[0].localeCompare(b[0])).forEach(e=>{if(o.length<2000){const it=mkf(g[0],e[0],e[1]);it.g=k;it.gn=g[1].length;o.push(it)}}));return o}
function twins(it){const m=FX[it.i];if(!m||it.dir||it.size<DUP_MIN)return[];const n=it.name.toLowerCase(),o=[];m.forEach((r,d)=>r.forEach(x=>{if(x[2]===it.size&&x[1].toLowerCase()===n){const t=mkf(it.i,d,x);if(t.id!==it.id)o.push(t)}}));return o}
function dupCapsH(){const c=V.sc||"*",o=[["*","全部位置"]].concat(D.locs.map(l=>[l.id,l.name]));return'<div class="caps" role="group" aria-label="位置">'+o.map(x=>'<button data-sc="'+esc(x[0])+'" aria-pressed="'+(c===x[0])+'">'+esc(x[1])+"</button>").join("")+"</div>"}
function items(){if(V.t==="dir")return sorted(kids(li(V.l),V.p));
 if(V.t==="recent"){const a=[];FX.forEach((m,i)=>m.forEach((r,d)=>r.forEach(x=>{if(x[4]&&x[2]>=1e6)a.push([x[4],i,d,x])})));items.rn=a.length;return a.sort((x,y)=>y[0]-x[0]).slice(0,150).map(x=>mkf(x[1],x[2],x[3]))}
 if(V.t==="dupes")return dupes();
 if(V.t==="search"){const w=(V.q||"").normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean),R=[];if(!w.length)return[];const all=(V.sc||"*")==="*",[l,...sp]=all?[]:V.sc.split("/"),si=all?-1:li(l),pre=sp.length?sp.join("/")+"/":"",hit=s=>{s=s.toLowerCase();return w.every(x=>s.includes(x))};
  D.trees.forEach((t,i)=>{if(!all&&i!==si)return;(function f(n,p){n[6].forEach(k=>{const q=p.concat(k[0]);if(hit(k[0])&&(!pre||q.join("/").startsWith(pre)))R.push(mk(i,q,k));f(k,q)})})(t,[])});
  if(F)F.files.forEach((x,i)=>{if(!all&&i!==si)return;x.f.forEach(r=>{const d=x.d[r[0]];if((hit(r[1])||w.length>1&&hit(d+"/"+r[1]))&&(!pre||(d+"/").startsWith(pre)))R.push(mkf(i,d,r))})});
  items.n=R.length;const f=pref();return sorted(R).sort((a,b)=>f.s==="size"?b.dir-a.dir:0).slice(0,1000)}return[]}
function body(){if(!D)return;const b=$("body"),i=V.t==="dir"?li(V.l):0,l=D.locs[i];document.body.classList.toggle("sel",MODE);let h="";
 if(V.t==="home"){b.innerHTML=(DK?"":sfH()+(canInstall()?'<button class="b2 inst" data-a="ins">'+ic("phone")+"加到手機主畫面</button>":""))+remH()+nowH()+'<div class="tiles">'+D.locs.map((x,k)=>tile(k)).join("")+"</div>"+(DK?"":'<p class="s mu" id="stamp" style="margin:18px 4px"></p>'+(GAS&&D.app?'<p style="margin:0 4px"><a href="'+esc(D.app)+'" target="_blank" rel="noreferrer" style="color:var(--act);text-decoration:none;display:inline-block;padding:10px 0">安裝手機 App</a></p>':""));stamp();return}
 if(V.t==="jobs"){b.innerHTML='<div class="narrow">'+jobsH()+"</div>";return}
 if(V.t==="health"){b.innerHTML='<div class="narrow hl">'+healthH()+"</div>";return}
 h="";
 if(V.t==="dir"){const s=self(i,V.p);h+='<div class="sum mu" id="sum">'+(!DK&&V.p.length?esc([l.name,...V.p.slice(0,-1)].join(" › "))+"<br>":"")+(s?gb(s.size)+(s.only>1e6?" · "+gb(s.only)+" 沒有備份":""):"")+(l.on?"":" · 硬碟沒接上，這是 "+ago(l.scan)+"的目錄")+"</div>"}else h+='<div class="sum mu" id="sum"></div>';
 if(!DK)h=sfH()+h;if(V.t==="search")h+=capsH();if(V.t==="dupes")h+=dupCapsH();
 if(DK&&CAN&&V.t==="dir"&&!LS.get("sm_tip",0))h+='<div class="tip"><span>連按兩下打開資料夾。要搬移，就把它<b>拖到左邊的位置</b>，或點一下再按下面的「搬移到…」。</span><button data-a="tip">知道了</button></div>';
 b.innerHTML=h+'<div id="list"></div>'+(V.t==="dir"&&l.kind==="mac"&&!V.p.length?sysH(i):"");list();if(!DK)stick()}
/* Mac 上不在檔案清單裡的空間：只能看，不能搬或刪 */
function sysH(i){const l=D.locs[i],y=D.sys||{},u=l.vol?l.vol[1]:0,mine=D.trees[i][1],g=y.g||[],sum=g.reduce((a,x)=>a+x[1],0),rest=Math.max(0,u-mine-sum);if(!u||u-mine<1e9)return"";const mx=Math.max(rest,...g.map(x=>x[1]),1);
 const row=(n,z,t,k,d)=>{const a='<span class="sn">'+(k&&k.length?ic("right",16):'<i class="sp"></i>')+'<span class="x"><span>'+esc(n)+"</span>"+(t?'<span class="s mu">'+esc(t)+"</span>":"")+'</span></span><span class="sz">'+gb(z)+"</span>"+(d?"":'<span class="zb"><i style="width:'+z/mx*100+'%"></i></span>');return k&&k.length?"<details><summary>"+a+'</summary><div class="sk2">'+k.map(x=>row(x[0],x[1],"",x[2],1)).join("")+"</div></details>":'<div class="sr">'+a+"</div>"};
 return'<section class="sys"><h2>系統和 App</h2><p class="s mu">這台 Mac 已用 '+gb(u)+"：上面的檔案 "+gb(mine)+"，系統和 App "+gb(u-mine)+"。這一區只能看，不能在這裡搬移或刪除。</p>"+(g.length&&!y.full?'<p class="note">資源庫、照片圖庫和垃圾桶還看不到。到 Mac 的「系統設定 › 隱私權與安全性 › 完全取用磁碟」，把「儲存地圖」打開，幾分鐘後就會出現。</p>':"")+'<div class="card">'+g.map(x=>row(x[0],x[1],x[2],x[3])).join("")+row(g.length?"macOS 和其他":"還沒計算",rest,g.length?y.full?"系統本身、還原用的快照、讀不到的部分":"系統本身、快照，還有沒有權限看的部分":"Mac 有空時會自動算，大約幾分鐘")+"</div></section>"}
function capsH(){const c=V.sc||"*",o=[["*","全部位置"]];const from=V.from;if(from&&from.includes("/"))o.push([from,"「"+mid(from.split("/").pop(),16)+"」裡面"]);D.locs.forEach(l=>o.push([l.id,l.name]));return'<div class="caps" role="group" aria-label="搜尋範圍">'+o.map(x=>'<button data-sc="'+esc(x[0])+'" aria-pressed="'+(c===x[0])+'">'+esc(x[1])+"</button>").join("")+"</div>"}
function flat(a,d){let o=[];a.forEach(x=>{x.d=d;o.push(x);if(OPEN[x.id]&&x.dir)o=o.concat(flat(sorted(kids(x.i,x.p)),d+1))});return o}
function list(){const e=$("list");if(!e)return;const f=pref(),v=V.t!=="dir"&&f.v==="map"?"list":f.v;IT=items();if(v==="list"&&DK&&V.t==="dir")IT=flat(IT,0);
 const have=new Set(IT.map(x=>x.id));SEL.forEach(x=>have.has(x)||SEL.delete(x));
 if(V.t==="search"){$("sum").textContent=!V.q?"四個位置一起找，硬碟沒接上也找得到。":!F?"讀取檔案清單中…":IT.length?"共 "+items.n.toLocaleString()+" 筆"+(items.n>1000?"，顯示前 1,000 筆":"")+"。":"";const c=document.querySelector('[data-a="clr"]');if(c)c.hidden=!V.q}
 if(V.t==="dupes")$("sum").textContent=F?IT.length?"同一個位置裡同名、同大小的檔案，"+dupes.n.toLocaleString()+" 組（共 "+dupes.f.toLocaleString()+" 個檔案"+(dupes.f>2000?"，顯示前 2,000 個":"")+"），多佔 "+gb(dupes.w)+"。100 KB 以下不列，刪除前先確認是同一個檔案。":"":"讀取檔案清單中…";
 if(V.t==="recent")$("sum").textContent=F?IT.length?"四個位置裡 1 MB 以上的檔案共 "+(items.rn||IT.length).toLocaleString()+" 個，這裡列出最近修改的 "+IT.length+" 個。":"":"讀取檔案清單中…";
 if(!IT.length){e.innerHTML=V.t==="search"&&!V.q?"":!F&&V.t!=="dir"?'<div class="sks">'+'<div class="sk"></div>'.repeat(6)+"</div>":V.t==="search"?empty("search","找不到「"+V.q+"」",(V.sc||"*")!=="*"?"試試其他關鍵字，或改在「全部位置」搜尋":"試試只打一部分檔名"):V.t==="dupes"?empty("copy","沒有重複的檔案",(V.sc||"*")==="*"?"每個位置裡都沒有同名、同大小的檔案":"換一個位置看看"):V.t==="recent"?empty("clock","還沒有資料","等 Mac 下次掃描完，就會出現最近修改的檔案"):D.locs[li(V.l)].scan?(F?empty("folder","這個資料夾是空的","只有隱藏檔的話也不會列出來"):empty("folder","讀取檔案清單中…","")):empty("disk","還沒有目錄","把「"+D.locs[li(V.l)].name+"」接上 Mac，會自動掃描");return}
 if(v==="map")return map(e);const A=IT.slice(0,shown);
 if(v==="icon")e.innerHTML='<div class="grid" role="grid" aria-multiselectable="true">'+A.map((it,x)=>'<div class="gi it" role="gridcell"'+at(x,it)+" title=\""+esc(it.name)+'">'+icon(it)+ckB(x)+(DK?moB(x):"")+'<span class="nn">'+esc(mid(it.name,DK?30:24))+'</span><span class="s mu">'+gb(it.size)+"</span>"+(jobT(it)?'<span class="s to">'+esc(jobT(it))+"</span>":bk(it)?'<span class="s">'+bkH(it,1)+"</span>":"")+"</div>").join("")+"</div>";
 else if(!DK)e.innerHTML='<div class="card" role="listbox" aria-multiselectable="true">'+A.map((it,x)=>'<div class="li it" role="option"'+at(x,it)+">"+ckB(x)+icon(it)+'<span class="x"><span class="nn" title="'+esc(it.name)+'">'+esc(mid(it.name,46))+'</span><span class="s mu">'+(V.t==="recent"?day(it.t,1)+" · ":"")+gb(it.size)+" · "+(it.gn?"共 "+it.gn+" 份 · ":"")+subT(it)+"</span></span>"+moB(x)+"</div>").join("")+"</div>";
 else{const hs=(k,n,c)=>'<th class="'+c+'"'+(f.s===k&&V.t!=="recent"&&V.t!=="dupes"?' aria-sort="'+(f.d>0?"ascending":"descending")+'"':"")+">"+(V.t==="recent"||V.t==="dupes"?'<button disabled style="opacity:1">'+n+"</button>":'<button data-so="'+k+'">'+n+(f.s===k?ic(f.d>0?"up":"down",16):"")+"</button>")+"</th>";
  const mx=Math.max(1,...A.map(x=>x.size));
  e.innerHTML='<table role="treegrid" aria-multiselectable="true"><thead><tr>'+hs("name","名稱","c-n").replace(">",'><button class="ckb" id="cka" role="checkbox" aria-label="全選" title="全選" aria-checked="'+(SEL.size?SEL.size===IT.length?"true":"mixed":"false")+'">'+ic("check",16)+"</button>")+hs("size","大小","c-z")+'<th class="c-w"><span style="padding:6px 8px;display:block">'+(V.t==="dir"?"備份":"位置")+"</span></th>"+hs("date","修改日期","c-d")+'<th class="c-m"></th></tr></thead><tbody>'+A.map((it,x)=>{const tw=V.t==="dir"&&it.dir&&it.open;return'<tr class="it"'+at(x,it)+' aria-level="'+((it.d||0)+1)+'"'+(tw?' aria-expanded="'+!!OPEN[it.id]+'"':"")+'><td title="'+esc(it.name)+'"><span class="nm">'+ckB(x)+'<span style="width:'+(it.d||0)*20+'px;flex:none"></span>'+(V.t==="dir"?tw?'<button class="tw" data-tw="'+x+'" tabindex="-1" aria-label="展開或收合" aria-expanded="'+!!OPEN[it.id]+'">'+ic("right",16)+"</button>":'<span class="tw"></span>':"")+icon(it)+'<span class="x">'+esc(it.name)+'</span></span></td><td class="z"><span class="zz"><span class="zt">'+gb(it.size)+'</span><span class="zb"><i style="width:'+it.size/mx*100+'%"></i></span></span></td><td title="'+esc(V.t==="dir"?"":pathT(it))+'"><span class="path">'+subT(it)+'</span></td><td class="dt mu">'+day(it.t,1)+"</td><td>"+moB(x)+"</td></tr>"}).join("")+"</tbody></table>"}}
const empty=(i,a,b)=>'<div class="empty">'+ic(i,56)+"<b>"+esc(a)+"</b>"+esc(b)+"</div>";
function more(){if(!D||shown>=IT.length||pref().v==="map")return;const e=DK?$("body"):document.documentElement;if(e.scrollHeight-e.scrollTop-e.clientHeight<900){shown+=300;list()}}
function squarify(a,x,y,w,h){const out=[],k=w*h/a.reduce((s,b)=>s+b.v,0);a=a.slice();while(a.length){const side=Math.min(w,h),row=[];let sum=0,best=1e9,mx=0,mn=1e12;while(a.length){const v=a[0].v*k,s=sum+v,X=Math.max(mx,v),N=Math.min(mn,v),q=Math.max(side*side*X/(s*s),s*s/(side*side*N));if(row.length&&q>best)break;best=q;sum=s;mx=X;mn=N;row.push({a:v,it:a.shift()})}
 const th=sum/side;let p=0;row.forEach(r=>{const l=r.a/th;out.push(w>=h?{it:r.it,x,y:y+p,w:th,h:l}:{it:r.it,x:x+p,y,w:l,h:th});p+=l});if(w>=h){x+=th;w-=th}else{y+=th;h-=th}}return out}
function map(e){IT=IT.filter(x=>x.size>0).sort((a,b)=>b.size-a.size);const sum=IT.reduce((a,k)=>a+k.size,0),lim=DK?.003:.01,big=IT.filter(k=>k.size/sum>lim),rest=sum-big.reduce((a,k)=>a+k.size,0),q=big.map((n,x)=>({v:n.size,n,x}));if(rest/sum>.002)q.push({v:rest});IT=big;
 e.innerHTML='<div class="leg s mu"><span><i style="background:var(--one)"></i>沒有備份</span><span><i style="background:#257de0"></i>其他位置也有</span><span>面積是檔案大小</span></div><div id="map" role="grid" aria-multiselectable="true"></div>';const m=$("map"),W=m.clientWidth+2,H=m.clientHeight+2;
 m.innerHTML=squarify(q,0,0,W,H).map(r=>{const k=r.it.n,u=k?k.only/(k.size||1)*100:0,t=r.w>58&&r.h>48,s="left:"+r.x+"px;top:"+r.y+"px;width:"+Math.max(1,r.w-2)+"px;height:"+Math.max(1,r.h-2)+"px;background:"+(k?"linear-gradient(90deg,var(--oneT) "+u+"%,var(--twoT) "+u+"%)":"var(--track)");
  return k?'<div class="cell it" role="gridcell"'+at(r.it.x,k)+' title="'+esc(k.name+"，"+gb(k.size)+(u>2?"，"+gb(k.only)+" 沒有備份":""))+'" aria-label="'+esc(k.name+" "+gb(k.size))+'" style="'+s+'">'+(t?"<b>"+esc(k.name)+"</b>"+gb(k.size):"")+"</div>":'<button class="cell oth" data-a="mapo" style="'+s+'" title="其他較小的項目，'+gb(r.it.v)+'。按一下改用列表看" aria-label="其他較小的項目 '+gb(r.it.v)+'，按一下改用列表看">'+(t?"<b>其他</b>"+gb(r.it.v):"")+"</button>"}).join("")}
/* ---------- 選取 ---------- */
const picked=()=>IT.filter(x=>SEL.has(x.id));
function paint(){if(!DK){MODE=SEL.size>0;document.body.classList.toggle("sel",MODE)}const ca=$("cka");if(ca)ca.setAttribute("aria-checked",SEL.size&&SEL.size===IT.length?"true":SEL.size?"mixed":"false");document.querySelectorAll("[data-x]").forEach(e=>{const x=+e.dataset.x;const on=SEL.has(IT[x].id),c=e.querySelector(".ckb");e.setAttribute("aria-selected",on);if(c)c.setAttribute("aria-checked",on);e.tabIndex=x===Math.max(0,foc)?0:-1;if(c)c.tabIndex=e.tabIndex});bar();if(!DK)tabs();if(PAN==="info")panel(true)}
function pick(x,e,v){const it=IT[x];if(!it)return;VIA=!!v;foc=x;if(e&&e.shiftKey&&anchor>=0){SEL.clear();for(let k=Math.min(anchor,x);k<=Math.max(anchor,x);k++)SEL.add(IT[k].id)}else if(e&&(e.metaKey||e.ctrlKey)){SEL.has(it.id)?SEL.delete(it.id):SEL.add(it.id);anchor=x}else{SEL.clear();SEL.add(it.id);anchor=x}paint()}
function openIt(it){if(it.dir&&it.open)go({t:"dir",l:D.locs[it.i].id,p:it.p});else info(it)}
function reveal(it){go({t:"dir",l:D.locs[it.i].id,p:it.p.slice(0,-1)});const x=IT.findIndex(k=>k.id===it.id);if(x<0)return;if(x>=shown){shown=x+50;list()}if(DK)pick(x);const e=document.querySelector('[data-x="'+x+'"]');if(e)e.scrollIntoView({block:"center"})}
/* ---------- 選單 ---------- */
let mret=null;
function menu(x,y,a,o){o=o||{};mret=document.activeElement;const m=$("menu");m.innerHTML=(o.pv?'<div class="pv">'+icon(o.pv)+"<span><b>"+esc(mid(o.pv.name,40))+'</b><br><span class="s mu">'+gb(o.pv.size)+"</span></span></div>":"")+a.filter(Boolean).map((b,i)=>b==="-"?"<hr>":b.h?'<div class="h">'+b.h+"</div>":'<button role="'+("on"in b?"menuitemradio":"menuitem")+'" data-mi="'+i+'"'+("on"in b?' aria-checked="'+!!b.on+'"':"")+(b.no?" disabled":"")+(b.red?' class="red"':"")+">"+("on"in b?'<span class="ck">'+(b.on?ic("check"):"")+"</span>":ic(b.i))+"<span>"+esc(b.t)+"</span></button>").join("");
 menu.a=a.filter(Boolean);m.hidden=false;$("mask").hidden=false;$("mask").className=o.pv?"dim":"";const w=m.offsetWidth,h=m.offsetHeight;m.style.left=Math.max(8,Math.min(x||0,innerWidth-w-8))+"px";m.style.top=Math.max(8,Math.min(y||0,innerHeight-h-8))+"px";const f=m.querySelector("button:not(:disabled)");if(f)f.focus({preventScroll:true})}
function menuOff(){if($("menu").hidden)return;$("menu").hidden=$("mask").hidden=true;if(HAD){HAD=VIA=false;acts()}if(mret&&mret.isConnected)mret.focus({preventScroll:true})}
/* 在 Mac 的 Finder 開啟：網頁呼叫裝在 Mac 上的小工具（storagemap://），由它請 Finder 顯示 */
const MAC=/^Mac/.test(navigator.platform)&&!navigator.maxTouchPoints;
const hasF=i=>D.locs[i].kind==="mac"||D.locs[i].on,canF=i=>DK&&MAC&&hasF(i);
function finder(i,p){const l=D.locs[i];if(!hasF(i))return toast("「"+l.name+"」沒接上 Mac，接上後才能在 Finder 開啟");
 let ok=false;const hit=()=>{ok=true};addEventListener("blur",hit,{once:true});document.addEventListener("visibilitychange",hit,{once:true});
 const a=document.createElement("a");a.href="storagemap://open?l="+encodeURIComponent(l.id)+"&p="+encodeURIComponent(p.join("/"));a.target="_top";a.style.display="none";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>{removeEventListener("blur",hit);document.removeEventListener("visibilitychange",hit);if(!ok&&document.hasFocus())toast("Finder 沒有打開。這台 Mac 要先裝一次「在 Finder 開啟」工具",["看指令",()=>{$("dc").innerHTML='<div class="dd"><h2>安裝「在 Finder 開啟」</h2><p>在 Mac 的「終端機」貼上這一行，按 Enter。只要裝一次：</p><pre class="cmd">cd ~/AI_OS/軟體開發/StorageMap && zsh install.sh finder</pre><div class="bb"><button class="b1" data-a="dc">好</button></div></div>';$("dlg").showModal()}])},2500)}
function itemMenu(x,y,its){const it=its[0],one=its.length===1,f=one&&it.dir&&it.open,j=one&&jobOf(it.i,it.p);
 menu(x,y,[f&&{i:"open",t:"開啟",f:()=>openIt(it)},one&&canF(it.i)&&{i:"finder",t:it.dir&&it.open?"在 Finder 中開啟":"在 Finder 中顯示",f:()=>finder(it.i,it.p)},one&&V.t!=="dir"&&{i:"folder",t:"顯示所在資料夾",f:()=>reveal(it)},one&&(f||V.t!=="dir"||canF(it.i))&&"-",CAN&&{i:"move",t:one?"搬移到…":"搬移 "+its.length+" 個項目到…",no:!!j,f:()=>picker(its,"move")},CAN&&{i:"copy",t:"複製到…",no:!!j,f:()=>picker(its,"copy")},"-",one&&{i:"info",t:"取得資訊",f:()=>info(it)},!DK&&one&&{i:"sel",t:"選取",f:()=>{SEL.clear();SEL.add(it.id);paint()}},CAN&&"-",CAN&&{i:"trash",t:one?"刪除":"刪除 "+its.length+" 個項目",no:!!j,red:1,f:()=>askDel(its)}],{pv:!DK&&one&&it})}
function sortItems(){const f=pref();return[{h:"排序方式"},...SO.map(s=>({t:s[1],on:f.s===s[0],f:()=>setPref({s:s[0],d:s[0]==="name"||s[0]==="kind"?1:-1})})),"-",{t:"遞增",on:f.d>0,f:()=>setPref({d:1})},{t:"遞減",on:f.d<0,f:()=>setPref({d:-1})}]}
/* ---------- 資訊與搬移清單 ---------- */
function twH(it){const t=twins(it);if(!t.length)return"";return'<p style="margin:16px 0 4px"><b>同一個位置的重複檔案</b></p><p class="s mu">'+esc(D.locs[it.i].name)+" 裡還有 "+t.length+" 個同名、同大小的檔案：</p>"+t.slice(0,8).map(x=>'<button class="lk tl" data-rv="'+esc(x.id)+'">'+esc(pathT(x).replace(/^[^›]*› ?/,"")||"（最上層）")+"</button>").join("")+(t.length>8?'<p class="s mu">還有 '+(t.length-8)+" 個</p>":"")}
function infoH(a){if(!a.length)return'<p class="mu">選一個檔案或資料夾，這裡會顯示它的資訊。</p>';const z=a.reduce((s,x)=>s+x.size,0),it=a[0],act=CAN&&!DK?'<div class="acts"><button class="b1" data-pa="move">搬移到…</button><button class="b2" data-pa="copy">複製到…</button></div><button class="lk red dl" data-a="dela">刪除</button>':"";
 if(a.length>1)return'<div class="big">'+icon(it)+"<b>已選取 "+a.length+" 個項目</b><br><span class=\"mu\">共 "+gb(z)+"</span></div>"+act;const w=where(it),l=D.locs[it.i],j=jobT(it);
 return'<div class="big">'+icon(it)+"<b>"+esc(it.name)+"</b>"+(j?'<br><span class="to">'+esc(j)+"</span>":"")+"</div><dl><div><dt>種類</dt><dd>"+kind(it.name,it.dir)[0]+"</dd></div><div><dt>大小</dt><dd>"+gb(it.size)+"</dd></div>"+(it.dir?"<div><dt>檔案數</dt><dd>"+it.n.toLocaleString()+"</dd></div>":"")+"<div><dt>修改日期</dt><dd>"+(day(it.t,1)||"—")+"</dd></div><div><dt>位置</dt><dd>"+esc(pathT(it))+"</dd></div></dl>"+
 '<p style="margin:16px 0 4px"><b>備份</b></p>'+(!it.size?'<p class="mu">裡面沒有內容，不用比對。</p>':D.locs.map((x,k)=>k===it.i?"":'<div class="dup"><div class="l"><span>'+esc(x.name)+'</span><span class="mu">'+(it.dup[k]/it.size>.97?"全部都有":it.dup[k]?gb(it.dup[k])+" 也有":it.near>>k&1?"有同名的，大小不同":"沒有")+'</span></div><div class="cap"><i style="width:'+it.dup[k]/(it.size||1)*100+'%"></i></div></div>').join("")+'<p class="'+(w.u>.02?"one":"good")+'">'+(it.near?"另一個位置有同名的檔案，但大小差一點，可能是不同版本。刪除前先打開看看。":w.u>.02?gb(it.only)+" 只有這裡有，刪除前要留意。":it.only>0?"大多找得到，只有 "+gb(it.only)+" 是這裡獨有。":"其他位置都找得到。")+'</p><p class="s mu">用檔名和大小比對這四個位置，不看內容，很小的檔案偶爾會誤判。不含手機和 Google 相簿。</p>')+twH(it)+(j?"":act)}
function jobsH(){const g=[["進行中",x=>x==="copying"||x==="uploading"],["停下來了",x=>x==="stopped"],["排隊中",x=>x==="waiting"],["完成",x=>x==="done"]],a=J.slice();if(!a.length)return empty("swap","目前沒有要處理的東西",DK?"把資料夾拖到左邊的位置，或點選後按「搬移到…」":"在資料夾上長按，選「搬移到…」");
 return g.map(q=>{const b=a.filter(j=>q[1](st(j).state));if(!b.length)return"";return'<div class="gh"><span>'+q[0]+"</span>"+(q[0]==="完成"?'<button class="lk" data-a="clean">清掉</button>':"")+'</div><div class="card">'+b.map(j=>{const x=st(j),f=D.locs[li(j.from)],t=D.locs[li(j.to)],pe=PEND.some(p=>p.id===j.id),m=pe?"加入中…":x.state==="waiting"?x.msg||waitT(j):busy(x)?"":x.msg||"";
 return'<div class="job"><div class="l"><b>'+esc(j.path.split("/").pop())+'</b><span class="mu" style="white-space:nowrap">'+gb(j.size)+'</span></div><div class="s mu">'+esc(f.name)+" → "+(j.mode==="trash"?"垃圾桶":esc([t.name,...(j.dest?j.dest.split("/"):[])].join(" › ")))+(j.mode==="copy"?"（複製，原本的保留）":"")+"</div>"+(busy(x)?liveH(x,j):"")+(m||x.state==="waiting"||x.state==="stopped"?'<div class="l s" style="align-items:center"><span class="'+(x.state==="stopped"?"bad":x.state==="done"?"good":"mu")+'">'+esc(m)+"</span><span>"+(x.state==="stopped"?'<button class="lk" data-re="'+j.id+'">重試</button> ':"")+(!pe&&(x.state==="waiting"||x.state==="stopped")?'<button class="lk" data-cx="'+j.id+'">取消</button>':"")+"</span></div>":"")+(busy(x)&&!pe?'<div class="l s" style="justify-content:flex-end"><button class="lk" data-sp="'+j.id+'">停止</button></div>':"")+"</div>"}).join("")+"</div>"}).join("")}
function panel(still){if(!DK)return;const p=$("panel");const on=PAN&&V.t!=="home"&&V.t!=="jobs";p.hidden=!on;document.body.classList.toggle("pan",!!on);document.body.classList.toggle("still",!!still);if(!on)return;const a=PAN==="info"?picked().length?picked():V.t==="dir"?[self(li(V.l),V.p)].map(x=>x&&!V.p.length?Object.assign(x,{name:D.locs[x.i].name}):x).filter(Boolean):[]:null,y=p.scrollTop;p.innerHTML='<div class="ph"><b>'+"取得資訊"+'</b><button class="tb" data-a="pc" aria-label="關閉">'+ic("x")+"</button></div>"+(a?a.length===1&&!a[0].p.length?locInfo(a[0]):infoH(a):"");p.scrollTop=y;panel.a=a}
function locInfo(s){const l=D.locs[s.i],v=l.vol;let o=v?v[1]-s.size:0;return'<div class="big">'+ic(LI[l.kind],56).replace('class="i"','class="i" style="margin:8px auto;color:var(--act)"')+"<b>"+esc(l.name)+"</b></div><dl>"+(v?"<div><dt>容量</dt><dd>"+gb(v[0])+"</dd></div><div><dt>已使用</dt><dd>"+gb(v[1])+"</dd></div><div><dt>剩下</dt><dd>"+gb(v[2])+"</dd></div>":"")+"<div><dt>目錄裡的檔案</dt><dd>"+gb(s.size)+"，"+s.n.toLocaleString()+" 個</dd></div>"+(o>1e9?"<div><dt>"+(l.kind==="mac"?"系統和 App":l.kind==="cloud"?"相簿、Gmail、垃圾桶等":"垃圾桶、隱藏檔等")+"</dt><dd>約 "+gb(o)+"</dd></div>":"")+"<div><dt>沒有備份</dt><dd>"+gb(s.only)+"</dd></div><div><dt>上次掃描</dt><dd>"+ago(l.scan)+"</dd></div></dl>"}
function info(it){if(DK){const x=IT.findIndex(k=>k.id===it.id);if(x>=0&&!SEL.has(it.id))pick(x);VIA=false;PAN="info";panel();bar()}else sheet([it])}
function sheet(a){const d=$("dlg");d.className="";$("dc").innerHTML='<div class="hd"></div><div class="sheet"><div class="ph"><b>資訊</b><button class="lk" data-a="dc">關閉</button></div>'+infoH(a)+"</div>";panel.a=a;d.setAttribute("aria-label","資訊");if(!d.open)d.showModal();d.scrollTop=0}
/* ---------- 選目的地 ---------- */
let PK=null;
function sysNo(it){return it.i===li("mac")&&it.p.length===1&&/^(Desktop|Documents|Downloads|Movies|Music|Pictures|Public|Library|Applications|桌面|文件|下載項目|影片|音樂|圖片|公共|資源庫|應用程式)$/.test(it.name)}
function pre(its){if(off)return"目前離線，連上網路才能排搬移。";const g=its.find(x=>x.i===li("cloud")&&x.p[0]==="_儲存地圖");if(g)return"「_儲存地圖」是這個網頁自己用的資料夾，不能動。";const s=its.find(sysNo);if(s)return"「"+s.name+"」是系統資料夾，不能整個搬走或刪除，請選裡面的項目。";const j=its.find(x=>jobOf(x.i,x.p));if(j)return"「"+j.name+"」已經在處理進度裡了。";return""}
function check(its,i,p,mode){const e=pre(its);if(e)return e;const l=D.locs[i],names=new Set(),d=p.join("/");let z=0;
 for(const x of its){const same=x.i===i;if(same&&mode==="copy")return"同一個位置不能再複製一份。";if(same&&x.p.slice(0,-1).join("/")===d)return"已經在這個資料夾裡了。";if(same&&(d+"/").startsWith(x.p.join("/")+"/"))return"不能搬到自己裡面。";if(names.has(x.name))return"選到兩個同名的「"+x.name+"」，請分開搬。";names.add(x.name);if(!same)z+=x.size}
 const k=kids(i,p).find(x=>names.has(x.name))||J.find(j=>li(j.to)===i&&(j.dest||"")===d&&st(j).state!=="done"&&names.has(j.path.split("/").pop()));if(k)return"那裡已經有「"+(k.name||k.path.split("/").pop())+"」，請換個資料夾。";
 if(l.vol&&z&&l.vol[2]-delta(i)-z<1e10)return"「"+l.name+"」空間不夠，還差 "+gb(1e10-(l.vol[2]-delta(i)-z))+"（搬完至少要留 10 GB）。";return""}
function tops(its){return its.filter(a=>!its.some(b=>b!==a&&a.id.startsWith(b.id+"/")))}
function picker(its,mode){its=tops(its);const e=pre(its);if(e)return toast(e);PK={its,mode,i:null,p:[],made:[],nf:false};const d=$("dlg");d.className="full";d.setAttribute("aria-label",mode==="copy"?"複製到":"搬移到");pkDraw();if(!d.open)d.showModal()}
function pkDraw(){const{its,mode,i,p}=PK,z=its.reduce((s,x)=>s+x.size,0),w=mode==="copy"?"複製":"搬移",nm=its.length>1?" "+its.length+" 個項目":"「"+mid(its[0].name,22)+"」",er=i==null?"":check(its,i,p,mode);let h="";
 if(i==null)h=D.locs.map((l,k)=>{const same=its.every(x=>x.i===k),left=l.vol?l.vol[2]-delta(k)-(same?0:z):null,no=!same&&left!==null&&left<1e10||same&&mode==="copy";return'<button class="pk" data-pl="'+k+'"'+(no?" disabled":"")+'><span class="ic" style="color:var(--act)">'+ic(LI[l.kind],24)+'</span><span class="x">'+esc(l.name)+'<br><span class="s mu">'+(same?mode==="copy"?"目前就在這裡":"目前在這裡，可以換資料夾":no?mode==="copy"&&same?"目前就在這裡":"空間不夠，還差 "+gb(1e10-left):left===null?"雲端硬碟":w+"後剩 "+gb(left))+(l.on?"":"，現在沒接上")+"</span></span>"+ic("right",16)+"</button>"}).join("");
 else{const s=new Set(its.map(x=>x.id)),a=kids(i,p,true).filter(x=>x.open).sort((x,y)=>x.name.localeCompare(y.name,"zh-Hant",{numeric:true})),d=p.join("/");PK.made.filter(m=>m[0]===i&&m[1]===d&&!a.some(x=>x.name===m[2])).forEach(m=>a.unshift({name:m[2],dir:true,nw:true,id:""}));
  h=a.map(x=>'<button class="pk" data-pf="'+esc(x.name)+'"'+(s.has(x.id)?" disabled":"")+">"+icon(x)+'<span class="x">'+esc(x.name)+(x.nw?' <span class="s mu">新資料夾</span>':"")+"</span>"+ic("right",16)+"</button>").join("")||'<p class="mu" style="padding:16px">這裡沒有其他資料夾，可以直接'+w+"到這裡。</p>"}
 const t=i==null?w+nm+"到…":p.length?p[p.length-1]:D.locs[i].name,ok='<button class="'+(DK?"b1":"lk")+'" data-a="pko"'+(i==null||er?" disabled":"")+">"+(DK?w+"到這裡":"<b>"+w+"到這裡</b>")+"</button>",nb='<button class="'+(DK?"b2":"lk")+'" data-a="pkn"'+(DK?' style="margin-right:auto"':"")+(i==null?" hidden":"")+">新增資料夾</button>";
 $("dc").innerHTML=(DK?"":'<div class="hd"></div>')+'<div class="dh">'+(i==null?DK?'<span style="width:32px"></span>':'<button class="lk" data-a="dc" style="text-align:left;padding-left:4px">取消</button>':'<button class="tb" data-a="pkb" aria-label="上一層" style="color:var(--act)">'+ic("left")+"</button>")+'<span class="tt" id="pkt">'+esc(t)+"</span>"+(DK?'<button class="tb" data-a="dc" aria-label="關閉">'+ic("x")+"</button>":ok)+"</div>"+(PK.nf?'<div class="nf"><input id="nfn" aria-label="新資料夾名稱" value="未命名資料夾"'+(DK?"":' style="margin-left:16px"')+'><button class="b1" data-a="pkm"'+(DK?"":' style="margin-right:16px"')+">加入</button></div>":"")+
 '<div class="scr">'+(h.startsWith("<button")&&!DK?'<div class="card">'+h+"</div>":h)+'</div><div class="pf"><div class="s '+(er?"one":"mu")+'" role="status">'+(er||(i!=null?"把"+esc(nm.trim())+"（"+gb(z)+"）"+w+"到「"+esc([D.locs[i].name,...p].join(" › "))+"」。":"")+(mode==="copy"?"核對每個檔案都一致才算完成，原本的會保留。":i!=null&&its.every(x=>x.i===i)?"在同一個位置裡換資料夾，很快就會好。":"核對每個檔案都一致後，原本的才會移到垃圾桶。"))+'</div><div class="bt">'+(DK?nb+'<button class="b2" data-a="dc">取消</button>'+ok:nb+(i==null?"":'<button class="lk" data-a="dc" style="margin-left:auto">取消</button>'))+"</div></div>";
 if(PK.nf){$("nfn").focus();$("nfn").select()}}
function mkdir(){const n=$("nfn").value.trim().replace(/[\/:\\]/g,"_").replace(/^\.+/,"");if(!n){toast("請輸入資料夾名稱");$("nfn").focus();return}PK.made.push([PK.i,PK.p.join("/"),n]);PK.p=PK.p.concat(n);PK.nf=false;pkDraw()}
/* 拖曳放開：先確認來源、目的地和大小，不直接排入（拖錯地方不會誤搬） */
let DROP=null;
function askDrop(its,i,p,mode){its=tops(its);const e=check(its,i,p,mode);if(e)return toast(e);DROP={its,i,p,mode};const l=D.locs[i],z=its.reduce((s,x)=>s+x.size,0),same=its.every(x=>x.i===i),cp=mode==="copy",nm=its.length>1?" "+its.length+" 個項目":"「"+mid(its[0].name,26)+"」",to=[l.name,...p].join(" › "),left=l.vol&&!same?l.vol[2]-delta(i)-z:null,alt=!same&&!check(its,i,p,cp?"move":"copy");
 const d=$("dlg");d.className="del";d.setAttribute("aria-label",cp?"複製":"搬移");$("dc").innerHTML=(DK?"":'<div class="hd"></div>')+'<div class="dd"><h2>'+(cp?"複製":"搬移")+esc(nm)+"到「"+esc(to)+"」？</h2><p class=\"mu\">"+gb(z)+"，從 "+esc([...new Set(its.map(x=>D.locs[x.i].name))].join("、"))+(left!=null?"。"+(cp?"複製":"搬移")+"後「"+esc(l.name)+"」剩 "+gb(left):"")+"</p><p>"+(cp?"核對每個檔案都一致才算完成，原本的會保留。":same?"在同一個位置裡換資料夾，很快就會好。":"先複製過去，核對每個檔案都一致後，原本的才會移到垃圾桶。")+"</p>"+(alt?'<p class="s mu">拖曳時按住 Option 鍵就是複製。</p>':"")+'<div class="bt"><button class="b2" data-a="dc">取消</button>'+(alt?'<button class="b2" data-a="drk" data-m="'+(cp?"move":"copy")+'">'+(cp?"改成搬移":"改成複製")+"</button>":"")+'<button class="b1" data-a="dro">'+(cp?"複製到這裡":"搬移到這裡")+"</button></div></div>";if(!d.open)d.showModal();d.querySelector(".b1").focus()}
function submit(its,i,p,mode){its=tops(its);const e=check(its,i,p,mode);if(e)return toast(e);const l=D.locs[i],js=its.map(x=>({id:Date.now().toString(36)+Math.random().toString(36).slice(2,8),from:D.locs[x.i].id,path:x.p.join("/"),to:l.id,dest:p.join("/"),mode:x.i===i?"move":mode,size:x.size}));
 enqueue(js,its,[...its.map(x=>x.i),i],mode==="copy"?"已排入複製。":"已排入搬移。")}
function enqueue(js,its,at,word){PEND=PEND.concat(js);J=J.concat(js);SEL.clear();MODE=false;side();bar();keepBody();tabs();panel();const o=[...new Set(at)].map(k=>D.locs[k]).filter(x=>!x.on).map(x=>x.name),nm=its.length>1?its.length+" 個項目":"「"+mid(its[0].name,20)+"」";let dead=false;
 toast(nm+word+(o.length?o.join("、")+" 接上後開始":"1 分鐘內開始"),["取消排入",()=>{dead=true;run.then(()=>js.reduce((q,j)=>q.then(()=>api("cancelJob",[j.id])),Promise.resolve())).then(t=>{gotState(t);toast("已取消。還沒開始的不會執行；如果已經開始，原本的不會動。")}).catch(fail)}]);
 const run=js.reduce((q,j)=>q.then(()=>dead?null:api("addJob",[JSON.stringify(j)]).then(t=>{PEND=PEND.filter(x=>x.id!==j.id);gotState(t)})),Promise.resolve()).catch(e=>{const ids=new Set(PEND.map(x=>x.id));J=J.filter(j=>!ids.has(j.id));PEND=[];draw();toast(e instanceof TypeError?"沒有網路，還沒排進去":"沒有加入："+e.message)}).then(()=>{if(dead){const ids=new Set(js.map(x=>x.id));PEND=PEND.filter(x=>!ids.has(x.id));J=J.filter(x=>!ids.has(x.id))}})}
/* ---------- 刪除：只丟垃圾桶，先講清楚有沒有備份 ---------- */
let DEL=[];
const SAME1='<p class="s mu">有沒有備份，是用檔名和大小比對的，沒有比對內容：同名、同大小但內容不同的會被當成有備份，改過名字的備份則找不到。重要的話先打開確認。</p>';
function askDel(its){its=tops(its);const e=pre(its);if(e)return toast(e);DEL=its;const z=its.reduce((s,x)=>s+x.size,0),u=its.reduce((s,x)=>s+x.only,0),tiny=z<1e6,nm=its.length>1?its.length+" 個項目":"「"+mid(its[0].name,26)+"」",ls=[...new Set(its.map(x=>x.i))].map(i=>D.locs[i]),
 twin=its.find(x=>J.some(j=>(j.mode==="trash"||j.mode==="move")&&st(j).state!=="done"&&li(j.from)!==x.i&&x.dup[li(j.from)]>0&&j.mode==="trash")),
 pair=its.find(x=>its.some(y=>y.i!==x.i&&x.dup[y.i]>0)),
 bk1=!z?'<p class="mu">裡面沒有內容。</p>':u>1e6||u>z*.02?'<p class="warn"><b>'+(u/z>.98?"沒有備份，只有這裡有。":"其中 "+gb(u)+" 沒有備份，只有這裡有。")+"</b>"+(u/z>.98?"":"<br>其他的找得到同名、同大小的檔案。")+(its.length>1?"<br>"+its.filter(x=>x.only>0).sort((a,b)=>b.only-a.only).slice(0,4).map(x=>esc(mid(x.name,24))+"　"+gb(x.only)).join("<br>"):"")+"</p>":u>0?'<p class="warn">大多找得到備份，只有 '+gb(u)+" 只有這裡有。</p>":'<p class="good">其他位置找得到同名、同大小的檔案。</p>',
 off1=ls.filter(l=>!l.on).map(l=>l.name);
 const d=$("dlg");d.className="del";d.setAttribute("aria-label","刪除");$("dc").innerHTML=(DK?"":'<div class="hd"></div>')+'<div class="dd"><h2>刪除'+(its.length>1?" ":"")+esc(nm)+"？</h2><p class=\"mu\">"+gb(z)+"，在 "+esc(ls.map(l=>l.name).join("、"))+"</p>"+(pair&&!u?"":bk1)+(pair?'<p class="warn"><b>注意：你選的東西可能互為備份，全部刪掉就一份都不剩。</b></p>':"")+(twin?'<p class="warn"><b>注意：另一個位置也排了刪除，裡面可能有「'+esc(mid(twin.name,24))+"」的備份。別把兩份都刪掉。</b></p>":"")+(z?SAME1:"")+
 '<p class="mu">'+(ls.some(l=>l.kind==="cloud")?"雲端的會放進 Google 雲端硬碟的垃圾桶，30 天後自動永久刪除。":"")+(ls.some(l=>l.kind!=="cloud")?"會放進"+(ls.some(l=>l.kind==="disk")?"那顆硬碟":" Mac ")+"的垃圾桶，在 Finder 清空之前都救得回來。":"")+"清空垃圾桶後才會空出空間。"+(off1.length?esc(off1.join("、"))+" 接上後才會執行。":"")+'</p><div class="bt"><button class="b2" data-a="dc">取消</button><button class="b1 rb" data-a="delok">丟到垃圾桶</button></div></div>';if(!d.open)d.showModal();d.querySelector(".b2").focus()}
/* ---------- 設定 ---------- */
const BUILD="__BUILD__";
const STANDALONE=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1;
const canInstall=()=>PWA&&!DK&&!STANDALONE()&&!!K;
const kLink=()=>location.origin+location.pathname+"#k="+btoa(unescape(encodeURIComponent(JSON.stringify(K)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
function dd(h){const d=$("dlg");d.className="del set";$("dc").innerHTML=(DK?"":'<div class="hd"></div>')+'<div class="dd">'+h+"</div>";if(!d.open)d.showModal();const f=d.querySelector(".bt .b1,.bt .b2");if(f)f.focus()}
/* ---------- 硬碟健康 ---------- */
let HW=7;
/* 常見的寫入大戶和可以怎麼做（比對 App 名稱） */
const HTIP=[
 [/^虛擬機器$/,"在 Mac 裡跑的虛擬機器（例如 Claude、Docker、Parallels、UTM）寫進它的虛擬硬碟。用完把那個 App 關掉就會停。"],
 [/fileproviderd/,"macOS 幫雲端硬碟（Google 雲端硬碟、iCloud、Dropbox 等）下載和存放檔案的服務。打開或同步大檔案時會寫很多；少設一些「可離線使用」的資料夾會少一點。"],
 [/^iCloud 雲碟$/,"iCloud 雲碟在下載或同步檔案。可以在系統設定 › Apple 帳號 › iCloud › iCloud 雲碟，打開「最佳化 Mac 儲存空間」。"],
 [/^Spotlight 索引$/,"Spotlight 在幫新檔案建立搜尋索引。接上新硬碟或搬了大量檔案時會暫時變多，做完就會停。"],
 [/^照片分析$/,"「照片」在分析人物和場景，做完就會停。"],
 [/^時光機器$/,"時光機器在備份，會先在 Mac 上存本機快照。"],
 [/^系統更新$/,"macOS 在下載或安裝更新。"],
 [/^儲存地圖$/,"儲存地圖自己。平常只寫目錄，很少；把檔案搬或複製到這台 Mac 時才會多。"],
 [/Premiere|After Effects|Media Encoder|Audition|Adobe/,"Adobe 的媒體快取（Media Cache）。可以把它移到外接硬碟：Premiere 在 Settings › Media Cache 改 Media Cache Files 的位置；After Effects 在 Settings › Media & Disk Cache 改 Disk Cache 的位置。也可以按 Delete Unused 清掉。"],
 [/DaVinci|Resolve/,"DaVinci Resolve 的快取和代理檔。在 Project Settings › Master Settings 把快取位置改到外接硬碟。"],
 [/Final Cut/,"Final Cut Pro 的轉檔和算圖檔，存在資料庫裡。把資料庫放到外接硬碟就不會寫在 Mac 上。"],
 [/Google Drive/,"Google 雲端硬碟會把打開過、或設成離線的檔案存一份在 Mac。在雲端硬碟的偏好設定把「我的雲端硬碟」設成「串流檔案」，並少設一些離線資料夾。"],
 [/Chrome|Edge|Brave|Arc|Safari|Firefox|Opera|Vivaldi/,"瀏覽器會一直寫快取、記錄和分頁狀態。分頁開很多、常看影片時特別多；關掉用不到的分頁、偶爾整個重開會少一點。"],
 [/Spotify|KKBOX|Music|音樂|Podcasts/,"下載的歌曲和播放快取。在 App 的設定裡清快取，或少下載一些。"],
 [/Photos|照片|Lightroom|Capture One/,"匯入、分析或編輯照片時寫很多，做完就會停。一直很多的話，可以把圖庫放到外接硬碟。"],
 [/LINE|Telegram|WhatsApp|Messenger|Discord|Slack|WeChat|Teams|Zoom/,"聊天記錄和收到的圖片影片。可以在 App 裡清快取，或關掉自動下載。"],
 [/Xcode|Simulator|Docker|node|python|Code|Cursor|java|gradle|swift/i,"開發工具編譯和暫存的檔案。專案大、常編譯時會寫很多。"],
 [/Dropbox|OneDrive|iCloud|bird|Synology/,"雲端同步會把檔案下載到 Mac。可以改成只在需要時下載。"],
 [/Claude/,"Claude 的對話記錄和暫存檔。"]];
const hTip=n=>{const t=HTIP.find(x=>x[0].test(n));return t?t[1]:""};
const SYSN="系統程式";
function hLife(x,avg){if(x.used==null||x.used<1||!x.written||!avg)return null;return(100-x.used)*(x.written/x.used)/avg/365}
function hAvg(d){const a=(d||[]).slice(-7).filter(x=>x[1]>0);return a.length?a.reduce((s,x)=>s+x[1],0)/a.length:0}
function hScore(x){if(x.warn||x.passed===false||/fail/i.test(x.status||""))return["有問題","one"];if(x.used!=null)return[Math.max(0,100-x.used)+"%",x.used>=90?"one":x.used>=50?"":"good"];if(/verified/i.test(x.status||""))return["正常","good"];return["看不到","na"]}
function hChart(d){const mx=Math.max(...d.map(x=>x[1]),1),w=100/d.length;return'<svg class="hch" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="最近 '+d.length+' 天每天寫入量">'+d.map((x,i)=>{const h=x[1]/mx*38;return'<rect x="'+(i*w+w*.15).toFixed(2)+'" y="'+(40-Math.max(h,x[1]?.6:0)).toFixed(2)+'" width="'+(w*.7).toFixed(2)+'" height="'+Math.max(h,x[1]?.6:0).toFixed(2)+'" rx=".6"><title>'+x[0].slice(5).replace("-","/")+"："+gb(x[1])+"</title></rect>"}).join("")+'</svg><div class="hax s mu"><span>'+d[0][0].slice(5).replace("-","/")+"</span><span>最多一天 "+gb(mx)+"</span><span>"+d[d.length-1][0].slice(5).replace("-","/")+"</span></div>"}
function healthH(){const H=D.health;if(!H)return empty("pulse","還沒有資料","Mac 下次執行儲存地圖時就會開始記錄，大約 15 分鐘後出現");
 const row=(k,v)=>v==null||v===""?"":"<div><dt>"+k+"</dt><dd>"+v+"</dd></div>";let h="";
 const card=l=>{const x=H.disks[l.id];if(!x)return"";const sc=hScore(x),avg=hAvg(x.daily),life=hLife(x,avg),w7=(x.daily||[]).slice(-7).reduce((s,y)=>s+y[1],0),warn=[];
  if(x.media_err>0)warn.push("記錄到 "+x.media_err.toLocaleString()+" 次讀寫錯誤。重要的檔案建議盡快另外備份。");
  if(x.spare!=null&&x.spare_min!=null&&x.spare<=x.spare_min)warn.push("備用空間快用完了，硬碟可能很快會出問題。");
  if(x.warn)warn.push("硬碟自己回報了警告，建議盡快備份。");
  if(x.passed===false||/fail/i.test(x.status||""))warn.push("SMART 檢查沒有通過，建議盡快備份並換硬碟。");
  if(x.temp>=70)warn.push("溫度偏高（"+x.temp+"°C），放在通風的地方。");
  const note=t=>'<p class="s mu hn">'+t+"</p>",how=x.how==="smartctl"?"":!H.tool?'<div class="hn"><p class="s mu">裝了 smartmontools 就能看到磨損程度、通電時數和溫度。</p><button class="b2" data-a="hcp">拷貝安裝指令</button></div>':!x.tool?note("smartmontools 裝好了，幾分鐘內會讀到磨損程度、通電時數和溫度。"):x.bus==="USB"?note("這顆硬碟透過 USB 外接盒接上，Mac 讀不到它內部的健康資料，只記錄寫入量。"):note("這顆硬碟沒有提供健康資料，只記錄寫入量。");
  return'<section class="card hc"><div class="hh">'+ic(LI[l.kind],24)+'<div class="x"><b>'+esc(l.name)+"</b>"+(x.model?'<span class="s mu">'+esc(x.model)+"</span>":"")+'</div><div class="hs"><b class="'+sc[1]+'">'+sc[0]+'</b><span class="s mu">'+(x.used!=null?"剩下的壽命":"健康狀態")+"</span></div></div>"+
   (warn.length?'<div class="hw">'+ic("info")+"<div>"+warn.map(esc).join("<br>")+"</div></div>":"")+
   "<dl>"+row("磨損",x.used!=null?x.used+"%":null)+row("總共寫入",x.written?gb(x.written):null)+row("通電時間",x.hours!=null?(x.hours>=48?Math.round(x.hours/24).toLocaleString()+" 天":x.hours+" 小時"):null)+row("溫度",x.temp!=null?x.temp+"°C":null)+row("最近 "+Math.min(7,(x.daily||[]).length||1)+" 天寫入",gb(w7))+row(l.kind==="disk"?"接上時平均每天":"平均每天",avg?gb(avg):"還在記錄")+row("照這個用量",life==null?null:life>20?"還能用 20 年以上":"大約還能用 "+(life<1?Math.max(1,Math.round(life*12))+" 個月":life.toFixed(life<3?1:0)+" 年"))+"</dl>"+
   (x.daily&&x.daily.length>1?hChart(x.daily):"")+how+(l.kind==="disk"&&!l.on?'<p class="s mu">現在沒接上。上面是 '+ago(x.t)+"的資料。</p>":"")+"</section>"};
 const macL=D.locs.filter(l=>l.kind==="mac"),others=D.locs.filter(l=>l.kind==="disk").map(card).join("");
 h+=macL.map(card).join("")||'<p class="mu">還沒讀到這台 Mac 的硬碟資料。</p>';
 const mac=D.locs.find(l=>l.kind==="mac"),mx=mac&&H.disks[mac.id],k=HW===7?1:2;
 let ap=(H.apps||[]).map(a=>[a[0],a[k]]).filter(a=>a[1]>0);
 const tot=mx&&mx.daily?mx.daily.slice(-HW).reduce((s,y)=>s+y[1],0):0,sum=ap.reduce((s,a)=>s+a[1],0);
 if(tot>sum*1.05)ap.push([SYSN,tot-sum]);ap.sort((a,b)=>b[1]-a[1]);ap=ap.slice(0,15);
 const big=Math.max(...ap.map(a=>a[1]),1),all=Math.max(tot,sum,1);
 const per=tot/Math.max(1,Math.min(HW,H.days||1)),lvl=per>5e10?["很多","one"]:per>2e10?["偏多",""]:["正常","good"];
 h+='<section class="sys"><div class="hhd"><h2>誰一直在寫這台 Mac 的硬碟</h2><div class="seg" role="group" aria-label="期間">'+[[7,"7 天"],[30,"30 天"]].map(x=>'<button data-a="hw" data-w="'+x[0]+'" aria-pressed="'+(HW===x[0])+'">'+x[1]+"</button>").join("")+"</div></div>"+
  '<p class="s mu">固態硬碟的壽命是被「寫入」用掉的。'+(tot?"這 "+Math.min(HW,H.days||1)+" 天共寫入 "+gb(tot)+"，平均每天 "+gb(per)+'，算<span class="'+lvl[1]+'">'+lvl[0]+"</span>。":"")+"點一項看可以怎麼減少。</p>"+
  (ap.length?'<div class="card">'+ap.map(a=>{const t=a[0]===SYSN?"macOS 本身：Spotlight 索引、時光機器、系統更新，還有記憶體不夠時寫到硬碟的暫存。這一項一直很大，通常是記憶體不夠用，少開一些 App 或分頁會好一點。看不到個別程式的數字。":hTip(a[0]),pc=Math.round(a[1]/all*100),
   s1='<span class="sn">'+(t?ic("right",16):'<i class="sp"></i>')+'<span class="x"><span>'+esc(a[0])+'</span></span></span><span class="sz">'+gb(a[1])+'<span class="s mu"> · '+(pc<1?"<1":pc)+'%</span></span><span class="zb"><i style="width:'+(a[1]/big*100).toFixed(1)+'%"></i></span>';
   return t?"<details><summary>"+s1+'</summary><p class="s mu htp">'+esc(t)+"</p></details>":'<div class="sr">'+s1+"</div>"}).join("")+"</div>":'<p class="mu">還在記錄，過一陣子再來看。</p>')+
  '<p class="s mu">從 '+esc((H.since||"").slice(5).replace("-","/"))+" 開始記錄，只算 Mac 開著、儲存地圖有在跑的時間。"+(H.t?"上次更新："+ago(H.t)+"。":"")+"</p></section>"+(others?'<h2 class="hx">外接硬碟</h2>'+others:"");
 return h}
function settings(){const row=(k,v)=>'<div><dt>'+k+"</dt><dd>"+v+"</dd></div>",btn=(a,t,c)=>'<button class="srow'+(c?" "+c:"")+'" data-a="'+a+'">'+t+"</button>";
 const how=GAS?"雲端版，用你的 Google 帳號登入":LOCAL?"直接讀這台 Mac 上的目錄":K?"已連接到你的目錄":"還沒連接";
 dd('<h2>設定</h2><dl>'+row("連線",esc(how))+(D?row("Mac 上次回報",esc(ago(D.check))):"")+row("介面版本",esc(BUILD))+"</dl>"+
 (PWA&&K?'<div class="sgrp">'+btn("setcp","拷貝連接連結")+btn("setun","解除連接…","red")+'</div><p class="s mu">連接連結可以貼到另一台裝置，或主畫面上的儲存地圖。解除連接只影響這台裝置，Mac 上的東西不會動。</p>':"")+
 '<div class="sgrp">'+("caches"in window&&PWA?btn("setca","清除這台裝置暫存的目錄"):"")+btn("setpf","重設每個資料夾的檢視和排序")+btn("settp","重新顯示操作提示")+(canInstall()?btn("ins","加到手機主畫面…"):"")+(GAS&&D&&D.app?'<a class="srow" href="'+esc(D.app)+'" target="_blank" rel="noreferrer">安裝手機 App</a>':"")+"</div>"+
 (DK?'<h3>鍵盤</h3><dl class="keys">'+[["↑ ↓","上下移動"],["← →","收合／展開資料夾"],["Enter","開啟"],["空白鍵","取得資訊"],["⌘A","全選"],["⌘⌫","刪除"],["Esc","清除搜尋、關閉"],["右鍵或 ⋯","更多動作"],["拖曳＋Option","改成複製"]].map(x=>row("<kbd>"+x[0]+"</kbd>",x[1])).join("")+"</dl>":"")+
 '<div class="bt"><button class="b1" data-a="dc">完成</button></div>');$("dlg").setAttribute("aria-label","設定")}
function unlink(){dd('<h2>解除連接？</h2><p>這台裝置會忘記連接連結和暫存的目錄，要重新貼上連接連結才能再用。Mac 和雲端上的東西都不會動。</p><div class="bt"><button class="b2" data-a="set">取消</button><button class="b1 rb" data-a="setunok">解除連接</button></div>')}
/* 加到主畫面：瀏覽器會問就直接問；不會問的（iPhone 的 Safari）照平台給步驟 */
function installGuide(){if(ins)return A.insp();const ua=navigator.userAgent,saf=IOS&&!/CriOS|FxiOS|EdgiOS|GSA|Line\//.test(ua),and=/Android/.test(ua);
 const st=IOS?["按下方工具列的分享按鈕 "+ic("share",20,"i il"),"往下滑，選「加入主畫面」","按右上角的「加入」"]:and?["按右上角的 ⋮","選「安裝應用程式」或「加到主畫面」","按「安裝」"]:["按網址列右邊的安裝圖示，或打開瀏覽器的選單","選「安裝儲存地圖」"];
 dd('<h2>把儲存地圖加到主畫面</h2>'+(IOS&&!saf?'<p class="warn">iPhone 和 iPad 要用 Safari 才能加到主畫面。請先用 Safari 打開這個網頁。</p>':"")+'<ol class="steps">'+st.map(x=>"<li>"+x+"</li>").join("")+'</ol><p class="s mu">加好後從主畫面打開。如果它要你貼連接連結，回到這裡打開「設定」，按「拷貝連接連結」再貼過去。</p><div class="bt">'+(K?'<button class="b2" data-a="setcp">拷貝連接連結</button>':"")+'<button class="b1" data-a="dc">好</button></div>');$("dlg").setAttribute("aria-label","加到主畫面")}
/* 停止進行中的工作：先問一次，說清楚停下來後的狀態 */
let STOP="";
function askStop(id){const j=J.find(x=>x.id===id);if(!j)return;STOP=id;const w=j.mode==="copy"?"複製":j.mode==="trash"?"刪除":"搬移",d=$("dlg");d.className="del";d.setAttribute("aria-label","停止");$("dc").innerHTML=(DK?"":'<div class="hd"></div>')+'<div class="dd"><h2>停止'+w+"「"+esc(mid(j.path.split("/").pop(),26))+"」？</h2><p>"+(j.mode==="trash"?"還沒丟進垃圾桶的就不會丟。":"已經複製過去的會留在目的地，不會自動搬回；原本的不會動，也不會丟進垃圾桶。")+'</p><p class="s mu">Mac 會在正在複製的檔案告一段落後停下來，通常不到 1 分鐘。</p><div class="bt"><button class="b2" data-a="dc">繼續'+w+'</button><button class="b1" data-a="spok">停止</button></div></div>';if(!d.open)d.showModal();d.querySelector(".b2").focus()}
function trashIt(its){const e=pre(its);if(e)return toast(e);const js=its.map(x=>({id:Date.now().toString(36)+Math.random().toString(36).slice(2,8),from:D.locs[x.i].id,path:x.p.join("/"),to:D.locs[x.i].id,dest:"",mode:"trash",size:x.size}));enqueue(js,its,its.map(x=>x.i),"已排入刪除。")}
/* ---------- 提示 ---------- */
let tt=0;
function toast(s,b){const t=$("toast");if($("dlg").open)$("dlg").appendChild(t);else document.body.appendChild(t);t.innerHTML="<span>"+esc(s)+"</span>"+(b?"<button>"+b[0]+"</button>":"");t.hidden=false;if(b)t.querySelector("button").onclick=()=>{t.hidden=true;b[1]()};clearTimeout(tt);tt=setTimeout(hideT,b?10000:5000)}
function hideT(){const t=$("toast");if(t.matches(":hover")||t.contains(document.activeElement))tt=setTimeout(hideT,1500);else t.hidden=true}
/* ---------- 動作 ---------- */
const cur=()=>picked();
const A={retry:()=>{err="";ban();D?poll():loadData()},fold:b=>{FOLD[b.dataset.k]=!FOLD[b.dataset.k];LS.set("sm_fold",FOLD);DK?side():body()},tog:()=>document.body.classList.toggle("open"),
 upd:()=>{if(V.t==="search")go(V.from?fromHash("b/"+enc(V.from.split("/")))||home0():home0());else if(V.p.length)go({t:"dir",l:V.l,p:V.p.slice(0,-1)});else go({t:"home"})},
 mv:()=>cur().length&&picker(cur(),"move"),cp:()=>cur().length&&picker(cur(),"copy"),inf:()=>{if(DK){PAN=PAN==="info"?"":"info";panel();bar()}else cur().length&&sheet(cur())},del:()=>cur().length&&askDel(cur()),delok:()=>{const a=DEL;$("dlg").close();trashIt(a)},
 more:b=>{const r=b.getBoundingClientRect();itemMenu(r.left,r.bottom+4,cur())},sort:b=>{const r=b.getBoundingClientRect();menu(r.left,r.bottom+4,sortItems())},none:()=>{SEL.clear();paint()},fnd:()=>{const a=picked();if(a.length===1)finder(a[0].i,a[0].p)},fhere:()=>finder(li(V.l),V.p),rel:reload,dela:()=>askDel(panel.a),tip:()=>{LS.set("sm_tip",1);body()},pc:()=>{PAN="";panel();bar()},
 cm:b=>{const r=b.getBoundingClientRect();menu(r.left,r.bottom+4,V.p.slice(0,-2).map((x,i)=>({i:"folder",t:x,f:()=>go({t:"dir",l:V.l,p:V.p.slice(0,i+1)})})))},
 mm:b=>{const r=b.getBoundingClientRect(),f=pref(),h=V.t==="home";menu(r.right-250,r.bottom+2,h?[canInstall()&&{i:"phone",t:"加到手機主畫面",f:()=>installGuide()},{i:"gear",t:"設定",f:()=>settings()}]:[V.t==="dir"&&V.p.length&&{i:"info",t:"取得資訊",f:()=>sheet([self(li(V.l),V.p)])},V.t==="dir"&&V.p.length&&"-",{h:"檢視"},...VW.filter(x=>V.t==="dir"||x[0]!=="map").map(x=>({t:x[2],on:f.v===x[0],f:()=>setPref({v:x[0]})})),...(V.t==="recent"||V.t==="dupes"?[]:["-",...sortItems()])])},
 all:()=>{SEL.size===IT.length?SEL.clear():IT.forEach(x=>SEL.add(x.id));paint()},fin:()=>{SEL.clear();paint()},
 clr:()=>{A.upd()},clean:()=>{const ids=J.filter(j=>st(j).state==="done").map(j=>j.id);if(ids.length)quick(ids,"clearJobs",[JSON.stringify(ids)])},
 ins:()=>installGuide(),insp:()=>{ins.prompt();ins.userChoice.then(()=>{ins=null;draw()})},
 set:()=>settings(),setun:()=>unlink(),
 hw:b=>{HW=+b.dataset.w;body()},hcp:()=>{const t="brew install smartmontools";(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>toast("已拷貝，貼到 Mac 的「終端機」按 Enter"),()=>toast("請手動輸入：brew install smartmontools"))},
 setunok:()=>{$("dlg").close();K=null;try{localStorage.removeItem("sm_key")}catch(e){}if("caches"in window)caches.delete("sm-data").catch(()=>{});D=null;F=null;draw();toast("已解除連接")},
 setcp:()=>{const t=kLink();(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>toast("已拷貝連接連結"),()=>{dd('<h2>連接連結</h2><p class="s mu">長按下面的文字拷貝：</p><p class="cmd">'+esc(t)+'</p><div class="bt"><button class="b1" data-a="dc">好</button></div>')})},
 setca:()=>{caches.delete("sm-data").then(()=>toast("已清除。下次會重新從雲端讀目錄"),()=>toast("清除失敗"))},
 setpf:()=>{PF={};LS.set("sm_pref2",{});if(D){body();bar()}toast("已重設檢視和排序")},
 settp:()=>{try{localStorage.removeItem("sm_tip")}catch(e){}if(D)body();toast("提示會再出現")},dc:()=>$("dlg").close(),pkb:()=>{if(PK.p.length)PK.p=PK.p.slice(0,-1);else PK.i=null;PK.nf=false;pkDraw()},pkn:()=>{PK.nf=true;pkDraw()},pkm:mkdir,pko:()=>{const k=PK;$("dlg").close();submit(k.its,k.i,k.p,k.mode)},spok:()=>{$("dlg").close();quick([STOP],"cancelJob",[STOP],"已停止。已經複製過去的留在目的地，原本的沒有動。")},mapo:()=>{setPref({v:"list",s:"size",d:-1});toast("較小的項目在列表的後面")},dro:()=>{const k=DROP;$("dlg").close();submit(k.its,k.i,k.p,k.mode)},drk:b=>{const k=DROP;$("dlg").close();askDrop(k.its,k.i,k.p,b.dataset.m)}};
let press=0,noClick=false;
document.addEventListener("click",e=>{if(noClick){noClick=false;e.preventDefault();return}const b=e.target.closest("button");
 if(e.target.id==="mask")return menuOff();if(e.target===$("dlg"))return $("dlg").close();
 if(b){const d=b.dataset;if(d.mi!=null){const m=menu.a[+d.mi];menuOff();m.f();return}
  if(b.id==="cka"){VIA=false;SEL.size===IT.length?SEL.clear():IT.forEach(x=>SEL.add(x.id));return paint()}
  if(b.id==="cn"){const o=keyOf(($("lnk").value.split("#k=")[1]||"").trim());if(o){K=o;LS.set("sm_key",o);shell();draw();loadData();poll()}else toast("這個連結不完整，請重新複製");return}
  if(d.ck!=null){const id=IT[+d.ck].id;VIA=false;SEL.has(id)?SEL.delete(id):SEL.add(id);foc=anchor=+d.ck;return paint()}
  if(d.mo!=null){const x=+d.mo,r=b.getBoundingClientRect();if(DK)viaMenu(x);itemMenu(r.right-(DK?220:250),r.bottom+4,DK?picked():[IT[x]]);return}
  if(d.tw!=null){const it=IT[+d.tw];OPEN[it.id]=!OPEN[it.id];list();return}
  if(d.l)return go({t:"dir",l:d.l,p:d.fp?JSON.parse(d.fp):[]});if(d.tab){if(d.tab===V.t)return top0(0);return go({t:d.tab})}
  if(d.up!=null)return go({t:"dir",l:V.l,p:V.p.slice(0,+d.up)});if(d.vw)return setPref({v:d.vw});if(d.so){const f=pref();return setPref(f.s===d.so?{d:-f.d}:{s:d.so,d:d.so==="name"||d.so==="kind"?1:-1})}
  if(d.sc){V.sc=d.sc;setUrl(V,true);body();return}if(d.rv){const t=twins(panel.a&&panel.a[0]||{}).find(x=>x.id===d.rv);if(t){if(!DK&&$("dlg").open)$("dlg").close();reveal(t)}return}if(d.cx)return quick([d.cx],"cancelJob",[d.cx],"已取消");if(d.sp)return askStop(d.sp);if(d.re)return api("retryJob",[d.re]).then(gotState).catch(fail);
  if(d.pa){const a=panel.a;if(!DK)$("dlg").close();return picker(a,d.pa)}if(d.pl!=null){PK.i=+d.pl;PK.p=[];return pkDraw()}if(d.pf!=null){PK.p=PK.p.concat(d.pf);PK.nf=false;pkDraw();$("dc").querySelector(".scr").scrollTop=0;return}
  if(d.a&&A[d.a])return A[d.a](b)}
 const x=e.target.closest("[data-x]");if(x){const k=+x.dataset.x;if(DK){pick(k,e);x.focus({preventScroll:true})}else if(MODE){const id=IT[k].id;SEL.has(id)?SEL.delete(id):SEL.add(id);foc=k;paint()}else openIt(IT[k]);return}
 if(document.body.classList.contains("open")&&!e.target.closest("#side"))document.body.classList.remove("open");
 if(DK&&e.target.closest("#body")&&!b&&SEL.size&&!band){SEL.clear();paint()}});
document.addEventListener("dblclick",e=>{const x=e.target.closest("[data-x]");if(x&&DK&&!e.target.closest("button"))openIt(IT[+x.dataset.x])});
function ctx(x,X,Y){if(MODE||!$("menu").hidden)return;if(DK){viaMenu(x);itemMenu(X,Y,picked())}else itemMenu(X-120,Y+12,[IT[x]])}
document.addEventListener("contextmenu",e=>{const x=e.target.closest("[data-x]");if(!x)return;e.preventDefault();clearTimeout(press);ctx(+x.dataset.x,e.clientX,e.clientY)});
document.addEventListener("touchstart",e=>{const x=e.target.closest("[data-x]");clearTimeout(press);if(!x||MODE||DK)return;const t=e.touches[0];press=setTimeout(()=>{noClick=true;setTimeout(()=>{noClick=false},900);ctx(+x.dataset.x,t.clientX,t.clientY)},600)},{passive:true});
["touchmove","touchend","touchcancel"].forEach(n=>document.addEventListener(n,()=>clearTimeout(press),{passive:true}));
/* 拖曳 */
let drag=null;
document.addEventListener("dragstart",e=>{const x=e.target.closest&&e.target.closest("[data-x]");if(!x||!CAN)return;const k=+x.dataset.x;if(!SEL.has(IT[k].id))pick(k);drag=picked();e.dataTransfer.setData("text/plain",drag.map(d=>d.name).join("\n"));e.dataTransfer.effectAllowed="copyMove";
 const g=document.createElement("div");g.textContent=drag.length>1?drag.length+" 個項目":drag[0].name;g.style.cssText="position:fixed;top:-99px;left:0;background:#0071e3;color:#fff;padding:6px 12px;border-radius:8px;font-weight:600;max-width:260px;overflow:hidden;white-space:nowrap";document.body.appendChild(g);e.dataTransfer.setDragImage(g,-8,-8);setTimeout(()=>g.remove())});
function dropAt(t){if(!t)return null;const d=t.dataset;if(d.x!=null){const it=IT[+d.x];return{i:it.i,p:it.p}}return{i:li(d.drop),p:d.fp?JSON.parse(d.fp):d.up!=null?V.p.slice(0,+d.up):[]}}
const undrop=t=>document.querySelectorAll(".drop").forEach(x=>x!==t&&x.classList.remove("drop"));
document.addEventListener("dragover",e=>{if(!drag)return;const t=e.target.closest("[data-drop]"),ok=t&&!(t.dataset.x!=null&&SEL.has(IT[+t.dataset.x].id));undrop(t);if(ok){e.preventDefault();e.dataTransfer.dropEffect=e.altKey?"copy":"move";t.classList.add("drop")}});
document.addEventListener("drop",e=>{const t=e.target.closest("[data-drop]");if(!t||!drag)return;e.preventDefault();const a=drag,x=dropAt(t);drag=null;undrop();askDrop(a,x.i,x.p,e.altKey?"copy":"move")});
document.addEventListener("dragend",()=>{drag=null;undrop();refresh()});
/* 框選 */
let band=null;
document.addEventListener("pointerdown",e=>{if(!DK||e.button||e.pointerType==="touch"||!e.target.closest("#body")||e.target.closest("[data-x],button,input,th"))return;const b=$("body"),r=b.getBoundingClientRect();if(e.clientX>r.left+b.clientWidth)return;band={x:e.clientX-r.left,y:e.clientY-r.top+b.scrollTop,on:false,base:e.shiftKey||e.metaKey?new Set(SEL):new Set()}});
document.addEventListener("pointermove",e=>{if(!band)return;const b=$("body"),r=b.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top+b.scrollTop;if(!band.on){if(Math.hypot(x-band.x,y-band.y)<6)return;band.on=true;band.el=document.createElement("div");band.el.id="band";b.appendChild(band.el)}e.preventDefault();
 const l=Math.min(x,band.x),t=Math.min(y,band.y),w=Math.abs(x-band.x),h=Math.abs(y-band.y);band.el.style.cssText="left:"+l+"px;top:"+t+"px;width:"+w+"px;height:"+h+"px";SEL=new Set(band.base);document.querySelectorAll("[data-x]").forEach(n=>{const q=n.getBoundingClientRect(),L=q.left-r.left,U=q.top-r.top+b.scrollTop,it=IT[+n.dataset.x];if(L<l+w&&L+q.width>l&&U<t+h&&U+q.height>t)SEL.add(it.id);n.setAttribute("aria-selected",SEL.has(it.id))})});
document.addEventListener("pointerup",()=>{if(!band)return;const o=band.on;if(o){band.el.remove();paint();setTimeout(()=>{band=null})}else band=null});
/* 鍵盤 */
document.addEventListener("keydown",e=>{const t=e.target;if(!$("menu").hidden){const b=[...$("menu").querySelectorAll("button:not(:disabled)")],k=b.indexOf(document.activeElement);if(e.key==="Escape"){e.preventDefault();menuOff()}else if(e.key==="ArrowDown"||e.key==="ArrowUp"||e.key==="Tab"){e.preventDefault();const dn=e.key==="ArrowDown"||e.key==="Tab"&&!e.shiftKey;b[(k+(dn?1:-1)+b.length)%b.length].focus()}return}
 if(t.id==="nfn"&&e.key==="Enter"&&!e.isComposing){e.preventDefault();return mkdir()}if($("dlg").open)return;if(t.id==="q"){if(e.key==="Escape"){e.preventDefault();t.value="";if(V.t==="search")A.upd();t.blur()}else if(e.key==="Enter"&&!e.isComposing){if(DK){const f=document.querySelector("[data-x]");if(f){pick(0);f.focus()}}else t.blur()}return}
 if(/INPUT|TEXTAREA/.test(t.tagName)||!D||!DK)return;const M=e.metaKey||e.ctrlKey;if(e.key==="/"&&!M){e.preventDefault();$("q").focus();return}if(e.key==="Escape"){if(SEL.size){SEL.clear();paint()}else if(PAN)A.pc();return}if(M&&e.key==="ArrowUp"){e.preventDefault();return A.upd()}
 const on=t.closest("[data-x]");if(M&&e.key.toLowerCase()==="a"&&(on||t===document.body||t.closest("#body"))){e.preventDefault();IT.forEach(x=>SEL.add(x.id));return paint()}
 if(!on&&!(t===document.body&&/^Arrow|^ $|^Enter$/.test(e.key)))return;if(t.closest("button"))return;let k=on?+on.dataset.x:-1;const it=IT[k];
 if(e.key==="Enter"&&it){e.preventDefault();return openIt(it)}if(e.key===" "){e.preventDefault();return A.inf()}if(M&&e.key==="Backspace"&&SEL.size&&CAN){e.preventDefault();return askDel(picked())}if(e.key==="ContextMenu"&&it){const r=on.getBoundingClientRect();e.preventDefault();return ctx(k,r.left+40,r.bottom)}
 if(!/^Arrow/.test(e.key)||!IT.length)return;e.preventDefault();const v=pref().v;let n=k;if(k<0)n=0;else if(v==="list"||V.t!=="dir"&&v==="map"){if(e.key==="ArrowRight"||e.key==="ArrowLeft"){if(V.t!=="dir"||!it.dir||!it.open)return;const op=e.key==="ArrowRight";if(!!OPEN[it.id]!==op){OPEN[it.id]=op;list();const f=document.querySelector('[data-x="'+k+'"]');f&&f.focus()}return}n+=e.key==="ArrowDown"?1:-1}
 else{let c=1;if(v==="icon"){const g=[...document.querySelectorAll(".gi")];while(c<g.length&&g[c].offsetTop===g[0].offsetTop)c++}n+={ArrowRight:1,ArrowLeft:-1,ArrowDown:c,ArrowUp:-c}[e.key]}
 if(n<0||n>=IT.length)return;if(n>=shown){shown+=300;list()}pick(n,e.shiftKey?{shiftKey:true}:null);const f=document.querySelector('[data-x="'+n+'"]');if(f){f.focus({preventScroll:true});f.scrollIntoView({block:"nearest"})}});
/* 搜尋 */
let sd=0;
function typed(q){clearTimeout(sd);sd=setTimeout(()=>{const v=q.value.trim();if(V.t!=="search"){if(!v)return;const from=V.t==="dir"?[V.l,...V.p].join("/"):"";YS[toHash(V)]=DK?$("body").scrollTop:scrollY;V={t:"search",q:v,sc:"*",from};SEL.clear();MODE=false;shown=200;setUrl(V);draw();if(!DK){const n=$("q");n.focus();n.setSelectionRange(99,99);scrollTo(0,0)}}else{V.q=v;shown=200;setUrl(V,true);if(!v&&DK)return A.upd();if(DK){body();top0(0)}else list()}},q.value.trim()?220:0)}
document.addEventListener("input",e=>{if(e.target.id==="q"&&!e.isComposing)typed(e.target)});document.addEventListener("compositionend",e=>{if(e.target.id==="q")typed(e.target)});
$("dlg").addEventListener("close",()=>{document.body.appendChild($("toast"));PK=null;refresh()});
function stick(){document.body.classList.toggle("stuck",!DK&&scrollY>44)}
addEventListener("scroll",()=>{if(!DK){stick();more()}},{passive:true});
let rz=0;addEventListener("resize",()=>{clearTimeout(rz);rz=setTimeout(()=>{if(D&&pref().v==="map"&&V.t==="dir"&&!$("dlg").open)list()},120)});
mq.addEventListener("change",()=>{if(PWA&&!K)return;if($("dlg").open)$("dlg").close();menuOff();shell();MODE=false;draw()});
addEventListener("beforeinstallprompt",e=>{e.preventDefault();ins=e;if(D&&V.t==="home"&&!DK)body()});addEventListener("appinstalled",()=>{ins=null;if(D)draw()});
/* ---------- 開始 ---------- */
function start(h){V=fromHash(h)||home0();setUrl(V,true);draw();
 if(LOCAL){loadData().then(()=>{loadFiles();poll()});return}if(PWA&&!K)return;
 Promise.all([kept("data"),kept("state"),kept("files")]).then(a=>{if(!D&&a[0]){if(a[1]){const o=JSON.parse(a[1]);J=o.q&&o.q.jobs||[];S=o.s||S;QT=o.c||null}SM_DATA(JSON.parse(a[0]));if(a[2]&&!F)unz(a[2]).then(f=>{if(!F)SM_FILES(f)}).catch(()=>{})}if(!D)loadData();return poll()}).then(()=>{if(D)loadFiles();let l=false;try{l=sessionStorage.getItem("sm_re")==="1";sessionStorage.removeItem("sm_re")}catch(e){}askScan(l)})}
if(PWA){const k=location.hash.split("#k=")[1];if(k){const o=keyOf(k);if(o)LS.set("sm_key",o);history.replaceState({},"",location.pathname)}K=LS.get("sm_key",null);if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{})}
shell();
if(GAS&&google.script.history){google.script.history.setChangeHandler(e=>back(e.location.hash));google.script.url.getLocation(l=>start(l.hash))}else{addEventListener("popstate",()=>back(location.hash));start(location.hash)}
let pc=0;setInterval(()=>{if(++pc%2===0||J.some(j=>busy(st(j))))poll()},10000);setInterval(tickLive,1000);let hid=0;document.addEventListener("visibilitychange",()=>{if(document.hidden){hid=Date.now();return}if(hid&&Date.now()-hid>600000)OKT=0;poll();if(hid&&Date.now()-hid>300000)askScan(false)});
