import type { LenhCat } from "./data/lenh-cat-store";
import { findColorEntryByIdxOrName } from "./in-theu-logic";

export interface StageColorEntry {
  pcId: string;
  mauIdx?: number;
  data: {
    mau: string;
    mauIdx?: number;
    soLuongNhan: number;
    soLuongDat: number;
    soLuongLoi: number;
    sizes?: { size: string; sl: number }[];
    qcSaved?: boolean;
  };
}

/**
 * Lọc các entry thực sự có số liệu hoặc được người dùng chỉnh sửa trực tiếp.
 * Với Hàng Bộ (VD: May Quần đã xong 150 còn May Áo đang may chưa giao), bỏ qua
 * card chưa chạm tới có Tổng Đạt = 0 để không báo lỗi oan hay ghi nhầm 150 lỗi vào May Áo.
 */
export function filterMeaningfulStageColorEntries(args: {
  entries: StageColorEntry[];
  currentPCs: Array<{ id: string; chiTietMau?: Array<{ mau?: string; mauIdx?: number }> }>;
  editedStageIds: ReadonlySet<string>;
  mauIdx: number;
  tenMau: string;
}): StageColorEntry[] {
  const { entries, currentPCs, editedStageIds, mauIdx, tenMau } = args;
  return entries.filter((entry) => {
    if (entry.data.soLuongDat > 0) return true;
    if (editedStageIds.has(entry.pcId)) return true;
    const pc = currentPCs.find((p) => p.id === entry.pcId);
    const wasSavedBefore = Boolean(findColorEntryByIdxOrName(pc?.chiTietMau, mauIdx, tenMau));
    return wasSavedBefore;
  });
}

// Replace the saved color, then total each stage independently.
export function applyStageColorEntries(lc: LenhCat, entries: StageColorEntry[]): { lc: LenhCat; totals: Record<string, { dat: number; loi: number }> } {
  const existingIds = new Set((lc.phanCong || []).map(pc => pc.id));
  const missingEntries = entries.filter(entry => !existingIds.has(entry.pcId));
  const today = new Date().toISOString().slice(0, 10);

  const basePhanCong = [...(lc.phanCong || [])];
  for (const entry of missingEntries) {
    if (!basePhanCong.some(pc => pc.id === entry.pcId)) {
      basePhanCong.unshift({
        id: entry.pcId,
        tenCongDoan: entry.pcId === "cat" ? "Cắt" : entry.pcId,
        loaiNguoi: "noi_bo",
        nguoiMa: lc.phuTrachCat || "NV006",
        nguoiTen: "Tổ Cắt",
        donGia: 0,
        soLuong: lc.tongSL,
        thanhTien: 0,
        daThanhToan: 0,
        conLai: 0,
        trangThaiTT: "chua_tra",
        trangThaiCD: "dang_lam",
        ngayNhanViec: today,
        chiTietMau: [],
      } as any);
    }
  }

  const phanCong = basePhanCong.map(pc => {
    const hasMatch = entries.some(entry => entry.pcId === pc.id);
    if (!hasMatch) return pc;
    let chiTietMau = [...(pc.chiTietMau || [])];
    for (const entry of entries.filter(entry => entry.pcId === pc.id)) {
      const targetIdx = entry.mauIdx ?? entry.data.mauIdx;
      const savedEntry = targetIdx !== undefined ? { ...entry.data, mauIdx: targetIdx } : entry.data;
      if (targetIdx !== undefined) {
        chiTietMau = chiTietMau.filter((color: any) =>
          typeof color.mauIdx === "number" ? color.mauIdx !== targetIdx : color.mau !== entry.data.mau
        );
      } else {
        chiTietMau = chiTietMau.filter(color => color.mau !== entry.data.mau);
      }
      chiTietMau.push(savedEntry);
    }
    const sumDat = chiTietMau.reduce((s, c) => s + (Number(c.soLuongDat) || 0), 0);
    const sumLoi = chiTietMau.reduce((s, c) => s + (Number(c.soLuongLoi) || 0), 0);
    const nextTrangThai = !pc.trangThaiCD || pc.trangThaiCD === "cho_giao" || pc.trangThaiCD === "chua_bat_dau"
      ? "dang_lam"
      : pc.trangThaiCD;
    const isFinalizedStage = nextTrangThai === "hoan_thanh" || pc.soLuongDatCuoi !== undefined;
    const donGia = Number(pc.donGia) || 0;
    const thanhTien = isFinalizedStage ? sumDat * donGia : pc.thanhTien;
    const daThanhToan = Number(pc.daThanhToan) || 0;
    const conLai = isFinalizedStage ? (Number(thanhTien) || 0) - daThanhToan : pc.conLai;
    return {
      ...pc,
      trangThaiCD: nextTrangThai,
      ngayNhanViec: pc.ngayNhanViec || today,
      chiTietMau,
      soLuongHoanThanh: sumDat,
      soLuongLoi: sumLoi,
      ...(isFinalizedStage
        ? {
            soLuongDatCuoi: sumDat,
            thanhTien,
            conLai,
          }
        : {}),
    };
  });
  const dsMau = (lc.dsMau || []).map((mau, idx) => {
    const matching = entries.filter(entry => {
      const targetIdx = entry.mauIdx ?? entry.data.mauIdx;
      if (targetIdx !== undefined) return idx === targetIdx && Boolean(entry.data.sizes);
      return entry.data.mau === mau.ten && Boolean(entry.data.sizes);
    });
    if (!matching.length) return mau;
    return {
      ...mau,
      tyLeSizeChiTiet: {
        ...mau.tyLeSizeChiTiet,
        ...Object.fromEntries(matching.map(entry => [entry.pcId, entry.data.sizes!])),
      },
    };
  });
  const totals = Object.fromEntries(phanCong
    .filter(pc => entries.some(entry => entry.pcId === pc.id))
    .map(pc => [pc.id, (pc.chiTietMau || []).reduce((total, color) => ({
      dat: total.dat + color.soLuongDat,
      loi: total.loi + color.soLuongLoi,
    }), { dat: 0, loi: 0 })]));
  return { lc: { ...lc, dsMau, phanCong }, totals };
}
