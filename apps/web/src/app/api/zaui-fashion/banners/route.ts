import { buildZauiFashionCatalog } from "@/lib/zalo/zaui-fashion-adapter";
import { corsJson, corsOptions } from "@/lib/zalo/mini-app-cors";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET() {
  try {
    const { banners } = await buildZauiFashionCatalog();
    return corsJson(banners);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lỗi tải banner ZaUI Fashion";
    return corsJson({ error: message }, { status: 500 });
  }
}
