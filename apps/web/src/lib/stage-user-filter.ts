import { normalizeSearchText } from "@/lib/assignee-search";
import type { AppUser } from "@/components/session-provider";

type StageLike = {
  nguoiMa?: string;
  nhanSuId?: string;
  nguoiTen?: string;
  loaiNguoi?: string;
};

type OrderLike = {
  phuTrachSX?: string;
  phuTrachCat?: string;
  phanCong?: StageLike[];
};

const normCode = (v?: string | null) => (v || "").trim().toUpperCase();

/**
 * Xác định tài khoản có phải bị giới hạn chỉ xem các lệnh cắt / công đoạn
 * mà bản thân được gắn làm Người phụ trách trong lệnh cắt hay không.
 * Áp dụng cho công nhân (`laCongNhan`) và nhân viên chấm công (`role === "attendance"` / `"user"`).
 */
export function shouldFilterByAssignedUser(user: AppUser | null | undefined): boolean {
  if (!user) return false;
  if (user.laCongNhan) return true;
  const role = String(user.role || "").trim().toLowerCase();
  return role === "attendance" || role === "user";
}

/**
 * Kiểm tra một công đoạn (`pc` trong `lc.phanCong`) có được giao cho `user` hay không,
 * đối chiếu theo mã NV liên kết (`maNV`), `user.id`, và họ tên đầy đủ (không phân biệt hoa/thường, dấu).
 */
export function isStageAssignedToUser(
  pc: StageLike | null | undefined,
  user: AppUser | null | undefined
): boolean {
  if (!pc || !user) return false;

  const userCodes = [normCode(user.maNV), normCode(user.id)].filter(Boolean);
  const stageCodes = [normCode(pc.nguoiMa), normCode(pc.nhanSuId)].filter(Boolean);
  if (userCodes.length > 0 && stageCodes.some((sc) => userCodes.includes(sc))) {
    return true;
  }

  const userNameNorm = normalizeSearchText(user.name || "");
  const stageNameNorm = normalizeSearchText(pc.nguoiTen || "");
  if (userNameNorm && stageNameNorm) {
    if (stageNameNorm === userNameNorm || stageNameNorm.includes(userNameNorm)) {
      return true;
    }
  }

  return false;
}

/**
 * Kiểm tra một lệnh cắt có gắn `user` làm phụ trách ở bất kỳ công đoạn nào
 * (hoặc `phuTrachSX` / `phuTrachCat`) hay không.
 */
export function isOrderAssignedToUser(
  lc: OrderLike | null | undefined,
  user: AppUser | null | undefined
): boolean {
  if (!lc || !user) return false;
  const userCodes = [normCode(user.maNV), normCode(user.id)].filter(Boolean);
  if (userCodes.length > 0) {
    if (userCodes.includes(normCode(lc.phuTrachSX)) || userCodes.includes(normCode(lc.phuTrachCat))) {
      return true;
    }
  }
  return Boolean(lc.phanCong?.some((pc) => isStageAssignedToUser(pc, user)));
}
