import crypto from "crypto";
import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { fetchPublicMiniAppProducts } from "@/lib/zalo/mini-app-catalog";
import { corsJson, corsOptions } from "@/lib/zalo/mini-app-cors";

interface MiniAppOrderItemInput {
  spId: string;
  spTen?: string;
  mauTen?: string;
  mauCode?: string;
  size?: string;
  sku?: string;
  soLuong: number;
  donGia?: number;
}

interface MiniAppOrderRequest {
  khachHang: string;
  sdt: string;
  diaChi?: string;
  ghiChu?: string;
  loaiDon?: "ban-le" | "ban-si";
  zaloUserId?: string;
  items: MiniAppOrderItemInput[];
}

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as MiniAppOrderRequest;
    const khachHang = String(body?.khachHang || "").trim();
    const sdt = String(body?.sdt || "").trim();
    const diaChi = String(body?.diaChi || "").trim();
    const loaiDon = body?.loaiDon === "ban-si" ? "ban-si" : "ban-le";

    if (!khachHang || !sdt) {
      return corsJson(
        { ok: false, error: "Vui lòng nhập đầy đủ Tên khách hàng và Số điện thoại." },
        { status: 400 }
      );
    }
    if (!Array.isArray(body?.items) || body.items.length === 0) {
      return corsJson(
        { ok: false, error: "Giỏ hàng đang trống, vui lòng chọn ít nhất 1 sản phẩm." },
        { status: 400 }
      );
    }

    const catalog = await fetchPublicMiniAppProducts();
    const catalogByCode = new Map(catalog.map((p) => [p.maSP.toUpperCase(), p]));

    const normalizedItems = body.items
      .map((item, idx) => {
        const qty = Math.max(0, Math.round(Number(item.soLuong) || 0));
        if (qty <= 0) return null;
        const code = String(item.spId || "").trim().toUpperCase();
        const product = catalogByCode.get(code);
        const authoritativePrice = product
          ? loaiDon === "ban-si"
            ? product.giaBanSi || product.giaBanLe
            : product.giaBanLe || product.giaBanSi
          : Math.max(0, Math.round(Number(item.donGia) || 0));

        if (authoritativePrice <= 0) return null;

        const mauTen = String(item.mauTen || "Tiêu chuẩn").trim();
        const size = String(item.size || "L").trim();
        const mauCode = String(item.mauCode || mauTen.slice(0, 6)).toUpperCase();

        return {
          id: `zma-${Date.now()}-${idx + 1}`,
          sp_id: product?.maSP || code || "SP",
          sp_ten: product?.tenSP || String(item.spTen || code || "Sản phẩm POLOMIMIN"),
          mau_code: mauCode,
          mau_ten: mauTen,
          size,
          sku: String(item.sku || `${code || "SP"}-${mauCode}-${size}`),
          so_luong: qty,
          don_gia: authoritativePrice,
          thanh_tien: qty * authoritativePrice,
          thuong_hieu_sp: product?.thuongHieu || "POLOMIMIN",
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (normalizedItems.length === 0) {
      return corsJson(
        { ok: false, error: "Không có sản phẩm hợp lệ trong đơn hàng." },
        { status: 400 }
      );
    }

    const tongSL = normalizedItems.reduce((s, it) => s + it.so_luong, 0);
    const tongTien = normalizedItems.reduce((s, it) => s + it.thanh_tien, 0);
    const now = new Date();
    const ymd = now.toISOString().slice(0, 10);
    const maDH = `DH-ZMA-${ymd.replace(/-/g, "")}-${Math.floor(100 + Math.random() * 900)}`;

    const dbPayload = {
      id: crypto.randomUUID(),
      ma_dh: maDH,
      ngay_dat: ymd,
      ngay_giao: ymd,
      khach_hang: khachHang,
      sdt,
      san_pham: normalizedItems.map((i) => i.sp_id).join(", "),
      so_luong: tongSL,
      thanh_tien: tongTien,
      tong_tien: tongTien,
      tien_coc: 0,
      tien_cuoi_ky: tongTien,
      giam_gia: 0,
      trang_thai: "Mới",
      trang_thai_thanh_toan: "chua-thanh-toan",
      loai_don_hang: loaiDon,
      kenh_ban: "zalo-mini-app",
      ghi_chu: [
        body.ghiChu ? String(body.ghiChu).trim() : "",
        body.zaloUserId ? `Zalo UID: ${body.zaloUserId}` : "Đặt từ Zalo Mini App POLOMIMIN",
      ]
        .filter(Boolean)
        .join(" | "),
      items: normalizedItems,
      payments: [],
      shipping: {
        phuong_thuc: "tu-giao",
        phi_van_chuyen: 0,
        trang_thai: "cho-xu-ly",
        xdiachi: diaChi || "Khách đặt qua Zalo Mini App",
        xthuonghieu: "POLOMIMIN",
        xtepkhachhang: "don-ban-khach",
      },
      da_tru_kho: false,
    };

    const client = supabaseAdmin || supabase;
    if (!client) {
      return corsJson({ ok: false, error: "Supabase chưa được cấu hình." }, { status: 500 });
    }

    const { error } = await client.from("don_hang").insert(dbPayload);
    if (error) {
      return corsJson({ ok: false, error: `Lỗi lưu đơn hàng: ${error.message}` }, { status: 500 });
    }

    return corsJson({
      ok: true,
      maDH,
      tongSL,
      tongTien,
      message: "Đặt hàng thành công! Đơn đã chuyển về hệ thống POLOMIMIN ERP.",
    });
  } catch (err) {
    return corsJson(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi xử lý đơn hàng" },
      { status: 500 }
    );
  }
}
