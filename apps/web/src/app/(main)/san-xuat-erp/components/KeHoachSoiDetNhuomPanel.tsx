"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { RefreshCw, Search, ArrowRight, AlertTriangle, CheckCircle2, Calendar, Check, Trash2, ClipboardList, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase as sb } from "@/lib/supabase/client";
import {
  fetchKeHoach30Ngay,
  gomTheoMau,
  tinhVaiTP,
  KE_HOACH_30_NGAY_CHANGED_EVENT,
  type GomTheoMau,
  type KeHoach30NgayItem,
} from "@/lib/data/ke-hoach-30-ngay-store";

interface KhoRow {
  sku: string;
  ten_vt: string;
  ton_kho: number;
  loai: string;
}

interface LenhRow {
  id: string;
  mau_nhuom: string;
  so_kg_det_thuc_te: number | null;
  so_cay_moc: number | null;
  trang_thai: string;
}

interface SavedKeHoachSDN {
  id: string;
  ngayBatDau: string;
  ngayKetThuc: string;
  ngayTao: string;
  ghiChu?: string;
  kgMoiCay: number;
  haoHutDetPt: number;
  tongKgNhuom: number;
  tongCayMoc: number;
  tongKgSoiDuKien: number;
  trangThai: "Da_xac_nhan";
  items: Array<{
    mau: string;
    kgNhuomThem: number;
    cayUocTinh: number;
    thieuKg: number;
  }>;
}

const STORAGE_KEY_KH_SDN = "mimin_ke_hoach_sdn_v1";

function loadSavedPlans(): SavedKeHoachSDN[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_KH_SDN);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePlans(plans: SavedKeHoachSDN[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY_KH_SDN, JSON.stringify(plans));
  } catch {
    // ignore quota error
  }
}

function guessColorHex(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("trắng") || n.includes("trang")) return "#f8fafc";
  if (n.includes("đen") || n.includes("den")) return "#1e293b";
  if (n.includes("kem") || n.includes("beige") || n.includes("be")) return "#f3e5ab";
  if (n.includes("xám") || n.includes("xam")) return "#94a3b8";
  if (n.includes("cà phê") || n.includes("ca phe") || n.includes("nâu") || n.includes("nau")) return "#7c4a2d";
  if (n.includes("gừng") || n.includes("gung") || n.includes("vàng") || n.includes("vang")) return "#d97706";
  if (n.includes("đỏ") || n.includes("do") || n.includes("đô")) return "#b91c1c";
  if (n.includes("xanh đen") || n.includes("navy")) return "#1e3a5f";
  if (n.includes("rêu") || n.includes("reu") || n.includes("xanh lá")) return "#166534";
  if (n.includes("cổ vịt") || n.includes("co vit") || n.includes("teal")) return "#0f766e";
  if (n.includes("xanh")) return "#2563eb";
  if (n.includes("bò") || n.includes("bo")) return "#92400e";
  return "#94a3b8";
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function KeHoachSoiDetNhuomPanel({
  onGoToFlow,
}: {
  onGoToFlow?: () => void;
}) {
  const [mauNeeds, setMauNeeds] = useState<GomTheoMau[]>([]);
  const [khsxItems, setKhsxItems] = useState<KeHoach30NgayItem[]>([]);
  const [viewingMau, setViewingMau] = useState<string | null>(null);
  const [khoVai, setKhoVai] = useState<KhoRow[]>([]);
  const [khoSoi, setKhoSoi] = useState<KhoRow[]>([]);
  const [lenhs, setLenhs] = useState<LenhRow[]>([]);
  const [loading, setLoading] = useState(true);
  // Mặc định chỉ hiện màu đang thiếu ("Đủ không cần cập nhật")
  const [filterMode, setFilterMode] = useState<"short" | "all" | "enough">("short");
  const [query, setQuery] = useState("");

  // Ngày bắt đầu & ngày kết thúc ưu tiên ở đầu màn hình
  const [ngayBatDau, setNgayBatDau] = useState<string>(todayIso());
  const [ngayKetThuc, setNgayKetThuc] = useState<string>(addDaysIso(14));
  const [ghiChu, setGhiChu] = useState<string>("");
  const [kgMoiCay, setKgMoiCay] = useState<number>(20);
  const haoHutDetPt = 0;

  // Chọn từng màu + số kg nhuộm thêm + số cây ước tính cho từng màu
  const [selectedMaus, setSelectedMaus] = useState<string[]>([]);
  const [extraKgByMau, setExtraKgByMau] = useState<Record<string, string>>({});
  const [cayByMau, setCayByMau] = useState<Record<string, string>>({});
  const [savedPlans, setSavedPlans] = useState<SavedKeHoachSDN[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [modalSearch, setModalSearch] = useState("");
  const [modalFilter, setModalFilter] = useState<"thieu" | "all">("thieu");
  const [customRows, setCustomRows] = useState<Array<{ id: string; mau: string; kg: string; cay: string }>>([]);

  useEffect(() => {
    setSavedPlans(loadSavedPlans());
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [khsxItems, vaiRes, soiRes, lenhRes] = await Promise.all([
        fetchKeHoach30Ngay(),
        sb ? sb.from("kho").select("sku,ten_vt,ton_kho,loai").eq("loai", "Vai") : Promise.resolve({ data: [] }),
        sb ? sb.from("kho").select("sku,ten_vt,ton_kho,loai").ilike("loai", "%soi%") : Promise.resolve({ data: [] }),
        sb
          ? sb.from("lenh_det_nhuom").select("id,mau_nhuom,so_kg_det_thuc_te,so_cay_moc,trang_thai").in("trang_thai", ["Dang_det", "Da_det", "Dang_nhuom"])
          : Promise.resolve({ data: [] }),
      ]);
      setKhsxItems(khsxItems);
      setMauNeeds(gomTheoMau(khsxItems));
      setKhoVai((vaiRes.data as KhoRow[]) || []);
      setKhoSoi((soiRes.data as KhoRow[]) || []);
      setLenhs((lenhRes.data as LenhRow[]) || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const onChanged = () => void loadAll();
    window.addEventListener(KE_HOACH_30_NGAY_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(KE_HOACH_30_NGAY_CHANGED_EVENT, onChanged);
  }, [loadAll]);

  const safeKgPerCay = Math.max(1, Number(kgMoiCay) || 20);
  const safeHaoHut = Math.max(0, Math.min(50, Number(haoHutDetPt) || 0));

  const enriched = useMemo(() => {
    return mauNeeds
      .map((r) => {
        const norm = r.mau.trim().toLowerCase();
        const tonVai = khoVai
          .filter((k) => {
            const t = String(k.ten_vt || "").toLowerCase();
            const s = String(k.sku || "").toLowerCase();
            return t === norm || s === norm || t.includes(norm) || norm.includes(t);
          })
          .reduce((sum, k) => sum + (Number(k.ton_kho) || 0), 0);

        const dangChayKg = lenhs
          .filter((l) => String(l.mau_nhuom || "").toLowerCase().includes(norm))
          .reduce((sum, l) => {
            const colorCount = Math.max(1, String(l.mau_nhuom || "").split(",").filter(Boolean).length);
            return sum + (Number(l.so_kg_det_thuc_te) || 0) / colorCount;
          }, 0);

        const vaiMocCan = Math.round(r.vaiMocNhuom * 10) / 10;
        const cayCan = Math.ceil(vaiMocCan / safeKgPerCay);
        const thieuKg = Math.max(0, Math.round((vaiMocCan - tonVai - dangChayKg) * 10) / 10);
        const cayThieu = thieuKg > 0 ? Math.ceil(thieuKg / safeKgPerCay) : 0;
        return {
          ...r,
          tonVai: Math.round(tonVai * 10) / 10,
          dangChayKg: Math.round(dangChayKg * 10) / 10,
          vaiMocCan,
          cayCan,
          thieuKg,
          cayThieu,
        };
      })
      .sort((a, b) => b.thieuKg - a.thieuKg);
  }, [mauNeeds, khoVai, lenhs, safeKgPerCay]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched.filter((r) => {
      if (filterMode === "short" && r.thieuKg <= 0) return false;
      if (filterMode === "enough" && r.thieuKg > 0) return false;
      if (q && !r.mau.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [enriched, filterMode, query]);

  const getKgNhuomThem = (r: (typeof enriched)[number]): number => {
    const raw = extraKgByMau[r.mau];
    if (raw !== undefined && raw !== "") {
      return Math.max(0, parseFloat(raw) || 0);
    }
    return r.thieuKg;
  };

  const getCayUocTinh = (r: (typeof enriched)[number]): number => {
    const raw = cayByMau[r.mau];
    if (raw !== undefined && raw !== "") {
      return Math.max(0, Math.round(parseFloat(raw) || 0));
    }
    const kg = getKgNhuomThem(r);
    return kg > 0 ? Math.ceil(kg / safeKgPerCay) : 0;
  };

  const selectedRows = useMemo(
    () => enriched.filter((r) => selectedMaus.includes(r.mau)),
    [enriched, selectedMaus]
  );

  // Tổng hợp dự kiến từ các màu đã chọn
  const tongSelectedKg = Math.round(
    selectedRows.reduce((s, r) => s + getKgNhuomThem(r), 0) * 10
  ) / 10;
  const tongSelectedCay = selectedRows.reduce((s, r) => s + getCayUocTinh(r), 0);
  const tongKgSoiDuKien = Math.round(tongSelectedKg * (1 + safeHaoHut / 100) * 10) / 10;
  const tongTonSoi = Math.round(khoSoi.reduce((s, k) => s + (Number(k.ton_kho) || 0), 0) * 10) / 10;
  const kgSoiCanNhapThem = Math.max(0, Math.round((tongKgSoiDuKien - tongTonSoi) * 10) / 10);

  const allVisibleSelected =
    visible.length > 0 && visible.every((r) => selectedMaus.includes(r.mau));

  const toggleSelectAllVisible = (checked: boolean) => {
    if (checked) {
      setSelectedMaus((prev) => Array.from(new Set([...prev, ...visible.map((r) => r.mau)])));
    } else {
      const ids = new Set(visible.map((r) => r.mau));
      setSelectedMaus((prev) => prev.filter((m) => !ids.has(m)));
    }
  };

  const handleTaoKeHoachTuKHSX = () => {
    if (selectedRows.length === 0) {
      toast.error("Vui lòng tích chọn ít nhất 1 màu ở bảng KHSX bên dưới");
      return;
    }
    if (!ngayBatDau || !ngayKetThuc) {
      toast.error("Vui lòng chọn ngày bắt đầu và ngày kết thúc");
      return;
    }
    if (ngayKetThuc < ngayBatDau) {
      toast.error("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu");
      return;
    }
    const items = selectedRows
      .map((r) => {
        const kg = Math.round(getKgNhuomThem(r) * 10) / 10;
        const cay = getCayUocTinh(r);
        return {
          mau: r.mau,
          kgNhuomThem: kg,
          cayUocTinh: cay > 0 ? cay : (kg > 0 ? Math.ceil(kg / safeKgPerCay) : 0),
          thieuKg: r.thieuKg,
        };
      })
      .filter((it) => it.kgNhuomThem > 0 || it.cayUocTinh > 0);
    if (items.length === 0) {
      toast.error("Tổng số kg / số cây nhuộm thêm phải lớn hơn 0");
      return;
    }
    const totalKg = Math.round(items.reduce((s, i) => s + i.kgNhuomThem, 0) * 10) / 10;
    const totalCay = items.reduce((s, i) => s + i.cayUocTinh, 0);
    const plan: SavedKeHoachSDN = {
      id: `KH-KHSX-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      ngayBatDau,
      ngayKetThuc,
      ngayTao: new Date().toISOString(),
      ghiChu: ghiChu.trim() || "Tạo từ Kế hoạch sản xuất (KHSX)",
      kgMoiCay: safeKgPerCay,
      haoHutDetPt: 0,
      tongKgNhuom: totalKg,
      tongCayMoc: totalCay,
      tongKgSoiDuKien: totalKg,
      trangThai: "Da_xac_nhan",
      items,
    };
    const next = [plan, ...savedPlans];
    setSavedPlans(next);
    savePlans(next);
    setSelectedMaus([]);
    setGhiChu("");
    toast.success(`Đã tạo kế hoạch từ KHSX ${plan.id}: ${items.length} màu · ${totalCay} cây · ${totalKg.toLocaleString("vi-VN")} kg`);
    setTimeout(() => {
      document.getElementById("danh-sach-kh-sdn")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };

  const handleTaoKeHoach = () => {
    if (selectedRows.length === 0 && customRows.length === 0) {
      toast.error("Vui lòng chọn hoặc thêm ít nhất 1 màu vải nhuộm");
      return;
    }
    if (!ngayBatDau || !ngayKetThuc) {
      toast.error("Vui lòng chọn ngày bắt đầu và ngày kết thúc");
      return;
    }
    if (ngayKetThuc < ngayBatDau) {
      toast.error("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu");
      return;
    }
    const items = [
      ...selectedRows.map((r) => {
        const kg = Math.round(getKgNhuomThem(r) * 10) / 10;
        const cay = getCayUocTinh(r);
        return {
          mau: r.mau,
          kgNhuomThem: kg,
          cayUocTinh: cay > 0 ? cay : (kg > 0 ? Math.ceil(kg / safeKgPerCay) : 0),
          thieuKg: r.thieuKg,
        };
      }),
      ...customRows
        .map((c) => {
          const kg = Math.round((parseFloat(c.kg) || 0) * 10) / 10;
          const cay = Math.round(parseFloat(c.cay) || 0);
          return {
            mau: c.mau.trim(),
            kgNhuomThem: kg,
            cayUocTinh: cay > 0 ? cay : (kg > 0 ? Math.ceil(kg / safeKgPerCay) : 0),
            thieuKg: 0,
          };
        })
        .filter((c) => c.mau && (c.kgNhuomThem > 0 || c.cayUocTinh > 0)),
    ].filter((it) => it.kgNhuomThem > 0 || it.cayUocTinh > 0);

    if (items.length === 0) {
      toast.error("Vui lòng chọn hoặc nhập ít nhất 1 màu có số kg / số cây > 0");
      return;
    }

    const totalKg = Math.round(items.reduce((s, i) => s + i.kgNhuomThem, 0) * 10) / 10;
    const totalCay = items.reduce((s, i) => s + i.cayUocTinh, 0);
    const totalSoi = Math.round(totalKg * (1 + safeHaoHut / 100) * 10) / 10;

    const plan: SavedKeHoachSDN = {
      id: `KH-SDN-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      ngayBatDau,
      ngayKetThuc,
      ngayTao: new Date().toISOString(),
      ghiChu: ghiChu.trim(),
      kgMoiCay: safeKgPerCay,
      haoHutDetPt: safeHaoHut,
      tongKgNhuom: totalKg,
      tongCayMoc: totalCay,
      tongKgSoiDuKien: totalSoi,
      trangThai: "Da_xac_nhan",
      items,
    };

    const next = [plan, ...savedPlans];
    setSavedPlans(next);
    savePlans(next);
    setSelectedMaus([]);
    setCustomRows([]);
    setGhiChu("");
    setShowCreateModal(false);
    toast.success(
      `Đã lưu xác nhận kế hoạch ${plan.id}: ${items.length} màu · ${totalCay} cây · ${totalKg.toLocaleString("vi-VN")} kg mộc · Dự kiến cần ${totalSoi.toLocaleString("vi-VN")} kg sợi`
    );
    setTimeout(() => {
      document.getElementById("danh-sach-kh-sdn")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };

  const xoaPlan = (id: string) => {
    if (!window.confirm(`Xóa kế hoạch ${id}?`)) return;
    const next = savedPlans.filter((p) => p.id !== id);
    setSavedPlans(next);
    savePlans(next);
    toast.success(`Đã xóa kế hoạch ${id}`);
  };

  const soMauThieu = enriched.filter((r) => r.thieuKg > 0).length;

  return (
    <div className="space-y-4">
      {/* ƯU TIÊN NGÀY BẮT ĐẦU & KẾT THÚC + QUY ĐỔI LÊN TRÊN CÙNG */}
      <div className="rounded-2xl border-2 border-teal-300 bg-gradient-to-r from-teal-50 via-white to-cyan-50 p-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-bold text-teal-800">
              <span className="flex items-center gap-1 mb-1">
                <Calendar className="w-3.5 h-3.5" /> Ngày bắt đầu *
              </span>
              <input
                type="date"
                value={ngayBatDau}
                onChange={(e) => setNgayBatDau(e.target.value)}
                className="rounded-xl border border-teal-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
              />
            </label>
            <label className="text-xs font-bold text-teal-800">
              <span className="flex items-center gap-1 mb-1">
                <Calendar className="w-3.5 h-3.5" /> Ngày kết thúc *
              </span>
              <input
                type="date"
                value={ngayKetThuc}
                onChange={(e) => setNgayKetThuc(e.target.value)}
                className="rounded-xl border border-teal-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
              />
            </label>
            <label className="text-xs font-bold text-slate-700">
              <span className="block mb-1">Kg / cây</span>
              <input
                type="number"
                min={1}
                step={0.5}
                value={kgMoiCay}
                onChange={(e) => setKgMoiCay(Number(e.target.value) || 20)}
                className="w-20 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-bold text-center"
              />
            </label>
            <label className="text-xs font-bold text-slate-700">
              <span className="block mb-1">Ghi chú kế hoạch</span>
              <input
                value={ghiChu}
                onChange={(e) => setGhiChu(e.target.value)}
                placeholder="VD: Đợt 1 tháng 12..."
                className="w-52 sm:w-64 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={selectedRows.length === 0}
            onClick={handleTaoKeHoachTuKHSX}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white shadow-md hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Tạo kế hoạch từ KHSX ({selectedRows.length} màu)</span>
          </button>
        </div>
      </div>

      {/* KPI tổng hợp quy đổi trực tiếp từ các màu đang chọn */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-rose-200 bg-white p-3.5 shadow-sm">
          <div className="text-xs font-bold text-slate-500">Tổng cây cần nhuộm (đã chọn)</div>
          <div className="mt-1 text-2xl font-black text-rose-700 tabular-nums">
            {tongSelectedCay.toLocaleString("vi-VN")} cây
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            {selectedRows.length} màu · {tongSelectedKg.toLocaleString("vi-VN")} kg nhuộm thêm
          </div>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-white p-3.5 shadow-sm">
          <div className="text-xs font-bold text-slate-500">Tổng cây mộc ước tính cần dệt</div>
          <div className="mt-1 text-2xl font-black text-violet-800 tabular-nums">
            {tongSelectedCay.toLocaleString("vi-VN")} cây
          </div>
          <div className="text-[11px] font-semibold text-violet-600">
            Quy đổi {safeKgPerCay} kg / cây
          </div>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-white p-3.5 shadow-sm">
          <div className="text-xs font-bold text-slate-500">Tổng kg sợi dự kiến cần nhập</div>
          <div className="mt-1 text-2xl font-black text-blue-800 tabular-nums">
            {tongKgSoiDuKien.toLocaleString("vi-VN")} kg
          </div>
          <div className="text-[11px] text-slate-500">
            Đã cộng {safeHaoHut}% hao hụt dệt
          </div>
        </div>
        <div className={`rounded-2xl border p-3.5 shadow-sm ${kgSoiCanNhapThem > 0 ? "border-amber-300 bg-amber-50/70" : "border-emerald-200 bg-emerald-50/70"}`}>
          <div className="text-xs font-bold text-slate-600">Đối soát tồn kho sợi</div>
          <div className={`mt-1 text-2xl font-black tabular-nums ${kgSoiCanNhapThem > 0 ? "text-amber-800" : "text-emerald-700"}`}>
            {kgSoiCanNhapThem > 0 ? `Thiếu ${kgSoiCanNhapThem.toLocaleString("vi-VN")} kg` : "Đủ sợi ✅"}
          </div>
          <div className="text-[11px] font-semibold text-slate-600">
            Tồn kho sợi hiện tại: {tongTonSoi.toLocaleString("vi-VN")} kg
          </div>
        </div>
      </div>

      {/* Danh sách bảng kế hoạch sản xuất vải từ Kế hoạch sản xuất */}
      <div id="danh-sach-kh-sdn" className="rounded-2xl border-2 border-emerald-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-emerald-800">
              ✅ Danh sách bảng kế hoạch sản xuất vải từ KHSX ({savedPlans.length} kế hoạch)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tổng hợp các bảng kế hoạch sản xuất vải đã lập từ Kế hoạch sản xuất (sợi, dệt mộc, nhuộm theo màu).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setModalFilter("all");
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-xs cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>+ Tạo bảng kế hoạch nhuộm vải</span>
            </button>
          </div>
        </div>
        {savedPlans.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">
            Chưa có bảng kế hoạch nào được tạo. Bấm <b>+ Tạo bảng kế hoạch nhuộm vải</b> để tự lập kế hoạch nhuộm, hoặc tích chọn màu từ bảng KHSX bên dưới rồi bấm <b>Tạo kế hoạch từ KHSX</b>.
          </p>
        ) : (
          <div className="space-y-3">
            {savedPlans.map((p) => (
              <div key={p.id} className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-teal-800 bg-white border border-teal-200 px-2 py-0.5 rounded">
                      {p.id}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">
                      ✅ Đã xác nhận
                    </span>
                    <span className="font-bold text-slate-700">
                      📅 {p.ngayBatDau} → {p.ngayKetThuc}
                    </span>
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 font-bold text-violet-700">
                      {p.items.length} màu · {p.tongCayMoc ?? p.items.reduce((s, i) => s + i.cayUocTinh, 0)} cây · {(p.tongKgNhuom ?? p.items.reduce((s, i) => s + i.kgNhuomThem, 0)).toLocaleString("vi-VN")} kg mộc
                    </span>
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 font-bold text-blue-800">
                      Dự kiến sợi: {(p.tongKgSoiDuKien ?? Math.round(p.items.reduce((s, i) => s + i.kgNhuomThem, 0) * 1.05)).toLocaleString("vi-VN")} kg
                    </span>
                    {p.ghiChu && <span className="text-slate-500 italic">— {p.ghiChu}</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onGoToFlow && (
                      <button
                        type="button"
                        onClick={onGoToFlow}
                        className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
                      >
                        Thực hiện ở Quy trình →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => xoaPlan(p.id)}
                      className="rounded-lg border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                      title="Xóa kế hoạch"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto rounded-lg border border-emerald-200/80 bg-white">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-50 text-slate-600 font-bold">
                      <tr>
                        <th className="px-2.5 py-1.5 text-left">Màu vải</th>
                        <th className="px-2.5 py-1.5 text-right">Cần thêm (kg)</th>
                        <th className="px-2.5 py-1.5 text-right">Số cây DK</th>
                        <th className="px-2.5 py-1.5 text-right">Sợi dự kiến (+5% HH)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {p.items.map((it) => (
                        <tr key={`${p.id}-${it.mau}`}>
                          <td className="px-2.5 py-1.5 font-bold text-slate-800">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300"
                                style={{ backgroundColor: guessColorHex(it.mau) }}
                              />
                              {it.mau}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-bold text-teal-700">
                            {it.kgNhuomThem.toLocaleString("vi-VN")} kg
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-bold text-violet-700">
                            {it.cayUocTinh} cây
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-bold text-blue-700">
                            {(Math.round(it.kgNhuomThem * 1.05 * 10) / 10).toLocaleString("vi-VN")} kg
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bảng chọn màu + nhập số kg nhuộm thêm + cột SỐ CÂY riêng */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterMode("short")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${filterMode === "short" ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-700 hover:bg-rose-100"}`}
            >
              Đang thiếu ({soMauThieu})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${filterMode === "all" ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
            >
              Tất cả ({enriched.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("enough")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${filterMode === "enough" ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"}`}
            >
              Đã đủ ({enriched.length - soMauThieu})
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm màu vải..."
                className="rounded-xl border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-teal-400 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Cập nhật KHSX</span>
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-400">Đang cập nhật danh sách từ Kế hoạch sản xuất...</p>
        ) : visible.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            {filterMode === "short" ? "✅ Tất cả màu đã đủ vải trong kho — không cần cập nhật thêm." : "Không có màu vải phù hợp bộ lọc."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[1080px] text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                  <th className="px-3 py-2.5 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-teal-700 cursor-pointer"
                      title="Chọn tất cả màu đang hiển thị"
                    />
                  </th>
                  <th className="px-3 py-2.5">Màu vải (KHSX)</th>
                  <th className="px-3 py-2.5 text-right">Vải mộc cần</th>
                  <th className="px-3 py-2.5 text-right">Tồn kho vải</th>
                  <th className="px-3 py-2.5 text-right">Đang dệt/nhuộm</th>
                  <th className="px-3 py-2.5 text-right">Thiếu (gợi ý)</th>
                  <th className="px-3 py-2.5 text-right w-36">Số kg nhuộm thêm *</th>
                  <th className="px-3 py-2.5 text-right w-28">Số cây (màu) *</th>
                  <th className="px-3 py-2.5 text-center">Trạng thái</th>
                  <th className="px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const checked = selectedMaus.includes(r.mau);
                  const kgVal = getKgNhuomThem(r);
                  const cayVal = getCayUocTinh(r);
                  return (
                    <tr
                      key={r.mau}
                      className={`border-b border-slate-100 last:border-0 transition-colors ${checked ? "bg-teal-50/70" : "hover:bg-slate-50/70"}`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedMaus((prev) =>
                              e.target.checked ? [...prev, r.mau] : prev.filter((m) => m !== r.mau)
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 accent-teal-700 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2 font-bold text-slate-800">
                          <span
                            className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: guessColorHex(r.mau) }}
                          />
                          <span>{r.mau}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-violet-700 whitespace-nowrap">
                        {r.vaiMocCan.toLocaleString("vi-VN")} kg
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-blue-700 whitespace-nowrap">
                        {r.tonVai.toLocaleString("vi-VN")} kg
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-amber-700 whitespace-nowrap">
                        {r.dangChayKg > 0 ? `${r.dangChayKg.toLocaleString("vi-VN")} kg` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-600 whitespace-nowrap">
                        {r.thieuKg > 0 ? `${r.thieuKg.toLocaleString("vi-VN")} kg` : "0 kg"}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={extraKgByMau[r.mau] ?? (r.thieuKg > 0 ? String(r.thieuKg) : "")}
                            placeholder="0"
                            onChange={(e) => {
                              const val = e.target.value;
                              const num = Math.max(0, parseFloat(val) || 0);
                              setExtraKgByMau((prev) => ({ ...prev, [r.mau]: val }));
                              setCayByMau((prev) => ({
                                ...prev,
                                [r.mau]: num > 0 ? String(Math.ceil(num / safeKgPerCay)) : "",
                              }));
                              if (num > 0 && !selectedMaus.includes(r.mau)) {
                                setSelectedMaus((prev) => [...prev, r.mau]);
                              }
                            }}
                            className="w-24 rounded-lg border border-teal-300 bg-white px-2 py-1 text-right font-mono text-xs font-bold text-slate-900 focus:border-teal-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="text-[10px] font-semibold text-slate-500">kg</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={cayByMau[r.mau] ?? (cayVal > 0 ? String(cayVal) : "")}
                            placeholder="0"
                            onChange={(e) => {
                              const val = e.target.value;
                              const cay = Math.max(0, Math.round(parseFloat(val) || 0));
                              setCayByMau((prev) => ({ ...prev, [r.mau]: val }));
                              setExtraKgByMau((prev) => ({
                                ...prev,
                                [r.mau]: cay > 0 ? String(Math.round(cay * safeKgPerCay * 10) / 10) : "",
                              }));
                              if (cay > 0 && !selectedMaus.includes(r.mau)) {
                                setSelectedMaus((prev) => [...prev, r.mau]);
                              }
                            }}
                            className="w-16 rounded-lg border border-violet-300 bg-violet-50/50 px-2 py-1 text-right font-mono text-xs font-extrabold text-violet-900 focus:border-violet-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="text-[10px] font-semibold text-violet-700">cây</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        {r.thieuKg > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                            <AlertTriangle className="w-3 h-3" /> Cần đặt
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" /> Đủ kho
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingMau(r.mau)}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-800 hover:bg-violet-100"
                          >
                            <span>Xem lệnh KHSX</span>
                          </button>
                          {onGoToFlow && (
                            <button
                              type="button"
                              onClick={onGoToFlow}
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50"
                            >
                              <span>Quy trình</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {selectedRows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-teal-200 bg-teal-50/80 font-bold text-teal-900">
                    <td colSpan={6} className="px-3 py-2.5 text-right text-xs">
                      Tổng đang chọn ({selectedRows.length} màu) · Dự kiến cần nhập sợi:{" "}
                      <span className="text-blue-800 font-black">{tongKgSoiDuKien.toLocaleString("vi-VN")} kg</span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-black text-teal-900 whitespace-nowrap">
                      {tongSelectedKg.toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-black text-violet-900 whitespace-nowrap">
                      {tongSelectedCay.toLocaleString("vi-VN")} cây
                    </td>
                    <td colSpan={2} className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleTaoKeHoach}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 shadow-sm"
                        >
                          <ClipboardList className="w-3.5 h-3.5" />
                          <span>Tạo bảng kế hoạch SX vải</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleTaoKeHoach}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800 shadow-sm"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Lưu xác nhận kế hoạch</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>

      {/* Modal Tạo Bảng Kế Hoạch Sản Xuất Vải */}
      {showCreateModal && typeof document !== "undefined" && (() => {
        const modalList = enriched.filter((r) => {
          if (modalFilter === "thieu" && r.thieuKg <= 0) return false;
          if (modalSearch.trim() && !r.mau.toLowerCase().includes(modalSearch.trim().toLowerCase())) return false;
          return true;
        });
        const customKg = customRows.reduce((s, c) => s + (parseFloat(c.kg) || 0), 0);
        const customCay = customRows.reduce((s, c) => s + Math.round(parseFloat(c.cay) || 0), 0);
        const modalTotalKg = Math.round((tongSelectedKg + customKg) * 10) / 10;
        const modalTotalCay = tongSelectedCay + customCay;
        const modalTotalSoi = Math.round(modalTotalKg * (1 + safeHaoHut / 100) * 10) / 10;
        const modalCountMau = selectedRows.length + customRows.filter((c) => c.mau.trim()).length;

        return createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/60 p-4 sm:p-6 backdrop-blur-xs">
            <div className="flex max-h-[90vh] w-[94vw] max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-teal-700 to-cyan-700 px-5 py-4 text-white">
                <div>
                  <h3 className="text-base sm:text-lg font-black flex items-center gap-2">
                    <ClipboardList className="w-5 h-5" />
                    <span>Tạo Bảng Kế Hoạch Nhuộm Vải</span>
                  </h3>
                  <p className="text-[11px] text-teal-100 mt-0.5">
                    Chọn màu vải hoặc bấm + Thêm màu tự do, nhập số kg / số cây rồi bấm Lưu bảng kế hoạch.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-2xl border border-teal-200 bg-teal-50/40 p-3.5">
                  <label className="block">
                    <span className="font-bold text-teal-900 block mb-1">Ngày bắt đầu *</span>
                    <input type="date" value={ngayBatDau} onChange={(e) => setNgayBatDau(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-bold" />
                  </label>
                  <label className="block">
                    <span className="font-bold text-teal-900 block mb-1">Ngày kết thúc *</span>
                    <input type="date" value={ngayKetThuc} onChange={(e) => setNgayKetThuc(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-bold" />
                  </label>
                  <label className="block">
                    <span className="font-bold text-slate-700 block mb-1">Kg / cây</span>
                    <input type="number" min={1} step={0.5} value={kgMoiCay} onChange={(e) => setKgMoiCay(Number(e.target.value) || 20)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-bold text-center" />
                  </label>
                  <label className="block">
                    <span className="font-bold text-slate-700 block mb-1">Ghi chú</span>
                    <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="Đợt 1 tháng 12..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2" />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setModalFilter("thieu")}
                      className={`rounded-full px-3 py-1 font-bold cursor-pointer ${modalFilter === "thieu" ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600"}`}
                    >
                      Đang thiếu ({soMauThieu})
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalFilter("all")}
                      className={`rounded-full px-3 py-1 font-bold cursor-pointer ${modalFilter === "all" ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600"}`}
                    >
                      Tất cả ({enriched.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const thieu = enriched.filter((r) => r.thieuKg > 0).map((r) => r.mau);
                        setSelectedMaus(thieu);
                      }}
                      className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                    >
                      ✓ Chọn tất cả màu thiếu
                    </button>
                    {selectedMaus.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedMaus([])}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Bỏ chọn ({selectedMaus.length})
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={modalSearch}
                      onChange={(e) => setModalSearch(e.target.value)}
                      placeholder="Tìm màu..."
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setCustomRows((p) => [...p, { id: `c-${Date.now()}`, mau: "", kg: "", cay: "" }])}
                      className="inline-flex items-center gap-1 rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 font-bold text-teal-800 hover:bg-teal-100 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm màu tự do
                    </button>
                  </div>
                </div>

                {customRows.length > 0 && (
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
                    <div className="font-bold text-indigo-800">Màu thêm ngoài KHSX ({customRows.length})</div>
                    {customRows.map((c) => (
                      <div key={c.id} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          value={c.mau}
                          onChange={(e) => setCustomRows((p) => p.map((x) => x.id === c.id ? { ...x, mau: e.target.value } : x))}
                          placeholder="Tên màu vải (VD: VAI-01 TRẮNG)..."
                          className="col-span-6 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
                        />
                        <input
                          type="number"
                          value={c.kg}
                          onChange={(e) => {
                            const kg = e.target.value;
                            const num = parseFloat(kg) || 0;
                            setCustomRows((p) => p.map((x) => x.id === c.id ? { ...x, kg, cay: num > 0 ? String(Math.ceil(num / safeKgPerCay)) : x.cay } : x));
                          }}
                          placeholder="Kg mộc"
                          className="col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-bold"
                        />
                        <input
                          type="number"
                          value={c.cay}
                          onChange={(e) => setCustomRows((p) => p.map((x) => x.id === c.id ? { ...x, cay: e.target.value } : x))}
                          placeholder="Số cây"
                          className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => setCustomRows((p) => p.filter((x) => x.id !== c.id))}
                          className="col-span-1 flex justify-center text-rose-600 hover:bg-rose-50 rounded-lg p-1 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="max-h-[38vh] overflow-y-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-center w-10">Chọn</th>
                        <th className="px-3 py-2 text-left">Màu vải</th>
                        <th className="px-3 py-2 text-right">Cần (KHSX)</th>
                        <th className="px-3 py-2 text-right">Tồn kho</th>
                        <th className="px-3 py-2 text-right">Thiếu</th>
                        <th className="px-3 py-2 text-right">Kg nhuộm thêm</th>
                        <th className="px-3 py-2 text-right">Số cây</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {modalList.map((r) => {
                        const checked = selectedMaus.includes(r.mau);
                        return (
                          <tr key={`m-${r.mau}`} className={checked ? "bg-teal-50/60" : "hover:bg-slate-50"}>
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedMaus((p) =>
                                    p.includes(r.mau) ? p.filter((x) => x !== r.mau) : [...p, r.mau]
                                  )
                                }
                                className="h-4 w-4 rounded accent-teal-700 cursor-pointer"
                              />
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-800">{r.mau}</td>
                            <td className="px-3 py-2 text-right font-semibold text-violet-700">{r.vaiMocCan.toLocaleString("vi-VN")} kg</td>
                            <td className="px-3 py-2 text-right text-blue-700">{r.tonVai.toLocaleString("vi-VN")} kg</td>
                            <td className="px-3 py-2 text-right font-bold text-rose-600">{r.thieuKg > 0 ? `${r.thieuKg.toLocaleString("vi-VN")} kg` : "—"}</td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                step={0.1}
                                value={extraKgByMau[r.mau] ?? String(r.thieuKg > 0 ? r.thieuKg : "")}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setExtraKgByMau((p) => ({ ...p, [r.mau]: val }));
                                  if (!checked && parseFloat(val) > 0) setSelectedMaus((p) => [...p, r.mau]);
                                }}
                                className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right font-bold"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                value={cayByMau[r.mau] ?? String(getCayUocTinh(r))}
                                onChange={(e) => setCayByMau((p) => ({ ...p, [r.mau]: e.target.value }))}
                                className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right font-bold"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-700">
                  <span>Đã chọn: <b className="text-teal-700">{modalCountMau} màu</b></span>
                  <span>Tổng mộc: <b className="text-indigo-700">{modalTotalKg.toLocaleString("vi-VN")} kg · {modalTotalCay} cây</b></span>
                  <span>Sợi dự kiến (+{safeHaoHut}%): <b className="text-blue-700">{modalTotalSoi.toLocaleString("vi-VN")} kg</b></span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleTaoKeHoach}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2 font-bold text-white shadow-sm hover:bg-teal-800 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Lưu bảng kế hoạch</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Modal xem các lệnh KHSX có dùng màu vải này + ngày tạo */}
      {viewingMau && (() => {
        const target = viewingMau.trim().toLowerCase();
        const related = khsxItems.filter((it) => {
          const vals = [it.mauAo, it.mauQuan, it.mauBoCo].map((v) => String(v || "").trim().toLowerCase());
          return vals.includes(target);
        });
        return (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
            <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
              <div className="shrink-0 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-block h-4 w-4 rounded-full border border-slate-300"
                    style={{ backgroundColor: guessColorHex(viewingMau) }}
                  />
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-teal-800">
                      Các lệnh Kế hoạch SX dùng màu: {viewingMau} ({related.length} lệnh)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Hiển thị đầy đủ mã sản phẩm, số lượng kế hoạch, ngày bắt đầu và ngày tạo lệnh
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingMau(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  ✕ Đóng
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {related.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">Không tìm thấy lệnh KHSX nào dùng màu này.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[820px] text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                          <th className="px-3 py-2.5">Mã SP</th>
                          <th className="px-3 py-2.5">Loại SP / Thương hiệu</th>
                          <th className="px-3 py-2.5">Vị trí dùng màu</th>
                          <th className="px-3 py-2.5 text-right">SL kế hoạch</th>
                          <th className="px-3 py-2.5 text-right">Kg vải cần</th>
                          <th className="px-3 py-2.5 text-center">Giai đoạn / Trạng thái</th>
                          <th className="px-3 py-2.5 text-center">Ngày tạo / Bắt đầu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {related.map((it) => {
                          const { vaiChinhTP, vaiBoPhoiTP } = tinhVaiTP(it);
                          const pos: string[] = [];
                          if (String(it.mauAo || "").trim().toLowerCase() === target) pos.push("Áo");
                          if (String(it.mauQuan || "").trim().toLowerCase() === target) pos.push("Quần");
                          if (String(it.mauBoCo || "").trim().toLowerCase() === target) pos.push("Bo cổ");
                          const kgNeed =
                            (pos.includes("Áo") || pos.includes("Quần") ? vaiChinhTP : 0) +
                            (pos.includes("Bo cổ") ? vaiBoPhoiTP : 0);
                          return (
                            <tr key={it.id} className="border-b border-slate-100 last:border-0 hover:bg-teal-50/40">
                              <td className="px-3 py-2.5 font-mono font-bold text-teal-800 whitespace-nowrap">{it.maSP}</td>
                              <td className="px-3 py-2.5">
                                <div className="font-semibold text-slate-800">{it.loaiSP}</div>
                                {it.thuongHieu && (
                                  <span className="text-[10px] font-bold uppercase text-violet-700">{it.thuongHieu}</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex flex-wrap gap-1">
                                  {pos.map((p) => (
                                    <span key={p} className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                      {p}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                                {(Number(it.slKeHoach) || 0).toLocaleString("vi-VN")} SP
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-700 whitespace-nowrap">
                                {(Math.round(kgNeed * 10) / 10).toLocaleString("vi-VN")} kg
                              </td>
                              <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                <div className="flex flex-col items-center gap-0.5">
                                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                                    GĐ {it.giaiDoan}
                                  </span>
                                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${it.trangThai === "chinh_thuc" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
                                    {it.trangThai === "chinh_thuc" ? "Chính thức" : "Dự kiến"}
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-center text-[11px] tabular-nums whitespace-nowrap">
                                <div className="text-slate-700 font-semibold">
                                  Tạo: {it.createdAt ? new Date(it.createdAt).toLocaleDateString("vi-VN") : "—"}
                                </div>
                                {(it.ngayBatDau || it.ngayKetThuc) && (
                                  <div className="text-slate-500">
                                    {it.ngayBatDau || "?"} → {it.ngayKetThuc || "?"}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
