import { sanSangChoCongDoan } from "./data/cong-doan-helper";
import type {
  CatChiTiet,
  CongDoanItem,
  LenhCat,
  TrangThaiCongDoan,
} from "./data/lenh-cat-store";

function completeCatChiTiet(catChiTiet?: CatChiTiet): CatChiTiet | undefined {
  if (!catChiTiet) return undefined;
  return {
    nhanLieu: catChiTiet.nhanLieu === "khong_can" ? "khong_can" : "hoan_thanh",
    traiVai: catChiTiet.traiVai === "khong_can" ? "khong_can" : "hoan_thanh",
    catHang: catChiTiet.catHang === "khong_can" ? "khong_can" : "hoan_thanh",
    epNhan: catChiTiet.epNhan === "khong_can" ? "khong_can" : "hoan_thanh",
    epKeo: catChiTiet.epKeo === "khong_can" ? "khong_can" : "hoan_thanh",
  };
}

/**
 * Đánh dấu toàn bộ công đoạn hiện có của lệnh cắt sang `hoan_thanh` khi chốt Hoàn thành
 * từ tab Lệnh cắt (đồng bộ đến tận khâu Hoàn Thiện Tổng Hợp), đồng thời giữ nguyên
 * mọi số lượng thực tế, chi tiết màu và lịch sử QC đã ghi trước đó.
 */
export function buildCompletedPhanCong(
  lc: Pick<LenhCat, "phanCong">,
  today: string = new Date().toISOString().slice(0, 10)
): CongDoanItem[] {
  const list = Array.isArray(lc?.phanCong) ? lc.phanCong : [];
  return list.map((pc) => {
    const nextCatChiTiet = completeCatChiTiet(pc.catChiTiet);
    if (pc.trangThaiCD === "hoan_thanh") {
      return nextCatChiTiet
        ? { ...pc, catChiTiet: nextCatChiTiet, ngayHoanThanh: pc.ngayHoanThanh || today }
        : pc;
    }

    return {
      ...pc,
      trangThaiCD: "hoan_thanh" as const,
      ngayNhanViec: pc.ngayNhanViec || today,
      ngayHoanThanh: pc.ngayHoanThanh || today,
      ...(nextCatChiTiet ? { catChiTiet: nextCatChiTiet } : {}),
    };
  });
}

/**
 * Xác định trạng thái hiệu lực của 1 công đoạn trong lệnh cắt:
 * Nếu toàn lệnh đã đóng `HoanThanh` thì mọi khâu đều mang trạng thái `hoan_thanh`.
 */
export function resolveEffectiveStageStatus(
  lc: Pick<LenhCat, "trangThai">,
  pc?: Pick<CongDoanItem, "trangThaiCD"> | null
): TrangThaiCongDoan {
  if (lc.trangThai === "HoanThanh") return "hoan_thanh";
  const raw = pc?.trangThaiCD as TrangThaiCongDoan | undefined;
  if (
    raw === "dang_lam" ||
    raw === "hoan_thanh" ||
    raw === "cho_qc" ||
    raw === "co_loi" ||
    raw === "cho_giao"
  ) {
    return raw;
  }
  return "cho_giao";
}

/**
 * Kiểm tra công đoạn (hoặc nhóm nhánh song song của khâu) đã hoàn thành hay chưa.
 */
export function isOrderStageCompleted(
  lc: Pick<LenhCat, "trangThai">,
  stagePCs?: Pick<CongDoanItem, "trangThaiCD"> | Pick<CongDoanItem, "trangThaiCD">[] | null
): boolean {
  if (lc.trangThai === "HoanThanh") return true;
  if (!stagePCs) return false;
  if (Array.isArray(stagePCs)) {
    return stagePCs.length > 0 && stagePCs.every((p) => p?.trangThaiCD === "hoan_thanh");
  }
  return stagePCs.trangThaiCD === "hoan_thanh";
}

/**
 * Điều kiện hiển thị một lệnh tại màn hình khâu (In/Thêu, Tổ May, Khuy nút, Ủi, Đóng gói...):
 * - Nếu lệnh đã `HoanThanh` (chưa bị ẩn) và có công đoạn thuộc khâu đó -> LUÔN hiển thị
 *   để xuất hiện trong mục `Đã hoàn thành` của từng khâu.
 * - Ngược lại -> tuân thủ nghiêm ngặt thứ tự 10 bước qua `sanSangChoCongDoan`.
 */
export function isOrderStageEligible(
  lc: LenhCat,
  stagePCs: CongDoanItem[]
): boolean {
  if (!lc || lc.daAn) return false;
  if (!lc.trangThai || lc.trangThai === "Nhap" || lc.trangThai === "DaTao") return false;
  if (!Array.isArray(stagePCs) || stagePCs.length === 0) return false;
  if (lc.trangThai === "HoanThanh") return true;
  return stagePCs.some((pc) => sanSangChoCongDoan(lc, pc));
}

/**
 * Tổng hợp 4 KPI trạng thái trên đầu mỗi màn hình khâu, bảo đảm lệnh `HoanThanh`
 * chỉ tính vào "Hoàn thành", không bị đếm nhầm sang "Chờ nhận" hay "Đang làm".
 */
export function summarizeStageKpiCounts<T extends Pick<LenhCat, "trangThai">>(
  orders: T[],
  getStagePCs: (lc: T) => CongDoanItem[]
): { dangLam: number; choNhan: number; hoanThanh: number; coLoi: number } {
  let dangLam = 0;
  let choNhan = 0;
  let hoanThanh = 0;
  let coLoi = 0;

  for (const lc of orders) {
    const pcs = getStagePCs(lc);
    if (isOrderStageCompleted(lc, pcs)) {
      hoanThanh += 1;
      continue;
    }
    const statuses = pcs.map((pc) => resolveEffectiveStageStatus(lc, pc));
    if (statuses.some((s) => s === "co_loi")) coLoi += 1;
    if (statuses.some((s) => s === "dang_lam")) dangLam += 1;
    if (statuses.some((s) => s === "cho_giao")) choNhan += 1;
  }

  return { dangLam, choNhan, hoanThanh, coLoi };
}

/** Đếm số lệnh đang có nhánh ở trạng thái chờ QC kiểm tra (`cho_qc`) nhưng chưa chốt hoàn thành. */
export function countStageWaitingQC<T extends Pick<LenhCat, "trangThai">>(
  orders: T[],
  getStagePCs: (lc: T) => CongDoanItem[]
): number {
  let choQC = 0;
  for (const lc of orders) {
    const pcs = getStagePCs(lc);
    if (isOrderStageCompleted(lc, pcs)) continue;
    const statuses = pcs.map((pc) => resolveEffectiveStageStatus(lc, pc));
    if (statuses.some((s) => s === "cho_qc")) choQC += 1;
  }
  return choQC;
}

/**
 * Quy tắc lọc hiển thị tại màn hình Lệnh cắt (`/lenh-cat/`):
 * - `DA_AN`: chỉ hiện lệnh đã ẩn (`daAn === true`).
 * - `ALL`: danh sách lệnh cắt đang xử lý tại mục Lệnh cắt — tự động ẩn lệnh
 *   `HoanThanh` (đã sang tab `Hoàn thành`) và lệnh `ChuyenTiep` (đã sang tab `Chuyển tiếp`).
 * - Các tab trạng thái cụ thể (`HoanThanh`, `Nhap`, `DaTao`, `DangCat`, `ChuyenTiep`):
 *   hiển thị đúng các lệnh chưa ẩn có trạng thái tương ứng.
 */
export function shouldShowLenhCatInTab(
  lc: Pick<LenhCat, "trangThai" | "daAn">,
  filterTab: "ALL" | "DA_AN" | LenhCat["trangThai"]
): boolean {
  if (filterTab === "DA_AN") return !!lc.daAn;
  if (lc.daAn) return false;
  if (filterTab === "ALL") {
    return lc.trangThai !== "HoanThanh" && lc.trangThai !== "ChuyenTiep";
  }
  return lc.trangThai === filterTab;
}
