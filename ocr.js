/* Pembaca screenshot offline: Tesseract + praproses + aturan per platform (layar insight berbahasa Indonesia/Inggris). */
(function(root){
const NUMRE=/^(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(k|m|rb|jt|b)?$/i;
const lc=s=>String(s||'').toLowerCase();
function numTok(t){let s=String(t).replace(/^[\[\(\{'"“‘]+|[\]\)\}'"”’|!]+$/g,'');if(/%|:/.test(s))return null;if(/^[oO]$/.test(s))s='0';
  s=s.replace(/[.,]+$/,'');const m=s.match(NUMRE);return m?m[1]+(m[2]?' '+m[2].toLowerCase():''):null}
/* ---- praproses gambar (browser) ---- */
async function variants(blob){const bmp=await createImageBitmap(blob);let W=bmp.width,H=bmp.height;const sc=W<1000?2:1;
  const cv=document.createElement('canvas');cv.width=W*sc;cv.height=H*sc;const cx=cv.getContext('2d',{willReadFrequently:true});cx.drawImage(bmp,0,0,cv.width,cv.height);
  const src=cx.getImageData(0,0,cv.width,cv.height),n=src.data.length/4,g=new Uint8ClampedArray(n);let sum=0;
  for(let i=0;i<n;i++){const v=(src.data[i*4]*299+src.data[i*4+1]*587+src.data[i*4+2]*114)/1000;g[i]=v;sum+=v}
  const dark=sum/n<128;const mk=f=>{const im=cx.createImageData(cv.width,cv.height);for(let i=0;i<n;i++){const o=f(g[i])?0:255;im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=o;im.data[i*4+3]=255}
    const c=document.createElement('canvas');c.width=cv.width;c.height=cv.height;c.getContext('2d').putImageData(im,0,0);return c};
  return {W:W,H:H,sc,list:[mk(v=>dark?v>105:v<150),mk(v=>v>200),mk(v=>dark?v>160:v<100)],crop:(x,y,w,h,t,z)=>{const c=document.createElement('canvas');c.width=Math.round(w*z);c.height=Math.round(h*z);
    const cc=c.getContext('2d',{willReadFrequently:true});cc.drawImage(bmp,x,y,w,h,0,0,c.width,c.height);const im=cc.getImageData(0,0,c.width,c.height);
    for(let i=0;i<im.data.length;i+=4){const v=(im.data[i]*299+im.data[i+1]*587+im.data[i+2]*114)/1000;const o=v>t?0:255;im.data[i]=im.data[i+1]=im.data[i+2]=o}cc.putImageData(im,0,0);return{c,x,y,k:z}}}}
function collect(data,k,ox,oy){const out=[];for(const b of data.blocks||[])for(const p of b.paragraphs||[])for(const l of p.lines||[])for(const w of l.words||[]){const bb=w.bbox;
  out.push({t:w.text,x0:bb.x0/k+ox,x1:bb.x1/k+ox,y0:bb.y0/k+oy,y1:bb.y1/k+oy})}return out}
/* ---- deteksi platform ---- */
function detect(t){t=lc(t);
  if(/insight reel|dicrossposting|tayangan dari waktu|reel insights/.test(t))return'ig';
  if(/aktivitas postingan|analitik postingan|perluasan detail|kunjungan profil|post activity|post analytics/.test(t))return'x';
  if(/total tayangan|postingan ulang|kutipan|total interaksi/.test(t))return'th';
  if(/ditonton|remix|promosikan video|shorts/.test(t))return'yt';
  if(/lihat insight|tambahkan komentar|selengkapnya|facebook|reaksi/.test(t))return'fb';
  if(/tiktok|video analytics|analitik video|tayangan video/.test(t))return'tt';
  if(/instagram/.test(t))return'ig';if(/threads/.test(t))return'th';return null}
/* ---- helper posisi ---- */
function nums(ws){const o=[];for(const w of ws){const v=numTok(w.t);if(v!=null)o.push({...w,v,cx:(w.x0+w.x1)/2,cy:(w.y0+w.y1)/2})}
  o.sort((a,b)=>a.cy-b.cy||a.cx-b.cx);const d=[];for(const n of o){if(!d.some(m=>Math.abs(m.cx-n.cx)<25&&Math.abs(m.cy-n.cy)<25))d.push(n)}return d}
function rows(N,minY,maxY){const rs=[];for(const n of N){if(n.cy<minY||n.cy>maxY)continue;let r=rs.find(r=>Math.abs(r.cy-n.cy)<30);if(!r){r={cy:n.cy,it:[]};rs.push(r)}r.it.push(n)}return rs.sort((a,b)=>a.cy-b.cy)}
function iconRow(N,count,W,minY,maxY){const ok=rows(N,minY,maxY).filter(r=>r.it.length>=Math.max(2,count-1))[0];if(!ok)return null;
  const res=new Array(count).fill(null);for(const n of ok.it){const i=Math.min(count-1,Math.floor(n.cx/W*count));if(res[i]==null)res[i]=n.v}return res}
function iconRowBox(N,count,minY,maxY){const ok=rows(N,minY,maxY).filter(r=>r.it.length>=count)[0];return ok?ok.it.sort((a,b)=>a.cx-b.cx).slice(0,count).map(n=>n.v):null}
function findWord(ws,re){return ws.filter(w=>re.test(lc(w.t).replace(/[^a-z]/g,''))).sort((a,b)=>a.y0-b.y0)[0]}
function below(N,L,W,maxDy,alignLeft){let best=null,bd=1e9;for(const n of N){const dy=n.cy-(L.y0+L.y1)/2;if(dy<=5||dy>maxDy)continue;if(alignLeft&&Math.abs(n.x0-L.x0)>W*.12)continue;const d=dy+(alignLeft?Math.abs(n.x0-L.x0):0);if(d<bd){bd=d;best=n}}return best?best.v:null}
function above(N,L,maxDy){let best=null,bd=1e9;for(const n of N){const dy=(L.y0+L.y1)/2-n.cy;if(dy<=5||dy>maxDy)continue;if(Math.abs(n.x0-L.x0)>150)continue;if(dy<bd){bd=dy;best=n}}return best?best.v:null}
function num(v){let s=lc(v).replace(/\s/g,'');const m=s.match(/(k|rb|m|jt|b)$/);if(m){const mul={k:1e3,rb:1e3,m:1e6,jt:1e6,b:1e9}[m[1]];s=s.slice(0,-m[1].length).replace(',','.');return Math.round(parseFloat(s)*mul)||0}
  if(/^\d{1,3}([.,]\d{3})+$/.test(s))s=s.replace(/[.,]/g,'');else s=s.replace(',','.');return Math.round(parseFloat(s))||0}
/* ---- aturan per platform ---- */
function parseWords(ws,W,H,hint,extraText){const text=ws.map(w=>w.t).join(' ')+' '+(extraText||'');const N=nums(ws);const p=hint||detect(text);const r={platform:p,teks:text.slice(0,300)};
  const set=(k,v)=>{if(v!=null&&r[k]==null)r[k]=v};
  if(p==='ig'){const row=iconRow(N,5,W,H*.25,H*.6);if(row){set('likes',row[0]);set('comments',row[1]);set('repost',row[2]);set('share',row[3]);set('save',row[4])}
    const L=findWord(ws,/^(tayangan|views)$/);if(L)set('views',below(N,L,W,H*.06,true))}
  else if(p==='x'){const L0=findWord(ws,/^(tayangan|views|impressions)$/);const row=iconRow(N,3,W,H*.2,L0?L0.y0-5:H*.6);if(row){set('likes',row[0]);set('repost',row[1]);set('comments',row[2])}
    if(L0)set('views',below(N,L0,W,H*.06,true))}
  else if(p==='th'){const L=findWord(ws,/^(tayangan|views)$/);if(L)set('views',above(N,L,H*.08));
    const pairs=[[/^(suka|likes)$/,'likes'],[/^(balasan|replies)$/,'comments'],[/^(ulang|reposts)$/,'repost'],[/^(kutipan|quotes)$/,'quote'],[/^(bagikan|dibagikan|shares)$/,'share']];
    for(const [re,k] of pairs){const w=findWord(ws,re);if(w){const v=below(N,{x0:0,y0:w.y0,y1:w.y1},W,H*.045,false);if(v!=null)r[k]=v}}
    delete r.quote}
  else if(p==='fb'||p==='tt'){const col=N.filter(n=>n.cx>W*.8&&n.cy>H*.3&&n.cy<H*.95).sort((a,b)=>a.cy-b.cy);
    if(p==='fb'){if(col[0])set('likes',col[0].v);if(col[1])set('comments',col[1].v);if(col[2])set('share',col[2].v)}
    else if(col.length>=4){set('likes',col[0].v);set('comments',col[1].v);set('save',col[2].v);set('share',col[3].v)}}
  else if(p==='yt'){const m=lc(text).match(/(\d[\d.,]*\s*(?:rb|jt|k|m)?)\s*(?:x\s*)?ditonton/);if(m)set('views',m[1].replace(/\s+/g,' ').trim());
    }
  const G=[[/^(tayangan|views|plays)$/,'views'],[/^(suka|likes|reaksi|reactions)$/,'likes'],[/^(komentar|comments|balasan|replies)$/,'comments'],[/^(reposts?|retweets?)$/,'repost'],[/^(shares|dibagikan)$/,'share'],[/^(saves|disimpan|favorit|favorites)$/,'save']];
  for(const [re,k] of G){if(r[k]!=null)continue;const w=findWord(ws,re);if(!w)continue;const right=N.filter(n=>Math.abs(n.cy-(w.y0+w.y1)/2)<25&&n.x0>w.x1).sort((a,b)=>a.x0-b.x0)[0];
    if(right)r[k]=right.v;else{const b=below(N,w,W,H*.05,true);if(b!=null)r[k]=b}}
  for(const k of ['views','likes','comments','repost','share','save'])if(r[k]!=null)r[k]=String(r[k]).replace(/ (rb|jt)$/,' $1');
  return r}
/* ---- baca satu gambar (browser, butuh worker Tesseract) ---- */
async function read(worker,blob,hint){const V=await variants(blob);let ws=[];
  await worker.setParameters({tessedit_pageseg_mode:'11'});
  for(const c of V.list){const {data}=await worker.recognize(c,{},{blocks:true,text:true});ws=ws.concat(collect(data,V.sc,0,0))}
  let p=hint||detect(ws.map(w=>w.t).join(' '));let extra='';
  if(p==='yt'||!p){const cr=V.crop(0,Math.round(V.H*.76),Math.round(V.W*.8),Math.round(V.H*.14),225,3);
    const {data}=await worker.recognize(cr.c,{},{blocks:true,text:true});extra=data.text||'';ws=ws.concat(collect(data,cr.k,cr.x,cr.y));if(!p)p=detect(extra)}
  return parseWords(ws,V.W,V.H,p,extra)}
root.RekapOCR={read,parseWords,detect,numTok};
if(typeof module!=='undefined')module.exports=root.RekapOCR;
})(typeof window!=='undefined'?window:globalThis);
