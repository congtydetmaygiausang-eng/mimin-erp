import type { KhoAccessoryItem } from "@/app/(main)/kho-phu-lieu/accessory-utils";
import { isFabricMatchingTerm } from "@/lib/ai-chia-cum-vai";
import type { SelectOption } from "@/lib/data/ke-hoach-30-ngay-store";
import { getLoaiSanPhamRule } from "@/lib/data/reference-master-store";
import type { KhoVai } from "@/lib/data/real-data";

/** Chuẩn hóa chuỗi tiếng Việt để đối soát gần đúng với Kho Vải / Kho Phụ Liệu. */
export function normalizeKhoText(raw?: string | null): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/\bx\s*\.\s*den\b/gi, "xanh den")
    .replace(/\bx\s*\.\s*nhot\b/gi, "xanh nhot")
    .replace(/\bx\s*\.\s*lot\b/gi, "xanh lot")
    .replace(/\bx\s*\.\s*da\b/gi, "xanh da")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

function stripKhoPrefix(norm: string): string {
  return norm
    .replace(/^bo\s*co\s*(tron\s*-\s*)?/i, "")
    .replace(/^nut\s*-\s*/i, "")
    .replace(/^vai[-\s]*\d+\s*/i, "")
    .trim();
}

export function getKhoVaiCanonicalValue(v: KhoVai): string {
  return (v.tenChuan || v.tenVT || v.mauSac || "").trim();
}

export function getKhoVaiDisplayCode(v: KhoVai): string {
  return (v.maMoi || v.maVT || "").trim();
}

/** Danh sách option Màu Áo / Màu Quần 100% chuẩn từ Kho Vải (kèm Mã Vải · Tên Vải + Tồn kho). */
export function buildKhoVaiSelectOptions(khoVaiList: KhoVai[]): SelectOption[] {
  const map = new Map<string, SelectOption>();
  for (const v of khoVaiList) {
    const canonical = getKhoVaiCanonicalValue(v);
    if (!canonical || map.has(canonical)) continue;
    const code = getKhoVaiDisplayCode(v);
    const tonKg = Number(v.tonKho) || 0;
    map.set(canonical, {
      value: canonical,
      label: code
        ? `${code} · ${canonical} (${tonKg.toLocaleString("vi-VN")} kg)`
        : `${canonical} (${tonKg.toLocaleString("vi-VN")} kg)`,
    });
  }
  return Array.from(map.values());
}

/** Tìm bản ghi Kho Vải khớp với tên màu / mã vải đang lưu ở KHSX. */
export function resolveKhoVaiMatch(
  rawValue: string | undefined | null,
  khoVaiList: KhoVai[]
): KhoVai | undefined {
  const raw = (rawValue || "").trim();
  if (!raw || khoVaiList.length === 0) return undefined;

  const normRaw = normalizeKhoText(raw);
  const strippedRaw = stripKhoPrefix(normRaw);

  // 1. Khớp chính xác theo mã hoặc tên chuẩn trước
  const exact = khoVaiList.find((v) => {
    const candidates = [v.tenChuan, v.tenVT, v.maMoi, v.maVT, v.mauChuan, v.mauSac];
    return candidates.some((c) => {
      const nc = normalizeKhoText(c);
      return nc && (nc === normRaw || nc === strippedRaw);
    });
  });
  if (exact) return exact;

  // 2. Khớp bằng engine isFabricMatchingTerm
  const byEngine = khoVaiList.find((v) =>
    isFabricMatchingTerm(
      {
        maVT: v.maVT,
        maMoi: v.maMoi,
        tenVT: v.tenChuan || v.tenVT,
        mauSac: v.mauChuan || v.mauSac,
      },
      raw
    )
  );
  if (byEngine) return byEngine;

  // 3. Fallback theo từ khóa tên màu sau khi bỏ tiền tố VAI-xx
  if (!strippedRaw) return undefined;
  return khoVaiList.find((v) => {
    const hay = normalizeKhoText(`${v.tenChuan || ""} ${v.tenVT || ""} ${v.mauChuan || ""} ${v.mauSac || ""}`);
    return hay.includes(strippedRaw);
  });
}

export function resolveKhoVaiCanonical(
  rawValue: string | undefined | null,
  khoVaiList: KhoVai[]
): string {
  const matched = resolveKhoVaiMatch(rawValue, khoVaiList);
  return matched ? getKhoVaiCanonicalValue(matched) : (rawValue || "").trim();
}

/** Danh sách option Phụ Liệu 1-1 trực tiếp từ Kho Phụ Liệu (không trộn danh mục tĩnh hay Kho Vải). */
export function buildKhoPhuLieuSelectOptions(
  khoPhuLieuList: KhoAccessoryItem[],
  categoryKeyword: string
): SelectOption[] {
  const kw = normalizeKhoText(categoryKeyword);
  const map = new Map<string, SelectOption>();
  for (const p of khoPhuLieuList) {
    const hay = normalizeKhoText(`${p.loai} ${p.tenVT}`);
    if (!hay.includes(kw)) continue;
    const val = (p.tenVT || "").trim();
    if (!val || map.has(val)) continue;
    const code = (p.maMoi || p.maVT || "").trim();
    const ton = (Number(p.tonKho) || 0).toLocaleString("vi-VN");
    const dvt = (p.dvt || "").trim();
    map.set(val, {
      value: val,
      label: code ? `${code} · ${val} (Tồn: ${ton} ${dvt})` : `${val} (Tồn: ${ton} ${dvt})`,
    });
  }
  return Array.from(map.values());
}

/** Tìm item Kho Phụ Liệu khớp 1-1 với giá trị đang lưu (hoặc gợi ý theo màu áo). */
export function resolveKhoPhuLieuMatch(
  rawValue: string | undefined | null,
  categoryKeyword: string,
  khoPhuLieuList: KhoAccessoryItem[],
  fallbackColorHint?: string | null
): KhoAccessoryItem | undefined {
  const kw = normalizeKhoText(categoryKeyword);
  const candidates = khoPhuLieuList.filter((p) =>
    normalizeKhoText(`${p.loai} ${p.tenVT}`).includes(kw)
  );
  if (candidates.length === 0) return undefined;

  const tryMatchTerm = (term?: string | null): KhoAccessoryItem | undefined => {
    const normTerm = normalizeKhoText(term);
    if (!normTerm) return undefined;
    const clean = stripKhoPrefix(normTerm);

    const exact = candidates.find((p) => {
      const nt = normalizeKhoText(p.tenVT);
      const nc = normalizeKhoText(p.tenChuan);
      const nm = normalizeKhoText(p.maMoi || p.maVT);
      return nt === normTerm || nc === normTerm || nm === normTerm;
    });
    if (exact) return exact;

    if (!clean) return undefined;
    return candidates.find((p) => {
      const hay = normalizeKhoText(`${p.tenVT} ${p.tenChuan || ""} ${p.mauSac || ""}`);
      const colorNorm = normalizeKhoText(p.mauSac);
      return hay.includes(clean) || (colorNorm.length >= 2 && clean.includes(colorNorm));
    });
  };

  return tryMatchTerm(rawValue) || tryMatchTerm(fallbackColorHint);
}

export function resolveKhoPhuLieuTenVT(
  rawValue: string | undefined | null,
  categoryKeyword: string,
  khoPhuLieuList: KhoAccessoryItem[],
  fallbackColorHint?: string | null
): string {
  const matched = resolveKhoPhuLieuMatch(rawValue, categoryKeyword, khoPhuLieuList, fallbackColorHint);
  return matched ? matched.tenVT : (rawValue || "").trim();
}

export function isAoTruOrBoTru(loaiSP?: string): boolean {
  const rule = getLoaiSanPhamRule(loaiSP);
  if (rule) return rule.coNut;
  const norm = normalizeKhoText(loaiSP);
  return norm.includes("tru");
}

export function isBoOrQuan(loaiSP?: string): boolean {
  const rule = getLoaiSanPhamRule(loaiSP);
  if (rule) return rule.coQuan;
  const norm = normalizeKhoText(loaiSP);
  return norm.includes("bo") || norm.includes("quan");
}

/**
 * Chuẩn hóa 1-1 phụ liệu đóng gói & phụ liệu may theo Thương hiệu (Polomimin / ManPJ)
 * và 4 mẫu sản phẩm (Áo Tròn, Bộ Tròn, Áo Trụ, Bộ Trụ) từ Kho Phụ Liệu thật.
 */
export function resolveStandardMaterialsByBrandAndProduct(params: {
  thuongHieu: "polomimin" | "manpj";
  loaiSP: string;
  mauAo?: string;
  khoPhuLieuList: KhoAccessoryItem[];
}): {
  baoBi: string;
  nhan: string;
  theBai: string;
  lungThun: string;
  dayKeo: string;
  nut: string;
} {
  const { thuongHieu, loaiSP, mauAo, khoPhuLieuList } = params;
  const brandHint = thuongHieu === "manpj" ? "man pj" : "polomimin";
  const brandFallbackHint = thuongHieu === "manpj" ? "manpj" : "polomimin";

  const pickByBrand = (kw: string, defaultLabel: string): string => {
    const bySpace = resolveKhoPhuLieuMatch(brandHint, kw, khoPhuLieuList);
    if (bySpace) return bySpace.tenVT;
    const byCompact = resolveKhoPhuLieuMatch(brandFallbackHint, kw, khoPhuLieuList);
    if (byCompact) return byCompact.tenVT;
    return defaultLabel;
  };

  const baoBi = pickByBrand("bao bi", thuongHieu === "manpj" ? "Bao bì ManPJ" : "Bao bì Polomimin");
  const nhan = pickByBrand("nhan", thuongHieu === "manpj" ? "Nhãn size ép Man PJ" : "Nhãn size ép Polomimin");
  const theBai = pickByBrand("the bai", thuongHieu === "manpj" ? "Thẻ bài Man PJ" : "Thẻ bài Polomimin");

  const hasQuan = isBoOrQuan(loaiSP);
  const hasTru = isAoTruOrBoTru(loaiSP);

  const lungThun = hasQuan
    ? resolveKhoPhuLieuTenVT("Thun quần", "thun", khoPhuLieuList)
    : "";
  const dayKeo = hasQuan
    ? resolveKhoPhuLieuTenVT("Dây kéo", "day keo", khoPhuLieuList)
    : "";
  const nut = hasTru && mauAo
    ? resolveKhoPhuLieuTenVT(undefined, "nut", khoPhuLieuList, mauAo)
    : "";

  return { baoBi, nhan, theBai, lungThun, dayKeo, nut };
}
