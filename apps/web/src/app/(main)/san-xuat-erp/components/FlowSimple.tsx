"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { toPng } from "html-to-image";
import * as XLSX from "xlsx";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { supabase as sb } from "@/lib/supabase/client";
import { Plus, Trash2, Sparkles, Loader2, X, Bell } from "lucide-react";
import { useNhaCungCap, thuocNhomSanXuatVai } from "@/lib/data/nha-cung-cap-store";
import { ChungTuUploaderCompact } from "./ChungTuUploaderCompact";
import { getVoucherFilesSync, loadVoucherFiles, saveVoucherFiles } from "@/lib/voucher-image-store";
import { RollQrLabelModal, loadRollColorAppliedMap, saveRollColorAppliedEntry, type RollColorAppliedEntry } from "./RollQrLabelModal";
import { EXCEL_VAI_SPECS_26 } from "@/lib/data/danh-muc-mau-vai-specs";
import type { UploadedFile } from "@/components/ui/ImageUploader";
import { DataViewToggle, type ViewMode } from "@/components/DataViewToggle";
import { EntityCardGrid } from "@/components/EntityCard";
import { getFabricSwatchImage } from "@/lib/fabric-swatches";
import { getAllInventory, syncInventoryWithSupabase } from "@/lib/inventory-engine";
import { useSession } from "@/components/session-provider";
import { getChiTietGia3Khau } from "@/lib/fabric-cost-breakdown";
import {
  fetchKeHoach30Ngay,
  gomTheoMau,
  KE_HOACH_30_NGAY_CHANGED_EVENT,
  type GomTheoMau,
} from "@/lib/data/ke-hoach-30-ngay-store";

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
  if (n.includes("đỏ") || n.includes("red")) return "#e53935";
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
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>body{font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px;font-size:13px;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}h1{font-size:18px;margin:0 0 4px}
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

function formatDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function peekNextLsxvCode(): string {
  const key = formatDateKey();
  if (typeof window === "undefined") return `IDLSXV-${key}-001`;
  const cur = Number(localStorage.getItem(`mimin_lsxv_seq_${key}`) || "0") || 0;
  return `IDLSXV-${key}-${String(cur + 1).padStart(3, "0")}`;
}

function generateNextLsxvCode(): string {
  const key = formatDateKey();
  if (typeof window === "undefined") return `IDLSXV-${key}-${String(Math.floor(Math.random() * 900) + 100)}`;
  const storageKey = `mimin_lsxv_seq_${key}`;
  const next = (Number(localStorage.getItem(storageKey) || "0") || 0) + 1;
  try { localStorage.setItem(storageKey, String(next)); } catch { /* ignore */ }
  return `IDLSXV-${key}-${String(next).padStart(3, "0")}`;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const SL: Record<string, string> = {
  Dang_det: "Đang dệt", Da_det: "Đã dệt (Mộc) · Chưa nhận mộc", Dang_nhuom: "Đã nhận mộc · Đang nhuộm", Hoan_thanh: "Hoàn thành",
};
const SC: Record<string, string> = {
  Dang_det: "bg-cyan-50 text-cyan-800 border-cyan-200",
  Da_det: "bg-amber-50 text-amber-800 border-amber-200",
  Dang_nhuom: "bg-rose-50 text-rose-700 border-rose-200",
  Hoan_thanh: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

const MAIN_STEPS: { k: MainStep; num: string; l: string; sub: string }[] = [
  { k: "soi", num: "01", l: "Sợi", sub: "Nhập & tồn sợi" },
  { k: "detmoc", num: "02", l: "Dệt mộc", sub: "Lệnh dệt & mộc" },
  { k: "nhuom", num: "03", l: "Nhuộm vải", sub: "Mẻ nhuộm & màu" },
  { k: "khotp", num: "04", l: "Kho vải TP", sub: "Thành phẩm & lỗi" },
];

// ─── Shared helpers ───────────────────────────────────────────────────────────
export interface FlowTabCounts {
  soi: { danhap: number; kehoach: number; hoanthanh: number };
  detmoc: { kehoach: number; masoi: number; dadett: number; hoanthanh: number; loidet: number; congnodet: number };
  nhuom: { masoinhuom: number; dangnhuom: number; xuatgiao: number; hoanthanh: number; loinhuom: number; congnonhuom: number };
  khotp: { ton: number; kehoach: number; loi: number };
}

const EMPTY_FLOW_COUNTS: FlowTabCounts = {
  soi: { danhap: 0, kehoach: 0, hoanthanh: 0 },
  detmoc: { kehoach: 0, masoi: 0, dadett: 0, hoanthanh: 0, loidet: 0, congnodet: 0 },
  nhuom: { masoinhuom: 0, dangnhuom: 0, xuatgiao: 0, hoanthanh: 0, loinhuom: 0, congnonhuom: 0 },
  khotp: { ton: 0, kehoach: 0, loi: 0 },
};

export function useFlowTabCounts(user: any): FlowTabCounts {
  const [counts, setCounts] = useState<FlowTabCounts>(EMPTY_FLOW_COUNTS);

  const loadCounts = useCallback(async () => {
    try {
      let lenhs: any[] = [];
      let khoRows: any[] = [];
      let khSoiRows: any[] = [];
      if (sb) {
        const [lRes, kRes, khRes] = await Promise.all([
          sb.from("lenh_det_nhuom").select("id,trang_thai,ncc_det_id,ten_ncc_det,xuong_det,ghi_chu,ma_lo_soi").limit(500),
          sb.from("kho").select("id,loai,ton_kho").limit(500),
          sb.from("ke_hoach_soi").select("id,trang_thai").limit(300),
        ]);
        lenhs = lRes.data || [];
        khoRows = kRes.data || [];
        khSoiRows = khRes.data || [];
      }

      const haiDuong = isHaiDuongUser(user);
      const detLenhs = haiDuong ? lenhs.filter(matchesHaiDuongLenh) : lenhs;

      let loiDet = 0;
      let loiNhuom = 0;
      let loiChuaPhanLoai = 0;
      let nhuomDaXongIds: string[] = [];
      let daNhapKhoIds: string[] = [];
      let congNoPaid: Record<string, boolean> = {};
      if (typeof window !== "undefined") {
        try {
          const loiMap = JSON.parse(localStorage.getItem("mimin_loi_roll_details") || "{}");
          for (const v of Object.values(loiMap) as any[]) {
            const st = String(v?.stage || "");
            if (st === "det") loiDet++;
            else if (st === "nhuom") loiNhuom++;
            else if (v && !st) loiChuaPhanLoai++;
          }
        } catch {}
        try { nhuomDaXongIds = JSON.parse(localStorage.getItem("mimin_nhuom_da_xong_ids") || "[]"); } catch {}
        try { daNhapKhoIds = JSON.parse(localStorage.getItem("mimin_da_nhap_kho_vai_ids") || "[]"); } catch {}
        try { congNoPaid = JSON.parse(localStorage.getItem("mimin_cong_no_paid_map") || "{}"); } catch {}
      }

      const soiKho = khoRows.filter((k) => String(k.loai || "").toLowerCase().includes("soi"));
      const vaiTpKho = khoRows.filter((k) => String(k.loai || "") === "Vai" && (Number(k.ton_kho) || 0) > 0);
      const khSoiPending = khSoiRows.filter((k) => String(k.trang_thai || "") !== "Hoan_thanh");

      const detKeHoach = detLenhs.filter((l) => l.trang_thai === "Moi_tao" || l.trang_thai === "Cho_det").length;
      const detDangDet = detLenhs.filter((l) => l.trang_thai === "Dang_det").length;
      const detDaDet = detLenhs.filter((l) => l.trang_thai === "Da_det").length;
      const detHoanThanh = detLenhs.filter((l) => l.trang_thai === "Da_nhuom" || l.trang_thai === "Hoan_thanh").length;
      let mocReturnedCount = 0;
      if (typeof window !== "undefined") {
        try {
          const ktMap = JSON.parse(localStorage.getItem("mimin_kiem_tra_moc_map") || "{}");
          for (const [id, v] of Object.entries(ktMap) as [string, any][]) {
            if (v?.status === "returned") {
              const hit = detLenhs.find((l) => l.id === id);
              if (hit || !haiDuong) mocReturnedCount++;
            }
          }
        } catch {}
      }
      const detCongNo = detLenhs.filter((l) => (l.trang_thai === "Da_det" || l.trang_thai === "Dang_nhuom" || l.trang_thai === "Da_nhuom" || l.trang_thai === "Hoan_thanh") && !congNoPaid[`det:${l.id}`]).length;

      const nhuomNhanMoc = lenhs.filter((l) => l.trang_thai === "Da_det").length;
      const nhuomDang = lenhs.filter((l) => l.trang_thai === "Dang_nhuom").length;
      const nhuomXuatGiao = lenhs.filter((l) => l.trang_thai === "Da_nhuom" || (l.trang_thai === "Dang_nhuom" && nhuomDaXongIds.includes(l.id))).length;
      const nhuomHoanThanh = lenhs.filter((l) => l.trang_thai === "Hoan_thanh").length;
      const nhuomCongNo = lenhs.filter((l) => (l.trang_thai === "Da_nhuom" || l.trang_thai === "Hoan_thanh") && !congNoPaid[`nhuom:${l.id}`]).length;

      const khoTpGiao = lenhs.filter((l) => (l.trang_thai === "Da_nhuom" || l.trang_thai === "Hoan_thanh") && !daNhapKhoIds.includes(l.id)).length;

      setCounts({
        soi: {
          danhap: soiKho.filter((k) => (Number(k.ton_kho) || 0) > 0).length,
          kehoach: khSoiPending.length,
          hoanthanh: soiKho.filter((k) => (Number(k.ton_kho) || 0) <= 0).length,
        },
        detmoc: {
          kehoach: detKeHoach,
          masoi: detDangDet,
          dadett: detDaDet,
          hoanthanh: detHoanThanh,
          loidet: loiDet + mocReturnedCount,
          congnodet: detCongNo,
        },
        nhuom: {
          masoinhuom: nhuomNhanMoc,
          dangnhuom: nhuomDang,
          xuatgiao: nhuomXuatGiao,
          hoanthanh: nhuomHoanThanh,
          loinhuom: loiNhuom,
          congnonhuom: nhuomCongNo,
        },
        khotp: {
          ton: vaiTpKho.length,
          kehoach: khoTpGiao,
          loi: loiChuaPhanLoai + loiDet + loiNhuom,
        },
      });
    } catch {}
  }, [user]);

  useEffect(() => {
    void loadCounts();
    const timer = setInterval(() => { void loadCounts(); }, 15000);
    const onEvt = () => { void loadCounts(); };
    if (typeof window !== "undefined") {
      window.addEventListener("mimin:loi-updated", onEvt);
      window.addEventListener("mimin:flow-updated", onEvt);
      window.addEventListener("storage", onEvt);
    }
    let ch: any = null;
    if (sb) {
      try {
        const chName = `flow-tab-counts-rt-${Math.random().toString(36).slice(2, 10)}`;
        ch = sb
          .channel(chName)
          .on("postgres_changes", { event: "*", schema: "public", table: "lenh_det_nhuom" }, () => { void loadCounts(); })
          .on("postgres_changes", { event: "*", schema: "public", table: "kho" }, () => { void loadCounts(); })
          .subscribe();
      } catch {
        ch = null;
      }
    }

    return () => {
      clearInterval(timer);
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin:loi-updated", onEvt);
        window.removeEventListener("mimin:flow-updated", onEvt);
        window.removeEventListener("storage", onEvt);
      }
      if (ch && sb) {
        try { void sb.removeChannel(ch); } catch {}
      }
    };
  }, [loadCounts]);

  return counts;
}

export function getSubTabSeenCount(scopeKey: string, tabKey: string, userEmail?: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = localStorage.getItem(`mimin_subtab_seen_${userEmail || "anon"}_${scopeKey}_${tabKey}`);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export function markSubTabSeen(scopeKey: string, tabKey: string, count: number, userEmail?: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`mimin_subtab_seen_${userEmail || "anon"}_${scopeKey}_${tabKey}`, String(count));
  } catch {}
}

async function deleteLenhDetNhuomClean(lenhId: string, onAfter?: () => void): Promise<boolean> {
  if (!sb) return false;
  if (!window.confirm(`Xóa lệnh ${lenhId}?\n\nThao tác này sẽ xóa lệnh, màu nhuộm và công nợ liên quan. Không thể hoàn tác.`)) {
    return false;
  }
  await sb.from("cong_no_gia_cong_vai").delete().eq("lenh_id", lenhId);
  await sb.from("lenh_nhuom_mau").delete().eq("lenh_id", lenhId);
  const { error } = await sb.from("lenh_det_nhuom").delete().eq("id", lenhId);
  if (error) {
    toast.error(`Lỗi xóa lệnh ${lenhId}: ${error.message}`);
    return false;
  }
  if (typeof window !== "undefined") {
    for (const k of [
      "mimin_nhuom_da_xong_ids",
      "mimin_kiem_tra_moc_map",
      "mimin_kiem_tra_vai_tp_map",
      "mimin_da_nhap_kho_vai_ids",
      "mimin_xac_nhan_giao_hang_ids",
    ]) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          localStorage.setItem(k, JSON.stringify(parsed.filter((x) => x !== lenhId)));
        } else if (parsed && typeof parsed === "object") {
          delete parsed[lenhId];
          localStorage.setItem(k, JSON.stringify(parsed));
        }
      } catch { /* ignore */ }
    }
    try {
      const rawPaid = localStorage.getItem("mimin_cong_no_paid_map");
      if (rawPaid) {
        const paid = JSON.parse(rawPaid);
        delete paid[`det:${lenhId}`];
        delete paid[`nhuom:${lenhId}`];
        localStorage.setItem("mimin_cong_no_paid_map", JSON.stringify(paid));
      }
      localStorage.removeItem(`mimin_nhuom_phieu_img_${lenhId}`);
      window.dispatchEvent(new Event("mimin:flow-updated"));
    } catch { /* ignore */ }
  }
  toast.success(`Đã xóa lệnh ${lenhId}`);
  onAfter?.();
  return true;
}

async function fetchStandardVaiList(cleanupExtraOnSupabase = false): Promise<KhoItem[]> {
  try {
    await syncInventoryWithSupabase();
  } catch { /* ignore offline */ }
  const stdList = getAllInventory();
  if (!stdList || stdList.length === 0) {
    if (!sb) return [];
    const { data } = await sb.from("kho").select("*").eq("loai", "Vai").order("sku");
    return (data as KhoItem[]) || [];
  }

  const validMap = new Map<string, (typeof stdList)[number]>();
  for (const item of stdList) {
    const sku = String(item.maVT || "").trim().toUpperCase();
    if (sku) validMap.set(sku, item);
  }

  let khoRows: KhoItem[] = [];
  if (sb) {
    const { data } = await sb.from("kho").select("*").eq("loai", "Vai");
    khoRows = (data as KhoItem[]) || [];
    if (cleanupExtraOnSupabase && khoRows.length > 0) {
      const extraSkus = khoRows
        .map((r) => String(r.sku || "").trim())
        .filter((sku) => sku && !validMap.has(sku.toUpperCase()));
      if (extraSkus.length > 0) {
        try {
          await sb.from("kho").delete().in("sku", extraSkus);
        } catch { /* ignore */ }
      }
    }
  }

  const khoBySku = new Map<string, KhoItem>();
  for (const r of khoRows) {
    khoBySku.set(String(r.sku || "").trim().toUpperCase(), r);
  }

  if (typeof window !== "undefined") {
    try {
      const rawCodes = localStorage.getItem("mimin_kho_vai_color_codes");
      const prevCodes: Record<string, any> = rawCodes ? JSON.parse(rawCodes) : {};
      const nextCodes: Record<string, any> = {};
      for (const [sku, v] of validMap.entries()) {
        const old = prevCodes[sku] || prevCodes[v.maVT] || {};
        const def = DEFAULT_VAI_COLOR_CODES[sku] || {};
        const vAny = v as any;
        nextCodes[sku] = {
          maMau: vAny.maMau || old.maMau || def.maMau || "",
          maMauPTN: vAny.maMauPtn || vAny.maMauPTN || old.maMauPTN || def.maMauPTN || "",
          phanLoai: vAny.thuongHieu === "manpj" ? "MAN PJ" : (old.phanLoai || def.phanLoai || "POLOMIMIN"),
        };
      }
      localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(nextCodes));

      const rawPrices = localStorage.getItem("mimin_kho_vai_don_gia_nhuom");
      if (rawPrices) {
        const prevPrices = JSON.parse(rawPrices);
        const nextPrices: Record<string, string> = {};
        for (const sku of validMap.keys()) {
          if (prevPrices[sku] !== undefined) nextPrices[sku] = prevPrices[sku];
        }
        localStorage.setItem("mimin_kho_vai_don_gia_nhuom", JSON.stringify(nextPrices));
      }
    } catch { /* ignore */ }
  }

  return Array.from(validMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([sku, v]) => {
      const existing = khoBySku.get(sku);
      return {
        ...(existing || {}),
        sku,
        loai: "Vai",
        ten_vt: v.tenVT || existing?.ten_vt || sku,
        mau_sac: v.mauSac || v.tenVT || existing?.mau_sac || "",
        dvt: "kg",
        ton_kho: Number(v.tonKho) || 0,
        don_gia: Number(v.donGia) || existing?.don_gia || 0,
        gia_nhuom_mac_dinh: existing?.gia_nhuom_mac_dinh,
        hex_mau: existing?.hex_mau,
      } as KhoItem;
    });
}

function SubTabs<T extends string>({ tabs, active, onSelect, activeClass, scopeKey }: {
  tabs: { k: T; l: string; badge?: number }[]; active: T; onSelect: (k: T) => void; activeClass: string; scopeKey?: string;
}) {
  const { user } = useSession();
  const userEmail = user?.email || "anon";
  const [seenVersion, setSeenVersion] = useState(0);

  useEffect(() => {
    if (!scopeKey) return;
    const activeTab = tabs.find((t) => t.k === active);
    if (activeTab && typeof activeTab.badge === "number") {
      const prev = getSubTabSeenCount(scopeKey, String(activeTab.k), userEmail);
      if (activeTab.badge !== prev) {
        markSubTabSeen(scopeKey, String(activeTab.k), activeTab.badge, userEmail);
        setSeenVersion((v) => v + 1);
      }
    }
  }, [active, tabs, scopeKey, userEmail]);

  const handleClick = (k: T, badge?: number) => {
    if (scopeKey && typeof badge === "number") {
      markSubTabSeen(scopeKey, String(k), badge, userEmail);
      setSeenVersion((v) => v + 1);
    }
    onSelect(k);
  };

  return (
    <div data-seen-v={seenVersion} className="mb-4 flex flex-wrap sm:flex-nowrap gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xs">
      {tabs.map(({ k, l, badge }) => {
        const count = typeof badge === "number" ? badge : 0;
        const seen = scopeKey ? getSubTabSeenCount(scopeKey, String(k), userEmail) : count;
        const hasUnread = count > 0 && count > seen && active !== k;
        const isAct = active === k;
        return (
          <button key={k as string} onClick={() => handleClick(k, badge)}
            className={`relative flex-1 rounded-xl py-2 px-3 text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${isAct
              ? `bg-teal-700 text-white shadow-sm ${activeClass ? "" : ""}`
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}>
            <span>{l}</span>
            {count > 0 && (
              <span
                title={hasUnread ? `Có ${count - seen} lệnh mới chuyển đến khâu này — bấm để xem` : `${count} mục`}
                className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                  hasUnread
                    ? "bg-rose-500 text-white shadow-sm ring-2 ring-rose-200 animate-pulse"
                    : isAct
                      ? "bg-white/20 text-white"
                      : "bg-slate-200/90 text-slate-700"
                }`}
              >
                <Bell className={`w-2.5 h-2.5 ${hasUnread ? "animate-bounce" : ""}`} />
                <span>{count}</span>
              </span>
            )}
          </button>
        );
      })}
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
  if (status === "Dang_nhuom") {
    return (
      <span className="inline-flex flex-wrap items-center gap-1 shrink-0">
        <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
          Đã nhận mộc
        </span>
        <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
          Đang nhuộm
        </span>
      </span>
    );
  }
  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${SC[status] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
      {SL[status] || status}
    </span>
  );
}

// Lịch sử lệnh đã đi qua khâu này (nay đang ở khâu sau) — để không mất dấu vết khi lệnh tiến tiếp
function LichSuLenh({ lenhs, mauMap, congNoMap, onRefresh, viewOnly, nccList }: {
  lenhs: LenhDN[];
  mauMap?: Record<string, NhuomMau[]>;
  congNoMap?: Record<string, CongNoRow[]>;
  onRefresh?: () => void;
  viewOnly?: boolean;
  nccList?: any[];
}) {
  const { user } = useSession();
  const isAdmin = user?.role === "admin";
  const [open, setOpen] = useState(true);
  const [viewing, setViewing] = useState<string | null>(null);
  const [editing, setEditing] = useState<LenhDN | null>(null);
  const [editForm, setEditForm] = useState<{ ghi_chu: string; trang_thai: string; so_cay_moc: string; so_kg_det_thuc_te: string }>({ ghi_chu: "", trang_thai: "", so_cay_moc: "", so_kg_det_thuc_te: "" });
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  if (lenhs.length === 0) return null;
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [summaryGroupSku, setSummaryGroupSku] = useState<string | null>(null);
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;
  const viewMaus = viewing ? (mauMap?.[viewing] || []) : [];
  const viewCongNo = viewing ? (congNoMap?.[viewing] || []) : [];

  const groupedBySku = useMemo(() => {
    const map = new Map<string, {
      sku: string;
      tenSoi: string;
      items: LenhDN[];
      tongCay: number;
      tongKgMoc: number;
      tongKgSoi: number;
      tenDet: string;
      tenNhuom: string;
    }>();
    for (const l of lenhs) {
      const skuKey = String(l.ma_lo_soi || "CHUA-CO-MA-SOI").trim().toUpperCase();
      const tenSoi = String(l.ten_soi || "").replace(/^Sợi\s+Sợi\s+/i, "Sợi ").trim() || skuKey;
      const meta = parseCayMocMeta(l.ghi_chu);
      const cay = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
      const kgMoc = Number(l.so_kg_det_thuc_te) || 0;
      const kgSoi = Number(l.so_kg_soi) || 0;
      const cur = map.get(skuKey) || {
        sku: skuKey,
        tenSoi,
        items: [],
        tongCay: 0,
        tongKgMoc: 0,
        tongKgSoi: 0,
        tenDet: l.ten_ncc_det || l.xuong_det || "Công ty TNHH Sản xuất Thương mại Dệt May Hải Dương",
        tenNhuom: l.ten_ncc_nhuom || l.xuong_nhuom || "CÔNG TY TNHH TM-SX TÂN THAI THÀNH",
      };
      cur.items.push(l);
      cur.tongCay += cay;
      cur.tongKgMoc = Math.round((cur.tongKgMoc + kgMoc) * 100) / 100;
      cur.tongKgSoi = Math.round((cur.tongKgSoi + kgSoi) * 100) / 100;
      map.set(skuKey, cur);
    }
    return Array.from(map.values());
  }, [lenhs]);

  const summaryGroup = summaryGroupSku ? (groupedBySku.find((g) => g.sku === summaryGroupSku) || null) : null;

  const inPhieuTongMaSoi = async (grp: (typeof groupedBySku)[number], printKind: "tong" | "nhuom" = "tong") => {
    const win = window.open("", "_blank", "width=1060,height=820");
    if (!win) {
      toast.error("Trình duyệt đang chặn cửa sổ in — vui lòng cho phép popup.");
      return;
    }
    win.document.write(`<!DOCTYPE html><html><body style="font-family:sans-serif;padding:40px;text-align:center;color:#0f766e"><h3>⏳ Đang tổng hợp dữ liệu lô sợi &amp; ảnh chứng từ...</h3></body></html>`);
    win.document.close();

    const esc = (s: unknown) =>
      String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const todayStr = new Date().toLocaleDateString("vi-VN");
    const isPhieuNhuom = printKind === "nhuom";
    const originBase = typeof window !== "undefined" ? window.location.origin : "";
    const toAbsUrl = (u: string) => {
      if (!u) return "";
      if (u.startsWith("data:") || u.startsWith("http://") || u.startsWith("https://") || u.startsWith("blob:")) return u;
      return originBase + (u.startsWith("/") ? u : "/" + u);
    };

    let savedCodesMap: Record<string, { maMau?: string; maMauPTN?: string; phanLoai?: string }> = {};
    let savedImagesMap: Record<string, string> = {};
    if (typeof window !== "undefined") {
      try {
        const rawC = localStorage.getItem("mimin_kho_vai_color_codes");
        if (rawC) savedCodesMap = JSON.parse(rawC);
      } catch { /* ignore */ }
      try {
        const rawI = localStorage.getItem("mimin_kho_vai_images");
        if (rawI) savedImagesMap = JSON.parse(rawI);
      } catch { /* ignore */ }
    }

    // 1. Query tổng kg sợi & chi tiết 2 loại sợi (Polyester / Spandex) từ giao_dich_kho
    let tongKgSoi = grp.tongKgSoi || 0;
    let soiChinhKg = 0;
    let soiSpandexKg = 0;
    let soiChinhPct = 96;
    let soiSpandexPct = 4;
    try {
      if (sb && grp.sku && grp.sku !== "CHƯA GẮN MÃ SỢI") {
        const { data: gdRows } = await sb
          .from("giao_dich_kho")
          .select("id,loai,ma_vt,so_luong,ghi_chu")
          .ilike("ma_vt", grp.sku);
        const nhapRows = (gdRows || []).filter((g: any) => String(g.loai || "").toUpperCase() === "NHAP" && Number(g.so_luong) > 0);
        const xuatRows = (gdRows || []).filter((g: any) => String(g.loai || "").toUpperCase() === "XUAT" && Number(g.so_luong) > 0);
        const sumNhap = Math.round(nhapRows.reduce((s: number, g: any) => s + (Number(g.so_luong) || 0), 0) * 100) / 100;
        const sumXuat = Math.round(xuatRows.reduce((s: number, g: any) => s + (Number(g.so_luong) || 0), 0) * 100) / 100;
        if (sumXuat > 0) tongKgSoi = sumXuat;
        else if (sumNhap > 0) tongKgSoi = sumNhap;

        if (nhapRows.length >= 2) {
          const sorted = [...nhapRows].sort((a: any, b: any) => (Number(b.so_luong) || 0) - (Number(a.so_luong) || 0));
          soiChinhKg = Math.round((Number(sorted[0].so_luong) || 0) * 100) / 100;
          soiSpandexKg = Math.round(sorted.slice(1).reduce((s: number, g: any) => s + (Number(g.so_luong) || 0), 0) * 100) / 100;
          const total2 = soiChinhKg + soiSpandexKg;
          if (total2 > 0) {
            if (tongKgSoi <= 0) tongKgSoi = Math.round(total2 * 100) / 100;
            soiChinhPct = Math.round((soiChinhKg / total2) * 10000) / 100;
            soiSpandexPct = Math.round((soiSpandexKg / total2) * 10000) / 100;
          }
        }
      }
    } catch { /* ignore */ }
    if (tongKgSoi > 0 && soiChinhKg <= 0) {
      soiChinhKg = Math.round(tongKgSoi * 0.96 * 100) / 100;
      soiSpandexKg = Math.round((tongKgSoi - soiChinhKg) * 100) / 100;
      soiChinhPct = 96;
      soiSpandexPct = 4;
    }
    const haoHutKg = tongKgSoi > 0 ? Math.round((tongKgSoi - grp.tongKgMoc) * 100) / 100 : 0;
    const haoHutPct = tongKgSoi > 0 ? Math.round((haoHutKg / tongKgSoi) * 10000) / 100 : 0;

    // 2. Load ảnh chứng từ xuất mộc của từng đợt (IndexedDB + RAM cache)
    const voucherGroups = await Promise.all(
      grp.items.map(async (l, idx) => {
        const files = await loadVoucherFiles(l.id).catch(() => getVoucherFilesSync(l.id) || []);
        const imgs = (files || []).filter((f) => f && f.dataUrl && String(f.type || "").startsWith("image/"));
        return {
          dot: idx + 1,
          lenhId: l.id,
          mau: l.mau_nhuom || "—",
          imgs,
        };
      })
    );
    const allVoucherItems = voucherGroups.flatMap((vg) =>
      vg.imgs.map((img, i) => ({
        dot: vg.dot,
        lenhId: vg.lenhId,
        mau: vg.mau,
        name: img.name || `Chứng từ ${i + 1}`,
        dataUrl: img.dataUrl,
      }))
    );

    const isHaiDuong = /h[aả]i\s*d[ưu][oơ]ng/i.test(grp.tenDet || "");
    const isTanThaiThanh = /t[aâ]n\s*th[aá]i\s*th[aà]nh/i.test(grp.tenNhuom || "");
    const detMeta = isHaiDuong
      ? "Đ/c: Hải Dương · SĐT: 0901024690 · MST: 0312456815"
      : "Xưởng dệt gia công";
    const nhuomMeta = isTanThaiThanh
      ? "Đ/c: B7/33 Liên ấp 2-6, Vĩnh Lộc A, Bình Chánh, TP.HCM · SĐT: 0901037035 · MST: 0312456828"
      : "Nhà cung cấp nhuộm vải";

    const accentColor = isPhieuNhuom ? "#9f1239" : "#0f766e";
    const headerGrad = isPhieuNhuom
      ? "linear-gradient(135deg,#0f4c5c 0%,#115e59 55%,#881337 100%)"
      : "linear-gradient(135deg,#0b3b49 0%,#115e59 60%,#0f766e 100%)";
    const accentBg = isPhieuNhuom ? "#fff1f2" : "#f0fdfa";
    const accentBorder = isPhieuNhuom ? "#fecdd3" : "#99f6e4";

    const batchesHtml = grp.items
      .map((l, idx) => {
        const meta = parseCayMocMeta(l.ghi_chu);
        const cay = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
        const kg = Number(l.so_kg_det_thuc_te) || 0;
        const dtStr = l.ngay_xuat_moc || l.ngay_tao ? new Date(l.ngay_xuat_moc || l.ngay_tao || "").toLocaleDateString("vi-VN") : "—";
        const itemMau = (mauMap?.[l.id] || [])[0];
        const skuVai = resolveVaiSkuFromNameOrSku(itemMau?.vai_sku, l.mau_nhuom);
        const ex = skuVai ? EXCEL_VAI_SPECS_26[skuVai] : undefined;
        const cc = skuVai ? savedCodesMap[skuVai] : undefined;
        const maMauPTN = cc?.maMauPTN || ex?.maMauPTN || "—";
        const phanLoai = cc?.phanLoai || ex?.phanLoai || "POLOMIMIN";
        const hexDot = guessHex(l.mau_nhuom || "");
        const swatchRaw = (skuVai && savedImagesMap[skuVai]) || getFabricSwatchImage(l.mau_nhuom || "", skuVai || "") || "";
        const swatchUrl = toAbsUrl(swatchRaw);

        const rollsGridHtml = meta.cay.length > 0
          ? `<div class="roll-grid">${meta.cay
              .map(
                (c, i) =>
                  `<div class="roll-cell"><span class="roll-id">${esc(c.maCay || `C${String(i + 1).padStart(2, "0")}`)}</span><b class="roll-kg">${Number(c.kg).toLocaleString("vi-VN")} kg</b></div>`
              )
              .join("")}</div>`
          : `<div class="roll-empty">Chưa có bảng kê từng cây mộc (Tổng: ${cay} cây · ${kg.toLocaleString("vi-VN")} kg)</div>`;

        const swatchBlock = isPhieuNhuom && swatchUrl
          ? `<div class="swatch-box"><img src="${esc(swatchUrl)}" alt="${esc(l.mau_nhuom || "")}" /></div>`
          : "";

        return `<div class="batch-card">
          <div class="batch-head">
            <div class="batch-left">
              ${swatchBlock}
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
                <span class="batch-idx">Đợt ${idx + 1}</span>
                <span class="batch-code">${esc(l.id)}</span>
                <span class="batch-date">${esc(dtStr)}</span>
                <span class="batch-color">
                  <span class="dot" style="background:${hexDot}"></span>
                  <b>${esc(l.mau_nhuom || "—")}</b>
                </span>
                <span class="sku-pill">${esc(skuVai || "—")}</span>
                <span class="ptn-pill">${esc(maMauPTN)}</span>
                <span class="brand-tag" style="${phanLoai === "MAN PJ" ? "background:#eef2ff;color:#3730a3;border-color:#c7d2fe" : "background:#f0fdfa;color:#115e59;border-color:#99f6e4"}">${esc(phanLoai)}</span>
              </div>
            </div>
            <div class="batch-right">
              <span class="batch-cay">${cay} cây</span>
              <span class="batch-kg" style="color:${accentColor}">${kg.toLocaleString("vi-VN")} kg</span>
            </div>
          </div>
          ${rollsGridHtml}
        </div>`;
      })
      .join("");

    const docTitle = isPhieuNhuom
      ? `Phiếu đặt nhuộm vải — ${esc(grp.sku)}`
      : `Phiếu tổng hợp xuất mộc — ${esc(grp.sku)}`;
    const mainHeading = isPhieuNhuom
      ? "PHIẾU ĐẶT NHUỘM & BÀN GIAO MỘC NHUỘM"
      : "PHIẾU TỔNG HỢP XUẤT MỘC THEO MÃ SỢI";

    const partiesHtml = isPhieuNhuom
      ? `<div class="parties">
          <div class="party-card">
            <div class="party-tag" style="color:#0f766e">👕 BÊN ĐẶT NHUỘM (CHỦ HÀNG)</div>
            <div class="party-name">CÔNG TY TNHH DỆT MAY GIÀU SANG — POLOMIMIN</div>
            <div class="party-info">Đ/c: 13/4e2, Ấp 3, Xuân Thới Sơn 31, Xã Xuân Thới Sơn, Hóc Môn, TP.HCM</div>
            <div class="party-info">Nguồn mộc giao từ xưởng dệt: <b>${esc(grp.tenDet)}</b></div>
          </div>
          <div class="party-card" style="border-color:#fecdd3;background:#fffafa">
            <div class="party-tag" style="color:#be123c">🎨 BÊN NHẬN NHUỘM (XƯỞNG NHUỘM)</div>
            <div class="party-name">${esc(grp.tenNhuom)}</div>
            <div class="party-info">${esc(nhuomMeta)}</div>
            <div class="party-info">Yêu cầu: Nhuộm chuẩn theo <b>Ảnh mẫu vải &amp; Mã màu (PTN)</b> bên dưới</div>
          </div>
        </div>`
      : `<div class="parties">
          <div class="party-card" style="border-color:#99f6e4;background:#f7fffe">
            <div class="party-tag" style="color:#0f766e">🏭 BÊN XUẤT MỘC (CÔNG TY DỆT)</div>
            <div class="party-name">${esc(grp.tenDet)}</div>
            <div class="party-info">${esc(detMeta)}</div>
            <div class="party-info">Đặt dệt gia công: <b>CÔNG TY TNHH DỆT MAY GIÀU SANG (POLOMIMIN)</b></div>
          </div>
          <div class="party-card">
            <div class="party-tag" style="color:#be123c">🎨 BÊN NHẬN MỘC (CÔNG TY NHUỘM)</div>
            <div class="party-name">${esc(grp.tenNhuom)}</div>
            <div class="party-info">${esc(nhuomMeta)}</div>
            <div class="party-info">Chủ hàng: <b>POLOMIMIN</b> — 13/4e2, Ấp 3, Xuân Thới Sơn, Hóc Môn, TP.HCM</div>
          </div>
        </div>`;

    // Khối tổng hợp Sợi — Mộc — Hao hụt cho Phiếu Tổng Xuất Mộc
    const kpisHtml = !isPhieuNhuom
      ? `<div class="yarn-summary">
          <div class="ys-card">
            <b>Tổng số kg sợi lô</b>
            <span class="ys-val" style="color:#0f172a">${tongKgSoi > 0 ? `${tongKgSoi.toLocaleString("vi-VN")} kg` : "—"}</span>
            <small>Lô sợi ${esc(grp.sku)}</small>
          </div>
          <div class="ys-card" style="grid-column:span 2;background:#f8fafc">
            <b>Thành phần &amp; tỷ lệ 2 loại sợi</b>
            <div class="fiber-split">
              <div class="fiber-item">
                <span class="fiber-label">Sợi chính (Polyester)</span>
                <strong style="color:#0f766e">${soiChinhKg > 0 ? `${soiChinhKg.toLocaleString("vi-VN")} kg` : "—"} <em>(${soiChinhPct.toLocaleString("vi-VN")}%)</em></strong>
              </div>
              <div class="fiber-item">
                <span class="fiber-label">Sợi Spandex</span>
                <strong style="color:#6d28d9">${soiSpandexKg > 0 ? `${soiSpandexKg.toLocaleString("vi-VN")} kg` : "—"} <em>(${soiSpandexPct.toLocaleString("vi-VN")}%)</em></strong>
              </div>
            </div>
          </div>
          <div class="ys-card" style="border-color:#99f6e4;background:#f0fdfa">
            <b>Tổng mộc xuất cả lô</b>
            <span class="ys-val" style="color:#0f766e">${grp.tongKgMoc.toLocaleString("vi-VN")} kg</span>
            <small><b>${grp.tongCay} cây</b> · ${grp.items.length} đợt xuất</small>
          </div>
          <div class="ys-card" style="border-color:#fed7aa;background:#fff7ed">
            <b>Hao hụt dệt (%)</b>
            <span class="ys-val" style="color:#c2410c">${tongKgSoi > 0 ? `${haoHutPct.toLocaleString("vi-VN")}%` : "—"}</span>
            <small>${tongKgSoi > 0 ? `Chênh ${haoHutKg.toLocaleString("vi-VN")} kg` : "Chưa có kg sợi"}</small>
          </div>
        </div>`
      : `<div class="kpis">
          <div class="kpi"><b>Tổng số đợt / màu nhuộm</b><span>${grp.items.length} đợt</span></div>
          <div class="kpi"><b>Tổng số cây mộc giao</b><span>${grp.tongCay} cây</span></div>
          <div class="kpi"><b>Tổng khối lượng mộc</b><span style="color:${accentColor}">${grp.tongKgMoc.toLocaleString("vi-VN")} kg</span></div>
        </div>`;

    // Khối hình ảnh chứng từ phiếu xuất mộc (hiển thị cho CẢ 2 phiếu)
    const vouchersHtml = allVoucherItems.length > 0
      ? `<div class="voucher-section">
          <div class="section-title">📎 HÌNH ẢNH CHỨNG TỪ PHIẾU XUẤT MỘC (${allVoucherItems.length} ẢNH)</div>
          <div class="voucher-grid">
            ${allVoucherItems
              .map(
                (v) => `<div class="voucher-card">
                  <div class="voucher-cap">Đợt ${v.dot} · <b>${esc(v.lenhId)}</b> · ${esc(v.mau)}</div>
                  <img src="${esc(v.dataUrl)}" alt="${esc(v.name)}" />
                </div>`
              )
              .join("")}
          </div>
        </div>`
      : `<div class="voucher-empty">📎 Chứng từ xuất mộc: Chưa có ảnh chứng từ đính kèm trên trình duyệt này (úp ảnh chứng từ trong phần Chỉnh sửa / Ký xác nhận xuất mộc để hiển thị tự động khi in).</div>`;

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>${docTitle}</title>
      <style>
        *{box-sizing:border-box;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-feature-settings:"zero" 0}
        body{margin:0;padding:16px 22px;color:#0f172a;font-size:12px;background:#fff}
        .sheet{max-width:980px;margin:0 auto}
        .banner{background:${headerGrad};color:#fff;border-radius:12px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:12px}
        .brand-pill{display:inline-block;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.3);border-radius:999px;padding:2px 10px;font-size:10px;font-weight:800;letter-spacing:0.8px;text-transform:uppercase;margin-bottom:5px}
        .banner h1{margin:0;font-size:18px;font-weight:900;letter-spacing:0.4px}
        .banner-sub{font-size:11.5px;opacity:0.92;margin-top:3px}
        .lot-box{background:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:7px 14px;text-align:right;white-space:nowrap}
        .lot-box small{display:block;font-size:9.5px;text-transform:uppercase;opacity:0.85}
        .lot-box b{display:block;font-size:15px;font-weight:900;margin-top:2px}
        .parties{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}
        .party-card{border:1.5px solid #cbd5e1;border-radius:10px;padding:9px 12px;background:#f8fafc}
        .party-tag{font-size:10px;font-weight:900;letter-spacing:0.4px;text-transform:uppercase;margin-bottom:3px}
        .party-name{font-size:12.5px;font-weight:900;color:#0f172a;margin-bottom:2px}
        .party-info{font-size:10.5px;color:#334155;line-height:1.4}
        .spec-box{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:8px 12px;border:1.5px solid #cbd5e1;border-radius:10px;background:#f8fafc;margin-bottom:10px}
        .spec-item b{display:block;font-size:9px;color:#64748b;text-transform:uppercase;margin-bottom:2px}
        .spec-item span{font-size:11px;font-weight:800;color:#0f172a}
        .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px}
        .kpi{border:1.5px solid ${accentBorder};border-radius:10px;padding:8px 12px;background:${accentBg};text-align:center}
        .kpi b{display:block;font-size:9.5px;color:${accentColor};text-transform:uppercase;letter-spacing:0.4px;margin-bottom:2px}
        .kpi span{font-size:17px;font-weight:900;color:#0f172a}
        .yarn-summary{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:12px}
        .ys-card{border:1.5px solid #cbd5e1;border-radius:10px;padding:8px 10px;background:#fff;text-align:center;display:flex;flex-direction:column;justify-content:center}
        .ys-card b{display:block;font-size:9px;color:#475569;text-transform:uppercase;letter-spacing:0.3px;margin-bottom:3px}
        .ys-val{display:block;font-size:16px;font-weight:900;line-height:1.15}
        .ys-card small{display:block;font-size:10px;color:#64748b;margin-top:2px}
        .fiber-split{display:flex;flex-direction:column;gap:4px;text-align:left;margin-top:2px}
        .fiber-item{display:flex;justify-content:space-between;align-items:center;font-size:10.5px;padding:3px 7px;border-radius:6px;background:#fff;border:1px solid #e2e8f0}
        .fiber-label{color:#334155;font-weight:700}
        .fiber-item em{font-style:normal;font-weight:700;color:#475569}
        .section-title{font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:0.5px;color:#0f172a;margin:0 0 8px 0;padding-left:8px;border-left:4px solid ${accentColor}}
        .batch-card{border:1.5px solid #cbd5e1;border-radius:10px;margin-bottom:10px;overflow:hidden;page-break-inside:avoid}
        .batch-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px;background:#f1f5f9;border-bottom:1px solid #cbd5e1}
        .batch-left{display:flex;align-items:center;gap:10px;flex:1;min-width:0}
        .swatch-box{width:54px;height:54px;border-radius:8px;overflow:hidden;border:2px solid #0f766e;background:#fff;flex-shrink:0;box-shadow:0 1px 3px rgba(0,0,0,0.12)}
        .swatch-box img{width:100%;height:100%;object-fit:cover;display:block}
        .batch-idx{background:#0f172a;color:#fff;font-size:10px;font-weight:800;padding:2px 8px;border-radius:6px}
        .batch-code{font-weight:800;font-size:11.5px;color:#0f172a}
        .batch-date{font-size:10.5px;color:#64748b}
        .batch-color{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:#0f172a;margin-left:2px}
        .dot{display:inline-block;width:10px;height:10px;border-radius:999px;border:1px solid #94a3b8}
        .sku-pill{font-size:10px;font-weight:800;color:#0f766e;background:#fff;border:1px solid #99f6e4;padding:1px 6px;border-radius:5px}
        .ptn-pill{font-size:10.5px;font-weight:800;color:#5b21b6;background:#f5f3ff;border:1px solid #ddd6fe;padding:1px 7px;border-radius:5px;letter-spacing:0.3px;font-feature-settings:"zero" 0}
        .brand-tag{font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:999px;border:1px solid #cbd5e1}
        .batch-right{display:flex;align-items:center;gap:10px;white-space:nowrap}
        .batch-cay{font-size:12px;font-weight:800;color:#0f172a;background:#fff;border:1px solid #cbd5e1;padding:2px 8px;border-radius:6px}
        .batch-kg{font-size:14px;font-weight:900}
        .roll-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;padding:8px 10px;background:#fff}
        .roll-cell{display:flex;justify-content:space-between;align-items:center;border:1px solid #e2e8f0;border-radius:6px;padding:4px 7px;background:#f8fafc;font-size:10.5px}
        .roll-id{color:#475569;font-weight:700}
        .roll-kg{color:#0f172a;font-weight:800}
        .roll-empty{padding:8px 12px;font-size:11px;color:#64748b;font-style:italic}
        .grand-total{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border:2px solid ${accentColor};border-radius:10px;background:${accentBg};font-size:13px;font-weight:900;margin-top:6px}
        .voucher-section{margin-top:16px;page-break-inside:avoid}
        .voucher-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
        .voucher-card{border:1.5px solid #cbd5e1;border-radius:10px;overflow:hidden;background:#f8fafc;page-break-inside:avoid}
        .voucher-cap{padding:6px 10px;font-size:10.5px;color:#0f172a;background:#f1f5f9;border-bottom:1px solid #cbd5e1}
        .voucher-card img{width:100%;max-height:360px;object-fit:contain;background:#fff;display:block}
        .voucher-empty{margin-top:12px;padding:8px 12px;border:1px dashed #cbd5e1;border-radius:8px;font-size:10.5px;color:#64748b;background:#f8fafc}
        .signs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:24px;text-align:center;page-break-inside:avoid}
        .sign-title{font-weight:900;font-size:11px;color:#0f172a;text-transform:uppercase}
        .sign-sub{font-size:10px;color:#64748b;font-style:italic;margin-top:2px}
        .sign-space{height:54px}
        .btn{border:none;border-radius:8px;padding:8px 16px;font-size:12px;font-weight:800;cursor:pointer}
        @media print{
          .no-print{display:none!important}
          body{padding:4px;background:#fff}
          *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
        }
      </style>
    </head><body>
      <div class="sheet">
        <div class="no-print" style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px">
          <button class="btn" style="background:${accentColor};color:#fff" onclick="window.print()">${isPhieuNhuom ? "🎨 In phiếu nhuộm" : "🖨 In phiếu tổng xuất mộc"}</button>
          <button class="btn" style="background:#475569;color:#fff" onclick="window.close()">✕ Đóng</button>
        </div>

        <div class="banner">
          <div>
            <div class="brand-pill">POLOMIMIN ERP · QUẢN LÝ SỢI — DỆT — NHUỘM</div>
            <h1>${mainHeading}</h1>
            <div class="banner-sub">Ngày lập phiếu: <b>${todayStr}</b> · Loại sợi: <b>${esc(grp.tenSoi)}</b></div>
          </div>
          <div class="lot-box">
            <small>Mã lot sợi</small>
            <b>${esc(grp.sku)}</b>
          </div>
        </div>

        ${partiesHtml}

        <div class="spec-box">
          <div class="spec-item"><b>Tên vải</b><span>Cá sấu poly</span></div>
          <div class="spec-item"><b>Loại vải</b><span>Cá sấu Polyester 4 chiều</span></div>
          <div class="spec-item"><b>Thành phần sợi</b><span>Polyester 96% – Spandex 4%</span></div>
          <div class="spec-item"><b>Khổ vải tham chiếu</b><span>184–185 cm (TK)</span></div>
          <div class="spec-item"><b>Loại sợi dệt</b><span>${esc(grp.tenSoi)}</span></div>
        </div>

        ${kpisHtml}

        <div class="section-title">CHI TIẾT TỪNG ĐỢT XUẤT MỘC &amp; SỐ KG TỪNG CÂY (${grp.items.length} ĐỢT · ${grp.tongCay} CÂY)</div>
        ${batchesHtml}

        <div class="grand-total">
          <span>TỔNG CỘNG LÔ SỢI ${esc(grp.sku)} (${grp.items.length} ĐỢT${!isPhieuNhuom && tongKgSoi > 0 ? ` · SỢI ${tongKgSoi.toLocaleString("vi-VN")} KG · HAO HỤT ${haoHutPct.toLocaleString("vi-VN")}%` : ""})</span>
          <span style="color:${accentColor}">${grp.tongCay} cây &nbsp;·&nbsp; ${grp.tongKgMoc.toLocaleString("vi-VN")} kg</span>
        </div>

        ${vouchersHtml}

        <div class="signs">
          <div>
            <div class="sign-title">NGƯỜI LẬP PHIẾU</div>
            <div class="sign-sub">(Ký, ghi rõ họ tên)</div>
            <div class="sign-space"></div>
          </div>
          <div>
            <div class="sign-title">${isPhieuNhuom ? "ĐẠI DIỆN CTY GIÀU SANG (POLOMIMIN)" : "BÊN XUẤT MỘC (XƯỞNG DỆT)"}</div>
            <div class="sign-sub">(Ký, ghi rõ họ tên &amp; đóng dấu)</div>
            <div class="sign-space"></div>
          </div>
          <div>
            <div class="sign-title">${isPhieuNhuom ? "BÊN NHẬN NHUỘM (XƯỞNG NHUỘM)" : "BÊN NHẬN MỘC (XƯỞNG NHUỘM)"}</div>
            <div class="sign-sub">(Ký, ghi rõ họ tên &amp; đóng dấu)</div>
            <div class="sign-space"></div>
          </div>
        </div>
      </div>
    </body></html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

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
    if (lenh.trang_thai === "Hoan_thanh" && !isAdmin) {
      toast.error("Chỉ Admin mới được xóa lệnh đã hoàn thành");
      return;
    }
    await deleteLenhDetNhuomClean(lenh.id, onRefresh);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60">
      <button onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold text-slate-500 hover:text-slate-700">
        <span>🕘 Lịch sử đã qua khâu này ({lenhs.length})</span>
        <span>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="border-t border-slate-200 bg-slate-50/70 p-3 space-y-3 rounded-b-xl">
          {groupedBySku.map((grp) => (
            <div key={grp.sku} className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              {/* Header nhóm Mã sợi */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-gradient-to-r from-teal-50/80 via-white to-violet-50/60 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-lg border border-violet-200 bg-violet-100 px-2.5 py-1 font-mono font-black text-violet-800">
                    🧵 {grp.sku}
                  </span>
                  <span className="font-bold text-slate-800">{grp.tenSoi}</span>
                  <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-bold text-blue-800">
                    {grp.items.length} lần xuất · {grp.tongCay} cây · {grp.tongKgMoc.toLocaleString("vi-VN")} kg
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => inPhieuTongMaSoi(grp, "nhuom")}
                    className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-rose-700 transition cursor-pointer"
                  >
                    🎨 In phiếu nhuộm
                  </button>
                  <button
                    type="button"
                    onClick={() => setSummaryGroupSku(grp.sku)}
                    className="rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100 transition cursor-pointer"
                  >
                    📋 Xem tổng các lần xuất
                  </button>
                  <button
                    type="button"
                    onClick={() => inPhieuTongMaSoi(grp)}
                    className="rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 transition cursor-pointer"
                  >
                    🖨 In phiếu tổng
                  </button>
                </div>
              </div>

              {/* Bảng chi tiết từng lệnh xuất nằm trong mã sợi */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                      <th className="px-3 py-2">Mã lệnh</th>
                      <th className="px-3 py-2">Trạng thái</th>
                      <th className="px-3 py-2">Màu nhuộm</th>
                      <th className="px-3 py-2 text-right">Mộc thực tế</th>
                      <th className="px-3 py-2 text-right">Số cây</th>
                      <th className="px-3 py-2">Xưởng dệt / NCC nhuộm</th>
                      <th className="px-3 py-2 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grp.items.map((lenh) => {
                      const kgMoc = Number(lenh.so_kg_det_thuc_te) || 0;
                      const meta = parseCayMocMeta(lenh.ghi_chu);
                      const soCayRow = meta.cay.length > 0 ? meta.cay.length : (Number(lenh.so_cay_moc) || 0);
                      const maus = mauMap?.[lenh.id] || [];
                      return (
                        <tr key={lenh.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/80 transition-colors">
                          <td className="px-3 py-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                            <div>{lenh.id}</div>
                            {lenh.ngay_tao && (
                              <div className="text-[10px] font-normal text-slate-400">
                                {new Date(lenh.ngay_tao).toLocaleDateString("vi-VN")}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <Badge status={lenh.trang_thai} />
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {maus.slice(0, 3).map((m) => {
                                let hex = guessHex(m.ten_mau);
                                try { hex = (JSON.parse((m as NhuomMau & { ghi_chu?: string }).ghi_chu || "{}") as { hex?: string }).hex || hex; } catch { /* ignore */ }
                                return (
                                  <span
                                    key={m.id}
                                    className="inline-block h-3 w-3 rounded-full border border-slate-300 shrink-0"
                                    style={{ backgroundColor: hex }}
                                    title={m.ten_mau}
                                  />
                                );
                              })}
                              <span className="font-semibold text-slate-800">{lenh.mau_nhuom || "—"}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-blue-700 whitespace-nowrap">
                            {kgMoc > 0 ? `${kgMoc.toLocaleString("vi-VN")} kg` : "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                            {soCayRow > 0 ? `${soCayRow} cây` : "—"}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-slate-600 max-w-[220px]">
                            <div className="truncate" title={lenh.ten_ncc_det || lenh.xuong_det || ""}>
                              <span className="text-slate-400">Dệt:</span> {lenh.ten_ncc_det || lenh.xuong_det || "—"}
                            </div>
                            <div className="truncate" title={lenh.ten_ncc_nhuom || lenh.xuong_nhuom || ""}>
                              <span className="text-slate-400">Nhuộm:</span> {lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "—"}
                            </div>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setViewing(lenh.id)}
                                className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                              >
                                {viewOnly ? "Xem chi tiết phiếu" : "Xem"}
                              </button>
                              {viewOnly && (lenh.trang_thai !== "Hoan_thanh" || isAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => deleteLenh(lenh)}
                                  className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                                  title="Xóa lệnh"
                                >
                                  🗑️ Xóa
                                </button>
                              )}
                              {!viewOnly && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEdit(lenh)}
                                    className="rounded border border-sky-200 bg-white px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50"
                                    title="Sửa lệnh"
                                  >
                                    ✏️ Sửa
                                  </button>
                                  {lenh.trang_thai === "Hoan_thanh" && !isAdmin ? (
                                    <button
                                      type="button"
                                      disabled
                                      className="rounded border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-400 cursor-not-allowed"
                                      title="Chỉ Admin mới được xóa lệnh đã hoàn thành"
                                    >
                                      🔒 Xóa
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => deleteLenh(lenh)}
                                      className="rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                                      title="Xóa lệnh"
                                    >
                                      🗑️ Xóa
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
      {summaryGroup && typeof document !== "undefined" && createPortal(
        <div
          style={{ zIndex: 100050 }}
          className="fixed inset-0 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
          onClick={() => setSummaryGroupSku(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-slate-100 shadow-2xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-teal-800 to-emerald-800 px-5 py-3.5 text-white">
              <div>
                <h3 className="text-sm sm:text-base font-black">
                  📋 Tổng các lần xuất — {summaryGroup.sku} ({summaryGroup.tenSoi})
                </h3>
                <p className="text-[11px] text-white/80 mt-0.5">
                  Dệt: <b>{summaryGroup.tenDet}</b> · Nhuộm: <b>{summaryGroup.tenNhuom}</b>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => inPhieuTongMaSoi(summaryGroup, "nhuom")}
                  className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-rose-500 cursor-pointer"
                >
                  🎨 In phiếu nhuộm
                </button>
                <button
                  type="button"
                  onClick={() => inPhieuTongMaSoi(summaryGroup, "tong")}
                  className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-teal-900 shadow-sm hover:bg-teal-50 cursor-pointer"
                >
                  🖨 In phiếu tổng
                </button>
                <button
                  type="button"
                  onClick={() => setSummaryGroupSku(null)}
                  className="rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                >
                  ✕ Đóng
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-violet-200 bg-white p-3 text-center shadow-xs">
                  <div className="text-[10px] font-bold uppercase text-violet-700">Tổng số lần xuất</div>
                  <div className="text-lg font-black text-slate-900">{summaryGroup.items.length} lần</div>
                </div>
                <div className="rounded-xl border border-teal-200 bg-white p-3 text-center shadow-xs">
                  <div className="text-[10px] font-bold uppercase text-teal-700">Tổng số cây mộc</div>
                  <div className="text-lg font-black text-slate-900">{summaryGroup.tongCay} cây</div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-white p-3 text-center shadow-xs">
                  <div className="text-[10px] font-bold uppercase text-blue-700">Tổng kg mộc xuất</div>
                  <div className="text-lg font-black text-blue-800">{summaryGroup.tongKgMoc.toLocaleString("vi-VN")} kg</div>
                </div>
              </div>
              <div className="space-y-2.5">
                {summaryGroup.items.map((l, idx) => {
                  const meta = parseCayMocMeta(l.ghi_chu);
                  const soCayItem = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
                  const kgItem = Number(l.so_kg_det_thuc_te) || 0;
                  return (
                    <div key={l.id} className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-teal-100 px-2 py-0.5 font-bold text-teal-800">Lần {idx + 1}</span>
                          <span className="font-mono font-bold text-slate-900">{l.id}</span>
                          <Badge status={l.trang_thai} />
                          <span className="font-bold text-slate-800">{l.mau_nhuom || "—"}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-blue-700">
                            {kgItem.toLocaleString("vi-VN")} kg · {soCayItem} cây
                          </span>
                          <button
                            type="button"
                            onClick={() => { setSummaryGroupSku(null); setViewing(l.id); }}
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            Xem chi tiết phiếu
                          </button>
                        </div>
                      </div>
                      {meta.cay.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-slate-100">
                          {meta.cay.map((c, ci) => (
                            <span key={`${l.id}-sum-${ci}`} className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50/70 px-2 py-0.5 text-[11px] font-mono">
                              <b className="text-violet-700">{c.maCay}</b>
                              <span>{c.kg}kg</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
      {viewLenh && (
        viewOnly ? (
          <TongChiTietLenhNhuomModal
            lenh={viewLenh}
            maus={viewMaus}
            nccList={nccList || []}
            onClose={() => setViewing(null)}
          />
        ) : (
          <LenhDetailModal title={`${viewLenh.id} — Chi tiết lệnh`} onClose={() => setViewing(null)}>
            <LenhDetailContent lenh={viewLenh} maus={viewMaus} congNo={viewCongNo} />
          </LenhDetailModal>
        )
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
          <div>Mã lot sợi: <b className="font-mono text-slate-800">{lenh.ma_lo_soi}</b></div>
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

const MAU_NAME_TO_SKU_HINT: Record<string, string> = {
  "TRẮNG": "VAI-01",
  "XÁM TRẮNG": "VAI-02",
  "KEM 029": "VAI-03",
  "GỪNG 040": "VAI-04",
  "XÁM 005": "VAI-06",
  "RÊU": "VAI-08",
  "RÊU 036": "VAI-09",
  "XÁM CHÌ 035": "VAI-10",
  "CỔ VỊT 012": "VAI-11",
  "XANH ĐEN CM": "VAI-12",
  "ĐEN CM 030": "VAI-13",
  "ĐEN CẦM MÀU": "VAI-13",
  "ĐEN THƯỜNG": "VAI-14",
  "XANH ĐEN THƯỜNG": "VAI-15",
  "XANH ĐÁ 08": "VAI-16",
  "CÀ PHÊ 03": "VAI-17",
  "CỎ ÚA 044": "VAI-18",
  "XÁM CHÌ 066": "VAI-20",
  "BÒ 068": "VAI-22",
  "XANH NHỚT 069": "VAI-23",
  "XÁM NHẠT 05": "VAI-25",
  "NÂU 11": "VAI-26",
  "TRẮNG IN": "VAI-28",
  "XANH LÁ 15": "VAI-31",
  "BEIGE": "VAI-33",
  "ĐỎ ĐÔ": "VAI-34",
  "XÁM GHI SALE": "VAI-35",
};

function resolveVaiSkuFromNameOrSku(vaiSku?: string | null, tenMau?: string | null): string {
  const cleanSku = String(vaiSku || "").trim().toUpperCase();
  if (cleanSku && EXCEL_VAI_SPECS_26[cleanSku]) return cleanSku;
  const cleanMau = String(tenMau || "").trim().toUpperCase();
  if (cleanMau && MAU_NAME_TO_SKU_HINT[cleanMau]) return MAU_NAME_TO_SKU_HINT[cleanMau];
  if (cleanMau) {
    for (const [nameKey, skuVal] of Object.entries(MAU_NAME_TO_SKU_HINT)) {
      if (cleanMau.includes(nameKey) || nameKey.includes(cleanMau)) return skuVal;
    }
  }
  return cleanSku;
}

function getDonGiaNhuomChuan(vaiSku?: string | null, tenMau?: string | null, fallbackGia?: number): number {
  const sku = resolveVaiSkuFromNameOrSku(vaiSku, tenMau);
  if (typeof window !== "undefined" && sku) {
    try {
      const raw = localStorage.getItem("mimin_kho_vai_don_gia_nhuom");
      if (raw) {
        const map = JSON.parse(raw) as Record<string, string | number>;
        const v = Number(map[sku]);
        if (Number.isFinite(v) && v > 0) return v;
      }
    } catch { /* ignore */ }
  }
  if (sku && EXCEL_VAI_SPECS_26[sku]?.giaNhuomMoi) {
    return EXCEL_VAI_SPECS_26[sku].giaNhuomMoi;
  }
  return Number(fallbackGia) || 0;
}

function lenhMauTable(maus: NhuomMau[]) {
  if (maus.length === 0) return null;
  const tongDK = maus.reduce((s, m) => s + m.so_kg_du_kien, 0);
  const tongTP = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0), 0);
  const tongTien = maus.reduce((s, m) => s + (m.so_kg_thuc_te || 0) * getDonGiaNhuomChuan(m.vai_sku, m.ten_mau, m.gia_nhuom), 0);
  const haoHutTong = tongDK > 0 && maus.some((m) => m.so_kg_thuc_te != null) ? ((tongDK - tongTP) / tongDK) * 100 : null;
  return (
    <div className="rounded-lg border border-emerald-100 bg-white overflow-hidden text-xs">
      <div className="grid grid-cols-6 gap-0 text-[10px] font-bold text-slate-500 bg-slate-50 px-2.5 py-1.5 border-b border-slate-100">
        <span>Màu</span><span className="text-right">Kg DK</span><span className="text-right">Kg TP</span>
        <span className="text-right">Hao hụt</span><span className="text-right">Giá nhuộm</span><span className="text-right">Thành tiền</span>
      </div>
      {maus.map((m) => {
        const giaChuan = getDonGiaNhuomChuan(m.vai_sku, m.ten_mau, m.gia_nhuom);
        const haoHutM = m.so_kg_du_kien > 0 && m.so_kg_thuc_te != null ? ((m.so_kg_du_kien - m.so_kg_thuc_te) / m.so_kg_du_kien) * 100 : null;
        return (
          <div key={m.id} className="grid grid-cols-6 gap-0 px-2.5 py-1.5 border-b border-slate-50 last:border-0">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-4 w-4 rounded-full border border-slate-200 shrink-0"
                style={{ backgroundColor: guessHex(m.ten_mau) }} />
              <span className="font-semibold text-slate-800">{m.ten_mau}</span>
            </div>
            <span className="text-right text-slate-500">{m.so_kg_du_kien.toLocaleString("vi-VN")}</span>
            <span className="text-right font-semibold text-emerald-700">{m.so_kg_thuc_te?.toLocaleString("vi-VN") ?? "—"}</span>
            <span className="text-right text-amber-700">{haoHutM != null ? `${haoHutM.toFixed(1)}%` : "—"}</span>
            <span className="text-right font-bold text-amber-800">{giaChuan.toLocaleString("vi-VN")}đ</span>
            <span className="text-right font-semibold">{m.so_kg_thuc_te ? Math.round(m.so_kg_thuc_te * giaChuan).toLocaleString("vi-VN") : "—"}đ</span>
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
  const tenMauShow = maus[0]?.ten_mau || lenh.mau_nhuom || "—";
  const skuShow = resolveVaiSkuFromNameOrSku(maus[0]?.vai_sku, tenMauShow);
  const spec = skuShow ? EXCEL_VAI_SPECS_26[skuShow] : undefined;
  const giaChuanShow = getDonGiaNhuomChuan(skuShow, tenMauShow, maus[0]?.gia_nhuom);
  let savedSwatch = "";
  let savedCodes: { maMau?: string; maMauPTN?: string } = {};
  if (typeof window !== "undefined" && skuShow) {
    try {
      const rawImgs = localStorage.getItem("mimin_kho_vai_images");
      if (rawImgs) savedSwatch = (JSON.parse(rawImgs) as Record<string, string>)[skuShow] || "";
    } catch { /* ignore */ }
    try {
      const rawCodes = localStorage.getItem("mimin_kho_vai_color_codes");
      if (rawCodes) savedCodes = (JSON.parse(rawCodes) as Record<string, { maMau?: string; maMauPTN?: string }>)[skuShow] || {};
    } catch { /* ignore */ }
  }
  const swatchImg = savedSwatch || getFabricSwatchImage(tenMauShow, skuShow || undefined) || "";
  const maMauFull = savedCodes.maMau || spec?.maMau || "—";
  const maMauPTN = savedCodes.maMauPTN || spec?.maMauPTN || "—";

  return (
    <div className="space-y-3">
      {lenhInfoBoxes(lenh, maus)}

      {/* Thông tin mẫu màu vải */}
      <div className="rounded-xl border border-teal-200 bg-teal-50/35 p-3 text-xs flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 border-teal-500/40 bg-white shadow-xs">
          {swatchImg ? (
            <img src={swatchImg} alt={tenMauShow} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full" style={{ backgroundColor: guessHex(tenMauShow) }} />
          )}
        </div>
        <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full">
          <div>
            <div className="text-[10px] font-semibold uppercase text-slate-400">Mã vải / Màu</div>
            <div className="font-bold text-slate-900">
              {skuShow ? <span className="font-mono text-teal-700 mr-1">{skuShow}</span> : null}
              {tenMauShow}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase text-slate-400">Mã màu</div>
            <div className="font-mono font-bold text-slate-800 truncate">{maMauFull}</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase text-slate-400">Mã màu (PTN)</div>
            <div className="font-mono font-bold text-violet-700 truncate">{maMauPTN}</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase text-slate-400">Đơn giá nhuộm</div>
            <div className="font-mono font-black text-amber-800">{giaChuanShow > 0 ? `${giaChuanShow.toLocaleString("vi-VN")} đ/kg` : "—"}</div>
          </div>
          <div className="col-span-2">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Loại vải &amp; Thành phần</div>
            <div className="font-semibold text-slate-800">
              {spec?.loaiVai || "Cá sấu Polyester 4 chiều"} · {spec?.thanhPhan || "Polyester 96% – Spandex 4%"}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Khổ vải tham chiếu</div>
            <div className="font-semibold text-teal-800">{spec?.khoVaiThamChieu || "184–185 cm (TK) – tham chiếu"}</div>
          </div>
        </div>
      </div>

      {lenhMauTable(maus)}
      {lenhGiaVonBox(lenh)}
      {lenhCongNoBox(congNo)}
    </div>
  );
}

function LenhRow({ lenh, maus, onView, onPrint, printLabel, children }: { lenh: LenhDN; maus?: NhuomMau[]; onView?: () => void; onPrint?: () => void; printLabel?: string; children?: React.ReactNode }) {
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
          <button onClick={() => (onPrint ? onPrint() : inPhieuLenh(lenh, maus || []))}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-white">
            {printLabel || "🖨 In phiếu"}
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
function isThaiThanhUser(user: any): boolean {
  if (!user) return false;
  const email = String(user.email || "").toLowerCase();
  const maNV = String(user.maNV || user.ma_nv || "").toUpperCase();
  const name = String(user.name || "").toLowerCase();
  return (
    email.includes("thaithanh") ||
    maNV === "NCC-004" ||
    name.includes("thái thành") ||
    name.includes("thai thanh")
  );
}

function isHaiDuongUser(user: any): boolean {
  if (!user) return false;
  const email = String(user.email || "").toLowerCase();
  const maNV = String(user.maNV || user.ma_nv || "").toUpperCase();
  const name = String(user.name || "").toLowerCase();
  return (
    email.includes("haiduong") ||
    maNV === "NCC-003" ||
    name.includes("hải dương") ||
    name.includes("hai duong")
  );
}

function matchesHaiDuongLenh(l: any): boolean {
  if (!l) return false;
  const nccId = String(l.ncc_det_id || "").toUpperCase();
  const ten = String(l.ten_ncc_det || l.xuong_det || "").toLowerCase();
  const note = String(l.ghi_chu || "").toLowerCase();
  return (
    nccId === "NCC-003" ||
    ten.includes("hải dương") ||
    ten.includes("hai duong") ||
    note.includes("hải dương") ||
    note.includes("hai duong")
  );
}

function matchesThaiThanhLenh(l: any): boolean {
  if (!l) return false;
  const nccId = String(l.ncc_nhuom_id || "").toUpperCase();
  const ten = String(l.ten_ncc_nhuom || l.xuong_nhuom || "").toLowerCase();
  const note = String(l.ghi_chu || "").toLowerCase();
  return (
    nccId === "NCC-004" ||
    ten.includes("thái thành") ||
    ten.includes("thai thanh") ||
    ten.includes("tân thái thành") ||
    note.includes("thái thành") ||
    note.includes("thai thanh")
  );
}

/**
 * Quyền xoá lệnh theo đúng khâu hiện tại & đúng user nhà cung cấp phụ trách:
 * - Khâu Dệt: chỉ xoá được khi lệnh đang nằm ở khâu Dệt (Dang_det / Da_det) và thuộc NCC Dệt đó (hoặc Admin).
 * - Khâu Nhuộm: chỉ xoá được khi lệnh đang nằm ở khâu Nhuộm (Dang_nhuom, hoặc lô nhập mộc NCC trực tiếp) và thuộc NCC Nhuộm đó (hoặc Admin).
 * - Khâu khác / NCC khác KHÔNG thể xoá được.
 */
function canUserDeleteLenhAtStage(
  user: any,
  lenh: LenhDN | null | undefined,
  currentStage: "det" | "nhuom"
): boolean {
  if (!user || !lenh) return false;
  const isHaiDuong = isHaiDuongUser(user);
  const isThaiThanh = isThaiThanhUser(user);
  const isFullAdmin = user.role === "admin" && !isHaiDuong && !isThaiThanh;
  if (isFullAdmin) return true;

  const st = String(lenh.trang_thai || "");
  const isDirectMoc = String(lenh.ma_lo_soi || "").trim().toUpperCase().startsWith("MOCNCC-");

  if (currentStage === "det") {
    const inDetStage = st === "Dang_det" || st === "Da_det";
    if (!inDetStage) return false;
    if (isHaiDuong) return matchesHaiDuongLenh(lenh);
    if (isThaiThanh) return false;
    // Các tài khoản NCC dệt khác: khớp mã NCC / tên xưởng dệt
    const uCode = String(user.maNV || user.ma_nv || "").trim().toUpperCase();
    const uName = String(user.name || "").trim().toLowerCase();
    const detCode = String(lenh.ncc_det_id || "").trim().toUpperCase();
    const detName = String(lenh.ten_ncc_det || lenh.xuong_det || "").trim().toLowerCase();
    if (uCode && detCode && uCode === detCode) return true;
    if (uName && detName && (detName.includes(uName) || uName.includes(detName))) return true;
    return false;
  }

  // currentStage === "nhuom"
  const inNhuomStage = st === "Dang_nhuom" || (st === "Da_det" && isDirectMoc);
  if (!inNhuomStage) return false;
  if (isThaiThanh) return matchesThaiThanhLenh(lenh);
  if (isHaiDuong) return false;
  const uCode = String(user.maNV || user.ma_nv || "").trim().toUpperCase();
  const uName = String(user.name || "").trim().toLowerCase();
  const nhuomCode = String(lenh.ncc_nhuom_id || "").trim().toUpperCase();
  const nhuomName = String(lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "").trim().toLowerCase();
  if (uCode && nhuomCode && uCode === nhuomCode) return true;
  if (uName && nhuomName && (nhuomName.includes(uName) || uName.includes(nhuomName))) return true;
  return false;
}

function canUserDeleteSkuAtStage(
  user: any,
  matchedLenhs: LenhDN[],
  currentStage: "det" | "nhuom"
): boolean {
  if (!user) return false;
  const isHaiDuong = isHaiDuongUser(user);
  const isThaiThanh = isThaiThanhUser(user);
  const isFullAdmin = user.role === "admin" && !isHaiDuong && !isThaiThanh;
  if (isFullAdmin) return true;

  if (matchedLenhs.length === 0) {
    if (currentStage === "det") return isHaiDuong;
    return isThaiThanh;
  }
  return matchedLenhs.every((l) => canUserDeleteLenhAtStage(user, l, currentStage));
}
export type SoiSubTab = "danhap" | "kehoach" | "hoanthanh";
export type DetSubTab = "kehoach" | "masoi" | "dadett" | "hoanthanh" | "loidet" | "congnodet";
export type NhuomSubTab = "danhmucmau" | "masoinhuom" | "dangnhuom" | "xuatgiao" | "hoanthanh" | "loinhuom" | "congnonhuom";
export type KhoTpSubTab = "ton" | "kehoach" | "loi";

export const NHUOM_SUB_TABS: Array<{ k: NhuomSubTab; l: string }> = [
  { k: "danhmucmau", l: "🎨 Danh mục mã màu vải" },
  { k: "masoinhuom", l: "📦 Đã nhận mộc" },
  { k: "dangnhuom", l: "🎨 Lệnh đang nhuộm" },
  { k: "xuatgiao", l: "🚚 Xuất phiếu giao hàng" },
  { k: "hoanthanh", l: "✅ Đã hoàn thành" },
  { k: "loinhuom", l: "🟠 Danh sách lỗi nhuộm" },
  { k: "congnonhuom", l: "💰 Công nợ nhuộm" },
];

export const KHOTP_SUB_TABS: Array<{ k: KhoTpSubTab; l: string }> = [
  { k: "ton", l: "🎁 Kho vải TP" },
  { k: "kehoach", l: "🚚 Nhuộm giao vải TP" },
  { k: "loi", l: "⚠️ Danh sách ghi nhận lỗi" },
];

export const SOI_SUB_TABS: Array<{ k: SoiSubTab; l: string }> = [
  { k: "danhap", l: "🧵 Sợi đã nhập" },
  { k: "kehoach", l: "📋 Kế hoạch sợi" },
  { k: "hoanthanh", l: "✅ Sợi đã hoàn thành" },
];

export const DET_SUB_TABS: Array<{ k: DetSubTab; l: string }> = [
  { k: "kehoach", l: "🏭 Kế hoạch dệt" },
  { k: "masoi", l: "🧵 Mã sợi đang dệt" },
  { k: "dadett", l: "🧶 Mộc đã xuất" },
  { k: "hoanthanh", l: "✅ Danh sách hoàn thành" },
  { k: "loidet", l: "🔴 Danh sách lỗi dệt" },
  { k: "congnodet", l: "💰 Công nợ dệt" },
];

export function FlowSimple({
  user,
  group,
  initialStep,
  activeStep,
  onStepChange,
  soiSub,
  onSoiSubChange,
  detSub,
  onDetSubChange,
  nhuomSub,
  onNhuomSubChange,
  khotpSub,
  onKhotpSubChange,
  hideInnerSubTabs,
}: {
  user: any;
  group?: "soidet" | "nhuomkho";
  initialStep?: MainStep;
  activeStep?: MainStep;
  onStepChange?: (s: MainStep) => void;
  soiSub?: SoiSubTab;
  onSoiSubChange?: (s: SoiSubTab) => void;
  detSub?: DetSubTab;
  onDetSubChange?: (s: DetSubTab) => void;
  nhuomSub?: NhuomSubTab;
  onNhuomSubChange?: (s: NhuomSubTab) => void;
  khotpSub?: KhoTpSubTab;
  onKhotpSubChange?: (s: KhoTpSubTab) => void;
  hideInnerSubTabs?: boolean;
}) {
  const thaiThanh = isThaiThanhUser(user);
  const tabCounts = useFlowTabCounts(user);
  const defaultStep: MainStep = activeStep || initialStep || (group === "nhuomkho" ? "nhuom" : "soi");
  const [internalStep, setInternalStep] = useState<MainStep>(defaultStep);
  const step = activeStep ?? internalStep;
  const setStep = (next: MainStep) => {
    setInternalStep(next);
    onStepChange?.(next);
  };

  useEffect(() => {
    if (thaiThanh && group === "nhuomkho") {
      setInternalStep("nhuom");
      return;
    }
    if (activeStep) {
      setInternalStep(activeStep);
    } else if (initialStep) {
      setInternalStep(initialStep);
    } else if (group === "nhuomkho") {
      setInternalStep((prev) => (prev === "nhuom" || prev === "khotp" ? prev : "nhuom"));
    } else if (group === "soidet") {
      setInternalStep((prev) => (prev === "soi" || prev === "detmoc" ? prev : "soi"));
    }
  }, [group, initialStep, activeStep, thaiThanh]);

  const visibleSteps = group === "soidet"
    ? MAIN_STEPS.filter((s) => s.k === "soi" || s.k === "detmoc")
    : group === "nhuomkho"
      ? MAIN_STEPS.filter((s) => (thaiThanh ? s.k === "nhuom" : (s.k === "nhuom" || s.k === "khotp")))
      : MAIN_STEPS;

  const heading = group === "soidet"
    ? "Sợi & Dệt mộc"
    : group === "nhuomkho"
      ? "Nhuộm vải & Kho vải TP"
      : "4 Khâu Quy Trình Sản Xuất Vải";
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm sm:text-base font-bold text-slate-800">{heading}</h3>
          <span className="text-[11px] font-semibold text-teal-700 hidden sm:inline">Chọn từng khâu để thao tác</span>
        </div>
        <div className={`grid gap-2.5 ${visibleSteps.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
          {visibleSteps.map(({ k, num, l, sub }) => {
            const active = step === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setStep(k)}
                className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${active
                  ? "bg-gradient-to-r from-teal-700 to-cyan-700 text-white border-teal-700 shadow-md"
                  : "bg-slate-50/70 border-slate-200/90 text-slate-700 hover:bg-white hover:border-teal-400"
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`tabular-nums text-[11px] font-bold px-2 py-0.5 rounded-full ${active ? "bg-white/20 text-white" : "bg-teal-50 text-teal-700 border border-teal-200"
                    }`}>
                    Bước {num}
                  </span>
                </div>
                <div className="mt-2 text-sm sm:text-base font-black uppercase tracking-wide">{l}</div>
                <div className={`text-[11px] mt-0.5 ${active ? "text-teal-100" : "text-slate-500"}`}>{sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Thanh bộ lọc & tra cứu xuyên suốt toàn quy trình Sợi - Dệt - Nhuộm */}
      <FlowSearchFilterBar />

      {step === "soi" && (
        <SoiPanel
          user={user}
          onGoToDetMoc={() => setStep("detmoc")}
          controlledSub={soiSub}
          onSubChange={onSoiSubChange}
          hideSubTabs={hideInnerSubTabs}
          counts={tabCounts.soi}
        />
      )}
      {step === "detmoc" && (
        <DetMocPanel
          user={user}
          controlledSub={detSub}
          onSubChange={onDetSubChange}
          hideSubTabs={hideInnerSubTabs}
          counts={tabCounts.detmoc}
        />
      )}
      {step === "nhuom" && (
        <NhuomPanel
          user={user}
          counts={tabCounts.nhuom}
          controlledSub={nhuomSub}
          onSubChange={onNhuomSubChange}
          hideSubTabs={hideInnerSubTabs}
        />
      )}
      {step === "khotp" && (
        <KhoTPPanel
          counts={tabCounts.khotp}
          controlledSub={khotpSub}
          onSubChange={onKhotpSubChange}
          hideSubTabs={hideInnerSubTabs}
        />
      )}
    </div>
  );
}

function FlowSearchFilterBar() {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [viewingId, setViewingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    try {
      const { data } = await sb
        .from("lenh_det_nhuom")
        .select("*")
        .order("ngay_tao", { ascending: false })
        .limit(300);
      const ls: LenhDN[] = data || [];
      setLenhs(ls);
      if (ls.length > 0) {
        const ids = ls.map((l) => l.id);
        const [mRes, cnRes] = await Promise.all([
          sb.from("lenh_nhuom_mau").select("*").in("lenh_id", ids),
          sb.from("cong_no_gia_cong_vai").select("*").in("lenh_id", ids),
        ]);
        const mMap: Record<string, NhuomMau[]> = {};
        for (const m of mRes.data || []) (mMap[m.lenh_id] ||= []).push(m);
        setMauMap(mMap);
        const cMap: Record<string, CongNoRow[]> = {};
        for (const c of cnRes.data || []) (cMap[c.lenh_id] ||= []).push(c);
        setCongNoMap(cMap);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (expanded && lenhs.length === 0) {
      void loadAll();
    }
  }, [expanded, lenhs.length, loadAll]);

  const hasFilter = Boolean(query.trim() || statusFilter !== "all" || fromDate || toDate);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lenhs.filter((l) => {
      if (statusFilter !== "all" && l.trang_thai !== statusFilter) return false;
      if (fromDate && l.ngay_tao && l.ngay_tao.slice(0, 10) < fromDate) return false;
      if (toDate && l.ngay_tao && l.ngay_tao.slice(0, 10) > toDate) return false;
      if (q) {
        const hay = [
          l.id,
          l.ma_lo_soi,
          l.ten_soi,
          l.mau_nhuom,
          l.ten_ncc_det,
          l.xuong_det,
          l.ten_ncc_nhuom,
          l.xuong_nhuom,
          l.ghi_chu,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [lenhs, query, statusFilter, fromDate, toDate]);

  const tongKgMoc = Math.round(
    filtered.reduce((s, l) => s + (Number(l.so_kg_det_thuc_te) || 0), 0) * 100
  ) / 100;
  const tongCay = filtered.reduce((s, l) => {
    const m = parseCayMocMeta(l.ghi_chu);
    return s + (m.cay.length > 0 ? m.cay.length : (Number(l.so_cay_moc) || 0));
  }, 0);
  const viewLenh = lenhs.find((l) => l.id === viewingId) || null;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="text-xs font-extrabold text-teal-800 whitespace-nowrap mr-1">
          🔎 Lọc &amp; Tra cứu quy trình
        </div>
        <input
          value={query}
          onFocus={() => setExpanded(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!expanded) setExpanded(true);
          }}
          placeholder="Tìm mã lệnh, mã sợi, màu vải, xưởng dệt/nhuộm..."
          className="flex-1 min-w-[210px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-100"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            if (!expanded) setExpanded(true);
          }}
          className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-400 focus:outline-none"
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="Dang_det">Đang dệt</option>
          <option value="Da_det">Đã dệt (mộc)</option>
          <option value="Dang_nhuom">Đang nhuộm</option>
          <option value="Hoan_thanh">Hoàn thành</option>
        </select>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            if (!expanded) setExpanded(true);
          }}
          className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
          title="Từ ngày"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            if (!expanded) setExpanded(true);
          }}
          className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
          title="Đến ngày"
        />
        {hasFilter && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setStatusFilter("all");
              setFromDate("");
              setToDate("");
            }}
            className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
          >
            Xóa lọc
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            const next = !expanded;
            setExpanded(next);
            if (next) void loadAll();
          }}
          className="rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800 whitespace-nowrap"
        >
          {expanded ? "Thu gọn" : "Xem danh sách"}
        </button>
      </div>

      {expanded && (
        <div className="space-y-2.5 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              <span>Tìm thấy: <b className="text-teal-800">{filtered.length} lệnh</b></span>
              <span>Tổng mộc: <b className="text-blue-700">{tongKgMoc.toLocaleString("vi-VN")} kg</b></span>
              <span>Tổng cây: <b className="text-violet-700">{tongCay} cây</b></span>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              ↻ Tải lại dữ liệu
            </button>
          </div>

          {loading ? (
            <p className="py-5 text-center text-xs text-slate-400">Đang tải danh sách tra cứu...</p>
          ) : filtered.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-400">Không có lệnh nào khớp bộ lọc.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-96 overflow-y-auto">
              <table className="w-full min-w-[960px] text-xs">
                <thead className="sticky top-0 bg-slate-50 z-10">
                  <tr className="border-b border-slate-200 text-left font-bold text-slate-600 whitespace-nowrap">
                    <th className="px-3 py-2">Mã lệnh</th>
                    <th className="px-3 py-2">Trạng thái</th>
                    <th className="px-3 py-2">Mã sợi / Loại sợi</th>
                    <th className="px-3 py-2">Màu nhuộm</th>
                    <th className="px-3 py-2 text-right">Kg sợi</th>
                    <th className="px-3 py-2 text-right">Kg mộc</th>
                    <th className="px-3 py-2 text-right">Số cây</th>
                    <th className="px-3 py-2">Xưởng dệt / NCC nhuộm</th>
                    <th className="px-3 py-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((l) => {
                    const meta = parseCayMocMeta(l.ghi_chu);
                    const cay = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
                    return (
                      <tr key={l.id} className="border-b border-slate-100 last:border-0 hover:bg-teal-50/30">
                        <td className="px-3 py-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                          <div>{l.id}</div>
                          {l.ngay_tao && (
                            <div className="text-[10px] font-normal text-slate-400">
                              {new Date(l.ngay_tao).toLocaleDateString("vi-VN")}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap"><Badge status={l.trang_thai} /></td>
                        <td className="px-3 py-2">
                          <div className="font-mono font-bold text-violet-700">{l.ma_lo_soi || "—"}</div>
                          <div className="text-[11px] text-slate-600">{String(l.ten_soi || "").replace(/^Sợi\s+Sợi\s+/i, "Sợi ")}</div>
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-700">{l.mau_nhuom || "—"}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                          {(Number(l.so_kg_soi) || 0) > 0 ? `${(Number(l.so_kg_soi) || 0).toLocaleString("vi-VN")} kg` : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-blue-700 whitespace-nowrap">
                          {(Number(l.so_kg_det_thuc_te) || 0) > 0 ? `${(Number(l.so_kg_det_thuc_te) || 0).toLocaleString("vi-VN")} kg` : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                          {cay > 0 ? `${cay} cây` : "—"}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-600 max-w-[210px]">
                          <div className="truncate"><span className="text-slate-400">Dệt:</span> {l.ten_ncc_det || l.xuong_det || "—"}</div>
                          <div className="truncate"><span className="text-slate-400">Nhuộm:</span> {l.ten_ncc_nhuom || l.xuong_nhuom || "—"}</div>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingId(l.id)}
                              className="rounded border border-emerald-200 bg-white px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50"
                            >
                              Xem
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {viewLenh && (
        <LenhDetailModal title={`${viewLenh.id} — Chi tiết lệnh`} onClose={() => setViewingId(null)}>
          <div className="space-y-3">
            <LenhDetailContent lenh={viewLenh} maus={mauMap[viewLenh.id] || []} congNo={congNoMap[viewLenh.id] || []} />
            {(() => {
              const meta = parseCayMocMeta(viewLenh.ghi_chu);
              if (meta.cay.length === 0) return null;
              return (
                <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-2">
                  <div className="text-xs font-bold text-violet-800">
                    📦 Danh sách từng cây ({meta.cay.length} cây · Tổng{" "}
                    {(Math.round(meta.cay.reduce((s, c) => s + (c.kg || 0), 0) * 100) / 100).toLocaleString("vi-VN")} kg)
                    {meta.kyXuat?.nguoiGiao && (
                      <span className="ml-2 font-normal text-slate-600">
                        · Người ký giao: <b>{meta.kyXuat.nguoiGiao}</b>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
                    {meta.cay.map((c, idx) => (
                      <span
                        key={`${viewLenh.id}-flt-${c.maCay}-${idx}`}
                        className="inline-flex items-center gap-1 rounded border border-violet-200 bg-white px-2 py-0.5 text-[11px] font-mono"
                      >
                        <b className="text-violet-700">{c.maCay}</b>
                        <span>{c.kg}kg</span>
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </LenhDetailModal>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. SỢI PANEL
// ═══════════════════════════════════════════════════════════════════════════════
function SoiPanel({
  user,
  onGoToDetMoc,
  controlledSub,
  onSubChange,
  hideSubTabs,
  counts,
}: {
  user: any;
  onGoToDetMoc?: () => void;
  controlledSub?: SoiSubTab;
  onSubChange?: (s: SoiSubTab) => void;
  hideSubTabs?: boolean;
  counts?: FlowTabCounts["soi"];
}) {
  const [internalSub, setInternalSub] = useState<SoiSubTab>("danhap");
  const sub = controlledSub ?? internalSub;
  const setSub = (next: SoiSubTab) => {
    setInternalSub(next);
    onSubChange?.(next);
  };
  return (
    <div>
      {!hideSubTabs && (
        <SubTabs
          scopeKey="soi"
          tabs={SOI_SUB_TABS.map((t) => ({ ...t, badge: counts?.[t.k] ?? 0 }))}
          active={sub} onSelect={setSub} activeClass="text-blue-700"
        />
      )}
      {sub === "danhap" && <SoiNhapKho user={user} onGoToDetMoc={onGoToDetMoc} />}
      {sub === "kehoach" && <SoiKeHoach user={user} />}
      {sub === "hoanthanh" && <SoiHoanThanhTab />}
    </div>
  );
}

function SoiHoanThanhTab() {
  const [viewMode, setViewMode] = useState<ViewMode>("list");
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
    nguoi_thuc_hien: string;
    ghi_chu: string;
  }>>([]);

  useEffect(() => {
    if (!sb) return;
    void sb.from("giao_dich_kho")
      .select("*")
      .eq("loai_kho", "Soi")
      .order("ngay", { ascending: false })
      .limit(200)
      .then(({ data }) => setLichSuSoi(data || []));
  }, []);

  return (
    <div className="space-y-4">
      <MaSoiDangDetTab mode="completed" />
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-800">📋 Lịch sử đơn sợi chi tiết ({lichSuSoi.length} phiếu)</h3>
          <DataViewToggle onChange={setViewMode} />
        </div>
        {lichSuSoi.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">Chưa có giao dịch nhập/xuất sợi nào.</p>
        ) : viewMode === "card" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {lichSuSoi.map((tx) => {
              const isNhap = String(tx.loai).toUpperCase() === "NHAP";
              return (
                <div key={`card-${tx.id}`} className="rounded-2xl border border-slate-200 bg-slate-50/40 p-3.5 text-xs space-y-2 hover:border-teal-400 transition">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-slate-800">{tx.id}</div>
                      <div className="text-[11px] text-slate-400">{tx.ngay ? new Date(tx.ngay).toLocaleString("vi-VN") : "—"}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${isNhap ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
                      {isNhap ? "NHẬP" : "XUẤT"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <div>
                      <div className="font-mono font-bold text-blue-700">{tx.ma_vt}</div>
                      <div className="font-semibold text-slate-800">{tx.ten_vt}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-slate-900">{(Number(tx.so_luong) || 0).toLocaleString("vi-VN")} {tx.don_vi || "kg"}</div>
                      <div className="font-bold text-teal-700">{tx.thanh_tien ? `${Math.round(Number(tx.thanh_tien)).toLocaleString("vi-VN")}đ` : "—"}</div>
                    </div>
                  </div>
                  {(tx.nguoi_thuc_hien || tx.ghi_chu) && (
                    <div className="text-[11px] text-slate-500 border-t border-slate-100 pt-1.5 space-y-0.5">
                      {tx.nguoi_thuc_hien && <div>Người thực hiện: <b>{tx.nguoi_thuc_hien}</b></div>}
                      {tx.ghi_chu && <div className="truncate" title={tx.ghi_chu}>{tx.ghi_chu}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm min-w-[1000px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-bold text-slate-600 whitespace-nowrap">
                  <th className="px-3 py-2.5">Mã phiếu</th>
                  <th className="px-3 py-2.5">Ngày</th>
                  <th className="px-3 py-2.5 text-center">Loại</th>
                  <th className="px-3 py-2.5">Mã lot sợi / SKU</th>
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
    </div>
  );
}

function SoiNhapKho({ user, onGoToDetMoc }: { user: any; onGoToDetMoc?: () => void }) {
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
  const [aiParsing, setAiParsing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [khoModal, setKhoModal] = useState<{
    open: boolean;
    mode: "add" | "edit";
    item: Partial<KhoItem> & { ton_toi_thieu?: number; mau_sac?: string; ghi_chu?: string; ncc_goi_y?: string };
  }>({ open: false, mode: "add", item: {} });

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
    const nccPart = item.ncc_goi_y?.trim() ? `NCC: ${item.ncc_goi_y.trim()}` : "";
    const minPart = Number(item.ton_toi_thieu) > 0 ? `Tồn tối thiểu: ${Number(item.ton_toi_thieu)} ${item.dvt || "kg"}` : "";
    const rawNote = String(item.ghi_chu || "").trim();
    const parts = [rawNote];
    if (nccPart && !rawNote.includes(nccPart)) parts.unshift(nccPart);
    if (minPart && !rawNote.includes("Tồn tối thiểu:")) parts.push(minPart);
    const mergedNote = parts.filter(Boolean).join(" | ");
    const payload = {
      ten_vt: item.ten_vt.trim().replace(/^Sợi\s+Sợi\s+/i, "Sợi "),
      dvt: item.dvt || "kg",
      ton_kho: Number(item.ton_kho) || 0,
      don_gia: Number(item.don_gia) || 0,
      mau_sac: item.mau_sac?.trim() || null,
      ghi_chu: mergedNote || null,
      loai: "Soi",
    };
    const { error } = mode === "add"
      ? await sb.from("kho").insert({ sku: item.sku.trim().toUpperCase(), ...payload })
      : await sb.from("kho").update(payload).eq("sku", item.sku);
    if (error) { toast.error(`Lỗi lưu kho sợi: ${error.message}`); return; }
    toast.success(mode === "add" ? "Đã thêm lô sợi vào kho" : "Đã cập nhật đầy đủ thông tin sợi");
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

  const docPhieuBangAI = async (file?: UploadedFile) => {
    const target = file || anhChungTu[anhChungTu.length - 1];
    if (!target?.dataUrl || !target.type.startsWith("image/")) {
      toast.error("Vui lòng úp ảnh phiếu giao sợi (JPG/PNG/WebP) trước khi chạy AI đọc phiếu");
      return;
    }
    setAiParsing(true);
    const toastId = toast.loading("✨ AI đang đọc số lượng sợi từ phiếu...");
    try {
      const res = await fetch("/api/v1/ai/parse-yarn-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: target.dataUrl, mimeType: target.type }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        nccName?: string;
        items?: Array<{
          loaiSoi: string;
          maLoSoi: string;
          soThung: number;
          kgMoiThung: number;
          soKg: number;
          donGia: number;
          vat: number;
        }>;
      };
      if (!res.ok || !json.ok || !json.items?.length) {
        toast.error(json.error || "AI chưa đọc được số liệu từ phiếu", { id: toastId });
        return;
      }

      if (json.nccName && nccs.length > 0) {
        const norm = (s: string) =>
          s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().trim();
        const targetNcc = norm(json.nccName);
        const matchedNcc = nccs.find(
          (n) => norm(n.ten_ncc).includes(targetNcc) || targetNcc.includes(norm(n.ten_ncc))
        );
        if (matchedNcc) setNccId(matchedNcc.id);
      }

      const nextRows: SoiRow[] = json.items.map((it) => {
        const soThung = Number(it.soThung) || 0;
        const kgMoiThung = Number(it.kgMoiThung) || 0;
        const soKg = Number(it.soKg) || (soThung > 0 && kgMoiThung > 0 ? soThung * kgMoiThung : 0);
        return {
          ...newSoiRow(),
          loaiSoi: String(it.loaiSoi || "").trim(),
          maLoSoi: String(it.maLoSoi || "").trim().toUpperCase(),
          soThung,
          kgMoiThung,
          soKg,
          donGia: Number(it.donGia) || 0,
          vat: Number.isFinite(Number(it.vat)) ? Number(it.vat) : 8,
        };
      });
      setDanhSachSoi(nextRows);
      const totalKg = nextRows.reduce((s, r) => s + r.soKg, 0);
      toast.success(
        `✨ AI đã tự điền ${nextRows.length} dòng sợi (${totalKg.toLocaleString("vi-VN")} kg). Anh kiểm tra lại trước khi bấm Xác nhận!`,
        { id: toastId, duration: 7000 }
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Lỗi kết nối AI đọc phiếu", { id: toastId });
    } finally {
      setAiParsing(false);
    }
  };

  const handleAnhChungTuChange = (nextFiles: UploadedFile[]) => {
    const added = nextFiles.filter((f) => !anhChungTu.some((prev) => prev.id === f.id));
    setAnhChungTu(nextFiles);
    const firstImage = added.find((f) => f.type.startsWith("image/"));
    if (firstImage) {
      void docPhieuBangAI(firstImage);
    }
  };

  const capNhatSoi = (id: string, patch: Partial<SoiRow>) =>
    setDanhSachSoi((prev) => prev.map((s) => s.id === id ? { ...s, ...patch } : s));

  const tongKgSoi = danhSachSoi.reduce((sum, s) => sum + s.soKg, 0);
  const chiSoi = danhSachSoi.reduce((sum, s) => sum + s.soKg * s.donGia, 0);
  const vatSoi = danhSachSoi.reduce((sum, s) => sum + s.soKg * s.donGia * s.vat / 100, 0);

  const nhapKho = async () => {
    if (!sb) { toast.error("Supabase chưa cấu hình"); return; }
    if (danhSachSoi.some((s) => !s.loaiSoi || !s.maLoSoi || s.soKg <= 0)) {
      toast.error("Nhập đầy đủ Loại sợi, Mã lot sợi và Số kg"); return;
    }
    setLoading(true);
    const lsxvCode = generateNextLsxvCode();
    const ncc = nccs.find((n) => n.id === nccId);
    let rowIdx = 0;
    for (const soi of danhSachSoi) {
      rowIdx += 1;
      const gdId = danhSachSoi.length === 1 ? lsxvCode : `${lsxvCode}-${rowIdx}`;
      const donGiaCoVat = soi.donGia * (1 + soi.vat / 100);
      const noteParts = [
        `LSXV: ${lsxvCode}`,
        ncc ? `NCC: ${ncc.ten_ncc}` : "",
        soi.soThung > 0 && soi.kgMoiThung > 0 ? `${soi.soThung} thùng × ${soi.kgMoiThung}kg` : "",
        soi.vat > 0 ? `VAT ${soi.vat}%` : "",
      ].filter(Boolean);
      const tenSoiChuan = `Sợi ${soi.loaiSoi.trim().replace(/^sợi\s+/i, "")}`;
      const { error } = await sb.from("giao_dich_kho").insert({
        id: gdId, ngay: new Date().toISOString(), loai: "NHAP", loai_kho: "Soi",
        ma_vt: soi.maLoSoi, ten_vt: tenSoiChuan,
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
        : await sb.from("kho").insert({ sku: soi.maLoSoi, ten_vt: tenSoiChuan, dvt: "kg", ton_kho: soi.soKg, loai: "Soi", don_gia: donGiaCoVat });
      if (khoOp.error) { toast.error(`Lỗi cập nhật kho: ${khoOp.error.message}`); setLoading(false); return; }
    }
    toast.success(`Đã nhập ${tongKgSoi.toLocaleString("vi-VN")}kg sợi · Mã lệnh ${lsxvCode}`);
    setDanhSachSoi([newSoiRow()]); setAnhChungTu([]);
    await load(); setLoading(false);
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-teal-700 text-xs font-black text-white shadow-xs">1</span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-slate-800">Nhập kho Sợi + Nhà cung cấp</h3>
                <span className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-teal-800">
                  Mã tự sinh: {peekNextLsxvCode()}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">Chọn NCC, nhập thông tin lô sợi hoặc úp ảnh phiếu giao sợi để AI tự điền.</p>
            </div>
          </div>
          <button type="button" onClick={() => setDanhSachSoi((p) => [...p, newSoiRow()])}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-800 transition cursor-pointer">
            <Plus className="h-4 w-4" /> Thêm sợi mới
          </button>
        </div>

        <div className="space-y-3.5">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">Nhà cung cấp sợi *</label>
            <select value={nccId} onChange={(e) => setNccId(e.target.value)} disabled={nccs.length === 0}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 disabled:opacity-60 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20">
              {nccs.length === 0 && <option value="">Chưa có NCC sợi</option>}
              {nccs.map((n) => <option key={n.id} value={n.id}>{n.ten_ncc} ({n.ma_ncc})</option>)}
            </select>
          </div>

          <div className="space-y-3">
            {danhSachSoi.map((soi, idx) => {
              const thanhTien = soi.soKg * soi.donGia;
              const vatTien = thanhTien * soi.vat / 100;
              return (
                <div key={soi.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                      🧵 Loại sợi {idx + 1}
                    </span>
                    <button type="button" onClick={() => setDanhSachSoi((p) => p.filter((s) => s.id !== soi.id))}
                      disabled={danhSachSoi.length === 1}
                      className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-30 transition cursor-pointer"
                      title="Xóa dòng sợi">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                    <label className="block lg:col-span-2">
                      <span className="block text-xs font-bold text-slate-700 mb-1">Loại sợi *</span>
                      <input value={soi.loaiSoi} onChange={(e) => capNhatSoi(soi.id, { loaiSoi: e.target.value })}
                        placeholder="VD: Sợi DTY 150/144AA"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-bold text-slate-700 mb-1">Mã lot sợi</span>
                      <input value={soi.maLoSoi} onChange={(e) => capNhatSoi(soi.id, { maLoSoi: e.target.value })}
                        placeholder="VD: 17001D1"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:text-sm font-bold text-violet-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-bold text-slate-700 mb-1">Số thùng</span>
                      <input type="number" value={soi.soThung} onChange={(e) => {
                        const soThung = Number(e.target.value);
                        capNhatSoi(soi.id, { soThung, soKg: soThung > 0 && soi.kgMoiThung > 0 ? soThung * soi.kgMoiThung : soi.soKg });
                      }} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:text-sm font-bold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-bold text-slate-700 mb-1">Kg / thùng</span>
                      <input type="number" value={soi.kgMoiThung} onChange={(e) => {
                        const kg = Number(e.target.value);
                        capNhatSoi(soi.id, { kgMoiThung: kg, soKg: soi.soThung > 0 && kg > 0 ? soi.soThung * kg : soi.soKg });
                      }} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:text-sm font-bold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-bold text-slate-700 mb-1">Tổng số kg *</span>
                      <input type="number" value={soi.soKg} onChange={(e) => capNhatSoi(soi.id, { soKg: Number(e.target.value) })}
                        className="w-full rounded-xl border border-teal-300 bg-teal-50/40 px-3 py-2 font-mono text-xs sm:text-sm font-black text-teal-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <label className="block">
                      <span className="block text-xs font-bold text-slate-700 mb-1">Đơn giá (đ/kg)</span>
                      <input type="number" value={soi.donGia} onChange={(e) => capNhatSoi(soi.id, { donGia: Number(e.target.value) })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:text-sm font-bold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-bold text-slate-700 mb-1">% VAT</span>
                      <input type="number" min={0} max={100} value={soi.vat}
                        onChange={(e) => capNhatSoi(soi.id, { vat: Number(e.target.value) })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:text-sm font-bold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                    </label>
                    <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs text-teal-950 flex flex-wrap items-center justify-between gap-2">
                      <span>Tiền: <b className="font-mono">{thanhTien.toLocaleString("vi-VN")}đ</b></span>
                      {soi.vat > 0 && <span>VAT: <b className="font-mono text-amber-700">+{Math.round(vatTien).toLocaleString("vi-VN")}đ</b></span>}
                      {soi.vat > 0 && <span>Tổng: <b className="font-mono text-teal-800">{Math.round(thanhTien + vatTien).toLocaleString("vi-VN")}đ</b></span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-center pt-1">
            <div className="lg:col-span-2 flex flex-wrap items-center gap-2">
              <ChungTuUploaderCompact
                files={anhChungTu} onChange={handleAnhChungTuChange}
                title="Ảnh chứng từ giao sợi (AI tự đọc)" subTitle="Úp / kéo thả phiếu giao sợi — AI tự điền số lượng"
                themeColor="emerald" compact
              />
              {anhChungTu.some((f) => f.type.startsWith("image/")) && (
                <button
                  type="button"
                  disabled={aiParsing}
                  onClick={() => void docPhieuBangAI()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-teal-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  {aiParsing ? "⏳ Đang đọc phiếu..." : "✨ AI đọc lại phiếu"}
                </button>
              )}
            </div>
            <div className="rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-700 to-cyan-700 px-4 py-3 text-right text-white shadow-sm">
              <div className="text-[11px] font-semibold text-teal-100">Tổng nhập: {tongKgSoi.toLocaleString("vi-VN")} kg sợi</div>
              <div className="text-base font-black font-mono">Tiền: {chiSoi.toLocaleString("vi-VN")}đ</div>
              {vatSoi > 0 && <div className="text-xs font-semibold text-teal-100">Tổng + VAT: {Math.round(chiSoi + vatSoi).toLocaleString("vi-VN")}đ</div>}
            </div>
          </div>

          <button type="button" disabled={loading} onClick={nhapKho}
            className="w-full rounded-xl bg-teal-700 hover:bg-teal-800 py-3 text-sm font-bold text-white shadow-sm disabled:opacity-50 transition cursor-pointer">
            {loading ? "Đang nhập kho..." : "✓ Xác nhận nhập kho sợi"}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-teal-800">
              🧵 Tồn kho sợi ({kho.filter((k) => (Number(k.ton_kho) || 0) > 0.01).length} loại còn tồn)
            </h3>
            {kho.some((k) => (Number(k.ton_kho) || 0) <= 0.01) && (
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                ✅ {kho.filter((k) => (Number(k.ton_kho) || 0) <= 0.01).length} lô đã xuất hết (xem ở tab Sợi đã hoàn thành)
              </span>
            )}
          </div>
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
            lsxvGanNhat: string;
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
              lsxvGanNhat: "",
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
              const lsxvMatch = String(tx.ghi_chu || "").match(/LSXV:\s*([^|\s]+)/i);
              if (lsxvMatch?.[1]) {
                prev.lsxvGanNhat = lsxvMatch[1].trim();
              } else if (String(tx.id || "").startsWith("IDLSXV-") || String(tx.id || "").startsWith("LSXV-")) {
                prev.lsxvGanNhat = String(tx.id);
              }
            }
            statsBySku.set(key, prev);
          }

          const khoConTon = kho.filter((k) => (Number(k.ton_kho) || 0) > 0.01);
          if (khoConTon.length === 0) {
            return <p className="py-3 text-center text-xs opacity-60">Không còn lô sợi nào có tồn kho. Các lô đã xuất hết nằm ở tab <b>✅ Sợi đã hoàn thành</b>.</p>;
          }

          if (viewMode === "card") {
            return (
              <EntityCardGrid cols={4}>
                {khoConTon.map((item) => {
                  const st = statsBySku.get(String(item.sku || "").trim().toUpperCase());
                  return (
                    <div key={item.sku} className="rounded-2xl border border-teal-700/70 bg-gradient-to-br from-teal-900 via-teal-800 to-cyan-900 p-4 text-white shadow-md hover:shadow-xl hover:border-cyan-400 transition-all">
                      <div className="flex items-start justify-between gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="tabular-nums font-mono font-bold text-xs bg-white/15 px-2.5 py-0.5 rounded-md text-cyan-100 border border-white/20">{item.sku}</div>
                          {st?.lsxvGanNhat && (
                            <div className="tabular-nums font-mono font-bold text-[10px] bg-emerald-400/20 px-2 py-0.5 rounded-md text-emerald-100 border border-emerald-300/30">
                              {st.lsxvGanNhat}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-1.5">
                          <button
                            onClick={() => setKhoModal({ open: true, mode: "edit", item: { ...item } })}
                            className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/20 transition"
                          >
                            <span>✏️</span>
                            <span>Sửa</span>
                          </button>
                          <button
                            onClick={() => deleteKho(item.sku)}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-300/30 bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/35 transition"
                          >
                            <span>🗑️</span>
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 text-sm font-bold text-white">{String(item.ten_vt || "").replace(/^Sợi\s+Sợi\s+/i, "Sợi ")}</div>
                      <div className="mt-2 space-y-1 text-xs text-teal-100 border-t border-white/15 pt-2">
                        <div className="flex justify-between gap-2">
                          <span className="text-teal-200/80">NCC gần nhất</span>
                          <span className="font-semibold text-white text-right truncate max-w-[150px]">{st?.ncc || "—"}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-teal-200/80">Giá bình quân</span>
                          <span className="tabular-nums font-semibold text-white">{item.don_gia ? `${Math.round(item.don_gia).toLocaleString("vi-VN")}đ/kg` : "—"}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-teal-200/80">Đã nhập / Xuất</span>
                          <span className="tabular-nums font-semibold">
                            <span className="text-emerald-300">{(st?.tongNhapKg || 0).toLocaleString("vi-VN")}</span>
                            <span className="text-white/50"> / </span>
                            <span className="text-amber-300">{(st?.tongXuatKg || 0).toLocaleString("vi-VN")}</span> kg
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-teal-200/80">Tổng tiền nhập</span>
                          <span className="tabular-nums font-bold text-white">{st?.tongTienNhap ? `${Math.round(st.tongTienNhap).toLocaleString("vi-VN")}đ` : "—"}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-teal-200/80">Cập nhật gần nhất</span>
                          <span className="tabular-nums text-white/90">{st?.ngayGanNhat ? new Date(st.ngayGanNhat).toLocaleDateString("vi-VN") : "—"}</span>
                        </div>
                        {st?.soDon ? (
                          <div className="flex justify-between gap-2">
                            <span className="text-teal-200/80">Số phiếu nhập</span>
                            <span className="font-bold text-cyan-200">{st.soDon} phiếu</span>
                          </div>
                        ) : null}
                      </div>
                      <div className="mt-3 rounded-xl border border-white/20 bg-white/10 backdrop-blur-xs px-3 py-2 flex items-center justify-between">
                        <div>
                          <div className="text-xs font-bold text-cyan-100">Tồn kho còn lại</div>
                          <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${(item.ton_kho || 0) <= 0.01 ? "bg-emerald-400/25 text-emerald-200 border border-emerald-300/40" : "bg-amber-400/25 text-amber-200 border border-amber-300/40"}`}>
                            {(item.ton_kho || 0) <= 0.01 ? "✅ Hoàn thành (Đã xuất hết)" : "⏳ Chưa hết (Xuất tiếp)"}
                          </span>
                        </div>
                        <div>
                          <span className="text-lg font-extrabold tabular-nums text-white">{(item.ton_kho || 0).toLocaleString("vi-VN")}</span>
                          <span className="ml-1 text-xs font-semibold text-cyan-200">{item.dvt}</span>
                        </div>
                      </div>
                      {(item.ton_kho || 0) > 0.01 && onGoToDetMoc && (
                        <button
                          type="button"
                          onClick={onGoToDetMoc}
                          className="mt-2.5 w-full rounded-xl bg-white/95 py-2 text-xs font-bold text-teal-900 shadow-sm hover:bg-white transition flex items-center justify-center gap-1.5"
                        >
                          <span>🏭</span>
                          <span>Tạo lệnh dệt</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </EntityCardGrid>
            );
          }

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[1040px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-bold text-slate-500 whitespace-nowrap">
                    <th className="px-3 py-2.5">ID Lệnh</th>
                    <th className="px-3 py-2.5">Mã lot sợi</th>
                    <th className="px-3 py-2.5">Tên sợi</th>
                    <th className="px-3 py-2.5">NCC gần nhất</th>
                    <th className="px-3 py-2.5 text-center">Số phiếu</th>
                    <th className="px-3 py-2.5 text-right">Đã nhập</th>
                    <th className="px-3 py-2.5 text-right">Đã xuất</th>
                    <th className="px-3 py-2.5 text-right">Giá bình quân</th>
                    <th className="px-3 py-2.5 text-right">Tổng tiền nhập</th>
                    <th className="px-3 py-2.5 text-center">Ngày gần nhất</th>
                    <th className="px-3 py-2.5 text-right">Còn lại kho</th>
                    <th className="px-3 py-2.5 text-center">Trạng thái sợi</th>
                    <th className="px-3 py-2.5 w-16"></th>
                  </tr>
                </thead>
                <tbody>
                  {khoConTon.map((item) => {
                    const st = statsBySku.get(String(item.sku || "").trim().toUpperCase());
                    return (
                      <tr key={item.sku} className="border-b border-slate-50 last:border-0 hover:bg-blue-50/40 whitespace-nowrap">
                        <td className="px-3 py-2.5 font-mono text-xs font-bold text-teal-700">{st?.lsxvGanNhat || "—"}</td>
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
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${(item.ton_kho || 0) <= 0.01 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
                            {(item.ton_kho || 0) <= 0.01 ? "✅ Hoàn thành" : "⏳ Chưa hết"}
                          </span>
                        </td>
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

      {/* Modal thêm/sửa sợi kho (đầy đủ thông tin) */}
      {khoModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-teal-800">
                {khoModal.mode === "add" ? "➕ Thêm sợi vào kho" : `✏️ Sửa thông tin sợi · ${khoModal.item.sku || ""}`}
              </h3>
              <button
                type="button"
                onClick={() => setKhoModal({ open: false, mode: "add", item: {} })}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3.5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block sm:col-span-1">
                  <span className="text-xs font-bold text-slate-700">Mã SKU *</span>
                  <input type="text" disabled={khoModal.mode === "edit"}
                    value={khoModal.item.sku || ""}
                    onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, sku: e.target.value.toUpperCase() } }))}
                    placeholder="VD: MASOI-01"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono font-bold focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-bold text-slate-700">Tên sợi *</span>
                  <input type="text"
                    value={khoModal.item.ten_vt || ""}
                    onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, ten_vt: e.target.value } }))}
                    placeholder="VD: Sợi Polyester DTY 150/144"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">Màu sắc / Quy cách</span>
                  <input type="text"
                    value={khoModal.item.mau_sac || ""}
                    onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, mau_sac: e.target.value } }))}
                    placeholder="VD: Trắng mộc, 150D/144F, 25kg/thùng..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">Đơn vị tính (ĐVT)</span>
                  <select
                    value={khoModal.item.dvt || "kg"}
                    onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, dvt: e.target.value } }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold bg-white focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
                  >
                    <option value="kg">kg</option>
                    <option value="thùng">thùng</option>
                    <option value="cuộn">cuộn</option>
                    <option value="cây">cây</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">Tồn kho ({khoModal.item.dvt || "kg"})</span>
                  <input type="number" min={0} step="0.01"
                    value={khoModal.item.ton_kho ?? 0}
                    onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, ton_kho: Number(e.target.value) } }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-bold text-right tabular-nums focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">Tồn tối thiểu</span>
                  <input type="number" min={0} step="0.01"
                    value={khoModal.item.ton_toi_thieu ?? 0}
                    onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, ton_toi_thieu: Number(e.target.value) } }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-right tabular-nums focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">Giá bình quân (đ/{khoModal.item.dvt || "kg"})</span>
                  <input type="number" min={0}
                    value={khoModal.item.don_gia ?? 0}
                    onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, don_gia: Number(e.target.value) } }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-bold text-right tabular-nums focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100" />
                </label>
              </div>

              <div className="rounded-xl bg-teal-50/70 border border-teal-100 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-teal-800">Giá trị tồn ước tính:</span>
                <span className="font-black text-sm text-teal-900 tabular-nums">
                  {Math.round((Number(khoModal.item.ton_kho) || 0) * (Number(khoModal.item.don_gia) || 0)).toLocaleString("vi-VN")} đ
                </span>
              </div>

              <label className="block">
                <span className="text-xs font-bold text-slate-700">Nhà cung cấp sợi</span>
                <select
                  value={khoModal.item.ncc_goi_y || ""}
                  onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, ncc_goi_y: e.target.value } }))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
                >
                  <option value="">— Chọn nhà cung cấp sợi —</option>
                  {nccs.map((n) => (
                    <option key={n.id} value={n.ten_ncc}>{n.ten_ncc} ({n.ma_ncc})</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-bold text-slate-700">Ghi chú kỹ thuật / Quy cách đóng thùng</span>
                <textarea
                  rows={2}
                  value={khoModal.item.ghi_chu || ""}
                  onChange={(e) => setKhoModal((m) => ({ ...m, item: { ...m.item, ghi_chu: e.target.value } }))}
                  placeholder="VD: Đóng 25kg/thùng, VAT 8%, chuyên dệt cá sấu..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button onClick={() => setKhoModal({ open: false, mode: "add", item: {} })}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer">Hủy</button>
              <button onClick={saveKho}
                className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-800 cursor-pointer">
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
interface CayMocItem {
  maCay: string;
  stt: number;
  kg: number;
}

interface KyXuatMocMeta {
  nguoiGiao: string;
  nguoiNhan: string;
  thoiGian: string;
  ghiChu?: string;
}

const ROLL_META_PREFIX = "[[CAY_MOC_JSON]]";

function formatMaCay(index: number): string {
  return `C${String(index + 1).padStart(2, "0")}`;
}

function encodeCayMocMeta(rolls: CayMocItem[], note?: string, kyXuat?: KyXuatMocMeta | null): string {
  return `${ROLL_META_PREFIX}${JSON.stringify({ cay: rolls, note: note || "", kyXuat: kyXuat || null })}`;
}

function parseCayMocMeta(ghiChu?: string | null): { cay: CayMocItem[]; note: string; kyXuat: KyXuatMocMeta | null } {
  const raw = String(ghiChu || "");
  if (raw.startsWith(ROLL_META_PREFIX)) {
    try {
      const parsed = JSON.parse(raw.slice(ROLL_META_PREFIX.length)) as {
        cay?: CayMocItem[];
        note?: string;
        kyXuat?: KyXuatMocMeta | null;
      };
      return {
        cay: Array.isArray(parsed.cay)
          ? parsed.cay.map((c, i) => ({
            maCay: String(c?.maCay || formatMaCay(i)).trim(),
            stt: Number(c?.stt) || i + 1,
            kg: Number(c?.kg) || 0,
          }))
          : [],
        note: String(parsed.note || ""),
        kyXuat: parsed.kyXuat || null,
      };
    } catch {
      return { cay: [], note: "", kyXuat: null };
    }
  }
  const cayMocIdx = raw.indexOf("[CAY_MOC]:");
  if (cayMocIdx !== -1) {
    const noteBefore = raw.slice(0, cayMocIdx).trim();
    const jsonPart = raw.slice(cayMocIdx + "[CAY_MOC]:".length).trim();
    try {
      const parsedCay = JSON.parse(jsonPart) as CayMocItem[];
      return {
        cay: Array.isArray(parsedCay)
          ? parsedCay.map((c, i) => ({
            maCay: String(c?.maCay || formatMaCay(i)).trim(),
            stt: Number(c?.stt) || i + 1,
            kg: Number(c?.kg) || 0,
          }))
          : [],
        note: noteBefore,
        kyXuat: null,
      };
    } catch {
      return { cay: [], note: noteBefore || raw, kyXuat: null };
    }
  }
  return { cay: [], note: raw, kyXuat: null };
}

function resolveFabricSwatchInfo(lenh: LenhDN, khoVai: KhoItem[] = []) {
  let vaiImagesMap: Record<string, string> = {};
  let colorCodesMap = mergeDefaultVaiColorCodes({});
  if (typeof window !== "undefined") {
    try {
      const rawImg = localStorage.getItem("mimin_kho_vai_images");
      if (rawImg) vaiImagesMap = JSON.parse(rawImg) as Record<string, string>;
    } catch { /* ignore */ }
    try {
      const rawCc = localStorage.getItem("mimin_kho_vai_color_codes");
      if (rawCc) colorCodesMap = mergeDefaultVaiColorCodes(JSON.parse(rawCc));
    } catch { /* ignore */ }
  }
  const cleanMau = String(lenh.mau_nhuom || "").trim().toUpperCase();
  const cleanMaVai = String((lenh as unknown as { ma_vai?: string }).ma_vai || "").trim().toUpperCase();
  const matchedKho = khoVai.find((k) => {
    const sku = String(k.sku || "").trim().toUpperCase();
    const ten = String(k.ten_vt || "").trim().toUpperCase();
    const mau = String(k.mau_sac || "").trim().toUpperCase();
    if (cleanMaVai && sku === cleanMaVai) return true;
    if (cleanMau && (ten === cleanMau || mau === cleanMau || ten.includes(cleanMau) || cleanMau.includes(ten))) return true;
    return false;
  });
  const matchedSku = matchedKho?.sku || cleanMaVai || "";
  const imgSrc =
    (matchedSku ? vaiImagesMap[matchedSku] : "") ||
    ((matchedKho as unknown as { image_url?: string })?.image_url || "") ||
    getFabricSwatchImage(lenh.mau_nhuom || "", matchedSku || undefined) ||
    "";
  const hex =
    (matchedKho?.mau_sac && /^#/.test(String(matchedKho.mau_sac)) ? String(matchedKho.mau_sac) : "") ||
    "#0f766e";
  const resolvedSku = matchedSku || resolveVaiSkuFromNameOrSku(cleanMaVai, lenh.mau_nhuom);
  const cc = resolvedSku ? colorCodesMap[resolvedSku] : undefined;
  let savedSpec: { loaiVai?: string; thanhPhan?: string; khoVaiThamChieu?: string } = {};
  if (typeof window !== "undefined" && resolvedSku) {
    try {
      const rawSp = localStorage.getItem("mimin_kho_vai_specs_v1");
      if (rawSp) savedSpec = (JSON.parse(rawSp) as Record<string, typeof savedSpec>)[resolvedSku] || {};
    } catch { /* ignore */ }
  }
  const exSpec = resolvedSku ? EXCEL_VAI_SPECS_26[resolvedSku] : undefined;
  const loaiVai = savedSpec.loaiVai || exSpec?.loaiVai || "Cá sấu Polyester 4 chiều";
  const thanhPhan = savedSpec.thanhPhan || exSpec?.thanhPhan || "Polyester 96% – Spandex 4%";
  const khoVaiThamChieu = savedSpec.khoVaiThamChieu || exSpec?.khoVaiThamChieu || "184–185 cm (TK)";
  const maMauFull = cc?.maMau || exSpec?.maMau || "";
  const maMauPTN = cc?.maMauPTN || exSpec?.maMauPTN || "";
  const phanLoai = cc?.phanLoai || exSpec?.phanLoai || "POLOMIMIN";
  return { imgSrc, hex, matchedSku: resolvedSku, cc, loaiVai, thanhPhan, khoVaiThamChieu, maMauFull, maMauPTN, phanLoai };
}

function buildPhieuXuatMocHtml(lenh: LenhDN, nccList: any[] = [], khoVai: KhoItem[] = []) {
  const esc = (s: unknown) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const meta = parseCayMocMeta(lenh.ghi_chu);
  const cayList = meta.cay;
  const soCay = cayList.length > 0 ? cayList.length : (Number(lenh.so_cay_moc) || 0);
  const tongKgMoc = cayList.length > 0
    ? Math.round(cayList.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
    : (Number(lenh.so_kg_det_thuc_te) || 0);

  const findNcc = (id?: string | null, name?: string | null) => {
    const cleanId = String(id || "").trim().toLowerCase();
    const cleanName = String(name || "").trim().toLowerCase();
    return nccList.find((n: any) => {
      const nId = String(n?.id || "").trim().toLowerCase();
      const nName = String(n?.ten || n?.ten_ncc || "").trim().toLowerCase();
      if (cleanId && nId === cleanId) return true;
      if (cleanName && nName && (nName === cleanName || nName.includes(cleanName) || cleanName.includes(nName))) return true;
      return false;
    });
  };

  const tenDet = lenh.ten_ncc_det || lenh.xuong_det || "Công ty TNHH Sản xuất Thương mại Dệt May Hải Dương";
  const tenNhuom = lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "Công ty TNHH Một thành viên Dệt Nhuộm Thái Thành";
  const giaDet = Number(lenh.gia_det) || 10000;
  const thanhTienDet = Math.round(tongKgMoc * giaDet);
  const nccDet = findNcc(lenh.ncc_det_id, tenDet);
  const nccNhuom = findNcc(lenh.ncc_nhuom_id, tenNhuom);

  const rawDate = lenh.ngay_xuat_moc || meta.kyXuat?.thoiGian || lenh.ngay_hoan_thanh_det || lenh.ngay_tao || new Date().toISOString();
  const dateObj = new Date(rawDate);
  const ngayXuatStr = !isNaN(dateObj.getTime())
    ? `Ngày ${String(dateObj.getDate()).padStart(2, "0")} tháng ${String(dateObj.getMonth() + 1).padStart(2, "0")} năm ${dateObj.getFullYear()}`
    : String(rawDate);
  const thoiGianStr = fmtDT(rawDate);

  const ghiChuList = [meta.note?.trim(), meta.kyXuat?.ghiChu?.trim()].filter(Boolean);
  const ghiChuText = ghiChuList.length > 0 ? ghiChuList.join(" · ") : "Không có ghi chú";
  const swatch = resolveFabricSwatchInfo(lenh, khoVai);

  const rollsGridHtml = cayList.length > 0
    ? (() => {
      const cols = 4;
      const perCol = Math.ceil(cayList.length / cols);
      const colTables = Array.from({ length: cols }, (_, ci) => {
        const slice = cayList.slice(ci * perCol, (ci + 1) * perCol);
        if (slice.length === 0) return "";
        const rows = slice
          .map(
            (c, ri) => `<tr>
                <td style="text-align:center;color:#64748b">${ci * perCol + ri + 1}</td>
                <td style="font-weight:700;color:#4c1d95;font-variant-numeric:tabular-nums">${esc(c.maCay)}</td>
                <td style="text-align:right;font-weight:700;font-variant-numeric:tabular-nums">${(Number(c.kg) || 0).toLocaleString("vi-VN")} kg</td>
              </tr>`
          )
          .join("");
        return `<table class="roll-table">
            <thead><tr><th style="width:28px">STT</th><th>Mã cây</th><th style="text-align:right">Số kg</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
      }).join("");
      return `<div class="roll-grid">${colTables}</div>`;
    })()
    : `<p style="padding:12px;border:1px dashed #cbd5e1;border-radius:6px;text-align:center;color:#64748b">Chưa có chi tiết từng cây (Tổng: <b>${soCay} cây</b> · <b>${tongKgMoc.toLocaleString("vi-VN")} kg</b>)</p>`;

  const attachedVouchers: UploadedFile[] = getVoucherFilesSync(lenh.id);
  const voucherImagesHtml = attachedVouchers
    .filter((f) => f && (String(f.type || "").startsWith("image/") || String(f.dataUrl || "").startsWith("data:image/")))
    .map(
      (f, idx) =>
        `<div style="border:1px solid #cbd5e1;border-radius:8px;padding:6px;background:#fff;page-break-inside:avoid">
          <img src="${esc(f.dataUrl)}" alt="${esc(f.name || `Chứng từ ${idx + 1}`)}" style="width:100%;max-height:360px;object-fit:contain;border-radius:4px;display:block" />
          <div style="margin-top:4px;font-size:10px;color:#475569;text-align:center">${esc(f.name || `Phiếu chứng từ ${idx + 1}`)}</div>
        </div>`
    )
    .join("");

  const fabricImgBlock = swatch.imgSrc
    ? `<div style="flex-shrink:0;text-align:center">
        <img src="${esc(swatch.imgSrc)}" alt="${esc(lenh.mau_nhuom || "Mẫu vải")}" style="width:78px;height:78px;object-fit:cover;border-radius:10px;border:1.5px solid #cbd5e1;display:block" />
        <div style="font-size:9px;color:#64748b;margin-top:3px;font-weight:700">${esc(swatch.matchedSku || "Mẫu vải")}</div>
      </div>`
    : `<div style="flex-shrink:0;text-align:center">
        <div style="width:78px;height:78px;border-radius:10px;border:1.5px solid #cbd5e1;background:${esc(swatch.hex)}"></div>
        <div style="font-size:9px;color:#64748b;margin-top:3px;font-weight:700">${esc(swatch.matchedSku || "Màu vải")}</div>
      </div>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Phiếu xuất mộc ${esc(lenh.id)} · CÔNG TY TNHH DỆT MAY GIÀU SANG</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>
      *{box-sizing:border-box;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
      body{font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px 28px;font-size:12px;color:#0f172a;margin:0;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
      .company{border-bottom:2.5px solid #0f172a;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
      .company-name{font-size:16px;font-weight:800;color:#0f172a;letter-spacing:0.3px;text-transform:uppercase}
      .company-addr{font-size:11.5px;color:#334155;margin-top:3px;line-height:1.4}
      .title-wrap{text-align:center;margin:10px 0 14px}
      .title{font-size:21px;font-weight:800;margin:0;letter-spacing:1px;color:#1e293b}
      .subtitle{font-size:12px;color:#475569;margin-top:3px;font-style:italic}
      .parties{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}
      .party{border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;background:#f8fafc}
      .party-label{font-size:10px;font-weight:800;text-transform:uppercase;color:#0f766e;margin-bottom:4px;letter-spacing:0.4px}
      .party-name{font-size:13px;font-weight:800;color:#0f172a;margin-bottom:3px}
      .party-line{font-size:11px;color:#475569;line-height:1.45}
      .meta-wrap{display:flex;gap:12px;align-items:center;margin:10px 0 12px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff}
      .meta{flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
      .meta-item b{display:block;font-size:10px;color:#64748b;font-weight:600;text-transform:uppercase;margin-bottom:2px}
      .meta-item span{font-size:12.5px;font-weight:700;color:#0f172a}
      .kpi-bar{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:10px 0 12px}
      .kpi{border:1.5px solid #0f766e;border-radius:8px;padding:8px 12px;background:#f0fdfa;text-align:center}
      .kpi b{display:block;font-size:10px;color:#0f766e;text-transform:uppercase;margin-bottom:2px}
      .kpi span{font-size:17px;font-weight:800;color:#0f172a;font-variant-numeric:tabular-nums}
      .sec-title{font-size:12px;font-weight:800;text-transform:uppercase;color:#1e293b;margin:12px 0 6px;border-left:3.5px solid #0f766e;padding-left:8px}
      .roll-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;align-items:start}
      .roll-table{width:100%;border-collapse:collapse;font-size:11px;border:1px solid #cbd5e1}
      .roll-table th{background:#f1f5f9;padding:4px 6px;border:1px solid #cbd5e1;font-size:10px;text-align:left}
      .roll-table td{padding:3.5px 6px;border:1px solid #e2e8f0}
      .note-box{margin-top:12px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fffbeb;font-size:12px;line-height:1.5}
      .signs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:26px;text-align:center}
      .sign-title{font-size:12px;font-weight:800;text-transform:uppercase;color:#0f172a}
      .sign-sub{font-size:10.5px;color:#64748b;font-style:italic;margin-top:2px}
      .sign-name{margin-top:58px;font-weight:700;font-size:12px;color:#0f172a}
      .btn{padding:7px 14px;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:700}
      @media print{body{padding:10px 14px}.no-print{display:none!important}}
    </style>
  </head><body>
    <div class="no-print" style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:12px">
      <button class="btn" style="background:#0f766e;color:white" onclick="window.print()">🖨 In phiếu xuất mộc</button>
      <button class="btn" style="background:#64748b;color:white" onclick="window.close()">Đóng</button>
    </div>
    <div class="company">
      <div>
        <div class="company-name">${esc(tenDet)} <span style="font-size:11px;font-weight:700;color:#0f766e;text-transform:none">(Dệt gia công)</span></div>
        ${nccDet?.dia_chi ? `<div class="company-addr">📍 ${esc(nccDet.dia_chi)}${nccDet?.sdt ? ` &nbsp;·&nbsp; SĐT: ${esc(nccDet.sdt)}` : ""}${nccDet?.mst ? ` &nbsp;·&nbsp; MST: ${esc(nccDet.mst)}` : ""}</div>` : ""}
        <div class="company-addr" style="margin-top:4px;color:#0f172a">Giao sợi &amp; đặt dệt gia công: <b>CÔNG TY TNHH DỆT MAY GIÀU SANG</b> — 13/4e2, Ấp 3, Xuân Thới Sơn 31, Xã Xuân Thới Sơn, Hóc Môn, Hồ Chí Minh</div>
      </div>
    </div>

    <div class="title-wrap">
      <h1 class="title">PHIẾU XUẤT MỘC</h1>
      <div class="subtitle">${esc(ngayXuatStr)} &nbsp;·&nbsp; Mã phiếu: <b>${esc(lenh.id)}</b></div>
    </div>

    <div class="parties">
      <div class="party">
        <div class="party-label">🏭 Bên xuất mộc (Công ty dệt)</div>
        <div class="party-name">${esc(tenDet)}</div>
        ${nccDet?.dia_chi ? `<div class="party-line">Đ/c: ${esc(nccDet.dia_chi)}</div>` : ""}
        ${nccDet?.sdt ? `<div class="party-line">SĐT: ${esc(nccDet.sdt)}</div>` : ""}
        ${nccDet?.mst ? `<div class="party-line">MST: ${esc(nccDet.mst)}</div>` : ""}
        ${meta.kyXuat?.nguoiGiao ? `<div class="party-line">Người giao: <b>${esc(meta.kyXuat.nguoiGiao)}</b></div>` : ""}
      </div>
      <div class="party">
        <div class="party-label">🎨 Bên nhận mộc (Công ty nhuộm)</div>
        <div class="party-name">${esc(tenNhuom)}</div>
        ${nccNhuom?.dia_chi ? `<div class="party-line">Đ/c: ${esc(nccNhuom.dia_chi)}</div>` : ""}
        ${nccNhuom?.sdt ? `<div class="party-line">SĐT: ${esc(nccNhuom.sdt)}</div>` : ""}
        ${nccNhuom?.mst ? `<div class="party-line">MST: ${esc(nccNhuom.mst)}</div>` : ""}
        ${meta.kyXuat?.nguoiNhan ? `<div class="party-line">Người nhận: <b>${esc(meta.kyXuat.nguoiNhan)}</b></div>` : ""}
      </div>
    </div>

    <div class="meta-wrap">
      ${fabricImgBlock}
      <div class="meta">
        <div class="meta-item"><b>Mã lệnh</b><span>${esc(lenh.id)}</span></div>
        <div class="meta-item"><b>Mã lot sợi</b><span style="color:#6d28d9">${esc(lenh.ma_lo_soi || "—")}</span></div>
        <div class="meta-item"><b>Loại sợi</b><span>${esc(lenh.ten_soi || "—")}</span></div>
        <div class="meta-item"><b>Màu nhuộm &amp; Mã PTN</b><span style="color:#0f766e;font-weight:800">${esc(lenh.mau_nhuom || "—")}</span>${swatch.maMauPTN ? `<div style="margin-top:2px;display:inline-block;padding:1px 6px;border-radius:4px;background:#f5f3ff;border:1px solid #c4b5fd;color:#5b21b6;font-size:11px;font-weight:800;font-feature-settings:'zero' 0">${esc(swatch.maMauPTN)}</div>` : ""}</div>
        <div class="meta-item"><b>Chất liệu / Loại vải</b><span>${esc(swatch.loaiVai)}</span></div>
        <div class="meta-item"><b>Thành phần (% sợi)</b><span>${esc(swatch.thanhPhan)}</span></div>
        <div class="meta-item"><b>Khổ vải tham chiếu</b><span style="color:#0f766e">${esc(swatch.khoVaiThamChieu)}</span></div>
        <div class="meta-item"><b>Ngày giờ xuất</b><span>${esc(thoiGianStr)}</span></div>
      </div>
    </div>

    <div class="kpi-bar">
      <div class="kpi"><b>Tổng số cây mộc</b><span>${soCay} cây</span></div>
      <div class="kpi"><b>Tổng số kg mộc xuất</b><span>${tongKgMoc.toLocaleString("vi-VN")} kg</span></div>
      <div class="kpi"><b>Trung bình kg / cây</b><span>${soCay > 0 ? (Math.round((tongKgMoc / soCay) * 100) / 100).toLocaleString("vi-VN") : "0"} kg</span></div>
    </div>

    <div class="sec-title">Chi tiết từng cây vải mộc (${soCay} cây · Tổng ${tongKgMoc.toLocaleString("vi-VN")} kg)</div>
    ${rollsGridHtml}

    <div class="note-box">
      <b>Ghi chú:</b> ${esc(ghiChuText)}
    </div>

    ${voucherImagesHtml ? `<div style="margin-top:14px"><div class="sec-title">Chứng từ / Phiếu đính kèm (${attachedVouchers.length})</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px">${voucherImagesHtml}</div></div>` : ""}

    <div class="signs">
      <div>
        <div class="sign-title">Người lập phiếu</div>
        <div class="sign-sub">(Ký, ghi rõ họ tên)</div>
        <div class="sign-name">&nbsp;</div>
      </div>
      <div>
        <div class="sign-title">Bên xuất mộc</div>
        <div class="sign-sub">(Ký, ghi rõ họ tên)</div>
        <div class="sign-name">${esc(meta.kyXuat?.nguoiGiao || "")}</div>
      </div>
      <div>
        <div class="sign-title">Bên nhận mộc</div>
        <div class="sign-sub">(Ký, ghi rõ họ tên)</div>
        <div class="sign-name">${esc(meta.kyXuat?.nguoiNhan || "")}</div>
      </div>
    </div>
  </body></html>`;
}

async function inPhieuXuatMoc(lenh: LenhDN, nccList: any[] = [], khoVai: KhoItem[] = []) {
  const win = window.open("", "_blank", "width=900,height=720");
  if (!win) {
    toast.error("Trình duyệt đang chặn cửa sổ in. Vui lòng cho phép pop-up!");
    return;
  }
  await loadVoucherFiles(lenh.id).catch(() => []);
  win.document.write(buildPhieuXuatMocHtml(lenh, nccList, khoVai));
  win.document.close();
}

function downloadPhieuXuatMoc(lenh: LenhDN, nccList: any[] = [], khoVai: KhoItem[] = []) {
  const html = buildPhieuXuatMocHtml(lenh, nccList, khoVai);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Phieu-xuat-moc-${lenh.id}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast.success(`Đã tải xuống phiếu ${lenh.id}`);
}

function PhieuXuatMocViewModal({
  lenh,
  nccList,
  khoVai = [],
  onClose,
}: {
  lenh: LenhDN;
  nccList: any[];
  khoVai?: KhoItem[];
  onClose: () => void;
}) {
  const meta = parseCayMocMeta(lenh.ghi_chu);
  const cayList = meta.cay;
  const soCay = cayList.length > 0 ? cayList.length : (Number(lenh.so_cay_moc) || 0);
  const tongKgMoc = cayList.length > 0
    ? Math.round(cayList.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
    : (Number(lenh.so_kg_det_thuc_te) || 0);

  const [voucherFiles, setVoucherFiles] = useState<UploadedFile[]>(() => getVoucherFilesSync(lenh.id));
  useEffect(() => {
    let active = true;
    void loadVoucherFiles(lenh.id).then((loaded) => {
      if (active) setVoucherFiles(loaded);
    });
    return () => { active = false; };
  }, [lenh.id]);
  const [previewImg, setPreviewImg] = useState<{ src: string; title: string } | null>(null);
  const [hideGiaDet, setHideGiaDet] = useState(true);
  const [exportingPng, setExportingPng] = useState(false);
  const slipRef = useRef<HTMLDivElement | null>(null);

  const handleVoucherChange = (next: UploadedFile[]) => {
    setVoucherFiles(next);
    if (typeof window !== "undefined") {
      try {
        if (next.length > 0) {
          localStorage.setItem(`mimin_phieu_xuat_moc_${lenh.id}`, JSON.stringify(next));
          toast.success(`Đã lưu ${next.length} ảnh chứng từ vào phiếu ${lenh.id}`);
        } else {
          localStorage.removeItem(`mimin_phieu_xuat_moc_${lenh.id}`);
        }
      } catch {
        toast.error("Ảnh dung lượng lớn, không lưu được vào bộ nhớ cục bộ");
      }
    }
  };

  const swatch = useMemo(() => resolveFabricSwatchInfo(lenh, khoVai), [lenh, khoVai]);

  const findNcc = (id?: string | null, name?: string | null) => {
    const cleanId = String(id || "").trim().toLowerCase();
    const cleanName = String(name || "").trim().toLowerCase();
    return nccList.find((n: any) => {
      const nId = String(n?.id || "").trim().toLowerCase();
      const nName = String(n?.ten || n?.ten_ncc || "").trim().toLowerCase();
      if (cleanId && nId === cleanId) return true;
      if (cleanName && nName && (nName === cleanName || nName.includes(cleanName) || cleanName.includes(nName))) return true;
      return false;
    });
  };

  const tenDet = lenh.ten_ncc_det || lenh.xuong_det || "Công ty TNHH Sản xuất Thương mại Dệt May Hải Dương";
  const tenNhuom = lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "Công ty TNHH Một thành viên Dệt Nhuộm Thái Thành";
  const giaDet = Number(lenh.gia_det) || 10000;
  const thanhTienDet = Math.round(tongKgMoc * giaDet);
  const nccDet = findNcc(lenh.ncc_det_id, tenDet);
  const nccNhuom = findNcc(lenh.ncc_nhuom_id, tenNhuom);

  const rawDate = lenh.ngay_xuat_moc || meta.kyXuat?.thoiGian || lenh.ngay_hoan_thanh_det || lenh.ngay_tao || new Date().toISOString();
  const dateObj = new Date(rawDate);
  const ngayXuatStr = !isNaN(dateObj.getTime())
    ? `Ngày ${String(dateObj.getDate()).padStart(2, "0")} tháng ${String(dateObj.getMonth() + 1).padStart(2, "0")} năm ${dateObj.getFullYear()}`
    : String(rawDate);
  const ghiChuList = [meta.note?.trim(), meta.kyXuat?.ghiChu?.trim()].filter(Boolean);
  const ghiChuText = ghiChuList.length > 0 ? ghiChuList.join(" · ") : "Không có ghi chú";

  const ZALO_CHAT_URL = "https://chat.zalo.me/?utm_source=pwa_install";

  const captureSlipPngDataUrl = useCallback(async (): Promise<string | null> => {
    if (!slipRef.current) return null;
    return toPng(slipRef.current, {
      backgroundColor: "#ffffff",
      pixelRatio: 2,
      cacheBust: true,
      filter: (node) => !(node instanceof HTMLElement && node.dataset?.noCapture === "true"),
    });
  }, []);

  const handleDownloadPng = useCallback(async () => {
    setExportingPng(true);
    const tid = toast.loading("Đang tạo ảnh PNG phiếu xuất mộc...");
    try {
      const dataUrl = await captureSlipPngDataUrl();
      if (!dataUrl) {
        toast.error("Không thể xuất ảnh phiếu", { id: tid });
        return;
      }
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `Phieu-xuat-moc-${lenh.id}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success(`Đã tải ảnh Phieu-xuat-moc-${lenh.id}.png`, { id: tid });
    } catch {
      toast.error("Lỗi tạo ảnh PNG phiếu xuất mộc", { id: tid });
    } finally {
      setExportingPng(false);
    }
  }, [captureSlipPngDataUrl, lenh.id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    (window as unknown as { __miminDownloadPhieuPng?: () => void }).__miminDownloadPhieuPng = () => {
      void handleDownloadPng();
    };
    return () => {
      delete (window as unknown as { __miminDownloadPhieuPng?: () => void }).__miminDownloadPhieuPng;
    };
  }, [handleDownloadPng]);

  const handleShareZalo = async () => {
    const linesText = [
      `📄 PHIẾU XUẤT MỘC — ${lenh.id}`,
      `• Ngày xuất: ${fmtDT(rawDate)}`,
      `• Bên xuất (Dệt): ${tenDet}`,
      `• Bên nhận (Nhuộm): ${tenNhuom}`,
      `• Lot sợi: ${lenh.ma_lo_soi || "—"} · Loại sợi: ${lenh.ten_soi || "—"}`,
      `• Màu vải: ${lenh.mau_nhuom || "—"}${swatch.cc?.maMauPTN ? ` (${swatch.cc.maMauPTN})` : ""}`,
      `• Số lượng: ${soCay} cây · Tổng ${tongKgMoc.toLocaleString("vi-VN")} kg`,
      ghiChuList.length > 0 ? `• Ghi chú: ${ghiChuText}` : "",
    ].filter(Boolean).join("\n");

    setExportingPng(true);
    const tid = toast.loading("Đang chụp ảnh phiếu để gửi nhóm Zalo...");
    let copiedImage = false;
    let fallbackDataUrl: string | null = null;

    try {
      const pngBlobPromise = (async () => {
        const dataUrl = await captureSlipPngDataUrl();
        fallbackDataUrl = dataUrl;
        if (!dataUrl) throw new Error("no-image");
        const res = await fetch(dataUrl);
        return res.blob();
      })();

      if (typeof navigator !== "undefined" && navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        try {
          // Pass Promise directly inside ClipboardItem so Chrome keeps user-gesture permission
          await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlobPromise })]);
          copiedImage = true;
        } catch {
          await pngBlobPromise.catch(() => null);
        }
      } else {
        await pngBlobPromise.catch(() => null);
      }

      if (!copiedImage && fallbackDataUrl) {
        const a = document.createElement("a");
        a.href = fallbackDataUrl;
        a.download = `Phieu-xuat-moc-${lenh.id}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(linesText).catch(() => {});
        }
      }
    } catch {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(linesText).catch(() => {});
      }
    } finally {
      setExportingPng(false);
    }

    if (copiedImage) {
      toast.success("✅ Đã sao chép ẢNH phiếu — vào nhóm 'PHIẾU XUẤT KHO MỘC CTY HẢI DƯƠNG' bấm Ctrl+V để gửi!", {
        id: tid,
        duration: 6000,
      });
    } else {
      toast.success("✅ Đã tải ảnh PNG phiếu — kéo thả vào nhóm 'PHIẾU XUẤT KHO MỘC CTY HẢI DƯƠNG' để gửi!", {
        id: tid,
        duration: 6000,
      });
    }
    if (typeof window !== "undefined") {
      window.open(ZALO_CHAT_URL, "mimin_zalo_chat");
    }
  };

  const imgVoucherFiles = voucherFiles.filter(
    (f) => f && (String(f.type || "").startsWith("image/") || String(f.dataUrl || "").startsWith("data:image/"))
  );

  const modalContent = (
    <div
      className="fixed inset-0 z-[10100] flex items-center justify-center bg-slate-900/65 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Action bar moved to the very top of the slip */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-teal-950/30 bg-gradient-to-r from-teal-900 via-teal-800 to-emerald-900 px-4 py-2.5 text-white">
          <div className="flex items-center gap-2 text-xs font-extrabold tracking-wide">
            <span>📄 PHIẾU XUẤT MỘC</span>
            <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-[11px]">{lenh.id}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => inPhieuXuatMoc(lenh, nccList, khoVai)}
              className="rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-teal-500 transition cursor-pointer"
            >
              🖨 In phiếu xuất mộc
            </button>
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => void handleDownloadPng()}
              className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-sky-500 disabled:opacity-60 transition cursor-pointer"
            >
              {exportingPng ? "⏳ Đang xuất..." : "⬇ Tải ảnh PNG"}
            </button>
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => void handleShareZalo()}
              className="rounded-xl bg-[#0068FF] px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[#0057d9] disabled:opacity-60 transition cursor-pointer"
            >
              💬 Gửi nhóm Zalo
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 transition cursor-pointer"
            >
              ✕ Đóng
            </button>
          </div>
        </div>

        {/* Scrollable & capturable slip area */}
        <div className="flex-1 overflow-y-auto bg-white">
        <div ref={slipRef} className="bg-white">
        {/* Company header */}
        <div className="border-b-2 border-slate-900 bg-slate-50 px-5 py-3">
          <div className="text-sm sm:text-base font-extrabold uppercase tracking-wide text-slate-900">
            {tenDet}{" "}
            <span className="text-xs font-bold normal-case text-teal-700">(Dệt gia công)</span>
          </div>
          {(nccDet?.dia_chi || nccDet?.sdt || nccDet?.mst) && (
            <div className="mt-0.5 text-[11px] text-slate-600">
              {[nccDet?.dia_chi ? `📍 ${nccDet.dia_chi}` : "", nccDet?.sdt ? `SĐT: ${nccDet.sdt}` : "", nccDet?.mst ? `MST: ${nccDet.mst}` : ""].filter(Boolean).join(" · ")}
            </div>
          )}
          <div className="mt-1 text-[11px] text-slate-700">
            Giao sợi &amp; đặt dệt gia công: <b>CÔNG TY TNHH DỆT MAY GIÀU SANG</b> — 13/4e2, Ấp 3, Xuân Thới Sơn 31, Xã Xuân Thới Sơn, Hóc Môn, Hồ Chí Minh
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          <div className="text-center">
            <h2 className="text-xl font-extrabold tracking-wide text-slate-900">PHIẾU XUẤT MỘC</h2>
            <p className="mt-0.5 text-xs italic text-slate-500">
              {ngayXuatStr} · Mã phiếu: <b className="not-italic text-slate-800">{lenh.id}</b>
            </p>
          </div>

          {/* 2 parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wide text-teal-700">🏭 Bên xuất mộc (Công ty dệt)</div>
              <div className="text-sm font-extrabold text-slate-900">{tenDet}</div>
              {nccDet?.dia_chi && <div className="text-[11px] text-slate-600">Đ/c: {nccDet.dia_chi}</div>}
              {nccDet?.sdt && <div className="text-[11px] text-slate-600">SĐT: {nccDet.sdt}</div>}
              {nccDet?.mst && <div className="text-[11px] text-slate-600">MST: {nccDet.mst}</div>}
              {meta.kyXuat?.nguoiGiao && (
                <div className="text-[11px] text-slate-700">Người giao: <b>{meta.kyXuat.nguoiGiao}</b></div>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wide text-rose-700">🎨 Bên nhận mộc (Công ty nhuộm)</div>
              <div className="text-sm font-extrabold text-slate-900">{tenNhuom}</div>
              {nccNhuom?.dia_chi && <div className="text-[11px] text-slate-600">Đ/c: {nccNhuom.dia_chi}</div>}
              {nccNhuom?.sdt && <div className="text-[11px] text-slate-600">SĐT: {nccNhuom.sdt}</div>}
              {nccNhuom?.mst && <div className="text-[11px] text-slate-600">MST: {nccNhuom.mst}</div>}
              {meta.kyXuat?.nguoiNhan && (
                <div className="text-[11px] text-slate-700">Người nhận: <b>{meta.kyXuat.nguoiNhan}</b></div>
              )}
            </div>
          </div>

          {/* Fabric info + swatch image */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="shrink-0 flex flex-col items-center gap-1">
              {swatch.imgSrc ? (
                <button
                  type="button"
                  onClick={() => setPreviewImg({ src: swatch.imgSrc, title: `Mẫu vải — ${lenh.mau_nhuom || swatch.matchedSku}` })}
                  title="Bấm xem ảnh vải lớn"
                  className="group relative h-24 w-24 overflow-hidden rounded-xl border-2 border-teal-500/50 bg-slate-100 shadow-sm cursor-pointer"
                >
                  <img
                    src={swatch.imgSrc}
                    alt={lenh.mau_nhuom || "Mẫu vải"}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-[9px] font-bold text-white text-center">
                    Ảnh vải
                  </span>
                </button>
              ) : (
                <div
                  className="h-24 w-24 rounded-xl border-2 border-slate-200 shadow-inner flex items-end justify-center pb-1"
                  style={{ backgroundColor: swatch.hex }}
                >
                  <span className="rounded bg-black/50 px-1.5 py-0.5 text-[9px] font-bold text-white">Màu vải</span>
                </div>
              )}
              {swatch.matchedSku && (
                <span className="text-[10px] font-bold text-slate-500">{swatch.matchedSku}</span>
              )}
            </div>

            <div className="flex-1 w-full space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Mã lệnh</div>
                  <div className="font-bold text-slate-900 tabular-nums">{lenh.id}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Mã lot sợi</div>
                  <div className="font-bold text-violet-700 tabular-nums">{lenh.ma_lo_soi || "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Loại sợi</div>
                  <div className="font-bold text-slate-900">{lenh.ten_soi || "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Màu nhuộm</div>
                  <div className="text-sm font-black text-teal-800">{lenh.mau_nhuom || "—"}</div>
                  {swatch.maMauPTN && (
                    <div
                      style={{ fontFeatureSettings: '"zero" 0' }}
                      className="mt-1 inline-block rounded-md border border-violet-300 bg-violet-50 px-2 py-0.5 font-sans text-xs font-extrabold tracking-wide text-violet-800"
                    >
                      {swatch.maMauPTN}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Ngày giờ xuất</div>
                  <div className="font-bold text-slate-800 tabular-nums">{fmtDT(rawDate)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Trạng thái</div>
                  <div className="mt-0.5"><Badge status={lenh.trang_thai} /></div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Kg sợi xuất dệt</div>
                  <div className="font-bold text-slate-800 tabular-nums">{(Number(lenh.so_kg_soi) || 0).toLocaleString("vi-VN")} kg</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Ngày tạo lệnh</div>
                  <div className="font-bold text-slate-800 tabular-nums">{fmtDT(lenh.ngay_tao)}</div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 border-t border-slate-100 pt-2.5">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
                  <div className="text-[9.5px] font-bold uppercase text-slate-400">Chất liệu / Loại vải</div>
                  <div className="font-bold text-slate-900">{swatch.loaiVai}</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
                  <div className="text-[9.5px] font-bold uppercase text-slate-400">Thành phần (% sợi)</div>
                  <div className="font-bold text-slate-900">{swatch.thanhPhan}</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
                  <div className="text-[9.5px] font-bold uppercase text-slate-400">Khổ vải tham chiếu</div>
                  <div className="font-bold text-teal-800">{swatch.khoVaiThamChieu}</div>
                </div>
              </div>
            </div>
          </div>

          {/* 3 KPIs */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-teal-600/60 bg-teal-50 p-2.5 text-center">
              <div className="text-[10px] font-bold uppercase text-teal-700">Tổng số cây mộc</div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">{soCay} cây</div>
            </div>
            <div className="rounded-xl border border-teal-600/60 bg-teal-50 p-2.5 text-center">
              <div className="text-[10px] font-bold uppercase text-teal-700">Tổng số kg mộc xuất</div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">{tongKgMoc.toLocaleString("vi-VN")} kg</div>
            </div>
            <div className="rounded-xl border border-teal-600/60 bg-teal-50 p-2.5 text-center">
              <div className="text-[10px] font-bold uppercase text-teal-700">Trung bình kg / cây</div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                {soCay > 0 ? (Math.round((tongKgMoc / soCay) * 100) / 100).toLocaleString("vi-VN") : "0"} kg
              </div>
            </div>
          </div>

          {/* Roll details */}
          <div>
            <div className="mb-2 border-l-4 border-teal-700 pl-2 text-xs font-extrabold uppercase text-slate-800">
              Chi tiết từng cây vải mộc ({soCay} cây · Tổng {tongKgMoc.toLocaleString("vi-VN")} kg)
            </div>
            {cayList.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-slate-500">
                Chưa có chi tiết từng cây (Tổng: <b>{soCay} cây</b> · <b>{tongKgMoc.toLocaleString("vi-VN")} kg</b>).
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                {cayList.map((c, idx) => (
                  <div
                    key={`${lenh.id}-pv-${c.maCay}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px] tabular-nums"
                  >
                    <span className="text-slate-400 mr-1">{idx + 1}.</span>
                    <b className="text-violet-700 mr-auto">{c.maCay}</b>
                    <span className="font-bold text-slate-900">{(Number(c.kg) || 0).toLocaleString("vi-VN")} kg</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Xác nhận công nợ dệt (ẩn mặc định khi in/tải ảnh) */}
          {!hideGiaDet && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-teal-600/70 bg-teal-50 px-4 py-3">
            <div>
              <div className="text-[10px] font-extrabold uppercase text-teal-800">
                Xác nhận số lượng &amp; đơn giá áp dụng công nợ gia công dệt
              </div>
              <div className="mt-0.5 text-xs text-slate-800 tabular-nums">
                <b>{tongKgMoc.toLocaleString("vi-VN")} kg mộc</b> ({soCay} cây) × <b>{giaDet.toLocaleString("vi-VN")} đ/kg</b>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase text-slate-500">Thành tiền công nợ dệt</div>
              <div className="text-lg font-extrabold text-emerald-700 tabular-nums">
                {thanhTienDet.toLocaleString("vi-VN")} đ
              </div>
            </div>
          </div>
          )}

          {/* Notes */}
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-slate-800">
            <b>Ghi chú:</b> {ghiChuText}
          </div>

          {/* Ảnh chứng từ / Phiếu đính kèm (chỉ hiển thị ảnh đã úp từ phần chỉnh sửa lệnh) */}
          {imgVoucherFiles.length > 0 && (
            <div className="space-y-2.5">
              <div className="border-l-4 border-teal-700 pl-2 text-xs font-extrabold uppercase text-slate-800">
                📎 Ảnh chứng từ / Phiếu đính kèm ({imgVoucherFiles.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {imgVoucherFiles.map((f, idx) => (
                  <button
                    type="button"
                    key={f.id || idx}
                    onClick={() => setPreviewImg({ src: f.dataUrl, title: f.name || `Phiếu chứng từ ${idx + 1}` })}
                    className="rounded-xl border border-slate-200 bg-white p-2 text-left hover:border-teal-400 transition cursor-pointer"
                  >
                    <img
                      src={f.dataUrl}
                      alt={f.name || `Chứng từ ${idx + 1}`}
                      className="w-full max-h-64 object-contain rounded-lg bg-slate-50"
                    />
                    <div className="mt-1 text-center text-[10px] font-medium text-slate-600 truncate">
                      {f.name || `Phiếu chứng từ ${idx + 1}`}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-4 pt-2 pb-1 text-center">
            <div>
              <div className="font-extrabold uppercase text-slate-900">Người lập phiếu</div>
              <div className="text-[10px] italic text-slate-500">(Ký, ghi rõ họ tên)</div>
              <div className="mt-8 font-bold text-slate-800">—</div>
            </div>
            <div>
              <div className="font-extrabold uppercase text-slate-900">Bên xuất mộc</div>
              <div className="text-[10px] italic text-slate-500">(Ký, ghi rõ họ tên)</div>
              <div className="mt-8 font-bold text-slate-800">{meta.kyXuat?.nguoiGiao || "—"}</div>
            </div>
            <div>
              <div className="font-extrabold uppercase text-slate-900">Bên nhận mộc</div>
              <div className="text-[10px] italic text-slate-500">(Ký, ghi rõ họ tên)</div>
              <div className="mt-8 font-bold text-slate-800">{meta.kyXuat?.nguoiNhan || "—"}</div>
            </div>
          </div>
        </div>
        </div>
        </div>
      </div>

      {previewImg && (
        <div
          className="fixed inset-0 z-[10200] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div className="max-w-4xl max-h-[90vh] flex flex-col items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between w-full text-white text-xs font-bold px-1">
              <span>{previewImg.title}</span>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="rounded-lg bg-white/15 px-2.5 py-1 hover:bg-white/25 cursor-pointer"
              >
                ✕ Đóng
              </button>
            </div>
            <img
              src={previewImg.src}
              alt={previewImg.title}
              className="max-h-[82vh] max-w-full rounded-xl object-contain bg-white shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}

function DetMocPanel({
  user,
  controlledSub,
  onSubChange,
  hideSubTabs,
  counts,
}: {
  user: any;
  controlledSub?: DetSubTab;
  onSubChange?: (s: DetSubTab) => void;
  hideSubTabs?: boolean;
  counts?: FlowTabCounts["detmoc"];
}) {
  const [internalSub, setInternalSub] = useState<DetSubTab>("kehoach");
  const sub = controlledSub ?? internalSub;
  const setSub = (next: DetSubTab) => {
    setInternalSub(next);
    onSubChange?.(next);
  };
  const [prefillSoi, setPrefillSoi] = useState<{ sku: string; tonKho: number } | null>(null);
  return (
    <div>
      {!hideSubTabs && (
        <SubTabs
          scopeKey="detmoc"
          tabs={DET_SUB_TABS.map((t) => ({ ...t, badge: counts?.[t.k] ?? 0 }))}
          active={sub} onSelect={setSub} activeClass="text-violet-700"
        />
      )}
      {sub === "kehoach" && (
        <DetKeHoach
          user={user}
          prefillSoi={prefillSoi}
          onPrefillConsumed={() => setPrefillSoi(null)}
          onSavedToDaDet={() => setSub("dadett")}
        />
      )}
      {sub === "masoi" && (
        <MaSoiDangDetTab
          mode="active"
          onJumpCompleted={() => setSub("hoanthanh")}
          onCreateNextOrder={(sku, tonKho) => {
            setPrefillSoi({ sku, tonKho });
            setSub("kehoach");
          }}
        />
      )}
      {sub === "dadett" && <DetMocDaDet user={user} />}
      {sub === "hoanthanh" && <DetMocHoanThanhTab user={user} />}
      {sub === "loidet" && <KhoVaiLoi loai="VaiLoiSoi" title="Danh sách lỗi dệt" color="rose" />}
      {sub === "congnodet" && <CongNoKhauTab khau="det" user={user} />}
    </div>
  );
}

function MaSoiChiTietModal({
  sku,
  tenSoi,
  tonKhoSoi,
  tongDaXuatSoi = 0,
  lenhs,
  mode,
  readOnlyCompleted = false,
  onCreateNextOrder,
  onRefresh,
  onClose,
}: {
  sku: string;
  tenSoi: string;
  tonKhoSoi: number;
  tongDaXuatSoi?: number;
  lenhs: LenhDN[];
  mode: "det" | "nhuom";
  readOnlyCompleted?: boolean;
  onCreateNextOrder?: () => void;
  onRefresh?: () => void | Promise<void>;
  onClose: () => void;
}) {
  const { user } = useSession();
  const { list: nccList } = useNhaCungCap();
  const [khoVai, setKhoVai] = useState<KhoItem[]>([]);

  const canCreate = mode === "det" && !readOnlyCompleted;
  const [showCreate, setShowCreate] = useState(canCreate);
  const [anhPhieu, setAnhPhieu] = useState<UploadedFile[]>([]);
  const [rolls, setRolls] = useState<CayMocItem[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const [textRollInput, setTextRollInput] = useState("");
  const [textAiLoading, setTextAiLoading] = useState(false);
  const [vaiSku, setVaiSku] = useState("");
  const [tenMau, setTenMau] = useState("");
  const [hexMau, setHexMau] = useState("#90a4ae");
  const [giaNhuom, setGiaNhuom] = useState("");
  const [soKgXuatThem, setSoKgXuatThem] = useState("0");
  const [xuongDet, setXuongDet] = useState("");
  const [xuongNhuom, setXuongNhuom] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [viewingPhieuMoc, setViewingPhieuMoc] = useState<LenhDN | null>(null);
  const [editingColorLenh, setEditingColorLenh] = useState<LenhDN | null>(null);
  const [editVaiSku, setEditVaiSku] = useState("");
  const [editTenMau, setEditTenMau] = useState("");
  const [editRolls, setEditRolls] = useState<CayMocItem[]>([]);
  const [editAnhPhieu, setEditAnhPhieu] = useState<UploadedFile[]>([]);
  const [editChungTuFiles, setEditChungTuFiles] = useState<UploadedFile[]>([]);
  const [editAiLoading, setEditAiLoading] = useState(false);
  const [editAiNote, setEditAiNote] = useState("");
  const [savingColor, setSavingColor] = useState(false);
  const [thanhPhanSoiNext, setThanhPhanSoiNext] = useState("96% Polyester · 4% Spandex");
  const vaiImagesMap = useMemo(() => {
    if (typeof window === "undefined") return {} as Record<string, string>;
    try {
      const raw = localStorage.getItem("mimin_kho_vai_images");
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {} as Record<string, string>;
    }
  }, []);
  const [giaSoiKho, setGiaSoiKho] = useState(0);
  const [confirmingNhuomId, setConfirmingNhuomId] = useState<string | null>(null);
  const nhuomDoneIds = useMemo(() => {
    if (typeof window === "undefined") return {} as Record<string, unknown>;
    try {
      const raw = localStorage.getItem("mimin_nhuom_da_xong_ids");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }, [editingColorLenh]);
  const colorCodesMap = useMemo(() => {
    if (typeof window === "undefined") return mergeDefaultVaiColorCodes({});
    try {
      const raw = localStorage.getItem("mimin_kho_vai_color_codes");
      return mergeDefaultVaiColorCodes(raw ? JSON.parse(raw) : {});
    } catch {
      return mergeDefaultVaiColorCodes({});
    }
  }, []);

  const openEditColor = (l: LenhDN) => {
    const cleanMau = String(l.mau_nhuom || "").trim();
    const matchedKho = khoVai.find(
      (v) =>
        String(v.mau_sac || "").trim().toUpperCase() === cleanMau.toUpperCase() ||
        String(v.ten_vt || "").trim().toUpperCase() === cleanMau.toUpperCase()
    );
    const meta = parseCayMocMeta(l.ghi_chu);
    const shortId = l.id.split("-").pop() || "001";
    const initialRolls: CayMocItem[] =
      meta.cay.length > 0
        ? meta.cay.map((c, idx) => ({
            maCay: c.maCay || `${shortId}-C${String(idx + 1).padStart(2, "0")}`,
            stt: c.stt || idx + 1,
            kg: Number(c.kg) || 0,
          }))
        : Array.from({ length: Math.max(1, Number(l.so_cay_moc) || 1) }, (_, idx) => ({
            maCay: `${shortId}-C${String(idx + 1).padStart(2, "0")}`,
            stt: idx + 1,
            kg: idx === 0 && Number(l.so_kg_det_thuc_te) > 0 && (Number(l.so_cay_moc) || 1) === 1
              ? Number(l.so_kg_det_thuc_te)
              : 0,
          }));
    setEditingColorLenh(l);
    setEditVaiSku(matchedKho?.sku || "");
    setEditTenMau(cleanMau);
    setEditRolls(initialRolls);
    setEditAnhPhieu([]);
    setEditAiNote("");
    setEditChungTuFiles(getVoucherFilesSync(l.id));
    void loadVoucherFiles(l.id).then((loaded) => {
      setEditChungTuFiles(loaded);
    });
  };

  const docEditPhieuAI = async (fileArg?: UploadedFile) => {
    if (!editingColorLenh) return;
    const img = fileArg || editAnhPhieu.find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
    if (!img) {
      toast.error("Vui lòng úp ảnh phiếu cân từng cây mộc trước.");
      return;
    }
    setEditAiLoading(true);
    setEditAiNote("");
    const tid = toast.loading("✨ AI đang đọc phiếu cân từng cây mộc...");
    try {
      const shortId = editingColorLenh.id.split("-").pop() || "001";
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: img.dataUrl, prefix: `${shortId}-C` }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json?.error || "AI không đọc được phiếu cân", { id: tid });
        return;
      }
      const parsedRolls = Array.isArray(json.danhSachCay) ? json.danhSachCay : (Array.isArray(json.rolls) ? json.rolls : []);
      if (parsedRolls.length > 0) {
        const mapped = parsedRolls.map((r: any, idx: number) => ({
          maCay: `${shortId}-C${String(idx + 1).padStart(2, "0")}`,
          stt: idx + 1,
          kg: Number(r.kg) || 0,
        }));
        const sumKg = Math.round(mapped.reduce((s: number, r: any) => s + (Number(r.kg) || 0), 0) * 100) / 100;
        setEditRolls(mapped);
        const warnText = json.canhBaoLech ? ` · ${json.canhBaoLech}` : "";
        setEditAiNote(`✨ AI đã đọc ${mapped.length} cây · Tổng ${sumKg.toLocaleString("vi-VN")} kg${warnText}`);
        toast.success(`✨ AI đã tự điền ${mapped.length} cây (${sumKg.toLocaleString("vi-VN")} kg)!`, { id: tid, duration: 5000 });
        if (json.canhBaoLech) toast.warning(json.canhBaoLech, { duration: 8000 });
      } else {
        toast.warning("AI chưa tìm thấy danh sách cây trong ảnh.", { id: tid });
      }
    } catch {
      toast.error("Không kết nối được API AI đọc phiếu", { id: tid });
    } finally {
      setEditAiLoading(false);
    }
  };

  const handleSaveEditColor = async () => {
    if (!sb || !editingColorLenh) return;
    const newName = editTenMau.trim();
    if (!newName) {
      toast.error("Vui lòng chọn hoặc nhập tên màu vải nhuộm");
      return;
    }
    const cleanedRolls = editRolls.map((r, idx) => ({
      maCay: (r.maCay || "").trim() || `C${String(idx + 1).padStart(2, "0")}`,
      stt: idx + 1,
      kg: Math.max(0, Number(r.kg) || 0),
    }));
    const validRolls = cleanedRolls.filter((r) => r.kg > 0);
    const totalCay = validRolls.length > 0 ? validRolls.length : cleanedRolls.length;
    const totalKg = Math.round(cleanedRolls.reduce((s, r) => s + r.kg, 0) * 100) / 100;
    if (totalCay <= 0) {
      toast.error("Vui lòng nhập ít nhất 1 cây mộc");
      return;
    }
    setSavingColor(true);
    try {
      const newHex = guessHex(newName);
      const prevMeta = parseCayMocMeta(editingColorLenh.ghi_chu);
      const nextGhiChu = encodeCayMocMeta(cleanedRolls, prevMeta.note, prevMeta.kyXuat);
      const { error: lErr } = await sb
        .from("lenh_det_nhuom")
        .update({
          mau_nhuom: newName,
          so_cay_moc: totalCay,
          so_kg_det_thuc_te: totalKg > 0 ? totalKg : editingColorLenh.so_kg_det_thuc_te,
          ghi_chu: nextGhiChu,
        })
        .eq("id", editingColorLenh.id);
      if (lErr) {
        toast.error(`Lỗi cập nhật lệnh: ${lErr.message}`);
        return;
      }
      const { data: existMaus } = await sb
        .from("lenh_nhuom_mau")
        .select("id,ghi_chu")
        .eq("lenh_id", editingColorLenh.id);
      if (existMaus && existMaus.length > 0) {
        const first = existMaus[0];
        let nextNote = newHex;
        try {
          const parsed = JSON.parse(first.ghi_chu || "{}");
          if (parsed && typeof parsed === "object") {
            nextNote = JSON.stringify({ ...parsed, hex: newHex });
          }
        } catch {
          nextNote = newHex;
        }
        await sb
          .from("lenh_nhuom_mau")
          .update({
            vai_sku: editVaiSku || "",
            ten_mau: newName,
            so_cay_moc: totalCay,
            so_kg_moc: totalKg > 0 ? totalKg : undefined,
            ghi_chu: nextNote,
          })
          .eq("id", first.id);
      }
      toast.success(`Đã cập nhật lệnh ${editingColorLenh.id} (${newName} · ${totalCay} cây · ${totalKg.toLocaleString("vi-VN")} kg)`);
      {
        const mergedVouchers: UploadedFile[] = [...editChungTuFiles];
        for (const f of editAnhPhieu) {
          if (!mergedVouchers.some((x) => x.id === f.id || (x.dataUrl && x.dataUrl === f.dataUrl))) {
            mergedVouchers.push(f);
          }
        }
        const savedOk = await saveVoucherFiles(editingColorLenh.id, mergedVouchers);
        if (!savedOk && mergedVouchers.length > 0) {
          toast.error("Không lưu được ảnh chứng từ vào bộ nhớ trình duyệt");
        }
      }
      setEditingColorLenh(null);
      try {
        window.dispatchEvent(new Event("mimin:nhuom-started"));
      } catch { /* ignore */ }
      if (onRefresh) await onRefresh();
    } finally {
      setSavingColor(false);
    }
  };
  const [confirmedNhuomMap, setConfirmedNhuomMap] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_confirmed_bat_dau_nhuom");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  type KiemTraMocEntry = {
    status: "ok" | "returned" | "replaced";
    errorRolls: string[];
    note?: string;
    at: string;
  };
  const [kiemTraMocMap, setKiemTraMocMap] = useState<Record<string, KiemTraMocEntry>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_kiem_tra_moc_map");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [kiemTraMocLenh, setKiemTraMocLenh] = useState<LenhDN | null>(null);
  const [rollColorMap, setRollColorMap] = useState<Record<string, RollColorAppliedEntry>>(() => loadRollColorAppliedMap());
  const [qrModalTarget, setQrModalTarget] = useState<{ lenh: LenhDN; excluded?: string[] } | null>(null);

  const handleApplyColorToRolls = (targetLenh: LenhDN, excludedCodes: string[] = []) => {
    const meta = parseCayMocMeta(targetLenh.ghi_chu);
    const excl = new Set(excludedCodes);
    const validCodes = meta.cay.map((c) => c.maCay).filter((code) => !excl.has(code));
    if (validCodes.length === 0) {
      toast.error("Không có cây vải đạt nào để áp dụng mã màu");
      return;
    }
    const sw = resolveFabricSwatchInfo(targetLenh, khoVai);
    const mauNhuom = String(targetLenh.mau_nhuom || "").trim() || "Chưa chọn màu";
    const maMauPTN = sw.cc?.maMauPTN || "";
    const nextMap = saveRollColorAppliedEntry(targetLenh.id, {
      mauNhuom,
      maMauPTN,
      maVai: sw.matchedSku || "",
      appliedRolls: validCodes,
      appliedAt: new Date().toISOString(),
    });
    setRollColorMap(nextMap);
    toast.success(
      `🎨 Đã áp dụng màu ${mauNhuom}${maMauPTN ? ` (${maMauPTN})` : ""} vào ${validCodes.length} cây vải!`
    );
  };
  const [selectedErrorRolls, setSelectedErrorRolls] = useState<string[]>([]);
  const [kiemTraNote, setKiemTraNote] = useState("");

  const saveKiemTraMocMap = (next: Record<string, KiemTraMocEntry>) => {
    setKiemTraMocMap(next);
    try {
      localStorage.setItem("mimin_kiem_tra_moc_map", JSON.stringify(next));
      window.dispatchEvent(new Event("mimin:loi-updated"));
      window.dispatchEvent(new Event("mimin:flow-updated"));
    } catch { /* ignore */ }
  };

  useEffect(() => {
    const syncKt = () => {
      try {
        const raw = localStorage.getItem("mimin_kiem_tra_moc_map");
        setKiemTraMocMap(raw ? JSON.parse(raw) : {});
      } catch { /* ignore */ }
    };
    window.addEventListener("mimin:loi-updated", syncKt);
    window.addEventListener("storage", syncKt);
    return () => {
      window.removeEventListener("mimin:loi-updated", syncKt);
      window.removeEventListener("storage", syncKt);
    };
  }, []);

  const openKiemTraMoc = (l: LenhDN) => {
    const existing = kiemTraMocMap[l.id];
    setSelectedErrorRolls(existing?.status === "returned" ? existing.errorRolls || [] : []);
    setKiemTraNote(existing?.note || "");
    setKiemTraMocLenh(l);
  };

  const toggleErrorRoll = (maCay: string) => {
    setSelectedErrorRolls((prev) =>
      prev.includes(maCay) ? prev.filter((x) => x !== maCay) : [...prev, maCay]
    );
  };

  const handleTraLaiMoc = (l: LenhDN) => {
    if (selectedErrorRolls.length === 0) {
      toast.error("Vui lòng chọn ít nhất 1 cây mộc lỗi để trả lại.");
      return;
    }
    const next: Record<string, KiemTraMocEntry> = {
      ...kiemTraMocMap,
      [l.id]: {
        status: "returned",
        errorRolls: [...selectedErrorRolls],
        note: kiemTraNote.trim(),
        at: new Date().toISOString(),
      },
    };
    saveKiemTraMocMap(next);
    toast.warning(`Đã ghi nhận trả lại ${selectedErrorRolls.length} cây mộc lỗi cho lệnh ${l.id}`);
    setKiemTraMocLenh(null);
  };

  const handleDaBuMoc = (l: LenhDN) => {
    const prev = kiemTraMocMap[l.id];
    const next: Record<string, KiemTraMocEntry> = {
      ...kiemTraMocMap,
      [l.id]: {
        status: "replaced",
        errorRolls: prev?.errorRolls || [],
        note: kiemTraNote.trim() || prev?.note || "",
        at: new Date().toISOString(),
      },
    };
    saveKiemTraMocMap(next);
    setSelectedErrorRolls([]);
    toast.success(`Đã xác nhận bù mộc cho lệnh ${l.id}. Bấm "Đã bắt đầu nhuộm" để chuyển sang nhuộm.`);
  };

  const handleBatDauNhanVaNhuom = async (l: LenhDN) => {
    const prev = kiemTraMocMap[l.id];
    const next: Record<string, KiemTraMocEntry> = {
      ...kiemTraMocMap,
      [l.id]: {
        status: prev?.status === "replaced" ? "replaced" : "ok",
        errorRolls: prev?.errorRolls || [],
        note: kiemTraNote.trim() || prev?.note || "",
        at: new Date().toISOString(),
      },
    };
    saveKiemTraMocMap(next);
    await handleXacNhanBatDauNhuom(l);
    setKiemTraMocLenh(null);
  };

  const handleXacNhanBatDauNhuom = async (l: LenhDN) => {
    if (!sb) return;
    setConfirmingNhuomId(l.id);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await sb
        .from("lenh_det_nhuom")
        .update({
          trang_thai: "Dang_nhuom",
          ngay_xuat_moc: l.ngay_xuat_moc || nowIso,
        })
        .eq("id", l.id);
      if (error) {
        toast.error(`Lỗi xác nhận bắt đầu nhuộm: ${error.message}`);
        return;
      }
      setConfirmedNhuomMap((prev) => {
        const next = { ...prev, [l.id]: true };
        try {
          localStorage.setItem("mimin_confirmed_bat_dau_nhuom", JSON.stringify(next));
          window.dispatchEvent(new Event("mimin:nhuom-started"));
        } catch { /* ignore */ }
        return next;
      });
      toast.success(`Đã xác nhận bắt đầu nhuộm lệnh ${l.id} (${l.mau_nhuom || ""})`);
      if (onRefresh) await onRefresh();
    } finally {
      setConfirmingNhuomId(null);
    }
  };

  useEffect(() => {
    if (!sb) return;
    void fetchStandardVaiList(false).then((list) => { setKhoVai(list); });
    void sb.from("kho").select("sku,don_gia").ilike("loai", "%soi%").then(({ data }) => {
      if (!data) return;
      const hit = data.find((r: any) => String(r.sku || "").trim().toUpperCase() === sku.trim().toUpperCase());
      if (hit && Number(hit.don_gia) > 0) setGiaSoiKho(Number(hit.don_gia));
    });
  }, [sku]);

  const matched = useMemo(() => {
    const target = sku.trim().toUpperCase();
    return lenhs.filter((l) =>
      String(l.ma_lo_soi || "")
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .includes(target)
    );
  }, [sku, lenhs]);

  // Mặc định điền sẵn xưởng dệt / nhuộm gần nhất của mã sợi này
  useEffect(() => {
    const latest = matched[0];
    if (!latest) return;
    if (!xuongDet && (latest.ten_ncc_det || latest.xuong_det)) {
      setXuongDet(latest.ten_ncc_det || latest.xuong_det || "");
    }
    if (!xuongNhuom && (latest.ten_ncc_nhuom || latest.xuong_nhuom)) {
      setXuongNhuom(latest.ten_ncc_nhuom || latest.xuong_nhuom || "");
    }
  }, [matched, xuongDet, xuongNhuom]);

  const byColor = useMemo(() => {
    const map = new Map<string, {
      tenMau: string;
      hex: string;
      soCay: number;
      kgMoc: number;
      kgTP: number;
      soLenh: number;
      trangThais: Set<string>;
    }>();
    for (const l of matched) {
      const skus = String(l.ma_lo_soi || "").split(",").map((s) => s.trim()).filter(Boolean);
      const skuCount = skus.length || 1;
      const colors = String(l.mau_nhuom || "Chưa gán màu").split(",").map((c) => c.trim()).filter(Boolean);
      const colorCount = colors.length || 1;
      const meta = parseCayMocMeta(l.ghi_chu);
      const totalCay = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
      const kgMocShare = (Number(l.so_kg_det_thuc_te) || 0) / skuCount / colorCount;
      const kgTPShare = (Number(l.so_kg_vai_tp) || 0) / skuCount / colorCount;
      const cayShare = totalCay / skuCount / colorCount;

      for (const cName of colors) {
        const key = cName.toUpperCase();
        const prev = map.get(key) || {
          tenMau: cName,
          hex: guessHex(cName),
          soCay: 0,
          kgMoc: 0,
          kgTP: 0,
          soLenh: 0,
          trangThais: new Set<string>(),
        };
        prev.soCay += cayShare;
        prev.kgMoc += kgMocShare;
        prev.kgTP += kgTPShare;
        prev.soLenh += 1;
        prev.trangThais.add(l.trang_thai);
        map.set(key, prev);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.kgMoc - a.kgMoc);
  }, [matched]);

  const tongKgMoc = useMemo(
    () => Math.round(byColor.reduce((s, c) => s + c.kgMoc, 0) * 100) / 100,
    [byColor]
  );
  const tongCay = useMemo(
    () => Math.round(byColor.reduce((s, c) => s + c.soCay, 0)),
    [byColor]
  );

  // Công thức: Số mộc còn lại = Tổng kg đã xuất sợi - Dệt đã xuất mộc
  const soMocConLai = Math.max(0, Math.round((tongDaXuatSoi - tongKgMoc) * 100) / 100);
  const tongKgPhieuMoi = Math.round(rolls.reduce((s, r) => s + (Number(r.kg) || 0), 0) * 100) / 100;
  const soKgXuatThemNum = Math.max(0, parseFloat(soKgXuatThem || "0") || 0);
  const mocConLaiSauPhieu = Math.round((soMocConLai + soKgXuatThemNum - tongKgPhieuMoi) * 100) / 100;
  const daXuatHet = tonKhoSoi <= 0.01 && soMocConLai <= 0.01 && matched.every((l) => l.trang_thai === "Hoan_thanh") && matched.length > 0;
  const accentText = mode === "det" ? "text-violet-700" : "text-rose-700";

  const docPhieuAI = async (fileOverride?: UploadedFile) => {
    const target = fileOverride || [...anhPhieu].reverse().find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
    if (!target) { toast.error("Vui lòng úp ảnh phiếu cân trước"); return; }
    setAiLoading(true);
    try {
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: target.dataUrl, mimeType: target.type || "image/jpeg" }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        danhSachCay?: Array<{ stt: number; kg: number }>;
        ghiChu?: string;
      };
      if (!res.ok || !json.ok) {
        toast.error(json.error || "AI chưa đọc được số cây từ ảnh này");
        return;
      }
      const parsedRolls: CayMocItem[] = Array.isArray(json.danhSachCay)
        ? json.danhSachCay
          .filter((r) => r && Number(r.kg) > 0)
          .map((r, i) => ({
            maCay: formatMaCay(i),
            stt: i + 1,
            kg: Math.round(Number(r.kg) * 100) / 100,
          }))
        : [];
      setRolls(parsedRolls);
      setAiNote(json.ghiChu || "");
      const mauAi = String((json as { mauVai?: string }).mauVai || "").trim();
      if (mauAi && !tenMau.trim()) {
        const up = mauAi.toUpperCase();
        const hitKho = khoVai.find(
          (k) =>
            String(k.ten_vt || "").trim().toUpperCase() === up ||
            String(k.mau_sac || "").trim().toUpperCase() === up ||
            up.includes(String(k.ten_vt || "").trim().toUpperCase()) ||
            String(k.ten_vt || "").trim().toUpperCase().includes(up)
        );
        if (hitKho) {
          setVaiSku(hitKho.sku);
          setTenMau(hitKho.ten_vt || mauAi);
          setHexMau(guessHex(hitKho.ten_vt || mauAi));
        } else {
          setTenMau(mauAi);
          setHexMau(guessHex(mauAi));
        }
      }
      const sum = Math.round(parsedRolls.reduce((s, r) => s + r.kg, 0) * 100) / 100;
      toast.success(`✨ AI đã đọc ${parsedRolls.length} cây · Tổng ${sum.toLocaleString("vi-VN")} kg`);
      const warnMsg = (json as { canhBaoLech?: string }).canhBaoLech;
      if (warnMsg) toast.warning(warnMsg, { duration: 7000 });
    } catch {
      toast.error("Không kết nối được dịch vụ AI đọc phiếu cân");
    } finally {
      setAiLoading(false);
    }
  };

  const docPhieuTuVanBan = async () => {
    const cleanText = textRollInput.trim();
    if (!cleanText) {
      toast.error("Vui lòng nhập hoặc dán nội dung số cây / số kg trước");
      return;
    }
    setTextAiLoading(true);
    try {
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ textInput: cleanText }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        danhSachCay?: Array<{ stt: number; kg: number }>;
        mauVai?: string;
        ghiChu?: string;
      };
      if (!res.ok || !json.ok) {
        toast.error(json.error || "AI chưa tách được số cây từ văn bản này");
        return;
      }
      const parsedRolls: CayMocItem[] = Array.isArray(json.danhSachCay)
        ? json.danhSachCay
          .filter((r) => r && Number(r.kg) > 0)
          .map((r, i) => ({
            maCay: formatMaCay(i),
            stt: i + 1,
            kg: Math.round(Number(r.kg) * 100) / 100,
          }))
        : [];
      if (parsedRolls.length === 0) {
        toast.error("Không tìm thấy số kg cây vải hợp lệ trong văn bản");
        return;
      }
      setRolls(parsedRolls);
      if (json.ghiChu) setAiNote(json.ghiChu);
      if (json.mauVai && !tenMau.trim()) {
        const up = json.mauVai.trim().toUpperCase();
        const hitKho = khoVai.find(
          (k) =>
            String(k.ten_vt || "").trim().toUpperCase() === up ||
            String(k.mau_sac || "").trim().toUpperCase() === up ||
            up.includes(String(k.ten_vt || "").trim().toUpperCase()) ||
            String(k.ten_vt || "").trim().toUpperCase().includes(up)
        );
        if (hitKho) {
          setVaiSku(hitKho.sku);
          setTenMau(hitKho.ten_vt || json.mauVai);
          setHexMau(guessHex(hitKho.ten_vt || json.mauVai));
        } else {
          setTenMau(json.mauVai);
          setHexMau(guessHex(json.mauVai));
        }
      }
      const sum = Math.round(parsedRolls.reduce((s, r) => s + r.kg, 0) * 100) / 100;
      toast.success(`✨ AI đã nhập ${parsedRolls.length} cây · Tổng ${sum.toLocaleString("vi-VN")} kg từ văn bản!`);
      setTextRollInput("");
    } catch {
      toast.error("Không kết nối được dịch vụ AI nhập văn bản");
    } finally {
      setTextAiLoading(false);
    }
  };

  const resetInlineForm = () => {
    setAnhPhieu([]);
    setRolls([]);
    setAiNote("");
    setVaiSku("");
    setTenMau("");
    setHexMau("#90a4ae");
    setGiaNhuom("");
    setSoKgXuatThem("0");
  };

  const luuPhieuTiep = async () => {
    if (!sb) return;
    if (rolls.length === 0 || tongKgPhieuMoi <= 0) {
      toast.error("Vui lòng úp ảnh phiếu cân (hoặc thêm ít nhất 1 cây có số kg > 0)");
      return;
    }
    if (!tenMau.trim()) {
      toast.error("Vui lòng chọn hoặc nhập màu sắc cho phiếu này");
      return;
    }
    if (soKgXuatThemNum > tonKhoSoi + 0.001) {
      toast.error(`Số kg sợi xuất thêm (${soKgXuatThemNum.toLocaleString("vi-VN")} kg) vượt quá tồn kho (${tonKhoSoi.toLocaleString("vi-VN")} kg)`);
      return;
    }
    setSaving(true);
    const id = generateNextLsxvCode();
    const shortBatch = id.slice(-3);
    const codedRolls: CayMocItem[] = rolls.map((c, i) => ({
      maCay: (c.maCay || formatMaCay(i)).includes("-")
        ? (c.maCay || formatMaCay(i)).trim()
        : `${shortBatch}-${(c.maCay || formatMaCay(i)).trim()}`,
      stt: i + 1,
      kg: Math.round((Number(c.kg) || 0) * 100) / 100,
    }));
    const nowIso = new Date().toISOString();

    const { error } = await sb.from("lenh_det_nhuom").insert({
      id,
      ma_lo_soi: sku,
      ten_soi: tenSoi,
      so_kg_soi: soKgXuatThemNum,
      so_kg_det_thuc_te: tongKgPhieuMoi,
      so_cay_moc: codedRolls.length,
      gia_det: 0,
      xuong_det: xuongDet.trim(),
      ten_ncc_det: xuongDet.trim(),
      xuong_nhuom: xuongNhuom.trim(),
      ten_ncc_nhuom: xuongNhuom.trim(),
      mau_nhuom: tenMau.trim(),
      ghi_chu: encodeCayMocMeta(codedRolls, aiNote),
      trang_thai: "Da_det",
      ngay_hoan_thanh_det: nowIso,
      nguoi_tao: "system",
    });

    if (error) {
      setSaving(false);
      toast.error(`Lỗi lưu phiếu mới: ${error.message}`);
      return;
    }

    // Best-effort insert lenh_nhuom_mau
    try {
      await sb.from("lenh_nhuom_mau").insert({
        id: `NM-${uid()}`,
        lenh_id: id,
        vai_sku: vaiSku || `VAI-${tenMau.trim().replace(/\s+/g, "-").toUpperCase()}`,
        ten_mau: tenMau.trim(),
        so_kg_du_kien: tongKgPhieuMoi,
        gia_nhuom: parseFloat(giaNhuom) || 0,
        trang_thai: "ChuaNhuom",
        ghi_chu: JSON.stringify({ hex: hexMau || "#90a4ae", so_cay: codedRolls.length, xuong: xuongNhuom.trim() }),
      });
    } catch { /* ignore */ }

    // Trừ tồn kho sợi nếu người dùng có xuất thêm từ kho
    if (soKgXuatThemNum > 0) {
      await sb.from("giao_dich_kho").insert({
        id: `GD-${uid()}`,
        ngay: nowIso,
        loai: "XUAT",
        loai_kho: "Soi",
        ma_vt: sku,
        ten_vt: tenSoi,
        so_luong: soKgXuatThemNum,
        don_vi: "kg",
        don_gia: 0,
        thanh_tien: 0,
        nguoi_thuc_hien: "system",
        ghi_chu: `Xuất sợi tiếp cho lệnh ${id}`,
      });
      await sb.from("kho").update({ ton_kho: Math.max(0, tonKhoSoi - soKgXuatThemNum) }).eq("sku", sku);
    }

    if (anhPhieu.length > 0) {
      await saveVoucherFiles(id, anhPhieu);
    }

    setSaving(false);
    toast.success(`Đã tạo phiếu xuất tiếp ${id} · ${codedRolls.length} cây · ${tongKgPhieuMoi.toLocaleString("vi-VN")} kg (${tenMau.trim()})`);
    resetInlineForm();
    if (onRefresh) await onRefresh();
  };

  const handleHeaderSave = async () => {
    if (rolls.length > 0 && tongKgPhieuMoi > 0) {
      await luuPhieuTiep();
      return;
    }
    if (onRefresh) await onRefresh();
    toast.success(`Đã lưu & cập nhật số liệu mã sợi ${sku}`);
  };

  const hoanThanhMaSoi = async () => {
    if (!sb) return;
    const hhKg = soMocConLai;
    const hhPt = tongDaXuatSoi > 0 ? (hhKg / tongDaXuatSoi) * 100 : 0;
    const ok = window.confirm(
      `Xác nhận HOÀN THÀNH mã sợi "${sku}"?\n\n` +
      `• Tổng kg đã xuất sợi: ${tongDaXuatSoi.toLocaleString("vi-VN")} kg\n` +
      `• Dệt đã xuất mộc: ${tongKgMoc.toLocaleString("vi-VN")} kg (${tongCay} cây · ${byColor.length} màu)\n` +
      `• Hao hụt khâu dệt (chốt theo sợi còn lại): ${hhKg.toLocaleString("vi-VN")} kg (${hhPt.toFixed(1)}%)\n` +
      `• Tồn kho sợi (${tonKhoSoi.toLocaleString("vi-VN")} kg) sẽ chốt về 0 kg.\n\n` +
      `Mã sợi này sẽ được chuyển sang tab Danh sách hoàn thành.`
    );
    if (!ok) return;
    setCompleting(true);
    try {
      const nowIso = new Date().toISOString();
      if (tonKhoSoi > 0.01) {
        await sb.from("giao_dich_kho").insert({
          id: `GD-${uid()}`,
          ngay: nowIso,
          loai: "XUAT",
          loai_kho: "Soi",
          ma_vt: sku,
          ten_vt: tenSoi,
          so_luong: tonKhoSoi,
          don_vi: "kg",
          don_gia: 0,
          thanh_tien: 0,
          nguoi_thuc_hien: "system",
          ghi_chu: `Chốt hoàn thành mã sợi ${sku} · Ra mộc ${tongKgMoc.toLocaleString("vi-VN")} kg (${tongCay} cây) · Hao hụt dệt: ${hhKg.toLocaleString("vi-VN")} kg (${hhPt.toFixed(1)}%)`,
        });
      }
      const { error: khoErr } = await sb.from("kho").update({ ton_kho: 0 }).eq("sku", sku);
      if (khoErr) {
        toast.error(`Lỗi chốt kho sợi: ${khoErr.message}`);
        return;
      }
      // Lưu cờ đã chốt hoàn thành mã sợi để chuyển khỏi "Mã sợi đang dệt"
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("mimin_completed_soi_skus");
          const arr: string[] = raw ? JSON.parse(raw) : [];
          const upper = sku.trim().toUpperCase();
          if (!arr.includes(upper)) {
            localStorage.setItem("mimin_completed_soi_skus", JSON.stringify([...arr, upper]));
          }
        } catch { /* ignore */ }
      }
      // Chuyển mọi lệnh đang dệt của mã sợi này sang Da_det
      const dangDetIds = matched.filter((l) => l.trang_thai === "Dang_det").map((l) => l.id);
      if (dangDetIds.length > 0) {
        await sb.from("lenh_det_nhuom")
          .update({ trang_thai: "Da_det", ngay_hoan_thanh_det: nowIso })
          .in("id", dangDetIds);
      }
      toast.success(`Đã hoàn thành mã sợi ${sku} · Hao hụt dệt: ${hhKg.toLocaleString("vi-VN")} kg (${hhPt.toFixed(1)}%)`);
      if (onRefresh) await onRefresh();
      onClose();
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3">
      <div className="flex h-[90vh] w-[93vw] max-w-[1620px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl">
        {/* Sticky header */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-4 sm:px-6 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-black text-teal-800">
              🧵 Chi tiết mã sợi {sku} — {tenSoi}
            </h2>
            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span>
                Tổng xuất sợi ({tongDaXuatSoi.toLocaleString("vi-VN")} kg) − Dệt đã xuất mộc ({tongKgMoc.toLocaleString("vi-VN")} kg) ={" "}
                <b className="text-violet-700">{soMocConLai.toLocaleString("vi-VN")} kg mộc còn lại</b>
              </span>
              {(() => {
                const hhPt = tongDaXuatSoi > 0 ? (soMocConLai / tongDaXuatSoi) * 100 : 0;
                const giaSoiBQ =
                  Number(matched.find((l) => (Number(l.gia_soi_binh_quan) || 0) > 0)?.gia_soi_binh_quan) ||
                  giaSoiKho ||
                  0;
                const giaDetMoc =
                  Number(matched.find((l) => (Number(l.gia_det) || 0) > 0)?.gia_det) || 10000;
                const giaVonMoc =
                  giaSoiBQ > 0 ? Math.round((giaSoiBQ + giaDetMoc) * (1 + hhPt / 100)) : 0;
                return (
                  <>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold border ${hhPt > 10
                        ? "bg-rose-100 text-rose-700 border-rose-300"
                        : hhPt > 5
                          ? "bg-amber-100 text-amber-800 border-amber-300"
                          : "bg-emerald-100 text-emerald-700 border-emerald-300"
                        }`}
                    >
                      Hao hụt dệt: {soMocConLai.toLocaleString("vi-VN")} kg ({hhPt.toFixed(1)}%)
                    </span>
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-800"
                      title={`Công thức: (Giá sợi ${giaSoiBQ.toLocaleString("vi-VN")}đ + Giá dệt ${giaDetMoc.toLocaleString("vi-VN")}đ) × (1 + ${hhPt.toFixed(2)}%)`}
                    >
                      💰 Giá vốn 1kg mộc:{" "}
                      {giaVonMoc > 0
                        ? `${giaVonMoc.toLocaleString("vi-VN")}đ/kg`
                        : "Chưa có giá sợi"}
                      {giaVonMoc > 0 && (
                        <span className="font-semibold text-indigo-600">
                          (Sợi {giaSoiBQ.toLocaleString("vi-VN")} + Dệt {giaDetMoc.toLocaleString("vi-VN")} + HH {hhPt.toFixed(1)}%)
                        </span>
                      )}
                    </span>
                  </>
                );
              })()}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || completing}
              onClick={() => void handleHeaderSave()}
              className="rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50 transition"
            >
              {saving ? "Đang lưu..." : "💾 Lưu"}
            </button>
            {!readOnlyCompleted && (
              <button
                type="button"
                disabled={completing || saving}
                onClick={() => void hoanThanhMaSoi()}
                className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {completing ? "Đang xử lý..." : "✅ Hoàn thành mã sợi"}
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-violet-700 transition"
              >
                {showCreate ? "Ẩn khung tạo lệnh" : "➕ Tạo lệnh xuất tiếp"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ✕ Đóng
            </button>
          </div>
        </div>

        {/* Scrollable full-screen content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* 6 KPI tổng quan */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
            <div className="rounded-xl border border-violet-200 bg-white p-3 shadow-xs">
              <div className="text-[11px] text-violet-700 font-semibold">Tổng kg đã xuất sợi</div>
              <div className="mt-1 text-xl font-black tabular-nums text-violet-900">
                {tongDaXuatSoi.toLocaleString("vi-VN")} kg
              </div>
            </div>
            <div className="rounded-xl border border-blue-200 bg-white p-3 shadow-xs">
              <div className="text-[11px] text-blue-700 font-semibold">Dệt đã xuất mộc</div>
              <div className="mt-1 text-xl font-black tabular-nums text-blue-900">
                {tongKgMoc.toLocaleString("vi-VN")} kg
              </div>
              <div className="text-[11px] font-bold text-blue-600">{tongCay} cây</div>
            </div>
            <div className={`rounded-xl border p-3 shadow-xs ${soMocConLai <= 0.01 ? "border-emerald-300 bg-emerald-50" : "border-orange-300 bg-orange-50"}`}>
              <div className={`text-[11px] font-bold ${soMocConLai <= 0.01 ? "text-emerald-700" : "text-orange-700"}`}>
                Số mộc còn lại
              </div>
              <div className={`mt-1 text-xl font-black tabular-nums ${soMocConLai <= 0.01 ? "text-emerald-800" : "text-orange-800"}`}>
                {soMocConLai.toLocaleString("vi-VN")} kg
              </div>
              <div className="text-[10px] text-slate-500">Xuất sợi − Đã ra mộc</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-white p-3 shadow-xs">
              <div className="text-[11px] text-amber-700 font-semibold">Sợi còn lại kho</div>
              <div className="mt-1 text-xl font-black tabular-nums text-amber-900">
                {tonKhoSoi.toLocaleString("vi-VN")} kg
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="text-[11px] text-slate-600 font-semibold">Số màu / lần xuất</div>
              <div className="mt-1 text-xl font-black tabular-nums text-slate-900">
                {byColor.length} màu
              </div>
              <div className="text-[11px] text-slate-500">
                {matched.length} lần xuất · {byColor.reduce((s, c) => s + c.soCay, 0)} cây
              </div>
            </div>
            <div className={`rounded-xl border p-3 shadow-xs ${readOnlyCompleted || daXuatHet ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}>
              <div className="text-[11px] text-slate-600 font-semibold">Trạng thái mã sợi</div>
              <div className={`mt-1.5 text-sm font-black ${readOnlyCompleted || daXuatHet ? "text-emerald-700" : "text-rose-700"}`}>
                {readOnlyCompleted ? "✅ Đã xuất mộc" : daXuatHet ? "✅ Hoàn thành" : mode === "det" ? "⏳ Đang dệt / còn tồn" : "🎨 Đang nhuộm / còn kg"}
              </div>
            </div>
          </div>

          {/* 2-column full-screen workspace: Tạo lệnh xuất tiếp (trái, to) | Bảng màu & lệnh đã xuất mộc (phải) */}
          <div className={`grid grid-cols-1 gap-4 ${canCreate && showCreate ? "xl:grid-cols-12" : ""}`}>
            {/* Left: Bảng màu & danh sách lệnh (đẩy sang phải khi mở form tạo lệnh) */}
            <div className={`space-y-4 ${canCreate && showCreate ? "order-2 xl:col-span-5" : ""}`}>
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
                <div className={`bg-slate-50 px-4 py-2.5 text-xs font-bold border-b border-slate-200 ${accentText}`}>
                  Tổng hợp theo từng màu đã xuất mộc ({byColor.length} màu)
                </div>
                {byColor.length === 0 ? (
                  <p className="p-5 text-center text-xs text-slate-400">Mã sợi này chưa xuất mộc cho màu nào.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 bg-white text-left font-bold text-slate-500">
                          <th className="px-3 py-2.5">Màu sắc</th>
                          <th className="px-3 py-2.5 text-right">Số cây</th>
                          <th className="px-3 py-2.5 text-right">Kg mộc</th>
                          <th className="px-3 py-2.5 text-right">Kg thành phẩm</th>
                          <th className="px-3 py-2.5 text-center">Số lệnh</th>
                          <th className="px-3 py-2.5 text-center">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {byColor.map((c) => (
                          <tr key={c.tenMau} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70">
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2 font-semibold text-slate-800">
                                <span
                                  className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300 shrink-0"
                                  style={{ backgroundColor: c.hex }}
                                />
                                <span>{c.tenMau}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-700">
                              {Math.round(c.soCay)} cây
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-700">
                              {(Math.round(c.kgMoc * 10) / 10).toLocaleString("vi-VN")} kg
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700">
                              {c.kgTP > 0 ? `${(Math.round(c.kgTP * 10) / 10).toLocaleString("vi-VN")} kg` : "—"}
                            </td>
                            <td className="px-3 py-2.5 text-center font-semibold text-slate-600">{c.soLenh}</td>
                            <td className="px-3 py-2.5 text-center">
                              {Array.from(c.trangThais).map((st) => (
                                <Badge key={st} status={st} />
                              ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Danh sách lệnh đã xuất mộc */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-slate-700">Danh sách lệnh đã xuất mộc ({matched.length} lệnh)</div>
                {matched.length === 0 ? (
                  <p className="rounded-2xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-400">
                    Chưa có lệnh dệt/nhuộm nào dùng mã sợi này.
                  </p>
                ) : (
                  matched.map((l) => {
                    const meta = parseCayMocMeta(l.ghi_chu);
                    const isChuaKyNhanMoc =
                      mode === "nhuom" &&
                      (l.trang_thai === "Da_det" || l.trang_thai === "Dang_det") &&
                      !l.ngay_xuat_moc &&
                      !meta.kyXuat;
                    return (
                      <div key={l.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-800">{l.id}</span>
                            <Badge status={l.trang_thai} />
                            <span className="font-semibold text-slate-700">{l.mau_nhuom || "—"}</span>
                            {!isChuaKyNhanMoc && rollColorMap[l.id] && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                                🎨 Đã gắn màu ({rollColorMap[l.id].appliedRolls.length} cây)
                                {rollColorMap[l.id].maMauPTN ? (
                                  <span className="font-mono text-violet-700">· {rollColorMap[l.id].maMauPTN}</span>
                                ) : null}
                              </span>
                            )}
                          </div>
                          {isChuaKyNhanMoc ? (
                            <div className="text-[11px] font-bold text-amber-700">
                              Chưa ký nhận mộc
                            </div>
                          ) : (
                            <div className="font-mono font-bold text-blue-700">
                              {(Number(l.so_kg_det_thuc_te) || 0).toLocaleString("vi-VN")} kg ·{" "}
                              {meta.cay.length || l.so_cay_moc || 0} cây
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                          <span>Dệt: <b className="text-slate-700">{l.ten_ncc_det || l.xuong_det || "—"}</b></span>
                          <span>Nhuộm: <b className="text-slate-700">{l.ten_ncc_nhuom || l.xuong_nhuom || "—"}</b></span>
                          {l.ngay_xuat_moc && (
                            <span>Ngày xuất mộc: <b className="text-slate-700">{new Date(l.ngay_xuat_moc).toLocaleDateString("vi-VN")}</b></span>
                          )}
                          {meta.kyXuat?.nguoiGiao && (
                            <span>Người ký giao: <b className="text-slate-700">{meta.kyXuat.nguoiGiao}</b></span>
                          )}
                        </div>
                        {isChuaKyNhanMoc ? (
                          <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-[11px] text-amber-800">
                            ⏳ Chưa ký nhận mộc — danh sách số cây &amp; số kg sẽ hiển thị sau khi ký xác nhận xuất mộc.
                          </div>
                        ) : (
                          meta.cay.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 max-h-48 overflow-y-auto">
                              {meta.cay.map((c, idx) => (
                                <span
                                  key={`${l.id}-${c.maCay}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50/70 px-2 py-0.5 text-[11px] font-mono"
                                >
                                  <b className="text-violet-700">{c.maCay}</b>
                                  <span className="text-slate-700">{c.kg}kg</span>
                                </span>
                              ))}
                            </div>
                          )
                        )}
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                          {l.trang_thai !== "Hoan_thanh" && !nhuomDoneIds[l.id] && (
                            <>
                              {canUserDeleteLenhAtStage(user, l, mode) && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await deleteLenhDetNhuomClean(l.id);
                                    if (ok) {
                                      toast.success(`Đã xoá lệnh ${l.id}`);
                                      if (onRefresh) await onRefresh();
                                    }
                                  }}
                                  className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                                >
                                  🗑️ Xoá lệnh
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditColor(l)}
                                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
                              >
                                ✏️ Chỉnh sửa
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingPhieuMoc(l)}
                            className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100 transition"
                          >
                            Xem chi tiết phiếu xuất mộc
                          </button>
                          {mode === "nhuom" ? (
                            l.trang_thai === "Hoan_thanh" ? (
                              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700">
                                ✅ Đã hoàn thành
                              </span>
                            ) : (() => {
                              const kt = kiemTraMocMap[l.id];
                              const isReturned = kt?.status === "returned";
                              const isConfirmed = Boolean(confirmedNhuomMap[l.id]);
                              return (
                                <button
                                  type="button"
                                  disabled={confirmingNhuomId === l.id}
                                  onClick={() => openKiemTraMoc(l)}
                                  className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${isReturned
                                    ? "border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    : isConfirmed
                                      ? "border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      : "bg-indigo-600 text-white shadow-sm hover:bg-indigo-700"
                                    }`}
                                >
                                  {confirmingNhuomId === l.id
                                    ? "Đang xác nhận..."
                                    : isReturned
                                      ? `↩️ Trả lỗi (${kt.errorRolls.length} cây) — Kiểm tra / Bù mộc`
                                      : isConfirmed
                                        ? "✅ Đã bắt đầu nhuộm"
                                        : "🔍 Kiểm tra mộc"}
                                </button>
                              );
                            })()
                          ) : (
                            <button
                              type="button"
                              onClick={() => inPhieuXuatMoc(l, nccList || [], khoVai)}
                              className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-[11px] font-bold text-violet-700 hover:bg-violet-50 transition"
                            >
                              🖨 In phiếu xuất mộc
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Left (lớn): Panel tạo lệnh xuất tiếp & úp ảnh AI ngay trên màn hình này (chỉ dùng ở khâu Dệt đang mở) */}
            {canCreate && showCreate && (
              <div className="order-1 xl:col-span-7">
                <div className="sticky top-0 rounded-2xl border-2 border-violet-300 bg-white p-5 sm:p-6 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-base sm:text-lg font-black text-violet-800">➕ Tạo lệnh xuất tiếp (Úp ảnh AI)</h3>
                      <p className="text-xs text-slate-500">
                        Mộc còn lại hiện tại: <b className="text-orange-700 text-sm">{soMocConLai.toLocaleString("vi-VN")} kg</b>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={aiLoading || anhPhieu.length === 0}
                      onClick={() => void docPhieuAI()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50"
                    >
                      {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      <span>{aiLoading ? "AI đang đọc..." : "AI đọc phiếu cân"}</span>
                    </button>
                  </div>

                  {/* 1. Thông tin sợi & % sợi */}
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-emerald-900">🧵 Thông tin sợi:</span>
                      <span className="font-mono font-extrabold text-teal-800">{sku} · {tenSoi}</span>
                    </div>
                    <label className="flex items-center gap-2">
                      <span className="shrink-0 text-[11px] font-bold text-emerald-800">% Thành phần sợi:</span>
                      <input
                        type="text"
                        value={thanhPhanSoiNext}
                        onChange={(e) => setThanhPhanSoiNext(e.target.value)}
                        placeholder="VD: 96% Polyester · 4% Spandex"
                        className="flex-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-900 focus:border-emerald-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  {/* 2. Chọn màu sắc cho phiếu này (đưa lên trên trước khi úp phiếu & nhập cây) */}
                  <div className="space-y-2 text-xs">
                    <div className="font-bold text-slate-700">Màu sắc của phiếu này *</div>
                    {(() => {
                      const matchedSkuForImg =
                        vaiSku ||
                        khoVai.find(
                          (k) =>
                            tenMau.trim() &&
                            (String(k.ten_vt || "").trim().toUpperCase() === tenMau.trim().toUpperCase() ||
                              String(k.mau_sac || "").trim().toUpperCase() === tenMau.trim().toUpperCase())
                        )?.sku ||
                        "";
                      const swatchImg = matchedSkuForImg ? vaiImagesMap[matchedSkuForImg] : "";
                      const cc = matchedSkuForImg ? colorCodesMap[matchedSkuForImg] : undefined;
                      return (
                        <>
                          <div className="flex items-start gap-3">
                            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 border-slate-200 bg-slate-100 shadow-sm">
                              {swatchImg ? (
                                <img
                                  src={swatchImg}
                                  alt={tenMau || matchedSkuForImg}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="h-full w-full" style={{ backgroundColor: hexMau }} />
                              )}
                              <input
                                type="color"
                                value={hexMau}
                                onChange={(e) => setHexMau(e.target.value)}
                                title="Chọn mã màu"
                                className="absolute bottom-1 right-1 h-6 w-6 cursor-pointer rounded-md border border-white/80 bg-white/90 p-0.5 shadow"
                              />
                            </div>
                            <div className="flex-1 min-w-0 space-y-2">
                              <select
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white font-semibold"
                                value={vaiSku}
                                onChange={(e) => {
                                  const item = khoVai.find((k) => k.sku === e.target.value);
                                  setVaiSku(e.target.value);
                                  if (item) {
                                    setTenMau(item.ten_vt);
                                    setHexMau(item.mau_sac || item.hex_mau || guessHex(item.ten_vt));
                                    if (item.don_gia) setGiaNhuom(String(item.don_gia));
                                  }
                                }}
                              >
                                <option value="">— Chọn mã màu vải (kho) —</option>
                                {khoVai.map((k) => {
                                  const kcc = colorCodesMap[k.sku] || {};
                                  return (
                                    <option key={k.sku} value={k.sku}>
                                      {k.sku} · {k.ten_vt}{kcc.maMau ? ` (${kcc.maMau})` : ""}
                                    </option>
                                  );
                                })}
                              </select>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                                  placeholder="Hoặc nhập tên màu..."
                                  value={tenMau}
                                  onChange={(e) => {
                                    setTenMau(e.target.value);
                                    setHexMau(guessHex(e.target.value));
                                  }}
                                />
                                <input
                                  type="number"
                                  min={0}
                                  className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                                  placeholder="Giá nhuộm đ/kg"
                                  value={giaNhuom}
                                  onChange={(e) => setGiaNhuom(e.target.value)}
                                />
                              </div>
                            </div>
                          </div>
                          {matchedSkuForImg && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border border-violet-200 bg-violet-50/60 p-2.5 text-[11px]">
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-500">Mã vải</div>
                                <div className="font-mono font-extrabold text-teal-700">{matchedSkuForImg}</div>
                              </div>
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-500">Mã màu</div>
                                <div className="font-mono font-bold text-slate-800 break-all">
                                  {cc?.maMau || "Chưa có mã màu"}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-500">Mã màu (PTN)</div>
                                <div className="font-mono font-bold text-violet-700 break-all">
                                  {cc?.maMauPTN || "Chưa có mã PTN"}
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  {/* 3. Xuất thêm sợi từ kho (tùy chọn) + xưởng */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="text-slate-600 font-medium">
                      Xuất thêm sợi từ kho (kg)
                      <div className="mt-1 flex gap-1">
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                          value={soKgXuatThem}
                          onChange={(e) => setSoKgXuatThem(e.target.value)}
                        />
                        {tonKhoSoi > 0 && (
                          <button
                            type="button"
                            onClick={() => setSoKgXuatThem(String(tonKhoSoi))}
                            className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-[10px] font-bold text-emerald-700"
                            title="Xuất hết sợi tồn kho"
                          >
                            Hết
                          </button>
                        )}
                      </div>
                    </label>
                    <label className="text-slate-600 font-medium">
                      Xưởng dệt
                      <input
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        value={xuongDet}
                        onChange={(e) => setXuongDet(e.target.value)}
                        placeholder="Tên xưởng dệt..."
                      />
                    </label>
                  </div>
                  <label className="block text-xs text-slate-600 font-medium">
                    Xưởng / NCC nhuộm (tùy chọn)
                    <select
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                      value={xuongNhuom}
                      onChange={(e) => setXuongNhuom(e.target.value)}
                    >
                      <option value="">— Chọn xưởng nhuộm —</option>
                      {(nccList || []).map((n: any) => (
                        <option key={n.id} value={n.ten_ncc || n.ten}>{n.ten_ncc || n.ten}</option>
                      ))}
                    </select>
                  </label>

                  {/* 4. Úp ảnh phiếu cân từng cây mộc (AI tự nhập) */}
                  <ChungTuUploaderCompact
                    files={anhPhieu}
                    onChange={(nextFiles) => {
                      const prevLen = anhPhieu.length;
                      setAnhPhieu(nextFiles);
                      if (nextFiles.length > prevLen) {
                        const newest = nextFiles[nextFiles.length - 1];
                        if (newest && (newest.type.startsWith("image/") || newest.dataUrl.startsWith("data:image/"))) {
                          void docPhieuAI(newest);
                        }
                      }
                    }}
                    title="Úp ảnh phiếu cân từng cây mộc (AI tự nhập)"
                    subTitle="Kéo thả / chụp / dán (Ctrl+V) — AI tự đếm số cây & cộng kg (hỗ trợ phiếu Hải Dương 10 cột)"
                    themeColor="violet"
                  />

                  {/* 4b. Khung chat nhập văn bản (AI tự tách cây & cộng kg) */}
                  <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-teal-800">
                      <span>💬 Nhập bằng văn bản (AI tự tách cây &amp; cộng kg)</span>
                      <span className="text-[10px] font-normal text-slate-500">Enter để AI tự nhập</span>
                    </div>
                    <div className="flex items-end gap-2">
                      <textarea
                        rows={2}
                        value={textRollInput}
                        onChange={(e) => setTextRollInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void docPhieuTuVanBan();
                          }
                        }}
                        placeholder="VD: 21,4 21,5 21,6... hoặc '10 cây 21,5kg và 6 cây 21,6kg màu đỏ đô' (dán tin nhắn Zalo)"
                        className="flex-1 rounded-xl border border-teal-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none resize-none"
                      />
                      <button
                        type="button"
                        disabled={textAiLoading || !textRollInput.trim()}
                        onClick={() => void docPhieuTuVanBan()}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:from-teal-700 hover:to-emerald-700 disabled:opacity-50 transition cursor-pointer"
                      >
                        {textAiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                        <span>{textAiLoading ? "Đang nhập..." : "AI tự nhập"}</span>
                      </button>
                    </div>
                  </div>

                  {/* 5. Danh sách cây (gắn liền tên màu & Mã màu PTN trên từng cây vải) */}
                  {(() => {
                    const matchedSkuRoll =
                      vaiSku ||
                      khoVai.find(
                        (k) =>
                          tenMau.trim() &&
                          (String(k.ten_vt || "").trim().toUpperCase() === tenMau.trim().toUpperCase() ||
                            String(k.mau_sac || "").trim().toUpperCase() === tenMau.trim().toUpperCase())
                      )?.sku ||
                      "";
                    const rollPtnCode = matchedSkuRoll ? (colorCodesMap[matchedSkuRoll]?.maMauPTN || "") : "";
                    const rollColorName = tenMau.trim();
                    return (
                      <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-violet-800">
                            Số cây: <b>{rolls.length} cây</b> · Tổng:{" "}
                            <b className="text-violet-900">{tongKgPhieuMoi.toLocaleString("vi-VN")} kg</b>
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setRolls((p) => [...p, { maCay: formatMaCay(p.length), stt: p.length + 1, kg: 0 }])}
                              className="rounded border border-violet-200 bg-white px-2 py-0.5 text-[11px] font-bold text-violet-700 hover:bg-violet-100"
                            >
                              + Thêm cây
                            </button>
                            {rolls.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setRolls([])}
                                className="rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                              >
                                Xóa hết
                              </button>
                            )}
                          </div>
                        </div>
                        {aiNote && <div className="text-[11px] text-slate-600 italic">{aiNote}</div>}
                        {rolls.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-60 overflow-y-auto pr-1">
                            {rolls.map((c, idx) => (
                              <div key={`inline-roll-${idx}`} className="rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-xs shadow-xs min-w-0 space-y-1">
                                <div className="flex items-center gap-1 min-w-0">
                                  <input
                                    type="text"
                                    value={c.maCay}
                                    onChange={(e) => setRolls((p) => p.map((r, i) => (i === idx ? { ...r, maCay: e.target.value } : r)))}
                                    className="w-11 shrink-0 rounded bg-violet-50 border border-violet-200 px-1 py-0.5 font-mono text-[11px] font-bold text-violet-800"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.1}
                                    value={c.kg || ""}
                                    onChange={(e) => {
                                      const kg = Math.max(0, parseFloat(e.target.value) || 0);
                                      setRolls((p) => p.map((r, i) => (i === idx ? { ...r, kg } : r)));
                                    }}
                                    className="w-full min-w-0 rounded border border-slate-300 px-1.5 py-0.5 text-right font-mono text-xs font-bold text-slate-900 focus:border-violet-400 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                  <span className="text-[10px] font-semibold text-slate-500 shrink-0">kg</span>
                                  <button
                                    type="button"
                                    onClick={() => setRolls((p) => p.filter((_, i) => i !== idx).map((r, i) => ({ ...r, stt: i + 1 })))}
                                    className="text-slate-400 hover:text-rose-600 shrink-0"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                                {(rollColorName || rollPtnCode) && (
                                  <div
                                    className="rounded bg-violet-50/80 px-1.5 py-0.5 text-[9px] leading-tight text-violet-900 truncate"
                                    title={`${rollColorName}${rollPtnCode ? ` · ${rollPtnCode}` : ""}`}
                                  >
                                    {rollColorName && <span className="font-bold">{rollColorName}</span>}
                                    {rollPtnCode && (
                                      <span className="font-mono text-violet-700">
                                        {rollColorName ? " · " : ""}{rollPtnCode}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Live balance after this slip */}
                  <div className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between ${mocConLaiSauPhieu <= 0.01 ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-orange-200 bg-orange-50 text-orange-800"}`}>
                    <span>Mộc còn lại sau phiếu này:</span>
                    <b className="font-mono text-sm">
                      {mocConLaiSauPhieu <= 0.01 ? "0 kg (Hoàn thành ✅)" : `${mocConLaiSauPhieu.toLocaleString("vi-VN")} kg`}
                    </b>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void luuPhieuTiep()}
                      className="flex-1 rounded-xl bg-violet-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-violet-700 disabled:opacity-50"
                    >
                      {saving ? "Đang lưu..." : "✓ Xác nhận xuất & lưu Mộc đã dệt"}
                    </button>
                    {onCreateNextOrder && (
                      <button
                        type="button"
                        onClick={() => { onClose(); onCreateNextOrder(); }}
                        className="rounded-xl border border-slate-300 px-3 py-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        title="Mở form đầy đủ ở Kế hoạch dệt"
                      >
                        Form đầy đủ
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {viewingPhieuMoc && (
        <PhieuXuatMocViewModal
          lenh={viewingPhieuMoc}
          nccList={nccList || []}
          khoVai={khoVai}
          onClose={() => setViewingPhieuMoc(null)}
        />
      )}
      {editingColorLenh && (
        <div className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-amber-900">✏️ Chỉnh sửa màu sắc & số cây lệnh</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Lệnh <b>{editingColorLenh.id}</b> · Lot <b className="text-violet-700">{editingColorLenh.ma_lo_soi || "—"}</b> · Màu cũ: <b>{editingColorLenh.mau_nhuom || "—"}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingColorLenh(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-50"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="font-bold text-slate-700">Chọn mã màu vải từ danh mục</span>
                <select
                  value={editVaiSku}
                  onChange={(e) => {
                    const nextSku = e.target.value;
                    setEditVaiSku(nextSku);
                    const picked = khoVai.find((v) => v.sku === nextSku);
                    if (picked) setEditTenMau(picked.mau_sac || picked.ten_vt || "");
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold focus:border-amber-500 focus:outline-none"
                >
                  <option value="">— Chọn mã màu vải (kho) —</option>
                  {khoVai.map((v) => {
                    const cc = colorCodesMap[v.sku] || {};
                    return (
                      <option key={v.sku} value={v.sku}>
                        {v.sku} — {v.mau_sac || v.ten_vt}
                        {cc.maMau ? ` (${cc.maMau})` : ""}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block">
                <span className="font-bold text-slate-700">Tên màu vải nhuộm *</span>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className="h-6 w-6 rounded-full border border-slate-300 shrink-0"
                    style={{ backgroundColor: guessHex(editTenMau) }}
                  />
                  <input
                    type="text"
                    value={editTenMau}
                    onChange={(e) => setEditTenMau(e.target.value)}
                    placeholder="Nhập tên màu vải nhuộm..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </label>

              {editVaiSku && (colorCodesMap[editVaiSku]?.maMau || colorCodesMap[editVaiSku]?.maMauPTN) && (
                <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 space-y-1 text-[11px]">
                  <div>Mã vải: <b className="font-mono text-teal-700">{editVaiSku}</b></div>
                  {colorCodesMap[editVaiSku]?.maMau && (
                    <div>Mã màu: <b className="font-mono text-slate-800">{colorCodesMap[editVaiSku]?.maMau}</b></div>
                  )}
                  {colorCodesMap[editVaiSku]?.maMauPTN && (
                    <div>Mã màu (PTN): <b className="font-mono text-violet-700">{colorCodesMap[editVaiSku]?.maMauPTN}</b></div>
                  )}
                </div>
              )}

              {/* Ảnh phiếu cân từng cây mộc (AI tự nhập) */}
              <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-violet-900">
                    Ảnh phiếu cân từng cây mộc (AI tự nhập)
                  </div>
                  <button
                    type="button"
                    disabled={editAiLoading}
                    onClick={() => void docEditPhieuAI()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  >
                    {editAiLoading ? "⏳ Đang đọc phiếu..." : "✨ AI đọc phiếu cân / số cây"}
                  </button>
                </div>
                <ChungTuUploaderCompact
                  files={editAnhPhieu}
                  onChange={(nextFiles) => {
                    const added = nextFiles.filter((f) => !editAnhPhieu.some((prev) => prev.id === f.id));
                    setEditAnhPhieu(nextFiles);
                    const firstImg = added.find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
                    if (firstImg) void docEditPhieuAI(firstImg);
                  }}
                  title="Ảnh phiếu cân từng cây mộc (AI tự nhập)"
                  subTitle="Kéo thả / chụp / dán ảnh (Ctrl+V) bảng kê số kg từng cây — AI tự đếm số cây & cộng tổng kg"
                  themeColor="violet"
                  compact
                />
                {editAiNote && <div className="text-xs font-bold text-violet-700">{editAiNote}</div>}
              </div>

              {/* Úp phiếu chứng từ đính kèm (hiển thị khi xem & in phiếu) */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                <div className="font-bold text-emerald-900">
                  📎 Phiếu chứng từ đính kèm (hiển thị khi xem &amp; in phiếu xuất mộc)
                </div>
                <ChungTuUploaderCompact
                  files={editChungTuFiles}
                  onChange={setEditChungTuFiles}
                  title="Úp ảnh phiếu chứng từ / phiếu giao hàng"
                  subTitle="Kéo thả / chụp / dán ảnh — ảnh sẽ hiển thị kèm khi xem & in phiếu"
                  themeColor="emerald"
                  compact
                />
              </div>

              {/* Nhập lại số cây & số kg từng cây */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-800">
                    Số cây & cân nặng từng cây ({editRolls.length} cây ·{" "}
                    <span className="text-teal-700 font-mono">
                      {(Math.round(editRolls.reduce((s, r) => s + (Number(r.kg) || 0), 0) * 100) / 100).toLocaleString("vi-VN")} kg
                    </span>)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const shortId = editingColorLenh.id.split("-").pop() || "001";
                      setEditRolls((p) => [
                        ...p,
                        { maCay: `${shortId}-C${String(p.length + 1).padStart(2, "0")}`, stt: p.length + 1, kg: 0 },
                      ]);
                    }}
                    className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50 cursor-pointer"
                  >
                    + Thêm cây
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-64 overflow-y-auto pr-1">
                  {editRolls.map((r, idx) => (
                    <div
                      key={`edit-roll-${idx}`}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5"
                    >
                      <input
                        type="text"
                        value={r.maCay}
                        onChange={(e) =>
                          setEditRolls((p) => p.map((item, i) => (i === idx ? { ...item, maCay: e.target.value } : item)))
                        }
                        className="w-16 shrink-0 rounded bg-violet-50 border border-violet-200 px-1 py-0.5 text-center font-mono text-[11px] font-bold text-violet-800"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={r.kg || ""}
                        onChange={(e) => {
                          const kg = Math.max(0, parseFloat(e.target.value) || 0);
                          setEditRolls((p) => p.map((item, i) => (i === idx ? { ...item, kg } : item)));
                        }}
                        placeholder="kg"
                        className="w-full min-w-0 rounded border border-slate-200 px-1.5 py-0.5 text-right font-mono text-xs font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                      />
                      {editRolls.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setEditRolls((p) => p.filter((_, i) => i !== idx))}
                          className="text-rose-500 hover:text-rose-700 font-bold px-1 cursor-pointer"
                          title="Xoá cây này"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {canUserDeleteLenhAtStage(user, editingColorLenh, mode) ? (
                <button
                  type="button"
                  disabled={savingColor}
                  onClick={async () => {
                    const targetId = editingColorLenh.id;
                    const ok = await deleteLenhDetNhuomClean(targetId);
                    if (ok) {
                      toast.success(`Đã xoá lệnh ${targetId}`);
                      setEditingColorLenh(null);
                      if (onRefresh) await onRefresh();
                    }
                  }}
                  className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                >
                  🗑️ Xoá lệnh này
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 italic">
                  Chỉ nhà cung cấp đúng khâu hiện tại mới có quyền xoá
                </span>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingColorLenh(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={savingColor}
                  onClick={() => void handleSaveEditColor()}
                  className="rounded-xl bg-amber-500 px-5 py-2 font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                >
                  {savingColor ? "Đang lưu..." : "✓ Lưu chỉnh sửa"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {kiemTraMocLenh && (() => {
        const ktMeta = parseCayMocMeta(kiemTraMocLenh.ghi_chu);
        const ktRolls = ktMeta.cay || [];
        const ktTotalCay = ktRolls.length || kiemTraMocLenh.so_cay_moc || 0;
        const ktTotalKg = Number(kiemTraMocLenh.so_kg_det_thuc_te) || ktRolls.reduce((s, r) => s + (Number(r.kg) || 0), 0);
        const ktEntry = kiemTraMocMap[kiemTraMocLenh.id];
        const isReturned = ktEntry?.status === "returned";
        const isReplaced = ktEntry?.status === "replaced";
        const isStarted = Boolean(confirmedNhuomMap[kiemTraMocLenh.id]);
        return (
          <div className="fixed inset-0 z-[10065] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
                <div>
                  <h3 className="text-base font-black text-slate-900">🔍 Kiểm tra mộc trước khi nhuộm</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Lệnh <b className="font-mono text-slate-800">{kiemTraMocLenh.id}</b> · Lot <b className="text-violet-700">{kiemTraMocLenh.ma_lo_soi || "—"}</b> · Màu: <b className="text-slate-800">{kiemTraMocLenh.mau_nhuom || "—"}</b>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Dệt: <b>{kiemTraMocLenh.ten_ncc_det || kiemTraMocLenh.xuong_det || "—"}</b> · Nhuộm: <b>{kiemTraMocLenh.ten_ncc_nhuom || kiemTraMocLenh.xuong_nhuom || "—"}</b>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKiemTraMocLenh(null)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-100"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Tổng số cây mộc</div>
                    <div className="text-base font-black text-slate-900 mt-0.5">{ktTotalCay} cây</div>
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-blue-600">Tổng kg mộc</div>
                    <div className="text-base font-black text-blue-800 mt-0.5">{ktTotalKg.toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div className={`rounded-xl border px-3 py-2 ${selectedErrorRolls.length > 0 ? "border-rose-300 bg-rose-50" : "border-emerald-200 bg-emerald-50"}`}>
                    <div className={`text-[10px] font-bold uppercase ${selectedErrorRolls.length > 0 ? "text-rose-600" : "text-emerald-600"}`}>Cây lỗi đang chọn</div>
                    <div className={`text-base font-black mt-0.5 ${selectedErrorRolls.length > 0 ? "text-rose-700" : "text-emerald-700"}`}>{selectedErrorRolls.length} cây</div>
                  </div>
                  <div className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-violet-600">Trạng thái</div>
                    <div className="text-xs font-black text-violet-900 mt-1">
                      {isReturned
                        ? `↩️ Đang trả lại (${ktEntry.errorRolls.length} cây)`
                        : isReplaced
                          ? "🔄 Đã bù mộc"
                          : isStarted
                            ? "✅ Đã bắt đầu nhuộm"
                            : "Chờ kiểm tra"}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-bold text-slate-700">
                      Danh sách cây mộc ({ktRolls.length} cây) — <span className="font-normal text-slate-500">bấm vào từng cây nếu phát hiện mộc lỗi</span>
                    </span>
                    {selectedErrorRolls.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedErrorRolls([])}
                        className="text-[11px] font-bold text-rose-600 hover:underline"
                      >
                        Bỏ chọn ({selectedErrorRolls.length})
                      </button>
                    )}
                  </div>
                  {ktRolls.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-slate-400">
                      Chưa có danh sách chi tiết từng cây mộc.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-[48vh] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                      {ktRolls.map((c, idx) => {
                        const isSelected = selectedErrorRolls.includes(c.maCay);
                        const wasReturned = isReturned && ktEntry.errorRolls.includes(c.maCay);
                        const wasReplaced = isReplaced && ktEntry.errorRolls.includes(c.maCay);
                        return (
                          <button
                            key={`kt-${kiemTraMocLenh.id}-${c.maCay}-${idx}`}
                            type="button"
                            onClick={() => toggleErrorRoll(c.maCay)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-mono transition ${isSelected
                              ? "border-rose-500 bg-rose-600 text-white shadow-sm"
                              : wasReturned
                                ? "border-rose-300 bg-rose-100 text-rose-800"
                                : wasReplaced
                                  ? "border-amber-300 bg-amber-50 text-amber-800"
                                  : "border-violet-200 bg-white text-slate-800 hover:border-rose-300 hover:bg-rose-50"
                              }`}
                          >
                            <b className={isSelected ? "text-white" : "text-violet-700"}>{c.maCay}</b>
                            <span>{c.kg}kg</span>
                            {!isSelected && !wasReturned && rollColorMap[kiemTraMocLenh.id]?.appliedRolls.includes(c.maCay) && (
                              <span className="rounded bg-teal-100 px-1 py-0.2 text-[9px] font-bold text-teal-800">
                                🎨 {rollColorMap[kiemTraMocLenh.id].maMauPTN || rollColorMap[kiemTraMocLenh.id].mauNhuom}
                              </span>
                            )}
                            {(isSelected || wasReturned) && <span>⚠️</span>}
                            {wasReplaced && !isSelected && <span>🔄</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <label className="block">
                  <span className="font-bold text-slate-700">Ghi chú kiểm tra / lý do lỗi / thông tin bù mộc</span>
                  <input
                    type="text"
                    value={kiemTraNote}
                    onChange={(e) => setKiemTraNote(e.target.value)}
                    placeholder="Ví dụ: rách biên, loang sợi, đã đổi bù đủ số cây..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setKiemTraMocLenh(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Đóng
                </button>
                {selectedErrorRolls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleTraLaiMoc(kiemTraMocLenh)}
                    className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white shadow-sm hover:bg-rose-700"
                  >
                    ↩️ Trả lại mộc ({selectedErrorRolls.length} cây)
                  </button>
                )}
                {isReturned && (
                  <button
                    type="button"
                    onClick={() => handleDaBuMoc(kiemTraMocLenh)}
                    className="rounded-xl bg-amber-500 px-4 py-2 font-bold text-white shadow-sm hover:bg-amber-600"
                  >
                    🔄 Đã bù mộc
                  </button>
                )}
                {selectedErrorRolls.length === 0 && !isReturned && (
                  <button
                    type="button"
                    disabled={confirmingNhuomId === kiemTraMocLenh.id}
                    onClick={() => void handleBatDauNhanVaNhuom(kiemTraMocLenh)}
                    className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {confirmingNhuomId === kiemTraMocLenh.id
                      ? "Đang xác nhận..."
                      : isReplaced || isStarted
                        ? "🎨 Đã bắt đầu nhuộm"
                        : "✓ Không có lỗi — Bắt đầu nhận & nhuộm"}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
      {qrModalTarget && (() => {
        const metaQr = parseCayMocMeta(qrModalTarget.lenh.ghi_chu);
        const swQr = resolveFabricSwatchInfo(qrModalTarget.lenh, khoVai);
        const appliedQr = rollColorMap[qrModalTarget.lenh.id];
        return (
          <RollQrLabelModal
            lenhId={qrModalTarget.lenh.id}
            maLoSoi={qrModalTarget.lenh.ma_lo_soi || ""}
            loaiSoi={qrModalTarget.lenh.ten_soi || ""}
            mauNhuom={appliedQr?.mauNhuom || qrModalTarget.lenh.mau_nhuom || ""}
            maMauPTN={appliedQr?.maMauPTN || swQr.cc?.maMauPTN || ""}
            maVai={appliedQr?.maVai || swQr.matchedSku || ""}
            nhaDet={qrModalTarget.lenh.ten_ncc_det || qrModalTarget.lenh.xuong_det || ""}
            nhaNhuom={qrModalTarget.lenh.ten_ncc_nhuom || qrModalTarget.lenh.xuong_nhuom || ""}
            rolls={metaQr.cay.map((c) => ({ maCay: c.maCay, kg: Number(c.kg) || 0 }))}
            excludedRollCodes={qrModalTarget.excluded || []}
            onClose={() => setQrModalTarget(null)}
          />
        );
      })()}
    </div>
  );
}

function MaSoiDangDetTab({
  mode = "active",
  onJumpCompleted,
  onCreateNextOrder,
}: {
  mode?: "active" | "completed";
  onJumpCompleted?: () => void;
  onCreateNextOrder?: (sku: string, tonKho: number) => void;
}) {
  const { user } = useSession();
  const [khoSoi, setKhoSoi] = useState<KhoItem[]>([]);
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [gds, setGds] = useState<Array<{ ma_vt: string; loai: string; so_luong: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [viewingSku, setViewingSku] = useState<{ sku: string; tenSoi: string; tonKho: number; tongXuat: number } | null>(null);
  const [editingSku, setEditingSku] = useState<{
    sku: string;
    tenSoi: string;
    tonKho: number;
    hasKhoRow: boolean;
  } | null>(null);
  const [editTenSoi, setEditTenSoi] = useState("");
  const [editTonKho, setEditTonKho] = useState("");
  const [savingSku, setSavingSku] = useState(false);

  const getMatchedLenhsForSku = useCallback(
    (skuUpper: string) =>
      lenhs.filter((l) =>
        String(l.ma_lo_soi || "")
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .includes(skuUpper)
      ),
    [lenhs]
  );

  const openEditSkuModal = (r: { sku: string; tenSoi: string; tonKhoSoi: number }) => {
    const skuUpper = r.sku.trim().toUpperCase();
    const hasKhoRow = khoSoi.some((k) => String(k.sku || "").trim().toUpperCase() === skuUpper);
    setEditingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKhoSoi, hasKhoRow });
    setEditTenSoi(r.tenSoi);
    setEditTonKho(String(r.tonKhoSoi));
  };

  const handleSaveEditSku = async () => {
    if (!sb || !editingSku) return;
    const tenMoi = editTenSoi.trim();
    if (!tenMoi) {
      toast.error("Vui lòng nhập tên sợi / loại vải mộc");
      return;
    }
    setSavingSku(true);
    try {
      const skuUpper = editingSku.sku.trim().toUpperCase();
      if (editingSku.hasKhoRow) {
        const tonNum = Math.max(0, Number(editTonKho.replace(",", ".")) || 0);
        const { error: khoErr } = await sb
          .from("kho")
          .update({ ten_vt: tenMoi, ton_kho: tonNum })
          .eq("sku", editingSku.sku);
        if (khoErr) {
          toast.error(`Lỗi cập nhật kho: ${khoErr.message}`);
          return;
        }
      }
      const matched = getMatchedLenhsForSku(skuUpper);
      for (const l of matched) {
        await sb.from("lenh_det_nhuom").update({ ten_soi: tenMoi }).eq("id", l.id);
      }
      toast.success(`Đã cập nhật thông tin mã ${editingSku.sku}`);
      setEditingSku(null);
      await load();
    } finally {
      setSavingSku(false);
    }
  };

  const handleDeleteSku = async (r: { sku: string; tenSoi: string }) => {
    if (!sb) return;
    const skuUpper = r.sku.trim().toUpperCase();
    const matched = getMatchedLenhsForSku(skuUpper);
    if (!canUserDeleteSkuAtStage(user, matched, "nhuom")) {
      toast.error("Chỉ nhà cung cấp Nhuộm phụ trách khi lệnh đang ở khâu Nhuộm mới có quyền xoá.");
      return;
    }
    const hasKhoRow = khoSoi.some((k) => String(k.sku || "").trim().toUpperCase() === skuUpper);
    const msg = `Xoá mã "${r.sku}" (${r.tenSoi})?\n\nThao tác này sẽ xoá ${matched.length} lệnh sản xuất liên quan (công nợ & màu nhuộm)${hasKhoRow ? " và bản ghi tồn kho sợi" : ""}. Không thể hoàn tác.`;
    if (!window.confirm(msg)) return;

    for (const l of matched) {
      await sb.from("cong_no_gia_cong_vai").delete().eq("lenh_id", l.id);
      await sb.from("lenh_nhuom_mau").delete().eq("lenh_id", l.id);
      await sb.from("lenh_det_nhuom").delete().eq("id", l.id);
    }
    if (hasKhoRow) {
      await sb.from("kho").delete().eq("sku", r.sku);
    }
    toast.success(`Đã xoá mã ${r.sku}`);
    await load();
  };

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    try {
      const [kRes, lRes, gRes] = await Promise.all([
        sb.from("kho").select("*").ilike("loai", "%soi%").order("ten_vt"),
        sb.from("lenh_det_nhuom").select("*").order("ngay_tao", { ascending: false }).limit(200),
        sb.from("giao_dich_kho").select("ma_vt,loai,so_luong").eq("loai_kho", "Soi").limit(500),
      ]);
      setKhoSoi(kRes.data || []);
      setLenhs(lRes.data || []);
      setGds((gRes.data as Array<{ ma_vt: string; loai: string; so_luong: number }>) || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const getDetMatchedLenhs = useCallback(
    (skuRaw: string) => {
      const skuUpper = skuRaw.trim().toUpperCase();
      return lenhs.filter((l) =>
        String(l.ma_lo_soi || "")
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .includes(skuUpper)
      );
    },
    [lenhs]
  );

  const handleDeleteDetSku = async (r: { sku: string; tenSoi: string }) => {
    if (!sb) return;
    const matched = getDetMatchedLenhs(r.sku);
    if (!canUserDeleteSkuAtStage(user, matched, "det")) {
      toast.error("Chỉ nhà cung cấp Dệt phụ trách khi lệnh còn ở khâu Dệt mới có quyền xoá.");
      return;
    }
    const msg = `Xoá mã sợi "${r.sku}" (${r.tenSoi})?\n\nThao tác này sẽ xoá mã sợi khỏi kho, ${matched.length} lệnh sản xuất liên quan và lịch sử giao dịch của mã sợi này. Không thể hoàn tác.`;
    if (!window.confirm(msg)) return;

    for (const l of matched) {
      await sb.from("cong_no_gia_cong_vai").delete().eq("lenh_id", l.id);
      await sb.from("lenh_nhuom_mau").delete().eq("lenh_id", l.id);
      await sb.from("lenh_det_nhuom").delete().eq("id", l.id);
    }
    await sb.from("giao_dich_kho").delete().ilike("ma_vt", r.sku);
    await sb.from("kho").delete().ilike("sku", r.sku);
    toast.success(`Đã xoá mã sợi ${r.sku}`);
    await load();
  };

  const rows = useMemo(() => {
    const map = new Map<string, {
      sku: string;
      tenSoi: string;
      tonKho: number;
      tongNhap: number;
      tongXuat: number;
      daDetMoc: number;
      soCay: number;
      soLenh: number;
      soLenhDangDet: number;
      maus: Set<string>;
      colorStats: Map<string, { mau: string; soCay: number; kgMoc: number; soLan: number }>;
    }>();

    const ensure = (skuRaw: string, tenRaw?: string, ton = 0) => {
      const sku = skuRaw.trim().toUpperCase();
      if (!sku) return null;
      const cur = map.get(sku) || {
        sku,
        tenSoi: String(tenRaw || sku).replace(/^Sợi\s+Sợi\s+/i, "Sợi "),
        tonKho: ton,
        tongNhap: 0,
        tongXuat: 0,
        daDetMoc: 0,
        soCay: 0,
        soLenh: 0,
        soLenhDangDet: 0,
        maus: new Set<string>(),
        colorStats: new Map<string, { mau: string; soCay: number; kgMoc: number; soLan: number }>(),
      };
      if (tenRaw && cur.tenSoi === cur.sku) {
        cur.tenSoi = String(tenRaw).replace(/^Sợi\s+Sợi\s+/i, "Sợi ");
      }
      map.set(sku, cur);
      return cur;
    };

    for (const k of khoSoi) {
      const row = ensure(k.sku, k.ten_vt, Number(k.ton_kho) || 0);
      if (row) row.tonKho = Number(k.ton_kho) || 0;
    }

    for (const g of gds) {
      const row = ensure(g.ma_vt || "");
      if (!row) continue;
      const sl = Number(g.so_luong) || 0;
      if (String(g.loai).toUpperCase() === "NHAP") row.tongNhap += sl;
      else row.tongXuat += sl;
    }

    for (const l of lenhs) {
      const skus = String(l.ma_lo_soi || "").split(",").map((s) => s.trim()).filter(Boolean);
      const count = skus.length || 1;
      const meta = parseCayMocMeta(l.ghi_chu);
      const cayFromOrder = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
      const kgFromOrder = (Number(l.so_kg_det_thuc_te) || 0) / count;
      const cayPerSku = Math.round(cayFromOrder / count);
      const mausList = l.mau_nhuom
        ? String(l.mau_nhuom).split(",").map((m) => m.trim()).filter(Boolean)
        : [];
      for (const s of skus) {
        const row = ensure(s, l.ten_soi);
        if (!row) continue;
        row.soLenh += 1;
        if (l.trang_thai === "Dang_det" || l.trang_thai === "Da_det") row.soLenhDangDet += 1;
        row.daDetMoc += kgFromOrder;
        row.soCay += cayPerSku;
        for (const m of mausList) {
          row.maus.add(m);
          const mKey = m.toUpperCase();
          const cs = row.colorStats.get(mKey) || { mau: m, soCay: 0, kgMoc: 0, soLan: 0 };
          cs.soCay += Math.round(cayPerSku / (mausList.length || 1));
          cs.kgMoc = Math.round((cs.kgMoc + kgFromOrder / (mausList.length || 1)) * 100) / 100;
          cs.soLan += 1;
          row.colorStats.set(mKey, cs);
        }
      }
    }

    return Array.from(map.values())
      .filter((r) => r.tonKho > 0.01 || r.tongNhap > 0.01 || r.tongXuat > 0.01 || r.soLenh > 0)
      .sort((a, b) => (b.tonKho > 0 ? 1 : 0) - (a.tonKho > 0 ? 1 : 0) || b.tongXuat - a.tongXuat);
  }, [khoSoi, lenhs, gds]);

  const getManuallyCompletedSet = () => {
    if (typeof window === "undefined") return new Set<string>();
    try {
      const raw = localStorage.getItem("mimin_completed_soi_skus");
      const arr: string[] = raw ? JSON.parse(raw) : [];
      return new Set(arr.map((s) => String(s).trim().toUpperCase()));
    } catch {
      return new Set<string>();
    }
  };
  const manuallyCompleted = getManuallyCompletedSet();
  const isCompletedRow = (r: (typeof rows)[number]) => {
    if (r.tonKho > 0.01 || r.soLenhDangDet > 0) return false;
    if (manuallyCompleted.has(r.sku.trim().toUpperCase())) return true;
    // Đã xuất hết 100% sợi (tồn kho = 0), không còn lệnh đang dệt/chờ ký xuất mộc và đã ra mộc đủ (tính cả hao hụt dệt thực tế)
    return r.soLenh > 0 && r.daDetMoc > 0 && (r.tongXuat <= 0 || r.daDetMoc >= r.tongXuat * 0.85);
  };
  const dangDetCount = rows.filter((r) => !isCompletedRow(r)).length;
  const hoanThanhCount = rows.filter((r) => isCompletedRow(r)).length;
  const visibleRows = useMemo(
    () => (mode === "completed" ? rows.filter((r) => isCompletedRow(r)) : rows.filter((r) => !isCompletedRow(r))),
    [rows, mode]
  );

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className={`font-bold ${mode === "completed" ? "text-emerald-800" : "text-violet-800"}`}>
            {mode === "completed"
              ? `✅ Mã sợi đã dệt xong hoàn thành (${visibleRows.length} mã)`
              : `🧵 Theo dõi mã sợi đang dệt (${visibleRows.length} mã)`}
          </h3>
          <p className="text-xs text-slate-400">
            {mode === "completed"
              ? "Các mã sợi đã xuất hết 100% (còn lại = 0 kg) và không còn lệnh đang dệt"
              : "Chỉ hiển thị mã sợi còn tồn kho hoặc đang dệt — mã sợi hoàn thành sẽ tự chuyển sang tab Mộc đã dệt"}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {mode === "active" && (
            <>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800">⏳ Đang dệt / còn tồn: {dangDetCount}</span>
              {onJumpCompleted ? (
                <button
                  type="button"
                  onClick={onJumpCompleted}
                  className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-700 hover:bg-emerald-200 transition"
                >
                  ✅ Đã hoàn thành: {hoanThanhCount} → Xem ở Danh sách hoàn thành
                </button>
              ) : (
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-700">✅ Hoàn thành: {hoanThanhCount}</span>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 font-bold text-violet-700 hover:bg-violet-50"
          >
            ↻ Tải lại
          </button>
          <DataViewToggle onChange={setViewMode} />
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-slate-400">Đang tải dữ liệu mã sợi...</p>
      ) : visibleRows.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          {mode === "completed"
            ? "Chưa có mã sợi nào dệt xong hoàn thành."
            : "Tất cả mã sợi đã hoàn thành và chuyển sang tab Danh sách hoàn thành."}
        </p>
      ) : viewMode === "card" ? (
        <EntityCardGrid cols={3}>
          {visibleRows.map((r) => {
            const totalBase = Math.max(r.tongNhap, r.tongXuat + r.tonKho);
            const pct = totalBase > 0 ? Math.min(100, Math.round(((totalBase - r.tonKho) / totalBase) * 100)) : 0;
            const hoanThanh = isCompletedRow(r);
            return (
              <div
                key={r.sku}
                onClick={() => setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKho, tongXuat: r.tongXuat })}
                className="cursor-pointer rounded-2xl border border-teal-700/70 bg-gradient-to-br from-teal-900 via-teal-800 to-cyan-900 p-4 text-white shadow-md hover:shadow-xl hover:border-cyan-400 transition-all space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono font-bold text-xs bg-white/15 px-2.5 py-0.5 rounded-md text-cyan-100 border border-white/20">
                    {r.sku}
                  </span>
                  {hoanThanh ? (
                    <span className="rounded-full bg-emerald-400/25 border border-emerald-300/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                      ✅ Hoàn thành
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-400/25 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                      ⏳ Đang dệt
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-sm font-bold text-white">{r.tenSoi}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-full bg-white/15 border border-white/20 px-2 py-0.5 font-bold text-cyan-100">
                      {r.soLenh} lần xuất
                    </span>
                    <span className="rounded-full bg-white/15 border border-white/20 px-2 py-0.5 font-bold text-white">
                      {r.soCay} cây
                    </span>
                    <span className="rounded-full bg-white/15 border border-white/20 px-2 py-0.5 font-bold text-amber-200">
                      {r.maus.size} màu
                    </span>
                  </div>
                  {r.colorStats.size > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {Array.from(r.colorStats.values()).map((c) => (
                        <span
                          key={c.mau}
                          className="rounded-md bg-black/20 border border-white/15 px-1.5 py-0.5 text-[10px] text-teal-100"
                        >
                          <b className="text-white">{c.mau}</b>: {c.soCay} cây · {(Math.round(c.kgMoc * 10) / 10).toLocaleString("vi-VN")} kg
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs border-t border-white/15 pt-2.5">
                  <div>
                    <div className="text-[10px] text-teal-200/80">Tổng nhập</div>
                    <div className="font-mono font-bold text-emerald-300">{r.tongNhap.toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-teal-200/80">Đã xuất dệt</div>
                    <div className="font-mono font-bold text-cyan-200">{r.tongXuat.toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-teal-200/80">Đã ra mộc</div>
                    <div className="font-mono font-bold text-white">{(Math.round(r.daDetMoc * 10) / 10).toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-teal-200/80">Số cây / lệnh</div>
                    <div className="font-semibold text-white">{r.soCay} cây · {r.soLenh} lệnh</div>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-teal-200/90">Tiến độ xuất sợi</span>
                    <span className="font-mono font-bold text-white">{pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${hoanThanh ? "bg-emerald-400" : "bg-cyan-300"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-cyan-100">Còn lại kho</span>
                  <span className="text-lg font-extrabold font-mono text-white">{r.tonKho.toLocaleString("vi-VN")} kg</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKho, tongXuat: r.tongXuat }); }}
                    className="flex-1 rounded-xl bg-white/95 py-2 text-xs font-bold text-teal-900 hover:bg-white transition"
                  >
                    Xem chi tiết mã sợi
                  </button>
                  {canUserDeleteSkuAtStage(user, getDetMatchedLenhs(r.sku), "det") && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); void handleDeleteDetSku(r); }}
                      className="rounded-xl bg-rose-500/90 hover:bg-rose-500 px-3 py-2 text-xs font-bold text-white transition cursor-pointer"
                      title="Xoá mã sợi này"
                    >
                      🗑️ Xoá
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </EntityCardGrid>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[980px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                <th className="px-3 py-2.5">Mã sợi</th>
                <th className="px-3 py-2.5">Tên loại sợi</th>
                <th className="px-3 py-2.5 text-right">Tổng nhập</th>
                <th className="px-3 py-2.5 text-right">Đã xuất dệt</th>
                <th className="px-3 py-2.5 text-right">Đã ra mộc</th>
                <th className="px-3 py-2.5 text-right">Còn lại kho</th>
                <th className="px-3 py-2.5 text-right">Số cây / lệnh</th>
                <th className="px-3 py-2.5 w-36">Tiến độ xuất sợi</th>
                <th className="px-3 py-2.5 text-center">Trạng thái</th>
                <th className="px-3 py-2.5 text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r) => {
                const totalBase = Math.max(r.tongNhap, r.tongXuat + r.tonKho);
                const pct = totalBase > 0 ? Math.min(100, Math.round(((totalBase - r.tonKho) / totalBase) * 100)) : 0;
                const hoanThanh = isCompletedRow(r);
                return (
                  <tr
                    key={r.sku}
                    onClick={() => setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKho, tongXuat: r.tongXuat })}
                    className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-violet-50/40"
                  >
                    <td className="px-3 py-2.5 font-mono font-bold text-violet-700 whitespace-nowrap">{r.sku}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-800">{r.tenSoi}</div>
                      {r.colorStats.size > 0 ? (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {Array.from(r.colorStats.values()).map((c) => (
                            <span
                              key={c.mau}
                              className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                            >
                              <b className="text-slate-800">{c.mau}</b>: {c.soCay} cây ({(Math.round(c.kgMoc * 10) / 10).toLocaleString("vi-VN")} kg)
                            </span>
                          ))}
                        </div>
                      ) : r.maus.size > 0 ? (
                        <div className="text-[10px] text-slate-500">Màu: {Array.from(r.maus).join(", ")}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700 font-semibold whitespace-nowrap">
                      {r.tongNhap.toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-violet-700 font-semibold whitespace-nowrap">
                      {r.tongXuat.toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-blue-700 font-semibold whitespace-nowrap">
                      {(Math.round(r.daDetMoc * 10) / 10).toLocaleString("vi-VN")} kg
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono font-extrabold whitespace-nowrap ${r.tonKho > 0.01 ? "text-amber-700" : "text-emerald-700"}`}>
                      {r.tonKho.toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 whitespace-nowrap">
                      <div className="font-bold text-slate-800">{r.soLenh} lần xuất</div>
                      <div className="text-[10px] text-slate-500">{r.soCay} cây · {r.maus.size} màu</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${hoanThanh ? "bg-emerald-500" : "bg-violet-500"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] font-bold text-slate-600 w-8 text-right">{pct}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      {hoanThanh ? (
                        <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          ✅ Hoàn thành
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          ⏳ Đang dệt
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKho, tongXuat: r.tongXuat }); }}
                          className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-50"
                        >
                          Xem chi tiết
                        </button>
                        {canUserDeleteSkuAtStage(user, getDetMatchedLenhs(r.sku), "det") && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); void handleDeleteDetSku(r); }}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                            title="Xoá mã sợi này"
                          >
                            Xoá
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {viewingSku && (
        <MaSoiChiTietModal
          sku={viewingSku.sku}
          tenSoi={viewingSku.tenSoi}
          tonKhoSoi={viewingSku.tonKho}
          tongDaXuatSoi={viewingSku.tongXuat}
          lenhs={lenhs}
          mode="det"
          readOnlyCompleted={mode === "completed"}
          onRefresh={load}
          onCreateNextOrder={
            onCreateNextOrder
              ? () => onCreateNextOrder(viewingSku.sku, viewingSku.tonKho)
              : undefined
          }
          onClose={() => setViewingSku(null)}
        />
      )}
    </div>
  );
}

function DetKeHoach({
  user,
  prefillSoi,
  onPrefillConsumed,
  onSavedToDaDet,
}: {
  user: any;
  prefillSoi?: { sku: string; tonKho: number } | null;
  onPrefillConsumed?: () => void;
  onSavedToDaDet?: () => void;
}) {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [khoSoi, setKhoSoi] = useState<KhoItem[]>([]);
  const [khoVai, setKhoVai] = useState<KhoItem[]>([]);
  const vaiColorCodesMap = useMemo(() => {
    if (typeof window === "undefined") return mergeDefaultVaiColorCodes({});
    try {
      const raw = localStorage.getItem("mimin_kho_vai_color_codes");
      return mergeDefaultVaiColorCodes(raw ? JSON.parse(raw) : {});
    } catch {
      return mergeDefaultVaiColorCodes({});
    }
  }, []);
  const vaiDonGiaNhuomMap = useMemo(() => {
    if (typeof window === "undefined") return {} as Record<string, string>;
    try {
      const raw = localStorage.getItem("mimin_kho_vai_don_gia_nhuom");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {} as Record<string, string>;
    }
  }, []);

  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const { list: _nccList } = useNhaCungCap();
  const nccNhuomList = useMemo(() => _nccList || [], [_nccList]);
  const nccDetList = useMemo(() => (_nccList || []).filter((n: any) => thuocNhomSanXuatVai(n, "det")), [_nccList]);

  // Form state
  const [selSoiSkus, setSelSoiSkus] = useState<string[]>([]);
  const [soKgXuat, setSoKgXuat] = useState("");
  const [soKgDet, setSoKgDet] = useState("");
  const [soCayMoc, setSoCayMoc] = useState("");
  const [giaDet, setGiaDet] = useState("");
  const [xuongDet, setXuongDet] = useState("");
  const [nccDetId, setNccDetId] = useState("");
  const [tenNccDet, setTenNccDet] = useState("");
  const [thanhPhanSoi, setThanhPhanSoi] = useState("96% Polyester · 4% Spandex");
  const vaiImagesMap = useMemo(() => {
    if (typeof window === "undefined") return {} as Record<string, string>;
    try {
      const raw = localStorage.getItem("mimin_kho_vai_images");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {} as Record<string, string>;
    }
  }, []);
  const [nccNhuomId, setNccNhuomId] = useState("");
  const [tenNccNhuom, setTenNccNhuom] = useState("");
  const [mauRows, setMauRows] = useState<MauRow[]>([newMauRow()]);
  const [confirmLenh, setConfirmLenh] = useState<LenhDN | null>(null);
  const [anhPhieuCan, setAnhPhieuCan] = useState<UploadedFile[]>([]);
  const [danhSachCay, setDanhSachCay] = useState<CayMocItem[]>([]);
  const [aiParsingRolls, setAiParsingRolls] = useState(false);
  const [aiRollNote, setAiRollNote] = useState("");

  const selectedSoi = khoSoi.filter((k) => selSoiSkus.includes(k.sku));
  const khoSoiConTon = useMemo(() => khoSoi.filter((k) => (Number(k.ton_kho) || 0) > 0.01), [khoSoi]);
  const tongKgSelected = Math.round(selectedSoi.reduce((s, k) => s + k.ton_kho, 0) * 100) / 100;

  const soKgXuatNum = Math.max(0, parseFloat(soKgXuat || "0") || 0);
  const soKgDetNum = Math.max(0, parseFloat(soKgDet || "0") || 0);
  const soKgConLai = Math.round((tongKgSelected - soKgXuatNum) * 100) / 100;
  const vuotTonKho = selectedSoi.length > 0 && soKgXuatNum > tongKgSelected + 0.001;
  const daXuatHetMaSoi = selectedSoi.length > 0 && soKgXuatNum > 0 && !vuotTonKho && soKgConLai <= 0.01;

  const haoHutKg = (soKgXuatNum - soKgDetNum);
  const haoHutPt = soKgXuatNum > 0
    ? (haoHutKg / soKgXuatNum) * 100 : 0;

  const resetForm = () => {
    setSelSoiSkus([]); setSoKgXuat(""); setSoKgDet(""); setSoCayMoc(""); setThanhPhanSoi("96% Polyester · 4% Spandex");
    setGiaDet(""); setXuongDet("");
    setNccDetId(""); setTenNccDet(""); setNccNhuomId(""); setTenNccNhuom("");
    setMauRows([newMauRow()]);
    setAnhPhieuCan([]); setDanhSachCay([]); setAiRollNote(""); setAiParsingRolls(false);
  };

  const syncTotalsFromRolls = (rolls: CayMocItem[]) => {
    const tongKg = Math.round(rolls.reduce((s, r) => s + (Number(r.kg) || 0), 0) * 100) / 100;
    setDanhSachCay(rolls);
    setSoCayMoc(rolls.length > 0 ? String(rolls.length) : "");
    setSoKgDet(tongKg > 0 ? String(tongKg) : "");
    // Tự đồng bộ số cây sang dòng màu chính (1 phiếu = 1 màu)
    setMauRows((prev) =>
      prev.length > 0
        ? prev.map((r, i) => (i === 0 ? { ...r, soCay: rolls.length > 0 ? String(rolls.length) : "" } : r))
        : prev
    );
  };

  const capNhatMaCay = (idx: number, maCay: string) => {
    setDanhSachCay((prev) => prev.map((r, i) => (i === idx ? { ...r, maCay } : r)));
  };

  const capNhatKgCay = (idx: number, raw: string) => {
    const kg = Math.max(0, parseFloat(raw) || 0);
    const next = danhSachCay.map((r, i) => (i === idx ? { ...r, kg } : r));
    syncTotalsFromRolls(next);
  };

  const xoaCay = (idx: number) => {
    const next = danhSachCay
      .filter((_, i) => i !== idx)
      .map((r, i) => ({ ...r, stt: i + 1, maCay: r.maCay || formatMaCay(i) }));
    syncTotalsFromRolls(next);
  };

  const themCay = () => {
    const nextIdx = danhSachCay.length;
    const next = [...danhSachCay, { maCay: formatMaCay(nextIdx), stt: nextIdx + 1, kg: 0 }];
    setDanhSachCay(next);
    setSoCayMoc(String(next.length));
    setMauRows((prev) =>
      prev.length > 0
        ? prev.map((r, i) => (i === 0 ? { ...r, soCay: String(next.length) } : r))
        : prev
    );
  };

  const docPhieuCanBangAI = async (fileOverride?: UploadedFile) => {
    const target = fileOverride || [...anhPhieuCan].reverse().find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
    if (!target) {
      toast.error("Vui lòng úp ảnh phiếu cân / danh sách số cây trước");
      return;
    }
    setAiParsingRolls(true);
    try {
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: target.dataUrl, mimeType: target.type || "image/jpeg" }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        danhSachCay?: Array<{ stt: number; kg: number }>;
        soCayMoc?: number;
        tongKgMoc?: number;
        ghiChu?: string;
      };
      if (!res.ok || !json.ok) {
        toast.error(json.error || "AI chưa đọc được số cây từ ảnh này");
        return;
      }
      const rolls: CayMocItem[] = Array.isArray(json.danhSachCay)
        ? json.danhSachCay
          .filter((r) => r && Number(r.kg) > 0)
          .map((r, i) => ({
            maCay: formatMaCay(i),
            stt: i + 1,
            kg: Math.round(Number(r.kg) * 100) / 100,
          }))
        : [];
      if (rolls.length > 0) {
        syncTotalsFromRolls(rolls);
      } else {
        if (json.soCayMoc && json.soCayMoc > 0) setSoCayMoc(String(json.soCayMoc));
        if (json.tongKgMoc && json.tongKgMoc > 0) setSoKgDet(String(json.tongKgMoc));
      }
      setAiRollNote(json.ghiChu || "");
      const soCay = rolls.length > 0 ? rolls.length : (json.soCayMoc || 0);
      const tongKg = rolls.length > 0
        ? Math.round(rolls.reduce((s, r) => s + r.kg, 0) * 100) / 100
        : (json.tongKgMoc || 0);
      if ((!soKgXuat || parseFloat(soKgXuat) <= 0) && tongKgSelected > 0) {
        setSoKgXuat(String(tongKgSelected));
      }
      toast.success(`AI đã đọc ${soCay} cây · Tổng ${tongKg.toLocaleString("vi-VN")} kg${json.ghiChu ? ` (${json.ghiChu})` : ""}`);
    } catch {
      toast.error("Không kết nối được dịch vụ AI đọc phiếu cân");
    } finally {
      setAiParsingRolls(false);
    }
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
    try {
      const [lRes, kSoiRes, kVaiRes] = await Promise.all([
        sb.from("lenh_det_nhuom").select("*").order("ngay_tao", { ascending: false }).limit(100),
        sb.from("kho").select("*").ilike("loai", "%soi%").order("ten_vt"),
        fetchStandardVaiList(false).then((data) => ({ data })),
      ]);
      if (kSoiRes.error) {
        toast.error(`Lỗi tải kho sợi: ${kSoiRes.error.message}`);
      }
      const ls: LenhDN[] = lRes.data || [];
      setLenhs(isHaiDuongUser(user) ? ls.filter(matchesHaiDuongLenh) : ls);
      setKhoSoi(kSoiRes.data || []);
      setKhoVai(kVaiRes.data || []);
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
    } catch (err) {
      console.error("[DetKeHoach.load]", err);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Tự mở form và điền sẵn mã sợi + số kg còn lại khi bấm "Tạo lệnh xuất sợi tiếp"
  useEffect(() => {
    if (!prefillSoi) return;
    resetForm();
    setShowForm(true);
    setSelSoiSkus([prefillSoi.sku]);
    setSoKgXuat(String(prefillSoi.tonKho));
    void load();
    onPrefillConsumed?.();
  }, [prefillSoi, load, onPrefillConsumed]);

  // Realtime: dropdown khoVai tự cập nhật khi kho vải thêm/sửa màu
  useEffect(() => {
    const client = sb;
    if (!client) return;
    const ch = client.channel("kho-vai-dropdown-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "kho", filter: "loai=eq.Vai" },
        () => {
          void fetchStandardVaiList(false).then((data) => { setKhoVai(data); });
        }
      ).subscribe();
    return () => { client.removeChannel(ch); };
  }, []);

  const activeLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai === "Dang_det"), [lenhs]);
  const historyLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai !== "Dang_det"), [lenhs]);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;

  const [completeKgInput, setCompleteKgInput] = useState("");
  const [completeCayInput, setCompleteCayInput] = useState("");
  const [completeRolls, setCompleteRolls] = useState<CayMocItem[]>([]);
  const [completeFiles, setCompleteFiles] = useState<UploadedFile[]>([]);
  const [completeAiLoading, setCompleteAiLoading] = useState(false);

  const openCompleteBox = (lenh: LenhDN) => {
    if (confirmLenh?.id === lenh.id) {
      setConfirmLenh(null);
      return;
    }
    const meta = parseCayMocMeta(lenh.ghi_chu);
    setCompleteRolls(meta.cay || []);
    setCompleteKgInput(lenh.so_kg_det_thuc_te ? String(lenh.so_kg_det_thuc_te) : "");
    setCompleteCayInput(lenh.so_cay_moc ? String(lenh.so_cay_moc) : "");
    setCompleteFiles([]);
    setConfirmLenh(lenh);
  };

  const docPhieuHoanThanhDetAI = async (file?: UploadedFile) => {
    const target = file || completeFiles[completeFiles.length - 1];
    if (!target?.dataUrl || !target.type.startsWith("image/")) {
      toast.error("Vui lòng úp ảnh phiếu cân mộc");
      return;
    }
    setCompleteAiLoading(true);
    const tid = toast.loading("✨ AI đang đọc số cây & số kg mộc từ phiếu cân...");
    try {
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: target.dataUrl }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        toast.error(json?.error || "Không đọc được phiếu cân", { id: tid });
        return;
      }
      const list: CayMocItem[] = Array.isArray(json.danhSachCay)
        ? json.danhSachCay.map((r: any, idx: number) => ({
            maCay: String(r?.maCay || formatMaCay(idx)),
            stt: idx + 1,
            kg: Math.round((Number(r?.kg) || 0) * 100) / 100,
          }))
        : [];
      const tongKg = list.length > 0
        ? Math.round(list.reduce((s, r) => s + r.kg, 0) * 100) / 100
        : (Number(json.tongKg) || 0);
      const soCay = list.length > 0 ? list.length : (Number(json.soCay) || 0);
      if (list.length > 0) setCompleteRolls(list);
      if (tongKg > 0) setCompleteKgInput(String(tongKg));
      if (soCay > 0) setCompleteCayInput(String(soCay));
      toast.success(`✨ Đã đọc ${soCay} cây · ${tongKg.toLocaleString("vi-VN")} kg mộc!`, { id: tid });
    } catch (e: any) {
      toast.error(`Lỗi AI: ${e?.message || "Không xác định"}`, { id: tid });
    } finally {
      setCompleteAiLoading(false);
    }
  };

  const tao = async (mode: "draft" | "done" = "done") => {
    if (!sb) return;
    if (selectedSoi.length === 0) { toast.error("Chọn ít nhất 1 loại sợi từ kho"); return; }
    if (!soKgXuat || parseFloat(soKgXuat) <= 0) { toast.error("Nhập số kg sợi xuất dệt"); return; }
    if (parseFloat(soKgXuat) > tongKgSelected + 0.001) {
      toast.error(`Số kg sợi xuất dệt (${parseFloat(soKgXuat).toLocaleString("vi-VN")} kg) vượt quá tồn kho lô đã chọn (${tongKgSelected.toLocaleString("vi-VN")} kg)`);
      return;
    }
    if (mode === "done" && (!soKgDet || parseFloat(soKgDet) <= 0)) {
      toast.error("Nhập số kg vải mộc thực tế (hoặc bấm Lưu lệnh đang dệt để úp ảnh & SL sau)");
      return;
    }
    const validMau = mauRows.filter((r) => (r.tenMau.trim() || r.vaiSku) && (mode === "draft" || parseInt(r.soCay) > 0));
    if (validMau.length === 0) {
      toast.error(mode === "done"
        ? "Vui lòng chọn màu sắc cho phiếu mộc này (kèm số cây > 0)"
        : "Vui lòng chọn ít nhất 1 màu vải cho lệnh dệt");
      return;
    }

    setLoading(true);
    const soKgSoi = parseFloat(soKgXuat);
    const soKgDetTT = parseFloat(soKgDet) || 0;
    const id = generateNextLsxvCode();
    const shortBatch = id.slice(-3);
    const rollsWithCode: CayMocItem[] = danhSachCay.map((c, idx) => ({
      maCay: (c.maCay || formatMaCay(idx)).includes("-")
        ? (c.maCay || formatMaCay(idx)).trim()
        : `${shortBatch}-${(c.maCay || formatMaCay(idx)).trim()}`,
      stt: idx + 1,
      kg: Math.round((Number(c.kg) || 0) * 100) / 100,
    }));
    const resolvedMauNames = validMau.map((r) => {
      const item = khoVai.find((k) => k.sku === r.vaiSku);
      return r.tenMau.trim() || item?.ten_vt || r.vaiSku;
    });
    const mauTomTat = resolvedMauNames.join(", ");
    const maLoSoiStr = selectedSoi.map((s) => s.sku).join(",");
    const tenSoiStr = selectedSoi.map((s) => s.ten_vt).join(" + ");

    // Giá sợi bình quân gia quyền (theo kg xuất của từng loại) — dùng để tính giá vốn vải khi hoàn thành
    const giaSoiBinhQuan = tongKgSelected > 0
      ? selectedSoi.reduce((s, k) => s + (k.don_gia || 0) * k.ton_kho, 0) / tongKgSelected
      : 0;

    const totalCayFromRows = validMau.reduce((s, r) => s + (parseInt(r.soCay) || 0), 0);
    const finalCay = rollsWithCode.length > 0 ? rollsWithCode.length : (parseInt(soCayMoc) || totalCayFromRows || 0);

    const { error } = await sb.from("lenh_det_nhuom").insert({
      id, ma_lo_soi: maLoSoiStr, ten_soi: tenSoiStr, so_kg_soi: soKgSoi,
      so_kg_det_thuc_te: soKgDetTT, so_cay_moc: finalCay,
      gia_det: parseFloat(giaDet) || 0,
      xuong_det: xuongDet,
      ncc_det_id: nccDetId, ten_ncc_det: tenNccDet,
      ncc_nhuom_id: nccNhuomId, ten_ncc_nhuom: tenNccNhuom,
      gia_soi_binh_quan: giaSoiBinhQuan,
      mau_nhuom: mauTomTat, xuong_nhuom: "",
      ghi_chu: (() => {
        const tp = thanhPhanSoi.trim() ? `[Thành phần sợi: ${thanhPhanSoi.trim()}]` : "";
        const mergedNote = [tp, aiRollNote].filter(Boolean).join(" · ");
        return rollsWithCode.length > 0
          ? encodeCayMocMeta(rollsWithCode, mergedNote)
          : mergedNote;
      })(),
      trang_thai: mode === "done" ? "Da_det" : "Dang_det",
      ngay_hoan_thanh_det: mode === "done" ? new Date().toISOString() : null,
      nguoi_tao: user?.email || "system",
    });
    if (error) { toast.error(error.message); setLoading(false); return; }

    // Insert lenh_nhuom_mau rows (lưu đầy đủ mã màu & mã PTN vào ghi_chu JSON)
    const mauInserts = validMau.map((r, idx) => {
      const cc = r.vaiSku ? (vaiColorCodesMap[r.vaiSku] || {}) : {};
      const pl = String(cc.phanLoai || "POLOMIMIN").toUpperCase().includes("MAN") ? "MAN PJ" : "POLOMIMIN";
      return {
        id: `NM-${uid()}`, lenh_id: id,
        vai_sku: r.vaiSku || `VAI-${resolvedMauNames[idx].replace(/\s+/g, "-").toUpperCase()}`,
        ten_mau: resolvedMauNames[idx],
        so_kg_du_kien: (parseInt(r.soCay) || 0) * (binhQuanKgPerCay ?? 0),
        gia_nhuom: parseFloat(r.giaNhuom) || 0,
        trang_thai: "ChuaNhuom",
        ghi_chu: JSON.stringify({
          hex: r.hexMau || "#90a4ae",
          so_cay: parseInt(r.soCay) || 0,
          xuong: r.xuong || "",
          maMau: cc.maMau || "",
          maMauPTN: cc.maMauPTN || "",
          phanLoai: pl,
        }),
      };
    });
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

    const conLaiSauXuat = Math.max(0, Math.round((tongKgSelected - soKgSoi) * 100) / 100);
    if (mode === "draft") {
      toast.success(`💾 Đã lưu lệnh đang dệt (${id}) · Khi có phiếu cân anh úp ảnh & nhập số lượng sau!`);
      resetForm(); setShowForm(false); await load(); setLoading(false);
      window.dispatchEvent(new Event("mimin:flow-updated"));
      return;
    }
    toast.success(
      conLaiSauXuat <= 0.01
        ? `Đã xác nhận xuất sợi & lưu Mộc đã dệt (${id}) · Mã sợi đã hết (Hoàn thành)`
        : `Đã xác nhận xuất sợi & lưu Mộc đã dệt (${id}) · Sợi còn lại kho: ${conLaiSauXuat.toLocaleString("vi-VN")} kg`
    );
    resetForm(); setShowForm(false); await load(); setLoading(false);
    window.dispatchEvent(new Event("mimin:flow-updated"));
    if (onSavedToDaDet) onSavedToDaDet();
  };

  const hoanThanhDet = async (lenh: LenhDN) => {
    if (!sb) return;
    const kgFinal = parseFloat(completeKgInput) || Number(lenh.so_kg_det_thuc_te) || 0;
    if (kgFinal <= 0) {
      toast.error("Vui lòng nhập số kg mộc thực tế (hoặc úp ảnh phiếu cân AI đọc) trước khi hoàn thành dệt");
      return;
    }
    const shortBatch = lenh.id.slice(-3);
    const rollsWithCode: CayMocItem[] = completeRolls.map((c, idx) => ({
      maCay: (c.maCay || formatMaCay(idx)).includes("-")
        ? (c.maCay || formatMaCay(idx)).trim()
        : `${shortBatch}-${(c.maCay || formatMaCay(idx)).trim()}`,
      stt: idx + 1,
      kg: Math.round((Number(c.kg) || 0) * 100) / 100,
    }));
    const cayFinal = rollsWithCode.length > 0 ? rollsWithCode.length : (parseInt(completeCayInput, 10) || Number(lenh.so_cay_moc) || 0);
    const prevMeta = parseCayMocMeta(lenh.ghi_chu);
    const newGhiChu = rollsWithCode.length > 0
      ? encodeCayMocMeta(rollsWithCode, prevMeta.note || "")
      : (lenh.ghi_chu || "");
    const { error } = await sb.from("lenh_det_nhuom").update({
      trang_thai: "Da_det",
      so_kg_det_thuc_te: kgFinal,
      so_cay_moc: cayFinal,
      ghi_chu: newGhiChu,
      ngay_hoan_thanh_det: new Date().toISOString(),
    }).eq("id", lenh.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`Lệnh ${lenh.id} → Đã cập nhật ${cayFinal} cây (${kgFinal.toLocaleString("vi-VN")} kg) & chuyển Mộc đã xuất`);
    setConfirmLenh(null);
    window.dispatchEvent(new Event("mimin:flow-updated"));
    await load();
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-teal-800">🏭 Lệnh đang dệt ({activeLenhs.length})</h3>
        <button onClick={() => {
          const nextOpen = !showForm;
          setShowForm(nextOpen);
          resetForm();
          if (nextOpen) void load();
        }}
          className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800 shadow-xs transition">
          {showForm ? "Huỷ" : "+ Tạo lệnh dệt"}
        </button>
      </div>

      {showForm && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-5">
          {/* Chọn sợi – multi-select theo lô */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-violet-700">① Chọn lô sợi từ kho (có thể chọn nhiều loại)</div>
              <button
                type="button"
                onClick={() => void load()}
                className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-50"
              >
                ↻ Tải lại kho sợi
              </button>
            </div>
            {khoSoiConTon.length === 0 ? (
              <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-700">
                Hiện không còn lô sợi nào có tồn kho. Vui lòng nhập kho sợi trước (hoặc bấm <b>↻ Tải lại kho sợi</b>).
              </p>
            ) : (
              <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-2">
                {khoSoiConTon.map((k) => {
                  const ton = Number(k.ton_kho) || 0;
                  const hetSoi = ton <= 0.01;
                  const checked = selSoiSkus.includes(k.sku);
                  return (
                    <label
                      key={k.sku}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${hetSoi
                        ? "opacity-55 bg-slate-50 cursor-not-allowed"
                        : checked
                          ? "cursor-pointer bg-violet-50 border border-violet-200"
                          : "cursor-pointer hover:bg-slate-50"
                        }`}
                    >
                      <input type="checkbox" checked={checked} disabled={hetSoi}
                        onChange={(e) => {
                          setSelSoiSkus((prev) => e.target.checked ? [...prev, k.sku] : prev.filter((s) => s !== k.sku));
                          if (e.target.checked) {
                            const newTotal = tongKgSelected + ton;
                            setSoKgXuat(String(newTotal));
                          } else {
                            const newTotal = tongKgSelected - ton;
                            setSoKgXuat(newTotal > 0 ? String(newTotal) : "");
                          }
                        }}
                        className="h-4 w-4 rounded border-slate-300 accent-violet-600 disabled:cursor-not-allowed"
                      />
                      <span className="font-mono font-bold text-violet-700">{k.sku}</span>
                      <span className="flex-1 text-slate-600">{k.ten_vt}</span>
                      {hetSoi ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          ✅ Đã xuất hết (Hoàn thành)
                        </span>
                      ) : (
                        <span className="font-semibold text-blue-700">{ton.toLocaleString("vi-VN")} {k.dvt}</span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
            {selectedSoi.length > 0 && (
              <div className="mt-2 rounded-xl bg-gradient-to-r from-teal-900 to-cyan-900 text-white px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 shadow-sm">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>
                    <span className="text-teal-200">Mã lot sợi:</span>{" "}
                    <b className="font-mono text-cyan-200">{selectedSoi.map((s) => s.sku).join(" + ")}</b>
                  </span>
                  <span>
                    <span className="text-teal-200">Tên sợi:</span>{" "}
                    <b>{selectedSoi.map((s) => String(s.ten_vt || s.sku).replace(/^Sợi\s+Sợi\s+/i, "Sợi ")).join(" + ")}</b>
                  </span>
                  <span>
                    <span className="text-teal-200">Tồn kho còn lại:</span>{" "}
                    <b className="font-mono text-emerald-300">{tongKgSelected.toLocaleString("vi-VN")} kg</b>
                  </span>
                </div>
                <span className="rounded-lg bg-white/15 border border-white/20 px-2.5 py-1 font-mono font-bold text-cyan-100">
                  {selectedSoi.length} lô đã chọn
                </span>
              </div>
            )}
          </div>

          {/* Chi tiết dệt */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-violet-700">② Chi tiết dệt</div>
              <button
                type="button"
                disabled={aiParsingRolls || anhPhieuCan.length === 0}
                onClick={() => void docPhieuCanBangAI()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 transition"
              >
                {aiParsingRolls ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                <span>{aiParsingRolls ? "AI đang đọc số cây..." : "AI đọc phiếu cân / số cây"}</span>
              </button>
            </div>

            {/* Úp ảnh phiếu cân / danh sách từng cây để AI tự điền */}
            <ChungTuUploaderCompact
              files={anhPhieuCan}
              onChange={(nextFiles) => {
                const prevLen = anhPhieuCan.length;
                setAnhPhieuCan(nextFiles);
                if (nextFiles.length > prevLen) {
                  const newest = nextFiles[nextFiles.length - 1];
                  if (newest && (newest.type.startsWith("image/") || newest.dataUrl.startsWith("data:image/"))) {
                    void docPhieuCanBangAI(newest);
                  }
                }
              }}
              title="Ảnh phiếu cân từng cây mộc (AI tự nhập)"
              subTitle="Kéo thả / chụp / dán ảnh (Ctrl+V) bảng kê số kg từng cây — AI tự đếm số cây & cộng tổng kg"
              themeColor="violet"
            />

            {/* Danh sách từng cây AI bóc tách (có mã số cây + chọn màu luôn cho phiếu này) */}
            {danhSachCay.length > 0 && (
              <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-violet-800">
                    1 Phiếu = 1 Màu · {danhSachCay.length} cây · Tổng{" "}
                    <span className="font-black text-violet-900">
                      {(Math.round(danhSachCay.reduce((s, r) => s + (Number(r.kg) || 0), 0) * 100) / 100).toLocaleString("vi-VN")} kg
                    </span>
                    {aiRollNote && <span className="ml-2 font-normal text-slate-600">— {aiRollNote}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={themCay}
                      className="rounded-lg bg-white border border-violet-200 px-2 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-100"
                    >
                      + Thêm cây
                    </button>
                    <button
                      type="button"
                      onClick={() => syncTotalsFromRolls([])}
                      className="rounded-lg bg-white border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                    >
                      Xóa hết
                    </button>
                  </div>
                </div>

                {/* Chọn luôn màu sắc cho phiếu mộc này */}
                {mauRows[0] && (
                  <div className="rounded-lg border border-violet-200 bg-white p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-4 flex items-center gap-2">
                      <input
                        type="color"
                        value={mauRows[0].hexMau || "#90a4ae"}
                        onChange={(e) => {
                          const hex = e.target.value;
                          setMauRows((p) => p.map((r, i) => (i === 0 ? { ...r, hexMau: hex } : r)));
                        }}
                        className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-slate-200 p-0.5"
                        title="Chọn màu sắc"
                      />
                      <select
                        className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs bg-white focus:border-violet-400 focus:outline-none"
                        value={mauRows[0].vaiSku}
                        onChange={(e) => {
                          const item = khoVai.find((k) => k.sku === e.target.value);
                          const hex = item?.mau_sac || item?.hex_mau || guessHex(item?.ten_vt || mauRows[0].tenMau);
                          setMauRows((p) =>
                            p.map((r, i) =>
                              i === 0
                                ? {
                                  ...r,
                                  vaiSku: e.target.value,
                                  tenMau: item?.ten_vt || r.tenMau,
                                  hexMau: hex,
                                  soCay: String(danhSachCay.length),
                                  giaNhuom: item?.don_gia ? String(item.don_gia) : r.giaNhuom,
                                }
                                : r
                            )
                          );
                        }}
                      >
                        <option value="">— Chọn mã màu vải (kho) —</option>
                        {khoVai.map((k) => (
                          <option key={k.sku} value={k.sku}>
                            {k.sku} · {k.ten_vt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      className="sm:col-span-5 rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold focus:border-violet-400 focus:outline-none"
                      placeholder="Hoặc nhập tên màu (VD: Đen CM 030, Trắng...)"
                      value={mauRows[0].tenMau}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMauRows((p) =>
                          p.map((r, i) =>
                            i === 0
                              ? {
                                ...r,
                                tenMau: val,
                                soCay: String(danhSachCay.length),
                                hexMau: r.hexMau === "#90a4ae" || r.hexMau === guessHex(r.tenMau) ? guessHex(val) : r.hexMau,
                              }
                              : r
                          )
                        );
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      className="sm:col-span-3 rounded-lg border border-slate-300 px-2.5 py-2 text-xs focus:border-violet-400 focus:outline-none"
                      placeholder="Giá nhuộm đ/kg"
                      value={mauRows[0].giaNhuom}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMauRows((p) => p.map((r, i) => (i === 0 ? { ...r, giaNhuom: val } : r)));
                      }}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5 max-h-56 overflow-y-auto pr-1">
                  {danhSachCay.map((cay, idx) => (
                    <div
                      key={`roll-${idx}`}
                      className="flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-xs shadow-xs min-w-0"
                    >
                      <input
                        type="text"
                        value={cay.maCay}
                        onChange={(e) => capNhatMaCay(idx, e.target.value)}
                        className="w-11 shrink-0 rounded bg-violet-50 border border-violet-200 px-1 py-0.5 font-mono text-[11px] font-bold text-violet-800 focus:border-violet-400 focus:outline-none"
                        title="Mã số cây"
                      />
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={cay.kg || ""}
                        onChange={(e) => capNhatKgCay(idx, e.target.value)}
                        className="w-full min-w-0 rounded border border-slate-300 px-1.5 py-0.5 text-right font-mono text-xs font-bold text-slate-900 focus:border-violet-400 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        title="Số kg cây"
                      />
                      <span className="text-[10px] font-semibold text-slate-500 shrink-0">kg</span>
                      <button
                        type="button"
                        onClick={() => xoaCay(idx)}
                        className="rounded-full p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 shrink-0"
                        title="Xóa cây này"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Số kg sợi xuất dệt *
                  <input type="number" min={0} step={0.1}
                    className={`mt-1.5 w-full rounded-xl border px-3 py-3 text-base focus:outline-none focus:ring-2 ${vuotTonKho ? "border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-100" : "border-slate-300 focus:border-violet-400 focus:ring-violet-100"}`}
                    placeholder="Nhập số kg sợi xuất..."
                    value={soKgXuat} onChange={(e) => setSoKgXuat(e.target.value)} />
                </label>
                {(soKgDetNum > 0 || tongKgSelected > 0) && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {soKgDetNum > 0 && (
                      <button
                        type="button"
                        onClick={() => setSoKgXuat(String(soKgDetNum))}
                        className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700 hover:bg-violet-100"
                      >
                        = Vải mộc ({soKgDetNum.toLocaleString("vi-VN")} kg)
                      </button>
                    )}
                    {tongKgSelected > 0 && (
                      <button
                        type="button"
                        onClick={() => setSoKgXuat(String(tongKgSelected))}
                        className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                      >
                        Xuất hết lô ({tongKgSelected.toLocaleString("vi-VN")} kg)
                      </button>
                    )}
                  </div>
                )}
              </div>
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
            {/* Đối soát tồn kho sợi & trạng thái hoàn thành mã sợi */}
            {(selectedSoi.length > 0 || soKgXuatNum > 0 || soKgDetNum > 0) && (
              <div className={`mt-2 rounded-xl border p-3.5 space-y-2.5 ${vuotTonKho ? "border-rose-300 bg-rose-50" : daXuatHetMaSoi ? "border-emerald-300 bg-emerald-50/70" : "border-amber-200 bg-amber-50/60"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    Đối soát mã sợi & tồn kho sau lệnh dệt
                  </span>
                  {selectedSoi.length === 0 ? (
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                      Chưa chọn lô sợi
                    </span>
                  ) : vuotTonKho ? (
                    <span className="rounded-full bg-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                      ⚠ Vượt tồn kho {Math.abs(soKgConLai).toLocaleString("vi-VN")} kg
                    </span>
                  ) : daXuatHetMaSoi ? (
                    <span className="rounded-full bg-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      ✅ Hoàn thành (Đã xuất hết mã sợi)
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      ⏳ Chưa hoàn thành — Còn {soKgConLai.toLocaleString("vi-VN")} kg trong kho
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded-lg bg-white/90 border border-slate-200/80 px-2.5 py-2">
                    <div className="text-[11px] text-slate-500">Tồn kho sợi hiện tại</div>
                    <div className="mt-0.5 text-sm font-black tabular-nums text-slate-800">
                      {tongKgSelected.toLocaleString("vi-VN")} kg
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/90 border border-violet-200/80 px-2.5 py-2">
                    <div className="text-[11px] text-violet-600">Số kg sợi xuất dệt</div>
                    <div className="mt-0.5 text-sm font-black tabular-nums text-violet-800">
                      {soKgXuatNum.toLocaleString("vi-VN")} kg
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/90 border border-blue-200/80 px-2.5 py-2">
                    <div className="text-[11px] text-blue-600">Số kg vải mộc thực tế</div>
                    <div className="mt-0.5 text-sm font-black tabular-nums text-blue-800">
                      {soKgDetNum.toLocaleString("vi-VN")} kg
                    </div>
                  </div>
                  <div className={`rounded-lg bg-white/90 border px-2.5 py-2 ${vuotTonKho ? "border-rose-300" : daXuatHetMaSoi ? "border-emerald-300" : "border-amber-300"}`}>
                    <div className="text-[11px] text-slate-500">Sợi còn lại kho</div>
                    <div className={`mt-0.5 text-sm font-black tabular-nums ${vuotTonKho ? "text-rose-700" : daXuatHetMaSoi ? "text-emerald-700" : "text-amber-800"}`}>
                      {vuotTonKho ? `-${Math.abs(soKgConLai).toLocaleString("vi-VN")}` : Math.max(0, soKgConLai).toLocaleString("vi-VN")} kg
                    </div>
                  </div>
                </div>
              </div>
            )}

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
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                Thành phần sợi (Polyester / Spandex)
                <input className="mt-1.5 w-full rounded-xl border border-teal-300 bg-teal-50/40 px-3 py-3 text-base font-bold text-teal-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
                  placeholder="VD: 96% Polyester · 4% Spandex" value={thanhPhanSoi}
                  onChange={(e) => setThanhPhanSoi(e.target.value)} />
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
              {mauRows.map((row) => {
                const pickedKho = khoVai.find((k) => k.sku === row.vaiSku);
                const swatchImg = row.vaiSku
                  ? (vaiImagesMap[row.vaiSku] || (pickedKho as any)?.image_url || getFabricSwatchImage(row.vaiSku) || "")
                  : "";
                return (
                <div key={row.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 space-y-2.5">
                  {/* Row 1: hình ảnh màu vải (từ kho vải) + tên màu */}
                  <div className="flex items-center gap-3">
                    <div className="relative flex-shrink-0">
                      <div className="h-12 w-14 cursor-pointer rounded-xl border-2 border-white shadow ring-1 ring-slate-200 overflow-hidden flex items-center justify-center"
                        style={{ backgroundColor: row.hexMau }}
                        title={swatchImg ? `Ảnh mẫu vải ${row.vaiSku}` : `Màu: ${row.hexMau}`}
                        onClick={() => document.getElementById(`cp-${row.id}`)?.click()}>
                        {swatchImg && (
                          <img src={swatchImg} alt={row.tenMau || row.vaiSku} className="h-full w-full object-cover" />
                        )}
                      </div>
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
                  {/* Row 2: mã vải / số cây */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm bg-white focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                      value={row.vaiSku}
                      onChange={(e) => {
                        const sku = e.target.value;
                        const item = khoVai.find((k) => k.sku === sku);
                        const hex = item?.mau_sac || item?.hex_mau || guessHex(item?.ten_vt || row.tenMau);
                        const customGiaNhuom = vaiDonGiaNhuomMap[sku] || "";
                        const fallbackGiaNhuom = getChiTietGia3Khau(sku, undefined, item?.ten_vt || "").giaNhuom || 0;
                        setMauRows((p) => p.map((r) => r.id === row.id
                          ? {
                            ...r,
                            vaiSku: sku,
                            tenMau: item?.ten_vt || r.tenMau,
                            hexMau: hex,
                            giaNhuom: customGiaNhuom || (fallbackGiaNhuom > 0 ? String(fallbackGiaNhuom) : (item?.don_gia ? String(item.don_gia) : r.giaNhuom)),
                          }
                          : r));
                      }}>
                      <option value="">— Mã vải TP —</option>
                      {khoVai.map((k) => {
                        const cc = vaiColorCodesMap[k.sku];
                        return (
                          <option key={k.sku} value={k.sku}>
                            {k.sku} · {k.ten_vt}{cc?.maMauPTN ? ` (${cc.maMauPTN})` : ""}
                          </option>
                        );
                      })}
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
                  </div>
                  {row.vaiSku && (() => {
                    const cc = vaiColorCodesMap[row.vaiSku] || {};
                    const pl = String(cc.phanLoai || "POLOMIMIN").toUpperCase().includes("MAN") ? "MAN PJ" : "POLOMIMIN";
                    const tenMauShow = row.tenMau || khoVai.find((k) => k.sku === row.vaiSku)?.ten_vt || "";
                    return (
                      <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 font-bold text-slate-800">
                            <span className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300" style={{ backgroundColor: row.hexMau }} />
                            <span>{tenMauShow}</span>
                            <span className="rounded-md bg-white border border-teal-200 px-2 py-0.5 font-bold text-teal-700">{row.vaiSku}</span>
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${pl === "MAN PJ" ? "bg-indigo-50 text-indigo-700 border-indigo-200" : "bg-teal-50 text-teal-700 border-teal-200"}`}>
                              {pl === "MAN PJ" ? "👔 MAN PJ" : "👕 POLOMIMIN"}
                            </span>
                          </div>
                          <div className="rounded-lg bg-white border border-violet-200 px-2.5 py-1 text-[11px] font-bold text-violet-800">
                            🏷️ Trên cây vải: {tenMauShow}{cc.maMauPTN ? ` · ${cc.maMauPTN}` : ""}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                          <span>Mã màu: <b className="text-slate-900">{cc.maMau || "—"}</b></span>
                          <span>Mã màu (PTN): <b className="text-violet-700">{cc.maMauPTN || "—"}</b></span>
                        </div>
                      </div>
                    );
                  })()}
                  <input
                    className="w-full rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-100 placeholder:text-orange-300"
                    placeholder="Xưởng nhuộm (Minh, NCC Gigatex...) — để trống nếu dùng NCC mặc định của lệnh"
                    value={row.xuong}
                    onChange={(e) => setMauRows((p) => p.map((r) => r.id === row.id ? { ...r, xuong: e.target.value } : r))} />
                </div>
                );
              })}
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
          <div className="flex flex-wrap gap-3 pt-1">
            <button type="button" onClick={() => { setShowForm(false); resetForm(); }}
              className="rounded-xl border-2 border-slate-300 px-6 py-3.5 text-sm sm:text-base font-semibold text-slate-600 hover:bg-slate-50 active:scale-95 transition-transform cursor-pointer">
              Huỷ
            </button>
            <button type="button" disabled={loading} onClick={() => void tao("draft")}
              className="flex-1 min-w-[220px] rounded-xl border-2 border-amber-400 bg-amber-50 py-3.5 px-4 text-sm sm:text-base font-bold text-amber-900 disabled:opacity-50 hover:bg-amber-100 active:scale-95 transition-transform cursor-pointer">
              {loading ? "Đang lưu..." : "💾 Lưu lệnh đang dệt (Úp ảnh & SL sau)"}
            </button>
            <button type="button" disabled={loading} onClick={() => void tao("done")}
              className="flex-1 min-w-[240px] rounded-xl bg-violet-600 py-3.5 px-4 text-sm sm:text-base font-bold text-white disabled:opacity-50 hover:bg-violet-700 active:scale-95 transition-transform shadow-md cursor-pointer">
              {loading ? "Đang lưu..." : "✓ Xác nhận xuất sợi & lưu Mộc đã dệt"}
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
                  <button onClick={() => openCompleteBox(lenh)}
                    className="rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-teal-800">
                    ✓ Hoàn thành dệt
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-slate-600 mb-1">
                <span>Sợi: <b className="text-slate-800">{lenh.ten_soi || lenh.ma_lo_soi}</b> · {lenh.so_kg_soi.toLocaleString()}kg</span>
                {(Number(lenh.so_kg_det_thuc_te) || 0) > 0 ? (
                  <span>Mộc thực tế: <b className="text-teal-800">{Number(lenh.so_kg_det_thuc_te).toLocaleString()}kg</b></span>
                ) : (
                  <span className="text-amber-700 font-semibold">⏳ Chờ úp ảnh &amp; SL mộc</span>
                )}
                {lenh.so_cay_moc != null && lenh.so_cay_moc > 0 && <span>Số cây: <b>{lenh.so_cay_moc}</b></span>}
                {lenh.mau_nhuom && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300" style={{ backgroundColor: guessHex(lenh.mau_nhuom) }} />
                    Màu: <b>{lenh.mau_nhuom}</b>
                  </span>
                )}
                {(() => {
                  const m0 = (mauMap[lenh.id] || [])[0];
                  const cc = m0?.vai_sku ? (vaiColorCodesMap[m0.vai_sku] || {}) : {};
                  return (m0?.vai_sku || cc.maMauPTN) ? (
                    <span className="col-span-2 text-[11px] text-violet-700 font-semibold">
                      {m0?.vai_sku && <span className="mr-2">Mã vải: <b>{m0.vai_sku}</b></span>}
                      {cc.maMau && <span className="mr-2 text-slate-700">Mã màu: <b>{cc.maMau}</b></span>}
                      {cc.maMauPTN && <span>PTN: <b>{cc.maMauPTN}</b></span>}
                    </span>
                  ) : null;
                })()}
                {lenh.ten_ncc_nhuom && <span className="col-span-2">NCC nhuộm: <b>{lenh.ten_ncc_nhuom}</b></span>}
              </div>
              {/* Confirm xuất mộc */}
              {confirmLenh?.id === lenh.id && (
                <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs space-y-2.5">
                  <div className="font-bold text-amber-900">📸 Úp ảnh phiếu cân &amp; Cập nhật số lượng mộc hoàn thành</div>
                  <ChungTuUploaderCompact
                    files={completeFiles}
                    onChange={(nextFiles) => {
                      const prevLen = completeFiles.length;
                      setCompleteFiles(nextFiles);
                      if (nextFiles.length > prevLen) {
                        const newest = nextFiles[nextFiles.length - 1];
                        if (newest && (newest.type.startsWith("image/") || newest.dataUrl.startsWith("data:image/"))) {
                          void docPhieuHoanThanhDetAI(newest);
                        }
                      }
                    }}
                    title="Úp ảnh phiếu cân mộc (AI tự đếm cây & cộng kg)"
                    subTitle="Kéo thả / chụp / dán (Ctrl+V)"
                    themeColor="violet"
                    compact
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-700">Tổng kg mộc thực tế *</span>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={completeKgInput}
                        onChange={(e) => setCompleteKgInput(e.target.value)}
                        placeholder="Nhập kg mộc..."
                        className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-teal-800"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-700">Số cây mộc</span>
                      <input
                        type="number"
                        min={0}
                        value={completeCayInput}
                        onChange={(e) => setCompleteCayInput(e.target.value)}
                        placeholder="Số cây..."
                        className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-violet-800"
                      />
                    </label>
                  </div>
                  {completeRolls.length > 0 && (
                    <div className="text-[11px] font-semibold text-violet-700">
                      AI đã nhận {completeRolls.length} cây: {completeRolls.slice(0, 6).map((r) => `${r.maCay}(${r.kg}kg)`).join(", ")}{completeRolls.length > 6 ? "..." : ""}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setConfirmLenh(null)}
                      className="flex-1 rounded-lg border border-slate-300 bg-white py-1.5 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer">Huỷ</button>
                    {completeFiles.length > 0 && (
                      <button type="button" disabled={completeAiLoading} onClick={() => void docPhieuHoanThanhDetAI()}
                        className="rounded-lg bg-violet-600 px-3 py-1.5 font-bold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer">
                        {completeAiLoading ? "Đang đọc..." : "✨ AI đọc lại"}
                      </button>
                    )}
                    <button type="button" onClick={() => void hoanThanhDet(lenh)}
                      className="flex-1 rounded-lg bg-amber-500 py-1.5 font-bold text-white hover:bg-amber-600 cursor-pointer">
                      ✓ Xác nhận → Vải mộc
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Các lô sợi còn tồn kho hiển thị dạng thẻ card để chọn dệt nhanh (ẩn các lô đã xuất hết) */}
      <div className="pt-3 border-t border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-teal-800">
            🧵 Lô sợi còn tồn sẵn sàng dệt ({khoSoiConTon.length} lô)
          </h4>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50"
          >
            ↻ Tải lại kho sợi
          </button>
        </div>
        {khoSoiConTon.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">Hiện không còn lô sợi nào có tồn kho chờ dệt.</p>
        ) : (
          <EntityCardGrid cols={3}>
            {khoSoiConTon.map((k) => {
              const ton = Number(k.ton_kho) || 0;
              const hetSoi = ton <= 0.01;
              return (
                <div
                  key={k.sku}
                  className="rounded-2xl border border-teal-700/70 bg-gradient-to-br from-teal-900 via-teal-800 to-cyan-900 p-4 text-white shadow-md hover:shadow-xl hover:border-cyan-400 transition-all flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono font-bold text-xs bg-white/15 px-2.5 py-0.5 rounded-md text-cyan-100 border border-white/20">
                        {k.sku}
                      </span>
                      {hetSoi ? (
                        <span className="rounded-full bg-emerald-400/25 border border-emerald-300/40 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                          ✅ Đã xuất hết
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-400/25 border border-amber-300/40 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                          ⏳ Sẵn sàng dệt
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-white">
                      {String(k.ten_vt || k.sku).replace(/^Sợi\s+Sợi\s+/i, "Sợi ")}
                    </div>
                    {k.don_gia ? (
                      <div className="text-xs text-teal-200/90">
                        Giá bình quân: <b className="text-white">{Math.round(k.don_gia).toLocaleString("vi-VN")}đ/{k.dvt || "kg"}</b>
                      </div>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-cyan-100">Tồn kho còn lại</span>
                      <span className="text-lg font-extrabold font-mono text-white">
                        {ton.toLocaleString("vi-VN")} <span className="text-xs font-semibold text-cyan-200">{k.dvt || "kg"}</span>
                      </span>
                    </div>
                    {!hetSoi && (
                      <button
                        type="button"
                        onClick={() => {
                          resetForm();
                          setShowForm(true);
                          setSelSoiSkus([k.sku]);
                          setSoKgXuat(String(ton));
                        }}
                        className="w-full rounded-xl bg-white/95 py-2 text-xs font-bold text-teal-900 hover:bg-white transition flex items-center justify-center gap-1.5"
                      >
                        <span>🏭</span>
                        <span>Tạo lệnh dệt từ lô này</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </EntityCardGrid>
        )}
      </div>

      {viewLenh && (
        <TongChiTietLenhNhuomModal
          lenh={viewLenh}
          maus={mauMap[viewLenh.id] || []}
          nccList={_nccList}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function KhsxVaiCanDetPanel({
  khoVai,
  onPickColor,
}: {
  khoVai: KhoItem[];
  onPickColor: (mau: string, soCay: number) => void;
}) {
  const [rows, setRows] = useState<GomTheoMau[]>([]);
  const [loading, setLoading] = useState(true);

  const loadKhsx = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchKeHoach30Ngay();
      setRows(gomTheoMau(items));
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKhsx();
    const onChanged = () => void loadKhsx();
    window.addEventListener(KE_HOACH_30_NGAY_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(KE_HOACH_30_NGAY_CHANGED_EVENT, onChanged);
  }, [loadKhsx]);

  const enriched = useMemo(() => {
    return rows.map((r) => {
      const norm = r.mau.trim().toLowerCase();
      const matchedKho = khoVai.filter((k) => {
        const t = String(k.ten_vt || "").toLowerCase();
        const s = String(k.sku || "").toLowerCase();
        return t === norm || s === norm || t.includes(norm) || norm.includes(t);
      });
      const tonKho = matchedKho.reduce((sum, k) => sum + (Number(k.ton_kho) || 0), 0);
      const kgMocCan = Math.round(r.vaiMocNhuom * 10) / 10;
      const cayCan = Math.ceil(kgMocCan / 20);
      const thieuKg = Math.max(0, Math.round((kgMocCan - tonKho) * 10) / 10);
      const cayThieu = thieuKg > 0 ? Math.ceil(thieuKg / 20) : 0;
      return { ...r, tonKho, kgMocCan, cayCan, thieuKg, cayThieu };
    }).sort((a, b) => b.thieuKg - a.thieuKg);
  }, [rows, khoVai]);

  const tongThieuKg = Math.round(enriched.reduce((s, r) => s + r.thieuKg, 0) * 10) / 10;
  const soMauThieu = enriched.filter((r) => r.thieuKg > 0).length;

  return (
    <div className="rounded-2xl border border-teal-200 bg-teal-50/30 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-teal-800">
            📋 Nhu cầu vải từ Kế hoạch sản xuất ({enriched.length} màu)
          </h3>
          <p className="text-[11px] text-slate-500">
            Tự đồng bộ từ bảng Kế hoạch SX (quy đổi 20 kg / cây) · Đối soát tồn kho vải hiện tại
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {soMauThieu > 0 ? (
            <span className="rounded-full bg-rose-100 px-2.5 py-1 font-bold text-rose-700">
              Thiếu {soMauThieu} màu ({tongThieuKg.toLocaleString("vi-VN")} kg)
            </span>
          ) : enriched.length > 0 ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-700">
              ✅ Đủ vải trong kho
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void loadKhsx()}
            className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 font-bold text-teal-700 hover:bg-teal-50"
          >
            ↻ Cập nhật KHSX
          </button>
        </div>
      </div>

      {loading ? (
        <p className="py-4 text-center text-xs text-slate-400">Đang đồng bộ từ Kế hoạch sản xuất...</p>
      ) : enriched.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-400">Chưa có dữ liệu màu vải từ Kế hoạch sản xuất.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                <th className="px-3 py-2">Màu vải (KHSX)</th>
                <th className="px-3 py-2 text-right">Vải TP cần</th>
                <th className="px-3 py-2 text-right">Vải mộc cần dệt</th>
                <th className="px-3 py-2 text-right">Ước tính cây</th>
                <th className="px-3 py-2 text-right">Tồn kho hiện tại</th>
                <th className="px-3 py-2 text-right">Cần dệt thêm</th>
                <th className="px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {enriched.map((r) => (
                <tr key={r.mau} className="border-b border-slate-100 last:border-0 hover:bg-teal-50/40">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2 font-semibold text-slate-800">
                      <span
                        className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: guessHex(r.mau) }}
                      />
                      <span>{r.mau}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                    {(Math.round(r.tongVaiTP * 10) / 10).toLocaleString("vi-VN")} kg
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-violet-700 whitespace-nowrap">
                    {r.kgMocCan.toLocaleString("vi-VN")} kg
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-600 whitespace-nowrap">
                    ~{r.cayCan} cây
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-blue-700 whitespace-nowrap">
                    {(Math.round(r.tonKho * 10) / 10).toLocaleString("vi-VN")} kg
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {r.thieuKg > 0 ? (
                      <span className="font-mono font-bold text-rose-600">
                        {r.thieuKg.toLocaleString("vi-VN")} kg (~{r.cayThieu} cây)
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Đủ
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onPickColor(r.mau, r.cayThieu || r.cayCan)}
                      className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-50"
                    >
                      + Tạo lệnh dệt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DetMocDaDet({ user }: { user: any }) {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedRollIds, setExpandedRollIds] = useState<Record<string, boolean>>({});
  const [signingBatch, setSigningBatch] = useState<LenhDN[] | null>(null);
  const [nccNhuomId, setNccNhuomId] = useState("");
  const [tenXuongNhuom, setTenXuongNhuom] = useState("");
  const [nguoiGiao, setNguoiGiao] = useState("");
  const [nguoiNhan, setNguoiNhan] = useState("");
  const [ghiChuKy, setGhiChuKy] = useState("");
  const [anhPhieuXuatMoc, setAnhPhieuXuatMoc] = useState<UploadedFile[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [addingWaveCtx, setAddingWaveCtx] = useState<{
    skuLabel: string;
    tenSoi: string;
    soKgConLai: number;
    xuongDet: string;
    xuongNhuom: string;
  } | null>(null);
  const [waveKhoVai, setWaveKhoVai] = useState<KhoItem[]>([]);
  const [waveColors, setWaveColors] = useState<{ id: string; vaiSku: string; tenMau: string; soCayMoc: string }[]>([
    { id: "wc-1", vaiSku: "", tenMau: "", soCayMoc: "" },
  ]);
  const [waveSoKgThucTe, setWaveSoKgThucTe] = useState("");
  const [waveSoCayMoc, setWaveSoCayMoc] = useState("");
  const [waveXuongDet, setWaveXuongDet] = useState("");
  const [waveAnhPhieu, setWaveAnhPhieu] = useState<UploadedFile[]>([]);
  const [waveRolls, setWaveRolls] = useState<CayMocItem[]>([{ maCay: "M01", stt: 1, kg: 0 }]);
  const [waveAiLoading, setWaveAiLoading] = useState(false);
  const [waveAiNote, setWaveAiNote] = useState("");
  const [waveSaving, setWaveSaving] = useState(false);

  const openAddWaveModal = async (ctx: {
    skuLabel: string;
    tenSoi: string;
    soKgConLai: number;
    xuongDet: string;
    xuongNhuom: string;
  }) => {
    setAddingWaveCtx(ctx);
    setWaveColors([{ id: `wc-${Date.now()}`, vaiSku: "", tenMau: "", soCayMoc: "" }]);
    setWaveSoKgThucTe("");
    setWaveSoCayMoc("");
    setWaveXuongDet(ctx.xuongDet || "");
    setWaveAnhPhieu([]);
    setWaveRolls([{ maCay: "M01", stt: 1, kg: 0 }]);
    setWaveAiNote("");
    if (sb && waveKhoVai.length === 0) {
      const { data } = await sb.from("kho").select("*").ilike("loai", "%vai%").order("ten_vt");
      setWaveKhoVai(data || []);
    }
  };

  const docWavePhieuAI = async (fileArg?: UploadedFile) => {
    const img = fileArg || waveAnhPhieu.find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
    if (!img) {
      toast.error("Vui lòng úp ảnh phiếu cân mộc trước.");
      return;
    }
    setWaveAiLoading(true);
    setWaveAiNote("");
    const tid = toast.loading("✨ AI đang đọc phiếu cân mộc...");
    try {
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: img.dataUrl, prefix: "M" }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json?.error || "AI không đọc được phiếu cân", { id: tid });
        return;
      }
      const parsedRolls = Array.isArray(json.danhSachCay) ? json.danhSachCay : (Array.isArray(json.rolls) ? json.rolls : []);
      if (parsedRolls.length > 0) {
        const mapped = parsedRolls.map((r: any, idx: number) => ({
          maCay: r.maCay || `M${String(idx + 1).padStart(2, "0")}`,
          stt: idx + 1,
          kg: Number(r.kg) || 0,
        }));
        const sumKg = Math.round(mapped.reduce((s: number, r: any) => s + (Number(r.kg) || 0), 0) * 100) / 100;
        setWaveRolls(mapped);
        setWaveSoKgThucTe(String(sumKg));
        setWaveSoCayMoc(String(mapped.length));
        const warnText = json.canhBaoLech ? ` · ${json.canhBaoLech}` : "";
        setWaveAiNote(`AI đã đọc ${mapped.length} cây · Tổng ${sumKg.toLocaleString("vi-VN")} kg${warnText}`);
        toast.success(`✨ AI đã tự điền ${mapped.length} cây (${sumKg.toLocaleString("vi-VN")} kg)!`, { id: tid, duration: 5000 });
        if (json.canhBaoLech) toast.warning(json.canhBaoLech, { duration: 8000 });
      } else {
        toast.warning("AI chưa tìm thấy danh sách cây trong ảnh.", { id: tid });
      }
    } catch {
      toast.error("Không kết nối được API AI đọc phiếu", { id: tid });
    } finally {
      setWaveAiLoading(false);
    }
  };

  const handleSaveWaveOrder = async () => {
    if (!sb || !addingWaveCtx) return;
    const validColors = waveColors.filter((c) => c.tenMau.trim() !== "");
    if (validColors.length === 0) {
      toast.error("Vui lòng chọn hoặc nhập ít nhất 1 màu nhuộm");
      return;
    }
    const validRolls = waveRolls
      .map((r, idx) => ({
        maCay: (r.maCay || "").trim() || `M${String(idx + 1).padStart(2, "0")}`,
        stt: idx + 1,
        kg: Math.max(0, Number(r.kg) || 0),
      }))
      .filter((r) => r.kg > 0);
    const manualKg = Math.max(0, parseFloat(waveSoKgThucTe.replace(",", ".")) || 0);
    const manualCay = Math.max(0, parseInt(waveSoCayMoc, 10) || 0);
    const totalRollsKg = Math.round(validRolls.reduce((s, r) => s + r.kg, 0) * 100) / 100;
    const finalTotalKg = totalRollsKg > 0 ? totalRollsKg : manualKg;
    const finalTotalCay = validRolls.length > 0 ? validRolls.length : manualCay;
    if (finalTotalKg <= 0) {
      toast.error("Vui lòng nhập số kg vải mộc thực tế hoặc úp ảnh phiếu cân");
      return;
    }

    setWaveSaving(true);
    try {
      const now = new Date();
      const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
      let rollCursor = 0;
      let createdCount = 0;

      for (let i = 0; i < validColors.length; i++) {
        const c = validColors[i];
        const tenMau = c.tenMau.trim();
        const rand = String(Math.floor(100 + Math.random() * 899));
        const lenhId = `IDLSXV-${ymd}-${rand}`;

        let sliceRolls: CayMocItem[] = [];
        let colorKg = 0;
        let colorCay = 0;

        if (validRolls.length > 0) {
          const requestedCay = parseInt(c.soCayMoc, 10) || 0;
          const remainingRolls = validRolls.length - rollCursor;
          const takeCount =
            i === validColors.length - 1
              ? remainingRolls
              : requestedCay > 0
                ? Math.min(requestedCay, remainingRolls)
                : Math.max(1, Math.round(remainingRolls / (validColors.length - i)));
          sliceRolls = validRolls.slice(rollCursor, rollCursor + takeCount).map((r, idx) => ({
            ...r,
            stt: idx + 1,
            maCay: r.maCay.startsWith("M") ? `${rand}-C${String(idx + 1).padStart(2, "0")}` : r.maCay,
          }));
          rollCursor += takeCount;
          colorCay = sliceRolls.length;
          colorKg = Math.round(sliceRolls.reduce((s, r) => s + r.kg, 0) * 100) / 100;
        } else {
          const reqCay = parseInt(c.soCayMoc, 10) || 0;
          colorCay = validColors.length === 1 ? finalTotalCay : reqCay || Math.round(finalTotalCay / validColors.length);
          colorKg =
            validColors.length === 1
              ? finalTotalKg
              : finalTotalCay > 0 && colorCay > 0
                ? Math.round((finalTotalKg * (colorCay / finalTotalCay)) * 100) / 100
                : Math.round((finalTotalKg / validColors.length) * 100) / 100;
        }

        const { error: lErr } = await sb.from("lenh_det_nhuom").insert({
          id: lenhId,
          ma_lo_soi: addingWaveCtx.skuLabel,
          ten_soi: addingWaveCtx.tenSoi,
          so_kg_soi: 0,
          so_kg_det_thuc_te: colorKg,
          so_cay_moc: colorCay,
          mau_nhuom: tenMau,
          trang_thai: "Da_det",
          xuong_det: waveXuongDet.trim() || addingWaveCtx.xuongDet || null,
          xuong_nhuom: addingWaveCtx.xuongNhuom || null,
          ghi_chu: sliceRolls.length > 0 ? encodeCayMocMeta(sliceRolls) : "",
          ngay_tao: now.toISOString(),
          ngay_hoan_thanh_det: now.toISOString(),
        });
        if (lErr) {
          toast.error(`Lỗi tạo lệnh màu ${tenMau}: ${lErr.message}`);
          continue;
        }
        await sb.from("lenh_nhuom_mau").insert({
          lenh_id: lenhId,
          vai_sku: c.vaiSku || "",
          ten_mau: tenMau,
          so_cay_moc: colorCay,
          so_kg_moc: colorKg,
          don_gia_nhuom: 0,
          ghi_chu: guessHex(tenMau),
        });
        if (waveAnhPhieu.length > 0) {
          await saveVoucherFiles(lenhId, waveAnhPhieu);
        }
        createdCount += 1;
      }

      if (createdCount > 0) {
        toast.success(`✅ Đã tạo ${createdCount} lô mộc xuất mới (${finalTotalCay} cây · ${finalTotalKg.toLocaleString("vi-VN")} kg)!`);
        setAddingWaveCtx(null);
        await load();
      }
    } finally {
      setWaveSaving(false);
    }
  };

  const { list: _nccList } = useNhaCungCap();
  const nccNhuomList = useMemo(() => _nccList || [], [_nccList]);

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("lenh_det_nhuom").select("*")
      .in("trang_thai", ["Da_det", "Dang_nhuom", "Hoan_thanh"])
      .order("ngay_tao", { ascending: false }).limit(100);
    const ls: LenhDN[] = data || [];
    setLenhs(isHaiDuongUser(user) ? ls.filter(matchesHaiDuongLenh) : ls);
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
  const groupedBySku = useMemo(() => {
    const map = new Map<string, { skuKey: string; skuLabel: string; tenSoi: string; items: LenhDN[]; tongCay: number; tongKg: number; maus: Set<string> }>();
    for (const l of activeLenhs) {
      const skuRaw = String(l.ma_lo_soi || "").trim() || "KHAC";
      const skuKey = skuRaw.toUpperCase();
      const meta = parseCayMocMeta(l.ghi_chu);
      const cay = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
      const kg = Number(l.so_kg_det_thuc_te) || 0;
      const group = map.get(skuKey) || {
        skuKey,
        skuLabel: skuRaw,
        tenSoi: String(l.ten_soi || skuRaw).replace(/^Sợi\s+Sợi\s+/i, "Sợi "),
        items: [],
        tongCay: 0,
        tongKg: 0,
        maus: new Set<string>(),
      };
      group.items.push(l);
      group.tongCay += cay;
      group.tongKg = Math.round((group.tongKg + kg) * 100) / 100;
      if (l.mau_nhuom) {
        String(l.mau_nhuom).split(",").map((m) => m.trim()).filter(Boolean).forEach((m) => group.maus.add(m));
      }
      map.set(skuKey, group);
    }
    return Array.from(map.values());
  }, [activeLenhs]);
  const historyLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai !== "Da_det"), [lenhs]);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;

  const openSignModal = (items: LenhDN[]) => {
    if (items.length === 0) return;
    const first = items[0];
    setNccNhuomId(first.ncc_nhuom_id || "");
    setTenXuongNhuom(first.ten_ncc_nhuom || first.xuong_nhuom || "");
    setNguoiGiao(user?.name || user?.email || "");
    setNguoiNhan("");
    setGhiChuKy("");
    setAnhPhieuXuatMoc([]);
    setSigningBatch(items);
  };

  const xacNhanKyXuatMoc = async () => {
    if (!sb || !signingBatch || signingBatch.length === 0) return;
    if (!tenXuongNhuom.trim()) {
      toast.error("Vui lòng chọn hoặc nhập xưởng / NCC nhuộm");
      return;
    }
    if (!nguoiGiao.trim()) {
      toast.error("Vui lòng nhập tên người ký xuất mộc");
      return;
    }
    setSubmitting(true);
    const nowIso = new Date().toISOString();
    let okCount = 0;
    for (const lenh of signingBatch) {
      const meta = parseCayMocMeta(lenh.ghi_chu);
      const nextGhiChu = encodeCayMocMeta(meta.cay, meta.note, {
        nguoiGiao: nguoiGiao.trim(),
        nguoiNhan: nguoiNhan.trim() || tenXuongNhuom.trim(),
        thoiGian: nowIso,
        ghiChu: [
          ghiChuKy.trim(),
          anhPhieuXuatMoc.length > 0 ? `Đính kèm ${anhPhieuXuatMoc.length} ảnh phiếu xuất kho mộc` : "",
        ].filter(Boolean).join(" | "),
      });
      if (anhPhieuXuatMoc.length > 0 && typeof window !== "undefined") {
        try {
          await saveVoucherFiles(lenh.id, anhPhieuXuatMoc);
        } catch {
          // ignore quota error
        }
      }
      const { error } = await sb.from("lenh_det_nhuom").update({
        trang_thai: "Dang_nhuom",
        ngay_xuat_moc: nowIso,
        ncc_nhuom_id: nccNhuomId || lenh.ncc_nhuom_id || null,
        ten_ncc_nhuom: tenXuongNhuom.trim(),
        xuong_nhuom: tenXuongNhuom.trim(),
        ghi_chu: nextGhiChu,
      }).eq("id", lenh.id);
      if (!error) okCount += 1;
    }
    setSubmitting(false);
    if (okCount === 0) {
      toast.error("Không thể cập nhật ký xuất mộc. Vui lòng thử lại.");
      return;
    }
    toast.success(`Đã ký xuất mộc ${okCount} lô sang ${tenXuongNhuom.trim()} (đã chuyển sang Đang nhuộm)`);
    setSigningBatch(null);
    setSelectedIds([]);
    await load();
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-amber-700">🧶 Vải mộc đã dệt ({activeLenhs.length} lô)</h3>
          <p className="text-xs text-slate-400">Hiển thị mã số cây & kg từng cây · Chọn lô để ký xuất mộc cho bên nhuộm</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {groupedBySku.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const firstGrp = groupedBySku[0];
                const allForGrp = lenhs.filter((l) => (String(l.ma_lo_soi || "").trim().toUpperCase() || "KHAC") === firstGrp.skuKey);
                const tongSoiXuat = allForGrp.reduce((s, x) => s + (Number(x.so_kg_soi) || 0), 0);
                const tongMoc = allForGrp.reduce((s, x) => s + (Number(x.so_kg_det_thuc_te) || 0), 0);
                const conLai = Math.max(0, Math.round((tongSoiXuat - tongMoc) * 100) / 100);
                void openAddWaveModal({
                  skuLabel: firstGrp.skuLabel,
                  tenSoi: firstGrp.tenSoi,
                  soKgConLai: conLai,
                  xuongDet: String(allForGrp[0]?.xuong_det || ""),
                  xuongNhuom: String(allForGrp[0]?.xuong_nhuom || ""),
                });
              }}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:opacity-95 shadow-sm transition cursor-pointer"
            >
              + Thêm lô mộc xuất
            </button>
          )}
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => openSignModal(activeLenhs.filter((l) => selectedIds.includes(l.id)))}
              className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 shadow-sm transition"
            >
              ✍️ Ký xuất {selectedIds.length} lô đã chọn cho nhuộm
            </button>
          )}
        </div>
      </div>

      {groupedBySku.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có vải mộc. Xác nhận xuất sợi ở tab Kế hoạch dệt để lưu vào đây.</p>
      ) : (
        <div className="space-y-4">
          {groupedBySku.map((grp) => {
            const groupIds = grp.items.map((x) => x.id);
            const allChecked = groupIds.every((id) => selectedIds.includes(id));
            const someChecked = groupIds.some((id) => selectedIds.includes(id));
            const toggleGroup = (check: boolean) => {
              setSelectedIds((prev) => {
                if (check) return Array.from(new Set([...prev, ...groupIds]));
                return prev.filter((id) => !groupIds.includes(id));
              });
            };
            const daXuatItems = historyLenhs.filter(
              (h) => String(h.ma_lo_soi || "").trim().toUpperCase() === grp.skuKey
            );
            const allRounds = [...grp.items, ...daXuatItems].sort((a, b) => {
              const ta = new Date(a.ngay_tao || 0).getTime();
              const tb = new Date(b.ngay_tao || 0).getTime();
              if (ta !== tb) return ta - tb;
              return String(a.id).localeCompare(String(b.id));
            });
            const tongDaXuatKg = Math.round(
              daXuatItems.reduce((s, h) => s + (Number(h.so_kg_det_thuc_te) || 0), 0) * 100
            ) / 100;
            const tongDaXuatCay = daXuatItems.reduce((s, h) => {
              const m = parseCayMocMeta(h.ghi_chu);
              return s + (m.cay.length > 0 ? m.cay.length : (Number(h.so_cay_moc) || 0));
            }, 0);
            const tongTatCaKg = Math.round((grp.tongKg + tongDaXuatKg) * 100) / 100;
            const tongTatCaCay = grp.tongCay + tongDaXuatCay;
            const tongKgSoiDaXuat = Math.round(
              allRounds.reduce((s, x) => s + (Number(x.so_kg_soi) || 0), 0) * 100
            ) / 100;
            const soKgSoiConLai = Math.max(0, Math.round((tongKgSoiDaXuat - tongTatCaKg) * 100) / 100);
            const haoHutKg = tongKgSoiDaXuat > 0 ? Math.round((tongKgSoiDaXuat - tongTatCaKg) * 100) / 100 : null;
            const haoHutPt = tongKgSoiDaXuat > 0 && haoHutKg !== null ? (haoHutKg / tongKgSoiDaXuat) * 100 : null;
            let isSkuCompleted = false;
            if (typeof window !== "undefined") {
              try {
                const raw = localStorage.getItem("mimin_completed_soi_skus");
                const arr: string[] = raw ? JSON.parse(raw) : [];
                isSkuCompleted = arr.some((s) => String(s).trim().toUpperCase() === grp.skuKey);
              } catch { /* ignore */ }
            }
            const showHaoHut = haoHutKg !== null && haoHutPt !== null && (soKgSoiConLai <= 0.01 || isSkuCompleted);
            const allMaus = new Set<string>(Array.from(grp.maus));
            for (const h of daXuatItems) {
              if (h.mau_nhuom) {
                String(h.mau_nhuom).split(",").map((m) => m.trim()).filter(Boolean).forEach((m) => allMaus.add(m));
              }
            }
            return (
              <div
                key={grp.skuKey}
                className={`rounded-2xl border-2 overflow-hidden shadow-xs transition-all ${allChecked ? "border-rose-400 bg-rose-50/20" : "border-violet-200 bg-white"}`}
              >
                {/* Header tổng hợp theo mã sợi */}
                <div className="bg-gradient-to-r from-violet-50 via-white to-rose-50 px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      ref={(el) => { if (el) el.indeterminate = !allChecked && someChecked; }}
                      onChange={(e) => toggleGroup(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 accent-rose-600 cursor-pointer shrink-0"
                      title="Chọn tất cả các lô màu của mã sợi này"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-black text-violet-800">{grp.skuLabel}</span>
                        <span className="text-sm font-bold text-slate-800 truncate">{grp.tenSoi}</span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-700">
                          {allRounds.length} đợt ({allMaus.size} màu)
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                        <span className="font-bold text-slate-700">
                          Tổng sợi đã xuất: <b className="text-sm font-black text-indigo-800 tabular-nums">{tongKgSoiDaXuat.toLocaleString("vi-VN")} kg</b>
                        </span>
                        <span className="font-bold text-violet-800">
                          | Đã ra mộc: <b className="text-sm font-black tabular-nums">{tongTatCaKg.toLocaleString("vi-VN")} kg</b> · {tongTatCaCay} cây
                        </span>
                        <span className="font-bold text-rose-700">
                          | Chưa xuất nhuộm: <b>{grp.tongKg.toLocaleString("vi-VN")} kg</b> ({grp.tongCay} cây)
                        </span>
                        {daXuatItems.length > 0 && (
                          <span className="font-bold text-emerald-700">
                            | Đã xuất nhuộm: <b>{tongDaXuatKg.toLocaleString("vi-VN")} kg</b> ({tongDaXuatCay} cây)
                          </span>
                        )}
                        {soKgSoiConLai > 0.01 && !isSkuCompleted && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
                            ⏳ Sợi còn lại: <span className="tabular-nums">{soKgSoiConLai.toLocaleString("vi-VN")} kg</span>
                          </span>
                        )}
                        {showHaoHut && haoHutKg !== null && haoHutPt !== null && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold border ${haoHutPt > 10
                              ? "bg-rose-100 text-rose-700 border-rose-300"
                              : haoHutPt > 5
                                ? "bg-amber-100 text-amber-800 border-amber-300"
                                : "bg-emerald-100 text-emerald-700 border-emerald-300"
                              }`}
                          >
                            Hao hụt dệt: {haoHutKg.toLocaleString("vi-VN")} kg ({haoHutPt.toFixed(1)}%)
                          </span>
                        )}
                      </div>
                      {/* Chi tiết từng lần xuất (Lần 1, Lần 2...) */}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {allRounds.map((r, idx) => {
                          const rm = parseCayMocMeta(r.ghi_chu);
                          const rCay = rm.cay.length > 0 ? rm.cay.length : (Number(r.so_cay_moc) || 0);
                          const rKg = Number(r.so_kg_det_thuc_te) || 0;
                          const rColor = r.mau_nhuom || "Chưa rõ màu";
                          const isExported = r.trang_thai !== "Da_det";
                          return (
                            <span
                              key={r.id}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${isExported
                                ? "border-emerald-200 bg-emerald-50/80 text-emerald-800"
                                : "border-violet-200 bg-white text-slate-700"
                                }`}
                              title={`Mã lệnh: ${r.id}`}
                            >
                              <b className="text-violet-800">Lần {idx + 1}</b>
                              <span className="text-slate-500">({rColor}):</span>
                              <b className="tabular-nums text-slate-900">{rKg.toLocaleString("vi-VN")} kg</b>
                              <span className="text-slate-500">· {rCay} cây</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const firstRound = allRounds[0];
                        void openAddWaveModal({
                          skuLabel: grp.skuLabel,
                          tenSoi: grp.tenSoi,
                          soKgConLai: soKgSoiConLai,
                          xuongDet: String(firstRound?.xuong_det || ""),
                          xuongNhuom: String(firstRound?.xuong_nhuom || ""),
                        });
                      }}
                      className="rounded-xl bg-gradient-to-r from-violet-600 to-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:opacity-95 shadow-sm transition whitespace-nowrap cursor-pointer"
                    >
                      + Thêm lệnh dệt xuất mộc
                      {soKgSoiConLai > 0.01 ? ` (${soKgSoiConLai.toLocaleString("vi-VN")} kg còn lại)` : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => openSignModal(grp.items)}
                      className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 shadow-sm transition whitespace-nowrap"
                    >
                      ✍️ Ký xuất chưa giao ({grp.tongCay} cây · {grp.tongKg.toLocaleString("vi-VN")} kg)
                    </button>
                  </div>
                </div>

                {/* Các đợt cùng mã sợi đã xuất & đang nhuộm / hoàn thành — hiển thị đầy đủ mã số cây giống phần chưa xuất */}
                {daXuatItems.length > 0 && (
                  <div className="bg-rose-50/40 border-b border-rose-200/70 p-3 space-y-2.5">
                    <div className="text-xs font-bold text-rose-800">
                      🎨 Mộc đã xuất &amp; đang nhuộm ({daXuatItems.length} đợt · {tongDaXuatCay} cây · {tongDaXuatKg.toLocaleString("vi-VN")} kg)
                    </div>
                    {daXuatItems.map((h) => {
                      const m = parseCayMocMeta(h.ghi_chu);
                      const isExp = Boolean(expandedRollIds[h.id]);
                      const visRolls = isExp ? m.cay : m.cay.slice(0, 12);
                      const cayCount = m.cay.length > 0 ? m.cay.length : (Number(h.so_cay_moc) || 0);
                      const kgSum = m.cay.length > 0
                        ? Math.round(m.cay.reduce((s, c) => s + (c.kg || 0), 0) * 100) / 100
                        : (Number(h.so_kg_det_thuc_te) || 0);
                      return (
                        <div key={h.id} className="rounded-xl border border-rose-200 bg-white p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">{h.id}</span>
                              <span className="font-bold text-slate-800">{h.mau_nhuom || "—"}</span>
                              <Badge status={h.trang_thai} />
                              {h.ten_ncc_nhuom && (
                                <span className="text-[11px] text-slate-500">· Nhuộm: <b className="text-slate-700">{h.ten_ncc_nhuom}</b></span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                ✅ Đã xuất
                              </span>
                              <button
                                type="button"
                                onClick={() => setViewing(h.id)}
                                className="rounded border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                              >
                                Xem
                              </button>
                              <button
                                type="button"
                                onClick={() => inPhieuXuatMoc(h, nccNhuomList)}
                                className="rounded border border-violet-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-50"
                              >
                                🖨 In phiếu xuất mộc
                              </button>
                            </div>
                          </div>
                          {m.cay.length > 0 && (
                            <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-2.5 space-y-1.5">
                              <div className="flex items-center justify-between text-[11px] font-bold text-rose-800">
                                <span>📦 Chi tiết {cayCount} cây · Tổng {kgSum.toLocaleString("vi-VN")} kg</span>
                                {m.cay.length > 12 && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedRollIds((p) => ({ ...p, [h.id]: !isExp }))}
                                    className="text-rose-700 underline hover:text-rose-900"
                                  >
                                    {isExp ? "Thu gọn" : `Xem hết ${m.cay.length} cây`}
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                                {visRolls.map((c, i) => (
                                  <span
                                    key={`${h.id}-hist-${c.maCay}-${i}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-mono"
                                  >
                                    <b className="text-rose-700">{c.maCay}</b>
                                    <span className="text-slate-600">{c.kg.toLocaleString("vi-VN")} kg</span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Danh sách từng màu / từng lần xuất mộc nằm chung trong thẻ */}
                <div className="divide-y divide-slate-100 p-3 space-y-3">
                  {grp.items.map((lenh) => {
                    const meta = parseCayMocMeta(lenh.ghi_chu);
                    const checked = selectedIds.includes(lenh.id);
                    const isExpanded = Boolean(expandedRollIds[lenh.id]);
                    const visibleRolls = isExpanded ? meta.cay : meta.cay.slice(0, 12);
                    const maus = mauMap[lenh.id] || [];
                    return (
                      <div
                        key={lenh.id}
                        className={`rounded-xl border p-3 transition-all ${checked ? "border-rose-300 bg-rose-50/30" : "border-slate-200 bg-slate-50/40"}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, lenh.id] : prev.filter((id) => id !== lenh.id)
                              )
                            }
                            className="mt-1 h-4 w-4 rounded border-slate-300 accent-rose-600 cursor-pointer"
                            title="Chọn riêng lô màu này để xuất mộc cho nhuộm"
                          />
                          <div className="flex-1 min-w-0">
                            <LenhRow
                              lenh={lenh}
                              maus={maus}
                              onView={() => setViewing(lenh.id)}
                              onPrint={() => inPhieuXuatMoc(lenh, nccNhuomList)}
                              printLabel="🖨 In phiếu xuất mộc"
                            >
                              {meta.cay.length > 0 && (
                                <div className="mt-2 rounded-xl border border-violet-100 bg-white p-2.5 space-y-1.5">
                                  <div className="flex items-center justify-between text-[11px] font-bold text-violet-800">
                                    <span>
                                      📦 Chi tiết {meta.cay.length} cây · Tổng{" "}
                                      {(Math.round(meta.cay.reduce((s, c) => s + (c.kg || 0), 0) * 100) / 100).toLocaleString("vi-VN")} kg
                                    </span>
                                    {meta.cay.length > 12 && (
                                      <button
                                        type="button"
                                        onClick={() => setExpandedRollIds((p) => ({ ...p, [lenh.id]: !isExpanded }))}
                                        className="text-violet-700 underline hover:text-violet-900"
                                      >
                                        {isExpanded ? "Thu gọn" : `Xem hết ${meta.cay.length} cây`}
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                                    {visibleRolls.map((c, i) => (
                                      <span
                                        key={`${lenh.id}-${c.maCay}-${i}`}
                                        className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50/60 px-2 py-0.5 text-[11px] font-mono"
                                      >
                                        <b className="text-violet-700">{c.maCay}</b>
                                        <span className="text-slate-600">{c.kg.toLocaleString("vi-VN")} kg</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-0.5">
                                  Đã dệt (Mộc) · Chưa nhận mộc
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openSignModal([lenh])}
                                  className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 transition"
                                >
                                  ✍️ Ký xác nhận xuất mộc
                                </button>
                              </div>
                            </LenhRow>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewLenh && (
        <TongChiTietLenhNhuomModal
          lenh={viewLenh}
          maus={mauMap[viewLenh.id] || []}
          nccList={_nccList}
          onClose={() => setViewing(null)}
        />
      )}

      {signingBatch && signingBatch.length > 0 && (
        <LenhDetailModal
          title={`✍️ Ký xuất mộc cho bên nhuộm (${signingBatch.length} lô)`}
          onClose={() => setSigningBatch(null)}
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
              {signingBatch.map((lenh) => {
                const meta = parseCayMocMeta(lenh.ghi_chu);
                return (
                  <div key={lenh.id} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-violet-700">{lenh.id}</span>
                      <span className="font-bold text-slate-800">{lenh.mau_nhuom || "Chưa chọn màu"}</span>
                      <span className="font-semibold text-blue-700">
                        {meta.cay.length || lenh.so_cay_moc || 0} cây · {(lenh.so_kg_det_thuc_te || 0).toLocaleString("vi-VN")} kg
                      </span>
                    </div>
                    {meta.cay.length > 0 && (
                      <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto pt-1 border-t border-slate-100">
                        {meta.cay.map((c, i) => (
                          <span
                            key={`${lenh.id}-sign-${c.maCay}-${i}`}
                            className="inline-flex items-center gap-1 rounded bg-violet-50 border border-violet-200 px-1.5 py-0.5 text-[10px] font-mono"
                          >
                            <b className="text-violet-700">{c.maCay}</b>
                            <span>{c.kg}kg</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="font-medium text-slate-700">
                Chọn xưởng / NCC nhuộm
                <select
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:outline-none"
                  value={nccNhuomId}
                  onChange={(e) => {
                    const ncc = nccNhuomList.find((n: any) => n.id === e.target.value) as any;
                    setNccNhuomId(e.target.value);
                    setTenXuongNhuom(ncc?.ten_ncc || ncc?.ten || "");
                  }}
                >
                  <option value="">— Chọn NCC nhuộm —</option>
                  {nccNhuomList.map((n: any) => (
                    <option key={n.id} value={n.id}>{n.ten_ncc || n.ten} ({n.ma_ncc})</option>
                  ))}
                </select>
              </label>
              <label className="font-medium text-slate-700">
                Tên xưởng nhuộm *
                <input
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-rose-400 focus:outline-none"
                  placeholder="Nhập tên xưởng nhuộm..."
                  value={tenXuongNhuom}
                  onChange={(e) => setTenXuongNhuom(e.target.value)}
                />
              </label>
              <label className="font-medium text-slate-700">
                Người ký xuất mộc (bên giao) *
                <input
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-rose-400 focus:outline-none"
                  placeholder="Tên người ký giao..."
                  value={nguoiGiao}
                  onChange={(e) => setNguoiGiao(e.target.value)}
                />
              </label>
              <label className="font-medium text-slate-700">
                Người ký nhận (bên nhuộm)
                <input
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-rose-400 focus:outline-none"
                  placeholder="Tên người nhận..."
                  value={nguoiNhan}
                  onChange={(e) => setNguoiNhan(e.target.value)}
                />
              </label>
            </div>
            <label className="block text-sm font-medium text-slate-700">
              Ghi chú bàn giao
              <input
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-rose-400 focus:outline-none"
                placeholder="Ghi chú biển số xe, hẹn trả màu..."
                value={ghiChuKy}
                onChange={(e) => setGhiChuKy(e.target.value)}
              />
            </label>
            <ChungTuUploaderCompact
              files={anhPhieuXuatMoc}
              onChange={setAnhPhieuXuatMoc}
              title="Ảnh phiếu xuất kho mộc"
              subTitle="Chụp / kéo thả / dán ảnh (Ctrl+V) phiếu xuất kho mộc gửi xưởng nhuộm"
              themeColor="rose"
            />
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSigningBatch(null)}
                className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void xacNhanKyXuatMoc()}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {submitting ? "Đang lưu..." : "✓ Ký xác nhận xuất mộc cho nhuộm"}
              </button>
            </div>
          </div>
        </LenhDetailModal>
      )}
      {addingWaveCtx && (
        <div
          className="fixed inset-0 z-[10100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setAddingWaveCtx(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="space-y-1 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-black text-violet-700 bg-violet-50 border border-violet-200 px-2.5 py-0.5 rounded-md">
                    {addingWaveCtx.skuLabel}
                  </span>
                  <span className="text-xs font-bold text-slate-800">{addingWaveCtx.tenSoi}</span>
                  {addingWaveCtx.soKgConLai > 0.01 && (
                    <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
                      ⏳ Còn lại: {addingWaveCtx.soKgConLai.toLocaleString("vi-VN")} kg
                    </span>
                  )}
                </div>
                <h3 className="text-base font-black text-slate-900">
                  + Thêm lô mộc xuất (xuất số mộc còn lại)
                </h3>
                {groupedBySku.length > 1 && (
                  <select
                    value={addingWaveCtx.skuLabel}
                    onChange={(e) => {
                      const picked = groupedBySku.find((g) => g.skuLabel === e.target.value);
                      if (!picked) return;
                      const allForGrp = lenhs.filter((l) => (String(l.ma_lo_soi || "").trim().toUpperCase() || "KHAC") === picked.skuKey);
                      const tongSoiXuat = allForGrp.reduce((s, x) => s + (Number(x.so_kg_soi) || 0), 0);
                      const tongMoc = allForGrp.reduce((s, x) => s + (Number(x.so_kg_det_thuc_te) || 0), 0);
                      const conLai = Math.max(0, Math.round((tongSoiXuat - tongMoc) * 100) / 100);
                      setAddingWaveCtx({
                        skuLabel: picked.skuLabel,
                        tenSoi: picked.tenSoi,
                        soKgConLai: conLai,
                        xuongDet: String(allForGrp[0]?.xuong_det || ""),
                        xuongNhuom: String(allForGrp[0]?.xuong_nhuom || ""),
                      });
                      setWaveXuongDet(String(allForGrp[0]?.xuong_det || ""));
                    }}
                    className="mt-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
                  >
                    {groupedBySku.map((g) => (
                      <option key={g.skuKey} value={g.skuLabel}>
                        {g.skuLabel} — {g.tenSoi}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAddingWaveCtx(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-50"
              >
                ✕
              </button>
            </div>

            {/* Chi tiết dệt + Ảnh phiếu cân từng cây mộc (AI tự nhập) */}
            <div className="rounded-xl border border-violet-200 bg-violet-50/30 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-violet-900">Chi tiết dệt · Ảnh phiếu cân từng cây mộc (AI tự nhập)</div>
                <button
                  type="button"
                  disabled={waveAiLoading}
                  onClick={() => void docWavePhieuAI()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  {waveAiLoading ? "⏳ Đang đọc phiếu..." : "✨ AI đọc phiếu cân / số cây"}
                </button>
              </div>
              <ChungTuUploaderCompact
                files={waveAnhPhieu}
                onChange={(nextFiles) => {
                  const added = nextFiles.filter((f) => !waveAnhPhieu.some((prev) => prev.id === f.id));
                  setWaveAnhPhieu(nextFiles);
                  const firstImg = added.find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
                  if (firstImg) void docWavePhieuAI(firstImg);
                }}
                title="Ảnh phiếu cân từng cây mộc (AI tự nhập)"
                subTitle="Kéo thả / chụp / dán ảnh (Ctrl+V) bảng kê số kg từng cây — AI tự đếm số cây & cộng tổng kg"
                themeColor="violet"
                compact
              />
              {waveAiNote && <div className="text-xs font-bold text-violet-700">{waveAiNote}</div>}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="font-bold text-slate-700">Số kg vải mộc thực tế *</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={waveSoKgThucTe}
                    onChange={(e) => setWaveSoKgThucTe(e.target.value)}
                    placeholder="VD: 595.1"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-bold focus:border-violet-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Số cây mộc</span>
                  <input
                    type="number"
                    min="0"
                    value={waveSoCayMoc}
                    onChange={(e) => setWaveSoCayMoc(e.target.value)}
                    placeholder="VD: 28"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-violet-50/40 px-3 py-2 text-xs font-mono font-bold focus:border-violet-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Xưởng gia công dệt</span>
                  <input
                    type="text"
                    value={waveXuongDet}
                    onChange={(e) => setWaveXuongDet(e.target.value)}
                    placeholder="Tên xưởng dệt..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold focus:border-violet-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-900">
                Thành phần sợi: 96% Polyester · 4% Spandex
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-800">
                    Danh sách cây mộc ({waveRolls.filter((r) => (Number(r.kg) || 0) > 0).length} cây ·{" "}
                    <span className="text-teal-700 font-mono">
                      {(Math.round(waveRolls.reduce((s, r) => s + (Number(r.kg) || 0), 0) * 100) / 100).toLocaleString("vi-VN")} kg
                    </span>)
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setWaveRolls((p) => [
                        ...p,
                        { maCay: `M${String(p.length + 1).padStart(2, "0")}`, stt: p.length + 1, kg: 0 },
                      ])
                    }
                    className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50 cursor-pointer"
                  >
                    + Thêm cây
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                  {waveRolls.map((r, idx) => (
                    <div
                      key={`wave-roll-${idx}`}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-1"
                    >
                      <input
                        type="text"
                        value={r.maCay}
                        onChange={(e) =>
                          setWaveRolls((p) => p.map((item, i) => (i === idx ? { ...item, maCay: e.target.value } : item)))
                        }
                        className="w-14 shrink-0 rounded bg-violet-50 border border-violet-200 px-1 py-0.5 text-center font-mono text-[11px] font-bold text-violet-800"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={r.kg || ""}
                        onChange={(e) => {
                          const kg = Math.max(0, parseFloat(e.target.value) || 0);
                          setWaveRolls((p) => p.map((item, i) => (i === idx ? { ...item, kg } : item)));
                        }}
                        placeholder="kg"
                        className="w-full min-w-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-xs font-bold text-slate-900 focus:border-teal-400 focus:outline-none"
                      />
                      {waveRolls.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setWaveRolls((p) => p.filter((_, i) => i !== idx))}
                          className="text-rose-500 hover:text-rose-700 font-bold px-1 cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Màu nhuộm (+ Thêm màu) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-bold text-violet-900">Màu nhuộm</div>
                <button
                  type="button"
                  onClick={() =>
                    setWaveColors((p) => [...p, { id: `wc-${Date.now()}-${p.length}`, vaiSku: "", tenMau: "", soCayMoc: "" }])
                  }
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  + Thêm màu
                </button>
              </div>
              <div className="space-y-2">
                {waveColors.map((c, idx) => (
                  <div key={c.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 space-y-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-7 w-7 rounded-lg border border-slate-300 shrink-0"
                        style={{ backgroundColor: guessHex(c.tenMau) }}
                      />
                      <input
                        type="text"
                        value={c.tenMau}
                        onChange={(e) =>
                          setWaveColors((p) => p.map((item, i) => (i === idx ? { ...item, tenMau: e.target.value } : item)))
                        }
                        placeholder="Tên màu: Trắng, Đen CM 030, Cỏ Úa 044..."
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold focus:border-violet-500 focus:outline-none"
                      />
                      {waveColors.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setWaveColors((p) => p.filter((_, i) => i !== idx))}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-bold text-rose-600 hover:bg-rose-100 cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={c.vaiSku}
                        onChange={(e) => {
                          const nextSku = e.target.value;
                          const picked = waveKhoVai.find((v) => v.sku === nextSku);
                          setWaveColors((p) =>
                            p.map((item, i) =>
                              i === idx
                                ? { ...item, vaiSku: nextSku, tenMau: picked ? (picked.mau_sac || picked.ten_vt || item.tenMau) : item.tenMau }
                                : item
                            )
                          );
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold focus:border-violet-500 focus:outline-none"
                      >
                        <option value="">— Mã vải TP —</option>
                        {waveKhoVai.map((v) => (
                          <option key={v.sku} value={v.sku}>
                            {v.sku} — {v.mau_sac || v.ten_vt}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="0"
                        value={c.soCayMoc}
                        onChange={(e) =>
                          setWaveColors((p) => p.map((item, i) => (i === idx ? { ...item, soCayMoc: e.target.value } : item)))
                        }
                        placeholder="Số cây mộc (tuỳ chọn)"
                        className="w-full rounded-lg border border-slate-300 bg-violet-50/40 px-3 py-1.5 text-xs font-mono font-bold focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAddingWaveCtx(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={waveSaving}
                onClick={() => void handleSaveWaveOrder()}
                className="rounded-xl bg-teal-600 px-5 py-2 font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                {waveSaving ? "Đang lưu..." : "✓ Lưu lô mộc xuất"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetMocHoanThanhTab({ user }: { user?: any }) {
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("lenh_det_nhuom").select("*")
      .in("trang_thai", ["Dang_nhuom", "Hoan_thanh"])
      .order("ngay_tao", { ascending: false }).limit(200);
    const ls: LenhDN[] = data || [];
    setLenhs(isHaiDuongUser(user) ? ls.filter(matchesHaiDuongLenh) : ls);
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

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-200/90 bg-white p-4 shadow-sm space-y-3">
        <h3 className="font-bold text-emerald-800">✅ Mã sợi đã dệt xong hoàn thành / chuyển sang nhuộm ({lenhs.length} lệnh)</h3>
        {lenhs.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">Chưa có lệnh nào đã hoàn thành hoặc chuyển sang nhuộm.</p>
        ) : (
          <LichSuLenh lenhs={lenhs} mauMap={mauMap} congNoMap={congNoMap} onRefresh={load} viewOnly />
        )}
      </div>
      <MaSoiDangDetTab mode="completed" />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. NHUỘM VẢI PANEL
// ═══════════════════════════════════════════════════════════════════════════════
function NhuomPanel({
  user,
  counts,
  controlledSub,
  onSubChange,
  hideSubTabs,
}: {
  user: any;
  counts?: FlowTabCounts["nhuom"];
  controlledSub?: NhuomSubTab;
  onSubChange?: (s: NhuomSubTab) => void;
  hideSubTabs?: boolean;
}) {
  const [internalSub, setInternalSub] = useState<NhuomSubTab>("danhmucmau");
  const sub = controlledSub ?? internalSub;
  const setSub = (next: NhuomSubTab) => {
    setInternalSub(next);
    onSubChange?.(next);
  };
  return (
    <div>
      {!hideSubTabs && (
        <SubTabs
          scopeKey="nhuom"
          tabs={NHUOM_SUB_TABS.map((t) => ({
            ...t,
            badge: t.k === "danhmucmau" ? 0 : (counts?.[t.k as keyof FlowTabCounts["nhuom"]] ?? 0),
          }))}
          active={sub} onSelect={setSub} activeClass="text-rose-700"
        />
      )}
      {sub === "danhmucmau" && <NhuomDanhMucMauVaiTab />}
      {sub === "masoinhuom" && <MaSoiDangNhuomTab />}
      {sub === "dangnhuom" && <NhuomDangNhuom user={user} />}
      {sub === "xuatgiao" && <NhuomXuatKhoGiaoHangTab />}
      {sub === "hoanthanh" && <LenhHoanThanh user={user} />}
      {sub === "loinhuom" && <KhoVaiLoi loai="VaiLoiNhuom" title="Danh sách lỗi nhuộm" color="orange" />}
      {sub === "congnonhuom" && <CongNoKhauTab khau="nhuom" />}
    </div>
  );
}

const DEFAULT_VAI_COLOR_CODES: Record<string, { maMau: string; maMauPTN: string; phanLoai: "POLOMIMIN" | "MAN PJ" }> = {
  "VAI-01": { maMau: "GSA-D0-WH-0-01-00-0008", maMauPTN: "D0-WH-0-01-00-0008", phanLoai: "POLOMIMIN" },
  "VAI-02": { maMau: "MVA-D0-GY-0-01-00-0129", maMauPTN: "D0-GY-0-01-00-0129", phanLoai: "MAN PJ" },
  "VAI-03": { maMau: "GSA-D0-YL-0-01-00-0013", maMauPTN: "D0-YL-0-01-00-0013", phanLoai: "POLOMIMIN" },
  "VAI-04": { maMau: "GSA-D0-YL-0-01-00-0005", maMauPTN: "D0-YL-0-01-00-0005", phanLoai: "POLOMIMIN" },
  "VAI-08": { maMau: "MVA-D0-GR-0-01-00-0066", maMauPTN: "D0-GR-0-01-00-0066", phanLoai: "MAN PJ" },
  "VAI-09": { maMau: "GSA-D0-GY-0-02-00-0018", maMauPTN: "D0-GY-0-02-00-0018", phanLoai: "POLOMIMIN" },
  "VAI-10": { maMau: "GSA-D0-GY-0-01-00-0017", maMauPTN: "D0-GY-0-01-00-0017", phanLoai: "POLOMIMIN" },
  "VAI-11": { maMau: "GSA-D0-BL-0-03-00-0017", maMauPTN: "D0-BL-0-03-00-0017", phanLoai: "POLOMIMIN" },
  "VAI-16": { maMau: "MVA-D0-BL-0-01-00-0117", maMauPTN: "D0-BL-0-01-00-0117", phanLoai: "MAN PJ" },
  "VAI-18": { maMau: "GSA-D0-BR-0-01-00-0016", maMauPTN: "D0-BR-0-01-00-0016", phanLoai: "POLOMIMIN" },
  "VAI-20": { maMau: "GSA-D0-GY-0-01-00-0019", maMauPTN: "D0-GY-0-01-00-0019", phanLoai: "POLOMIMIN" },
  "VAI-22": { maMau: "GSA-D0-BR-0-02-00-0017", maMauPTN: "D0-BR-0-02-00-0017", phanLoai: "POLOMIMIN" },
  "VAI-23": { maMau: "GSA-D0-GY-0-04-00-0035", maMauPTN: "D0-GY-0-04-00-0035", phanLoai: "POLOMIMIN" },
  "VAI-26": { maMau: "MVA-D0-BR-0-02-00-0069", maMauPTN: "D0-BR-0-02-00-0069", phanLoai: "MAN PJ" },
  "VAI-28": { maMau: "GSA-D0-WH-0-01-00-0011", maMauPTN: "D0-WH-0-01-00-0011", phanLoai: "POLOMIMIN" },
  "VAI-32": { maMau: "GSA-D0-YL-0-01-00-0019", maMauPTN: "D0-YL-0-01-00-0019", phanLoai: "POLOMIMIN" },
};

function mergeDefaultVaiColorCodes(
  saved: Record<string, { maMau?: string; maMauPTN?: string; phanLoai?: string }>
): Record<string, { maMau?: string; maMauPTN?: string; phanLoai?: string }> {
  const merged = { ...saved };
  for (const [sku, def] of Object.entries(DEFAULT_VAI_COLOR_CODES)) {
    const cur = merged[sku] || {};
    merged[sku] = {
      maMau: cur.maMau ? cur.maMau : def.maMau,
      maMauPTN: cur.maMauPTN ? cur.maMauPTN : def.maMauPTN,
      phanLoai: cur.phanLoai ? cur.phanLoai : def.phanLoai,
    };
  }
  for (const [sku, ex] of Object.entries(EXCEL_VAI_SPECS_26)) {
    const cur = merged[sku] || {};
    merged[sku] = {
      maMau: cur.maMau ? cur.maMau : ex.maMau,
      maMauPTN: cur.maMauPTN ? cur.maMauPTN : ex.maMauPTN,
      phanLoai: cur.phanLoai ? cur.phanLoai : ex.phanLoai,
    };
  }
  return merged;
}

function NhuomDanhMucMauVaiTab() {
  const [items, setItems] = useState<KhoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState<"all" | "POLOMIMIN" | "MAN PJ">("all");
  const [savingSku, setSavingSku] = useState<string | null>(null);
  const [isEditingColor, setIsEditingColor] = useState(false);
  const [swatchTick, setSwatchTick] = useState(0);
  const [zoomSwatchUrl, setZoomSwatchUrl] = useState<string | null>(null);

  const handleUploadVaiSwatch = async (sku: string, file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP)");
      return;
    }
    const dataUrl = await new Promise<string>((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxSide = 900;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext("2d");
        if (!ctx) { resolve(""); return; }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(""); };
      img.src = url;
    });
    if (!dataUrl) {
      toast.error("Không đọc được ảnh vải");
      return;
    }
    try {
      const raw = localStorage.getItem("mimin_kho_vai_images");
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      map[sku] = dataUrl;
      localStorage.setItem("mimin_kho_vai_images", JSON.stringify(map));
      setSwatchTick((t) => t + 1);
      toast.success(`✅ Đã cập nhật ảnh mẫu vải ${sku}`);
    } catch {
      toast.error("Bộ nhớ ảnh cục bộ đã đầy, không lưu được ảnh mới");
    }
  };

  const handleExportMauVaiExcel = () => {
    const rows = filtered.map((v, idx) => {
      const c = colorCodes[v.sku] || {};
      const spec = vaiSpecsMap[v.sku] || {};
      const ex = EXCEL_VAI_SPECS_26[v.sku];
      const giaMoi = Number(donGiaNhuomMap[v.sku] ?? ex?.giaNhuomMoi ?? v.don_gia ?? 0) || 0;
      const giaCu = Number(spec.giaNhuomCu ?? ex?.giaNhuomCu ?? giaMoi) || 0;
      return {
        "STT": idx + 1,
        "Mã vải": v.sku,
        "Tên vải": spec.tenVai || "Cá sấu poly",
        "Màu": v.mau_sac || v.ten_vt || "",
        "Mã màu (PTN)": c.maMauPTN || "",
        "Phân loại": getPhanLoai(v.sku),
        "Giá nhuộm cũ (đ/kg)": giaCu,
        "Giá nhuộm mới (đ/kg)": giaMoi,
        "Chênh lệch (đ/kg)": giaMoi - giaCu,
        "Loại hàng": spec.loaiVai || ex?.loaiVai || "Cá sấu Polyester 4 chiều",
        "Thành phần": spec.thanhPhan || ex?.thanhPhan || "Polyester 96% – Spandex 4%",
        "Khổ vải": spec.khoVaiThamChieu || ex?.khoVaiThamChieu || "184–185 cm (TK) – tham chiếu",
        "Ghi chú": spec.ghiChu ?? ex?.ghiChu ?? "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Danh muc mau vai");
    XLSX.writeFile(wb, `Danh-muc-ma-mau-vai-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success(`📊 Đã xuất file Excel (${rows.length} mã màu vải)`);
  };
  const [vaiSpecsMap, setVaiSpecsMap] = useState<Record<string, {
    tenVai?: string;
    giaNhuomCu?: string;
    loaiVai?: string;
    thanhPhan?: string;
    khoVaiThamChieu?: string;
    ghiChu?: string;
  }>>(() => {
    const defaults: Record<string, { tenVai?: string; giaNhuomCu?: string; loaiVai?: string; thanhPhan?: string; khoVaiThamChieu?: string; ghiChu?: string }> = {};
    for (const [sku, ex] of Object.entries(EXCEL_VAI_SPECS_26)) {
      defaults[sku] = {
        giaNhuomCu: String(ex.giaNhuomCu),
        loaiVai: ex.loaiVai,
        thanhPhan: ex.thanhPhan,
        khoVaiThamChieu: ex.khoVaiThamChieu,
        ghiChu: ex.ghiChu,
      };
    }
    if (typeof window === "undefined") return defaults;
    try {
      const raw = localStorage.getItem("mimin_kho_vai_specs_v1");
      const saved = raw ? JSON.parse(raw) : {};
      const merged = { ...defaults, ...saved };
      // Ensure Excel defaults fill any missing fields
      for (const [sku, ex] of Object.entries(EXCEL_VAI_SPECS_26)) {
        merged[sku] = {
          tenVai: merged[sku]?.tenVai || "Cá sấu poly",
          giaNhuomCu: merged[sku]?.giaNhuomCu ?? String(ex.giaNhuomCu),
          loaiVai: merged[sku]?.loaiVai || ex.loaiVai,
          thanhPhan: merged[sku]?.thanhPhan || ex.thanhPhan,
          khoVaiThamChieu: merged[sku]?.khoVaiThamChieu || ex.khoVaiThamChieu,
          ghiChu: merged[sku]?.ghiChu ?? ex.ghiChu,
        };
      }
      return merged;
    } catch {
      return defaults;
    }
  });
  const [editModal, setEditModal] = useState<{
    sku: string;
    ten_vt: string;
    mau_sac: string;
    maMau: string;
    maMauPTN: string;
    phanLoai: "POLOMIMIN" | "MAN PJ";
    giaNhuomCu: string;
    donGiaNhuom: string;
    loaiVai: string;
    thanhPhan: string;
    khoVaiThamChieu: string;
    ghiChu: string;
  } | null>(null);
  const [colorCodes, setColorCodes] = useState<Record<string, { maMau?: string; maMauPTN?: string; phanLoai?: string }>>(() => {
    if (typeof window === "undefined") return mergeDefaultVaiColorCodes({});
    try {
      const raw = localStorage.getItem("mimin_kho_vai_color_codes");
      const parsed = raw ? JSON.parse(raw) : {};
      const merged = mergeDefaultVaiColorCodes(parsed);
      localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(merged));
      return merged;
    } catch {
      return mergeDefaultVaiColorCodes({});
    }
  });
  const [donGiaNhuomMap, setDonGiaNhuomMap] = useState<Record<string, string>>(() => {
    const excelPrices: Record<string, string> = {};
    for (const [sku, ex] of Object.entries(EXCEL_VAI_SPECS_26)) {
      excelPrices[sku] = String(ex.giaNhuomMoi);
    }
    if (typeof window === "undefined") return excelPrices;
    try {
      const raw = localStorage.getItem("mimin_kho_vai_don_gia_nhuom");
      const saved: Record<string, string> = raw ? JSON.parse(raw) : {};
      const syncedFlag = localStorage.getItem("mimin_kho_vai_excel_sync_v20261215");
      const merged = syncedFlag ? { ...excelPrices, ...saved } : { ...saved, ...excelPrices };
      if (!syncedFlag) {
        localStorage.setItem("mimin_kho_vai_don_gia_nhuom", JSON.stringify(merged));
        localStorage.setItem("mimin_kho_vai_excel_sync_v20261215", "1");
      }
      return merged;
    } catch {
      return excelPrices;
    }
  });

  const load = useCallback(async (cleanup = true) => {
    setLoading(true);
    try {
      const data = await fetchStandardVaiList(cleanup);
      setItems(data);
      try {
        const rawCodes = localStorage.getItem("mimin_kho_vai_color_codes");
        if (rawCodes) setColorCodes(mergeDefaultVaiColorCodes(JSON.parse(rawCodes)));
      } catch { /* ignore */ }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateCode = (sku: string, field: "maMau" | "maMauPTN" | "phanLoai", value: string) => {
    setColorCodes((prev) => {
      const next = { ...prev, [sku]: { ...(prev[sku] || {}), [field]: value } };
      try {
        localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  };

  const updateDonGiaNhuom = (sku: string, value: string) => {
    setDonGiaNhuomMap((prev) => {
      const next = { ...prev, [sku]: value };
      try {
        localStorage.setItem("mimin_kho_vai_don_gia_nhuom", JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  };

  const getPhanLoai = (sku: string) => {
    const raw = String(colorCodes[sku]?.phanLoai || DEFAULT_VAI_COLOR_CODES[sku]?.phanLoai || "POLOMIMIN").toUpperCase();
    return raw.includes("MAN") ? "MAN PJ" : "POLOMIMIN";
  };

  const handleSaveRow = async (v: KhoItem) => {
    setSavingSku(v.sku);
    try {
      const saved = colorCodes[v.sku] || {};
      const pl = getPhanLoai(v.sku);
      const nextCodes = {
        ...colorCodes,
        [v.sku]: {
          maMau: saved.maMau ?? "",
          maMauPTN: saved.maMauPTN ?? "",
          phanLoai: pl,
        },
      };
      setColorCodes(nextCodes);
      localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(nextCodes));
      localStorage.setItem("mimin_kho_vai_don_gia_nhuom", JSON.stringify(donGiaNhuomMap));
      toast.success(`✅ Đã lưu thông tin màu vải ${v.sku}`);
    } finally {
      setSavingSku(null);
    }
  };

  const openEditModal = (v: KhoItem, giaNhuomVal: string) => {
    const saved = colorCodes[v.sku] || {};
    const spec = vaiSpecsMap[v.sku] || {};
    setIsEditingColor(false);
    setEditModal({
      sku: v.sku,
      ten_vt: spec.tenVai || "Cá sấu poly",
      mau_sac: v.mau_sac || v.ten_vt || "",
      maMau: saved.maMau ?? "",
      maMauPTN: saved.maMauPTN ?? "",
      phanLoai: getPhanLoai(v.sku) as "POLOMIMIN" | "MAN PJ",
      giaNhuomCu: spec.giaNhuomCu ?? (EXCEL_VAI_SPECS_26[v.sku] ? String(EXCEL_VAI_SPECS_26[v.sku].giaNhuomCu) : giaNhuomVal),
      donGiaNhuom: giaNhuomVal,
      loaiVai: spec.loaiVai || EXCEL_VAI_SPECS_26[v.sku]?.loaiVai || "Cá sấu Polyester 4 chiều",
      thanhPhan: spec.thanhPhan || EXCEL_VAI_SPECS_26[v.sku]?.thanhPhan || "Polyester 96% – Spandex 4%",
      khoVaiThamChieu: spec.khoVaiThamChieu || EXCEL_VAI_SPECS_26[v.sku]?.khoVaiThamChieu || "184–185 cm (TK) – tham chiếu",
      ghiChu: spec.ghiChu ?? EXCEL_VAI_SPECS_26[v.sku]?.ghiChu ?? "",
    });
  };

  const handleSaveEditModal = async () => {
    if (!editModal) return;
    if (!editModal.ten_vt.trim()) {
      toast.error("Tên vải không được để trống");
      return;
    }
    setSavingSku(editModal.sku);
    try {
      if (sb) {
        const { data: curKho } = await sb.from("kho").select("ghi_chu").eq("sku", editModal.sku).maybeSingle();
        let gcObj: Record<string, unknown> = {};
        try {
          if (curKho?.ghi_chu && String(curKho.ghi_chu).trim().startsWith("{")) gcObj = JSON.parse(curKho.ghi_chu);
          else if (curKho?.ghi_chu) gcObj = { note: curKho.ghi_chu };
        } catch { /* ignore */ }
        const nextGc = {
          ...gcObj,
          tenVai: editModal.ten_vt.trim() || "Cá sấu poly",
          maMauPtn: editModal.maMauPTN.trim(),
          thuongHieu: editModal.phanLoai === "MAN PJ" ? "manpj" : "polomimin",
          phanLoai: editModal.phanLoai,
          loaiVai: editModal.loaiVai.trim() || "Cá sấu Polyester 4 chiều",
          thanhPhan: editModal.thanhPhan.trim() || "Polyester 96% – Spandex 4%",
          khoVaiThamChieu: editModal.khoVaiThamChieu.trim() || "184–185 cm (TK) – tham chiếu",
          giaNhuomCu: Number(editModal.giaNhuomCu) || 0,
          giaNhuomMoi: Number(editModal.donGiaNhuom) || 0,
        };
        const { error } = await sb
          .from("kho")
          .update({
            mau_sac: editModal.mau_sac.trim(),
            loai_chi_tiet: `${editModal.ten_vt.trim() || "Cá sấu poly"} · ${editModal.thanhPhan.trim() || "Polyester 96% – Spandex 4%"} · Khổ 184–185 cm`,
            ghi_chu: JSON.stringify(nextGc),
          })
          .eq("sku", editModal.sku);
        if (error) {
          toast.error(`Lỗi lưu Supabase: ${error.message}`);
          return;
        }
        // Tự động đồng bộ tên màu & đơn giá nhuộm vào tất cả lệnh nhuộm đang gắn mã vải này
        const giaMoiNum = Number(editModal.donGiaNhuom) || 0;
        const mauPatch: Record<string, unknown> = {};
        if (editModal.mau_sac.trim()) mauPatch.ten_mau = editModal.mau_sac.trim();
        if (giaMoiNum > 0) mauPatch.gia_nhuom = giaMoiNum;
        if (Object.keys(mauPatch).length > 0) {
          await sb.from("lenh_nhuom_mau").update(mauPatch).eq("vai_sku", editModal.sku);
        }
      }
      const nextCodes = {
        ...colorCodes,
        [editModal.sku]: {
          maMau: editModal.maMau.trim(),
          maMauPTN: editModal.maMauPTN.trim(),
          phanLoai: editModal.phanLoai,
        },
      };
      const nextPrices = {
        ...donGiaNhuomMap,
        [editModal.sku]: editModal.donGiaNhuom,
      };
      const nextSpecs = {
        ...vaiSpecsMap,
        [editModal.sku]: {
          tenVai: editModal.ten_vt.trim() || "Cá sấu poly",
          giaNhuomCu: editModal.giaNhuomCu,
          loaiVai: editModal.loaiVai.trim() || "Cá sấu Polyester 4 chiều",
          thanhPhan: editModal.thanhPhan.trim() || "Polyester 96% – Spandex 4%",
          khoVaiThamChieu: editModal.khoVaiThamChieu.trim() || "184–185 cm (TK) – tham chiếu",
          ghiChu: editModal.ghiChu.trim(),
        },
      };
      setColorCodes(nextCodes);
      setDonGiaNhuomMap(nextPrices);
      setVaiSpecsMap(nextSpecs);
      try {
        localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(nextCodes));
        localStorage.setItem("mimin_kho_vai_don_gia_nhuom", JSON.stringify(nextPrices));
        localStorage.setItem("mimin_kho_vai_specs_v1", JSON.stringify(nextSpecs));
      } catch { /* ignore */ }
      toast.success(`✅ Đã lưu thông tin vải ${editModal.sku}`);
      setIsEditingColor(false);
      await load();
    } finally {
      setSavingSku(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((v) => {
      const pl = getPhanLoai(v.sku);
      if (brandFilter !== "all" && pl !== brandFilter) return false;
      if (!q) return true;
      const c = colorCodes[v.sku] || {};
      return [v.sku, v.ten_vt, v.mau_sac, c.maMau, c.maMauPTN, pl].some((x) =>
        String(x || "").toLowerCase().includes(q)
      );
    });
  }, [items, search, colorCodes, brandFilter]);

  const [syncingAll, setSyncingAll] = useState(false);
  const handleSyncAllOrdersFromCatalog = async () => {
    if (!sb) {
      toast.error("Chưa kết nối Supabase");
      return;
    }
    setSyncingAll(true);
    try {
      let khoCount = 0;
      let mauCount = 0;
      let lenhCount = 0;
      const skuToMau: Record<string, string> = {};
      for (const v of items) {
        const c = colorCodes[v.sku] || {};
        const spec = vaiSpecsMap[v.sku] || {};
        const ex = EXCEL_VAI_SPECS_26[v.sku];
        const pl = getPhanLoai(v.sku);
        const tenVai = spec.tenVai || "Cá sấu poly";
        const mauName = (v.mau_sac || v.ten_vt || "").trim();
        const giaMoi = Number(donGiaNhuomMap[v.sku] ?? ex?.giaNhuomMoi ?? 0) || 0;
        const giaCu = Number(spec.giaNhuomCu ?? ex?.giaNhuomCu ?? giaMoi) || 0;
        skuToMau[v.sku.toUpperCase()] = mauName;
        let gcObj: Record<string, unknown> = {};
        try {
          if ((v as any).ghi_chu && String((v as any).ghi_chu).trim().startsWith("{")) {
            gcObj = JSON.parse((v as any).ghi_chu);
          }
        } catch { /* ignore */ }
        const nextGc = {
          ...gcObj,
          tenVai,
          maMauPtn: c.maMauPTN || "",
          thuongHieu: pl === "MAN PJ" ? "manpj" : "polomimin",
          phanLoai: pl,
          loaiVai: spec.loaiVai || ex?.loaiVai || "Cá sấu Polyester 4 chiều",
          thanhPhan: spec.thanhPhan || ex?.thanhPhan || "Polyester 96% – Spandex 4%",
          khoVaiThamChieu: spec.khoVaiThamChieu || ex?.khoVaiThamChieu || "184–185 cm (TK) – tham chiếu",
          giaNhuomCu: giaCu,
          giaNhuomMoi: giaMoi,
        };
        await sb.from("kho").update({
          mau_sac: mauName,
          loai_chi_tiet: `${tenVai} · ${nextGc.thanhPhan} · Khổ 184–185 cm`,
          ghi_chu: JSON.stringify(nextGc),
        }).eq("sku", v.sku);
        khoCount++;
      }
      const { data: allMaus } = await sb.from("lenh_nhuom_mau").select("id,lenh_id,vai_sku,ten_mau").limit(500);
      const lenhColors = new Map<string, string[]>();
      for (const m of allMaus || []) {
        const sku = String(m.vai_sku || "").trim().toUpperCase();
        const ex = EXCEL_VAI_SPECS_26[sku];
        const mauChuan = skuToMau[sku] || m.ten_mau || "";
        const giaChuan = Number(donGiaNhuomMap[sku] ?? ex?.giaNhuomMoi ?? 0) || 0;
        if (mauChuan || giaChuan > 0) {
          const patch: Record<string, unknown> = {};
          if (mauChuan) patch.ten_mau = mauChuan;
          if (giaChuan > 0) patch.gia_nhuom = giaChuan;
          await sb.from("lenh_nhuom_mau").update(patch).eq("id", m.id);
          mauCount++;
        }
        if (m.lenh_id && mauChuan) {
          const arr = lenhColors.get(m.lenh_id) || [];
          if (!arr.includes(mauChuan)) arr.push(mauChuan);
          lenhColors.set(m.lenh_id, arr);
        }
      }
      for (const [lenhId, cols] of lenhColors.entries()) {
        await sb.from("lenh_det_nhuom").update({ mau_nhuom: cols.join(", ") }).eq("id", lenhId);
        lenhCount++;
      }
      toast.success(`🔄 Đã đồng bộ chuẩn Danh mục mã màu: ${khoCount} mã kho vải · ${mauCount} dòng màu nhuộm · ${lenhCount} lệnh Dệt/Nhuộm`);
      await load();
    } catch (err) {
      toast.error("Lỗi đồng bộ: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSyncingAll(false);
    }
  };

  const poloCount = items.filter((v) => getPhanLoai(v.sku) === "POLOMIMIN").length;
  const manpjCount = items.filter((v) => getPhanLoai(v.sku) === "MAN PJ").length;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-rose-800">🎨 Danh mục mã màu vải ({filtered.length} màu)</h3>
          <p className="text-xs text-slate-400">
            <b>Cá sấu Polyester 4 chiều</b> · <b>Polyester 96% – Spandex 4%</b> · Khổ tham chiếu <b>184–185 cm (TK)</b> · Đồng bộ trực tiếp với Kho Vải TP.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingAll}
            onClick={() => void handleSyncAllOrdersFromCatalog()}
            className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60 transition cursor-pointer"
            title="Đồng bộ chuẩn Tên vải, Mã màu (PTN), Phân loại & Đơn giá nhuộm sang toàn bộ lệnh Dệt/Nhuộm và Kho vải"
          >
            {syncingAll ? "⏳ Đang đồng bộ..." : "🔄 Đồng bộ lệnh & Kho"}
          </button>
          <button
            type="button"
            onClick={handleExportMauVaiExcel}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
          >
            📊 Xuất Excel
          </button>
          <div className="flex items-center gap-1 text-xs">
            <button
              type="button"
              onClick={() => setBrandFilter("all")}
              className={`rounded-lg border px-2.5 py-1 font-bold transition ${brandFilter === "all" ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
            >
              Tất cả ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setBrandFilter("POLOMIMIN")}
              className={`rounded-lg border px-2.5 py-1 font-bold transition ${brandFilter === "POLOMIMIN" ? "bg-teal-600 text-white border-teal-600" : "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100"}`}
            >
              👕 Polomimin ({poloCount})
            </button>
            <button
              type="button"
              onClick={() => setBrandFilter("MAN PJ")}
              className={`rounded-lg border px-2.5 py-1 font-bold transition ${brandFilter === "MAN PJ" ? "bg-indigo-600 text-white border-indigo-600" : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"}`}
            >
              👔 ManPJ ({manpjCount})
            </button>
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã vải, tên màu, mã PTN..."
            className="w-52 rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-rose-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
          >
            ↻ Tải lại
          </button>
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-slate-400">Đang tải danh mục mã màu vải...</p>
      ) : filtered.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">Không có mã màu vải phù hợp.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[1080px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                <th className="px-3 py-2.5">Mã vải</th>
                <th className="px-3 py-2.5">Tên vải</th>
                <th className="px-3 py-2.5">Màu</th>
                <th className="px-3 py-2.5">Mã màu (PTN)</th>
                <th className="px-3 py-2.5 text-center">Phân loại</th>
                <th className="px-3 py-2.5 text-right">Đơn giá nhuộm (đ/kg)</th>
                <th className="px-3 py-2.5 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => {
                const saved = colorCodes[v.sku] || {};
                const pl = getPhanLoai(v.sku);
                const autoGiaNhuom = lookupGiaGigatex(v.mau_sac || v.ten_vt || "") || getChiTietGia3Khau(v.sku, undefined, v.mau_sac || v.ten_vt || "").giaNhuom || 0;
                const giaNhuomVal = donGiaNhuomMap[v.sku] ?? (autoGiaNhuom > 0 ? String(autoGiaNhuom) : "");
                return (
                  <tr key={v.sku} className="border-b border-slate-100 last:border-0 hover:bg-rose-50/30">
                    <td className="px-3 py-2 font-mono font-bold text-teal-700 whitespace-nowrap">{v.sku}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{vaiSpecsMap[v.sku]?.tenVai || "Cá sấu poly"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block h-3 w-3 rounded-full border border-slate-300 shrink-0"
                          style={{ backgroundColor: guessHex(v.mau_sac || v.ten_vt || "") }}
                        />
                        {v.mau_sac || v.ten_vt || "—"}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {saved.maMauPTN ? (
                        <span
                          style={{ fontFeatureSettings: '"zero" 0' }}
                          title="Bấm 'Xem chi tiết màu vải' để chỉnh sửa"
                          className="inline-block rounded-md border border-violet-200 bg-violet-50/80 px-2.5 py-1 text-xs font-sans font-bold tracking-wide text-violet-800 select-all"
                        >
                          {saved.maMauPTN}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => updateCode(v.sku, "phanLoai", pl === "MAN PJ" ? "POLOMIMIN" : "MAN PJ")}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${pl === "MAN PJ"
                          ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                          : "bg-teal-50 text-teal-700 border-teal-200"
                          }`}
                        title="Bấm để chuyển đổi phân loại"
                      >
                        {pl === "MAN PJ" ? "👔 MAN PJ" : "👕 POLOMIMIN"}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={giaNhuomVal}
                        onChange={(e) => updateDonGiaNhuom(v.sku, e.target.value)}
                        placeholder="đ/kg"
                        className="w-28 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-right text-xs font-mono font-bold text-amber-900 focus:border-amber-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2 text-center whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(v, giaNhuomVal)}
                        className="rounded-lg bg-teal-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-teal-700 transition cursor-pointer whitespace-nowrap"
                        title="Xem chi tiết & chỉnh sửa thông tin màu vải"
                      >
                        👁️ Xem chi tiết màu vải
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editModal && typeof document !== "undefined" && (() => {
        const giaCuNum = Number(editModal.giaNhuomCu) || 0;
        const giaMoiNum = Number(editModal.donGiaNhuom) || 0;
        const chenhLech = giaMoiNum - giaCuNum;
        let savedSwatchImg = "";
        try {
          const rawImgs = localStorage.getItem("mimin_kho_vai_images");
          if (rawImgs) {
            const imgMap = JSON.parse(rawImgs) as Record<string, string>;
            savedSwatchImg = imgMap[editModal.sku] || "";
          }
        } catch { /* ignore */ }
        const swatchSrc = savedSwatchImg || getFabricSwatchImage(editModal.mau_sac || editModal.ten_vt, editModal.sku) || "";
        return createPortal(
          <div
            className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
            onClick={() => setEditModal(null)}
          >
            <div
              className="w-full max-w-2xl rounded-2xl border border-slate-300 bg-slate-100 shadow-2xl overflow-hidden text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between bg-gradient-to-r from-teal-800 to-emerald-800 px-5 py-3.5 text-white">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-black">
                    🎨 Chi tiết màu vải {editModal.sku}
                  </h3>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold">
                    {isEditingColor ? "Đang chỉnh sửa" : "Xem chi tiết"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="rounded-lg bg-white/15 p-1 text-white hover:bg-white/25 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!isEditingColor ? (
                /* CHẾ ĐỘ XEM CHI TIẾT DẠNG CARD */
                <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
                  {/* Card 1: Ảnh & Thông tin định danh màu */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <div data-tick={swatchTick} className="shrink-0 flex flex-col items-center gap-2">
                      <button
                        type="button"
                        onClick={() => swatchSrc && setZoomSwatchUrl(swatchSrc)}
                        title={swatchSrc ? "Bấm phóng to ảnh mẫu vải" : "Chưa có ảnh"}
                        className="group relative h-36 w-36 sm:h-44 sm:w-44 overflow-hidden rounded-2xl border-2 border-teal-500/50 bg-slate-100 shadow-sm cursor-pointer"
                      >
                        {swatchSrc ? (
                          <>
                            <img src={swatchSrc} alt={editModal.ten_vt} className="h-full w-full object-cover group-hover:scale-105 transition-transform" />
                            <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-[10px] font-bold text-white text-center">
                              🔍 Bấm xem ảnh lớn
                            </span>
                          </>
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-xs font-bold text-slate-400">
                            {editModal.sku}
                          </div>
                        )}
                      </button>
                      <label className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100 transition cursor-pointer">
                        <span>📷 Úp ảnh vải</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadVaiSwatch(editModal.sku, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                    <div className="flex-1 min-w-0 grid grid-cols-2 gap-3 w-full">
                      <div>
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Mã vải</div>
                        <div className="font-mono text-sm font-black text-teal-700">{editModal.sku}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Phân loại</div>
                        <div className="mt-0.5">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${editModal.phanLoai === "MAN PJ" ? "bg-indigo-100 text-indigo-800" : "bg-emerald-100 text-emerald-800"}`}>
                            {editModal.phanLoai === "MAN PJ" ? "👔 MAN PJ" : "👕 POLOMIMIN"}
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Tên vải</div>
                        <div className="font-bold text-slate-900">{editModal.ten_vt || "Cá sấu poly"}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Tên màu</div>
                        <div className="font-bold text-slate-900">{editModal.mau_sac || "—"}</div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Mã màu (PTN)</div>
                        <div
                          style={{ fontFeatureSettings: '"zero" 0' }}
                          className="mt-0.5 inline-block rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 font-sans text-xs font-extrabold text-violet-800"
                        >
                          {editModal.maMauPTN || "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Giá nhuộm cũ, giá mới & chênh lệch */}
                  <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs space-y-2.5">
                    <div className="text-[11px] font-black uppercase tracking-wide text-amber-800">
                      💰 Đơn giá nhuộm &amp; chênh lệch
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Giá nhuộm cũ</div>
                        <div className="mt-0.5 text-sm sm:text-base font-black text-slate-800 tabular-nums">
                          {giaCuNum.toLocaleString("vi-VN")} đ/kg
                        </div>
                      </div>
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-center">
                        <div className="text-[10px] font-bold uppercase text-amber-700">Giá nhuộm mới</div>
                        <div className="mt-0.5 text-sm sm:text-base font-black text-amber-900 tabular-nums">
                          {giaMoiNum.toLocaleString("vi-VN")} đ/kg
                        </div>
                      </div>
                      <div className={`rounded-xl border p-3 text-center ${chenhLech > 0 ? "border-rose-300 bg-rose-50" : chenhLech < 0 ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
                        <div className="text-[10px] font-bold uppercase text-slate-500">Chênh lệch</div>
                        <div className={`mt-0.5 text-sm sm:text-base font-black tabular-nums ${chenhLech > 0 ? "text-rose-700" : chenhLech < 0 ? "text-emerald-700" : "text-slate-600"}`}>
                          {chenhLech > 0 ? `+${chenhLech.toLocaleString("vi-VN")}` : chenhLech.toLocaleString("vi-VN")} đ/kg
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Thông số kỹ thuật vải */}
                  <div className="rounded-2xl border border-teal-200 bg-white p-4 shadow-xs space-y-2.5">
                    <div className="text-[11px] font-black uppercase tracking-wide text-teal-800">
                      🧵 Thông số kỹ thuật vải
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Loại vải</div>
                        <div className="mt-0.5 font-bold text-slate-900">{editModal.loaiVai}</div>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Thành phần</div>
                        <div className="mt-0.5 font-bold text-slate-900">{editModal.thanhPhan}</div>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Khổ vải tham chiếu</div>
                        <div className="mt-0.5 font-bold text-teal-800">{editModal.khoVaiThamChieu}</div>
                      </div>
                    </div>
                    {editModal.ghiChu && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                        <b>Ghi chú:</b> {editModal.ghiChu}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* CHẾ ĐỘ CHỈNH SỬA */
                <div className="p-5 space-y-4 bg-white max-h-[78vh] overflow-y-auto">
                  {/* Ô úp ảnh màu vải to rõ ràng */}
                  <div data-tick={swatchTick} className="rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-4 flex flex-col sm:flex-row items-center gap-4">
                    <button
                      type="button"
                      onClick={() => swatchSrc && setZoomSwatchUrl(swatchSrc)}
                      title={swatchSrc ? "Bấm phóng to ảnh mẫu vải" : "Chưa có ảnh mẫu vải"}
                      className="group relative h-40 w-40 sm:h-44 sm:w-44 shrink-0 overflow-hidden rounded-2xl border-2 border-teal-500/60 bg-white shadow-sm cursor-pointer"
                    >
                      {swatchSrc ? (
                        <>
                          <img src={swatchSrc} alt={editModal.mau_sac || editModal.sku} className="h-full w-full object-cover group-hover:scale-105 transition-transform" />
                          <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-[10px] font-bold text-white text-center">
                            🔍 Bấm phóng to
                          </span>
                        </>
                      ) : (
                        <div className="h-full w-full flex flex-col items-center justify-center gap-1 text-slate-400">
                          <span className="text-3xl">🖼️</span>
                          <span className="text-[11px] font-bold">Chưa có ảnh</span>
                        </div>
                      )}
                    </button>
                    <label className="flex-1 w-full rounded-xl border-2 border-dashed border-teal-400 bg-white hover:bg-teal-50/70 p-4 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition min-h-[160px]">
                      <span className="text-3xl">📷</span>
                      <div className="text-sm font-black text-teal-900">
                        {swatchSrc ? "Đổi ảnh mẫu màu vải" : "Tải ảnh mẫu màu vải lên"}
                      </div>
                      <p className="text-[11px] text-slate-500 max-w-xs">
                        Chọn ảnh rõ nét của màu vải <b>{editModal.mau_sac || editModal.sku}</b> (JPG, PNG, WEBP). Ảnh sẽ tự lưu và hiển thị ở chi tiết màu vải &amp; phiếu xuất mộc.
                      </p>
                      <span className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-teal-700 transition">
                        ⬆️ Chọn ảnh từ máy
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadVaiSwatch(editModal.sku, f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Tên vải *</span>
                      <input
                        type="text"
                        value={editModal.ten_vt}
                        onChange={(e) => setEditModal((m) => m ? { ...m, ten_vt: e.target.value } : m)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold focus:border-teal-500 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Tên màu</span>
                      <input
                        type="text"
                        value={editModal.mau_sac}
                        onChange={(e) => setEditModal((m) => m ? { ...m, mau_sac: e.target.value } : m)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold focus:border-teal-500 focus:outline-none"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="font-bold text-slate-700 block mb-1">Mã màu (PTN)</span>
                    <input
                      type="text"
                      value={editModal.maMauPTN}
                      onChange={(e) => setEditModal((m) => m ? { ...m, maMauPTN: e.target.value } : m)}
                      placeholder="VD: D0-..."
                      style={{ fontFeatureSettings: '"zero" 0' }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-sans font-bold text-violet-800 focus:border-violet-500 focus:outline-none"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Phân loại</span>
                      <select
                        value={editModal.phanLoai}
                        onChange={(e) => setEditModal((m) => m ? { ...m, phanLoai: e.target.value as "POLOMIMIN" | "MAN PJ" } : m)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold focus:border-teal-500 focus:outline-none"
                      >
                        <option value="POLOMIMIN">👕 POLOMIMIN</option>
                        <option value="MAN PJ">👔 MAN PJ</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Giá nhuộm cũ (đ/kg)</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={editModal.giaNhuomCu}
                        onChange={(e) => setEditModal((m) => m ? { ...m, giaNhuomCu: e.target.value } : m)}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-bold text-slate-800 focus:border-teal-500 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Giá nhuộm mới (đ/kg)</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={editModal.donGiaNhuom}
                        onChange={(e) => setEditModal((m) => m ? { ...m, donGiaNhuom: e.target.value } : m)}
                        className="w-full rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-bold text-amber-900 focus:border-amber-500 focus:outline-none"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Loại vải</span>
                      <input
                        type="text"
                        value={editModal.loaiVai}
                        onChange={(e) => setEditModal((m) => m ? { ...m, loaiVai: e.target.value } : m)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold focus:border-teal-500 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Thành phần</span>
                      <input
                        type="text"
                        value={editModal.thanhPhan}
                        onChange={(e) => setEditModal((m) => m ? { ...m, thanhPhan: e.target.value } : m)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold focus:border-teal-500 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700 block mb-1">Khổ vải tham chiếu</span>
                      <input
                        type="text"
                        value={editModal.khoVaiThamChieu}
                        onChange={(e) => setEditModal((m) => m ? { ...m, khoVaiThamChieu: e.target.value } : m)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold focus:border-teal-500 focus:outline-none"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="font-bold text-slate-700 block mb-1">Ghi chú</span>
                    <textarea
                      rows={2}
                      value={editModal.ghiChu}
                      onChange={(e) => setEditModal((m) => m ? { ...m, ghiChu: e.target.value } : m)}
                      placeholder="Ghi chú khổ tham chiếu, bảng giá..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-relaxed focus:border-teal-500 focus:outline-none resize-y"
                    />
                  </label>
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3">
                {!isEditingColor ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditModal(null)}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Đóng
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingColor(true)}
                      className="rounded-xl bg-teal-600 px-5 py-2 font-bold text-white shadow-sm hover:bg-teal-700 cursor-pointer"
                    >
                      ✏️ Chỉnh sửa
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsEditingColor(false)}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Quay lại xem
                    </button>
                    <button
                      type="button"
                      disabled={savingSku === editModal.sku}
                      onClick={() => void handleSaveEditModal()}
                      className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      {savingSku === editModal.sku ? "Đang lưu..." : "💾 Lưu thông tin vải"}
                    </button>
                  </>
                )}
              </div>
            </div>
            {zoomSwatchUrl && (
              <div
                style={{ zIndex: 200010 }}
                className="fixed inset-0 flex items-center justify-center bg-black/85 p-4"
                onClick={(e) => { e.stopPropagation(); setZoomSwatchUrl(null); }}
              >
                <div className="max-w-4xl max-h-[90vh] flex flex-col items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between w-full text-white text-xs font-bold px-1">
                    <span>Ảnh mẫu vải — {editModal.sku} · {editModal.mau_sac || editModal.ten_vt}</span>
                    <button
                      type="button"
                      onClick={() => setZoomSwatchUrl(null)}
                      className="rounded-lg bg-white/15 px-3 py-1 hover:bg-white/25 cursor-pointer"
                    >
                      ✕ Đóng
                    </button>
                  </div>
                  <img
                    src={zoomSwatchUrl}
                    alt={editModal.ten_vt}
                    className="max-h-[82vh] max-w-full rounded-2xl object-contain bg-white shadow-2xl"
                  />
                </div>
              </div>
            )}
          </div>,
          document.body
        );
      })()}
    </div>
  );
}

function inPhieuGiaoHang(
  lenh: LenhDN,
  maus: NhuomMau[],
  doneInfo: { soCayTP?: number; kgTP?: number; giaNhuom?: number; ghiChu?: string; rollsTP?: Array<{ id: string; kg: string }> } = {},
  colorCodes: Record<string, { maMau?: string; maMauPTN?: string }> = {}
) {
  const win = window.open("", "_blank", "width=920,height=740");
  if (!win) {
    toast.error("Trình duyệt đang chặn cửa sổ in. Vui lòng cho phép pop-up!");
    return;
  }
  const esc = (s: unknown) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const firstMau = maus[0];
  const vaiSku = firstMau?.vai_sku || "";
  const cc = vaiSku ? (colorCodes[vaiSku] || {}) : {};
  const tenNhuom = lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "Công ty TNHH Một thành viên Dệt Nhuộm Thái Thành";
  const tenDet = lenh.ten_ncc_det || lenh.xuong_det || "Công ty TNHH Sản xuất Thương mại Dệt May Hải Dương";
  const kgMoc = Number(lenh.so_kg_det_thuc_te) || 0;
  const cayMoc = Number(lenh.so_cay_moc) || 0;
  const kgTP = Number(doneInfo.kgTP ?? lenh.so_kg_vai_tp ?? maus.reduce((s, m) => s + (Number(m.so_kg_thuc_te) || 0), 0)) || 0;
  const cayTP = Number(doneInfo.soCayTP || cayMoc) || 0;
  const giaNhuom = Number(doneInfo.giaNhuom || firstMau?.gia_nhuom || lookupGiaGigatex(lenh.mau_nhuom || "")) || 0;
  const tongTienNhuom = Math.round(kgTP * giaNhuom);
  const haoHutKg = kgMoc > 0 && kgTP > 0 ? Math.round((kgMoc - kgTP) * 100) / 100 : null;
  const haoHutPt = kgMoc > 0 && haoHutKg !== null ? (haoHutKg / kgMoc) * 100 : null;

  const rawDate = lenh.ngay_hoan_thanh || new Date().toISOString();
  const dObj = new Date(rawDate);
  const ngayStr = !isNaN(dObj.getTime())
    ? `Ngày ${String(dObj.getDate()).padStart(2, "0")} tháng ${String(dObj.getMonth() + 1).padStart(2, "0")} năm ${dObj.getFullYear()}`
    : String(rawDate);

  const rolls = Array.isArray(doneInfo.rollsTP) ? doneInfo.rollsTP : [];
  const rollsHtml = rolls.length > 0
    ? (() => {
      const cols = 4;
      const perCol = Math.ceil(rolls.length / cols);
      const tables = Array.from({ length: cols }, (_, ci) => {
        const slice = rolls.slice(ci * perCol, (ci + 1) * perCol);
        if (slice.length === 0) return "";
        const rows = slice.map((r, ri) => `<tr>
            <td style="text-align:center;color:#64748b">${ci * perCol + ri + 1}</td>
            <td style="font-weight:700;color:#4c1d95">C${String(ci * perCol + ri + 1).padStart(2, "0")}</td>
            <td style="text-align:right;font-weight:700">${(parseFloat(r.kg) || 0).toLocaleString("vi-VN")} kg</td>
          </tr>`).join("");
        return `<table class="rt"><thead><tr><th style="width:30px">STT</th><th>Mã cây</th><th style="text-align:right">Số kg</th></tr></thead><tbody>${rows}</tbody></table>`;
      }).join("");
      return `<div class="sec">Chi tiết từng cây vải thành phẩm (${rolls.length} cây · Tổng ${kgTP.toLocaleString("vi-VN")} kg)</div><div class="rg">${tables}</div>`;
    })()
    : "";

  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Phiếu giao hàng ${esc(lenh.id)} · ${esc(tenNhuom)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>
      *{box-sizing:border-box;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
      body{padding:24px 28px;font-size:12px;color:#0f172a;margin:0;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
      .hdr{border-bottom:2.5px solid #0f172a;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
      .comp{font-size:16px;font-weight:800;color:#0f172a;text-transform:uppercase}
      .sub{font-size:11.5px;color:#334155;margin-top:3px;line-height:1.45}
      .title{text-align:center;margin:10px 0 14px}
      .title h1{font-size:21px;font-weight:800;margin:0;letter-spacing:0.8px}
      .title p{font-size:11.5px;color:#475569;margin:4px 0 0;font-style:italic}
      .parties{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}
      .pbox{border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;background:#f8fafc}
      .plbl{font-size:10px;font-weight:800;text-transform:uppercase;color:#0f766e;margin-bottom:4px}
      .pname{font-size:13px;font-weight:800;color:#0f172a;margin-bottom:3px}
      .pline{font-size:11.5px;color:#334155;line-height:1.45}
      table.main{width:100%;border-collapse:collapse;margin:12px 0;font-size:12px}
      table.main th{background:#f1f5f9;padding:8px;border:1px solid #cbd5e1;text-align:left;font-size:11px;font-weight:700}
      table.main td{padding:8px;border:1px solid #cbd5e1;vertical-align:middle}
      .tot{background:#f0fdf4;border:1.5px solid #059669;border-radius:8px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;margin:12px 0}
      .tot .amt{font-size:20px;font-weight:800;color:#047857}
      .sec{font-size:11.5px;font-weight:800;text-transform:uppercase;margin:12px 0 6px;border-left:3.5px solid #0f766e;padding-left:8px}
      .rg{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;align-items:start}
      table.rt{width:100%;border-collapse:collapse;font-size:11px}
      table.rt th{background:#f1f5f9;padding:4px 6px;border:1px solid #cbd5e1;font-size:10px;text-align:left}
      table.rt td{padding:3.5px 6px;border:1px solid #e2e8f0}
      .note{margin-top:12px;padding:10px 12px;border:1px solid #fcd34d;border-radius:8px;background:#fffbeb;font-size:11.5px}
      .signs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:26px;text-align:center}
      .st{font-size:12px;font-weight:800;text-transform:uppercase}
      .ss{font-size:10.5px;color:#64748b;font-style:italic;margin-top:2px}
      .sn{margin-top:56px;font-weight:700}
      .btn{padding:7px 14px;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:700}
      @media print{body{padding:10px 14px}.no-print{display:none!important}}
    </style>
  </head><body>
    <div class="hdr">
      <div>
        <div class="comp">${esc(tenNhuom)}</div>
        <div class="sub">Người nhận: <b>Công ty TNHH Một thành viên Dệt Nhuộm Thái Thành</b></div>
        <div class="sub">Đơn hàng mộc của dệt: <b>${esc(tenDet)}</b></div>
      </div>
      <div class="no-print" style="display:flex;gap:8px;flex-shrink:0">
        <button class="btn" style="background:#059669;color:white" onclick="window.print()">🖨 In phiếu giao hàng</button>
        <button class="btn" style="background:#64748b;color:white" onclick="window.close()">Đóng</button>
      </div>
    </div>

    <div class="title">
      <h1>PHIẾU GIAO HÀNG</h1>
      <p>${esc(ngayStr)} &nbsp;·&nbsp; Mã lệnh: <b>${esc(lenh.id)}</b> &nbsp;·&nbsp; Lot sợi: <b>${esc(lenh.ma_lo_soi || "—")}</b></p>
    </div>

    <div class="parties">
      <div class="pbox">
        <div class="plbl">🏭 Đơn vị xuất giao (Nhuộm)</div>
        <div class="pname">${esc(tenNhuom)}</div>
        <div class="pline">Đơn hàng mộc của dệt: <b>${esc(tenDet)}</b></div>
        <div class="pline">Loại sợi: <b>${esc(lenh.ten_soi || "—")}</b> (${esc(lenh.ma_lo_soi || "—")})</div>
      </div>
      <div class="pbox">
        <div class="plbl">📦 Giao về (Nơi nhận hàng)</div>
        <div class="pname">CÔNG TY TNHH DỆT MAY GIÀU SANG</div>
        <div class="pline">📍 13/4e2, Ấp 3, Xuân Thới Sơn 31, Xã Xuân Thới Sơn, Hóc Môn, Hồ Chí Minh</div>
      </div>
    </div>

    <table class="main">
      <thead>
        <tr>
          <th>Màu vải &amp; Mã màu</th>
          <th style="text-align:right">Kg mộc</th>
          <th style="text-align:right">Số cây mộc</th>
          <th style="text-align:right">Kg vải thực tế</th>
          <th style="text-align:right">Số cây TP</th>
          <th style="text-align:center">Hao hụt nhuộm</th>
          <th style="text-align:right">Giá nhuộm</th>
          <th style="text-align:right">Tổng tiền nhuộm</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <div style="font-weight:800;color:#0f172a">${esc(lenh.mau_nhuom || firstMau?.ten_mau || "—")}</div>
            ${vaiSku || cc.maMau ? `<div style="font-size:10.5px;color:#475569;margin-top:2px">${esc(vaiSku)}${cc.maMau ? ` · ${esc(cc.maMau)}` : ""}</div>` : ""}
            ${cc.maMauPTN ? `<div style="font-size:10.5px;color:#6d28d9">PTN: ${esc(cc.maMauPTN)}</div>` : ""}
          </td>
          <td style="text-align:right;font-weight:700;color:#1d4ed8">${kgMoc.toLocaleString("vi-VN")} kg</td>
          <td style="text-align:right">${cayMoc} cây</td>
          <td style="text-align:right;font-weight:800;color:#047857">${kgTP.toLocaleString("vi-VN")} kg</td>
          <td style="text-align:right;font-weight:700">${cayTP} cây</td>
          <td style="text-align:center;font-weight:700;color:#b45309">${haoHutKg !== null && haoHutPt !== null ? `${haoHutKg.toLocaleString("vi-VN")} kg (${haoHutPt.toFixed(1)}%)` : "—"}</td>
          <td style="text-align:right;font-weight:700">${giaNhuom.toLocaleString("vi-VN")}đ/kg</td>
          <td style="text-align:right;font-weight:800;color:#047857">${tongTienNhuom.toLocaleString("vi-VN")}đ</td>
        </tr>
      </tbody>
    </table>

    <div class="tot">
      <div>
        <div style="font-size:11px;font-weight:700;color:#065f46;text-transform:uppercase">Tổng tiền nhuộm (xác nhận áp dụng công nợ)</div>
        <div style="font-size:11px;color:#475569">${kgTP.toLocaleString("vi-VN")} kg thực tế × ${giaNhuom.toLocaleString("vi-VN")}đ/kg</div>
      </div>
      <div class="amt">${tongTienNhuom.toLocaleString("vi-VN")} đ</div>
    </div>

    ${rollsHtml}

    <div class="note">
      <b>Ghi chú:</b> ${esc(doneInfo.ghiChu || "Không có ghi chú")}
    </div>

    <div class="signs">
      <div>
        <div class="st">Bên xuất / Nhuộm</div>
        <div class="ss">(Ký, ghi rõ họ tên)</div>
        <div class="sn">&nbsp;</div>
      </div>
      <div>
        <div class="st">Người vận chuyển</div>
        <div class="ss">(Ký, ghi rõ họ tên)</div>
        <div class="sn">&nbsp;</div>
      </div>
      <div>
        <div class="st">Bên nhận hàng</div>
        <div class="ss">CÔNG TY TNHH DỆT MAY GIÀU SANG</div>
        <div class="sn">&nbsp;</div>
      </div>
    </div>
  </body></html>`);
  win.document.close();
}

function NhuomXuatKhoGiaoHangTab() {
  const { list: nccList } = useNhaCungCap();
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<string | null>(null);
  const [nhuomDoneMap, setNhuomDoneMap] = useState<
    Record<
      string,
      {
        at?: string;
        soCayTP?: number;
        kgTP?: number;
        giaNhuom?: number;
        ghiChu?: string;
        rollsTP?: Array<{ id: string; kg: string }>;
        giaVonMoc?: number;
        giaVonVaiTP?: number;
        hhDetPt?: number;
        hhNhuomPt?: number;
      }
    >
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_nhuom_da_xong_ids");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const colorCodes = useMemo(() => {
    if (typeof window === "undefined") return mergeDefaultVaiColorCodes({});
    try {
      const raw = localStorage.getItem("mimin_kho_vai_color_codes");
      return mergeDefaultVaiColorCodes(raw ? JSON.parse(raw) : {});
    } catch {
      return mergeDefaultVaiColorCodes({});
    }
  }, []);
  const [creatingLenh, setCreatingLenh] = useState<LenhDN | null>(null);
  const [soCayTP, setSoCayTP] = useState("");
  const [kgVaiTP, setKgVaiTP] = useState("");
  const [giaNhuom, setGiaNhuom] = useState("");
  const [ghiChuGiao, setGhiChuGiao] = useState("");
  const [submittingGiao, setSubmittingGiao] = useState(false);

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    try {
      const { data } = await sb
        .from("lenh_det_nhuom")
        .select("*")
        .in("trang_thai", ["Dang_nhuom", "Hoan_thanh"])
        .order("ngay_tao", { ascending: false })
        .limit(100);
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
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const syncDone = () => {
      try {
        const raw = localStorage.getItem("mimin_nhuom_da_xong_ids");
        setNhuomDoneMap(raw ? JSON.parse(raw) : {});
      } catch { /* ignore */ }
      void load();
    };
    window.addEventListener("mimin:nhuom-done", syncDone);
    return () => window.removeEventListener("mimin:nhuom-done", syncDone);
  }, [load]);

  const xuatRows = useMemo(() => {
    return lenhs.filter((l) => {
      if (l.trang_thai === "Hoan_thanh") return true;
      if (nhuomDoneMap[l.id]) return true;
      const ms = mauMap[l.id] || [];
      return ms.some((m) => m.trang_thai === "HoanThanh");
    });
  }, [lenhs, mauMap, nhuomDoneMap]);

  const openTaoPhieuGiao = (l: LenhDN) => {
    const ms = mauMap[l.id] || [];
    const firstMau = ms[0];
    let savedGia = "";
    if (firstMau?.vai_sku && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("mimin_kho_vai_don_gia_nhuom");
        const parsed = raw ? JSON.parse(raw) : {};
        if (parsed[firstMau.vai_sku]) savedGia = String(parsed[firstMau.vai_sku]);
      } catch { /* ignore */ }
    }
    const fallbackGia = firstMau?.gia_nhuom
      ? String(firstMau.gia_nhuom)
      : (lookupGiaGigatex(l.mau_nhuom || "") ? String(lookupGiaGigatex(l.mau_nhuom || "")) : "");
    const done = nhuomDoneMap[l.id] || {};
    setCreatingLenh(l);
    setSoCayTP(done.soCayTP ? String(done.soCayTP) : (l.so_cay_moc ? String(l.so_cay_moc) : ""));
    setKgVaiTP(done.kgTP ? String(done.kgTP) : (l.so_kg_vai_tp ? String(l.so_kg_vai_tp) : (l.so_kg_det_thuc_te ? String(l.so_kg_det_thuc_te) : "")));
    setGiaNhuom(done.giaNhuom ? String(done.giaNhuom) : (savedGia || fallbackGia));
    setGhiChuGiao(done.ghiChu || "");
  };

  const handleConfirmPhieuGiao = async () => {
    if (!sb || !creatingLenh) return;
    const kg = parseFloat(kgVaiTP);
    const gia = parseFloat(giaNhuom) || 0;
    const cay = parseInt(soCayTP, 10) || 0;
    if (isNaN(kg) || kg <= 0) {
      toast.error("Vui lòng nhập Kg vải TP thực tế (> 0)");
      return;
    }
    if (gia <= 0) {
      toast.error("Vui lòng nhập Đơn giá nhuộm (đ/kg)");
      return;
    }
    setSubmittingGiao(true);
    try {
      const nowIso = new Date().toISOString();
      const ms = mauMap[creatingLenh.id] || [];
      if (ms.length > 0) {
        const perKg = Math.round((kg / ms.length) * 100) / 100;
        for (const m of ms) {
          await sb.from("lenh_nhuom_mau").update({
            trang_thai: "HoanThanh",
            so_kg_thuc_te: perKg,
            gia_nhuom: gia,
            ngay_hoan_thanh: nowIso.slice(0, 10),
          }).eq("id", m.id);
        }
      }
      const { error: upErr } = await sb.from("lenh_det_nhuom").update({
        trang_thai: "Hoan_thanh",
        so_kg_vai_tp: kg,
        so_cay_moc: cay > 0 ? cay : creatingLenh.so_cay_moc,
        ngay_hoan_thanh: nowIso,
      }).eq("id", creatingLenh.id);
      if (upErr) {
        toast.error(`Lỗi tạo phiếu giao hàng: ${upErr.message}`);
        return;
      }
      const firstMau = ms[0];
      await sb.from("giao_dich_kho").insert({
        id: `GD-${uid()}`,
        ngay: nowIso,
        loai: "NHAP",
        loai_kho: "Vai",
        ma_vt: firstMau?.vai_sku || creatingLenh.ma_lo_soi || creatingLenh.id,
        ten_vt: firstMau?.ten_mau || creatingLenh.mau_nhuom || creatingLenh.ten_soi || "Vải TP",
        so_luong: kg,
        don_vi: "kg",
        don_gia: gia,
        thanh_tien: kg * gia,
        nguoi_thuc_hien: "Xuất kho giao hàng",
        ghi_chu: `Phiếu giao hàng từ lệnh ${creatingLenh.id}${cay > 0 ? ` · ${cay} cây TP` : ""}${ghiChuGiao.trim() ? ` · ${ghiChuGiao.trim()}` : ""}`,
      });
      setNhuomDoneMap((prev) => {
        const next = {
          ...prev,
          [creatingLenh.id]: {
            ...(prev[creatingLenh.id] || {}),
            at: prev[creatingLenh.id]?.at || nowIso,
            soCayTP: cay,
            kgTP: kg,
            giaNhuom: gia,
            ghiChu: ghiChuGiao.trim(),
          },
        };
        try {
          localStorage.setItem("mimin_nhuom_da_xong_ids", JSON.stringify(next));
          window.dispatchEvent(new Event("mimin:nhuom-done"));
        } catch { /* ignore */ }
        return next;
      });
      toast.success(`🚚 Đã lưu phiếu giao hàng lệnh ${creatingLenh.id} (${kg.toLocaleString("vi-VN")} kg${cay > 0 ? ` · ${cay} cây` : ""})`);
      setCreatingLenh(null);
      await load();
    } finally {
      setSubmittingGiao(false);
    }
  };

  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;
  const totalMoc = useMemo(
    () => Math.round(xuatRows.reduce((s, l) => s + (Number(l.so_kg_det_thuc_te) || 0), 0) * 100) / 100,
    [xuatRows]
  );
  const totalTP = useMemo(
    () => Math.round(xuatRows.reduce((s, l) => {
      const ms = mauMap[l.id] || [];
      const tp = Number(l.so_kg_vai_tp ?? nhuomDoneMap[l.id]?.kgTP ?? ms.reduce((a, m) => a + (Number(m.so_kg_thuc_te) || 0), 0)) || 0;
      return s + tp;
    }, 0) * 100) / 100,
    [xuatRows, mauMap, nhuomDoneMap]
  );
  const totalCay = useMemo(
    () => xuatRows.reduce((s, l) => s + (Number(nhuomDoneMap[l.id]?.soCayTP || l.so_cay_moc) || 0), 0),
    [xuatRows, nhuomDoneMap]
  );

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-rose-800">🚚 Xuất phiếu giao hàng ({xuatRows.length} phiếu)</h3>
          <p className="text-xs text-slate-400">
            Tổng hợp các lô vải nhuộm xong chờ/đã tạo phiếu giao hàng về Kho vải thành phẩm.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <DataViewToggle onChange={setViewMode} />
          <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-1 font-bold text-blue-700">
            Mộc: {totalMoc.toLocaleString("vi-VN")} kg
          </span>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-bold text-emerald-700">
            Vải TP: {totalTP.toLocaleString("vi-VN")} kg
          </span>
          <span className="rounded-full bg-violet-50 border border-violet-200 px-2.5 py-1 font-bold text-violet-700">
            {totalCay} cây
          </span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50"
          >
            ↻ Tải lại
          </button>
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-slate-400">Đang tải danh sách phiếu xuất kho giao hàng...</p>
      ) : xuatRows.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          Chưa có phiếu xuất hàng nào. Bấm <b>Tạo phiếu xuất hàng</b> trong tab <b>Lệnh đang nhuộm</b> để chuyển qua đây.
        </p>
      ) : viewMode === "card" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {xuatRows.map((l) => {
            const ms = mauMap[l.id] || [];
            const firstMau = ms[0];
            const cc = firstMau?.vai_sku ? (colorCodes[firstMau.vai_sku] || {}) : {};
            const doneInfo = nhuomDoneMap[l.id] || {};
            const kgMoc = Number(l.so_kg_det_thuc_te) || 0;
            const kgTP = Number(l.so_kg_vai_tp ?? doneInfo.kgTP ?? ms.reduce((s, m) => s + (Number(m.so_kg_thuc_te) || 0), 0)) || 0;
            const hhKg = kgMoc > 0 && kgTP > 0 ? Math.round((kgMoc - kgTP) * 100) / 100 : null;
            const hhPt = kgMoc > 0 && hhKg !== null ? (hhKg / kgMoc) * 100 : null;
            const cayShow = doneInfo.soCayTP || l.so_cay_moc || 0;
            return (
              <div key={`xuat-card-${l.id}`} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs space-y-3 hover:border-teal-400 transition">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-black text-slate-900 bg-slate-100 px-2 py-0.5 rounded">{l.id}</span>
                    {l.ma_lo_soi && <span className="font-mono font-bold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded">{l.ma_lo_soi}</span>}
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${l.trang_thai === "Hoan_thanh" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
                    {l.trang_thai === "Hoan_thanh" ? "🚚 Đã chuyển giao hàng" : "⏳ Chờ tạo phiếu giao"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 space-y-0.5">
                  <div>Màu: <b className="text-slate-900">{firstMau?.ten_mau || l.mau_nhuom || "—"}</b> {cc.maMau ? `(${cc.maMau})` : ""}</div>
                  <div>Xưởng nhuộm: <b className="text-slate-800">{l.ten_ncc_nhuom || l.xuong_nhuom || "—"}</b></div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg bg-blue-50 px-2.5 py-1.5">
                    <div className="text-[10px] text-blue-600 font-bold">Mộc</div>
                    <div className="font-mono font-bold text-blue-800">{kgMoc.toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div className="rounded-lg bg-emerald-50 px-2.5 py-1.5">
                    <div className="text-[10px] text-emerald-600 font-bold">Vải TP</div>
                    <div className="font-mono font-bold text-emerald-800">{kgTP.toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div className="rounded-lg bg-violet-50 px-2.5 py-1.5">
                    <div className="text-[10px] text-violet-600 font-bold">Cây / HH</div>
                    <div className="font-mono font-bold text-violet-800">{cayShow} cây{hhPt !== null ? ` · ${hhPt.toFixed(1)}%` : ""}</div>
                  </div>
                </div>
                <div className="flex justify-end gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setViewing(l.id)}
                    className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100 cursor-pointer"
                  >
                    Xem phiếu giao hàng
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteLenhDetNhuomClean(l.id, () => void load())}
                    className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Xóa lệnh nhuộm"
                  >
                    🗑️ Xóa
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[1120px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                <th className="px-3 py-2.5">Mã lệnh</th>
                <th className="px-3 py-2.5">Mã lot sợi / Loại sợi</th>
                <th className="px-3 py-2.5">Màu nhuộm / Mã màu</th>
                <th className="px-3 py-2.5">Xưởng nhuộm</th>
                <th className="px-3 py-2.5 text-right">Kg mộc</th>
                <th className="px-3 py-2.5 text-right">Kg vải TP</th>
                <th className="px-3 py-2.5 text-center">Hao hụt nhuộm</th>
                <th className="px-3 py-2.5 text-right">Số cây</th>
                <th className="px-3 py-2.5 text-center">Trạng thái</th>
                <th className="px-3 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {xuatRows.map((l) => {
                const ms = mauMap[l.id] || [];
                const firstMau = ms[0];
                const cc = firstMau?.vai_sku ? (colorCodes[firstMau.vai_sku] || {}) : {};
                const doneInfo = nhuomDoneMap[l.id] || {};
                const kgMoc = Number(l.so_kg_det_thuc_te) || 0;
                const kgTP = Number(l.so_kg_vai_tp ?? doneInfo.kgTP ?? ms.reduce((s, m) => s + (Number(m.so_kg_thuc_te) || 0), 0)) || 0;
                const hhKg = kgMoc > 0 && kgTP > 0 ? Math.round((kgMoc - kgTP) * 100) / 100 : null;
                const hhPt = kgMoc > 0 && hhKg !== null ? (hhKg / kgMoc) * 100 : null;
                const cayShow = doneInfo.soCayTP || l.so_cay_moc || 0;
                return (
                  <tr key={l.id} className="border-b border-slate-100 last:border-0 hover:bg-rose-50/30">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-800">{l.id}</div>
                      {doneInfo.ghiChu && (
                        <div className="mt-0.5 max-w-[180px] truncate text-[10px] text-slate-500" title={doneInfo.ghiChu}>
                          {doneInfo.ghiChu}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-[11px] font-bold text-violet-700">{l.ma_lo_soi || "—"}</div>
                      <div className="text-[11px] text-slate-500">{l.ten_soi || "—"}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300 shrink-0"
                          style={{ backgroundColor: guessHex(l.mau_nhuom || "") }}
                        />
                        {l.mau_nhuom || "—"}
                      </div>
                      {(firstMau?.vai_sku || cc.maMau) && (
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                          {firstMau?.vai_sku}{cc.maMau ? ` · ${cc.maMau}` : ""}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{l.ten_ncc_nhuom || l.xuong_nhuom || "—"}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-blue-700 whitespace-nowrap">
                      {kgMoc.toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                      {kgTP > 0 ? `${kgTP.toLocaleString("vi-VN")} kg` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      {hhKg !== null && hhPt !== null ? (
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${hhPt > 10
                            ? "border-rose-300 bg-rose-50 text-rose-700"
                            : hhPt > 5
                              ? "border-amber-300 bg-amber-50 text-amber-800"
                              : "border-emerald-300 bg-emerald-50 text-emerald-700"
                            }`}
                        >
                          {hhKg.toLocaleString("vi-VN")} kg ({hhPt.toFixed(1)}%)
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-700 whitespace-nowrap">
                      {cayShow > 0 ? `${cayShow} cây` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      {l.trang_thai === "Hoan_thanh" ? (
                        <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          🚚 Đã chuyển giao hàng
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                          ⏳ Chờ tạo phiếu giao
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setViewing(l.id)}
                        className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100 cursor-pointer"
                      >
                        Xem phiếu giao hàng
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteLenhDetNhuomClean(l.id, () => void load())}
                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Xóa lệnh nhuộm"
                      >
                        🗑️ Xóa
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {creatingLenh && (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-emerald-800">🚚 Tạo phiếu giao hàng</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Lệnh <b>{creatingLenh.id}</b> · Lot sợi <b className="text-violet-700">{creatingLenh.ma_lo_soi || "—"}</b> · Màu <b>{creatingLenh.mau_nhuom || "—"}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreatingLenh(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-50"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Số cây mộc</div>
                <div className="font-mono font-bold text-slate-800">{creatingLenh.so_cay_moc || 0} cây</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Kg mộc đầu vào</div>
                <div className="font-mono font-bold text-blue-700">{(Number(creatingLenh.so_kg_det_thuc_te) || 0).toLocaleString("vi-VN")} kg</div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="font-bold text-slate-700">Số cây TP</span>
                <input
                  type="number"
                  min={0}
                  value={soCayTP}
                  onChange={(e) => setSoCayTP(e.target.value)}
                  placeholder="cây"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono font-bold focus:border-emerald-500 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="font-bold text-slate-700">Kg vải TP *</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={kgVaiTP}
                  onChange={(e) => setKgVaiTP(e.target.value)}
                  placeholder="0.0"
                  className="mt-1 w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-mono font-bold text-emerald-900 focus:border-emerald-500 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="font-bold text-slate-700">Đơn giá nhuộm *</span>
                <input
                  type="number"
                  min={0}
                  value={giaNhuom}
                  onChange={(e) => setGiaNhuom(e.target.value)}
                  placeholder="đ/kg"
                  className="mt-1 w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-mono font-bold text-amber-900 focus:border-amber-500 focus:outline-none"
                />
              </label>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 flex items-center justify-between">
              <div className="text-[11px] text-emerald-800">
                <b>Tổng tiền nhuộm</b> ({(parseFloat(kgVaiTP) || 0).toLocaleString("vi-VN")} kg × {(parseFloat(giaNhuom) || 0).toLocaleString("vi-VN")}đ/kg)
              </div>
              <div className="text-base font-black text-emerald-700 tabular-nums">
                {Math.round((parseFloat(kgVaiTP) || 0) * (parseFloat(giaNhuom) || 0)).toLocaleString("vi-VN")} đ
              </div>
            </div>
            <label className="block">
              <span className="font-bold text-slate-700">Ghi chú giao hàng</span>
              <input
                type="text"
                value={ghiChuGiao}
                onChange={(e) => setGhiChuGiao(e.target.value)}
                placeholder="VD: Giao đợt 1 về kho vải thành phẩm..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCreatingLenh(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submittingGiao}
                onClick={() => void handleConfirmPhieuGiao()}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submittingGiao ? "Đang tạo..." : "✓ Xác nhận & Tạo phiếu giao hàng"}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewLenh && (
        <TongChiTietLenhNhuomModal
          lenh={viewLenh}
          maus={mauMap[viewLenh.id] || []}
          nccList={nccList || []}
          showConfirmGiaoHang
          onConfirmGiaoHang={() => void load()}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function MaSoiDangNhuomTab() {
  const { user } = useSession();
  const [khoSoi, setKhoSoi] = useState<KhoItem[]>([]);
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [viewingSku, setViewingSku] = useState<{ sku: string; tenSoi: string; tonKho: number; tongXuat: number } | null>(null);
  const [editingSku, setEditingSku] = useState<{
    sku: string;
    tenSoi: string;
    tonKho: number;
    hasKhoRow: boolean;
  } | null>(null);
  const [editTenSoi, setEditTenSoi] = useState("");
  const [editTonKho, setEditTonKho] = useState("");
  const [savingSku, setSavingSku] = useState(false);

  const getMatchedLenhsForSku = useCallback(
    (skuUpper: string) =>
      lenhs.filter((l) =>
        String(l.ma_lo_soi || "")
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .includes(skuUpper)
      ),
    [lenhs]
  );

  const openEditSkuModal = (r: { sku: string; tenSoi: string; tonKhoSoi: number }) => {
    const skuUpper = r.sku.trim().toUpperCase();
    const hasKhoRow = khoSoi.some((k) => String(k.sku || "").trim().toUpperCase() === skuUpper);
    setEditingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKhoSoi, hasKhoRow });
    setEditTenSoi(r.tenSoi);
    setEditTonKho(String(r.tonKhoSoi));
  };

  const handleSaveEditSku = async () => {
    if (!sb || !editingSku) return;
    const tenMoi = editTenSoi.trim();
    if (!tenMoi) {
      toast.error("Vui lòng nhập tên sợi / loại vải mộc");
      return;
    }
    setSavingSku(true);
    try {
      const skuUpper = editingSku.sku.trim().toUpperCase();
      if (editingSku.hasKhoRow) {
        const tonNum = Math.max(0, Number(editTonKho.replace(",", ".")) || 0);
        const { error: khoErr } = await sb
          .from("kho")
          .update({ ten_vt: tenMoi, ton_kho: tonNum })
          .eq("sku", editingSku.sku);
        if (khoErr) {
          toast.error(`Lỗi cập nhật kho: ${khoErr.message}`);
          return;
        }
      }
      const matched = getMatchedLenhsForSku(skuUpper);
      for (const l of matched) {
        await sb.from("lenh_det_nhuom").update({ ten_soi: tenMoi }).eq("id", l.id);
      }
      toast.success(`Đã cập nhật thông tin mã ${editingSku.sku}`);
      setEditingSku(null);
      await load();
    } finally {
      setSavingSku(false);
    }
  };

  const handleDeleteSku = async (r: { sku: string; tenSoi: string }) => {
    if (!sb) return;
    const skuUpper = r.sku.trim().toUpperCase();
    const matched = getMatchedLenhsForSku(skuUpper);
    if (!canUserDeleteSkuAtStage(user, matched, "nhuom")) {
      toast.error("Chỉ nhà cung cấp Nhuộm phụ trách khi lệnh đang ở khâu Nhuộm mới có quyền xoá.");
      return;
    }
    const hasKhoRow = khoSoi.some((k) => String(k.sku || "").trim().toUpperCase() === skuUpper);
    const msg = `Xoá mã "${r.sku}" (${r.tenSoi})?\n\nThao tác này sẽ xoá ${matched.length} lệnh sản xuất liên quan (công nợ & màu nhuộm)${hasKhoRow ? " và bản ghi tồn kho sợi" : ""}. Không thể hoàn tác.`;
    if (!window.confirm(msg)) return;

    for (const l of matched) {
      await sb.from("cong_no_gia_cong_vai").delete().eq("lenh_id", l.id);
      await sb.from("lenh_nhuom_mau").delete().eq("lenh_id", l.id);
      await sb.from("lenh_det_nhuom").delete().eq("id", l.id);
    }
    if (hasKhoRow) {
      await sb.from("kho").delete().eq("sku", r.sku);
    }
    toast.success(`Đã xoá mã ${r.sku}`);
    await load();
  };

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    try {
      const [kRes, lRes] = await Promise.all([
        sb.from("kho").select("*").ilike("loai", "%soi%").order("ten_vt"),
        sb.from("lenh_det_nhuom").select("*").order("ngay_tao", { ascending: false }).limit(200),
      ]);
      setKhoSoi(kRes.data || []);
      setLenhs(lRes.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const map = new Map<string, {
      sku: string;
      tenSoi: string;
      tonKhoSoi: number;
      tongXuatSoi: number;
      tongKgMoc: number;
      tongCay: number;
      soLanXuat: number;
      kgDangNhuom: number;
      kgDaHoanThanh: number;
      kgChoNhuom: number;
      soLenhDangNhuom: number;
      soLenhHoanThanh: number;
      soLenhCho: number;
      soLenhChuaNhanMoc: number;
      maus: Set<string>;
      colorStats: Map<string, { mau: string; soCay: number; kgMoc: number; soLan: number }>;
    }>();

    const ensure = (skuRaw: string, tenRaw?: string, ton = 0) => {
      const sku = skuRaw.trim().toUpperCase();
      if (!sku) return null;
      const cur = map.get(sku) || {
        sku,
        tenSoi: String(tenRaw || sku).replace(/^Sợi\s+Sợi\s+/i, "Sợi "),
        tonKhoSoi: ton,
        tongXuatSoi: 0,
        tongKgMoc: 0,
        tongCay: 0,
        soLanXuat: 0,
        kgDangNhuom: 0,
        kgDaHoanThanh: 0,
        kgChoNhuom: 0,
        soLenhDangNhuom: 0,
        soLenhHoanThanh: 0,
        soLenhCho: 0,
        soLenhChuaNhanMoc: 0,
        maus: new Set<string>(),
        colorStats: new Map<string, { mau: string; soCay: number; kgMoc: number; soLan: number }>(),
      };
      if (tenRaw && cur.tenSoi === cur.sku) {
        cur.tenSoi = String(tenRaw).replace(/^Sợi\s+Sợi\s+/i, "Sợi ");
      }
      map.set(sku, cur);
      return cur;
    };

    for (const k of khoSoi) {
      const row = ensure(k.sku, k.ten_vt, Number(k.ton_kho) || 0);
      if (row) row.tonKhoSoi = Number(k.ton_kho) || 0;
    }

    for (const l of lenhs) {
      const skus = String(l.ma_lo_soi || "").split(",").map((s) => s.trim()).filter(Boolean);
      const count = skus.length || 1;
      const kgSoi = (Number(l.so_kg_soi) || 0) / count;
      const kgMoc = (Number(l.so_kg_det_thuc_te) || 0) / count;
      const kgTP = (Number(l.so_kg_vai_tp) || 0) / count;
      const meta = parseCayMocMeta(l.ghi_chu);
      const cayFromOrder = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
      const cayPerSku = Math.round(cayFromOrder / count);
      const mausList = l.mau_nhuom
        ? String(l.mau_nhuom).split(",").map((m) => m.trim()).filter(Boolean)
        : [];
      const daNhanMoc = l.trang_thai === "Dang_nhuom" || l.trang_thai === "Hoan_thanh";
      for (const s of skus) {
        const row = ensure(s, l.ten_soi);
        if (!row) continue;
        if (!daNhanMoc) {
          row.soLenhChuaNhanMoc += 1;
          continue;
        }
        row.tongXuatSoi += kgSoi;
        row.tongKgMoc += kgMoc;
        row.tongCay += cayPerSku;
        row.soLanXuat += 1;
        if (l.trang_thai === "Hoan_thanh") {
          row.kgDaHoanThanh += kgTP > 0 ? kgTP : kgMoc;
          row.soLenhHoanThanh += 1;
        } else if (l.trang_thai === "Dang_nhuom") {
          row.kgDangNhuom += kgMoc;
          row.soLenhDangNhuom += 1;
        } else {
          row.kgChoNhuom += kgMoc;
          row.soLenhCho += 1;
        }
        for (const m of mausList) {
          row.maus.add(m);
          const mKey = m.toUpperCase();
          const cs = row.colorStats.get(mKey) || { mau: m, soCay: 0, kgMoc: 0, soLan: 0 };
          cs.soCay += Math.round(cayPerSku / (mausList.length || 1));
          cs.kgMoc = Math.round((cs.kgMoc + kgMoc / (mausList.length || 1)) * 100) / 100;
          cs.soLan += 1;
          row.colorStats.set(mKey, cs);
        }
      }
    }

    return Array.from(map.values())
      .filter((r) => r.soLanXuat > 0 && r.tongKgMoc > 0)
      .sort((a, b) => (b.kgDangNhuom > 0 ? 1 : 0) - (a.kgDangNhuom > 0 ? 1 : 0) || b.tongKgMoc - a.tongKgMoc);
  }, [khoSoi, lenhs]);

  const dangNhuomCount = rows.filter((r) => r.tonKhoSoi > 0.01 || r.kgDangNhuom > 0.01 || r.kgChoNhuom > 0.01).length;
  const hoanThanhCount = rows.length - dangNhuomCount;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-rose-800">📦 Đã nhận mộc ({rows.length} mã)</h3>
          <p className="text-xs text-slate-400">
            Lệnh nhuộm của mã sợi chỉ được xem là <b>Hoàn thành</b> khi toàn bộ số kg sợi đã nhuộm xong và không còn tồn kho sợi chưa xuất
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <DataViewToggle onChange={setViewMode} />
          <span className="rounded-full bg-rose-100 px-2.5 py-1 font-bold text-rose-700">🎨 Đang nhuộm / còn kg: {dangNhuomCount}</span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-700">✅ Hoàn thành: {hoanThanhCount}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-50"
          >
            ↻ Tải lại
          </button>
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-slate-400">Đang tải dữ liệu đã nhận mộc từ dệt...</p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">Chưa có mã sợi nào đang nhuộm.</p>
      ) : viewMode === "card" ? (
        <EntityCardGrid cols={3}>
          {rows.map((r) => {
            const kgConLai = Math.max(0, Math.round((r.kgDangNhuom + r.kgChoNhuom + r.tonKhoSoi) * 100) / 100);
            const tongMucTieu = r.tongKgMoc + r.tonKhoSoi;
            const doneForPct = Math.max(0, tongMucTieu - kgConLai);
            const pct = tongMucTieu > 0 ? Math.min(100, Math.round((doneForPct / tongMucTieu) * 100)) : 0;
            const hoanThanh = kgConLai <= 0.01 && r.soLenhHoanThanh > 0;
            const daNhanDuMocLoSoi = r.tonKhoSoi <= 0.01 && r.soLenhChuaNhanMoc === 0 && r.soLanXuat > 0;
            return (
              <div
                key={r.sku}
                onClick={() => setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKhoSoi, tongXuat: r.tongXuatSoi })}
                className="cursor-pointer rounded-2xl border border-teal-700/70 bg-gradient-to-br from-teal-900 via-teal-800 to-cyan-900 p-4 text-white shadow-md hover:shadow-xl hover:border-cyan-400 transition-all space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono font-bold text-xs bg-white/15 px-2.5 py-0.5 rounded-md text-cyan-100 border border-white/20">
                    {r.sku}
                  </span>
                  {hoanThanh ? (
                    <span className="rounded-full bg-emerald-400/25 border border-emerald-300/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                      ✅ Hoàn thành
                    </span>
                  ) : daNhanDuMocLoSoi ? (
                    <span className="rounded-full bg-emerald-400/25 border border-emerald-300/50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100">
                      ✅ Đã nhận đủ mộc lô sợi
                    </span>
                  ) : (
                    <span className="rounded-full bg-rose-400/25 border border-rose-300/40 px-2.5 py-0.5 text-[11px] font-bold text-rose-100">
                      🎨 Đang nhuộm
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-sm font-bold text-white">{r.tenSoi}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-full bg-white/15 border border-white/20 px-2 py-0.5 font-bold text-cyan-100">
                      {r.soLanXuat} lần xuất
                    </span>
                    <span className="rounded-full bg-white/15 border border-white/20 px-2 py-0.5 font-bold text-white">
                      {r.tongCay} cây
                    </span>
                    <span className="rounded-full bg-white/15 border border-white/20 px-2 py-0.5 font-bold text-amber-200">
                      {r.maus.size} màu
                    </span>
                  </div>
                  {r.colorStats.size > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {Array.from(r.colorStats.values()).map((c) => (
                        <span
                          key={c.mau}
                          className="rounded-md bg-black/20 border border-white/15 px-1.5 py-0.5 text-[10px] text-teal-100"
                        >
                          <b className="text-white">{c.mau}</b>: {c.soCay} cây · {(Math.round(c.kgMoc * 10) / 10).toLocaleString("vi-VN")} kg
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs border-t border-white/15 pt-2.5">
                  <div>
                    <div className="text-[10px] text-teal-200/80">Tổng mộc</div>
                    <div className="font-mono font-bold text-white">{(Math.round(r.tongKgMoc * 10) / 10).toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-teal-200/80">Đang nhuộm</div>
                    <div className="font-mono font-bold text-rose-200">
                      {(Math.round(r.kgDangNhuom * 10) / 10).toLocaleString("vi-VN")} kg
                      {r.soLenhDangNhuom > 0 ? ` (${r.soLenhDangNhuom} lệnh)` : ""}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-teal-200/80">Đã hoàn thành</div>
                    <div className="font-mono font-bold text-emerald-300">
                      {(Math.round(r.kgDaHoanThanh * 10) / 10).toLocaleString("vi-VN")} kg
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-teal-200/80">Sợi tồn kho</div>
                    <div className="font-mono font-semibold text-cyan-200">{r.tonKhoSoi.toLocaleString("vi-VN")} kg</div>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-teal-200/90">Tiến độ nhuộm</span>
                    <span className="font-mono font-bold text-white">{pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${hoanThanh ? "bg-emerald-400" : "bg-rose-400"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-cyan-100">Còn chưa nhuộm xong</span>
                  <span className="text-lg font-extrabold font-mono text-white">{kgConLai.toLocaleString("vi-VN")} kg</span>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKhoSoi, tongXuat: r.tongXuatSoi }); }}
                    className="w-full rounded-xl bg-white/95 py-2 text-xs font-bold text-teal-900 hover:bg-white transition"
                  >
                    Xem chi tiết mã sợi
                  </button>
                </div>
              </div>
            );
          })}
        </EntityCardGrid>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[980px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold text-slate-600 whitespace-nowrap">
                <th className="px-3 py-2.5">Mã sợi</th>
                <th className="px-3 py-2.5">Loại sợi / Màu</th>
                <th className="px-3 py-2.5 text-right">Tổng mộc</th>
                <th className="px-3 py-2.5 text-right">Đang nhuộm</th>
                <th className="px-3 py-2.5 text-right">Đã hoàn thành</th>
                <th className="px-3 py-2.5 text-right">Còn chưa nhuộm xong</th>
                <th className="px-3 py-2.5 text-right">Sợi tồn kho</th>
                <th className="px-3 py-2.5 w-36">Tiến độ nhuộm</th>
                <th className="px-3 py-2.5 text-center">Trạng thái</th>
                <th className="px-3 py-2.5 text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const kgConLai = Math.max(0, Math.round((r.kgDangNhuom + r.kgChoNhuom + r.tonKhoSoi) * 100) / 100);
                const tongMucTieu = r.tongKgMoc + r.tonKhoSoi;
                const doneForPct = Math.max(0, tongMucTieu - kgConLai);
                const pct = tongMucTieu > 0 ? Math.min(100, Math.round((doneForPct / tongMucTieu) * 100)) : 0;
                const hoanThanh = kgConLai <= 0.01 && r.soLenhHoanThanh > 0;
                const daNhanDuMocLoSoi = r.tonKhoSoi <= 0.01 && r.soLenhChuaNhanMoc === 0 && r.soLanXuat > 0;
                return (
                  <tr
                    key={r.sku}
                    onClick={() => setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKhoSoi, tongXuat: r.tongXuatSoi })}
                    className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-rose-50/40"
                  >
                    <td className="px-3 py-2.5 font-mono font-bold text-rose-700 whitespace-nowrap">{r.sku}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-800">{r.tenSoi}</div>
                      <div className="mt-0.5 text-[10px] font-bold text-slate-600">
                        {r.soLanXuat} lần xuất · {r.tongCay} cây · {r.maus.size} màu
                      </div>
                      {r.colorStats.size > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {Array.from(r.colorStats.values()).map((c) => (
                            <span
                              key={c.mau}
                              className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                            >
                              <b className="text-slate-800">{c.mau}</b>: {c.soCay} cây ({(Math.round(c.kgMoc * 10) / 10).toLocaleString("vi-VN")} kg)
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-700 whitespace-nowrap">
                      {(Math.round(r.tongKgMoc * 10) / 10).toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-rose-600 whitespace-nowrap">
                      {(Math.round(r.kgDangNhuom * 10) / 10).toLocaleString("vi-VN")} kg
                      {r.soLenhDangNhuom > 0 && <div className="text-[10px] font-normal text-slate-400">{r.soLenhDangNhuom} lệnh</div>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                      {(Math.round(r.kgDaHoanThanh * 10) / 10).toLocaleString("vi-VN")} kg
                      {r.soLenhHoanThanh > 0 && <div className="text-[10px] font-normal text-slate-400">{r.soLenhHoanThanh} lệnh</div>}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono font-extrabold whitespace-nowrap ${kgConLai > 0.01 ? "text-amber-700" : "text-emerald-700"}`}>
                      {kgConLai.toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                      {r.tonKhoSoi.toLocaleString("vi-VN")} kg
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${hoanThanh ? "bg-emerald-500" : "bg-rose-500"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] font-bold text-slate-600 w-8 text-right">{pct}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      {hoanThanh ? (
                        <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          ✅ Hoàn thành
                        </span>
                      ) : daNhanDuMocLoSoi ? (
                        <span className="inline-block rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          ✅ Đã nhận đủ mộc lô sợi
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          🎨 Đang nhuộm
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setViewingSku({ sku: r.sku, tenSoi: r.tenSoi, tonKho: r.tonKhoSoi, tongXuat: r.tongXuatSoi }); }}
                        className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                      >
                        Xem chi tiết
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {viewingSku && (
        <MaSoiChiTietModal
          sku={viewingSku.sku}
          tenSoi={viewingSku.tenSoi}
          tonKhoSoi={viewingSku.tonKho}
          tongDaXuatSoi={viewingSku.tongXuat}
          lenhs={lenhs}
          mode="nhuom"
          onRefresh={load}
          onClose={() => setViewingSku(null)}
        />
      )}
      {editingSku && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setEditingSku(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="font-mono text-xs font-bold text-teal-700">{editingSku.sku}</div>
                <h4 className="text-base font-extrabold text-slate-900">Sửa thông tin mã sợi / lô mộc</h4>
              </div>
              <button
                type="button"
                onClick={() => setEditingSku(null)}
                className="rounded-lg px-2 py-1 text-sm font-bold text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên sợi / loại vải mộc *</label>
                <input
                  type="text"
                  value={editTenSoi}
                  onChange={(e) => setEditTenSoi(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-teal-500 focus:outline-none"
                  placeholder="VD: Sợi DTY 150/144AA hoặc Vải mộc Cá sấu 4 chiều"
                />
              </div>
              {editingSku.hasKhoRow && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Sợi tồn kho (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={editTonKho}
                    onChange={(e) => setEditTonKho(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-semibold text-slate-900 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              )}
              {(() => {
                const matched = getMatchedLenhsForSku(editingSku.sku.trim().toUpperCase());
                if (matched.length === 0) return null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="font-bold text-slate-700">
                      Các lệnh thuộc mã này ({matched.length} lệnh)
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1.5">
                      {matched.map((l) => (
                        <div
                          key={l.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-teal-700 truncate">{l.id}</div>
                            <div className="text-[11px] text-slate-600 truncate">
                              {l.mau_nhuom || "Chưa gán màu"} · {Number(l.so_cay_moc) || 0} cây · {Number(l.so_kg_det_thuc_te) || 0} kg
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await deleteLenhDetNhuomClean(l.id);
                              if (ok) {
                                toast.success(`Đã xoá lệnh ${l.id}`);
                                await load();
                              }
                            }}
                            className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            Xoá lệnh
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setEditingSku(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={savingSku}
                onClick={() => void handleSaveEditSku()}
                className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {savingSku ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </div>
        </div>
      )}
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
    setLenhs(isHaiDuongUser(user) ? ls.filter(matchesHaiDuongLenh) : ls);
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
  const [viewMode, setViewMode] = useState<ViewMode>("list");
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
      {viewLenh && (
        <TongChiTietLenhNhuomModal
          lenh={viewLenh}
          maus={mauMap[viewLenh.id] || []}
          nccList={[]}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function TongChiTietLenhNhuomModal({
  lenh,
  maus,
  nccList,
  onClose,
  showConfirmGiaoHang,
  onConfirmGiaoHang,
}: {
  lenh: LenhDN;
  maus: NhuomMau[];
  nccList: any[];
  onClose: () => void;
  showConfirmGiaoHang?: boolean;
  onConfirmGiaoHang?: () => void;
}) {
  const [confirmingGiao, setConfirmingGiao] = useState(false);
  const [daXacNhanGiao, setDaXacNhanGiao] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      const raw = localStorage.getItem("mimin_xac_nhan_giao_hang_ids");
      const map = raw ? JSON.parse(raw) : {};
      return Boolean(map?.[lenh.id]);
    } catch {
      return false;
    }
  });

  const handleXacNhanGiaoHang = async () => {
    if (doneKgTP <= 0) {
      toast.error("Chưa nhập số lượng vải thành phẩm hoàn thành. Vui lòng nhập số lượng trước khi xác nhận giao hàng!");
      return;
    }
    setConfirmingGiao(true);
    try {
      if (sb && lenh.trang_thai !== "Hoan_thanh") {
        const { error } = await sb
          .from("lenh_det_nhuom")
          .update({ trang_thai: "Hoan_thanh" })
          .eq("id", lenh.id);
        if (error) {
          toast.error(`Lỗi xác nhận giao hàng: ${error.message}`);
          return;
        }
      }
      try {
        const raw = localStorage.getItem("mimin_xac_nhan_giao_hang_ids");
        const map = raw ? JSON.parse(raw) : {};
        map[lenh.id] = { at: new Date().toISOString() };
        localStorage.setItem("mimin_xac_nhan_giao_hang_ids", JSON.stringify(map));
        window.dispatchEvent(new Event("mimin:nhuom-done"));
      } catch { /* ignore */ }
      setDaXacNhanGiao(true);
      toast.success(`Đã xác nhận giao hàng lệnh ${lenh.id}`);
      if (onConfirmGiaoHang) onConfirmGiaoHang();
    } finally {
      setConfirmingGiao(false);
    }
  };
  const meta = parseCayMocMeta(lenh.ghi_chu);
  const cayList = meta.cay;
  const soCay = cayList.length > 0 ? cayList.length : (Number(lenh.so_cay_moc) || 0);
  const tongKgMoc = cayList.length > 0
    ? Math.round(cayList.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
    : (Number(lenh.so_kg_det_thuc_te) || 0);
  const kgSoi = Number(lenh.so_kg_soi) || 0;
  const tbKgCay = soCay > 0 ? Math.round((tongKgMoc / soCay) * 100) / 100 : 0;
  const haoHutKg = kgSoi > 0 && tongKgMoc > 0 ? Math.round((kgSoi - tongKgMoc) * 100) / 100 : null;
  const haoHutPt = kgSoi > 0 && haoHutKg !== null ? (haoHutKg / kgSoi) * 100 : null;

  const colorCodes: Record<string, { maMau?: string; maMauPTN?: string }> = useMemo(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_kho_vai_color_codes");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }, []);

  const doneInfo = useMemo(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem("mimin_nhuom_da_xong_ids");
      const map = raw ? JSON.parse(raw) : {};
      return (map?.[lenh.id] || null) as {
        at?: string;
        soCayTP?: number;
        kgTP?: number;
        giaNhuom?: number;
        ghiChu?: string;
        rollsTP?: Array<{ id: string; kg: string }>;
        giaVonMoc?: number;
        giaVonVaiTP?: number;
        hhDetPt?: number;
        hhNhuomPt?: number;
      } | null;
    } catch {
      return null;
    }
  }, [lenh.id]);

  const phieuImgs = useMemo(() => {
    if (typeof window === "undefined") return [] as Array<{ name?: string; dataUrl: string }>;
    try {
      const raw = localStorage.getItem(`mimin_nhuom_phieu_img_${lenh.id}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [lenh.id]);

  const doneRolls = Array.isArray(doneInfo?.rollsTP) ? doneInfo.rollsTP : [];
  const doneKgTP = Number(doneInfo?.kgTP) || 0;
  const doneSoCayTP = Number(doneInfo?.soCayTP) || doneRolls.length || 0;
  const doneGiaNhuom = Number(doneInfo?.giaNhuom) || Number(maus[0]?.gia_nhuom) || 0;
  const doneHhNhuomKg = tongKgMoc > 0 && doneKgTP > 0 ? Math.round((tongKgMoc - doneKgTP) * 100) / 100 : null;
  const doneHhNhuomPt = tongKgMoc > 0 && doneHhNhuomKg !== null ? (doneHhNhuomKg / tongKgMoc) * 100 : null;
  const doneThanhTienNhuom = doneKgTP > 0 && doneGiaNhuom > 0 ? Math.round(doneKgTP * doneGiaNhuom) : 0;

  const findNcc = (id?: string | null, name?: string | null) => {
    const cleanId = String(id || "").trim().toLowerCase();
    const cleanName = String(name || "").trim().toLowerCase();
    return nccList.find((n: any) => {
      const nId = String(n?.id || "").trim().toLowerCase();
      const nName = String(n?.ten || n?.ten_ncc || "").trim().toLowerCase();
      if (cleanId && nId === cleanId) return true;
      if (cleanName && nName && (nName === cleanName || nName.includes(cleanName) || cleanName.includes(nName))) return true;
      return false;
    });
  };

  const tenDet = lenh.ten_ncc_det || lenh.xuong_det || "Chưa cập nhật";
  const tenNhuom = lenh.ten_ncc_nhuom || lenh.xuong_nhuom || "Chưa cập nhật";
  const nccDet = findNcc(lenh.ncc_det_id, tenDet);
  const nccNhuom = findNcc(lenh.ncc_nhuom_id, tenNhuom);
  const ghiChuList = [meta.note?.trim(), meta.kyXuat?.ghiChu?.trim()].filter(Boolean);

  const [appliedColorGiao, setAppliedColorGiao] = useState<RollColorAppliedEntry | null>(
    () => loadRollColorAppliedMap()[lenh.id] || null
  );
  const [showQrGiao, setShowQrGiao] = useState(false);

  const shortIdGiao = lenh.id.split("-").pop() || "001";
  const primaryMauGiao = maus[0]?.ten_mau || lenh.mau_nhuom || "";
  const primaryVaiSkuGiao = maus[0]?.vai_sku || "";
  const primaryCcGiao = primaryVaiSkuGiao ? (colorCodes[primaryVaiSkuGiao] || {}) : {};
  const tpDisplayRolls = doneRolls.length > 0
    ? doneRolls.map((r, idx) => ({
        maCay: `${shortIdGiao}-C${String(idx + 1).padStart(2, "0")}`,
        kg: parseFloat(String(r.kg || "0").replace(",", ".")) || 0,
      }))
    : cayList.map((c) => ({ maCay: c.maCay, kg: Number(c.kg) || 0 }));

  const handleApplyColorGiao = () => {
    if (tpDisplayRolls.length === 0) {
      toast.error("Chưa có danh sách cây vải thành phẩm để áp dụng mã màu");
      return;
    }
    const entry: RollColorAppliedEntry = {
      mauNhuom: primaryMauGiao,
      maMauPTN: primaryCcGiao.maMauPTN || "",
      maVai: primaryVaiSkuGiao,
      appliedRolls: tpDisplayRolls.map((r) => r.maCay),
      appliedAt: new Date().toISOString(),
    };
    saveRollColorAppliedEntry(lenh.id, entry);
    setAppliedColorGiao(entry);
    toast.success(
      `🎨 Đã áp dụng màu ${primaryMauGiao}${primaryCcGiao.maMauPTN ? ` (${primaryCcGiao.maMauPTN})` : ""} lên ${tpDisplayRolls.length} cây vải!`
    );
  };

  if (typeof document === "undefined") return null;
  return (
    <>
    {createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/60 p-4 sm:p-6 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-[94vw] max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-300 bg-slate-200 shadow-2xl">
        {/* Header */}
        <div className="flex flex-nowrap items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 sm:px-6 py-4">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-teal-800">
                Tổng chi tiết lệnh {lenh.id}
              </h2>
              {lenh.ma_lo_soi && (
                <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-xs font-bold text-violet-700">
                  {lenh.ma_lo_soi}
                </span>
              )}
              <Badge status={lenh.trang_thai} />
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Tổng hợp đầy đủ thông tin từ <b>Sợi → Dệt xuất mộc → Mã màu vải &amp; Màu nhuộm</b>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showConfirmGiaoHang && (
              daXacNhanGiao && doneKgTP > 0 ? (
                <span className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
                  ✅ Đã xác nhận giao hàng
                </span>
              ) : (
                <button
                  type="button"
                  disabled={confirmingGiao || doneKgTP <= 0}
                  onClick={() => void handleXacNhanGiaoHang()}
                  title={doneKgTP <= 0 ? "Chưa nhập số lượng hoàn thành — không thể xác nhận giao hàng" : "Xác nhận giao hàng"}
                  className="rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {confirmingGiao
                    ? "Đang xác nhận..."
                    : doneKgTP <= 0
                      ? "🔒 Chưa nhập SL (Không thể xác nhận)"
                      : "✅ Xác nhận giao hàng"}
                </button>
              )
            )}
            {doneInfo && (
              <button
                type="button"
                onClick={() => inPhieuGiaoHang(lenh, maus, doneInfo, colorCodes)}
                className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                🚚 In phiếu giao hàng
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              ✕ Đóng
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs sm:text-sm">
          {/* PHẦN 1: THÔNG TIN SỢI */}
          <div className="rounded-2xl border border-indigo-200 bg-white p-4 space-y-3 shadow-sm">
            <div className="text-xs font-black uppercase tracking-wide text-indigo-800">
              1. Thông tin Sợi
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Mã lệnh</div>
                <div className="font-mono font-bold text-slate-900">{lenh.id}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Mã lot sợi</div>
                <div className="font-mono font-bold text-violet-700">{lenh.ma_lo_soi || "—"}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Loại sợi</div>
                <div className="font-bold text-slate-900">{lenh.ten_soi || "—"}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Kg sợi xuất dệt</div>
                <div className="font-mono font-extrabold text-indigo-700">
                  {kgSoi > 0 ? `${kgSoi.toLocaleString("vi-VN")} kg` : "Chưa ghi nhận"}
                </div>
              </div>
              {lenh.gia_soi_binh_quan != null && lenh.gia_soi_binh_quan > 0 && (
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Đơn giá sợi BQ</div>
                  <div className="font-mono font-bold text-slate-800">
                    {lenh.gia_soi_binh_quan.toLocaleString("vi-VN")}đ/kg
                  </div>
                </div>
              )}
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Ngày tạo lệnh</div>
                <div className="font-semibold text-slate-700">{fmtDT(lenh.ngay_tao)}</div>
              </div>
            </div>
          </div>

          {/* PHẦN 2: THÔNG TIN DỆT XUẤT MỘC */}
          <div className="rounded-2xl border border-teal-200 bg-white p-4 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black uppercase tracking-wide text-teal-800">
                2. Thông tin Dệt xuất mộc
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 font-bold text-blue-700">
                  {tongKgMoc.toLocaleString("vi-VN")} kg mộc · {soCay} cây
                </span>
                {haoHutKg !== null && haoHutPt !== null && (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-bold text-amber-800">
                    Hao hụt dệt: {haoHutKg.toLocaleString("vi-VN")} kg ({haoHutPt.toFixed(1)}%)
                  </span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2">
                <div className="text-[10px] font-semibold uppercase text-slate-400">Xưởng dệt / NCC dệt</div>
                <div className="font-bold text-slate-900">{tenDet}</div>
                {(nccDet?.dia_chi || nccDet?.sdt) && (
                  <div className="text-[11px] text-slate-500">
                    {[nccDet?.dia_chi, nccDet?.sdt ? `SĐT: ${nccDet.sdt}` : ""].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Ngày xuất mộc</div>
                <div className="font-bold text-slate-800">
                  {lenh.ngay_xuat_moc ? fmtDT(lenh.ngay_xuat_moc) : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Người ký giao</div>
                <div className="font-bold text-slate-800">{meta.kyXuat?.nguoiGiao || "—"}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Tổng số cây</div>
                <div className="font-mono font-bold text-slate-900">{soCay} cây</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">Tổng kg vải mộc</div>
                <div className="font-mono font-bold text-blue-700">{tongKgMoc.toLocaleString("vi-VN")} kg</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-slate-400">TB kg / cây</div>
                <div className="font-mono font-bold text-slate-800">{tbKgCay.toLocaleString("vi-VN")} kg</div>
              </div>
              {ghiChuList.length > 0 && (
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Ghi chú</div>
                  <div className="text-slate-700">{ghiChuList.join(" · ")}</div>
                </div>
              )}
            </div>

          </div>

          {/* PHẦN 3: THÔNG TIN MÃ MÀU VẢI & MÀU NHUỘM */}
          <div className="rounded-2xl border border-rose-200 bg-white p-4 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black uppercase tracking-wide text-rose-800">
                3. Thông tin Mã màu vải &amp; Màu nhuộm
              </div>
              <span className="text-[11px] text-slate-600">
                NCC nhuộm: <b className="text-slate-900">{tenNhuom}</b>
                {nccNhuom?.sdt ? ` · SĐT: ${nccNhuom.sdt}` : ""}
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[720px] text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold">
                  <tr>
                    <th className="px-3 py-2 text-left">Màu nhuộm</th>
                    <th className="px-3 py-2 text-left">Mã vải</th>
                    <th className="px-3 py-2 text-left">Mã màu (PTN)</th>
                    <th className="px-3 py-2 text-right">Số cây / Kg DK</th>
                    {showConfirmGiaoHang && <th className="px-3 py-2 text-right">Giá nhuộm</th>}
                    <th className="px-3 py-2 text-right">Kg vải TP</th>
                    <th className="px-3 py-2 text-center">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {maus.length > 0 ? (
                    maus.map((m) => {
                      let hex = guessHex(m.ten_mau);
                      let soCayDK: number | null = null;
                      try {
                        const gc = JSON.parse((m as any).ghi_chu || "");
                        hex = gc.hex || hex;
                        soCayDK = gc.so_cay || null;
                      } catch {
                        hex = (m as any).ghi_chu || hex;
                      }
                      const cc = colorCodes[m.vai_sku] || {};
                      const autoMaMau = (m.ten_mau || "").match(/\b\d{2,4}[A-Z]?\b/i)?.[0] || "";
                      return (
                        <tr key={m.id}>
                          <td className="px-3 py-2 font-bold text-slate-900">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300 shrink-0"
                                style={{ backgroundColor: hex }}
                              />
                              {m.ten_mau}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono font-bold text-teal-700">{m.vai_sku || "—"}</td>
                          <td className="px-3 py-2 font-sans font-bold tracking-wide text-violet-700" style={{ fontFeatureSettings: '"zero" 0' }}>{cc.maMauPTN || "—"}</td>
                          <td className="px-3 py-2 text-right font-mono text-slate-700">
                            {soCayDK != null ? `${soCayDK} cây` : `${(Number(m.so_kg_du_kien) || 0).toLocaleString("vi-VN")} kg`}
                          </td>
                          {showConfirmGiaoHang && (
                            <td className="px-3 py-2 text-right font-mono font-bold text-amber-800">
                              {(() => {
                                const g = getDonGiaNhuomChuan(m.vai_sku, m.ten_mau, m.gia_nhuom);
                                return g > 0 ? `${g.toLocaleString("vi-VN")}đ/kg` : "—";
                              })()}
                            </td>
                          )}
                          <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">
                            {m.so_kg_thuc_te != null
                              ? `${Number(m.so_kg_thuc_te).toLocaleString("vi-VN")} kg`
                              : doneKgTP > 0
                                ? `${doneKgTP.toLocaleString("vi-VN")} kg`
                                : "—"}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {m.trang_thai === "HoanThanh" || Boolean(doneInfo) ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                ✅ Đã xong
                              </span>
                            ) : (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                🎨 Đang nhuộm
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-3 py-3 text-center text-slate-500">
                        Màu nhuộm: <b>{lenh.mau_nhuom || "Chưa cập nhật"}</b> · Tổng mộc: <b>{tongKgMoc.toLocaleString("vi-VN")} kg</b> ({soCay} cây)
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* PHẦN 4: SỐ LƯỢNG VẢI THÀNH PHẨM ĐÃ NHẬP & HAO HỤT */}
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black uppercase tracking-wide text-emerald-800">
                4. Số lượng vải thành phẩm đã nhập &amp; Hao hụt
              </div>
              {doneInfo?.at && (
                <span className="text-[11px] text-slate-500">
                  Cập nhật: <b className="text-slate-700">{fmtDT(doneInfo.at)}</b>
                </span>
              )}
            </div>

            {!doneInfo && doneKgTP === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-center text-slate-400">
                Chưa nhập số lượng vải thành phẩm hoàn thành cho lệnh này.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-blue-600">Mộc đầu vào</div>
                    <div className="font-mono text-sm font-black text-blue-800 mt-0.5">
                      {tongKgMoc.toLocaleString("vi-VN")} kg
                    </div>
                    <div className="text-[10px] text-blue-600">{soCay} cây mộc</div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-emerald-600">Vải TP hoàn thành</div>
                    <div className="font-mono text-sm font-black text-emerald-800 mt-0.5">
                      {doneKgTP.toLocaleString("vi-VN")} kg
                    </div>
                    <div className="text-[10px] text-emerald-600">{doneSoCayTP} cây TP</div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-amber-700">Hao hụt nhuộm</div>
                    <div className="font-mono text-sm font-black text-amber-800 mt-0.5">
                      {doneHhNhuomKg !== null ? `${doneHhNhuomKg.toLocaleString("vi-VN")} kg` : "—"}
                    </div>
                    <div className="text-[10px] text-amber-700">
                      {doneHhNhuomPt !== null ? `${doneHhNhuomPt.toFixed(1)}%` : "Mộc - Vải TP"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-violet-600">Đơn giá nhuộm</div>
                    <div className="font-mono text-sm font-black text-violet-800 mt-0.5">
                      {doneGiaNhuom > 0 ? `${doneGiaNhuom.toLocaleString("vi-VN")}đ/kg` : "—"}
                    </div>
                    <div className="text-[10px] text-violet-600">Theo kg vải TP</div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-rose-600">Thành tiền nhuộm</div>
                    <div className="font-mono text-sm font-black text-rose-800 mt-0.5">
                      {doneThanhTienNhuom > 0 ? `${doneThanhTienNhuom.toLocaleString("vi-VN")}đ` : "—"}
                    </div>
                    <div className="text-[10px] text-rose-600">TP × Đơn giá</div>
                  </div>
                </div>

                {(Number(doneInfo?.giaVonMoc) > 0 || Number(doneInfo?.giaVonVaiTP) > 0) && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-[11px]">
                    {Number(doneInfo?.giaVonMoc) > 0 && (
                      <span>Giá vốn mộc: <b className="font-mono text-indigo-800">{Math.round(Number(doneInfo?.giaVonMoc)).toLocaleString("vi-VN")}đ/kg</b></span>
                    )}
                    {doneInfo?.hhDetPt != null && (
                      <span>HH dệt: <b className="font-mono text-slate-700">{Number(doneInfo.hhDetPt).toFixed(1)}%</b></span>
                    )}
                    {doneInfo?.hhNhuomPt != null && (
                      <span>HH nhuộm: <b className="font-mono text-amber-800">{Number(doneInfo.hhNhuomPt).toFixed(1)}%</b></span>
                    )}
                    {Number(doneInfo?.giaVonVaiTP) > 0 && (
                      <span>Giá vốn vải TP: <b className="font-mono text-emerald-800">{Math.round(Number(doneInfo?.giaVonVaiTP)).toLocaleString("vi-VN")}đ/kg</b></span>
                    )}
                  </div>
                )}

                {doneInfo?.ghiChu && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px] text-amber-950">
                    <b>Ghi chú phiếu:</b> {doneInfo.ghiChu}
                  </div>
                )}

                {doneRolls.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="mb-1.5 text-[11px] font-bold text-slate-700">
                      Chi tiết từng cây vải thành phẩm đã nhập ({doneRolls.length} cây)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                      {tpDisplayRolls.map((r, idx) => (
                        <div
                          key={`tp-detail-${lenh.id}-${r.maCay}-${idx}`}
                          className="flex flex-col gap-0.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 text-[11px] font-mono"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <b className="text-emerald-800">{r.maCay}</b>
                            <span className="font-bold text-slate-900">
                              {r.kg.toLocaleString("vi-VN")} kg
                            </span>
                          </div>
                          {appliedColorGiao && (
                            <div className="truncate text-[10px] font-bold text-teal-800">
                              🎨 {appliedColorGiao.mauNhuom}
                              {appliedColorGiao.maMauPTN ? ` · ${appliedColorGiao.maMauPTN}` : ""}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {phieuImgs.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="mb-1.5 text-[11px] font-bold text-slate-700">
                      Ảnh phiếu giao hàng đã úp ({phieuImgs.length} ảnh)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {phieuImgs.map((img, idx) => (
                        <a
                          key={`img-${lenh.id}-${idx}`}
                          href={img.dataUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block overflow-hidden rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-400"
                          title={img.name || `Ảnh phiếu ${idx + 1}`}
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.name || `Ảnh phiếu ${idx + 1}`}
                            className="h-24 w-24 object-cover"
                          />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Footer: Áp dụng mã màu & In tem mã QR (chỉ hiện bên kho Nhuộm khi xuất phiếu giao hàng) */}
        {showConfirmGiaoHang && (
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-5 sm:px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleApplyColorGiao}
              className="rounded-xl border border-violet-300 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100 transition cursor-pointer"
            >
              🎨 Áp dụng mã màu lên cây vải ({tpDisplayRolls.length} cây)
            </button>
            <button
              type="button"
              onClick={() => setShowQrGiao(true)}
              className="rounded-xl border border-teal-300 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100 transition cursor-pointer"
            >
              🏷️ In tem mã QR ({tpDisplayRolls.length} cây)
            </button>
          </div>
          {appliedColorGiao && (
            <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800">
              🎨 Đã gắn màu: {appliedColorGiao.mauNhuom}
              {appliedColorGiao.maMauPTN ? (
                <span className="font-mono text-violet-700">· {appliedColorGiao.maMauPTN}</span>
              ) : null}
              <span>({appliedColorGiao.appliedRolls.length} cây)</span>
            </span>
          )}
        </div>
        )}
      </div>
    </div>,
    document.body
    )}
    {showQrGiao && (
      <RollQrLabelModal
        lenhId={lenh.id}
        maLoSoi={lenh.ma_lo_soi || ""}
        loaiSoi={lenh.ten_soi || ""}
        mauNhuom={appliedColorGiao?.mauNhuom || primaryMauGiao}
        maMauPTN={appliedColorGiao?.maMauPTN || primaryCcGiao.maMauPTN || ""}
        maVai={appliedColorGiao?.maVai || primaryVaiSkuGiao}
        nhaDet={tenDet}
        nhaNhuom={tenNhuom}
        rolls={tpDisplayRolls}
        onClose={() => setShowQrGiao(false)}
      />
    )}
    </>
  );
}

function NhuomDangNhuom({ user }: { user: any }) {
  const { list: nccList } = useNhaCungCap();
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
    setLenhs(isHaiDuongUser(user) ? ls.filter(matchesHaiDuongLenh) : ls);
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

  const [confirmedNhuomMap, setConfirmedNhuomMap] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_confirmed_bat_dau_nhuom");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [nhuomDoneMap, setNhuomDoneMap] = useState<
    Record<
      string,
      {
        at?: string;
        soCayTP?: number;
        kgTP?: number;
        giaNhuom?: number;
        ghiChu?: string;
        rollsTP?: Array<{ id: string; kg: string }>;
        giaVonMoc?: number;
        giaVonVaiTP?: number;
        hhDetPt?: number;
        hhNhuomPt?: number;
      }
    >
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_nhuom_da_xong_ids");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [qtyModalLenh, setQtyModalLenh] = useState<LenhDN | null>(null);
  const [qtyCay, setQtyCay] = useState("");
  const [qtyKg, setQtyKg] = useState("");
  const [qtyGia, setQtyGia] = useState("");
  const [qtyNote, setQtyNote] = useState("");
  const [savingQty, setSavingQty] = useState(false);

  const openQtyModal = (lenh: LenhDN) => {
    const existing = nhuomDoneMap[lenh.id] || {};
    const ms = mauMap[lenh.id] || [];
    const firstMau = ms[0];
    let savedGia = "";
    if (firstMau?.vai_sku && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("mimin_kho_vai_don_gia_nhuom");
        const parsed = raw ? JSON.parse(raw) : {};
        if (parsed[firstMau.vai_sku]) savedGia = String(parsed[firstMau.vai_sku]);
      } catch { /* ignore */ }
    }
    const fallbackGia = existing.giaNhuom
      ? String(existing.giaNhuom)
      : firstMau?.gia_nhuom
        ? String(firstMau.gia_nhuom)
        : (lookupGiaGigatex(lenh.mau_nhuom || "") ? String(lookupGiaGigatex(lenh.mau_nhuom || "")) : "");
    setQtyModalLenh(lenh);
    setQtyCay(existing.soCayTP ? String(existing.soCayTP) : (lenh.so_cay_moc ? String(lenh.so_cay_moc) : ""));
    setQtyKg(existing.kgTP ? String(existing.kgTP) : (lenh.so_kg_vai_tp ? String(lenh.so_kg_vai_tp) : ""));
    setQtyGia(savedGia || fallbackGia);
    setQtyNote(existing.ghiChu || "");
  };

  const handleSaveQty = async () => {
    if (!qtyModalLenh) return;
    const cay = parseInt(qtyCay, 10) || 0;
    const kg = parseFloat(qtyKg) || 0;
    const gia = parseFloat(qtyGia) || 0;
    if (kg <= 0) {
      toast.error("Vui lòng nhập số kg vải TP thực tế (> 0)");
      return;
    }
    setSavingQty(true);
    try {
      const lenhId = qtyModalLenh.id;
      setNhuomDoneMap((prev) => {
        const next = {
          ...prev,
          [lenhId]: {
            ...(prev[lenhId] || {}),
            at: prev[lenhId]?.at || new Date().toISOString(),
            soCayTP: cay,
            kgTP: kg,
            giaNhuom: gia,
            ghiChu: qtyNote.trim(),
          },
        };
        try {
          localStorage.setItem("mimin_nhuom_da_xong_ids", JSON.stringify(next));
          window.dispatchEvent(new Event("mimin:nhuom-done"));
        } catch { /* ignore */ }
        return next;
      });
      if (sb) {
        await sb.from("lenh_det_nhuom").update({ so_kg_vai_tp: kg }).eq("id", lenhId);
      }
      toast.success(`Đã lưu SL hoàn thành lệnh ${lenhId}: ${kg.toLocaleString("vi-VN")} kg${cay > 0 ? ` · ${cay} cây` : ""}`);
      setQtyModalLenh(null);
      await load();
    } finally {
      setSavingQty(false);
    }
  };

  const handleDaNhuomXong = (lenh: LenhDN) => {
    setNhuomDoneMap((prev) => {
      const next = {
        ...prev,
        [lenh.id]: { ...(prev[lenh.id] || {}), at: new Date().toISOString() },
      };
      try {
        localStorage.setItem("mimin_nhuom_da_xong_ids", JSON.stringify(next));
        window.dispatchEvent(new Event("mimin:nhuom-done"));
      } catch { /* ignore */ }
      return next;
    });
    toast.success(`✅ Đã nhuộm xong màu ${lenh.mau_nhuom || lenh.id} — đã chuyển sang tab Xuất kho giao hàng`);
  };

  useEffect(() => {
    void load();
    const syncConfirmed = () => {
      try {
        const raw = localStorage.getItem("mimin_confirmed_bat_dau_nhuom");
        setConfirmedNhuomMap(raw ? JSON.parse(raw) : {});
        const rawDone = localStorage.getItem("mimin_nhuom_da_xong_ids");
        setNhuomDoneMap(rawDone ? JSON.parse(rawDone) : {});
      } catch { /* ignore */ }
      void load();
    };
    window.addEventListener("mimin:nhuom-started", syncConfirmed);
    window.addEventListener("mimin:nhuom-done", syncConfirmed);
    return () => {
      window.removeEventListener("mimin:nhuom-started", syncConfirmed);
      window.removeEventListener("mimin:nhuom-done", syncConfirmed);
    };
  }, [load]);

  const activeLenhs = useMemo(
    () =>
      lenhs.filter(
        (l) =>
          Boolean(confirmedNhuomMap[l.id]) &&
          (l.trang_thai === "Dang_nhuom" || l.trang_thai === "Hoan_thanh")
      ),
    [lenhs, confirmedNhuomMap]
  );
  const groupedActiveBySku = useMemo(() => {
    const map = new Map<string, {
      sku: string;
      tenSoi: string;
      items: LenhDN[];
      doneCount: number;
      remainCount: number;
      doneCay: number;
      remainCay: number;
      doneKg: number;
      remainKg: number;
    }>();
    for (const l of activeLenhs) {
      const sku = String(l.ma_lo_soi || "KHAC").trim().toUpperCase();
      const meta = parseCayMocMeta(l.ghi_chu);
      const cay = meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0);
      const kg = meta.cay.length > 0
        ? Math.round(meta.cay.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
        : (Number(l.so_kg_det_thuc_te) || 0);
      const isDone = Boolean(nhuomDoneMap[l.id]) || l.trang_thai === "Hoan_thanh";
      const cur = map.get(sku) || {
        sku,
        tenSoi: String(l.ten_soi || sku).replace(/^Sợi\s+Sợi\s+/i, "Sợi "),
        items: [],
        doneCount: 0,
        remainCount: 0,
        doneCay: 0,
        remainCay: 0,
        doneKg: 0,
        remainKg: 0,
      };
      cur.items.push(l);
      if (isDone) {
        cur.doneCount += 1;
        cur.doneCay += cay;
        cur.doneKg = Math.round((cur.doneKg + kg) * 100) / 100;
      } else {
        cur.remainCount += 1;
        cur.remainCay += cay;
        cur.remainKg = Math.round((cur.remainKg + kg) * 100) / 100;
      }
      map.set(sku, cur);
    }
    return Array.from(map.values()).filter((g) => g.items.some((x) => x.trang_thai !== "Hoan_thanh"));
  }, [activeLenhs, nhuomDoneMap]);
  const waitingConfirmCount = useMemo(
    () => lenhs.filter((l) => l.trang_thai === "Dang_nhuom" && !confirmedNhuomMap[l.id]).length,
    [lenhs, confirmedNhuomMap]
  );
  const historyLenhs = useMemo(() => lenhs.filter((l) => l.trang_thai !== "Dang_nhuom"), [lenhs]);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const viewLenh = lenhs.find((l) => l.id === viewing) || null;

  const hoanThanhMau = async (lenh: LenhDN, mau: NhuomMau) => {
    if (!sb) return;
    const kg = parseFloat(kgInput[mau.id] || "");
    if (isNaN(kg) || kg <= 0) { toast.error("Nhập số kg vải TP thu được"); return; }
    const cayTP = parseInt(cayInput[mau.id] || "0") || 0;
    const giaRaw = giaNhuomInput[mau.id] ?? (mau.gia_nhuom > 0 ? String(mau.gia_nhuom) : "");
    const giaNhuom = parseFloat(giaRaw) || 0;
    if (giaNhuom <= 0) { toast.error("Nhập giá nhuộm đ/kg trước khi tạo phiếu xuất hàng"); return; }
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
      ghi_chu: `Tạo phiếu xuất hàng màu ${mau.ten_mau} từ lệnh ${lenh.id}`,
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
      toast.success(`Đã tạo phiếu xuất hàng ${kg.toLocaleString()}kg màu ${mau.ten_mau} thành công`);
    }

    setKgInput((p) => { const n = { ...p }; delete n[mau.id]; return n; });
    setCayInput((p) => { const n = { ...p }; delete n[mau.id]; return n; });
    setLoading((p) => ({ ...p, [mau.id]: false }));
    await load();
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-teal-800">🎨 Lệnh đang nhuộm ({activeLenhs.length})</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Chỉ hiển thị các lệnh đã bấm <b>Xác nhận bắt đầu nhuộm</b> trong tab <b>Đã nhận mộc</b>. Nhuộm xong từng màu → tạo phiếu xuất hàng.
          </p>
        </div>
        {waitingConfirmCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
            ⏳ {waitingConfirmCount} lệnh chờ xác nhận bắt đầu nhuộm ở tab Đã nhận mộc
          </span>
        )}
      </div>
      {activeLenhs.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          Chưa có lệnh nào đã xác nhận bắt đầu nhuộm. Vào tab <b>Đã nhận mộc</b> → bấm <b>Xem chi tiết mã sợi</b> → <b>🎨 Xác nhận bắt đầu nhuộm</b>.
        </p>
      ) : (
        <div className="space-y-5">
          {groupedActiveBySku.map((grp) => {
            const skuAllDone = grp.remainCount === 0 && grp.doneCount > 0;
            return (
              <div key={grp.sku} className={`rounded-2xl border-2 p-3 sm:p-4 space-y-3 ${skuAllDone ? "border-emerald-300 bg-emerald-50/25" : "border-teal-200 bg-slate-50/40"}`}>
                {/* Header tổng hợp theo mã sợi */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-black text-violet-800 bg-violet-50 border border-violet-200 px-2.5 py-0.5 rounded-lg">
                      {grp.sku}
                    </span>
                    <span className="text-sm font-bold text-slate-800">{grp.tenSoi}</span>
                    {skuAllDone ? (
                      <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                        ✅ Hoàn thành cả mã sợi
                      </span>
                    ) : (
                      <span className="rounded-full bg-rose-100 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                        🎨 Đang nhuộm mã sợi
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-bold text-emerald-700">
                      ✅ Đã nhuộm xong: {grp.doneCount} màu · {grp.doneCay} cây ({grp.doneKg.toLocaleString("vi-VN")} kg)
                    </span>
                    <span className="rounded-full bg-amber-50 border border-amber-300 px-2.5 py-0.5 font-bold text-amber-800">
                      ⏳ Còn lại chưa nhuộm xong: {grp.remainCount} màu · {grp.remainCay} cây ({grp.remainKg.toLocaleString("vi-VN")} kg)
                    </span>
                  </div>
                </div>

                {/* Danh sách từng màu của mã sợi */}
                <div className="space-y-3">
                  {grp.items.map((lenh) => {
                    const maus = mauMap[lenh.id] || [];
                    const done = maus.filter((m) => m.trang_thai === "HoanThanh").length;
                    const meta = parseCayMocMeta(lenh.ghi_chu);
                    const soCay = meta.cay.length > 0 ? meta.cay.length : (Number(lenh.so_cay_moc) || 0);
                    const tongKgMoc = meta.cay.length > 0
                      ? Math.round(meta.cay.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
                      : (Number(lenh.so_kg_det_thuc_te) || 0);
                    const doneInfo = nhuomDoneMap[lenh.id];
                    const isColorDone = Boolean(doneInfo) || lenh.trang_thai === "Hoan_thanh";
                    return (
                      <div key={lenh.id} className={`rounded-2xl border p-4 text-xs space-y-3 shadow-sm transition-all ${isColorDone ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200/90 bg-white hover:border-teal-400 hover:shadow-md"}`}>
                        {/* Header lệnh */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="tabular-nums font-bold bg-slate-100 px-2 py-0.5 rounded-md text-slate-800 border border-slate-200">{lenh.id}</span>
                            {lenh.ma_lo_soi && (
                              <span className="font-mono font-bold bg-violet-50 px-2 py-0.5 rounded-md text-violet-700 border border-violet-200">
                                {lenh.ma_lo_soi}
                              </span>
                            )}
                            {lenh.trang_thai === "Hoan_thanh" ? (
                              <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                🚚 Đã chuyển giao hàng
                              </span>
                            ) : isColorDone ? (
                              <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                ✅ Đã nhuộm xong
                              </span>
                            ) : (
                              <Badge status={lenh.trang_thai} />
                            )}
                            {lenh.mau_nhuom && (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 font-bold text-teal-800">
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300 shrink-0"
                                  style={{ backgroundColor: guessHex(lenh.mau_nhuom) }}
                                />
                                {lenh.mau_nhuom}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 font-bold text-blue-700 tabular-nums">
                              {tongKgMoc.toLocaleString("vi-VN")} kg · {soCay} cây
                            </span>
                            <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-bold text-teal-700">
                              {done}/{maus.length} màu xong
                            </span>
                            <button onClick={() => setViewing(lenh.id)}
                              className="rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1 text-xs font-bold text-teal-800 hover:bg-teal-100">
                              Xem phiếu
                            </button>
                          </div>
                        </div>

                        {/* Thông tin đầy đủ sợi / xưởng dệt / xưởng nhuộm / ngày xuất / người ký */}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                          <span>Sợi: <b className="text-slate-800">{lenh.ten_soi || lenh.ma_lo_soi}</b></span>
                          {(lenh.ten_ncc_det || lenh.xuong_det) && (
                            <span>Dệt: <b className="text-slate-700">{lenh.ten_ncc_det || lenh.xuong_det}</b></span>
                          )}
                          {(lenh.ten_ncc_nhuom || lenh.xuong_nhuom) && (
                            <span>Nhuộm: <b className="text-slate-700">{lenh.ten_ncc_nhuom || lenh.xuong_nhuom}</b></span>
                          )}
                          {lenh.ngay_xuat_moc && (
                            <span>Ngày xuất mộc: <b className="text-slate-700">{new Date(lenh.ngay_xuat_moc).toLocaleDateString("vi-VN")}</b></span>
                          )}
                          {meta.kyXuat?.nguoiGiao && (
                            <span>Người ký giao: <b className="text-slate-700">{meta.kyXuat.nguoiGiao}</b></span>
                          )}
                        </div>

                        {/* Danh sách đầy đủ mã số cây & kg từng cây */}
                        {meta.cay.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                            {meta.cay.map((c, idx) => (
                              <span
                                key={`${lenh.id}-dn-${c.maCay}-${idx}`}
                                className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50/70 px-2 py-0.5 text-[11px] font-mono"
                              >
                                <b className="text-violet-700">{c.maCay}</b>
                                <span className="text-slate-700">{(Number(c.kg) || 0).toLocaleString("vi-VN")} kg</span>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                          <div className="text-[11px]">
                            {doneInfo?.kgTP ? (
                              <span className="font-bold text-emerald-700">
                                TP đã nhập: {doneInfo.kgTP.toLocaleString("vi-VN")} kg
                                {doneInfo.soCayTP ? ` · ${doneInfo.soCayTP} cây` : ""}
                                {doneInfo.giaNhuom ? ` · ${doneInfo.giaNhuom.toLocaleString("vi-VN")}đ/kg` : ""}
                              </span>
                            ) : isColorDone ? (
                              <span className="text-emerald-700 font-semibold">Đã chuyển sang tab Xuất kho giao hàng</span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openQtyModal(lenh)}
                              className="rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 transition"
                            >
                              📝 Nhập số lượng hoàn thành
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDaNhuomXong(lenh)}
                              className={`rounded-xl px-4 py-2 text-xs font-bold shadow-sm transition ${isColorDone
                                ? "border border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                : "bg-emerald-600 text-white hover:bg-emerald-700"
                                }`}
                            >
                              ✅ Đã nhuộm xong
                            </button>
                            <button
                              type="button"
                              onClick={() => openQtyModal(lenh)}
                              className="rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 transition cursor-pointer"
                              title="Mở chi tiết & xuất phiếu giao hàng"
                            >
                              🚚 Xuất phiếu giao hàng
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {qtyModalLenh && (
        <NhapSoLuongHoanThanhNhuomModal
          lenh={qtyModalLenh}
          allLenhs={lenhs}
          maus={mauMap[qtyModalLenh.id] || []}
          initialInfo={nhuomDoneMap[qtyModalLenh.id] || {}}
          onClose={() => setQtyModalLenh(null)}
          onSave={async (payload) => {
            const lenhId = qtyModalLenh.id;
            setNhuomDoneMap((prev) => {
              const next = {
                ...prev,
                [lenhId]: {
                  ...(prev[lenhId] || {}),
                  at: prev[lenhId]?.at || new Date().toISOString(),
                  soCayTP: payload.soCayTP,
                  kgTP: payload.kgTP,
                  giaNhuom: payload.giaNhuom,
                  ghiChu: payload.ghiChu,
                  rollsTP: payload.rollsTP,
                  giaVonMoc: payload.giaVonMoc,
                  giaVonVaiTP: payload.giaVonVaiTP,
                  hhDetPt: payload.hhDetPt,
                  hhNhuomPt: payload.hhNhuomPt,
                },
              };
              try {
                localStorage.setItem("mimin_nhuom_da_xong_ids", JSON.stringify(next));
                window.dispatchEvent(new Event("mimin:nhuom-done"));
              } catch { /* ignore */ }
              return next;
            });
            if (sb) {
              await sb.from("lenh_det_nhuom").update({ so_kg_vai_tp: payload.kgTP }).eq("id", lenhId);
            }
            toast.success(`Đã lưu SL hoàn thành lệnh ${lenhId}: ${payload.kgTP.toLocaleString("vi-VN")} kg${payload.soCayTP > 0 ? ` · ${payload.soCayTP} cây` : ""}`);
            setQtyModalLenh(null);
            await load();
          }}
        />
      )}
      {viewLenh && (
        <TongChiTietLenhNhuomModal
          lenh={viewLenh}
          maus={mauMap[viewLenh.id] || []}
          nccList={nccList || []}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function NhapSoLuongHoanThanhNhuomModal({
  lenh,
  allLenhs,
  maus,
  initialInfo,
  onSave,
  onClose,
}: {
  lenh: LenhDN;
  allLenhs: LenhDN[];
  maus: NhuomMau[];
  initialInfo: {
    at?: string;
    soCayTP?: number;
    kgTP?: number;
    giaNhuom?: number;
    ghiChu?: string;
    rollsTP?: Array<{ id: string; kg: string }>;
    giaVonMoc?: number;
    giaVonVaiTP?: number;
    hhDetPt?: number;
    hhNhuomPt?: number;
  };
  onSave: (payload: {
    soCayTP: number;
    kgTP: number;
    giaNhuom: number;
    ghiChu: string;
    rollsTP: Array<{ id: string; kg: string }>;
    giaVonMoc: number;
    giaVonVaiTP: number;
    hhDetPt: number;
    hhNhuomPt: number;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const skuRaw = String(lenh.ma_lo_soi || "—").trim();
  const skuKey = skuRaw.toUpperCase();
  const tenSoi = String(lenh.ten_soi || skuRaw).replace(/^Sợi\s+Sợi\s+/i, "Sợi ");

  // Hao hụt dệt của cả mã sợi
  const skuLenhs = useMemo(
    () => allLenhs.filter((x) => String(x.ma_lo_soi || "").trim().toUpperCase() === skuKey),
    [allLenhs, skuKey]
  );
  const tongSoiXuatSku = useMemo(
    () => Math.round(skuLenhs.reduce((s, x) => s + (Number(x.so_kg_soi) || 0), 0) * 100) / 100,
    [skuLenhs]
  );
  const tongMocSku = useMemo(
    () => Math.round(skuLenhs.reduce((s, x) => s + (Number(x.so_kg_det_thuc_te) || 0), 0) * 100) / 100,
    [skuLenhs]
  );
  const haoHutDetKg = tongSoiXuatSku > 0 ? Math.round((tongSoiXuatSku - tongMocSku) * 100) / 100 : null;
  const haoHutDetPt = tongSoiXuatSku > 0 && haoHutDetKg !== null ? (haoHutDetKg / tongSoiXuatSku) * 100 : null;

  // Mộc của riêng lệnh này
  const meta = parseCayMocMeta(lenh.ghi_chu);
  const cayMocList = meta.cay;
  const soCayMoc = cayMocList.length > 0 ? cayMocList.length : (Number(lenh.so_cay_moc) || 0);
  const tongKgMoc = cayMocList.length > 0
    ? Math.round(cayMocList.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
    : (Number(lenh.so_kg_det_thuc_te) || 0);

  // Thông tin mã màu vải
  const firstMau = maus[0];
  const colorCodes = useMemo(() => {
    if (typeof window === "undefined") return mergeDefaultVaiColorCodes({});
    try {
      const raw = localStorage.getItem("mimin_kho_vai_color_codes");
      return mergeDefaultVaiColorCodes(raw ? JSON.parse(raw) : {});
    } catch {
      return mergeDefaultVaiColorCodes({});
    }
  }, []);
  const vaiSku = firstMau?.vai_sku || "";
  const cc = vaiSku ? (colorCodes[vaiSku] || {}) : {};
  const tenMau = lenh.mau_nhuom || firstMau?.ten_mau || "—";

  // AI & TP roll state (khôi phục dữ liệu đã nhập khi mở lại)
  const [giaSoiKho, setGiaSoiKho] = useState(0);
  useEffect(() => {
    if (!sb) return;
    void sb.from("kho").select("sku,don_gia").ilike("loai", "%soi%").then(({ data }) => {
      if (!data) return;
      const hit = data.find((r: any) => String(r.sku || "").trim().toUpperCase() === skuKey);
      if (hit && Number(hit.don_gia) > 0) setGiaSoiKho(Number(hit.don_gia));
    });
  }, [skuKey]);

  const [anhPhieu, setAnhPhieu] = useState<UploadedFile[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(`mimin_nhuom_phieu_img_${lenh.id}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (anhPhieu.length > 0) {
        localStorage.setItem(`mimin_nhuom_phieu_img_${lenh.id}`, JSON.stringify(anhPhieu));
      } else {
        localStorage.removeItem(`mimin_nhuom_phieu_img_${lenh.id}`);
      }
    } catch { /* ignore quota */ }
  }, [anhPhieu, lenh.id]);

  const [rollsTP, setRollsTP] = useState<Array<{ id: string; kg: string }>>(
    Array.isArray(initialInfo.rollsTP) ? initialInfo.rollsTP : []
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [soCayTP, setSoCayTP] = useState(
    initialInfo.soCayTP ? String(initialInfo.soCayTP) : (soCayMoc > 0 ? String(soCayMoc) : "")
  );
  const [kgTP, setKgTP] = useState(
    initialInfo.kgTP ? String(initialInfo.kgTP) : (lenh.so_kg_vai_tp ? String(lenh.so_kg_vai_tp) : "")
  );
  const [giaNhuom, setGiaNhuom] = useState(() => {
    if (initialInfo.giaNhuom) return String(initialInfo.giaNhuom);
    if (vaiSku && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("mimin_kho_vai_don_gia_nhuom");
        const parsed = raw ? JSON.parse(raw) : {};
        if (parsed[vaiSku]) return String(parsed[vaiSku]);
      } catch { /* ignore */ }
    }
    if (firstMau?.gia_nhuom) return String(firstMau.gia_nhuom);
    const gg = lookupGiaGigatex(tenMau);
    return gg > 0 ? String(gg) : "";
  });
  const [ghiChu, setGhiChu] = useState(initialInfo.ghiChu || "");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  const syncTotalsFromRolls = (nextRolls: Array<{ id: string; kg: string }>) => {
    const valid = nextRolls.filter((r) => (parseFloat(r.kg) || 0) > 0);
    const sum = Math.round(valid.reduce((s, r) => s + (parseFloat(r.kg) || 0), 0) * 100) / 100;
    setSoCayTP(String(nextRolls.length));
    setKgTP(sum > 0 ? String(sum) : "");
  };

  const handleDocPhieuAI = async () => {
    const target = anhPhieu[0];
    if (!target) {
      toast.error("Vui lòng úp ảnh phiếu xuất / phiếu giao hàng trước");
      return;
    }
    setAiLoading(true);
    try {
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: target.dataUrl, mimeType: target.type || "image/jpeg" }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        danhSachCay?: Array<{ stt: number; kg: number }>;
        soCayMoc?: number;
        tongKgMoc?: number;
        ghiChu?: string;
      };
      if (!res.ok || !json.ok) {
        toast.error(json.error || "AI chưa đọc được số cây từ ảnh này");
        return;
      }
      const list = Array.isArray(json.danhSachCay) ? json.danhSachCay : [];
      if (list.length > 0) {
        const nextRolls = list.map((c, idx) => ({
          id: `${Date.now()}-${idx}`,
          kg: String(Number(c.kg) || 0),
        }));
        setRollsTP(nextRolls);
        syncTotalsFromRolls(nextRolls);
        toast.success(`✨ AI đã đọc ${nextRolls.length} cây · tổng ${Math.round(list.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100} kg`);
      } else if (json.tongKgMoc && json.tongKgMoc > 0) {
        setKgTP(String(json.tongKgMoc));
        if (json.soCayMoc) setSoCayTP(String(json.soCayMoc));
        toast.success(`✨ AI đã đọc tổng ${json.tongKgMoc} kg${json.soCayMoc ? ` · ${json.soCayMoc} cây` : ""}`);
      } else {
        toast.error("Không tìm thấy số cây/kg trên phiếu");
      }
      if (json.ghiChu && !ghiChu) setGhiChu(json.ghiChu);
    } catch {
      toast.error("Lỗi gọi AI đọc phiếu giao hàng");
    } finally {
      setAiLoading(false);
    }
  };

  const [lyDoThieuCay, setLyDoThieuCay] = useState<"Mộc lỗi" | "Lỗi nhuộm" | "Nhuộm lại">("Lỗi nhuộm");
  const [chiTietThieuCay, setChiTietThieuCay] = useState("");
  const [showQrTP, setShowQrTP] = useState(false);
  const [appliedColorTp, setAppliedColorTp] = useState<RollColorAppliedEntry | null>(
    () => loadRollColorAppliedMap()[lenh.id] || null
  );

  const handleApplyColorToTpRolls = () => {
    const shortId = lenh.id.split("-").pop() || "001";
    const codes = rollsTP.length > 0
      ? rollsTP.map((_, idx) => `${shortId}-C${String(idx + 1).padStart(2, "0")}`)
      : cayMocList.map((c) => c.maCay);
    if (codes.length === 0) {
      toast.error("Vui lòng nhập hoặc đọc danh sách cây vải TP trước khi áp dụng mã màu");
      return;
    }
    const entry: RollColorAppliedEntry = {
      mauNhuom: tenMau,
      maMauPTN: cc.maMauPTN || "",
      maVai: vaiSku || "",
      appliedRolls: codes,
      appliedAt: new Date().toISOString(),
    };
    saveRollColorAppliedEntry(lenh.id, entry);
    setAppliedColorTp(entry);
    toast.success(
      `🎨 Đã áp dụng màu ${tenMau}${cc.maMauPTN ? ` (${cc.maMauPTN})` : ""} vào ${codes.length} cây vải TP!`
    );
  };

  const kgTPNum = parseFloat(kgTP) || 0;
  const soCayTPNum = parseInt(soCayTP, 10) || 0;
  const giaNhuomNum = parseFloat(giaNhuom) || 0;

  // Đối chiếu từng cây TP thực tế với từng cây mộc đầu vào
  const matchedPairCount = Math.min(rollsTP.length, cayMocList.length);
  const perRollMetrics = useMemo(() => {
    if (matchedPairCount <= 0) return null;
    let sumMocMatched = 0;
    let sumTpMatched = 0;
    let sumLossPerRoll = 0;
    const diffs: Array<number | null> = [];
    for (let i = 0; i < rollsTP.length; i++) {
      const tpKg = parseFloat(rollsTP[i].kg) || 0;
      if (i < cayMocList.length && tpKg > 0) {
        const mocKg = Number(cayMocList[i].kg) || 0;
        const diff = Math.round((mocKg - tpKg) * 100) / 100;
        sumMocMatched += mocKg;
        sumTpMatched += tpKg;
        sumLossPerRoll += diff;
        diffs.push(diff);
      } else {
        diffs.push(null);
      }
    }
    let missingRollsKg = 0;
    for (let j = matchedPairCount; j < cayMocList.length; j++) {
      missingRollsKg += Number(cayMocList[j].kg) || 0;
    }
    const validPairs = diffs.filter((d) => d !== null).length;
    return {
      validPairs,
      sumMocMatched: Math.round(sumMocMatched * 100) / 100,
      sumTpMatched: Math.round(sumTpMatched * 100) / 100,
      sumLossPerRoll: Math.round(sumLossPerRoll * 100) / 100,
      avgLossPerRoll: validPairs > 0 ? Math.round((sumLossPerRoll / validPairs) * 100) / 100 : 0,
      missingRollsKg: Math.round(missingRollsKg * 100) / 100,
      diffs,
    };
  }, [rollsTP, cayMocList, matchedPairCount]);

  const thieuCay = soCayMoc > 0 && soCayTPNum > 0 && soCayTPNum < soCayMoc ? soCayMoc - soCayTPNum : 0;
  const avgKgPerMocRoll = soCayMoc > 0 && tongKgMoc > 0 ? tongKgMoc / soCayMoc : 0;
  const kgUocTinhCayThieu = perRollMetrics && thieuCay > 0 && perRollMetrics.missingRollsKg > 0
    ? perRollMetrics.missingRollsKg
    : (thieuCay > 0 ? Math.round(thieuCay * avgKgPerMocRoll * 100) / 100 : 0);

  // Tổng kg mộc tương ứng của đúng các cây đã nhuộm
  const kgMocDoiChieu = perRollMetrics && perRollMetrics.validPairs > 0
    ? perRollMetrics.sumMocMatched
    : (thieuCay > 0 ? Math.max(0, Math.round((tongKgMoc - kgUocTinhCayThieu) * 100) / 100) : tongKgMoc);

  // Tổng số kg hao hụt tính trên từng cây (nếu có chi tiết từng cây), fallback tổng mộc đối chiếu - tổng TP
  const haoHutNhuomKg = perRollMetrics && perRollMetrics.validPairs > 0
    ? perRollMetrics.sumLossPerRoll
    : (kgMocDoiChieu > 0 && kgTPNum > 0 ? Math.round((kgMocDoiChieu - kgTPNum) * 100) / 100 : null);
  const haoHutNhuomPt = kgMocDoiChieu > 0 && haoHutNhuomKg !== null
    ? (haoHutNhuomKg / kgMocDoiChieu) * 100
    : null;
  const haoHutTbMoiCay = perRollMetrics && perRollMetrics.validPairs > 0
    ? perRollMetrics.avgLossPerRoll
    : (haoHutNhuomKg !== null && soCayTPNum > 0 ? Math.round((haoHutNhuomKg / soCayTPNum) * 100) / 100 : null);

  // Chuỗi tính giá vốn: Giá sợi + Giá dệt (mặc định 10.000) + %HH dệt -> Giá vốn mộc -> + Giá nhuộm + %HH nhuộm -> Giá vốn vải TP
  const giaSoiBQ =
    Number(skuLenhs.find((l) => (Number(l.gia_soi_binh_quan) || 0) > 0)?.gia_soi_binh_quan) ||
    giaSoiKho ||
    0;
  const giaDetMoc =
    Number(skuLenhs.find((l) => (Number(l.gia_det) || 0) > 0)?.gia_det) || 10000;
  const hhDetPtSafe = haoHutDetPt !== null && haoHutDetPt > 0 ? haoHutDetPt : 0;
  const hhNhuomPtSafe = haoHutNhuomPt !== null && haoHutNhuomPt > 0 ? haoHutNhuomPt : 0;
  const giaVonMoc =
    giaSoiBQ > 0 ? Math.round((giaSoiBQ + giaDetMoc) * (1 + hhDetPtSafe / 100)) : 0;
  const giaVonVaiTP =
    giaVonMoc > 0
      ? Math.round((giaVonMoc + giaNhuomNum) * (1 + hhNhuomPtSafe / 100))
      : 0;

  const buildFinalGhiChu = () => {
    const cleanedBase = ghiChu
      .replace(/(?:\s*·\s*)?Thiếu\s+\d+\s+cây\s*\([^)]*\)(?:\s*·\s*Ước tính trừ\s+[\d.,]+\s*kg)?/g, "")
      .trim();
    const parts: string[] = [];
    if (cleanedBase) parts.push(cleanedBase);
    if (thieuCay > 0) {
      parts.push(
        `Thiếu ${thieuCay} cây (${lyDoThieuCay}${chiTietThieuCay.trim() ? `: ${chiTietThieuCay.trim()}` : ""}) · Ước tính trừ ${kgUocTinhCayThieu.toLocaleString("vi-VN")} kg`
      );
    }
    return parts.join(" · ");
  };

  const buildPayload = () => ({
    soCayTP: soCayTPNum,
    kgTP: kgTPNum,
    giaNhuom: giaNhuomNum,
    ghiChu: buildFinalGhiChu(),
    rollsTP,
    giaVonMoc,
    giaVonVaiTP,
    hhDetPt: hhDetPtSafe,
    hhNhuomPt: hhNhuomPtSafe,
  });

  const handleSubmit = async () => {
    if (kgTPNum <= 0) {
      toast.error("Vui lòng nhập Kg vải TP thực tế (> 0)");
      return;
    }
    setSaving(true);
    try {
      await onSave(buildPayload());
    } finally {
      setSaving(false);
    }
  };

  const handleXuatPhieuGiaoHang = async () => {
    if (kgTPNum <= 0) {
      toast.error("Vui lòng nhập Kg vải TP thực tế (> 0)");
      return;
    }
    const giaNum = parseFloat(giaNhuom) || 0;
    if (giaNum <= 0) {
      toast.error("Vui lòng nhập Đơn giá nhuộm (đ/kg)");
      return;
    }
    setExporting(true);
    try {
      const nowIso = new Date().toISOString();
      if (sb) {
        if (maus.length > 0) {
          const perKg = Math.round((kgTPNum / maus.length) * 100) / 100;
          for (const m of maus) {
            await sb.from("lenh_nhuom_mau").update({
              trang_thai: "HoanThanh",
              so_kg_thuc_te: perKg,
              gia_nhuom: giaNum,
              ngay_hoan_thanh: nowIso.slice(0, 10),
            }).eq("id", m.id);
          }
        }
        const { error: upErr } = await sb.from("lenh_det_nhuom").update({
          trang_thai: "Hoan_thanh",
          so_kg_vai_tp: kgTPNum,
          so_cay_moc: soCayTPNum > 0 ? soCayTPNum : lenh.so_cay_moc,
          ngay_hoan_thanh: nowIso,
        }).eq("id", lenh.id);
        if (upErr) {
          toast.error(`Lỗi xuất phiếu giao hàng: ${upErr.message}`);
          return;
        }
        await sb.from("giao_dich_kho").insert({
          id: `GD-${uid()}`,
          ngay: nowIso,
          loai: "NHAP",
          loai_kho: "Vai",
          ma_vt: vaiSku || lenh.ma_lo_soi || lenh.id,
          ten_vt: tenMau || lenh.ten_soi || "Vải TP",
          so_luong: kgTPNum,
          don_vi: "kg",
          don_gia: giaNum,
          thanh_tien: kgTPNum * giaNum,
          nguoi_thuc_hien: "Xuất phiếu giao hàng",
          ghi_chu: `Phiếu giao hàng lệnh ${lenh.id}${soCayTPNum > 0 ? ` · ${soCayTPNum} cây TP` : ""}${ghiChu.trim() ? ` · ${ghiChu.trim()}` : ""}`,
        });
      }
      await onSave(buildPayload());
      toast.success(`🚚 Đã xuất phiếu giao hàng lệnh ${lenh.id} (${kgTPNum.toLocaleString("vi-VN")} kg${soCayTPNum > 0 ? ` · ${soCayTPNum} cây` : ""})`);
    } finally {
      setExporting(false);
    }
  };

  if (typeof document === "undefined") return null;
  return (
    <>
    {createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/60 p-4 sm:p-6 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-[94vw] max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 shadow-2xl">
        {/* Header */}
        <div className="flex flex-nowrap items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 sm:px-6 py-4">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-teal-800">
                🧵 Chi tiết mã sợi {skuRaw} — {tenSoi}
              </h2>
              {haoHutDetKg !== null && haoHutDetPt !== null && (
                <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-700">
                  Hao hụt dệt: {haoHutDetKg.toLocaleString("vi-VN")} kg ({haoHutDetPt.toFixed(1)}%)
                </span>
              )}
              {giaVonMoc > 0 && (
                <span className="rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-xs font-extrabold text-indigo-800">
                  💰 Giá vốn mộc: {giaVonMoc.toLocaleString("vi-VN")}đ/kg
                </span>
              )}
              {haoHutNhuomKg !== null && haoHutNhuomPt !== null && (
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${haoHutNhuomPt > 10
                  ? "border-rose-300 bg-rose-50 text-rose-700"
                  : haoHutNhuomPt > 5
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-cyan-300 bg-cyan-50 text-cyan-800"
                  }`}>
                  🎨 HH nhuộm: {haoHutNhuomKg.toLocaleString("vi-VN")} kg ({haoHutNhuomPt.toFixed(1)}%)
                </span>
              )}
              {giaVonVaiTP > 0 && (
                <span className="rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-xs font-extrabold text-rose-800">
                  🏷️ Giá vốn vải TP: {giaVonVaiTP.toLocaleString("vi-VN")}đ/kg
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Lệnh <b>{lenh.id}</b> · Tổng xuất sợi: <b>{tongSoiXuatSku.toLocaleString("vi-VN")} kg</b> · Tổng mộc mã sợi: <b>{tongMocSku.toLocaleString("vi-VN")} kg</b>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            ✕ Đóng
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs sm:text-sm">
          {/* Thông tin mộc & mã màu vải */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-teal-200 bg-white p-4 space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="font-black uppercase text-teal-800">1. Số lượng mộc &amp; cây mộc</span>
                <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 font-bold text-blue-700">
                  {tongKgMoc.toLocaleString("vi-VN")} kg · {soCayMoc} cây
                </span>
              </div>
              {cayMocList.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto pr-1">
                  {cayMocList.map((c, idx) => (
                    <span
                      key={`${lenh.id}-mm-${c.maCay}-${idx}`}
                      className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50/70 px-2 py-0.5 text-[11px] font-mono"
                    >
                      <b className="text-violet-700">{c.maCay}</b>
                      <span className="text-slate-700">{(Number(c.kg) || 0).toLocaleString("vi-VN")} kg</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-slate-400">Chưa có chi tiết mã cây mộc.</p>
              )}
            </div>

            <div className="rounded-2xl border border-rose-200 bg-white p-4 space-y-2.5 shadow-xs">
              <div className="font-black uppercase text-rose-800">2. Thông tin mã màu vải</div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Màu nhuộm</div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-bold text-slate-900">
                    <span
                      className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300 shrink-0"
                      style={{ backgroundColor: guessHex(tenMau) }}
                    />
                    {tenMau}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Mã vải</div>
                  <div className="mt-0.5 font-mono font-bold text-teal-700">{vaiSku || "—"}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Mã màu</div>
                  <div className="mt-0.5 font-mono font-bold text-slate-800">{cc.maMau || "—"}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Mã màu (PTN)</div>
                  <div className="mt-0.5 font-mono font-bold text-violet-700">{cc.maMauPTN || "—"}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Úp ảnh phiếu xuất / giao hàng AI */}
          <div className="rounded-2xl border-2 border-indigo-200 bg-white p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-indigo-800">3. Úp phiếu xuất / phiếu giao hàng (AI tự tính số cây &amp; kg)</h3>
                <p className="text-[11px] text-slate-500">Úp ảnh phiếu cân / phiếu giao hàng từ xưởng nhuộm để AI tự động đếm số cây &amp; cộng tổng kg</p>
              </div>
              <button
                type="button"
                disabled={aiLoading || anhPhieu.length === 0}
                onClick={() => void handleDocPhieuAI()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
              >
                {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                <span>{aiLoading ? "AI đang đọc phiếu..." : "AI đọc phiếu giao hàng"}</span>
              </button>
            </div>

            <ChungTuUploaderCompact
              files={anhPhieu}
              onChange={setAnhPhieu}
              title="Úp ảnh phiếu xuất / phiếu giao hàng"
              subTitle="Kéo thả / chụp / dán (Ctrl+V) — AI tự tính số cây & số kg"
              themeColor="blue"
            />

            {/* Roll grid 5 cây / hàng */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-700">
                    Chi tiết cây TP: <b className="text-indigo-700">{rollsTP.length} cây</b>
                  </span>
                  {appliedColorTp && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                      🎨 Đã áp dụng màu: {appliedColorTp.mauNhuom}
                      {appliedColorTp.maMauPTN ? (
                        <span className="font-mono text-violet-700">· {appliedColorTp.maMauPTN}</span>
                      ) : null}
                      <span>({appliedColorTp.appliedRolls.length} cây)</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = [...rollsTP, { id: `${Date.now()}`, kg: "" }];
                    setRollsTP(next);
                  }}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  + Thêm cây
                </button>
              </div>
              {rollsTP.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {rollsTP.map((r, idx) => (
                    <div key={r.id} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                      <span className="font-mono text-[11px] font-bold text-indigo-700 shrink-0">C{String(idx + 1).padStart(2, "0")}</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={r.kg}
                        onChange={(e) => {
                          const next = rollsTP.map((x) => (x.id === r.id ? { ...x, kg: e.target.value } : x));
                          setRollsTP(next);
                          syncTotalsFromRolls(next);
                        }}
                        className="w-full bg-white rounded border border-slate-300 px-1.5 py-1 text-right text-xs font-bold focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = rollsTP.filter((x) => x.id !== r.id);
                          setRollsTP(next);
                          syncTotalsFromRolls(next);
                        }}
                        className="text-rose-500 hover:text-rose-700 font-bold text-xs px-0.5"
                        title="Xóa cây"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Cảnh báo thiếu cây & chọn lý do (Mộc lỗi / Lỗi nhuộm / Nhuộm lại) */}
          {thieuCay > 0 && (
            <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/80 p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs sm:text-sm font-black text-rose-800">
                  ⚠️ Thiếu {thieuCay} cây so với mộc đầu vào ({soCayTPNum} / {soCayMoc} cây)
                </div>
                <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                  Ước tính {thieuCay} cây thiếu ≈ {kgUocTinhCayThieu.toLocaleString("vi-VN")} kg
                </span>
              </div>
              <div className="text-[11px] text-rose-900/90">
                Mộc đối chiếu cho {soCayTPNum} cây đã ra TP: <b>{kgMocDoiChieu.toLocaleString("vi-VN")} kg</b>{" "}
                ({tongKgMoc.toLocaleString("vi-VN")} − {kgUocTinhCayThieu.toLocaleString("vi-VN")} kg) →{" "}
                <b>
                  Hao hụt nhuộm thực tế:{" "}
                  {haoHutNhuomKg !== null && haoHutNhuomPt !== null
                    ? `${haoHutNhuomKg.toLocaleString("vi-VN")} kg (${haoHutNhuomPt.toFixed(1)}%)`
                    : "—"}
                </b>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[11px] font-bold text-rose-900">Lý do thiếu {thieuCay} cây *</span>
                  <select
                    value={lyDoThieuCay}
                    onChange={(e) => setLyDoThieuCay(e.target.value as "Mộc lỗi" | "Lỗi nhuộm" | "Nhuộm lại")}
                    className="mt-1 w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-rose-500 focus:outline-none"
                  >
                    <option value="Mộc lỗi">Mộc lỗi</option>
                    <option value="Lỗi nhuộm">Lỗi nhuộm</option>
                    <option value="Nhuộm lại">Nhuộm lại</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-rose-900">Ghi chú cây thiếu (tùy chọn)</span>
                  <input
                    type="text"
                    value={chiTietThieuCay}
                    onChange={(e) => setChiTietThieuCay(e.target.value)}
                    placeholder="VD: 2 cây nhuộm lại giao đợt sau..."
                    className="mt-1 w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Live Hao hụt nhuộm & Form tổng */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-blue-700">Mộc đầu vào</div>
                <div className="mt-0.5 text-lg font-black text-blue-900 tabular-nums">
                  {tongKgMoc.toLocaleString("vi-VN")} kg
                </div>
                <div className="text-[11px] text-blue-700">{soCayMoc} cây mộc</div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-emerald-700">Vải TP hoàn thành</div>
                <div className="mt-0.5 text-lg font-black text-emerald-900 tabular-nums">
                  {kgTPNum > 0 ? `${kgTPNum.toLocaleString("vi-VN")} kg` : "—"}
                </div>
                <div className="text-[11px] text-emerald-700">{soCayTPNum > 0 ? `${soCayTPNum} cây TP` : "Chưa nhập"}</div>
              </div>
              <div
                className={`rounded-xl border p-3 text-center ${haoHutNhuomPt === null
                  ? "border-slate-200 bg-slate-50 text-slate-500"
                  : haoHutNhuomPt > 10
                    ? "border-rose-300 bg-rose-50 text-rose-800"
                    : haoHutNhuomPt > 5
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-emerald-300 bg-emerald-50 text-emerald-800"
                  }`}
              >
                <div className="text-[10px] font-bold uppercase">Hao hụt nhuộm</div>
                <div className="mt-0.5 text-lg font-black tabular-nums">
                  {haoHutNhuomKg !== null && haoHutNhuomPt !== null
                    ? `${haoHutNhuomKg.toLocaleString("vi-VN")} kg (${haoHutNhuomPt.toFixed(1)}%)`
                    : "—"}
                </div>
                <div className="text-[10px] space-y-0.5">
                  <div>
                    {haoHutTbMoiCay !== null
                      ? `TB ${haoHutTbMoiCay.toLocaleString("vi-VN")} kg/cây (${perRollMetrics?.validPairs || soCayTPNum} cây đối chiếu)`
                      : "Tổng hao hụt từng cây"}
                  </div>
                  {thieuCay > 0 && (
                    <div className="font-bold text-rose-700">
                      Thiếu {thieuCay} cây ({kgUocTinhCayThieu.toLocaleString("vi-VN")} kg)
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700">
                <b className="text-indigo-900">Tính giá vốn 1kg vải sau nhuộm:</b>
                <span>Sợi <b>{giaSoiBQ > 0 ? `${giaSoiBQ.toLocaleString("vi-VN")}đ` : "chưa có"}</b></span>
                <span>+ Dệt <b>{giaDetMoc.toLocaleString("vi-VN")}đ</b></span>
                <span>+ HH dệt <b>{hhDetPtSafe.toFixed(1)}%</b></span>
                <span>= <b className="text-indigo-700">{giaVonMoc > 0 ? `${giaVonMoc.toLocaleString("vi-VN")}đ/kg mộc` : "—"}</b></span>
                <span>+ Nhuộm <b>{giaNhuomNum.toLocaleString("vi-VN")}đ</b></span>
                <span>+ HH nhuộm <b>{hhNhuomPtSafe.toFixed(1)}%</b></span>
              </div>
              <div className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-black text-white tabular-nums shadow-xs">
                Giá vốn vải ({tenMau}): {giaVonVaiTP > 0 ? `${giaVonVaiTP.toLocaleString("vi-VN")}đ/kg` : "—"}
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="font-bold text-slate-700">Số cây TP</span>
                  <input
                    type="number"
                    min={0}
                    value={soCayTP}
                    onChange={(e) => setSoCayTP(e.target.value)}
                    placeholder="cây"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Kg vải TP *</span>
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    value={kgTP}
                    onChange={(e) => setKgTP(e.target.value)}
                    placeholder="0.0"
                    className="mt-1 w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-mono font-bold text-emerald-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Đơn giá nhuộm (đ/kg)</span>
                  <input
                    type="number"
                    min={0}
                    value={giaNhuom}
                    onChange={(e) => setGiaNhuom(e.target.value)}
                    placeholder="đ/kg"
                    className="mt-1 w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-mono font-bold text-amber-900 focus:border-amber-500 focus:outline-none"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-bold text-slate-700">Ghi chú</span>
                <textarea
                  rows={2}
                  value={ghiChu}
                  onChange={(e) => setGhiChu(e.target.value)}
                  placeholder="Nhập ghi chú chi tiết phiếu giao hàng / chênh lệch / xử lý..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-indigo-500 focus:outline-none resize-y"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || exporting}
              onClick={() => void handleXuatPhieuGiaoHang()}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition cursor-pointer"
            >
              {exporting ? "Đang xuất phiếu..." : "🚚 Xuất phiếu giao hàng"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving || exporting}
              onClick={() => void handleSubmit()}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer"
            >
              {saving ? "Đang lưu..." : "✓ Lưu Xác Nhận"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
    )}
    {showQrTP && (() => {
      const shortId = lenh.id.split("-").pop() || "001";
      const qrRolls = rollsTP.length > 0
        ? rollsTP.map((r, idx) => ({
            maCay: `${shortId}-C${String(idx + 1).padStart(2, "0")}`,
            kg: parseFloat(r.kg) || 0,
          }))
        : cayMocList.map((c) => ({ maCay: c.maCay, kg: Number(c.kg) || 0 }));
      return (
        <RollQrLabelModal
          lenhId={lenh.id}
          maLoSoi={skuRaw}
          loaiSoi={tenSoi}
          mauNhuom={tenMau}
          maMauPTN={cc.maMauPTN || ""}
          maVai={vaiSku || ""}
          nhaDet={lenh.ten_ncc_det || lenh.xuong_det || ""}
          nhaNhuom={lenh.ten_ncc_nhuom || lenh.xuong_nhuom || ""}
          rolls={qrRolls}
          onClose={() => setShowQrTP(false)}
        />
      );
    })()}
    </>
  );
}

function LenhHoanThanh({ user }: { user: any }) {
  const { list: nccList } = useNhaCungCap();
  const [lenhs, setLenhs] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [congNoMap, setCongNoMap] = useState<Record<string, CongNoRow[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("list");

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("lenh_det_nhuom").select("*").eq("trang_thai", "Hoan_thanh").order("ngay_tao", { ascending: false });
    const rawLs = data || []; const ls = isHaiDuongUser(user) ? rawLs.filter(matchesHaiDuongLenh) : rawLs;
    setLenhs(isHaiDuongUser(user) ? ls.filter(matchesHaiDuongLenh) : ls);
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-teal-800">✅ Lệnh đã hoàn thành ({lenhs.length})</h3>
        <DataViewToggle onChange={setViewMode} />
      </div>
      {lenhs.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-60">Chưa có lệnh nào hoàn thành. Hoàn thành tất cả màu nhuộm để xuất hiện ở đây.</p>
      ) : viewMode === "card" ? (
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          {lenhs.map((lenh) => {
            return (
              <div key={lenh.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 text-xs space-y-2 shadow-sm hover:border-teal-400 hover:shadow-md transition-all">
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
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <LichSuLenh lenhs={lenhs} mauMap={mauMap} congNoMap={congNoMap} onRefresh={load} viewOnly nccList={nccList} />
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
function KhoTPPanel({
  counts,
  controlledSub,
  onSubChange,
  hideSubTabs,
}: {
  counts?: FlowTabCounts["khotp"];
  controlledSub?: KhoTpSubTab;
  onSubChange?: (s: KhoTpSubTab) => void;
  hideSubTabs?: boolean;
}) {
  const [internalSub, setInternalSub] = useState<KhoTpSubTab>("ton");
  const sub = controlledSub ?? internalSub;
  const setSub = (next: KhoTpSubTab) => {
    setInternalSub(next);
    onSubChange?.(next);
  };
  return (
    <div>
      {!hideSubTabs && (
        <SubTabs
          scopeKey="khotp"
          tabs={KHOTP_SUB_TABS.map((t) => ({ ...t, badge: counts?.[t.k] ?? 0 }))}
          active={sub} onSelect={setSub} activeClass="text-emerald-700"
        />
      )}
      {sub === "ton" && <KhoTPTonKho />}
      {sub === "kehoach" && <KhoTPKeHoachNhuom />}
      {sub === "loi" && <DanhSachGhiNhanLoi />}
    </div>
  );
}

function KhoTPTonKho() {
  const [kho, setKho] = useState<KhoItem[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [khoModal, setKhoModal] = useState<{ open: boolean; mode: "add" | "edit"; item: Partial<KhoItem> }>({ open: false, mode: "add", item: {} });

  const load = useCallback(async () => {
    const data = await fetchStandardVaiList(true);
    setKho(data);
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

  const conHang = kho.filter((x) => x.ton_kho > 0);
  const hetHang = kho.filter((x) => x.ton_kho <= 0);
  const tongKg = conHang.reduce((s, x) => s + x.ton_kho, 0);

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
            let customImg = "";
            let savedCodes: Record<string, { maMauPTN?: string; phanLoai?: string }> = {};
            try {
              const rawImgs = localStorage.getItem("mimin_kho_vai_images");
              if (rawImgs) customImg = (JSON.parse(rawImgs) as Record<string, string>)[item.sku] || "";
              const rawCodes = localStorage.getItem("mimin_kho_vai_color_codes");
              savedCodes = mergeDefaultVaiColorCodes(rawCodes ? JSON.parse(rawCodes) : {});
            } catch { savedCodes = mergeDefaultVaiColorCodes({}); }
            const cc = savedCodes[item.sku] || {};
            const isManPJ = String(cc.phanLoai || "").toUpperCase().includes("MAN");
            const cardImg = customImg || getFabricSwatchImage(item.mau_sac || item.ten_vt, item.sku);
            return (
              <div key={item.sku} className={`rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-0 shadow-sm hover:shadow-md hover:border-teal-400 transition-all ${het ? "opacity-50" : ""}`}>
                {/* Ảnh mẫu màu vải thật (đồng bộ từ Danh mục mã màu vải) */}
                <div className="relative h-20 w-full border-b border-slate-100 bg-slate-100">
                  <img src={cardImg} alt={item.mau_sac || item.ten_vt}
                    className="h-full w-full object-cover" loading="lazy" />
                  <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-xs ${isManPJ ? "bg-indigo-600/90 text-white" : "bg-teal-600/90 text-white"}`}>
                    {isManPJ ? "👔 MAN PJ" : "👕 POLOMIMIN"}
                  </span>
                  {het && (
                    <span className="absolute right-2 top-2 rounded bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-bold text-white">Hết hàng</span>
                  )}
                </div>
                <div className="p-3">
                  <div className="flex items-start justify-between gap-1">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span style={{ backgroundColor: guessHex(item.mau_sac || item.ten_vt || "") }} className="inline-block h-3 w-3 rounded-full border border-slate-300 shadow-sm shrink-0" />
                        <span className={`font-mono font-bold ${het ? "text-slate-400" : "text-emerald-700"}`}>{item.sku}</span>
                      </div>
                      <div className="truncate text-sm font-bold text-slate-800">{item.mau_sac || item.ten_vt}</div>
                      <div className="text-[11px] font-semibold text-slate-500">Cá sấu poly</div>
                      {cc.maMauPTN && (
                        <div style={{ fontFeatureSettings: '"zero" 0' }} className="mt-0.5 inline-block rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 font-sans text-[10px] font-bold text-violet-800">
                          {cc.maMauPTN}
                        </div>
                      )}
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
                <th className="px-3 py-2">Mã màu (PTN)</th>
                <th className="px-3 py-2 text-center">Phân loại</th>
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
                let customImg = "";
                let savedCodes: Record<string, { maMauPTN?: string; phanLoai?: string }> = {};
                try {
                  const rawImgs = localStorage.getItem("mimin_kho_vai_images");
                  if (rawImgs) customImg = (JSON.parse(rawImgs) as Record<string, string>)[item.sku] || "";
                  const rawCodes = localStorage.getItem("mimin_kho_vai_color_codes");
                  savedCodes = mergeDefaultVaiColorCodes(rawCodes ? JSON.parse(rawCodes) : {});
                } catch { savedCodes = mergeDefaultVaiColorCodes({}); }
                const cc = savedCodes[item.sku] || {};
                const isManPJ = String(cc.phanLoai || "").toUpperCase().includes("MAN");
                const rowImg = customImg || getFabricSwatchImage(item.mau_sac || item.ten_vt, item.sku);
                return (
                  <tr key={item.sku} className={`border-b border-slate-50 last:border-0 ${het ? "opacity-50" : "hover:bg-emerald-50/40"}`}>
                    <td className="px-3 py-2.5">
                      <img src={rowImg} alt={item.mau_sac || item.ten_vt} loading="lazy"
                        className="h-9 w-9 rounded-lg border-2 border-white object-cover shadow ring-1 ring-slate-200" />
                    </td>
                    <td className={`px-3 py-2.5 font-mono font-bold whitespace-nowrap ${het ? "text-slate-400" : "text-emerald-700"}`}>{item.sku}</td>
                    <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                      <div className="font-bold">Cá sấu poly</div>
                      <div className="text-[11px] text-slate-400">Polyester 96% – Spandex 4%</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span style={{ backgroundColor: guessHex(item.mau_sac || item.ten_vt || "") }} className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300 shadow-sm shrink-0" />
                        <span className="text-xs font-bold text-slate-800">{item.mau_sac || item.ten_vt || "—"}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {cc.maMauPTN ? (
                        <span style={{ fontFeatureSettings: '"zero" 0' }} className="inline-block rounded-md border border-violet-200 bg-violet-50/80 px-2 py-0.5 font-sans text-xs font-bold tracking-wide text-violet-800">
                          {cc.maMauPTN}
                        </span>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${isManPJ ? "bg-indigo-50 text-indigo-700 border-indigo-200" : "bg-teal-50 text-teal-700 border-teal-200"}`}>
                        {isManPJ ? "👔 MAN PJ" : "👕 POLOMIMIN"}
                      </span>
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
  type KiemTraVaiTPEntry = {
    status: "ok" | "returned";
    errorRolls: string[];
    note?: string;
    at: string;
  };
  const [kiemTraMap, setKiemTraMap] = useState<Record<string, KiemTraVaiTPEntry>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_kiem_tra_vai_tp_map");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [doneMap, setDoneMap] = useState<Record<string, {
    at?: string;
    soCayTP?: number;
    kgTP?: number;
    giaNhuom?: number;
    ghiChu?: string;
    rollsTP?: Array<{ id: string; kg: string }>;
    giaVonMoc?: number;
    giaVonVaiTP?: number;
    hhDetPt?: number;
    hhNhuomPt?: number;
  }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_nhuom_da_xong_ids");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [daNhapKhoMap, setDaNhapKhoMap] = useState<Record<string, { at: string; kgTP?: number; soCayTP?: number; giaVonVaiTP?: number }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_da_nhap_kho_vai_ids");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [viewMode, setViewMode] = useState<ViewMode>("card");
  const [inspectLenh, setInspectLenh] = useState<LenhDN | null>(null);
  const [selectedErrorRolls, setSelectedErrorRolls] = useState<string[]>([]);
  const [inspectNote, setInspectNote] = useState("");

  const load = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("lenh_det_nhuom").select("*")
      .in("trang_thai", ["Da_det", "Dang_nhuom", "Hoan_thanh"])
      .order("ngay_tao", { ascending: false })
      .limit(50);
    const all = data || [];
    setPipeline({
      daDet: all.filter((l) => l.trang_thai === "Da_det"),
      dangNhuom: all.filter((l) => l.trang_thai === "Dang_nhuom"),
      hoanThanh: all.filter((l) => l.trang_thai === "Hoan_thanh").slice(0, 10),
    });
    try {
      const rawDone = localStorage.getItem("mimin_nhuom_da_xong_ids");
      if (rawDone) setDoneMap(JSON.parse(rawDone));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const saveKiemTraMap = (next: Record<string, KiemTraVaiTPEntry>) => {
    setKiemTraMap(next);
    try {
      localStorage.setItem("mimin_kiem_tra_vai_tp_map", JSON.stringify(next));
    } catch { /* ignore */ }
  };

  const openInspect = (l: LenhDN) => {
    const existing = kiemTraMap[l.id];
    setSelectedErrorRolls(existing?.status === "returned" ? existing.errorRolls || [] : []);
    setInspectNote(existing?.note || "");
    setInspectLenh(l);
  };

  const toggleErrorRoll = (rollId: string) => {
    setSelectedErrorRolls((prev) =>
      prev.includes(rollId) ? prev.filter((x) => x !== rollId) : [...prev, rollId]
    );
  };

  const handleConfirmOK = (l: LenhDN) => {
    const next: Record<string, KiemTraVaiTPEntry> = {
      ...kiemTraMap,
      [l.id]: { status: "ok", errorRolls: [], note: inspectNote.trim(), at: new Date().toISOString() },
    };
    saveKiemTraMap(next);
    toast.success(`Đã kiểm tra vải TP đạt cho phiếu ${l.id}`);
    setInspectLenh(null);
  };

  const handleConfirmError = (l: LenhDN) => {
    if (selectedErrorRolls.length === 0) {
      toast.error("Vui lòng chọn ít nhất 1 cây vải lỗi.");
      return;
    }
    const next: Record<string, KiemTraVaiTPEntry> = {
      ...kiemTraMap,
      [l.id]: { status: "returned", errorRolls: [...selectedErrorRolls], note: inspectNote.trim(), at: new Date().toISOString() },
    };
    saveKiemTraMap(next);
    toast.warning(`Đã ghi nhận ${selectedErrorRolls.length} cây vải lỗi cho phiếu ${l.id}`);
    setInspectLenh(null);
  };

  const handleXacNhanNhapKhoVai = (l: LenhDN) => {
    const d = doneMap[l.id];
    const kgTP = Number(d?.kgTP) || Number(l.so_kg_vai_tp) || 0;
    const soCayTP = Number(d?.soCayTP) || (Array.isArray(d?.rollsTP) ? d.rollsTP.length : 0);
    const giaVonVaiTP = Number(d?.giaVonVaiTP) || Number(l.gia_von_vai) || 0;
    const next = {
      ...daNhapKhoMap,
      [l.id]: { at: new Date().toISOString(), kgTP, soCayTP, giaVonVaiTP },
    };
    setDaNhapKhoMap(next);
    try {
      localStorage.setItem("mimin_da_nhap_kho_vai_ids", JSON.stringify(next));
    } catch { /* ignore */ }
    toast.success(`Đã xác nhận nhập kho vải TP cho phiếu ${l.id}`);
    setInspectLenh(null);
  };

  const Section = ({ title, lenhs, emptyMsg, cardLayout }: { title: string; lenhs: LenhDN[]; emptyMsg: string; cardLayout?: boolean }) => (
    <div className="mb-5">
      <div className="mb-2.5 flex items-center gap-2">
        <span className="text-xs font-black text-slate-700">{title}</span>
        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold">{lenhs.length}</span>
      </div>
      {lenhs.length === 0 ? (
        <p className="text-center text-xs opacity-50 py-2">{emptyMsg}</p>
      ) : cardLayout && viewMode === "list" ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[820px] text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold">
              <tr>
                <th className="px-3 py-2 text-left">Mã lệnh / Lot</th>
                <th className="px-3 py-2 text-left">Màu / Sợi</th>
                <th className="px-3 py-2 text-right">Mộc</th>
                <th className="px-3 py-2 text-right">Vải TP / Cây</th>
                <th className="px-3 py-2 text-right">Giá vốn TP</th>
                <th className="px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lenhs.map((l) => {
                const kt = kiemTraMap[l.id];
                const d = doneMap[l.id];
                const nhapKho = daNhapKhoMap[l.id];
                const meta = parseCayMocMeta(l.ghi_chu);
                const kgMoc = meta.cay.length > 0 ? Math.round(meta.cay.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100 : (Number(l.so_kg_det_thuc_te) || 0);
                const kgTP = Number(d?.kgTP) || Number(l.so_kg_vai_tp) || 0;
                const soCayTP = Number(d?.soCayTP) || (Array.isArray(d?.rollsTP) ? d.rollsTP.length : 0);
                const giaVonTP = Number(d?.giaVonVaiTP) || Number(l.gia_von_vai) || 0;
                return (
                  <tr key={`ktp-row-${l.id}`} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono font-bold text-slate-900">{l.id} {l.ma_lo_soi && <span className="text-violet-700">({l.ma_lo_soi})</span>}</td>
                    <td className="px-3 py-2"><b>{l.mau_nhuom || "—"}</b> · {l.ten_soi || ""}</td>
                    <td className="px-3 py-2 text-right font-mono">{kgMoc.toLocaleString("vi-VN")} kg</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">{kgTP.toLocaleString("vi-VN")} kg · {soCayTP} cây</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-indigo-700">{giaVonTP > 0 ? `${Math.round(giaVonTP).toLocaleString("vi-VN")}đ/kg` : "—"}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                      <button type="button" onClick={() => openInspect(l)} className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100">{kt?.status === "returned" ? `↩️ Lỗi (${kt.errorRolls.length})` : kt?.status === "ok" ? "✅ Đã kiểm" : "🔍 Kiểm tra vải"}</button>
                      {nhapKho ? <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white">✅ Đã nhập kho</span> : <button type="button" onClick={() => handleXacNhanNhapKhoVai(l)} className="rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-700">📦 Nhập kho</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : cardLayout ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {lenhs.map((l) => {
            const kt = kiemTraMap[l.id];
            const d = doneMap[l.id];
            const nhapKho = daNhapKhoMap[l.id];
            const meta = parseCayMocMeta(l.ghi_chu);
            const kgMoc = meta.cay.length > 0
              ? Math.round(meta.cay.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
              : (Number(l.so_kg_det_thuc_te) || 0);
            const kgTP = Number(d?.kgTP) || Number(l.so_kg_vai_tp) || 0;
            const soCayTP = Number(d?.soCayTP) || (Array.isArray(d?.rollsTP) ? d.rollsTP.length : 0);
            const giaVonTP = Number(d?.giaVonVaiTP) || Number(l.gia_von_vai) || 0;
            const hhKg = kgMoc > 0 && kgTP > 0 ? Math.round((kgMoc - kgTP) * 100) / 100 : null;
            const hhPt = kgMoc > 0 && hhKg !== null ? (hhKg / kgMoc) * 100 : null;
            return (
              <div
                key={l.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 text-xs shadow-sm transition ${nhapKho
                    ? "border-emerald-300 bg-emerald-50/40"
                    : kt?.status === "returned"
                      ? "border-rose-300 bg-rose-50/30"
                      : "border-slate-200 bg-white hover:border-teal-400 hover:shadow-md"
                  }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-black text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">{l.id}</span>
                        {l.ma_lo_soi && (
                          <span className="font-mono font-bold text-violet-700 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-md">
                            {l.ma_lo_soi}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300 shrink-0"
                          style={{ backgroundColor: guessHex(l.mau_nhuom || "") }}
                        />
                        <span>{l.mau_nhuom || "—"}</span>
                        <span className="font-normal text-slate-400">· {l.ten_soi || ""}</span>
                      </div>
                    </div>
                    {nhapKho ? (
                      <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        ✅ Đã nhập kho
                      </span>
                    ) : kt?.status === "returned" ? (
                      <span className="rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                        ⚠️ Lỗi {kt.errorRolls.length} cây
                      </span>
                    ) : kt?.status === "ok" ? (
                      <span className="rounded-full bg-teal-100 border border-teal-300 px-2.5 py-0.5 text-[10px] font-bold text-teal-800">
                        ✓ Đã kiểm đạt
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                        ⏳ Chờ kiểm vải
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                      <div className="text-[10px] font-bold uppercase text-emerald-600">Vải TP / Số cây</div>
                      <div className="font-mono text-sm font-black text-emerald-800 mt-0.5">{kgTP.toLocaleString("vi-VN")} kg</div>
                      <div className="text-[10px] text-emerald-700">{soCayTP} cây TP</div>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2">
                      <div className="text-[10px] font-bold uppercase text-indigo-600">Giá vốn vải TP</div>
                      <div className="font-mono text-sm font-black text-indigo-800 mt-0.5">
                        {giaVonTP > 0 ? `${Math.round(giaVonTP).toLocaleString("vi-VN")}đ/kg` : "—"}
                      </div>
                      <div className="text-[10px] text-indigo-600">
                        {hhKg !== null && hhPt !== null ? `HH nhuộm: ${hhPt.toFixed(1)}%` : `Mộc: ${kgMoc.toLocaleString("vi-VN")} kg`}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                    <span>Mộc: <b className="text-slate-700">{kgMoc.toLocaleString("vi-VN")} kg</b></span>
                    {hhKg !== null && (
                      <span>Hao hụt: <b className="text-amber-700">{hhKg.toLocaleString("vi-VN")} kg</b></span>
                    )}
                    {l.ten_ncc_nhuom && <span className="truncate">Nhuộm: <b className="text-slate-700">{l.ten_ncc_nhuom}</b></span>}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => openInspect(l)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${kt?.status === "returned"
                        ? "border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        : kt?.status === "ok"
                          ? "border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                      }`}
                  >
                    {kt?.status === "returned"
                      ? `↩️ Lỗi (${kt.errorRolls.length} cây)`
                      : kt?.status === "ok"
                        ? "✅ Đã kiểm tra"
                        : "🔍 Kiểm tra vải"}
                  </button>
                  {nhapKho ? (
                    <span className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white">
                      ✅ Đã nhập kho vải
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleXacNhanNhapKhoVai(l)}
                      className="rounded-lg bg-teal-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700 shadow-xs"
                    >
                      📦 Xác nhận nhập kho
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-1.5">
          {lenhs.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-white p-2.5 text-xs shadow-sm">
              <div>
                <span className="font-mono font-bold text-slate-700">{l.id}</span>
                <span className="ml-1.5 text-slate-500">{l.ten_soi || l.ma_lo_soi}</span>
                {l.mau_nhuom && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">{l.mau_nhuom}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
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

  const inspectDone = inspectLenh ? doneMap[inspectLenh.id] : null;
  const inspectRollsTP = Array.isArray(inspectDone?.rollsTP) ? inspectDone.rollsTP : [];
  const inspectMocMeta = inspectLenh ? parseCayMocMeta(inspectLenh.ghi_chu) : { cay: [] as Array<{ maCay: string; kg: number }> };
  const inspectDisplayRolls = inspectRollsTP.length > 0
    ? inspectRollsTP.map((r, idx) => ({ id: r.id || `C${idx + 1}`, kg: parseFloat(String(r.kg || "0").replace(",", ".")) || 0 }))
    : inspectMocMeta.cay.map((c) => ({ id: c.maCay, kg: Number(c.kg) || 0 }));
  const inspectKgMoc = inspectMocMeta.cay.length > 0
    ? Math.round(inspectMocMeta.cay.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
    : (Number(inspectLenh?.so_kg_det_thuc_te) || 0);
  const inspectKgTP = Number(inspectDone?.kgTP) || Number(inspectLenh?.so_kg_vai_tp) || 0;
  const inspectSoCayTP = Number(inspectDone?.soCayTP) || inspectDisplayRolls.length || 0;
  const inspectHhKg = inspectKgMoc > 0 && inspectKgTP > 0 ? Math.round((inspectKgMoc - inspectKgTP) * 100) / 100 : null;
  const inspectHhPt = inspectKgMoc > 0 && inspectHhKg !== null ? (inspectHhKg / inspectKgMoc) * 100 : null;
  const inspectGiaVonMoc = Number(inspectDone?.giaVonMoc) || 0;
  const inspectGiaVonTP = Number(inspectDone?.giaVonVaiTP) || Number(inspectLenh?.gia_von_vai) || 0;
  const inspectDaNhapKho = inspectLenh ? Boolean(daNhapKhoMap[inspectLenh.id]) : false;
  const inspectImgs = (() => {
    if (!inspectLenh || typeof window === "undefined") return [] as Array<{ name?: string; dataUrl: string }>;
    try {
      const raw = localStorage.getItem(`mimin_nhuom_phieu_img_${inspectLenh.id}`);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  })();

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-emerald-700">🚚 Nhuộm giao vải TP</h3><DataViewToggle onChange={setViewMode} /></div>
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
        cardLayout
      />

      {inspectLenh && (
        <div className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs">
          <div className="w-[90vw] max-w-[1440px] max-h-[94vh] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-black text-slate-900">🔍 Kiểm tra vải thành phẩm</h3>
                  {inspectGiaVonMoc > 0 && (
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                      Giá vốn mộc: {Math.round(inspectGiaVonMoc).toLocaleString("vi-VN")}đ/kg
                    </span>
                  )}
                  {inspectHhPt !== null && (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      HH nhuộm: {inspectHhPt.toFixed(1)}%
                    </span>
                  )}
                  {inspectGiaVonTP > 0 && (
                    <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-800">
                      💰 Giá vốn vải TP: {Math.round(inspectGiaVonTP).toLocaleString("vi-VN")}đ/kg
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Phiếu <b className="font-mono text-slate-800">{inspectLenh.id}</b> · Lot <b className="text-violet-700">{inspectLenh.ma_lo_soi || "—"}</b> · Màu: <b className="text-slate-800">{inspectLenh.mau_nhuom || "—"}</b>
                </p>
                <p className="text-[11px] text-slate-500">
                  Nhuộm: <b>{inspectLenh.ten_ncc_nhuom || inspectLenh.xuong_nhuom || "—"}</b> · Dệt: <b>{inspectLenh.ten_ncc_det || inspectLenh.xuong_det || "—"}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectLenh(null)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-emerald-600">Tổng số cây vải</div>
                  <div className="text-base font-black text-emerald-800 mt-0.5">{inspectSoCayTP} cây</div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-blue-600">Tổng kg vải TP</div>
                  <div className="text-base font-black text-blue-800 mt-0.5">{inspectKgTP.toLocaleString("vi-VN")} kg</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Mộc đầu vào</div>
                  <div className="text-base font-black text-slate-800 mt-0.5">{inspectKgMoc.toLocaleString("vi-VN")} kg</div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-amber-700">Hao hụt nhuộm</div>
                  <div className="text-base font-black text-amber-800 mt-0.5">
                    {inspectHhKg !== null && inspectHhPt !== null ? `${inspectHhKg.toLocaleString("vi-VN")} kg (${inspectHhPt.toFixed(1)}%)` : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-indigo-600">Giá vốn vải TP</div>
                  <div className="text-base font-black text-indigo-800 mt-0.5">
                    {inspectGiaVonTP > 0 ? `${Math.round(inspectGiaVonTP).toLocaleString("vi-VN")}đ/kg` : "—"}
                  </div>
                </div>
              </div>

              {inspectDone?.ghiChu && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                  <b>Ghi chú phiếu:</b> {inspectDone.ghiChu}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-bold text-slate-700">
                    {inspectRollsTP.length > 0 ? "Danh sách cây vải thành phẩm từ phiếu" : "Danh sách cây vải (theo mộc gốc)"} ({inspectDisplayRolls.length} cây)
                    {" "}— <span className="font-normal text-slate-500">bấm vào từng cây nếu phát hiện lỗi</span>
                  </span>
                  {selectedErrorRolls.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedErrorRolls([])}
                      className="text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      Bỏ chọn ({selectedErrorRolls.length})
                    </button>
                  )}
                </div>
                {inspectDisplayRolls.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-slate-400">
                    Chưa có danh sách chi tiết từng cây vải từ phiếu.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-[48vh] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                    {inspectDisplayRolls.map((c, idx) => {
                      const isErr = selectedErrorRolls.includes(c.id);
                      return (
                        <button
                          key={`tp-kt-${inspectLenh.id}-${c.id}-${idx}`}
                          type="button"
                          onClick={() => toggleErrorRoll(c.id)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-mono transition ${isErr
                              ? "border-rose-500 bg-rose-600 text-white shadow-sm"
                              : "border-emerald-200 bg-white text-slate-800 hover:border-rose-300 hover:bg-rose-50"
                            }`}
                        >
                          <b className={isErr ? "text-white" : "text-emerald-700"}>{c.id}</b>
                          <span>{c.kg.toLocaleString("vi-VN")}kg</span>
                          {isErr && <span>⚠️</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {inspectImgs.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-bold text-slate-700">
                    Ảnh phiếu giao hàng ({inspectImgs.length} ảnh)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {inspectImgs.map((img, idx) => (
                      <a
                        key={`kt-img-${inspectLenh.id}-${idx}`}
                        href={img.dataUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-400"
                      >
                        <img src={img.dataUrl} alt={img.name || `Ảnh phiếu ${idx + 1}`} className="h-24 w-24 object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <label className="block">
                <span className="font-bold text-slate-700">Ghi chú kiểm tra vải</span>
                <input
                  type="text"
                  value={inspectNote}
                  onChange={(e) => setInspectNote(e.target.value)}
                  placeholder="Ví dụ: màu đạt, đủ cây, hoặc ghi chú cây lỗi cần xử lý..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setInspectLenh(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100"
              >
                Đóng
              </button>
              {selectedErrorRolls.length > 0 ? (
                <button
                  type="button"
                  onClick={() => handleConfirmError(inspectLenh)}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white shadow-sm hover:bg-rose-700"
                >
                  ↩️ Ghi nhận lỗi ({selectedErrorRolls.length} cây)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleConfirmOK(inspectLenh)}
                  className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  ✓ Không lỗi — Đã kiểm tra đạt
                </button>
              )}
              {inspectDaNhapKho ? (
                <span className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 font-bold text-emerald-700">
                  ✅ Đã xác nhận nhập kho vải
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleXacNhanNhapKhoVai(inspectLenh)}
                  className="rounded-xl bg-teal-600 px-5 py-2 font-bold text-white shadow-sm hover:bg-teal-700"
                >
                  📦 Xác nhận nhập kho vải
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Danh sách ghi nhận lỗi tổng hợp (Kiểm tra mộc + Kiểm tra vải TP + Kho lỗi) ──
function DanhSachGhiNhanLoi() {
  type LoiItem = { id: string; source: "moc" | "vaitp"; status: string; errorRolls: string[]; note?: string; at?: string };
  type RollDetail = {
    khau: "soi_det" | "nhuom";
    loaiLoi: string;
    kg: string;
    note: string;
    images: UploadedFile[];
    transferredTo?: "VaiLoiSoi" | "VaiLoiNhuom";
    at?: string;
  };
  const LOAI_LOI_OPTIONS = [
    "Loang màu / Không đều màu",
    "Sai màu / Lệch ánh",
    "Đứt sợi / Rút sợi",
    "Lủng lỗ / Rách biên",
    "Xù lông / Dơ bẩn dầu",
    "Hụt khổ / Xéo canh",
    "Khác",
  ];

  const [mocErrors, setMocErrors] = useState<LoiItem[]>([]);
  const [vaiTPErrors, setVaiTPErrors] = useState<LoiItem[]>([]);
  const [detailMap, setDetailMap] = useState<Record<string, Record<string, RollDetail>>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_loi_roll_details");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [activeItem, setActiveItem] = useState<LoiItem | null>(null);
  const [activeRoll, setActiveRoll] = useState<string>("");
  const [rollForm, setRollForm] = useState<RollDetail>({
    khau: "nhuom",
    loaiLoi: LOAI_LOI_OPTIONS[0],
    kg: "",
    note: "",
    images: [],
  });
  const [saving, setSaving] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    try {
      const rawMoc = localStorage.getItem("mimin_kiem_tra_moc_map");
      const mMap = rawMoc ? JSON.parse(rawMoc) : {};
      setMocErrors(
        Object.entries(mMap)
          .filter(([, v]: [string, any]) => Array.isArray(v?.errorRolls) && v.errorRolls.length > 0)
          .map(([id, v]: [string, any]) => ({ id, source: "moc" as const, status: v.status, errorRolls: v.errorRolls, note: v.note, at: v.at }))
      );
    } catch { /* ignore */ }
    try {
      const rawVai = localStorage.getItem("mimin_kiem_tra_vai_tp_map");
      const vMap = rawVai ? JSON.parse(rawVai) : {};
      setVaiTPErrors(
        Object.entries(vMap)
          .filter(([, v]: [string, any]) => Array.isArray(v?.errorRolls) && v.errorRolls.length > 0)
          .map(([id, v]: [string, any]) => ({ id, source: "vaitp" as const, status: v.status, errorRolls: v.errorRolls, note: v.note, at: v.at }))
      );
    } catch { /* ignore */ }
  }, []);

  const lookupRollKg = (orderId: string, rollId: string): string => {
    try {
      const rawDone = localStorage.getItem("mimin_nhuom_da_xong_ids");
      const doneMap = rawDone ? JSON.parse(rawDone) : {};
      const rolls = doneMap?.[orderId]?.rollsTP;
      if (Array.isArray(rolls)) {
        const hit = rolls.find((r: any) => String(r?.id) === String(rollId));
        if (hit?.kg != null) return String(hit.kg).replace(",", ".");
      }
    } catch { /* ignore */ }
    return "";
  };

  const openDetailModal = (item: LoiItem) => {
    const firstRoll = item.errorRolls[0] || "";
    setActiveItem(item);
    setActiveRoll(firstRoll);
    const saved = detailMap[item.id]?.[firstRoll];
    setRollForm(
      saved || {
        khau: item.source === "moc" ? "soi_det" : "nhuom",
        loaiLoi: LOAI_LOI_OPTIONS[0],
        kg: lookupRollKg(item.id, firstRoll),
        note: item.note || "",
        images: [],
      }
    );
  };

  const selectRoll = (rollId: string) => {
    if (!activeItem) return;
    setActiveRoll(rollId);
    const saved = detailMap[activeItem.id]?.[rollId];
    setRollForm(
      saved || {
        khau: activeItem.source === "moc" ? "soi_det" : "nhuom",
        loaiLoi: LOAI_LOI_OPTIONS[0],
        kg: lookupRollKg(activeItem.id, rollId),
        note: activeItem.note || "",
        images: [],
      }
    );
  };

  const handleSaveAndTransfer = async () => {
    if (!activeItem || !activeRoll) return;
    const targetLoai: "VaiLoiSoi" | "VaiLoiNhuom" = rollForm.khau === "soi_det" ? "VaiLoiSoi" : "VaiLoiNhuom";
    const kgNum = parseFloat(String(rollForm.kg || "0").replace(",", ".")) || 0;
    const sku = `${targetLoai === "VaiLoiSoi" ? "LOI-DET" : "LOI-NHUOM"}-${activeItem.id}-${activeRoll}`
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "-")
      .slice(0, 60);
    const tenVt = `Lỗi ${rollForm.khau === "soi_det" ? "Sợi/Dệt" : "Nhuộm"} · ${activeItem.id} · ${activeRoll} (${rollForm.loaiLoi})`;

    setSaving(true);
    try {
      if (sb && kgNum > 0) {
        const { error: gdErr } = await sb.from("giao_dich_kho").insert({
          sku,
          loai: targetLoai,
          ten_vt: tenVt,
          so_luong: kgNum,
          loai_gd: "nhap",
          ghi_chu: `${rollForm.loaiLoi}${rollForm.note ? ` · ${rollForm.note}` : ""}`,
          ngay_gd: new Date().toISOString().slice(0, 10),
        });
        if (gdErr) {
          toast.error(`Lỗi ghi nhận giao dịch kho lỗi: ${gdErr.message}`);
          return;
        }
        const { error: khoErr } = await sb.from("kho").upsert(
          {
            sku,
            loai: targetLoai,
            ten_vt: tenVt,
            dvt: "kg",
            ton_kho: kgNum,
            ghi_chu: `${rollForm.loaiLoi}${rollForm.note ? ` · ${rollForm.note}` : ""}`,
          },
          { onConflict: "sku" }
        );
        if (khoErr) {
          toast.error(`Lỗi chuyển vào kho vải lỗi: ${khoErr.message}`);
          return;
        }
      }

      const nextDetail: RollDetail = {
        ...rollForm,
        transferredTo: targetLoai,
        at: new Date().toISOString(),
      };
      const nextMap = {
        ...detailMap,
        [activeItem.id]: {
          ...(detailMap[activeItem.id] || {}),
          [activeRoll]: nextDetail,
        },
      };
      setDetailMap(nextMap);
      try {
        localStorage.setItem("mimin_loi_roll_details", JSON.stringify(nextMap));
      } catch { /* ignore */ }
      setRefreshKey((k) => k + 1); try { window.dispatchEvent(new Event("mimin:loi-updated")); } catch { /* ignore */ }
      toast.success(`Đã phân loại & chuyển cây ${activeRoll} vào ${targetLoai === "VaiLoiSoi" ? "Vải lỗi sợi / dệt" : "Vải lỗi nhuộm"}!`);
    } finally {
      setSaving(false);
    }
  };

  const allItems: LoiItem[] = [...mocErrors, ...vaiTPErrors];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-rose-200 bg-white/95 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-rose-700">⚠️ Danh sách ghi nhận lỗi kiểm tra (Mộc &amp; Vải TP)</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tổng hợp các cây mộc lỗi (khâu kiểm tra mộc trước nhuộm) và cây vải TP lỗi (khâu kiểm tra vải trước nhập kho).
            </p>
          </div>
          <span className="rounded-full bg-rose-100 border border-rose-200 px-3 py-1 text-xs font-bold text-rose-700">
            {allItems.length} phiếu có lỗi
          </span>
        </div>

        {allItems.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-5 text-center text-xs text-slate-400">
            Chưa có phiếu nào ghi nhận lỗi kiểm tra mộc hoặc vải thành phẩm.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {allItems.map((item) => {
              const isMoc = item.source === "moc";
              const classifiedCount = item.errorRolls.filter((r) => Boolean(detailMap[item.id]?.[r]?.transferredTo)).length;
              return (
                <div
                  key={`${item.source}-err-${item.id}`}
                  className={`rounded-xl border p-3.5 space-y-2.5 ${isMoc ? "border-amber-200 bg-amber-50/50" : "border-rose-200 bg-rose-50/50"
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900">{item.id}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${isMoc
                          ? "bg-amber-100 border-amber-300 text-amber-800"
                          : "bg-rose-100 border-rose-300 text-rose-700"
                        }`}
                    >
                      {isMoc
                        ? item.status === "replaced" ? "🔄 Đã bù mộc" : `↩️ Lỗi mộc (${item.errorRolls.length} cây)`
                        : `⚠️ Lỗi vải TP (${item.errorRolls.length} cây)`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.errorRolls.map((r, idx) => {
                      const d = detailMap[item.id]?.[r];
                      return (
                        <span
                          key={`${item.source}-${item.id}-${r}-${idx}`}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${d?.transferredTo === "VaiLoiSoi"
                              ? "border-rose-400 bg-rose-100 text-rose-800"
                              : d?.transferredTo === "VaiLoiNhuom"
                                ? "border-orange-400 bg-orange-100 text-orange-800"
                                : "border-rose-200 bg-white text-rose-700"
                            }`}
                        >
                          {r}
                          {d?.transferredTo === "VaiLoiSoi" && <span>· Dệt</span>}
                          {d?.transferredTo === "VaiLoiNhuom" && <span>· Nhuộm</span>}
                        </span>
                      );
                    })}
                  </div>
                  {item.note && <div className="text-[11px] text-slate-700"><b>Ghi chú:</b> {item.note}</div>}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/60">
                    <span className="text-[10px] text-slate-400">
                      {item.at ? fmtDT(item.at) : ""}
                      {classifiedCount > 0 && ` · Đã phân loại ${classifiedCount}/${item.errorRolls.length} cây`}
                    </span>
                    <button
                      type="button"
                      onClick={() => openDetailModal(item)}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-900 shadow-xs"
                    >
                      🔍 Xem chi tiết lỗi
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <KhoVaiLoi loai="VaiLoiSoi" title="Vải lỗi sợi / dệt" color="rose" refreshKey={refreshKey} />
        <KhoVaiLoi loai="VaiLoiNhuom" title="Vải lỗi nhuộm" color="orange" refreshKey={refreshKey} />
      </div>

      {activeItem && (
        <div className="fixed inset-0 z-[10065] flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs">
          <div className="w-[90vw] max-w-[1200px] max-h-[92vh] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div>
                <h3 className="text-base font-black text-rose-700">
                  🔍 Chi tiết xử lý lỗi vải — {activeItem.id}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tổng <b>{activeItem.errorRolls.length} cây vải lỗi</b> — bấm vào từng cây để phân loại lỗi, chọn khâu lỗi, úp ảnh lỗi và chuyển vào kho lỗi tương ứng.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveItem(null)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Chọn cây lỗi */}
              <div>
                <div className="mb-2 font-bold text-slate-700">Chọn cây vải lỗi ({activeItem.errorRolls.length} cây)</div>
                <div className="flex flex-wrap gap-2">
                  {activeItem.errorRolls.map((r) => {
                    const selected = activeRoll === r;
                    const saved = detailMap[activeItem.id]?.[r];
                    return (
                      <button
                        key={`sel-err-${r}`}
                        type="button"
                        onClick={() => selectRoll(r)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-mono text-xs font-bold transition ${selected
                            ? "border-rose-600 bg-rose-600 text-white shadow-sm"
                            : saved?.transferredTo
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                              : "border-rose-200 bg-rose-50/70 text-rose-700 hover:border-rose-400"
                          }`}
                      >
                        <span>{r}</span>
                        {saved?.transferredTo === "VaiLoiSoi" && (
                          <span className={`rounded px-1.5 py-0.5 text-[10px] ${selected ? "bg-white/20 text-white" : "bg-rose-200 text-rose-800"}`}>
                            Dệt
                          </span>
                        )}
                        {saved?.transferredTo === "VaiLoiNhuom" && (
                          <span className={`rounded px-1.5 py-0.5 text-[10px] ${selected ? "bg-white/20 text-white" : "bg-orange-200 text-orange-800"}`}>
                            Nhuộm
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Form phân loại cây đang chọn */}
              {activeRoll && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <div className="text-sm font-black text-slate-900">
                      Cây đang xử lý: <span className="font-mono text-rose-700">{activeRoll}</span>
                    </div>
                    {detailMap[activeItem.id]?.[activeRoll]?.transferredTo && (
                      <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        ✅ Đã chuyển vào {detailMap[activeItem.id]?.[activeRoll]?.transferredTo === "VaiLoiSoi" ? "Vải lỗi sợi / dệt" : "Vải lỗi nhuộm"}
                      </span>
                    )}
                  </div>

                  {/* Chọn khâu lỗi */}
                  <div>
                    <div className="mb-1.5 font-bold text-slate-700">Khâu phát sinh lỗi *</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setRollForm((p) => ({ ...p, khau: "soi_det" }))}
                        className={`rounded-xl border-2 px-4 py-2.5 text-left font-bold transition ${rollForm.khau === "soi_det"
                            ? "border-rose-500 bg-rose-50 text-rose-800"
                            : "border-slate-200 bg-white text-slate-600 hover:border-rose-300"
                          }`}
                      >
                        🔴 Khâu lỗi Sợi / Dệt
                        <div className="text-[10px] font-normal text-slate-500 mt-0.5">Chuyển vào bảng Vải lỗi sợi / dệt</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRollForm((p) => ({ ...p, khau: "nhuom" }))}
                        className={`rounded-xl border-2 px-4 py-2.5 text-left font-bold transition ${rollForm.khau === "nhuom"
                            ? "border-orange-500 bg-orange-50 text-orange-800"
                            : "border-slate-200 bg-white text-slate-600 hover:border-orange-300"
                          }`}
                      >
                        🟠 Khâu lỗi Nhuộm
                        <div className="text-[10px] font-normal text-slate-500 mt-0.5">Chuyển vào bảng Vải lỗi nhuộm</div>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block sm:col-span-2">
                      <span className="font-bold text-slate-700">Phân loại lỗi *</span>
                      <select
                        value={rollForm.loaiLoi}
                        onChange={(e) => setRollForm((p) => ({ ...p, loaiLoi: e.target.value }))}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold focus:border-rose-500 focus:outline-none"
                      >
                        {LOAI_LOI_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700">Số kg cây lỗi</span>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={rollForm.kg}
                        onChange={(e) => setRollForm((p) => ({ ...p, kg: e.target.value }))}
                        placeholder="VD: 21.1"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-bold focus:border-rose-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="font-bold text-slate-700">Ghi chú chi tiết lỗi</span>
                    <input
                      type="text"
                      value={rollForm.note}
                      onChange={(e) => setRollForm((p) => ({ ...p, note: e.target.value }))}
                      placeholder="Mô tả vị trí lỗi, mức độ lỗi, hướng xử lý..."
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                    />
                  </label>

                  <ChungTuUploaderCompact
                    files={rollForm.images}
                    onChange={(nextFiles) => setRollForm((p) => ({ ...p, images: nextFiles }))}
                    title="Úp ảnh lỗi cây vải"
                    subTitle="Chụp hoặc kéo thả / dán ảnh (Ctrl+V) minh chứng lỗi"
                    themeColor={rollForm.khau === "soi_det" ? "rose" : "violet"}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setActiveItem(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={saving || !activeRoll}
                onClick={() => void handleSaveAndTransfer()}
                className={`rounded-xl px-5 py-2 font-bold text-white shadow-sm disabled:opacity-50 ${rollForm.khau === "soi_det" ? "bg-rose-600 hover:bg-rose-700" : "bg-orange-500 hover:bg-orange-600"
                  }`}
              >
                {saving
                  ? "Đang chuyển..."
                  : `➡️ Chuyển vào ${rollForm.khau === "soi_det" ? "Vải lỗi sợi / dệt" : "Vải lỗi nhuộm"}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KhoVaiLoi({ loai, title, color, refreshKey }: { loai: string; title: string; color: "rose" | "orange"; refreshKey?: number }) {
  const [items, setItems] = useState<KhoItem[]>([]);
  const [classifiedRolls, setClassifiedRolls] = useState<Array<{
    orderId: string;
    rollId: string;
    loaiLoi: string;
    kg: number;
    note?: string;
    images?: UploadedFile[];
    at?: string;
  }>>([]);
  const [mocReturns, setMocReturns] = useState<Array<{
    lenhId: string;
    lenh?: LenhDN;
    status: "returned" | "replaced";
    errorRolls: string[];
    rollsDetail: Array<{ maCay: string; kg: number }>;
    note?: string;
    at?: string;
  }>>([]);
  const [viewingMocReturnId, setViewingMocReturnId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ sku: "", ten_vt: "", so_kg: "", ghi_chu: "" });
  const [saving, setSaving] = useState(false);

  const loadClassified = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("mimin_loi_roll_details");
      const map = raw ? JSON.parse(raw) : {};
      const out: Array<{ orderId: string; rollId: string; loaiLoi: string; kg: number; note?: string; images?: UploadedFile[]; at?: string }> = [];
      for (const [orderId, rolls] of Object.entries(map || {})) {
        for (const [rollId, d] of Object.entries((rolls || {}) as Record<string, any>)) {
          if (d?.transferredTo === loai) {
            out.push({
              orderId,
              rollId,
              loaiLoi: d.loaiLoi || "Không rõ",
              kg: parseFloat(String(d.kg || "0").replace(",", ".")) || 0,
              note: d.note,
              images: Array.isArray(d.images) ? d.images : [],
              at: d.at,
            });
          }
        }
      }
      setClassifiedRolls(out.sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))));
    } catch {
      setClassifiedRolls([]);
    }
  }, [loai]);

  const loadMocReturns = useCallback(async () => {
    if (loai !== "VaiLoiDet" || typeof window === "undefined") {
      setMocReturns([]);
      return;
    }
    try {
      const raw = localStorage.getItem("mimin_kiem_tra_moc_map");
      const map = raw ? JSON.parse(raw) : {};
      const entries = Object.entries(map || {}).filter(
        ([, v]: [string, any]) => v?.status === "returned" || v?.status === "replaced"
      ) as Array<[string, any]>;
      if (entries.length === 0) {
        setMocReturns([]);
        return;
      }
      const ids = entries.map(([id]) => id);
      let lenhMap: Record<string, LenhDN> = {};
      if (sb && ids.length > 0) {
        const { data: ls } = await sb.from("lenh_det_nhuom").select("*").in("id", ids);
        for (const l of (ls || [])) lenhMap[l.id] = l;
      }
      const out = entries.map(([lenhId, v]) => {
        const l = lenhMap[lenhId];
        const meta = l ? parseCayMocMeta(l.ghi_chu) : { cay: [] };
        const errSet = new Set<string>(Array.isArray(v?.errorRolls) ? v.errorRolls : []);
        const rollsDetail = meta.cay
          .filter((c) => errSet.has(c.maCay))
          .map((c) => ({ maCay: c.maCay, kg: Number(c.kg) || 0 }));
        for (const rId of errSet) {
          if (!rollsDetail.some((x) => x.maCay === rId)) {
            rollsDetail.push({ maCay: rId, kg: 0 });
          }
        }
        return {
          lenhId,
          lenh: l,
          status: v.status as "returned" | "replaced",
          errorRolls: Array.from(errSet),
          rollsDetail,
          note: v.note,
          at: v.at,
        };
      });
      setMocReturns(out.sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))));
    } catch {
      setMocReturns([]);
    }
  }, [loai]);

  const confirmBuMoc = (lenhId: string) => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("mimin_kiem_tra_moc_map");
      const map = raw ? JSON.parse(raw) : {};
      const prev = map[lenhId];
      if (!prev) return;
      map[lenhId] = {
        ...prev,
        status: "replaced",
        at: new Date().toISOString(),
        note: prev.note ? `${prev.note} · Đã bù ${prev.errorRolls?.length || 0} cây` : `Đã bù ${prev.errorRolls?.length || 0} cây mộc`,
      };
      localStorage.setItem("mimin_kiem_tra_moc_map", JSON.stringify(map));
      window.dispatchEvent(new Event("mimin:loi-updated"));
      window.dispatchEvent(new Event("mimin:flow-updated"));
      toast.success(`🔄 Đã xác nhận bù ${prev.errorRolls?.length || 0} cây mộc cho lệnh ${lenhId}`);
      void loadMocReturns();
    } catch { /* ignore */ }
  };

  const load = useCallback(async () => {
    loadClassified();
    void loadMocReturns();
    if (!sb) return;
    const { data } = await sb.from("kho").select("*").eq("loai", loai).order("ten_vt");
    setItems(data || []);
  }, [loai, loadClassified, loadMocReturns]);

  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => {
    const onUpd = () => { void load(); };
    window.addEventListener("mimin:loi-updated", onUpd);
    return () => window.removeEventListener("mimin:loi-updated", onUpd);
  }, [load]);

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

      {/* Lỗi mộc từ khâu Nhuộm chuyển về (cần Dệt xem & xác nhận bù mộc) */}
      {loai === "VaiLoiDet" && mocReturns.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="text-rose-800">
              ↩️ Lỗi mộc từ Nhuộm chuyển về ({mocReturns.length} lệnh · {mocReturns.reduce((s, r) => s + r.errorRolls.length, 0)} cây)
            </span>
            <span className="text-[11px] font-semibold text-rose-700">
              Bấm Xem để kiểm tra chi tiết từng cây &amp; xác nhận bù mộc
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {mocReturns.map((mr) => {
              const isCompensated = mr.status === "replaced";
              const totalErrKg = Math.round(mr.rollsDetail.reduce((s, r) => s + r.kg, 0) * 100) / 100;
              return (
                <div
                  key={`moc-ret-${mr.lenhId}`}
                  className={`rounded-xl border p-3 bg-white shadow-xs space-y-2 ${isCompensated ? "border-amber-300 bg-amber-50/30" : "border-rose-300"}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-black text-slate-900">{mr.lenhId}</div>
                      <div className="text-[11px] font-bold text-violet-700">
                        {mr.lenh?.ma_lo_soi || "—"} · {mr.lenh?.mau_nhuom || "—"}
                      </div>
                      {mr.lenh && (
                        <div className="text-[11px] text-slate-500">
                          Dệt: {mr.lenh.ten_ncc_det || mr.lenh.xuong_det || "—"}
                        </div>
                      )}
                    </div>
                    {isCompensated ? (
                      <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                        🔄 Đã bù mộc ({mr.errorRolls.length} cây)
                      </span>
                    ) : (
                      <span className="rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                        ⏳ Chờ bù {mr.errorRolls.length} cây mộc
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {mr.rollsDetail.map((r) => (
                      <span
                        key={`${mr.lenhId}-${r.maCay}`}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-mono font-bold ${isCompensated ? "border-amber-200 bg-amber-50 text-amber-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}
                      >
                        {r.maCay}{r.kg > 0 ? ` · ${r.kg}kg` : ""}
                      </span>
                    ))}
                    {totalErrKg > 0 && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        Tổng: {totalErrKg.toLocaleString("vi-VN")} kg
                      </span>
                    )}
                  </div>

                  {mr.note && <div className="text-[11px] text-slate-600">Ghi chú: {mr.note}</div>}

                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setViewingMocReturnId(mr.lenhId)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                    >
                      🔍 Xem
                    </button>
                    {!isCompensated && (
                      <button
                        type="button"
                        onClick={() => confirmBuMoc(mr.lenhId)}
                        className="rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-bold text-white shadow-xs hover:bg-amber-600 cursor-pointer"
                      >
                        🔄 Xác nhận bù {mr.errorRolls.length} cây mộc
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal xem chi tiết cây mộc lỗi & xác nhận bù mộc */}
      {viewingMocReturnId && (() => {
        const mr = mocReturns.find((x) => x.lenhId === viewingMocReturnId);
        if (!mr) return null;
        const isCompensated = mr.status === "replaced";
        const totalErrKg = Math.round(mr.rollsDetail.reduce((s, r) => s + r.kg, 0) * 100) / 100;
        if (typeof document === "undefined") return null;
        return createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
                <div>
                  <h3 className="text-base font-black text-rose-800">
                    {isCompensated ? "🔄 Đã bù mộc lỗi" : "↩️ Chi tiết cây mộc lỗi cần bù"}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Lệnh <b className="font-mono text-slate-900">{mr.lenhId}</b> · Lot <b className="text-violet-700">{mr.lenh?.ma_lo_soi || "—"}</b> · Màu <b>{mr.lenh?.mau_nhuom || "—"}</b>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingMocReturnId(null)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="p-5 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-rose-600">Số cây lỗi</div>
                    <div className="text-base font-black text-rose-800">{mr.errorRolls.length} cây</div>
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-blue-600">Tổng kg lỗi</div>
                    <div className="text-base font-black text-blue-800">{totalErrKg.toLocaleString("vi-VN")} kg</div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-amber-700">Trạng thái</div>
                    <div className="text-xs font-black text-amber-900 mt-1">
                      {isCompensated ? "🔄 Đã bù mộc" : "⏳ Chờ bù mộc"}
                    </div>
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-700 mb-1.5">Danh sách cây mộc lỗi ({mr.rollsDetail.length} cây)</div>
                  <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    {mr.rollsDetail.map((r) => (
                      <span
                        key={`modal-${mr.lenhId}-${r.maCay}`}
                        className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-mono text-xs font-bold text-rose-700"
                      >
                        {r.maCay}{r.kg > 0 ? ` — ${r.kg} kg` : ""}
                      </span>
                    ))}
                  </div>
                </div>
                {mr.note && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                    <b>Ghi chú:</b> {mr.note}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setViewingMocReturnId(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Đóng
                </button>
                {!isCompensated && (
                  <button
                    type="button"
                    onClick={() => {
                      confirmBuMoc(mr.lenhId);
                      setViewingMocReturnId(null);
                    }}
                    className="rounded-xl bg-amber-500 px-4 py-2 font-bold text-white shadow-sm hover:bg-amber-600 cursor-pointer"
                  >
                    🔄 Xác nhận bù {mr.errorRolls.length} cây mộc
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Cây vải lỗi đã phân loại & chuyển về đúng khâu này */}
      {classifiedRolls.length > 0 && (
        <div className={`rounded-xl border p-3 space-y-2 ${colorCls.border} ${colorCls.bg}`}>
          <div className="flex items-center justify-between text-xs font-bold">
            <span className={colorCls.text}>📋 Cây vải lỗi đã chuyển về khâu này ({classifiedRolls.length} cây)</span>
            <span className={colorCls.text}>
              Tổng: {classifiedRolls.reduce((s, r) => s + r.kg, 0).toLocaleString("vi-VN")} kg
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {classifiedRolls.map((r, idx) => (
              <div key={`cl-${loai}-${r.orderId}-${r.rollId}-${idx}`} className="rounded-xl border border-white bg-white p-2.5 shadow-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-mono font-bold text-slate-900">
                    {r.orderId} · <span className={colorCls.text}>{r.rollId}</span>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${colorCls.badge}`}>
                    {r.kg.toLocaleString("vi-VN")} kg
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-700">Loại lỗi: <b className={colorCls.text}>{r.loaiLoi}</b></div>
                {r.note && <div className="text-[11px] text-slate-500">{r.note}</div>}
                {r.images && r.images.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {r.images.map((img, i) => (
                      <a key={`cl-img-${i}`} href={img.dataUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-200 hover:border-teal-400">
                        <img src={img.dataUrl} alt={img.name || `Ảnh lỗi ${i + 1}`} className="h-14 w-14 object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                {r.at && <div className="text-[10px] text-slate-400">{fmtDT(r.at)}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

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

// ─── Công nợ gia công theo từng khâu (Dệt / Nhuộm) sau khi hoàn thành ────────
function getKyTruSo10Tay(dateStr?: string | null): { key: string; label: string } {
  const d = dateStr ? new Date(dateStr) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  let month = valid.getMonth() + 1; // 1..12
  let year = valid.getFullYear();
  if (valid.getDate() > 10) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  const mm = String(month).padStart(2, "0");
  return {
    key: `${year}-${mm}`,
    label: `10/${mm}/${year}`,
  };
}

function CongNoKhauTab({ khau, user }: { khau: "det" | "nhuom"; user?: any }) {
  const isDet = khau === "det";
  const [rows, setRows] = useState<LenhDN[]>([]);
  const [mauMap, setMauMap] = useState<Record<string, NhuomMau[]>>({});
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedPeriod, setSelectedPeriod] = useState<string>("all");
  const [doneMap, setDoneMap] = useState<Record<string, { kgTP?: number; soCayTP?: number; giaNhuom?: number }>>({});
  const [paidMap, setPaidMap] = useState<Record<string, { at: string; note?: string }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_cong_no_paid_map");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    try {
      try {
        const rawDone = localStorage.getItem("mimin_nhuom_da_xong_ids");
        setDoneMap(rawDone ? JSON.parse(rawDone) : {});
      } catch { /* ignore */ }
      const statuses = isDet ? ["Da_det", "Dang_nhuom", "Hoan_thanh"] : ["Hoan_thanh"];
      const { data } = await sb
        .from("lenh_det_nhuom")
        .select("*")
        .in("trang_thai", statuses)
        .order("ngay_tao", { ascending: false })
        .limit(200);
      const rawList = data || [];
      const list = isDet && isHaiDuongUser(user) ? rawList.filter(matchesHaiDuongLenh) : rawList;
      setRows(list);
      if (list.length > 0 && !isDet) {
        const ids = list.map((l) => l.id);
        const { data: ms } = await sb.from("lenh_nhuom_mau").select("*").in("lenh_id", ids);
        const mMap: Record<string, NhuomMau[]> = {};
        for (const m of (ms || [])) {
          if (!mMap[m.lenh_id]) mMap[m.lenh_id] = [];
          mMap[m.lenh_id].push(m);
        }
        setMauMap(mMap);
      }
    } finally {
      setLoading(false);
    }
  }, [isDet, user]);

  useEffect(() => { void load(); }, [load]);

  const togglePaid = (lenhId: string) => {
    const key = `${khau}:${lenhId}`;
    const next = { ...paidMap };
    if (next[key]) {
      delete next[key];
      toast.info(`Đã chuyển lệnh ${lenhId} về Chưa thanh toán`);
    } else {
      next[key] = { at: new Date().toISOString() };
      toast.success(`Đã xác nhận thanh toán công nợ ${isDet ? "dệt" : "nhuộm"} cho lệnh ${lenhId}`);
    }
    setPaidMap(next);
    try {
      localStorage.setItem("mimin_cong_no_paid_map", JSON.stringify(next));
      window.dispatchEvent(new Event("mimin:flow-updated"));
    } catch { /* ignore */ }
  };

  const allComputed = useMemo(() => {
    return rows.map((l) => {
      const meta = parseCayMocMeta(l.ghi_chu);
      const kgMoc = meta.cay.length > 0
        ? Math.round(meta.cay.reduce((s, c) => s + (Number(c.kg) || 0), 0) * 100) / 100
        : (Number(l.so_kg_det_thuc_te) || 0);
      const d = doneMap[l.id];
      const kgTP = Number(d?.kgTP) || Number(l.so_kg_vai_tp) || 0;
      const soCay = isDet
        ? (meta.cay.length > 0 ? meta.cay.length : (Number(l.so_cay_moc) || 0))
        : (Number(d?.soCayTP) || Number(l.so_cay_moc) || 0);
      const donGia = isDet
        ? 10000
        : (Number(d?.giaNhuom) || Number(mauMap[l.id]?.[0]?.gia_nhuom) || 0);
      const kgTinh = isDet ? kgMoc : kgTP;
      const thanhTien = kgTinh > 0 && donGia > 0 ? Math.round(kgTinh * donGia) : 0;
      const ncc = isDet
        ? (l.ten_ncc_det || l.xuong_det || "—")
        : (l.ten_ncc_nhuom || l.xuong_nhuom || "—");
      const paidInfo = paidMap[`${khau}:${l.id}`];
      const paid = Boolean(paidInfo);
      const kyTruSo = getKyTruSo10Tay(l.ngay_xuat_moc || l.ngay_tao);
      return { l, ncc, kgTinh, soCay, donGia, thanhTien, paid, paidInfo, kyTruSo };
    });
  }, [rows, doneMap, mauMap, paidMap, isDet, khau]);

  const periods = useMemo(() => {
    const map = new Map<string, string>();
    const currentKy = getKyTruSo10Tay();
    map.set(currentKy.key, currentKy.label);
    for (const item of allComputed) {
      map.set(item.kyTruSo.key, item.kyTruSo.label);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, label]) => ({ key, label }));
  }, [allComputed]);

  const computed = useMemo(() => {
    if (selectedPeriod === "all") return allComputed;
    return allComputed.filter((x) => x.kyTruSo.key === selectedPeriod);
  }, [allComputed, selectedPeriod]);

  const tongKg = computed.reduce((s, x) => s + x.kgTinh, 0);
  const tongCay = computed.reduce((s, x) => s + x.soCay, 0);
  const tongTien = computed.reduce((s, x) => s + x.thanhTien, 0);
  const daTra = computed.filter((x) => x.paid).reduce((s, x) => s + x.thanhTien, 0);
  const conLai = Math.max(0, tongTien - daTra);
  const unpaidItems = computed.filter((x) => !x.paid);

  const activeKyLabel = selectedPeriod === "all"
    ? getKyTruSo10Tay().label
    : (periods.find((p) => p.key === selectedPeriod)?.label || getKyTruSo10Tay().label);

  const handleTruSo10Tay = () => {
    if (unpaidItems.length === 0) {
      toast.info(`Kỳ trừ sổ ${activeKyLabel} đã thanh toán hết!`);
      return;
    }
    const next = { ...paidMap };
    const nowIso = new Date().toISOString();
    for (const item of unpaidItems) {
      next[`${khau}:${item.l.id}`] = {
        at: nowIso,
        note: `Trừ sổ kỳ ${activeKyLabel}`,
      };
    }
    setPaidMap(next);
    try {
      localStorage.setItem("mimin_cong_no_paid_map", JSON.stringify(next));
      window.dispatchEvent(new Event("mimin:flow-updated"));
    } catch { /* ignore */ }
    const totalSettled = unpaidItems.reduce((s, x) => s + x.thanhTien, 0);
    toast.success(`✅ Đã chốt & trừ sổ kỳ 10 tây (${activeKyLabel}) cho ${unpaidItems.length} lệnh · ${totalSettled.toLocaleString("vi-VN")}đ`);
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className={`font-bold ${isDet ? "text-violet-800" : "text-rose-800"}`}>
            💰 Công nợ gia công {isDet ? "Dệt mộc" : "Nhuộm vải"} ({computed.length} lệnh)
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {isDet
              ? "Tổng hợp công nợ các lệnh dệt (Kg mộc × 10.000đ/kg) · Chốt & trừ sổ định kỳ ngày 10 tây hàng tháng."
              : "Tổng hợp công nợ các lệnh nhuộm hoàn thành (Kg vải TP × Đơn giá nhuộm) · Chốt & trừ sổ định kỳ ngày 10 tây hàng tháng."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 focus:border-teal-500 focus:outline-none"
            title="Lọc theo kỳ trừ sổ ngày 10 tây hàng tháng"
          >
            <option value="all">📅 Tất cả các kỳ (10 tây)</option>
            {periods.map((p) => (
              <option key={p.key} value={p.key}>Kỳ 10 tây: {p.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const rows = computed.map((item, idx) => ({
                "STT": idx + 1,
                "Mã lệnh": item.l.id,
                "Mã lot sợi": item.l.ma_lo_soi || "",
                "Loại sợi": item.l.ten_soi || "",
                "Màu nhuộm": item.l.mau_nhuom || "",
                "Nhà cung cấp": isDet
                  ? (item.l.ten_ncc_det || item.l.xuong_det || "")
                  : (item.l.ten_ncc_nhuom || item.l.xuong_nhuom || ""),
                "Số cây": item.soCay,
                "Số kg": Math.round(item.kgTinh * 100) / 100,
                "Đơn giá (đ/kg)": item.donGia,
                "Thành tiền (đ)": Math.round(item.thanhTien),
                "Kỳ trừ sổ 10 tây": item.kyTruSo.label,
                "Trạng thái": item.paid ? "Đã trừ sổ / thanh toán" : "Chưa thanh toán",
              }));
              rows.push({
                "STT": computed.length + 1,
                "Mã lệnh": "TỔNG CỘNG",
                "Mã lot sợi": "",
                "Loại sợi": "",
                "Màu nhuộm": "",
                "Nhà cung cấp": "",
                "Số cây": tongCay,
                "Số kg": Math.round(tongKg * 100) / 100,
                "Đơn giá (đ/kg)": 0,
                "Thành tiền (đ)": Math.round(tongTien),
                "Kỳ trừ sổ 10 tây": activeKyLabel,
                "Trạng thái": `Đã trả: ${Math.round(daTra).toLocaleString("vi-VN")}đ · Còn lại: ${Math.round(conLai).toLocaleString("vi-VN")}đ`,
              });
              const ws = XLSX.utils.json_to_sheet(rows);
              const wb = XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(wb, ws, isDet ? "Cong no Det" : "Cong no Nhuom");
              XLSX.writeFile(wb, `Cong-no-${isDet ? "det" : "nhuom"}-${new Date().toISOString().slice(0, 10)}.xlsx`);
              toast.success(`📊 Đã xuất file Excel công nợ (${computed.length} lệnh)`);
            }}
            className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
          >
            📊 Xuất Excel
          </button>
          <button
            type="button"
            onClick={handleTruSo10Tay}
            disabled={unpaidItems.length === 0}
            className="rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            📅 Trừ sổ 10 tây ({unpaidItems.length})
          </button>
          <DataViewToggle onChange={setViewMode} />
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            ↻ Tải lại
          </button>
        </div>
      </div>

      {/* KPI tổng hợp */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="text-[10px] font-bold uppercase text-slate-500">Tổng sản lượng</div>
          <div className="font-mono text-base font-black text-slate-900 mt-0.5">{Math.round(tongKg * 10) / 10} kg · {tongCay} cây</div>
        </div>
        <div className={`rounded-xl border px-3 py-2.5 ${isDet ? "border-violet-200 bg-violet-50" : "border-rose-200 bg-rose-50"}`}>
          <div className={`text-[10px] font-bold uppercase ${isDet ? "text-violet-600" : "text-rose-600"}`}>Tổng công nợ</div>
          <div className={`font-mono text-base font-black mt-0.5 ${isDet ? "text-violet-800" : "text-rose-800"}`}>{tongTien.toLocaleString("vi-VN")}đ</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
          <div className="text-[10px] font-bold uppercase text-emerald-600">Đã trừ sổ / thanh toán</div>
          <div className="font-mono text-base font-black text-emerald-800 mt-0.5">{daTra.toLocaleString("vi-VN")}đ</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
          <div className="text-[10px] font-bold uppercase text-amber-700">Còn phải trả (Kỳ {activeKyLabel})</div>
          <div className="font-mono text-base font-black text-amber-800 mt-0.5">{conLai.toLocaleString("vi-VN")}đ</div>
        </div>
      </div>

      {loading ? (
        <p className="py-8 text-center text-xs text-slate-400">Đang tải công nợ...</p>
      ) : computed.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-400">Chưa có lệnh hoàn thành nào trong kỳ để tính công nợ.</p>
      ) : viewMode === "list" ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[920px] text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold">
              <tr>
                <th className="px-3 py-2.5 text-left">Mã lệnh</th>
                <th className="px-3 py-2.5 text-left">Lot / Màu</th>
                <th className="px-3 py-2.5 text-left">{isDet ? "Xưởng dệt" : "Xưởng nhuộm"}</th>
                <th className="px-3 py-2.5 text-center">Kỳ trừ sổ (10 tây)</th>
                <th className="px-3 py-2.5 text-right">{isDet ? "Kg mộc" : "Kg vải TP"}</th>
                <th className="px-3 py-2.5 text-right">Số cây</th>
                <th className="px-3 py-2.5 text-right">Đơn giá</th>
                <th className="px-3 py-2.5 text-right">Thành tiền</th>
                <th className="px-3 py-2.5 text-center">Thanh toán</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {computed.map(({ l, ncc, kgTinh, soCay, donGia, thanhTien, paid, paidInfo, kyTruSo }) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">{l.id}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-mono text-[11px] font-bold text-violet-700">{l.ma_lo_soi || "—"}</div>
                    <div className="text-[11px] text-slate-600">{l.mau_nhuom || "—"}</div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{ncc}</td>
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">
                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                      {kyTruSo.label}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-700 whitespace-nowrap">
                    {kgTinh.toLocaleString("vi-VN")} kg
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-700 whitespace-nowrap">{soCay} cây</td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-700 whitespace-nowrap">
                    {donGia > 0 ? `${donGia.toLocaleString("vi-VN")}đ/kg` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-black text-emerald-700 whitespace-nowrap">
                    {thanhTien > 0 ? `${thanhTien.toLocaleString("vi-VN")}đ` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => togglePaid(l.id)}
                      title={paidInfo?.note || ""}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${paid
                          ? "border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                        }`}
                    >
                      {paid ? (paidInfo?.note ? `✅ ${paidInfo.note}` : "✅ Đã trừ sổ") : "⏳ Chờ 10 tây"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-800">
              <tr>
                <td colSpan={4} className="px-3 py-2.5 text-right uppercase text-[11px] text-slate-500">
                  Tổng cộng ({computed.length} lệnh)
                </td>
                <td className="px-3 py-2.5 text-right font-mono font-black text-blue-800 whitespace-nowrap">
                  {(Math.round(tongKg * 10) / 10).toLocaleString("vi-VN")} kg
                </td>
                <td className="px-3 py-2.5 text-right font-mono font-black text-slate-800 whitespace-nowrap">
                  {tongCay} cây
                </td>
                <td className="px-3 py-2.5 text-right text-slate-400">—</td>
                <td className="px-3 py-2.5 text-right font-mono font-black text-emerald-800 whitespace-nowrap">
                  {tongTien.toLocaleString("vi-VN")}đ
                </td>
                <td className="px-3 py-2.5 text-center text-[11px] font-bold text-amber-700 whitespace-nowrap">
                  Còn: {conLai.toLocaleString("vi-VN")}đ
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {computed.map(({ l, ncc, kgTinh, soCay, donGia, thanhTien, paid, paidInfo, kyTruSo }) => (
            <div
              key={l.id}
              className={`rounded-2xl border p-4 text-xs shadow-2xs space-y-2.5 transition ${paid
                  ? "border-emerald-200 bg-emerald-50/30"
                  : "border-slate-200 bg-white hover:border-teal-400"
                }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono font-black text-slate-900">{l.id}</div>
                  <div className="text-[11px] font-bold text-violet-700">{l.ma_lo_soi || "—"} · {l.mau_nhuom || "—"}</div>
                </div>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  Kỳ {kyTruSo.label}
                </span>
              </div>
              <div className="text-[11px] text-slate-600 truncate">{ncc}</div>
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">{isDet ? "Kg mộc" : "Kg TP"}</div>
                  <div className="font-mono font-bold text-blue-700">{kgTinh.toLocaleString("vi-VN")} kg</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">Đơn giá</div>
                  <div className="font-mono font-bold text-slate-700">{donGia > 0 ? `${donGia.toLocaleString("vi-VN")}đ` : "—"}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400 uppercase">Thành tiền</div>
                  <div className="font-mono font-black text-emerald-700">{thanhTien > 0 ? `${thanhTien.toLocaleString("vi-VN")}đ` : "—"}</div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">{soCay} cây</span>
                <button
                  type="button"
                  onClick={() => togglePaid(l.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${paid
                      ? "border border-emerald-300 bg-emerald-50 text-emerald-700"
                      : "border border-amber-300 bg-amber-50 text-amber-800"
                    }`}
                >
                  {paid ? (paidInfo?.note ? `✅ ${paidInfo.note}` : "✅ Đã trừ sổ") : "⏳ Chờ 10 tây"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NhapMocNccPanel({ user, onSuccess }: { user?: any; onSuccess?: () => void }) {
  const { list: nccList } = useNhaCungCap();
  const [khoVai, setKhoVai] = useState<KhoItem[]>([]);
  const [submittedLots, setSubmittedLots] = useState<LenhDN[]>([]);

  const loadSubmittedLots = useCallback(async () => {
    if (!sb) return;
    try {
      const { data } = await sb
        .from("lenh_det_nhuom")
        .select("*")
        .order("ngay_tao", { ascending: false })
        .limit(100);
      const list = (data || []).filter((l: LenhDN) =>
        String(l.ma_lo_soi || "").toUpperCase().startsWith("MOCNCC-") ||
        String(l.ghi_chu || "").includes("Nhập mộc trực tiếp NCC")
      );
      setSubmittedLots(list);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { void loadSubmittedLots(); }, [loadSubmittedLots]);
  const [nccMocId, setNccMocId] = useState("");
  const [nccMocCustom, setNccMocCustom] = useState("");
  const [nccNhuomId, setNccNhuomId] = useState("");
  const [maLotMoc, setMaLotMoc] = useState(() => `MOCNCC-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}`);
  const [tenLoaiVaiMoc, setTenLoaiVaiMoc] = useState("Vải mộc Cá sấu 4 chiều");
  const [vaiSku, setVaiSku] = useState("");
  const [mauNhuom, setMauNhuom] = useState("");
  const [testMauStatus, setTestMauStatus] = useState<"chua_test" | "dang_test" | "da_test">("chua_test");
  const [giaMuaMoc, setGiaMuaMoc] = useState<string>("");
  const [soCayDuKien, setSoCayDuKien] = useState<string>("");
  const [soKgDuKien, setSoKgDuKien] = useState<string>("");
  const [ghiChu, setGhiChu] = useState("");
  const [rolls, setRolls] = useState<Array<{ maCay: string; stt: number; kg: number }>>([
    { maCay: "M01", stt: 1, kg: 0 },
  ]);
  const [anhPhieu, setAnhPhieu] = useState<UploadedFile[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [colorCodesMap, setColorCodesMap] = useState<Record<string, { maMau?: string; maMauPTN?: string }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_kho_vai_color_codes");
      const saved = raw ? JSON.parse(raw) : {};
      return { ...DEFAULT_VAI_COLOR_CODES, ...saved };
    } catch {
      return { ...DEFAULT_VAI_COLOR_CODES };
    }
  });
  const [drafts, setDrafts] = useState<Array<{
    id: string;
    nccMocId: string;
    nccMocCustom: string;
    tenNccMoc: string;
    nccNhuomId: string;
    maLotMoc: string;
    tenLoaiVaiMoc: string;
    vaiSku: string;
    mauNhuom: string;
    testMauStatus?: "chua_test" | "dang_test" | "da_test";
    giaMuaMoc: string;
    soCayDuKien: string;
    soKgDuKien: string;
    ghiChu: string;
    createdAt: string;
  }>>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem("mimin_moc_ncc_drafts");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!sb) return;
    void fetchStandardVaiList(false).then((list) => { setKhoVai(list); });
  }, []);

  useEffect(() => {
    if (!nccNhuomId && nccList.length > 0) {
      const tt = nccList.find((n: any) => String(n.ten_ncc || "").toLowerCase().includes("thái thành"));
      if (tt) setNccNhuomId(tt.id);
    }
  }, [nccList, nccNhuomId]);

  const selectedColorInfo = vaiSku ? (colorCodesMap[vaiSku] || {}) : {};
  const TEST_MAU_LABEL: Record<string, string> = {
    chua_test: "Chưa test màu",
    dang_test: "Đang test màu",
    da_test: "Đã test màu",
  };

  const validRollsKg = useMemo(
    () => Math.round(rolls.reduce((s, r) => s + (Number(r.kg) || 0), 0) * 100) / 100,
    [rolls]
  );
  const validRollsCount = useMemo(
    () => rolls.filter((r) => (Number(r.kg) || 0) > 0).length,
    [rolls]
  );
  const tongKgDisplay = validRollsKg > 0 ? validRollsKg : (parseFloat(soKgDuKien) || 0);
  const tongCayDisplay = validRollsCount > 0 ? validRollsCount : (parseInt(soCayDuKien, 10) || 0);

  const persistDrafts = (next: typeof drafts) => {
    setDrafts(next);
    try {
      localStorage.setItem("mimin_moc_ncc_drafts", JSON.stringify(next));
    } catch { /* ignore */ }
  };

  const handleSaveDraft = () => {
    const pickedNccMoc = nccList.find((n: any) => n.id === nccMocId || n.ma_ncc === nccMocId);
    const tenNccMoc = pickedNccMoc?.ten_ncc || nccMocCustom.trim();
    if (!tenNccMoc) {
      toast.error("Vui lòng chọn hoặc nhập tên nhà cung cấp mộc trước khi lưu nháp.");
      return;
    }
    if (!maLotMoc.trim()) {
      toast.error("Vui lòng nhập mã lô / mã lot mộc.");
      return;
    }
    const id = editingDraftId || `DRAFT-${Date.now()}`;
    const entry = {
      id,
      nccMocId,
      nccMocCustom,
      tenNccMoc,
      nccNhuomId,
      maLotMoc: maLotMoc.trim().toUpperCase(),
      tenLoaiVaiMoc,
      vaiSku,
      mauNhuom,
      testMauStatus,
      giaMuaMoc,
      soCayDuKien: soCayDuKien || (validRollsCount > 0 ? String(validRollsCount) : ""),
      soKgDuKien: soKgDuKien || (validRollsKg > 0 ? String(validRollsKg) : ""),
      ghiChu,
      createdAt: new Date().toISOString(),
    };
    const next = editingDraftId
      ? drafts.map((d) => (d.id === editingDraftId ? entry : d))
      : [entry, ...drafts];
    persistDrafts(next);
    setEditingDraftId(null);
    toast.success(`💾 Đã lưu nháp lô mộc "${entry.maLotMoc}" (${tenNccMoc}). Khi mộc về chỉ cần mở lại & úp ảnh phiếu cân!`);
  };

  const loadDraftIntoForm = (d: (typeof drafts)[number]) => {
    setEditingDraftId(d.id);
    setNccMocId(d.nccMocId || "");
    setNccMocCustom(d.nccMocCustom || "");
    setNccNhuomId(d.nccNhuomId || "");
    setMaLotMoc(d.maLotMoc || "");
    setTenLoaiVaiMoc(d.tenLoaiVaiMoc || "Vải mộc Cá sấu 4 chiều");
    setVaiSku(d.vaiSku || "");
    setMauNhuom(d.mauNhuom || "");
    setTestMauStatus(d.testMauStatus || "chua_test");
    setGiaMuaMoc(d.giaMuaMoc || "");
    setSoCayDuKien(d.soCayDuKien || "");
    setSoKgDuKien(d.soKgDuKien || "");
    setGhiChu(d.ghiChu || "");
    setRolls([{ maCay: "M01", stt: 1, kg: 0 }]);
    setAnhPhieu([]);
    setAiNote("");
    toast.info(`Đã nạp thông tin lô "${d.maLotMoc}". Anh úp ảnh phiếu cân để AI tự nhập số cây & kg rồi chuyển sang Đã nhận mộc.`);
  };

  const docPhieuAI = async (fileArg?: UploadedFile) => {
    const img = fileArg || anhPhieu.find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
    if (!img) {
      toast.error("Vui lòng úp ảnh phiếu cân mộc trước.");
      return;
    }
    setAiLoading(true);
    setAiNote("");
    const toastId = toast.loading("✨ AI đang đọc phiếu cân mộc...");
    try {
      const res = await fetch("/api/v1/ai/parse-weaving-rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: img.dataUrl, prefix: "M" }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json?.error || "AI không đọc được phiếu cân", { id: toastId });
        return;
      }
      const parsedRolls = Array.isArray(json.danhSachCay) ? json.danhSachCay : (Array.isArray(json.rolls) ? json.rolls : []);
      if (parsedRolls.length > 0) {
        const mapped = parsedRolls.map((r: any, idx: number) => ({
          maCay: r.maCay || `M${String(idx + 1).padStart(2, "0")}`,
          stt: idx + 1,
          kg: Number(r.kg) || 0,
        }));
        const sumKg = Math.round(mapped.reduce((s: number, r: any) => s + (Number(r.kg) || 0), 0) * 100) / 100;
        setRolls(mapped);
        setSoCayDuKien(String(mapped.length));
        setSoKgDuKien(String(sumKg));
        const warnText = json.canhBaoLech ? ` · ${json.canhBaoLech}` : "";
        setAiNote(`AI đã đọc ${mapped.length} cây · Tổng ${sumKg.toLocaleString("vi-VN")} kg${warnText}`);
        toast.success(`✨ AI đã tự điền ${mapped.length} cây mộc (${sumKg.toLocaleString("vi-VN")} kg)!`, { id: toastId, duration: 6000 });
        if (json.canhBaoLech) toast.warning(json.canhBaoLech, { duration: 8000 });
      } else {
        toast.warning("AI chưa tìm thấy danh sách cây trong ảnh.", { id: toastId });
      }
    } catch {
      toast.error("Không kết nối được API AI đọc phiếu", { id: toastId });
    } finally {
      setAiLoading(false);
    }
  };

  const handleAnhPhieuChange = (nextFiles: UploadedFile[]) => {
    const added = nextFiles.filter((f) => !anhPhieu.some((prev) => prev.id === f.id));
    setAnhPhieu(nextFiles);
    const firstImage = added.find((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/"));
    if (firstImage) {
      void docPhieuAI(firstImage);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sb) return;
    const pickedNccMoc = nccList.find((n: any) => n.id === nccMocId || n.ma_ncc === nccMocId);
    const tenNccMoc = pickedNccMoc?.ten_ncc || nccMocCustom.trim();
    if (!tenNccMoc) {
      toast.error("Vui lòng chọn hoặc nhập tên nhà cung cấp mộc.");
      return;
    }
    if (!maLotMoc.trim()) {
      toast.error("Vui lòng nhập mã lô / mã lot mộc.");
      return;
    }
    const validRolls = rolls.filter((r) => (Number(r.kg) || 0) > 0);
    const finalKg = validRollsKg > 0 ? validRollsKg : (parseFloat(soKgDuKien) || 0);
    const finalCay = validRolls.length > 0 ? validRolls.length : (parseInt(soCayDuKien, 10) || 0);
    if (finalKg <= 0) {
      toast.error("Vui lòng nhập số kg mộc (từng cây hoặc tổng kg).");
      return;
    }

    const pickedNhuom = nccList.find((n: any) => n.id === nccNhuomId || n.ma_ncc === nccNhuomId);
    const now = new Date();
    const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
    const rand = String(Math.floor(100 + Math.random() * 899));
    const lenhId = `IDLSXV-${ymd}-${rand}`;
    const giaNum = parseFloat(giaMuaMoc) || 0;
    const cleanNoteText = [
      ghiChu.trim(),
      `[Nhập mộc trực tiếp NCC: ${tenNccMoc}]`,
      vaiSku ? `[Test màu: ${TEST_MAU_LABEL[testMauStatus]}]` : "",
      giaNum > 0 ? `[Giá mua mộc: ${giaNum.toLocaleString("vi-VN")}đ/kg]` : "",
    ].filter(Boolean).join(" ");
    const noteParts = validRolls.length > 0
      ? encodeCayMocMeta(validRolls, cleanNoteText)
      : cleanNoteText;

    setSaving(true);
    try {
      const { error } = await sb.from("lenh_det_nhuom").insert({
        id: lenhId,
        ma_lo_soi: maLotMoc.trim().toUpperCase(),
        ten_soi: tenLoaiVaiMoc.trim() || "Vải mộc NCC",
        so_kg_soi: 0,
        so_kg_det_thuc_te: finalKg,
        so_cay_moc: finalCay,
        mau_nhuom: mauNhuom.trim() || null,
        ncc_det_id: pickedNccMoc?.id || null,
        ten_ncc_det: tenNccMoc,
        xuong_det: tenNccMoc,
        ncc_nhuom_id: pickedNhuom?.id || null,
        ten_ncc_nhuom: pickedNhuom?.ten_ncc || null,
        xuong_nhuom: pickedNhuom?.ten_ncc || null,
        trang_thai: "Da_det",
        ngay_tao: now.toISOString(),
        ngay_xuat_moc: now.toISOString(),
        ghi_chu: noteParts,
      });
      if (error) {
        toast.error(`Lỗi lưu phiếu nhập mộc NCC: ${error.message}`);
        return;
      }

      if (mauNhuom.trim()) {
        await sb.from("lenh_nhuom_mau").insert({
          id: `NM-${ymd}-${rand}`,
          lenh_id: lenhId,
          vai_sku: vaiSku || "",
          ten_mau: mauNhuom.trim(),
          so_kg_du_kien: finalKg,
          trang_thai: "ChuaNhuom",
          ngay_tao: now.toISOString(),
        });
      }

      if (editingDraftId) {
        persistDrafts(drafts.filter((d) => d.id !== editingDraftId));
        setEditingDraftId(null);
      }

      window.dispatchEvent(new Event("mimin:flow-updated"));
      await loadSubmittedLots();
      toast.success(`✅ Đã nhập ${finalCay} cây (${finalKg.toLocaleString("vi-VN")} kg) mộc từ NCC "${tenNccMoc}" → Đã chuyển sang Đã nhận mộc!`);
      if (onSuccess) onSuccess();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm space-y-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-teal-800">
              📦 Nhập mộc trực tiếp từ Nhà cung cấp
              {editingDraftId && <span className="ml-2 rounded-lg bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">Đang hoàn tất lô lưu nháp</span>}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Có thể lưu nháp trước thông tin NCC, màu &amp; số cây/kg dự kiến; khi mộc về chỉ cần bấm vào lô đã lưu, úp ảnh phiếu cân để AI tự điền rồi chuyển sang <b>Đã nhận mộc</b> để nhuộm.
            </p>
          </div>
          <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-4 py-2.5 text-right shadow-2xs">
            <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Tổng mộc nhập</div>
            <div className="text-lg sm:text-xl font-black text-emerald-800 tabular-nums">
              {tongKgDisplay.toLocaleString("vi-VN")} kg · {tongCayDisplay} cây
            </div>
          </div>
        </div>

        {/* CARD 1: THÔNG TIN NHÀ CUNG CẤP & LÔ MỘC */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
          <div className="text-xs font-black uppercase tracking-wider text-slate-500">
            1. Thông tin Nhà cung cấp &amp; Lô mộc
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">Nhà cung cấp mộc *</label>
              <select
                value={nccMocId}
                onChange={(e) => setNccMocId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="">— Chọn NCC mộc (hoặc nhập tay) —</option>
                {nccList.map((n: any) => (
                  <option key={n.id} value={n.id}>
                    {n.ma_ncc ? `${n.ma_ncc} — ` : ""}{n.ten_ncc}
                  </option>
                ))}
              </select>
              {!nccMocId && (
                <input
                  type="text"
                  value={nccMocCustom}
                  onChange={(e) => setNccMocCustom(e.target.value)}
                  placeholder="Nhập tên nhà cung cấp mộc..."
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              )}
            </div>

            <div>
              <label className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">Mã lô / Mã lot mộc *</label>
              <input
                type="text"
                required
                value={maLotMoc}
                onChange={(e) => setMaLotMoc(e.target.value)}
                placeholder="VD: MOCNCC-261214"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm sm:text-base font-bold text-violet-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div>
              <label className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">Loại vải mộc *</label>
              <input
                type="text"
                required
                value={tenLoaiVaiMoc}
                onChange={(e) => setTenLoaiVaiMoc(e.target.value)}
                placeholder="VD: Vải mộc Cá sấu 4 chiều"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm sm:text-base font-semibold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div>
              <label className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">Xưởng nhuộm nhận</label>
              <select
                value={nccNhuomId}
                onChange={(e) => setNccNhuomId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="">— Chọn xưởng nhuộm —</option>
                {nccList.map((n: any) => (
                  <option key={n.id} value={n.id}>{n.ten_ncc}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">Màu dự kiến nhuộm</label>
              <select
                value={vaiSku}
                onChange={(e) => {
                  const s = e.target.value;
                  setVaiSku(s);
                  const hit = khoVai.find((v) => v.sku === s);
                  if (hit) setMauNhuom(hit.mau_sac || hit.ten_vt || "");
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="">— Chọn màu vải (tùy chọn) —</option>
                {khoVai.map((v) => (
                  <option key={v.sku} value={v.sku}>{v.sku} — {v.mau_sac || v.ten_vt}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">Đơn giá mua mộc (đ/kg)</label>
              <input
                type="number"
                min={0}
                value={giaMuaMoc}
                onChange={(e) => setGiaMuaMoc(e.target.value)}
                placeholder="VD: 54000"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm sm:text-base font-bold text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>
        </div>

        {/* CARD 2: THÔNG TIN VẢI & MÀU NHUỘM */}
        <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                className="inline-block h-6 w-6 rounded-full border-2 border-white shadow-sm shrink-0"
                style={{ backgroundColor: guessHex(mauNhuom || tenLoaiVaiMoc || "") }}
              />
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-teal-800">
                  2. Thông tin Vải &amp; Mã màu
                </div>
                <div className="text-sm font-bold text-slate-800">
                  {tenLoaiVaiMoc || "Vải mộc"} {mauNhuom ? `· Màu: ${mauNhuom}` : ""} {vaiSku ? `(${vaiSku})` : ""}
                </div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">Mã màu</div>
              <div className="text-sm sm:text-base font-bold text-slate-800 mt-0.5 break-all">
                {selectedColorInfo.maMau || "Chưa gán mã màu"}
              </div>
            </div>
            <div className="rounded-xl border border-violet-200 bg-white px-3.5 py-2.5">
              <div className="text-[11px] font-bold uppercase text-violet-600">Mã màu (PTN)</div>
              <div className="text-sm sm:text-base font-bold text-violet-800 mt-0.5 break-all">
                {selectedColorInfo.maMauPTN || "Chưa có mã PTN"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2">
              <div className="text-[11px] font-bold uppercase text-slate-400 mb-1">Trạng thái test màu</div>
              <select
                value={testMauStatus}
                onChange={(e) => setTestMauStatus(e.target.value as any)}
                className={`w-full rounded-lg border px-3 py-1.5 text-sm font-bold focus:outline-none cursor-pointer ${
                  testMauStatus === "da_test"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : testMauStatus === "dang_test"
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                <option value="chua_test">Chưa test màu</option>
                <option value="dang_test">Đang test màu</option>
                <option value="da_test">Đã test màu</option>
              </select>
            </div>
          </div>
        </div>

        {/* CARD 3: CHI TIẾT TỪNG CÂY MỘC & AI ĐỌC PHIẾU CÂN */}
        <div className="rounded-2xl border border-violet-200 bg-violet-50/30 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-violet-800">
                3. Chi tiết từng cây mộc (AI đọc phiếu cân)
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-600">Số cây:</span>
                <input
                  type="number"
                  min={0}
                  value={validRollsCount > 0 ? validRollsCount : soCayDuKien}
                  onChange={(e) => setSoCayDuKien(e.target.value)}
                  placeholder="0"
                  className="w-24 rounded-xl border-2 border-violet-300 bg-white px-3 py-2 text-center text-base font-black text-violet-800 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-600">Tổng kg:</span>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={validRollsKg > 0 ? validRollsKg : soKgDuKien}
                  onChange={(e) => setSoKgDuKien(e.target.value)}
                  placeholder="0 kg"
                  className="w-32 rounded-xl border-2 border-emerald-300 bg-white px-3 py-2 text-right text-base font-black text-emerald-800 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={aiLoading || anhPhieu.length === 0}
                onClick={() => void docPhieuAI()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                <span>{aiLoading ? "AI đang đọc..." : "AI đọc phiếu cân"}</span>
              </button>
              <button
                type="button"
                onClick={() => setRolls((p) => [...p, { maCay: `M${String(p.length + 1).padStart(2, "0")}`, stt: p.length + 1, kg: 0 }])}
                className="rounded-xl border border-violet-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-violet-700 hover:bg-violet-50 cursor-pointer"
              >
                + Thêm cây
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ChungTuUploaderCompact
              files={anhPhieu}
              onChange={handleAnhPhieuChange}
              title="Ảnh phiếu cân mộc NCC (AI tự đọc)"
              subTitle="Úp / kéo thả phiếu cân mộc — AI tự đếm số cây & cộng kg"
              themeColor="emerald"
              compact
            />
            {anhPhieu.some((f) => f.type.startsWith("image/") || f.dataUrl.startsWith("data:image/")) && (
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void docPhieuAI()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-teal-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {aiLoading ? "⏳ Đang đọc phiếu..." : "✨ AI đọc lại phiếu"}
              </button>
            )}
          </div>
          {aiNote && <div className="text-xs font-bold text-emerald-700">{aiNote}</div>}

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3.5">
            {rolls.map((c, idx) => (
              <div key={`mocncc-r-${idx}`} className="flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50/30 px-2.5 py-2 shadow-2xs">
                <input
                  type="text"
                  value={c.maCay}
                  onChange={(e) => setRolls((p) => p.map((r, i) => (i === idx ? { ...r, maCay: e.target.value } : r)))}
                  className="w-14 shrink-0 rounded-lg bg-violet-100 border border-violet-200 px-1.5 py-1 text-center text-xs sm:text-sm font-bold text-violet-800"
                />
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={c.kg || ""}
                  onChange={(e) => {
                    const kg = Math.max(0, parseFloat(e.target.value) || 0);
                    setRolls((p) => p.map((r, i) => (i === idx ? { ...r, kg } : r)));
                  }}
                  placeholder="kg"
                  className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-sm sm:text-base font-bold focus:border-violet-400 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                {rolls.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setRolls((p) => p.filter((_, i) => i !== idx))}
                    className="text-rose-500 hover:text-rose-700 text-base font-bold px-1 cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">Ghi chú phiếu nhập mộc</span>
          <input
            type="text"
            value={ghiChu}
            onChange={(e) => setGhiChu(e.target.value)}
            placeholder="Ghi chú thêm về lô mộc từ nhà cung cấp..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm sm:text-base focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </label>
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-100"
          >
            💾 {editingDraftId ? "Cập nhật lưu nháp" : "Lưu trước (Chờ mộc về)"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-teal-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
          >
            {saving ? "Đang lưu..." : "✓ Nhập mộc NCC → Chuyển sang Đã nhận mộc"}
          </button>
        </div>
      </form>

      {/* Danh sách các lô mộc NCC đã lưu trước chờ mộc về */}
      <div className="rounded-2xl border border-amber-200 bg-white/95 p-4 shadow-sm space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-amber-900">📋 Lô mộc NCC đã lưu trước — Chờ mộc về ({drafts.length})</h3>
          <span className="text-[11px] text-slate-500">Khi mộc về, bấm <b>Úp ảnh &amp; Nhận mộc</b> để AI tự điền kg và chuyển sang Đã nhận mộc</span>
        </div>
        {drafts.length === 0 ? (
          <p className="py-4 text-center text-slate-400">Chưa có lô nào đang lưu chờ mộc về.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {drafts.map((d) => (
              <div key={d.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-violet-700">{d.maLotMoc}</span>
                  <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    ⏳ Chờ mộc về
                  </span>
                </div>
                <div className="text-[11px] text-slate-700 space-y-0.5">
                  <div>NCC: <b>{d.tenNccMoc}</b></div>
                  <div>Loại vải: <b>{d.tenLoaiVaiMoc}</b> {d.mauNhuom ? `· Màu: ${d.mauNhuom}` : ""}</div>
                  {d.vaiSku && (
                    <div>
                      Mã màu: <b className="font-mono">{colorCodesMap[d.vaiSku]?.maMau || "—"}</b> · PTN: <b className="font-mono text-violet-700">{colorCodesMap[d.vaiSku]?.maMauPTN || "—"}</b>
                      {d.testMauStatus && ` · ${TEST_MAU_LABEL[d.testMauStatus] || ""}`}
                    </div>
                  )}
                  <div>
                    Dự kiến: <b>{d.soCayDuKien || "—"} cây</b> · <b>{d.soKgDuKien || "—"} kg</b>
                    {d.giaMuaMoc ? ` · ${Number(d.giaMuaMoc).toLocaleString("vi-VN")}đ/kg` : ""}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-amber-200/60">
                  <button
                    type="button"
                    onClick={() => persistDrafts(drafts.filter((x) => x.id !== d.id))}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                  >
                    Xóa
                  </button>
                  <button
                    type="button"
                    onClick={() => loadDraftIntoForm(d)}
                    className="rounded-lg bg-teal-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-teal-700"
                  >
                    📸 Úp ảnh &amp; Nhận mộc
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Danh sách các lô mộc NCC đã nhập kho thành công */}
      <div className="rounded-2xl border border-teal-200 bg-white/95 p-4 shadow-sm space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-teal-800">📦 Lô mộc NCC đã nhập — Đã chuyển sang Đã nhận mộc ({submittedLots.length})</h3>
          <button
            type="button"
            onClick={() => void loadSubmittedLots()}
            className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50 cursor-pointer"
          >
            ↻ Tải lại
          </button>
        </div>
        {submittedLots.length === 0 ? (
          <p className="py-4 text-center text-slate-400">Chưa có lô mộc NCC nào được nhập.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[760px] text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold">
                <tr>
                  <th className="px-3 py-2 text-left">Mã lệnh</th>
                  <th className="px-3 py-2 text-left">Mã lô mộc</th>
                  <th className="px-3 py-2 text-left">NCC mộc</th>
                  <th className="px-3 py-2 text-left">Loại vải / Màu</th>
                  <th className="px-3 py-2 text-right">Số cây</th>
                  <th className="px-3 py-2 text-right">Tổng kg</th>
                  <th className="px-3 py-2 text-center">Trạng thái</th>
                  <th className="px-3 py-2 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submittedLots.map((l) => (
                  <tr key={`ncc-lot-${l.id}`} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono font-bold text-slate-800 whitespace-nowrap">{l.id}</td>
                    <td className="px-3 py-2 font-mono font-bold text-violet-700 whitespace-nowrap">{l.ma_lo_soi || "—"}</td>
                    <td className="px-3 py-2 text-slate-700">{l.ten_ncc_det || l.xuong_det || "—"}</td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-800">{l.ten_soi || "—"}</div>
                      {l.mau_nhuom && <div className="text-[11px] text-slate-500">Màu: {l.mau_nhuom}</div>}
                    </td>
                    <td className="px-3 py-2 text-right font-bold">{l.so_cay_moc || 0} cây</td>
                    <td className="px-3 py-2 text-right font-bold text-teal-700">{(Number(l.so_kg_det_thuc_te) || 0).toLocaleString("vi-VN")} kg</td>
                    <td className="px-3 py-2 text-center"><Badge status={l.trang_thai} /></td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => void deleteLenhDetNhuomClean(l.id, () => void loadSubmittedLots())}
                        className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        🗑️ Xóa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

