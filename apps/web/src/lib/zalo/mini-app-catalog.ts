// Server-only helper đọc danh mục sản phẩm & tồn kho từ Supabase phục vụ Zalo Mini App Shop (POLOMIMIN)
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import defaultOrdersData from "@/lib/data/cutting-orders-m01-m15.json";

const PUBLIC_WEB_ORIGIN = "https://mimin.vn";

const LOAI_SP_LABELS_MAP: Record<string, string> = {
  AoTru: "Áo Trụ",
  AoCoTron: "Áo Cổ Tròn",
  BoTru: "Bộ Trụ",
  BoCoTron: "Bộ Cổ Tròn",
  AoPolo: "Áo Polo",
  Quan: "Quần",
  PhuKien: "Phụ Kiện",
};

export interface MiniAppColorItem {
  ten: string;
  maSKU: string;
  img: string;
  soLuongKho: number;
  hinhAnhChiTiet?: string[];
}

export interface MiniAppProductItem {
  id: string;
  maSP: string;
  tenSP: string;
  loaiSP: string;
  loaiSPLabel: string;
  thuongHieu: string;
  chatLieu: string;
  giaBanLe: number;
  giaBanSi: number;
  giaBanLo: number;
  tiLeSize: string;
  sizes: string[];
  ratios: number[];
  hinhAnh: string;
  dsMau: MiniAppColorItem[];
  tongTonKho: number;
  trangThai: string;
  ghiChu: string;
}

function toPublicMediaUrl(raw?: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("https://") || s.startsWith("http://") || s.startsWith("data:")) return s;
  if (s.startsWith("/")) return `${PUBLIC_WEB_ORIGIN}${s}`;
  return `${PUBLIC_WEB_ORIGIN}/${s}`;
}

function normalizeLoaiSP(rawLoai?: string, tenSP = ""): string {
  if (rawLoai && LOAI_SP_LABELS_MAP[rawLoai]) return rawLoai;
  const checkStr = `${tenSP} ${rawLoai || ""}`.toLowerCase();
  if (checkStr.includes("áo polo") || checkStr.includes("ao polo")) return "AoPolo";
  if (checkStr.includes("áo trụ") || checkStr.includes("ao tru") || checkStr.includes("cổ trụ")) return "AoTru";
  if (checkStr.includes("áo tròn") || checkStr.includes("áo cổ tròn") || checkStr.includes("ao co tron")) return "AoCoTron";
  if (checkStr.includes("bộ tròn") || checkStr.includes("bộ cổ tròn") || checkStr.includes("bo tron")) return "BoCoTron";
  if (checkStr.includes("quần") || checkStr.includes("quan")) return "Quan";
  if (checkStr.includes("phụ kiện")) return "PhuKien";
  return "BoTru";
}

function parseJsonSafe<T>(val: unknown, fallback: T): T {
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  if (val !== undefined && val !== null) return val as T;
  return fallback;
}

function normalizeFromRawRow(
  row: Record<string, unknown>,
  stockBySpMap: Map<string, number>
): MiniAppProductItem {
  const maSP = String(row.ma_sp ?? row.maSP ?? row.id ?? "").trim();
  const tenSP = String(row.ten_sp ?? row.tenSP ?? maSP).trim() || "Sản phẩm POLOMIMIN";
  const loaiSP = normalizeLoaiSP(String(row.loai_sp ?? row.loaiSP ?? ""), tenSP);

  const rawBangSize = parseJsonSafe<Record<string, unknown> | string[]>(
    row.bang_size ?? row.bangSize,
    []
  );
  const sizes = Array.isArray(rawBangSize)
    ? rawBangSize.map(String)
    : Array.isArray(rawBangSize?.sizes)
      ? (rawBangSize.sizes as unknown[]).map(String)
      : ["L", "XL", "2XL", "3XL"];
  const ratios =
    !Array.isArray(rawBangSize) && Array.isArray(rawBangSize?.ratios)
      ? (rawBangSize.ratios as unknown[]).map((n) => Math.max(1, Number(n) || 1))
      : sizes.map(() => 1);

  const fallbackImg =
    toPublicMediaUrl(String(row.hinh_anh ?? row.hinhAnh ?? "")) ||
    (/^M\d+/i.test(maSP) ? `${PUBLIC_WEB_ORIGIN}/product-models/${maSP}.png` : `${PUBLIC_WEB_ORIGIN}/logo.png`);

  const rawMau = parseJsonSafe<unknown[]>(row.ds_mau ?? row.dsMau, []);
  const dsMau: MiniAppColorItem[] = (Array.isArray(rawMau) ? rawMau : [])
    .map((m, idx) => {
      if (typeof m === "string") {
        const ten = m.replace(/^Màu\s+/i, "").trim() || m.trim();
        return {
          ten,
          maSKU: `${maSP}-${idx + 1}`,
          img: fallbackImg,
          soLuongKho: 0,
        };
      }
      if (m && typeof m === "object") {
        const obj = m as Record<string, unknown>;
        const ten = String(obj.ten ?? obj.name ?? `Màu ${idx + 1}`).trim();
        const extraImgs = Array.isArray(obj.hinhAnhChiTiet)
          ? (obj.hinhAnhChiTiet as unknown[]).map((u) => toPublicMediaUrl(String(u))).filter(Boolean)
          : undefined;
        return {
          ten,
          maSKU: String(obj.maSKU ?? obj.sku ?? `${maSP}-${idx + 1}`),
          img: toPublicMediaUrl(String(obj.img ?? obj.image ?? "")) || fallbackImg,
          soLuongKho: Math.max(0, Number(obj.soLuongKho ?? obj.so_luong_kho ?? 0) || 0),
          ...(extraImgs && extraImgs.length > 0 ? { hinhAnhChiTiet: extraImgs } : {}),
        };
      }
      return null;
    })
    .filter((x): x is MiniAppColorItem => Boolean(x));

  const stockFromVariants = dsMau.reduce((s, m) => s + m.soLuongKho, 0);
  const stockFromWarehouse = stockBySpMap.get(maSP.toUpperCase()) || 0;
  const tongTonKho = stockFromWarehouse > 0 ? stockFromWarehouse : stockFromVariants;

  const giaDuKien = Number(row.gia_ban_du_kien ?? row.giaBanDuKien ?? 0) || 0;
  const giaBanLe = Number(row.gia_ban_le ?? row.giaBanLe ?? giaDuKien) || giaDuKien;
  const giaBanSi = Number(row.gia_ban_si ?? row.giaBanSi ?? giaBanLe) || giaBanLe;
  const giaBanLo = Number(row.gia_ban_lo ?? row.giaBanLo ?? giaBanSi) || giaBanSi;

  // Tuyệt đối không trả giaVonDuKien cho API công khai của Mini App
  return {
    id: maSP || String(row.id ?? ""),
    maSP: maSP || String(row.id ?? ""),
    tenSP,
    loaiSP,
    loaiSPLabel: LOAI_SP_LABELS_MAP[loaiSP] || loaiSP,
    thuongHieu: String(row.thuong_hieu ?? row.thuongHieu ?? row.ncc ?? "POLOMIMIN"),
    chatLieu: String(row.chat_lieu ?? row.chatLieu ?? "Cotton CVC"),
    giaBanLe,
    giaBanSi,
    giaBanLo,
    tiLeSize: String(row.ti_le_size ?? row.tiLeSize ?? "1:1:1:1"),
    sizes,
    ratios,
    hinhAnh: fallbackImg,
    dsMau,
    tongTonKho,
    trangThai: String(row.trang_thai ?? row.trangThai ?? (tongTonKho > 0 ? "con-hang" : "con-hang")),
    ghiChu: String(row.ghi_chu ?? row.ghiChu ?? ""),
  };
}

export async function fetchPublicMiniAppProducts(): Promise<MiniAppProductItem[]> {
  const client = supabaseAdmin || supabase;
  const stockBySpMap = new Map<string, number>();

  if (client) {
    try {
      const [{ data: productsData }, { data: stockData }] = await Promise.all([
        client.from("san_pham").select("*").order("ma_sp", { ascending: true }),
        client.from("kho_thanh_pham").select("ma_sp, so_luong, trang_thai"),
      ]);

      if (Array.isArray(stockData)) {
        for (const row of stockData as Array<Record<string, unknown>>) {
          const code = String(row.ma_sp ?? "").trim().toUpperCase();
          const trangThaiKho = String(row.trang_thai ?? "con").trim();
          const qty = trangThaiKho === "con" ? Math.max(0, Number(row.so_luong ?? 0) || 0) : 0;
          if (code) stockBySpMap.set(code, (stockBySpMap.get(code) || 0) + qty);
        }
      }

      if (Array.isArray(productsData) && productsData.length > 0) {
        return (productsData as Array<Record<string, unknown>>)
          .filter((r) => String(r.trang_thai ?? "") !== "ngung-kinh-doanh")
          .map((r) => normalizeFromRawRow(r, stockBySpMap));
      }
    } catch {
      // Fallback sang bộ sản phẩm mặc định bên dưới nếu Supabase chưa sẵn sàng
    }
  }

  return (defaultOrdersData as Array<Record<string, unknown>>).map((o) =>
    normalizeFromRawRow(
      {
        ma_sp: o.maSP,
        ten_sp: o.tenSP,
        loai_sp: o.loaiSP,
        gia_ban_le: 199000,
        gia_ban_si: 155000,
        gia_ban_lo: 135000,
        ti_le_size: o.tiLeSize || "1:1:1:1",
        bang_size: { sizes: ["L", "XL", "2XL", "3XL"], ratios: [1, 1, 1, 1], riSo: 4 },
        ds_mau: o.dsMau || [],
        hinh_anh: `/product-models/${String(o.maSP || "")}.png`,
        ghi_chu: o.ghiChuKyThuat || o.ghiChu || "",
      },
      stockBySpMap
    )
  );
}
