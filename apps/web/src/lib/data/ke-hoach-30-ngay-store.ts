import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";

/** crypto.randomUUID() chỉ có trong secure context (https/localhost) — fallback an toàn khi mở qua http LAN trên điện thoại. */
function taoIdAnToan(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export type ThuongHieuKHSX = "polomimin" | "manpj";

export interface KeHoach30NgayItem {
  id: string;
  thuTu: number;
  maSP: string;
  loaiSP: string;
  thuongHieu?: ThuongHieuKHSX;
  mauChinh?: string;
  hinhAnh?: string;
  mauAo?: string;
  mauQuan?: string;
  mauBoCo?: string;
  giaiDoan: 1 | 2 | 3;
  trangThai: "du_kien" | "chinh_thuc";
  slKeHoach: number;
  dmVaiChinh: number;
  dmBoCo: number;
  hoaHutCat: number;
  hoaHutNhuom: number;
  slBoCo: number;
  lungThun?: string;
  dayKeo?: string;
  nut?: string;
  baoBi?: string;
  nhan?: string;
  theBai?: string;
  giaCongAo?: number;
  giaCongQuan?: number;
  nhipGiao?: string;
  ngayBatDau?: string;
  ngayKetThuc?: string;
  ghiChu?: string;
  createdAt: string;
  updatedAt: string;
}

const LOCAL_KEY = "mimin_ke_hoach_30_ngay";
const BRAND_MAP_KEY = "mimin_khsx30_thuong_hieu_map";
export const KE_HOACH_30_NGAY_CHANGED_EVENT = "mimin:ke-hoach-30-ngay-changed";

function readBrandMap(): Record<string, ThuongHieuKHSX> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(BRAND_MAP_KEY) || "{}") as Record<string, ThuongHieuKHSX>;
  } catch {
    return {};
  }
}

function saveBrandForRow(id: string, maSP: string, brand?: ThuongHieuKHSX): void {
  if (typeof window === "undefined" || !brand) return;
  const map = readBrandMap();
  map[id] = brand;
  if (maSP) map[`ma:${maSP.trim().toUpperCase()}`] = brand;
  localStorage.setItem(BRAND_MAP_KEY, JSON.stringify(map));
}

export function inferThuongHieuFromRow(row: {
  id?: string;
  maSP?: string;
  thuongHieu?: ThuongHieuKHSX;
  baoBi?: string | null;
  nhan?: string | null;
  theBai?: string | null;
}): ThuongHieuKHSX {
  if (row.thuongHieu === "manpj" || row.thuongHieu === "polomimin") return row.thuongHieu;
  const map = readBrandMap();
  if (row.id && map[row.id]) return map[row.id];
  const maKey = row.maSP ? `ma:${row.maSP.trim().toUpperCase()}` : "";
  if (maKey && map[maKey]) return map[maKey];
  const combined = `${row.baoBi || ""} ${row.nhan || ""} ${row.theBai || ""}`.toLowerCase();
  if (combined.includes("manpj") || combined.includes("man pj")) return "manpj";
  return "polomimin";
}

type Row = {
  id: string; thu_tu: number; ma_sp: string; loai_sp: string;
  mau_chinh: string | null; hinh_anh: string | null;
  mau_ao: string | null; mau_quan: string | null; mau_bo_co: string | null;
  giai_doan: number; trang_thai: string; sl_ke_hoach: number; dm_vai_chinh: number; dm_bo_co: number;
  hao_hut_cat: number; hao_hut_nhuom: number; sl_bo_co: number;
  lung_thun: string | null; day_keo: string | null; nut: string | null; bao_bi: string | null;
  nhan: string | null; the_bai: string | null;
  gia_cong_ao: number | null; gia_cong_quan: number | null;
  nhip_giao: string | null; ngay_bat_dau: string | null; ngay_ket_thuc: string | null;
  ghi_chu: string | null;
  created_at: string; updated_at: string;
};

function fromRow(row: Row): KeHoach30NgayItem {
  const item: KeHoach30NgayItem = {
    id: row.id, thuTu: row.thu_tu, maSP: row.ma_sp, loaiSP: row.loai_sp,
    mauChinh: row.mau_chinh || "", hinhAnh: row.hinh_anh || "",
    mauAo: row.mau_ao || "", mauQuan: row.mau_quan || "", mauBoCo: row.mau_bo_co || "",
    giaiDoan: ((row.giai_doan === 2 || row.giai_doan === 3 ? row.giai_doan : 1) as 1 | 2 | 3),
    trangThai: row.trang_thai === "du_kien" ? "du_kien" : "chinh_thuc",
    slKeHoach: Number(row.sl_ke_hoach), dmVaiChinh: Number(row.dm_vai_chinh),
    dmBoCo: Number(row.dm_bo_co || 0), hoaHutCat: Number(row.hao_hut_cat ?? 5), hoaHutNhuom: Number(row.hao_hut_nhuom ?? 8),
    slBoCo: Number(row.sl_bo_co),
    lungThun: row.lung_thun || "", dayKeo: row.day_keo || "", nut: row.nut || "", baoBi: row.bao_bi || "",
    nhan: row.nhan || "", theBai: row.the_bai || "",
    giaCongAo: row.gia_cong_ao !== null ? Number(row.gia_cong_ao) : undefined,
    giaCongQuan: row.gia_cong_quan !== null ? Number(row.gia_cong_quan) : undefined,
    nhipGiao: row.nhip_giao || "",
    ngayBatDau: row.ngay_bat_dau || "", ngayKetThuc: row.ngay_ket_thuc || "",
    ghiChu: row.ghi_chu || "",
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
  item.thuongHieu = inferThuongHieuFromRow(item);
  return item;
}

function toRow(item: Omit<KeHoach30NgayItem, "id" | "createdAt" | "updatedAt">) {
  return {
    thu_tu: item.thuTu, ma_sp: item.maSP, loai_sp: item.loaiSP,
    mau_chinh: item.mauChinh || null, hinh_anh: item.hinhAnh || null,
    mau_ao: item.mauAo || null, mau_quan: item.mauQuan || null, mau_bo_co: item.mauBoCo || null,
    giai_doan: item.giaiDoan || 1,
    trang_thai: item.trangThai || "chinh_thuc",
    sl_ke_hoach: item.slKeHoach, dm_vai_chinh: item.dmVaiChinh, dm_bo_co: item.dmBoCo || 0,
    hao_hut_cat: item.hoaHutCat ?? 5, hao_hut_nhuom: item.hoaHutNhuom ?? 8,
    sl_bo_co: item.slBoCo,
    lung_thun: item.lungThun || null, day_keo: item.dayKeo || null, nut: item.nut || null, bao_bi: item.baoBi || null,
    nhan: item.nhan || null, the_bai: item.theBai || null,
    gia_cong_ao: item.giaCongAo ?? null, gia_cong_quan: item.giaCongQuan ?? null,
    nhip_giao: item.nhipGiao || null,
    ngay_bat_dau: item.ngayBatDau || null, ngay_ket_thuc: item.ngayKetThuc || null,
    ghi_chu: item.ghiChu || null,
  };
}

function getLocal(): KeHoach30NgayItem[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]") as KeHoach30NgayItem[]; } catch { return []; }
}

function saveLocal(items: KeHoach30NgayItem[]): void {
  const serialized = JSON.stringify(items);
  if (localStorage.getItem(LOCAL_KEY) === serialized) return;
  localStorage.setItem(LOCAL_KEY, serialized);
  window.dispatchEvent(new CustomEvent(KE_HOACH_30_NGAY_CHANGED_EVENT));
}

export async function fetchKeHoach30Ngay(): Promise<KeHoach30NgayItem[]> {
  const local = getLocal();
  if (!isSupabaseEnabled || !supabase) return local;
  const { data, error } = await supabase
    .from("ke_hoach_san_xuat_30_ngay")
    .select("*")
    .order("thu_tu", { ascending: true });
  if (error) return local;
  const items = ((data || []) as Row[]).map(fromRow);
  saveLocal(items);
  return items;
}

export async function createKeHoach30Ngay(
  input: Omit<KeHoach30NgayItem, "id" | "createdAt" | "updatedAt">
): Promise<KeHoach30NgayItem> {
  const now = new Date().toISOString();
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from("ke_hoach_san_xuat_30_ngay")
      .insert(toRow(input))
      .select("*")
      .single();
    // Không nuốt lỗi: nếu ghi Supabase thất bại mà chỉ lưu localStorage thì lần
    // fetch kế tiếp sẽ ghi đè localStorage bằng dữ liệu server -> dòng vừa tạo biến mất
    // trong khi người dùng đã thấy thông báo "thành công".
    if (error) throw new Error(error.message);
    if (data) {
      const saved = fromRow(data as Row);
      if (input.thuongHieu) {
        saved.thuongHieu = input.thuongHieu;
        saveBrandForRow(saved.id, saved.maSP, input.thuongHieu);
      }
      saveLocal([...getLocal(), saved]);
      return saved;
    }
  }
  const newId = taoIdAnToan();
  const brand = input.thuongHieu || inferThuongHieuFromRow(input);
  saveBrandForRow(newId, input.maSP, brand);
  const localItem: KeHoach30NgayItem = { ...input, thuongHieu: brand, id: newId, createdAt: now, updatedAt: now };
  saveLocal([...getLocal(), localItem]);
  return localItem;
}

export async function updateKeHoach30Ngay(
  id: string,
  patch: Partial<Omit<KeHoach30NgayItem, "id" | "createdAt" | "updatedAt">>
): Promise<void> {
  const current = getLocal().find((i) => i.id === id);
  if (patch.thuongHieu) {
    saveBrandForRow(id, patch.maSP || current?.maSP || "", patch.thuongHieu);
  }
  if (isSupabaseEnabled && supabase) {
    const merged = { ...current, ...patch } as KeHoach30NgayItem;
    const { error } = await supabase
      .from("ke_hoach_san_xuat_30_ngay")
      .update(toRow(merged))
      .eq("id", id);
    if (error) throw new Error(error.message);
  }
  saveLocal(getLocal().map((i) => (i.id === id ? { ...i, ...patch, updatedAt: new Date().toISOString() } : i)));
}

export async function deleteKeHoach30Ngay(id: string): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from("ke_hoach_san_xuat_30_ngay").delete().eq("id", id);
    if (error) throw new Error(error.message);
  }
  saveLocal(getLocal().filter((i) => i.id !== id));
}

/** Chuyển toàn bộ dòng Dự Kiến cùng 1 Mã SP sang Chính Thức (mỗi mã nhiều màu tính là 1 mã). */
export async function chuyenMaSangChinhThuc(maSP: string): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase
      .from("ke_hoach_san_xuat_30_ngay")
      .update({ trang_thai: "chinh_thuc" })
      .eq("ma_sp", maSP)
      .eq("trang_thai", "du_kien");
    if (error) throw new Error(error.message);
  }
  saveLocal(
    getLocal().map((i) =>
      i.maSP === maSP && i.trangThai === "du_kien"
        ? { ...i, trangThai: "chinh_thuc", updatedAt: new Date().toISOString() }
        : i
    )
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

/** Danh sách màu vải thật trong kho (loai='Vai'), dùng làm option cho Màu Áo/Quần/Bo Cổ. */
export async function fetchMauVaiOptions(): Promise<SelectOption[]> {
  if (!isSupabaseEnabled || !supabase) return [];
  const { data, error } = await supabase
    .from("kho")
    .select("sku, ten_vt, mau_sac")
    .eq("loai", "Vai")
    .order("sku", { ascending: true });
  if (error || !data) return [];
  return (data as { sku: string; ten_vt: string; mau_sac: string | null }[]).map((r) => ({
    value: r.mau_sac || r.ten_vt,
    label: `${r.mau_sac || r.ten_vt} (${r.sku})`,
  }));
}

/** Danh sách phụ liệu thật trong kho (loai='Phu lieu'), lọc theo loai_chi_tiet hoặc từ khóa tên. */
export async function fetchPhuLieuOptions(filter: { loaiChiTiet?: string; tenChua?: string }): Promise<SelectOption[]> {
  if (!isSupabaseEnabled || !supabase) return [];
  let query = supabase.from("kho").select("sku, ten_vt, loai_chi_tiet").eq("loai", "Phu lieu");
  if (filter.loaiChiTiet) query = query.eq("loai_chi_tiet", filter.loaiChiTiet);
  if (filter.tenChua) query = query.ilike("ten_vt", `%${filter.tenChua}%`);
  const { data, error } = await query.order("sku", { ascending: true });
  if (error || !data) return [];
  return (data as { sku: string; ten_vt: string }[]).map((r) => ({
    value: r.ten_vt,
    label: `${r.ten_vt} (${r.sku})`,
  }));
}

/** Gộp số lượng kế hoạch 30 ngày về 4 nhóm cố định dùng cho MRP "Kế hoạch tháng". */
export function gomNhomTheoLoaiSP(items: KeHoach30NgayItem[]): {
  aoTron: number; aoTru: number; boTron: number; boTru: number; tong: number;
} {
  let aoTron = 0, aoTru = 0, boTron = 0, boTru = 0;
  items.forEach((i) => {
    const loai = (i.loaiSP || "").toLowerCase();
    if (loai.includes("áo tròn") || loai.includes("ao tron")) aoTron += i.slKeHoach;
    else if (loai.includes("áo trụ") || loai.includes("ao tru")) aoTru += i.slKeHoach;
    else if (loai.includes("bộ tròn") || loai.includes("bo tron")) boTron += i.slKeHoach;
    else if (loai.includes("bộ trụ") || loai.includes("bo tru")) boTru += i.slKeHoach;
  });
  return { aoTron, aoTru, boTron, boTru, tong: aoTron + aoTru + boTron + boTru };
}

/**
 * Vải thành phẩm (TP) + vải mộc cần nhuộm cho 1 dòng kế hoạch, tính theo đúng công thức
 * trong "Ke_Hoach_20000_SP_Co_Tru_Giai_Doan_1.xlsx":
 * Vải Chính TP = SL × ĐM Vải Chính × (1 + Hao Hụt Cắt%)
 * Vải Bo/Phối TP = SL × ĐM Bo Cổ/Phối × (1 + Hao Hụt Cắt%)
 * Tổng Vải TP = Vải Chính TP + Vải Bo/Phối TP
 * Vải Mộc Nhuộm = Tổng Vải TP × (1 + Hao Hụt Nhuộm%)
 */
export function tinhVaiTP(item: KeHoach30NgayItem): {
  vaiChinhTP: number; vaiBoPhoiTP: number; tongVaiTP: number; vaiMocNhuom: number;
} {
  const heSoCat = 1 + (item.hoaHutCat || 0) / 100;
  const vaiChinhTP = item.slKeHoach * item.dmVaiChinh * heSoCat;
  const vaiBoPhoiTP = item.slKeHoach * (item.dmBoCo || 0) * heSoCat;
  const tongVaiTP = vaiChinhTP + vaiBoPhoiTP;
  const vaiMocNhuom = tongVaiTP * (1 + (item.hoaHutNhuom || 0) / 100);
  return { vaiChinhTP, vaiBoPhoiTP, tongVaiTP, vaiMocNhuom };
}

export interface TongHopGiaiDoan {
  giaiDoan: 1 | 2 | 3;
  boTru: number; aoLe: number; tongSP: number;
  tongVaiTP: number; vaiMocNhuom: number;
  lungThun: number; dayKeo: number; nut: number;
}

/** Gom theo Giai Đoạn (1/2/3) để ra bảng "Lộ trình tổng thể 3 giai đoạn" như sheet 2 trong file mẫu. */
export function gomTheoGiaiDoan(items: KeHoach30NgayItem[]): TongHopGiaiDoan[] {
  const map = new Map<1 | 2 | 3, TongHopGiaiDoan>();
  ([1, 2, 3] as const).forEach((gd) => map.set(gd, { giaiDoan: gd, boTru: 0, aoLe: 0, tongSP: 0, tongVaiTP: 0, vaiMocNhuom: 0, lungThun: 0, dayKeo: 0, nut: 0 }));
  items.forEach((i) => {
    const cur = map.get(i.giaiDoan) || map.get(1)!;
    const laCoQuan = coQuan(i.loaiSP);
    if (laCoQuan) cur.boTru += i.slKeHoach; else cur.aoLe += i.slKeHoach;
    cur.tongSP += i.slKeHoach;
    const { tongVaiTP, vaiMocNhuom } = tinhVaiTP(i);
    cur.tongVaiTP += tongVaiTP;
    cur.vaiMocNhuom += vaiMocNhuom;
    if (laCoQuan) {
      cur.lungThun += (i.slKeHoach * DINH_MUC_PHU_LIEU.lungThun) / (QUY_DOI_KG_PHU_LIEU.lungThun || 1);
      cur.dayKeo += i.slKeHoach * DINH_MUC_PHU_LIEU.dayKeo;
    }
    cur.nut += i.slKeHoach * DINH_MUC_PHU_LIEU.nut;
  });
  return ([1, 2, 3] as const).map((gd) => map.get(gd)!);
}

export interface GomTheoMau {
  mau: string;
  vaiChinhTP: number;
  vaiBoPhoiTP: number;
  tongVaiTP: number;
  vaiMocNhuom: number;
  soNut: number;
  soKgNut: number;
}

/** Gom đặt nhuộm vải + đặt nút theo màu, cho mọi mã màu xuất hiện ở Màu Áo / Màu Quần / Màu Bo Cổ. */
export function gomTheoMau(items: KeHoach30NgayItem[]): GomTheoMau[] {
  const map = new Map<string, GomTheoMau>();
  const get = (mau: string) => {
    let cur = map.get(mau);
    if (!cur) { cur = { mau, vaiChinhTP: 0, vaiBoPhoiTP: 0, tongVaiTP: 0, vaiMocNhuom: 0, soNut: 0, soKgNut: 0 }; map.set(mau, cur); }
    return cur;
  };
  items.forEach((i) => {
    const { vaiChinhTP, vaiBoPhoiTP, vaiMocNhuom } = tinhVaiTP(i);
    const mauVaiChinh = i.mauAo || i.mauQuan;
    if (mauVaiChinh) {
      const cur = get(mauVaiChinh);
      cur.vaiChinhTP += vaiChinhTP;
      cur.tongVaiTP += vaiChinhTP;
      cur.vaiMocNhuom += vaiChinhTP * (1 + (i.hoaHutNhuom || 0) / 100);
    }
    if (i.mauBoCo) {
      const cur = get(i.mauBoCo);
      cur.vaiBoPhoiTP += vaiBoPhoiTP;
      cur.tongVaiTP += vaiBoPhoiTP;
      cur.vaiMocNhuom += vaiBoPhoiTP * (1 + (i.hoaHutNhuom || 0) / 100);
    }
    void vaiMocNhuom;
    const mauNut = i.mauAo || i.mauQuan;
    if (mauNut && i.nut) {
      const cur = get(mauNut);
      const soNut = i.slKeHoach * DINH_MUC_PHU_LIEU.nut;
      cur.soNut += soNut;
      cur.soKgNut += soNut / (QUY_DOI_KG_PHU_LIEU.nut || 1);
    }
  });
  return Array.from(map.values()).filter((v) => v.tongVaiTP > 0 || v.soNut > 0);
}

/**
 * Định mức phụ liệu tính theo 1 SP kế hoạch (đối chiếu đúng theo bảng kế hoạch thật của xưởng,
 * vd "Ke_Hoach_20000_SP_Co_Tru_Giai_Doan_1.xlsx"):
 * Nút: 2 cái/SP (mọi loại SP) · Bao bì / Nhãn / Thẻ bài: 1 cái/SP (mọi loại SP)
 * Lưng thun / Dây kéo: 1 cái/SP nhưng CHỈ áp dụng cho SP có phần quần (xem coQuan()).
 */
export const DINH_MUC_PHU_LIEU: Record<"lungThun" | "dayKeo" | "nut" | "baoBi" | "nhan" | "theBai", number> = {
  lungThun: 1,
  dayKeo: 1,
  nut: 2,
  baoBi: 1,
  nhan: 1,
  theBai: 1,
};

/** Quy đổi ra kg cho phụ liệu nhỏ, lẻ (mua/cân theo kg): số cái trong 1kg. */
export const QUY_DOI_KG_PHU_LIEU: Partial<Record<"lungThun" | "dayKeo" | "nut" | "baoBi" | "nhan" | "theBai", number>> = {
  nut: 4500,
  lungThun: 46,
};

/** SP có phần quần (dùng lưng thun + dây kéo) hay không — Áo lẻ/Phụ kiện thì không có. */
export function coQuan(loaiSP: string | undefined | null): boolean {
  // Dùng startsWith để vẫn nhận diện đúng khi Loại SP có hậu tố phương pháp (vd "Bộ Trụ In", "Bộ Trụ Thêu").
  if (!loaiSP) return false;
  return ["Bộ Trụ", "Bộ Tròn", "Quần"].some((l) => loaiSP.startsWith(l));
}

/** Gộp vải chính + phụ liệu cần đặt từ danh sách kế hoạch 30 ngày, dùng cho phiếu đặt vật tư. */
export interface TongHopVatTu {
  ten: string;
  soLuong: number;
  donVi: string;
  soLuongKg?: number;
}

/** 1 dòng vật tư đã bóc tách, kèm nhóm để gom lệnh đặt theo từng nhà cung cấp. */
export interface DongVatTuTachRa {
  nhom: string;
  ten: string;
  soLuong: number;
  donVi: string;
  soLuongKg?: number;
}

export interface NhomVatTuTachRa {
  nhom: string;
  donViChinh: string;
  danhSach: DongVatTuTachRa[];
}

/**
 * Bóc tách toàn bộ vật tư cần đặt theo TỪNG LOẠI (Vải chính, Vải bo/phối, Lưng thun,
 * Dây kéo, Nút, Bao bì, Nhãn, Thẻ bài) từ danh sách kế hoạch — dùng cho bước
 * "Tách nguyên vật tư" trước khi chuyển lệnh đặt cho từng nhà cung cấp.
 */
export function gomVatTuTheoNhom(items: KeHoach30NgayItem[]): NhomVatTuTachRa[] {
  const vaiChinh = new Map<string, number>();
  const vaiBo = new Map<string, number>();
  const phuLieu = new Map<string, Map<string, number>>();

  const congPhuLieu = (nhom: string, ten: string | undefined, sl: number) => {
    if (!ten || sl <= 0) return;
    if (!phuLieu.has(nhom)) phuLieu.set(nhom, new Map());
    const m = phuLieu.get(nhom)!;
    m.set(ten, (m.get(ten) || 0) + sl);
  };

  items.forEach((i) => {
    const { vaiChinhTP, vaiBoPhoiTP } = tinhVaiTP(i);
    const mauVaiChinh = i.mauAo || i.mauQuan;
    if (mauVaiChinh && vaiChinhTP > 0) {
      vaiChinh.set(mauVaiChinh, (vaiChinh.get(mauVaiChinh) || 0) + vaiChinhTP);
    }
    if (i.mauBoCo && vaiBoPhoiTP > 0) {
      vaiBo.set(i.mauBoCo, (vaiBo.get(i.mauBoCo) || 0) + vaiBoPhoiTP);
    }
    if (coQuan(i.loaiSP)) {
      congPhuLieu("Lưng Thun", i.lungThun, i.slKeHoach * DINH_MUC_PHU_LIEU.lungThun);
      congPhuLieu("Dây Kéo", i.dayKeo, i.slKeHoach * DINH_MUC_PHU_LIEU.dayKeo);
    }
    congPhuLieu("Nút", i.nut, i.slKeHoach * DINH_MUC_PHU_LIEU.nut);
    congPhuLieu("Bao Bì", i.baoBi, i.slKeHoach * DINH_MUC_PHU_LIEU.baoBi);
    congPhuLieu("Nhãn", i.nhan, i.slKeHoach * DINH_MUC_PHU_LIEU.nhan);
    congPhuLieu("Thẻ Bài", i.theBai, i.slKeHoach * DINH_MUC_PHU_LIEU.theBai);
  });

  const lamTronKg = (n: number) => Math.round(n * 10) / 10;
  const ketQua: NhomVatTuTachRa[] = [];

  if (vaiChinh.size > 0) {
    ketQua.push({
      nhom: "Vải Chính",
      donViChinh: "kg",
      danhSach: Array.from(vaiChinh.entries()).map(([ten, kg]) => ({
        nhom: "Vải Chính", ten, soLuong: lamTronKg(kg), donVi: "kg",
      })),
    });
  }
  if (vaiBo.size > 0) {
    ketQua.push({
      nhom: "Vải Bo / Phối",
      donViChinh: "kg",
      danhSach: Array.from(vaiBo.entries()).map(([ten, kg]) => ({
        nhom: "Vải Bo / Phối", ten, soLuong: lamTronKg(kg), donVi: "kg",
      })),
    });
  }

  const quyDoiTheoNhom: Record<string, number | undefined> = {
    "Lưng Thun": QUY_DOI_KG_PHU_LIEU.lungThun,
    "Nút": QUY_DOI_KG_PHU_LIEU.nut,
  };
  (["Lưng Thun", "Dây Kéo", "Nút", "Bao Bì", "Nhãn", "Thẻ Bài"] as const).forEach((nhom) => {
    const m = phuLieu.get(nhom);
    if (!m || m.size === 0) return;
    const quyDoi = quyDoiTheoNhom[nhom];
    ketQua.push({
      nhom,
      donViChinh: "cái",
      danhSach: Array.from(m.entries()).map(([ten, sl]) => ({
        nhom, ten, soLuong: sl, donVi: "cái",
        soLuongKg: quyDoi ? Math.round((sl / quyDoi) * 100) / 100 : undefined,
      })),
    });
  });

  return ketQua;
}

export function gomVatTuCanDat(items: KeHoach30NgayItem[]): { vai: TongHopVatTu[]; phuLieu: TongHopVatTu[] } {
  const vaiMap = new Map<string, number>();
  items.forEach((i) => {
    const can = i.slKeHoach * i.dmVaiChinh;
    if (can <= 0) return;
    const ten = i.mauAo || i.mauQuan || i.mauBoCo || i.maSP;
    vaiMap.set(ten, (vaiMap.get(ten) || 0) + can);
  });

  // Map theo tên phụ liệu, đồng thời nhớ loại cột để áp đúng quy đổi kg
  const plMap = new Map<string, { soLuong: number; loai?: keyof typeof QUY_DOI_KG_PHU_LIEU }>();
  const addPL = (ten: string | undefined, sl: number, loai?: keyof typeof QUY_DOI_KG_PHU_LIEU) => {
    if (!ten) return;
    const cur = plMap.get(ten);
    plMap.set(ten, { soLuong: (cur?.soLuong || 0) + sl, loai: loai ?? cur?.loai });
  };
  items.forEach((i) => {
    addPL(i.mauBoCo ? `Bo cổ ${i.mauBoCo}` : undefined, i.slBoCo);
    if (coQuan(i.loaiSP)) {
      addPL(i.lungThun, i.slKeHoach * DINH_MUC_PHU_LIEU.lungThun, "lungThun");
      addPL(i.dayKeo, i.slKeHoach * DINH_MUC_PHU_LIEU.dayKeo, "dayKeo");
    }
    addPL(i.nut, i.slKeHoach * DINH_MUC_PHU_LIEU.nut, "nut");
    addPL(i.baoBi, i.slKeHoach * DINH_MUC_PHU_LIEU.baoBi, "baoBi");
    addPL(i.nhan, i.slKeHoach * DINH_MUC_PHU_LIEU.nhan, "nhan");
    addPL(i.theBai, i.slKeHoach * DINH_MUC_PHU_LIEU.theBai, "theBai");
  });

  return {
    vai: Array.from(vaiMap.entries()).map(([ten, soLuong]) => ({ ten, soLuong, donVi: "kg" })),
    phuLieu: Array.from(plMap.entries()).map(([ten, v]) => {
      const quyDoi = v.loai ? QUY_DOI_KG_PHU_LIEU[v.loai] : undefined;
      return {
        ten,
        soLuong: v.soLuong,
        donVi: "cái",
        soLuongKg: quyDoi ? Math.round((v.soLuong / quyDoi) * 1000) / 1000 : undefined,
      };
    }),
  };
}
