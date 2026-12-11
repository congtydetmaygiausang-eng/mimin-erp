import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { MutableRefObject, useLayoutEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { UIMatch, useMatches } from "react-router-dom";
import {
  cartState,
  cartTotalState,
  checkoutItemsState,
  customerInfoState,
  selectedCartItemIdsState,
} from "@/state";
import { Cart, CartItem, Product, SelectedOptions } from "@/types";
import { getDefaultOptions, isIdentical } from "@/utils/cart";
import { getConfig } from "@/utils/template";
import { getUserInfo, openChat } from "zmp-sdk";

export function useRealHeight(
  element: MutableRefObject<HTMLDivElement | null>,
  defaultValue?: number
) {
  const [height, setHeight] = useState(defaultValue ?? 0);
  useLayoutEffect(() => {
    if (element.current && typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver((entries: ResizeObserverEntry[]) => {
        const [{ contentRect }] = entries;
        setHeight(contentRect.height);
      });
      ro.observe(element.current);
      return () => ro.disconnect();
    }
    return () => {};
  }, [element.current]);

  if (typeof ResizeObserver === "undefined") {
    return -1;
  }
  return height;
}

export function useAddToCart(product: Product, editingCartItemId?: number) {
  const [cart, setCart] = useAtom(cartState);
  const setSelectedItemIds = useSetAtom(selectedCartItemIdsState);
  const editing = useMemo(
    () => cart.find((item) => item.id === editingCartItemId),
    [cart, editingCartItemId]
  );

  const [options, setOptions] = useState<SelectedOptions>(
    editing ? editing.options : getDefaultOptions(product)
  );

  function handleReplace(quantity: number, nextCart: Cart, target: CartItem) {
    if (quantity === 0) {
      nextCart.splice(nextCart.indexOf(target), 1);
      setSelectedItemIds((ids) => ids.filter((id) => id !== target.id));
    } else {
      const existed = nextCart.find(
        (item) =>
          item.id != editingCartItemId &&
          item.product.id === product.id &&
          isIdentical(item.options, options)
      );
      if (existed) {
        nextCart.splice(nextCart.indexOf(existed), 1);
      }
      nextCart.splice(nextCart.indexOf(target), 1, {
        ...target,
        options,
        quantity: existed ? existed.quantity + quantity : quantity,
      });
    }
  }

  function handleAppend(quantity: number, nextCart: Cart) {
    const existed = nextCart.find(
      (item) =>
        item.product.id === product.id && isIdentical(item.options, options)
    );
    if (existed) {
      nextCart.splice(nextCart.indexOf(existed), 1, {
        ...existed,
        quantity: existed.quantity + quantity,
      });
      return existed.id;
    }
    const newId =
      nextCart.reduce((max, item) => Math.max(max, item.id), 0) + 1;
    nextCart.push({
      id: newId,
      product,
      options,
      quantity,
    });
    return newId;
  }

  const addToCart = (quantity: number) => {
    const res = [...cart];
    if (editing) {
      handleReplace(quantity, res, editing);
      setCart(res);
    } else {
      const targetId = handleAppend(quantity, res);
      setCart(res);
      setSelectedItemIds((ids) =>
        ids.includes(targetId) ? ids : [...ids, targetId]
      );
    }
  };

  return { addToCart, options, setOptions };
}

export function useCustomerSupport() {
  return () =>
    openChat({
      type: "oa",
      id: getConfig((config) => config.template.oaIDtoOpenChat),
    });
}

export function useToBeImplemented() {
  return () =>
    toast("Chức năng dành cho các bên tích hợp phát triển...", {
      icon: "🛠️",
    });
}

function resolveMiniAppOrdersEndpoint(): string {
  const apiUrl = getConfig((config) => config.template.apiUrl);
  try {
    if (apiUrl) {
      return `${new URL(apiUrl).origin}/api/mini-app/orders/`;
    }
  } catch {
    // Fallback to production ERP domain
  }
  return "https://mimin.vn/api/mini-app/orders/";
}

export function useCheckout() {
  const { totalAmount } = useAtomValue(cartTotalState);
  const checkoutItems = useAtomValue(checkoutItemsState);
  const customerInfo = useAtomValue(customerInfoState);
  const setCart = useSetAtom(cartState);
  const setSelectedItemIds = useSetAtom(selectedCartItemIdsState);

  return async () => {
    if (!checkoutItems.length || totalAmount <= 0) {
      toast.error("Vui lòng chọn ít nhất 1 sản phẩm để đặt hàng.");
      return;
    }
    const khachHang = customerInfo.khachHang.trim();
    const sdt = customerInfo.sdt.trim();
    if (!khachHang || !sdt) {
      toast.error("Vui lòng nhập Tên khách hàng và Số điện thoại.");
      return;
    }

    let zaloUserId = "";
    try {
      const info = await getUserInfo({ avatarType: "normal" });
      zaloUserId = info.userInfo?.id || "";
    } catch {
      // Optional Zalo identity; order succeeds without blocking
    }

    try {
      const res = await fetch(resolveMiniAppOrdersEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          khachHang,
          sdt,
          diaChi: customerInfo.diaChi.trim(),
          ghiChu: customerInfo.ghiChu.trim(),
          loaiDon: "ban-si",
          zaloUserId,
          items: checkoutItems.map((item) => ({
            spId: item.product.maSP || String(item.product.id),
            spTen: item.product.name,
            mauTen: item.options.color || "Tiêu chuẩn",
            size: item.options.size || "L",
            soLuong: item.quantity,
            donGia: item.product.price,
          })),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        maDH?: string;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Không thể gửi đơn hàng về hệ thống.");
      }

      const checkedIds = new Set(checkoutItems.map((item) => item.id));
      setCart((prev) => prev.filter((item) => !checkedIds.has(item.id)));
      setSelectedItemIds((prev) => prev.filter((id) => !checkedIds.has(id)));
      toast.success(
        data.message ||
          `Đặt hàng thành công (${data.maDH || "POLOMIMIN"})! Đơn đã đồng bộ về ERP.`,
        { icon: "🎉" }
      );
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Đặt hàng thất bại. Vui lòng thử lại sau.";
      toast.error(msg);
      console.warn(error);
    }
  };
}

export function useRouteHandle() {
  const matches = useMatches() as UIMatch<
    undefined,
    {
      title?: string | Function;
      logo?: boolean;
      back?: boolean;
      scrollRestoration?: number;
    }
  >[];
  const lastMatch = matches[matches.length - 1];

  return [lastMatch.handle, lastMatch, matches] as const;
}
