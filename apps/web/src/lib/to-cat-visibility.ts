import type { TrangThaiLenhCat } from "./data/lenh-cat-store";

export const TO_CAT_VISIBLE_STATUSES = new Set<string>([
  "ChuyenTiep",
  "DangCat",
  "HoanThanh",
]);

/**
 * Lệnh cắt ở trạng thái "Nhap" (Bản nháp) hoặc "DaTao" (chưa bấm Chuyển tiếp)
 * KHÔNG được hiển thị tại Tổ Cắt. Tổ Cắt chỉ thấy khi đã Chuyển tiếp ("ChuyenTiep"),
 * hoặc đang/đã cắt ("DangCat", "HoanThanh"), và chưa bị ẩn (`!daAn`).
 */
export function isLenhCatVisibleInToCat(lc: {
  daAn?: boolean | null;
  trangThai?: TrangThaiLenhCat | string | null;
}): boolean {
  if (lc.daAn) return false;
  if (!lc.trangThai) return false;
  return TO_CAT_VISIBLE_STATUSES.has(lc.trangThai);
}

/**
 * Chỉ hỏi xác nhận "Có đồng ý chuyển khâu sang Tổ cắt không?" khi đang chuyển
 * sang trạng thái "ChuyenTiep" từ trạng thái khác (Bản nháp / Đã tạo / tạo mới).
 */
export function shouldConfirmForwardToToCat(
  targetStatus: TrangThaiLenhCat | string,
  currentStatus?: TrangThaiLenhCat | string | null
): boolean {
  return targetStatus === "ChuyenTiep" && currentStatus !== "ChuyenTiep";
}
