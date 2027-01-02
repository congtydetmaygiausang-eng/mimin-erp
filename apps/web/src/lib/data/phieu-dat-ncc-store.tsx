"use client";

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { useSupabaseSync, supabase } from "@/lib/supabase/client";
import type {
  PhieuDatNccDeliveryProof,
  PhieuDatNccLoiLog,
  PhieuDatNccPhuLieu,
  TrangThaiPhieuDatNcc,
} from "./phieu-dat-ncc";
import { useSession } from "@/components/session-provider";
import { LOCAL_ACCOUNT_MODE } from "../local-account-mode";
import { localActiveAccount } from "../local-account-store";
import { canAccessBusinessRecord, hasAccountPermission } from "../account-access";
import { can } from "../permissions";
import { isExternalSupplierRole, isOrderOwnedBySupplier } from "../phieu-dat-ncc-isolation";
import type { UploadedFile } from "@/components/ui/ImageUploader";

const STORAGE_KEY = "mimin_phieu_dat_ncc_phu_lieu_v1";

interface PhieuDatNccContextValue {
  orders: PhieuDatNccPhuLieu[];
  loading: boolean;
  saveOrder: (order: PhieuDatNccPhuLieu) => Promise<void>;
  updateStatus: (id: string, trangThai: TrangThaiPhieuDatNcc, nguoiCapNhat: string, ghiChu?: string) => Promise<void>;
  confirmDeliveryWithProof: (
    id: string,
    payload: {
      nguoiCapNhat: string;
      hinhAnh?: UploadedFile[];
      ghiChu?: string;
      nextStatus?: TrangThaiPhieuDatNcc;
    }
  ) => Promise<void>;
  upsertDefect: (id: string, defect: PhieuDatNccLoiLog) => Promise<void>;
  deleteOrder: (id: string) => Promise<void>;
}

const Context = createContext<PhieuDatNccContextValue | null>(null);

const mapOut = (order: PhieuDatNccPhuLieu, authUid?: string | null) => {
  const existingCreator = (order as PhieuDatNccPhuLieu & { createdBy?: string }).createdBy;
  const resolvedCreator = existingCreator || authUid || undefined;
  return {
    id: order.id,
    ma_phieu: order.maPhieu,
    ngay_dat: order.ngayDat,
    // Cột ngay_giao la date NOT NULL - "" se bi Postgres tu choi (invalid input
    // syntax for type date). Chua co ngay giao cu the thi tam dung ngay dat.
    ngay_giao: order.ngayGiao || order.ngayDat,
    nguoi_tao: order.nguoiTao || "",
    ma_khach_hang: order.maKhachHang || null,
    ma_ncc: order.maNcc,
    owner_organization_id: "mimin",
    supplier_organization_id: order.supplierOrganizationId || null,
    customer_organization_id: order.customerOrganizationId || null,
    noi_dung: order,
    trang_thai: order.trangThai,
    created_at: order.createdAt,
    updated_at: order.updatedAt || order.createdAt,
    ...(resolvedCreator ? { created_by: resolvedCreator } : {}),
  };
};

const mapIn = (row: Record<string, unknown>): PhieuDatNccPhuLieu => {
  const noiDungRaw = row.noiDung || row.noi_dung;
  const content = (noiDungRaw && typeof noiDungRaw === "object" ? noiDungRaw : {}) as Partial<PhieuDatNccPhuLieu>;
  const rawCreatedBy = row.createdBy || row.created_by || (content as { createdBy?: unknown }).createdBy;
  return {
    ...content,
    id: String(row.id || content.id || ""),
    maPhieu: String(row.maPhieu || row.ma_phieu || content.maPhieu || ""),
    ngayDat: String(row.ngayDat || row.ngay_dat || content.ngayDat || ""),
    ngayGiao: String(row.ngayGiao || row.ngay_giao || content.ngayGiao || ""),
    nguoiTao: String(row.nguoiTao || row.nguoi_tao || content.nguoiTao || ""),
    maKhachHang: String(row.maKhachHang || row.ma_khach_hang || content.maKhachHang || ""),
    maNcc: String(row.maNcc || row.ma_ncc || content.maNcc || ""),
    ownerOrganizationId: String(row.ownerOrganizationId || row.owner_organization_id || content.ownerOrganizationId || "mimin"),
    supplierOrganizationId: String(row.supplierOrganizationId || row.supplier_organization_id || content.supplierOrganizationId || ""),
    customerOrganizationId: String(row.customerOrganizationId || row.customer_organization_id || content.customerOrganizationId || ""),
    trangThai: String(row.trangThai || row.trang_thai || content.trangThai || "Nháp") as TrangThaiPhieuDatNcc,
    createdAt: String(row.createdAt || row.created_at || content.createdAt || new Date().toISOString()),
    updatedAt: String(row.updatedAt || row.updated_at || content.updatedAt || new Date().toISOString()),
    ...(rawCreatedBy ? { createdBy: String(rawCreatedBy) } : {}),
  } as PhieuDatNccPhuLieu;
};

const EMPTY_INITIAL_ORDERS: PhieuDatNccPhuLieu[] = [];

export function PhieuDatNccProvider({ children }: { children: ReactNode }) {
  const authUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) authUidRef.current = data.session?.user?.id || null;
    }).catch(() => {});
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authUidRef.current = session?.user?.id || null;
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const mapOutWithAuth = useCallback(
    (order: PhieuDatNccPhuLieu) => mapOut(order, authUidRef.current),
    []
  );

  const { data, setData, loading } = useSupabaseSync<PhieuDatNccPhuLieu>(
    STORAGE_KEY,
    "phieu_dat_ncc_san_xuat",
    EMPTY_INITIAL_ORDERS,
    { mapOut: mapOutWithAuth, mapIn, onConflict: "id" },
  );

  const saveOrder = useCallback(async (order: PhieuDatNccPhuLieu) => {
    await setData((current) => {
      const old = current.find((item) => item.id === order.id || item.maPhieu === order.maPhieu);
      const now = new Date().toISOString();
      const existingCreatedBy = (old as { createdBy?: string } | undefined)?.createdBy
        || (order as { createdBy?: string }).createdBy
        || authUidRef.current
        || undefined;
      const saved: PhieuDatNccPhuLieu = {
        ...order,
        id: old?.id || order.id,
        createdAt: old?.createdAt || order.createdAt,
        updatedAt: now,
        ...(existingCreatedBy ? { createdBy: existingCreatedBy } : {}),
        lichSuTrangThai: old?.lichSuTrangThai?.length
          ? old.lichSuTrangThai
          : [{ trangThai: order.trangThai, thoiGian: now, nguoiCapNhat: order.nguoiTao || "MIMIN" }],
      };
      return [saved, ...current.filter((item) => item.id !== saved.id && item.maPhieu !== order.maPhieu)];
    });
  }, [setData]);

  const updateStatus = useCallback(async (id: string, trangThai: TrangThaiPhieuDatNcc, nguoiCapNhat: string, ghiChu?: string) => {
    await setData((current) => current.map((order) => {
      if (order.id !== id || order.trangThai === trangThai) return order;
      const now = new Date().toISOString();
      return {
        ...order,
        trangThai,
        updatedAt: now,
        lichSuTrangThai: [...(order.lichSuTrangThai || []), { trangThai, thoiGian: now, nguoiCapNhat, ghiChu }],
      };
    }));
  }, [setData]);

  const confirmDeliveryWithProof = useCallback(async (
    id: string,
    payload: {
      nguoiCapNhat: string;
      hinhAnh?: UploadedFile[];
      ghiChu?: string;
      nextStatus?: TrangThaiPhieuDatNcc;
    }
  ) => {
    await setData((current) =>
      current.map((order) => {
        if (order.id !== id) return order;
        const now = new Date().toISOString();
        const targetStatus: TrangThaiPhieuDatNcc = payload.nextStatus || "Đã giao";
        const prevProof = order.chungTuGiaoHang;
        const incomingFiles = Array.isArray(payload.hinhAnh) ? payload.hinhAnh : [];
        const existingFiles = Array.isArray(prevProof?.hinhAnh) ? prevProof.hinhAnh : [];
        const mergedFiles =
          incomingFiles.length > 0
            ? [
                ...incomingFiles,
                ...existingFiles.filter((oldF) => !incomingFiles.some((newF) => newF.id === oldF.id)),
              ]
            : existingFiles;
        const noteText =
          typeof payload.ghiChu === "string"
            ? payload.ghiChu.trim()
            : prevProof?.ghiChu || "";
        const nextProof: PhieuDatNccDeliveryProof | undefined =
          mergedFiles.length > 0 || noteText
            ? {
                hinhAnh: mergedFiles,
                ghiChu: noteText || undefined,
                ngayGiaoThucTe: prevProof?.ngayGiaoThucTe || now,
                nguoiGiao: payload.nguoiCapNhat,
              }
            : prevProof;

        const statusChanged = order.trangThai !== targetStatus;
        const historyNote = noteText
          ? `Giao hàng${mergedFiles.length > 0 ? ` (${mergedFiles.length} ảnh bằng chứng)` : ""}: ${noteText}`
          : mergedFiles.length > 0
          ? `Giao hàng kèm ${mergedFiles.length} ảnh bằng chứng`
          : undefined;

        const nextHistory = statusChanged || historyNote
          ? [
              ...(order.lichSuTrangThai || []),
              {
                trangThai: targetStatus,
                thoiGian: now,
                nguoiCapNhat: payload.nguoiCapNhat,
                ghiChu: historyNote,
              },
            ]
          : order.lichSuTrangThai;

        return {
          ...order,
          trangThai: targetStatus,
          updatedAt: now,
          chungTuGiaoHang: nextProof,
          lichSuTrangThai: nextHistory,
        };
      })
    );
  }, [setData]);

  const upsertDefect = useCallback(async (id: string, defect: PhieuDatNccLoiLog) => {
    await setData((current) => current.map((order) => {
      if (order.id !== id) return order;
      const now = new Date().toISOString();
      const existing = Array.isArray(order.loiPhatSinh) ? order.loiPhatSinh : [];
      const idx = existing.findIndex((d) => d.id === defect.id);
      const nextDefects =
        idx >= 0
          ? existing.map((d, i) => (i === idx ? defect : d))
          : [defect, ...existing];
      return {
        ...order,
        updatedAt: now,
        loiPhatSinh: nextDefects,
      };
    }));
  }, [setData]);

  const deleteOrder = useCallback(async (id: string) => {
    const target = data.find((item) => item.id === id);

    if (!LOCAL_ACCOUNT_MODE && supabase) {
      let deletedCount = 0;
      const { data: delById, error: delErr } = await supabase
        .from("phieu_dat_ncc_san_xuat")
        .delete()
        .eq("id", id)
        .select("id");

      if (!delErr && Array.isArray(delById)) {
        deletedCount = delById.length;
      }

      if (deletedCount === 0 && target?.maPhieu) {
        const { data: delByCode, error: codeErr } = await supabase
          .from("phieu_dat_ncc_san_xuat")
          .delete()
          .eq("ma_phieu", target.maPhieu)
          .select("id");
        if (!codeErr && Array.isArray(delByCode)) {
          deletedCount = delByCode.length;
        }
      }

      if (deletedCount === 0) {
        // Kiểm tra xem row còn tồn tại trên Supabase hay không (trường hợp RLS chặn DELETE với session hiện tại)
        const { data: stillThere } = await supabase
          .from("phieu_dat_ncc_san_xuat")
          .select("id, noi_dung")
          .eq("id", id)
          .maybeSingle();

        if (stillThere) {
          const existingContent =
            stillThere.noi_dung && typeof stillThere.noi_dung === "object"
              ? (stillThere.noi_dung as Record<string, unknown>)
              : {};
          const { error: softErr } = await supabase
            .from("phieu_dat_ncc_san_xuat")
            .update({
              trang_thai: "Đã hủy",
              noi_dung: { ...existingContent, trangThai: "Đã hủy", isDeleted: true },
              updated_at: new Date().toISOString(),
            })
            .eq("id", id);

          if (softErr) {
            throw new Error(delErr?.message || softErr.message || "Không thể xóa phiếu trên Supabase");
          }
        } else if (delErr) {
          throw new Error(delErr.message || "Không thể xóa phiếu trên Supabase");
        }
      }
    }

    await setData((current) => current.filter((item) => item.id !== id));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mimin_phieu_dat_ncc_updated"));
    }
  }, [data, setData]);

  const activeOrders = data.filter((o) => o.trangThai !== "Đã hủy" && !(o as any).isDeleted && o.maPhieu && o.maPhieu.trim() !== "");

  return <Context.Provider value={{ orders: activeOrders, loading, saveOrder, updateStatus, confirmDeliveryWithProof, upsertDefect, deleteOrder }}>{children}</Context.Provider>;
}

export function usePhieuDatNcc() {
  const context = useContext(Context);
  const { user } = useSession();
  if (!context) throw new Error("usePhieuDatNcc must be used within PhieuDatNccProvider");
  if (LOCAL_ACCOUNT_MODE) {
    return { ...context,
      orders: context.orders.filter(order => canAccessBusinessRecord(localActiveAccount(), order, "dat-ncc-phu-lieu", "view", can)),
      saveOrder: async (order: PhieuDatNccPhuLieu) => {
        const account = localActiveAccount();
        const old = context.orders.find(item => item.id === order.id);
        if (account?.kind !== "employee" || (old ? !canAccessBusinessRecord(account, old, "dat-ncc-phu-lieu", "edit", can) : !hasAccountPermission(account, "dat-ncc-phu-lieu", "create", can))) throw new Error("Không có quyền sửa đơn đặt NCC");
        if (old && !account.roles.includes("admin") && JSON.stringify([old.userIds, old.team, old.department, old.maNcc]) !== JSON.stringify([order.userIds, order.team, order.department, order.maNcc])) throw new Error("Không có quyền đổi phân công hoặc nhà cung cấp");
        return context.saveOrder(order);
      },
      updateStatus: async (...args: Parameters<typeof context.updateStatus>) => {
        const account = localActiveAccount();
        const old = context.orders.find(item => item.id === args[0]);
        if (!old || !canAccessBusinessRecord(account, old, "dat-ncc-phu-lieu", "edit", can)) throw new Error("Không có quyền cập nhật đơn đặt NCC");
        if (account?.kind === "supplier" && !["NCC xác nhận", "Đang dệt", "Hoàn thành", "Đã giao"].includes(args[1])) throw new Error("NCC chỉ được cập nhật xác nhận và tiến độ giao hàng");
        return context.updateStatus(args[0], args[1], account?.id || "", args[3]);
      },
      confirmDeliveryWithProof: async (...args: Parameters<typeof context.confirmDeliveryWithProof>) => {
        const account = localActiveAccount();
        const old = context.orders.find(item => item.id === args[0]);
        if (!old || !canAccessBusinessRecord(account, old, "dat-ncc-phu-lieu", "edit", can)) throw new Error("Không có quyền cập nhật bằng chứng giao hàng");
        return context.confirmDeliveryWithProof(...args);
      },
      upsertDefect: async (...args: Parameters<typeof context.upsertDefect>) => {
        const account = localActiveAccount();
        const old = context.orders.find(item => item.id === args[0]);
        if (!old || !canAccessBusinessRecord(account, old, "dat-ncc-phu-lieu", "edit", can)) throw new Error("Không có quyền cập nhật xử lý lỗi");
        return context.upsertDefect(args[0], args[1]);
      },
      deleteOrder: async (id: string) => {
        const account = localActiveAccount();
        const old = context.orders.find(item => item.id === id);
        if (!old || !canAccessBusinessRecord(account, old, "dat-ncc-phu-lieu", "delete", can)) throw new Error("Không có quyền xóa đơn đặt NCC");
        return context.deleteOrder(id);
      },
    };
  }
  if (user && isExternalSupplierRole(user.role)) {
    const ownedOrders = context.orders.filter((order) => isOrderOwnedBySupplier(order, user));
    const assertOwned = (id: string) => {
      const target = ownedOrders.find((o) => o.id === id);
      if (!target) {
        throw new Error("Bạn không có quyền truy cập đơn hàng của nhà cung cấp khác.");
      }
      return target;
    };
    return {
      ...context,
      orders: ownedOrders,
      saveOrder: async () => {
        throw new Error("Tài khoản NCC không được phép tạo hoặc sửa cấu trúc đơn hàng.");
      },
      updateStatus: async (id: string, trangThai: TrangThaiPhieuDatNcc, nguoiCapNhat: string, ghiChu?: string) => {
        assertOwned(id);
        if (!["NCC xác nhận", "Đang dệt", "Đã giao", "Hoàn thành"].includes(trangThai)) {
          throw new Error("NCC chỉ được cập nhật các bước Xác nhận, Giao hàng và Hoàn thành.");
        }
        return context.updateStatus(id, trangThai, nguoiCapNhat || user.name || user.maNV || "NCC", ghiChu);
      },
      confirmDeliveryWithProof: async (id: string, payload: Parameters<typeof context.confirmDeliveryWithProof>[1]) => {
        assertOwned(id);
        return context.confirmDeliveryWithProof(id, payload);
      },
      upsertDefect: async (id: string, defect: PhieuDatNccLoiLog) => {
        const owned = assertOwned(id);
        const existingDefect = (owned.loiPhatSinh || []).find((d) => d.id === defect.id);
        // Bảo toàn số lượng lỗi & tiền trừ do MIMIN báo: NCC chỉ được cập nhật trạng thái xử lý & ghi chú.
        const safeDefect: PhieuDatNccLoiLog = existingDefect
          ? {
              ...existingDefect,
              trangThai: defect.trangThai,
              hinhThucXuLy: defect.hinhThucXuLy || existingDefect.hinhThucXuLy,
              cachXuLy: defect.cachXuLy,
              ngayXuLy: defect.ngayXuLy,
              nguoiXuLy: defect.nguoiXuLy || user.name || user.maNV || "NCC",
            }
          : defect;
        return context.upsertDefect(id, safeDefect);
      },
      deleteOrder: async () => {
        throw new Error("Tài khoản NCC không được phép xóa phiếu đặt hàng.");
      },
    };
  }
  return context;
}
