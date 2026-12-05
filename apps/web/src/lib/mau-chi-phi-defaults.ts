export type ChiPhiMapLike = Record<string, number | string | undefined>;

export interface MauChiPhiTemplateLike {
  id: string;
  ten: string;
  chiPhi: ChiPhiMapLike;
}

export const DEFAULT_CHI_PHI_CO_DINH_FALLBACK: Record<string, number> = {
  "CHI PHÍ VẬN HÀNH": 4000,
};

function stripChiPhiAccents(value?: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function getPriorityRank(item: MauChiPhiTemplateLike): number {
  const normTen = stripChiPhiAccents(item.ten);
  const normKeys = Object.keys(item.chiPhi || {}).map(stripChiPhiAccents);
  const hasEntries = normKeys.length > 0 ? 0 : 10;

  if (normTen === "chi phi co dinh" || normTen.includes("chi phi co dinh")) {
    return 1 + hasEntries;
  }
  if (normTen === "chi phi van hanh" || normTen.includes("chi phi van hanh")) {
    return 2 + hasEntries;
  }
  if (normKeys.some((k) => k === "chi phi van hanh" || k.includes("chi phi van hanh"))) {
    return 3 + hasEntries;
  }
  if (normTen.includes("co dinh") || normTen.includes("van hanh")) {
    return 4 + hasEntries;
  }
  return 5 + hasEntries;
}

/**
 * Picks the default fixed-cost / operating-cost template from saved templates,
 * prioritizing "CHI PHÍ CỐ ĐỊNH" / "CHI PHÍ VẬN HÀNH".
 */
export function pickDefaultMauChiPhi<T extends MauChiPhiTemplateLike>(
  dsMauChiPhi: T[]
): T | null {
  if (!Array.isArray(dsMauChiPhi) || dsMauChiPhi.length === 0) return null;
  let best: T = dsMauChiPhi[0];
  let bestRank = getPriorityRank(best);

  for (let i = 1; i < dsMauChiPhi.length; i += 1) {
    const candidate = dsMauChiPhi[i];
    const rank = getPriorityRank(candidate);
    if (rank < bestRank) {
      best = candidate;
      bestRank = rank;
    }
  }
  return best;
}

function areChiPhiRecordsEqual(
  a?: ChiPhiMapLike,
  b?: ChiPhiMapLike
): boolean {
  const entriesA = Object.entries(a || {}).filter(([, val]) => val !== undefined);
  const entriesB = Object.entries(b || {}).filter(([, val]) => val !== undefined);
  if (entriesA.length === 0 || entriesA.length !== entriesB.length) return false;

  const mapB = new Map<string, number>();
  for (const [key, val] of entriesB) {
    mapB.set(stripChiPhiAccents(key), Number(val) || 0);
  }
  return entriesA.every(([key, val]) => {
    const norm = stripChiPhiAccents(key);
    return mapB.has(norm) && mapB.get(norm) === (Number(val) || 0);
  });
}

/**
 * Matches an active `chiPhiCoDinh` record back to a template ID so the UI selector
 * reflects the saved or default template name accurately.
 */
export function matchMauChiPhiId<T extends MauChiPhiTemplateLike>(
  dsMauChiPhi: T[],
  chiPhiCoDinh?: ChiPhiMapLike,
  savedMauChiPhiId?: string
): string {
  if (!Array.isArray(dsMauChiPhi) || dsMauChiPhi.length === 0) return "";

  if (savedMauChiPhiId) {
    const byId = dsMauChiPhi.find((m) => m.id === savedMauChiPhiId);
    if (byId) return byId.id;
  }

  const byContent = dsMauChiPhi.find((m) => areChiPhiRecordsEqual(chiPhiCoDinh, m.chiPhi));
  return byContent ? byContent.id : "";
}

/**
 * Determines whether the modal should auto-apply the default fixed-cost template.
 * Preserves existing non-empty fixed costs and non-draft orders untouched.
 */
export function shouldAutoApplyDefaultChiPhi(params: {
  isOpen: boolean;
  isEditing: boolean;
  trangThai?: string;
  currentChiPhi?: ChiPhiMapLike;
  savedMauChiPhiId?: string;
  userEdited: boolean;
}): boolean {
  const { isOpen, isEditing, trangThai, currentChiPhi, savedMauChiPhiId, userEdited } = params;
  if (!isOpen || userEdited || savedMauChiPhiId) return false;
  if (Object.keys(currentChiPhi || {}).length > 0) return false;
  if (isEditing && trangThai && trangThai !== "Nhap") return false;
  return true;
}

/**
 * Clones a fixed-cost map safely into normalized numeric `ChiPhiCoDinh` entries.
 */
export function cloneChiPhiMap(chiPhi?: ChiPhiMapLike): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [key, val] of Object.entries(chiPhi || {})) {
    if (key.trim()) next[key] = Number(val) || 0;
  }
  return next;
}

/**
 * Sums all fixed-cost entries per unit safely, supporting arbitrary template line-item keys
 * (e.g. "CHI PHÍ VẬN HÀNH", depreciation, packaging, etc.).
 */
export function sumChiPhiCoDinh(chiPhiCoDinh?: ChiPhiMapLike): number {
  return Object.values(chiPhiCoDinh || {}).reduce<number>(
    (sum, val) => sum + (Number(val) || 0),
    0
  );
}
