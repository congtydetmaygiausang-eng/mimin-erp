import { normalizeSearchText } from "./assignee-search";
import { isOutsourcePartnerRole } from "./permissions";
import type { AppUser } from "@/components/session-provider";

type StageLike = {
  nguoiMa?: string;
  nhanSuId?: string;
  maXuong?: string;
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
 * Xác định user thuộc đối tác gia công ngoài (in/thêu hoặc tổ may).
 */
export function isOutsourcePartnerUser(user: AppUser | null | undefined): boolean {
  if (!user) return false;
  if (isOutsourcePartnerRole(user.role)) return true;
  return normCode(user.maNV).startsWith("GC-");
}

/**
 * Xác định tài khoản có phải bị giới hạn chỉ xem các lệnh cắt / công đoạn
 * mà bản thân (hoặc xưởng gia công của mình) được gắn làm Người phụ trách hay không.
 * Áp dụng cho công nhân (`laCongNhan`), nhân viên chấm công (`attendance`/`user`),
 * và đối tác gia công ngoài (`printing_partner`, `sewing_partner`, `partner`).
 */
export function shouldFilterByAssignedUser(user: AppUser | null | undefined): boolean {
  if (!user) return false;
  if (user.laCongNhan) return true;
  if (isOutsourcePartnerUser(user)) return true;
  const role = String(user.role || "").trim().toLowerCase();
  return role === "attendance" || role === "user";
}

/**
 * Kiểm tra một công đoạn (`pc` trong `lc.phanCong`) có được giao cho `user` hay không,
 * đối chiếu theo mã NV / mã xưởng (`maNV`), `user.id`, và họ tên / tên xưởng.
 */
export function isStageAssignedToUser(
  pc: StageLike | null | undefined,
  user: AppUser | null | undefined
): boolean {
  if (!pc || !user) return false;

  const userCodes = [normCode(user.maNV), normCode(user.id)].filter(Boolean);
  const stageCodes = [normCode(pc.nguoiMa), normCode(pc.nhanSuId), normCode(pc.maXuong)].filter(Boolean);
  if (userCodes.length > 0 && stageCodes.some((sc) => userCodes.includes(sc))) {
    return true;
  }

  const rawName = (user.name || "").trim();
  const basePartnerName = rawName.replace(/\s*\(GC-[^)]+\)\s*$/i, "").trim();
  const userNameNorm = normalizeSearchText(rawName);
  const basePartnerNameNorm = normalizeSearchText(basePartnerName);
  const stageNameNorm = normalizeSearchText(pc.nguoiTen || "");
  if (stageNameNorm) {
    if (isOutsourcePartnerUser(user)) {
      return Boolean(
        (userNameNorm && stageNameNorm === userNameNorm) ||
        (basePartnerNameNorm && stageNameNorm === basePartnerNameNorm)
      );
    }
    if (userNameNorm && (stageNameNorm === userNameNorm || stageNameNorm.includes(userNameNorm))) {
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
