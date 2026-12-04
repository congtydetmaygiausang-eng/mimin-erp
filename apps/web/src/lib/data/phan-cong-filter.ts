const INTERNAL_TEAM_CODES = new Set([
  "XUONG_NHA",
  "XUONG-NHA",
  "XUONGNHA",
  "TO_CAT",
  "TO-CAT",
  "TO_QC",
  "TO-QC",
  "TO_KHUY_NUT",
  "TO-KHUY-NUT",
  "TO_UI",
  "TO-UI",
  "TO_DONG_GOI",
  "TO-DONG-GOI",
  "KHO_THANH_PHAM",
  "KHO-THANH-PHAM",
  "NV006",
]);

/**
 * Kiểm tra mã phụ trách có phải là mã tổ sản xuất nội bộ dùng chung
 * (không phải nhân viên cụ thể trong bảng `nhan_su.ma_nv`) hay không.
 */
export function isInternalTeamCode(nguoiMa?: string | null): boolean {
  const normalized = String(nguoiMa || "").trim().toUpperCase();
  if (!normalized) return true;
  if (INTERNAL_TEAM_CODES.has(normalized)) return true;
  if (normalized.startsWith("THO-")) return true;
  return false;
}

/**
 * Chỉ đồng bộ sang bảng `phan_cong` (Sổ công nợ công đoạn) đối với:
 * - Đối tác gia công ngoài (`GC-...`, `DT-...`, hoặc `Đối tác gia công` trong `nha_cung_cap.ma_ncc`)
 * - Nhân viên nội bộ có mã thật trong `nhan_su.ma_nv` (VD: `NV01`..`NV-017`)
 *
 * Các mã tổ nội bộ mặc định (`XUONG_NHA`, `TO_QC`, `TO_KHUY_NUT`, `TO_UI`, `TO_DONG_GOI`, `KHO_THANH_PHAM`)
 * không tồn tại trong `nhan_su.ma_nv` và đã được lưu đầy đủ trong `lenh_cat.phan_cong` JSONB.
 */
export function shouldSyncPhanCongToLedger(nguoiMa?: string | null, loai?: string | null): boolean {
  const ma = String(nguoiMa || "").trim();
  if (!ma) return false;
  const upper = ma.toUpperCase();
  if (loai === "Đối tác gia công" || upper.startsWith("GC") || upper.startsWith("DT")) {
    return true;
  }
  return !isInternalTeamCode(ma);
}
