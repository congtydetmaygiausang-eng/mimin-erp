import type { CongDoanItem, LenhCat, MauVai, TrangThaiCongDoan } from "./data/lenh-cat-store";
import {
  congDoanKeTiep,
  congDoanTienQuyet,
  laHangBo,
  sanSangChoCongDoan,
  tongHopChuyenKhauTheoMau,
  type CongDoanKeTiepResult,
  type KetQuaChuyenKhauTheoMau,
} from "./data/cong-doan-helper";
import { findColorEntryByIdxOrName } from "./in-theu-logic";
import { isCuttingStage, productionStageRank } from "./production-stage-order";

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

/**
 * Kiểm tra toàn bộ khâu kế tiếp thực tế của `pc` (theo thứ tự quy trình, không phụ thuộc vị trí mảng)
 * đã bắt đầu nhận việc hay chưa, để cho phép Sửa SL an toàn.
 */
export function isNextStageNotStarted(lc: LenhCat, pc: CongDoanItem): boolean {
  const nextStages = congDoanKeTiep(lc, pc).stages;
  if (!nextStages || nextStages.length === 0) return true;
  return nextStages.every(
    (s) => !s.trangThaiCD || s.trangThaiCD === "cho_giao" || s.trangThaiCD === "chua_bat_dau"
  );
}

/**
 * Điều kiện hiển thị nút "Chuyển" trên bảng StageWorkList / LenhCatTableView:
 * Dùng chung 1 nguồn chân lý, hỗ trợ rẽ nhánh song song ở cả In/Thêu lẫn Tổ May.
 */
export function canStageTransferReady(args: {
  lc: LenhCat;
  stage: string;
  tt: TrangThaiCongDoan;
  checkPCs?: CongDoanItem[] | null;
}): boolean {
  const { lc, stage, tt, checkPCs } = args;
  if (stage === "lenh-cat" || stage === "hoan-thien" || !checkPCs || checkPCs.length === 0) {
    return false;
  }

  if (stage === "qc") {
    if (tt === "hoan_thanh") return false;
    if (laHangBo(lc) || checkPCs.length > 1) {
      if (checkPCs.length < 2) return false;
      const allDelivered = checkPCs.every(
        (p) => p.trangThaiCD === "cho_qc" || p.trangThaiCD === "hoan_thanh"
      );
      if (allDelivered) {
        return checkPCs.every((p) => {
          const sum = tongHopChuyenKhauTheoMau(lc, p);
          return sum.ok && sum.daNhapDuMau;
        });
      }
      // Hàng Bộ về 1 vế trước (VD: Quần cho_qc, Áo đang may): cho QC kiểm xong vế đã về
      return checkPCs.some((p) => {
        if (p.trangThaiCD !== "cho_qc" && p.trangThaiCD !== "co_loi") return false;
        const sum = tongHopChuyenKhauTheoMau(lc, p);
        return sum.ok && sum.daNhapDuMau;
      });
    }
    return checkPCs.every((p) => {
      const sum = tongHopChuyenKhauTheoMau(lc, p);
      return sum.ok && sum.daNhapDuMau;
    });
  }

  if (tt !== "dang_lam") return false;

  if (stage === "may") {
    return checkPCs.some((p) => {
      if (!sanSangChoCongDoan(lc, p) || p.trangThaiCD !== "dang_lam") return false;
      const sum = tongHopChuyenKhauTheoMau(lc, p);
      return sum.ok && sum.daNhapDuMau;
    });
  }

  if ((stage === "in-theu" || stage === "ui") && checkPCs.length > 1) {
    return checkPCs.some((p) => {
      if (p.trangThaiCD !== "dang_lam") return false;
      const sum = tongHopChuyenKhauTheoMau(lc, p);
      return sum.ok && sum.daNhapDuMau;
    });
  }

  return checkPCs.every((p) => {
    const sum = tongHopChuyenKhauTheoMau(lc, p);
    return sum.ok && sum.daNhapDuMau;
  });
}

function collectSizeMapsFromStages(
  stages: CongDoanItem[],
  mau: MauVai,
): Array<Record<string, number>> {
  const maps: Array<Record<string, number>> = [];
  for (const st of stages) {
    const prevSizes = mau.tyLeSizeChiTiet?.[st.id];
    if (Array.isArray(prevSizes) && prevSizes.length > 0) {
      const sum = prevSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0);
      if (sum > 0) {
        const map: Record<string, number> = {};
        for (const r of prevSizes) {
          map[r.size] = Number(r?.sl) || 0;
        }
        maps.push(map);
      }
    }
  }
  return maps;
}

function collectDatCountsFromStages(
  stages: CongDoanItem[],
  mau: MauVai,
  mauIdx: number,
): number[] {
  const counts: number[] = [];
  for (const st of stages) {
    const ct = findColorEntryByIdxOrName(st.chiTietMau, mauIdx, mau.ten);
    if (ct && Number(ct.soLuongDat) > 0) {
      counts.push(Number(ct.soLuongDat));
    }
  }
  return counts;
}

/**
 * Lấy số lượng nhận và tỷ lệ size gợi ý cho mọi công đoạn sau Cắt
 * (In/Thêu, Tổ May, Khuy nút, Tổ Ủi, Đóng gói nhập kho):
 * - Ưu tiên khâu tiền quyết trực tiếp qua `congDoanTienQuyet` (ghép min theo size nếu có nhánh song song như May Áo + May Quần).
 * - Nếu khâu tiền quyết chỉ có tổng Đạt theo màu (`chiTietMau`), lấy `slNhan` theo số đó.
 * - Nếu khâu liền trước chưa nhập liệu, lùi về các khâu rank thấp hơn gần nhất có số liệu thật; KHÔNG fallback về `phanBoSize` kế hoạch.
 */
export function buildDownstreamInitialInputsFromPrereq(args: {
  lc: LenhCat;
  mau: MauVai;
  mauIdx: number;
  pc: CongDoanItem;
  templateSizes: { size: string; sl?: number }[];
}): {
  slNhan: number;
  sizes: { size: string; sl: number }[];
} {
  const { lc, mau, mauIdx, pc, templateSizes } = args;
  const zeroSizes = () => templateSizes.map((s) => ({ size: s.size, sl: 0 }));

  const prereqs = congDoanTienQuyet(lc, pc);
  const directSizeMaps = collectSizeMapsFromStages(prereqs, mau);
  if (directSizeMaps.length > 0) {
    const sizes = templateSizes.map((s) => ({
      size: s.size,
      sl: Math.min(...directSizeMaps.map((m) => m[s.size] ?? 0)),
    }));
    const slNhan = sizes.reduce((sum, r) => sum + r.sl, 0);
    return { slNhan, sizes };
  }

  const directCounts = collectDatCountsFromStages(prereqs, mau, mauIdx);
  if (directCounts.length > 0) {
    return {
      slNhan: Math.min(...directCounts),
      sizes: zeroSizes(),
    };
  }

  const targetRank = productionStageRank(pc);
  const earlierStages = (lc.phanCong || [])
    .filter((s) => s.id !== pc.id && productionStageRank(s) < targetRank);
  const ranksDesc = Array.from(new Set(earlierStages.map(productionStageRank))).sort((a, b) => b - a);

  for (const r of ranksDesc) {
    const atRank = earlierStages.filter((s) => productionStageRank(s) === r);
    const rankSizeMaps = collectSizeMapsFromStages(atRank, mau);
    if (rankSizeMaps.length > 0) {
      const sizes = templateSizes.map((s) => ({
        size: s.size,
        sl: Math.min(...rankSizeMaps.map((m) => m[s.size] ?? 0)),
      }));
      return {
        slNhan: sizes.reduce((sum, row) => sum + row.sl, 0),
        sizes,
      };
    }
    const rankCounts = collectDatCountsFromStages(atRank, mau, mauIdx);
    if (rankCounts.length > 0) {
      return {
        slNhan: Math.min(...rankCounts),
        sizes: zeroSizes(),
      };
    }
  }

  return {
    slNhan: Number(mau.slThucTe) || 0,
    sizes: zeroSizes(),
  };
}

/**
 * Lấy số lượng nhận từng size cho Tổ May từ khâu tiền quyết (In/Thêu tương ứng hoặc Cắt):
 * Với Set Bộ có `in_theu_ao`, May áo lấy từ In Áo còn May quần lấy thẳng từ Cắt.
 * Nếu có nhiều khâu tiền quyết song song (vd: In + Thêu), lấy giá trị min từng size.
 */
export function buildMayInitialInputsFromPrereq(args: {
  lc: LenhCat;
  mau: MauVai;
  mauIdx: number;
  pc: CongDoanItem;
  templateSizes: { size: string; sl?: number }[];
}): {
  slNhan: number;
  sizes: { size: string; sl: number }[];
} {
  return buildDownstreamInitialInputsFromPrereq(args);
}
