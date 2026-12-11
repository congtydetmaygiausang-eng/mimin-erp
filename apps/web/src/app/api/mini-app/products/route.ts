import { NextRequest } from "next/server";
import { fetchPublicMiniAppProducts } from "@/lib/zalo/mini-app-catalog";
import { corsJson, corsOptions } from "@/lib/zalo/mini-app-cors";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
    const loai = (req.nextUrl.searchParams.get("loai") || "").trim();
    const brand = (req.nextUrl.searchParams.get("brand") || "").trim().toLowerCase();

    const allProducts = await fetchPublicMiniAppProducts();
    const filtered = allProducts.filter((p) => {
      if (loai && loai !== "all" && p.loaiSP !== loai) return false;
      if (brand && brand !== "all" && !p.thuongHieu.toLowerCase().includes(brand)) return false;
      if (q) {
        const hay = `${p.maSP} ${p.tenSP} ${p.loaiSPLabel} ${p.chatLieu}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return corsJson(
      {
        ok: true,
        store: "POLOMIMIN",
        total: filtered.length,
        updatedAt: new Date().toISOString(),
        products: filtered,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return corsJson(
      { ok: false, error: err instanceof Error ? err.message : "Không tải được danh mục sản phẩm" },
      { status: 500 }
    );
  }
}
