/**
 * Kirim pengukuran gardu yang DIANTRE ke AMG (intranet PLN, 10.33.1.77).
 *
 * Pindahan dari agen lokal `smart-agent` (PC di LAN PLN, PM2 `smart-amg-agent`)
 * ke pekerja homelab, 10 Des 2026: homelab sudah di LAN kantor, AMG terjangkau
 * langsung dari container. Logikanya sama persis:
 *   web "Kirim ke AMG" → pengukuran_gardu.amg_queued_at → di sini: login per
 *   ULP (tabel amg_config) → cari gardu (kVA versi AMG + prefix yang benar) →
 *   kVA beda = batal → POST cUkur/save_ukur → amg_sent_at / amg_error.
 *
 * ⚠ Jangan jalankan bersama agen PC lama: tidak ada klaim baris, dua agen =
 * pengukuran yang sama terkirim dua kali ke AMG.
 */

const AMG_URL = process.env.AMG_URL || "http://10.33.1.77/gardu"; // bawaan; bisa per-ULP di amg_config.amg_url
const INTERVAL = Math.max(15, parseInt(process.env.AMG_POLL_SEC || "60", 10) || 60) * 1000;
const MAX_ATTEMPTS = Math.max(1, parseInt(process.env.AMG_MAX_ATTEMPTS || "3", 10) || 3);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const originOf = (base) => base.replace(/\/gardu.*$/, "");

// ── Perhitungan & body (sama dengan /api/kirim-amg) ──────────────────────────
const toAmgDate = (s) => { const [y, m, d] = String(s).split("-"); return `${d}-${m}-${y}`; };
// Beban & persen tersimpan apa adanya dari hitungan (AM134: 45.30698502438669);
// AMG menyimpan teks yang dikirim → bulatkan 2 desimal. 76.1 tetap "76.1".
const dua = (v) => String(Math.round(Number(v ?? 0) * 100) / 100);
const calcINominal = (kva) => ((kva * 1000) / (Math.sqrt(3) * 400)).toFixed(2);
function calcUnbalance(r, s, t) {
  const avg = (r + s + t) / 3;
  if (avg === 0) return "0";
  const dev = Math.abs(r - avg) + Math.abs(s - avg) + Math.abs(t - avg);
  return ((dev / (3 * avg)) * 100).toFixed(2);
}

/**
 * Keterangan di AMG: nama petugas, ditambah penanda bila baris ini hasil
 * penyeimbangan beban — mis. "Amnan (Penyeimbangan Beban)". Penandanya
 * `hasil_penyeimbangan_id`; `jenis_pemeliharaan` null pada baris hasil.
 */
function keteranganUntuk(row) {
  const nama = String(row.petugas_nama ?? "").trim();
  if (!row.hasil_penyeimbangan_id) return nama;
  return nama ? `${nama} (Penyeimbangan Beban)` : "(Penyeimbangan Beban)";
}

/**
 * Tegangan ujung per jurusan: ukuran LAPANGAN (`pengukuran_tegangan_ujung`)
 * bila ada, dari formulir beban (`perjurusan`) bila belum. Gagal dibaca =
 * seperti semula — pengiriman tidak boleh berhenti gara-gara tambahan ini.
 */
async function ujungLapangan(supabase, pengukuranId) {
  const { data, error } = await supabase
    .from("pengukuran_tegangan_ujung")
    .select("jurusan,v_rn,v_sn,v_tn")
    .eq("pengukuran_id", pengukuranId)
    .eq("status", "Terkirim");
  if (error) return {};
  return Object.fromEntries((data || []).map((u) => [u.jurusan, { R: Number(u.v_rn), S: Number(u.v_sn), T: Number(u.v_tn) }]));
}

function buildBody(row, prefix, ujung = {}) {
  const perjurusan = row.perjurusan || {};
  const f = {
    kode: prefix + String(row.no_gardu ?? ""),
    i_nominal: calcINominal(Number(row.kva_trafo ?? 0)),
    daya_trafo: String(row.kva_trafo ?? 0),
    mode: "input",
    tglcatat: toAmgDate(String(row.tanggal_pengukuran ?? "")),
    jam: String(row.jam_pengukuran ?? "00:00:00"),
    arus_r_sekunder: String(row.total_arus_r ?? 0),
    teg_rs_sekunder: String(row.total_teg_rs ?? 0),
    teg_rn_sekunder: String(row.total_teg_rn ?? 0),
    arus_s_sekunder: String(row.total_arus_s ?? 0),
    teg_rt_sekunder: String(row.total_teg_rt ?? 0),
    teg_sn_sekunder: String(row.total_teg_sn ?? 0),
    arus_t_sekunder: String(row.total_arus_t ?? 0),
    teg_st_sekunder: String(row.total_teg_st ?? 0),
    teg_tn_sekunder: String(row.total_teg_tn ?? 0),
    arus_n_sekunder: String(row.total_arus_n ?? 0),
    arus_r_pju: "0", arus_s_pju: "0", arus_t_pju: "0",
    arus_unbalance: calcUnbalance(Number(row.total_arus_r ?? 0), Number(row.total_arus_s ?? 0), Number(row.total_arus_t ?? 0)),
    beban_total: dua(row.beban_kva),
    beban_total_persen: dua(row.persen_beban),
    temperatur: dua(row.suhu_trafo),
    keterangan: keteranganUntuk(row),
    submit: "Simpan",
  };
  for (const [key, suffix] of [["A", "a"], ["B", "b"], ["C", "c"], ["D", "d"], ["K", "k"]]) {
    const jur = perjurusan[key];
    const teg = ujung[key] || jur?.tegangan;
    f[`arusphasa_r_${suffix}`] = String(jur?.arus?.R ?? "");
    f[`tegujung_r_${suffix}`] = String(teg?.R ?? "");
    f[`arusphasa_s_${suffix}`] = String(jur?.arus?.S ?? "");
    f[`tegujung_s_${suffix}`] = String(teg?.S ?? "");
    f[`arusphasa_t_${suffix}`] = String(jur?.arus?.T ?? "");
    f[`tegujung_t_${suffix}`] = String(teg?.T ?? "");
    f[`arusphasa_n_${suffix}`] = String(jur?.arus?.N ?? "");
  }
  return new URLSearchParams(f);
}

async function loginAmg(base, username, password) {
  const res = await fetch(`${base}/index.php/cLogin/login`, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA, Origin: originOf(base), Referer: `${base}/index.php/cLogin`,
    },
    body: new URLSearchParams({ username, password, submit: "Log In" }),
    redirect: "manual",
  });
  const raw = res.headers.get("set-cookie") ?? "";
  const m = [...raw.matchAll(/ci_session=([^;]+)/g)];
  if (!m.length) throw new Error("Login AMG gagal — cek username/password ULP");
  return `ci_session=${m[m.length - 1][1]}`;
}

/** Ambil value <input name="daya_trafo"> — urutan atribut bisa terbalik. */
function parseDayaTrafo(html) {
  const m =
    html.match(/name=["']daya_trafo["'][^>]*?value=["']([^"']*)["']/i) ||
    html.match(/value=["']([^"']*)["'][^>]*?name=["']daya_trafo["']/i);
  if (!m) return null;
  const n = Number(String(m[1]).trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * kVA versi AMG lewat tahap pencarian gardu (cGardu/list_gardu_pengukuran):
 * form pengukuran muncul dengan daya_trafo terisi dari master AMG.
 * Null = gardu tidak ada pada prefix itu.
 */
async function fetchAmgKva(base, cookie, noGardu, prefix) {
  const res = await fetch(`${base}/index.php/cGardu/list_gardu_pengukuran`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA, Cookie: cookie, Referer: `${base}/index.php/cUkur`,
    },
    body: new URLSearchParams({ kodegardu: noGardu, kodegarduid: prefix + noGardu, mode: "input", submit: "Tampilkan" }),
    redirect: "manual",
  });
  const html = await res.text().catch(() => "");
  return parseDayaTrafo(html);
}

// cfg = { username, password, kode_prefixes, amg_url }
async function sendOne(supabase, row, cfg) {
  const base = cfg.amg_url || AMG_URL;
  const prefixes = String(cfg.kode_prefixes || "44150,44151").split(",").map((p) => p.trim()).filter(Boolean);
  const cookie = await loginAmg(base, cfg.username, cfg.password);
  const noGardu = String(row.no_gardu ?? "");
  const kvaSmart = Number(row.kva_trafo ?? 0);

  // Cari gardunya dulu: memberi kVA versi AMG sekaligus prefix yang benar.
  let prefixCocok = null;
  let kvaAmg = null;
  for (const prefix of prefixes) {
    const kva = await fetchAmgKva(base, cookie, noGardu, prefix);
    if (kva !== null) { prefixCocok = prefix; kvaAmg = kva; break; }
  }
  if (prefixCocok === null) {
    throw new Error(`Gardu ${noGardu} tidak ditemukan di AMG (prefix: ${prefixes.join(", ")})`);
  }

  // Gerbang kVA: rating trafo beda = penyebut persentase beban beda. Menanam
  // angka yang bertentangan dengan master AMG lebih buruk daripada tidak kirim.
  if (Math.abs(kvaAmg - kvaSmart) > 0.01) {
    throw new Error(`kVA berbeda — SMART ${kvaSmart} kVA, AMG ${kvaAmg} kVA. Samakan dulu data trafonya.`);
  }

  const res = await fetch(`${base}/index.php/cUkur/save_ukur`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA, Cookie: cookie, Referer: `${base}/index.php/cUkur/save_ukur`,
    },
    body: buildBody(row, prefixCocok, await ujungLapangan(supabase, row.id)),
    redirect: "manual",
  });
  // Halaman galat AMG pun berstatus 200 — isinya harus dibaca.
  const balasan = await res.text().catch(() => "");
  if (res.status >= 400 || /gagal|error|tidak valid/i.test(balasan.slice(0, 2000))) {
    throw new Error(`AMG menolak simpan (HTTP ${res.status})`);
  }
  return { prefix: prefixCocok, kvaAmg };
}

async function tick(supabase, log) {
  // Hanya yang belum mentok batas percobaan — yang gagal permanen tidak
  // dicoba ulang tiap putaran selamanya.
  const { data, error } = await supabase
    .from("pengukuran_gardu")
    .select("*")
    .not("amg_queued_at", "is", null)
    .is("amg_sent_at", null)
    .lt("amg_attempts", MAX_ATTEMPTS)
    .limit(100);
  if (error) { log("amg: query antrean gagal:", error.message); return; }
  if (!data || data.length === 0) return;

  const { data: cfgs, error: eCfg } = await supabase.from("amg_config").select("*");
  if (eCfg) { log("amg: baca amg_config gagal:", eCfg.message); return; }
  const byUlp = Object.fromEntries((cfgs || []).map((c) => [c.ulp, c]));

  log(`amg: ${data.length} pengukuran di antrean → kirim ke AMG`);
  for (const row of data) {
    const cfg = byUlp[row.petugas_unit];
    if (!cfg || !cfg.username || !cfg.password) {
      const n = (row.amg_attempts ?? 0) + 1;
      await supabase.from("pengukuran_gardu")
        .update({ amg_error: `Kredensial AMG ULP ${row.petugas_unit || "?"} belum diatur`, amg_attempts: n })
        .eq("id", row.id);
      log(`amg:   ✗ kredensial ULP belum diatur: ${row.petugas_unit} - ${row.no_gardu} (percobaan ${n}/${MAX_ATTEMPTS})`);
      continue;
    }
    try {
      const hasil = await sendOne(supabase, row, cfg);
      await supabase.from("pengukuran_gardu")
        .update({ amg_sent_at: new Date().toISOString(), amg_error: null, amg_attempts: 0 })
        .eq("id", row.id);
      log(`amg:   ✓ terkirim: ${hasil.prefix}${row.no_gardu} (${row.petugas_unit}) · kVA ${hasil.kvaAmg}`);
    } catch (e) {
      const pesan = String(e?.message ?? e).replace(/^Error:\s*/, "");
      // Selisih kVA bukan kegagalan sementara — langsung mentokkan percobaannya.
      const bedaKva = pesan.startsWith("kVA berbeda");
      const n = bedaKva ? MAX_ATTEMPTS : (row.amg_attempts ?? 0) + 1;
      await supabase.from("pengukuran_gardu")
        .update({ amg_error: pesan.slice(0, 300), amg_attempts: n })
        .eq("id", row.id);
      const habis = n >= MAX_ATTEMPTS
        ? (bedaKva ? " — BUTUH PERBAIKAN DATA, tidak dicoba lagi" : " — BERHENTI, antre ulang dari web untuk mencoba lagi")
        : "";
      log(`amg:   ✗ gagal (${n}/${MAX_ATTEMPTS}): ${row.no_gardu} - ${pesan.slice(0, 120)}${habis}`);
    }
  }
}

/**
 * Putaran berikutnya baru dijadwalkan SESUDAH putaran ini selesai: 100 baris
 * × beberapa permintaan ke AMG bisa melebihi interval, dan setInterval akan
 * mengambil baris yang sama dua kali (agen lama punya celah ini).
 */
export function jalankanAmg(supabase, log) {
  if (process.env.AMG_AKTIF === "false") { log("amg: dimatikan (AMG_AKTIF=false)"); return; }
  log(`amg: aktif · AMG bawaan ${AMG_URL} · kredensial per-ULP dari amg_config · tiap ${INTERVAL / 1000} dtk · maks ${MAX_ATTEMPTS} percobaan/baris`);
  const putar = async () => {
    try { await tick(supabase, log); } catch (e) { log("amg: putaran gagal:", e?.message ?? e); }
    setTimeout(putar, INTERVAL);
  };
  void putar();
}
