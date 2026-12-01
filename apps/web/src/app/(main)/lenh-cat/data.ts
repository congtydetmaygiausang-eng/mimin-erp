// ============ FILTER STATUS ============
// Tach tu page.tsx (2026-08-05 - toi uu B.7)

import type { TrangThaiLenhCat } from "@/lib/data/lenh-cat-store";

export type FilterLenhCatTab = "ALL" | TrangThaiLenhCat | "DA_AN";

export const FILTER_STATUSES: FilterLenhCatTab[] = ["ALL", "Nhap", "DaTao", "DangCat", "HoanThanh", "ChuyenTiep", "DA_AN"];
