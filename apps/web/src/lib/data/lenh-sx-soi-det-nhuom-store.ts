import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";

/**
 * "Lệnh SX vải (Mộc/Màu)" trong module Sản Xuất Sợi-Dệt-Nhuộm.
 * Trước đây chỉ lưu ở localStorage (key "mimin_lenh_tong_list") — mỗi máy/trình
 * duyệt thấy dữ liệu khác nhau, xoá cache là mất. File này thay thế bằng
 * Supabase (bảng lenh_sx_soi_det_nhuom) để đồng bộ thật giữa mọi người dùng.
 */
/**
 * LƯU Ý: form "Tạo Lệnh SX Mới" (LenhTongForm) chỉ còn ghi các trường KẾ HOẠCH
 * (mục 1, 2, 5 dưới đây — sợi, giá dệt dự kiến, kế hoạch màu nhuộm). Các trường
 * THỰC TẾ (mục 3, 6, 7 — mộc thực nhận, hao hụt thật, kho TP, giá vốn thật) không
 * còn được form này tính/ghi — chúng được xác nhận từng khâu ở tab Quy Trình
 * (FlowQuick.tsx/yarn-production-chain.ts). Các trường này vẫn giữ optional để
 * đọc được các lệnh cũ đã tạo qua luồng "Giai đoạn 1" tự động trước đây.
 */
export interface LenhSXRecord {
  id: string;
  ngayTao: string;
  trangThai: "Hoàn thành" | "Đang sản xuất" | "Chờ xử lý";
  /** @deprecated Không còn dùng — giữ lại để đọc lệnh cũ. */
  nhapKhoNgay?: boolean;
  maLenhDet: string;
  maMeNhuom: string;

  // 1. Sợi
  nccId?: string;
  tenNccSoi: string;
  danhSachSoi: {
    id?: string;
    loaiSoi: string;
    maLoSoi: string;
    soKg: number;
    donGia: number;
    vat?: number;
    thanhTien?: number;
  }[];
  tongKgSoi: number;
  chiSoi?: number;
  vatSoi?: number;
  chiSoiCoVAT?: number;

  // 2. Dệt
  xuongDetId?: string;
  tenXuongDet: string;
  thongSoDet?: {
    loaiVaiDet?: string;
    khoVai?: number;
    trongLuongGSM?: number;
    haoHutDet?: number;
  };
  donGiaDet: number;
  vatDet?: number;
  chiDet?: number;
  chiDetCoVAT?: number;
  anhChungTuGiaoDet?: any[];

  // 3. Mộc
  tongKgMoc?: number;
  soCayMoc?: number;
  haoHutDetThucTe?: number;

  // 4. Nhuộm
  xuongNhuomId?: string;
  tenXuongNhuom: string;
  anhChungTuGiaoNhuom?: any[];
  chiNhuom?: number;
  vatNhuom?: number;
  chiNhuomCoVAT?: number;

  // 5. Màu
  danhSachMau: {
    maVai: string;
    mau: string;
    soKg: number;
    soCay?: number;
    donGiaNhuom: number;
    kgMocGiao?: number;
    vat?: number;
    giaVonDuKien?: number;
  }[];
  tongKgMau?: number;

  // 6. Kho TP
  kho?: string;
  khu?: string;
  ke?: string;
  tongKgVaiTP?: number;
  tongCayVaiTP?: number;
  anhChungTuGiaoKhoTP?: any[];

  // 7. Tổng kết giá vốn & chi phí
  giaVonTheoMau?: any[];
  tongCong: number;
}

type Row = { id: string; ngay_tao: string; trang_thai: string; data: LenhSXRecord };

const LOCAL_KEY = "mimin_lenh_tong_list";

function getLocal(): LenhSXRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocal(list: LenhSXRecord[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
}

function fromRow(row: Row): LenhSXRecord {
  return row.data;
}

export async function fetchLenhSXList(): Promise<LenhSXRecord[]> {
  const local = getLocal();
  if (!isSupabaseEnabled || !supabase) return local;

  const { data, error } = await supabase
    .from("lenh_sx_soi_det_nhuom")
    .select("*")
    .order("ngay_tao", { ascending: false });
  if (error) return local;

  const list = ((data || []) as Row[]).map(fromRow);
  saveLocal(list);
  return list;
}

/** Tạo mới hoặc ghi đè toàn bộ 1 lệnh (upsert theo id). */
export async function saveLenhSX(record: LenhSXRecord): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from("lenh_sx_soi_det_nhuom").upsert(
      {
        id: record.id,
        ngay_tao: record.ngayTao,
        trang_thai: record.trangThai,
        data: record,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    // Không nuốt lỗi: nếu ghi Supabase thất bại mà chỉ lưu localStorage thì lần
    // fetch kế tiếp sẽ ghi đè localStorage bằng dữ liệu server -> lệnh vừa lưu biến mất.
    if (error) throw new Error(error.message);
  }
  const list = getLocal();
  saveLocal([record, ...list.filter((x) => x.id !== record.id)]);
}

/**
 * Cập nhật NGƯỢC số liệu THẬT của 1 màu vào đúng lệnh (tìm theo maMeNhuom) sau khi
 * khâu Quy Trình (hoặc Kế Hoạch Nhuộm) xác nhận nghiệm thu + nhập kho màu đó — để
 * card lệnh trong Danh Sách Lệnh không còn kẹt ở số liệu KẾ HOẠCH (gõ lúc lập lệnh,
 * có thể là 0kg) mà hiện đúng kg/cây thật đã nhuộm xong. Không báo lỗi nếu không tìm
 * thấy lệnh khớp (vd mẻ nhuộm được tạo ngoài luồng Lệnh SX vải) — chỉ bỏ qua.
 */
export async function capNhatSoThatTheoMau(
  maMeNhuom: string,
  mau: string,
  thucTe: { soKg: number; soCay: number; giaVon?: number },
  daXongTatCaMau: boolean
): Promise<void> {
  const list = await fetchLenhSXList();
  const lenh = list.find((item) => item.maMeNhuom === maMeNhuom);
  if (!lenh) return;

  const danhSachMauMoi = lenh.danhSachMau.map((item) =>
    item.mau === mau
      ? { ...item, soKg: thucTe.soKg, soCay: thucTe.soCay, giaVonDuKien: thucTe.giaVon ?? item.giaVonDuKien }
      : item
  );
  const tongKgMau = danhSachMauMoi.reduce((sum, item) => sum + Math.max(item.soKg, 0), 0);
  const tongCayVaiTP = danhSachMauMoi.reduce((sum, item) => sum + Math.max(item.soCay || 0, 0), 0);

  await saveLenhSX({
    ...lenh,
    danhSachMau: danhSachMauMoi,
    tongKgMau,
    tongCayVaiTP,
    trangThai: daXongTatCaMau ? "Hoàn thành" : "Đang sản xuất",
  });
}

export async function deleteLenhSX(id: string): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from("lenh_sx_soi_det_nhuom").delete().eq("id", id);
    if (error) throw new Error(error.message);
  }
  saveLocal(getLocal().filter((x) => x.id !== id));
}
