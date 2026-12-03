import type { CongDoanItem, LenhCat, TrangThaiCongDoan } from "./data/lenh-cat-store";
import { congDoanKeTiep, tongHopChuyenKhauTheoMau, type CongDoanKeTiepResult, type KetQuaChuyenKhauTheoMau } from "./data/cong-doan-helper";
import { isCuttingStage } from "./production-stage-order";

export interface StageTransferPlan {
  ok: boolean;
  error?: string;
  cancelled?: boolean;
  summary: KetQuaChuyenKhauTheoMau;
  nextInfo: CongDoanKeTiepResult;
  patchData?: {
    trangThaiCD: TrangThaiCongDoan;
    soLuongHoanThanh: number;
    soLuongDatCuoi: number;
    soLuongLoi: number;
    chiTietMau: NonNullable<CongDoanItem["chiTietMau"]>;
    thanhTien: number;
    conLai: number;
    catChiTiet?: any;
    lichSuNhapSL: {
      ngay: string;
      nguoiNhap?: string;
      soLuong: number;
      loai: "hoan_thanh";
      ghiChu: string;
    }[];
  };
}

/**
 * Chuẩn bị dữ liệu chuyển khâu chuẩn cho mọi công đoạn (Tổ Cắt -> In/Thêu -> Tổ May -> Khuy nút -> Tổ Ủi -> Đóng gói).
 * - Đủ màu & đủ SL: ghi nhận SL Đạt, SL Lỗi = 0 và chuyển sang khâu kế tiếp thực có trong lệnh cắt.
 * - Đủ màu nhưng SL Đạt < SL Nhận (hoặc thiếu màu đã được xác nhận): ghi nhận phần thiếu vào soLuongLoi của khâu hiện tại và chuyển khâu.
 */
export function prepareStageTransfer(options: {
  lc: LenhCat;
  pc: CongDoanItem;
  nextStatus?: TrangThaiCongDoan;
  forceRecordMissingAsDefect?: boolean;
  userName?: string;
  confirmFn?: (message: string) => boolean;
}): StageTransferPlan {
  const { lc, pc, nextStatus = "hoan_thanh", forceRecordMissingAsDefect = false, userName, confirmFn } = options;
  const nextInfo = congDoanKeTiep(lc, pc);
  const summary = tongHopChuyenKhauTheoMau(lc, pc);

  if (!summary.ok) {
    return {
      ok: false,
      error: summary.loi || "Chưa đủ dữ liệu số lượng để chuyển khâu.",
      summary,
      nextInfo,
    };
  }

  if (!forceRecordMissingAsDefect && !summary.daNhapDuMau) {
    const promptMsg =
      `Còn ${summary.mauChuaNhap.length} màu chưa nhập (${summary.mauChuaNhap.join(", ")}).\n` +
      `Nếu chuyển khâu ngay sang [${nextInfo.label}], phần chưa nhập sẽ được ghi nhận là LỖI (${summary.slLoi.toLocaleString("vi-VN")} SP) của khâu này.\n` +
      `Anh có chắc muốn chuyển khâu không?`;
    if (confirmFn && !confirmFn(promptMsg)) {
      return {
        ok: false,
        cancelled: true,
        summary,
        nextInfo,
      };
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const donGia = Number(pc.donGia) || 0;
  const thanhTien = summary.slDat * donGia;
  const daThanhToan = Number(pc.daThanhToan) || 0;

  const isCat = isCuttingStage(pc);
  const nextCatChiTiet = isCat
    ? {
        nhanLieu: "hoan_thanh",
        traiVai: "hoan_thanh",
        catHang: "hoan_thanh",
        epNhan: "hoan_thanh",
        epKeo: (pc as any)?.catChiTiet?.epKeo || "khong_can",
      }
    : undefined;

  return {
    ok: true,
    summary,
    nextInfo,
    patchData: {
      trangThaiCD: nextStatus,
      soLuongHoanThanh: summary.slDat,
      soLuongDatCuoi: summary.slDat,
      soLuongLoi: summary.slLoi,
      chiTietMau: summary.chiTietMauDayDu,
      thanhTien,
      conLai: thanhTien - daThanhToan,
      ...(nextCatChiTiet ? { catChiTiet: nextCatChiTiet } : {}),
      lichSuNhapSL: [
        {
          ngay: today,
          nguoiNhap: userName,
          soLuong: summary.slDat,
          loai: "hoan_thanh",
          ghiChu: `Chuyển → ${nextInfo.label} (Đạt ${summary.slDat}${summary.slLoi > 0 ? `, Lỗi ${summary.slLoi}` : ""})`,
        },
      ],
    },
  };
}
