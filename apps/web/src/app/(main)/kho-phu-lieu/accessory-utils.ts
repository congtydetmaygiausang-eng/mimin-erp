export interface KhoAccessoryItem {
  maVT: string;
  tenVT: string;
  loai: string;
  mauSac: string;
  dvt: string;
  donGia: number;
  tonKho: number;
  tonToiThieu: number;
  soCayNhap?: number;
  tonCay?: number;
  tyLeHaoHut?: number;
  kho?: string;
  hinhAnh?: string;
  ghiChu?: string;
  maMoi?: string;
  tenChuan?: string;
}

export interface ParsedAccessoryNote {
  note: string;
  imageUrl: string;
}

/**
 * Unwraps potentially nested `{ note, imageUrl }` JSON strings from `kho.ghi_chu`
 * without letting older double-encoded payloads nest deeper on subsequent saves.
 */
export function parseAccessoryNote(raw: string | null | undefined): ParsedAccessoryNote {
  let currentNote = typeof raw === "string" ? raw.trim() : "";
  let imageUrl = "";

  for (let depth = 0; depth < 8 && currentNote; depth += 1) {
    if (currentNote.startsWith("{") && currentNote.endsWith("}")) {
      try {
        const parsed = JSON.parse(currentNote) as { note?: unknown; imageUrl?: unknown };
        if (parsed && typeof parsed === "object" && ("note" in parsed || "imageUrl" in parsed)) {
          if (!imageUrl && typeof parsed.imageUrl === "string" && parsed.imageUrl.trim()) {
            imageUrl = parsed.imageUrl.trim();
          }
          const nextNote = typeof parsed.note === "string" ? parsed.note.trim() : "";
          if (nextNote === currentNote) break;
          currentNote = nextNote;
          continue;
        }
      } catch {
        // Fallback regex extraction for truncated JSON strings
        const matchJson = currentNote.match(/"imageUrl"\s*:\s*"([^"]+)"/);
        if (!imageUrl && matchJson?.[1]) imageUrl = matchJson[1];
      }
    }
    break;
  }

  if (!imageUrl && currentNote) {
    const matchTag = currentNote.match(/\[IMG:(https?:\/\/[^\]]+)\]/);
    if (matchTag?.[1]) {
      imageUrl = matchTag[1];
      currentNote = currentNote.replace(matchTag[0], "").trim();
    }
  }

  return { note: currentNote, imageUrl };
}

/**
 * Serializes accessory note and optional Storage image URL into `kho.ghi_chu`.
 */
export function serializeAccessoryNote(
  note: string | undefined,
  imageUrl: string | undefined
): string | null {
  const parsed = parseAccessoryNote(note);
  const cleanNote = parsed.note;
  const cleanImage = (imageUrl || parsed.imageUrl || "").trim();
  if (!cleanImage) return cleanNote || null;
  return JSON.stringify({ note: cleanNote, imageUrl: cleanImage });
}

/**
 * Computes the next unused `PL-XXX` accessory SKU from all known SKUs.
 */
export function computeNextAccessoryCode(
  existingSkus: Iterable<string>,
  minCount = 0
): string {
  const normalized = new Set<string>();
  let maxSequence = 0;

  for (const rawSku of existingSkus) {
    const sku = (rawSku || "").trim().toUpperCase();
    if (!sku) continue;
    normalized.add(sku);
    const match = sku.match(/^PL-(\d+)$/);
    if (match) {
      const seq = Number(match[1]);
      if (Number.isFinite(seq) && seq > maxSequence) {
        maxSequence = seq;
      }
    }
  }

  let nextSeq = Math.max(maxSequence, minCount) + 1;
  while (normalized.has(`PL-${String(nextSeq).padStart(3, "0")}`)) {
    nextSeq += 1;
  }
  return `PL-${String(nextSeq).padStart(3, "0")}`;
}

/**
 * Builds a Supabase `kho` insert payload compatible with production schema and RLS.
 */
export function buildKhoPhuLieuInsertPayload(item: KhoAccessoryItem) {
  return {
    sku: item.maVT.trim(),
    ten_vt: item.tenVT.trim(),
    loai: "Phu lieu",
    loai_chi_tiet: item.loai || "Phụ liệu khác",
    mau_sac: item.mauSac || "",
    dvt: item.dvt || "cái",
    don_gia: Math.max(0, Number(item.donGia) || 0),
    ton_kho: Math.max(0, Number(item.tonKho) || 0),
    ton_toi_thieu: Math.max(0, Number(item.tonToiThieu) || 0),
    so_cay_nhap: Math.max(0, Number(item.soCayNhap) || 0),
    ton_cay: Math.max(0, Number(item.tonCay) || 0),
    ty_le_hao_hut: Math.max(0, Number(item.tyLeHaoHut) || 0),
    kho: item.kho || "Kho phụ liệu",
    ghi_chu: serializeAccessoryNote(item.ghiChu, item.hinhAnh),
    updated_at: new Date().toISOString(),
  };
}

/**
 * Checks whether an accessory SKU is one of the 28 standard `BO-01..BO-28` slots.
 */
export function isStandardBoSku(sku: string): boolean {
  return /^BO-(0[1-9]|[12][0-9])$/.test((sku || "").trim().toUpperCase());
}

/**
 * Checks whether an accessory SKU is one of the 28 standard `NUT-01..NUT-28` slots.
 */
export function isStandardNutSku(sku: string): boolean {
  return /^NUT-(0[1-9]|[12][0-9])$/.test((sku || "").trim().toUpperCase());
}

/**
 * Identifies legacy auto-generated `BO-*` / `B2D-*` / `NUT-*` SKUs outside the
 * standard 28-color range so custom `PL-*` items remain intact even when their
 * category is `"Bo cổ"` or `"Nút"`.
 */
export function isLegacyReplacedAccessory(item: Pick<KhoAccessoryItem, "maVT">): boolean {
  const sku = (item.maVT || "").trim().toUpperCase();
  if (!sku) return false;
  if (sku.startsWith("B2D-")) return true;
  if (sku.startsWith("BO-") && !isStandardBoSku(sku)) return true;
  if (sku.startsWith("NUT-") && !isStandardNutSku(sku)) return true;
  return false;
}

/**
 * Returns true if cached inventory still contains legacy `BO-*`/`B2D-*`/`NUT-*`
 * entries that should be cleaned into the 28-standard structure.
 */
export function hasLegacyReplacedAccessory(
  list: Iterable<Pick<KhoAccessoryItem, "maVT">>
): boolean {
  for (const item of list) {
    if (isLegacyReplacedAccessory(item)) return true;
  }
  return false;
}

/**
 * Merges remote or cached accessories with the 28 standard `BO-*` and `NUT-*`
 * slots while preserving all custom/non-legacy SKUs regardless of `loai` and
 * excluding any SKUs explicitly deleted by the user.
 */
export function mergeAccessoryInventory<T extends KhoAccessoryItem>(
  rawList: T[],
  standardCatalog: T[],
  deletedSkus?: Iterable<string>
): T[] {
  const deletedSet = new Set<string>();
  if (deletedSkus) {
    for (const sku of deletedSkus) {
      const normalized = (sku || "").trim().toUpperCase();
      if (normalized) deletedSet.add(normalized);
    }
  }

  const seenCustom = new Set<string>();
  const otherItems: T[] = [];

  for (const item of rawList) {
    const sku = (item.maVT || "").trim();
    const upperSku = sku.toUpperCase();
    if (
      !sku ||
      deletedSet.has(upperSku) ||
      isStandardBoSku(sku) ||
      isStandardNutSku(sku) ||
      isLegacyReplacedAccessory(item)
    ) {
      continue;
    }
    if (seenCustom.has(upperSku)) continue;
    seenCustom.add(upperSku);
    otherItems.push(item);
  }

  const fallbackOther = standardCatalog.filter((item) => {
    const upperSku = (item.maVT || "").trim().toUpperCase();
    return (
      !deletedSet.has(upperSku) &&
      !isStandardBoSku(item.maVT) &&
      !isStandardNutSku(item.maVT) &&
      !isLegacyReplacedAccessory(item)
    );
  });

  const finalOther = otherItems.length > 0 ? otherItems : fallbackOther;

  const standardBo = standardCatalog.filter(
    (item) => isStandardBoSku(item.maVT) && !deletedSet.has(item.maVT.trim().toUpperCase())
  );
  const standardNut = standardCatalog.filter(
    (item) => isStandardNutSku(item.maVT) && !deletedSet.has(item.maVT.trim().toUpperCase())
  );

  const existingMap = new Map<string, T>();
  for (const item of rawList) {
    if (
      (isStandardBoSku(item.maVT) || isStandardNutSku(item.maVT)) &&
      !deletedSet.has(item.maVT.trim().toUpperCase())
    ) {
      existingMap.set(item.maVT, item);
    }
  }

  const mergeStandard = (slot: T): T => {
    const existing = existingMap.get(slot.maVT);
    if (!existing) return slot;
    return {
      ...slot,
      tenVT: existing.tenVT || slot.tenVT,
      loai: existing.loai || slot.loai,
      mauSac: existing.mauSac !== undefined ? existing.mauSac : slot.mauSac,
      dvt: existing.dvt || slot.dvt,
      tonKho: existing.tonKho ?? slot.tonKho,
      donGia: existing.donGia ?? slot.donGia,
      tonToiThieu: existing.tonToiThieu ?? slot.tonToiThieu,
      ghiChu: existing.ghiChu !== undefined ? existing.ghiChu : slot.ghiChu,
      hinhAnh: existing.hinhAnh !== undefined ? existing.hinhAnh : slot.hinhAnh,
    };
  };

  return [...standardBo.map(mergeStandard), ...standardNut.map(mergeStandard), ...finalOther];
}

/**
 * Builds a Supabase `kho` update/upsert payload without referencing missing `hinh_anh` column.
 */
export function buildKhoPhuLieuUpdatePayload(item: KhoAccessoryItem, fallbackImage?: string) {
  const imageUrl = (item.hinhAnh !== undefined ? item.hinhAnh : fallbackImage || "").trim();
  return {
    sku: item.maVT.trim(),
    ten_vt: item.tenVT.trim(),
    loai: "Phu lieu",
    loai_chi_tiet: item.loai || "Phụ liệu khác",
    mau_sac: item.mauSac || "",
    dvt: item.dvt || "cái",
    don_gia: Math.max(0, Number(item.donGia) || 0),
    ton_kho: Math.max(0, Number(item.tonKho) || 0),
    ton_toi_thieu: Math.max(0, Number(item.tonToiThieu) || 0),
    so_cay_nhap: Math.max(0, Number(item.soCayNhap) || 0),
    ton_cay: Math.max(0, Number(item.tonCay) || 0),
    ty_le_hao_hut: Math.max(0, Number(item.tyLeHaoHut) || 0),
    kho: item.kho || "Kho phụ liệu",
    ghi_chu: serializeAccessoryNote(item.ghiChu, imageUrl),
    updated_at: new Date().toISOString(),
  };
}

/**
 * Builds an update-only patch payload (without modifying `sku`) for `.update().eq("sku", ...)`.
 */
export function buildKhoPhuLieuPatchPayload(item: KhoAccessoryItem, fallbackImage?: string) {
  const { sku: _sku, ...patch } = buildKhoPhuLieuUpdatePayload(item, fallbackImage);
  return patch;
}

/**
 * Resolves `ghiChu` and `hinhAnh` for a remote `kho` row without letting stale localStorage
 * or fallback defaults overwrite values that were explicitly read (or cleared) on Supabase.
 */
export function resolveRemoteAccessoryMetadata(params: {
  noteHydrated: boolean;
  remoteNote?: ParsedAccessoryNote;
  cachedNote?: ParsedAccessoryNote;
  cachedImage?: string;
  fallbackNote?: string;
  fallbackImage?: string;
}): { ghiChu: string; hinhAnh?: string } {
  const {
    noteHydrated,
    remoteNote,
    cachedNote,
    cachedImage,
    fallbackNote,
    fallbackImage,
  } = params;

  if (noteHydrated) {
    return {
      ghiChu: remoteNote?.note ?? "",
      hinhAnh: remoteNote?.imageUrl || undefined,
    };
  }

  return {
    ghiChu: cachedNote?.note || fallbackNote || "",
    hinhAnh: cachedImage || cachedNote?.imageUrl || fallbackImage || undefined,
  };
}

/**
 * Strips heavy inline `data:` base64 payloads from cached accessory items so
 * `localStorage` stays small (~25KB) and never fails with QuotaExceededError.
 */
export function compactAccessoryForCache<T extends KhoAccessoryItem>(
  item: T,
  stripAllImages = false
): T {
  const parsed = parseAccessoryNote(item.ghiChu);
  const rawImg = item.hinhAnh || parsed.imageUrl || "";
  const isInlineDataUrl = rawImg.startsWith("data:");
  const nextImage = stripAllImages || isInlineDataUrl ? undefined : (rawImg || undefined);
  const nextNote = parsed.note || (typeof item.ghiChu === "string" && !item.ghiChu.trim().startsWith("{") ? item.ghiChu : "");

  return {
    ...item,
    hinhAnh: nextImage,
    ghiChu: nextNote,
  };
}

export interface RemoteKhoLightweightRow {
  sku: string;
  ten_vt?: string | null;
  loai_chi_tiet?: string | null;
  mau_sac?: string | null;
  dvt?: string | null;
  don_gia?: number | string | null;
  ton_kho?: number | string | null;
  ton_toi_thieu?: number | string | null;
  so_cay_nhap?: number | string | null;
  ton_cay?: number | string | null;
  ty_le_hao_hut?: number | string | null;
  kho?: string | null;
}

/**
 * Maps lightweight Supabase `kho` rows into merged app inventory immediately
 * (Phase 1) or with hydrated `ghi_chu` metadata (Phase 2), without blocking
 * category tabs (`Dây kéo`, `Nhãn`, `Bao bì`, `Phụ liệu khác`) and stock KPIs.
 */
export function buildRemoteAccessoryRows<T extends KhoAccessoryItem>(params: {
  remoteRows: RemoteKhoLightweightRow[];
  standardCatalog: T[];
  cachedMap: Map<string, T>;
  cachedImagesMap: Record<string, string>;
  remoteNotesMap?: Map<string, ParsedAccessoryNote>;
  hydratedNoteSkus?: Set<string>;
  deletedSkus?: Iterable<string>;
}): T[] {
  const {
    remoteRows,
    standardCatalog,
    cachedMap,
    cachedImagesMap,
    remoteNotesMap,
    hydratedNoteSkus,
    deletedSkus,
  } = params;

  const fallbackBySku = new Map<string, T>();
  for (const item of standardCatalog) {
    fallbackBySku.set(item.maVT, item);
  }

  const remote = remoteRows.map((row) => {
    const sku = String(row.sku || "").trim();
    const fallback = fallbackBySku.get(sku);
    const cached = cachedMap.get(sku);
    const resolvedMeta = resolveRemoteAccessoryMetadata({
      noteHydrated: Boolean(hydratedNoteSkus?.has(sku)),
      remoteNote: remoteNotesMap?.get(sku),
      cachedNote: parseAccessoryNote(cached?.ghiChu),
      cachedImage: cachedImagesMap[sku] || cached?.hinhAnh,
      fallbackNote: fallback?.ghiChu,
      fallbackImage: fallback?.hinhAnh,
    });

    return {
      ...(fallback || {}),
      maVT: sku,
      tenVT: row.ten_vt || fallback?.tenVT || sku,
      loai: row.loai_chi_tiet || fallback?.loai || "Phụ liệu",
      mauSac: row.mau_sac || "",
      dvt: row.dvt || "cái",
      donGia: Number(row.don_gia) || 0,
      tonKho: Number(row.ton_kho) || 0,
      tonToiThieu: Number(row.ton_toi_thieu) || 0,
      soCayNhap: Number(row.so_cay_nhap) || 0,
      tonCay: Number(row.ton_cay) || 0,
      tyLeHaoHut: Number(row.ty_le_hao_hut) || 0,
      kho: row.kho || "Kho phụ liệu",
      ghiChu: resolvedMeta.ghiChu,
      hinhAnh: resolvedMeta.hinhAnh,
    } as T;
  });

  return mergeAccessoryInventory(remote, standardCatalog, deletedSkus);
}

/**
 * Applies Phase-2 hydrated notes & images onto the current inventory list
 * without reverting concurrent edits to stock, price, or category fields.
 */
export function hydrateAccessoryNotesIntoList<T extends KhoAccessoryItem>(
  currentList: T[],
  hydratedNoteSkus: Set<string>,
  remoteNotesMap: Map<string, ParsedAccessoryNote>
): T[] {
  if (hydratedNoteSkus.size === 0 || currentList.length === 0) return currentList;
  let changed = false;
  const next = currentList.map((item) => {
    if (!hydratedNoteSkus.has(item.maVT)) return item;
    const hydrated = remoteNotesMap.get(item.maVT);
    const nextNote = hydrated?.note ?? "";
    const nextImg = hydrated?.imageUrl || undefined;
    if ((item.ghiChu || "") === nextNote && (item.hinhAnh || undefined) === nextImg) {
      return item;
    }
    changed = true;
    return {
      ...item,
      ghiChu: nextNote,
      hinhAnh: nextImg,
    };
  });
  return changed ? next : currentList;
}
