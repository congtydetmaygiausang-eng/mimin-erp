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

// ============================================================
// LỊCH SỬ & CẤN TRỪ NHẬP TRƯỚC VẢI (KHÔNG QUA LÔ NHUỘM)
// Đồng bộ qua bảng `giao_dich_kho` trên Supabase để xem & trả lại
// chính xác từng lệnh đã nhập trước khi lô nhuộm về.
// ============================================================

export const PRE_IMPORT_SOURCE = "Nhập trước vải (chờ lô nhuộm)";
export const LEGACY_PRE_IMPORT_SOURCE = "Nhập trước khi nhuộm về";
export const PRE_IMPORT_RETURN_SOURCE = "Trả lại hàng nhập trước";

const roundKg2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

export interface PreImportTxLike {
  id: string;
  ngay: string;
  loai: "NHAP" | "XUAT" | string;
  loaiKho?: string;
  maVT: string;
  tenVT: string;
  soLuong: number;
  donGia?: number;
  thanhTien?: number;
  nguonNhap?: string;
  nguoiThucHien?: string;
  ghiChu?: string;
}

export interface LegacyNhapTruocInfoLike {
  kg: number;
  loId?: string;
  ghiChu?: string;
  at?: string;
  by?: string;
}

export interface PreImportReturnLog {
  txId: string;
  ngay: string;
  soLuong: number;
  loId: string;
  ghiChu: string;
  nguoiThucHien: string;
}

export interface PreImportEntry {
  entryId: string;
  txId: string;
  ngay: string;
  maVT: string;
  tenVT: string;
  soLuongNhap: number;
  daTraKg: number;
  conLaiKg: number;
  donGia: number;
  lenhRef: string;
  loId: string;
  ghiChu: string;
  nguoiThucHien: string;
  trangThai: "CHUA_TRA" | "TRA_MOT_PHAN" | "DA_TRA_DU";
  isLegacyLocal?: boolean;
  traLaiLogs: PreImportReturnLog[];
}

export interface PreImportLedgerSummary {
  entries: PreImportEntry[];
  openSummaryByMaVT: Record<
    string,
    {
      totalOpenKg: number;
      openCount: number;
      loId?: string;
      latestLenhRef?: string;
    }
  >;
  totalOpenKg: number;
  totalOpenEntries: number;
  totalEntries: number;
}

export function createPreImportEntryId(now = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `NT-${now.toString(36).toUpperCase()}${rand}`;
}

export function formatPreImportNote(params: {
  entryId: string;
  lenhRef?: string;
  loId?: string;
  note?: string;
}): string {
  const parts: string[] = [`[NT:${params.entryId.trim()}]`];
  const lenh = (params.lenhRef || "").trim();
  if (lenh) parts.push(`[Lệnh ${lenh}]`);
  const lo = (params.loId || "").trim();
  if (lo) parts.push(`[Lô ${lo}]`);
  const cleanNote = (params.note || "").trim();
  parts.push(cleanNote || "Nhập trước vải khi chưa có lô nhuộm");
  return parts.join(" ");
}

export function formatPreImportReturnNote(params: {
  targetEntryId?: string;
  returnedToLoId?: string;
  note?: string;
}): string {
  const parts: string[] = [];
  const tr = (params.targetEntryId || "").trim();
  if (tr) parts.push(`[TR:${tr}]`);
  const lo = (params.returnedToLoId || "").trim();
  if (lo) parts.push(`[Về lô:${lo}]`);
  const cleanNote = (params.note || "").trim();
  parts.push(cleanNote || "Trả lại hàng nhập trước sau khi lô nhuộm về");
  return parts.join(" ");
}

export function parsePreImportMetaFromTx(tx: PreImportTxLike): {
  kind: "pre_import" | "pre_import_return" | null;
  entryId?: string;
  targetEntryId?: string;
  lenhRef: string;
  loId: string;
  cleanNote: string;
} {
  const rawNote = String(tx.ghiChu || "");
  const nguon = String(tx.nguonNhap || "").trim().toLowerCase();
  const ntMatch = rawNote.match(/\[NT:([^\]]+)\]/i);
  const trMatch = rawNote.match(/\[TR:([^\]]+)\]/i);
  const lenhMatch = rawNote.match(/\[Lệnh\s+([^\]]+)\]/i);
  const veLoMatch = rawNote.match(/\[Về lô:([^\]]+)\]/i);
  const loMatch = rawNote.match(/\[Lô\s+([^\]]+)\]/i);

  const isPreImport =
    tx.loai === "NHAP" &&
    (Boolean(ntMatch) ||
      nguon.includes("nhập trước") ||
      rawNote.toLowerCase().includes("nhập trước khi"));

  const isPreReturn =
    tx.loai === "XUAT" &&
    (Boolean(trMatch) ||
      nguon.includes("trả lại hàng nhập trước") ||
      rawNote.toLowerCase().includes("trả lại hàng nhập trước"));

  const kind = isPreImport ? "pre_import" : isPreReturn ? "pre_import_return" : null;
  const cleanNote = rawNote
    .replace(/\[NT:[^\]]+\]/gi, "")
    .replace(/\[TR:[^\]]+\]/gi, "")
    .replace(/\[Lệnh\s+[^\]]+\]/gi, "")
    .replace(/\[Về lô:[^\]]+\]/gi, "")
    .replace(/\[Lô\s+[^\]]+\]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return {
    kind,
    entryId: ntMatch?.[1]?.trim(),
    targetEntryId: trMatch?.[1]?.trim(),
    lenhRef: lenhMatch?.[1]?.trim() || "",
    loId: (veLoMatch?.[1] || loMatch?.[1] || "").trim(),
    cleanNote,
  };
}

export function isFabricTransactionForDisplay(
  tx: PreImportTxLike,
  knownFabricSkus?: Set<string>
): boolean {
  if (tx.loaiKho === "vai") return true;
  if (tx.loaiKho === "phu-lieu") return false;
  if (knownFabricSkus && knownFabricSkus.has(tx.maVT)) return true;
  return /^VAI-/i.test(tx.maVT || "");
}

/**
 * Xây dựng sổ theo dõi từng lần Nhập trước vải và đối soát phần đã trả lại theo từng lệnh/lô:
 * - Mỗi giao dịch NHAP mang nguồn/tag Nhập trước là 1 phiếu độc lập.
 * - Mỗi giao dịch XUAT Trả lại ưu tiên trừ vào đúng `[TR:<entryId>]`, phần dư (nếu có) trừ theo FIFO.
 * - Hỗ trợ hợp nhất nhẹ các dữ liệu cũ chỉ còn trong `localStorage` nếu chưa có trên giao dịch Supabase.
 */
export function buildPreImportLedger(
  transactions: PreImportTxLike[],
  legacyMap?: Record<string, LegacyNhapTruocInfoLike>
): PreImportLedgerSummary {
  // Đọc theo thứ tự thời gian tăng dần để FIFO khớp đúng thứ tự lịch sử
  const indexed = transactions.map((tx, idx) => ({ tx, idx }));
  indexed.sort((a, b) => {
    const cmp = String(a.tx.ngay || "").localeCompare(String(b.tx.ngay || ""));
    if (cmp !== 0) return cmp;
    return String(a.tx.id || "").localeCompare(String(b.tx.id || "")) || a.idx - b.idx;
  });

  const entries: PreImportEntry[] = [];
  const entryById = new Map<string, PreImportEntry>();
  const returns: Array<{
    tx: PreImportTxLike;
    meta: ReturnType<typeof parsePreImportMetaFromTx>;
  }> = [];

  for (const { tx } of indexed) {
    const meta = parsePreImportMetaFromTx(tx);
    if (meta.kind === "pre_import") {
      const entryId = meta.entryId || tx.id;
      const qty = roundKg2(tx.soLuong);
      if (qty <= 0) continue;
      const entry: PreImportEntry = {
        entryId,
        txId: tx.id,
        ngay: tx.ngay || "",
        maVT: tx.maVT,
        tenVT: tx.tenVT,
        soLuongNhap: qty,
        daTraKg: 0,
        conLaiKg: qty,
        donGia: Number(tx.donGia) || 0,
        lenhRef: meta.lenhRef,
        loId: meta.loId,
        ghiChu: meta.cleanNote || "Nhập trước khi nhuộm về",
        nguoiThucHien: tx.nguoiThucHien || "—",
        trangThai: "CHUA_TRA",
        traLaiLogs: [],
      };
      entries.push(entry);
      entryById.set(entryId, entry);
      if (tx.id !== entryId) {
        entryById.set(tx.id, entry);
      }
    } else if (meta.kind === "pre_import_return") {
      returns.push({ tx, meta });
    }
  }

  const applyReturnToEntry = (
    target: PreImportEntry,
    tx: PreImportTxLike,
    meta: ReturnType<typeof parsePreImportMetaFromTx>,
    kgToDeduct: number
  ) => {
    const applied = roundKg2(Math.min(target.conLaiKg, kgToDeduct));
    if (applied <= 0) return 0;
    target.daTraKg = roundKg2(target.daTraKg + applied);
    target.conLaiKg = Math.max(0, roundKg2(target.soLuongNhap - target.daTraKg));
    if (target.conLaiKg <= 0.01) {
      target.conLaiKg = 0;
      target.trangThai = "DA_TRA_DU";
    } else {
      target.trangThai = "TRA_MOT_PHAN";
    }
    target.traLaiLogs.push({
      txId: tx.id,
      ngay: tx.ngay || "",
      soLuong: applied,
      loId: meta.loId,
      ghiChu: meta.cleanNote || "Trả lại hàng nhập trước",
      nguoiThucHien: tx.nguoiThucHien || "—",
    });
    return applied;
  };

  for (const { tx, meta } of returns) {
    let remainingReturn = roundKg2(tx.soLuong);
    if (remainingReturn <= 0) continue;

    if (meta.targetEntryId) {
      const exactTarget = entryById.get(meta.targetEntryId);
      if (exactTarget && exactTarget.maVT === tx.maVT && exactTarget.conLaiKg > 0) {
        const used = applyReturnToEntry(exactTarget, tx, meta, remainingReturn);
        remainingReturn = roundKg2(remainingReturn - used);
      }
    }

    if (remainingReturn > 0.01) {
      for (const candidate of entries) {
        if (candidate.maVT !== tx.maVT || candidate.conLaiKg <= 0) continue;
        const used = applyReturnToEntry(candidate, tx, meta, remainingReturn);
        remainingReturn = roundKg2(remainingReturn - used);
        if (remainingReturn <= 0.01) break;
      }
    }
  }

  // Giữ tương thích với dữ liệu local cũ trước khi có lịch sử đầy đủ trên Supabase
  if (legacyMap) {
    for (const [maVT, info] of Object.entries(legacyMap)) {
      const legacyKg = roundKg2(info?.kg || 0);
      if (legacyKg <= 0.01) continue;
      const openInLedger = entries
        .filter((e) => e.maVT === maVT)
        .reduce((s, e) => s + e.conLaiKg, 0);
      const diff = roundKg2(legacyKg - openInLedger);
      if (diff > 0.05) {
        entries.push({
          entryId: `LEGACY-${maVT}`,
          txId: `LEGACY-${maVT}`,
          ngay: (info.at || new Date().toISOString()).slice(0, 10),
          maVT,
          tenVT: maVT,
          soLuongNhap: diff,
          daTraKg: 0,
          conLaiKg: diff,
          donGia: 0,
          lenhRef: "",
          loId: info.loId || "",
          ghiChu: info.ghiChu || "Số liệu nhập trước lưu từ phiên trước",
          nguoiThucHien: info.by || "—",
          trangThai: "CHUA_TRA",
          isLegacyLocal: true,
          traLaiLogs: [],
        });
      }
    }
  }

  const openSummaryByMaVT: PreImportLedgerSummary["openSummaryByMaVT"] = {};
  let totalOpenKg = 0;
  let totalOpenEntries = 0;

  for (const e of entries) {
    if (e.conLaiKg <= 0) continue;
    totalOpenKg = roundKg2(totalOpenKg + e.conLaiKg);
    totalOpenEntries += 1;
    const prev = openSummaryByMaVT[e.maVT];
    if (prev) {
      prev.totalOpenKg = roundKg2(prev.totalOpenKg + e.conLaiKg);
      prev.openCount += 1;
      if (!prev.loId && e.loId) prev.loId = e.loId;
      if (e.lenhRef) prev.latestLenhRef = e.lenhRef;
    } else {
      openSummaryByMaVT[e.maVT] = {
        totalOpenKg: e.conLaiKg,
        openCount: 1,
        loId: e.loId || undefined,
        latestLenhRef: e.lenhRef || undefined,
      };
    }
  }

  const sortedNewestFirst = [...entries].reverse();

  return {
    entries: sortedNewestFirst,
    openSummaryByMaVT,
    totalOpenKg,
    totalOpenEntries,
    totalEntries: entries.length,
  };
}

export function getOpenPreImportsForSku(
  entries: PreImportEntry[],
  maVT: string
): PreImportEntry[] {
  return [...entries]
    .filter((e) => e.maVT === maVT && e.conLaiKg > 0.01)
    .sort((a, b) => a.ngay.localeCompare(b.ngay) || a.entryId.localeCompare(b.entryId));
}

export interface ReturnAllocationItem {
  entryId: string;
  maVT: string;
  tenVT: string;
  kg: number;
  lenhRef: string;
  loId: string;
}

export function planPreImportReturnAllocations(params: {
  openEntries: PreImportEntry[];
  maVT: string;
  returnKg: number;
  targetEntryId?: string;
}): {
  ok: boolean;
  error?: string;
  allocations: ReturnAllocationItem[];
} {
  const targetKg = roundKg2(params.returnKg);
  if (!Number.isFinite(targetKg) || targetKg <= 0) {
    return { ok: false, error: "Số lượng trả lại phải lớn hơn 0 kg.", allocations: [] };
  }

  const skuEntries = getOpenPreImportsForSku(params.openEntries, params.maVT);
  if (skuEntries.length === 0) {
    return {
      ok: true,
      allocations: [
        {
          entryId: params.targetEntryId || "",
          maVT: params.maVT,
          tenVT: params.maVT,
          kg: targetKg,
          lenhRef: "",
          loId: "",
        },
      ],
    };
  }

  if (params.targetEntryId) {
    const exact = skuEntries.find((e) => e.entryId === params.targetEntryId);
    if (!exact) {
      return {
        ok: false,
        error: `Không tìm thấy phiếu nhập trước ${params.targetEntryId} đang còn nợ.`,
        allocations: [],
      };
    }
    if (targetKg > exact.conLaiKg + 0.01) {
      return {
        ok: false,
        error: `Số kg trả lại (${targetKg}kg) vượt quá phần còn nợ của phiếu ${exact.entryId} (${exact.conLaiKg}kg).`,
        allocations: [],
      };
    }
    return {
      ok: true,
      allocations: [
        {
          entryId: exact.entryId,
          maVT: exact.maVT,
          tenVT: exact.tenVT,
          kg: Math.min(exact.conLaiKg, targetKg),
          lenhRef: exact.lenhRef,
          loId: exact.loId,
        },
      ],
    };
  }

  const totalAvailable = roundKg2(skuEntries.reduce((s, e) => s + e.conLaiKg, 0));
  if (targetKg > totalAvailable + 0.01) {
    return {
      ok: false,
      error: `Số kg trả lại (${targetKg}kg) vượt quá tổng số đang nhập trước (${totalAvailable}kg).`,
      allocations: [],
    };
  }

  let rem = targetKg;
  const allocations: ReturnAllocationItem[] = [];
  for (const e of skuEntries) {
    if (rem <= 0.01) break;
    const take = roundKg2(Math.min(e.conLaiKg, rem));
    if (take > 0) {
      allocations.push({
        entryId: e.entryId,
        maVT: e.maVT,
        tenVT: e.tenVT,
        kg: take,
        lenhRef: e.lenhRef,
        loId: e.loId,
      });
      rem = roundKg2(rem - take);
    }
  }

  return { ok: true, allocations };
}
