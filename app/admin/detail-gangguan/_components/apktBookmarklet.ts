// Bookmarklet "Isi APKT dari Smart" — dijalankan di halaman koreksi APKT
// (browser user sendiri). Smart tidak menyentuh server APKT.
//
// Data datang dari Smart lewat papan klip: satu laporan (tombol di modal Koreksi)
// atau ANTREAN banyak laporan (tombol di tabel). Antrean disimpan di localStorage
// APKT, jadi cukup klik bookmark SEKALI. Per laporan:
//   1. tanya Smart (`/api/apkt/koreksi/cek`, bertoken): koreksinya masih ada,
//      belum masuk APKT (PC lain), dan waktunya yang TERBARU dipakai;
//   2. cari laporan → tunggu sampai "Data Saat Ini" menampilkan laporan INI
//      (Tgl. Lapor + Nama Pelapor sama dengan Smart), bukan sekadar berubah.
//      Nama di unduhan APKT disamarkan ("Okky Mul***") sedangkan layar APKT
//      lengkap → "*" = huruf apa saja, bagian yang terlihat harus cocok;
//   3. aturan user: RPT/RCT ASLI (dihitung dari "Data Saat Ini" APKT, bukan
//      dari impor) lebih kecil daripada koreksi → dilewati + diberi tahu;
//   4. isi Grup JARINGAN → tunggu Alasan dimuat → AKSES JARINGAN LAN →
//      Jml Pelanggan 1 → 6 waktu (dua putaran) → BACA ULANG semua isian;
//   5. Simpan: mode MANUAL = user menekan, mode OTOMATIS = bookmark menekan
//      setelah hitung mundur 3 detik (tombol Tahan / Jeda). Isian DIPERIKSA LAGI
//      saat Simpan; tidak cocok = Simpan DITAHAN (pendengar fase capture);
//   6. tersimpan HANYA bila muncul modal sukses APKT ("Sukses" + "Berhasil
//      melakukan permohonan …") ATAU APKT menolak karena "Data sudah dikoreksi
//      lihat pada transaksi : Z…" (berarti sudah masuk sebelumnya). Modal lain /
//      kata galat yang tidak dikenal = berhenti, tidak menebak.
// Penanda "Sudah dikoreksi" ke Smart dicatat dulu di localStorage APKT lalu
// dikirim (dan diulang) sampai server menjawab — sinyal putus tidak menghilangkannya.
//
// BINGKAI (1 Des 2026, rencana-apkt-otomatis.md): APKT sering macet saat mencari
// laporan, dan kadang memberi warning palsu "Tanggal … harus lebih besar …" setelah
// Simpan. Obat keduanya hanya reload — padahal reload mematikan bookmark. Maka
// bookmark memuat halaman APKT yang sama di IFRAME seukuran layar (satu origin,
// sesi ikut — dites di APKT asli 1 Des) dan hanya iframe itu yang dimuat ulang;
// skrip di halaman luar tetap hidup. Bila iframe gagal dimuat, kembali bekerja
// langsung di halaman (tanpa bingkai) dan minta user menekan F5 saat macet.
// Mengulang laporan setelah Simpan yang tak berjawab AMAN: APKT menolak koreksi
// ganda dengan "Data sudah dikoreksi …".
//
// Pengenal kolom APKT (id vc-component-N berubah-ubah, jadi tidak dipakai):
//   kotak cari    = input di samping tombol berikon kaca pembesar
//   Data Saat Ini = input sesudah <span>Tgl. Lapor:</span> dst
//   form waktu    = <span name="tanggalPenugasanRegu"> dst, input tepat sesudahnya
//   Jml Pelanggan = #jumlahPelangganPadam
//   Grup / Alasan = label[for=grupKoreksi|alasanPelapor]. Pilihan APKT berupa
//                   button[role=option] yang BARU DIMUAT dari server saat dropdown
//                   dibuka (diagnosa APKT asli 19 Nov) → buka dulu, tunggu, klik.

import type { ModeApkt } from "./koreksiSettings";

export const APKT_ANTREAN = "antrean-apkt";

export const APKT_GRUP = "JARINGAN";
export const APKT_ALASAN = "AKSES JARINGAN LAN";
export const APKT_JML_PELANGGAN = "1";
/** Modal sukses APKT (19 Nov 2026): "Sukses / Berhasil melakukan permohonan Z44… / OK". */
export const APKT_MODAL_SUKSES = ["sukses", "berhasil melakukan permohonan"];
/** APKT menolak koreksi ganda (user 1 Des 2026): "Data sudah dikoreksi lihat pada transaksi : Z44xxxx". */
export const APKT_SUDAH_DIKOREKSI = ["sudah dikoreksi"];
/** Warning palsu APKT setelah Simpan (user 1 Des 2026): "Tanggal selesai harus lebih besar dari tanggal …". */
export const APKT_WARNING_TANGGAL = ["lebih besar dari tanggal", "harus lebih besar"];
const APKT_KATA_GALAT = ["gagal", "error", "failed", "tidak dapat", "tidak boleh", "tidak valid", "harus", "wajib", "salah", "sudah ada", "sudah pernah", "sudah dikoreksi"];

/** Batas tunggu & jumlah percobaan. */
const BATAS = {
  /** Mencari laporan: tunggu Data Saat Ini menampilkan laporan ini. */
  cariMs: 30_000,
  /** Reload iframe saat macet mencari. */
  cariUlang: 3,
  /** Reload + isi ulang bila Grup/Alasan/isian tidak bisa disesuaikan. */
  isiUlang: 2,
  /** Reload + isi ulang + Simpan lagi saat warning tanggal palsu. */
  tanggalUlang: 2,
  /** Tunggu jawaban APKT setelah Simpan. */
  simpanMs: 60_000,
  /** Reload + ulangi setelah Simpan tak berjawab (aman: APKT menolak koreksi ganda). */
  simpanUlang: 2,
  /** Mode otomatis berhenti sendiri setelah sekian laporan berturut-turut perlu manual. */
  gagalBeruntun: 3,
  /** Hitung mundur sebelum Simpan otomatis (detik). */
  hitungMundur: 3,
  /** Jeda antar laporan supaya server APKT tidak dibebani (ms). */
  jedaAntar: 2_500,
};

export interface ItemApkt {
  no: string;
  penugasan: string;
  perjalanan: string;
  pengerjaan: string;
  nyala_sementara: string;
  nyala: string;
  selesai: string;
  /** Pengenal laporan di APKT — dicocokkan dengan "Data Saat Ini" sebelum mengisi. */
  waktu_lapor?: string | null;
  nama_pelapor?: string | null;
  /** RPT/RCT sebelum & sesudah koreksi (menit). */
  rpt_asli?: number | null;
  rpt_koreksi?: number | null;
  rct_asli?: number | null;
  rct_koreksi?: number | null;
}

/** Teks papan klip untuk bookmark. */
export function antreanApkt(token: string | null, daftar: ItemApkt[], minRpt = 0, mode: ModeApkt = "manual"): string {
  return JSON.stringify({ smart: APKT_ANTREAN, asal: window.location.origin, t: token, minRpt, mode, daftar });
}

// ⚠ Baris baru dibuang saat dirakit: JANGAN pakai komentar // , akhiri tiap
// pernyataan dengan titik koma, JANGAN pakai backslash di regex (\d dsb. hilang
// di template literal), dan JANGAN pakai template literal JS di dalamnya.
// "\\n" = baris baru di dalam teks pesan.
// DOC()/WIN() = dokumen & window APKT (di dalam bingkai bila ada); `document` =
// halaman luar, tempat kotak pantau berada.
const SUMBER = `(async()=>{
const P='${APKT_ANTREAN}',K='smartAntreanApkt',KS='smartApktSelesai',KP='smartApktTunda',KPR='smartApktProses';
const SUKSES=${JSON.stringify(APKT_MODAL_SUKSES)},GALAT=${JSON.stringify(APKT_KATA_GALAT)},SUDAH=${JSON.stringify(APKT_SUDAH_DIKOREKSI)},WTGL=${JSON.stringify(APKT_WARNING_TANGGAL)};
const GRUP='${APKT_GRUP}',ALASAN='${APKT_ALASAN}',JML='${APKT_JML_PELANGGAN}';
const B=${JSON.stringify(BATAS)};
if(window.__smartApktV3){window.__smartApktV3.gen=(window.__smartApktV3.gen||0)+1;window.__smartApktV3.aktif=null;}
const W=window.__smartApktV4=window.__smartApktV4||{gen:0,lewat:[],alasanLewat:{},manual:[],tersimpan:[],coba:{},diag:[],jumlah:0};
const tidur=ms=>new Promise(r=>setTimeout(r,ms));
const BIRU='#1e3a5f',HIJAU='#166534',KUNING='#92400e',MERAH='#991b1b';
const bingkaiHidup=()=>!!(W.bingkai&&document.contains(W.bingkai));
const DOC=()=>{if(bingkaiHidup()){try{const d=W.bingkai.contentDocument;if(d)return d;}catch(e){}}return document;};
const WIN=()=>{if(bingkaiHidup()){try{const w=W.bingkai.contentWindow;if(w&&w.document)return w;}catch(e){}}return window;};
const otomatis=()=>W.mode==='otomatis';
const tutup=()=>{const b=document.getElementById('smartApktBanner');if(b)b.remove();};
const fm=m=>{m=Math.round(Number(m));if(!(m>0))return '–';return m>=60?Math.floor(m/60)+'j '+(m%60)+'m':m+' menit';};
const bacaJson=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||'')||d;}catch(e){return d;}};
const selesai=()=>bacaJson(KS,[]);
const tunda=()=>bacaJson(KP,[]);
const panggil=()=>{try{const A=window.AudioContext||window.webkitAudioContext;const a=new A();[0,0.35].forEach(t=>{const o=a.createOscillator();o.frequency.value=880;o.connect(a.destination);o.start(a.currentTime+t);o.stop(a.currentTime+t+0.2);});setTimeout(()=>{try{a.close();}catch(e){}},1500);}catch(e){}if(!W.judulAsli){W.judulAsli=document.title;document.title='⚠ Cek APKT — Smart';}};
const tombolKecil=(l,f)=>{const t=document.createElement('button');t.type='button';t.textContent=l;t.style.cssText='padding:3px 10px;border-radius:6px;border:1px solid rgba(255,255,255,.6);background:transparent;color:#fff;font:600 12px sans-serif;cursor:pointer';t.onclick=f;return t;};
const pesan=(teks,warna,tombol)=>{let b=document.getElementById('smartApktBanner');if(!b){b=document.createElement('div');b.id='smartApktBanner';b.style.cssText='position:fixed;top:12px;right:12px;z-index:2147483647;width:440px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);overflow:auto;padding:16px 18px;border-radius:12px;font:15px/1.5 sans-serif;color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.35)';document.body.appendChild(b);}b.style.background=warna||BIRU;b.textContent='';
const d=W.kini;if(d){const h=document.createElement('div');h.style.cssText='display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:8px';const no=document.createElement('b');no.style.fontSize='19px';no.textContent=d.no;const ps=document.createElement('span');ps.style.cssText='font-size:13px;opacity:.85;text-align:right';const nt=tunda().length;ps.textContent=posisi()+(W.jumlah?' · tersimpan '+W.jumlah:'')+(nt?' · '+nt+' belum terlapor ke Smart':'');h.appendChild(no);h.appendChild(ps);b.appendChild(h);
if(d.rpt_asli!=null||d.rct_asli!=null){const g=document.createElement('div');g.style.cssText='display:grid;grid-template-columns:auto 1fr;gap:4px 14px;align-items:baseline;background:rgba(255,255,255,.14);border-radius:8px;padding:10px 12px;margin-bottom:10px';[['RPT',d.rpt_asli,d.rpt_koreksi],['RCT',d.rct_asli,d.rct_koreksi]].forEach(([l,a,k])=>{const x=document.createElement('span');x.style.cssText='font-size:13px;opacity:.85';x.textContent=l;const y=document.createElement('span');const s1=document.createElement('s');s1.style.opacity='.7';s1.textContent=fm(a);const s2=document.createElement('b');s2.style.fontSize='18px';s2.textContent=fm(k);y.appendChild(s1);y.appendChild(document.createTextNode('  →  '));y.appendChild(s2);g.appendChild(x);g.appendChild(y);});b.appendChild(g);}}
const p=document.createElement('div');p.style.whiteSpace='pre-line';p.textContent=teks;b.appendChild(p);(tombol||[]).forEach(([l,f])=>{const t=document.createElement('button');t.type='button';t.textContent=l;t.style.cssText='margin:10px 8px 0 0;padding:6px 14px;border-radius:7px;border:0;background:#fff;color:#1e3a5f;font:600 14px sans-serif;cursor:pointer';t.onclick=f;b.appendChild(t);});
if(W.q){const kk=document.createElement('div');kk.style.cssText='margin-top:12px;padding-top:8px;border-top:1px solid rgba(255,255,255,.3);font-size:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap';const lb=document.createElement('span');lb.style.flex='1';lb.textContent='Mode: '+(otomatis()?'OTOMATIS':'Manual')+(W.jeda?' (dijeda)':'')+(bingkaiHidup()?'':' · tanpa bingkai');kk.appendChild(lb);
kk.appendChild(tombolKecil(otomatis()?'Ganti ke manual':'Ganti ke otomatis',()=>{if(otomatis()){W.mode='manual';}else{if(!confirm('Ganti ke mode OTOMATIS?\\nBookmark akan menekan Simpan sendiri (hitung mundur '+B.hitungMundur+' detik + tombol Tahan).'))return;W.mode='otomatis';W.gagalBeruntun=0;}if(W.menyimpan){pesan(p.textContent,b.style.background,tombol);return;}jalan();}));
if(otomatis()&&!W.jeda)kk.appendChild(tombolKecil('Jeda',e=>{W.jeda=true;e.target.textContent='Dijeda setelah langkah ini …';e.target.disabled=true;}));
b.appendChild(kk);}};
const baca=s=>{try{const o=JSON.parse(s||'');if(o&&o.smart===P&&Array.isArray(o.daftar))return o;return null;}catch(e){return null;}};
const antreanBaru=()=>{W.lewat=[];W.alasanLewat={};W.manual=[];W.tersimpan=[];W.coba={};W.diag=[];W.gagalBeruntun=0;W.jeda=false;W.mode=null;};
let raw='';try{raw=await navigator.clipboard.readText();}catch(e){}
if(baca(raw)&&raw!==localStorage.getItem(K)){localStorage.setItem(K,raw);antreanBaru();}
let q=baca(localStorage.getItem(K));
if(!q){const r=prompt('Tempel antrean dari Smart (Ctrl+V lalu Enter):');q=baca(r);if(!q){alert('Data Smart tidak dikenali. Salin antrean di Smart dulu.');return;}localStorage.setItem(K,r);antreanBaru();}
W.q=q;
const urlSmart=(jalur,no)=>q.asal+'/api/apkt/koreksi/'+jalur+'?no='+encodeURIComponent(no)+'&t='+encodeURIComponent(q.t||'');
const kirimTunda=async()=>{if(!q.asal||W.mengirim)return;W.mengirim=true;try{for(const no of tunda()){try{const r=await fetch(urlSmart('masuk',no));if(r.ok)localStorage.setItem(KP,JSON.stringify(tunda().filter(x=>x!==no)));else if(r.status===403)W.tokenMati=true;}catch(e){}}}finally{W.mengirim=false;}};
const tandai=no=>{const s=selesai().filter(x=>x!==no);s.push(no);localStorage.setItem(KS,JSON.stringify(s.slice(-3000)));const t=tunda().filter(x=>x!==no);t.push(no);localStorage.setItem(KP,JSON.stringify(t));kirimTunda();};
const tandaiLokal=no=>{const s=selesai().filter(x=>x!==no);s.push(no);localStorage.setItem(KS,JSON.stringify(s.slice(-3000)));};
const berikut=()=>{const s=new Set(selesai());return q.daftar.find(d=>!s.has(d.no)&&!W.lewat.includes(d.no));};
const posisi=()=>{const s=new Set(selesai());const sisa=q.daftar.filter(x=>!s.has(x.no)).length;return 'laporan '+Math.min(q.daftar.length,q.daftar.length-sisa+1)+' dari '+q.daftar.length;};
const coba=no=>W.coba[no]=W.coba[no]||{cari:0,isi:0,tanggal:0,simpan:0};
const isi=(el,v)=>{const w=WIN();const setel=Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set;el.focus();setel.call(el,v);el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,bubbles:true}));el.blur();};
const lamaVal=t=>{const sp=[...DOC().querySelectorAll('span')].find(s=>s.textContent.trim()===t);const i=sp&&sp.parentElement.querySelector('input,textarea');return i?i.value.trim():'';};
const tanda=()=>['Tgl. Lapor:','Nama Pelapor:','Alamat Pelapor:'].map(lamaVal).join('|');
const kotakCari=()=>{const btn=[...DOC().querySelectorAll('button')].find(b=>b.querySelector('path[d^="M229.66,218.34"]'));const inp=btn&&btn.parentElement&&btn.parentElement.querySelector('input[type="text"]');return {btn,inp};};
const isianWaktu=n=>{const sp=DOC().querySelector('span[name="'+n+'"]');const el=sp&&sp.nextElementSibling;return el&&el.tagName==='INPUT'?el:null;};
const pembuat=hidup=>async(f,ms)=>{const akhir=Date.now()+ms;while(hidup()&&Date.now()<akhir){let v=null;try{v=f();}catch(e){}if(v)return v;await tidur(300);}return null;};
const tampak=e=>!!(e.offsetWidth||e.offsetHeight||e.getClientRects().length);
const urai=s=>{const n=String(s||'').replace(/[^0-9]+/g,' ').trim().split(' ').filter(Boolean).map(Number);if(n.length<5)return null;let d,m,y;if(n[0]>31){y=n[0];m=n[1];d=n[2];}else{d=n[0];m=n[1];y=n[2];}return {t:new Date(y,m-1,d,n[3],n[4],n[5]||0).getTime(),detik:n.length>=6};};
const samaWaktu=(a,b)=>{const x=urai(a),y=urai(b);if(!x||!y)return false;return x.detik&&y.detik?x.t===y.t:Math.floor(x.t/60000)===Math.floor(y.t/60000);};
const nmNorm=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const cocokNama=(a,b)=>{a=String(a||'');b=String(b||'');if(!a||!b)return true;const m=a.includes('*')?a:b.includes('*')?b:null;if(!m)return nmNorm(a)===nmNorm(b);const t=nmNorm(m===a?b:a);const seg=m.split('*').map(nmNorm).filter(Boolean);let i=0;for(let x=0;x<seg.length;x++){const j=t.indexOf(seg[x],i);if(j<0||(x===0&&!m.trim().startsWith('*')&&j!==0))return false;i=j+seg[x].length;}return true;};
const laporIni=d=>{const lp=lamaVal('Tgl. Lapor:');if(!lp||!d.waktu_lapor||!samaWaktu(lp,d.waktu_lapor))return false;return cocokNama(lamaVal('Nama Pelapor:'),d.nama_pelapor);};
const tolakLive=d=>{const lp=urai(lamaVal('Tgl. Lapor:')),pg=urai(lamaVal('Tgl. Dalam Pengerjaan:')),ny=urai(lamaVal('Tgl. Nyala:'));if(!lp||!pg||!ny)return 'Data Saat Ini APKT tidak lengkap (Pengerjaan/Nyala kosong)';const rpt=(pg.t-lp.t)/60000,rct=(ny.t-lp.t)/60000;const mn=Number(q.minRpt)||0;if(mn>0&&rpt<=mn+0.001)return 'RPT asli di APKT '+fm(rpt)+', tidak di atas batas '+fm(mn);const s=[];if(rpt+0.001<Number(d.rpt_koreksi))s.push('RPT '+fm(rpt)+' → '+fm(d.rpt_koreksi));if(rct+0.001<Number(d.rct_koreksi))s.push('RCT '+fm(rct)+' → '+fm(d.rct_koreksi));return s.length?'Waktu asli di APKT sudah lebih cepat ('+s.join(', ')+')':null;};
const M=[['tanggalPenugasanRegu','penugasan','Penugasan'],['tanggalDalamPerjalanan','perjalanan','Perjalanan'],['tanggalDalamPengerjaan','pengerjaan','Pengerjaan'],['tanggalNyalaSementara','nyala_sementara','Nyala Sementara'],['tanggalNyala','nyala','Nyala'],['tanggalSelesai','selesai','Selesai']];
const teksPilihan=id=>{const lab=[...DOC().querySelectorAll('label[for="'+id+'"]')].map(l=>l.parentElement).find(w=>w&&w.querySelector('.dropdown > button'));const t=lab&&lab.querySelector('.dropdown > button');return t?t.textContent.trim():'';};
W.cekIsian=d=>{const s=[];if(!laporIni(d))s.push('laporan yang tampil bukan '+d.no);for(const [n,k,l] of M){if(n==='tanggalNyalaSementara'&&d.lewatSmt)continue;const el=isianWaktu(n);if(!el||!samaWaktu(el.value,d[k]))s.push(l+' ('+(el?el.value||'kosong':'tidak ada')+')');}if(teksPilihan('grupKoreksi')!==GRUP)s.push('Grup Koreksi');if(teksPilihan('alasanPelapor')!==ALASAN)s.push('Alasan Pelapor');const jp=DOC().getElementById('jumlahPelangganPadam');if(!jp||jp.value.trim()!==JML)s.push('Jml Pelanggan Padam');return s;};
const pilih=async(id,teks,batas,tunggu)=>{
const D=DOC(),w=WIN();
const dg=[];const catat=()=>{W.diagPilih[id]=dg.join(', ');return false;};
const ev=(el,n)=>el.dispatchEvent(new w.MouseEvent(n,{bubbles:true,cancelable:true,view:w}));
const labs=[...D.querySelectorAll('label[for="'+id+'"]')];
const wadah=labs.map(l=>l.parentElement).find(x=>x&&x.querySelector('.dropdown > button')&&tampak(x))||(labs[0]?labs[0].parentElement:null);
dg.push('label '+labs.length);
if(!wadah)return catat();
const sel=wadah.querySelector('select')||D.getElementById(id);
const tombol=()=>wadah.querySelector('.dropdown > button')||wadah.querySelector('button');
const teksTombol=()=>{const t=tombol();return t?t.textContent.trim():'(tanpa tombol)';};
const terpilih=()=>teksTombol()===teks;
dg.push('awal "'+teksTombol()+'"');
if(terpilih())return true;
const opsi=()=>[...D.querySelectorAll('[role="option"]')].filter(b=>b.textContent.trim()===teks);
const adaOpsi=()=>opsi().length>0;
const t=tombol();
const terbuka=()=>(t&&t.getAttribute('aria-expanded')==='true')||[...D.querySelectorAll('input[type="search"][data-rich-select-focusable]')].some(tampak)||opsi().some(tampak);
const buka=async()=>{if(!t||terbuka())return terbuka();t.focus();t.click();if(await tunggu(terbuka,1000))return true;ev(t,'mousedown');ev(t,'mouseup');if(await tunggu(terbuka,1000))return true;t.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',keyCode:40,bubbles:true}));return !!(await tunggu(terbuka,1000));};
const akhir=Date.now()+batas;let kali=0;
while(!adaOpsi()&&Date.now()<akhir&&kali<4){kali++;await buka();await tunggu(adaOpsi,Math.min(12000,Math.max(500,akhir-Date.now())));}
dg.push('buka '+(terbuka()?'ya':'tidak')+' x'+kali);
dg.push('opsi '+opsi().length+(sel?' select '+sel.options.length:''));
const kenaKlik=async(el,cara)=>{if(cara===1)el.click();else{ev(el,'mousedown');ev(el,'mouseup');ev(el,'click');}return !!(await tunggu(terpilih,1500));};
if(adaOpsi()){
if(!opsi().some(tampak))await buka();
for(const cara of [1,2]){const ob=opsi().find(tampak);if(ob&&await kenaKlik(ob,cara))return true;}
for(const b of opsi()){if(terpilih())return true;if(b.getAttribute('aria-selected')==='true')continue;if(await kenaKlik(b,1))return true;}
}
if(sel){const so=[...sel.options].find(o=>o.textContent.trim()===teks);if(so){sel.value=so.value;sel.dispatchEvent(new w.Event('input',{bubbles:true}));sel.dispatchEvent(new w.Event('change',{bubbles:true}));if(await tunggu(terpilih,1500))return true;}}
dg.push('akhir "'+teksTombol()+'"');
return catat();
};
const cekSmart=async d=>{if(!q.asal||!q.t)return {galat:'Antrean tanpa token Smart. Salin ulang antrean dari Smart.'};for(let i=0;i<3;i++){try{const r=await fetch(urlSmart('cek',d.no));if(r.status===403)return {galat:'Token antrean sudah kedaluwarsa. Salin antrean baru dari Smart.'};if(!r.ok)throw new Error('http '+r.status);const j=await r.json();if(!j.ada)return {lewat:'koreksinya tidak ada lagi di Smart'};if(j.masuk)return {sudah:true};return {ok:{...d,...j.item}};}catch(e){await tidur(3000);}}return {putus:true};};
const siapkanBingkai=async()=>{
if(bingkaiHidup())return true;
W.bingkai=null;if(W.tanpaBingkai)return false;
const f=document.createElement('iframe');f.id='smartApktBingkai';f.src=location.href;f.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483646;border:0;background:#fff';document.body.appendChild(f);
pesan('Membuka APKT di dalam bingkai Smart …\\n(APKT yang macet nanti cukup bingkainya yang dimuat ulang.)');
const akhir=Date.now()+45000;
while(Date.now()<akhir){await tidur(500);try{const d=f.contentDocument;if(d&&d.readyState==='complete'){W.bingkai=f;if(kotakCari().inp)return true;W.bingkai=null;}}catch(e){break;}}
W.bingkai=null;f.remove();W.tanpaBingkai=true;return false;
};
const muatUlang=async(alasan,hidup)=>{
if(!bingkaiHidup())return false;
pesan(alasan+'\\n\\nMemuat ulang APKT di bingkai …',KUNING);
const lama=DOC();
try{W.bingkai.contentWindow.location.reload();}catch(e){W.bingkai.src=location.href;}
const ok=await pembuat(hidup)(()=>{const d=DOC();return d!==lama&&d.readyState==='complete'&&kotakCari().inp?true:null;},60000);
if(ok)await tidur(800);
return !!ok;
};
const ringkasan=()=>{
const tl=W.tersimpan,mn=W.manual,lw=W.lewat.filter(x=>!mn.some(m=>m.no===x));
let t='Antrean selesai.\\n\\nTersimpan sesi ini: '+tl.length+(tl.length?'\\n'+tl.map(x=>x.no+(x.z?' → '+x.z:'')+(x.sudah?' (sudah dikoreksi sebelumnya)':'')).join('\\n'):'');
if(lw.length)t+='\\n\\nDilewati: '+lw.length+'\\n'+lw.map(x=>x+(W.alasanLewat[x]?' — '+W.alasanLewat[x]:'')).join('\\n');
if(mn.length)t+='\\n\\nPERLU MANUAL: '+mn.length+'\\n'+mn.map(x=>x.no+' — '+x.alasan).join('\\n');
if(tunda().length)t+='\\n\\n'+tunda().length+' laporan belum terlapor ke Smart — biarkan halaman ini terbuka, dikirim ulang otomatis.';
const tb=[];
if(mn.length)tb.push(['Ulangi yang perlu manual (mode manual)',()=>{const s=new Set(mn.map(x=>x.no));W.lewat=W.lewat.filter(x=>!s.has(x));mn.forEach(x=>{delete W.alasanLewat[x.no];delete W.coba[x.no];});W.manual=[];W.mode='manual';W.gagalBeruntun=0;W.jeda=false;jalan();}]);
if(W.diag.length)tb.push(['Salin diagnosa ('+W.diag.length+')',()=>{navigator.clipboard.writeText(JSON.stringify(W.diag,null,1)).catch(()=>{});}]);
tb.push(['Tutup',tutup]);
pesan(t,mn.length?KUNING:lw.length?KUNING:HIJAU,tb);
};
const perluManual=(d,alasan)=>{
localStorage.removeItem(KPR);W.aktif=null;
if(!W.lewat.includes(d.no))W.lewat.push(d.no);W.alasanLewat[d.no]=alasan;W.manual=W.manual.filter(x=>x.no!==d.no);W.manual.push({no:d.no,alasan});
W.gagalBeruntun=(W.gagalBeruntun||0)+1;
const g=++W.gen;
if(otomatis()&&W.gagalBeruntun>=B.gagalBeruntun){W.jeda=true;panggil();pesan(B.gagalBeruntun+' laporan berturut-turut perlu manual — antrean DIJEDA.\\nAPKT atau sinyal mungkin sedang bermasalah.\\n\\nTerakhir: '+d.no+' — '+alasan,MERAH,[['Lanjutkan',()=>{W.jeda=false;W.gagalBeruntun=0;jalan();}],['Tutup',tutup]]);return;}
pesan('Perlu manual: '+d.no+'\\n'+alasan+'\\n\\nLanjut ke laporan berikutnya …',KUNING);setTimeout(()=>{if(W.gen===g)jalan();},3000);
};
const tombolSimpan=()=>[...DOC().querySelectorAll('button')].find(b=>b.textContent.trim()==='Simpan'&&tampak(b));
const pasangDengar=()=>{const D=DOC();if(D.__smartApktDengar)return;D.__smartApktDengar=true;D.addEventListener('click',e=>{const b=e.target&&e.target.closest&&e.target.closest('button');if(!b||b.textContent.trim()!=='Simpan'||!W.aktif||W.menyimpan)return;const s=W.cekIsian(W.aktif);if(s.length){e.preventDefault();e.stopImmediatePropagation();W.tahan(s);return;}if(!b.disabled){localStorage.setItem(KPR,JSON.stringify({no:W.aktif.no,t:Date.now()}));W.setelahSimpan(W.aktif);}},true);};
const jalan=async()=>{
const g=++W.gen;const hidup=()=>W.gen===g;const tunggu=pembuat(hidup);
W.aktif=null;W.diagPilih={};
if(W.judulAsli){document.title=W.judulAsli;W.judulAsli=null;}
if(W.jeda){pesan('Antrean DIJEDA.\\nTekan Lanjutkan bila siap.',KUNING,[['Lanjutkan',()=>{W.jeda=false;W.gagalBeruntun=0;jalan();}],['Tutup',tutup]]);return;}
await siapkanBingkai();if(!hidup())return;
pasangDengar();
kirimTunda();
let d=berikut();W.kini=d||null;
if(!d){ringkasan();if(tunda().length){await tidur(15000);if(hidup())jalan();}return;}
const c0=coba(d.no);
const lewatkan=alasan=>{localStorage.removeItem(KPR);if(!W.lewat.includes(d.no))W.lewat.push(d.no);if(alasan)W.alasanLewat[d.no]=alasan;jalan();};
const lewatkanTombol=()=>lewatkan('dilewati manual');
const tbUlang=()=>bingkaiHidup()?[['Muat ulang & isi lagi',async()=>{const g2=++W.gen;await muatUlang('Dimuat ulang atas permintaan Anda.',()=>W.gen===g2);if(W.gen===g2)jalan();}]]:[];
if(W.tokenMati){pesan('Token antrean sudah kedaluwarsa — penanda ke Smart tidak bisa dikirim.\\nSalin antrean baru dari Smart, lalu klik bookmark lagi.',MERAH,[['Tutup',tutup]]);return;}
const pr=bacaJson(KPR,null);const belumPasti=pr&&pr.no===d.no;
pesan('Memeriksa koreksi di Smart …'+(belumPasti?'\\n\\nLaporan ini tadi sudah ditekan Simpan tapi hasilnya belum pasti — diulang. Bila ternyata sudah tersimpan, APKT akan menjawab "sudah dikoreksi".':''));
const c=await cekSmart(d);if(!hidup())return;
if(c.galat){pesan(c.galat,MERAH,[['Tutup',tutup]]);return;}
if(c.putus){if(otomatis()){perluManual(d,'Smart tidak bisa dihubungi (sinyal?)');return;}pesan('Tidak bisa menghubungi Smart untuk memeriksa '+d.no+' (sinyal?).\\nTidak diisi supaya tidak memakai data lama.',KUNING,[['Coba lagi',jalan],['Lewati',lewatkanTombol],['Tutup',tutup]]);return;}
if(c.sudah){localStorage.removeItem(KPR);tandaiLokal(d.no);pesan('Sudah dikoreksi di APKT (dari PC lain). Lanjut …',HIJAU);await tidur(1200);if(hidup())jalan();return;}
if(c.lewat){pesan('Dilewati: '+c.lewat+'. Lanjut …',KUNING);await tidur(2500);if(hidup())lewatkan(c.lewat);return;}
d=c.ok;W.kini=d;
const {btn,inp}=kotakCari();
if(!(laporIni(d)&&inp&&inp.value.trim()===d.no)){
let ok=null;
if(inp&&btn){const sblm=tanda();isi(inp,d.no);await tidur(150);btn.click();pesan('Mencari laporan di APKT …'+(c0.cari?' (percobaan '+(c0.cari+1)+')':''));ok=await tunggu(()=>laporIni(d)||(lamaVal('Tgl. Lapor:')&&tanda()!==sblm&&inp.value.trim()===d.no?'beda':null),B.cariMs);if(!hidup())return;}
if(!ok){
const sebab=inp&&btn?'APKT macet / belum menampilkan '+d.no:'Kotak cari No. Laporan belum tampil';
if(bingkaiHidup()&&c0.cari<B.cariUlang){c0.cari++;await muatUlang(sebab+' ('+c0.cari+'/'+B.cariUlang+').',hidup);if(hidup())jalan();return;}
if(!bingkaiHidup()){panggil();pesan(sebab+'.\\n\\nTekan F5 (muat ulang halaman), lalu klik bookmark lagi — antrean lanjut dari laporan ini.\\nBila ini bukan halaman koreksi APKT, buka halaman koreksi dulu.',MERAH,[['Coba lagi',jalan],['Lewati',lewatkanTombol],['Tutup',tutup]]);return;}
if(otomatis()){perluManual(d,'APKT macet saat mencari (sudah '+B.cariUlang+'x dimuat ulang)');return;}
panggil();pesan(sebab+' — sudah '+B.cariUlang+'x dimuat ulang.\\nLaporan tidak ditemukan di APKT, atau APKT sedang bermasalah.',KUNING,[['Coba lagi',()=>{c0.cari=0;jalan();}],['Lewati',lewatkanTombol],['Tutup',tutup]]);return;}
await tidur(500);
if(!laporIni(d)){const rinci='APKT: '+lamaVal('Tgl. Lapor:')+' · '+lamaVal('Nama Pelapor:')+'\\nSmart: '+d.waktu_lapor+' · '+(d.nama_pelapor||'-');if(otomatis()){perluManual(d,'laporan yang tampil di APKT tidak sama dengan Smart ('+rinci.split('\\n').join(' / ')+')');return;}pesan('Laporan yang tampil di APKT TIDAK SAMA dengan Smart.\\n'+rinci+'\\n\\nTidak diisi. Bila sinyal lambat, Coba lagi; bila waktu lapor di APKT sudah berubah, koreksi di Smart perlu dihitung ulang.',MERAH,[['Coba lagi',jalan],['Lewati',()=>lewatkan('Tgl. Lapor di APKT beda dengan Smart')],['Tutup',tutup]]);return;}
}
const tol=tolakLive(d);
if(tol){pesan('Dilewati, koreksi tidak dilakukan:\\n'+tol+'. Lanjut …',KUNING);await tidur(3000);if(hidup())lewatkan(tol);return;}
pesan('Memilih Grup Koreksi …');
await pilih('grupKoreksi',GRUP,20000,tunggu);if(!hidup())return;
pesan('Menunggu pilihan Alasan Pelapor dari APKT …');
await pilih('alasanPelapor',ALASAN,45000,tunggu);if(!hidup())return;
if(!laporIni(d)){if(otomatis()&&bingkaiHidup()&&c0.isi<B.isiUlang){c0.isi++;await muatUlang('Laporan di APKT berganti saat mengisi ('+c0.isi+'/'+B.isiUlang+').',hidup);if(hidup())jalan();return;}if(otomatis()){perluManual(d,'laporan di APKT berganti saat mengisi');return;}pesan('Laporan di APKT berganti saat mengisi. Tidak diisi.',MERAH,[['Coba lagi',jalan],['Lewati',lewatkanTombol],['Tutup',tutup]]);return;}
const jp=DOC().getElementById('jumlahPelangganPadam');if(jp)isi(jp,JML);
const smtKosong=!lamaVal('Tgl. Nyala Sementara:');d.lewatSmt=false;
for(let putaran=0;putaran<2;putaran++){for(const [n,k] of M){const el=isianWaktu(n);if(!el)continue;if(n==='tanggalNyalaSementara'&&(smtKosong||el.disabled||el.readOnly)){d.lewatSmt=true;continue;}isi(el,d[k]);await tidur(120);}await tidur(300);if(!hidup())return;}
const salah=W.cekIsian(d);
const dg=Object.keys(W.diagPilih).length?'\\n(diagnosa: '+Object.entries(W.diagPilih).map(([k,v])=>k+': '+v).join(' | ')+')':'';
if(salah.length){
if(otomatis()){if(bingkaiHidup()&&c0.isi<B.isiUlang){c0.isi++;await muatUlang('Isian belum sesuai Smart: '+salah.join(', ')+' ('+c0.isi+'/'+B.isiUlang+').',hidup);if(hidup())jalan();return;}perluManual(d,'isian tidak bisa disesuaikan: '+salah.join(', '));return;}
W.aktif=d;W.lewatkan=lewatkanTombol;
pesan('Isian BELUM sesuai Smart: '+salah.join(', ')+'.\\nSimpan akan DITAHAN sampai sesuai. Isi manual, atau Isi ulang.'+dg,KUNING,[['Isi ulang',jalan],...tbUlang(),['Lewati',lewatkanTombol],['Tutup',tutup]]);return;}
W.aktif=d;W.lewatkan=lewatkanTombol;
const infoSmt=d.lewatSmt?'\\nNyala Sementara dilewati (kosong di APKT).':'';
const manualSaja=()=>pesan('Terisi & sudah dicocokkan dengan Smart.'+infoSmt+dg+'\\n\\nPeriksa, lalu tekan Simpan di APKT. Laporan berikutnya dibuka sendiri setelah modal Sukses.',BIRU,[['Lewati',lewatkanTombol],['Tutup',tutup]]);
if(!otomatis()){manualSaja();return;}
for(let s=B.hitungMundur;s>0;s--){
pesan('Terisi & cocok dengan Smart.'+infoSmt+'\\n\\nSIMPAN OTOMATIS dalam '+s+' …',BIRU,[['Tahan',()=>{++W.gen;W.aktif=d;pesan('Ditahan. Periksa, lalu tekan Simpan di APKT sendiri — sesudahnya antrean lanjut otomatis.',BIRU,[['Lewati',lewatkanTombol],['Tutup',tutup]]);}],['Lewati',lewatkanTombol]]);
await tidur(1000);if(!hidup())return;if(W.jeda){jalan();return;}if(!otomatis()){manualSaja();return;}}
const s2=W.cekIsian(d);if(s2.length){if(bingkaiHidup()&&c0.isi<B.isiUlang){c0.isi++;await muatUlang('Isian berubah sebelum Simpan: '+s2.join(', ')+' ('+c0.isi+'/'+B.isiUlang+').',hidup);if(hidup())jalan();return;}perluManual(d,'isian berubah sebelum Simpan: '+s2.join(', '));return;}
const sb=await tunggu(()=>{const b=tombolSimpan();return b&&!b.disabled?b:null;},5000);if(!hidup())return;
if(!sb){perluManual(d,'tombol Simpan APKT tidak ditemukan / tidak aktif');return;}
localStorage.setItem(KPR,JSON.stringify({no:d.no,t:Date.now()}));
W.setelahSimpan(d);sb.click();
};
const kotakModal=b=>{const body=b.ownerDocument.body;let p=b;for(let i=0;i<10&&p.parentElement&&p.parentElement!==body;i++){p=p.parentElement;if(p.getAttribute('role')==='dialog'||/modal|swal2-popup|dialog/i.test(String(p.className)))break;}return p;};
W.setelahSimpan=async d=>{
W.menyimpan=true;const g=++W.gen;const hidup=()=>W.gen===g;const tunggu=pembuat(hidup);
const c0=coba(d.no);const D=DOC(),w=WIN();
let galat=null;
const obs=new w.MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes){if(n.nodeType!==1&&n.nodeType!==3)continue;const t=(n.textContent||'').trim().toLowerCase();if(t&&!galat&&GALAT.some(k=>t.includes(k)))galat=(n.textContent||'').trim().slice(0,200);}});
obs.observe(D.body,{childList:true,subtree:true});
pesan('Menunggu APKT menyimpan '+d.no+' …');
const TUTUP=['ok','oke','selesai','ya','tutup','close'];
const tombolModal=()=>[...DOC().querySelectorAll('button,.swal2-confirm,[role="button"]')].filter(b=>(TUTUP.includes(b.textContent.trim().toLowerCase())||b.classList.contains('swal2-confirm'))&&tampak(b));
const sblm=new Set(tombolModal());
const baru=()=>tombolModal().find(b=>!sblm.has(b));
let sb=await tunggu(()=>baru()||(galat?'galat':null),B.simpanMs);
obs.disconnect();W.menyimpan=false;
if(!hidup())return;
if(sb==='galat'){await tidur(600);const t=baru();if(t)sb=t;}
const teks=sb?(sb==='galat'?galat:((kotakModal(sb).innerText||'').trim()||galat||'')):'';
const kecil=String(teks).toLowerCase();
const tutupModal=async()=>{if(!sb||sb==='galat')return;const hilang=()=>!DOC().contains(sb)||!tampak(sb);sb.click();if(!await tunggu(hilang,1500)){['mousedown','mouseup','click'].forEach(n=>sb.dispatchEvent(new w.MouseEvent(n,{bubbles:true,cancelable:true,view:w})));await tunggu(hilang,2000);}};
const tersimpan=(z,sudah)=>{localStorage.removeItem(KPR);tandai(d.no);W.jumlah=(W.jumlah||0)+1;W.tersimpan=W.tersimpan.filter(x=>x.no!==d.no);W.tersimpan.push({no:d.no,z,sudah:!!sudah});W.manual=W.manual.filter(x=>x.no!==d.no);W.gagalBeruntun=0;W.aktif=null;};
const lanjut=()=>{tersimpan('',false);jalan();};
if(!sb){
if(bingkaiHidup()&&c0.simpan<B.simpanUlang){c0.simpan++;await muatUlang('Belum ada jawaban APKT '+Math.round(B.simpanMs/1000)+' detik setelah Simpan '+d.no+' ('+c0.simpan+'/'+B.simpanUlang+').\\nDiulang — bila ternyata sudah tersimpan, APKT akan menjawab "sudah dikoreksi".',hidup);if(hidup())jalan();return;}
panggil();if(otomatis())W.jeda=true;
pesan('Belum muncul jawaban APKT untuk '+d.no+'.'+(otomatis()?' Antrean DIJEDA.':'')+'\\nLihat APKT: kalau sudah tersimpan klik Sudah tersimpan; kalau belum, Muat ulang & isi lagi.',KUNING,[['Sudah tersimpan',()=>{W.jeda=false;lanjut();}],...(bingkaiHidup()?[['Muat ulang & isi lagi',async()=>{W.jeda=false;c0.simpan=0;const g2=++W.gen;await muatUlang('Dimuat ulang atas permintaan Anda.',()=>W.gen===g2);if(W.gen===g2)jalan();}]]:[]),['Lewati',()=>{W.jeda=false;W.lewatkan();}],['Tutup',tutup]]);return;}
if(SUDAH.some(k=>kecil.includes(k))){
await tutupModal();if(!hidup())return;
const z=(String(teks).match(/Z[0-9]+/)||[''])[0];tersimpan(z,true);
pesan('✓ '+d.no+' sudah dikoreksi sebelumnya di APKT'+(z?' (transaksi '+z+')':'')+'. Dicatat tersimpan. Lanjut …',HIJAU);await tidur(B.jedaAntar);if(hidup())jalan();return;}
if(WTGL.some(k=>kecil.includes(k))){
W.diag.push({no:d.no,waktu:new Date().toLocaleString('id-ID'),warning:String(teks).slice(0,200),isian_apkt:M.map(([n,,l])=>{const el=isianWaktu(n);return l+'='+(el?el.value:'-');}).join('; '),smart:M.map(([,k,l])=>l+'='+d[k]).join('; '),percobaan:c0.tanggal+1});
await tutupModal();if(!hidup())return;
if(bingkaiHidup()&&c0.tanggal<B.tanggalUlang){c0.tanggal++;await muatUlang('APKT memberi warning tanggal untuk '+d.no+' ('+c0.tanggal+'/'+B.tanggalUlang+'):\\n"'+String(teks).slice(0,160)+'"\\nIni bug APKT — diisi ulang dari awal.',hidup);if(hidup())jalan();return;}
if(otomatis()){perluManual(d,'warning tanggal APKT tetap muncul setelah '+B.tanggalUlang+'x isi ulang');return;}
panggil();pesan('APKT memberi warning tanggal untuk '+d.no+':\\n"'+String(teks).slice(0,200)+'"\\n\\nIsian sudah sesuai Smart; ini bug APKT. Coba Muat ulang & isi lagi, atau perbaiki manual lalu Simpan.',KUNING,[...tbUlang(),['Lewati',W.lewatkan],['Tutup',tutup]]);W.aktif=d;return;}
const sukses=sb!=='galat'&&SUKSES.every(k=>kecil.includes(k))&&!GALAT.some(k=>kecil.includes(k));
if(!sukses){panggil();if(otomatis())W.jeda=true;pesan((GALAT.some(k=>kecil.includes(k))?'APKT menolak / memberi galat':'Modal APKT tidak dikenal — tidak dilanjutkan')+' untuk '+d.no+(otomatis()?'. Antrean DIJEDA':'')+':\\n'+String(teks).slice(0,300)+'\\n\\nBaca modal di APKT. Bila sebenarnya sudah tersimpan klik Sudah tersimpan; bila belum, perbaiki lalu Simpan lagi.',MERAH,[['Sudah tersimpan',()=>{W.jeda=false;lanjut();}],['Lewati',()=>{W.jeda=false;W.lewatkan();}],['Tutup',tutup]]);W.aktif=d;return;}
await tutupModal();
if(sb&&sb!=='galat'&&DOC().contains(sb)&&tampak(sb))W.diagPilih={modal:'modal Sukses belum tertutup ("'+sb.textContent.trim()+'")'};
if(!hidup())return;
const noZ=(String(teks).match(/Z[0-9]+/)||[''])[0];
tersimpan(noZ,false);
pesan('✓ Tersimpan di APKT'+(noZ?' (permohonan '+noZ+')':'')+'. Membuka laporan berikutnya …',HIJAU);await tidur(B.jedaAntar);if(hidup())jalan();
};
W.tahan=s=>pesan('Simpan DITAHAN — isian tidak sesuai Smart:\\n'+s.join(', ')+'\\n\\nTidak ada yang dikirim ke APKT.',MERAH,[['Isi ulang',jalan],['Lewati',W.lewatkan],['Tutup',tutup]]);
W.jalan=jalan;
if(!W.mode){W.mode=q.mode==='otomatis'?'otomatis':'manual';if(W.mode==='otomatis'){const s=new Set(selesai());const n=q.daftar.filter(x=>!s.has(x.no)).length;if(!confirm('Mode OTOMATIS: '+n+' laporan akan diisi DAN disimpan ke APKT tanpa menunggu Anda menekan Simpan.\\n\\nSebelum tiap Simpan ada hitung mundur '+B.hitungMundur+' detik dengan tombol Tahan, dan tombol Jeda selalu ada.\\n\\nOK = mulai otomatis, Batal = mode manual.'))W.mode='manual';}}
jalan();
})()`;

export const APKT_BOOKMARKLET = "javascript:" + encodeURIComponent(SUMBER.replace(/\n/g, ""));
