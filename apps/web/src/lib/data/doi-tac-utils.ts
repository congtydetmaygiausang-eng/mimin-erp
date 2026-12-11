import type { DoiTacGiaCong } from "@/lib/doi-tac-gia-cong";

export type DoiTacDBModel = {
  id?: string;
  stt: number;
  ma_ncc: string;
  ten_ncc: string;
  loai: string;
  chuyen_mon: string;
  dia_chi?: string;
  sdt?: string;
  email?: string;
  nguoi_lh?: string;
  so_tai_khoan?: string;
  ngan_hang?: string;
  ma_so_thue?: string;
  cccd?: string;
  cccd_ngay_cap?: string;
  ghi_chu?: string;
  trang_thai?: string;
  cong_no?: number;
  han_muc?: number;
  rating?: number;
  don_gia?: string;
  danh_muc_chi_tiet?: string[];
  updated_at?: string;
  // Optional extended columns (written when schema supports them)
  da_thanh_toan?: number;
  ngay_hop_tac?: string;
  thoi_han_thanh_toan?: number;
  phuong_thuc_tt?: string;
  avatar_url?: string;
};

export type PartnerExtras = Pick<
  DoiTacGiaCong,
  "avatar" | "daThanhToan" | "conLai" | "ngayHopTac" | "thoiHanThanhToan" | "phuongThucTT"
>;

export type PartnerMetaEnvelope = {
  daThanhToan?: number;
  ngayHopTac?: string;
  thoiHanThanhToan?: number;
  phuongThucTT?: string;
  avatar?: string;
};

export const GC_META_PREFIX = "__GC_META__:";

export function isOutsourcePartnerDBRow(row: { ma_ncc?: string; loai?: string } | null | undefined): boolean {
  if (!row) return false;
  const ma = (row.ma_ncc || "").trim().toUpperCase();
  if (!ma) return false;
  if (ma.startsWith("NCC-")) return false;
  const loai = (row.loai || "").trim().toLowerCase();
  return (
    ma.startsWith("GC-") ||
    loai === "doi_tac_gia_cong" ||
    loai.includes("gia_cong") ||
    loai.includes("in_thêu") ||
    loai.includes("in_theu") ||
    loai.includes("may_")
  );
}

export function normalizeDBStatus(raw?: string): DoiTacGiaCong["trangThai"] | "da_xoa" {
  const v = (raw || "").trim().toLowerCase();
  if (v === "da_xoa") return "da_xoa";
  if (v === "ngung_hop_tac" || v === "ngừng hợp tác" || v === "ngừng") return "ngung_hop_tac";
  if (v === "dang_hop_tac" || v === "đang hợp tác" || v === "") return "dang_hop_tac";
  return "dang_hop_tac";
}

export function encodePartnerMeta(ui: DoiTacGiaCong): string {
  const meta: PartnerMetaEnvelope = {
    daThanhToan: Math.max(0, Number(ui.daThanhToan) || 0),
    ngayHopTac: (ui.ngayHopTac || "").trim(),
    thoiHanThanhToan: Number.isFinite(Number(ui.thoiHanThanhToan)) ? Number(ui.thoiHanThanhToan) : 30,
    phuongThucTT: (ui.phuongThucTT || "Chuyển khoản").trim() || "Chuyển khoản",
    avatar: ui.avatar || "",
  };
  return `${GC_META_PREFIX}${JSON.stringify(meta)}`;
}

export function decodePartnerMeta(rawDonGia: unknown): PartnerMetaEnvelope {
  if (typeof rawDonGia !== "string" || !rawDonGia.startsWith(GC_META_PREFIX)) {
    return {};
  }
  try {
    const parsed = JSON.parse(rawDonGia.slice(GC_META_PREFIX.length));
    if (!parsed || typeof parsed !== "object") return {};
    return {
      daThanhToan: typeof parsed.daThanhToan === "number" && Number.isFinite(parsed.daThanhToan)
        ? Math.max(0, parsed.daThanhToan)
        : undefined,
      ngayHopTac: typeof parsed.ngayHopTac === "string" ? parsed.ngayHopTac : undefined,
      thoiHanThanhToan:
        typeof parsed.thoiHanThanhToan === "number" && Number.isFinite(parsed.thoiHanThanhToan)
          ? parsed.thoiHanThanhToan
          : undefined,
      phuongThucTT: typeof parsed.phuongThucTT === "string" ? parsed.phuongThucTT : undefined,
      avatar: typeof parsed.avatar === "string" ? parsed.avatar : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Builds a clean write payload for `public.nha_cung_cap` for outsource partners (`GC-*`).
 * Never includes `id` so PostgreSQL preserves existing primary keys (`ncc_gc_*` or UUID).
 * Always persists extended fields in `don_gia` (`__GC_META__:...`) so Supabase storage is
 * complete even if optional columns (`da_thanh_toan`, `avatar_url`, etc.) are absent.
 */
export function buildDoiTacWritePayload(
  ui: DoiTacGiaCong,
  options?: {
    existingLoai?: string;
    fallbackStt?: number;
    includeExtendedCols?: boolean;
    forceStatus?: string;
    nowIso?: string;
  }
): DoiTacDBModel {
  const sttVal =
    Number.isFinite(Number(ui.stt)) && Number(ui.stt) > 0
      ? Number(ui.stt)
      : (options?.fallbackStt ?? 99);

  const daThanhToan = Math.max(0, Number(ui.daThanhToan) || 0);
  const ngayHopTac = (ui.ngayHopTac || "").trim();
  const thoiHanThanhToan = Number.isFinite(Number(ui.thoiHanThanhToan))
    ? Number(ui.thoiHanThanhToan)
    : 30;
  const phuongThucTT = (ui.phuongThucTT || "Chuyển khoản").trim() || "Chuyển khoản";

  const payload: DoiTacDBModel = {
    stt: sttVal,
    ma_ncc: (ui.ma || "").trim(),
    ten_ncc: (ui.tenDonVi || "").trim(),
    loai: options?.existingLoai || "doi_tac_gia_cong",
    chuyen_mon: (ui.chuyenMon || "May áo tròn").trim() || "May áo tròn",
    dia_chi: ui.diaChi ?? "",
    sdt: ui.sdt ?? "",
    email: ui.email ?? "",
    nguoi_lh: ui.nguoiLienHe ?? "",
    so_tai_khoan: ui.soTaiKhoan ?? "",
    ngan_hang: ui.nganHang ?? "",
    ma_so_thue: ui.maSoThue ?? "",
    cccd: ui.cccd ?? "",
    cccd_ngay_cap: ui.cccdNgayCap ?? "",
    ghi_chu: ui.ghiChu ?? "",
    trang_thai: options?.forceStatus || (ui.trangThai === "ngung_hop_tac" ? "ngung_hop_tac" : "dang_hop_tac"),
    cong_no: Math.max(0, Number(ui.congNo) || 0),
    han_muc: Math.max(0, Number(ui.hanMucNo) || 0),
    rating: Number(ui.rating) || 4.0,
    don_gia: encodePartnerMeta(ui),
    danh_muc_chi_tiet: Array.isArray(ui.chuyenMonChiTiet) ? ui.chuyenMonChiTiet : [],
    updated_at: options?.nowIso || new Date().toISOString(),
  };

  if (options?.includeExtendedCols) {
    payload.da_thanh_toan = daThanhToan;
    payload.ngay_hop_tac = ngayHopTac;
    payload.thoi_han_thanh_toan = thoiHanThanhToan;
    payload.phuong_thuc_tt = phuongThucTT;
    payload.avatar_url = ui.avatar || "";
  }

  return payload;
}

export function stripExtendedDoiTacColumns(payload: DoiTacDBModel): DoiTacDBModel {
  const {
    da_thanh_toan: _daThanhToan,
    ngay_hop_tac: _ngayHopTac,
    thoi_han_thanh_toan: _thoiHan,
    phuong_thuc_tt: _phuongThuc,
    avatar_url: _avatarUrl,
    ...corePayload
  } = payload;
  return corePayload;
}

export function isMissingColumnSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the")
  );
}

export function fromDBDoiTac(
  db: Record<string, any>,
  index: number,
  extrasMap?: Record<string, PartnerExtras>
): DoiTacGiaCong {
  const ma = String(db.ma_ncc || "").trim();
  const extra = extrasMap?.[ma.toUpperCase()];
  const meta = decodePartnerMeta(db.don_gia);

  const congNo = Math.max(0, Number(db.cong_no) || 0);
  const daThanhToan =
    meta.daThanhToan !== undefined
      ? meta.daThanhToan
      : db.da_thanh_toan !== undefined && db.da_thanh_toan !== null
        ? Math.max(0, Number(db.da_thanh_toan) || 0)
        : (extra?.daThanhToan ?? 0);

  const ngayHopTac =
    meta.ngayHopTac !== undefined
      ? meta.ngayHopTac
      : typeof db.ngay_hop_tac === "string"
        ? db.ngay_hop_tac
        : (extra?.ngayHopTac ?? "");

  const thoiHanThanhToan =
    meta.thoiHanThanhToan !== undefined
      ? meta.thoiHanThanhToan
      : db.thoi_han_thanh_toan !== undefined && db.thoi_han_thanh_toan !== null
        ? Number(db.thoi_han_thanh_toan)
        : (extra?.thoiHanThanhToan ?? 30);

  const phuongThucTT = (
    meta.phuongThucTT !== undefined
      ? meta.phuongThucTT
      : db.phuong_thuc_tt || extra?.phuongThucTT || "Chuyển khoản"
  ) as DoiTacGiaCong["phuongThucTT"];

  const avatar =
    meta.avatar !== undefined
      ? meta.avatar
      : typeof db.avatar_url === "string"
        ? db.avatar_url
        : (extra?.avatar ?? "");

  const status = normalizeDBStatus(db.trang_thai);

  return {
    stt: Number.isFinite(Number(db.stt)) && Number(db.stt) > 0 ? Number(db.stt) : index + 1,
    ma,
    tenDonVi: db.ten_ncc || "",
    nguoiLienHe: db.nguoi_lh ?? "",
    sdt: db.sdt ?? "",
    email: db.email ?? "",
    diaChi: db.dia_chi ?? "",
    boPhan: "Sản xuất",
    chucVu: "Đối tác gia công",
    loaiDoiTuong: "doi_tac_gia_cong",
    trangThai: status === "da_xoa" ? "ngung_hop_tac" : status,
    ghiChu: db.ghi_chu ?? "",
    chuyenMon: (db.chuyen_mon || db.loai || "May áo tròn") as DoiTacGiaCong["chuyenMon"],
    soTaiKhoan: db.so_tai_khoan ?? "",
    nganHang: db.ngan_hang ?? "",
    maSoThue: db.ma_so_thue ?? "",
    cccd: db.cccd ?? "",
    cccdNgayCap: db.cccd_ngay_cap ?? "",
    congNo,
    daThanhToan,
    conLai: congNo - daThanhToan,
    hanMucNo: Math.max(0, Number(db.han_muc) || 0),
    ngayHopTac,
    thoiHanThanhToan,
    phuongThucTT,
    rating: Number(db.rating) || 4.0,
    chuyenMonChiTiet: Array.isArray(db.danh_muc_chi_tiet)
      ? db.danh_muc_chi_tiet
      : Array.isArray(db.chuyen_mon_chi_tiet)
        ? db.chuyen_mon_chi_tiet
        : [],
    avatar,
  };
}
