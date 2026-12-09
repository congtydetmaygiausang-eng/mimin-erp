// ============================================================================
// AI TỰ ĐỘNG CHIA CỤM MÀU VẢI (ÁO RỜI & BỘ TRỤ)
// Nguyên tắc:
//   - Chỉ đọc (read-only) mảng tồn kho đầu vào, không mutate dữ liệu gốc.
//   - Quy đổi mặc định: 1 cây = 20 kg (~40m/cây).
//   - 1 cụm = 3 mã hàng (mỗi mã hàng nhận 1 cây/màu).
//   - Cụm Áo rời: 3 mã hàng × 4 màu × 1 cây = 12 cây/cụm.
//   - Cụm Bộ trụ:
//       + 1 cặp phối: Áo Trắng (3 cây) + Quần màu chỉ định (3 cây).
//       + 3 màu còn lại: Áo + Quần đồng màu (3 áo + 3 quần = 6 cây/màu).
//       + Tổng = 24 cây/cụm.
// ============================================================================

import type { KhoVai } from "./data/real-data";

export type LoaiCumVai = "AO_ROI" | "BO_TRU";

export interface ChiaCumConfig {
  kgMoiCay: number;                  // Mặc định 20 kg/cây
  metMoiCay: number;                 // Tham khảo ~40 m/cây
  soCumAo: number;                   // Số cụm Áo rời muốn lập
  soCumBo: number;                   // Số cụm Bộ trụ muốn lập
  soMaHangMoiCum: number;            // Mặc định 3 mã hàng/cụm
  soMauMoiCum: number;               // Mặc định 4 màu/cụm
  mauLoaiTru: string[];              // Mã VT hoặc từ khóa màu loại trừ (vd: Đen thường, Xanh đen thường, Trắng in)
  mauBatBuoc: string[];              // Màu bắt buộc có trong cụm (vd: Trắng)
  capMauXungDot: [string, string][]; // Cặp màu không đi chung 1 cụm (vd: ["Đen CM", "Xanh đen CM"])
  mauQuanBoTru: string[];            // Màu quần chỉ định phối với Áo Trắng trong cụm Bộ trụ
  prefixMaHangAo?: string;           // Tiền tố mã hàng Áo rời (mặc định "T" -> T-01)
  prefixMaHangBo?: string;           // Tiền tố mã hàng Bộ trụ (mặc định "B" -> B-01)
  giaiDoan?: string;                 // Mặc định "001"
  ngayBatDau?: string;               // YYYY-MM-DD hoặc dd/mm/yyyy
  ngayKetThuc?: string;              // YYYY-MM-DD hoặc dd/mm/yyyy
}

export const DEFAULT_CHIA_CUM_CONFIG: ChiaCumConfig = {
  kgMoiCay: 20,
  metMoiCay: 40,
  soCumAo: 2,
  soCumBo: 1,
  soMaHangMoiCum: 3,
  soMauMoiCum: 4,
  mauLoaiTru: ["Đen thường", "Xanh đen thường", "Trắng in"],
  mauBatBuoc: ["Trắng"],
  capMauXungDot: [["Đen CM", "Xanh đen CM"]],
  mauQuanBoTru: ["Xám chì 035", "Đen CM 030", "Nâu 11", "Màu 11", "Xanh đen CM"],
  prefixMaHangAo: "T",
  prefixMaHangBo: "B",
  giaiDoan: "001",
  ngayBatDau: "",
  ngayKetThuc: "",
};

export interface FabricStockSnapshot {
  maVT: string;
  maMoi?: string;
  tenVT: string;
  mauSac: string;
  tonKgHienTai: number;
  soCayHienTai: number;
  duLeKg: number;
  donGia: number;
  hinhAnh?: string;
  loai: string;
}

export interface CumVaiChiTietMau {
  slotIndex: number;
  vaiTro: "CHINH" | "AO" | "QUAN";
  nhomDongBo?: number; // Nhóm cặp màu cùng vị trí trong Bộ trụ
  maVT: string;
  maMoi?: string;
  tenVT: string;
  mauSac: string;
  soCayCan: number;   // Tổng số cây cho cả cụm ở dòng này (3 cây hoặc 6 cây)
  soCayMoiMa: number; // 1 cây/mã hàng (hoặc 2 cây/mã nếu đồng bộ Áo+Quần)
  soKgCan: number;
  soCayThieu: number; // > 0 nếu tồn mô phỏng không đủ
  hinhAnh?: string;
  ghiChu?: string;
}

export interface CumVaiPhanBoMaHang {
  maHang: string;
  items: Array<{
    maVT: string;
    tenVT: string;
    mauSac: string;
    vaiTro: "CHINH" | "AO" | "QUAN";
    soCay: number;
    soKg: number;
  }>;
}

export interface CumVaiDeXuat {
  id: string;
  loaiCum: LoaiCumVai;
  thuTu: number;
  tenCum: string;
  maHangs: string[];
  tongCayCan: number;
  tongKgCan: number;
  tongCayThieu: number;
  chiTietMau: CumVaiChiTietMau[];
  phanBoTheoMa: CumVaiPhanBoMaHang[];
  canhBao: string[];
}

export interface DoiSoatTonSauChia {
  maVT: string;
  maMoi?: string;
  tenVT: string;
  mauSac: string;
  trangThaiNhom: string;
  tonCayHienTai: number;
  tonKgHienTai: number;
  xuatCumAoCay: number;
  xuatCumBoCay: number;
  duKienXuatCay: number;
  duKienXuatKg: number;
  tonDuKienSauChiaCay: number;
  tonDuKienSauChiaKg: number;
  thieuCay: number;
  duLeCay: boolean; // Còn tồn > 0 nhưng < 3 cây (lẻ cụm)
  biLoaiTru: boolean;
  hinhAnh?: string;
}

export interface BangKeHoachSanXuatRow {
  stt: number;
  cumMau: string;
  maSP: string;
  trangThai: string;
  loaiSP: "Áo Trụ M" | "Bộ Trụ";
  giaiDoan: string;
  mauAo: string;
  mauQuan: string;
  mauBoCo: string;
  slKeHoach: number;
  dmVaiChinhKgPerSp: number;
  vaiChinhCanKg: number;
  soCayVaiChinh: number;
  vaiMocCanNhuomKg: number;
  soCayVaiMoc: number;
  slBoCo: number;
  lungThun: string;
  dayKeo: string;
  nut: string;
  baoBi: string;
  nhan: string;
  theBai: string;
  giaGcAo: number | null;
  giaGcQuan: number | null;
  ngayBatDau: string;
  ngayKetThuc: string;
  soCayThieu?: number;
}

export interface GoiYNhuomBu {
  maVT: string;
  maMoi?: string;
  tenVT: string;
  mauSac: string;
  tonCayHienTai: number;
  canDungCay: number;
  canNhuomThemCay: number;
  canNhuomThemKg: number;
  lyDo: string;
}

export interface ChiaCumResult {
  config: ChiaCumConfig;
  cumDeXuat: CumVaiDeXuat[];
  bangKeHoachSanXuat: BangKeHoachSanXuatRow[];
  doiSoatTon: DoiSoatTonSauChia[];
  goiYNhuomBu: GoiYNhuomBu[];
  canhBaoChung: string[];
  tomTat: {
    tongCumAo: number;
    tongCumBo: number;
    tongMaHang: number;
    tongCayDuKienXuat: number;
    tongKgDuKienXuat: number;
    tongCayThieu: number;
    soMauDuLeSauChia: number;
    soMauLoaiTru: number;
  };
}

/** Chuẩn hóa chuỗi tiếng Việt để so khớp tên màu / mã vải không phụ thuộc hoa thường & dấu */
export function normalizeColorToken(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isFabricMatchingTerm(item: Pick<FabricStockSnapshot, "maVT" | "maMoi" | "tenVT" | "mauSac">, term: string): boolean {
  const normRaw = normalizeColorToken(term)
    .replace(/^vai\s*\d+\s+/, "")
    .replace(/\bx\s+nhot\b/g, "xanh nhot")
    .replace(/\bx\s+den\b/g, "xanh den")
    .trim();
  const normTerm = normRaw || normalizeColorToken(term);
  if (!normTerm) return false;

  const exactCandidates = [item.maVT, item.maMoi || "", item.tenVT, item.mauSac]
    .map((v) => normalizeColorToken(v))
    .filter(Boolean);

  if (exactCandidates.some((c) => c === normTerm)) return true;

  // Khớp theo token đầy đủ hoặc cụm từ nằm trong tên vải / màu sắc
  const combined = `${normalizeColorToken(item.tenVT)} ${normalizeColorToken(item.mauSac)}`;
  if (combined.includes(normTerm) || normTerm.includes(normalizeColorToken(item.tenVT))) {
    // Tránh trường hợp "Đen" khớp nhầm vào "Xanh đen" nếu người dùng chỉ truyền "đen"
    if (normTerm === "den" && combined.includes("xanh den")) {
      return false;
    }
    // Tránh trường hợp "Đen CM" khớp nhầm vào "Xanh đen CM"
    if (normTerm === "den cm" && combined.includes("xanh den cm") && !combined.startsWith("den cm")) {
      return false;
    }
    return true;
  }
  return false;
}

export function buildFabricSnapshots(
  inventory: ReadonlyArray<KhoVai>,
  kgMoiCay: number = 20
): FabricStockSnapshot[] {
  const safeKgPerRoll = kgMoiCay > 0 ? kgMoiCay : 20;
  return inventory.map((item) => {
    const rawKg = Math.max(0, Number(item.tonKho) || 0);
    const rawCay = Math.max(0, Number(item.tonCay) || 0);
    const soCayHienTai = rawCay > 0 ? Math.floor(rawCay) : Math.floor(rawKg / safeKgPerRoll);
    const tonKgHienTai = rawKg > 0 ? rawKg : Number((rawCay * safeKgPerRoll).toFixed(2));
    const duLeKg = Math.max(0, Number((tonKgHienTai - soCayHienTai * safeKgPerRoll).toFixed(2)));
    return {
      maVT: item.maVT,
      maMoi: item.maMoi,
      tenVT: item.tenChuan || item.tenVT,
      mauSac: item.mauChuan || item.mauSac || item.tenVT,
      tonKgHienTai,
      soCayHienTai,
      duLeKg,
      donGia: Number(item.donGia) || 0,
      hinhAnh: item.hinhAnh,
      loai: item.loai || "Vải",
    };
  });
}

function hasConflictWithSelected(
  candidate: FabricStockSnapshot,
  selected: FabricStockSnapshot[],
  conflictPairs: [string, string][]
): boolean {
  for (const [termA, termB] of conflictPairs) {
    const isA = isFabricMatchingTerm(candidate, termA);
    const isB = isFabricMatchingTerm(candidate, termB);
    if (!isA && !isB) continue;

    for (const chosen of selected) {
      if (isA && isFabricMatchingTerm(chosen, termB)) return true;
      if (isB && isFabricMatchingTerm(chosen, termA)) return true;
    }
  }
  return false;
}

function buildPhanBoTheoMa(maHangs: string[], chiTietMau: CumVaiChiTietMau[], kgMoiCay: number): CumVaiPhanBoMaHang[] {
  return maHangs.map((maHang) => ({
    maHang,
    items: chiTietMau.map((ct) => ({
      maVT: ct.maVT,
      tenVT: ct.tenVT,
      mauSac: ct.mauSac,
      vaiTro: ct.vaiTro,
      soCay: ct.soCayMoiMa,
      soKg: Number((ct.soCayMoiMa * kgMoiCay).toFixed(2)),
    })),
  }));
}

/**
 * Thuật toán AI chia cụm màu vải (Read-only trên tồn kho đầu vào).
 */
export function runAiChiaCumVai(
  inventory: ReadonlyArray<KhoVai>,
  rawConfig: Partial<ChiaCumConfig> = {}
): ChiaCumResult {
  const config: ChiaCumConfig = {
    ...DEFAULT_CHIA_CUM_CONFIG,
    ...rawConfig,
    kgMoiCay: Math.max(1, Number(rawConfig.kgMoiCay ?? DEFAULT_CHIA_CUM_CONFIG.kgMoiCay) || 20),
    metMoiCay: Math.max(1, Number(rawConfig.metMoiCay ?? DEFAULT_CHIA_CUM_CONFIG.metMoiCay) || 40),
    soCumAo: Math.max(0, Math.floor(Number(rawConfig.soCumAo ?? DEFAULT_CHIA_CUM_CONFIG.soCumAo) || 0)),
    soCumBo: Math.max(0, Math.floor(Number(rawConfig.soCumBo ?? DEFAULT_CHIA_CUM_CONFIG.soCumBo) || 0)),
    soMaHangMoiCum: Math.max(1, Math.floor(Number(rawConfig.soMaHangMoiCum ?? DEFAULT_CHIA_CUM_CONFIG.soMaHangMoiCum) || 3)),
    soMauMoiCum: Math.max(1, Math.floor(Number(rawConfig.soMauMoiCum ?? DEFAULT_CHIA_CUM_CONFIG.soMauMoiCum) || 4)),
    mauLoaiTru: rawConfig.mauLoaiTru ?? DEFAULT_CHIA_CUM_CONFIG.mauLoaiTru,
    mauBatBuoc: rawConfig.mauBatBuoc ?? DEFAULT_CHIA_CUM_CONFIG.mauBatBuoc,
    capMauXungDot: rawConfig.capMauXungDot ?? DEFAULT_CHIA_CUM_CONFIG.capMauXungDot,
    mauQuanBoTru: rawConfig.mauQuanBoTru ?? DEFAULT_CHIA_CUM_CONFIG.mauQuanBoTru,
  };

  const snapshots = buildFabricSnapshots(inventory, config.kgMoiCay);
  const excludedSet = new Set<string>();
  const eligiblePool: FabricStockSnapshot[] = [];

  for (const item of snapshots) {
    const excluded = config.mauLoaiTru.some((term) => isFabricMatchingTerm(item, term));
    if (excluded) {
      excludedSet.add(item.maVT);
    } else {
      eligiblePool.push(item);
    }
  }

  // Bản sao mô phỏng số cây còn lại (tuyệt đối không đụng dữ liệu thật)
  const simRemainingCay = new Map<string, number>();
  const simUsedCay = new Map<string, number>();
  const simUsedAoCay = new Map<string, number>();
  const simUsedBoCay = new Map<string, number>();
  const shortageReasons = new Map<string, Set<string>>();

  for (const item of snapshots) {
    simRemainingCay.set(item.maVT, item.soCayHienTai);
    simUsedCay.set(item.maVT, 0);
    simUsedAoCay.set(item.maVT, 0);
    simUsedBoCay.set(item.maVT, 0);
  }

  const consumeSimulated = (maVT: string, needCay: number, reason: string, loaiCum: LoaiCumVai): number => {
    const avail = simRemainingCay.get(maVT) ?? 0;
    const shortage = Math.max(0, needCay - Math.max(0, avail));
    simRemainingCay.set(maVT, avail - needCay);
    simUsedCay.set(maVT, (simUsedCay.get(maVT) ?? 0) + needCay);
    if (loaiCum === "AO_ROI") {
      simUsedAoCay.set(maVT, (simUsedAoCay.get(maVT) ?? 0) + needCay);
    } else {
      simUsedBoCay.set(maVT, (simUsedBoCay.get(maVT) ?? 0) + needCay);
    }
    if (shortage > 0) {
      if (!shortageReasons.has(maVT)) shortageReasons.set(maVT, new Set());
      shortageReasons.get(maVT)!.add(reason);
    }
    return shortage;
  };

  const cumDeXuat: CumVaiDeXuat[] = [];
  const canhBaoChung: string[] = [];
  let aoCodeCounter = 1;
  let boCodeCounter = 1;

  // =========================================================================
  // 1. CHIA CỤM BỘ TRỤ TRƯỚC (vì yêu cầu 6 cây/màu đồng bộ khắt khe hơn 3 cây)
  // =========================================================================
  const cayCho1MauDon = config.soMaHangMoiCum;       // 3 cây cho 3 mã
  const cayCho1MauDongBo = config.soMaHangMoiCum * 2; // 6 cây (3 áo + 3 quần)

  for (let b = 0; b < config.soCumBo; b++) {
    const thuTu = b + 1;
    const tenCum = `Cụm Bộ trụ #${thuTu}`;
    const prefix = config.prefixMaHangBo || "B";
    const maHangs = Array.from({ length: config.soMaHangMoiCum }, () => {
      const code = `${prefix}-${String(boCodeCounter).padStart(2, "0")}`;
      boCodeCounter += 1;
      return code;
    });

    const chiTietMau: CumVaiChiTietMau[] = [];
    const canhBao: string[] = [];
    const selectedInCluster: FabricStockSnapshot[] = [];

    // 1a. Áo Trắng (3 cây)
    const whiteFabric =
      eligiblePool.find((item) => isFabricMatchingTerm(item, "Trắng")) ||
      snapshots.find((item) => isFabricMatchingTerm(item, "Trắng"));

    if (whiteFabric) {
      selectedInCluster.push(whiteFabric);
      const thieu = consumeSimulated(whiteFabric.maVT, cayCho1MauDon, `${tenCum} (Áo Trắng)`, "BO_TRU");
      if (thieu > 0) canhBao.push(`Áo Trắng (${whiteFabric.tenVT}) thiếu ${thieu} cây.`);
      chiTietMau.push({
        slotIndex: 1,
        vaiTro: "AO",
        nhomDongBo: 1,
        maVT: whiteFabric.maVT,
        maMoi: whiteFabric.maMoi,
        tenVT: whiteFabric.tenVT,
        mauSac: whiteFabric.mauSac,
        soCayCan: cayCho1MauDon,
        soCayMoiMa: 1,
        soKgCan: cayCho1MauDon * config.kgMoiCay,
        soCayThieu: thieu,
        hinhAnh: whiteFabric.hinhAnh,
        ghiChu: "Áo Trắng phối quần chỉ định",
      });
    } else {
      canhBao.push("Không tìm thấy mã vải Trắng trong tồn kho để làm áo phối Bộ trụ.");
    }

    // 1b. Quần màu chỉ định (3 cây)
    const pantCandidates = eligiblePool
      .filter((item) => {
        if (whiteFabric && item.maVT === whiteFabric.maVT) return false;
        const matchesPantRule = config.mauQuanBoTru.some((term) => isFabricMatchingTerm(item, term));
        if (!matchesPantRule) return false;
        return !hasConflictWithSelected(item, selectedInCluster, config.capMauXungDot);
      })
      .sort((a, c) => (simRemainingCay.get(c.maVT) ?? 0) - (simRemainingCay.get(a.maVT) ?? 0));

    const pantFabric = pantCandidates[0] || eligiblePool.find((item) => (!whiteFabric || item.maVT !== whiteFabric.maVT) && !hasConflictWithSelected(item, selectedInCluster, config.capMauXungDot));
    if (pantFabric) {
      selectedInCluster.push(pantFabric);
      const thieu = consumeSimulated(pantFabric.maVT, cayCho1MauDon, `${tenCum} (Quần phối)`, "BO_TRU");
      if (thieu > 0) canhBao.push(`Quần phối (${pantFabric.tenVT}) thiếu ${thieu} cây.`);
      chiTietMau.push({
        slotIndex: 1,
        vaiTro: "QUAN",
        nhomDongBo: 1,
        maVT: pantFabric.maVT,
        maMoi: pantFabric.maMoi,
        tenVT: pantFabric.tenVT,
        mauSac: pantFabric.mauSac,
        soCayCan: cayCho1MauDon,
        soCayMoiMa: 1,
        soKgCan: cayCho1MauDon * config.kgMoiCay,
        soCayThieu: thieu,
        hinhAnh: pantFabric.hinhAnh,
        ghiChu: "Quần màu chỉ định phối Áo Trắng",
      });
    } else {
      canhBao.push("Không có màu quần chỉ định khả dụng (không xung đột) cho Bộ trụ.");
    }

    // 1c. 3 màu còn lại: Áo + Quần đồng màu (6 cây/màu)
    const remainingColorSlots = Math.max(0, config.soMauMoiCum - 1);
    for (let s = 0; s < remainingColorSlots; s++) {
      const candidates = eligiblePool
        .filter((item) => {
          if (selectedInCluster.some((sel) => sel.maVT === item.maVT)) return false;
          return !hasConflictWithSelected(item, selectedInCluster, config.capMauXungDot);
        })
        .sort((a, c) => {
          const remA = simRemainingCay.get(a.maVT) ?? 0;
          const remC = simRemainingCay.get(c.maVT) ?? 0;
          const aEnough = remA >= cayCho1MauDongBo ? 1 : 0;
          const cEnough = remC >= cayCho1MauDongBo ? 1 : 0;
          if (aEnough !== cEnough) return cEnough - aEnough;
          return remC - remA;
        });

      const picked = candidates[0];
      if (!picked) {
        canhBao.push(`Thiếu màu vải khả dụng cho cặp đồng màu #${s + 2} (vướng loại trừ hoặc xung đột).`);
        continue;
      }

      selectedInCluster.push(picked);
      const thieu = consumeSimulated(picked.maVT, cayCho1MauDongBo, `${tenCum} (đồng màu 6 cây)`, "BO_TRU");
      if (thieu > 0) {
        canhBao.push(`${picked.tenVT} cần ${cayCho1MauDongBo} cây (3 áo + 3 quần), thiếu ${thieu} cây.`);
      }
      chiTietMau.push({
        slotIndex: s + 2,
        vaiTro: "CHINH",
        nhomDongBo: s + 2,
        maVT: picked.maVT,
        maMoi: picked.maMoi,
        tenVT: picked.tenVT,
        mauSac: picked.mauSac,
        soCayCan: cayCho1MauDongBo,
        soCayMoiMa: 2, // 1 cây áo + 1 cây quần / mã hàng
        soKgCan: cayCho1MauDongBo * config.kgMoiCay,
        soCayThieu: thieu,
        hinhAnh: picked.hinhAnh,
        ghiChu: `Áo + Quần đồng màu (${config.soMaHangMoiCum} áo + ${config.soMaHangMoiCum} quần)`,
      });
    }

    const tongCayCan = chiTietMau.reduce((sum, item) => sum + item.soCayCan, 0);
    const tongCayThieu = chiTietMau.reduce((sum, item) => sum + item.soCayThieu, 0);

    cumDeXuat.push({
      id: `CUM-BO-${thuTu}`,
      loaiCum: "BO_TRU",
      thuTu,
      tenCum,
      maHangs,
      tongCayCan,
      tongKgCan: tongCayCan * config.kgMoiCay,
      tongCayThieu,
      chiTietMau,
      phanBoTheoMa: buildPhanBoTheoMa(maHangs, chiTietMau, config.kgMoiCay),
      canhBao,
    });
  }

  // =========================================================================
  // 2. CHIA CỤM ÁO RỜI (3 mã × 4 màu × 1 cây = 12 cây/cụm)
  // =========================================================================
  for (let a = 0; a < config.soCumAo; a++) {
    const thuTu = a + 1;
    const tenCum = `Cụm Áo rời #${thuTu}`;
    const prefix = config.prefixMaHangAo || "T";
    const maHangs = Array.from({ length: config.soMaHangMoiCum }, () => {
      const code = `${prefix}-${String(aoCodeCounter).padStart(2, "0")}`;
      aoCodeCounter += 1;
      return code;
    });

    const chiTietMau: CumVaiChiTietMau[] = [];
    const canhBao: string[] = [];
    const selectedInCluster: FabricStockSnapshot[] = [];

    // 2a. Ưu tiên màu bắt buộc (vd: Trắng)
    for (const mandatoryTerm of config.mauBatBuoc) {
      if (selectedInCluster.length >= config.soMauMoiCum) break;
      const candidates = eligiblePool
        .filter((item) => {
          if (selectedInCluster.some((sel) => sel.maVT === item.maVT)) return false;
          if (!isFabricMatchingTerm(item, mandatoryTerm)) return false;
          return !hasConflictWithSelected(item, selectedInCluster, config.capMauXungDot);
        })
        .sort((x, y) => (simRemainingCay.get(y.maVT) ?? 0) - (simRemainingCay.get(x.maVT) ?? 0));

      const picked = candidates[0];
      if (!picked) {
        canhBao.push(`Không tìm thấy màu bắt buộc "${mandatoryTerm}" khả dụng.`);
        continue;
      }

      selectedInCluster.push(picked);
      const thieu = consumeSimulated(picked.maVT, cayCho1MauDon, `${tenCum} (màu bắt buộc)`, "AO_ROI");
      if (thieu > 0) canhBao.push(`Màu bắt buộc ${picked.tenVT} thiếu ${thieu} cây.`);
      chiTietMau.push({
        slotIndex: selectedInCluster.length,
        vaiTro: "CHINH",
        maVT: picked.maVT,
        maMoi: picked.maMoi,
        tenVT: picked.tenVT,
        mauSac: picked.mauSac,
        soCayCan: cayCho1MauDon,
        soCayMoiMa: 1,
        soKgCan: cayCho1MauDon * config.kgMoiCay,
        soCayThieu: thieu,
        hinhAnh: picked.hinhAnh,
        ghiChu: `Màu bắt buộc (${mandatoryTerm})`,
      });
    }

    // 2b. Lấp đầy các slot màu còn lại
    while (selectedInCluster.length < config.soMauMoiCum) {
      const candidates = eligiblePool
        .filter((item) => {
          if (selectedInCluster.some((sel) => sel.maVT === item.maVT)) return false;
          return !hasConflictWithSelected(item, selectedInCluster, config.capMauXungDot);
        })
        .sort((x, y) => {
          const remX = simRemainingCay.get(x.maVT) ?? 0;
          const remY = simRemainingCay.get(y.maVT) ?? 0;
          const xEnough = remX >= cayCho1MauDon ? 1 : 0;
          const yEnough = remY >= cayCho1MauDon ? 1 : 0;
          if (xEnough !== yEnough) return yEnough - xEnough;
          return remY - remX;
        });

      const picked = candidates[0];
      if (!picked) {
        canhBao.push(`Không đủ ${config.soMauMoiCum} màu khả dụng (đã trừ màu loại trừ & xung đột).`);
        break;
      }

      selectedInCluster.push(picked);
      const thieu = consumeSimulated(picked.maVT, cayCho1MauDon, tenCum, "AO_ROI");
      if (thieu > 0) canhBao.push(`${picked.tenVT} thiếu ${thieu} cây.`);
      chiTietMau.push({
        slotIndex: selectedInCluster.length,
        vaiTro: "CHINH",
        maVT: picked.maVT,
        maMoi: picked.maMoi,
        tenVT: picked.tenVT,
        mauSac: picked.mauSac,
        soCayCan: cayCho1MauDon,
        soCayMoiMa: 1,
        soKgCan: cayCho1MauDon * config.kgMoiCay,
        soCayThieu: thieu,
        hinhAnh: picked.hinhAnh,
      });
    }

    const tongCayCan = chiTietMau.reduce((sum, item) => sum + item.soCayCan, 0);
    const tongCayThieu = chiTietMau.reduce((sum, item) => sum + item.soCayThieu, 0);

    cumDeXuat.push({
      id: `CUM-AO-${thuTu}`,
      loaiCum: "AO_ROI",
      thuTu,
      tenCum,
      maHangs,
      tongCayCan,
      tongKgCan: tongCayCan * config.kgMoiCay,
      tongCayThieu,
      chiTietMau,
      phanBoTheoMa: buildPhanBoTheoMa(maHangs, chiTietMau, config.kgMoiCay),
      canhBao,
    });
  }

  // =========================================================================
  // 3. SINH BẢNG KẾ HOẠCH SẢN XUẤT 26 CỘT CHUẨN EXCEL
  // =========================================================================
  const bangKeHoachSanXuat: BangKeHoachSanXuatRow[] = [];
  let rowStt = 1;
  let globalCumIndex = 1;
  const giaiDoan = config.giaiDoan || "001";
  const ngayBatDau = config.ngayBatDau || "dd/mm/yyyy";
  const ngayKetThuc = config.ngayKetThuc || "dd/mm/yyyy";

  const formatFabricLabel = (maMoi: string | undefined, maVT: string, tenVT: string): string => {
    const code = maMoi || maVT;
    const cleanName = tenVT.replace(/^VẢI\s+/i, "").trim();
    return cleanName.toUpperCase().startsWith(code.toUpperCase()) ? cleanName : `${code} ${cleanName}`;
  };

  // Xếp Cụm Áo trước rồi Cụm Bộ (giống mẫu Cụm 01..05 Áo, Cụm 06..10 Bộ)
  const orderedClusters = [
    ...cumDeXuat.filter((c) => c.loaiCum === "AO_ROI"),
    ...cumDeXuat.filter((c) => c.loaiCum === "BO_TRU"),
  ];

  for (const cum of orderedClusters) {
    const cumLabel = `Cụm ${String(globalCumIndex).padStart(2, "0")}`;
    globalCumIndex += 1;

    if (cum.loaiCum === "AO_ROI") {
      const slSp = Math.floor(config.kgMoiCay / 0.21); // 20 / 0.21 = 95 sp/màu
      const vaiChinhKg = config.kgMoiCay;
      const vaiMocKg = Number((vaiChinhKg / 0.88).toFixed(1)); // ~22.7 kg
      const soCayMoc = Number((vaiMocKg / config.kgMoiCay).toFixed(1));
      const slBoCo = Math.ceil((slSp * 1.05) / 5) * 5; // 100 cái
      const slNut = slBoCo * 4; // 400 cái

      for (const maHang of cum.maHangs) {
        for (const ct of cum.chiTietMau) {
          const vaiLabel = formatFabricLabel(ct.maMoi, ct.maVT, ct.tenVT);
          bangKeHoachSanXuat.push({
            stt: rowStt++,
            cumMau: cumLabel,
            maSP: maHang,
            trangThai: "Mới lập",
            loaiSP: "Áo Trụ M",
            giaiDoan,
            mauAo: vaiLabel,
            mauQuan: "--- Không có ---",
            mauBoCo: `Bo cổ ${vaiLabel}`,
            slKeHoach: slSp,
            dmVaiChinhKgPerSp: 0.21,
            vaiChinhCanKg: vaiChinhKg,
            soCayVaiChinh: 1,
            vaiMocCanNhuomKg: vaiMocKg,
            soCayVaiMoc: soCayMoc,
            slBoCo,
            lungThun: "Không áp dụng",
            dayKeo: "Không áp dụng",
            nut: `Nút ${ct.mauSac} (SL cần: ${slNut} cái)`,
            baoBi: `Bao bì OPP (SL: ${slSp} cái)`,
            nhan: `Nhãn giấy (SL: ${slSp} cái)`,
            theBai: `Thẻ bài treo (SL: ${slSp} cái)`,
            giaGcAo: null,
            giaGcQuan: null,
            ngayBatDau,
            ngayKetThuc,
            soCayThieu: ct.soCayThieu,
          });
        }
      }
    } else {
      // Bộ trụ: 1 dòng phối (Áo Trắng + Quần chỉ định) + 3 dòng đồng màu (2 cây/màu)
      const slBo = Math.floor((config.kgMoiCay * 2) / 0.35); // 40 / 0.35 = 114 bộ/màu
      const vaiChinhKg = Number((slBo * 0.35).toFixed(1)); // 39.9 kg
      const vaiMocKg = Number((vaiChinhKg / 0.9).toFixed(1)); // 44.3 kg
      const soCayMoc = Number((vaiMocKg / config.kgMoiCay).toFixed(1));
      const slBoCo = Math.ceil((slBo * 1.05) / 5) * 5; // 120 cái
      const slNut = slBoCo * 4; // 480 cái

      const aoPhoi = cum.chiTietMau.find((m) => m.vaiTro === "AO");
      const quanPhoi = cum.chiTietMau.find((m) => m.vaiTro === "QUAN");
      const dongMauList = cum.chiTietMau.filter((m) => m.vaiTro === "CHINH");

      for (const maHang of cum.maHangs) {
        if (aoPhoi && quanPhoi) {
          const aoLabel = formatFabricLabel(aoPhoi.maMoi, aoPhoi.maVT, aoPhoi.tenVT);
          const quanLabel = formatFabricLabel(quanPhoi.maMoi, quanPhoi.maVT, quanPhoi.tenVT);
          bangKeHoachSanXuat.push({
            stt: rowStt++,
            cumMau: cumLabel,
            maSP: maHang,
            trangThai: "Mới lập",
            loaiSP: "Bộ Trụ",
            giaiDoan,
            mauAo: aoLabel,
            mauQuan: quanLabel,
            mauBoCo: `Bo cổ ${aoLabel}`,
            slKeHoach: slBo,
            dmVaiChinhKgPerSp: 0.35,
            vaiChinhCanKg: vaiChinhKg,
            soCayVaiChinh: 2,
            vaiMocCanNhuomKg: vaiMocKg,
            soCayVaiMoc: soCayMoc,
            slBoCo,
            lungThun: "Không áp dụng",
            dayKeo: "Không áp dụng",
            nut: `Nút ${aoPhoi.mauSac} (SL cần: ${slNut} cái)`,
            baoBi: `Bao bì túi bộ (SL: ${slBo} cái)`,
            nhan: `Nhãn giấy (SL: ${slBo} cái)`,
            theBai: `Thẻ bài treo (SL: ${slBo} cái)`,
            giaGcAo: null,
            giaGcQuan: null,
            ngayBatDau,
            ngayKetThuc,
            soCayThieu: aoPhoi.soCayThieu + quanPhoi.soCayThieu,
          });
        }

        for (const dm of dongMauList) {
          const vaiLabel = formatFabricLabel(dm.maMoi, dm.maVT, dm.tenVT);
          bangKeHoachSanXuat.push({
            stt: rowStt++,
            cumMau: cumLabel,
            maSP: maHang,
            trangThai: "Mới lập",
            loaiSP: "Bộ Trụ",
            giaiDoan,
            mauAo: vaiLabel,
            mauQuan: vaiLabel,
            mauBoCo: `Bo cổ ${vaiLabel}`,
            slKeHoach: slBo,
            dmVaiChinhKgPerSp: 0.35,
            vaiChinhCanKg: vaiChinhKg,
            soCayVaiChinh: 2,
            vaiMocCanNhuomKg: vaiMocKg,
            soCayVaiMoc: soCayMoc,
            slBoCo,
            lungThun: "Không áp dụng",
            dayKeo: "Không áp dụng",
            nut: `Nút ${dm.mauSac} (SL cần: ${slNut} cái)`,
            baoBi: `Bao bì túi bộ (SL: ${slBo} cái)`,
            nhan: `Nhãn giấy (SL: ${slBo} cái)`,
            theBai: `Thẻ bài treo (SL: ${slBo} cái)`,
            giaGcAo: null,
            giaGcQuan: null,
            ngayBatDau,
            ngayKetThuc,
            soCayThieu: dm.soCayThieu,
          });
        }
      }
    }
  }

  // =========================================================================
  // 4. BẢNG ĐỐI SOÁT TỒN KHO MÔ PHỎNG & GỢI Ý NHUỘM BÙ
  // =========================================================================
  const doiSoatTon: DoiSoatTonSauChia[] = snapshots.map((item) => {
    const xuatCumAoCay = simUsedAoCay.get(item.maVT) ?? 0;
    const xuatCumBoCay = simUsedBoCay.get(item.maVT) ?? 0;
    const duKienXuatCay = simUsedCay.get(item.maVT) ?? 0;
    const duKienXuatKg = Number((duKienXuatCay * config.kgMoiCay).toFixed(2));
    const tonDuKienSauChiaCay = item.soCayHienTai - duKienXuatCay;
    const tonDuKienSauChiaKg = Number((item.tonKgHienTai - duKienXuatKg).toFixed(2));
    const thieuCay = Math.max(0, duKienXuatCay - item.soCayHienTai);
    const biLoaiTru = excludedSet.has(item.maVT);
    const duLeCay = !biLoaiTru && tonDuKienSauChiaCay > 0 && tonDuKienSauChiaCay < config.soMaHangMoiCum;

    const trangThaiNhom = biLoaiTru
      ? "Giữ lại chưa làm"
      : thieuCay > 0
      ? "Hết tồn – cần nhuộm bù"
      : item.soCayHienTai === 0
      ? "Không tồn kho"
      : "Còn tồn kho";

    return {
      maVT: item.maVT,
      maMoi: item.maMoi,
      tenVT: item.tenVT,
      mauSac: item.mauSac,
      trangThaiNhom,
      tonCayHienTai: item.soCayHienTai,
      tonKgHienTai: item.tonKgHienTai,
      xuatCumAoCay,
      xuatCumBoCay,
      duKienXuatCay,
      duKienXuatKg,
      tonDuKienSauChiaCay,
      tonDuKienSauChiaKg,
      thieuCay,
      duLeCay,
      biLoaiTru,
      hinhAnh: item.hinhAnh,
    };
  });

  const goiYNhuomBu: GoiYNhuomBu[] = doiSoatTon
    .filter((row) => row.thieuCay > 0)
    .map((row) => ({
      maVT: row.maVT,
      maMoi: row.maMoi,
      tenVT: row.tenVT,
      mauSac: row.mauSac,
      tonCayHienTai: row.tonCayHienTai,
      canDungCay: row.duKienXuatCay,
      canNhuomThemCay: row.thieuCay,
      canNhuomThemKg: row.thieuCay * config.kgMoiCay,
      lyDo: Array.from(shortageReasons.get(row.maVT) || []).join("; ") || "Thiếu cây cho cụm đề xuất",
    }));

  const tongCayDuKienXuat = cumDeXuat.reduce((s, c) => s + c.tongCayCan, 0);
  const tongCayThieu = goiYNhuomBu.reduce((s, g) => s + g.canNhuomThemCay, 0);
  const soMauDuLeSauChia = doiSoatTon.filter((d) => d.duLeCay).length;

  if (tongCayThieu > 0) {
    canhBaoChung.push(`Tổng cộng thiếu ${tongCayThieu} cây (${tongCayThieu * config.kgMoiCay} kg) ở ${goiYNhuomBu.length} mã vải — cần nhuộm bù trước khi cắt đủ bộ.`);
  }
  if (soMauDuLeSauChia > 0) {
    canhBaoChung.push(`Có ${soMauDuLeSauChia} mã vải dự kiến còn dư lẻ (1-${config.soMaHangMoiCum - 1} cây) sau chia cụm.`);
  }

  return {
    config,
    cumDeXuat,
    bangKeHoachSanXuat,
    doiSoatTon,
    goiYNhuomBu,
    canhBaoChung,
    tomTat: {
      tongCumAo: config.soCumAo,
      tongCumBo: config.soCumBo,
      tongMaHang: (config.soCumAo + config.soCumBo) * config.soMaHangMoiCum,
      tongCayDuKienXuat,
      tongKgDuKienXuat: tongCayDuKienXuat * config.kgMoiCay,
      tongCayThieu,
      soMauDuLeSauChia,
      soMauLoaiTru: excludedSet.size,
    },
  };
}
