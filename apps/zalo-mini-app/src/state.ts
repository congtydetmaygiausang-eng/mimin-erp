import { atom } from "jotai";
import { atomFamily, unwrap } from "jotai/utils";
import {
  Cart,
  Category,
  Color,
  CustomerOrderInfo,
  Product,
} from "@/types";
import { requestWithFallback } from "@/utils/request";
import { getUserInfo } from "zmp-sdk";

const CUSTOMER_INFO_STORAGE_KEY = "polomimin_zma_customer_info_v1";

function loadInitialCustomerInfo(): CustomerOrderInfo {
  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(CUSTOMER_INFO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CustomerOrderInfo>;
        return {
          khachHang: String(parsed.khachHang || ""),
          sdt: String(parsed.sdt || ""),
          diaChi: String(parsed.diaChi || ""),
          ghiChu: String(parsed.ghiChu || ""),
        };
      }
    }
  } catch {
    // Ignore storage read failure in restricted WebView environments
  }
  return { khachHang: "", sdt: "", diaChi: "", ghiChu: "" };
}

export const userState = atom(() =>
  getUserInfo({
    avatarType: "normal",
  })
);

export const bannersState = atom(() =>
  requestWithFallback<string[]>("/banners", [])
);

export const tabsState = atom([
  "Tất cả",
  "Bộ Trụ",
  "Bộ Cổ Tròn",
  "Áo Trụ",
  "Áo Cổ Tròn",
  "Áo Polo",
]);

export const selectedTabIndexState = atom(0);

export const categoriesState = atom(() =>
  requestWithFallback<Category[]>("/categories", [])
);

export const categoriesStateUpwrapped = unwrap(
  categoriesState,
  (prev) => prev ?? []
);

export const productsState = atom(async (get) => {
  const categories = await get(categoriesState);
  const products = await requestWithFallback<
    (Product & { categoryId: number })[]
  >("/products", []);
  return products.map((product) => ({
    ...product,
    category: categories.find(
      (category) => category.id === product.categoryId
    )!,
  }));
});

export const flashSaleProductsState = atom(async (get) => {
  const products = await get(productsState);
  const tabs = get(tabsState);
  const selectedIndex = get(selectedTabIndexState);
  if (selectedIndex <= 0) return products;
  const activeTab = tabs[selectedIndex];
  return products.filter(
    (product) =>
      product.category?.name?.toLowerCase() === activeTab?.toLowerCase()
  );
});

export const recommendedProductsState = atom((get) => get(productsState));

export const sizesState = atom(async (get) => {
  const products = await get(productsState);
  const set = new Set<string>();
  products.forEach((p) => {
    p.sizes?.forEach((s) => {
      if (s) set.add(s);
    });
  });
  return set.size > 0 ? Array.from(set) : ["S", "M", "L", "XL", "2XL"];
});

export const selectedSizeState = atom<string | undefined>(undefined);

export const colorsState = atom(async (get): Promise<Color[]> => {
  const products = await get(productsState);
  const map = new Map<string, Color>();
  products.forEach((p) => {
    p.colors?.forEach((c) => {
      if (c?.name && !map.has(c.name)) {
        map.set(c.name, c);
      }
    });
  });
  return map.size > 0
    ? Array.from(map.values())
    : [
        { name: "Đen", hex: "#1F2937" },
        { name: "Trắng", hex: "#F3F4F6" },
        { name: "Xanh dương", hex: "#2563EB" },
        { name: "Xám", hex: "#9CA3AF" },
      ];
});

export const selectedColorState = atom<Color | undefined>(undefined);

const customerInfoBaseAtom = atom<CustomerOrderInfo>(loadInitialCustomerInfo());

export const customerInfoState = atom(
  (get) => get(customerInfoBaseAtom),
  (_get, set, next: CustomerOrderInfo) => {
    set(customerInfoBaseAtom, next);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          CUSTOMER_INFO_STORAGE_KEY,
          JSON.stringify(next)
        );
      }
    } catch {
      // Ignore storage write failure in restricted WebView environments
    }
  }
);

export const productState = atomFamily((id: number) =>
  atom(async (get) => {
    const products = await get(productsState);
    return products.find((product) => product.id === id);
  })
);

export const cartState = atom<Cart>([]);

export const selectedCartItemIdsState = atom<number[]>([]);

export const checkoutItemsState = atom((get) => {
  const ids = get(selectedCartItemIdsState);
  const cart = get(cartState);
  return cart.filter((item) => ids.includes(item.id));
});

export const cartTotalState = atom((get) => {
  const items = get(checkoutItemsState);
  return {
    totalItems: items.length,
    totalAmount: items.reduce(
      (total, item) => total + item.product.price * item.quantity,
      0
    ),
  };
});

export const keywordState = atom("");

export const searchResultState = atom(async (get) => {
  const keyword = get(keywordState);
  const products = await get(productsState);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return products.filter((product) =>
    product.name.toLowerCase().includes(keyword.toLowerCase())
  );
});
