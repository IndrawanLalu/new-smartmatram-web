"use client";

import dynamic from "next/dynamic";
import { useState, useMemo } from "react";
import { useCurrentUser } from "@/app/admin/_context/UserContext";
import { canSeeAllUnits, UNITS, CATEGORY_CONFIG, type InspeksiCategory } from "@/lib/roles";
import { BTN_GHOST, CARD, FIELD } from "@/app/admin/_ui";
import InspeksiKPI from "./_components/InspeksiKPI";
import InspeksiJaringanTab from "./_components/InspeksiJaringanTab";
import InspeksiPohonTab from "./_components/InspeksiPohonTab";
import InspeksiDashboardTab from "./_components/InspeksiDashboardTab";
import TemuanPenyulangTab from "./_components/TemuanPenyulangTab";
import { useInspeksiJaringan } from "./_hooks/useInspeksiJaringan";
import { useInspeksiPohon } from "./_hooks/useInspeksiPohon";
import { Zap, TreePine, Map, Layers, LayoutDashboard, ListChecks } from "lucide-react";
import IsiKepala from "@/app/admin/_kit/IsiKepala";
import IsiTopbar from "@/app/admin/_kit/IsiTopbar";
import TabPil from "@/app/admin/_kit/TabPil";
import { PilihUlp } from "@/app/admin/_kit/Saringan";

// Map hanya di-render saat tab peta aktif, dengan dynamic import SSR: false
const InspeksiMap = dynamic(() => import("./_components/InspeksiMap"), {
  ssr: false,
  loading: () => (
    <div className="bg-white rounded-xl border border-line flex items-center justify-center h-[75vh] min-h-[520px]">
      <div className="flex flex-col items-center gap-3 text-ink-soft">
        <div className="w-8 h-8 border-4 border-line border-t-navy-600 rounded-full animate-spin" />
        <p className="text-sm">Memuat peta...</p>
      </div>
    </div>
  ),
});

// ── Tab Definition ────────────────────────────────────────────────────────────

const TABS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "penyulang", label: "Temuan per Penyulang", icon: ListChecks },
  { id: "jaringan", label: "Inspeksi Jaringan", icon: Zap },
  { id: "pohon", label: "Inspeksi Pohon", icon: TreePine },
  { id: "peta", label: "Peta", icon: Map },
] as const;

type TabId = (typeof TABS)[number]["id"];

const DAFTAR_ULP = ["SEMUA", ...UNITS.map((u) => u.value)];

const STATUS_LIST = ["Temuan", "Perlu Tindakan", "Ditugaskan", "Dalam Proses", "Selesai"] as const;

const STATUS_COLOR: Record<string, string> = {
  Temuan: "#ef4444",
  "Perlu Tindakan": "#f97316",
  Ditugaskan: "#3b82f6",
  "Dalam Proses": "#eab308",
  Selesai: "#22c55e",
};

// ── Page ─────────────────────────────────────────────────────────────────────

export default function MonitoringInspeksiPage() {
  const user = useCurrentUser();
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [showPohonOnMap, setShowPohonOnMap] = useState(true);
  const [showJaringanOnMap, setShowJaringanOnMap] = useState(true);
  const [filterUlp, setFilterUlp] = useState("");
  // Filter khusus tab Peta (independen dari tab lain)
  const [filterMapUlp, setFilterMapUlp] = useState("");
  const [filterMapPenyulang, setFilterMapPenyulang] = useState("");
  const [filterMapCategory, setFilterMapCategory] = useState("");
  const [showStatuses, setShowStatuses] = useState<Record<string, boolean>>({
    Temuan: true,
    "Perlu Tindakan": true,
    Ditugaskan: true,
    "Dalam Proses": true,
    Selesai: true,
  });

  // Hooks shared dengan Map tab — fetch sekali, dipakai di tab peta
  const jaringanHook = useInspeksiJaringan(user);
  const pohonHook = useInspeksiPohon(user);

  // Badge jaringan urgent — kategori Emergency/Urgent, belum selesai, ikut filterUlp
  const jaringanUrgentCount = useMemo(
    () => jaringanHook.rawData.filter(
      (d) => (d.category === "Emergency" || d.category === "Urgent") &&
             d.status !== "Selesai" &&
             (!filterUlp || d.ulp === filterUlp)
    ).length,
    [jaringanHook.rawData, filterUlp]
  );

  // Badge pohon urgent — ikut filterUlp global
  const pohonUrgentCount = useMemo(
    () => pohonHook.rawData.filter(
      (d) => d.tingkat_risiko === "Sangat Tinggi" &&
             d.status !== "Selesai" &&
             (!filterUlp || d.ulp === filterUlp)
    ).length,
    [pohonHook.rawData, filterUlp]
  );

  // Penyulang unik untuk filter peta (gabungan jaringan + pohon)
  const mapPenyulangOptions = useMemo(() => {
    const all = [
      ...jaringanHook.rawData.map((d) => d.penyulang),
      ...pohonHook.rawData.map((d) => d.penyulang),
    ];
    return [...new Set(all.filter(Boolean))].sort() as string[];
  }, [jaringanHook.rawData, pohonHook.rawData]);

  // Data berkoordinat untuk peta — filter ULP (tab lain) + filter map independen
  const jaringanMapData = useMemo(
    () => jaringanHook.rawData.filter((d) =>
      d.koordinat &&
      (!filterUlp || d.ulp === filterUlp) &&
      (!filterMapUlp || d.ulp === filterMapUlp) &&
      (!filterMapPenyulang || d.penyulang === filterMapPenyulang) &&
      (!filterMapCategory || d.category === filterMapCategory)
    ),
    [jaringanHook.rawData, filterUlp, filterMapUlp, filterMapPenyulang, filterMapCategory]
  );
  const pohonMapData = useMemo(
    () => pohonHook.rawData.filter((d) =>
      d.koordinat &&
      (!filterUlp || d.ulp === filterUlp) &&
      (!filterMapUlp || d.ulp === filterMapUlp) &&
      (!filterMapPenyulang || d.penyulang === filterMapPenyulang) &&
      (!filterMapCategory || d.category === filterMapCategory)
    ),
    [pohonHook.rawData, filterUlp, filterMapUlp, filterMapPenyulang, filterMapCategory]
  );

  const activeStatuses = useMemo(
    () => STATUS_LIST.filter((s) => showStatuses[s]),
    [showStatuses]
  );


  return (
    <div className="space-y-6 text-ink">
      <IsiKepala>
        <TabPil
          tab={TABS.map(({ id, label, icon }) => ({
            kunci: id, label, ikon: icon,
            angka: id === "jaringan" ? jaringanUrgentCount : id === "pohon" ? pohonUrgentCount : undefined,
            angkaMasalah: id === "jaringan" || id === "pohon",
          }))}
          aktif={activeTab}
          onPilih={setActiveTab}
        />
      </IsiKepala>

      {canSeeAllUnits(user.role) && (
        <IsiTopbar>
          <PilihUlp nilai={filterUlp || "SEMUA"} onUbah={(v) => setFilterUlp(v === "SEMUA" ? "" : v)} daftar={DAFTAR_ULP} />
        </IsiTopbar>
      )}

      {/* Tab Temuan per Penyulang: tanpa KPI & bingkai kartu — tabel memenuhi layar. */}
      {activeTab !== "penyulang" && <InspeksiKPI user={user} filterUlp={filterUlp} />}

      {activeTab === "penyulang" && <TemuanPenyulangTab user={user} filterUlp={filterUlp} />}

      {/* Tab Content */}
      {activeTab !== "penyulang" && (
      <div className={`${CARD} overflow-hidden`}>
        <div className="p-5">
          {activeTab === "jaringan" && (
            <InspeksiJaringanTab user={user} filterUlp={filterUlp} />
          )}

          {activeTab === "pohon" && (
            <InspeksiPohonTab user={user} filterUlp={filterUlp} />
          )}

          {activeTab === "dashboard" && (
            <InspeksiDashboardTab
              user={user}
              jaringanData={jaringanHook.rawData}
              pohonData={pohonHook.rawData}
            />
          )}

          {activeTab === "peta" && (
            <div className="space-y-3">
              {/* Filter baris atas: ULP + Penyulang + Kategori */}
              <div className="flex flex-wrap gap-2">
                {canSeeAllUnits(user.role) && (
                  <select
                    value={filterMapUlp}
                    onChange={(e) => { setFilterMapUlp(e.target.value); setFilterMapPenyulang(""); }}
                    className={FIELD}
                  >
                    <option value="">Semua ULP</option>
                    {UNITS.map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                )}
                <select
                  value={filterMapPenyulang}
                  onChange={(e) => setFilterMapPenyulang(e.target.value)}
                  className={FIELD}
                >
                  <option value="">Semua Penyulang</option>
                  {mapPenyulangOptions.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  value={filterMapCategory}
                  onChange={(e) => setFilterMapCategory(e.target.value)}
                  className={FIELD}
                >
                  <option value="">Semua Kategori</option>
                  {(Object.keys(CATEGORY_CONFIG) as InspeksiCategory[]).map((c) => (
                    <option key={c} value={c}>{CATEGORY_CONFIG[c].label}</option>
                  ))}
                </select>
                {(filterMapUlp || filterMapPenyulang || filterMapCategory) && (
                  <button
                    onClick={() => { setFilterMapUlp(""); setFilterMapPenyulang(""); setFilterMapCategory(""); }}
                    className={BTN_GHOST}
                  >
                    Reset filter
                  </button>
                )}
              </div>

              {/* Layer toggles */}
              <div className="flex items-center gap-4 flex-wrap">
                <span className="text-sm font-medium text-ink flex items-center gap-1.5 shrink-0">
                  <Layers size={14} />
                  Tampilkan:
                </span>
                <label className="flex items-center gap-2 cursor-pointer text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={showJaringanOnMap}
                    onChange={(e) => setShowJaringanOnMap(e.target.checked)}
                    className="accent-navy-600"
                  />
                  ⚡ Jaringan ({jaringanMapData.length})
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={showPohonOnMap}
                    onChange={(e) => setShowPohonOnMap(e.target.checked)}
                    className="accent-navy-600"
                  />
                  🌳 Pohon ({pohonMapData.length})
                </label>
              </div>

              {/* Status filter */}
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm font-medium text-ink shrink-0">Status:</span>
                {STATUS_LIST.map((status) => (
                  <label key={status} className="flex items-center gap-1.5 cursor-pointer text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={showStatuses[status]}
                      onChange={(e) =>
                        setShowStatuses((prev) => ({ ...prev, [status]: e.target.checked }))
                      }
                      className="accent-navy-600"
                    />
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: STATUS_COLOR[status] }}
                    />
                    {status}
                  </label>
                ))}
              </div>

              <InspeksiMap
                jaringanData={jaringanMapData}
                pohonData={pohonMapData}
                showJaringan={showJaringanOnMap}
                showPohon={showPohonOnMap}
                activeStatuses={activeStatuses}
              />
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
