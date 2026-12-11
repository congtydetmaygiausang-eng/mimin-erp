import { buildZauiFashionCatalog } from "@/lib/zalo/zaui-fashion-adapter";
import { corsJson, corsOptions } from "@/lib/zalo/mini-app-cors";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET() {
  try {
    const { products } = await buildZauiFashionCatalog();
    return corsJson(products);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lỗi tải sản phẩm ZaUI Fashion";
    return corsJson({ error: message }, { status: 500 });
  }
}
