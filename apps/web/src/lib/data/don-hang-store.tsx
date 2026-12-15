"use client";

// ============================================
// DON HANG STORE - Context + localStorage persistence
// Quản lý toàn bộ đơn hàng: CRUD, thanh toán, vận chuyển
// ============================================

import {
  createContext, useCallback, useContext,
  useEffect, useState, type ReactNode,
} from "react";
import type { Order, OrderItem, OrderPayment, OrderShipping, TrangThaiThanhToan, TrangThaiVanChuyen } from "@/components/order-detail/types";
import { getOrderTotalDiscount } from "@/components/order-detail/vat-credit-utils";
import { useSession } from "@/components/session-provider";
import { LOCAL_ACCOUNT_MODE } from "../local-account-mode";
import { localActiveAccount } from "../local-account-store";
import { canAccessBusinessRecord, hasAccountPermission } from "../account-access";
import { can, type Action } from "../permissions";

const STORAGE_KEY = "mimin_don_hang_v3";

// ─── Seed data demo ───────────────────────────────────────────────────────────
const SEED_ORDERS: Order[] = [
  {
    id: "DH001",
    maDH: "DH-2026-001",
    ngayDat: "2026-08-01",
    ngayGiao: "2026-08-05",
    khachHang: "Shop Thời Trang SG",
    sdt: "0901234567",
    diaChi: "123 Nguyễn Trãi, Q1, TP.HCM",
    email: "shop.sg@gmail.com",
    loaiDon: "ban-si",
    trangThai: "Đã giao",
    items: [
      { id: "i1", spId: "M001", spTen: "Bộ trụ trơn M758", mauTen: "Đen", mauCode: "DEN", size: "L", sku: "M758-DEN-L", soLuong: 120, donGia: 78000, thanhTien: 9360000 },
      { id: "i2", spId: "A002", spTen: "Áo thun form rộng", mauTen: "Trắng", mauCode: "TRA", size: "XL", sku: "A002-TRA-XL", soLuong: 80, donGia: 38000, thanhTien: 3040000 },
    ],
    payments: [
      { id: "p1", phuongThuc: "ngan-hang", soTien: 7000000, ngayThanhToan: "2026-08-01", maGiaoDich: "FT2608010001", nganHang: "MB", ghiChu: "Cọc 55%" },
      { id: "p2", phuongThuc: "ngan-hang", soTien: 5400000, ngayThanhToan: "2026-08-05", maGiaoDich: "FT2608050088", nganHang: "MB", ghiChu: "Thanh toán phần còn lại" },
    ],
    shipping: {
      phuongThuc: "ghn",
      phiVanChuyen: 35000,
      maVanDon: "GHN123456789",
      diaChiGiao: "123 Nguyễn Trãi, Q1, TP.HCM",
      trangThai: "da-giao",
      ngayGiaoDuKien: "2026-08-05",
    },
    ghiChu: "Khách quen - ưu tiên giao sớm",
    giamGia: 0,
    loHang: "LH-2026-08",
    sanPham: "M758+A002",
    soLuong: 200,
    donGia: 0,
    tienCoc: 7000000,
    thanhTien: 12400000,
    tongTien: 12400000,
    tienCuoiKy: 5400000,
  },
  {
    id: "DH002",
    maDH: "DH-2026-002",
    ngayDat: "2026-08-03",
    ngayGiao: "2026-08-10",
    khachHang: "Thanh Huyền Boutique",
    sdt: "0912345678",
    diaChi: "45 Lê Lợi, Đà Nẵng",
    email: "",
    loaiDon: "ban-si",
    trangThai: "Đang SX",
    items: [
      { id: "i3", spId: "A001", spTen: "Áo Polo Basic", mauTen: "Xanh Đen", mauCode: "XDEN", size: "L", sku: "A001-XDEN-L", soLuong: 60, donGia: 52000, thanhTien: 3120000 },
    ],
    payments: [
      { id: "p3", phuongThuc: "ngan-hang", soTien: 1500000, ngayThanhToan: "2026-08-03", maGiaoDich: "VCB123", nganHang: "VCB", ghiChu: "Cọc 50%" },
    ],
    shipping: {
      phuongThuc: "ghtk",
      phiVanChuyen: 45000,
      maVanDon: "",
      diaChiGiao: "45 Lê Lợi, Đà Nẵng",
      trangThai: "cho-xu-ly",
      ngayGiaoDuKien: "2026-08-10",
    },
    ghiChu: "",
    giamGia: 0,
    loHang: "",
    sanPham: "A001",
    soLuong: 60,
    donGia: 52000,
    tienCoc: 1500000,
    thanhTien: 3120000,
    tongTien: 3120000,
    tienCuoiKy: 1620000,
  },
  {
    id: "DH003",
    maDH: "DH-2026-003",
    ngayDat: "2026-08-07",
    ngayGiao: "2026-08-12",
    khachHang: "Minh Anh Store",
    sdt: "0987654321",
    diaChi: "78 Trần Hưng Đạo, Hà Nội",
    email: "minhanh@gmail.com",
    loaiDon: "ban-le",
    trangThai: "Mới",
    items: [
      { id: "i4", spId: "B001", spTen: "Bộ gia đình in họa tiết", mauTen: "Hồng Pastel", mauCode: "HONG", size: "M", sku: "B001-HONG-M", soLuong: 5, donGia: 245000, thanhTien: 1225000 },
      { id: "i5", spId: "P001", spTen: "Mũ lưỡi trai POLOMIMIN", mauTen: "Đen", mauCode: "DEN", size: "Free", sku: "P001-DEN-FREE", soLuong: 5, donGia: 85000, thanhTien: 425000 },
    ],
    payments: [],
    shipping: {
      phuongThuc: "ghn",
      phiVanChuyen: 30000,
      maVanDon: "",
      diaChiGiao: "78 Trần Hưng Đạo, Hà Nội",
      trangThai: "cho-xu-ly",
      ngayGiaoDuKien: "2026-08-12",
    },
    ghiChu: "Giao trước 12h",
    giamGia: 50000,
    loHang: "",
    sanPham: "B001+P001",
    soLuong: 10,
    donGia: 0,
    tienCoc: 0,
    thanhTien: 1650000,
    tongTien: 1650000,
    tienCuoiKy: 1650000,
  },
];

// ─── Context types ─────────────────────────────────────────────────────────────
interface DonHangContextType {
  dsOrder: Order[];
  loading: boolean;
  themOrder: (order: Order) => void;
  suaOrder: (id: string, data: Partial<Order>) => void;
  xoaOrder: (id: string) => void;
  themThanhToan: (orderId: string, payment: OrderPayment) => void;
  capNhatVanChuyen: (orderId: string, shipping: Partial<OrderShipping>) => void;
  doiTrangThai: (orderId: string, trangThai: Order["trangThai"]) => void;
}

const DonHangContext = createContext<DonHangContextType | undefined>(undefined);

// ─── Provider ──────────────────────────────────────────────────────────────────
import { useSupabaseSync, camelToSnake } from "@/lib/supabase/client";
import { useKhachHang } from "./khach-hang-store";
import { generateMaDH, extractOrderSeq, commitOrderSeq } from "@/components/order-detail/helpers";
import { toast } from "sonner";

// ... [The context and interfaces remain unchanged above this block]

export function DonHangProvider({ children }: { children: ReactNode }) {
  // Replace useState & localStorage with useSupabaseSync
  const { data: dsOrder, setData: setDsOrder, loading } = useSupabaseSync<Order>(STORAGE_KEY, "don_hang", SEED_ORDERS, {
    mapIn: (row) => {
      let shipping = row.shipping;
      if (typeof shipping === 'string') {
        try { shipping = JSON.parse(shipping); } catch(e) {}
      }
      let diaChi = row.diaChi;
      let thueVAT = row.thueVAT ?? row.thue_vat;
      let tepKhachHang = row.tepKhachHang || row.tep_khach_hang;
      let thuongHieu = row.thuongHieu || row.thuong_hieu;
      let nguoiBan = row.nguoiBan || row.nguoi_ban;
      let nguoiBanMa = row.nguoiBanMa || row.nguoi_ban_ma;
      let thuongHieuNhanSu = row.thuongHieuNhanSu || row.thuong_hieu_nhan_su;
      let tyLeHoaHongBanCheo = row.tyLeHoaHongBanCheo ?? row.ty_le_hoa_hong_ban_cheo;
      let vatKhachChiu = row.vatKhachChiu ?? row.vat_khach_chiu;
      let vatCongTyChiu = row.vatCongTyChiu ?? row.vat_cong_ty_chiu;
      let tienVatCongTyChiu = row.tienVatCongTyChiu ?? row.tien_vat_cong_ty_chiu;
      let vatCreditGiamTru = row.vatCreditGiamTru ?? row.vat_credit_giam_tru;
      let vatCreditQuyDoi = row.vatCreditQuyDoi ?? row.vat_credit_quy_doi;
      
      if (shipping && typeof shipping === 'object') {
        if (shipping.xdiachi !== undefined) diaChi = shipping.xdiachi;
        if (shipping.xthuevat !== undefined && thueVAT === undefined) thueVAT = shipping.xthuevat;
        if (shipping.xtepkhachhang !== undefined && !tepKhachHang) tepKhachHang = shipping.xtepkhachhang;
        if (shipping.xthuonghieu !== undefined && !thuongHieu) thuongHieu = shipping.xthuonghieu;
        if (shipping.xnguoiban !== undefined && !nguoiBan) nguoiBan = shipping.xnguoiban;
        if (shipping.xnguoibanma !== undefined && !nguoiBanMa) nguoiBanMa = shipping.xnguoibanma;
        if (shipping.xthuonghieunhansu !== undefined && !thuongHieuNhanSu) thuongHieuNhanSu = shipping.xthuonghieunhansu;
        if (shipping.xhoahongbancheo !== undefined && tyLeHoaHongBanCheo === undefined) tyLeHoaHongBanCheo = shipping.xhoahongbancheo;
        if (shipping.xvatkhachchiu !== undefined && vatKhachChiu === undefined) vatKhachChiu = shipping.xvatkhachchiu;
        if (shipping.xvatctychiu !== undefined && vatCongTyChiu === undefined) vatCongTyChiu = shipping.xvatctychiu;
        if (shipping.xtienvatctychiu !== undefined && tienVatCongTyChiu === undefined) tienVatCongTyChiu = shipping.xtienvatctychiu;
        if (shipping.xvatcredittru !== undefined && vatCreditGiamTru === undefined) vatCreditGiamTru = shipping.xvatcredittru;
        if (shipping.xvatcreditquydoi !== undefined && vatCreditQuyDoi === undefined) vatCreditQuyDoi = shipping.xvatcreditquydoi;
        
        delete shipping.xdiachi;
        delete shipping.xthuevat;
        delete shipping.xtepkhachhang;
        delete shipping.xthuonghieu;
        delete shipping.xnguoiban;
        delete shipping.xnguoibanma;
        delete shipping.xthuonghieunhansu;
        delete shipping.xhoahongbancheo;
        delete shipping.xvatkhachchiu;
        delete shipping.xvatctychiu;
        delete shipping.xtienvatctychiu;
        delete shipping.xvatcredittru;
        delete shipping.xvatcreditquydoi;
        if (Object.keys(shipping).length === 0) shipping = undefined;
      }
      
      const safeParseArr = (v: unknown) => {
        if (Array.isArray(v)) return v;
        if (typeof v === "string") {
          try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; }
        }
        return [];
      };
      const normalizedItems = safeParseArr(row.items).map((it: any) => {
        if (!it || typeof it !== "object") return it;
        if (it.thuongHieuSp !== undefined && it.thuongHieuSP === undefined) {
          const { thuongHieuSp, ...rest } = it;
          return { ...rest, thuongHieuSP: thuongHieuSp };
        }
        return it;
      });
      const mapped = {
        ...row,
        createdAt: row.createdAt || row.created_at || undefined,
        updatedAt: row.updatedAt || row.updated_at || undefined,
        shipping,
        diaChi,
        thueVAT: thueVAT !== undefined ? Number(thueVAT) : undefined,
        tepKhachHang,
        thuongHieu,
        nguoiBan,
        nguoiBanMa,
        thuongHieuNhanSu,
        tyLeHoaHongBanCheo: tyLeHoaHongBanCheo !== undefined ? Number(tyLeHoaHongBanCheo) : undefined,
        vatKhachChiu: vatKhachChiu !== undefined ? Number(vatKhachChiu) : undefined,
        vatCongTyChiu: vatCongTyChiu !== undefined ? Number(vatCongTyChiu) : undefined,
        tienVatCongTyChiu: tienVatCongTyChiu !== undefined ? Number(tienVatCongTyChiu) : undefined,
        vatCreditGiamTru: vatCreditGiamTru !== undefined ? Number(vatCreditGiamTru) : undefined,
        vatCreditQuyDoi: vatCreditQuyDoi || undefined,
        items: normalizedItems,
        payments: safeParseArr(row.payments),
      };
      
      // Fix acronyms that get mangled by snakeToCamel (e.g. ma_dh -> maDh -> maDH)
      if (mapped.maDh !== undefined) { mapped.maDH = mapped.maDh; delete mapped.maDh; }
      if (mapped.tongSl !== undefined) { mapped.tongSL = mapped.tongSl; delete mapped.tongSl; }
      if (mapped.loaiSp !== undefined) { mapped.loaiSP = mapped.loaiSp; delete mapped.loaiSp; }
      // Fallback for loaiDon
      if (mapped.loaiDonHang === undefined && mapped.loaiDon !== undefined) mapped.loaiDonHang = mapped.loaiDon;
      
      return mapped;
    },
    mapOut: (row) => {
      // Chỉ gửi đúng danh sách cột có thật trên bảng don_hang để tránh lỗi PGRST204 làm trượt đồng bộ Supabase.
      // Các trường mở rộng (diaChi, thueVAT, tepKhachHang, thuongHieu, bán chéo) được gói an toàn vào shipping JSON.
      const packedExtras = {
        xdiachi: row.diaChi,
        xthuevat: row.thueVAT,
        xtepkhachhang: row.tepKhachHang,
        xthuonghieu: row.thuongHieu,
        xnguoiban: row.nguoiBan,
        xnguoibanma: row.nguoiBanMa,
        xthuonghieunhansu: row.thuongHieuNhanSu,
        xhoahongbancheo: row.tyLeHoaHongBanCheo,
        xvatkhachchiu: row.vatKhachChiu,
        xvatctychiu: row.vatCongTyChiu,
        xtienvatctychiu: row.tienVatCongTyChiu,
        xvatcredittru: row.vatCreditGiamTru,
        xvatcreditquydoi: row.vatCreditQuyDoi,
      };
      const modifiedShipping = row.shipping ? { ...row.shipping, ...packedExtras } : packedExtras;
      const whitelisted: Record<string, any> = {
        id: row.id,
        ma_dh: row.maDH,
        ngay_dat: row.ngayDat,
        ngay_giao: row.ngayGiao,
        khach_hang: row.khachHang,
        sdt: row.sdt ?? "",
        san_pham: row.sanPham ?? null,
        loai: row.loai ?? null,
        so_luong: row.soLuong ?? null,
        don_gia: row.donGia ?? null,
        thanh_tien: row.thanhTien ?? 0,
        trang_thai: row.trangThai,
        tien_coc: row.tienCoc ?? 0,
        ghi_chu: row.ghiChu ?? null,
        email: row.email ?? null,
        loai_don_hang: row.loaiDonHang ?? null,
        loai_don: row.loaiDon ?? null,
        kenh_ban: row.kenhBan ?? null,
        tong_tien: row.tongTien ?? null,
        tien_cuoi_ky: row.tienCuoiKy ?? null,
        giam_gia: row.giamGia ?? 0,
        lo_hang: row.loHang ?? null,
        items: camelToSnake(row.items || []),
        payments: camelToSnake(row.payments || []),
        shipping: camelToSnake(modifiedShipping),
        trang_thai_thanh_toan: row.trangThaiThanhToan ?? null,
        da_tru_kho: Boolean(row.daTruKho),
      };
      return whitelisted as Record<string, any> & { id: string };
    }
  });
  
  // Lấy dữ liệu khách hàng để đồng bộ công nợ
  const { list: khList, congTruCongNo } = useKhachHang();

  // Đồng bộ công nợ. Đơn hàng chỉ lưu TÊN khách (Order.khachHang) nên vẫn phải
  // tra ngược ra mã, nhưng so khớp đã nới (bỏ khoảng trắng thừa, không phân biệt
  // hoa/thường) và có cảnh báo khi không khớp - trước đây so khớp tuyệt đối từng
  // ký tự, lệch 1 dấu cách là bỏ qua âm thầm, đơn vẫn lưu mà công nợ không cộng.
  const syncCongNoKhachHang = useCallback((khTen: string, diff: number) => {
    if (diff === 0) return;
    const chuanHoa = (s: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const dich = chuanHoa(khTen);
    const kh = khList.find(x => chuanHoa(x.ten) === dich);
    if (kh) {
      congTruCongNo(kh.maKH, diff);
    } else if (khTen) {
      toast.warning(
        `Không tìm thấy khách hàng "${khTen}" trong danh mục nên CHƯA cộng công nợ. Vui lòng kiểm tra lại tên khách hoặc thêm khách vào Danh mục khách hàng.`,
        { duration: 10000 }
      );
    }
  }, [khList, congTruCongNo]);

  // Trừ tồn kho thành phẩm khi đơn được giao. Trước đây bán hàng KHÔNG hề trừ kho -
  // phải bấm tay nút "Xuất kho" trên từng màu, nên tồn kho hiển thị lệch dần so với
  // thực tế. Chỉ trừ đúng 1 lần (cờ daTruKho) và chỉ khi đơn thật sự đã giao.
  const truKhoChoDon = useCallback(async (order: Order) => {
    if (order.daTruKho) return;
    const items = (order.items || []).filter(it => it.soLuong > 0);
    if (items.length === 0) return;

    try {
      const { truTonKhoThanhPham } = await import("@/app/(main)/kho-thanh-pham/data");
      const { thieu } = await truTonKhoThanhPham(
        items.map(it => ({
          spId: it.spId,
          mauTen: it.mauTen,
          soLuong: it.soLuong,
          tenHienThi: it.spTen,
        })),
        `Xuất theo đơn ${order.maDH}`
      );

      setDsOrder(prev => prev.map(o => o.id === order.id ? { ...o, daTruKho: true } : o));

      if (thieu.length > 0) {
        toast.warning(
          `Đã giao ${order.maDH} nhưng kho không đủ hàng để trừ:\n• ${thieu.join("\n• ")}`,
          { duration: 10000 }
        );
      }
    } catch (e) {
      console.error("[DonHang] Lỗi trừ tồn kho thành phẩm:", e);
      toast.error(`Chưa trừ được tồn kho cho đơn ${order.maDH}. Vui lòng kiểm tra Kho thành phẩm.`);
    }
  }, [setDsOrder]);

  const themOrder = useCallback((order: Order) => {
    let orderToSave = order;
    setDsOrder(prev => {
      const dsMaHienCo = prev.map(o => o.maDH).filter(Boolean);
      if (!orderToSave.maDH || dsMaHienCo.includes(orderToSave.maDH)) {
        orderToSave = { ...orderToSave, maDH: generateMaDH(dsMaHienCo) };
      }
      const seq = extractOrderSeq(orderToSave.maDH);
      if (seq > 0) {
        commitOrderSeq(seq);
      }
      const orderTotal = calcTongTien(orderToSave);
      const conNo = calcConLai(orderToSave);
      orderToSave = {
        ...orderToSave,
        createdAt: orderToSave.createdAt || new Date().toISOString(),
        tongTien: orderTotal,
        tienCuoiKy: conNo,
      };
      return [orderToSave, ...prev];
    });
    const conNo = calcConLai(orderToSave);
    syncCongNoKhachHang(orderToSave.khachHang, conNo);
  }, [setDsOrder, syncCongNoKhachHang]);

  const suaOrder = useCallback((id: string, data: Partial<Order>) => {
    let danGiao: Order | undefined;
    const debtAdjustments: Array<{ kh: string; diff: number }> = [];

    setDsOrder(prev => {
      const oldOrder = prev.find(o => o.id === id);
      if (!oldOrder) return prev;

      const merged = { ...oldOrder, ...data };
      if (data.trangThai === "Đã giao" && (!merged.shipping || merged.shipping.trangThai !== "da-giao")) {
        merged.shipping = {
          ...(merged.shipping || { phuongThuc: "tu-giao", phiVanChuyen: 0, diaChiGiao: merged.diaChi || "" }),
          trangThai: "da-giao" as TrangThaiVanChuyen,
        };
      }
      const orderTotal = calcTongTien(merged);
      const conNo = calcConLai(merged);
      const newOrder: Order = {
        ...merged,
        tongTien: orderTotal,
        tienCuoiKy: conNo,
      };

      const oldDebt = calcConLai(oldOrder);
      const newDebt = calcConLai(newOrder);
      const norm = (s: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
      if (norm(oldOrder.khachHang) !== norm(newOrder.khachHang)) {
        if (oldDebt !== 0) debtAdjustments.push({ kh: oldOrder.khachHang, diff: -oldDebt });
        if (newDebt !== 0) debtAdjustments.push({ kh: newOrder.khachHang, diff: newDebt });
      } else {
        const diff = newDebt - oldDebt;
        if (diff !== 0) debtAdjustments.push({ kh: newOrder.khachHang, diff });
      }

      if (newOrder.trangThai === "Đã giao" && !oldOrder.daTruKho) danGiao = newOrder;

      return prev.map(o => o.id === id ? newOrder : o);
    });

    if (debtAdjustments.length > 0) {
      queueMicrotask(() => {
        debtAdjustments.forEach(({ kh, diff }) => syncCongNoKhachHang(kh, diff));
      });
    }
    if (danGiao) truKhoChoDon(danGiao);
  }, [setDsOrder, syncCongNoKhachHang, truKhoChoDon]);

  const xoaOrder = useCallback((id: string) => {
    setDsOrder(prev => {
      const oldOrder = prev.find(o => o.id === id);
      if (oldOrder) {
         syncCongNoKhachHang(oldOrder.khachHang, -calcConLai(oldOrder));
      }
      return prev.filter(o => o.id !== id);
    });
  }, [setDsOrder, syncCongNoKhachHang]);

  const themThanhToan = useCallback((orderId: string, payment: OrderPayment) => {
    setDsOrder(prev => {
      let updatedKhachHang = "";
      const newList = prev.map(o => {
        if (o.id !== orderId) return o;
        const payments = [...(o.payments || []), payment];
        const totalPaid = payments.reduce((s, p) => s + (Number(p.soTien) || 0), 0);
        const orderTotal = calcTongTien(o);
        const isPaidFull = orderTotal > 0 && totalPaid >= orderTotal;
        const remain = Math.max(0, orderTotal - totalPaid);
        const newTrangThai: Order["trangThai"] =
          isPaidFull ? "Hoàn thành" :
          totalPaid > 0 ? o.trangThai :
          o.trangThai;
        
        updatedKhachHang = o.khachHang;
        const trangThaiThanhToan: TrangThaiThanhToan = isPaidFull
          ? "thanh-toan-du"
          : totalPaid > 0
            ? "thanh-toan-mot-phan"
            : "chua-thanh-toan";
        return {
          ...o,
          payments,
          tongTien: orderTotal,
          tienCuoiKy: remain,
          trangThai: newTrangThai,
          trangThaiThanhToan,
        };
      });
      
      // Giảm công nợ của khách hàng bằng số tiền vừa thanh toán
      if (updatedKhachHang) {
        syncCongNoKhachHang(updatedKhachHang, -payment.soTien);
      }
      return newList;
    });
  }, [setDsOrder, syncCongNoKhachHang]);

  const capNhatVanChuyen = useCallback((orderId: string, shipping: Partial<OrderShipping>) => {
    let danGiao: Order | undefined;
    setDsOrder(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      const newShipping = {
        ...(o.shipping || { phuongThuc: "ghtk", phiVanChuyen: 0, trangThai: "cho-xu-ly" as TrangThaiVanChuyen }),
        ...shipping
      } as OrderShipping;
      const trangThai: Order["trangThai"] = shipping.trangThai === "da-giao" ? "Đã giao" : o.trangThai;
      const next = { ...o, shipping: newShipping, trangThai };
      if (trangThai === "Đã giao" && !o.daTruKho) danGiao = next;
      return next;
    }));
    if (danGiao) truKhoChoDon(danGiao);
  }, [setDsOrder, truKhoChoDon]);

  const doiTrangThai = useCallback((orderId: string, trangThai: Order["trangThai"]) => {
    let danGiao: Order | undefined;
    setDsOrder(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      let newShipping = o.shipping;
      const wasDelivered = o.trangThai === "Đã giao";
      if (trangThai === "Đã giao") {
        newShipping = {
          ...(o.shipping || { phuongThuc: "tu-giao", phiVanChuyen: 0, diaChiGiao: o.diaChi || "" }),
          trangThai: "da-giao" as TrangThaiVanChuyen,
        };
      } else if (wasDelivered && o.shipping?.trangThai === "da-giao") {
        newShipping = {
          ...o.shipping,
          trangThai: "cho-xu-ly" as TrangThaiVanChuyen,
        };
      }
      const next = { ...o, trangThai, shipping: newShipping };
      if (trangThai === "Đã giao" && !o.daTruKho) danGiao = next;
      return next;
    }));
    if (danGiao) truKhoChoDon(danGiao);
  }, [setDsOrder, truKhoChoDon]);

  return (
    <DonHangContext.Provider value={{
      dsOrder, loading,
      themOrder, suaOrder, xoaOrder,
      themThanhToan, capNhatVanChuyen, doiTrangThai,
    }}>
      {children}
    </DonHangContext.Provider>
  );
}

export function useDonHang() {
  const ctx = useContext(DonHangContext);
  useSession();
  if (!ctx) throw new Error("useDonHang must be used within DonHangProvider");
  if (LOCAL_ACCOUNT_MODE) {
    const assert = (id: string, action: Action = "edit") => {
      const order = ctx.dsOrder.find(item => item.id === id);
      if (!order || !canAccessBusinessRecord(localActiveAccount(), order, "don-hang", action, can)) throw new Error("Đơn hàng không thuộc quyền hoặc phạm vi được giao");
    };
    return { ...ctx,
      dsOrder: ctx.dsOrder.filter(order => canAccessBusinessRecord(localActiveAccount(), order, "don-hang", "view", can)),
      themOrder: (...args: Parameters<typeof ctx.themOrder>) => { if (!hasAccountPermission(localActiveAccount(), "don-hang", "create", can)) throw new Error("Không có quyền tạo đơn"); return ctx.themOrder(...args); },
      suaOrder: (...args: Parameters<typeof ctx.suaOrder>) => { assert(args[0]); if (["userIds", "team", "department"].some(key => key in args[1]) && !localActiveAccount()?.roles.includes("admin")) throw new Error("Chỉ quản trị viên được đổi phân công đơn hàng"); return ctx.suaOrder(...args); },
      xoaOrder: (...args: Parameters<typeof ctx.xoaOrder>) => { assert(args[0], "delete"); return ctx.xoaOrder(...args); },
      themThanhToan: (...args: Parameters<typeof ctx.themThanhToan>) => { assert(args[0]); if (!hasAccountPermission(localActiveAccount(), "cong-no-cong-doan", "edit", can)) throw new Error("Không có quyền ghi nhận thanh toán"); return ctx.themThanhToan(...args); },
      capNhatVanChuyen: (...args: Parameters<typeof ctx.capNhatVanChuyen>) => { assert(args[0]); return ctx.capNhatVanChuyen(...args); },
      doiTrangThai: (...args: Parameters<typeof ctx.doiTrangThai>) => { assert(args[0]); return ctx.doiTrangThai(...args); },
    };
  }
  return ctx;
}

// ─── Helpers xuất ra ngoài ──────────────────────────────────────────────────────
export function calcTongTien(order: Order): number {
  if (!order) return 0;
  // 1. Tiền hàng từ items[] hoặc fallback thanhTien
  let subtotal = 0;
  if (Array.isArray(order.items) && order.items.length > 0) {
    subtotal = order.items.reduce((s, i) => s + (Number(i.thanhTien) || 0), 0);
  } else if (order.thanhTien && typeof order.thanhTien === "number") {
    subtotal = order.thanhTien;
  }

  // 2. Thuế VAT (%)
  const vatPercent = Number(order.thueVAT) || Number((order.shipping as any)?.xthuevat) || 0;
  const tienVAT = vatPercent > 0 ? Math.round((subtotal * vatPercent) / 100) : 0;

  // 3. Phí vận chuyển & Giảm giá (gồm cả cấn trừ quỹ VAT từ đơn trước)
  const ship = Number(order.shipping?.phiVanChuyen) || 0;
  const giam = getOrderTotalDiscount(order);
  const computed = Math.max(0, subtotal + tienVAT + ship - giam);

  // 4. Nếu đơn hàng đã lưu sẵn tongTien hợp lệ (> 0)
  if (order.tongTien && typeof order.tongTien === "number" && order.tongTien > 0) {
    if (Math.abs(order.tongTien - computed) <= 1000) {
      return order.tongTien;
    }
    // Nếu computed không có VAT nhưng order.tongTien lại lớn hơn subtotal (đã có thuế)
    if (computed === subtotal && order.tongTien > subtotal) {
      return order.tongTien;
    }
  }

  return computed;
}

export function calcDaThanhToan(order: Order): number {
  if (!order) return 0;
  if (Array.isArray(order.payments) && order.payments.length > 0) {
    return order.payments.reduce((s, p) => s + (Number(p.soTien) || 0), 0);
  }
  return Number(order.tienCoc) || 0;
}

export function calcConLai(order: Order): number {
  if (!order) return 0;
  const tong = calcTongTien(order);
  const daTra = calcDaThanhToan(order);
  return Math.max(0, tong - daTra);
}

export function genOrderId(dsOrder: Order[]): string {
  const maxNum = dsOrder.reduce((max, o) => {
    const n = parseInt(o.id.replace(/\D/g, "")) || 0;
    return Math.max(max, n);
  }, 0);
  return `DH${String(maxNum + 1).padStart(3, "0")}`;
}

export function genMaDH(dsOrder: Order[]): string {
  const now = new Date();
  const yy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const seq = dsOrder.filter(o => o.maDH.startsWith(`DH-${yy}`)).length + 1;
  return `DH-${yy}-${mm}-${String(seq).padStart(3, "0")}`;
}
