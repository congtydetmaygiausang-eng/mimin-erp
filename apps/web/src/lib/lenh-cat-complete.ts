import {
  congDoanTienQuyet,
  sanSangChoCongDoan,
  sortPhanCongTheoQuyTrinh,
} from "./data/cong-doan-helper";
import type {
  CatChiTiet,
  CongDoanItem,
  LenhCat,
  MauVai,
  TrangThaiCongDoan,
} from "./data/lenh-cat-store";
import { findColorEntryByIdxOrName } from "./in-theu-logic";
import {
  isCuttingStage,
  isInTheuStage,
  isMayStage,
  isNhapKhoStage,
  isQCStage,
} from "./production-stage-order";

function completeCatChiTiet(catChiTiet?: CatChiTiet): CatChiTiet | undefined {
  if (!catChiTiet) return undefined;
  return {
    nhanLieu: catChiTiet.nhanLieu === "khong_can" ? "khong_can" : "hoan_thanh",
    traiVai: catChiTiet.traiVai === "khong_can" ? "khong_can" : "hoan_thanh",
    catHang: catChiTiet.catHang === "khong_can" ? "khong_can" : "hoan_thanh",
    epNhan: catChiTiet.epNhan === "khong_can" ? "khong_can" : "hoan_thanh",
    epKeo: catChiTiet.epKeo === "khong_can" ? "khong_can" : "hoan_thanh",
  };
}

function reopenCatChiTiet(catChiTiet?: CatChiTiet): CatChiTiet | undefined {
  if (!catChiTiet) return undefined;
  return {
    nhanLieu: catChiTiet.nhanLieu === "khong_can" ? "khong_can" : "cho_lam",
    traiVai: catChiTiet.traiVai === "khong_can" ? "khong_can" : "cho_lam",
    catHang: catChiTiet.catHang === "khong_can" ? "khong_can" : "cho_lam",
    epNhan: catChiTiet.epNhan === "khong_can" ? "khong_can" : "cho_lam",
    epKeo: catChiTiet.epKeo === "khong_can" ? "khong_can" : "cho_lam",
  };
}

/**
 * Reset toàn bộ công đoạn và dữ liệu cắt/thực tế theo màu về trạng thái chưa làm (`cho_giao`),
 * dùng chung cho cả mở lại lệnh `HoanThanh -> Đang làm` lẫn đưa lệnh ở Tổ Cắt về `Chưa nhận việc`.
 */
export function buildResetStagesAndColorsFields(lc: LenhCat): {
  phanCong: CongDoanItem[];
  dsMau: MauVai[];
  tongSLThucTe: number;
  tongSLThucTeAo: number;
  tongSLThucTeQuan: number;
} {
  const phanCong = (Array.isArray(lc.phanCong) ? lc.phanCong : []).map((pc) => {
    const nextCatChiTiet = reopenCatChiTiet(pc.catChiTiet);
    return {
      ...pc,
      trangThaiCD: "cho_giao" as const,
      ngayNhanViec: undefined,
      ngayHoanThanh: undefined,
      soLuongHoanThanh: 0,
      soLuongDatCuoi: undefined,
      soLuongLoi: 0,
      soLuongSuaXong: undefined,
      soLuongPhePham: undefined,
      lyDoLoi: undefined,
      chiTietMau: [],
      lichSuQC: [],
      lichSuNhapSL: [],
      ...(nextCatChiTiet ? { catChiTiet: nextCatChiTiet } : {}),
    } as CongDoanItem;
  });

  const dsMau = (Array.isArray(lc.dsMau) ? lc.dsMau : []).map((mau) => {
    const { aoDuTheoSize: _aoDu, quanDuTheoSize: _quanDu, kgThucTe: _kg, ...restMau } = mau;
    return {
      ...restMau,
      slThucTe: 0,
      tyLeSizeChiTiet: {},
    };
  });

  return {
    phanCong,
    dsMau,
    tongSLThucTe: 0,
    tongSLThucTeAo: 0,
    tongSLThucTeQuan: 0,
  };
}

/**
 * Mở lại một lệnh cắt đang `HoanThanh` quay về trạng thái `DangCat` ("Đang làm"):
 * - Đưa toàn bộ các khâu trong `phanCong` về `cho_giao` và reset sản lượng/lỗi/chi tiết về `0`
 *   để cập nhật lại từng mã từ bước Chờ nhận việc ở Tổ Cắt và ẩn lệnh khỏi mục Hoàn thành ở mọi khâu.
 * - Reset `slThucTe`, `tyLeSizeChiTiet`, `tongSLThucTe` về `0` nhưng giữ nguyên định mức/kế hoạch `dsMau`.
 * - Đánh dấu `bangCOGS.vatTuDaChotTruocDo = true` (giữ nguyên `khoDaTru` & `phuLieuDaTru`) để
 *   TUYỆT ĐỐI không cộng trả tồn kho và không trừ thêm tồn kho gây lệch vật tư.
 */
export function buildReopenedOrderPatch(lc: LenhCat): Partial<LenhCat> {
  const resetFields = buildResetStagesAndColorsFields(lc);

  const nextBangCOGS = {
    ...(lc.bangCOGS || {
      tongTienVai: 0,
      tongTienPhuLieu: 0,
      giaCong1SP: 0,
      tongChiPhiCoDinh: 0,
      giaVonBinhQuan: 0,
    }),
    vatTuDaChotTruocDo: true,
  } as LenhCat["bangCOGS"];

  return {
    trangThai: "DangCat",
    ...resetFields,
    bangCOGS: nextBangCOGS,
  };
}

/**
 * Đánh dấu toàn bộ công đoạn hiện có của lệnh cắt sang `hoan_thanh` khi chốt Hoàn thành
 * từ tab Lệnh cắt (đồng bộ đến tận khâu Hoàn Thiện Tổng Hợp), đồng thời giữ nguyên
 * mọi số lượng thực tế, chi tiết màu và lịch sử QC đã ghi trước đó.
 */
export function buildCompletedPhanCong(
  lc: Pick<LenhCat, "phanCong">,
  today: string = new Date().toISOString().slice(0, 10)
): CongDoanItem[] {
  const list = Array.isArray(lc?.phanCong) ? lc.phanCong : [];
  return list.map((pc) => {
    const nextCatChiTiet = completeCatChiTiet(pc.catChiTiet);
    if (pc.trangThaiCD === "hoan_thanh") {
      return nextCatChiTiet
        ? { ...pc, catChiTiet: nextCatChiTiet, ngayHoanThanh: pc.ngayHoanThanh || today }
        : pc;
    }

    return {
      ...pc,
      trangThaiCD: "hoan_thanh" as const,
      ngayNhanViec: pc.ngayNhanViec || today,
      ngayHoanThanh: pc.ngayHoanThanh || today,
      ...(nextCatChiTiet ? { catChiTiet: nextCatChiTiet } : {}),
    };
  });
}

type SizeRow = { size: string; sl: number };
type ExtendedChiTietMau = {
  mau: string;
  mauIdx?: number;
  sizes?: SizeRow[];
  soLuongNhan: number;
  soLuongDat: number;
  soLuongLoi: number;
  qcSaved?: boolean;
};

function cloneSizeRows(rows?: Array<{ size: string; sl?: number }>): SizeRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({ size: r.size, sl: Number(r?.sl) || 0 }));
}

function sumSizeRows(rows?: Array<{ size: string; sl?: number }>): number {
  if (!Array.isArray(rows)) return 0;
  return rows.reduce((s, r) => s + (Number(r?.sl) || 0), 0);
}

function scaleSizesToTargetQty(
  baseSizes: Array<{ size: string; sl?: number }>,
  targetQty: number
): SizeRow[] {
  const clean = cloneSizeRows(baseSizes);
  const total = sumSizeRows(clean);
  if (clean.length === 0 || total <= 0 || targetQty <= 0) {
    return clean.map((s) => ({ size: s.size, sl: 0 }));
  }
  if (total === targetQty) return clean;
  const exact = clean.map((s) => (s.sl / total) * targetQty);
  const floored = exact.map((v) => Math.floor(v));
  let remainder = targetQty - floored.reduce((a, b) => a + b, 0);
  const byFraction = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < byFraction.length && remainder > 0; i++) {
    floored[byFraction[i].idx] += 1;
    remainder -= 1;
  }
  return clean.map((s, idx) => ({ size: s.size, sl: floored[idx] }));
}

function toCamelStageId(id: string): string {
  return id.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function resolveExistingStageSizes(mau: MauVai, pc: CongDoanItem): SizeRow[] {
  const details = mau.tyLeSizeChiTiet;
  if (!details) return [];

  const candidateKeys: string[] = [];
  if (pc.id) {
    candidateKeys.push(pc.id, toCamelStageId(pc.id));
  }
  if (isInTheuStage(pc)) {
    candidateKeys.push(
      "inTheuAo",
      "inTheuQuan",
      "inTheu",
      "in_theu_ao",
      "in_theu_quan",
      "in_theu",
      "in",
      "theu"
    );
  }
  if (isCuttingStage(pc)) {
    candidateKeys.push(
      "cat",
      ...Object.keys(details).filter((k) => k.toLowerCase().includes("cat"))
    );
  }

  for (const key of candidateKeys) {
    if (!key) continue;
    const rows = details[key];
    if (Array.isArray(rows) && sumSizeRows(rows) > 0) {
      return cloneSizeRows(rows);
    }
  }
  return [];
}

function findStageColorEntry(
  chiTietList: CongDoanItem["chiTietMau"] | undefined,
  mauIdx: number,
  tenMau: string,
  hasDuplicateName: boolean
): ExtendedChiTietMau | undefined {
  const list = (Array.isArray(chiTietList) ? chiTietList : []) as ExtendedChiTietMau[];
  const byIdx = list.find((c) => typeof c.mauIdx === "number" && c.mauIdx === mauIdx);
  if (byIdx) return byIdx;

  if (hasDuplicateName) {
    const clean = tenMau.trim();
    const atPos = list[mauIdx];
    if (atPos && typeof atPos.mauIdx !== "number" && (atPos.mau || "").trim() === clean) {
      return atPos;
    }
    return undefined;
  }

  return findColorEntryByIdxOrName(list, mauIdx, tenMau);
}

/**
 * Đồng bộ hoàn chỉnh trạng thái & số lượng (Cắt -> In/Thêu -> May -> QC -> Khuy nút -> Ủi -> Đóng gói)
 * khi chốt lệnh `HoanThanh` (hoặc backfill các lệnh đã `HoanThanh` bị thiếu SL giữa chừng).
 * - Chỉ bổ sung phần SL/size/chiTietMau đang bị trống; tuyệt đối giữ nguyên số liệu đã nhập
 *   thực tế trước đó (bao gồm cả số lượng lệch/lỗi như may thiếu hay QC có lỗi).
 */
export function buildCompletedOrderSyncPatch(
  lc: LenhCat,
  today: string = new Date().toISOString().slice(0, 10)
): {
  phanCong: CongDoanItem[];
  dsMau: MauVai[];
  tongSLThucTe: number | undefined;
} {
  const statusCompletedPhanCong = buildCompletedPhanCong(lc, today);
  const rawDsMau = Array.isArray(lc?.dsMau) ? lc.dsMau : [];

  if (rawDsMau.length === 0) {
    return {
      phanCong: statusCompletedPhanCong,
      dsMau: rawDsMau,
      tongSLThucTe: lc.tongSLThucTe,
    };
  }

  const nextDsMau: MauVai[] = rawDsMau.map((m) => ({
    ...m,
    tyLeSizeChiTiet: { ...(m.tyLeSizeChiTiet || {}) },
  }));

  const nameCounts = new Map<string, number>();
  for (const m of nextDsMau) {
    const k = (m.ten || "").trim() || "Màu";
    nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
  }

  const orderedStages = sortPhanCongTheoQuyTrinh(statusCompletedPhanCong);
  const syncedById = new Map<string, CongDoanItem>();
  statusCompletedPhanCong.forEach((p) => {
    if (p.id) syncedById.set(p.id, p);
  });

  const isPantsStage = (stage: Pick<CongDoanItem, "id" | "tenCongDoan">): boolean => {
    const id = (stage.id || "").toLowerCase();
    const ten = (stage.tenCongDoan || "").toLowerCase();
    return id.includes("quan") || ten.includes("quần");
  };

  for (const rawStage of orderedStages) {
    if (isNhapKhoStage(rawStage)) {
      continue;
    }

    const workingOrderForPrereq: LenhCat = {
      ...lc,
      dsMau: nextDsMau,
      phanCong: statusCompletedPhanCong.map((p) => syncedById.get(p.id) || p),
    };
    const prereqStages = isCuttingStage(rawStage)
      ? []
      : congDoanTienQuyet(workingOrderForPrereq, rawStage).map(
          (p) => syncedById.get(p.id) || p
        );

    const nextChiTietMau: ExtendedChiTietMau[] = [];
    let hasPositiveEntry = false;

    for (let idx = 0; idx < nextDsMau.length; idx++) {
      const mau = nextDsMau[idx];
      const cleanName = (mau.ten || "").trim();
      const colorKey = cleanName || "Màu";
      const hasDup = (nameCounts.get(colorKey) || 0) > 1;
      const colorLabel = cleanName || `Màu #${idx + 1}`;
      const existingCt = findStageColorEntry(rawStage.chiTietMau, idx, cleanName, hasDup);
      const existingSizes = resolveExistingStageSizes(mau, rawStage);
      const existingSizeSum = sumSizeRows(existingSizes);
      const planSizes =
        isPantsStage(rawStage) &&
        Array.isArray(mau.phanBoSizeQuan) &&
        mau.phanBoSizeQuan.length > 0
          ? mau.phanBoSizeQuan
          : Array.isArray(mau.phanBoSize) && mau.phanBoSize.length > 0
          ? mau.phanBoSize
          : mau.phanBoSizeQuan || [];
      const planSum = sumSizeRows(planSizes) || Number(mau.slDuKien) || 0;

      let slNhan = 0;
      let slDat = 0;
      let slLoi = 0;
      let resolvedSizes: SizeRow[] = [];

      if (isCuttingStage(rawStage)) {
        if (existingSizeSum > 0) {
          resolvedSizes = existingSizes;
          slDat =
            existingCt && Number(existingCt.soLuongDat) > 0
              ? Number(existingCt.soLuongDat)
              : existingSizeSum;
        } else if (existingCt && Number(existingCt.soLuongDat) > 0) {
          slDat = Number(existingCt.soLuongDat);
          resolvedSizes = scaleSizesToTargetQty(planSizes, slDat);
        } else if (Number(mau.slThucTe) > 0) {
          slDat = Number(mau.slThucTe);
          resolvedSizes = scaleSizesToTargetQty(planSizes, slDat);
        } else if (planSum > 0) {
          slDat = planSum;
          resolvedSizes = cloneSizeRows(planSizes);
        }

        slNhan =
          existingCt && Number(existingCt.soLuongNhan) > 0
            ? Number(existingCt.soLuongNhan)
            : planSum > 0
            ? planSum
            : slDat;
        slLoi =
          existingCt &&
          typeof existingCt.soLuongLoi === "number" &&
          existingCt.soLuongLoi > 0 &&
          slNhan === Number(existingCt.soLuongNhan)
            ? existingCt.soLuongLoi
            : Math.max(0, slNhan - slDat);
      } else {
        // Tìm nguồn đầu vào nhỏ nhất (bottleneck) từ các khâu tiền quyết đã đồng bộ trước đó
        let prereqDat = 0;
        let prereqSizes: SizeRow[] = [];

        if (prereqStages.length > 0) {
          const candidates = prereqStages
            .map((prev) => {
              const prevCt = findStageColorEntry(prev.chiTietMau, idx, cleanName, hasDup);
              const prevSizes = resolveExistingStageSizes(mau, prev);
              const prevQty =
                (prevCt ? Number(prevCt.soLuongDat) || 0 : 0) || sumSizeRows(prevSizes);
              return { prev, qty: prevQty, sizes: prevSizes };
            })
            .filter((item) => item.qty > 0);

          if (candidates.length > 0) {
            candidates.sort((a, b) => a.qty - b.qty);
            const best = candidates[0]!;
            prereqDat = best.qty;
            if (
              isMayStage(rawStage) &&
              isPantsStage(rawStage) &&
              Array.isArray(mau.phanBoSizeQuan) &&
              sumSizeRows(mau.phanBoSizeQuan) === prereqDat
            ) {
              prereqSizes = cloneSizeRows(mau.phanBoSizeQuan);
            } else {
              prereqSizes =
                sumSizeRows(best.sizes) === prereqDat
                  ? best.sizes
                  : scaleSizesToTargetQty(
                      best.sizes.length > 0 ? best.sizes : planSizes,
                      prereqDat
                    );
            }
          }
        }

        // Fallback về SL Cắt nếu khâu tiền quyết không có chi tiết
        if (prereqDat <= 0) {
          const cutStage = syncedById.get("cat") || statusCompletedPhanCong.find(isCuttingStage);
          const cutCt = cutStage
            ? findStageColorEntry(cutStage.chiTietMau, idx, cleanName, hasDup)
            : undefined;
          const cutSizes = cutStage ? resolveExistingStageSizes(mau, cutStage) : [];
          prereqDat =
            (cutCt ? Number(cutCt.soLuongDat) || 0 : 0) ||
            sumSizeRows(cutSizes) ||
            Number(mau.slThucTe) ||
            planSum;
          prereqSizes =
            cutSizes.length > 0 && sumSizeRows(cutSizes) === prereqDat
              ? cutSizes
              : scaleSizesToTargetQty(planSizes, prereqDat);
        }

        const existingCtDat = existingCt ? Number(existingCt.soLuongDat) || 0 : 0;
        if (existingSizeSum > 0) {
          resolvedSizes = existingSizes;
          slDat = existingSizeSum;
        } else if (existingCtDat > 0) {
          slDat = existingCtDat;
          resolvedSizes = scaleSizesToTargetQty(
            prereqSizes.length > 0 ? prereqSizes : planSizes,
            slDat
          );
        } else {
          slDat = prereqDat;
          resolvedSizes = cloneSizeRows(
            prereqSizes.length > 0 ? prereqSizes : planSizes
          );
        }

        slNhan =
          existingCt && Number(existingCt.soLuongNhan) > 0
            ? Math.max(Number(existingCt.soLuongNhan), slDat)
            : Math.max(prereqDat, slDat);
        slLoi =
          existingCt &&
          typeof existingCt.soLuongLoi === "number" &&
          existingCt.soLuongLoi > 0 &&
          slNhan === Number(existingCt.soLuongNhan)
            ? existingCt.soLuongLoi
            : Math.max(0, slNhan - slDat);
      }

      if (rawStage.id && resolvedSizes.length > 0 && sumSizeRows(mau.tyLeSizeChiTiet?.[rawStage.id]) === 0) {
        mau.tyLeSizeChiTiet![rawStage.id] = cloneSizeRows(resolvedSizes);
      }

      if (slNhan > 0 || slDat > 0 || slLoi > 0) {
        hasPositiveEntry = true;
      }

      nextChiTietMau.push({
        mau: colorLabel,
        mauIdx: idx,
        ...(Array.isArray(existingCt?.sizes) && existingCt.sizes.length > 0
          ? { sizes: existingCt.sizes }
          : {}),
        soLuongNhan: slNhan,
        soLuongDat: slDat,
        soLuongLoi: slLoi,
        ...(isQCStage(rawStage) ? { qcSaved: true } : {}),
      });
    }

    if (hasPositiveEntry && nextChiTietMau.length > 0) {
      const totalDat = nextChiTietMau.reduce((s, c) => s + (Number(c.soLuongDat) || 0), 0);
      const totalLoi = nextChiTietMau.reduce((s, c) => s + (Number(c.soLuongLoi) || 0), 0);
      const existingDatCuoi = Number(rawStage.soLuongDatCuoi) || 0;
      syncedById.set(rawStage.id, {
        ...rawStage,
        chiTietMau: nextChiTietMau as CongDoanItem["chiTietMau"],
        soLuongHoanThanh: totalDat,
        soLuongDatCuoi: existingDatCuoi >= totalDat && existingDatCuoi > 0 ? existingDatCuoi : totalDat,
        soLuongLoi: totalLoi,
      });
    }
  }

  const finalPhanCong = statusCompletedPhanCong.map((p) => syncedById.get(p.id) || p);
  const syncedCatStage = finalPhanCong.find((p) => isCuttingStage(p));
  let computedTongSLThucTe = 0;

  const finalDsMau = nextDsMau.map((mau, idx) => {
    const cleanName = (mau.ten || "").trim();
    const colorKey = cleanName || "Màu";
    const hasDup = (nameCounts.get(colorKey) || 0) > 1;
    const catSizes = syncedCatStage ? resolveExistingStageSizes(mau, syncedCatStage) : [];
    const catCt = syncedCatStage
      ? findStageColorEntry(syncedCatStage.chiTietMau, idx, cleanName, hasDup)
      : undefined;
    const catQty =
      sumSizeRows(catSizes) ||
      (catCt ? Number(catCt.soLuongDat) || 0 : 0) ||
      Number(mau.slThucTe) ||
      0;
    const nextSlThucTe =
      Number(mau.slThucTe) > 0
        ? Number(mau.slThucTe)
        : catQty > 0
        ? catQty
        : mau.slThucTe;
    computedTongSLThucTe += Number(nextSlThucTe) || 0;
    return {
      ...mau,
      ...(typeof nextSlThucTe === "number" && nextSlThucTe > 0
        ? { slThucTe: nextSlThucTe }
        : {}),
    };
  });

  return {
    phanCong: finalPhanCong,
    dsMau: finalDsMau,
    tongSLThucTe: computedTongSLThucTe > 0 ? computedTongSLThucTe : lc.tongSLThucTe,
  };
}

/**
 * Xác định trạng thái hiệu lực của 1 công đoạn trong lệnh cắt:
 * Nếu toàn lệnh đã đóng `HoanThanh` thì mọi khâu đều mang trạng thái `hoan_thanh`.
 */
export function resolveEffectiveStageStatus(
  lc: Pick<LenhCat, "trangThai">,
  pc?: Pick<CongDoanItem, "trangThaiCD"> | null
): TrangThaiCongDoan {
  if (lc.trangThai === "HoanThanh") return "hoan_thanh";
  const raw = pc?.trangThaiCD as TrangThaiCongDoan | undefined;
  if (
    raw === "dang_lam" ||
    raw === "hoan_thanh" ||
    raw === "cho_qc" ||
    raw === "co_loi" ||
    raw === "cho_giao"
  ) {
    return raw;
  }
  return "cho_giao";
}

/**
 * Kiểm tra công đoạn (hoặc nhóm nhánh song song của khâu) đã hoàn thành hay chưa.
 */
export function isOrderStageCompleted(
  lc: Pick<LenhCat, "trangThai">,
  stagePCs?: Pick<CongDoanItem, "trangThaiCD"> | Pick<CongDoanItem, "trangThaiCD">[] | null
): boolean {
  if (lc.trangThai === "HoanThanh") return true;
  if (!stagePCs) return false;
  if (Array.isArray(stagePCs)) {
    return stagePCs.length > 0 && stagePCs.every((p) => p?.trangThaiCD === "hoan_thanh");
  }
  return stagePCs.trangThaiCD === "hoan_thanh";
}

/**
 * Điều kiện hiển thị một lệnh tại màn hình khâu (In/Thêu, Tổ May, Khuy nút, Ủi, Đóng gói...):
 * - Nếu lệnh đã `HoanThanh` (chưa bị ẩn) và có công đoạn thuộc khâu đó -> LUÔN hiển thị
 *   để xuất hiện trong mục `Đã hoàn thành` của từng khâu.
 * - Ngược lại -> tuân thủ nghiêm ngặt thứ tự 10 bước qua `sanSangChoCongDoan`.
 */
export function isOrderStageEligible(
  lc: LenhCat,
  stagePCs: CongDoanItem[]
): boolean {
  if (!lc || lc.daAn) return false;
  if (!lc.trangThai || lc.trangThai === "Nhap" || lc.trangThai === "DaTao") return false;
  if (!Array.isArray(stagePCs) || stagePCs.length === 0) return false;
  if (lc.trangThai === "HoanThanh") return true;
  return stagePCs.some((pc) => sanSangChoCongDoan(lc, pc));
}

/**
 * Tổng hợp 4 KPI trạng thái trên đầu mỗi màn hình khâu, bảo đảm lệnh `HoanThanh`
 * chỉ tính vào "Hoàn thành", không bị đếm nhầm sang "Chờ nhận" hay "Đang làm".
 */
export function summarizeStageKpiCounts<T extends Pick<LenhCat, "trangThai">>(
  orders: T[],
  getStagePCs: (lc: T) => CongDoanItem[]
): { dangLam: number; choNhan: number; hoanThanh: number; coLoi: number } {
  let dangLam = 0;
  let choNhan = 0;
  let hoanThanh = 0;
  let coLoi = 0;

  for (const lc of orders) {
    const pcs = getStagePCs(lc);
    if (isOrderStageCompleted(lc, pcs)) {
      hoanThanh += 1;
      continue;
    }
    const statuses = pcs.map((pc) => resolveEffectiveStageStatus(lc, pc));
    if (statuses.some((s) => s === "co_loi")) coLoi += 1;
    if (statuses.some((s) => s === "dang_lam")) dangLam += 1;
    if (statuses.some((s) => s === "cho_giao")) choNhan += 1;
  }

  return { dangLam, choNhan, hoanThanh, coLoi };
}

/** Đếm số lệnh đang có nhánh ở trạng thái chờ QC kiểm tra (`cho_qc`) nhưng chưa chốt hoàn thành. */
export function countStageWaitingQC<T extends Pick<LenhCat, "trangThai">>(
  orders: T[],
  getStagePCs: (lc: T) => CongDoanItem[]
): number {
  let choQC = 0;
  for (const lc of orders) {
    const pcs = getStagePCs(lc);
    if (isOrderStageCompleted(lc, pcs)) continue;
    const statuses = pcs.map((pc) => resolveEffectiveStageStatus(lc, pc));
    if (statuses.some((s) => s === "cho_qc")) choQC += 1;
  }
  return choQC;
}

/**
 * Quy tắc lọc hiển thị tại màn hình Lệnh cắt (`/lenh-cat/`):
 * - `DA_AN`: chỉ hiện lệnh đã ẩn (`daAn === true`).
 * - `ALL` (`Tất cả`): hiển thị toàn bộ các lệnh chưa ẩn (`Nhap`, `DaTao`, `ChuyenTiep`,
 *   `DangCat`, `HoanThanh`) để số lượng ở tab `Tất cả` khớp 100% với tổng các tab trạng thái.
 * - Các tab trạng thái cụ thể (`HoanThanh`, `Nhap`, `DaTao`, `DangCat`, `ChuyenTiep`):
 *   hiển thị đúng các lệnh chưa ẩn có trạng thái tương ứng.
 */
export function shouldShowLenhCatInTab(
  lc: Pick<LenhCat, "trangThai" | "daAn">,
  filterTab: "ALL" | "DA_AN" | LenhCat["trangThai"]
): boolean {
  if (filterTab === "DA_AN") return !!lc.daAn;
  if (lc.daAn) return false;
  if (filterTab === "ALL") return true;
  return lc.trangThai === filterTab;
}
