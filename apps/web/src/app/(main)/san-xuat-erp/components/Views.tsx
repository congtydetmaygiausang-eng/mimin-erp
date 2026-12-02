// ============ CONG NO VIEW + BAO CAO VIEW ============
// Tach tu page.tsx (2026-08-05 - toi uu B.4)

import { useState, useEffect, useCallback, useMemo } from "react";
import { CreditCard, FileText, AlertTriangle, CheckCircle2, Clock, RefreshCw, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { supabase as sb } from "@/lib/supabase/client";
import { Card, KPICard, Row } from "./ui-blocks";

// ============ CONG NO VIEW (NCC gia công dệt/nhuộm — tự động từ lệnh hoàn thành) ============
interface CongNoGCRow {
  id: string; lenh_id: string; ncc_id: string; ten_ncc: string; loai: string;
  so_kg: number; don_gia: number; so_tien: number; so_tien_da_tra: number;
  trang_thai: string; ghi_chu: string; ngay_tao: string;
}
interface NccGroup { ncc_id: string; ten_ncc: string; rows: CongNoGCRow[]; phatSinh: number; daTra: number; conNo: number; }

type CongNoModalItem = Partial<CongNoGCRow> & { so_kg_str?: string; don_gia_str?: string };

export function CongNoView() {
  const [rows, setRows] = useState<CongNoGCRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null); // ncc_id
  const [modal, setModal] = useState<{ open: boolean; mode: "add"|"edit"; item: CongNoModalItem }>({ open: false, mode: "add", item: {} });

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    const { data } = await sb.from("cong_no_gia_cong_vai").select("*").order("ngay_tao", { ascending: false });
    setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openAdd = (ncc_id?: string, ten_ncc?: string) =>
    setModal({ open: true, mode: "add", item: { ncc_id: ncc_id || "", ten_ncc: ten_ncc || "", loai: "Det", trang_thai: "ChuaThanhToan", so_kg_str: "", don_gia_str: "", ghi_chu: "", lenh_id: "" } });

  const openEdit = (c: CongNoGCRow) =>
    setModal({ open: true, mode: "edit", item: { ...c, so_kg_str: String(c.so_kg), don_gia_str: String(c.don_gia) } });

  const saveCongNo = async () => {
    if (!sb) return;
    const { item, mode } = modal;
    const soKg = Number(item.so_kg_str) || 0;
    const donGia = Number(item.don_gia_str) || 0;
    if (!item.ten_ncc?.trim() || soKg <= 0 || donGia <= 0) { toast.error("Nhập đủ NCC, số kg, đơn giá"); return; }
    const payload = {
      lenh_id: item.lenh_id?.trim() || "MANUAL",
      ncc_id: item.ncc_id?.trim() || item.ten_ncc!.trim(),
      ten_ncc: item.ten_ncc!.trim(),
      loai: item.loai || "Det",
      so_kg: soKg, don_gia: donGia, so_tien: soKg * donGia,
      so_tien_da_tra: item.so_tien_da_tra || 0,
      trang_thai: item.trang_thai || "ChuaThanhToan",
      ghi_chu: item.ghi_chu || "",
    };
    const { error } = mode === "add"
      ? await sb.from("cong_no_gia_cong_vai").insert({ ...payload, ngay_tao: new Date().toISOString() })
      : await sb.from("cong_no_gia_cong_vai").update(payload).eq("id", item.id);
    if (error) { toast.error(error.message); return; }
    toast.success(mode === "add" ? "Đã thêm khoản nợ" : "Đã cập nhật");
    setModal({ open: false, mode: "add", item: {} });
    await load();
  };

  const deleteCongNo = async (id: string, label: string) => {
    if (!sb || !window.confirm(`Xóa khoản nợ "${label}"?`)) return;
    const { error } = await sb.from("cong_no_gia_cong_vai").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Đã xóa"); await load();
  };

  const groups = useMemo(() => {
    const map: Record<string, NccGroup> = {};
    for (const r of rows) {
      const key = r.ncc_id || r.ten_ncc || "khac";
      if (!map[key]) map[key] = { ncc_id: key, ten_ncc: r.ten_ncc || "(Chưa rõ NCC)", rows: [], phatSinh: 0, daTra: 0, conNo: 0 };
      map[key].rows.push(r);
      map[key].phatSinh += r.so_tien;
      map[key].daTra += r.so_tien_da_tra || 0;
      map[key].conNo += r.so_tien - (r.so_tien_da_tra || 0);
    }
    return Object.values(map).sort((a, b) => b.conNo - a.conNo);
  }, [rows]);

  const selectedGroup = groups.find((g) => g.ncc_id === selected) || null;

  const thanhToan = async (row: CongNoGCRow) => {
    if (!sb) return;
    const conNo = row.so_tien - (row.so_tien_da_tra || 0);
    const input = prompt(`Thanh toán cho lệnh ${row.lenh_id} (còn nợ ${conNo.toLocaleString()}đ):`, String(conNo));
    if (!input) return;
    const tien = parseFloat(input);
    if (!tien || tien <= 0) { toast.error("Số tiền không hợp lệ"); return; }
    const daTraMoi = Math.min(row.so_tien, (row.so_tien_da_tra || 0) + tien);
    const trangThaiMoi = daTraMoi >= row.so_tien ? "DaThanhToan" : "DaThanhToanMotPhan";
    const { error } = await sb.from("cong_no_gia_cong_vai").update({
      so_tien_da_tra: daTraMoi, trang_thai: trangThaiMoi,
      ngay_thanh_toan: trangThaiMoi === "DaThanhToan" ? new Date().toISOString() : null,
    }).eq("id", row.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`Đã thanh toán ${tien.toLocaleString()}đ cho ${row.ten_ncc}`);
    await load();
  };

  const tongConNo = groups.reduce((s, g) => s + g.conNo, 0);

  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-rose-500" /> Công nợ gia công dệt · nhuộm
        </h2>
        <button onClick={() => openAdd()} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700">
          ➕ Thêm khoản
        </button>
      </div>
      <p className="text-xs opacity-60 -mt-2">Tự động ghi khi lệnh dệt-nhuộm hoàn thành tất cả màu. Có thể thêm/sửa/xóa thủ công.</p>

      {selectedGroup ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <button onClick={() => setSelected(null)} className="text-sm text-blue-600">← Quay lại</button>
            <button onClick={() => openAdd(selectedGroup.ncc_id, selectedGroup.ten_ncc)}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-200">
              ➕ Thêm khoản cho NCC này
            </button>
          </div>
          <div className="card p-3 bg-rose-50 dark:bg-rose-900/20">
            <div className="font-bold">{selectedGroup.ten_ncc}</div>
            <div className="grid grid-cols-3 gap-2 mt-2 text-xs">
              <Card label="Phát sinh" v={selectedGroup.phatSinh} c="blue" />
              <Card label="Đã trả" v={selectedGroup.daTra} c="emerald" />
              <Card label="Còn nợ" v={selectedGroup.conNo} c="rose" />
            </div>
          </div>
          <h3 className="font-semibold text-sm mt-3">📋 Chi tiết khoản ({selectedGroup.rows.length})</h3>
          {selectedGroup.rows.map((c) => {
            const conNo = c.so_tien - (c.so_tien_da_tra || 0);
            return (
              <div key={c.id} className="card p-2 text-xs">
                <div className="flex justify-between items-start">
                  <span className="font-mono font-bold">{c.lenh_id} · {c.loai === "Det" ? "Dệt" : "Nhuộm"}</span>
                  <div className="flex items-center gap-1">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded text-white ${
                      c.trang_thai === "DaThanhToan" ? "bg-emerald-500" :
                      c.trang_thai === "DaThanhToanMotPhan" ? "bg-amber-500" : "bg-rose-500"
                    }`}>
                      {c.trang_thai === "DaThanhToan" ? "Đã trả" : c.trang_thai === "DaThanhToanMotPhan" ? "Trả 1 phần" : "Chưa trả"}
                    </span>
                    <button onClick={() => openEdit(c)} className="rounded px-1 py-0.5 text-slate-500 hover:bg-slate-100">✏️</button>
                    <button onClick={() => deleteCongNo(c.id, `${c.lenh_id} ${c.loai}`)} className="rounded px-1 py-0.5 text-rose-500 hover:bg-rose-50">🗑️</button>
                  </div>
                </div>
                <div className="opacity-70 text-[10px]">{c.ghi_chu}</div>
                <div className="mt-1 grid grid-cols-3 gap-1 text-[10px]">
                  <div>PS: <strong>{c.so_tien.toLocaleString()}</strong></div>
                  <div>TT: <strong>{(c.so_tien_da_tra || 0).toLocaleString()}</strong></div>
                  <div>Nợ: <strong className="text-rose-600">{conNo.toLocaleString()}</strong></div>
                </div>
                {conNo > 0 && (
                  <button onClick={() => thanhToan(c)} className="btn-primary text-xs w-full mt-2 bg-emerald-500">
                    💰 Thanh toán
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {loading ? (
            <p className="text-center text-sm opacity-60 py-8">Đang tải...</p>
          ) : groups.length === 0 ? (
            <p className="text-center text-sm opacity-60 py-8">Chưa có công nợ. Hoàn thành lệnh dệt-nhuộm để tự động ghi tại đây.</p>
          ) : (
            <>
              <div className="card p-3 bg-rose-50 dark:bg-rose-900/20 flex items-center justify-between">
                <span className="text-sm font-semibold">Tổng còn nợ gia công</span>
                <span className="text-xl font-bold text-rose-600">{tongConNo.toLocaleString()}đ</span>
              </div>
              {groups.map((g) => (
                <div key={g.ncc_id} onClick={() => setSelected(g.ncc_id)} className="card p-3 cursor-pointer hover:scale-[1.02] transition">
                  <div className="flex items-center justify-between mb-1">
                    <div>
                      <div className="font-bold text-sm">{g.ten_ncc}</div>
                      <div className="text-[10px] opacity-60">{g.rows.length} khoản</div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-rose-600">{(g.conNo / 1_000_000).toFixed(1)}tr</div>
                      <div className="text-[10px] opacity-60">còn nợ</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-[10px] mt-2">
                    <div>PS: {(g.phatSinh / 1_000_000).toFixed(1)}tr</div>
                    <div>TT: {(g.daTra / 1_000_000).toFixed(1)}tr</div>
                    <div className="text-rose-600">Nợ: {(g.conNo / 1_000_000).toFixed(1)}tr</div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* Modal thêm/sửa công nợ */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="mb-4 font-bold text-rose-700">
              {modal.mode === "add" ? "➕ Thêm khoản công nợ" : "✏️ Sửa khoản công nợ"}
            </h3>
            <div className="space-y-3">
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Tên NCC *</span>
                <input type="text"
                  value={modal.item.ten_ncc || ""}
                  onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, ten_ncc: e.target.value } }))}
                  placeholder="Tên nhà cung cấp gia công"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-100" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-sm font-bold text-slate-600">Mã lệnh</span>
                  <input type="text"
                    value={modal.item.lenh_id || ""}
                    onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, lenh_id: e.target.value } }))}
                    placeholder="VD: LDN-2026-001"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-100" />
                </label>
                <label className="block">
                  <span className="text-sm font-bold text-slate-600">Loại</span>
                  <select value={modal.item.loai || "Det"}
                    onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, loai: e.target.value } }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base bg-white focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-100">
                    <option value="Det">Dệt</option>
                    <option value="Nhuom">Nhuộm</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-sm font-bold text-slate-600">Số kg *</span>
                  <input type="number" min={0} step={0.1}
                    value={modal.item.so_kg_str || ""}
                    onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, so_kg_str: e.target.value } }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-100" />
                </label>
                <label className="block">
                  <span className="text-sm font-bold text-slate-600">Đơn giá (đ/kg) *</span>
                  <input type="number" min={0}
                    value={modal.item.don_gia_str || ""}
                    onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, don_gia_str: e.target.value } }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-100" />
                </label>
              </div>
              {Number(modal.item.so_kg_str) > 0 && Number(modal.item.don_gia_str) > 0 && (
                <div className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-bold text-rose-700">
                  Tổng: {(Number(modal.item.so_kg_str) * Number(modal.item.don_gia_str)).toLocaleString()}đ
                </div>
              )}
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Ghi chú</span>
                <input type="text"
                  value={modal.item.ghi_chu || ""}
                  onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, ghi_chu: e.target.value } }))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-100" />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setModal({ open: false, mode: "add", item: {} })}
                className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Hủy</button>
              <button onClick={saveCongNo}
                className="rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white hover:bg-rose-700">
                {modal.mode === "add" ? "Thêm khoản" : "Lưu thay đổi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============ BAO CAO VIEW ============
interface LenhRow {
  id: string; trang_thai: string; ten_soi: string; ma_lo_soi: string;
  so_kg_soi: number; so_kg_vai_tp: number | null; mau_nhuom: string; ngay_tao: string;
}

const NGUONG_NGAY: Record<string, number> = {
  Dang_det: 7, Da_det: 3, Dang_nhuom: 5,
};
const STATUS_LABEL: Record<string, string> = {
  Dang_det: "Đang dệt", Da_det: "Vải mộc (chờ nhuộm)", Dang_nhuom: "Đang nhuộm", Hoan_thanh: "Hoàn thành",
};
const STATUS_COLOR: Record<string, string> = {
  Dang_det: "bg-violet-500", Da_det: "bg-amber-500", Dang_nhuom: "bg-rose-500", Hoan_thanh: "bg-emerald-500",
};

function daysSince(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

function SubTabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${active ? "bg-white text-amber-600 shadow-sm ring-1 ring-black/5" : "text-slate-500 hover:bg-white/60"}`}
    >
      {children}
    </button>
  );
}

export function BaoCaoView() {
  const [subTab, setSubTab] = useState<"tiendo" | "chatluong">("tiendo");
  const [loading, setLoading] = useState(true);
  const [lenhs, setLenhs] = useState<LenhRow[]>([]);

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    const { data } = await sb
      .from("lenh_det_nhuom")
      .select("id,trang_thai,ten_soi,ma_lo_soi,so_kg_soi,so_kg_vai_tp,mau_nhuom,ngay_tao")
      .order("ngay_tao", { ascending: false });
    setLenhs(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // --- Tiến độ trễ ---
  const tienDoTre = lenhs
    .filter((l) => l.trang_thai !== "Hoan_thanh")
    .map((l) => ({ ...l, soNgay: daysSince(l.ngay_tao), nguong: NGUONG_NGAY[l.trang_thai] || 7 }))
    .filter((l) => l.soNgay > l.nguong)
    .sort((a, b) => (b.soNgay - b.nguong) - (a.soNgay - a.nguong));

  const dangXuLy = lenhs.filter((l) => l.trang_thai !== "Hoan_thanh");
  const dungTiendo = dangXuLy.filter((l) => {
    const days = daysSince(l.ngay_tao);
    return days <= (NGUONG_NGAY[l.trang_thai] || 7);
  });

  // --- Chất lượng ---
  const hoanThanh = lenhs.filter((l) => l.trang_thai === "Hoan_thanh" && l.so_kg_vai_tp != null && l.so_kg_soi > 0);
  const chatLuong = hoanThanh.map((l) => {
    const haoHutKg = l.so_kg_soi - (l.so_kg_vai_tp || 0);
    const haoHutPt = (haoHutKg / l.so_kg_soi) * 100;
    return { ...l, haoHutKg, haoHutPt };
  }).sort((a, b) => b.haoHutPt - a.haoHutPt);

  const loi = chatLuong.filter((l) => l.haoHutPt > 10);
  const canhBao = chatLuong.filter((l) => l.haoHutPt > 5 && l.haoHutPt <= 10);
  const dat = chatLuong.filter((l) => l.haoHutPt <= 5);
  const avgHaoHut = chatLuong.length > 0
    ? chatLuong.reduce((s, l) => s + l.haoHutPt, 0) / chatLuong.length : 0;

  return (
    <div className="space-y-4 p-3">
      {/* Header + sub-tabs */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <FileText className="w-5 h-5 text-amber-500" /> Báo cáo sản xuất
        </h2>
        <button onClick={load} className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="flex gap-1 rounded-2xl border border-slate-200/90 bg-slate-100/90 p-1.5">
        <SubTabBtn active={subTab === "tiendo"} onClick={() => setSubTab("tiendo")}>
          🕐 Tiến độ trễ kế hoạch
        </SubTabBtn>
        <SubTabBtn active={subTab === "chatluong"} onClick={() => setSubTab("chatluong")}>
          🔍 Lỗi & Chất lượng
        </SubTabBtn>
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm opacity-50">Đang tải dữ liệu...</p>
      ) : subTab === "tiendo" ? (
        /* ========== TIẾN ĐỘ TRỄ ========== */
        <div className="space-y-3">
          {/* KPI row */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-rose-100 bg-rose-50 p-3 text-rose-900">
              <div className="text-xs font-semibold opacity-70 mb-1">Trễ kế hoạch</div>
              <div className="text-2xl font-black">{tienDoTre.length}</div>
              <div className="text-xs opacity-60">lệnh đang trễ</div>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-emerald-900">
              <div className="text-xs font-semibold opacity-70 mb-1">Đúng tiến độ</div>
              <div className="text-2xl font-black">{dungTiendo.length}</div>
              <div className="text-xs opacity-60">lệnh đang chạy</div>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 text-slate-900">
              <div className="text-xs font-semibold opacity-70 mb-1">Hoàn thành</div>
              <div className="text-2xl font-black">{lenhs.filter((l) => l.trang_thai === "Hoan_thanh").length}</div>
              <div className="text-xs opacity-60">tổng lệnh</div>
            </div>
          </div>

          {/* Ngưỡng thời gian */}
          <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-3 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">Ngưỡng kế hoạch: </span>
            Đang dệt &gt; <b>7 ngày</b> · Chờ nhuộm &gt; <b>3 ngày</b> · Đang nhuộm &gt; <b>5 ngày</b>
          </div>

          {/* Danh sách trễ */}
          {tienDoTre.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
              <p className="text-sm font-semibold text-emerald-700">Tất cả lệnh đang đúng tiến độ!</p>
            </div>
          ) : (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-rose-700 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" /> {tienDoTre.length} lệnh trễ kế hoạch
              </h3>
              {tienDoTre.map((l) => {
                const treSoNgay = l.soNgay - l.nguong;
                return (
                  <div key={l.id} className="flex items-center justify-between rounded-2xl border border-rose-100 bg-rose-50/60 px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${STATUS_COLOR[l.trang_thai] || "bg-slate-400"}`}>
                          {STATUS_LABEL[l.trang_thai] || l.trang_thai}
                        </span>
                        <span className="font-mono font-bold text-slate-700">{l.id}</span>
                      </div>
                      <div className="truncate text-slate-600">{l.ten_soi || l.ma_lo_soi}</div>
                      <div className="text-slate-400 mt-0.5">
                        {l.so_kg_soi.toLocaleString()}kg · tạo {l.soNgay} ngày trước
                      </div>
                    </div>
                    <div className="ml-3 shrink-0 text-right">
                      <div className="text-lg font-black text-rose-600">+{treSoNgay}n</div>
                      <div className="text-[10px] text-rose-400">so kế hoạch</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Lệnh đúng tiến độ */}
          {dungTiendo.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> {dungTiendo.length} lệnh đúng tiến độ
              </h3>
              {dungTiendo.map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-2xl border border-emerald-100 bg-emerald-50/40 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${STATUS_COLOR[l.trang_thai] || "bg-slate-400"}`}>
                        {STATUS_LABEL[l.trang_thai] || l.trang_thai}
                      </span>
                      <span className="font-mono font-bold text-slate-700">{l.id}</span>
                    </div>
                    <div className="truncate text-slate-500">{l.ten_soi || l.ma_lo_soi}</div>
                  </div>
                  <div className="ml-3 shrink-0 text-right text-slate-500">
                    {daysSince(l.ngay_tao)}n / {NGUONG_NGAY[l.trang_thai]}n
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ========== CHẤT LƯỢNG ========== */
        <div className="space-y-3">
          {/* KPI row */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-rose-100 bg-rose-50 p-3 text-rose-900">
              <div className="text-xs font-semibold opacity-70 mb-1">Lỗi (&gt;10%)</div>
              <div className="text-2xl font-black">{loi.length}</div>
              <div className="text-xs opacity-60">lệnh hao hụt cao</div>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50 p-3 text-amber-900">
              <div className="text-xs font-semibold opacity-70 mb-1">Cảnh báo (5-10%)</div>
              <div className="text-2xl font-black">{canhBao.length}</div>
              <div className="text-xs opacity-60">lệnh cần theo dõi</div>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-emerald-900">
              <div className="text-xs font-semibold opacity-70 mb-1">Đạt (≤5%)</div>
              <div className="text-2xl font-black">{dat.length}</div>
              <div className="text-xs opacity-60">lệnh đạt chất lượng</div>
            </div>
          </div>

          {/* TB hao hụt */}
          {chatLuong.length > 0 && (
            <div className={`rounded-2xl border p-3 flex items-center justify-between ${
              avgHaoHut > 10 ? "border-rose-200 bg-rose-50 text-rose-800"
              : avgHaoHut > 5 ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <TrendingUp className="h-4 w-4" />
                Hao hụt bình quân
              </div>
              <div className="text-2xl font-black">{avgHaoHut.toFixed(1)}%</div>
            </div>
          )}

          {chatLuong.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
              <Clock className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm text-slate-500">Chưa có lệnh hoàn thành để đánh giá chất lượng.</p>
              <p className="text-xs text-slate-400 mt-1">Hoàn thành lệnh nhuộm để xem báo cáo hao hụt.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {chatLuong.map((l) => {
                const level = l.haoHutPt > 10 ? "rose" : l.haoHutPt > 5 ? "amber" : "emerald";
                const colorMap = {
                  rose: "border-rose-100 bg-rose-50/60",
                  amber: "border-amber-100 bg-amber-50/60",
                  emerald: "border-emerald-100 bg-emerald-50/40",
                };
                const textMap = { rose: "text-rose-600", amber: "text-amber-600", emerald: "text-emerald-600" };
                const badgeMap = { rose: "Lỗi", amber: "Cảnh báo", emerald: "Đạt" };
                const badgeBg = { rose: "bg-rose-500", amber: "bg-amber-500", emerald: "bg-emerald-500" };
                return (
                  <div key={l.id} className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs ${colorMap[level]}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${badgeBg[level]}`}>
                          {badgeMap[level]}
                        </span>
                        <span className="font-mono font-bold text-slate-700">{l.id}</span>
                        {l.mau_nhuom && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-600">{l.mau_nhuom}</span>}
                      </div>
                      <div className="truncate text-slate-600">{l.ten_soi || l.ma_lo_soi}</div>
                      <div className="text-slate-400 mt-0.5">
                        Đầu vào {l.so_kg_soi.toLocaleString()}kg → Thành phẩm {(l.so_kg_vai_tp || 0).toLocaleString()}kg
                        · Hao hụt {l.haoHutKg.toFixed(1)}kg
                      </div>
                    </div>
                    <div className={`ml-3 shrink-0 text-right font-black text-lg ${textMap[level]}`}>
                      {l.haoHutPt.toFixed(1)}%
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
