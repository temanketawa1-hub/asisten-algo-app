import re
import os
D=os.path.dirname(os.path.abspath(__file__))
s=open(''+D+'/base.html').read()
css=open(''+D+'/extra.css').read()
js=open(''+D+'/extra.js').read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)==cnt,(s.count(a),a[:80]); s=s.replace(a,b)
rep('<title>Rekap performa konten</title>','<title>Asisten Algo</title>\n<link rel="manifest" href="manifest.webmanifest">\n<meta name="theme-color" content="#163a42">\n<link rel="icon" href="icon.svg">')
s=re.sub(r'<meta name="x-search"[^>]*>','',s)
rep('</style>',css+'\n</style>')
ICO=lambda p:'<svg class="i" viewBox="0 0 24 24" aria-hidden="true">'+p+'</svg>'
DOC=ICO('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>')
USERS=ICO('<circle cx="9" cy="8" r="4"/><path d="M1 21c0-4 4-6 8-6s8 2 8 6"/><path d="M17 4a4 4 0 0 1 0 8M23 21c0-3-2-5-5-5.6"/>')
GEAR=ICO('<circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>')
HOME=ICO('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>')
PLUS=ICO('<path d="M12 5v14M5 12h14"/>');DOTS=ICO('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>')
PEN=ICO('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>');COPY=ICO('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>');TRASH=ICO('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>')
a=s.index('<div class="top">');b=s.index('<div class="wrap">')
s=s[:a]+f'''<div class="tabs" role="tablist"><button data-tab="home" class="on">{HOME} Beranda</button><button data-tab="lap">{DOC} Laporan</button><button data-tab="akun">{USERS} Ruang Akun</button><button data-tab="set">{GEAR} Atur</button></div>
<section id="vLogin" class="view" hidden></section>
<section id="vHome" class="view"></section>
<section id="vLap" class="view" hidden>
<div class="selrow"><select id="rsel" aria-label="Pilih laporan"></select><button id="bnew" class="ib" aria-label="Laporan baru">{PLUS}</button><button id="bmenu" class="ib dark" aria-label="Menu laporan">{DOTS}</button>
<div class="menu" id="menu" hidden><button id="bren">{PEN} Ganti nama laporan</button><button id="bdup">{COPY} Duplikat laporan</button><hr><button id="bdel" class="red">{TRASH} Hapus laporan</button></div></div>
'''+s[b:]
# move OCR settings into Atur
m=re.search(r'\s*<details class="imp" id="set">.*?</details>',s,re.S);setblk=m.group(0);s=s.replace(setblk,'',1)
setblk=setblk.replace('<details class="imp" id="set">','<details class="imp" id="set" style="background:var(--card);border:2px solid var(--gold2)">')
a=s.index('</aside>\n</div>')+len('</aside>\n</div>')
s=s[:a]+'\n</section>\n<section id="vAkun" class="view" hidden></section>\n<section id="vSet" class="view" hidden><div class="wrap1"><div id="setdyn"></div>'+setblk+'<p class="ver">Asisten Algo v1 · data tersimpan di akun ALGO kamu</p></div></section>\n<div class="modal" id="pick" hidden></div><div class="toast" id="toast" hidden></div>'+s[a:]
# Meta button in platform rows
rep('''<button class="ghost shot" data-a="shot"''','''${['ig','fb','th'].includes(p.k)?`<button class="ghost meta" data-a="meta" data-p="${p.k}">${LOGO[p.k].replace('class="logo"','class="logo" style="width:16px;height:16px"')} Meta</button>`:''}<button class="ghost shot" data-a="shot"''')
# hapus laporan: no artifact db
rep("if(db&&loaded)db.doc('laporan/'+gone.id).delete().catch(()=>{});","")
rep("delete b.dataset.sure;b.textContent='Hapus laporan';","delete b.dataset.sure;b.innerHTML=b.dataset.o;$('#menu').hidden=true;")
rep("$('#bdel').onclick=e=>{const b=e.currentTarget;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Yakin hapus laporan ini?';setTimeout(()=>{delete b.dataset.sure;b.textContent='Hapus laporan'},3000);return}",
    "$('#bdel').onclick=e=>{e.stopPropagation();const b=e.currentTarget;b.dataset.o=b.dataset.o||b.innerHTML;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Ketuk lagi untuk hapus';setTimeout(()=>{delete b.dataset.sure;b.innerHTML=b.dataset.o},3000);return}")
# replace storage section
a=s.index('/* ---------- storage ---------- */');b=s.index('window._parse=parseReport')
s=s[:a]+'const setStat=s=>{};\n'+js+'\n'+s[b:]
# scripts: config + supabase before app
rep('<script src="t/tesseract.min.js"></script>','<script src="/api/config"></script>\n<script src="vendor/supabase-2.119.2.js"></script>\n<script src="t/tesseract.min.js"></script>')
s=s.replace('Rekap performa v1.4','Asisten Algo')
s+='\n' if not s.endswith('\n') else ''
s=s.replace('</body>','<script>if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}))</script>\n</body>')
import re as _re
m=_re.search(r'<defs><linearGradient id="igg".*?</defs>',s)
defs=m.group(0);s=s.replace(defs,'')
s=s.replace('<body>','<body>\n<svg width="0" height="0" style="position:absolute" aria-hidden="true">'+defs+'</svg>',1)
open(''+D+'/../index.html','w').write(s)
print('ok',len(s))
