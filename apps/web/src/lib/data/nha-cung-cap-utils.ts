export type NhaCungCapModel = {
  id: string;
  stt?: number;
  ma_ncc: string;
  ten_ncc: string;
  han_muc?: number;
  loai: string;
  dia_chi?: string;
  sdt?: string;
  email?: string;
  mst?: string;
  nguoi_lh?: string;
  cong_no: number;
  don_gia?: string;
  ghi_chu?: string;
  trang_thai?: string;
  rating?: number;
  facebook_url?: string;
  danh_muc_chi_tiet?: string[];
  ngan_hang?: string;
  so_tai_khoan?: string;
  chu_tk?: string;
};

export type LoaiNccSanXuatVai = "soi" | "det" | "nhuom";

export function isUuidString(value?: string | null): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    (value || "").trim()
  );
}

export function normalizeNccStatus(raw?: string | null): string {
  const v = (raw || "").trim().toLowerCase();
  if (v === "da_xoa") return "da_xoa";
  if (v === "ngung_hop_tac" || v === "ngừng hợp tác") return "Ngừng hợp tác";
  if (v === "tam_ngung" || v === "tạm ngưng") return "Tạm ngưng";
  return (raw || "").trim() || "Đang hợp tác";
}

/**
 * Classifies whether a `public.nha_cung_cap` row belongs to Nhà Cung Cấp
 * (excluding outsource `GC-*` / `doi_tac_gia_cong` partners).
 */
export function isSupplierDBRow(row: { ma_ncc?: string; loai?: string }): boolean {
  const ma = (row.ma_ncc || "").trim().toUpperCase();
  if (!ma) return false;
  if (ma.startsWith("GC-")) return false;
  if (ma.startsWith("NCC-")) return true;
  const loai = (row.loai || "").trim().toLowerCase();
  const isOutsource =
    loai === "doi_tac_gia_cong" ||
    loai.includes("gia_cong") ||
    loai.includes("in_thêu") ||
    loai.includes("in_theu") ||
    loai.includes("may_");
  return !isOutsource;
}

export function parseBankNote(ghiChu: string = ""): {
  nganHang: string;
  soTK: string;
  chuTK: string;
} {
  const match = ghiChu.match(/\[NH:\s*([^-]+)\s*-\s*([^-]+)\s*-\s*([^\]]+)\]/);
  if (match) {
    return {
      nganHang: match[1].trim(),
      soTK: match[2].trim(),
      chuTK: match[3].trim(),
    };
  }
  return { nganHang: "", soTK: "", chuTK: "" };
}

/**
 * Maps a raw `public.nha_cung_cap` database row into `NhaCungCapModel`.
 */
export function fromDBNhaCungCap(row: any): NhaCungCapModel {
  let rating = Number(row.rating) || 4;
  if (!row.rating && typeof row.ghi_chu === "string") {
    const match = row.ghi_chu.match(/Rating:\s*([\d.]+)/);
    if (match) rating = parseFloat(match[1]) || 4;
  }
  const bankFromNote = parseBankNote(row.ghi_chu || "");
  return {
    id: String(row.id || row.ma_ncc || ""),
    stt: Number.isFinite(Number(row.stt)) && Number(row.stt) > 0 ? Number(row.stt) : undefined,
    ma_ncc: String(row.ma_ncc || "").trim(),
    ten_ncc: String(row.ten_ncc || "").trim(),
    han_muc: Number(row.han_muc) || 0,
    loai: row.loai || row.chuyen_mon || "Khác",
    dia_chi: row.dia_chi || "",
    sdt: row.sdt || "",
    email: row.email || "",
    mst: row.ma_so_thue || "",
    nguoi_lh: row.nguoi_lh || "",
    cong_no: Number(row.cong_no) || 0,
    don_gia: row.don_gia || "",
    ghi_chu: row.ghi_chu || "",
    trang_thai: row.trang_thai || "Đang hợp tác",
    rating,
    facebook_url: row.facebook_url || "",
    danh_muc_chi_tiet: Array.isArray(row.danh_muc_chi_tiet) ? row.danh_muc_chi_tiet : [],
    ngan_hang: row.ngan_hang || bankFromNote.nganHang || "",
    so_tai_khoan: row.so_tai_khoan || bankFromNote.soTK || "",
    chu_tk: bankFromNote.chuTK || "",
  };
}

/**
 * Builds a clean write payload for `public.nha_cung_cap` WITHOUT sending a non-UUID `id`
 * string (PostgreSQL `id` is `uuid NOT NULL DEFAULT gen_random_uuid()`).
 */
export function buildNhaCungCapWritePayload(
  ncc: NhaCungCapModel,
  options?: { existingStt?: number; forceStatus?: string }
) {
  const codeNum = parseInt((ncc.ma_ncc || "").replace(/\D/g, ""), 10);
  const stt =
    Number.isFinite(Number(ncc.stt)) && Number(ncc.stt) > 0
      ? Number(ncc.stt)
      : Number.isFinite(options?.existingStt) && Number(options?.existingStt) > 0
        ? Number(options?.existingStt)
        : Number.isFinite(codeNum) && codeNum > 0
          ? 100 + codeNum
          : 100;

  const loai = (ncc.loai || "Khác").trim() || "Khác";
  return {
    stt,
    ma_ncc: (ncc.ma_ncc || "").trim(),
    ten_ncc: (ncc.ten_ncc || "").trim(),
    loai,
    chuyen_mon: loai,
    nguoi_lh: ncc.nguoi_lh || "",
    sdt: ncc.sdt || "",
    email: ncc.email || "",
    dia_chi: ncc.dia_chi || "",
    so_tai_khoan: ncc.so_tai_khoan || "",
    ngan_hang: ncc.ngan_hang || "",
    ma_so_thue: ncc.mst || "",
    trang_thai: options?.forceStatus || ncc.trang_thai || "Đang hợp tác",
    ghi_chu: ncc.ghi_chu || "",
    han_muc: Math.max(0, Number(ncc.han_muc) || 0),
    cong_no: Math.max(0, Number(ncc.cong_no) || 0),
    don_gia: ncc.don_gia || "",
    rating: Number(ncc.rating) || 4,
    facebook_url: ncc.facebook_url || "",
    danh_muc_chi_tiet: Array.isArray(ncc.danh_muc_chi_tiet) ? ncc.danh_muc_chi_tiet : [],
    updated_at: new Date().toISOString(),
  };
}
