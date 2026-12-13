// ============ CONG NO VIEW + BAO CAO VIEW ============
// Tach tu page.tsx (2026-08-05 - toi uu B.4)

import { useState, useEffect, useCallback, useMemo } from "react";
import { CreditCard, FileText, AlertTriangle, CheckCircle2, Clock, RefreshCw, TrendingUp, ArrowLeft, Plus } from "lucide-react";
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
  const [summary3Khau, setSummary3Khau] = useState<{
    soiKg: number; soiTien: number;
    detKg: number; detTien: number; detDaTra: number;
    nhuomKg: number; nhuomTien: number; nhuomDaTra: number;
  }>({ soiKg: 0, soiTien: 0, detKg: 0, detTien: 0, detDaTra: 0, nhuomKg: 0, nhuomTien: 0, nhuomDaTra: 0 });
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null); // ncc_id
  const [modal, setModal] = useState<{ open: boolean; mode: "add"|"edit"; item: CongNoModalItem }>({ open: false, mode: "add", item: {} });

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    const [{ data }, lRes, mRes, kRes] = await Promise.all([
      sb.from("cong_no_gia_cong_vai").select("*").order("ngay_tao", { ascending: false }),
      sb.from("lenh_det_nhuom").select("*").in("trang_thai", ["Da_det", "Dang_nhuom", "Hoan_thanh"]).limit(200),
      sb.from("lenh_nhuom_mau").select("lenh_id,gia_nhuom"),
      sb.from("kho").select("sku,ton_kho,don_gia,ghi_chu").ilike("loai", "%soi%"),
    ]);
    setRows(data || []);

    try {
      const doneRaw = typeof window !== "undefined" ? localStorage.getItem("mimin_nhuom_da_xong_ids") : null;
      const doneMap = doneRaw ? JSON.parse(doneRaw) : {};
      const paidRaw = typeof window !== "undefined" ? localStorage.getItem("mimin_cong_no_paid_map") : null;
      const paidMap = paidRaw ? JSON.parse(paidRaw) : {};

      const mauMap: Record<string, number> = {};
      for (const m of (mRes.data || [])) {
        if (!mauMap[m.lenh_id] && Number(m.gia_nhuom) > 0) mauMap[m.lenh_id] = Number(m.gia_nhuom);
      }

      let soiKg = 0; let soiTien = 0;
      for (const k of (kRes.data || [])) {
        const kg = Number(k.ton_kho) || 0;
        const dg = Number(k.don_gia) || 0;
        soiKg += kg;
        if (kg > 0 && dg > 0) soiTien += Math.round(kg * dg);
      }

      let detKg = 0; let detTien = 0; let detDaTra = 0;
      let nhuomKg = 0; let nhuomTien = 0; let nhuomDaTra = 0;
      for (const l of (lRes.data || [])) {
        let kgMoc = Number(l.so_kg_det_thuc_te) || 0;
        try {
          const idx = String(l.ghi_chu || "").indexOf("[CAY_MOC]:");
          if (idx >= 0) {
            const parsed = JSON.parse(String(l.ghi_chu).slice(idx + 10));
            if (Array.isArray(parsed) && parsed.length > 0) {
              kgMoc = parsed.reduce((s: number, c: any) => s + (Number(c?.kg) || 0), 0);
            }
          }
        } catch { /* ignore */ }
        if (kgMoc > 0) {
          const t = Math.round(kgMoc * 10000);
          detKg += kgMoc;
          detTien += t;
          if (paidMap[`det:${l.id}`]) detDaTra += t;
        }
        if (l.trang_thai === "Hoan_thanh") {
          const d = doneMap?.[l.id];
          const kgTP = Number(d?.kgTP) || Number(l.so_kg_vai_tp) || 0;
          const dgNhuom = Number(d?.giaNhuom) || mauMap[l.id] || 0;
          const tN = kgTP > 0 && dgNhuom > 0 ? Math.round(kgTP * dgNhuom) : 0;
          nhuomKg += kgTP;
          nhuomTien += tN;
          if (paidMap[`nhuom:${l.id}`]) nhuomDaTra += tN;
        }
      }
      setSummary3Khau({ soiKg, soiTien, detKg, detTien, detDaTra, nhuomKg, nhuomTien, nhuomDaTra });
    } catch { /* ignore */ }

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
  const tongPhatSinh = groups.reduce((s, g) => s + g.phatSinh, 0);
  const tongDaTra = groups.reduce((s, g) => s + g.daTra, 0);

  return (
    <div className="space-y-5">
      {/* Header action bar chuẩn Vải Thành Phẩm */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base sm:text-lg font-bold flex items-center gap-2 text-slate-900">
            <CreditCard className="w-5 h-5 text-teal-700" />
            <span>Công nợ tổng (Sợi · Dệt · Nhuộm)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng hợp công nợ 3 khâu Sợi · Dệt mộc · Nhuộm vải. Có thể thêm, sửa hoặc thanh toán từng khoản.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAdd()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-teal-800 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Thêm khoản nợ</span>
        </button>
      </div>

      {/* Tổng hợp công nợ 3 khâu Sợi - Dệt - Nhuộm */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-indigo-700">🧵 Khâu 1: Công nợ Sợi (Tồn/Nhập)</div>
          <div className="mt-1 font-mono text-lg font-black text-indigo-900">{summary3Khau.soiTien.toLocaleString("vi-VN")}đ</div>
          <div className="text-[11px] text-indigo-600 mt-0.5">{Math.round(summary3Khau.soiKg).toLocaleString("vi-VN")} kg sợi</div>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-violet-700">🏭 Khâu 2: Công nợ Dệt mộc</div>
          <div className="mt-1 font-mono text-lg font-black text-violet-900">{summary3Khau.detTien.toLocaleString("vi-VN")}đ</div>
          <div className="text-[11px] text-violet-600 mt-0.5">
            {Math.round(summary3Khau.detKg * 10) / 10} kg mộc · Đã trả: {summary3Khau.detDaTra.toLocaleString("vi-VN")}đ
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-rose-700">🎨 Khâu 3: Công nợ Nhuộm vải</div>
          <div className="mt-1 font-mono text-lg font-black text-rose-900">{summary3Khau.nhuomTien.toLocaleString("vi-VN")}đ</div>
          <div className="text-[11px] text-rose-600 mt-0.5">
            {Math.round(summary3Khau.nhuomKg * 10) / 10} kg vải TP · Đã trả: {summary3Khau.nhuomDaTra.toLocaleString("vi-VN")}đ
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-emerald-700">💰 Tổng công nợ (3 khâu)</div>
          <div className="mt-1 font-mono text-lg font-black text-emerald-900">
            {(summary3Khau.soiTien + summary3Khau.detTien + summary3Khau.nhuomTien).toLocaleString("vi-VN")}đ
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            Còn phải trả (Dệt+Nhuộm): {(Math.max(0, summary3Khau.detTien - summary3Khau.detDaTra) + Math.max(0, summary3Khau.nhuomTien - summary3Khau.nhuomDaTra)).toLocaleString("vi-VN")}đ
          </div>
        </div>
      </div>

      {selectedGroup ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-400 hover:text-teal-800 shadow-xs transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại danh sách NCC</span>
            </button>
            <button
              type="button"
              onClick={() => openAdd(selectedGroup.ncc_id, selectedGroup.ten_ncc)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 border border-teal-200 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm khoản cho NCC này</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <div className="text-xs font-semibold text-slate-500">Đối tác gia công</div>
                <div className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 mt-0.5">{selectedGroup.ten_ncc}</div>
              </div>
              <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs tabular-nums font-bold text-teal-700">
                {selectedGroup.rows.length} khoản
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <Card label="Phát sinh" v={selectedGroup.phatSinh} c="blue" />
              <Card label="Đã trả" v={selectedGroup.daTra} c="emerald" />
              <Card label="Còn nợ" v={selectedGroup.conNo} c="rose" />
            </div>
          </div>

          <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
            <span>Chi tiết các khoản công nợ</span>
            <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] tabular-nums font-bold text-slate-600">
              {selectedGroup.rows.length}
            </span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {selectedGroup.rows.map((c) => {
              const conNo = c.so_tien - (c.so_tien_da_tra || 0);
              const badgeCls =
                c.trang_thai === "DaThanhToan"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : c.trang_thai === "DaThanhToanMotPhan"
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-rose-50 text-rose-700 border-rose-200";
              return (
                <div key={c.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:border-teal-400 hover:shadow-md transition-all flex flex-col justify-between">
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="tabular-nums font-bold text-xs bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">
                          {c.lenh_id}
                        </span>
                        <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                          {c.loai === "Det" ? "Dệt" : "Nhuộm"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${badgeCls}`}>
                          {c.trang_thai === "DaThanhToan" ? "Đã trả" : c.trang_thai === "DaThanhToanMotPhan" ? "Trả 1 phần" : "Chưa trả"}
                        </span>
                        <button type="button" onClick={() => openEdit(c)} className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100">✏️</button>
                        <button type="button" onClick={() => deleteCongNo(c.id, `${c.lenh_id} ${c.loai}`)} className="rounded-lg border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-xs text-rose-600 hover:bg-rose-100">🗑️</button>
                      </div>
                    </div>
                    {c.ghi_chu && <div className="text-xs text-slate-500 mt-2">{c.ghi_chu}</div>}
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-400">Phát sinh</div>
                        <div className="tabular-nums font-bold text-slate-800">{c.so_tien.toLocaleString()}đ</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-400">Đã trả</div>
                        <div className="tabular-nums font-bold text-emerald-700">{(c.so_tien_da_tra || 0).toLocaleString()}đ</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-semibold text-slate-400">Còn nợ</div>
                        <div className="tabular-nums font-extrabold text-rose-600">{conNo.toLocaleString()}đ</div>
                      </div>
                    </div>
                  </div>
                  {conNo > 0 && (
                    <button
                      type="button"
                      onClick={() => thanhToan(c)}
                      className="w-full mt-3 rounded-xl bg-teal-700 hover:bg-teal-800 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                    >
                      💰 Thanh toán khoản này
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {loading ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center text-sm text-slate-400 shadow-sm">
              Đang tải dữ liệu công nợ...
            </div>
          ) : groups.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
              Chưa có công nợ gia công vải. Hoàn thành lệnh dệt-nhuộm để tự động ghi nhận tại đây.
            </div>
          ) : (
            <>
              {/* 3 Thẻ KPI Công Nợ chuẩn Vải Thành Phẩm */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-slate-500">Tổng phát sinh</div>
                  <div className="text-2xl font-extrabold tracking-tight tabular-nums text-slate-800 mt-1.5">{tongPhatSinh.toLocaleString()}đ</div>
                  <div className="text-[11px] text-slate-500 mt-1">{groups.length} đối tác gia công</div>
                </div>
                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-slate-500">Đã thanh toán</div>
                  <div className="text-2xl font-extrabold tracking-tight tabular-nums text-emerald-700 mt-1.5">{tongDaTra.toLocaleString()}đ</div>
                  <div className="text-[11px] text-emerald-600 mt-1">
                    {tongPhatSinh > 0 ? `${Math.round((tongDaTra / tongPhatSinh) * 100)}% tổng phát sinh` : "0%"}
                  </div>
                </div>
                <div className="rounded-2xl border border-rose-200/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-rose-600">Tổng còn nợ gia công</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      Cần đối soát
                    </span>
                  </div>
                  <div className="text-2xl font-extrabold tracking-tight tabular-nums text-rose-600 mt-1.5">{tongConNo.toLocaleString()}đ</div>
                  <div className="text-[11px] text-slate-500 mt-1">Bấm vào từng NCC để thanh toán</div>
                </div>
              </div>

              {/* Grid Card NCC theo bố cục Vải Thành Phẩm */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {groups.map((g) => {
                  const tyLeTra = g.phatSinh > 0 ? Math.min(100, Math.round((g.daTra / g.phatSinh) * 100)) : 100;
                  return (
                    <div
                      key={g.ncc_id}
                      onClick={() => setSelected(g.ncc_id)}
                      className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm hover:shadow-md hover:border-teal-400 transition-all cursor-pointer flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-3">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 truncate">{g.ten_ncc}</div>
                            <div className="mt-1 inline-block tabular-nums text-[11px] font-semibold bg-slate-100 px-2 py-0.5 rounded-md text-slate-600 border border-slate-200">
                              {g.rows.length} khoản phát sinh
                            </div>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                            g.conNo > 0
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}>
                            {g.conNo > 0 ? "Còn nợ" : "Đã tất toán"}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
                          <div>
                            <div className="text-[11px] font-semibold text-slate-400">Phát sinh</div>
                            <div className="tabular-nums font-bold text-slate-700">{(g.phatSinh / 1_000_000).toFixed(1)}tr</div>
                          </div>
                          <div>
                            <div className="text-[11px] font-semibold text-slate-400">Đã trả</div>
                            <div className="tabular-nums font-bold text-emerald-700">{(g.daTra / 1_000_000).toFixed(1)}tr</div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] font-semibold text-slate-400">Còn nợ</div>
                            <div className={`tabular-nums font-extrabold ${g.conNo > 0 ? "text-rose-600" : "text-emerald-700"}`}>
                              {(g.conNo / 1_000_000).toFixed(1)}tr
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-teal-600 rounded-full" style={{ width: `${tyLeTra}%` }} />
                        </div>
                        <span className="tabular-nums font-bold text-teal-700 shrink-0">Đã trả {tyLeTra}% · Xem chi tiết →</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal thêm/sửa công nợ */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <h3 className="mb-4 font-bold text-teal-800">
              {modal.mode === "add" ? "➕ Thêm khoản công nợ" : "✏️ Sửa khoản công nợ"}
            </h3>
            <div className="space-y-3">
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Tên NCC *</span>
                <input type="text"
                  value={modal.item.ten_ncc || ""}
                  onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, ten_ncc: e.target.value } }))}
                  placeholder="Tên nhà cung cấp gia công"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-sm font-bold text-slate-600">Mã lệnh</span>
                  <input type="text"
                    value={modal.item.lenh_id || ""}
                    onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, lenh_id: e.target.value } }))}
                    placeholder="VD: LDN-2026-001"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                </label>
                <label className="block">
                  <span className="text-sm font-bold text-slate-600">Loại</span>
                  <select value={modal.item.loai || "Det"}
                    onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, loai: e.target.value } }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base bg-white focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20">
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
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                </label>
                <label className="block">
                  <span className="text-sm font-bold text-slate-600">Đơn giá (đ/kg) *</span>
                  <input type="number" min={0}
                    value={modal.item.don_gia_str || ""}
                    onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, don_gia_str: e.target.value } }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                </label>
              </div>
              {Number(modal.item.so_kg_str) > 0 && Number(modal.item.don_gia_str) > 0 && (
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-sm font-bold text-teal-800">
                  Tổng: {(Number(modal.item.so_kg_str) * Number(modal.item.don_gia_str)).toLocaleString()}đ
                </div>
              )}
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Ghi chú</span>
                <input type="text"
                  value={modal.item.ghi_chu || ""}
                  onChange={(e) => setModal((m) => ({ ...m, item: { ...m.item, ghi_chu: e.target.value } }))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setModal({ open: false, mode: "add", item: {} })}
                className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Hủy</button>
              <button onClick={saveCongNo}
                className="rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white hover:bg-teal-800">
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
  so_kg_soi: number; so_kg_det_thuc_te?: number | null; so_cay_moc?: number | null;
  so_kg_vai_tp: number | null; mau_nhuom: string; ngay_tao: string;
  ngay_xuat_moc?: string | null; ten_ncc_det?: string | null; ten_ncc_nhuom?: string | null;
}

const NGUONG_NGAY: Record<string, number> = {
  Dang_det: 7, Da_det: 3, Dang_nhuom: 5,
};
const STATUS_LABEL: Record<string, string> = {
  Dang_det: "Đang dệt", Da_det: "Đã nhận mộc (chờ nhuộm)", Dang_nhuom: "Đang nhuộm", Hoan_thanh: "Hoàn thành",
};
const STATUS_COLOR: Record<string, string> = {
  Dang_det: "bg-cyan-50 text-cyan-800 border-cyan-200",
  Da_det: "bg-amber-50 text-amber-800 border-amber-200",
  Dang_nhuom: "bg-rose-50 text-rose-700 border-rose-200",
  Hoan_thanh: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

function daysSince(iso: string, nowMs = Date.now()) {
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 86_400_000));
}

function formatElapsed(iso: string, nowMs: number) {
  const diff = Math.max(0, nowMs - new Date(iso).getTime());
  const mins = Math.floor(diff / 60_000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days} ngày ${hours % 24} giờ`;
  if (hours > 0) return `${hours} giờ ${mins % 60} phút`;
  return `${Math.max(1, mins)} phút`;
}

function stepProgressPct(trangThai: string): number {
  if (trangThai === "Hoan_thanh") return 100;
  if (trangThai === "Dang_nhuom") return 75;
  if (trangThai === "Da_det") return 50;
  return 25;
}

function SubTabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
        active
          ? "bg-teal-700 text-white shadow-sm"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {children}
    </button>
  );
}

export function BaoCaoView() {
  const [subTab, setSubTab] = useState<"tiendo" | "chatluong">("tiendo");
  const [tiendoFilter, setTiendoFilter] = useState<"all" | "active" | "tre" | "hoanthanh">("all");
  const [loading, setLoading] = useState(true);
  const [lenhs, setLenhs] = useState<LenhRow[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [lastSyncAt, setLastSyncAt] = useState<string>("");

  const load = useCallback(async (silent = false) => {
    if (!sb) return;
    if (!silent) setLoading(true);
    const { data } = await sb
      .from("lenh_det_nhuom")
      .select("id,trang_thai,ten_soi,ma_lo_soi,so_kg_soi,so_kg_det_thuc_te,so_cay_moc,so_kg_vai_tp,mau_nhuom,ngay_tao,ngay_xuat_moc,ten_ncc_det,ten_ncc_nhuom")
      .order("ngay_tao", { ascending: false });
    setLenhs(data || []);
    setNowMs(Date.now());
    setLastSyncAt(new Date().toLocaleTimeString("vi-VN"));
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Real-time Supabase + Custom Events + Live Clock Tick (30s)
  useEffect(() => {
    const client = sb;
    const ch = client
      ? client
          .channel("baocao-tiendo-rt")
          .on("postgres_changes", { event: "*", schema: "public", table: "lenh_det_nhuom" }, () => { void load(true); })
          .on("postgres_changes", { event: "*", schema: "public", table: "lenh_nhuom_mau" }, () => { void load(true); })
          .subscribe()
      : null;

    const onLocalSync = () => { void load(true); };
    window.addEventListener("mimin:nhuom-started", onLocalSync);
    window.addEventListener("mimin:nhuom-done", onLocalSync);
    window.addEventListener("mimin:loi-updated", onLocalSync);

    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);

    return () => {
      if (ch && client) client.removeChannel(ch);
      window.removeEventListener("mimin:nhuom-started", onLocalSync);
      window.removeEventListener("mimin:nhuom-done", onLocalSync);
      window.removeEventListener("mimin:loi-updated", onLocalSync);
      window.clearInterval(tick);
    };
  }, [load]);

  // --- Tiến độ trễ ---
  const tienDoTre = lenhs
    .filter((l) => l.trang_thai !== "Hoan_thanh")
    .map((l) => ({ ...l, soNgay: daysSince(l.ngay_tao, nowMs), nguong: NGUONG_NGAY[l.trang_thai] || 7 }))
    .filter((l) => l.soNgay > l.nguong)
    .sort((a, b) => (b.soNgay - b.nguong) - (a.soNgay - a.nguong));

  const dangXuLy = lenhs.filter((l) => l.trang_thai !== "Hoan_thanh");
  const dungTiendo = dangXuLy.filter((l) => {
    const days = daysSince(l.ngay_tao, nowMs);
    return days <= (NGUONG_NGAY[l.trang_thai] || 7);
  });
  const hoanThanhAll = lenhs.filter((l) => l.trang_thai === "Hoan_thanh");
  const visibleLenhs =
    tiendoFilter === "active"
      ? dangXuLy
      : tiendoFilter === "tre"
        ? tienDoTre
        : tiendoFilter === "hoanthanh"
          ? hoanThanhAll
          : lenhs;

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
    <div className="space-y-5">
      {/* Header + sub-tabs chuẩn Vải Thành Phẩm */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2 text-slate-900">
              <FileText className="w-5 h-5 text-teal-700" />
              <span>Theo dõi tiến độ sản xuất & chất lượng</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Giám sát các lệnh chậm kế hoạch dệt/nhuộm và đánh giá tỷ lệ hao hụt thành phẩm
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Real-time{lastSyncAt ? ` · ${lastSyncAt}` : ""}</span>
            </span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 transition cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-teal-600" : ""}`} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        <div className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50 p-1.5">
          <SubTabBtn active={subTab === "tiendo"} onClick={() => setSubTab("tiendo")}>
            🕐 Tiến độ trễ kế hoạch
          </SubTabBtn>
          <SubTabBtn active={subTab === "chatluong"} onClick={() => setSubTab("chatluong")}>
            🔍 Lỗi & Chất lượng hao hụt
          </SubTabBtn>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center text-sm text-slate-400 shadow-sm">
          Đang tải dữ liệu báo cáo...
        </div>
      ) : subTab === "tiendo" ? (
        /* ========== TIẾN ĐỘ TRỄ ========== */
        <div className="space-y-4">
          {/* KPI row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:border-teal-400 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Trễ kế hoạch</span>
                <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">Cần xử lý</span>
              </div>
              <div className="text-2xl font-extrabold tracking-tight tabular-nums text-rose-600 mt-1.5">{tienDoTre.length}</div>
              <div className="text-xs text-slate-500 mt-1">lệnh đang quá ngưỡng</div>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:border-teal-400 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Đúng tiến độ</span>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Tốt</span>
              </div>
              <div className="text-2xl font-extrabold tracking-tight tabular-nums text-emerald-700 mt-1.5">{dungTiendo.length}</div>
              <div className="text-xs text-slate-500 mt-1">lệnh đang chạy bình thường</div>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:border-teal-400 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Hoàn thành</span>
                <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-teal-700">Tổng kết</span>
              </div>
              <div className="text-2xl font-extrabold tracking-tight tabular-nums text-teal-700 mt-1.5">{lenhs.filter((l) => l.trang_thai === "Hoan_thanh").length}</div>
              <div className="text-xs text-slate-500 mt-1">tổng lệnh đã xong</div>
            </div>
          </div>

          {/* Ngưỡng thời gian */}
          <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs">
            <span className="font-bold text-teal-800">Ngưỡng kế hoạch chuẩn: </span>
            Đang dệt &gt; <b>7 ngày</b> · Chờ nhuộm &gt; <b>3 ngày</b> · Đang nhuộm &gt; <b>5 ngày</b>
          </div>

          {/* Danh sách trễ */}
          {tienDoTre.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
              <p className="text-sm font-bold text-emerald-700">Tất cả lệnh đang đúng tiến độ!</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-rose-700 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" /> {tienDoTre.length} lệnh trễ kế hoạch
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {tienDoTre.map((l) => {
                  const treSoNgay = l.soNgay - l.nguong;
                  return (
                    <div key={l.id} className="flex items-center justify-between rounded-2xl border border-slate-200/90 border-l-4 border-l-rose-500 bg-white p-4 text-xs shadow-sm hover:shadow-md transition-all">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_COLOR[l.trang_thai] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
                            {STATUS_LABEL[l.trang_thai] || l.trang_thai}
                          </span>
                          <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{l.id}</span>
                        </div>
                        <div className="truncate font-semibold text-slate-800">{l.ten_soi || l.ma_lo_soi}</div>
                        <div className="text-slate-400 mt-1 tabular-nums">
                          {l.so_kg_soi.toLocaleString()} kg · tạo {l.soNgay} ngày trước
                        </div>
                      </div>
                      <div className="ml-3 shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-right">
                        <div className="text-lg font-extrabold tabular-nums text-rose-600">+{treSoNgay}n</div>
                        <div className="text-[10px] font-bold text-rose-500">so kế hoạch</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lệnh đúng tiến độ */}
          {dungTiendo.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-teal-800 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> {dungTiendo.length} lệnh đúng tiến độ
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {dungTiendo.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-4 text-xs shadow-sm hover:border-teal-400 transition-all">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_COLOR[l.trang_thai] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
                          {STATUS_LABEL[l.trang_thai] || l.trang_thai}
                        </span>
                        <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{l.id}</span>
                      </div>
                      <div className="truncate font-semibold text-slate-700">{l.ten_soi || l.ma_lo_soi}</div>
                    </div>
                    <div className="ml-3 shrink-0 rounded-xl border border-teal-100 bg-teal-50/70 px-2.5 py-1.5 text-right tabular-nums font-bold text-teal-800">
                      {daysSince(l.ngay_tao)}n / {NGUONG_NGAY[l.trang_thai]}n
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bảng theo dõi tiến độ từng lệnh theo thời gian thực */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-800">📡 Bảng theo dõi tiến độ sản xuất theo thời gian thực ({visibleLenhs.length} lệnh)</h3>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { k: "all" as const, l: `Tất cả (${lenhs.length})` },
                  { k: "active" as const, l: `Đang chạy (${dangXuLy.length})` },
                  { k: "tre" as const, l: `Trễ (${tienDoTre.length})` },
                  { k: "hoanthanh" as const, l: `Hoàn thành (${hoanThanhAll.length})` },
                ].map((f) => (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setTiendoFilter(f.k)}
                    className={`rounded-lg px-2.5 py-1 font-bold border transition ${
                      tiendoFilter === f.k
                        ? "bg-teal-700 text-white border-teal-700"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {f.l}
                  </button>
                ))}
              </div>
            </div>

            {visibleLenhs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Không có lệnh nào phù hợp bộ lọc.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[860px] text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Mã lệnh / Lot</th>
                      <th className="px-3 py-2.5 text-left">Loại sợi / Màu</th>
                      <th className="px-3 py-2.5 text-left">Xưởng Dệt / Nhuộm</th>
                      <th className="px-3 py-2.5 text-right">Mộc / Vải TP</th>
                      <th className="px-3 py-2.5 text-center">Tiến độ 4 khâu</th>
                      <th className="px-3 py-2.5 text-right">Thời gian thực</th>
                      <th className="px-3 py-2.5 text-center">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleLenhs.map((l) => {
                      const pct = stepProgressPct(l.trang_thai);
                      const days = daysSince(l.ngay_tao, nowMs);
                      const isOverdue = l.trang_thai !== "Hoan_thanh" && days > (NGUONG_NGAY[l.trang_thai] || 7);
                      return (
                        <tr key={l.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-900">{l.id}</div>
                            <div className="font-mono text-[11px] font-bold text-violet-700">{l.ma_lo_soi || "—"}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-800">{l.ten_soi || "—"}</div>
                            <div className="text-[11px] text-slate-500">{l.mau_nhuom || "—"}</div>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-slate-600">
                            <div>Dệt: <b className="text-slate-800">{l.ten_ncc_det || "—"}</b></div>
                            <div>Nhuộm: <b className="text-slate-800">{l.ten_ncc_nhuom || "—"}</b></div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                            <div className="font-bold text-blue-700">
                              {(Number(l.so_kg_det_thuc_te) || 0).toLocaleString("vi-VN")} kg mộc
                            </div>
                            {l.so_kg_vai_tp != null && (
                              <div className="font-bold text-emerald-700">
                                → {Number(l.so_kg_vai_tp).toLocaleString("vi-VN")} kg TP
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 min-w-[140px]">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${pct === 100 ? "bg-emerald-500" : isOverdue ? "bg-rose-500" : "bg-teal-600"}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="font-mono font-bold text-[11px] text-slate-700 w-9 text-right">{pct}%</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                            <span className={`font-bold ${isOverdue ? "text-rose-600" : "text-slate-700"}`}>
                              {formatElapsed(l.ngay_tao, nowMs)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_COLOR[l.trang_thai] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
                              {STATUS_LABEL[l.trang_thai] || l.trang_thai}
                            </span>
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
      ) : (
        /* ========== CHẤT LƯỢNG ========== */
        <div className="space-y-4">
          {/* KPI row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Lỗi (&gt;10%)</span>
                <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">Hao hụt cao</span>
              </div>
              <div className="text-2xl font-extrabold tracking-tight tabular-nums text-rose-600 mt-1.5">{loi.length}</div>
              <div className="text-xs text-slate-500 mt-1">lệnh vượt ngưỡng lỗi</div>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Cảnh báo (5-10%)</span>
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">Theo dõi</span>
              </div>
              <div className="text-2xl font-extrabold tracking-tight tabular-nums text-amber-600 mt-1.5">{canhBao.length}</div>
              <div className="text-xs text-slate-500 mt-1">lệnh cần kiểm tra</div>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Đạt chuẩn (≤5%)</span>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Đạt</span>
              </div>
              <div className="text-2xl font-extrabold tracking-tight tabular-nums text-emerald-700 mt-1.5">{dat.length}</div>
              <div className="text-xs text-slate-500 mt-1">lệnh đạt chất lượng</div>
            </div>
          </div>

          {/* TB hao hụt */}
          {chatLuong.length > 0 && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <TrendingUp className="h-4 w-4 text-teal-700" />
                <span>Hao hụt bình quân toàn xưởng</span>
              </div>
              <div className={`text-2xl font-extrabold tracking-tight tabular-nums px-3 py-1 rounded-xl border ${
                avgHaoHut > 10 ? "border-rose-200 bg-rose-50 text-rose-700"
                : avgHaoHut > 5 ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}>
                {avgHaoHut.toFixed(1)}%
              </div>
            </div>
          )}

          {chatLuong.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-sm">
              <Clock className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-semibold text-slate-600">Chưa có lệnh hoàn thành để đánh giá chất lượng.</p>
              <p className="text-xs text-slate-400 mt-1">Hoàn thành lệnh nhuộm để xem báo cáo hao hụt.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {chatLuong.map((l) => {
                const level = l.haoHutPt > 10 ? "rose" : l.haoHutPt > 5 ? "amber" : "emerald";
                const borderLeft = {
                  rose: "border-l-rose-500",
                  amber: "border-l-amber-500",
                  emerald: "border-l-emerald-500",
                };
                const textMap = { rose: "text-rose-600", amber: "text-amber-600", emerald: "text-emerald-700" };
                const boxMap = {
                  rose: "border-rose-200 bg-rose-50",
                  amber: "border-amber-200 bg-amber-50",
                  emerald: "border-emerald-200 bg-emerald-50",
                };
                const badgeMap = { rose: "Lỗi", amber: "Cảnh báo", emerald: "Đạt" };
                const badgeCls = {
                  rose: "bg-rose-50 text-rose-700 border-rose-200",
                  amber: "bg-amber-50 text-amber-700 border-amber-200",
                  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
                };
                return (
                  <div key={l.id} className={`flex items-center justify-between rounded-2xl border border-slate-200/90 border-l-4 ${borderLeft[level]} bg-white p-4 text-xs shadow-sm hover:shadow-md transition-all`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls[level]}`}>
                          {badgeMap[level]}
                        </span>
                        <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{l.id}</span>
                        {l.mau_nhuom && <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-teal-700">{l.mau_nhuom}</span>}
                      </div>
                      <div className="truncate font-semibold text-slate-800">{l.ten_soi || l.ma_lo_soi}</div>
                      <div className="text-slate-500 mt-1 tabular-nums">
                        Đầu vào {l.so_kg_soi.toLocaleString()} kg → TP {(l.so_kg_vai_tp || 0).toLocaleString()} kg
                        · Hao hụt {l.haoHutKg.toFixed(1)} kg
                      </div>
                    </div>
                    <div className={`ml-3 shrink-0 rounded-xl border px-3 py-2 text-right tabular-nums font-extrabold text-base ${boxMap[level]} ${textMap[level]}`}>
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
