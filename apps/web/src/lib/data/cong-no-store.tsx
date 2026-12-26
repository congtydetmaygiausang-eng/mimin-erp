"use client";

import { createContext, useContext, useCallback, ReactNode } from "react";
import { type PhanCongCongDoan, type CongDoanKey, type NguoiPhuTrach, layDanhSachNguoiPT, reopenPhanCongLedgerForOrder } from "./cong-no";
import { shouldSyncPhanCongToLedger } from "./phan-cong-filter";
import { useSupabaseSync, camelToSnake } from "@/lib/supabase/client";

// Bảng phan_cong trên Supabase có 4 cột phẳng `nguoi_ma` (NOT NULL), `nguoi_ten`,
// `nguoi_loai`, `nguoi_sdt` nằm ngoài model app (app chỉ có object `nguoiPhuTrach`).
// camelToSnake không tự sinh được các cột này (nó lồng thành object `nguoi_phu_trach`)
// -> mọi upsert đều fail NOT NULL và chỉ báo ở console. Rút thẳng từ nguoiPhuTrach khi
// ghi lên. `nguoi_loai` bắt buộc phải có để FK điều kiện phân biệt "Nhân viên nội bộ"
// (khớp nhan_su) với "Đối tác gia công" (khớp nha_cung_cap) - thiếu cột này thì mọi
// dòng "Đối tác gia công" đều bị FK từ chối vì bị kiểm tra nhầm với bảng nhan_su.
function phanCongToRow(pc: PhanCongCongDoan) {
  return {
    ...camelToSnake(pc),
    id: pc.id,
    nguoi_ma: pc.nguoiPhuTrach?.ma || "",
    nguoi_ten: pc.nguoiPhuTrach?.ten || "",
    nguoi_loai: pc.nguoiPhuTrach?.loai || "",
    nguoi_sdt: pc.nguoiPhuTrach?.sdt || "",
  };
}

// ============ STORE CONTEXT ============
type StoreContext = {
  phanCong: PhanCongCongDoan[];
  themThanhToan: (id: string, soTien: number, ghiChu?: string) => void;
  themPhanCong: (pc: Omit<PhanCongCongDoan, "id">) => void;
  capNhatPhanCong: (id: string, patch: Partial<PhanCongCongDoan>) => void;
  xoaPhanCong: (id: string) => void;
  upsertTuLenhCat: (params: {
    lenhCatId: string;
    congDoan: string;
    nguoiMa: string;
    nguoiTen: string;
    donGia: number;
    soLuongGiao: number;
    ngayGiao?: string;
    daThanhToan?: number;
  }) => void;
  dongBoToanBoCongNoTuLenhCat: (
    lc: {
      id: string;
      tongSL?: number;
      tongSLThucTe?: number;
      phanCong?: any[];
    },
    options?: { soLuongChot?: number; ngayGiao?: string }
  ) => number;
  reopenCongNoTuLenhCat: (lenhCatId: string) => number;
  reset: () => void;
  layTheoLenh: (lenhCatId: string) => PhanCongCongDoan[];
  isLate: (pc: PhanCongCongDoan) => boolean;
};

const Ctx = createContext<StoreContext | null>(null);

const STORAGE_KEY = "mimin_phan_cong_v2";

export { reopenPhanCongLedgerForOrder };

export function PhanCongProvider({ children }: { children: ReactNode }) {
  const { data: phanCong, setData: setPhanCong } = useSupabaseSync<PhanCongCongDoan>(
    STORAGE_KEY,
    "phan_cong",
    [],
    { mapOut: phanCongToRow }
  );

  // KHÔNG auto-seed dữ liệu mẫu nữa. Dữ liệu thật phải do người dùng nhập
  // hoặc import có chủ đích, không để code tự seed lên Supabase.


  const themThanhToan = useCallback((id: string, soTien: number, ghiChu?: string) => {
    setPhanCong((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const newDaTT = p.daThanhToan + soTien;
        const thanhTien = p.donGiaGiao * p.soLuongGiao;
        const newTrangThai = newDaTT >= thanhTien ? "Đã thanh toán" : p.trangThai;
        return {
          ...p,
          daThanhToan: newDaTT,
          trangThai: newTrangThai,
          ghiChu: ghiChu ? `${p.ghiChu ? p.ghiChu + " | " : ""}${new Date().toLocaleDateString("vi-VN")}: +${soTien.toLocaleString()}đ ${ghiChu}` : p.ghiChu,
        };
      })
    );
  }, [setPhanCong]);

  const themPhanCong = useCallback((pc: Omit<PhanCongCongDoan, "id">) => {
    if (!shouldSyncPhanCongToLedger(pc.nguoiPhuTrach?.ma, pc.nguoiPhuTrach?.loai)) {
      return;
    }
    setPhanCong((prev) => {
      const nextNum = prev.length + 1;
      const newId = `PC-${pc.lenhCatId.replace("LC-", "")}-${String(nextNum).padStart(2, "0")}`;
      return [...prev, { ...pc, id: newId }];
    });
  }, [setPhanCong]);

  const capNhatPhanCong = useCallback((id: string, patch: Partial<PhanCongCongDoan>) => {
    setPhanCong((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, [setPhanCong]);

  const xoaPhanCong = useCallback((id: string) => {
    setPhanCong((prev) => prev.filter((p) => p.id !== id));
  }, [setPhanCong]);

  /**
   * Tạo/cập nhật 1 dòng công nợ công đoạn khi 1 công đoạn trong Lệnh cắt được
   * đánh dấu hoàn thành. Trước đây lenh-cat-store ghi thẳng vào
   * localStorage["mimin_phan_cong_v2"] bằng JSON.parse/stringify, không qua
   * setPhanCong (=useSupabaseSync) nên KHÔNG lên Supabase - lần useSupabaseSync
   * tải lại từ Supabase (nguồn sự thật) sẽ ghi đè mất dòng vừa tạo. Dùng
   * setPhanCong ở đây để đẩy đúng lên Supabase và tìm bản ghi trùng trên state
   * mới nhất (tránh đọc closure cũ).
   */
  const upsertTuLenhCat = useCallback((params: {
    lenhCatId: string;
    congDoan: string;
    nguoiMa: string;
    nguoiTen: string;
    donGia: number;
    soLuongGiao: number;
    ngayGiao?: string;
    daThanhToan?: number;
  }) => {
    const loaiNguoi: "Đối tác gia công" | "Nhân viên nội bộ" =
      params.nguoiMa.startsWith("GC") || params.nguoiMa.startsWith("DT")
        ? "Đối tác gia công"
        : "Nhân viên nội bộ";
    const canSync = shouldSyncPhanCongToLedger(params.nguoiMa, loaiNguoi);

    setPhanCong((prev) => {
      const sanitized = prev.filter((c) => shouldSyncPhanCongToLedger(c.nguoiPhuTrach?.ma, c.nguoiPhuTrach?.loai));
      if (!canSync) {
        return sanitized.length === prev.length ? prev : sanitized;
      }

      const idx = sanitized.findIndex(
        (c) => c.lenhCatId === params.lenhCatId &&
          c.congDoan === params.congDoan &&
          c.nguoiPhuTrach?.ma === params.nguoiMa
      );
      if (idx >= 0) {
        const next = [...sanitized];
        next[idx] = {
          ...next[idx],
          trangThai: next[idx].trangThai === "Đã thanh toán" ? "Đã thanh toán" : "Hoàn thành",
          donGiaGiao: params.donGia,
          soLuongGiao: params.soLuongGiao,
          nguoiPhuTrach: {
            ...next[idx].nguoiPhuTrach,
            ma: params.nguoiMa,
            ten: params.nguoiTen || next[idx].nguoiPhuTrach.ten,
          },
        };
        return next;
      }
      const nextNum = sanitized.length + 1;
      const newId = `PC-${params.lenhCatId.replace("LC-", "")}-${String(nextNum).padStart(2, "0")}`;
      const newPc: PhanCongCongDoan = {
        id: newId,
        lenhCatId: params.lenhCatId,
        congDoan: params.congDoan || "Gia công",
        nguoiPhuTrach: {
          loai: loaiNguoi,
          ma: params.nguoiMa,
          ten: params.nguoiTen || "Chưa rõ",
        },
        donGiaGiao: params.donGia || 0,
        soLuongGiao: params.soLuongGiao,
        donVi: "SP",
        ngayGiao: params.ngayGiao || new Date().toISOString().slice(0, 10),
        ngayXongDuKien: new Date().toISOString().slice(0, 10),
        trangThai: "Hoàn thành",
        daThanhToan: params.daThanhToan || 0,
        ghiChu: "Tự động đồng bộ từ Lệnh cắt",
      };
      return [...sanitized, newPc];
    });
  }, [setPhanCong]);

  const dongBoToanBoCongNoTuLenhCat = useCallback(
    (
      lc: {
        id: string;
        tongSL?: number;
        tongSLThucTe?: number;
        phanCong?: any[];
      },
      options?: { soLuongChot?: number; ngayGiao?: string }
    ) => {
      if (!lc || !Array.isArray(lc.phanCong) || lc.phanCong.length === 0) return 0;

      const slChotMacDinh = options?.soLuongChot ?? (lc.tongSLThucTe || lc.tongSL || 0);
      let count = 0;

      setPhanCong((prev) => {
        const currentList = prev.filter((c) => shouldSyncPhanCongToLedger(c.nguoiPhuTrach?.ma, c.nguoiPhuTrach?.loai));
        let mutated = currentList.length !== prev.length;

        for (const pc of lc.phanCong!) {
          const hasWorker = !!(pc.nguoiMa || pc.nguoiTen);
          const hasPrice = (pc.donGia || 0) > 0;
          if (!hasWorker && !hasPrice) continue;

          const tenCD = (pc.tenCongDoan || "").toLowerCase();
          if (tenCD.includes("nhập kho") && !hasPrice) continue;

          const maNguoi = pc.nguoiMa || (pc.nguoiTen ? `GC-${pc.id}` : `THO-${pc.id}`);
          const loaiNguoi: "Đối tác gia công" | "Nhân viên nội bộ" =
            (maNguoi.startsWith("GC") || maNguoi.startsWith("DT")) ? "Đối tác gia công" : "Nhân viên nội bộ";
          if (!shouldSyncPhanCongToLedger(maNguoi, loaiNguoi)) continue;

          const tenNguoi = pc.nguoiTen || "Chưa rõ";
          const donGia = pc.donGia || 0;
          const slGiao = pc.soLuongDatCuoi ?? pc.soLuongHoanThanh ?? (pc.soLuong && pc.soLuong > 0 ? pc.soLuong : slChotMacDinh);
          const ngayGiao = options?.ngayGiao || pc.ngayNhanViec || new Date().toISOString().slice(0, 10);

          const idx = currentList.findIndex(
            (c) =>
              c.lenhCatId === lc.id &&
              (c.congDoan === (pc.tenCongDoan || "Gia công") || c.id.endsWith(pc.id)) &&
              (c.nguoiPhuTrach?.ma === maNguoi || c.nguoiPhuTrach?.ten === tenNguoi)
          );

          if (idx >= 0) {
            currentList[idx] = {
              ...currentList[idx],
              trangThai: currentList[idx].trangThai === "Đã thanh toán" ? "Đã thanh toán" : "Hoàn thành",
              donGiaGiao: donGia > 0 ? donGia : currentList[idx].donGiaGiao,
              soLuongGiao: slGiao > 0 ? slGiao : currentList[idx].soLuongGiao,
              nguoiPhuTrach: {
                ...currentList[idx].nguoiPhuTrach,
                ma: maNguoi,
                ten: tenNguoi,
              },
            };
          } else {
            const nextNum = currentList.length + 1;
            const newId = `PC-${lc.id.replace("LC-", "")}-${String(nextNum).padStart(2, "0")}`;
            const newPc: PhanCongCongDoan = {
              id: newId,
              lenhCatId: lc.id,
              congDoan: pc.tenCongDoan || "Gia công",
              nguoiPhuTrach: {
                loai: loaiNguoi,
                ma: maNguoi,
                ten: tenNguoi,
              },
              donGiaGiao: donGia,
              soLuongGiao: slGiao,
              donVi: "SP",
              ngayGiao,
              ngayXongDuKien: new Date().toISOString().slice(0, 10),
              trangThai: pc.daThanhToan && pc.daThanhToan >= (donGia * slGiao) && (donGia * slGiao) > 0 ? "Đã thanh toán" : "Hoàn thành",
              daThanhToan: pc.daThanhToan || 0,
              ghiChu: `Tự động chốt từ Lệnh cắt ${lc.id}`,
            };
            currentList.push(newPc);
          }
          count++;
          mutated = true;
        }

        return mutated ? currentList : prev;
      });

      return count;
    },
    [setPhanCong]
  );

  const reopenCongNoTuLenhCat = useCallback(
    (lenhCatId: string) => {
      if (!lenhCatId) return 0;
      let count = 0;
      setPhanCong((prev) => {
        const res = reopenPhanCongLedgerForOrder(prev, lenhCatId);
        count = res.updatedCount;
        return res.nextList;
      });
      return count;
    },
    [setPhanCong]
  );

  const reset = useCallback(() => {
    setPhanCong([]);
  }, [setPhanCong]);

  const layTheoLenh = useCallback(
    (lenhCatId: string) => phanCong.filter((p) => p.lenhCatId === lenhCatId),
    [phanCong]
  );

  const isLate = useCallback((pc: PhanCongCongDoan) => {
    if (pc.trangThai === "Đã thanh toán" || pc.trangThai === "Hoàn thành") return false;
    const today = new Date().toISOString().split("T")[0];
    return pc.ngayXongDuKien < today;
  }, []);

  return (
    <Ctx.Provider
      value={{ phanCong, themThanhToan, themPhanCong, capNhatPhanCong, xoaPhanCong, upsertTuLenhCat, dongBoToanBoCongNoTuLenhCat, reopenCongNoTuLenhCat, reset, layTheoLenh, isLate }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function usePhanCong() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePhanCong must be used within PhanCongProvider");
  return ctx;
}

// ============ EXPORT EXCEL HELPER ============
// Tạo file Excel từ array of objects, dùng CSV với BOM để Excel mở đúng UTF-8
export function exportCongNoExcel(phanCong: PhanCongCongDoan[], tenFile: string = "CongNoCongDoan") {
  const header = [
    "Mã PC",
    "Lệnh cắt",
    "Công đoạn",
    "Người PT",
    "Loại",
    "SĐT",
    "Số lượng",
    "Đơn vị",
    "Đơn giá",
    "Thành tiền",
    "Đã TT",
    "Còn nợ",
    "Trạng thái",
    "Ngày giao",
    "Ngày xong DK",
    "Ghi chú",
  ];
  const rows = phanCong.map((p) => {
    const tt = p.donGiaGiao * p.soLuongGiao;
    return [
      p.id,
      p.lenhCatId,
      p.congDoan,
      p.nguoiPhuTrach.ten,
      p.nguoiPhuTrach.loai,
      p.nguoiPhuTrach.sdt || "",
      p.soLuongGiao,
      p.donVi,
      p.donGiaGiao,
      tt,
      p.daThanhToan,
      tt - p.daThanhToan,
      p.trangThai,
      p.ngayGiao,
      p.ngayXongDuKien,
      p.ghiChu || "",
    ];
  });
  const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  // BOM để Excel nhận UTF-8
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${tenFile}_${new Date().toISOString().split("T")[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Re-export cho tiện
export { layDanhSachNguoiPT };
export type { PhanCongCongDoan, CongDoanKey, NguoiPhuTrach };
