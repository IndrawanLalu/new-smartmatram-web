// ============================================================
// Sistem Role & Unit — SMART Mataram
// Sumber kebenaran tunggal untuk semua konstanta role/unit
// ============================================================

// ── Types ────────────────────────────────────────────────────────────────────

export type Role =
  | "UP3"
  | "admin"
  | "inspektor"
  | "HARJAR"
  | "HARGAR"
  | "PERABASAN"
  | "YANGU"
  | "PDKB"
  // Role kustom (data-driven) tetap diterima; literal di atas untuk autocomplete.
  | (string & {});

export type Unit = "AMPENAN" | "CAKRANEGARA" | "GERUNG" | "TANJUNG";

export type InspeksiStatus =
  | "Temuan"
  | "Perlu Tindakan"
  | "Ditugaskan"
  | "Dalam Proses"
  | "Selesai";

export type InspeksiCategory =
  | "Emergency"
  | "Urgent"
  | "Scheduled"
  | "Preventive"
  | "Normal"
  | "LIGA";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  unit: Unit | null;
  platform: string;
  is_active: boolean;
}

// ── Units ────────────────────────────────────────────────────────────────────

export const UNITS: { value: Unit; label: string }[] = [
  { value: "AMPENAN", label: "ULP Ampenan" },
  { value: "CAKRANEGARA", label: "ULP Cakranegara" },
  { value: "GERUNG", label: "ULP Gerung" },
  { value: "TANJUNG", label: "ULP Tanjung" },
];

// ── Roles ─────────────────────────────────────────────────────────────────────

export const ROLES: {
  value: Role;
  label: string;
  description: string;
  needsUnit: boolean;
}[] = [
  {
    value: "UP3",
    label: "UP3",
    description: "Akses penuh semua unit, bisa filter per ULP",
    needsUnit: false,
  },
  {
    value: "admin",
    label: "Admin",
    description: "Admin per unit, akses penuh data unit sendiri",
    needsUnit: true,
  },
  {
    value: "inspektor",
    label: "Inspektor",
    description: "Input inspeksi, lihat data unit sendiri",
    needsUnit: true,
  },
  {
    value: "HARJAR",
    label: "HARJAR",
    description: "Pemeliharaan jaringan, lihat task yang ditugaskan ke HARJAR",
    needsUnit: true,
  },
  {
    value: "HARGAR",
    label: "HARGAR",
    description: "Pemeliharaan gardu, lihat task yang ditugaskan ke HARGAR",
    needsUnit: true,
  },
  {
    value: "PERABASAN",
    label: "PERABASAN",
    description: "Pembersihan vegetasi, lihat inspeksi pohon yang ditugaskan",
    needsUnit: true,
  },
  {
    value: "YANGU",
    label: "YANGU",
    description: "Konstruksi, lihat task yang ditugaskan ke YANGU",
    needsUnit: true,
  },
  {
    value: "PDKB",
    label: "PDKB",
    description: "Tim PDKB, lihat task yang ditugaskan ke PDKB",
    needsUnit: true,
  },
];

// ── Execution Teams (subset dari Role yang eksekutor) ────────────────────────

export const EKSEKUTOR_ROLES: Role[] = [
  "HARJAR",
  "HARGAR",
  "PERABASAN",
  "YANGU",
  "PDKB",
];

// ── Roles data-driven (tabel `roles`) ────────────────────────────────────────
// Sumber kebenaran runtime = tabel `roles`. Flag menggantikan logika berbasis-nama:
//   sees_all_units (UP3), can_assign (UP3/admin), is_eksekutor (regu WO).

export interface RoleRow {
  code: string;
  label: string;
  platform: "web" | "mobile" | "all";
  needs_unit: boolean;
  is_eksekutor: boolean;
  sees_all_units: boolean;
  can_assign: boolean;
  can_verify_wo: boolean;   // verifikator WO (Koordinator/Staff Teknik)
  can_approve_wo: boolean;  // approver WO (Supervisor)
  is_system: boolean;
  menus: string[];   // id menu mobile yang boleh diakses role ini (lihat MOBILE_MENUS)
  urutan: number;
}

/** Menu mobile yang bisa di-assign ke role (id harus sama dengan menuConfig.ts di new-smart).
 *  Work Order TIDAK di sini — WO otomatis untuk role ber-flag is_eksekutor. */
export const MOBILE_MENUS: { id: string; label: string }[] = [
  { id: "inspeksi",        label: "Inspeksi" },
  { id: "petaPohon",       label: "Peta Pohon" },
  { id: "gangguan",        label: "Gangguan Penyulang" },
  { id: "bebanTrafo",      label: "Beban Trafo" },
  { id: "pengukuranGardu", label: "Pengukuran Gardu" },
  { id: "riwayatGardu",    label: "Riwayat Gardu" },
  { id: "scanMeter",       label: "Scan Meter" },
  { id: "penyeimbangan",   label: "Penyeimbangan Beban Trafo" },
  { id: "jtr",             label: "Inspeksi JTR" },
  // Harus SAMA PERSIS dengan `id` di menuConfig aplikasi HP. Daftar ini yang
  // dipakai Kelola Role; menu yang tidak ada di sini tidak akan pernah bisa
  // diberikan ke role mana pun, dan aplikasinya terpasang tapi menunya tak
  // pernah muncul — terbaca seperti OTA yang gagal.
  { id: "jtm",             label: "Inspeksi JTM" },
  { id: "hargardu",        label: "Pemeliharaan Gardu" },
  { id: "perabasan",       label: "Perabasan Pohon" },
  { id: "cekPerabasan",    label: "Cek Perabasan" },
  { id: "harjar",          label: "Pemeliharaan Jaringan" },
  { id: "optimasiTrafo",   label: "Optimasi Trafo" },
  { id: "inspeksiGardu",   label: "Inspeksi Gardu" },
];
// ⚠ Daftar ini HARUS sejalan dengan `menuConfig.ts` di repo mobile. Menambah
// menu di sana saja tidak cukup: menu yang tidak terdaftar di sini tidak bisa
// dicentang di Kelola Role, jadi tidak ada satu role pun yang bisa memilikinya —
// dan menunya tidak akan pernah muncul di HP siapa pun, tanpa pesan galat apa pun.

const ALL_MENU_IDS = MOBILE_MENUS.map((m) => m.id);
const FIELD_MENU_IDS = ALL_MENU_IDS.filter((id) => id !== "inspeksi");

/** Kode role sistem — tak bisa dihapus, flag terkunci (perilaku struktural di kode). */
export const SYSTEM_ROLE_CODES = [
  "UP3", "admin", "inspektor",
  "HARJAR", "HARGAR", "PERABASAN", "YANGU", "PDKB",
  "manager", "K3",
] as const;

/** Fallback bila tabel `roles` belum dibuat / kosong (mirror seed di scripts/roles-schema.sql). */
const NOWO = { can_verify_wo: false, can_approve_wo: false };

export const DEFAULT_ROLE_ROWS: RoleRow[] = [
  { code: "UP3",       label: "UP3",        platform: "web",    needs_unit: false, is_eksekutor: false, sees_all_units: true,  can_assign: true,  ...NOWO, is_system: true, menus: [],              urutan: 1 },
  { code: "admin",     label: "Admin ULP",  platform: "all",    needs_unit: true,  is_eksekutor: false, sees_all_units: false, can_assign: true,  ...NOWO, is_system: true, menus: ALL_MENU_IDS,    urutan: 2 },
  { code: "inspektor", label: "Inspektor",  platform: "mobile", needs_unit: true,  is_eksekutor: false, sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: ALL_MENU_IDS,    urutan: 3 },
  { code: "HARJAR",    label: "HARJAR",     platform: "mobile", needs_unit: true,  is_eksekutor: true,  sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: [],              urutan: 4 },
  { code: "HARGAR",    label: "HARGAR",     platform: "mobile", needs_unit: true,  is_eksekutor: true,  sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: [],              urutan: 5 },
  { code: "PERABASAN", label: "Perabasan",  platform: "mobile", needs_unit: true,  is_eksekutor: true,  sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: FIELD_MENU_IDS,  urutan: 6 },
  { code: "YANGU",     label: "YANGU",      platform: "mobile", needs_unit: true,  is_eksekutor: true,  sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: FIELD_MENU_IDS,  urutan: 7 },
  { code: "PDKB",      label: "PDKB",       platform: "mobile", needs_unit: true,  is_eksekutor: true,  sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: [],              urutan: 8 },
  { code: "manager",   label: "Manager",    platform: "web",    needs_unit: true,  is_eksekutor: false, sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: [],              urutan: 9 },
  { code: "K3",        label: "Tim K3",     platform: "all",    needs_unit: true,  is_eksekutor: false, sees_all_units: false, can_assign: false, ...NOWO, is_system: true, menus: [],              urutan: 10 },
];

// ── Akses & Permission Helpers ───────────────────────────────────────────────

/** UP3 bisa lihat semua unit */
export const canSeeAllUnits = (role: Role) => role === "UP3";

/** Role yang bisa update status inspeksi */
export const canUpdateStatus = (role: Role) =>
  role === "UP3" || role === "admin" || EKSEKUTOR_ROLES.includes(role);

/** Role yang bisa assign eksekutor */
export const canAssignEksekutor = (role: Role) =>
  role === "UP3" || role === "admin";

/** Role yang bisa akses halaman admin (semua kecuali field staff murni) */
export const canAccessAdmin = (role: Role): boolean => true; // semua role bisa login ke admin

/** Role yang bisa manage settings (WA group, dll) */
export const canManageSettings = (role: Role) => role === "UP3" || role === "admin";

/** Boleh menyetujui/mengembalikan pekerjaan — sama dengan `wajib_boleh_ulp` di database
 *  (UP3 semua ULP, admin ULP-nya sendiri; ULP-nya diperiksa server). */
export const bolehPutuskan = (role: string) => role === "UP3" || role === "admin";

/** Filter data berdasarkan role dan unit user
 *
 * Pakai ini di setiap hook yang fetch data inspeksi/pohon:
 * ```ts
 * const query = buildUnitFilter(supabase.from('inspeksi').select('*'), user);
 * ```
 */
export function buildUnitFilter<T extends { eq: (col: string, val: string) => T }>(
  query: T,
  user: CurrentUser
): T {
  // UP3: tidak ada filter unit
  if (canSeeAllUnits(user.role)) return query;

  // Semua role lain: filter berdasarkan unit
  if (user.unit) return query.eq("ulp", user.unit);

  return query;
}

// ── Status Inspeksi ───────────────────────────────────────────────────────────

export const STATUS_CONFIG: Record<
  InspeksiStatus,
  { label: string; color: string; bgColor: string; order: number }
> = {
  Temuan: {
    label: "Temuan",
    color: "text-red-700",
    bgColor: "bg-red-50",
    order: 1,
  },
  "Perlu Tindakan": {
    label: "Perlu Tindakan",
    color: "text-orange-700",
    bgColor: "bg-orange-50",
    order: 2,
  },
  Ditugaskan: {
    label: "Ditugaskan",
    color: "text-blue-700",
    bgColor: "bg-blue-50",
    order: 3,
  },
  "Dalam Proses": {
    label: "Dalam Proses",
    color: "text-yellow-700",
    bgColor: "bg-yellow-50",
    order: 4,
  },
  Selesai: {
    label: "Selesai",
    color: "text-green-700",
    bgColor: "bg-green-50",
    order: 5,
  },
};

// ── Kategori ─────────────────────────────────────────────────────────────────

export const CATEGORY_CONFIG: Record<
  InspeksiCategory,
  { label: string; color: string; bgColor: string }
> = {
  Emergency: { label: "Emergency", color: "text-red-700", bgColor: "bg-red-100" },
  Urgent: { label: "Urgent", color: "text-orange-700", bgColor: "bg-orange-100" },
  Scheduled: { label: "Scheduled", color: "text-blue-700", bgColor: "bg-blue-100" },
  Preventive: { label: "Preventive", color: "text-purple-700", bgColor: "bg-purple-100" },
  Normal: { label: "Normal", color: "text-gray-700", bgColor: "bg-gray-100" },
  LIGA: { label: "LIGA", color: "text-indigo-700", bgColor: "bg-indigo-100" },
};

// ── Tree Prediction ───────────────────────────────────────────────────────────

export const PREDIKSI_DAYS: Record<string, number> = {
  "1 hari": 1,
  "3 hari": 3,
  "1 minggu": 7,
  "2 minggu": 14,
  "1 bulan": 30,
  "2 bulan": 60,
  "3 bulan": 90,
};

export type UrgencyLevel = "SANGAT URGENT" | "URGENT" | "PERLU TINDAKAN" | "AMAN";

export const URGENCY_CONFIG: Record<
  UrgencyLevel,
  { label: string; color: string; bgColor: string; dotColor: string }
> = {
  "SANGAT URGENT": {
    label: "Sangat Urgent",
    color: "text-red-700",
    bgColor: "bg-red-100",
    dotColor: "bg-red-500",
  },
  URGENT: {
    label: "Urgent",
    color: "text-orange-700",
    bgColor: "bg-orange-100",
    dotColor: "bg-orange-500",
  },
  "PERLU TINDAKAN": {
    label: "Perlu Tindakan",
    color: "text-yellow-700",
    bgColor: "bg-yellow-100",
    dotColor: "bg-yellow-500",
  },
  AMAN: {
    label: "Aman",
    color: "text-green-700",
    bgColor: "bg-green-100",
    dotColor: "bg-green-500",
  },
};

/** Hitung sisa hari dari tgl_inspeksi + prediksi_inspektur */
export function calcRemainingDays(
  tglInspeksi: string,
  prediksiInspektur: string
): number {
  const days = PREDIKSI_DAYS[prediksiInspektur] ?? 30;
  const inspeksiDate = new Date(tglInspeksi);
  const deadlineDate = new Date(inspeksiDate.getTime() + days * 86400000);
  const remaining = Math.ceil(
    (deadlineDate.getTime() - Date.now()) / 86400000
  );
  return remaining;
}

export function getUrgencyLevel(remainingDays: number): UrgencyLevel {
  if (remainingDays <= 3) return "SANGAT URGENT";
  if (remainingDays <= 7) return "URGENT";
  if (remainingDays <= 30) return "PERLU TINDAKAN";
  return "AMAN";
}
