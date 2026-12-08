/**
 * Cảnh báo Real-time Engine (Production Grade)
 * - Cách A: Chỉ quét dữ liệu đang hoạt động trong tháng hiện tại, loại bỏ hoàn toàn lệnh cắt đã ẩn (daAn = true)
 * - Quét dữ liệu thực tế từ hệ thống ERP: Lệnh Cắt, Kế Hoạch SX, Kho Vải & Phụ Liệu, Gia Công, Đơn hàng, NCC, Thu Chi & Đối Soát
 * - Gắn `module: Module` cho mỗi cảnh báo để sẵn sàng lọc theo phân quyền từng nhân sự
 */

import type { Order } from "../components/order-detail/types";
import { parseOrderDateParts } from "../app/(main)/don-hang/don-hang-analytics";
import { buildLenhCatLookupMap } from "./data/cong-no-brand-utils";
import { formatVNDShort } from "./data/real-data";
import { matchesDashboardMonth } from "./dashboard-stats";
import type { Module } from "./permissions";

export type LoaiCanhBao =
  | "kho-sap-het"
  | "lsx-qua-han"
  | "cong-no-qua-han"
  | "cn-tre-sl"
  | "ncc-vuot-han-muc"
  | "don-hang";

export type MucDoCanhBao = "thap" | "trung-binh" | "cao";

export interface KhoAlertInput {
  sku: string;
  ten?: string;
  sl: number;
  donVi?: string;
  tonThap: number;
  loaiKho?: "vai" | "phu-lieu";
}

export interface NccAlertInput {
  id?: string;
  ma_ncc?: string;
  ten_ncc?: string;
  cong_no?: number;
  han_muc?: number;
}

export interface ThuChiAlertInput {
  id?: string;
  loai?: string;
  soTien?: number;
  noiDung?: string;
  nguoiThucHien?: string;
  ngay?: string;
  ngayTao?: string;
}

export interface CanhBao {
  id: string;
  loai: LoaiCanhBao;
  mucDo: MucDoCanhBao;
  tieuDe: string;
  noiDung: string;
  doiTuong: string; // Tên NV/KH/NCC/LSX/SKU
  lienKet?: string; // URL
  thoiGian: string; // ISO date
  giaTri?: number; // Giá trị liên quan (SL, tiền, ngày)
  donVi?: string;
  module?: Module; // Module quyền tương ứng trong permissions.ts
}

export interface CanhBaoOptions {
  now?: Date;
  month?: number;
  year?: number;
  excludeHidden?: boolean;
  orders?: Order[];
  nccList?: NccAlertInput[];
  thuChiList?: ThuChiAlertInput[];
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function diffIsoDays(laterIso: string, earlierIso: string): number {
  const [y1, m1, d1] = laterIso.split("-").map(Number);
  const [y2, m2, d2] = earlierIso.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((t1 - t2) / (1000 * 60 * 60 * 24));
}

/**
 * Tính tất cả cảnh báo thông minh, chính xác từ dữ liệu thực tế theo tháng hiện tại (Cách A)
 */
export function tinhTatCaCanhBao(
  tasks?: any[],
  kho?: KhoAlertInput[],
  congNo?: any[],
  lenhCat?: any[],
  khachHang?: any[],
  phanCongList?: any[],
  options?: CanhBaoOptions
): CanhBao[] {
  const now = options?.now ?? new Date();
  const targetMonth = options?.month ?? now.getMonth() + 1;
  const targetYear = options?.year ?? now.getFullYear();
  const excludeHidden = options?.excludeHidden ?? true;
  const todayIso = toLocalIsoDate(now);
  const nowIso = now.toISOString();

  const dsKho = kho || [];
  const dsLenhCat = lenhCat || [];
  const dsPhanCong = phanCongList || [];
  const dsOrders = options?.orders || [];
  const dsNcc = options?.nccList || [];
  const dsThuChi = options?.thuChiList || [];

  const lenhMap = buildLenhCatLookupMap(dsLenhCat);
  const canhBaos: CanhBao[] = [];

  // =========================================================================
  // 1. QUÉT LỆNH CẮT & SẢN XUẤT THỰC TẾ (Cách A: Đúng tháng & bỏ lệnh đã ẩn)
  // =========================================================================
  const activeLenhCat = dsLenhCat.filter((lc) => {
    if (!lc) return false;
    if (excludeHidden && lc.daAn) return false;
    if (lc.trangThai === "HoanThanh" || lc.trangThai === "DaGiao" || lc.trangThai === "Huy") {
      return false;
    }
    return matchesDashboardMonth(lc.ngayTao || lc.ngayBatDau, targetMonth, targetYear);
  });

  if (activeLenhCat.length > 0) {
    // 1.1 Lệnh sản xuất trong tháng trễ hạn
    const overdueOrders = activeLenhCat
      .map((lc) => {
        const hanRaw = lc.hanHoanThanh || lc.hanGiao;
        const parsedHan = parseOrderDateParts(hanRaw);
        if (!parsedHan) return null;
        const soNgayTre = diffIsoDays(todayIso, parsedHan.isoDate);
        return soNgayTre > 0 ? { lc, soNgayTre, han: parsedHan.isoDate } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.soNgayTre - a.soNgayTre);

    if (overdueOrders.length > 0) {
      const topOverdue = overdueOrders.slice(0, 3);
      for (const { lc, soNgayTre, han } of topOverdue) {
        const mucDo: MucDoCanhBao = soNgayTre > 7 ? "cao" : soNgayTre > 2 ? "trung-binh" : "thap";
        const sl = Number(lc.tongSL) || Number(lc.soLuong) || 0;
        canhBaos.push({
          id: `lc-qua-han-${lc.id}`,
          loai: "lsx-qua-han",
          mucDo,
          tieuDe: `Lệnh cắt trễ hạn: ${lc.id}`,
          noiDung: `Trễ ${soNgayTre} ngày (hạn: ${han}). Mã SP: ${lc.tenSP || lc.maSP} (${sl.toLocaleString("vi-VN")} SP). Cần đôn đốc chuyền.`,
          doiTuong: lc.tenSP || lc.maSP || lc.id,
          thoiGian: nowIso,
          giaTri: soNgayTre,
          donVi: "ngày",
          lienKet: "/lenh-cat",
          module: "lenh-cat",
        });
      }

      if (overdueOrders.length > 3) {
        const remainingCount = overdueOrders.length - 3;
        canhBaos.push({
          id: "lc-qua-han-tong-hop",
          loai: "lsx-qua-han",
          mucDo: "trung-binh",
          tieuDe: `Tiến độ T${targetMonth}/${targetYear}: Còn ${remainingCount} lệnh khác trễ hạn`,
          noiDung: `Tổng cộng ${overdueOrders.length} lệnh cắt T${targetMonth}/${targetYear} chưa hoàn tất đúng hạn. Nhấn để điều phối lại chuyền.`,
          doiTuong: "Kế hoạch sản xuất",
          thoiGian: nowIso,
          giaTri: remainingCount,
          donVi: "lệnh",
          lienKet: "/bang-dieu-hanh-sx",
          module: "bang-dieu-hanh-sx",
        });
      }
    }

    // 1.2 Lệnh đang cắt trong tháng nhưng chưa chốt SL thực tế
    const dangCatChuaChot = activeLenhCat.filter(
      (lc) => lc.trangThai === "DangCat" && !(Number(lc.tongSLThucTe) > 0)
    );
    for (const lc of dangCatChuaChot.slice(0, 2)) {
      canhBaos.push({
        id: `lc-chua-chot-cat-${lc.id}`,
        loai: "cn-tre-sl",
        mucDo: "trung-binh",
        tieuDe: `Tổ Cắt chưa chốt số lượng: ${lc.id}`,
        noiDung: `Lệnh đang cắt chưa nhập số lượng thực tế qua TyLeSizeModal để chuyển giao khâu In/Thêu (${lc.tenSP}).`,
        doiTuong: lc.phuTrachCat || "Tổ Cắt",
        thoiGian: nowIso,
        lienKet: "/to-cat-work",
        module: "to-cat",
      });
    }

    // 1.3 Sản phẩm lỗi / phế phẩm công đoạn (chỉ tính trên lệnh tháng hiện tại, không ẩn)
    for (const lc of activeLenhCat) {
      if (!Array.isArray(lc.phanCong)) continue;
      for (const pc of lc.phanCong) {
        const soLuongLoi = Number(pc.soLuongLoi) || 0;
        if (soLuongLoi > 0 || pc.trangThaiCD === "co_loi") {
          if (canhBaos.filter((c) => c.id.startsWith("lc-loi-")).length < 2) {
            const nguoiNhan =
              pc.nguoiTen ||
              (typeof pc.nguoiPhuTrach === "object" ? pc.nguoiPhuTrach?.ten : pc.nguoiPhuTrach) ||
              "Xưởng May";
            canhBaos.push({
              id: `lc-loi-${lc.id}-${pc.id}`,
              loai: "cn-tre-sl",
              mucDo: "cao",
              tieuDe: `Sản phẩm lỗi tại ${lc.id}: ${pc.tenCongDoan || "Công đoạn"}`,
              noiDung: `Phát hiện ${soLuongLoi} SP lỗi cần xử lý sửa lại (${lc.tenSP}). Đơn vị nhận: ${nguoiNhan}.`,
              doiTuong: nguoiNhan,
              thoiGian: nowIso,
              giaTri: soLuongLoi,
              donVi: "SP",
              lienKet: "/to-may-work",
              module: "to-may",
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // 2. QUÉT ĐIỀU PHỐI VẬT TƯ KHSX (Bỏ qua lệnh đã ẩn hoặc khác tháng)
  // =========================================================================
  if (typeof window !== "undefined") {
    try {
      const rawDp = localStorage.getItem("mimin_dieu_phoi_khsx_v1");
      if (rawDp) {
        const dpMap = JSON.parse(rawDp) as Record<string, any>;
        const thieuVatTuList = Object.entries(dpMap).filter(([key, dp]) => {
          if (!dp || (dp.trangThaiVai !== "thieu_vai" && dp.trangThaiBo !== "thieu_bo")) {
            return false;
          }
          const lcKey = String(dp.lenhCatId || key || "").trim().toUpperCase();
          const lc = lcKey ? lenhMap.get(lcKey) : undefined;
          if (lc) {
            if (excludeHidden && lc.daAn) return false;
            return matchesDashboardMonth(lc.ngayTao || lc.ngayBatDau, targetMonth, targetYear);
          }
          return true;
        });
        if (thieuVatTuList.length > 0) {
          canhBaos.push({
            id: "dieu-phoi-thieu-vat-tu",
            loai: "kho-sap-het",
            mucDo: "trung-binh",
            tieuDe: `Điều phối KHSX: ${thieuVatTuList.length} lệnh chưa đủ vật tư vào chuyền`,
            noiDung: `Có ${thieuVatTuList.length} lệnh cắt T${targetMonth}/${targetYear} thiếu Vải chính hoặc Bo cổ. Cần kiểm tra kho hoặc giục NCC.`,
            doiTuong: "Điều phối KHSX",
            thoiGian: nowIso,
            giaTri: thieuVatTuList.length,
            donVi: "lệnh",
            lienKet: "/ke-hoach-san-xuat",
            module: "ke-hoach-sx",
          });
        }
      }
    } catch {}
  }

  // =========================================================================
  // 3. QUÉT GIA CÔNG NGOÀI THỰC TẾ (Đúng tháng & bỏ phiếu thuộc lệnh cắt đã ẩn)
  // =========================================================================
  if (dsPhanCong.length > 0) {
    const pcTre = dsPhanCong.filter((pc) => {
      if (pc.trangThai === "Hoàn thành" || pc.trangThai === "Đã thanh toán" || !pc.ngayXongDuKien) {
        return false;
      }
      const lenhKey = String(pc.lenhCatId || "").trim().toUpperCase();
      const lc = lenhKey ? lenhMap.get(lenhKey) : undefined;
      if (excludeHidden && lc?.daAn) return false;
      const refDate = lc?.ngayTao || lc?.ngayBatDau || pc.ngayGiao;
      if (!matchesDashboardMonth(refDate, targetMonth, targetYear)) return false;

      const parsedHan = parseOrderDateParts(pc.ngayXongDuKien);
      if (!parsedHan) return false;
      return diffIsoDays(todayIso, parsedHan.isoDate) > 0;
    });

    for (const pc of pcTre.slice(0, 2)) {
      const parsedHan = parseOrderDateParts(pc.ngayXongDuKien);
      const soNgayTre = parsedHan ? Math.max(1, diffIsoDays(todayIso, parsedHan.isoDate)) : 1;
      const tenDoiTac =
        pc.nguoiPhuTrach?.ten ||
        (typeof pc.nguoiPhuTrach === "string" ? pc.nguoiPhuTrach : "") ||
        pc.nguoiTen ||
        "Xưởng gia công";
      canhBaos.push({
        id: `pc-tre-${pc.id}`,
        loai: "lsx-qua-han",
        mucDo: soNgayTre > 3 ? "cao" : "trung-binh",
        tieuDe: `Gia công trễ hẹn: ${pc.congDoan || "May gia công"}`,
        noiDung: `Đơn vị "${tenDoiTac}" quá hạn ${soNgayTre} ngày (SL: ${(Number(pc.soLuongGiao) || 0).toLocaleString("vi-VN")} SP). Cần liên hệ thúc giục giao hàng.`,
        doiTuong: tenDoiTac,
        thoiGian: nowIso,
        giaTri: soNgayTre,
        donVi: "ngày",
        lienKet: "/to-may-work",
        module: "to-may",
      });
    }
  }

  // =========================================================================
  // 4. QUÉT KHO VẢI & KHO PHỤ LIỆU THỰC TẾ (Số liệu live từ kho)
  // =========================================================================
  if (dsKho.length > 0) {
    const isFabricItem = (k: KhoAlertInput): boolean => {
      if (k.loaiKho === "vai") return true;
      if (k.loaiKho === "phu-lieu") return false;
      const skuLower = (k.sku || "").toLowerCase();
      const tenLower = (k.ten || "").toLowerCase();
      return (
        skuLower.includes("vai") ||
        skuLower.startsWith("v-") ||
        tenLower.includes("vải")
      );
    };

    const dsKhoVai = dsKho.filter(isFabricItem);
    const dsKhoPL = dsKho.filter((k) => !isFabricItem(k));

    // 4.1 Kho Phụ Liệu dưới ngưỡng tối thiểu (gom gọn 1 cảnh báo tổng hợp chi tiết)
    const lowPL = dsKhoPL
      .filter((k) => {
        const threshold = Number(k.tonThap) || 0;
        return threshold > 0 ? Number(k.sl) <= threshold : Number(k.sl) <= 0;
      })
      .sort((a, b) => Number(a.sl) - Number(b.sl));

    if (lowPL.length > 0) {
      const outOfStockCount = lowPL.filter((k) => Number(k.sl) <= 0).length;
      const top3Text = lowPL
        .slice(0, 3)
        .map((k) => `${k.ten || k.sku}: ${Number(k.sl).toLocaleString("vi-VN")} ${k.donVi || "cái"}`)
        .join("; ");

      canhBaos.push({
        id: "kho-phu-lieu-tong-hop",
        loai: "kho-sap-het",
        mucDo: outOfStockCount > 0 ? "cao" : "trung-binh",
        tieuDe: `Kho Phụ Liệu: ${lowPL.length} mã dưới định mức`,
        noiDung: `${outOfStockCount > 0 ? `${outOfStockCount} mã hết hàng · ` : ""}${top3Text}${lowPL.length > 3 ? `... (+${lowPL.length - 3} mã khác)` : ""}.`,
        doiTuong: "Kho Phụ Liệu",
        thoiGian: nowIso,
        giaTri: lowPL.length,
        donVi: "mã PL",
        lienKet: "/kho-phu-lieu",
        module: "kho-phu-lieu",
      });
    }

    // 4.2 Kho Vải dưới ngưỡng tối thiểu / cạn kiệt
    const criticalVai = dsKhoVai
      .filter((k) => {
        const threshold = Number(k.tonThap) > 0 ? Number(k.tonThap) : 50;
        return Number(k.sl) <= threshold;
      })
      .sort((a, b) => Number(a.sl) - Number(b.sl));

    if (criticalVai.length > 0) {
      for (const v of criticalVai.slice(0, 2)) {
        const sl = Number(v.sl) || 0;
        const threshold = Number(v.tonThap) > 0 ? Number(v.tonThap) : 50;
        canhBaos.push({
          id: `kho-vai-${v.sku}`,
          loai: "kho-sap-het",
          mucDo: sl <= 0 ? "cao" : "trung-binh",
          tieuDe: `Kho Vải ${sl <= 0 ? "hết hàng" : "sắp hết"}: ${v.ten || v.sku}`,
          noiDung: `Tồn thực tế còn ${sl.toLocaleString("vi-VN")} ${v.donVi || "kg"} (tối thiểu: ${threshold.toLocaleString("vi-VN")} ${v.donVi || "kg"}). Cần nhập bổ sung cho lệnh cắt.`,
          doiTuong: "Kho Vải",
          thoiGian: nowIso,
          giaTri: sl,
          donVi: v.donVi || "kg",
          lienKet: "/kho-vai-tinhmann",
          module: "kho-vai",
        });
      }

      if (criticalVai.length > 2) {
        const extraVai = criticalVai.length - 2;
        canhBaos.push({
          id: "kho-vai-tong-hop-con-lai",
          loai: "kho-sap-het",
          mucDo: "trung-binh",
          tieuDe: `Kho Vải: Còn ${extraVai} mã vải khác dưới ngưỡng an toàn`,
          noiDung: `Tổng cộng ${criticalVai.length} mã vải đang thấp hơn tồn tối thiểu. Nhấn để rà soát toàn bộ kho vải.`,
          doiTuong: "Kho Vải",
          thoiGian: nowIso,
          giaTri: extraVai,
          donVi: "mã vải",
          lienKet: "/kho-vai-tinhmann",
          module: "kho-vai",
        });
      }
    }
  }

  // =========================================================================
  // 5. QUÉT ĐƠN HÀNG TRONG THÁNG HIỆN TẠI (Trễ giao / Sắp giao / Đơn mới)
  // =========================================================================
  if (dsOrders.length > 0) {
    const validMonthOrders = dsOrders.filter(
      (o) =>
        o &&
        o.trangThai !== "Hủy" &&
        matchesDashboardMonth(o.ngayDat, targetMonth, targetYear)
    );

    const overdueDelivery = validMonthOrders
      .filter((o) => {
        if (o.trangThai === "Đã giao" || o.shipping?.trangThai === "da-giao") return false;
        const parsedGiao = parseOrderDateParts(o.ngayGiao);
        if (!parsedGiao) return false;
        return diffIsoDays(todayIso, parsedGiao.isoDate) > 0;
      })
      .map((o) => {
        const parsedGiao = parseOrderDateParts(o.ngayGiao)!;
        return { o, lateDays: diffIsoDays(todayIso, parsedGiao.isoDate), ngayGiao: parsedGiao.isoDate };
      })
      .sort((a, b) => b.lateDays - a.lateDays);

    for (const { o, lateDays, ngayGiao } of overdueDelivery.slice(0, 2)) {
      canhBaos.push({
        id: `dh-tre-giao-${o.maDH || o.id}`,
        loai: "don-hang",
        mucDo: lateDays > 2 ? "cao" : "trung-binh",
        tieuDe: `Đơn hàng trễ hẹn giao: ${o.maDH}`,
        noiDung: `Khách "${o.khachHang}" · Hạn giao ${ngayGiao} (trễ ${lateDays} ngày) · Trạng thái: ${o.trangThai}.`,
        doiTuong: o.khachHang || "Khách hàng",
        thoiGian: nowIso,
        giaTri: lateDays,
        donVi: "ngày",
        lienKet: "/don-hang",
        module: "don-hang",
      });
    }

    const newPendingOrders = validMonthOrders.filter((o) => o.trangThai === "Mới");
    if (newPendingOrders.length > 0) {
      canhBaos.push({
        id: `dh-moi-cho-duyet-${targetYear}-${targetMonth}`,
        loai: "don-hang",
        mucDo: "thap",
        tieuDe: `Đơn hàng T${targetMonth}/${targetYear}: ${newPendingOrders.length} đơn Mới chờ duyệt`,
        noiDung: `Có ${newPendingOrders.length} đơn đặt trong tháng đang ở trạng thái "Mới" (gần nhất: ${newPendingOrders[0].maDH} - ${newPendingOrders[0].khachHang}).`,
        doiTuong: "Bộ phận Đơn hàng",
        thoiGian: nowIso,
        giaTri: newPendingOrders.length,
        donVi: "đơn",
        lienKet: "/don-hang",
        module: "don-hang",
      });
    }
  }

  // =========================================================================
  // 6. QUÉT CÔNG NỢ NCC & THU CHI THÁNG HIỆN TẠI & ĐỐI SOÁT TIỀN CÔNG
  // =========================================================================
  if (dsNcc.length > 0) {
    const overLimitNcc = dsNcc.filter(
      (n) => (Number(n.han_muc) || 0) > 0 && (Number(n.cong_no) || 0) > Number(n.han_muc)
    );
    if (overLimitNcc.length > 0) {
      for (const n of overLimitNcc.slice(0, 2)) {
        const vuot = (Number(n.cong_no) || 0) - (Number(n.han_muc) || 0);
        canhBaos.push({
          id: `ncc-vuot-han-muc-${n.ma_ncc || n.id || n.ten_ncc}`,
          loai: "ncc-vuot-han-muc",
          mucDo: "cao",
          tieuDe: `NCC vượt hạn mức công nợ: ${n.ten_ncc || n.ma_ncc}`,
          noiDung: `Đang nợ ${formatVNDShort(Number(n.cong_no) || 0)} (vượt hạn mức ${formatVNDShort(vuot)}). Cần đối soát thanh toán.`,
          doiTuong: n.ten_ncc || n.ma_ncc || "NCC",
          thoiGian: nowIso,
          giaTri: vuot,
          donVi: "đ",
          lienKet: "/nha-cung-cap",
          module: "nha-cung-cap",
        });
      }
    } else {
      const nccNoList = dsNcc.filter((n) => (Number(n.cong_no) || 0) > 0);
      const tongNoNcc = nccNoList.reduce((s, n) => s + (Number(n.cong_no) || 0), 0);
      if (tongNoNcc > 0) {
        canhBaos.push({
          id: "ncc-cong-no-tong-hop",
          loai: "cong-no-qua-han",
          mucDo: "thap",
          tieuDe: `Công nợ NCC hiện tại: ${formatVNDShort(tongNoNcc)} (${nccNoList.length} NCC)`,
          noiDung: `Đang theo dõi ${nccNoList.length} nhà cung cấp có số dư công nợ thực tế.`,
          doiTuong: "Công nợ NCC",
          thoiGian: nowIso,
          giaTri: tongNoNcc,
          donVi: "đ",
          lienKet: "/nha-cung-cap",
          module: "nha-cung-cap",
        });
      }
    }
  }

  if (dsThuChi.length > 0) {
    const bigMonthExpenses = dsThuChi
      .filter(
        (tc) =>
          tc.loai === "chi" &&
          (Number(tc.soTien) || 0) >= 15_000_000 &&
          matchesDashboardMonth(tc.ngay || tc.ngayTao, targetMonth, targetYear)
      )
      .slice(0, 2);

    for (const tc of bigMonthExpenses) {
      canhBaos.push({
        id: `tc-lon-${tc.id || tc.ngay}-${tc.soTien}`,
        loai: "cong-no-qua-han",
        mucDo: "trung-binh",
        tieuDe: `Khoản chi lớn T${targetMonth}/${targetYear}: ${formatVNDShort(Number(tc.soTien) || 0)}`,
        noiDung: `${tc.noiDung || "Chi vận hành"} · Người chi: ${tc.nguoiThucHien || "Hệ thống"} (${tc.ngay || ""}).`,
        doiTuong: tc.nguoiThucHien || "Thu chi",
        thoiGian: tc.ngayTao || nowIso,
        giaTri: Number(tc.soTien) || 0,
        donVi: "đ",
        lienKet: "/thu-chi",
        module: "thu-chi",
      });
    }
  }

  if (typeof window !== "undefined") {
    try {
      const rawDs = localStorage.getItem("mimin_doi_soat_records_v1");
      if (rawDs) {
        const dsRecords = JSON.parse(rawDs);
        const khieuNaiList = (Array.isArray(dsRecords) ? dsRecords : []).filter(
          (r: any) => r.trangThai === "Có khiếu nại" || Boolean(r.khieuNai)
        );
        if (khieuNaiList.length > 0) {
          canhBaos.push({
            id: "doi-soat-co-khieu-nai",
            loai: "cong-no-qua-han",
            mucDo: "cao",
            tieuDe: `Đối soát tiền công: ${khieuNaiList.length} trường hợp khiếu nại`,
            noiDung: `Phát hiện ${khieuNaiList.length} bản ghi đối soát tiền công đang có khiếu nại từ nhân sự/thợ. Cần kế toán kiểm tra ngay.`,
            doiTuong: "Kế toán tiền công",
            thoiGian: nowIso,
            giaTri: khieuNaiList.length,
            donVi: "vụ",
            lienKet: "/doi-soat-tien-cong",
            module: "doi-soat-tien-cong",
          });
        }
      }
    } catch {}
  }

  // Sắp xếp ưu tiên: P0 (Cao) lên đầu, tiếp đến P1 (Trung bình), P2 (Thấp)
  return canhBaos.sort((a, b) => {
    const priority: Record<MucDoCanhBao, number> = { cao: 0, "trung-binh": 1, thap: 2 };
    return priority[a.mucDo] - priority[b.mucDo];
  });
}

/**
 * Helper sẵn sàng cho bước phân quyền thông báo theo từng User / Role:
 * lọc giữ các cảnh báo thuộc Module mà user được cấp quyền xem.
 */
export function filterAlertsByModulePermission<T extends { module?: Module }>(
  alerts: T[],
  canViewModule: (mod: Module) => boolean
): T[] {
  return alerts.filter((a) => !a.module || canViewModule(a.module));
}

/**
 * Tổng kết cảnh báo theo mức độ & từng danh mục
 */
export function thongKeCanhBao(cbs: CanhBao[]) {
  return {
    tong: cbs.length,
    cao: cbs.filter((c) => c.mucDo === "cao").length,
    trungBinh: cbs.filter((c) => c.mucDo === "trung-binh").length,
    thap: cbs.filter((c) => c.mucDo === "thap").length,
    theoLoai: {
      "kho-sap-het": cbs.filter((c) => c.loai === "kho-sap-het").length,
      "lsx-qua-han": cbs.filter((c) => c.loai === "lsx-qua-han").length,
      "cong-no-qua-han": cbs.filter((c) => c.loai === "cong-no-qua-han").length,
      "cn-tre-sl": cbs.filter((c) => c.loai === "cn-tre-sl").length,
      "ncc-vuot-han-muc": cbs.filter((c) => c.loai === "ncc-vuot-han-muc").length,
      "don-hang": cbs.filter((c) => c.loai === "don-hang").length,
    },
  };
}
