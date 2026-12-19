export const NGUON_VAI_TON_KHO_VALUE = "__VAI_TON_KHO__";

export interface LoNhuomOptionLike {
  id: string;
  ma_lo_soi?: string | null;
  mau_nhuom?: string | null;
  so_kg_vai_tp?: number | string | null;
  so_cay_moc?: number | string | null;
  gia_von_vai?: number | string | null;
}

export interface DoneNhuomEntryLike {
  kgTP?: number;
  soCayTP?: number;
  giaVonVaiTP?: number;
}

export interface VaiNhapSourceSelectionInput {
  nextSourceId: string;
  prevSourceId: string;
  currentSoLuong: number;
  currentGhiChu: string;
  currentMaLoNhap: string;
  wasAutoNote: boolean;
  wasAutoQty: boolean;
  defaultMaLoNhap: string;
  maVT: string;
  mauSac?: string;
  loNhuomList: LoNhuomOptionLike[];
  doneNhuomMap?: Record<string, DoneNhuomEntryLike>;
}

export interface VaiNhapSourceSelectionResult {
  selectedLoId: string;
  soLuong: number;
  maLoNhap: string;
  ghiChu: string;
  isAutoNote: boolean;
  isAutoQty: boolean;
}

export function resolveVaiNhapSourceChange(
  input: VaiNhapSourceSelectionInput
): VaiNhapSourceSelectionResult {
  const {
    nextSourceId,
    currentSoLuong,
    currentGhiChu,
    currentMaLoNhap,
    wasAutoNote,
    wasAutoQty,
    defaultMaLoNhap,
    maVT,
    mauSac,
    loNhuomList,
    doneNhuomMap = {},
  } = input;

  if (nextSourceId === NGUON_VAI_TON_KHO_VALUE) {
    const colorSuffix = mauSac ? ` (${mauSac})` : "";
    const autoNote = `Nhập vải tồn kho vào kho vải thành phẩm (${maVT}${colorSuffix})`;
    return {
      selectedLoId: NGUON_VAI_TON_KHO_VALUE,
      soLuong: wasAutoQty ? 0 : currentSoLuong,
      maLoNhap: "",
      ghiChu: !currentGhiChu || wasAutoNote ? autoNote : currentGhiChu,
      isAutoNote: !currentGhiChu || wasAutoNote,
      isAutoQty: false,
    };
  }

  if (!nextSourceId) {
    return {
      selectedLoId: "",
      soLuong: wasAutoQty ? 0 : currentSoLuong,
      maLoNhap: currentMaLoNhap && currentMaLoNhap !== "" ? defaultMaLoNhap : defaultMaLoNhap,
      ghiChu: wasAutoNote ? "" : currentGhiChu,
      isAutoNote: false,
      isAutoQty: false,
    };
  }

  const hit = loNhuomList.find((l) => l.id === nextSourceId);
  if (!hit) {
    return {
      selectedLoId: nextSourceId,
      soLuong: currentSoLuong,
      maLoNhap: currentMaLoNhap,
      ghiChu: currentGhiChu,
      isAutoNote: wasAutoNote,
      isAutoQty: wasAutoQty,
    };
  }

  const d = doneNhuomMap[hit.id];
  const kgTP = Number(d?.kgTP) || Number(hit.so_kg_vai_tp) || 0;
  const soCay = Number(d?.soCayTP) || Number(hit.so_cay_moc) || 0;
  const autoNote = `Lô nhuộm ${hit.id}${hit.ma_lo_soi ? ` (${hit.ma_lo_soi})` : ""} · ${hit.mau_nhuom || ""}${soCay > 0 ? ` · ${soCay} cây` : ""}`;

  return {
    selectedLoId: nextSourceId,
    soLuong: kgTP > 0 ? kgTP : currentSoLuong,
    maLoNhap: hit.id,
    ghiChu: !currentGhiChu || wasAutoNote ? autoNote : currentGhiChu,
    isAutoNote: !currentGhiChu || wasAutoNote,
    isAutoQty: kgTP > 0,
  };
}

export function buildVaiNhapSubmissionMeta(params: {
  mode: "lo" | "ncc";
  selectedLoId: string;
  maLoNhap: string;
  nccLabel: string;
  ghiChu: string;
  soLuong: number;
  donGia: number;
  tonKhoHienTai: number;
}): {
  nguonNhapFinal: string;
  ghiChuClean: string;
  thanhTienNhap: number;
  tonKhoSauNhap: number;
} {
  const soLuongNum = Number(params.soLuong) || 0;
  const donGiaNum = Number(params.donGia) || 0;
  const thanhTienNhap = Math.round(soLuongNum * donGiaNum);
  const tonKhoSauNhap = Math.round(((Number(params.tonKhoHienTai) || 0) + soLuongNum) * 100) / 100;

  if (params.mode === "ncc") {
    const cleanNcc = params.nccLabel.trim();
    return {
      nguonNhapFinal: cleanNcc || "Nhập nhà cung cấp",
      ghiChuClean: [params.ghiChu.trim(), cleanNcc ? `[NCC: ${cleanNcc}]` : ""].filter(Boolean).join(" · "),
      thanhTienNhap,
      tonKhoSauNhap,
    };
  }

  if (params.selectedLoId === NGUON_VAI_TON_KHO_VALUE) {
    return {
      nguonNhapFinal: "Vải tồn kho",
      ghiChuClean: [params.ghiChu.trim() || "Nhập vải tồn kho vào kho vải thành phẩm", "[Nguồn: Vải tồn kho]"]
        .filter(Boolean)
        .join(" · "),
      thanhTienNhap,
      tonKhoSauNhap,
    };
  }

  const cleanLo = params.maLoNhap.trim();
  return {
    nguonNhapFinal: cleanLo ? `Lô ${cleanLo}` : "Nhập kho vải TP",
    ghiChuClean: [params.ghiChu.trim(), cleanLo ? `[Lô: ${cleanLo}]` : ""].filter(Boolean).join(" · "),
    thanhTienNhap,
    tonKhoSauNhap,
  };
}

/**
 * Cách 2 (Vải tồn kho): luôn ưu tiên lấy đúng đơn giá vốn hiện hành đang niêm yết
 * trên Kho Vải Thành Phẩm (`vt.donGia` hợp lệ > 0 và <= 250.000đ/kg), tránh dùng giá
 * cache cũ trong localStorage bị lệch; chỉ fallback khi mã vải chưa có đơn giá trên kho.
 */
export function resolveVaiTonKhoUnitPrice(params: {
  vtDonGia?: number | null;
  cachedMapDonGia?: number | null;
  fallbackQuyDoi?: number | null;
}): number {
  const vtPrice = Number(params.vtDonGia) || 0;
  if (vtPrice > 0 && vtPrice <= 250_000) {
    return Math.round(vtPrice);
  }
  const mapPrice = Number(params.cachedMapDonGia) || 0;
  if (mapPrice > 0 && mapPrice <= 250_000) {
    return Math.round(mapPrice);
  }
  return Math.round(Number(params.fallbackQuyDoi) || 0);
}
