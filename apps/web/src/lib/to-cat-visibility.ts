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
 * Bắt buộc hỏi xác nhận khi đẩy lệnh vào quy trình Tổ Cắt:
 * - Chuyển vào "ChuyenTiep" từ trạng thái khác (Bản nháp / Đã tạo / Đang làm...)
 * - Hoặc nhảy cóc trực tiếp từ Bản nháp / Đã tạo / chưa có trạng thái sang "DangCat"
 *   (tránh vô tình bỏ qua bước Chuyển tiếp và Nhận việc xuất kho).
 */
export function shouldConfirmForwardToToCat(
  targetStatus: TrangThaiLenhCat | string,
  currentStatus?: TrangThaiLenhCat | string | null
): boolean {
  if (targetStatus === "ChuyenTiep" && currentStatus !== "ChuyenTiep") {
    return true;
  }
  if (
    targetStatus === "DangCat" &&
    (!currentStatus || currentStatus === "Nhap" || currentStatus === "DaTao")
  ) {
    return true;
  }
  return false;
}
