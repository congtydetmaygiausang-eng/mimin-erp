import { buildZauiFashionCatalog } from "@/lib/zalo/zaui-fashion-adapter";
import { corsJson, corsOptions } from "@/lib/zalo/mini-app-cors";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET() {
  try {
    const { categories } = await buildZauiFashionCatalog();
    return corsJson(categories);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lỗi tải danh mục ZaUI Fashion";
    return corsJson({ error: message }, { status: 500 });
  }
}
