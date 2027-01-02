import { resolveBoCoCatalogImage } from "../../../lib/data/bo-co-images";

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
  return /^BO-(0[1-9]|1[0-9]|2[0-8])$/.test((sku || "").trim().toUpperCase());
}

/**
 * Checks whether an accessory SKU is one of the 28 standard `NUT-01..NUT-28` slots.
 */
export function isStandardNutSku(sku: string): boolean {
  return /^NUT-(0[1-9]|1[0-9]|2[0-8])$/.test((sku || "").trim().toUpperCase());
}

/**
 * Checks whether an accessory row is a legacy `PL-001..PL-040` old-format Bo Cổ item
 * (e.g. `PL-001 BO TRẮNG` .. `PL-039`, shown as `#29..#67` before Bo standardization).
 */
export function isLegacyOldPlBoItem(
  item: Pick<KhoAccessoryItem, "maVT"> &
    Partial<Pick<KhoAccessoryItem, "tenVT" | "loai" | "ghiChu">>
): boolean {
  const sku = (item.maVT || "").trim().toUpperCase();
  if (!/^PL-0(?:0[1-9]|[1-3][0-9]|40)$/.test(sku)) return false;

  const ten = (item.tenVT || "").trim();
  const loai = (item.loai || "").trim().toLowerCase();
  const ghiChu = (item.ghiChu || "").trim().toLowerCase();
  if (/^bo\s+cổ\s+trơn\s*-/i.test(ten) || ghiChu.includes("đồng bộ từ vải")) {
    return false;
  }

  return (
    loai.includes("bo cổ") ||
    loai.includes("bo co") ||
    /^BO(?:\s+|-|$)/i.test(ten)
  );
}

/**
 * Checks whether an accessory row is an extended fabric-synced `BO-29+` Bo Cổ slot.
 */
export function isSyncedExtraBoItem(
  item: Pick<KhoAccessoryItem, "maVT"> &
    Partial<Pick<KhoAccessoryItem, "tenVT" | "loai" | "ghiChu">>
): boolean {
  const sku = (item.maVT || "").trim().toUpperCase();
  if (!/^BO-(?:29|[3-9]\d|[1-9]\d{2,})$/.test(sku)) return false;
  const ten = (item.tenVT || "").trim();
  const ghiChu = (item.ghiChu || "").trim().toLowerCase();
  return /^bo\s+cổ\s+trơn\s*-/i.test(ten) || ghiChu.includes("đồng bộ từ vải");
}

/**
 * Identifies legacy auto-generated `BO-*` / `B2D-*` / `NUT-*` / legacy `PL-001..PL-040` Bo
 * entries outside the standard & fabric-synced Bo structure so custom `PL-*` items
 * (`>= PL-041` or non-Bo items) remain intact.
 */
export function isLegacyReplacedAccessory(
  item: Pick<KhoAccessoryItem, "maVT"> &
    Partial<Pick<KhoAccessoryItem, "tenVT" | "loai" | "ghiChu">>
): boolean {
  const sku = (item.maVT || "").trim().toUpperCase();
  if (!sku) return false;
  if (sku.startsWith("B2D-")) return true;
  if (isLegacyOldPlBoItem(item)) return true;
  if (sku.startsWith("BO-") && !isStandardBoSku(sku) && !isSyncedExtraBoItem(item)) return true;
  if (sku.startsWith("NUT-") && !isStandardNutSku(sku)) return true;
  return false;
}

/**
 * Returns true if cached inventory still contains legacy `BO-*`/`B2D-*`/`NUT-*`/legacy `PL-*` Bo
 * entries that should be cleaned into the fabric-synced structure.
 */
export function hasLegacyReplacedAccessory(
  list: Iterable<
    Pick<KhoAccessoryItem, "maVT"> &
      Partial<Pick<KhoAccessoryItem, "tenVT" | "loai" | "ghiChu">>
  >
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
 * Chọn ảnh hiển thị ưu tiên cho phụ liệu: với các mã Bo cổ thuộc catalog 24 màu,
 * luôn ưu tiên `/company/bo-co/bo-XX.png` nếu ảnh hiện có rỗng, là swatch vải cũ
 * hoặc ảnh catalog bo-co cũ bị lệch màu.
 */
export function resolvePreferredAccessoryImage(params: {
  candidateUrl?: string | null;
  officialBoImg: string | null;
  fallbackUrl?: string | null;
}): string | undefined {
  const cleanCandidate = (params.candidateUrl || "").trim();
  if (params.officialBoImg) {
    if (
      !cleanCandidate ||
      isGenericFabricSwatchUrl(cleanCandidate) ||
      cleanCandidate.startsWith("/company/bo-co/")
    ) {
      return params.officialBoImg;
    }
    return cleanCandidate;
  }
  return cleanCandidate || (params.fallbackUrl || "").trim() || undefined;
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
  officialBoImg?: string | null;
}): { ghiChu: string; hinhAnh?: string } {
  const {
    noteHydrated,
    remoteNote,
    cachedNote,
    cachedImage,
    fallbackNote,
    fallbackImage,
    officialBoImg = null,
  } = params;

  if (noteHydrated) {
    return {
      ghiChu: remoteNote?.note ?? "",
      hinhAnh: resolvePreferredAccessoryImage({
        candidateUrl: remoteNote?.imageUrl,
        officialBoImg,
      }),
    };
  }

  return {
    ghiChu: cachedNote?.note || fallbackNote || "",
    hinhAnh: resolvePreferredAccessoryImage({
      candidateUrl: cachedImage || cachedNote?.imageUrl,
      officialBoImg,
      fallbackUrl: fallbackImage,
    }),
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
    const officialBoImg = resolveBoCoCatalogImage({
      maVT: sku,
      tenVT: row.ten_vt || fallback?.tenVT,
      loai: row.loai_chi_tiet || fallback?.loai,
      mauSac: row.mau_sac || fallback?.mauSac,
    });
    const resolvedMeta = resolveRemoteAccessoryMetadata({
      noteHydrated: Boolean(hydratedNoteSkus?.has(sku)),
      remoteNote: remoteNotesMap?.get(sku),
      cachedNote: parseAccessoryNote(cached?.ghiChu),
      cachedImage: cachedImagesMap[sku] || cached?.hinhAnh,
      fallbackNote: fallback?.ghiChu,
      fallbackImage: fallback?.hinhAnh,
      officialBoImg,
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
    const officialBoImg = resolveBoCoCatalogImage(item);
    const nextNote = hydrated?.note ?? "";
    const nextImg = resolvePreferredAccessoryImage({
      candidateUrl: hydrated?.imageUrl,
      officialBoImg,
    });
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

/**
 * Checks whether an image URL is a legacy/generic fabric swatch placeholder
 * (printed with "MẪU VẢI POLOMIN") rather than a dedicated accessory photo.
 */
export function isGenericFabricSwatchUrl(url: string | null | undefined): boolean {
  const normalized = (url || "").trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes("/kho-vai-moi/swatch_") ||
    normalized.includes("/swatches/vai-")
  );
}

function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapProductTitle(title: string, maxCharsPerLine = 22): string[] {
  const clean = title.trim();
  if (!clean) return ["Phụ liệu"];
  if (clean.length <= maxCharsPerLine) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === 1) {
        // Put remaining words on second line and trim cleanly if overly long
        const rest = [current, ...words.slice(words.indexOf(word) + 1)].join(" ");
        lines.push(rest.length > maxCharsPerLine + 4 ? `${rest.slice(0, maxCharsPerLine + 2)}…` : rest);
        return lines;
      }
    }
  }
  if (current && lines.length < 2) lines.push(current);
  return lines.slice(0, 2);
}

const ACCESSORY_COLOR_PALETTES: Array<{ keys: string[]; top: string; bottom: string; accent: string }> = [
  { keys: ["xanh lá", "xanh la", "green"], top: "#23693B", bottom: "#1D5730", accent: "#a7f3d0" },
  { keys: ["xanh đá", "xanh da", "đá 08", "da 08"], top: "#829AA5", bottom: "#637B86", accent: "#bae6fd" },
  { keys: ["đậu xanh", "dau xanh", "114"], top: "#90ab7b", bottom: "#6e8a59", accent: "#d9f99d" },
  { keys: ["xám xanh", "xam xanh", "111"], top: "#7b8e9c", bottom: "#586c7a", accent: "#cbd5e1" },
  { keys: ["xám môn", "xam mon", "109"], top: "#9b93a8", bottom: "#787085", accent: "#e9d5ff" },
  { keys: ["xám chì 035", "xam chi 035", "035", "xám chì", "xam chi", "066"], top: "#5E686C", bottom: "#475054", accent: "#e2e8f0" },
  { keys: ["nâu đất", "nau dat"], top: "#7c543c", bottom: "#593926", accent: "#fed7aa" },
  { keys: ["rêu 036", "reu 036", "036"], top: "#667062", bottom: "#4B5448", accent: "#d9f99d" },
  { keys: ["rêu", "reu"], top: "#687A5A", bottom: "#4E5E42", accent: "#d9f99d" },
  { keys: ["cổ vịt", "co vit", "012"], top: "#29506B", bottom: "#1A3649", accent: "#99f6e4" },
  { keys: ["xanh đen", "xanh den", "012 cm", "cm"], top: "#172E45", bottom: "#0D1B2A", accent: "#bfdbfe" },
  { keys: ["đen", "den", "black"], top: "#262626", bottom: "#121212", accent: "#e2e8f0" },
  { keys: ["xanh nhớt", "xanh nhot", "069"], top: "#3F614A", bottom: "#2B4433", accent: "#a7f3d0" },
  { keys: ["bò 068", "bo 068", "068"], top: "#5A543A", bottom: "#3E3A26", accent: "#fde68a" },
  { keys: ["bò", "bo 027", "027"], top: "#cb9159", bottom: "#a16b38", accent: "#fde68a" },
  { keys: ["đậu", "beige", "7036"], top: "#e2d9c8", bottom: "#cbbda6", accent: "#a7f3d0" },
  { keys: ["gừng", "gung", "040"], top: "#F4E9C6", bottom: "#DFCF9E", accent: "#fef08a" },
  { keys: ["kem vàng", "kem vang"], top: "#f4e09e", bottom: "#dcc373", accent: "#fef08a" },
  { keys: ["kem", "cream", "029", "108"], top: "#FCF8E3", bottom: "#EAE2BF", accent: "#fde68a" },
  { keys: ["xám trắng", "xam trang"], top: "#EBEBEB", bottom: "#D1D1D1", accent: "#99f6e4" },
  { keys: ["xám lợt", "xam lot", "061"], top: "#cdd6e0", bottom: "#aebbc9", accent: "#bae6fd" },
  { keys: ["xám nhạt", "xam nhat", "05", "81"], top: "#C4C4C4", bottom: "#A6A6A6", accent: "#e2e8f0" },
  { keys: ["xám ghi", "xam ghi"], top: "#B4B4B4", bottom: "#969696", accent: "#e2e8f0" },
  { keys: ["xám", "xam", "005"], top: "#9fa7b2", bottom: "#7d8591", accent: "#e2e8f0" },
  { keys: ["xanh ngọc", "xanh ngoc"], top: "#38c4b4", bottom: "#1d9c8d", accent: "#ccfbf1" },
  { keys: ["xanh bích", "xanh bich"], top: "#2f62e0", bottom: "#1b43b2", accent: "#bfdbfe" },
  { keys: ["cà phê", "ca phe", "cafe"], top: "#DDBB7E", bottom: "#C29C5B", accent: "#fed7aa" },
  { keys: ["ca cao", "cacao", "063"], top: "#5f4233", bottom: "#422c21", accent: "#fed7aa" },
  { keys: ["nâu", "nau", "11"], top: "#825b3e", bottom: "#5f4028", accent: "#fed7aa" },
  { keys: ["cỏ úa", "co ua", "044"], top: "#72663D", bottom: "#544A29", accent: "#ecfccb" },
  { keys: ["đỏ", "do 112", "red"], top: "#d94848", bottom: "#ad2c2c", accent: "#fecaca" },
  { keys: ["trắng", "trang", "white"], top: "#FFFFFF", bottom: "#EAECEF", accent: "#86efac" },
];

function resolveAccessoryColorTheme(loai?: string, mauSac?: string, tenVT?: string) {
  const colorHint = `${mauSac || ""} ${tenVT || ""}`.toLowerCase();
  for (const entry of ACCESSORY_COLOR_PALETTES) {
    if (entry.keys.some((k) => colorHint.includes(k))) {
      return entry;
    }
  }
  const cat = (loai || "").toLowerCase();
  if (cat.includes("bao")) return { top: "#eaf4ef", bottom: "#d2e7dc", accent: "#6ee7b7" };
  if (cat.includes("kéo") || cat.includes("keo")) return { top: "#ebeff4", bottom: "#d4dbe4", accent: "#fcd34d" };
  if (cat.includes("nhãn") || cat.includes("nhan")) return { top: "#f4efe6", bottom: "#e4dac9", accent: "#fda4af" };
  if (cat.includes("nút") || cat.includes("nut")) return { top: "#eef1f7", bottom: "#dce2ee", accent: "#a5b4fc" };
  if (cat.includes("bo")) return { top: "#e7f3f2", bottom: "#cde4e2", accent: "#5eead4" };
  return { top: "#eef2f6", bottom: "#dce3eb", accent: "#5eead4" };
}

function renderCategoryMotif(loai?: string): string {
  const cat = (loai || "").toLowerCase();
  if (cat.includes("nút") || cat.includes("nut")) {
    return `<g opacity="0.16" stroke="#1e293b" fill="none" stroke-width="2.5">
      <circle cx="332" cy="58" r="28" />
      <circle cx="324" cy="50" r="3" fill="#1e293b" />
      <circle cx="340" cy="50" r="3" fill="#1e293b" />
      <circle cx="324" cy="66" r="3" fill="#1e293b" />
      <circle cx="340" cy="66" r="3" fill="#1e293b" />
    </g>`;
  }
  if (cat.includes("kéo") || cat.includes("keo")) {
    return `<g opacity="0.16" stroke="#1e293b" fill="none" stroke-width="2.5">
      <rect x="318" y="34" width="24" height="36" rx="4" />
      <path d="M324 72 v160 M336 72 v160" stroke-dasharray="6 5" />
    </g>`;
  }
  if (cat.includes("bao") || cat.includes("túi")) {
    return `<g opacity="0.15" stroke="#0f766e" fill="none" stroke-width="2.5">
      <rect x="308" y="32" width="52" height="60" rx="6" />
      <line x1="308" y1="46" x2="360" y2="46" />
    </g>`;
  }
  if (cat.includes("nhãn") || cat.includes("tem")) {
    return `<g opacity="0.16" stroke="#9f1239" fill="none" stroke-width="2.5">
      <path d="M308 38 h36 l16 16 v32 h-52 z" />
      <circle cx="344" cy="54" r="3.5" fill="#9f1239" />
    </g>`;
  }
  if (cat.includes("bo")) {
    return `<g opacity="0.13" stroke="#0f172a" stroke-width="2">
      <line x1="0" y1="24" x2="400" y2="24" />
      <line x1="0" y1="44" x2="400" y2="44" />
      <line x1="0" y1="256" x2="400" y2="256" />
      <line x1="0" y1="276" x2="400" y2="276" />
    </g>`;
  }
  return `<g opacity="0.14" stroke="#0f766e" fill="none" stroke-width="2.5">
    <rect x="310" y="34" width="48" height="48" rx="10" />
    <line x1="320" y1="58" x2="348" y2="58" />
    <line x1="334" y1="44" x2="334" y2="72" />
  </g>`;
}

/**
 * Generates an inline SVG image with the exact accessory product name, SKU, category,
 * and color tint printed cleanly onto the card image (replacing generic "MẪU VẢI POLOMIN" swatches).
 */
export function buildAccessoryProductImageDataUrl(params: {
  maVT: string;
  tenVT?: string;
  loai?: string;
  mauSac?: string;
}): string {
  const boCoImg = resolveBoCoCatalogImage(params);
  if (boCoImg) return boCoImg;

  const sku = (params.maVT || "PL").trim();
  const productName = (params.tenVT || sku).trim();
  const category = (params.loai || "Phụ liệu").trim();
  const colorLabel = (params.mauSac || "").trim();
  const theme = resolveAccessoryColorTheme(category, colorLabel, productName);

  const lines = wrapProductTitle(productName, 21);
  const headerText = escapeXmlText(`${category.toUpperCase()} · ${sku.toUpperCase()}`);
  const footerText = escapeXmlText(
    colorLabel ? `MÀU: ${colorLabel.toUpperCase()} · KHO PHỤ LIỆU` : "MIMIN ERP · KHO PHỤ LIỆU"
  );

  const titleMarkup =
    lines.length === 1
      ? `<text x="200" y="156" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="20" font-weight="800">${escapeXmlText(lines[0])}</text>`
      : `<text x="200" y="142" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="16.5" font-weight="800">${escapeXmlText(lines[0])}</text><text x="200" y="165" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="16.5" font-weight="800">${escapeXmlText(lines[1])}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${theme.top}" />
      <stop offset="100%" stop-color="${theme.bottom}" />
    </linearGradient>
    <pattern id="weave" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
      <line x1="0" y1="0" x2="0" y2="16" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1.5" />
    </pattern>
  </defs>
  <rect width="400" height="300" fill="url(#bg)" />
  <rect width="400" height="300" fill="url(#weave)" />
  ${renderCategoryMotif(category)}
  <rect x="28" y="84" width="344" height="132" rx="16" fill="#262c34" fill-opacity="0.91" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1.2" />
  <text x="200" y="114" text-anchor="middle" fill="${theme.accent}" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="10.5" font-weight="700" letter-spacing="1.3">${headerText}</text>
  ${titleMarkup}
  <line x1="78" y1="181" x2="322" y2="181" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1" />
  <text x="200" y="200" text-anchor="middle" fill="#CBD5E1" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="9.5" font-weight="600" letter-spacing="0.9">${footerText}</text>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface FabricSyncInput {
  sku: string;
  ten_vt?: string | null;
  mau_sac?: string | null;
  ghi_chu?: string | null;
  hinh_anh?: string | null;
}

/**
 * Normalizes a Bo / Nút / Vải color name into an accent-free lowercase comparison key.
 */
export function normalizeAccessoryColorKey(raw: string | null | undefined): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/^(bo\s*co\s*(tron)?\s*[-–:]\s*|nut\s*[-–:]\s*|vai\s+)/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Resolves the canonical uppercase display color name from a Kho Vải Thành Phẩm row.
 */
export function resolveFabricSyncColorName(fabric: Pick<FabricSyncInput, "sku" | "ten_vt" | "mau_sac">): string {
  const raw = (fabric.mau_sac || fabric.ten_vt || fabric.sku || "")
    .trim()
    .replace(/^vải\s+/i, "")
    .trim();
  return raw ? raw.toLocaleUpperCase("vi-VN") : (fabric.sku || "").trim().toUpperCase();
}

function isBoCategoryRow(item: Pick<KhoAccessoryItem, "maVT" | "loai" | "tenVT">): boolean {
  const sku = (item.maVT || "").trim().toUpperCase();
  if (isStandardBoSku(sku)) return true;
  const loai = (item.loai || "").trim().toLowerCase();
  const ten = (item.tenVT || "").trim().toLowerCase();
  return loai.includes("bo cổ") || loai.includes("bo co") || ten.startsWith("bo cổ") || ten.startsWith("bo co");
}

function isCustomNonGenericImage(url: string | undefined): boolean {
  return Boolean(url && !isGenericFabricSwatchUrl(url));
}

export interface ReconcileBoNutResult<T extends KhoAccessoryItem> {
  nextInventory: T[];
  upsertedItems: T[];
  skusToDeleteRemote: string[];
  updatedCount: number;
  addedBoCount: number;
  cleanedCount: number;
}

/**
 * Synchronizes Bo Cổ & Nút inventory with active fabrics in Kho Vải Thành Phẩm:
 * - Preserves live stock, unit price, minimum threshold, and custom uploaded images
 * - Keeps deleted SKUs excluded and flags legacy/deleted SKUs for remote Supabase cleanup
 * - Adds missing fabric colors from Kho Vải Thành Phẩm as `PL-XXX` `Bo cổ` items
 */
export function reconcileBoAndNutWithKhoVai<T extends KhoAccessoryItem>(params: {
  currentInventory: T[];
  standardCatalog: T[];
  fabrics: FabricSyncInput[];
  deletedSkus?: Iterable<string>;
  remoteAllSkus?: Iterable<string>;
}): ReconcileBoNutResult<T> {
  const { currentInventory, standardCatalog, fabrics, deletedSkus, remoteAllSkus } = params;

  const deletedSet = new Set<string>();
  if (deletedSkus) {
    for (const raw of deletedSkus) {
      const upper = (raw || "").trim().toUpperCase();
      if (upper) deletedSet.add(upper);
    }
  }

  const skusToDeleteSet = new Set<string>(deletedSet);
  const existingBySku = new Map<string, T>();
  for (const item of currentInventory) {
    const sku = (item.maVT || "").trim();
    const upper = sku.toUpperCase();
    if (!upper) continue;
    if (isLegacyReplacedAccessory(item)) {
      skusToDeleteSet.add(upper);
      continue;
    }
    if (!deletedSet.has(upper)) {
      existingBySku.set(upper, item);
    }
  }

  const fabricBySku = new Map<string, FabricSyncInput>();
  const fabricByColor = new Map<string, FabricSyncInput>();
  for (const f of fabrics) {
    const sku = (f.sku || "").trim().toUpperCase();
    if (sku) fabricBySku.set(sku, f);
    const key = normalizeAccessoryColorKey(resolveFabricSyncColorName(f));
    if (key && !fabricByColor.has(key)) fabricByColor.set(key, f);
  }

  const findMatchingFabric = (targetVaiSku: string, fallbackColor: string): FabricSyncInput | undefined => {
    const bySku = fabricBySku.get(targetVaiSku.toUpperCase());
    if (bySku) return bySku;
    const colorKey = normalizeAccessoryColorKey(fallbackColor);
    return colorKey ? fabricByColor.get(colorKey) : undefined;
  };

  const standardBySku = new Map<string, T>();
  for (const item of standardCatalog) {
    const upper = (item.maVT || "").trim().toUpperCase();
    if (upper) standardBySku.set(upper, item);
  }

  let updatedCount = 0;

  const preservedOthers = currentInventory.filter((item) => {
    const sku = (item.maVT || "").trim();
    const upper = sku.toUpperCase();
    const isNumberedBoSlot = /^BO-\d+$/i.test(upper);
    return (
      Boolean(sku) &&
      !deletedSet.has(upper) &&
      !(fabrics.length > 0 && isNumberedBoSlot) &&
      !isStandardBoSku(sku) &&
      !isStandardNutSku(sku) &&
      !isLegacyReplacedAccessory(item)
    );
  });

  const knownSkus = new Set<string>();
  for (const sku of [
    ...currentInventory.map((i) => i.maVT),
    ...standardCatalog.map((i) => i.maVT),
    ...deletedSet,
    ...(remoteAllSkus || []),
  ]) {
    const upper = (sku || "").trim().toUpperCase();
    if (upper) knownSkus.add(upper);
  }

  const nextSequentialBoSku = (() => {
    let seq = 1;
    return (): string => {
      while (deletedSet.has(`BO-${String(seq).padStart(2, "0")}`)) {
        seq += 1;
      }
      const sku = `BO-${String(seq).padStart(2, "0")}`;
      seq += 1;
      return sku;
    };
  })();

  const existingBoByColor = new Map<string, T>();
  for (const item of currentInventory) {
    const sku = (item.maVT || "").trim().toUpperCase();
    if (!/^BO-\d+$/i.test(sku) || deletedSet.has(sku) || isLegacyReplacedAccessory(item)) continue;
    const key = normalizeAccessoryColorKey(item.mauSac || item.tenVT);
    if (!key) continue;
    const prev = existingBoByColor.get(key);
    if (!prev || (Number(item.tonKho) || 0) > (Number(prev.tonKho) || 0)) {
      existingBoByColor.set(key, item);
    }
  }

  const syncedBo: T[] = [];
  const addedBoItems: T[] = [];
  const claimedBoSkus = new Set<string>();
  const customBoColors = new Set<string>();
  for (const item of preservedOthers.filter(isBoCategoryRow)) {
    const key = normalizeAccessoryColorKey(item.mauSac || item.tenVT);
    if (key) customBoColors.add(key);
  }

  if (fabrics.length > 0) {
    // Nguồn chuẩn tuyệt đối: Chỉ giữ & đánh số tuần tự BO-01..BO-NN theo đúng danh sách Kho Vải Thành Phẩm hiện có.
    const sortedFabrics = [...fabrics].sort((a, b) =>
      String(a.sku || "").localeCompare(String(b.sku || ""), undefined, { numeric: true })
    );
    const coveredBoColors = new Set<string>();

    for (const fabric of sortedFabrics) {
      const colorName = resolveFabricSyncColorName(fabric);
      const colorKey = normalizeAccessoryColorKey(colorName);
      if (!colorKey || coveredBoColors.has(colorKey)) continue;

      const byColor = existingBoByColor.get(colorKey);
      // Nếu màu này đã có mã PL-* riêng trong kho và chưa có mã BO-XX cùng màu thì không tạo trùng
      if (!byColor && customBoColors.has(colorKey)) {
        coveredBoColors.add(colorKey);
        continue;
      }

      const canonicalSku = nextSequentialBoSku();
      coveredBoColors.add(colorKey);
      claimedBoSkus.add(canonicalSku);
      knownSkus.add(canonicalSku);

      const fallback = standardBySku.get(canonicalSku);
      const candidateBySku = existingBySku.get(canonicalSku);
      const sameColorBySku =
        candidateBySku && normalizeAccessoryColorKey(candidateBySku.mauSac || candidateBySku.tenVT) === colorKey
          ? candidateBySku
          : undefined;
      // Luôn ưu tiên bản ghi cùng màu (hoặc cùng mã nếu màu khớp) để bảo toàn tồn kho & đơn giá khi đánh số lại BO-01..BO-27
      const existing = byColor || sameColorBySku;
      const fabricImg =
        fabric.hinh_anh || parseAccessoryNote(fabric.ghi_chu).imageUrl || "";
      const catalogBoImg = resolveBoCoCatalogImage({
        maVT: canonicalSku,
        tenVT: `Bo Cổ Trơn - ${colorName}`,
        loai: existing?.loai || fallback?.loai || "Bo cổ",
        mauSac: colorName,
      });
      const preservedImg =
        resolvePreferredAccessoryImage({
          candidateUrl: existing?.hinhAnh,
          officialBoImg: catalogBoImg,
        }) ||
        (isCustomNonGenericImage(existing?.hinhAnh)
          ? existing?.hinhAnh
          : catalogBoImg || fabricImg || existing?.hinhAnh || fallback?.hinhAnh);

      const builtItem = {
        ...(fallback || {}),
        ...(existing || {}),
        maVT: canonicalSku,
        tenVT: `Bo Cổ Trơn - ${colorName}`,
        loai: existing?.loai || fallback?.loai || "Bo cổ",
        mauSac: colorName,
        dvt: existing?.dvt || fallback?.dvt || "bộ",
        donGia: existing?.donGia ?? fallback?.donGia ?? 6000,
        tonKho: existing?.tonKho ?? fallback?.tonKho ?? 0,
        tonToiThieu: existing?.tonToiThieu ?? fallback?.tonToiThieu ?? 0,
        soCayNhap: existing?.soCayNhap ?? fallback?.soCayNhap ?? 0,
        tonCay: existing?.tonCay ?? fallback?.tonCay ?? 0,
        tyLeHaoHut: existing?.tyLeHaoHut ?? fallback?.tyLeHaoHut ?? 0,
        kho: existing?.kho || fallback?.kho || "Kho phụ liệu",
        hinhAnh: preservedImg,
        ghiChu: `Đồng bộ từ vải ${fabric.sku} (${colorName})`,
      } as T;

      if (candidateBySku) {
        updatedCount += 1;
        syncedBo.push(builtItem);
      } else {
        addedBoItems.push(builtItem);
      }
    }

    // Mọi mã BO-\d+ thừa/trùng/vượt ngoài dãy BO-01..BO-NN bị dọn sạch
    for (const item of currentInventory) {
      const upper = (item.maVT || "").trim().toUpperCase();
      if (/^BO-\d+$/i.test(upper) && !claimedBoSkus.has(upper)) {
        skusToDeleteSet.add(upper);
      }
    }
  } else {
    for (const defaultBo of standardCatalog.filter(
      (item) => isStandardBoSku(item.maVT) && !deletedSet.has(item.maVT.trim().toUpperCase())
    )) {
      const upper = defaultBo.maVT.trim().toUpperCase();
      const existing = existingBySku.get(upper);
      const vaiSku = upper.replace("BO-", "VAI-");
      const matchedFabric = findMatchingFabric(vaiSku, existing?.mauSac || defaultBo.mauSac);
      const colorName = matchedFabric
        ? resolveFabricSyncColorName(matchedFabric)
        : (existing?.mauSac || defaultBo.mauSac);
      const fabricImg =
        matchedFabric?.hinh_anh || parseAccessoryNote(matchedFabric?.ghi_chu).imageUrl || "";
      const catalogBoImg = resolveBoCoCatalogImage({
        maVT: defaultBo.maVT,
        tenVT: `Bo Cổ Trơn - ${colorName}`,
        loai: existing?.loai || defaultBo.loai,
        mauSac: colorName,
      });
      const preservedImg =
        resolvePreferredAccessoryImage({
          candidateUrl: existing?.hinhAnh,
          officialBoImg: catalogBoImg,
        }) ||
        (isCustomNonGenericImage(existing?.hinhAnh)
          ? existing?.hinhAnh
          : catalogBoImg || fabricImg || existing?.hinhAnh || defaultBo.hinhAnh);

      updatedCount += 1;
      claimedBoSkus.add(upper);
      syncedBo.push({
        ...defaultBo,
        ...(existing || {}),
        maVT: defaultBo.maVT,
        tenVT: `Bo Cổ Trơn - ${colorName}`,
        loai: existing?.loai || defaultBo.loai,
        mauSac: colorName,
        dvt: existing?.dvt || defaultBo.dvt,
        donGia: existing?.donGia ?? defaultBo.donGia,
        tonKho: existing?.tonKho ?? defaultBo.tonKho,
        tonToiThieu: existing?.tonToiThieu ?? defaultBo.tonToiThieu,
        soCayNhap: existing?.soCayNhap ?? defaultBo.soCayNhap ?? 0,
        tonCay: existing?.tonCay ?? defaultBo.tonCay ?? 0,
        tyLeHaoHut: existing?.tyLeHaoHut ?? defaultBo.tyLeHaoHut ?? 0,
        kho: existing?.kho || defaultBo.kho || "Kho phụ liệu",
        hinhAnh: preservedImg,
        ghiChu: matchedFabric
          ? `Đồng bộ từ vải ${matchedFabric.sku} (${colorName})`
          : existing?.ghiChu || defaultBo.ghiChu,
      });
    }
  }

  const syncedNut: T[] = standardCatalog
    .filter((item) => isStandardNutSku(item.maVT) && !deletedSet.has(item.maVT.trim().toUpperCase()))
    .map((defaultNut) => {
      const upper = defaultNut.maVT.trim().toUpperCase();
      const existing = existingBySku.get(upper);
      const vaiSku = upper.replace("NUT-", "VAI-");
      const matchedFabric = findMatchingFabric(vaiSku, existing?.mauSac || defaultNut.mauSac);
      const colorName = matchedFabric
        ? resolveFabricSyncColorName(matchedFabric)
        : (existing?.mauSac || defaultNut.mauSac);
      const fabricImg =
        matchedFabric?.hinh_anh || parseAccessoryNote(matchedFabric?.ghi_chu).imageUrl || "";
      const preservedImg = isCustomNonGenericImage(existing?.hinhAnh)
        ? existing?.hinhAnh
        : fabricImg || existing?.hinhAnh || defaultNut.hinhAnh;

      updatedCount += 1;
      return {
        ...defaultNut,
        ...(existing || {}),
        maVT: defaultNut.maVT,
        tenVT: `Nút - ${colorName}`,
        loai: existing?.loai || defaultNut.loai,
        mauSac: colorName,
        dvt: existing?.dvt || defaultNut.dvt,
        donGia: existing?.donGia ?? defaultNut.donGia,
        tonKho: existing?.tonKho ?? defaultNut.tonKho,
        tonToiThieu: existing?.tonToiThieu ?? defaultNut.tonToiThieu,
        soCayNhap: existing?.soCayNhap ?? defaultNut.soCayNhap ?? 0,
        tonCay: existing?.tonCay ?? defaultNut.tonCay ?? 0,
        tyLeHaoHut: existing?.tyLeHaoHut ?? defaultNut.tyLeHaoHut ?? 0,
        kho: existing?.kho || defaultNut.kho || "Kho phụ liệu",
        hinhAnh: preservedImg,
        ghiChu: matchedFabric
          ? `Đồng bộ từ vải ${matchedFabric.sku} (${colorName})`
          : existing?.ghiChu || defaultNut.ghiChu,
      };
    });

  const mergeExcludedSkus = new Set<string>(skusToDeleteSet);
  if (fabrics.length > 0) {
    for (const item of standardCatalog) {
      const upper = (item.maVT || "").trim().toUpperCase();
      if (/^BO-\d+$/i.test(upper) && !claimedBoSkus.has(upper)) {
        mergeExcludedSkus.add(upper);
      }
    }
  }

  const sortedSyncedAndAddedBo = [...syncedBo, ...addedBoItems].sort((a, b) =>
    a.maVT.localeCompare(b.maVT, undefined, { numeric: true })
  );

  const effectiveStandardCatalog =
    fabrics.length > 0
      ? [
          ...standardCatalog.filter((item) => !/^BO-\d+$/i.test((item.maVT || "").trim())),
          ...sortedSyncedAndAddedBo,
        ]
      : standardCatalog;

  const combined = mergeAccessoryInventory(
    [...sortedSyncedAndAddedBo, ...syncedNut, ...preservedOthers],
    effectiveStandardCatalog,
    mergeExcludedSkus
  );

  // Also ensure any preserved `BO-29+` items whose color stays valid are refreshed
  const upsertedItems = [
    ...syncedBo,
    ...syncedNut,
    ...preservedOthers.filter(isSyncedExtraBoItem),
    ...addedBoItems,
  ];
  const cleanedCount = currentInventory.filter((item) => {
    const upper = (item.maVT || "").trim().toUpperCase();
    return (
      isLegacyReplacedAccessory(item) ||
      (fabrics.length > 0 && /^BO-\d+$/i.test(upper) && !claimedBoSkus.has(upper))
    );
  }).length;

  return {
    nextInventory: combined,
    upsertedItems,
    skusToDeleteRemote: Array.from(skusToDeleteSet),
    updatedCount,
    addedBoCount: addedBoItems.length,
    cleanedCount,
  };
}
