import Button from "@/components/button";
import { CustomerSupportIcon } from "@/components/vectors";
import { useCheckout, useCustomerSupport } from "@/hooks";
import { useAtom, useAtomValue } from "jotai";
import { cartTotalState, customerInfoState } from "@/state";
import { formatPrice } from "@/utils/format";
import { useState } from "react";

export default function CartSummary() {
  const { totalItems, totalAmount } = useAtomValue(cartTotalState);
  const [customerInfo, setCustomerInfo] = useAtom(customerInfoState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const contact = useCustomerSupport();
  const checkout = useCheckout();

  const handleCheckout = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await checkout();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-none bg-white border-t border-black/10">
      <div className="px-4 pt-3 pb-2 space-y-2">
        <div className="text-xs font-medium text-subtitle">
          Thông tin nhận hàng (Đồng bộ đơn về POLOMIMIN ERP)
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={customerInfo.khachHang}
            onChange={(e) =>
              setCustomerInfo({ ...customerInfo, khachHang: e.target.value })
            }
            placeholder="Tên khách hàng *"
            className="w-full rounded-lg border border-black/15 px-3 py-2 text-xs outline-none focus:border-primary"
          />
          <input
            type="tel"
            value={customerInfo.sdt}
            onChange={(e) =>
              setCustomerInfo({ ...customerInfo, sdt: e.target.value })
            }
            placeholder="Số điện thoại *"
            className="w-full rounded-lg border border-black/15 px-3 py-2 text-xs outline-none focus:border-primary"
          />
        </div>
        <input
          type="text"
          value={customerInfo.diaChi}
          onChange={(e) =>
            setCustomerInfo({ ...customerInfo, diaChi: e.target.value })
          }
          placeholder="Địa chỉ giao hàng (không bắt buộc)"
          className="w-full rounded-lg border border-black/15 px-3 py-2 text-xs outline-none focus:border-primary"
        />
      </div>

      <div className="flex items-center py-2.5 px-4 space-x-2 border-t border-black/5">
        <div className="space-y-0.5 flex-1">
          <div className="text-2xs text-subtitle">
            Tổng cộng ({totalItems} dòng chọn)
          </div>
          <div className="text-sm font-medium text-primary">
            {formatPrice(totalAmount)}
          </div>
        </div>
        <Button className="w-10 h-10 !p-2" onClick={contact}>
          <CustomerSupportIcon />
        </Button>
        <Button
          primary
          onClick={handleCheckout}
          disabled={totalItems === 0 || isSubmitting}
        >
          {isSubmitting ? "Đang gửi..." : "Đặt hàng"}
        </Button>
      </div>
    </div>
  );
}
