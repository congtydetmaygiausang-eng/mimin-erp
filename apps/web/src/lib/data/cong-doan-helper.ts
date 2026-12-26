// ============================================
// Helper dùng chung cho các trang công đoạn sản xuất
// (Cắt -> May -> In/Thêu -> QC -> Khuy nút -> Ủi -> Đóng gói -> Hoàn thiện)
// 2026-08-18 - Đợt 3 của rà soát hệ thống
// ============================================
//
// Trước đây mỗi trang công đoạn tự lặp lại đoạn:
//
//     if (chiTietMau.length > 0) { cộng dồn soLuongDat / soLuongLoi }
//     else { slDat = pc.soLuong || lc.tongSL; slLoi = 0; }
//
// Nhánh "else" là chỗ hỏng: công nhân không bấm vào card màu để khai báo thì
// công đoạn tự cho là ĐẠT 100%, LỖI 0 - lấy nguyên số lượng cắt ban đầu chạy
// thẳng tới đóng gói. Hao hụt thật không bao giờ được ghi nhận, và số nhập kho
// thành phẩm nhiều hơn hàng thật.
//
// Ngoài ra không có chỗ nào chặn "số đạt khâu sau > số đạt khâu trước", nên gõ
// nhầm ở đóng gói có thể nhập kho nhiều hơn số đã cắt ra.

import type { LenhCat, CongDoanItem } from "./lenh-cat-store";
import {
  getInTheuTarget,
  getMayComponent,
  getUiComponent,
  isCuttingStage,
  isInTheuStage,
  isMayStage,
  isNhapKhoStage,
  isQCStage,
  isUiStage,
  productionStageRank,
} from "../production-stage-order";

export type ChiTietMauCongDoan = NonNullable<CongDoanItem["chiTietMau"]>[number];

export interface KetQuaKhaiBao {
  slDat: number;
  slLoi: number;
  /** Đã có khai báo chi tiết theo màu chưa */
  daKhaiBao: boolean;
}

/** Cộng dồn số đạt / số lỗi từ khai báo theo màu của 1 công đoạn. */
export function tongKhaiBao(pc: any): KetQuaKhaiBao {
  const ds: any[] = Array.isArray(pc?.chiTietMau) ? pc.chiTietMau : [];
  if (ds.length === 0) return { slDat: 0, slLoi: 0, daKhaiBao: false };
  let slDat = 0;
  let slLoi = 0;
  for (const m of ds) {
    slDat += Number(m?.soLuongDat) || 0;
    slLoi += Number(m?.soLuongLoi) || 0;
  }
  return { slDat, slLoi, daKhaiBao: true };
}

/** Sắp xếp danh sách công đoạn theo đúng thứ tự quy trình 10 bước. */
export function sortPhanCongTheoQuyTrinh(phanCong: CongDoanItem[] = []): CongDoanItem[] {
  return [...phanCong].sort((a, b) => productionStageRank(a) - productionStageRank(b));
}

/**
 * Tính số lượng Đạt thực tế của 1 công đoạn từ `chiTietMau` (ưu tiên),
 * fallback `tyLeSizeChiTiet` nếu là khâu Cắt, hoặc `soLuongDatCuoi` / `soLuongHoanThanh` khi đã hoàn thành.
 */
export function soLuongDatCuaCongDoan(lc: LenhCat, stage: any): number | null {
  if (!stage) return null;
  const kb = tongKhaiBao(stage);
  if (kb.daKhaiBao) return kb.slDat;

  if (isCuttingStage(stage)) {
    const sizeTotal = (lc?.dsMau || []).reduce((sum, mau) => {
      const sizes = mau.tyLeSizeChiTiet?.[stage.id];
      if (!sizes || sizes.length === 0) return sum;
      return sum + sizes.reduce((s, item) => s + (Number(item?.sl) || 0), 0);
    }, 0);
    if (sizeTotal > 0) return sizeTotal;
  }

  if (stage.trangThaiCD === "hoan_thanh") {
    if (typeof stage.soLuongDatCuoi === "number" && stage.soLuongDatCuoi > 0) return stage.soLuongDatCuoi;
    if (typeof stage.soLuongHoanThanh === "number" && stage.soLuongHoanThanh > 0) return stage.soLuongHoanThanh;
  }
  return null;
}

/**
 * Tất cả công đoạn thuộc nhóm khâu (rank) liền trước khâu hiện tại.
 * Ví dụ: với QC -> trả về [May áo, May quần]; với May -> trả về [In, Thêu] (hoặc [Cắt]).
 */
export function congDoanTienQuyet(lc: LenhCat, pc: any): CongDoanItem[] {
  const ds = (lc?.phanCong || []).filter((item) => !isNhapKhoStage(item));
  const currentRank = productionStageRank(pc || { id: "", tenCongDoan: "" });

  if (currentRank !== 99 && currentRank > 0) {
    const lowerStages = ds.filter((item) => {
      const r = productionStageRank(item);
      return r !== 99 && r < currentRank && item.id !== pc?.id;
    });
    if (lowerStages.length === 0) return [];
    const prevRank = Math.max(...lowerStages.map((item) => productionStageRank(item)));

    // Với Hàng Bộ ở khâu May (rank 2) ngay sau In/Thêu (rank 1):
    // Nếu In/Thêu chỉ làm phần "ao" (in_theu_ao) thì chỉ chặn May áo — May quần đi thẳng từ Cắt (rank 0).
    // Tương tự nếu In/Thêu chỉ làm phần "quan" (in_theu_quan) thì May áo đi thẳng từ Cắt.
    if (currentRank === 2 && prevRank === 1 && isMayStage(pc) && laHangBo(lc)) {
      const mayComp = getMayComponent(pc);
      if (mayComp === "ao" || mayComp === "quan") {
        const prevInTheu = lowerStages.filter((item) => productionStageRank(item) === 1);
        const matchingInTheu = prevInTheu.filter((item) => {
          const target = getInTheuTarget(item);
          return target === "bo" || target === mayComp;
        });
        if (matchingInTheu.length > 0) return matchingInTheu;

        const beforeInTheu = lowerStages.filter((item) => productionStageRank(item) < 1);
        if (beforeInTheu.length === 0) return [];
        const fallbackRank = Math.max(...beforeInTheu.map((item) => productionStageRank(item)));
        return beforeInTheu.filter((item) => productionStageRank(item) === fallbackRank);
      }
    }

    // Với Hàng Bộ ở khâu Ủi (rank 5) tách riêng Ủi áo & Ủi quần:
    // Sau khi QC hoàn tất (hoặc không qua Khuy nút), Ủi áo nhận đúng số liệu Áo (từ May áo nếu có)
    // và Ủi quần nhận đúng số liệu Quần (từ May quần nếu có), fallback về QC.
    if (currentRank === 5 && prevRank === 3 && isUiStage(pc) && laHangBo(lc)) {
      const uiComp = getUiComponent(pc);
      if (uiComp === "ao" || uiComp === "quan") {
        const qcStages = lowerStages.filter((item) => productionStageRank(item) === 3);
        const qcDone = qcStages.every((q) => q.trangThaiCD === "hoan_thanh");
        const matchingMay = lowerStages.find(
          (item) => isMayStage(item) && getMayComponent(item) === uiComp
        );
        const hasMayData = Boolean(
          matchingMay &&
            ((Array.isArray(matchingMay.chiTietMau) && matchingMay.chiTietMau.length > 0) ||
              (lc?.dsMau || []).some((m) => (m?.tyLeSizeChiTiet?.[matchingMay.id]?.length || 0) > 0))
        );
        if (qcDone && matchingMay && hasMayData) {
          return [matchingMay];
        }
        if (qcStages.length > 0) return qcStages;
      }
    }

    return lowerStages.filter((item) => productionStageRank(item) === prevRank);
  }

  const idx = ds.findIndex((x: any) => x.id === pc?.id);
  if (idx <= 0) return [];
  return [ds[idx - 1]];
}

/**
 * Công đoạn liền trước (đại diện — ưu tiên nhánh có SL đạt thấp nhất để báo đúng nút thắt).
 */
export function congDoanTruoc(lc: LenhCat, pc: any): CongDoanItem | undefined {
  const candidates = congDoanTienQuyet(lc, pc);
  if (candidates.length === 0) return undefined;

  let bottleneck = candidates[0];
  let minVal = soLuongDatCuaCongDoan(lc, bottleneck);
  for (let i = 1; i < candidates.length; i++) {
    const val = soLuongDatCuaCongDoan(lc, candidates[i]);
    if (val !== null && (minVal === null || val < minVal)) {
      minVal = val;
      bottleneck = candidates[i];
    }
  }
  return bottleneck;
}

/**
 * Trần số lượng tối đa được phép khai ở công đoạn này = MIN(số ĐẠT của các nhánh thuộc khâu liền trước).
 * Nếu tất cả khâu trước đều chưa khai báo thì trả về null.
 */
export function tranSoLuong(lc: LenhCat, pc: any): number | null {
  const candidates = congDoanTienQuyet(lc, pc);
  if (candidates.length === 0) return null; // khâu đầu tiên (Cắt)

  const declaredValues = candidates
    .map((stage) => soLuongDatCuaCongDoan(lc, stage))
    .filter((v): v is number => v !== null);

  if (declaredValues.length === 0) return null;
  return Math.min(...declaredValues);
}

/** Lệnh cắt có khai màu thật hay không (để biết có bắt buộc khai theo màu không). */
export function coMauThat(lc: LenhCat): boolean {
  const ds = lc?.dsMau || [];
  return ds.length > 0 && ds.some((m: any) => m?.ten);
}

/** Lệnh cắt là hàng Bộ (áo + quần) hay chỉ Áo/Phụ kiện đơn lẻ. */
export function laHangBo(lc: LenhCat): boolean {
  if ((lc?.loaiSP || "").toLowerCase().startsWith("bo")) return true;
  const mayAo = timCongDoan(lc, "mayao");
  const mayQuan = timCongDoan(lc, "mayquan");
  return Boolean(mayAo && mayQuan);
}

function timCongDoan(lc: LenhCat, tuKhoa: string): CongDoanItem | undefined {
  return (lc?.phanCong || []).find((pc: any) => {
    const id = (pc.id || "").toLowerCase().replace(/_/g, "");
    const ten = (pc.tenCongDoan || "").toLowerCase();
    return id.includes(tuKhoa) || ten.includes(tuKhoa === "mayao" ? "may áo" : "may quần");
  });
}

export interface KetQuaKhopBo {
  ok: boolean;
  loi?: string;
}

// ============================================
// GHÉP ÁO + QUẦN THEO SIZE (2026-08-22 - thay cho cách so TỔNG cũ)
// ============================================
//
// Trước đây "khớp bộ" chỉ so TỔNG SL đạt của May áo với TỔNG SL đạt của May
// quần trên toàn lệnh cắt - sai theo 2 cách: (1) không phân biệt màu, (2)
// không phân biệt size. 2 màu/size có thể lệch bù trừ cho nhau khiến tổng
// bằng nhau dù thực tế không ghép đủ ở từng size. Hàm dưới đây tính đúng
// nghiệp vụ: ghép theo TỪNG SIZE của TỪNG MÀU = MIN(Áo đạt, Quần đạt), phần
// dư mỗi bên được giữ lại làm bằng chứng (Áo dư / Quần dư).

export interface GhepSizeResult {
  ghepSizes: { size: string; sl: number }[];
  aoDuSizes: { size: string; sl: number }[];
  quanDuSizes: { size: string; sl: number }[];
  tongGhep: number;
  /** true nếu tính được đúng theo từng size (có đủ dữ liệu size của cả 2 vế) */
  chinhXacTheoSize: boolean;
}

/** Ghép Áo + Quần theo từng size cho 1 màu = MIN(Áo đạt, Quần đạt) mỗi size. */
export function ghepAoQuanTheoSize(
  aoSizes: { size: string; sl: number }[] | undefined,
  quanSizes: { size: string; sl: number }[] | undefined,
): GhepSizeResult {
  const hasAo = Boolean(aoSizes && aoSizes.length > 0);
  const hasQuan = Boolean(quanSizes && quanSizes.length > 0);
  if (!hasAo || !hasQuan) {
    return { ghepSizes: [], aoDuSizes: [], quanDuSizes: [], tongGhep: 0, chinhXacTheoSize: false };
  }

  const aoMap = new Map((aoSizes || []).map((s) => [(s.size || "").trim().toUpperCase(), Number(s.sl) || 0]));
  const quanMap = new Map((quanSizes || []).map((s) => [(s.size || "").trim().toUpperCase(), Number(s.sl) || 0]));
  const allSizes = Array.from(new Set([...aoMap.keys(), ...quanMap.keys()]));

  const ghepSizes: { size: string; sl: number }[] = [];
  const aoDuSizes: { size: string; sl: number }[] = [];
  const quanDuSizes: { size: string; sl: number }[] = [];
  let tongGhep = 0;

  for (const size of allSizes) {
    const ao = aoMap.get(size) || 0;
    const quan = quanMap.get(size) || 0;
    const ghep = Math.min(ao, quan);
    ghepSizes.push({ size, sl: ghep });
    tongGhep += ghep;
    if (ao > ghep) aoDuSizes.push({ size, sl: ao - ghep });
    if (quan > ghep) quanDuSizes.push({ size, sl: quan - ghep });
  }

  return { ghepSizes, aoDuSizes, quanDuSizes, tongGhep, chinhXacTheoSize: true };
}

/**
 * Với hàng Bộ (áo + quần), May áo và May quần là 2 khâu TÁCH RIÊNG trong cùng 1
 * lệnh cắt. Việc kiểm tra "không vượt khâu liền trước" (tranSoLuong) chỉ so với
 * ĐÚNG 1 khâu ngay trước đó trong mảng phanCong - nếu quy trình là
 * ...May áo -> May quần -> Khuy nút -> Ủi..., khâu Khuy nút/Ủi chỉ bị so với
 * May quần, không hề biết May áo có làm ĐỦ số tương ứng hay chưa. Hàng có thể
 * bị đóng gói/ủi thiếu áo hoặc thiếu quần mà hệ thống không phát hiện.
 *
 * Hàm này so khớp số ĐẠT của May áo và May quần khi CẢ HAI đã khai báo - dùng
 * cho các khâu SAU khi cả áo và quần đã gộp lại (Khuy nút, Ủi, Đóng gói...).
 */
export function kiemTraKhopBo(lc: LenhCat, pc: any): KetQuaKhopBo {
  if (!laHangBo(lc)) return { ok: true };

  const mayAo = timCongDoan(lc, "mayao");
  const mayQuan = timCongDoan(lc, "mayquan");
  if (!mayAo || !mayQuan) return { ok: true }; // lệnh cắt không tách riêng 2 khâu này

  // Đang đứng ở các khâu từ Cắt đến QC (rank <= 3: Cắt, In/Thêu, May áo/quần, QC)
  // thì chưa chặn lệch Áo-Quần - vì chính bước QC là nơi Ghép Bộ và xử lý phần dư.
  if (productionStageRank(pc) <= 3) {
    return { ok: true };
  }

  const idHienTai = (pc?.id || "").toLowerCase();
  if (idHienTai === (mayAo.id || "").toLowerCase() || idHienTai === (mayQuan.id || "").toLowerCase()) {
    return { ok: true };
  }

  // Sau khi QC đã Ghép Bộ xong (khâu "qc" hoàn thành), số ghép đúng theo từng
  // size đã được chốt (xem ghepAoQuanTheoSize) - Áo và Quần có thể lệch nhau
  // tự nhiên (phần dư đã ghi nhận riêng), không còn ý nghĩa so lại tổng Áo với
  // tổng Quần ở các khâu sau nữa. Chỉ áp dụng chốt "khớp bộ" kiểu cũ khi lệnh
  // cắt CHƯA có khâu QC hoặc QC chưa hoàn thành.
  const qcPC = (lc?.phanCong || []).find((p: any) => isQCStage(p));
  if (qcPC && qcPC.trangThaiCD === "hoan_thanh") {
    return { ok: true };
  }

  const kqAo = tongKhaiBao(mayAo);
  const kqQuan = tongKhaiBao(mayQuan);
  if (!kqAo.daKhaiBao || !kqQuan.daKhaiBao) {
    return {
      ok: false,
      loi: `Hàng Bộ cần cả May áo và May quần đều đã khai báo số lượng trước khi qua "${pc?.tenCongDoan || "khâu này"}". Hiện ${!kqAo.daKhaiBao ? "May áo" : "May quần"} chưa khai báo.`,
    };
  }
  if (kqAo.slDat !== kqQuan.slDat) {
    return {
      ok: false,
      loi: `Chưa đủ bộ: May áo đạt ${kqAo.slDat.toLocaleString("vi-VN")} nhưng May quần đạt ${kqQuan.slDat.toLocaleString("vi-VN")}. Cần khớp số nhau mới chuyển "${pc?.tenCongDoan || "khâu tiếp theo"}" được (thiếu ${Math.abs(kqAo.slDat - kqQuan.slDat).toLocaleString("vi-VN")} ở bên ${kqAo.slDat < kqQuan.slDat ? "áo" : "quần"}).`,
    };
  }
  return { ok: true };
}

export interface KetQuaKiemTra {
  ok: boolean;
  /** Lý do không cho hoàn thành (hiển thị cho người dùng) */
  loi?: string;
  slDat: number;
  slLoi: number;
}

/**
 * Tạo danh sách chiTietMau chuẩn từ tyLeSizeChiTiet của 1 công đoạn (thường là Tổ Cắt).
 * Giúp đồng bộ Single Source of Truth từ TyLeSizeModal xuống chuỗi công đoạn sau.
 */
export function buildChiTietMauFromSizes(lc: LenhCat, pcId?: string): ChiTietMauCongDoan[] {
  const stageId = pcId || "cat";
  const dsMau = Array.isArray(lc?.dsMau) ? lc.dsMau : [];
  if (dsMau.length === 0) return [];

  const result: ChiTietMauCongDoan[] = [];
  for (const m of dsMau) {
    const sizes = m?.tyLeSizeChiTiet?.[stageId];
    const catSizes = m?.tyLeSizeChiTiet?.["cat"];
    const sumStage = Array.isArray(sizes) ? sizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0) : 0;
    const sumCat = Array.isArray(catSizes) ? catSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0) : 0;
    if (sumStage > 0 || sumCat > 0) {
      result.push({
        mau: m.ten || "Màu",
        soLuongNhan: sumCat > 0 ? sumCat : sumStage,
        soLuongDat: sumStage,
        soLuongLoi: 0,
      });
    }
  }
  return result;
}

function distributeByProportion(weights: number[], total: number): number[] {
  const cleanTotal = Math.max(0, Math.round(total));
  if (weights.length === 0) return [];
  if (cleanTotal === 0) return weights.map(() => 0);

  const weightSum = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (weightSum <= 0) {
    const base = Math.floor(cleanTotal / weights.length);
    const rem = cleanTotal - base * weights.length;
    return weights.map((_, idx) => base + (idx < rem ? 1 : 0));
  }

  const exact = weights.map((w) => (Math.max(0, w) / weightSum) * cleanTotal);
  const floored = exact.map((v) => Math.floor(v));
  let remainder = cleanTotal - floored.reduce((s, v) => s + v, 0);

  const byFraction = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < byFraction.length && remainder > 0; i++) {
    floored[byFraction[i].idx] += 1;
    remainder -= 1;
  }
  return floored;
}

/**
 * Chia lại chiTietMau theo đúng tổng Đạt/Lỗi thực tế (dùng khi QC chốt một phần hoặc ghép bộ).
 * Đảm bảo tổng soLuongDat === targetDat và tổng soLuongLoi === targetLoi.
 */
export function scaleChiTietMauByTarget(
  chiTietMau: ChiTietMauCongDoan[] | undefined,
  targetDat: number,
  targetLoi = 0,
  dsMauFallback?: LenhCat["dsMau"]
): ChiTietMauCongDoan[] {
  const cleanDat = Math.max(0, Math.round(targetDat));
  const cleanLoi = Math.max(0, Math.round(targetLoi));
  const source: ChiTietMauCongDoan[] =
    Array.isArray(chiTietMau) && chiTietMau.length > 0
      ? chiTietMau
      : Array.isArray(dsMauFallback) && dsMauFallback.length > 0
        ? dsMauFallback.map((m) => ({
            mau: m.ten || "Màu",
            soLuongNhan: Number(m.slDuKien) || Number(m.slThucTe) || 0,
            soLuongDat: Number(m.slDuKien) || Number(m.slThucTe) || 0,
            soLuongLoi: 0,
          }))
        : [];

  if (source.length === 0) {
    if (cleanDat + cleanLoi === 0) return [];
    return [
      {
        mau: "Chung",
        soLuongNhan: cleanDat + cleanLoi,
        soLuongDat: cleanDat,
        soLuongLoi: cleanLoi,
      },
    ];
  }

  const currentDat = source.reduce((s, m) => s + (Number(m?.soLuongDat) || 0), 0);
  const currentLoi = source.reduce((s, m) => s + (Number(m?.soLuongLoi) || 0), 0);
  if (currentDat === cleanDat && currentLoi === cleanLoi) {
    return source.map((m) => ({
      ...m,
      soLuongNhan: Number(m.soLuongNhan) || ((Number(m.soLuongDat) || 0) + (Number(m.soLuongLoi) || 0)),
      soLuongDat: Number(m.soLuongDat) || 0,
      soLuongLoi: Number(m.soLuongLoi) || 0,
    }));
  }

  const weights = source.map(
    (m) => (Number(m?.soLuongDat) || 0) || (Number(m?.soLuongNhan) || 0) || 1
  );
  const datParts = distributeByProportion(weights, cleanDat);
  const loiParts = distributeByProportion(weights, cleanLoi);

  return source.map((m, idx) => ({
    ...m,
    soLuongNhan: datParts[idx] + loiParts[idx],
    soLuongDat: datParts[idx],
    soLuongLoi: loiParts[idx],
  }));
}

/**
 * Kiểm tra công đoạn hiện tại đã được mở khóa từ các khâu liền trước theo đúng thứ tự quy trình chưa.
 * Hỗ trợ nhiều nhánh song song cùng rank (vd: In + Thêu, May áo + May quần) và bỏ qua khâu không tồn tại trong lệnh.
 */
export function sanSangChoCongDoan(lc: LenhCat, pc: any): boolean {
  const rank = productionStageRank(pc);
  if (rank <= 0) return true;
  if (
    pc?.trangThaiCD === "dang_lam" ||
    pc?.trangThaiCD === "cho_qc" ||
    pc?.trangThaiCD === "co_loi"
  ) {
    return true;
  }
  const prereqs = congDoanTienQuyet(lc, pc);
  if (prereqs.length === 0) return true;
  return prereqs.every((p: any) => p?.trangThaiCD === "hoan_thanh");
}

export interface CongDoanKeTiepResult {
  stages: CongDoanItem[];
  label: string;
  isLastBeforeHoanThien: boolean;
}

/**
 * Tìm khâu công đoạn kế tiếp thực sự CÓ TRONG lệnh cắt (bỏ qua placeholder Nhập kho).
 * Ví dụ: từ Tổ Cắt -> nếu lệnh cắt có In/Thêu thì trả về "In / Thêu", nếu không có thì trả về "May áo / May quần".
 */
export function congDoanKeTiep(lc: LenhCat, pc: any): CongDoanKeTiepResult {
  const ds = sortPhanCongTheoQuyTrinh((lc?.phanCong || []).filter((item: any) => !isNhapKhoStage(item)));
  const currentRank = productionStageRank(pc || { id: "", tenCongDoan: "" });

  if (currentRank !== 99) {
    // Tìm các khâu kế tiếp phụ thuộc trực tiếp vào khâu hiện tại (hỗ trợ Set Bộ rẽ nhánh Áo/Quần)
    const directDownstream = ds.filter((item) => {
      const r = productionStageRank(item);
      if (r === 99 || r <= currentRank || item.id === pc?.id) return false;
      return congDoanTienQuyet(lc, item).some((req) => req.id === pc?.id);
    });
    if (directDownstream.length > 0) {
      const label = directDownstream.map((s) => s.tenCongDoan || s.id).join(" / ");
      return { stages: directDownstream, label, isLastBeforeHoanThien: false };
    }

    const higherStages = ds.filter((item) => {
      const r = productionStageRank(item);
      return r !== 99 && r > currentRank && item.id !== pc?.id;
    });
    if (higherStages.length > 0) {
      const nextRank = Math.min(...higherStages.map((item) => productionStageRank(item)));
      const stages = higherStages.filter((item) => productionStageRank(item) === nextRank);
      const label = stages.map((s) => s.tenCongDoan || s.id).join(" / ");
      return { stages, label, isLastBeforeHoanThien: false };
    }
  } else {
    const idx = ds.findIndex((x: any) => x.id === pc?.id);
    if (idx >= 0 && idx + 1 < ds.length) {
      const next = ds[idx + 1];
      return { stages: [next], label: next.tenCongDoan || next.id, isLastBeforeHoanThien: false };
    }
  }

  return {
    stages: [],
    label: "Hoàn Thiện / Nhập kho",
    isLastBeforeHoanThien: true,
  };
}

export interface KetQuaChuyenKhauTheoMau {
  ok: boolean;
  loi?: string;
  daNhapDuMau: boolean;
  soMauDaNhap: number;
  tongSoMau: number;
  mauChuaNhap: string[];
  slNhan: number;
  slDat: number;
  slLoi: number;
  chiTietMauDayDu: ChiTietMauCongDoan[];
}

/**
 * Tổng hợp SL Đạt / Lỗi theo TẤT CẢ các màu cho 1 công đoạn để chuẩn bị chuyển khâu.
 * - Nếu màu đã nhập Đạt < Nhận -> tự động ghi nhận phần thiếu vào soLuongLoi của màu & khâu đó.
 * - Nếu còn màu chưa nhập -> liệt kê trong mauChuaNhap và tính sẵn chiTietMauDayDu để
 *   khi người dùng xác nhận "ghi nhận lỗi và chuyển khâu", phần chưa nhập sẽ được ghi thành Lỗi.
 */
export function tongHopChuyenKhauTheoMau(lc: LenhCat, pc: any): KetQuaChuyenKhauTheoMau {
  const dsMau = Array.isArray(lc?.dsMau) ? lc.dsMau : [];
  const hasColors = coMauThat(lc);

  if (!hasColors) {
    const slNhan = Number(pc?.soLuong) || Number(lc?.tongSLThucTe) || Number(lc?.tongSL) || 0;
    const kb = tongKhaiBao(pc);
    const slDat = kb.daKhaiBao ? kb.slDat : slNhan;
    const slLoi = kb.daKhaiBao ? kb.slLoi : 0;
    return {
      ok: slDat + slLoi > 0,
      loi: slDat + slLoi === 0 ? "Số lượng của công đoạn đang bằng 0." : undefined,
      daNhapDuMau: true,
      soMauDaNhap: 0,
      tongSoMau: 0,
      mauChuaNhap: [],
      slNhan,
      slDat,
      slLoi,
      chiTietMauDayDu: pc?.chiTietMau || [],
    };
  }

  const prereqStages = congDoanTienQuyet(lc, pc);
  const existingList: Array<ChiTietMauCongDoan & { mauIdx?: number }> = Array.isArray(pc?.chiTietMau) ? pc.chiTietMau : [];
  const findExistingCT = (idx: number, tenMau: string) =>
    existingList.find((c) => typeof c.mauIdx === "number" && c.mauIdx === idx) ||
    existingList.find((c) => typeof c.mauIdx !== "number" && c.mau === tenMau);
  const nameCounts = new Map<string, number>();
  for (const m of dsMau) {
    const k = m.ten || "Màu";
    nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
  }

  const mauChuaNhap: string[] = [];
  const chiTietMauDayDu: ChiTietMauCongDoan[] = [];
  const enteredIndexes = new Set<number>();
  let tongNhan = 0;
  let tongDat = 0;
  let tongLoi = 0;

  for (let idx = 0; idx < dsMau.length; idx++) {
    const mau = dsMau[idx];
    const tenMau = mau.ten || "Màu";
    const hasDuplicateName = (nameCounts.get(tenMau) || 0) > 1;
    const ct = findExistingCT(idx, tenMau);
    const sizes = mau.tyLeSizeChiTiet?.[pc?.id || ""];
    const sumSizes = Array.isArray(sizes) ? sizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0) : 0;
    const daNhapMau = Boolean(ct) || (isCuttingStage(pc) && sumSizes > 0);

    // Xác định SL Nhận của màu ở khâu hiện tại
    let slNhanMau = ct ? Number(ct.soLuongNhan) || 0 : 0;
    if (slNhanMau <= 0) {
      if (isCuttingStage(pc)) {
        const plannedSizesSum = Array.isArray(mau.phanBoSize)
          ? mau.phanBoSize.reduce((s, r) => s + (Number(r?.sl) || 0), 0)
          : 0;
        slNhanMau = plannedSizesSum || Number(mau.slDuKien) || 0;
      } else if (prereqStages.length > 0) {
        const prevCounts = prereqStages.map((prev) => {
          const prevList = (prev.chiTietMau || []) as Array<ChiTietMauCongDoan & { mauIdx?: number }>;
          const prevCt =
            prevList.find((c) => typeof c.mauIdx === "number" && c.mauIdx === idx) ||
            prevList.find((c) => typeof c.mauIdx !== "number" && c.mau === tenMau);
          if (prevCt) return Number(prevCt.soLuongDat) || 0;
          const prevSizes = mau.tyLeSizeChiTiet?.[prev.id];
          if (prevSizes && prevSizes.length > 0) {
            return prevSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0);
          }
          return null;
        }).filter((n): n is number => n !== null);
        if (prevCounts.length > 0) {
          slNhanMau = Math.min(...prevCounts);
        }
      }
      if (slNhanMau <= 0) {
        const catSizes = mau.tyLeSizeChiTiet?.["cat"];
        const catSum = Array.isArray(catSizes) ? catSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0) : 0;
        slNhanMau = catSum || Number(mau.slThucTe) || Number(mau.slDuKien) || 0;
      }
    }

    if (daNhapMau) {
      enteredIndexes.add(idx);
      const slDatMau = ct ? Number(ct.soLuongDat) || 0 : sumSizes;
      const effNhan = Math.max(slNhanMau, slDatMau);
      const slLoiMau = ct
        ? Math.max(Number(ct.soLuongLoi) || 0, Math.max(0, effNhan - slDatMau))
        : Math.max(0, effNhan - slDatMau);
      tongNhan += effNhan;
      tongDat += slDatMau;
      tongLoi += slLoiMau;
      chiTietMauDayDu.push({
        mau: tenMau,
        ...(hasDuplicateName || ct?.mauIdx !== undefined ? { mauIdx: idx } : {}),
        soLuongNhan: effNhan,
        soLuongDat: slDatMau,
        soLuongLoi: slLoiMau,
      });
    } else {
      mauChuaNhap.push(tenMau);
      tongNhan += slNhanMau;
      tongLoi += slNhanMau;
      chiTietMauDayDu.push({
        mau: tenMau,
        ...(hasDuplicateName ? { mauIdx: idx } : {}),
        soLuongNhan: slNhanMau,
        soLuongDat: 0,
        soLuongLoi: slNhanMau,
      });
    }
  }

  const soMauDaNhap = dsMau.length - mauChuaNhap.length;
  const daNhapDuMau = mauChuaNhap.length === 0;
  const tran = tranSoLuong(lc, pc);
  const enteredSum = chiTietMauDayDu
    .filter((_, idx) => enteredIndexes.has(idx))
    .reduce((s, c) => s + c.soLuongDat + c.soLuongLoi, 0);

  if (tran !== null && enteredSum > tran) {
    const truoc = congDoanTruoc(lc, pc);
    return {
      ok: false,
      loi: `Tổng số khai báo (${enteredSum.toLocaleString("vi-VN")}) vượt quá số đạt của khâu trước "${truoc?.tenCongDoan || "?"}" (${tran.toLocaleString("vi-VN")}).`,
      daNhapDuMau,
      soMauDaNhap,
      tongSoMau: dsMau.length,
      mauChuaNhap,
      slNhan: tongNhan,
      slDat: tongDat,
      slLoi: tongLoi,
      chiTietMauDayDu,
    };
  }

  const khopBo = kiemTraKhopBo(lc, { ...pc, chiTietMau: chiTietMauDayDu });
  if (!khopBo.ok) {
    return {
      ok: false,
      loi: khopBo.loi,
      daNhapDuMau,
      soMauDaNhap,
      tongSoMau: dsMau.length,
      mauChuaNhap,
      slNhan: tongNhan,
      slDat: tongDat,
      slLoi: tongLoi,
      chiTietMauDayDu,
    };
  }

  return {
    ok: tongDat > 0 || tongLoi > 0,
    loi: tongDat === 0 && tongLoi === 0 ? "Vui lòng nhập số lượng trước khi chuyển khâu." : undefined,
    daNhapDuMau,
    soMauDaNhap,
    tongSoMau: dsMau.length,
    mauChuaNhap,
    slNhan: tongNhan,
    slDat: tongDat,
    slLoi: tongLoi,
    chiTietMauDayDu,
  };
}

/**
 * Kiểm tra trước khi cho phép bấm "Hoàn thành" 1 công đoạn.
 *
 * - Bắt buộc khai báo số đạt/lỗi theo màu (nếu lệnh cắt có màu; riêng Tổ Cắt chấp nhận lấy từ tyLeSizeChiTiet nếu đã nhập size).
 * - Chặn số đạt + lỗi vượt quá số đạt của khâu liền trước (theo rank).
 */
export function kiemTraTruocHoanThanh(lc: LenhCat, pc: any): KetQuaKiemTra {
  let { slDat, slLoi, daKhaiBao } = tongKhaiBao(pc);

  if (!daKhaiBao && isCuttingStage(pc)) {
    const derived = buildChiTietMauFromSizes(lc, pc?.id || "cat");
    if (derived.length > 0) {
      slDat = derived.reduce((s, m) => s + (Number(m.soLuongDat) || 0), 0);
      slLoi = 0;
      daKhaiBao = true;
    }
  }

  if (!daKhaiBao) {
    if (coMauThat(lc)) {
      return {
        ok: false,
        loi: "Chưa khai báo số lượng đạt/lỗi theo màu. Bấm vào từng card màu để khai báo trước khi hoàn thành công đoạn.",
        slDat: 0,
        slLoi: 0,
      };
    }
    // Lệnh cắt không có màu -> chấp nhận lấy số lượng giao cho công đoạn
    const slFallback = Number(pc?.soLuong) || Number(lc?.tongSL) || 0;
    return { ok: true, slDat: slFallback, slLoi: 0 };
  }

  if (slDat + slLoi === 0) {
    return {
      ok: false,
      loi: "Số lượng đạt và lỗi đều bằng 0. Vui lòng khai báo lại số lượng thực tế.",
      slDat,
      slLoi,
    };
  }

  const tran = tranSoLuong(lc, pc);
  if (tran !== null && slDat + slLoi > tran) {
    const truoc = congDoanTruoc(lc, pc);
    return {
      ok: false,
      loi: `Tổng số khai báo (${(slDat + slLoi).toLocaleString("vi-VN")}) vượt quá số đạt của khâu trước "${truoc?.tenCongDoan || "?"}" (${tran.toLocaleString("vi-VN")}). Vui lòng kiểm tra lại.`,
      slDat,
      slLoi,
    };
  }

  const khopBo = kiemTraKhopBo(lc, pc);
  if (!khopBo.ok) {
    return { ok: false, loi: khopBo.loi, slDat, slLoi };
  }

  return { ok: true, slDat, slLoi };
}

export interface TongKetCuoiLenhCat {
  catThucTe: number;
  tongDat: number;
  tongLoiCacKhau: number;
  haoHutThucTe: number;
  tiLeDatPct: number;
  finalStage?: CongDoanItem;
  daHoanThanhCuoi: boolean;
}

/**
 * Tính số liệu tổng kết chính xác xuyên suốt 10 bước (cho Hoàn Thiện & Đối Soát).
 * - Lấy Cắt thực tế từ khâu Tổ Cắt (fallback tongSLThucTe -> tongSL).
 * - Lấy Số Đạt cuối từ công đoạn cao nhất theo rank đã hoàn thành/khai báo (bỏ qua placeholder Nhập kho).
 * - Nếu rank cao nhất có nhiều nhánh song song (vd May áo & May quần), lấy min để phản ánh đúng số bộ hoàn chỉnh.
 */
export function tinhTongKetCuoiLenhCat(lc: LenhCat): TongKetCuoiLenhCat {
  const ds = sortPhanCongTheoQuyTrinh((lc?.phanCong || []).filter((p: any) => !isNhapKhoStage(p)));
  const catPC = ds.find((p) => isCuttingStage(p));
  const catFromStage = (catPC ? soLuongDatCuaCongDoan(lc, catPC) : 0) ?? 0;
  const catThucTe = catFromStage > 0 ? catFromStage : (Number(lc?.tongSLThucTe) || Number(lc?.tongSL) || 0);

  let tongLoiCacKhau = 0;
  for (const pc of ds) {
    const { slLoi, daKhaiBao } = tongKhaiBao(pc);
    if (daKhaiBao) {
      tongLoiCacKhau += slLoi;
    } else if (Number(pc?.soLuongLoi) > 0) {
      tongLoiCacKhau += Number(pc.soLuongLoi) || 0;
    }
  }

  const ranksDesc = Array.from(new Set(ds.map((p) => productionStageRank(p)))).sort((a, b) => b - a);
  let finalStage: CongDoanItem | undefined;
  let tongDat = 0;

  for (const r of ranksDesc) {
    const group = ds.filter((p) => productionStageRank(p) === r);
    const completedOrDeclared = group.filter((p) => {
      const { slDat } = tongKhaiBao(p);
      return p.trangThaiCD === "hoan_thanh" || slDat > 0 || Number(p.soLuongHoanThanh) > 0;
    });
    if (completedOrDeclared.length > 0) {
      const counts = completedOrDeclared.map((p) => soLuongDatCuaCongDoan(lc, p) ?? 0);
      tongDat = counts.length > 0 ? Math.min(...counts) : 0;
      finalStage = completedOrDeclared[completedOrDeclared.length - 1];
      break;
    }
  }

  if (!finalStage && lc?.trangThai === "HoanThanh") {
    tongDat = catThucTe;
  }

  const haoHutThucTe = finalStage ? Math.max(0, catThucTe - tongDat) : 0;
  const tiLeDatPct = catThucTe > 0 ? (tongDat / catThucTe) * 100 : 0;

  return {
    catThucTe,
    tongDat,
    tongLoiCacKhau,
    haoHutThucTe,
    tiLeDatPct,
    finalStage,
    daHoanThanhCuoi: Boolean(finalStage && finalStage.trangThaiCD === "hoan_thanh"),
  };
}

// ============================================
// TỔNG HỢP LỖI THEO LỆNH CẮT (cho quản lý)
// ============================================

export interface ThongKeLoiCongDoan {
  congDoanId: string;
  tenCongDoan: string;
  nguoiTen?: string;
  slDat: number;
  slLoi: number;
  /** % lỗi trên tổng nhận của khâu đó */
  tiLeLoi: number;
}

export interface ThongKeLoiLenhCat {
  maLenhCat: string;
  tenSP: string;
  tongSLCat: number;
  tongLoi: number;
  tiLeLoiChung: number;
  /** Khâu có số lỗi cao nhất */
  khauLoiNhieuNhat?: ThongKeLoiCongDoan;
  chiTiet: ThongKeLoiCongDoan[];
}

/** Tổng hợp hao hụt theo từng khâu của 1 lệnh cắt. */
export function thongKeLoiLenhCat(lc: LenhCat): ThongKeLoiLenhCat {
  const chiTiet: ThongKeLoiCongDoan[] = sortPhanCongTheoQuyTrinh(
    (lc?.phanCong || []).filter((p: any) => !isNhapKhoStage(p))
  )
    .map((pc: any) => {
      const { slDat, slLoi, daKhaiBao } = tongKhaiBao(pc);
      if (!daKhaiBao) return null;
      const tongNhan = slDat + slLoi;
      return {
        congDoanId: pc.id,
        tenCongDoan: pc.tenCongDoan,
        nguoiTen: pc.nguoiTen,
        slDat,
        slLoi,
        tiLeLoi: tongNhan > 0 ? (slLoi / tongNhan) * 100 : 0,
      } as ThongKeLoiCongDoan;
    })
    .filter((x): x is ThongKeLoiCongDoan => x !== null);

  const tongLoi = chiTiet.reduce((s, x) => s + x.slLoi, 0);
  const catPC = (lc?.phanCong || []).find((p: any) => isCuttingStage(p));
  const tongSLCat = (catPC ? soLuongDatCuaCongDoan(lc, catPC) : 0) || Number(lc?.tongSLThucTe) || Number(lc?.tongSL) || 0;
  const khauLoiNhieuNhat = chiTiet.length > 0
    ? chiTiet.reduce((max, x) => (x.slLoi > max.slLoi ? x : max), chiTiet[0])
    : undefined;

  return {
    maLenhCat: lc.id,
    tenSP: lc.tenSP,
    tongSLCat,
    tongLoi,
    tiLeLoiChung: tongSLCat > 0 ? (tongLoi / tongSLCat) * 100 : 0,
    khauLoiNhieuNhat: khauLoiNhieuNhat && khauLoiNhieuNhat.slLoi > 0 ? khauLoiNhieuNhat : undefined,
    chiTiet,
  };
}
