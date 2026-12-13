"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { supabase as sb } from "@/lib/supabase/client";
import { Plus, Trash2 } from "lucide-react";
import { useNhaCungCap, thuocNhomSanXuatVai } from "@/lib/data/nha-cung-cap-store";
import { ChungTuUploaderCompact } from "./ChungTuUploaderCompact";
import type { UploadedFile } from "@/components/ui/ImageUploader";
import { DataViewToggle, type ViewMode } from "@/components/DataViewToggle";
import { EntityCardGrid } from "@/components/EntityCard";
import { getFabricSwatchImage } from "@/lib/fabric-swatches";
import { getChiTietGia3Khau } from "@/lib/fabric-cost-breakdown";

// ─── Types ───────────────────────────────────────────────────────────────────
type MainStep = "soi" | "detmoc" | "nhuom" | "khotp";

interface KhoItem {
  sku: string; ten_vt: string; dvt: string; ton_kho: number; loai: string;
  don_gia?: number;      // đơn giá vải (giá bán/tham khảo)
  mau_sac?: string;     // mã màu hex hoặc tên màu
  ton_cay?: number;     // tồn theo cây
  loai_chi_tiet?: string;
  ma_ncc?: string;
  ghi_chu?: string;
  // legacy aliases kept for backward compat
  hex_mau?: string;
  gia_nhuom_mac_dinh?: number;
  mo_ta?: string;
}
interface LenhDN {
  id: string; ma_lo_soi: string; ten_soi: string; so_kg_soi: number;
  so_cay_moc?: number; so_kg_det_thuc_te?: number; gia_det?: number;
  ncc_det_id?: string; ten_ncc_det?: string;
  ncc_nhuom_id?: string; ten_ncc_nhuom?: string;
  gia_soi_binh_quan?: number; tong_chi_phi?: number | null; gia_von_vai?: number | null;
  xuong_det: string; xuong_nhuom: string; mau_nhuom: string;
  so_kg_vai_tp: number | null; trang_thai: string; ghi_chu: string;
  ngay_tao: string; nguoi_tao: string;
  ngay_hoan_thanh_det?: string | null; ngay_xuat_moc?: string | null; ngay_hoan_thanh?: string | null;
}
interface NhuomMau {
  id: string; lenh_id: string; vai_sku: string; ten_mau: string;
  so_kg_du_kien: number; gia_nhuom: number;
  so_kg_thuc_te: number | null; trang_thai: string;
}
interface MauRow { id: string; vaiSku: string; tenMau: string; soCay: string; giaNhuom: string; hexMau: string; xuong: string; }
function safeRandomUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function newMauRow(): MauRow {
  return { id: safeRandomUUID(), vaiSku: "", tenMau: "", soCay: "", giaNhuom: "", hexMau: "#ffffff", xuong: "" };
}
// Đoán màu hex từ tên màu phổ biến
function guessHex(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("trắng") || n.includes("white")) return "#f8f8f8";
  if (n.includes("đen") || n.includes("black")) return "#1a1a1a";
  if (n.includes("đỏ") || n.includes("red"))   return "#e53935";
  if (n.includes("xanh lá") || n.includes("green")) return "#43a047";
  if (n.includes("xanh")) return "#1e88e5";
  if (n.includes("navy")) return "#1a237e";
  if (n.includes("vàng") || n.includes("yellow")) return "#fdd835";
  if (n.includes("cam") || n.includes("orange")) return "#fb8c00";
  if (n.includes("hồng") || n.includes("pink")) return "#f06292";
  if (n.includes("tím") || n.includes("purple")) return "#8e24aa";
  if (n.includes("xám") || n.includes("grey") || n.includes("gray")) return "#757575";
  if (n.includes("be") || n.includes("beige")) return "#d7ccc8";
  if (n.includes("nâu") || n.includes("brown")) return "#795548";
  return "#90a4ae";
}
interface CongNoRow { id: string; lenh_id: string; ncc_id: string; ten_ncc: string; loai: string; so_kg: number; don_gia: number; so_tien: number; so_tien_da_tra: number; trang_thai: string; }

// In phiếu lệnh dệt-nhuộm — dùng chung cho mọi giai đoạn (đang dệt/mộc chờ nhuộm/đang nhuộm/đã hoàn thành)
function fmtDT(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString("vi-VN")} ${d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
}
function fmtPt(hao?: number): string {
  if (hao == null || !isFinite(hao)) return "—";
  return `${hao.toFixed(1)}%`;
}

// ─── Thông tin công ty (cập nhật địa chỉ/MST/SĐT theo thực tế) ───────────────
const CONG_TY = {
  ten: "CÔNG TY TNHH DỆT MAY GIÀU SANG",
  diaChi: "12/39 Đường Xuân Thới Thượng 58C, Ấp 7, Xã Bà Điểm, TP. Hồ Chí Minh",
  mst: "0318507560",
  sdt: "0774480916",
};

// ─── Giá nhuộm GIGATEX theo màu (nguồn: bảng giá 03_Gia_va_ma_mau_vai) ───────
const GIA_NHUOM_GIGATEX: [string, number][] = [
  ["đen bm", 39000], ["xanh đen bm", 39000],
  ["xanh nhớt", 20000], ["cổ vịt", 20000], ["rêu", 20000],
  ["gừng", 20000], ["bò", 20000],
  ["xám chì 066", 19000], ["xám chì", 19000],
  ["xám 81", 17000], ["xám lợt", 17000], ["xám", 17000],
  ["cỏ úa", 16500], ["ca cao", 16500],
  ["kem", 14000], ["trắng", 14000],
];
function lookupGiaGigatex(tenMau: string): number {
  const t = tenMau.toLowerCase().trim();
  for (const [k, v] of GIA_NHUOM_GIGATEX) {
    if (t.includes(k)) return v;
  }
  return 0;
}

function inPhieuLenh(lenh: LenhDN, maus: NhuomMau[] = [], congNo: CongNoRow[] = []) {
  const win = window.open("", "_blank", "width=800,height=600");
  if (!win) return;
  const rows = maus.map((m) => {
    const haoHutMau = m.so_kg_du_kien > 0 && m.so_kg_thuc_te != null
      ? ((m.so_kg_du_kien - m.so_kg_thuc_te) / m.so_kg_du_kien) * 100 : undefined;
    return `
    <tr>
      <td style="padding:6px 8px;border-bottom:1px solid #eee">
        <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${(m as any).ghi_chu || guessHex(m.ten_mau)};border:1px solid #ccc;margin-right:6px;vertical-align:middle"></span>
        ${m.ten_mau} <span style="color:#999;font-size:11px">${m.vai_sku || ""}</span>
      </td>
      <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${m.so_kg_du_kien.toLocaleString()} kg</td>
      <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${m.so_kg_thuc_te?.toLocaleString() ?? "—"} kg</td>
      <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${fmtPt(haoHutMau)}</td>
      <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${m.gia_nhuom.toLocaleString()}đ/kg</td>
      <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${m.so_kg_thuc_te ? (m.so_kg_thuc_te * m.gia_nhuom).toLocaleString() : "—"}đ</td>
    </tr>`;
  }).join("");
  const tongDK = maus.reduce((s, m) => s + m.so_kg_du_kien, 0);
  const tongTP = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0), 0);
  const tongTien = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0) * m.gia_nhuom, 0);
  const chiPhiSoi = lenh.so_kg_soi * (lenh.gia_soi_binh_quan || 0);
  const chiPhiDet = lenh.so_kg_soi * (lenh.gia_det || 0);
  const coGiaVon = lenh.tong_chi_phi != null;

  const haoHutDet = lenh.so_kg_soi > 0 && lenh.so_kg_det_thuc_te != null
    ? ((lenh.so_kg_soi - lenh.so_kg_det_thuc_te) / lenh.so_kg_soi) * 100 : undefined;
  const haoHutNhuomTong = tongDK > 0 && maus.some((m) => m.so_kg_thuc_te != null)
    ? ((tongDK - tongTP) / tongDK) * 100 : undefined;

  const moc = [
    { label: "Tạo lệnh", time: lenh.ngay_tao, done: true },
    { label: "Hoàn thành dệt", time: lenh.ngay_hoan_thanh_det, done: !!lenh.ngay_hoan_thanh_det },
    { label: "Xuất mộc / Bắt đầu nhuộm", time: lenh.ngay_xuat_moc, done: !!lenh.ngay_xuat_moc },
    { label: "Hoàn thành (kết thúc)", time: lenh.ngay_hoan_thanh, done: !!lenh.ngay_hoan_thanh },
  ];
  const mocHtml = moc.map((m) => `
    <div style="flex:1;min-width:140px;padding:8px 10px;border-radius:6px;background:${m.done ? "#f0fdf4" : "#f9f9f9"};border:1px solid ${m.done ? "#bbf7d0" : "#eee"}">
      <div style="font-size:10px;color:#888;margin-bottom:2px">${m.done ? "✅" : "⏳"} ${m.label}</div>
      <div style="font-size:12px;font-weight:bold;color:${m.done ? "#047857" : "#aaa"}">${fmtDT(m.time)}</div>
    </div>`).join("");
  const congNoRows = congNo.map((c) => `
    <tr>
      <td style="padding:6px 8px;border-bottom:1px solid #eee">${c.loai === "Det" ? "Gia công dệt" : "Gia công nhuộm"} — ${c.ten_ncc}</td>
      <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${c.so_tien.toLocaleString()}đ</td>
      <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${c.trang_thai === "DaThanhToan" ? "Đã trả" : c.trang_thai === "DaThanhToanMotPhan" ? "Trả 1 phần" : "Chưa trả"}</td>
    </tr>`).join("");
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Phiếu lệnh ${lenh.id} · ${CONG_TY.ten}</title>
    <style>body{font-family:Arial,sans-serif;padding:24px;font-size:13px}h1{font-size:18px;margin:0 0 4px}
    h2{font-size:13px;margin:18px 0 6px;color:#555}
    table{width:100%;border-collapse:collapse}th{background:#f5f5f5;padding:6px 8px;text-align:left;font-size:12px}
    .meta{display:flex;flex-wrap:wrap;gap:20px 24px;margin:12px 0;padding:12px;background:#f9f9f9;border-radius:4px}
    .meta span{display:flex;flex-direction:column}.meta b{font-size:11px;color:#888;font-weight:normal;margin-bottom:2px}
    .giavon{margin:12px 0;padding:12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:4px;display:flex;justify-content:space-between;align-items:center}
    .giavon b{font-size:20px;color:#047857}
    .badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:bold;color:white;background:${SC[lenh.trang_thai] ? "#7c3aed" : "#888"}}
    .timeline{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
    .haohut{margin:10px 0;padding:10px 12px;background:#fff7ed;border:1px solid #fed7aa;border-radius:4px;display:flex;flex-wrap:wrap;gap:16px;font-size:12px}
    .haohut b{color:#c2410c}
    .footer{margin-top:16px;padding-top:12px;border-top:1px solid #ddd;font-size:11px;color:#888}
    .btn{padding:7px 14px;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold}
    @media print{.no-print{display:none!important}}</style></head><body>
    <div style="border-bottom:2px solid #1e3a5f;padding-bottom:12px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:start">
      <div>
        <div style="font-size:17px;font-weight:bold;color:#1e3a5f;letter-spacing:0.5px">${CONG_TY.ten}</div>
        <div style="font-size:11px;color:#555;margin-top:3px">📍 ${CONG_TY.diaChi}</div>
        <div style="font-size:11px;color:#555">MST: ${CONG_TY.mst}&nbsp;&nbsp;|&nbsp;&nbsp;☎ ${CONG_TY.sdt}</div>
      </div>
      <div class="no-print" style="display:flex;gap:8px">
        <button class="btn" style="background:#6d28d9;color:white" onclick="window.print()">🖨 In phiếu</button>
        <button class="btn" style="background:#0369a1;color:white" onclick="if(typeof navigator.share==='function'){navigator.share({title:'Phiếu lệnh nhuộm ${lenh.id}',text:document.querySelector('.share-text')?.innerText||''}).catch(()=>{})}else{window.print()}">📤 Gửi</button>
      </div>
    </div>
    <div class="share-text">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <div><h1 style="font-size:16px;margin:0 0 2px">Phiếu Lệnh Dệt Nhuộm</h1><div style="color:#888;font-size:11px">${new Date().toLocaleDateString("vi-VN")}</div></div>
    </div>
    <div class="meta">
      <span><b>Mã lệnh</b>${lenh.id}</span>
      <span><b>Trạng thái</b><span class="badge">${SL[lenh.trang_thai] || lenh.trang_thai}</span></span>
      <span><b>Sợi</b>${lenh.ten_soi || lenh.ma_lo_soi}</span>
      <span><b>Kg sợi xuất</b>${lenh.so_kg_soi.toLocaleString()} kg</span>
      <span><b>Mộc</b>${lenh.so_kg_det_thuc_te?.toLocaleString() ?? "?"} kg</span>
      ${lenh.so_cay_moc != null && lenh.so_cay_moc > 0 ? `<span><b>Số cây</b>${lenh.so_cay_moc} cây</span>` : ""}
      <span><b>Vải TP</b>${lenh.so_kg_vai_tp?.toLocaleString() ?? "Chưa có"} kg</span>
      ${lenh.ten_ncc_det ? `<span><b>NCC dệt</b>${lenh.ten_ncc_det}</span>` : lenh.xuong_det ? `<span><b>Xưởng dệt</b>${lenh.xuong_det}</span>` : ""}
      ${lenh.ten_ncc_nhuom ? `<span><b>NCC nhuộm</b>${lenh.ten_ncc_nhuom}</span>` : ""}
    </div>

    <h2>Tiến độ các khâu</h2>
    <div class="timeline">${mocHtml}</div>

    <div class="haohut">
      <span>Hao hụt khâu dệt: <b>${fmtPt(haoHutDet)}</b></span>
      <span>Hao hụt khâu nhuộm (tổng): <b>${fmtPt(haoHutNhuomTong)}</b></span>
    </div>

    <h2>Chi tiết màu nhuộm</h2>
    <table><thead><tr>
      <th>Màu</th><th style="text-align:right">Kg DK</th><th style="text-align:right">Kg TP</th>
      <th style="text-align:right">Hao hụt</th><th style="text-align:right">Giá nhuộm</th><th style="text-align:right">Thành tiền</th>
    </tr></thead><tbody>${rows}</tbody>
    <tfoot><tr>
      <td style="padding:6px 8px;font-weight:bold">Tổng</td>
      <td style="padding:6px 8px;text-align:right;font-weight:bold">${tongDK.toLocaleString()} kg</td>
      <td style="padding:6px 8px;text-align:right;font-weight:bold">${tongTP.toLocaleString()} kg</td>
      <td style="padding:6px 8px;text-align:right;font-weight:bold">${fmtPt(haoHutNhuomTong)}</td>
      <td></td><td style="padding:6px 8px;text-align:right;font-weight:bold">${tongTien.toLocaleString()}đ</td>
    </tr></tfoot></table>

    ${coGiaVon ? `
    <h2>Cấu thành giá vốn (sau hao hụt dệt + nhuộm)</h2>
    <table><tbody>
      <tr><td style="padding:6px 8px;border-bottom:1px solid #eee">Chi phí sợi (${lenh.so_kg_soi.toLocaleString()}kg × ${Math.round(lenh.gia_soi_binh_quan || 0).toLocaleString()}đ)</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${Math.round(chiPhiSoi).toLocaleString()}đ</td></tr>
      <tr><td style="padding:6px 8px;border-bottom:1px solid #eee">Chi phí dệt (${lenh.so_kg_soi.toLocaleString()}kg × ${(lenh.gia_det || 0).toLocaleString()}đ)</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${Math.round(chiPhiDet).toLocaleString()}đ</td></tr>
      <tr><td style="padding:6px 8px;border-bottom:1px solid #eee">Chi phí nhuộm (${tongTP.toLocaleString()}kg, các màu)</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${Math.round(tongTien).toLocaleString()}đ</td></tr>
    </tbody></table>
    <div class="giavon">
      <span>Tổng chi phí: <b style="color:#111">${Math.round(lenh.tong_chi_phi || 0).toLocaleString()}đ</b></span>
      <span>Giá vốn / kg vải TP: <b>${Math.round(lenh.gia_von_vai || 0).toLocaleString()}đ/kg</b></span>
    </div>` : `<p style="color:#999;font-size:12px;margin-top:12px">Giá vốn sẽ tính khi lệnh hoàn thành tất cả màu nhuộm.</p>`}

    ${congNo.length > 0 ? `<h2>Công nợ gia công (tự động ghi khi hoàn thành)</h2>
    <table><thead><tr><th>Khoản</th><th style="text-align:right">Số tiền</th><th style="text-align:right">Trạng thái</th></tr></thead>
    <tbody>${congNoRows}</tbody></table>` : ""}

    <div class="footer">Ngày tạo lệnh: ${new Date(lenh.ngay_tao).toLocaleDateString("vi-VN")} · Người tạo: ${lenh.nguoi_tao}</div>
    </div><!-- end share-text -->
    </body></html>`);
  win.document.close();
}

interface KeHoachSoi {
  id: string; ten_soi: string; loai_soi: string;
  so_kg_du_kien: number; ncc_du_kien: string;
  ngay_du_kien: string; ghi_chu: string; trang_thai: string; nguoi_tao: string;
}
interface SoiRow {
  id: string; loaiSoi: string; maLoSoi: string;
  soThung: number; kgMoiThung: number; soKg: number; donGia: number; vat: number;
}
function newSoiRow(): SoiRow {
  return { id: safeRandomUUID(), loaiSoi: "", maLoSoi: "", soThung: 0, kgMoiThung: 0, soKg: 0, donGia: 0, vat: 8 };
}
function uid() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`; }

// ─── Constants ────────────────────────────────────────────────────────────────
const SL: Record<string, string> = {
  Dang_det: "Đang dệt", Da_det: "Đã dệt (mộc)", Dang_nhuom: "Đang nhuộm", Hoan_thanh: "Hoàn thành",
};
const SC: Record<string, string> = {
  Dang_det: "bg-cyan-50 text-cyan-800 border-cyan-200",
  Da_det: "bg-amber-50 text-amber-800 border-amber-200",
  Dang_nhuom: "bg-rose-50 text-rose-700 border-rose-200",
  Hoan_thanh: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

const MAIN_STEPS: { k: MainStep; num: string; l: string; sub: string }[] = [
  { k: "soi",    num: "01", l: "Sợi",        sub: "Nhập & tồn sợi"   },
  { k: "detmoc", num: "02", l: "Dệt mộc",    sub: "Lệnh dệt & mộc"   },
  { k: "nhuom",  num: "03", l: "Nhuộm vải",  sub: "Mẻ nhuộm & màu"   },
  { k: "khotp",  num: "04", l: "Kho vải TP", sub: "Thành phẩm & lỗi" },
];

// ─── Shared helpers ───────────────────────────────────────────────────────────
function SubTabs<T extends string>({ tabs, active, onSelect, activeClass }: {
  tabs: { k: T; l: string }[]; active: T; onSelect: (k: T) => void; activeClass: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap sm:flex-nowrap gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xs">
      {tabs.map(({ k, l }) => (
        <button key={k as string} onClick={() => onSelect(k)}
          className={`flex-1 rounded-xl py-2 px-3 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            active === k
              ? `bg-teal-700 text-white shadow-sm ${activeClass ? "" : ""}`
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Inp({ l, v, on, type = "text" }: { l: string; v: string | number; on: (v: string) => void; type?: string }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {l}
      <input type={type} value={v} onChange={(e) => on(e.target.value)}
        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
    </label>
  );
}

function Badge({ status }: { status: string }) {
  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${SC[status] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
      {SL[status] || status}
    </span>
  );
}

// Lịch sử lệnh đã đi qua khâu này (nay đang ở khâu sau) — để không mất dấu vết khi lệnh tiến tiếp
function LichSuLenh({ lenhs, mauMap, congNoMap, onRefresh }: {
  lenhs: LenhDN[];
  mauMap?: Record<string, NhuomMau[]>;
  congNoMap?: Record<string, CongNoRow[]>;
  onRefresh?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [editing, setEditing] = useState<LenhDN | null>(null);
  const [editForm, setEditForm] = useState<{ ghi_chu: string; trang_thai: string; so_cay_moc: string; so_kg_det_thuc_te: string }>({ ghi_chu: "", trang_thai: "", so_cay_moc: "", so_kg_det_thuc_te: "" });
  const [saving, setSaving] = useState(false);

  if (lenhs.length === 0) return null;
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;
  const viewMaus = viewing ? (mauMap?.[viewing] || []) : [];
  const viewCongNo = viewing ? (congNoMap?.[viewing] || []) : [];

  const openEdit = (lenh: LenhDN) => {
    setEditing(lenh);
    setEditForm({
      ghi_chu: lenh.ghi_chu || "",
      trang_thai: lenh.trang_thai,
      so_cay_moc: lenh.so_cay_moc != null ? String(lenh.so_cay_moc) : "",
      so_kg_det_thuc_te: lenh.so_kg_det_thuc_te != null ? String(lenh.so_kg_det_thuc_te) : "",
    });
  };

  const saveEdit = async () => {
    if (!sb || !editing) return;
    setSaving(true);
    const patch: Record<string, unknown> = { ghi_chu: editForm.ghi_chu.trim(), trang_thai: editForm.trang_thai };
    if (editForm.so_cay_moc !== "") patch.so_cay_moc = Number(editForm.so_cay_moc);
    if (editForm.so_kg_det_thuc_te !== "") patch.so_kg_det_thuc_te = Number(editForm.so_kg_det_thuc_te);
    const { error } = await sb.from("lenh_det_nhuom").update(patch).eq("id", editing.id);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Đã cập nhật ${editing.id}`);
    setEditing(null);
    onRefresh?.();
  };

  const deleteLenh = async (lenh: LenhDN) => {
    if (!sb) return;
    if (!window.confirm(`Xóa lệnh ${lenh.id}?\n\nThao tác này không thể hoàn tác. Các màu nhuộm liên quan cũng bị xóa.`)) return;
    // Xóa child trước (lenh_nhuom_mau)
    await sb.from("lenh_nhuom_mau").delete().eq("lenh_id", lenh.id);
    const { error } = await sb.from("lenh_det_nhuom").delete().eq("id", lenh.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`Đã xóa lệnh ${lenh.id}`);
    onRefresh?.();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60">
      <button onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold text-slate-500 hover:text-slate-700">
        <span>🕘 Lịch sử đã qua khâu này ({lenhs.length})</span>
        <span>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-2 border-t border-slate-200 p-2 md:grid-cols-2">
          {lenhs.map((lenh) => (
            <div key={lenh.id} className="rounded-lg border border-slate-100 bg-white p-2.5 text-xs">
              <div className="mb-1 flex items-center gap-2">
                <span className="font-mono font-bold text-slate-700">{lenh.id}</span>
                <Badge status={lenh.trang_thai} />
              </div>
              <div className="mb-2 text-slate-500">
                {lenh.ten_soi || lenh.ma_lo_soi}
                {lenh.mau_nhuom && <span> · {lenh.mau_nhuom}</span>}
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setViewing(lenh.id)}
                  className="flex-1 rounded border border-emerald-200 bg-white px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50">
                  Xem
                </button>
                <button onClick={() => openEdit(lenh)}
                  className="rounded border border-sky-200 bg-white px-2 py-1 text-[10px] font-semibold text-sky-700 hover:bg-sky-50">
                  ✏️ Sửa
                </button>
                <button onClick={() => deleteLenh(lenh)}
                  className="rounded border border-red-200 bg-white px-2 py-1 text-[10px] font-semibold text-red-600 hover:bg-red-50">
                  🗑️
                </button>
                <button onClick={() => inPhieuLenh(lenh, mauMap?.[lenh.id] || [], congNoMap?.[lenh.id] || [])}
                  className="rounded border border-violet-200 bg-white px-2 py-1 text-[10px] font-semibold text-violet-700 hover:bg-violet-50">
                  🖨 In phiếu
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {viewLenh && (
        <LenhDetailModal title={`${viewLenh.id} — Chi tiết lệnh`} onClose={() => setViewing(null)}>
          <LenhDetailContent lenh={viewLenh} maus={viewMaus} congNo={viewCongNo} />
        </LenhDetailModal>
      )}
      {/* Modal Sửa lệnh */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="mb-4 font-bold text-sky-700">✏️ Sửa lệnh {editing.id}</h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Trạng thái</label>
                  <select value={editForm.trang_thai}
                    onChange={(e) => setEditForm((p) => ({ ...p, trang_thai: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base bg-white focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100">
                    <option value="Dang_det">Đang dệt</option>
                    <option value="Da_det">Đã dệt (mộc chờ nhuộm)</option>
                    <option value="Dang_nhuom">Đang nhuộm</option>
                    <option value="Hoan_thanh">Hoàn thành</option>
                    <option value="Huy">Huỷ</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Số cây mộc</label>
                  <input type="number" min={0} value={editForm.so_cay_moc}
                    onChange={(e) => setEditForm((p) => ({ ...p, so_cay_moc: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100" />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-600">Vải mộc thực tế (kg)</label>
                <input type="number" min={0} value={editForm.so_kg_det_thuc_te}
                  onChange={(e) => setEditForm((p) => ({ ...p, so_kg_det_thuc_te: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-600">Ghi chú</label>
                <input value={editForm.ghi_chu}
                  onChange={(e) => setEditForm((p) => ({ ...p, ghi_chu: e.target.value }))}
                  placeholder="Ghi chú thêm..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100" />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-300 px-4 py-3 text-sm hover:bg-slate-50">Huỷ</button>
              <button disabled={saving} onClick={saveEdit}
                className="rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-50">
                {saving ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Modal hien chi tiet lenh thanh 1 man rieng (khong de inline day layout)
function LenhDetailModal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-5xl rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-bold text-emerald-700">{title}</h3>
          <button onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            ✕ Đóng
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Thông tin hiển thị theo đúng khâu lệnh đã đi qua: Dang_det -> chỉ Lô sợi;
// Da_det trở lên -> thêm Thông tin dệt; Dang_nhuom/Hoan_thanh -> thêm Thông tin nhuộm.
function lenhInfoBoxes(lenh: LenhDN, maus: NhuomMau[]) {
  const showDet = lenh.trang_thai !== "Dang_det";
  const showNhuom = lenh.trang_thai === "Dang_nhuom" || lenh.trang_thai === "Hoan_thanh";
  const tongDK = maus.reduce((s, m) => s + m.so_kg_du_kien, 0);
  const tongTP = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0), 0);
  const chiPhiNhuom = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0) * m.gia_nhuom, 0);
  const haoHutNhuom = tongDK > 0 && maus.some((m) => m.so_kg_thuc_te != null) ? ((tongDK - tongTP) / tongDK) * 100 : null;
  const cols = 1 + (showDet ? 1 : 0) + (showNhuom ? 1 : 0);

  return (
    <div className={`grid grid-cols-1 gap-2 ${cols >= 3 ? "md:grid-cols-3" : cols === 2 ? "md:grid-cols-2" : ""}`}>
      <div className="rounded-lg border border-violet-100 bg-violet-50/40 p-2.5 text-xs">
        <div className="mb-1 text-[10px] font-bold text-violet-700">🧶 Lô sợi</div>
        <div className="space-y-0.5 text-slate-600">
          <div>Mã lô: <b className="font-mono text-slate-800">{lenh.ma_lo_soi}</b></div>
          <div>Loại sợi: <b className="text-slate-800">{lenh.ten_soi}</b></div>
          <div>Kg sợi xuất: <b className="text-slate-800">{lenh.so_kg_soi.toLocaleString()}kg</b></div>
          <div>Giá sợi bình quân: <b className="text-slate-800">{Math.round(lenh.gia_soi_binh_quan || 0).toLocaleString()}đ/kg</b></div>
          {!!lenh.gia_soi_binh_quan && (
            <div>Chi phí sợi: <b className="text-violet-700">{Math.round(lenh.so_kg_soi * lenh.gia_soi_binh_quan).toLocaleString()}đ</b></div>
          )}
        </div>
      </div>
      {showDet && (
        <div className="rounded-lg border border-blue-100 bg-blue-50/40 p-2.5 text-xs">
          <div className="mb-1 text-[10px] font-bold text-blue-700">🏭 Thông tin dệt</div>
          <div className="space-y-0.5 text-slate-600">
            <div>{lenh.ten_ncc_det ? "NCC dệt" : "Xưởng dệt"}: <b className="text-slate-800">{lenh.ten_ncc_det || lenh.xuong_det || "—"}</b></div>
            <div>Kg mộc thực tế: <b className="text-slate-800">{lenh.so_kg_det_thuc_te?.toLocaleString() ?? "?"}kg</b></div>
            {lenh.so_kg_det_thuc_te != null && lenh.so_kg_soi > 0 && (
              <div>Hao hụt dệt: <b className="text-amber-700">{(((lenh.so_kg_soi - lenh.so_kg_det_thuc_te) / lenh.so_kg_soi) * 100).toFixed(1)}%</b></div>
            )}
            {lenh.so_cay_moc != null && lenh.so_cay_moc > 0 && <div>Số cây: <b className="text-slate-800">{lenh.so_cay_moc} cây</b></div>}
            <div>Giá dệt: <b className="text-slate-800">{(lenh.gia_det || 0).toLocaleString()}đ/kg</b></div>
            {!!lenh.gia_det && (
              <div>Chi phí dệt: <b className="text-blue-700">{Math.round(lenh.so_kg_soi * lenh.gia_det).toLocaleString()}đ</b></div>
            )}
          </div>
        </div>
      )}
      {showNhuom && (
        <div className="rounded-lg border border-rose-100 bg-rose-50/40 p-2.5 text-xs">
          <div className="mb-1 text-[10px] font-bold text-rose-700">🎨 Thông tin nhuộm</div>
          <div className="space-y-0.5 text-slate-600">
            <div>NCC nhuộm: <b className="text-slate-800">{lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "—"}</b></div>
            <div>Tổng kg dự kiến: <b className="text-slate-800">{tongDK.toLocaleString()}kg</b></div>
            <div>Tổng kg TP: <b className="text-slate-800">{tongTP.toLocaleString()}kg</b></div>
            {haoHutNhuom != null && <div>Hao hụt nhuộm: <b className="text-amber-700">{haoHutNhuom.toFixed(1)}%</b></div>}
            {chiPhiNhuom > 0 && <div>Chi phí nhuộm: <b className="text-rose-700">{Math.round(chiPhiNhuom).toLocaleString()}đ</b></div>}
          </div>
        </div>
      )}
    </div>
  );
}

function lenhMauTable(maus: NhuomMau[]) {
  if (maus.length === 0) return null;
  const tongDK = maus.reduce((s, m) => s + m.so_kg_du_kien, 0);
  const tongTP = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0), 0);
  const tongTien = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0) * m.gia_nhuom, 0);
  const haoHutTong = tongDK > 0 && maus.some((m) => m.so_kg_thuc_te != null) ? ((tongDK - tongTP) / tongDK) * 100 : null;
  return (
    <div className="rounded-lg border border-emerald-100 bg-white overflow-hidden text-xs">
      <div className="grid grid-cols-6 gap-0 text-[10px] font-bold text-slate-500 bg-slate-50 px-2.5 py-1.5 border-b border-slate-100">
        <span>Màu</span><span className="text-right">Kg DK</span><span className="text-right">Kg TP</span>
        <span className="text-right">Hao hụt</span><span className="text-right">Giá nhuộm</span><span className="text-right">Thành tiền</span>
      </div>
      {maus.map((m) => {
        const haoHutM = m.so_kg_du_kien > 0 && m.so_kg_thuc_te != null ? ((m.so_kg_du_kien - m.so_kg_thuc_te) / m.so_kg_du_kien) * 100 : null;
        return (
          <div key={m.id} className="grid grid-cols-6 gap-0 px-2.5 py-1.5 border-b border-slate-50 last:border-0">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-4 w-4 rounded-full border border-slate-200 shrink-0"
                style={{ backgroundColor: (m as any).ghi_chu || guessHex(m.ten_mau) }} />
              {m.ten_mau}
            </div>
            <span className="text-right text-slate-500">{m.so_kg_du_kien.toLocaleString()}</span>
            <span className="text-right font-semibold text-emerald-700">{m.so_kg_thuc_te?.toLocaleString() ?? "—"}</span>
            <span className="text-right text-amber-700">{haoHutM != null ? `${haoHutM.toFixed(1)}%` : "—"}</span>
            <span className="text-right text-slate-500">{m.gia_nhuom.toLocaleString()}đ</span>
            <span className="text-right font-semibold">{m.so_kg_thuc_te ? (m.so_kg_thuc_te * m.gia_nhuom).toLocaleString() : "—"}đ</span>
          </div>
        );
      })}
      <div className="grid grid-cols-6 gap-0 px-2.5 py-1.5 font-bold bg-emerald-50 border-t border-emerald-100">
        <span>Tổng</span>
        <span className="text-right text-emerald-700">{tongDK.toLocaleString()} kg</span>
        <span className="text-right text-emerald-700">{tongTP.toLocaleString()} kg</span>
        <span className="text-right text-amber-700">{haoHutTong != null ? `${haoHutTong.toFixed(1)}%` : "—"}</span>
        <span></span>
        <span className="text-right text-emerald-700">{tongTien.toLocaleString()}đ</span>
      </div>
    </div>
  );
}

function lenhGiaVonBox(lenh: LenhDN) {
  if (lenh.tong_chi_phi == null) return null;
  return (
    <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs">
      <span className="text-amber-800">Tổng chi phí (sợi + dệt + nhuộm, sau hao hụt)</span>
      <div className="text-right">
        <div className="font-bold text-amber-800">{Math.round(lenh.tong_chi_phi).toLocaleString()}đ</div>
        <div className="text-[10px] text-amber-600">{Math.round(lenh.gia_von_vai || 0).toLocaleString()}đ/kg vải TP</div>
      </div>
    </div>
  );
}

function lenhCongNoBox(congNo: CongNoRow[]) {
  if (congNo.length === 0) return null;
  return (
    <div className="rounded-lg border border-blue-100 bg-blue-50/40 overflow-hidden text-xs">
      <div className="px-2.5 py-1.5 text-[10px] font-bold text-blue-700 bg-blue-50 border-b border-blue-100">
        Công nợ gia công (tự động)
      </div>
      {congNo.map((c) => (
        <div key={c.id} className="flex items-center justify-between px-2.5 py-1.5 border-b border-blue-50 last:border-0">
          <span>{c.loai === "Det" ? "🧵 Dệt" : "🎨 Nhuộm"} — <b>{c.ten_ncc}</b></span>
          <div className="flex items-center gap-2">
            <b>{c.so_tien.toLocaleString()}đ</b>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${c.trang_thai === "DaThanhToan" ? "bg-emerald-500" : c.trang_thai === "DaThanhToanMotPhan" ? "bg-amber-500" : "bg-rose-500"}`}>
              {c.trang_thai === "DaThanhToan" ? "Đã trả" : c.trang_thai === "DaThanhToanMotPhan" ? "Trả 1 phần" : "Chưa trả"}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

// Noi dung chi tiet day du cho modal Xem — dung chung cho moi danh sach (lich su, dang det, cho nhuom, dang nhuom, hoan thanh)
function LenhDetailContent({ lenh, maus, congNo }: { lenh: LenhDN; maus: NhuomMau[]; congNo: CongNoRow[] }) {
  return (
    <div className="space-y-2">
      {lenhInfoBoxes(lenh, maus)}
      {lenhMauTable(maus)}
      {lenhGiaVonBox(lenh)}
      {lenhCongNoBox(congNo)}
      <div className="flex justify-end">
        <button onClick={() => inPhieuLenh(lenh, maus, congNo)}
          className="rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50">
          🖨 In phiếu
        </button>
      </div>
    </div>
  );
}

function LenhRow({ lenh, maus, onView, children }: { lenh: LenhDN; maus?: NhuomMau[]; onView?: () => void; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 text-xs shadow-sm hover:border-teal-400 hover:shadow-md transition-all">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="tabular-nums font-bold text-xs bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{lenh.id}</span>
          <span className="font-semibold text-slate-700">{lenh.ten_soi || lenh.ma_lo_soi}</span>
          {lenh.mau_nhuom && <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-teal-700">{lenh.mau_nhuom}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge status={lenh.trang_thai} />
          {onView && (
            <button onClick={onView}
              className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100">
              Xem
            </button>
          )}
          <button onClick={() => inPhieuLenh(lenh, maus || [])}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-white">
            🖨 In phiếu
          </button>
        </div>
      </div>
      <div className="text-slate-500 font-medium">
        Sợi: <b className="text-slate-700">{lenh.so_kg_soi.toLocaleString()} kg</b>
        {lenh.xuong_det && ` · Dệt: ${lenh.xuong_det}`}
        {lenh.xuong_nhuom && ` · Nhuộm: ${lenh.xuong_nhuom}`}
        {lenh.so_kg_vai_tp != null && ` · Vải TP: ${lenh.so_kg_vai_tp.toLocaleString()} kg`}
      </div>
      {children}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export function FlowSimple({ user, initialStep }: { user: any; initialStep?: MainStep }) {
  const defaultStep: MainStep = initialStep || (user?.role === "supplier" ? "detmoc" : "soi");
  const [step, setStep] = useState<MainStep>(defaultStep);

  useEffect(() => {
    if (initialStep) {
      setStep(initialStep);
    } else if (user?.role === "supplier") {
      setStep("detmoc");
    }
  }, [initialStep, user?.role]);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm sm:text-base font-bold text-slate-800">4 Khâu Quy Trình Sản Xuất Vải</h3>
          <span className="text-[11px] font-semibold text-teal-700 hidden sm:inline">Chọn từng khâu để thao tác</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {MAIN_STEPS.map(({ k, num, l, sub }) => {
            const active = step === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setStep(k)}
                className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-teal-700 to-cyan-700 text-white border-teal-700 shadow-md"
                    : "bg-slate-50/70 border-slate-200/90 text-slate-700 hover:bg-white hover:border-teal-400"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`tabular-nums text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    active ? "bg-white/20 text-white" : "bg-teal-50 text-teal-700 border border-teal-200"
                  }`}>
                    Bước {num}
                  </span>
                </div>
                <div className="mt-2 text-sm sm:text-base font-black">{l}</div>
                <div className={`text-[11px] mt-0.5 ${active ? "text-teal-100" : "text-slate-500"}`}>{sub}</div>
              </button>
            );
          })}
        </div>
      </div>
      {step === "soi"    && <SoiPanel    user={user} />}
      {step === "detmoc" && <DetMocPanel user={user} />}
      {step === "nhuom"  && <NhuomPanel  user={user} />}
      {step === "khotp"  && <KhoTPPanel />}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. SỢI PANEL
// ═══════════════════════════════════════════════════════════════════════════════
function SoiPanel({ user }: { user: any }) {
  const [sub, setSub] = useState<"danhap" | "kehoach">("danhap");
  return (
    <div>
      <SubTabs
        tabs={[{ k: "danhap" as const, l: "🧵 Sợi đã nhập" }, { k: "kehoach" as const, l: "📋 Kế hoạch sợi" }]}
        active={sub} onSelect={setSub} activeClass="text-blue-700"
      />
      {sub === "danhap"  && <SoiNhapKho  user={user} />}
      {sub === "kehoach" && <SoiKeHoach  user={user} />}
    </div>
  );
}

function SoiNhapKho({ user }: { user: any }) {
  const { list: danhBa } = useNhaCungCap();
  const nccs = useMemo(() => danhBa.filter((n) => thuocNhomSanXuatVai(n, "soi")), [danhBa]);

  const [kho, setKho] = useState<KhoItem[]>([]);
  const [lichSuSoi, setLichSuSoi] = useState<Array<{
    id: string;
    ngay: string;
    loai: string;
    ma_vt: string;
    ten_vt: string;
    so_luong: number;
    don_vi: string;
    don_gia: number;
    thanh_tien: number;
    nguoi_thuc_hien?: string;
    ghi_chu?: string;
  }>>([]);
  const [nccId, setNccId] = useState("");
  const [danhSachSoi, setDanhSachSoi] = useState<SoiRow[]>([newSoiRow()]);
  const [anhChungTu, setAnhChungTu] = useState<UploadedFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [khoModal, setKhoModal] = useState<{ open: boolean; mode: "add"|"edit"; item: Partial<KhoItem> }>({ open: false, mode: "add", item: {} });

  const load = useCallback(async () => {
    if (!sb) return;
    const [khoRes, gdRes] = await Promise.all([
      sb.from("kho").select("*").eq("loai", "Soi").order("ten_vt"),
      sb.from("giao_dich_kho").select("*").eq("loai_kho", "Soi").order("ngay", { ascending: false }).limit(200),
    ]);
    setKho(khoRes.data || []);
    setLichSuSoi(gdRes.data || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const saveKho = async () => {
    if (!sb) return;
    const { item, mode } = khoModal;
    if (!item.sku?.trim() || !item.ten_vt?.trim()) { toast.error("Nhập SKU và tên sợi"); return; }
    const payload = { ten_vt: item.ten_vt.trim(), dvt: item.dvt || "kg", ton_kho: Number(item.ton_kho) || 0, don_gia: Number(item.don_gia) || 0, loai: "Soi" };
    const { error } = mode === "add"
      ? await sb.from("kho").insert({ sku: item.sku.trim().toUpperCase(), ...payload })
      : await sb.from("kho").update(payload).eq("sku", item.sku);
    if (error) { toast.error(error.message); return; }
    toast.success(mode === "add" ? "Đã thêm vào kho" : "Đã cập nhật");
    setKhoModal({ open: false, mode: "add", item: {} });
    await load();
  };

  const deleteKho = async (sku: string) => {
    if (!sb || !window.confirm(`Xóa sợi "${sku}" khỏi kho?`)) return;
    const { error } = await sb.from("kho").delete().eq("sku", sku);
    if (error) { toast.error(error.message); return; }
    toast.success("Đã xóa");
    await load();
  };
  useEffect(() => { if (!nccId && nccs[0]) setNccId(nccs[0].id); }, [nccId, nccs]);

  const capNhatSoi = (id: string, patch: Partial<SoiRow>) =>
    setDanhSachSoi((prev) => prev.map((s) => s.id === id ? { ...s, ...patch } : s));

  const tongKgSoi = danhSachSoi.reduce((sum, s) => sum + s.soKg, 0);
  const chiSoi    = danhSachSoi.reduce((sum, s) => sum + s.soKg * s.donGia, 0);
  const vatSoi    = danhSachSoi.reduce((sum, s) => sum + s.soKg * s.donGia * s.vat / 100, 0);

  const nhapKho = async () => {
    if (!sb) { toast.error("Supabase chưa cấu hình"); return; }
    if (danhSachSoi.some((s) => !s.loaiSoi || !s.maLoSoi || s.soKg <= 0)) {
      toast.error("Nhập đầy đủ Loại sợi, Mã lô và Số kg"); return;
    }
    setLoading(true);
    const ncc = nccs.find((n) => n.id === nccId);
    for (const soi of danhSachSoi) {
      const donGiaCoVat = soi.donGia * (1 + soi.vat / 100);
      const noteParts = [
        ncc ? `NCC: ${ncc.ten_ncc}` : "",
        soi.soThung > 0 && soi.kgMoiThung > 0 ? `${soi.soThung} thùng × ${soi.kgMoiThung}kg` : "",
        soi.vat > 0 ? `VAT ${soi.vat}%` : "",
      ].filter(Boolean);
      const { error } = await sb.from("giao_dich_kho").insert({
        id: `GD-${uid()}`, ngay: new Date().toISOString(), loai: "NHAP", loai_kho: "Soi",
        ma_vt: soi.maLoSoi, ten_vt: `Sợi ${soi.loaiSoi}`,
        so_luong: soi.soKg, don_vi: "kg",
        don_gia: donGiaCoVat, thanh_tien: donGiaCoVat * soi.soKg,
        nguoi_thuc_hien: user?.email || "system",
        ghi_chu: noteParts.join(" | "),
      });
      if (error) { toast.error(error.message); setLoading(false); return; }
      const { data: existing, error: selErr } = await sb.from("kho").select("ton_kho,don_gia").eq("sku", soi.maLoSoi).maybeSingle();
      if (selErr) { toast.error(`Lỗi đọc kho: ${selErr.message}`); setLoading(false); return; }
      // Giá bình quân gia quyền theo kg (dùng để tính giá vốn vải khi hoàn thành)
      const tonCu = existing?.ton_kho || 0;
      const giaCu = existing?.don_gia || 0;
      const tonMoi = tonCu + soi.soKg;
      const giaBinhQuan = tonMoi > 0 ? (tonCu * giaCu + soi.soKg * donGiaCoVat) / tonMoi : donGiaCoVat;
      const khoOp = existing
        ? await sb.from("kho").update({ ton_kho: tonMoi, don_gia: giaBinhQuan }).eq("sku", soi.maLoSoi)
        : await sb.from("kho").insert({ sku: soi.maLoSoi, ten_vt: `Sợi ${soi.loaiSoi}`, dvt: "kg", ton_kho: soi.soKg, loai: "Soi", don_gia: donGiaCoVat });
      if (khoOp.error) { toast.error(`Lỗi cập nhật kho: ${khoOp.error.message}`); setLoading(false); return; }
    }
    toast.success(`Đã nhập ${tongKgSoi.toLocaleString()}kg sợi vào kho`);
    setDanhSachSoi([newSoiRow()]); setAnhChungTu([]);
    await load(); setLoading(false);
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="mb-3.5 flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <span className="flex h-6 w-6 items-center justify-center rounded-xl bg-teal-700 text-xs font-bold text-white">1</span>
            SỢI + NHÀ CUNG CẤP
          </h3>
          <button onClick={() => setDanhSachSoi((p) => [...p, newSoiRow()])}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-800 transition">
            <Plus className="h-4 w-4" /> THÊM SỢI MỚI
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-sm font-semibold text-slate-700">Nhà cung cấp sợi</label>
            <select value={nccId} onChange={(e) => setNccId(e.target.value)} disabled={nccs.length === 0}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base font-semibold bg-white disabled:opacity-60 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100">
              {nccs.length === 0 && <option value="">Chưa có NCC sợi</option>}
              {nccs.map((n) => <option key={n.id} value={n.id}>{n.ten_ncc} ({n.ma_ncc})</option>)}
            </select>
          </div>

          {danhSachSoi.map((soi, idx) => {
            const thanhTien = soi.soKg * soi.donGia;
            const vatTien   = thanhTien * soi.vat / 100;
            return (
              <div key={soi.id} className="rounded-xl border border-blue-200 bg-white/70 p-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-700">Loại sợi {idx + 1}</span>
                  <button onClick={() => setDanhSachSoi((p) => p.filter((s) => s.id !== soi.id))}
                    disabled={danhSachSoi.length === 1}
                    className="rounded p-1 text-rose-600 disabled:cursor-not-allowed disabled:opacity-30">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                  <div className="col-span-2 md:col-span-2">
                    <label className="block text-xs font-bold text-blue-900">Loại sợi
                      <input value={soi.loaiSoi} onChange={(e) => capNhatSoi(soi.id, { loaiSoi: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                    </label>
                  </div>
                  <label className="block text-xs font-bold text-blue-900">Mã lô
                    <input value={soi.maLoSoi} onChange={(e) => capNhatSoi(soi.id, { maLoSoi: e.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                  </label>
                  <label className="block text-xs font-bold text-blue-900">Số thùng
                    <input type="number" value={soi.soThung} onChange={(e) => {
                      const soThung = Number(e.target.value);
                      capNhatSoi(soi.id, { soThung, soKg: soThung > 0 && soi.kgMoiThung > 0 ? soThung * soi.kgMoiThung : soi.soKg });
                    }} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                  </label>
                  <label className="block text-xs font-bold text-blue-900">Kg/thùng
                    <input type="number" value={soi.kgMoiThung} onChange={(e) => {
                      const kg = Number(e.target.value);
                      capNhatSoi(soi.id, { kgMoiThung: kg, soKg: soi.soThung > 0 && kg > 0 ? soi.soThung * kg : soi.soKg });
                    }} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                  </label>
                  <label className="block text-xs font-bold text-blue-900">Số kg
                    <input type="number" value={soi.soKg} onChange={(e) => capNhatSoi(soi.id, { soKg: Number(e.target.value) })}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                  </label>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="block text-xs font-bold text-blue-900">Đơn giá (đ/kg)
                    <input type="number" value={soi.donGia} onChange={(e) => capNhatSoi(soi.id, { donGia: Number(e.target.value) })}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
                  </label>
                  <div className="flex items-end gap-2">
                    <label className="text-[11px] font-bold text-blue-900">% VAT
                      <input type="number" min={0} max={100} value={soi.vat}
                        onChange={(e) => capNhatSoi(soi.id, { vat: Number(e.target.value) })}
                        className="mt-1 w-16 rounded border-2 border-blue-400 bg-blue-50/40 px-2 py-2 text-center text-sm font-black text-blue-950" />
                    </label>
                    <div className="flex-1 rounded-lg border border-blue-200 bg-blue-50/80 px-3 py-2 text-xs text-blue-950">
                      Tiền: <b>{thanhTien.toLocaleString("vi-VN")}đ</b>
                      {soi.vat > 0 && <> · VAT: <b className="text-amber-700">+{Math.round(vatTien).toLocaleString("vi-VN")}đ</b></>}
                      {soi.vat > 0 && <> · Tổng: <b>{Math.round(thanhTien + vatTien).toLocaleString("vi-VN")}đ</b></>}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <ChungTuUploaderCompact
              files={anhChungTu} onChange={setAnhChungTu}
              title="Ảnh chứng từ giao sợi" subTitle="Phiếu giao sợi, biên bản bàn giao"
              themeColor="blue" compact
            />
            <div className="shrink-0 rounded-xl bg-teal-700 px-3.5 py-2 text-right text-white shadow-sm">
              <div className="text-[10px] text-teal-100">Tổng {tongKgSoi.toLocaleString("vi-VN")} kg sợi</div>
              <div className="text-sm font-black">Tiền: {chiSoi.toLocaleString("vi-VN")}đ</div>
              {vatSoi > 0 && <div className="text-xs text-teal-100">Tổng + VAT: {Math.round(chiSoi + vatSoi).toLocaleString("vi-VN")}đ</div>}
            </div>
          </div>
          <button disabled={loading} onClick={nhapKho}
            className="w-full rounded-xl bg-teal-700 hover:bg-teal-800 py-2.5 font-bold text-white shadow-sm disabled:opacity-50 transition">
            {loading ? "Đang nhập kho..." : "✓ Xác nhận nhập kho sợi"}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-bold text-teal-800">🧵 Tồn kho sợi ({kho.length} loại)</h3>
          <div className="flex items-center gap-2">
            <button onClick={() => setKhoModal({ open: true, mode: "add", item: { dvt: "kg" } })}
              className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800">
              <Plus className="h-3.5 w-3.5" /> Thêm
            </button>
            <DataViewToggle onChange={setViewMode} />
          </div>
        </div>
        {(() => {
          const statsBySku = new Map<string, {
            tongNhapKg: number;
            tongXuatKg: number;
            tongTienNhap: number;
            soDon: number;
            ncc: string;
            ngayGanNhat: string;
            nguoiNhap: string;
            ghiChuGanNhat: string;
          }>();
          for (const tx of lichSuSoi) {
            const key = String(tx.ma_vt || "").trim().toUpperCase();
            if (!key) continue;
            const prev = statsBySku.get(key) || {
              tongNhapKg: 0,
              tongXuatKg: 0,
              tongTienNhap: 0,
              soDon: 0,
              ncc: "",
              ngayGanNhat: "",
              nguoiNhap: "",
              ghiChuGanNhat: "",
            };
            const sl = Number(tx.so_luong) || 0;
            const tt = Number(tx.thanh_tien) || 0;
            if (String(tx.loai).toUpperCase() === "NHAP") {
              prev.tongNhapKg += sl;
              prev.tongTienNhap += tt;
              prev.soDon += 1;
            } else {
              prev.tongXuatKg += sl;
            }
            if (!prev.ngayGanNhat || (tx.ngay && tx.ngay > prev.ngayGanNhat)) {
              prev.ngayGanNhat = tx.ngay || "";
              prev.nguoiNhap = tx.nguoi_thuc_hien || "";
              prev.ghiChuGanNhat = tx.ghi_chu || "";
              const m = String(tx.ghi_chu || "").match(/NCC:\s*([^|]+)/i);
              if (m?.[1]) prev.ncc = m[1].trim();
            }
            statsBySku.set(key, prev);
          }

          if (kho.length === 0) {
            return <p className="py-3 text-center text-xs opacity-60">Chưa có sợi trong kho.</p>;
          }

          if (viewMode === "card") {
            return (
              <EntityCardGrid cols={4}>
                {kho.map((item) => {
                  const st = statsBySku.get(String(item.sku || "").trim().toUpperCase());
                  return (
                    <div key={item.sku} className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:shadow-md hover:border-teal-400 transition-all">
                      <div className="flex items-start justify-between gap-1">
                        <div className="tabular-nums font-bold text-xs bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{item.sku}</div>
                        <div className="flex shrink-0 gap-1">
                          <button onClick={() => setKhoModal({ open: true, mode: "edit", item: { ...item } })}
                            className="rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100">✏️</button>
                          <button onClick={() => deleteKho(item.sku)}
                            className="rounded px-1.5 py-0.5 text-[11px] text-rose-500 hover:bg-rose-50">🗑️</button>
                        </div>
                      </div>
                      <div className="mt-2 text-sm font-bold text-slate-800">{item.ten_vt}</div>
                      <div className="mt-2 space-y-1 text-xs text-slate-600 border-t border-slate-100 pt-2">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">NCC gần nhất</span>
                          <span className="font-semibold text-right truncate max-w-[150px]">{st?.ncc || "—"}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Giá bình quân</span>
                          <span className="tabular-nums font-semibold text-slate-700">{item.don_gia ? `${Math.round(item.don_gia).toLocaleString("vi-VN")}đ/kg` : "—"}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Đã nhập / Xuất</span>
                          <span className="tabular-nums font-semibold">
                            <span className="text-emerald-700">{(st?.tongNhapKg || 0).toLocaleString("vi-VN")}</span>
                            {" / "}
                            <span className="text-amber-700">{(st?.tongXuatKg || 0).toLocaleString("vi-VN")}</span> kg
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Tổng tiền nhập</span>
                          <span className="tabular-nums font-bold text-slate-800">{st?.tongTienNhap ? `${Math.round(st.tongTienNhap).toLocaleString("vi-VN")}đ` : "—"}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Cập nhật gần nhất</span>
                          <span className="tabular-nums">{st?.ngayGanNhat ? new Date(st.ngayGanNhat).toLocaleDateString("vi-VN") : "—"}</span>
                        </div>
                        {st?.soDon ? (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-400">Số phiếu nhập</span>
                            <span className="font-bold text-teal-700">{st.soDon} phiếu</span>
                          </div>
                        ) : null}
                      </div>
                      <div className="mt-3 rounded-xl border border-teal-100 bg-teal-50/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-teal-700">Tồn kho</span>
                        <div>
                          <span className="text-lg font-extrabold tabular-nums text-teal-800">{(item.ton_kho || 0).toLocaleString("vi-VN")}</span>
                          <span className="ml-1 text-xs font-semibold text-teal-600">{item.dvt}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </EntityCardGrid>
            );
          }

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[920px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-bold text-slate-500 whitespace-nowrap">
                    <th className="px-3 py-2.5">Mã SKU</th>
                    <th className="px-3 py-2.5">Tên sợi</th>
                    <th className="px-3 py-2.5">NCC gần nhất</th>
                    <th className="px-3 py-2.5 text-center">Số phiếu</th>
                    <th className="px-3 py-2.5 text-right">Đã nhập</th>
                    <th className="px-3 py-2.5 text-right">Đã xuất</th>
                    <th className="px-3 py-2.5 text-right">Giá bình quân</th>
                    <th className="px-3 py-2.5 text-right">Tổng tiền nhập</th>
                    <th className="px-3 py-2.5 text-center">Ngày gần nhất</th>
                    <th className="px-3 py-2.5 text-right">Tồn kho</th>
                    <th className="px-3 py-2.5 w-16"></th>
                  </tr>
                </thead>
                <tbody>
                  {kho.map((item) => {
                    const st = statsBySku.get(String(item.sku || "").trim().toUpperCase());
                    return (
                      <tr key={item.sku} className="border-b border-slate-50 last:border-0 hover:bg-blue-50/40 whitespace-nowrap">
                        <td className="px-3 py-2.5 font-mono font-bold text-blue-700">{item.sku}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-700">{item.ten_vt}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">{st?.ncc || "—"}</td>
                        <td className="px-3 py-2.5 text-center font-bold text-teal-700">{st?.soDon || 0}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-semibold">{(st?.tongNhapKg || 0).toLocaleString("vi-VN")} kg</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-amber-700 font-semibold">{(st?.tongXuatKg || 0).toLocaleString("vi-VN")} kg</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{item.don_gia ? `${Math.round(item.don_gia).toLocaleString("vi-VN")}đ/kg` : "—"}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-slate-800">{st?.tongTienNhap ? `${Math.round(st.tongTienNhap).toLocaleString("vi-VN")}đ` : "—"}</td>
                        <td className="px-3 py-2.5 text-center text-xs tabular-nums text-slate-500">{st?.ngayGanNhat ? new Date(st.ngayGanNhat).toLocaleDateString("vi-VN") : "—"}</td>
                        <td className="px-3 py-2.5 text-right font-extrabold tabular-nums text-blue-800">{(item.ton_kho || 0).toLocaleString("vi-VN")} {item.dvt}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex justify-end gap-1">
                            <button onClick={() => setKhoModal({ open: true, mode: "edit", item: { ...item } })}
                              className="rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-100">✏️</button>
                            <button onClick={() => deleteKho(item.sku)}
                              className="rounded px-1.5 py-0.5 text-xs text-rose-500 hover:bg-rose-50">🗑️</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>

      {/* Lịch sử chi tiết từng đơn sợi đã nhập / xuất */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-bold text-slate-800">📋 Lịch sử đơn sợi chi tiết ({lichSuSoi.length} phiếu)</h3>
        </div>
        {lichSuSoi.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">Chưa có giao dịch nhập/xuất sợi nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm min-w-[1000px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-bold text-slate-600 whitespace-nowrap">
                  <th className="px-3 py-2.5">Mã phiếu</th>
                  <th className="px-3 py-2.5">Ngày</th>
                  <th className="px-3 py-2.5 text-center">Loại</th>
                  <th className="px-3 py-2.5">Mã lô / SKU</th>
                  <th className="px-3 py-2.5">Tên sợi</th>
                  <th className="px-3 py-2.5 text-right">Số lượng</th>
                  <th className="px-3 py-2.5 text-right">Đơn giá (có VAT)</th>
                  <th className="px-3 py-2.5 text-right">Thành tiền</th>
                  <th className="px-3 py-2.5">Người thực hiện</th>
                  <th className="px-3 py-2.5">NCC &amp; Quy cách</th>
                </tr>
              </thead>
              <tbody>
                {lichSuSoi.map((tx) => {
                  const isNhap = String(tx.loai).toUpperCase() === "NHAP";
                  return (
                    <tr key={tx.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/80 whitespace-nowrap">
                      <td className="px-3 py-2 font-mono text-xs font-bold text-slate-600">{tx.id}</td>
                      <td className="px-3 py-2 text-xs tabular-nums text-slate-500">{tx.ngay ? new Date(tx.ngay).toLocaleString("vi-VN") : "—"}</td>
                      <td className="px-3 py-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${isNhap ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
                          {isNhap ? "NHẬP" : "XUẤT"}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono font-bold text-blue-700">{tx.ma_vt}</td>
                      <td className="px-3 py-2 font-semibold text-slate-800">{tx.ten_vt}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{(Number(tx.so_luong) || 0).toLocaleString("vi-VN")} {tx.don_vi || "kg"}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{tx.don_gia ? `${Math.round(Number(tx.don_gia)).toLocaleString("vi-VN")}đ` : "—"}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums text-teal-800">{tx.thanh_tien ? `${Math.round(Number(tx.thanh_tien)).toLocaleString("vi-VN")}đ` : "—"}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">{tx.nguoi_thuc_hien || "—"}</td>
                      <td className="px-3 py-2 text-xs text-slate-600 max-w-xs truncate">{tx.ghi_chu || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal thêm/sửa sợi kho */}
      {khoModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
          <h3 className="mb-4 font-bold text-blue-800">
            {khoModal.mode === "add" ? "➕ Thêm sợi vào kho" : "✏️ Sửa thông tin sợi"}
          </h3>
          <div className="space-y-3">
            <label className="block">
              <span className="text-sm font-bold text-slate-600">Mã SKU *</span>
              <input type="text" disabled={khoModal.mode === "edit"}
                value={khoModal.item.sku || ""}
                onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, sku: e.target.value.toUpperCase() } }))}
                placeholder="VD: COTTON-HUL-150"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base font-mono focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50" />
            </label>
            <label className="block">
              <span className="text-sm font-bold text-slate-600">Tên sợi *</span>
              <input type="text"
                value={khoModal.item.ten_vt || ""}
                onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, ten_vt: e.target.value } }))}
                placeholder="VD: Sợi Cotton Hulon 150/144"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Tồn kho (kg)</span>
                <input type="number" min={0}
                  value={khoModal.item.ton_kho ?? ""}
                  onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, ton_kho: Number(e.target.value) } }))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Giá bình quân (đ/kg)</span>
                <input type="number" min={0}
                  value={khoModal.item.don_gia ?? ""}
                  onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, don_gia: Number(e.target.value) } }))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
              </label>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={() => setKhoModal({ open: false, mode: "add", item: {} })}
              className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Hủy</button>
            <button onClick={saveKho}
              className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700">
              {khoModal.mode === "add" ? "Thêm vào kho" : "Lưu thay đổi"}
            </button>
          </div>
        </div>
      </div>
    )}
    </div>
  );
}

function SoiKeHoach({ user }: { user: any }) {
  const { list: danhBa } = useNhaCungCap();
  const nccs = useMemo(() => danhBa.filter((n) => thuocNhomSanXuatVai(n, "soi")), [danhBa]);
  const [plans, setPlans] = useState<KeHoachSoi[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ tenSoi: "", loaiSoi: "", soKgDuKien: "", nccDuKien: "", ngayDuKien: "", ghiChu: "" });
  const f = (k: keyof typeof form) => (v: string) => setForm((p) => ({ ...p, [k]: v }));

  const LOCAL_KHS_KEY = "mimin_ke_hoach_soi_local_v1";
  const readLocalKHS = (): KeHoachSoi[] => {
    if (typeof window === "undefined") return [];
    try { return JSON.parse(localStorage.getItem(LOCAL_KHS_KEY) || "[]") as KeHoachSoi[]; } catch { return []; }
  };
  const writeLocalKHS = (rows: KeHoachSoi[]) => {
    if (typeof window === "undefined") return;
    localStorage.setItem(LOCAL_KHS_KEY, JSON.stringify(rows));
  };
  const isMissingTableErr = (err?: { code?: string; message?: string } | null) =>
    Boolean(err && (err.code === "PGRST205" || /could not find the table|does not exist/i.test(err.message || "")));

  const load = useCallback(async () => {
    if (!sb) { setPlans(readLocalKHS()); return; }
    const { data, error } = await sb.from("ke_hoach_soi").select("*").order("ngay_tao", { ascending: false });
    if (error) {
      if (isMissingTableErr(error)) setPlans(readLocalKHS());
      return;
    }
    setPlans(data || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const tao = async () => {
    if (!form.tenSoi || !form.soKgDuKien) { toast.error("Nhập tên sợi và số kg dự kiến"); return; }
    const newRow = {
      id: `KHS-${Date.now().toString(36).toUpperCase()}`,
      ten_soi: form.tenSoi, loai_soi: form.loaiSoi,
      so_kg_du_kien: parseFloat(form.soKgDuKien),
      ncc_du_kien: form.nccDuKien, ngay_du_kien: form.ngayDuKien || null,
      ghi_chu: form.ghiChu, trang_thai: "Cho", nguoi_tao: user?.email || "system",
      ngay_tao: new Date().toISOString(),
    };
    if (!sb) {
      const next = [newRow as unknown as KeHoachSoi, ...readLocalKHS()];
      writeLocalKHS(next); setPlans(next);
    } else {
      const { error } = await sb.from("ke_hoach_soi").insert({
        id: newRow.id, ten_soi: newRow.ten_soi, loai_soi: newRow.loai_soi,
        so_kg_du_kien: newRow.so_kg_du_kien, ncc_du_kien: newRow.ncc_du_kien,
        ngay_du_kien: newRow.ngay_du_kien, ghi_chu: newRow.ghi_chu,
        trang_thai: newRow.trang_thai, nguoi_tao: newRow.nguoi_tao,
      });
      if (error) {
        if (isMissingTableErr(error)) {
          const next = [newRow as unknown as KeHoachSoi, ...readLocalKHS()];
          writeLocalKHS(next); setPlans(next);
          toast.success("Đã lưu tạm kế hoạch sợi (chạy SQL tạo bảng ke_hoach_soi trên Supabase để đồng bộ online)");
          setForm({ tenSoi: "", loaiSoi: "", soKgDuKien: "", nccDuKien: "", ngayDuKien: "", ghiChu: "" });
          setShowForm(false);
          return;
        }
        toast.error(error.message);
        return;
      }
      await load();
    }
    toast.success("Đã tạo kế hoạch sợi");
    setForm({ tenSoi: "", loaiSoi: "", soKgDuKien: "", nccDuKien: "", ngayDuKien: "", ghiChu: "" });
    setShowForm(false);
  };

  const capNhatTT = async (id: string, tt: string) => {
    if (!sb) {
      const next = readLocalKHS().map((p) => (p.id === id ? { ...p, trang_thai: tt } : p));
      writeLocalKHS(next); setPlans(next);
      toast.success(tt === "DangMua" ? "Đã đặt mua sợi" : "Đã xác nhận nhận sợi");
      return;
    }
    const { error } = await sb.from("ke_hoach_soi").update({ trang_thai: tt }).eq("id", id);
    if (error && isMissingTableErr(error)) {
      const next = readLocalKHS().map((p) => (p.id === id ? { ...p, trang_thai: tt } : p));
      writeLocalKHS(next); setPlans(next);
    } else if (error) {
      toast.error(error.message);
      return;
    } else {
      await load();
    }
    toast.success(tt === "DangMua" ? "Đã đặt mua sợi" : "Đã xác nhận nhận sợi");
  };

  const TT_LABEL: Record<string, string> = { Cho: "Chờ", DangMua: "Đang mua", DaMua: "Đã mua" };
  const TT_COLOR: Record<string, string> = { Cho: "bg-slate-400", DangMua: "bg-amber-500", DaMua: "bg-emerald-500" };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-bold text-blue-700">📋 Kế hoạch mua sợi ({plans.length})</h3>
        <button onClick={() => setShowForm(!showForm)}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white">
          + Lên kế hoạch
        </button>
      </div>

      {showForm && (
        <div className="mb-3 space-y-3 rounded-xl border border-blue-200 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Inp l="Tên sợi" v={form.tenSoi} on={f("tenSoi")} />
            <Inp l="Loại sợi" v={form.loaiSoi} on={f("loaiSoi")} />
            <Inp l="Số kg dự kiến" v={form.soKgDuKien} type="number" on={f("soKgDuKien")} />
            <div>
              <label className="text-sm font-medium text-slate-700">NCC dự kiến
                <select className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base bg-white focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" value={form.nccDuKien}
                  onChange={(e) => f("nccDuKien")(e.target.value)}>
                  <option value="">— Chọn NCC —</option>
                  {nccs.map((n) => <option key={n.id} value={n.ten_ncc}>{n.ten_ncc}</option>)}
                </select>
              </label>
            </div>
            <Inp l="Ngày dự kiến" v={form.ngayDuKien} type="date" on={f("ngayDuKien")} />
            <Inp l="Ghi chú" v={form.ghiChu} on={f("ghiChu")} />
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowForm(false)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm text-slate-600 hover:bg-slate-50">Hủy</button>
            <button onClick={tao} className="flex-1 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700">Tạo kế hoạch</button>
          </div>
        </div>
      )}

      {plans.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có kế hoạch mua sợi. Nhấn "+ Lên kế hoạch" để bắt đầu.</p>
      ) : (
        <div className="space-y-2">
          {plans.map((p) => (
            <div key={p.id} className="flex items-start justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/60 p-3 text-xs">
              <div>
                <div className="font-semibold text-blue-800">{p.ten_soi}{p.loai_soi && ` (${p.loai_soi})`}</div>
                <div className="mt-0.5 text-slate-500">
                  {p.so_kg_du_kien.toLocaleString()}kg
                  {p.ncc_du_kien && ` · ${p.ncc_du_kien}`}
                  {p.ngay_du_kien && ` · ${p.ngay_du_kien}`}
                </div>
                {p.ghi_chu && <div className="mt-0.5 italic text-slate-400">{p.ghi_chu}</div>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${TT_COLOR[p.trang_thai] || "bg-slate-400"}`}>
                  {TT_LABEL[p.trang_thai] || p.trang_thai}
                </span>
                {p.trang_thai === "Cho" && (
                  <button onClick={() => capNhatTT(p.id, "DangMua")}
                    className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-700">Đặt mua</button>
                )}
                {p.trang_thai === "DangMua" && (
                  <button onClick={() => capNhatTT(p.id, "DaMua")}
                    className="rounded bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">Đã nhận</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. DỆT MỘC PANEL
// ═══════════════════════════════════════════════════════════════════════════════
function DetMocPanel({ user }: { user: any }) {
  const [sub, setSub] = useState<"kehoach" | "dadett">("kehoach");
  return (
    <div>
      <SubTabs
        tabs={[{ k: "kehoach" as const, l: "🏭 Kế hoạch dệt" }, { k: "dadett" as const, l: "🧶 Mộc đã dệt" }]}
        active={sub} onSelect={setSub} activeClass="text-violet-700"
      />
      {sub === "kehoach" && <DetKeHoach user={user} />}
      {sub === "dadett"  && <DetMocDaDet />}
    </div>
  );
}

function DetKeHoach({ user }: { user: any }) {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [khoSoi, setKhoSoi] = useState<KhoItem[]>([]);
  const [khoVai, setKhoVai] = useState<KhoItem[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const { list: _nccList } = useNhaCungCap();
  const nccNhuomList = useMemo(() => _nccList || [], [_nccList]);
  const nccDetList = useMemo(() => (_nccList || []).filter((n: any) => thuocNhomSanXuatVai(n, "det")), [_nccList]);

  // Form state
  const [selSoiSkus, setSelSoiSkus]   = useState<string[]>([]);
  const [soKgXuat, setSoKgXuat]       = useState("");
  const [soKgDet, setSoKgDet]         = useState("");
  const [soCayMoc, setSoCayMoc]       = useState("");
  const [giaDet, setGiaDet]           = useState("");
  const [xuongDet, setXuongDet]       = useState("");
  const [nccDetId, setNccDetId]       = useState("");
  const [tenNccDet, setTenNccDet]     = useState("");
  const [nccNhuomId, setNccNhuomId]   = useState("");
  const [tenNccNhuom, setTenNccNhuom] = useState("");
  const [mauRows, setMauRows]         = useState<MauRow[]>([newMauRow()]);
  const [confirmLenh, setConfirmLenh] = useState<LenhDN | null>(null);

  const selectedSoi = khoSoi.filter((k) => selSoiSkus.includes(k.sku));
  const tongKgSelected = selectedSoi.reduce((s, k) => s + k.ton_kho, 0);

  const haoHutKg = (parseFloat(soKgXuat || "0") - parseFloat(soKgDet || "0"));
  const haoHutPt = parseFloat(soKgXuat || "0") > 0
    ? (haoHutKg / parseFloat(soKgXuat)) * 100 : 0;

  const resetForm = () => {
    setSelSoiSkus([]); setSoKgXuat(""); setSoKgDet(""); setSoCayMoc("");
    setGiaDet(""); setXuongDet("");
    setNccDetId(""); setTenNccDet(""); setNccNhuomId(""); setTenNccNhuom("");
    setMauRows([newMauRow()]);
  };

  // Bình quân kg/cây — tự tính khi có đủ 2 giá trị
  const binhQuanKgPerCay = useMemo(() => {
    const cay = parseInt(soCayMoc);
    const kg = parseFloat(soKgDet);
    if (!cay || !kg || cay <= 0) return null;
    return kg / cay;
  }, [soCayMoc, soKgDet]);

  const load = useCallback(async () => {
    if (!sb) return;
    const [lRes, kSoiRes, kVaiRes] = await Promise.all([
      sb.from("lenh_det_nhuom").select("*").order("ngay_tao", { ascending: false }).limit(100).then(r => r).catch(() => ({ data: [] })),
      sb.from("kho").select("*").eq("loai", "Soi").gt("ton_kho", 0).order("ten_vt").then(r => r).catch(() => ({ data: [] })),
      sb.from("kho").select("*").eq("loai", "Vai").order("ten_vt").then(r => r).catch(() => ({ data: [] })),
    ]);
    const ls: LenhDN[] = lRes.data || [];
    setLenhs(ls); setKhoSoi(kSoiRes.data || []); setKhoVai(kVaiRes.data || []);
    if (ls.length > 0) {
      const ids = ls.map((l) => l.id);
      const [mRes, cnRes] = await Promise.all([
        sb.from("lenh_nhuom_mau").select("*").in("lenh_id", ids),
        sb.from("cong_no_gia_cong_vai").select("*").in("lenh_id", ids),
      ]);
      const map: Record<string, NhuomMau[]> = {};
      for (const m of (mRes.data || [])) { (map[m.lenh_id] ||= []).push(m); }
      setMauMap(map);
      const cnMap: Record<string, CongNoRow[]> = {};
      for (const c of (cnRes.data || [])) { (cnMap[c.lenh_id] ||= []).push(c); }
      setCongNoMap(cnMap);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Realtime: dropdown khoVai tự cập nhật khi kho vải thêm/sửa màu
  useEffect(() => {
    const client = sb;
    if (!client) return;
    const ch = client.channel("kho-vai-dropdown-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "kho", filter: "loai=eq.Vai" },
        () => {
          client.from("kho").select("*").eq("loai", "Vai").order("ten_vt")
            .then(({ data }) => { if (data) setKhoVai(data); });
        }
      ).subscribe();
    return () => { client.removeChannel(ch); };
  }, []);

  const activeLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai === "Dang_det"), [lenhs]);
  const historyLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai !== "Dang_det"), [lenhs]);
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;

  const tao = async () => {
    if (!sb) return;
    if (selectedSoi.length === 0) { toast.error("Chọn ít nhất 1 loại sợi từ kho"); return; }
    if (!soKgXuat || parseFloat(soKgXuat) <= 0) { toast.error("Nhập số kg sợi xuất dệt"); return; }
    if (!soKgDet || parseFloat(soKgDet) <= 0) { toast.error("Nhập số kg vải mộc thực tế"); return; }
    const validMau = mauRows.filter((r) => r.tenMau.trim() && parseInt(r.soCay) > 0);
    if (validMau.length === 0) { toast.error("Thêm ít nhất 1 màu nhuộm"); return; }

    setLoading(true);
    const soKgSoi = parseFloat(soKgXuat);
    const soKgDetTT = parseFloat(soKgDet);
    const id = `LDN-${Date.now().toString(36).toUpperCase()}`;
    const mauTomTat = validMau.map((r) => r.tenMau).join(", ");
    const maLoSoiStr = selectedSoi.map((s) => s.sku).join(",");
    const tenSoiStr = selectedSoi.map((s) => s.ten_vt).join(" + ");

    // Giá sợi bình quân gia quyền (theo kg xuất của từng loại) — dùng để tính giá vốn vải khi hoàn thành
    const giaSoiBinhQuan = tongKgSelected > 0
      ? selectedSoi.reduce((s, k) => s + (k.don_gia || 0) * k.ton_kho, 0) / tongKgSelected
      : 0;

    const { error } = await sb.from("lenh_det_nhuom").insert({
      id, ma_lo_soi: maLoSoiStr, ten_soi: tenSoiStr, so_kg_soi: soKgSoi,
      so_kg_det_thuc_te: soKgDetTT, so_cay_moc: parseInt(soCayMoc) || 0,
      gia_det: parseFloat(giaDet) || 0,
      xuong_det: xuongDet,
      ncc_det_id: nccDetId, ten_ncc_det: tenNccDet,
      ncc_nhuom_id: nccNhuomId, ten_ncc_nhuom: tenNccNhuom,
      gia_soi_binh_quan: giaSoiBinhQuan,
      mau_nhuom: mauTomTat, xuong_nhuom: "",
      trang_thai: "Dang_det", nguoi_tao: user?.email || "system",
    });
    if (error) { toast.error(error.message); setLoading(false); return; }

    // Insert lenh_nhuom_mau rows (best-effort — table may not exist yet)
    const mauInserts = validMau.map((r) => ({
      id: `NM-${uid()}`, lenh_id: id,
      vai_sku: r.vaiSku || `VAI-${r.tenMau.replace(/\s+/g, "-").toUpperCase()}`,
      ten_mau: r.tenMau.trim(),
      so_kg_du_kien: (parseInt(r.soCay) || 0) * (binhQuanKgPerCay ?? 0),
      gia_nhuom: parseFloat(r.giaNhuom) || 0,
      trang_thai: "ChuaNhuom",
      ghi_chu: JSON.stringify({ hex: r.hexMau || "#90a4ae", so_cay: parseInt(r.soCay) || 0, xuong: r.xuong || "" }),
    }));
    try { await sb.from("lenh_nhuom_mau").insert(mauInserts); } catch { /* chạy SQL migration trước */ }

    // Lưu giá nhuộm + màu vào kho vải TP làm mặc định cho lần sau (nếu kho chưa có giá)
    for (const r of validMau) {
      if (!r.vaiSku) continue;
      const gia = parseFloat(r.giaNhuom) || 0;
      const item = khoVai.find((k) => k.sku === r.vaiSku);
      if (item && gia > 0 && !item.gia_nhuom_mac_dinh) {
        await sb.from("kho").update({ gia_nhuom_mac_dinh: gia, hex_mau: r.hexMau || item.hex_mau }).eq("sku", r.vaiSku);
      }
    }

    // Xuất tất cả sợi đã chọn ra kho (theo tỉ lệ kg xuất)
    for (const soi of selectedSoi) {
      const kgXuat = tongKgSelected > 0 ? (soi.ton_kho / tongKgSelected) * soKgSoi : soi.ton_kho;
      await sb.from("giao_dich_kho").insert({
        id: `GD-${uid()}`, ngay: new Date().toISOString(), loai: "XUAT", loai_kho: "Soi",
        ma_vt: soi.sku, ten_vt: soi.ten_vt, so_luong: kgXuat,
        don_vi: "kg", don_gia: 0, thanh_tien: 0,
        nguoi_thuc_hien: user?.email || "system",
        ghi_chu: `Xuất dệt lệnh ${id}`,
      });
      await sb.from("kho").update({ ton_kho: Math.max(0, soi.ton_kho - kgXuat) }).eq("sku", soi.sku);
    }

    toast.success(`Đã tạo lệnh dệt ${id} · ${validMau.length} màu`);
    resetForm(); setShowForm(false); await load(); setLoading(false);
  };

  const hoanThanhDet = async (lenh: LenhDN) => {
    if (!sb) return;
    const { error } = await sb.from("lenh_det_nhuom").update({
      trang_thai: "Da_det", ngay_hoan_thanh_det: new Date().toISOString(),
    }).eq("id", lenh.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`Lệnh ${lenh.id} → Vải mộc hoàn thành`);
    setConfirmLenh(null);
    await load();
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-teal-800">🏭 Lệnh đang dệt ({activeLenhs.length})</h3>
        <button onClick={() => { setShowForm(!showForm); resetForm(); }}
          className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800 shadow-xs transition">
          {showForm ? "Huỷ" : "+ Tạo lệnh dệt"}
        </button>
      </div>

      {showForm && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-5">
          {/* Chọn sợi – multi-select theo lô */}
          <div>
            <div className="mb-2 text-sm font-bold text-violet-700">① Chọn lô sợi từ kho (có thể chọn nhiều loại)</div>
            {khoSoi.length === 0 ? (
              <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-700">
                Chưa có sợi trong kho. Vui lòng nhập kho sợi trước.
              </p>
            ) : (
              <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-2">
                {khoSoi.map((k) => {
                  const checked = selSoiSkus.includes(k.sku);
                  return (
                    <label key={k.sku} className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${checked ? "bg-violet-50 border border-violet-200" : "hover:bg-slate-50"}`}>
                      <input type="checkbox" checked={checked}
                        onChange={(e) => {
                          setSelSoiSkus((prev) => e.target.checked ? [...prev, k.sku] : prev.filter((s) => s !== k.sku));
                          if (e.target.checked) {
                            const newTotal = tongKgSelected + k.ton_kho;
                            setSoKgXuat(String(newTotal));
                          } else {
                            const newTotal = tongKgSelected - k.ton_kho;
                            setSoKgXuat(newTotal > 0 ? String(newTotal) : "");
                          }
                        }}
                        className="h-4 w-4 rounded border-slate-300 accent-violet-600"
                      />
                      <span className="font-mono font-bold text-violet-700">{k.sku}</span>
                      <span className="flex-1 text-slate-600">{k.ten_vt}</span>
                      <span className="font-semibold text-blue-700">{k.ton_kho.toLocaleString()} {k.dvt}</span>
                    </label>
                  );
                })}
              </div>
            )}
            {selectedSoi.length > 0 && (
              <div className="mt-1.5 rounded-lg bg-violet-50 border border-violet-100 px-3 py-2 text-xs text-violet-800 flex gap-4">
                <span><b>{selectedSoi.length} loại sợi</b> đã chọn</span>
                <span>Tổng kho: <b>{tongKgSelected.toLocaleString()} kg</b></span>
                <span className="text-slate-500">{selectedSoi.map((s) => s.sku).join(" + ")}</span>
              </div>
            )}
          </div>

          {/* Chi tiết dệt */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="text-sm font-bold text-violet-700">② Chi tiết dệt</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Số kg sợi xuất dệt *
                <input type="number" min={0} step={0.1}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  value={soKgXuat} onChange={(e) => setSoKgXuat(e.target.value)} />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Số kg vải mộc thực tế *
                <input type="number" min={0} step={0.1}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  value={soKgDet} onChange={(e) => setSoKgDet(e.target.value)} />
              </label>
              <div>
                <div className="text-sm font-medium text-slate-700 mb-1.5">Số cây mộc</div>
                <input type="number" min={0}
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base bg-violet-50 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  placeholder="Nhập số cây..."
                  value={soCayMoc} onChange={(e) => setSoCayMoc(e.target.value)} />
                {binhQuanKgPerCay !== null && (
                  <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700">
                    <span>Bình quân:</span>
                    <span className="text-sm font-black">{binhQuanKgPerCay.toFixed(2)} kg/cây</span>
                  </div>
                )}
              </div>
              <label className="text-sm font-medium text-slate-700">
                Giá dệt / kg (đ)
                <input type="number" min={0}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  value={giaDet} onChange={(e) => setGiaDet(e.target.value)} />
              </label>
            </div>
            {/* Hao hụt + công thức */}
            {soKgXuat && soKgDet && (
              <div className={`mt-2 rounded-xl px-4 py-3 text-xs font-semibold space-y-1 ${haoHutPt > 10 ? "bg-rose-50 text-rose-700 border border-rose-200" : haoHutPt > 5 ? "bg-amber-50 text-amber-700 border border-amber-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}`}>
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="font-mono">{parseFloat(soKgXuat).toLocaleString("vi-VN")} kg sợi</span>
                  <span>−</span>
                  <span className="font-mono">{parseFloat(soKgDet).toLocaleString("vi-VN")} kg vải mộc</span>
                  <span>=</span>
                  <span className="font-black text-sm">{haoHutKg.toFixed(1)} kg hao hụt ({haoHutPt.toFixed(1)}%)</span>
                </div>
                {parseFloat(giaDet) > 0 && (
                  <div className="opacity-80">Chi phí dệt: <b>{(parseFloat(soKgXuat) * parseFloat(giaDet)).toLocaleString("vi-VN")}đ</b></div>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Xưởng gia công dệt (danh bạ)
                <select className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base bg-white focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  value={nccDetId}
                  onChange={(e) => {
                    const ncc = nccDetList.find((n: any) => n.id === e.target.value) as any;
                    setNccDetId(e.target.value);
                    const ten = ncc?.ten_ncc || (ncc as any)?.ten || "";
                    setTenNccDet(ten);
                    setXuongDet(ten);
                  }}>
                  <option value="">— Chọn xưởng dệt —</option>
                  {nccDetList.length > 0
                    ? nccDetList.map((n: any) => (
                        <option key={n.id} value={n.id}>{n.ten_ncc || n.ten} ({n.ma_ncc})</option>
                      ))
                    : _nccList?.map((n: any) => (
                        <option key={n.id} value={n.id}>{n.ten_ncc || n.ten} ({n.ma_ncc})</option>
                      ))
                  }
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Hoặc nhập tên xưởng
                <input className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  placeholder="Tên xưởng dệt..." value={xuongDet}
                  onChange={(e) => { setXuongDet(e.target.value); setNccDetId(""); setTenNccDet(""); }} />
              </label>
            </div>
          </div>

          {/* Màu nhuộm */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-violet-700">③ Màu nhuộm</div>
              <button onClick={() => setMauRows((p) => [...p, newMauRow()])}
                className="flex items-center gap-1.5 rounded-lg bg-rose-100 px-3 py-2 text-sm font-bold text-rose-700 hover:bg-rose-200">
                <Plus className="h-4 w-4" /> Thêm màu
              </button>
            </div>
            <div className="space-y-3">
              {mauRows.map((row) => (
                <div key={row.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 space-y-2.5">
                  {/* Row 1: color + tên màu */}
                  <div className="flex items-center gap-3">
                    <div className="relative flex-shrink-0">
                      <div className="h-11 w-14 cursor-pointer rounded-xl border-2 border-white shadow ring-1 ring-slate-200 overflow-hidden"
                        style={{ backgroundColor: row.hexMau }}
                        title={`Màu: ${row.hexMau}`}
                        onClick={() => document.getElementById(`cp-${row.id}`)?.click()} />
                      <input id={`cp-${row.id}`} type="color" value={row.hexMau}
                        className="absolute inset-0 opacity-0 h-0 w-0 pointer-events-none"
                        onChange={(e) => setMauRows((p) => p.map((r) => r.id === row.id ? { ...r, hexMau: e.target.value } : r))} />
                    </div>
                    <input className="flex-1 rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                      placeholder="Tên màu: Trắng, Đen CM 030, Navy..."
                      value={row.tenMau}
                      onChange={(e) => setMauRows((p) => p.map((r) => r.id === row.id
                        ? { ...r, tenMau: e.target.value, hexMau: r.hexMau === "#90a4ae" || r.hexMau === guessHex(r.tenMau) ? guessHex(e.target.value) : r.hexMau }
                        : r))} />
                    {mauRows.length > 1 && (
                      <button onClick={() => setMauRows((p) => p.filter((r) => r.id !== row.id))}
                        className="rounded-lg p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {/* Row 2: mã vải / số cây / giá */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm bg-white focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                      value={row.vaiSku}
                      onChange={(e) => {
                        const item = khoVai.find((k) => k.sku === e.target.value);
                        const hex = item?.mau_sac || item?.hex_mau || guessHex(item?.ten_vt || row.tenMau);
                        setMauRows((p) => p.map((r) => r.id === row.id
                          ? { ...r, vaiSku: e.target.value, tenMau: item?.ten_vt || r.tenMau, hexMau: hex,
                              giaNhuom: item?.don_gia ? String(item.don_gia) : r.giaNhuom }
                          : r));
                      }}>
                      <option value="">— Mã vải TP —</option>
                      {khoVai.map((k) => (
                        <option key={k.sku} value={k.sku}>{k.sku} · {k.ten_vt}</option>
                      ))}
                    </select>
                    <div className="flex flex-col gap-0.5">
                      <input type="number" min={1} step={1}
                        className="w-full rounded-xl border border-violet-300 bg-violet-50 px-3 py-3 text-base font-semibold focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
                        placeholder="Số cây mộc"
                        value={row.soCay}
                        onChange={(e) => setMauRows((p) => p.map((r) => r.id === row.id ? { ...r, soCay: e.target.value } : r))} />
                      {binhQuanKgPerCay && parseInt(row.soCay) > 0 && (
                        <span className="text-[10px] text-violet-500 pl-1 font-medium">
                          ≈ {(parseInt(row.soCay) * binhQuanKgPerCay).toFixed(1)} kg DK
                        </span>
                      )}
                    </div>
                    <input type="number" min={0}
                      className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                      placeholder="Giá nhuộm đ/kg"
                      value={row.giaNhuom}
                      onChange={(e) => setMauRows((p) => p.map((r) => r.id === row.id ? { ...r, giaNhuom: e.target.value } : r))} />
                  </div>
                  <input
                    className="w-full rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-100 placeholder:text-orange-300"
                    placeholder="Xưởng nhuộm (Minh, NCC Gigatex...) — để trống nếu dùng NCC mặc định của lệnh"
                    value={row.xuong}
                    onChange={(e) => setMauRows((p) => p.map((r) => r.id === row.id ? { ...r, xuong: e.target.value } : r))} />
                </div>
              ))}
            </div>
          </div>

          {/* NCC nhuộm */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="text-sm font-bold text-violet-700">④ NCC nhuộm vải</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Chọn NCC nhuộm
                <select className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base bg-white focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  value={nccNhuomId}
                  onChange={(e) => {
                    const ncc = nccNhuomList.find((n: any) => n.id === e.target.value) as any;
                    setNccNhuomId(e.target.value);
                    setTenNccNhuom(ncc?.ten_ncc || (ncc as any)?.ten || "");
                  }}>
                  <option value="">— Chọn NCC —</option>
                  {nccNhuomList.map((n: any) => (
                    <option key={n.id} value={n.id}>{n.ten_ncc || n.ten} ({n.ma_ncc})</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Hoặc nhập tên xưởng nhuộm
                <input className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                  placeholder="Tên xưởng nhuộm..."
                  value={tenNccNhuom}
                  onChange={(e) => setTenNccNhuom(e.target.value)} />
              </label>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button onClick={() => { setShowForm(false); resetForm(); }}
              className="flex-1 rounded-xl border-2 border-slate-300 py-3.5 text-base font-semibold text-slate-600 hover:bg-slate-50 active:scale-95 transition-transform">
              Huỷ
            </button>
            <button disabled={loading} onClick={tao}
              className="flex-1 rounded-xl bg-violet-600 py-3.5 text-base font-bold text-white disabled:opacity-50 hover:bg-violet-700 active:scale-95 transition-transform shadow-md">
              {loading ? "Đang lưu..." : "✓ Tạo lệnh & xuất sợi"}
            </button>
          </div>
        </div>
      )}

      {/* Danh sách lệnh đang dệt */}
      {activeLenhs.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có lệnh dệt nào. Nhấn "+ Tạo lệnh dệt" để bắt đầu.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {activeLenhs.map((lenh) => (
            <div key={lenh.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 text-xs shadow-sm hover:border-teal-400 hover:shadow-md transition-all">
              <div className="flex items-center justify-between mb-2.5 gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{lenh.id}</span>
                  <Badge status={lenh.trang_thai} />
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setViewing(lenh.id)}
                    className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-xs font-bold text-teal-800 hover:bg-teal-100">
                    Xem
                  </button>
                  <button onClick={() => inPhieuLenh(lenh)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 hover:border-teal-400">
                    🖨 In phiếu
                  </button>
                  <button onClick={() => setConfirmLenh(confirmLenh?.id === lenh.id ? null : lenh)}
                    className="rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-teal-800">
                    ✓ Hoàn thành dệt
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-slate-600 mb-1">
                <span>Sợi: <b className="text-slate-800">{lenh.ten_soi || lenh.ma_lo_soi}</b> · {lenh.so_kg_soi.toLocaleString()}kg</span>
                {lenh.so_kg_det_thuc_te && <span>Mộc thực tế: <b className="text-teal-800">{lenh.so_kg_det_thuc_te.toLocaleString()}kg</b></span>}
                {lenh.so_cay_moc != null && lenh.so_cay_moc > 0 && <span>Số cây: <b>{lenh.so_cay_moc}</b></span>}
                {lenh.mau_nhuom && <span>Màu: <b>{lenh.mau_nhuom}</b></span>}
                {lenh.ten_ncc_nhuom && <span>NCC nhuộm: <b>{lenh.ten_ncc_nhuom}</b></span>}
              </div>
              {/* Confirm xuất mộc */}
              {confirmLenh?.id === lenh.id && (
                <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs">
                  <div className="font-semibold text-amber-800 mb-1.5">Xác nhận hoàn thành dệt?</div>
                  <div className="text-amber-700 mb-2">
                    Vải mộc: <b>{lenh.so_kg_det_thuc_te?.toLocaleString() || "?"}kg</b>
                    {lenh.so_cay_moc != null && lenh.so_cay_moc > 0 && <> · <b>{lenh.so_cay_moc} cây</b></>}
                    · Màu: <b>{lenh.mau_nhuom || "—"}</b>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setConfirmLenh(null)}
                      className="flex-1 rounded border border-slate-300 py-1.5 text-slate-600 hover:bg-white">Huỷ</button>
                    <button onClick={() => hoanThanhDet(lenh)}
                      className="flex-1 rounded bg-amber-500 py-1.5 font-bold text-white hover:bg-amber-600">
                      ✓ Xác nhận → Vải mộc
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <LichSuLenh lenhs={historyLenhs} mauMap={mauMap} congNoMap={congNoMap} onRefresh={load} />
      {viewLenh && (
        <LenhDetailModal title={`${viewLenh.id} — Chi tiết lệnh`} onClose={() => setViewing(null)}>
          <LenhDetailContent lenh={viewLenh} maus={mauMap[viewLenh.id] || []} congNo={congNoMap[viewLenh.id] || []} />
        </LenhDetailModal>
      )}
    </div>
  );
}

function DetMocDaDet() {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [viewing, setViewing] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("lenh_det_nhuom").select("*")
      .in("trang_thai", ["Da_det", "Dang_nhuom", "Hoan_thanh"])
      .order("ngay_tao", { ascending: false }).limit(100);
    const ls: LenhDN[] = data || [];
    setLenhs(ls);
    if (ls.length > 0) {
      const ids = ls.map((l) => l.id);
      const [mRes, cnRes] = await Promise.all([
        sb.from("lenh_nhuom_mau").select("*").in("lenh_id", ids),
        sb.from("cong_no_gia_cong_vai").select("*").in("lenh_id", ids),
      ]);
      const map: Record<string, NhuomMau[]> = {};
      for (const m of (mRes.data || [])) { (map[m.lenh_id] ||= []).push(m); }
      setMauMap(map);
      const cnMap: Record<string, CongNoRow[]> = {};
      for (const c of (cnRes.data || [])) { (cnMap[c.lenh_id] ||= []).push(c); }
      setCongNoMap(cnMap);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const activeLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai === "Da_det"), [lenhs]);
  const historyLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai !== "Da_det"), [lenhs]);
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-amber-700">🧶 Vải mộc đã dệt ({activeLenhs.length} lô)</h3>
        <span className="text-xs text-slate-400">Chờ chuyển sang nhuộm</span>
      </div>
      {activeLenhs.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có vải mộc. Hoàn thành lệnh dệt để xuất hiện ở đây.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {activeLenhs.map((lenh) => (
            <LenhRow key={lenh.id} lenh={lenh} maus={mauMap[lenh.id]} onView={() => setViewing(lenh.id)}>
              <div className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-700">
                Vải mộc sẵn sàng · Chuyển sang tab <b>Nhuộm vải</b> → Kế hoạch nhuộm để bắt đầu nhuộm
              </div>
            </LenhRow>
          ))}
        </div>
      )}
      <LichSuLenh lenhs={historyLenhs} mauMap={mauMap} congNoMap={congNoMap} onRefresh={load} />
      {viewLenh && (
        <LenhDetailModal title={`${viewLenh.id} — Chi tiết lệnh`} onClose={() => setViewing(null)}>
          <LenhDetailContent lenh={viewLenh} maus={mauMap[viewLenh.id] || []} congNo={congNoMap[viewLenh.id] || []} />
        </LenhDetailModal>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. NHUỘM VẢI PANEL
// ═══════════════════════════════════════════════════════════════════════════════
function NhuomPanel({ user }: { user: any }) {
  const [sub, setSub] = useState<"kehoach" | "dangnhuom" | "hoanthanh">("kehoach");
  return (
    <div>
      <SubTabs
        tabs={[
          { k: "kehoach" as const,    l: "📋 Kế hoạch nhuộm" },
          { k: "dangnhuom" as const,  l: "🎨 Lệnh đang nhuộm" },
          { k: "hoanthanh" as const,  l: "✅ Đã hoàn thành" },
        ]}
        active={sub} onSelect={setSub} activeClass="text-rose-700"
      />
      {sub === "kehoach"    && <NhuomKeHoach    user={user} />}
      {sub === "dangnhuom"  && <NhuomDangNhuom  user={user} />}
      {sub === "hoanthanh"  && <LenhHoanThanh   user={user} />}
    </div>
  );
}

function NhuomKeHoach({ user }: { user: any }) {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const [loading, setLoading] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!sb) return;
    const { data: lData } = await sb.from("lenh_det_nhuom").select("*")
      .in("trang_thai", ["Da_det", "Dang_nhuom", "Hoan_thanh"])
      .order("ngay_tao", { ascending: false }).limit(100);
    const ls = lData || [];
    setLenhs(ls);
    if (ls.length > 0) {
      const ids = ls.map((l) => l.id);
      const [mRes, cnRes] = await Promise.all([
        sb.from("lenh_nhuom_mau").select("*").in("lenh_id", ids).order("ngay_tao"),
        sb.from("cong_no_gia_cong_vai").select("*").in("lenh_id", ids),
      ]);
      const map: Record<string, NhuomMau[]> = {};
      for (const m of (mRes.data || [])) {
        if (!map[m.lenh_id]) map[m.lenh_id] = [];
        map[m.lenh_id].push(m);
      }
      setMauMap(map);
      const cnMap: Record<string, CongNoRow[]> = {};
      for (const c of (cnRes.data || [])) { (cnMap[c.lenh_id] ||= []).push(c); }
      setCongNoMap(cnMap);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const activeLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai === "Da_det"), [lenhs]);
  const historyLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai !== "Da_det"), [lenhs]);
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;

  const xuatMocNhuom = async (lenh: LenhDN) => {
    if (!sb) return;
    setLoading((p) => ({ ...p, [lenh.id]: true }));
    const { error } = await sb.from("lenh_det_nhuom").update({
      trang_thai: "Dang_nhuom", ngay_xuat_moc: new Date().toISOString(),
    }).eq("id", lenh.id);
    if (error) { toast.error(error.message); setLoading((p) => ({ ...p, [lenh.id]: false })); return; }
    toast.success(`Xuất mộc → Lệnh ${lenh.id} đang nhuộm`);
    await load();
    setLoading((p) => ({ ...p, [lenh.id]: false }));
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <div>
        <h3 className="font-bold text-teal-800">📋 Vải mộc chờ xuất nhuộm ({activeLenhs.length} lô)</h3>
        <p className="text-xs text-slate-400 mt-0.5">Xem chi tiết và xác nhận xuất mộc → chuyển sang nhuộm</p>
      </div>
      {activeLenhs.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có vải mộc. Hoàn thành dệt ở tab Dệt mộc trước.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          {activeLenhs.map((lenh) => {
            const maus = mauMap[lenh.id] || [];
            return (
              <div key={lenh.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 text-xs space-y-3 shadow-sm hover:border-teal-400 hover:shadow-md transition-all">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{lenh.id}</span>
                      <Badge status={lenh.trang_thai} />
                    </div>
                    <div className="text-slate-600 space-x-3">
                      <span>Sợi: <b className="text-slate-800">{lenh.ten_soi || lenh.ma_lo_soi}</b></span>
                      {lenh.so_kg_det_thuc_te && <span>Mộc: <b className="text-teal-800">{lenh.so_kg_det_thuc_te.toLocaleString()}kg</b></span>}
                      {lenh.so_cay_moc != null && lenh.so_cay_moc > 0 && <span>Cây: <b>{lenh.so_cay_moc}</b></span>}
                      {lenh.ten_ncc_nhuom && <span>NCC: <b>{lenh.ten_ncc_nhuom}</b></span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button onClick={() => setViewing(lenh.id)}
                      className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 font-bold text-teal-800 hover:bg-teal-100">
                      Xem
                    </button>
                    <button onClick={() => inPhieuLenh(lenh, maus)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-700 hover:border-teal-400">
                      🖨 In phiếu
                    </button>
                  </div>
                </div>
                {/* Màu sắc */}
                {maus.length > 0 && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 overflow-hidden">
                    <div className="px-3 py-1.5 text-[11px] font-bold text-slate-600 bg-slate-100/70 border-b border-slate-200/60">
                      {maus.length} màu dự kiến nhuộm
                    </div>
                    <div className="divide-y divide-slate-100 bg-white">
                      {maus.map((m) => (
                        <div key={m.id} className="flex items-center justify-between px-3 py-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-block h-5 w-5 shrink-0 rounded-full border border-slate-200 shadow-sm"
                              style={{ backgroundColor: (m as any).ghi_chu || guessHex(m.ten_mau) }} />
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-700">{m.ten_mau}</span>
                              {m.vai_sku && <span className="ml-1.5 text-[10px] text-slate-400 tabular-nums">{m.vai_sku}</span>}
                            </div>
                          </div>
                          <div className="flex gap-3 text-slate-500 shrink-0 tabular-nums font-medium">
                            <span>{m.so_kg_du_kien.toLocaleString()}kg DK</span>
                            {m.gia_nhuom > 0 && <span>{m.gia_nhuom.toLocaleString()}đ/kg</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <button disabled={loading[lenh.id]} onClick={() => xuatMocNhuom(lenh)}
                  className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white disabled:opacity-50 hover:bg-teal-800 shadow-xs transition">
                  {loading[lenh.id] ? "Đang lưu..." : `🎨 Xuất mộc → Bắt đầu nhuộm (${maus.length} màu)`}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <LichSuLenh lenhs={historyLenhs} mauMap={mauMap} congNoMap={congNoMap} onRefresh={load} />
      {viewLenh && (
        <LenhDetailModal title={`${viewLenh.id} — Chi tiết lệnh`} onClose={() => setViewing(null)}>
          <LenhDetailContent lenh={viewLenh} maus={mauMap[viewLenh.id] || []} congNo={congNoMap[viewLenh.id] || []} />
        </LenhDetailModal>
      )}
    </div>
  );
}

function NhuomDangNhuom({ user }: { user: any }) {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const [kgInput, setKgInput] = useState<Record<string, string>>({});  // key: mauId
  const [cayInput, setCayInput] = useState<Record<string, string>>({});  // key: mauId — số cây TP thực tế
  const [giaNhuomInput, setGiaNhuomInput] = useState<Record<string, string>>({});  // key: mauId
  const [loading, setLoading] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!sb) return;
    const { data: lData } = await sb.from("lenh_det_nhuom").select("*")
      .in("trang_thai", ["Dang_nhuom", "Hoan_thanh"])
      .order("ngay_tao", { ascending: false }).limit(100);
    const ls = lData || [];
    setLenhs(ls);
    if (ls.length > 0) {
      const ids = ls.map((l) => l.id);
      const [mRes, cnRes] = await Promise.all([
        sb.from("lenh_nhuom_mau").select("*").in("lenh_id", ids).order("ngay_tao"),
        sb.from("cong_no_gia_cong_vai").select("*").in("lenh_id", ids),
      ]);
      const map: Record<string, NhuomMau[]> = {};
      for (const m of (mRes.data || [])) {
        if (!map[m.lenh_id]) map[m.lenh_id] = [];
        map[m.lenh_id].push(m);
      }
      setMauMap(map);
      const cnMap: Record<string, CongNoRow[]> = {};
      for (const c of (cnRes.data || [])) { (cnMap[c.lenh_id] ||= []).push(c); }
      setCongNoMap(cnMap);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const activeLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai === "Dang_nhuom"), [lenhs]);
  const historyLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai !== "Dang_nhuom"), [lenhs]);
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;

  const hoanThanhMau = async (lenh: LenhDN, mau: NhuomMau) => {
    if (!sb) return;
    const kg = parseFloat(kgInput[mau.id] || "");
    if (isNaN(kg) || kg <= 0) { toast.error("Nhập số kg vải TP thu được"); return; }
    const cayTP = parseInt(cayInput[mau.id] || "0") || 0;
    const giaRaw = giaNhuomInput[mau.id] ?? (mau.gia_nhuom > 0 ? String(mau.gia_nhuom) : "");
    const giaNhuom = parseFloat(giaRaw) || 0;
    if (giaNhuom <= 0) { toast.error("Nhập giá nhuộm đ/kg trước khi nhập kho"); return; }
    setLoading((p) => ({ ...p, [mau.id]: true }));

    // Cập nhật trạng thái màu + giá nhuộm thực tế
    const { error: mauErr } = await sb.from("lenh_nhuom_mau").update({
      trang_thai: "HoanThanh", so_kg_thuc_te: kg,
      gia_nhuom: giaNhuom,
      ngay_hoan_thanh: new Date().toISOString().slice(0, 10),
    }).eq("id", mau.id);
    if (mauErr) { toast.error(mauErr.message); setLoading((p) => ({ ...p, [mau.id]: false })); return; }

    // Nhập kho vải TP cho màu này
    const vaiSku = mau.vai_sku;
    const tenVai = mau.ten_mau;
    const { error: gdErr } = await sb.from("giao_dich_kho").insert({
      id: `GD-${uid()}`, ngay: new Date().toISOString(), loai: "NHAP", loai_kho: "Vai",
      ma_vt: vaiSku, ten_vt: tenVai, so_luong: kg,
      don_vi: "kg", don_gia: giaNhuom, thanh_tien: kg * giaNhuom,
      nguoi_thuc_hien: user?.email || "system",
      ghi_chu: `Nhập kho màu ${mau.ten_mau} từ lệnh ${lenh.id}`,
    });
    if (gdErr) { toast.error(gdErr.message); setLoading((p) => ({ ...p, [mau.id]: false })); return; }

    const { data: existing, error: selErr } = await sb.from("kho").select("ton_kho,ton_cay").eq("sku", vaiSku).maybeSingle();
    if (selErr) { toast.error(selErr.message); setLoading((p) => ({ ...p, [mau.id]: false })); return; }
    const khoUpdate: Record<string, number> = { ton_kho: (existing?.ton_kho || 0) + kg };
    if (cayTP > 0) khoUpdate.ton_cay = (existing?.ton_cay || 0) + cayTP;
    const khoOp = existing
      ? await sb.from("kho").update(khoUpdate).eq("sku", vaiSku)
      : await sb.from("kho").insert({ sku: vaiSku, ten_vt: tenVai, dvt: "kg", ton_kho: kg, ton_cay: cayTP || 0, loai: "Vai" });
    if (khoOp.error) { toast.error(khoOp.error.message); setLoading((p) => ({ ...p, [mau.id]: false })); return; }

    // Kiểm tra nếu tất cả màu hoàn thành → lệnh Hoan_thanh
    const { data: allMau } = await sb.from("lenh_nhuom_mau").select("trang_thai,so_kg_thuc_te,gia_nhuom").eq("lenh_id", lenh.id);
    const allDone = (allMau || []).every((m: any) => m.trang_thai === "HoanThanh");
    if (allDone) {
      const tongKg = (allMau || []).reduce((s: number, m: any) => s + (m.so_kg_thuc_te || 0), 0);
      const chiPhiNhuom = (allMau || []).reduce((s: number, m: any) => s + (m.so_kg_thuc_te || 0) * (m.gia_nhuom || 0), 0);
      const chiPhiSoi = lenh.so_kg_soi * (lenh.gia_soi_binh_quan || 0);
      const chiPhiDet = lenh.so_kg_soi * (lenh.gia_det || 0);
      const tongChiPhi = chiPhiSoi + chiPhiDet + chiPhiNhuom;
      const giaVonVai = tongKg > 0 ? tongChiPhi / tongKg : 0;

      const { error: doneErr } = await sb.from("lenh_det_nhuom").update({
        trang_thai: "Hoan_thanh", so_kg_vai_tp: tongKg,
        tong_chi_phi: tongChiPhi, gia_von_vai: giaVonVai,
        ngay_hoan_thanh: new Date().toISOString(),
      }).eq("id", lenh.id);
      if (doneErr) { toast.error(doneErr.message); setLoading((p) => ({ ...p, [mau.id]: false })); return; }

      // Tự động ghi công nợ cho NCC dệt + NCC nhuộm
      const congNoRows: any[] = [];
      if (chiPhiDet > 0) {
        congNoRows.push({
          id: `CNV-${uid()}`, lenh_id: lenh.id,
          ncc_id: lenh.ncc_det_id || "", ten_ncc: lenh.ten_ncc_det || lenh.xuong_det || "Xưởng dệt",
          loai: "Det", so_kg: lenh.so_kg_soi, don_gia: lenh.gia_det || 0, so_tien: chiPhiDet,
          ghi_chu: `Gia công dệt lệnh ${lenh.id} · ${lenh.so_kg_soi.toLocaleString()}kg sợi`,
        });
      }
      if (chiPhiNhuom > 0) {
        congNoRows.push({
          id: `CNV-${uid()}`, lenh_id: lenh.id,
          ncc_id: lenh.ncc_nhuom_id || "", ten_ncc: lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "Xưởng nhuộm",
          loai: "Nhuom", so_kg: tongKg, don_gia: tongKg > 0 ? chiPhiNhuom / tongKg : 0, so_tien: chiPhiNhuom,
          ghi_chu: `Gia công nhuộm lệnh ${lenh.id} · ${(allMau || []).length} màu · ${tongKg.toLocaleString()}kg vải TP`,
        });
      }
      if (congNoRows.length > 0) {
        const { error: cnErr } = await sb.from("cong_no_gia_cong_vai").insert(congNoRows);
        if (cnErr) toast.error(`Lệnh hoàn thành nhưng lỗi ghi công nợ: ${cnErr.message}`);
      }

      toast.success(`🎉 Lệnh ${lenh.id} hoàn thành! Giá vốn ${Math.round(giaVonVai).toLocaleString()}đ/kg · ${tongKg.toLocaleString()}kg vải TP.`);
    } else {
      toast.success(`Nhập kho ${kg.toLocaleString()}kg màu ${mau.ten_mau} thành công`);
    }

    setKgInput((p) => { const n = { ...p }; delete n[mau.id]; return n; });
    setCayInput((p) => { const n = { ...p }; delete n[mau.id]; return n; });
    setLoading((p) => ({ ...p, [mau.id]: false }));
    await load();
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <div>
        <h3 className="font-bold text-teal-800">🎨 Lệnh đang nhuộm ({activeLenhs.length})</h3>
        <p className="text-xs text-slate-400 mt-0.5">Nhuộm xong từng màu → nhập kho. Khi hết tất cả màu → lệnh hoàn thành.</p>
      </div>
      {activeLenhs.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có lệnh nhuộm. Xuất mộc ở tab Kế hoạch nhuộm trước.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          {activeLenhs.map((lenh) => {
            const maus = mauMap[lenh.id] || [];
            const done = maus.filter((m) => m.trang_thai === "HoanThanh").length;
            return (
              <div key={lenh.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 text-xs space-y-3 shadow-sm hover:border-teal-400 hover:shadow-md transition-all">
                {/* Header lệnh */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{lenh.id}</span>
                    <Badge status={lenh.trang_thai} />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-bold text-teal-700">
                      {done}/{maus.length} màu xong
                    </span>
                    <button onClick={() => setViewing(lenh.id)}
                      className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-xs font-bold text-teal-800 hover:bg-teal-100">
                      Xem
                    </button>
                    <button onClick={() => inPhieuLenh(lenh, maus)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 hover:border-teal-400">
                      🖨 In phiếu
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <span>Sợi: <b className="text-slate-800">{lenh.ten_soi || lenh.ma_lo_soi}</b></span>
                  {lenh.so_kg_det_thuc_te != null && lenh.so_kg_det_thuc_te > 0 && (
                    <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-sm font-bold text-blue-700">
                      🧵 {lenh.so_kg_det_thuc_te.toLocaleString()} kg mộc
                    </span>
                  )}
                  {lenh.so_cay_moc != null && lenh.so_cay_moc > 0 && (
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-sm font-bold text-amber-700">
                      📦 {lenh.so_cay_moc} cây
                    </span>
                  )}
                  {lenh.ten_ncc_nhuom && <span className="text-xs text-slate-500">NCC: <b className="text-slate-700">{lenh.ten_ncc_nhuom}</b></span>}
                </div>

                {/* Danh sách màu */}
                {maus.length > 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    {maus.map((mau) => {
                      const isDone = mau.trang_thai === "HoanThanh";
                      const goiYGia = !isDone
                        ? (mau.gia_nhuom > 0 ? mau.gia_nhuom : (lookupGiaGigatex(mau.ten_mau) || getChiTietGia3Khau(mau.vai_sku, undefined, mau.ten_mau).giaNhuom))
                        : 0;
                      const giaVal = !isDone
                        ? (giaNhuomInput[mau.id] ?? (goiYGia ? String(goiYGia) : ""))
                        : "";
                      let mauHexColor = guessHex(mau.ten_mau);
                      let mauSoCayDK: number | null = null;
                      let mauXuong = "";
                      try {
                        const gc = JSON.parse((mau as any).ghi_chu || "");
                        mauHexColor = gc.hex || mauHexColor;
                        mauSoCayDK = gc.so_cay || null;
                        mauXuong = gc.xuong || "";
                      } catch { mauHexColor = (mau as any).ghi_chu || mauHexColor; }
                      const haoHutKgPct = mau.so_kg_du_kien > 0 && mau.so_kg_thuc_te != null
                        ? ((mau.so_kg_du_kien - mau.so_kg_thuc_te) / mau.so_kg_du_kien * 100) : null;
                      return (
                        <div key={mau.id} className={`border-b border-slate-50 last:border-0 p-2.5 ${isDone ? "bg-emerald-50" : ""}`}>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="inline-block h-6 w-6 shrink-0 rounded-full border-2 border-white shadow-md ring-1 ring-slate-200"
                                  style={{ backgroundColor: mauHexColor }} />
                                <div>
                                  <div className={`text-sm font-bold ${isDone ? "text-emerald-700" : "text-slate-800"}`}>
                                    {isDone ? "✅" : "⏳"} {mau.ten_mau}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono">{mau.vai_sku}
                                    {mauXuong && <span className="ml-1.5 rounded bg-orange-100 px-1 py-0.5 text-orange-700 font-semibold">{mauXuong}</span>}
                                  </div>
                                </div>
                                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">
                                  {mauSoCayDK != null ? `${mauSoCayDK} cây DK` : `${mau.so_kg_du_kien.toFixed(1)} kg DK`}
                                </span>
                                {isDone && mau.so_kg_thuc_te != null && (
                                  <div className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                                    <span>✓ {mau.so_kg_thuc_te.toLocaleString()} kg</span>
                                    <span className="text-slate-400">· {mau.gia_nhuom.toLocaleString()}đ/kg</span>
                                    {haoHutKgPct != null && (
                                      <span className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${haoHutKgPct > 5 ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
                                        HH {haoHutKgPct.toFixed(1)}%
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            {!isDone && (
                              <div className="flex items-end gap-2 shrink-0 flex-wrap">
                                <label className="flex flex-col gap-0.5">
                                  <span className="text-xs font-bold text-amber-700 uppercase tracking-wide">Giá nhuộm đ/kg</span>
                                  <input type="number" min={0}
                                    placeholder={goiYGia ? String(goiYGia) : "đ/kg"}
                                    className="w-28 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2.5 text-sm font-semibold text-right text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
                                    value={giaVal}
                                    onChange={(e) => setGiaNhuomInput((p) => ({ ...p, [mau.id]: e.target.value }))}
                                  />
                                </label>
                                <label className="flex flex-col gap-0.5">
                                  <span className="text-xs font-bold text-violet-700 uppercase tracking-wide">Số cây TP</span>
                                  <input type="number" min={0} step={1}
                                    placeholder="cây"
                                    className="w-20 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-2.5 text-sm font-semibold text-right text-violet-900 focus:outline-none focus:ring-2 focus:ring-violet-400"
                                    value={cayInput[mau.id] || ""}
                                    onChange={(e) => setCayInput((p) => ({ ...p, [mau.id]: e.target.value }))}
                                  />
                                </label>
                                <label className="flex flex-col gap-0.5">
                                  <span className="text-xs font-bold text-emerald-700 uppercase tracking-wide">Kg vải TP</span>
                                  <input type="number" min={0} step={0.1}
                                    placeholder="0.0"
                                    className="w-24 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2.5 text-sm font-semibold text-right text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                                    value={kgInput[mau.id] || ""}
                                    onChange={(e) => setKgInput((p) => ({ ...p, [mau.id]: e.target.value }))}
                                  />
                                </label>
                                <button
                                  disabled={loading[mau.id] || !kgInput[mau.id] || !giaVal}
                                  onClick={() => hoanThanhMau(lenh, mau)}
                                  className="rounded-lg bg-emerald-500 px-3 py-2.5 text-sm font-bold text-white whitespace-nowrap disabled:opacity-40 hover:bg-emerald-600">
                                  {loading[mau.id] ? "..." : "Nhập kho"}
                                </button>
                              </div>
                            )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-center text-xs opacity-50 py-2">
                    Lệnh cũ — không có màu chi tiết. Nhập kho TP ở mục lệnh cũ.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
      <LichSuLenh lenhs={historyLenhs} mauMap={mauMap} congNoMap={congNoMap} onRefresh={load} />
      {viewLenh && (
        <LenhDetailModal title={`${viewLenh.id} — Chi tiết lệnh`} onClose={() => setViewing(null)}>
          <LenhDetailContent lenh={viewLenh} maus={mauMap[viewLenh.id] || []} congNo={congNoMap[viewLenh.id] || []} />
        </LenhDetailModal>
      )}
    </div>
  );
}

function LenhHoanThanh({ user }: { user: any }) {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("lenh_det_nhuom").select("*").eq("trang_thai", "Hoan_thanh").order("ngay_tao", { ascending: false });
    const ls = data || [];
    setLenhs(ls);
    if (ls.length > 0) {
      const ids = ls.map((l) => l.id);
      const [mRes, cnRes] = await Promise.all([
        sb.from("lenh_nhuom_mau").select("*").in("lenh_id", ids).order("ngay_tao"),
        sb.from("cong_no_gia_cong_vai").select("*").in("lenh_id", ids),
      ]);
      const map: Record<string, NhuomMau[]> = {};
      for (const m of (mRes.data || [])) {
        if (!map[m.lenh_id]) map[m.lenh_id] = [];
        map[m.lenh_id].push(m);
      }
      setMauMap(map);
      const cnMap: Record<string, CongNoRow[]> = {};
      for (const c of (cnRes.data || [])) {
        if (!cnMap[c.lenh_id]) cnMap[c.lenh_id] = [];
        cnMap[c.lenh_id].push(c);
      }
      setCongNoMap(cnMap);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const expandedLenh = lenhs.find((l) => l.id === expanded) || null;
  const expandedMaus = expanded ? (mauMap[expanded] || []) : [];
  const expandedCongNo = expanded ? (congNoMap[expanded] || []) : [];

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <h3 className="font-bold text-teal-800">✅ Lệnh đã hoàn thành ({lenhs.length})</h3>
      {lenhs.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có lệnh nào hoàn thành. Hoàn thành tất cả màu nhuộm để xuất hiện ở đây.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          {lenhs.map((lenh) => {
            const maus = mauMap[lenh.id] || [];
            const congNo = congNoMap[lenh.id] || [];
            return (
              <div key={lenh.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 text-xs space-y-2 shadow-sm hover:border-teal-400 hover:shadow-md transition-all">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">{lenh.id}</span>
                      <Badge status={lenh.trang_thai} />
                    </div>
                    <div className="text-slate-500 space-x-2">
                      <span>Sợi: <b className="text-slate-800">{lenh.ten_soi || lenh.ma_lo_soi}</b></span>
                      {lenh.so_kg_vai_tp != null && <span>Vải TP: <b className="text-emerald-700">{lenh.so_kg_vai_tp.toLocaleString()}kg</b></span>}
                      {lenh.so_cay_moc != null && lenh.so_cay_moc > 0 && <span>Cây: <b>{lenh.so_cay_moc}</b></span>}
                      {(lenh.ten_ncc_det || lenh.xuong_det) && <span>Dệt: <b>{lenh.ten_ncc_det || lenh.xuong_det}</b></span>}
                      {lenh.ten_ncc_nhuom && <span>Nhuộm: <b>{lenh.ten_ncc_nhuom}</b></span>}
                      {lenh.gia_von_vai != null && lenh.gia_von_vai > 0 && (
                        <span>Giá vốn: <b className="text-teal-700">{Math.round(lenh.gia_von_vai).toLocaleString()}đ/kg</b></span>
                      )}
                    </div>
                  </div>
                  {/* Actions */}
                  <div className="flex shrink-0 gap-1">
                    <button onClick={() => setExpanded(lenh.id)}
                      className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 font-bold text-teal-800 hover:bg-teal-100">
                      Xem
                    </button>
                    <button onClick={() => inPhieuLenh(lenh, maus, congNo)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-700 hover:border-teal-400">
                      🖨 In phiếu
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {expandedLenh && (
        <LenhDetailModal title={`✅ ${expandedLenh.id} — Chi tiết lệnh hoàn thành`} onClose={() => setExpanded(null)}>
          <LenhDetailContent lenh={expandedLenh} maus={expandedMaus} congNo={expandedCongNo} />
        </LenhDetailModal>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 4. KHO VẢI TP PANEL
// ═══════════════════════════════════════════════════════════════════════════════
function KhoTPPanel() {
  const [sub, setSub] = useState<"ton" | "kehoach" | "loisoi" | "loinhuom">("ton");
  return (
    <div>
      <SubTabs
        tabs={[
          { k: "ton"      as const, l: "🎁 Kho vải TP" },
          { k: "kehoach"  as const, l: "📋 Kế hoạch nhuộm" },
          { k: "loisoi"   as const, l: "🔴 Vải lỗi sợi/dệt" },
          { k: "loinhuom" as const, l: "🟠 Vải lỗi nhuộm" },
        ]}
        active={sub} onSelect={setSub} activeClass="text-emerald-700"
      />
      {sub === "ton"      && <KhoTPTonKho />}
      {sub === "kehoach"  && <KhoTPKeHoachNhuom />}
      {sub === "loisoi"   && <KhoVaiLoi loai="VaiLoiSoi"   title="Vải lỗi sợi / dệt"  color="rose" />}
      {sub === "loinhuom" && <KhoVaiLoi loai="VaiLoiNhuom" title="Vải lỗi nhuộm"       color="orange" />}
    </div>
  );
}

function KhoTPTonKho() {
  const [kho, setKho] = useState<KhoItem[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [khoModal, setKhoModal] = useState<{ open: boolean; mode: "add" | "edit"; item: Partial<KhoItem> }>({ open: false, mode: "add", item: {} });

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("kho").select("*").eq("loai", "Vai").order("ten_vt");
    setKho(data || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Realtime: tự cập nhật khi kho vải thay đổi
  useEffect(() => {
    const client = sb;
    if (!client) return;
    const ch = client.channel("khotp-tonkho-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "kho", filter: "loai=eq.Vai" },
        () => { void load(); }
      ).subscribe();
    return () => { client.removeChannel(ch); };
  }, [load]);

  const luuGiaNhuom = async (sku: string) => {
    if (!sb) return;
    const gia = parseFloat(priceInput);
    if (isNaN(gia) || gia < 0) { toast.error("Giá không hợp lệ"); return; }
    setSaving(true);
    const { error } = await sb.from("kho").update({ don_gia: gia }).eq("sku", sku);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    setKho((p) => p.map((k) => k.sku === sku ? { ...k, don_gia: gia } : k));
    setEditingSku(null);
    toast.success(`Đã cập nhật đơn giá vải ${sku}: ${gia.toLocaleString()}đ/kg`);
  };

  const saveVai = async () => {
    if (!sb) return;
    const { item, mode } = khoModal;
    if (!item.sku?.trim() || !item.ten_vt?.trim()) { toast.error("Nhập mã SKU và tên vải"); return; }
    const sku = item.sku.trim().toUpperCase();
    const payload = {
      ten_vt: item.ten_vt.trim(),
      dvt: item.dvt || "kg",
      ton_kho: Number(item.ton_kho) || 0,
      ton_cay: item.ton_cay ? Number(item.ton_cay) : null,
      don_gia: item.don_gia ? Number(item.don_gia) : null,
      mau_sac: item.mau_sac?.trim() || null,
      loai_chi_tiet: item.loai_chi_tiet?.trim() || null,
      ma_ncc: item.ma_ncc?.trim() || null,
      ghi_chu: item.ghi_chu?.trim() || null,
      loai: "Vai",
    };
    const { error } = mode === "add"
      ? await sb.from("kho").insert({ sku, ...payload })
      : await sb.from("kho").update(payload).eq("sku", sku);
    if (error) { toast.error(error.message); return; }
    toast.success(mode === "add" ? "Đã thêm mã vải mới" : "Đã cập nhật");
    setKhoModal({ open: false, mode: "add", item: {} });
    await load();
  };

  const deleteVai = async (sku: string, tenVt: string, tonKho: number) => {
    if (!sb) return;
    const msg = tonKho > 0
      ? `⚠️ Vải "${sku} · ${tenVt}" còn ${tonKho.toLocaleString()}kg trong kho!\n\nVẫn muốn xóa mã vải này?`
      : `Xóa mã vải "${sku} · ${tenVt}" khỏi kho vải TP?`;
    if (!window.confirm(msg)) return;
    const { error } = await sb.from("kho").delete().eq("sku", sku);
    if (error) { toast.error(error.message); return; }
    toast.success("Đã xóa"); await load();
  };

  const conHang  = kho.filter((x) => x.ton_kho > 0);
  const hetHang  = kho.filter((x) => x.ton_kho <= 0);
  const tongKg   = conHang.reduce((s, x) => s + x.ton_kho, 0);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-emerald-700">🎁 Kho vải thành phẩm ({kho.length} loại)</h3>
          <div className="mt-1 flex gap-3 text-xs text-slate-500">
            <span>Còn hàng: <b className="text-emerald-700">{conHang.length} loại · {tongKg.toLocaleString()} kg</b></span>
            {hetHang.length > 0 && <span>Hết hàng: <b className="text-slate-400">{hetHang.length} loại</b></span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setKhoModal({ open: true, mode: "add", item: { dvt: "kg", loai: "Vai" } })}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">
            ➕ Thêm màu
          </button>
          <DataViewToggle onChange={setViewMode} />
        </div>
      </div>

      {kho.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có vải TP. Hoàn thành lệnh nhuộm để nhập kho.</p>
      ) : viewMode === "card" ? (
        <EntityCardGrid cols={4}>
          {kho.map((item) => {
            const het = item.ton_kho <= 0;
            const isEditing = editingSku === item.sku;
            const giaNhuomGoiY = !item.don_gia
              ? getChiTietGia3Khau(item.sku, undefined, item.ten_vt).giaNhuom
              : 0;
            return (
              <div key={item.sku} className={`rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-0 shadow-sm hover:shadow-md hover:border-teal-400 transition-all ${het ? "opacity-50" : ""}`}>
                {/* Ảnh mẫu màu vải thật (lấy từ thư viện swatch Kho Vải Thành Phẩm) */}
                <div className="relative h-20 w-full border-b border-slate-100 bg-slate-100">
                  <img src={getFabricSwatchImage(item.ten_vt, item.sku)} alt={item.ten_vt}
                    className="h-full w-full object-cover" loading="lazy" />
                  {het && (
                    <span className="absolute right-2 top-2 rounded bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-bold text-white">Hết hàng</span>
                  )}
                </div>
                <div className="p-3">
                  <div className="flex items-start justify-between gap-1">
                    <div>
                      <div className="flex items-center gap-1.5">
                        {item.mau_sac && (
                          <span style={{ background: item.mau_sac }} className="inline-block h-3 w-3 rounded-full border border-white shadow-sm shrink-0" title={item.mau_sac} />
                        )}
                        <span className={`font-mono font-bold ${het ? "text-slate-400" : "text-emerald-700"}`}>{item.sku}</span>
                      </div>
                      <div className="truncate text-sm text-slate-600">{item.ten_vt}</div>
                      {item.loai_chi_tiet && <div className="text-[11px] text-slate-400">{item.loai_chi_tiet}</div>}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => setKhoModal({ open: true, mode: "edit", item: { ...item, ton_kho: item.ton_kho, don_gia: item.don_gia } })}
                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] hover:bg-slate-200" title="Sửa">✏️</button>
                      <button onClick={() => deleteVai(item.sku, item.ten_vt, item.ton_kho)}
                        className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] hover:bg-red-100" title="Xóa (chỉ khi hết hàng)">🗑️</button>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Đơn giá vải</span>
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <input type="number" autoFocus min={0} value={priceInput}
                          onChange={(e) => setPriceInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") luuGiaNhuom(item.sku); if (e.key === "Escape") setEditingSku(null); }}
                          className="w-20 rounded border border-emerald-300 px-1.5 py-0.5 text-right text-xs" />
                        <button disabled={saving} onClick={() => luuGiaNhuom(item.sku)}
                          className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700">✓</button>
                      </div>
                    ) : (
                      <button onClick={() => { setEditingSku(item.sku); setPriceInput(String(item.don_gia || giaNhuomGoiY || "")); }}
                        className={`font-semibold underline decoration-dotted ${item.don_gia ? "text-slate-700" : "text-amber-600"}`}
                        title={!item.don_gia ? "Giá tạm tính từ bảng giá 3 khâu — bấm để chốt đơn giá cho mã vải này" : undefined}>
                        {item.don_gia
                          ? `${item.don_gia.toLocaleString()}đ/kg`
                          : giaNhuomGoiY
                            ? `~${giaNhuomGoiY.toLocaleString()}đ/kg`
                            : "Chưa có · nhập"}
                      </button>
                    )}
                  </div>

                  <div className={`mt-3 flex items-center justify-between rounded-xl border px-3 py-2 ${het ? "border-slate-100 bg-slate-50" : "border-emerald-100 bg-emerald-50/60"}`}>
                    <span>
                      <span className={`text-lg font-black ${het ? "text-slate-400" : "text-emerald-800"}`}>{item.ton_kho.toLocaleString()}</span>
                      <span className={`ml-1 text-xs font-semibold ${het ? "text-slate-400" : "text-emerald-600"}`}>{item.dvt}</span>
                    </span>
                    {het
                      ? <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">Hết hàng</span>
                      : <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">Còn hàng</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </EntityCardGrid>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-bold text-slate-500">
                <th className="px-3 py-2">Ảnh</th>
                <th className="px-3 py-2">Mã SKU</th>
                <th className="px-3 py-2">Tên vải</th>
                <th className="px-3 py-2">Màu</th>
                <th className="px-3 py-2 text-right">Đơn giá</th>
                <th className="px-3 py-2 text-right">Tồn kho</th>
                <th className="px-3 py-2 text-right">Tồn cây</th>
                <th className="px-3 py-2 text-center">Trạng thái</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {kho.map((item) => {
                const het = item.ton_kho <= 0;
                return (
                  <tr key={item.sku} className={`border-b border-slate-50 last:border-0 ${het ? "opacity-50" : "hover:bg-emerald-50/40"}`}>
                    <td className="px-3 py-2.5">
                      <img src={getFabricSwatchImage(item.ten_vt, item.sku)} alt={item.ten_vt} loading="lazy"
                        className="h-9 w-9 rounded-lg border-2 border-white object-cover shadow ring-1 ring-slate-200" />
                    </td>
                    <td className={`px-3 py-2.5 font-mono font-bold ${het ? "text-slate-400" : "text-emerald-700"}`}>{item.sku}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      <div>{item.ten_vt}</div>
                      {item.loai_chi_tiet && <div className="text-[11px] text-slate-400">{item.loai_chi_tiet}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      {item.mau_sac ? (
                        <div className="flex items-center gap-1.5">
                          <span style={{ background: item.mau_sac }} className="inline-block h-4 w-4 rounded-full border border-slate-200 shadow-sm shrink-0" />
                          <span className="text-xs text-slate-500 font-mono">{item.mau_sac}</span>
                        </div>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                      {item.don_gia ? `${item.don_gia.toLocaleString()}đ` : "—"}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-bold tabular-nums ${het ? "text-slate-400" : "text-emerald-800"}`}>{item.ton_kho.toLocaleString()} {item.dvt}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">
                      {item.ton_cay ? `${item.ton_cay.toLocaleString()} cây` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {het
                        ? <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">Hết hàng</span>
                        : <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">Còn hàng</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex gap-1 justify-center">
                        <button onClick={() => setKhoModal({ open: true, mode: "edit", item: { ...item } })}
                          className="rounded bg-slate-100 px-2 py-1 text-xs hover:bg-slate-200" title="Sửa">✏️</button>
                        <button onClick={() => deleteVai(item.sku, item.ten_vt, item.ton_kho)}
                          className="rounded bg-red-50 px-2 py-1 text-xs hover:bg-red-100" title="Xóa (chỉ khi hết hàng)">🗑️</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Thêm / Sửa mã vải — đầy đủ thông tin */}
      {khoModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="mb-4 font-bold text-emerald-700">
              {khoModal.mode === "add" ? "➕ Thêm mã vải mới" : `✏️ Sửa: ${khoModal.item.sku}`}
            </h3>
            <div className="space-y-3">
              {/* Row 1: SKU + DVT */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Mã SKU *</label>
                  <input disabled={khoModal.mode === "edit"}
                    value={khoModal.item.sku || ""}
                    onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, sku: e.target.value } }))}
                    placeholder="VAI-21"
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base font-mono uppercase disabled:bg-slate-50 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Đơn vị (DVT)</label>
                  <input value={khoModal.item.dvt || "kg"}
                    onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, dvt: e.target.value } }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                </div>
              </div>
              {/* Row 2: Tên vải */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-600">Tên vải / màu *</label>
                <input value={khoModal.item.ten_vt || ""}
                  onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, ten_vt: e.target.value } }))}
                  placeholder="VD: TRẮNG SỮA, XÁM CHÌ 035..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
              </div>
              {/* Row 3: Màu sắc + Loại chi tiết */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Mã màu (hex)</label>
                  <div className="flex items-center gap-2">
                    <input type="color"
                      value={khoModal.item.mau_sac?.startsWith("#") ? khoModal.item.mau_sac : "#aaaaaa"}
                      onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, mau_sac: e.target.value } }))}
                      className="h-10 w-12 cursor-pointer rounded-lg border border-slate-300 p-0.5" />
                    <input value={khoModal.item.mau_sac || ""}
                      onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, mau_sac: e.target.value } }))}
                      placeholder="#ffffff hoặc RED"
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-3 text-sm font-mono focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Loại chi tiết</label>
                  <input value={khoModal.item.loai_chi_tiet || ""}
                    onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, loai_chi_tiet: e.target.value } }))}
                    placeholder="VD: Cotton 100%, PE 65/35"
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                </div>
              </div>
              {/* Row 4: Tồn kho + Tồn cây */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Tồn kho (kg)</label>
                  <input type="number" min={0} value={khoModal.item.ton_kho ?? ""}
                    onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, ton_kho: Number(e.target.value) } }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right tabular-nums focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Tồn cây</label>
                  <input type="number" min={0} value={khoModal.item.ton_cay ?? ""}
                    onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, ton_cay: Number(e.target.value) } }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right tabular-nums focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                </div>
              </div>
              {/* Row 5: Đơn giá + Mã NCC */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Đơn giá vải (đ/kg)</label>
                  <input type="number" min={0} value={khoModal.item.don_gia ?? ""}
                    onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, don_gia: Number(e.target.value) } }))}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base text-right tabular-nums focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-600">Mã NCC</label>
                  <input value={khoModal.item.ma_ncc || ""}
                    onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, ma_ncc: e.target.value } }))}
                    placeholder="NCC-01"
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base font-mono focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                </div>
              </div>
              {/* Row 6: Ghi chú */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-600">Ghi chú</label>
                <input value={khoModal.item.ghi_chu || ""}
                  onChange={(e) => setKhoModal((p) => ({ ...p, item: { ...p.item, ghi_chu: e.target.value } }))}
                  placeholder="Thêm ghi chú (tuỳ chọn)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setKhoModal({ open: false, mode: "add", item: {} })}
                className="rounded-xl border border-slate-300 px-4 py-3 text-sm hover:bg-slate-50">Huỷ</button>
              <button onClick={saveVai}
                className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700">
                {khoModal.mode === "add" ? "Thêm vào kho" : "Lưu thay đổi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KhoTPKeHoachNhuom() {
  const [pipeline, setPipeline] = useState<{ daDet: LenhDN[]; dangNhuom: LenhDN[]; hoanThanh: LenhDN[] }>({
    daDet: [], dangNhuom: [], hoanThanh: [],
  });

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("lenh_det_nhuom").select("*")
      .in("trang_thai", ["Da_det", "Dang_nhuom", "Hoan_thanh"])
      .order("ngay_tao", { ascending: false })
      .limit(50);
    const all = data || [];
    setPipeline({
      daDet:      all.filter((l) => l.trang_thai === "Da_det"),
      dangNhuom:  all.filter((l) => l.trang_thai === "Dang_nhuom"),
      hoanThanh:  all.filter((l) => l.trang_thai === "Hoan_thanh").slice(0, 10),
    });
  }, []);

  useEffect(() => { void load(); }, [load]);

  const Section = ({ title, lenhs, emptyMsg }: { title: string; lenhs: LenhDN[]; emptyMsg: string }) => (
    <div className="mb-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-xs font-bold text-slate-600">{title}</span>
        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold">{lenhs.length}</span>
      </div>
      {lenhs.length === 0 ? (
        <p className="text-center text-xs opacity-50 py-2">{emptyMsg}</p>
      ) : (
        <div className="space-y-1">
          {lenhs.map((l) => (
            <div key={l.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-white p-2 text-xs shadow-sm">
              <div>
                <span className="font-mono font-bold text-slate-600">{l.id}</span>
                <span className="ml-1.5 text-slate-500">{l.ten_soi || l.ma_lo_soi}</span>
                {l.mau_nhuom && <span className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-slate-600">{l.mau_nhuom}</span>}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-slate-400">{l.so_kg_soi.toLocaleString()}kg sợi</span>
                {l.so_kg_vai_tp != null && (
                  <span className="font-bold text-emerald-600">→ {l.so_kg_vai_tp.toLocaleString()}kg vải</span>
                )}
                <Badge status={l.trang_thai} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
      <h3 className="mb-4 font-bold text-emerald-700">📋 Pipeline nhuộm vải</h3>
      <Section
        title="⏳ Vải mộc chờ nhuộm (Da_det)"
        lenhs={pipeline.daDet}
        emptyMsg="Không có vải mộc nào chờ nhuộm"
      />
      <Section
        title="🎨 Đang nhuộm (Dang_nhuom)"
        lenhs={pipeline.dangNhuom}
        emptyMsg="Không có lệnh nào đang nhuộm"
      />
      <Section
        title="✅ Đã hoàn thành gần đây"
        lenhs={pipeline.hoanThanh}
        emptyMsg="Chưa có lệnh nào hoàn thành"
      />
    </div>
  );
}

// ─── Kho vải lỗi (dùng chung cho sợi/dệt và nhuộm) ───────────────────────────
function KhoVaiLoi({ loai, title, color }: { loai: string; title: string; color: "rose" | "orange" }) {
  const [items, setItems] = useState<KhoItem[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ sku: "", ten_vt: "", so_kg: "", ghi_chu: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("kho").select("*").eq("loai", loai).order("ten_vt");
    setItems(data || []);
  }, [loai]);

  useEffect(() => { void load(); }, [load]);

  const tongKg = items.reduce((s, x) => s + x.ton_kho, 0);

  const colorCls = color === "rose"
    ? { border: "border-rose-200", bg: "bg-rose-50", text: "text-rose-700", badge: "bg-rose-100 text-rose-700", btn: "bg-rose-500 hover:bg-rose-600" }
    : { border: "border-orange-200", bg: "bg-orange-50", text: "text-orange-700", badge: "bg-orange-100 text-orange-700", btn: "bg-orange-500 hover:bg-orange-600" };

  const handleSave = async () => {
    if (!sb || !form.sku.trim() || !form.ten_vt.trim() || !form.so_kg) return;
    setSaving(true);
    const kg = parseFloat(form.so_kg) || 0;
    const sku = form.sku.trim().toUpperCase();

    await sb.from("giao_dich_kho").insert({
      sku, loai, ten_vt: form.ten_vt.trim(), so_luong: kg, loai_gd: "nhap",
      ghi_chu: form.ghi_chu.trim() || `Nhập vải lỗi: ${title}`,
      ngay_gd: new Date().toISOString().slice(0, 10),
    });

    const { data: existing } = await sb.from("kho").select("ton_kho").eq("sku", sku).maybeSingle();
    await sb.from("kho").upsert({
      sku, loai, ten_vt: form.ten_vt.trim(), dvt: "kg",
      ton_kho: (existing?.ton_kho || 0) + kg,
    }, { onConflict: "sku" });

    setForm({ sku: "", ten_vt: "", so_kg: "", ghi_chu: "" });
    setShowForm(false);
    setSaving(false);
    await load();
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className={`font-bold ${colorCls.text}`}>
            {color === "rose" ? "🔴" : "🟠"} {title}
          </h3>
          <div className="text-xs text-slate-500 mt-0.5">
            {items.length} lô · tổng <b>{tongKg.toLocaleString()} kg</b>
          </div>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold text-white transition ${colorCls.btn}`}
        >
          {showForm ? "Huỷ" : "+ Ghi nhận lỗi"}
        </button>
      </div>

      {/* Form ghi nhận */}
      {showForm && (
        <div className={`rounded-xl border p-3 space-y-2 ${colorCls.border} ${colorCls.bg}`}>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Mã lô vải lỗi *</label>
              <input
                className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-mono uppercase"
                placeholder="VD: LOI-DET-001"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Số kg lỗi *</label>
              <input
                type="number" min="0" step="0.1"
                className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                placeholder="0.0 kg"
                value={form.so_kg}
                onChange={(e) => setForm({ ...form, so_kg: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Tên / mô tả vải *</label>
            <input
              className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
              placeholder="VD: Vải cotton đen lỗi dệt vân"
              value={form.ten_vt}
              onChange={(e) => setForm({ ...form, ten_vt: e.target.value })}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Mô tả lỗi</label>
            <input
              className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
              placeholder="VD: Lỗi đứt sợi dọc, loang màu..."
              value={form.ghi_chu}
              onChange={(e) => setForm({ ...form, ghi_chu: e.target.value })}
            />
          </div>
          <button
            disabled={saving || !form.sku || !form.ten_vt || !form.so_kg}
            onClick={handleSave}
            className={`w-full rounded-xl py-2 text-xs font-bold text-white transition disabled:opacity-50 ${colorCls.btn}`}
          >
            {saving ? "Đang lưu..." : "Lưu ghi nhận lỗi"}
          </button>
        </div>
      )}

      {/* Danh sách */}
      {items.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-50">
          Chưa có vải lỗi nào được ghi nhận.
        </p>
      ) : (
        <div className="space-y-1.5">
          {items.map((item) => (
            <div key={item.sku} className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs ${colorCls.border} ${colorCls.bg}`}>
              <div className="min-w-0">
                <span className="font-mono font-bold text-slate-700">{item.sku}</span>
                <span className="ml-2 truncate text-slate-600">{item.ten_vt}</span>
              </div>
              <span className={`ml-3 shrink-0 rounded-lg px-2 py-0.5 font-bold ${colorCls.badge}`}>
                {item.ton_kho.toLocaleString()} kg
              </span>
            </div>
          ))}
          <div className={`rounded-xl px-3 py-2 text-right text-xs font-bold ${colorCls.badge}`}>
            Tổng: {tongKg.toLocaleString()} kg vải lỗi
          </div>
        </div>
      )}
    </div>
  );
}
