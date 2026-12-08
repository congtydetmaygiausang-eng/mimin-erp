import type { DoiTacGiaCong } from "@/lib/doi-tac-gia-cong";

export interface AssigneeQuotaInfo {
  daNhan: number;
  toiThieu: number;
  chenhLech: number;
  monthLabel: string;
  soLenh?: number;
}

export interface AssigneeOption {
  ma: string;
  ten: string;
  keywords?: string;
  quota?: AssigneeQuotaInfo;
}

/**
 * Chuẩn hóa chuỗi tiếng Việt không dấu, chữ thường để tìm kiếm nhanh không phân biệt dấu/hoa thường.
 */
export function normalizeSearchText(input: string): string {
  return (input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * Lọc danh sách xưởng gia công / nhân viên theo từ khóa tìm kiếm (hỗ trợ có dấu & không dấu).
 */
export function filterAssigneeOptions<T extends AssigneeOption>(
  options: T[],
  query: string
): T[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return options;

  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  return options.filter((opt) => {
    const quotaKeywords = opt.quota
      ? (opt.quota.chenhLech < 0 ? "thieu thieu hang" : "du du hang")
      : "";
    const haystack = normalizeSearchText(
      `${opt.ma} ${opt.ten} ${opt.keywords || ""} ${quotaKeywords}`
    );
    return terms.every((term) => haystack.includes(term));
  });
}

const LEGACY_PARTNER_ALIASES: Record<string, string> = {
  "gc co lien co tron": "GC-TRON-006",
};

/**
 * Hợp nhất danh sách đối tác live (Supabase/localStorage) với danh sách chuẩn trong code,
 * giữ nguyên đối tác mới được thêm từ trang Đối tác gia công, loại bỏ mã đã xóa và cập nhật tên/vị trí chuẩn.
 */
export function mergeOutsourcePartners(
  livePartners: DoiTacGiaCong[] | null | undefined,
  staticPartners: DoiTacGiaCong[],
  deletedCodes?: Iterable<string>
): DoiTacGiaCong[] {
  const deletedSet = new Set<string>();
  if (deletedCodes) {
    for (const c of deletedCodes) {
      const normalized = (c || "").trim().toUpperCase();
      if (normalized) deletedSet.add(normalized);
    }
  }
  for (const live of livePartners || []) {
    if ((live.trangThai as string) === "da_xoa") {
      const normalized = (live.ma || "").trim().toUpperCase();
      if (normalized) deletedSet.add(normalized);
    }
  }

  const map = new Map<string, DoiTacGiaCong>();

  for (const item of staticPartners) {
    const key = item.ma.toUpperCase();
    if (deletedSet.has(key)) continue;
    map.set(key, item);
  }

  for (const live of livePartners || []) {
    const key = (live.ma || "").trim().toUpperCase();
    if (!key || deletedSet.has(key)) continue;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, live);
      continue;
    }

    const normalizedLiveName = normalizeSearchText(live.tenDonVi || "");
    const shouldKeepStaticName =
      LEGACY_PARTNER_ALIASES[normalizedLiveName] === existing.ma &&
      Boolean(existing.tenDonVi);

    map.set(key, {
      ...existing,
      ...live,
      tenDonVi: shouldKeepStaticName ? existing.tenDonVi : (live.tenDonVi || existing.tenDonVi),
      stt: existing.stt ?? live.stt,
      chuyenMonChiTiet: Array.isArray(live.chuyenMonChiTiet)
        ? live.chuyenMonChiTiet.length > 0
          ? live.chuyenMonChiTiet
          : existing.chuyenMonChiTiet
        : existing.chuyenMonChiTiet,
    });
  }

  return Array.from(map.values()).sort((a, b) => (a.stt ?? 999) - (b.stt ?? 999));
}

export type PartnerFilterCategory = "ALL" | "GC-IN" | "GC-QUAN" | "GC-TRON" | "GC-TRU";

/**
 * Kiểm tra đối tác có thuộc nhóm lọc chuyên môn hay không (hỗ trợ cả mã GC-* lẫn chuyenMonChiTiet).
 */
export function matchesPartnerCategory(
  partner: DoiTacGiaCong,
  category: PartnerFilterCategory
): boolean {
  if (category === "ALL") return true;
  if (partner.ma.startsWith(`${category}-`)) return true;
  const details = (partner.chuyenMonChiTiet || []).map((x) => normalizeSearchText(x));
  if (category === "GC-TRON") return details.some((d) => d.includes("tron"));
  if (category === "GC-TRU") return details.some((d) => d.includes("tru"));
  if (category === "GC-QUAN") return details.some((d) => d.includes("quan"));
  if (category === "GC-IN") return details.some((d) => d.includes("in") || d.includes("theu") || d.includes("dap"));
  return false;
}

/**
 * Lọc danh sách đối tác gia công theo từ khóa (có dấu/không dấu), nhóm công đoạn và trạng thái.
 */
export function filterOutsourceDirectory(
  partners: DoiTacGiaCong[],
  params: {
    search?: string;
    category?: PartnerFilterCategory;
    trangThai?: "ALL" | "dang_hop_tac" | "ngung_hop_tac";
  }
): DoiTacGiaCong[] {
  const query = normalizeSearchText(params.search || "");
  const terms = query ? query.split(/\s+/).filter(Boolean) : [];
  const category = params.category || "ALL";
  const trangThai = params.trangThai || "ALL";

  return partners.filter((d) => {
    if (!matchesPartnerCategory(d, category)) return false;
    if (trangThai !== "ALL" && d.trangThai !== trangThai) return false;
    if (terms.length === 0) return true;

    const haystack = normalizeSearchText(
      [
        d.ma,
        d.tenDonVi,
        d.nguoiLienHe,
        d.sdt,
        d.diaChi,
        d.maSoThue,
        d.chuyenMon,
        d.ghiChu,
        ...(d.chuyenMonChiTiet || []),
      ]
        .filter(Boolean)
        .join(" ")
    );
    return terms.every((t) => haystack.includes(t));
  });
}
