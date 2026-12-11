/* ================= Asisten Algo: akun, sinkron Supabase, Ruang Akun, Atur ================= */
const CFG=window.ALGO_CONFIG||{};const DEMO=/[?&]demo=1/.test(location.search)&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
let sb=null,user=null,hub={},chan=null,NOTES={},CA={};
const SOC={conns:[],daily:[],posts:[],err:'',loading:false,cfg:CFG.social||{}};
try{if(!DEMO&&CFG.supabaseUrl&&CFG.supabaseKey&&window.supabase)sb=window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})}catch{sb=null}
const PMAP={instagram:'ig',facebook:'fb',threads:'th',tiktok:'tt',x:'x',youtube:'yt'},PNAME={instagram:'Instagram',facebook:'Facebook Page',threads:'Threads',tiktok:'TikTok',x:'X',youtube:'YouTube'};
const PLATS=['instagram','tiktok','youtube','facebook','threads','x'];
const pOf=k=>P.find(p=>p.k===k);
const ICO={plus:'<path d="M12 5v14M5 12h14"/>',ext:'<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>',back:'<path d="M15 18l-6-6 6-6"/>',sync:'<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>',x:'<path d="M18 6L6 18M6 6l12 12"/>'};
const ic=(n,s)=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"${s?` style="width:${s}px;height:${s}px"`:''}>${ICO[n]}</svg>`;
const logoS=(k,s)=>LOGO[k].replace('class="logo"',`class="logo" style="width:${s}px;height:${s}px"`);
const nk=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const fmtN=v=>v==null||v===''?'—':Number(v).toLocaleString('id-ID');
let tst=null;function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(tst);tst=setTimeout(()=>t.hidden=true,2600)}

/* ---------- tab ---------- */
let tab='home';
function showTab(t){tab=t;document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));
  $('#vHome').hidden=t!=='home';$('#vLap').hidden=t!=='lap';$('#vAkun').hidden=t!=='akun';$('#vSet').hidden=t!=='set';document.querySelector('.dock').style.visibility=t==='lap'?'':'hidden';
  if(t==='home')renderHome();if(t==='akun')renderAkun();if(t==='set')renderSet();window.scrollTo({top:0})}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));

/* ---------- menu laporan ---------- */
const menu=$('#menu');$('#bmenu').onclick=e=>{e.stopPropagation();menu.hidden=!menu.hidden};
document.addEventListener('click',e=>{if(!menu.hidden&&!menu.contains(e.target))menu.hidden=true});
$('#bren').onclick=()=>{menu.hidden=true;$('#rname').focus();$('#rname').select()};
$('#bdup').onclick=()=>{menu.hidden=true;const c=JSON.parse(JSON.stringify(cur));c.id=uid();c.nama=(cur.nama||'Laporan')+' (salinan)';c.updated=Date.now();c.items.forEach(it=>it.id=uid());reps.push(c);cur=c;renderPosts();save();toast('Laporan diduplikat.')};

/* ---------- simpan ke tim (lewat /api/social: team_reports) ---------- */
function setSync(s,txt){const p=$('#sync');if(!p)return;p.className='pill '+(s||'');p.textContent=txt||({ok:'Tersimpan di tim',busy:'Menyimpan…',err:'Gagal simpan, dicoba lagi',local:'Tersimpan di browser ini',ro:'Belum masuk'}[s]||'')}
let tm=null,busy=false,again=false,ROLE='',sent={},polling=null;
const sig=o=>JSON.stringify(o);const filled=r=>r&&r.items&&r.items.some(i=>i.akun||i.judul);
function save(){try{localStorage.setItem(LS,JSON.stringify(reps));localStorage.setItem(LS+'-x',JSON.stringify({NOTES,CA}))}catch{}
  if(sb&&user&&ROLE){setSync('busy');clearTimeout(tm);tm=setTimeout(flush,900)}else setSync(DEMO?'local':(sb?'ro':'local'),DEMO?'Mode contoh, tidak tersimpan ke akun':'')}
async function flush(){if(busy){again=true;return}busy=true;tm=null;
  try{const out=[],ids=new Set();
    for(const r of reps){ids.add(r.id);const j=sig(r);if(sent[r.id]!==j&&(filled(r)||sent[r.id]))out.push({id:r.id,data:r})}
    for(const id in sent)if(id!=='__meta'&&sent[id]!=='DEL'&&!ids.has(id))out.push({id,data:{id},deleted:true});
    const m={notes:NOTES,connAkun:CA};if(sent.__meta!==sig(m))out.push({id:'__meta',data:m});
    if(out.length){await call('saveReports',{reports:out});for(const o of out)sent[o.id]=o.deleted?'DEL':sig(o.data)}
    setSync('ok')}
  catch(e){setSync('err');setTimeout(()=>save(),8000)}
  busy=false;if(again){again=false;flush()}}
function start(list){reps=list.length?list:[newRep()];const keep=cur&&reps.find(r=>r.id===cur.id);cur=keep||[...reps].sort((a,b)=>(b.updated||0)-(a.updated||0))[0];renderPosts()}
let local=[];try{local=JSON.parse(localStorage.getItem(LS)||'[]')}catch{}
try{const x=JSON.parse(localStorage.getItem(LS+'-x')||'{}');NOTES=x.NOTES||{};CA=x.CA||{}}catch{}
start(local);
async function pull(first,old){const j=await call('reports');const rows=j.reports||[];
  if(!first&&(busy||tm))return;const ae=document.activeElement;if(!first&&ae&&/INPUT|TEXTAREA|SELECT/.test(ae.tagName))return;
  let meta=null;const remote=new Map(),del=new Set();
  for(const row of rows){if(row.id==='__meta'){meta=row.data||{};continue}if(row.deleted){del.add(row.id);continue}if(row.data&&row.data.id)remote.set(row.id,row.data)}
  let mine=reps;if(first){mine=local.slice();if(old&&!rows.length){mine=mine.concat((old.reports||[]).filter(r=>r&&r.id));NOTES=Object.assign({},old.notes||{},NOTES);CA=Object.assign({},old.connAkun||{},CA)}}
  const before=sig(reps),byId=new Map();let push=false;
  for(const[id,d]of remote){byId.set(id,d)}
  for(const l of mine){if(del.has(l.id))continue;const r=byId.get(l.id),dirty=sent[l.id]!==sig(l);
    if(!r){if(sent[l.id]===undefined&&(filled(l)||!first)){byId.set(l.id,l);if(filled(l))push=true}}
    else if(dirty&&(l.updated||0)>(r.updated||0)){byId.set(l.id,l);push=true}}
  for(const[id,d]of remote)if(byId.get(id)===d)sent[id]=sig(d);for(const id of del)sent[id]='DEL';
  if(meta){const mDirty=sent.__meta!==undefined&&sent.__meta!==sig({notes:NOTES,connAkun:CA});
    if(first){NOTES=Object.assign({},NOTES,meta.notes||{});CA=Object.assign({},CA,meta.connAkun||{})}else if(!mDirty){NOTES=meta.notes||{};CA=meta.connAkun||{}}
    sent.__meta=sig(meta);if(first&&sig({notes:NOTES,connAkun:CA})!==sent.__meta)push=true}
  else if(first&&(Object.keys(NOTES).length||Object.keys(CA).length))push=true;
  const list=[...byId.values()];if(first||sig(list)!==before){start(list);if(tab==='akun'&&!first)renderAkun();if(tab==='home')renderHome()}
  if(push)save();else setSync('ok')}
async function loadHub(){gate('Memeriksa akun…');let me;
  try{me=await call('me')}catch(e){gate('Gagal memeriksa akun: '+esc(String(e.message||e)),true,true);return}
  ROLE=me.role;if(ROLE==='none'){gate('Email <b>'+esc(user.email||'')+'</b> belum didaftarkan. Minta admin menambahkan email ini di menu <b>Atur</b>, lalu muat ulang halaman ini.',true,true);return}
  leaveLogin();setSync('busy','Memuat data tim…');
  try{let old=null;if(ROLE==='admin'){const {data}=await sb.from('hub_state').select('data').eq('owner_id',user.id).maybeSingle();old=data&&data.data&&data.data.rekap||null}
    await pull(true,old)}catch(e){setSync('err','Gagal memuat: '+String(e.message||e))}
  clearInterval(polling);polling=setInterval(()=>{if(!document.hidden)pull(false).catch(()=>{})},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ROLE)pull(false).catch(()=>{})});
  socLoad();renderSet()}

/* ---------- login ---------- */
function renderLogin(sent,email){$('#vLogin').hidden=false;['#vHome','#vLap','#vAkun','#vSet'].forEach(s=>$(s).hidden=true);document.querySelector('.tabs').style.display='none';document.querySelector('.dock').style.visibility='hidden';
  $('#vLogin').innerHTML=`<div class="wrap1"><div class="acc login"><div class="n" style="font-size:22px">Masuk ke Asisten Algo</div>`+(sent?`<p class="hint">Link masuk sudah dikirim ke <b>${esc(email)}</b>. Buka email itu <b>di browser ini</b> lalu ketuk linknya.</p><button id="lgback">Pakai email lain</button>`:
  `<p class="hint">Pakai email yang sudah didaftarkan admin. Tanpa password, kami kirim link sekali pakai.</p><form id="lgf" style="display:grid;gap:10px"><input type="email" id="lge" required placeholder="nama@email.com" autocomplete="email"><button class="pri">Kirim link masuk</button></form>`)+`</div></div>`;
  const f=$('#lgf');if(f)f.onsubmit=async e=>{e.preventDefault();const em=$('#lge').value.trim(),b=f.querySelector('button');b.disabled=true;b.textContent='Mengirim…';
    const {error}=await sb.auth.signInWithOtp({email:em,options:{emailRedirectTo:location.origin+location.pathname}});if(error){b.disabled=false;b.textContent='Kirim link masuk';toast('Gagal kirim: '+error.message);return}renderLogin(true,em)};
  const bb=$('#lgback');if(bb)bb.onclick=()=>renderLogin()}
function leaveLogin(){$('#vLogin').hidden=true;document.querySelector('.tabs').style.display='';document.querySelector('.dock').style.visibility='';showTab(tab)}
function gate(msg,btn,out){$('#vLogin').hidden=false;['#vHome','#vLap','#vAkun','#vSet'].forEach(s=>$(s).hidden=true);document.querySelector('.tabs').style.display='none';document.querySelector('.dock').style.visibility='hidden';
  $('#vLogin').innerHTML=`<div class="wrap1"><div class="acc login"><div class="n" style="font-size:22px">Asisten Algo</div><p class="hint">${msg}</p>${btn?'<button class="pri" id="gtr">Muat ulang</button>':''}${out?'<button class="ghost" id="gto">Keluar, pakai email lain</button>':''}</div></div>`;const r=$('#gtr');if(r)r.onclick=()=>location.reload();const o=$('#gto');if(o)o.onclick=async()=>{await sb.auth.signOut();location.reload()}}
gate('Memeriksa akun…');
(async()=>{if(DEMO){leaveLogin();save();socLoad();renderSet();return}
  if(!sb){gate('Tidak bisa terhubung ke server. Cek internet, lalu muat ulang. Aplikasi ini hanya bisa dipakai setelah masuk.',true);return}
  const {data}=await sb.auth.getSession();const u=data&&data.session?data.session.user:null;
  sb.auth.onAuthStateChange((ev,s)=>{const nu=s?s.user:null;if(nu&&(!user||user.id!==nu.id)){user=nu;loadHub()}if(!nu&&user){user=null;ROLE='';renderLogin()}});
  if(u){user=u;loadHub()}else renderLogin()})();

/* ---------- data medsos lewat /api/social ---------- */
async function call(action,extra){if(DEMO)return demoCall(action,extra);
  const {data}=await sb.auth.getSession();const tok=data&&data.session?data.session.access_token:'';
  const r=await fetch('/api/social',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tok},body:JSON.stringify(Object.assign({action},extra||{}))});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j}
async function socLoad(){if(!(DEMO||(sb&&user)))return;SOC.loading=true;
  try{const a=await call('list');SOC.conns=a.connections||[];if(a.configured)SOC.cfg=a.configured;const b=await call('stats',{days:90});SOC.daily=b.daily||[];SOC.posts=b.posts||[];SOC.err=''}
  catch(e){SOC.err=String(e.message||e)}SOC.loading=false;if(tab==='akun')renderAkun();if(tab==='home')renderHome();if(tab==='set')renderSet()}
function hubAccName(cid){const m=hub.socialMap&&hub.socialMap[cid];const a=m&&(hub.accounts||[]).find(x=>x.id===m);return a?a.name:''}
const akunOf=c=>CA[c.id]||hubAccName(c.id)||c.name||c.username||'Tanpa nama';
function lastStat(cid){const d=SOC.daily.filter(x=>x.conn_id===cid).sort((a,b)=>a.day<b.day?-1:1);const l=d[d.length-1];
  const ago=new Date(Date.now()-7*864e5).toISOString().slice(0,10);const old=[...d].reverse().find(x=>x.day<=ago)||d[0];
  return{last:l,fol:l?l.followers:null,d7:l&&old&&old!==l&&l.followers!=null&&old.followers!=null?l.followers-old.followers:null,m:(l&&l.metrics)||{}}}
/* ---- analisis akun: grafik followers, engagement rate, ritme posting ---- */
function folSeries(conns,days){const D=864e5,out=[],last={};days=days||30;
  const by={};SOC.daily.forEach(d=>{if(conns.some(c=>c.id===d.conn_id)&&d.followers!=null)(by[d.day]||(by[d.day]=[])).push(d)});
  const start=Date.now()-days*D;Object.keys(by).filter(k=>new Date(k)<start).sort().forEach(k=>by[k].forEach(d=>last[d.conn_id]=d.followers));
  for(let i=days;i>=0;i--){const k=new Date(Date.now()-i*D).toISOString().slice(0,10);(by[k]||[]).forEach(d=>last[d.conn_id]=d.followers);const v=Object.values(last);if(v.length)out.push({day:k,v:v.reduce((a,b)=>a+b,0)})}
  return out}
function insight(conns){const D=864e5,now=Date.now(),ids=new Set(conns.map(c=>c.id));const ps=SOC.posts.filter(p=>ids.has(p.conn_id)&&p.posted_at);
  const p28=ps.filter(p=>now-new Date(p.posted_at)<=28*D);let v=0,it=0;p28.forEach(p=>{const m=p.metrics||{};const views=Number(m.views||0);if(!views)return;v+=views;it+=Number(m.total_interactions!=null?m.total_interactions:(m.likes||0)+(m.comments||0)+(m.shares||0))});
  const er=v>=50?it/v*100:null;const n7=ps.filter(p=>now-new Date(p.posted_at)<=7*D).length;
  const lastT=ps.reduce((a,p)=>Math.max(a,new Date(p.posted_at).getTime()),0);const idle=lastT?Math.floor((now-lastT)/D):null;
  return{er,n7,n28:p28.length,idle}}
const erTxt=er=>er==null?'—':er.toLocaleString('id-ID',{maximumFractionDigits:1})+'%';
const erLvl=er=>er==null?'':er>=6?'up':er<2?'dn':'';
const idleTxt=d=>d==null?'belum ada data':d===0?'hari ini':d===1?'kemarin':d+' hari lalu';
const IDLE=5;
function spark(pts,w,h,col){if(pts.length<2)return'';const vs=pts.map(p=>p.v),mn=Math.min(...vs),mx=Math.max(...vs),r=mx-mn||1;
  const xy=pts.map((p,i)=>[i/(pts.length-1)*w,h-4-(p.v-mn)/r*(h-8)]);const d=xy.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+' '+q[1].toFixed(1)).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="100%" height="${h}"><path d="${d} L${w} ${h} L0 ${h}Z" fill="${col}" opacity=".12"/><path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`}
const postMetric=(pk,m)=>{m=m||{};if(pk==='ig')return{views:m.views,likes:m.likes,comments:m.comments,share:m.shares,save:m.saved};
  if(pk==='fb')return{views:m.views,likes:m.likes,comments:m.comments,share:m.shares};
  if(pk==='tt')return{views:m.views,likes:m.likes,comments:m.comments,share:m.shares};
  if(pk==='yt')return{views:m.views,likes:m.likes,comments:m.comments,share:m.shares};
  if(pk==='x')return{views:m.views,likes:m.likes,comments:m.replies,repost:m.reposts,save:m.saved};return{views:m.views,likes:m.likes,comments:m.replies,repost:m.reposts,share:m.shares}};
const profUrl=c=>c.platform==='tiktok'?'https://www.tiktok.com/@'+(c.username||''):c.platform==='x'?'https://x.com/'+(c.username||''):c.platform==='youtube'?'https://www.youtube.com/'+(c.username?'@'+c.username:'channel/'+c.ext_id):c.platform==='instagram'?'https://www.instagram.com/'+(c.username||''):c.platform==='threads'?'https://www.threads.net/@'+(c.username||''):'https://www.facebook.com/'+(c.username||c.ext_id);

/* ---------- Ruang Akun ---------- */
let openAcc=null;
function groups(){const G=new Map();const g=n=>{const k=nk(n);if(!G.has(k))G.set(k,{name:n,conns:[],items:[]});return G.get(k)};
  SOC.conns.forEach(c=>g(akunOf(c)).conns.push(c));
  reps.forEach(r=>r.items.forEach(it=>{if(it.akun)g(it.akun).items.push({it,r})}));
  return [...G.values()].map(x=>{let fol=0,hasF=false,d7=0,v28=0;x.conns.forEach(c=>{const s=lastStat(c.id);if(s.fol!=null){fol+=s.fol;hasF=true}if(s.d7)d7+=s.d7;v28+=Number(s.m.views||0)});
    const rv={};let rvT=0;x.items.forEach(({it})=>P.forEach(p=>{const d=it.p[p.k];if(d&&!d.blok){const v=num(d.views);rv[p.k]=(rv[p.k]||0)+v;rvT+=v}}));
    const plat=new Set(x.conns.map(c=>PMAP[c.platform]));x.items.forEach(({it})=>P.forEach(p=>{const d=it.p[p.k];if(d&&(d.link||d.views))plat.add(p.k)}));
    return Object.assign(x,{fol:hasF?fol:null,d7,v28,rv,rvT,plat,nPost:x.items.length},x.conns.length?insight(x.conns):{er:null,n7:null,n28:0,idle:null})}).sort((a,b)=>(b.v28+b.rvT)-(a.v28+a.rvT))}
const COLS=['#2e7d6b','#9a6b1f','#7a3e8a','#2f5f9e','#a5483a','#4b6b2a'];
const avatar=(x,i,s)=>{const img=x.conns.find(c=>c.avatar_url);const ini=x.name.replace(/[^A-Za-z ]/g,'').split(/\s+|(?=[A-Z])/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'?';
  return `<div class="av" style="background:${COLS[i%COLS.length]}${s?`;width:${s}px;height:${s}px;font-size:${Math.round(s/2.8)}px`:''}">${img?`<img src="${esc(img.avatar_url)}" alt="">`:esc(ini)}</div>`};
function renderAkun(){const el=$('#vAkun');const G=groups();
  if(openAcc){const i=G.findIndex(x=>nk(x.name)===openAcc);if(i>=0)return renderDetail(G[i],i);openAcc=null}
  const tf=G.reduce((a,x)=>a+(x.fol||0),0),tv=G.reduce((a,x)=>a+x.v28,0),tr=G.reduce((a,x)=>a+x.rvT,0);
  let h=`<div class="wrap1">`;
  if(DEMO)h+=`<div class="ai done" style="margin-bottom:10px">Mode contoh: angka di bawah cuma contoh, bukan data asli.</div>`;
  h+=`<div class="sec">Ringkasan semua akun</div><div class="acc"><div class="st3"><div><b>${fmtN(tf)}</b><span>followers (tersambung)</span></div><div><b>${fmtN(tv)}</b><span>views 28 hari (tersambung)</span></div><div><b>${fmtN(tr)}</b><span>views di laporan</span></div></div>`+
    (G[0]?`<div style="font-size:14px;color:var(--ink)">🏆 Akun terkuat: <b>${esc(G[0].name)}</b></div>`:'')+
    (SOC.err?`<div class="ai err">Data akun belum bisa diambil: ${esc(SOC.err)}</div>`:'')+(SOC.loading?`<div class="ai busy">Mengambil data akun…</div>`:'')+`</div>`;
  h+=`<div class="sec">Akun yang dikelola</div>`;
  if(!G.length)h+=`<div class="empty2">Belum ada akun. Sambungkan Instagram, TikTok, YouTube, Facebook, Threads, atau X di tab Atur, atau isi nama akun di laporan.</div>`;
  G.forEach((x,i)=>{h+=`<button class="acc" data-acc="${esc(nk(x.name))}"><div class="h">${avatar(x,i)}<div><div class="n">${esc(x.name)}</div><div class="s">${x.conns.length} sambungan · ${x.nPost} postingan di laporan</div></div><span class="chev">›</span></div>
    <div class="lg">${P.map(p=>`<span class="${x.plat.has(p.k)?'':'off'}">${logoS(p.k,26)}</span>`).join('')}</div>
    <div class="st3"><div><b>${fmtN(x.fol)}</b><span>followers ${x.d7?`<span class="${x.d7>0?'up':'dn'}">${x.d7>0?'+':''}${fmtN(x.d7)}</span>`:''}</span></div><div><b>${fmtN(x.v28||null)}</b><span>views 28 hari</span></div><div><b>${fmtN(x.rvT)}</b><span>views laporan</span></div></div>${x.conns.length&&x.fol==null&&!SOC.daily.some(d=>x.conns.some(c=>c.id===d.conn_id))?`<div class="ins"><span>⏳ Menunggu angka pertama dari server (paling lama 5 menit)</span></div>`:x.conns.length?`<div class="ins"><span>Engagement <b class="${erLvl(x.er)}">${erTxt(x.er)}</b></span><span>${fmtN(x.n7)} post/minggu</span><span class="${x.idle!=null&&x.idle>=IDLE?'dn':''}">${x.idle!=null&&x.idle>=IDLE?'⚠️ ':''}terakhir ${idleTxt(x.idle)}</span></div>`:''}</button>`});
  el.innerHTML=h+`<p class="ver">Asisten Algo v1</p></div>`;
  el.querySelectorAll('[data-acc]').forEach(b=>b.onclick=()=>{openAcc=b.dataset.acc;renderAkun();window.scrollTo({top:0})})}
function renderDetail(x,i){const el=$('#vAkun');const v28=x.v28;
  let h=`<div class="dh"><button class="ib" id="accback" aria-label="Kembali">${ic('back')}</button>${avatar(x,i,44)}<div><div class="n">${esc(x.name)}</div><div style="font-size:13px;opacity:.8">${x.nPost} postingan di laporan</div></div></div><div class="wrap1">`;
  h+=`<div class="acc"><div class="st3"><div><b>${fmtN(x.fol)}</b><span>followers ${x.d7?`<span class="${x.d7>0?'up':'dn'}">${x.d7>0?'+':''}${fmtN(x.d7)}</span>`:''}</span></div><div><b>${fmtN(v28||null)}</b><span>views 28 hari</span></div><div><b>${fmtN(x.rvT)}</b><span>views laporan</span></div></div></div>`;
  if(x.conns.length){const fs=folSeries(x.conns,30),ch=fs.length>1?fs[fs.length-1].v-fs[0].v:null;
    h+=`<div class="sec">Followers 30 hari</div><div class="acc">${fs.length>1?`<div class="sph"><b>${fmtN(fs[fs.length-1].v)}</b><span class="${ch>0?'up':ch<0?'dn':''}">${ch>0?'▲ +':ch<0?'▼ ':''}${fmtN(ch)} dalam ${fs.length-1} hari</span></div>${spark(fs,300,70,'#2e7d6b')}<div class="spx"><span>${new Date(fs[0].day).toLocaleDateString('id-ID',{day:'numeric',month:'short'})}</span><span>hari ini</span></div>`:'<p class="hint" style="margin:0">Grafik muncul setelah data terkumpul beberapa hari.</p>'}</div>`;
    h+=`<div class="sec">Kesehatan konten (28 hari)</div><div class="acc"><div class="st3"><div><b class="${erLvl(x.er)}">${erTxt(x.er)}</b><span>engagement</span></div><div><b>${fmtN(x.n7)}</b><span>post minggu ini</span></div><div><b class="${x.idle!=null&&x.idle>=IDLE?'dn':''}">${x.idle==null?'—':x.idle===0?'Hari ini':x.idle+' hari'}</b><span>terakhir posting</span></div></div>
      <p class="hint" style="margin:0">${x.er==null?'Engagement dihitung setelah ada views.':x.er>=6?'Engagement bagus: kontennya kena, layak didorong lebih sering.':x.er<2?'Engagement rendah: banyak yang lihat tapi sedikit yang bereaksi. Coba hook atau ajakan komentar yang lebih kuat.':'Engagement normal.'} Engagement = (like + komentar + share) ÷ views.${x.idle!=null&&x.idle>=IDLE?' <b>Akun ini sudah '+x.idle+' hari tidak posting.</b>':''}</p></div>`}
  h+=`<div class="sec">Profil & followers</div><div style="display:grid;gap:8px">`;
  x.conns.forEach(c=>{const k=PMAP[c.platform],p=pOf(k),s=lastStat(c.id);h+=`<a class="prow" style="--pc:${p.c}" href="${esc(profUrl(c))}" target="_blank" rel="noopener">${logoS(k,30)}<div class="u">${PNAME[c.platform]}<small>${esc(c.username?'@'+c.username:c.name)}${c.last_error?' · gagal tarik':''}</small></div><div class="f">${fmtN(s.fol)}<small class="${s.d7>0?'up':s.d7<0?'dn':''}">${s.d7?(s.d7>0?'+':'')+fmtN(s.d7)+' / 7 hari':'followers'}</small></div><span style="color:var(--mute)">${ic('ext',16)}</span></a>`});
  P.filter(p=>!x.conns.some(c=>PMAP[c.platform]===p.k)&&x.plat.has(p.k)).forEach(p=>{h+=`<div class="prow" style="--pc:${p.c}">${logoS(p.k,30)}<div class="u">${p.l}<small>Belum tersambung otomatis, angka dari laporan</small></div><div class="f">${fmtN(x.rv[p.k]||0)}<small>views laporan</small></div></div>`});
  if(!x.conns.length)h+=`<div class="empty2">Akun ini belum tersambung. Buka tab Atur untuk menyambungkan, lalu pilih nama akun ini di sambungannya.</div>`;
  h+=`</div>`;
  const pv={};x.conns.forEach(c=>{pv[PMAP[c.platform]]=(pv[PMAP[c.platform]]||0)+Number(lastStat(c.id).m.views||0)});
  const bars=P.map(p=>({p,v:Math.max(pv[p.k]||0,x.rv[p.k]||0),src:pv[p.k]?'otomatis 28 hari':'laporan'})).filter(b=>b.v>0).sort((a,b)=>b.v-a.v);const mx=bars[0]?bars[0].v:1;
  if(bars.length)h+=`<div class="sec">Views per platform</div><div class="acc" style="gap:12px">${bars.map(b=>`<div class="brow">${logoS(b.p.k,24)}<div class="bar"><i style="width:${Math.round(b.v/mx*100)}%;background:${b.p.c}"></i></div><span>${fmtN(b.v)}</span></div>`).join('')}<div class="s" style="font-size:12px;color:var(--mute)">Angka 28 hari dari platform yang tersambung, sisanya dari laporan.</div></div>`;
  const ids=new Set(x.conns.map(c=>c.id));const mp=SOC.posts.filter(p=>ids.has(p.conn_id)).map(p=>{const c=x.conns.find(c=>c.id===p.conn_id);return{k:PMAP[c.platform],t:p.caption||'(tanpa caption)',sub:(p.posted_at||'').slice(0,10),v:Number((p.metrics||{}).views||0),url:p.permalink}});
  const rp=x.items.map(({it,r})=>({k:null,t:it.judul||'(tanpa judul)',sub:r.nama,v:P.reduce((a,p)=>a+(it.p[p.k]&&!it.p[p.k].blok?num(it.p[p.k].views):0),0)}));
  const top=(mp.length?mp:rp).sort((a,b)=>b.v-a.v).slice(0,5);
  if(top.length)h+=`<div class="sec">Postingan terbaik ${mp.length?'(otomatis)':'(laporan)'}</div><div style="display:grid;gap:8px">${top.map((t,j)=>`<${t.url?`a href="${esc(t.url)}" target="_blank" rel="noopener"`:'div'} class="post2"><div class="rk">${j+1}</div>${t.k?logoS(t.k,22):''}<div class="t">${esc(t.t)}<small>${esc(t.sub)}</small></div><div class="v">${fmtN(t.v)}<small>views</small></div></${t.url?'a':'div'}>`).join('')}</div>`;
  h+=`<div class="sec">Catatan</div><textarea class="note" id="accnote" placeholder="Misal: siapa yang pegang akun, jadwal posting, akun yang lagi diblokir…">${esc(NOTES[nk(x.name)]||'')}</textarea></div>`;
  el.innerHTML=h;$('#accback').onclick=()=>{openAcc=null;renderAkun()};
  $('#accnote').oninput=e=>{NOTES[nk(x.name)]=e.target.value;save()}}

/* ---------- Konten paling viral (Beranda) ---------- */
const KIND={ig:{REELS:'Reels',IMAGE:'Foto',CAROUSEL_ALBUM:'Carousel',VIDEO:'Video'},fb:{POST:'Foto/Video',TEXT:'Status teks'},tt:{VIDEO:'Video'},yt:{SHORT:'Shorts',VIDEO:'Video panjang'},
  th:{TEXT_POST:'Teks',IMAGE:'Foto',VIDEO:'Video',CAROUSEL_ALBUM:'Carousel',AUDIO:'Audio'},x:{MEDIA:'Dengan foto/video',TEXT:'Teks'}};
const kindName=(k,kind)=>(KIND[k]&&KIND[k][kind])||(kind?String(kind).toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()):'Lainnya');
const VIR={p:'all',k:''};
const nV=x=>{const n=Number(String(x==null?'':x).replace(/[^\d.-]/g,''));return isFinite(n)?n:0};
const pInt=(k,m)=>{m=m||{};return Number(m.total_interactions!=null?m.total_interactions:(Number(m.likes||0)+Number(m.comments||m.replies||0)+Number(m.shares||0)+Number(m.reposts||0)+Number(m.saved||0)))};
const MVk=x=>x.conn_id+':'+x.ext_id,mvOf=x=>nV((NOTES.__mv||{})[MVk(x)]),apiV=x=>nV((x.metrics||{}).views),ev=x=>apiV(x)||mvOf(x);
const vCmp=(a,b)=>{const va=ev(a),vb=ev(b);if(!!vb!==!!va)return vb?1:-1;return (vb-va)||(pInt(b.k,b.metrics)-pInt(a.k,a.metrics))};
const TREND_MIN=10000;
/* Trending: minimal 10rb views DAN views-nya masih naik:
   - postingan umur ≤ 7 hari: semua views dihitung sebagai kenaikan;
   - postingan lama: kenaikan dari riwayat views 7 hari terakhir, harus ≥ 20% dari total atau ≥ 10rb.
   Urutan: kenaikan per hari × bonus engagement (ER sampai 20% memberi bonus sampai 2x). */
function trendOf(x,now){const D=864e5,v=ev(x);if(!v)return null;const age=x.posted_at?(now-new Date(x.posted_at))/D:999;
  let gain=null,days=null;
  if(age<=7){gain=v;days=Math.max(age,1)}
  else{const vh=(x.metrics||{}).vh||{};const ago=new Date(now-7*D).toISOString().slice(0,10),today=new Date(now).toISOString().slice(0,10);
    const ks=Object.keys(vh).filter(d=>d>=ago&&d<today).sort();if(ks.length){gain=v-nV(vh[ks[0]]);days=Math.max((now-new Date(ks[0]))/D,1)}}
  const it=pInt(x.k,x.metrics),er=it/v*100;
  const ok=v>=TREND_MIN&&gain!=null&&gain>0&&(age<=7||gain>=v*.2||gain>=TREND_MIN);
  return{v,gain,days,age,er,ok,score:gain==null?0:gain/days*(1+Math.min(er,20)/20)}}
function vCard(x,i,badge,big){const now=Date.now(),m=x.metrics||{},v=ev(x),man=!apiV(x)&&v>0,lk=Number(m.likes||0),cm=Number(m.comments||m.replies||0),it=pInt(x.k,m),er=v>=50?it/v*100:null;
  const cap=(x.caption||'(tanpa caption)').replace(/\s+/g,' ').trim();
  return `<a class="vcard${big?' vtop':''}" href="${esc(x.permalink||'#')}" target="_blank" rel="noopener" style="--pc:${pOf(x.k).c}">
      <div class="cv">${x.thumb?`<img src="${esc(x.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:''}<div class="cvt">${esc(cap.slice(0,120))}</div>
        <span class="rk2">${badge||''}#${i+1}</span><span class="kd">${esc(kindName(x.k,x.kind))}</span>
        <span class="vw">${v?`▶ ${fmtN(v)} views${man?' ✍️':''}`:`views belum ada`}</span></div>
      <div class="vi"><b>${esc(cap.slice(0,80))}</b><small>${logoS(x.k,14)} ${esc(akunOf(x.c))} · ${x.posted_at?new Date(x.posted_at).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'2-digit'}):''}</small>
        ${m.fb_views?`<small class="xv">IG ${fmtN(m.ig_views)} + FB ${fmtN(m.fb_views)}</small>`:''}
        ${x.tr?`<div class="tg">▲ +${fmtN(Math.round(x.tr.gain))} views ${x.tr.age<=7?'sejak diposting':'dalam '+Math.round(x.tr.days)+' hari'}</div>`:''}
        <div class="vm"><span>♥ ${fmtN(lk)}</span><span>💬 ${fmtN(cm)}</span>${er!=null?`<span class="${erLvl(er)}">ER ${erTxt(er)}</span>`:''}</div>${x.updated_at?`<small class="upd${now-new Date(x.updated_at)>6*36e5?' old':''}">angka per ${new Date(x.updated_at).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small>`:''}</div></a>`}
function viralHTML(){const now=Date.now(),ids=new Map(SOC.conns.map(c=>[c.id,c]));
  const all=SOC.posts.filter(p=>ids.has(p.conn_id)).map(p=>{const c=ids.get(p.conn_id);return Object.assign({},p,{c,k:PMAP[c.platform]})});
  let h=`<div class="sec">🏆 Views terbanyak semua akun</div>`;
  if(!all.length)return h+`<div class="acc"><p class="hint" style="margin:0">${SOC.loading?'Mengambil postingan dari akun tersambung…':'Belum ada postingan dari akun tersambung. Sambungkan akun di tab Atur.'}</p></div>`;
  const plats=P.map(p=>p.k);if(VIR.p!=='all'&&!plats.includes(VIR.p)){VIR.p='all';VIR.k=''}
  const ALL=VIR.p==='all',inP=ALL?all:all.filter(x=>x.k===VIR.p);
  const kinds=ALL?[]:[...new Set(inP.map(x=>x.kind||''))];if(VIR.k&&!kinds.includes(VIR.k))VIR.k='';
  const list=inP.filter(x=>!VIR.k||(x.kind||'')===VIR.k).sort(vCmp).slice(0,6);
  h+=`<div class="vtabs" role="tablist"><button data-vp="all" class="${ALL?'on':''}" style="--pc:#c99a3c"><span>Semua platform</span></button>${plats.map(k=>`<button data-vp="${k}" class="${k===VIR.p?'on':''}" style="--pc:${pOf(k).c}">${logoS(k,20)}<span>${pOf(k).l}</span></button>`).join('')}</div>`;
  h+=`<div class="vbar"><div class="vchips">${ALL?`<span class="vone">Dari ${fmtN(all.length)} postingan, tanpa batas waktu</span>`:kinds.length>1?[''].concat(kinds).map(k=>`<button data-vk="${esc(k)}" class="${k===VIR.k?'on':''}">${k?esc(kindName(VIR.p,k)):'Semua'}</button>`).join(''):kinds.length?`<span class="vone">${esc(kindName(VIR.p,kinds[0]))}</span>`:''}</div></div>`;
  h+=list.length?`<div class="vgrid">${list.map((x,i)=>vCard(x,i,i===0?'🏆 ':'',i===0)).join('')}</div>`:`<div class="acc"><p class="hint" style="margin:0">${!ALL&&!inP.length?(SOC.conns.some(c=>PMAP[c.platform]===VIR.p)?`Akun ${esc(pOf(VIR.p).l)} sudah tersambung, tapi postingannya belum masuk. Tunggu sinkron berikutnya.`:`Belum ada akun ${esc(pOf(VIR.p).l)} yang tersambung. Sambungkan di tab Atur, nanti postingannya muncul di sini.`):'Belum ada postingan di kategori ini.'}</p></div>`;
  const nov=inP.filter(x=>!apiV(x)).sort((a,b)=>Number(pInt(b.k,b.metrics))-Number(pInt(a.k,a.metrics)));
  if(nov.length)h+=`<details class="acc nov"><summary><b>✍️ ${fmtN(nov.length)} postingan views-nya tidak dikasih ${ALL?'platform':esc(pOf(VIR.p).l)}</b><small>Biasanya postingan kolaborasi atau yang sudah dihapus. Isi views-nya sendiri dari aplikasi aslinya, nanti ikut diurutkan.</small></summary>
    ${nov.slice(0,30).map(x=>`<div class="novr">${x.thumb?`<img src="${esc(x.thumb)}" alt="" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">`:'<span class="ph0"></span>'}<div class="t"><b>${esc((x.caption||'(tanpa caption)').replace(/\s+/g,' ').slice(0,60))}</b><small>${logoS(x.k,12)} ${esc(akunOf(x.c))} · ${x.posted_at?new Date(x.posted_at).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'2-digit'}):''} · ♥ ${fmtN(Number((x.metrics||{}).likes||0))}</small></div><input inputmode="numeric" placeholder="views" data-mv="${esc(MVk(x))}" value="${mvOf(x)?mvOf(x).toLocaleString('id-ID'):''}"></div>`).join('')}</details>`;
  // Trending
  const tr=all.map(x=>Object.assign(x,{tr:null,_t:trendOf(x,now)})).filter(x=>x._t);
  const hot=tr.filter(x=>x._t.ok).sort((a,b)=>b._t.score-a._t.score).slice(0,6);
  h+=`<div class="sec">🔥 Trending</div>`;
  if(hot.length)h+=`<div class="vgrid">${hot.map((x,i)=>vCard(Object.assign({},x,{tr:x._t}),i,i===0?'🔥 ':'',i===0)).join('')}</div>`;
  else{const near=tr.filter(x=>x._t.age<=7).sort((a,b)=>b._t.v-a._t.v)[0];
    h+=`<div class="acc"><b style="color:var(--ink)">Belum ada postingan yang mencapai syarat trending.</b><p class="hint" style="margin:0">${near?`Paling dekat: <b>${esc((near.caption||'').replace(/\s+/g,' ').slice(0,60))}</b> (${esc(akunOf(near.c))}), ${fmtN(near._t.v)} views. Kurang ${fmtN(TREND_MIN-near._t.v)} lagi.`:''}</p></div>`}
  h+=`<p class="vnote">Syarat trending: minimal ${fmtN(TREND_MIN)} views dan views-nya masih naik. Postingan 7 hari terakhir langsung dihitung. Postingan lama masuk kalau naik minimal 20% (atau +${fmtN(TREND_MIN)} views) dalam 7 hari. Urutan trending: kenaikan views per hari, ditambah bonus kalau interaksinya (like, komentar, share, simpan) tinggi.</p>`;
  return h}
function viralWire(el){el.querySelectorAll('[data-vp]').forEach(b=>b.onclick=()=>{VIR.p=b.dataset.vp;VIR.k='';renderHome()});
  el.querySelectorAll('[data-vk]').forEach(b=>b.onclick=()=>{VIR.k=b.dataset.vk;renderHome()});
  el.querySelectorAll('[data-mv]').forEach(i=>i.onchange=()=>{if(i.dataset.done)return;i.dataset.done=1;const v=String(i.value).trim().toLowerCase().replace(',','.');let n=/rb|k$/.test(v)?parseFloat(v)*1000:/jt|m$/.test(v)?parseFloat(v)*1e6:Number(v.replace(/[^\d]/g,''));
    const mv=Object.assign({},NOTES.__mv||{});if(n>0)mv[i.dataset.mv]=Math.round(n);else delete mv[i.dataset.mv];NOTES.__mv=mv;save();toast(n>0?'Views disimpan, urutan diperbarui.':'Views manual dihapus.');clearTimeout(window.__mvT);window.__mvT=setTimeout(renderHome,0)})}

/* ---------- Beranda ---------- */
function renderHome(){const el=$('#vHome');if(!el||el.hidden)return;const now=Date.now(),D=864e5;
  const pv=p=>Number((p.metrics||{}).views||0),age=p=>p.posted_at?(now-new Date(p.posted_at))/D:999;
  const ids=new Set(SOC.conns.map(c=>c.id));const ps=SOC.posts.filter(p=>ids.has(p.conn_id));
  const w1=ps.filter(p=>age(p)<=7),w0=ps.filter(p=>age(p)>7&&age(p)<=14);const v1=w1.reduce((a,p)=>a+pv(p),0),v0=w0.reduce((a,p)=>a+pv(p),0);
  const totPosts=SOC.conns.reduce((t,c)=>{const pt=lastStat(c.id).m.posts_total;return t+(pt!=null&&pt!==''?Number(pt):SOC.posts.filter(p=>p.conn_id===c.id).length)},0);
  const G=groups();let fol=0,hasF=false,fd=0;G.forEach(x=>{if(x.fol!=null){fol+=x.fol;hasF=true}fd+=x.d7||0});
  const mon=new Date();mon.setDate(1);mon.setHours(0,0,0,0);const repM=reps.filter(r=>(r.updated||0)>=mon.getTime()&&filled(r)).length;
  const pct=(a,b)=>!b?null:Math.round((a-b)/b*100);const chg=(n,suf)=>n==null?'<i class="nt">belum ada pembanding</i>':`<i class="${n>0?'up':n<0?'dn':'nt'}">${n>0?'▲ ':n<0?'▼ ':''}${n>0?'+':''}${n.toLocaleString('id-ID')}${suf}</i>`;
  const jam=new Date().getHours(),sal=jam<11?'Selamat pagi':jam<15?'Selamat siang':jam<18?'Selamat sore':'Selamat malam';
  let h=`<div class="wrap1"><div class="hi"><b>${sal}${ROLE?(ROLE==='admin'?', Admin':''):''}</b><span>${new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span></div>`;
  h+=`<div class="kpis"><div class="kpi"><small>Views 7 hari</small><b>${fmtN(v1)}</b>${chg(pct(v1,v0),'% vs minggu lalu')}</div>
    <div class="kpi"><small>Total postingan</small><b>${SOC.conns.length?fmtN(totPosts):'—'}</b><i class="${w1.length?'up':'nt'}">${w1.length?'▲ +'+fmtN(w1.length)+' minggu ini':'semua akun tersambung'}</i></div>
    <div class="kpi"><small>Postingan 7 hari</small><b>${fmtN(w1.length)}</b><i class="nt">semua platform tersambung</i></div>
    <div class="kpi"><small>Laporan bulan ini</small><b>${fmtN(repM)}</b><i class="nt">${new Date().toLocaleDateString('id-ID',{month:'long'})}</i></div></div>`;
  // peringatan
  const warn=[];SOC.conns.forEach(c=>{const n=(c.username?'@'+c.username:c.name)+' ('+PNAME[c.platform]+')';
    {const m=lastStat(c.id).m;if(m&&m.views_error&&!c.last_error)warn.push(n+': views belum bisa dibaca ('+m.views_error+').')}
    if(c.last_error)warn.push(n+' gagal diperbarui. '+'Buka Atur lalu ketuk Perbarui.');
    else if(c.token_expires_at&&new Date(c.token_expires_at)-now<7*D)warn.push(n+' sambungannya habis '+new Date(c.token_expires_at).toLocaleDateString('id-ID',{day:'numeric',month:'short'})+'. '+'Sambungkan ulang lewat Atur → Tambah akun.');
    else if(c.last_synced_at&&now-new Date(c.last_synced_at)>(c.platform==='x'?30:6)*36e5)warn.push(n+' belum diperbarui lebih dari '+(c.platform==='x'?30:6)+' jam.')});
  G.filter(x=>x.conns.length&&x.idle!=null&&x.idle>=IDLE).forEach(x=>warn.push(x.name+' sudah '+x.idle+' hari tidak posting.'));
  if(SOC.err)warn.unshift('Data akun gagal dimuat: '+SOC.err);
  h+=warn.length?`<div style="display:grid;gap:8px;margin-bottom:14px">${warn.map(w=>`<div class="alert warn">⚠️ <span>${esc(w)}</span></div>`).join('')}</div>`:(SOC.conns.length?`<div class="alert good" style="margin-bottom:14px">✅ <span>Semua ${SOC.conns.length} sambungan lancar.</span></div>`:'');
  // naik turun
  const wf=G.filter(x=>x.fol!=null&&x.d7);if(wf.length){const up=[...wf].sort((a,b)=>b.d7-a.d7)[0],dn=[...wf].sort((a,b)=>a.d7-b.d7)[0];
    h+=`<div class="sec">Pergerakan akun minggu ini</div><div class="acc"><div class="mv"><div><small>Paling naik</small><b>${esc(up.name)}</b>${chg(up.d7,' followers')}</div>${dn!==up&&dn.d7<0?`<div><small>Paling turun</small><b>${esc(dn.name)}</b>${chg(dn.d7,' followers')}</div>`:`<div><small>Paling turun</small><b>Tidak ada</b><i class="nt">semua akun naik</i></div>`}</div></div>`}
  // konten paling viral per platform & kategori
  h+=viralHTML();
  // laporan terakhir
  const lr=reps.filter(filled).sort((a,b)=>(b.updated||0)-(a.updated||0))[0];
  h+=`<div class="sec">Laporan</div><div class="acc">${lr?`<div class="lastrep"><div class="t"><b>${esc(lr.nama||'Laporan tanpa judul')}</b><small>${lr.items.filter(i=>i.akun||i.judul).length} postingan · diubah ${new Date(lr.updated||now).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div><button id="hopen">Buka</button></div>`:'<p class="hint" style="margin:0">Belum ada laporan.</p>'}
    <button class="pri" id="hnew">${ic('plus')} Bikin laporan baru</button></div></div>`;
  el.innerHTML=h;viralWire(el);
  const o=$('#hopen');if(o)o.onclick=()=>{cur=lr;renderPosts();showTab('lap')};
  $('#hnew').onclick=()=>{showTab('lap');$('#bnew').click()}}

/* ---------- Atur ---------- */
function openAdd(){const md=$('#pick');md.hidden=false;
  md.innerHTML=`<div class="sheet"><h3>Tambah akun<button class="ghost x" id="pkx" aria-label="Tutup">${ic('x')}</button></h3><p class="hint" style="margin:0">Pilih platform, lalu login ke akun yang mau disambung.</p>
    <div class="addp6">${PLATS.map(p=>{const ok=SOC.cfg[p]||DEMO,n=SOC.conns.filter(c=>c.platform===p).length;return `<button data-conn="${p}" class="${ok?'':'off'}" style="--pc:${pOf(PMAP[p]).c}">${logoS(PMAP[p],30)}<b>${p==='facebook'?'Facebook':PNAME[p]}</b><small>${ok?(n?n+' tersambung':'belum ada'):'segera'}</small></button>`}).join('')}</div>
    <div class="tips"><b>Tips</b><span>• Yang kebuka akun lama lagi? Keluar dulu dari akun itu di browser HP, lalu coba lagi.</span><span>• Muncul daftar akun dari Facebook? Centang semua akun yang mau disambung.</span><span>• Mau nambah banyak akun? Ulangi satu per satu.</span></div></div>`;
  const close=()=>{md.hidden=true;md.innerHTML=''};$('#pkx').onclick=close;md.onclick=e=>{if(e.target===md)close()};
  md.querySelectorAll('[data-conn]').forEach(b=>b.onclick=async()=>{if(DEMO)return toast('Mode contoh: tidak menyambung beneran.');if(b.classList.contains('off'))return toast(PNAME[b.dataset.conn]+' belum diaktifkan.');b.disabled=true;try{const j=await call('start',{platform:b.dataset.conn});location.href=j.url}catch(e){b.disabled=false;toast(String(e.message||e))}})}
function renderSet(){const el=$('#setdyn');if(!el)return;let h='';const ADM=ROLE==='admin'||DEMO;
  h+=`<div class="acc"><div class="n">Akun</div>`;
  if(DEMO)h+=`<p class="hint" style="margin:0">Mode contoh. Buka tanpa <b>?demo=1</b> untuk masuk dengan akun asli.</p>`;
  else if(!sb)h+=`<p class="hint" style="margin:0">Belum tersambung ke server, data cuma tersimpan di browser ini. Cek /api/health di Vercel.</p>`;
  else if(user)h+=`<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="hint" style="margin:0">Masuk sebagai <b>${esc(user.email||'')}</b> · ${ROLE==='admin'?'Admin':'User'}</span><span id="sync" class="pill"></span><button class="ghost" id="blogout" style="margin-left:auto">Keluar</button></div>`;
  h+=`</div>`;
  if(ROLE==='admin')h+=`<div class="acc"><div class="n">Anggota tim</div><p class="hint" style="margin:0">Orang yang emailnya ada di sini bisa masuk sebagai <b>user</b>: lihat Ruang Akun, bikin dan ubah laporan, tambah akun medsos. Putuskan akun tetap cuma admin.</p>
    <form id="tmf" class="row" style="display:flex;gap:8px"><input type="email" id="tme" required placeholder="email@user.com" style="flex:1"><button class="pri">Tambah</button></form><div id="tml" style="display:grid;gap:6px"><div class="hint" style="margin:0">Memuat…</div></div></div>`;
  h+=`<div class="acc"><div class="n">Akun medsos${SOC.conns.length?` <span class="cnt">${SOC.conns.length}</span>`:''}</div><p class="hint" style="margin:0">Angka diperbarui otomatis tiap jam.${ADM?'':' Kamu bisa tambah akun, putuskan akun cuma admin.'}</p>`+
    (ADM||ROLE==='user'?`<button class="pri addbig" id="baddacc">${ic('plus')} Tambah akun</button>`:'');
  if(SOC.err)h+=`<div class="ai err">${esc(SOC.err)}</div>`;
  const connRow=c=>{const k=PMAP[c.platform],s=lastStat(c.id);
    const sub=c.last_error?`<small class="err">⚠️ Perlu dicek</small>`:`<small>${fmtN(s.fol)} ${c.platform==='youtube'?'subscriber':'followers'}</small>`;
    const top=`${logoS(k,26)}<div class="u">${esc(c.username?'@'+c.username:c.name)}${sub}</div>${nk(c.username||c.name)===nk(akunOf(c))?'':`<span class="tag">${esc(akunOf(c))}</span>`}`;
    return `<details class="conn2" style="--pc:${pOf(k).c}"><summary class="top">${top}<span class="chev">›</span></summary><div class="more">
      ${s.m&&s.m.views_error?`<div class="ai err" style="margin:0">Views belum bisa dibaca: ${esc(s.m.views_error)}</div>`:''}${c.last_error?`<div class="ai err" style="margin:0">${esc(c.last_error)}</div>`:`<div class="hint" style="margin:0">Terakhir diperbarui ${c.last_synced_at?new Date(c.last_synced_at).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'belum'}</div>`}
      ${(()=>{const ps=SOC.posts.filter(p=>p.conn_id===c.id),nv=ps.filter(p=>!nV((p.metrics||{}).views)),top=[...ps].sort((a,b)=>nV((b.metrics||{}).views)-nV((a.metrics||{}).views))[0],er=(nv.find(p=>(p.metrics||{}).views_error)||{}).metrics;
        return `<div class="hint" style="margin:0;font-size:13px">📦 ${fmtN(ps.length)} postingan tersimpan${s.m.posts_total!=null?' dari '+fmtN(s.m.posts_total)+' di profil':''} · ${fmtN(nv.length)} tanpa views${top?` · tertinggi ${fmtN(nV(top.metrics.views))} views (${esc((top.caption||'').slice(0,40))}…)`:''}${er?`<br>Alasan views kosong: ${esc(er.views_error)}`:''}${s.m.fb_page?`<br>🔗 Facebook: ${esc(s.m.fb_page)} (${fmtN(s.m.fb_reels)} reels)`:''}${s.m.fb_link_error?`<br>⚠️ Views Facebook belum bisa digabung: ${esc(s.m.fb_link_error)}`:''}</div>`})()}
      ${ADM?`<label class="hint" style="margin:0">Masuk ke akun laporan</label><input list="akl" data-ca="${esc(c.id)}" value="${esc(akunOf(c))}" placeholder="Nama akun di laporan">`:''}
      ${c.platform==='instagram'?`<div class="probe"><div class="row" style="display:flex;gap:6px"><input data-pq="${esc(c.id)}" placeholder="Kata di caption, mis. revolusi" style="flex:1"><button class="ghost" data-probe="${esc(c.id)}">Cek ke IG</button></div><pre class="pout" hidden></pre></div>`:''}
      <div class="row"><button data-sync="${esc(c.id)}">${ic('sync',16)} Perbarui</button>${ADM?`<button class="ghost" data-dis="${esc(c.id)}">Putuskan</button>`:''}</div></div></details>`};
  h+=`<div style="display:grid;gap:6px">`+(SOC.conns.length?PLATS.filter(p=>SOC.conns.some(c=>c.platform===p)).flatMap(p=>SOC.conns.filter(c=>c.platform===p)).map(connRow).join(''):`<div class="hint" style="margin:0">${sb&&user||DEMO?'Belum ada akun tersambung.':'Masuk dulu untuk melihat akun.'}</div>`)+`</div>`;
  h+=`</div>`;
  el.innerHTML=h;if(sb&&user)setSync(busy||tm?'busy':'ok');
  const lo=$('#blogout');if(lo)lo.onclick=async()=>{if(tm){clearTimeout(tm);await flush()}await sb.auth.signOut();location.reload()};
  const ba=$('#baddacc');if(ba)ba.onclick=openAdd;
  el.querySelectorAll('[data-ca]').forEach(i=>i.onchange=()=>{CA[i.dataset.ca]=i.value.trim();save();toast('Disimpan.')});
  el.querySelectorAll('[data-sync]').forEach(b=>b.onclick=async()=>{b.disabled=true;b.textContent='Memperbarui…';try{await call('sync',{id:b.dataset.sync});await socLoad();toast('Angka sudah diperbarui.')}catch(e){toast(String(e.message||e))}renderSet()});
  el.querySelectorAll('[data-probe]').forEach(b=>b.onclick=async()=>{const box=b.closest('.probe'),o=box.querySelector('.pout'),q=box.querySelector('[data-pq]').value.trim();o.hidden=false;o.textContent='Mengecek ke Instagram… (bisa 10-20 detik)';b.disabled=true;
    try{const j=await call('probe',{id:b.dataset.probe,q});let t=`Login: ${j.host}\nPostingan di profil: ${j.media_count??'?'} · berhasil dibaca dari API: ${j.total} (paling lama ${String(j.oldest||'').slice(0,10)})${j.list_error?'\nERROR daftar: '+j.list_error:''}${j.profile_error?'\nERROR profil: '+j.profile_error:''}\nFacebook: ${j.fb||'-'}\n`;
      t+=j.matches.length?j.matches.map(m=>`\n• ${m.caption}\n  ${String(m.date).slice(0,10)} · ${m.type} · like ${m.likes} · komen ${m.comments}\n  `+Object.entries(m.metrics).map(([k,v])=>k+': '+(typeof v==='number'?fmtN(v):v)).join('\n  ')+`\n  tersimpan di app: ${typeof m.stored==='string'?m.stored:fmtN(m.stored.views)+' views'}`).join('\n'):'\nTidak ada postingan yang caption-nya mengandung kata itu.';
      o.textContent=t}catch(e){o.textContent='Gagal: '+(e.message||e)}b.disabled=false});
  el.querySelectorAll('[data-dis]').forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Yakin putuskan?';setTimeout(()=>{delete b.dataset.sure;b.textContent='Putuskan'},3000);return}try{await call('disconnect',{id:b.dataset.dis});await socLoad()}catch(e){toast(String(e.message||e))}});
  const sa=$('#bsyncall');if(sa)sa.onclick=async()=>{sa.disabled=true;sa.textContent='Memperbarui semua…';try{await call('sync');await socLoad();toast('Semua akun sudah diperbarui.')}catch(e){toast(String(e.message||e))}renderSet()}
  if(ROLE==='admin')loadTeam()}
{const q=new URLSearchParams(location.search);if(q.get('social_ok')||q.get('social_err')){setTimeout(()=>{showTab('set');toast(q.get('social_ok')?PNAME[q.get('social_ok')]+' tersambung ('+(q.get('n')||1)+' akun).':q.get('social_err'))},300);history.replaceState(null,'',location.pathname)}
 else if(location.hash==='#pengaturan')setTimeout(()=>showTab('set'),300)}

async function loadTeam(){const l=$('#tml'),f=$('#tmf');if(!l)return;
  if(f)f.onsubmit=async e=>{e.preventDefault();const i=$('#tme'),b=f.querySelector('button');b.disabled=true;try{await call('addMember',{email:i.value.trim()});i.value='';toast('Anggota ditambahkan.');await loadTeam()}catch(er){toast(String(er.message||er))}b.disabled=false};
  try{const j=await call('members');const m=j.members||[];if(!$('#tml'))return;
    $('#tml').innerHTML=m.map(x=>`<div class="conn" style="padding:8px 12px"><div class="u" style="font-size:14px">${esc(x.email)}<small>${x.role==='admin'?'Admin':'User'}</small></div>${x.role==='admin'?'':`<button class="ghost" data-rm="${esc(x.email)}">Hapus</button>`}</div>`).join('')+(m.length<2?'<div class="hint" style="margin:0">Belum ada user. Tambahkan email di atas.</div>':'');
    $('#tml').querySelectorAll('[data-rm]').forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Yakin?';setTimeout(()=>{delete b.dataset.sure;b.textContent='Hapus'},3000);return}try{await call('removeMember',{email:b.dataset.rm});toast('Anggota dihapus.');loadTeam()}catch(e){toast(String(e.message||e))}})}
  catch(e){if($('#tml'))$('#tml').innerHTML=`<div class="ai err">${esc(String(e.message||e))}</div>`}}

/* ---------- ambil angka postingan dari Meta ---------- */
function metaPosts(pk,akun){const cs=SOC.conns.filter(c=>PMAP[c.platform]===pk);const ids=new Set(cs.map(c=>c.id));const mine=new Set(cs.filter(c=>nk(akunOf(c))===nk(akun)).map(c=>c.id));
  return SOC.posts.filter(p=>ids.has(p.conn_id)).sort((a,b)=>(mine.has(b.conn_id)-mine.has(a.conn_id))||((b.posted_at||'')>(a.posted_at||'')?1:-1))}
function fillMeta(it,pk,p){setP(it,pk,'link',p.permalink||'');const m=postMetric(pk,p.metrics);let n=0;for(const k of pOf(pk).m)if(m[k]!=null){setP(it,pk,k,Number(m[k]).toLocaleString('id-ID'));n++}return n}
function openPick(c0,pk){const ci=c0.dataset.i,it=cur.items[+ci];const c={dataset:{i:ci}},list=metaPosts(pk,it.akun),p=pOf(pk);
  const md=$('#pick');md.hidden=false;
  md.innerHTML=`<div class="sheet"><h3>${logoS(pk,26)} Pilih postingan ${esc(p.l)}<button class="ghost x" id="pkx" aria-label="Tutup">${ic('x')}</button></h3>`+
   (list.length?list.slice(0,40).map((q,j)=>{const m=postMetric(pk,q.metrics),cn=SOC.conns.find(x=>x.id===q.conn_id);return `<button class="pk" data-j="${j}">${q.thumb?`<img src="${esc(q.thumb)}" alt="" loading="lazy">`:'<span class="ph0"></span>'}<span class="t"><b>${esc(q.caption||'(tanpa caption)')}</b><small>${esc(cn?akunOf(cn):'')} · ${esc((q.posted_at||'').slice(0,10))} · ${fmtN(m.views)} views · ${fmtN(m.likes)} likes</small></span></button>`}).join(''):
   `<p class="hint">${SOC.loading?'Masih mengambil data akun…':sb&&user||DEMO?'Belum ada postingan '+esc(p.l)+' yang tersambung. Sambungkan akunnya di tab Atur.':'Masuk dulu untuk memakai data akun.'}</p>`)+`</div>`;
  const close=()=>{md.hidden=true;md.innerHTML=''};$('#pkx').onclick=close;md.onclick=e=>{if(e.target===md)close()};
  md.querySelectorAll('[data-j]').forEach(b=>b.onclick=()=>{const q=list[+b.dataset.j];const n=fillMeta(it,pk,q);pOf(pk).m.forEach(k=>fresh.add(c.dataset.i+':'+pk+':'+k));changed();close();const nc=rerenderCard($('#posts').querySelector(`.post[data-i="${ci}"]`),`Selesai. ${n} angka ${p.l} diisi otomatis.`);st(nc.querySelector('.ai'),'done')})}
const igCode=u=>(String(u).match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/)||[])[1];
const thCode=u=>(String(u).match(/threads\.(?:net|com)\/@[^/]+\/post\/([A-Za-z0-9_-]+)/)||[])[1];
const ttCode=u=>(String(u).match(/tiktok\.com\/.*?\/(?:video|photo)\/(\d+)/)||[])[1];
const xCode=u=>(String(u).match(/(?:x|twitter)\.com\/[^/]+\/status\/(\d+)/)||[])[1];
const ytCode=u=>(String(u).match(/(?:shorts\/|youtu\.be\/|[?&]v=)([A-Za-z0-9_-]{11})/)||[])[1];
const CODE={ig:igCode,th:thCode,tt:ttCode,x:xCode,yt:ytCode};
function autoMeta(i,pk,link){if(!SOC.posts.length||!link)return;const f=CODE[pk],code=f?f(link):null;
  const hit=SOC.posts.find(p=>p.permalink&&(code?(f(p.permalink)===code||p.ext_id===code):p.permalink.split('?')[0]===link.split('?')[0]));if(!hit)return;
  const it=cur.items[i];const n=fillMeta(it,pk,hit);if(!n)return;pOf(pk).m.forEach(k=>fresh.add(i+':'+pk+':'+k));changed();const c=$('#posts').querySelector(`.post[data-i="${i}"]`);if(c){const nc=rerenderCard(c,`Selesai. Angka ${pOf(pk).l} diisi otomatis.`);st(nc.querySelector('.ai'),'done')}}
posts.addEventListener('click',e=>{const b=e.target.closest('button[data-a="meta"]');if(b)openPick(card(b),b.dataset.p)});
posts.addEventListener('change',e=>{const t=e.target;if(t.dataset.k==='link'&&['ig','fb','th','tt','x','yt'].includes(t.dataset.p))autoMeta(+card(t).dataset.i,t.dataset.p,t.value.trim())});

/* ---------- data contoh (?demo=1) ---------- */
function demoCall(action){const D=window.__DEMO||(window.__DEMO=mkDemo());if(action==='list')return{connections:D.conns,configured:{instagram:true,facebook:true,threads:true,tiktok:true,x:/[?&]nox=1/.test(location.search)?false:true,youtube:true}};if(action==='stats')return{daily:D.daily,posts:D.posts};return{ok:true}}
function mkDemo(){const conns=[['c1','instagram','indonesiadaripinggir','Indonesia dari Pinggir'],['c2','facebook','indonesiadaripinggir','Indonesia dari Pinggir'],['c3','threads','indonesiadaripinggir','Indonesia dari Pinggir'],['c4','instagram','kenapakitabersuara','Kenapa Kita Bersuara'],['c5','threads','kenapakitabersuara','Kenapa Kita Bersuara'],['c6','instagram','kitorangpeduli','Kitorang Peduli'],['c7','tiktok','indonesiadaripinggir','Indonesia dari Pinggir'],['c8','tiktok','kitorangpeduli','Kitorang Peduli'],['c9','youtube','indonesiadaripinggir','Indonesia dari Pinggir'],['c10','x','kenapakitabersuara','Kenapa Kita Bersuara']].map(([id,platform,username,name])=>({id,platform,username,name,last_synced_at:new Date(Date.now()-18*6e4).toISOString()}));
  CA.c1=CA.c2=CA.c3='Indonesiadaripinggir';CA.c4=CA.c5=CA.c10='Kenapakitabersuara';CA.c6=CA.c8='Kitorangpeduli';CA.c7=CA.c9='Indonesiadaripinggir';
  const F={c1:[1252,1284],c2:[2027,2045],c3:[631,640],c4:[870,902],c5:[410,415],c6:[655,648],c7:[3120,3390],c8:[980,1012],c9:[412,437],c10:[288,291]},V={c1:4210,c2:3630,c3:420,c4:2380,c5:190,c6:1460,c7:15800,c8:2210,c9:3040,c10:870};const daily=[];
  Object.keys(F).forEach((id,q)=>{const a=F[id][0]-Math.round((F[id][1]-F[id][0])*2.5),b=F[id][1];for(let i=30;i>=0;i--){const t=(30-i)/30;daily.push({conn_id:id,day:new Date(Date.now()-i*864e5).toISOString().slice(0,10),followers:i===8?F[id][0]:i===0?b:Math.round(a+(b-a)*t+Math.sin(i*1.7+q)*Math.abs(b-a)*.06),metrics:i?{}:{views:V[id]}})}});
  const P2=[['c1','Satu Nyawa Terlalu Banyak, Saring dulu Sebelum Sharing',2,'https://www.instagram.com/reel/DgkMx2bJVGI/',{views:1384,likes:112,comments:9,shares:14,saved:6}],['c1','Tantangan Bersama Mengembangkan Potensi Lokal Papua',3,'https://www.instagram.com/reel/DgplAMbJ8J_/',{views:640,likes:41,comments:2,shares:5,saved:3}],['c2','Satu Nyawa Terlalu Banyak, Saring dulu Sebelum Sharing',2,'https://www.facebook.com/reel/1',{views:3300,likes:78,comments:5,shares:3}],['c3','Satu nyawa terlalu banyak. Saring dulu sebelum sharing.',2,'https://www.threads.net/@indonesiadaripinggir/post/A1',{views:193,likes:12,replies:3,reposts:2,shares:0}],['c4','Menteri HAM Desak TNI dan OPM Tak Sasar Warga Sipil',1,'https://www.instagram.com/reel/DgwVeePz3Eg/',{views:155,likes:5,comments:2,shares:0,saved:1}],['c6','Satu Nyawa Terlalu Banyak, Stop Berita Hoax',6,'https://www.instagram.com/reel/DgkTJw0TMYL/',{views:810,likes:52,comments:4,shares:7,saved:2}],['c7','Satu Nyawa Terlalu Banyak, Saring dulu Sebelum Sharing',2,'https://www.tiktok.com/@indonesiadaripinggir/video/7400000000000000001',{views:9620,likes:640,comments:41,shares:88}],['c9','Satu Nyawa Terlalu Banyak #shorts',2,'https://youtube.com/shorts/AbCdEfGhIjK',{views:1870,likes:96,comments:7}],['c10','Menteri HAM desak TNI dan OPM tak sasar warga sipil.',1,'https://x.com/kenapakitabersuara/status/1860000000000000001',{views:640,likes:18,replies:4,reposts:6,saved:2}]];
  const posts=P2.map(([conn_id,caption,d,permalink,metrics],j)=>({conn_id,ext_id:'p'+j,caption,posted_at:new Date(Date.now()-d*864e5).toISOString(),permalink,thumb:'',metrics}));return{conns,daily,posts}}
