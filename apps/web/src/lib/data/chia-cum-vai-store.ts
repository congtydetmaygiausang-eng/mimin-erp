"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { AppUser } from "@/components/session-provider";
import { logAudit } from "@/lib/audit-log";
import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import type {
  BangKeHoachSanXuatRow,
  ChiaCumConfig,
  ChiaCumResult,
  CumVaiDeXuat,
  DoiSoatTonSauChia,
  GoiYNhuomBu,
} from "@/lib/ai-chia-cum-vai";

export type TrangThaiPhienChiaCum = "DRAFT" | "CONFIRMED" | "CANCELLED";

export interface PhienChiaCumVai {
  id: string;
  maPhien: string;
  tenPhien: string;
  trangThai: TrangThaiPhienChiaCum;
  isDeleted: boolean;
  cauHinh: ChiaCumConfig;
  ketQuaCum: CumVaiDeXuat[];
  bangKeHoachSanXuat?: BangKeHoachSanXuatRow[];
  doiSoatTon: DoiSoatTonSauChia[];
  goiYNhuomBu: GoiYNhuomBu[];
  tomTat: ChiaCumResult["tomTat"];
  nguoiTao: string;
  nguoiChot?: string;
  confirmedAt?: string;
  createdAt: string;
  updatedAt: string;
}

const STORAGE_KEY = "mimin_chia_cum_vai_v1";
const TABLE_PHIEN = "phien_chia_cum_vai";
const TABLE_PHAN_BO = "phan_bo_chia_cum";

function safeUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function isTableMissingError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return code === "PGRST205" || code === "42P01" || msg.includes("could not find the table");
}

function readLocalPhien(): PhienChiaCumVai[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPhien(items: PhienChiaCumVai[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

function mapRowToPhien(row: Record<string, unknown>): PhienChiaCumVai {
  return {
    id: String(row.id || ""),
    maPhien: String(row.ma_phien || row.maPhien || ""),
    tenPhien: String(row.ten_phien || row.tenPhien || ""),
    trangThai: String(row.trang_thai || row.trangThai || "DRAFT") as TrangThaiPhienChiaCum,
    isDeleted: Boolean(row.is_deleted ?? row.isDeleted ?? false),
    cauHinh: (row.cau_hinh ?? row.cauHinh ?? {}) as ChiaCumConfig,
    ketQuaCum: (row.ket_qua_cum ?? row.ketQuaCum ?? []) as CumVaiDeXuat[],
    doiSoatTon: (row.doi_soat_ton ?? row.doiSoatTon ?? []) as DoiSoatTonSauChia[],
    goiYNhuomBu: (row.goi_y_nhuom_bu ?? row.goiYNhuomBu ?? []) as GoiYNhuomBu[],
    tomTat: (row.tom_tat ?? row.tomTat ?? {}) as ChiaCumResult["tomTat"],
    nguoiTao: String(row.nguoi_tao || row.nguoiTao || ""),
    nguoiChot: row.nguoi_chot ? String(row.nguoi_chot) : undefined,
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : undefined,
    createdAt: String(row.created_at || row.createdAt || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.updatedAt || new Date().toISOString()),
  };
}

function mapPhienToRow(item: PhienChiaCumVai) {
  return {
    id: item.id,
    ma_phien: item.maPhien,
    ten_phien: item.tenPhien,
    trang_thai: item.trangThai,
    is_deleted: item.isDeleted,
    cau_hinh: item.cauHinh,
    ket_qua_cum: item.ketQuaCum,
    doi_soat_ton: item.doiSoatTon,
    goi_y_nhuom_bu: item.goiYNhuomBu,
    tom_tat: item.tomTat,
    nguoi_tao: item.nguoiTao,
    nguoi_chot: item.nguoiChot ?? "",
    confirmed_at: item.confirmedAt ?? null,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

export function generateMaPhienChiaCum(existing: ReadonlyArray<PhienChiaCumVai>): string {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const prefix = `CC-${today}-`;
  const count = existing.filter((p) => p.maPhien.startsWith(prefix)).length + 1;
  return `${prefix}${String(count).padStart(2, "0")}`;
}

export function usePhienChiaCumVai() {
  const [danhSachPhien, setDanhSachPhien] = useState<PhienChiaCumVai[]>([]);
  const [loading, setLoading] = useState(true);

  const loadPhien = useCallback(async () => {
    const localData = readLocalPhien();
    setDanhSachPhien(localData.filter((p) => !p.isDeleted));

    if (!isSupabaseEnabled || !supabase) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from(TABLE_PHIEN)
        .select("*")
        .eq("is_deleted", false)
        .order("created_at", { ascending: false });

      if (error) {
        if (!isTableMissingError(error)) {
          console.warn("[chia-cum-vai] Supabase fetch error:", error.message);
        }
        setLoading(false);
        return;
      }

      if (Array.isArray(data)) {
        const mapped = data.map((r) => mapRowToPhien(r as Record<string, unknown>));
        writeLocalPhien(mapped);
        setDanhSachPhien(mapped.filter((p) => !p.isDeleted));
      }
    } catch (err) {
      console.warn("[chia-cum-vai] Fetch failed:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPhien();
  }, [loadPhien]);

  const luuBanNhap = useCallback(
    async (
      result: ChiaCumResult,
      user: AppUser | null,
      tenPhienCustom?: string
    ): Promise<PhienChiaCumVai> => {
      const now = new Date().toISOString();
      const current = readLocalPhien();
      const maPhien = generateMaPhienChiaCum(current);
      const phien: PhienChiaCumVai = {
        id: `CC-${safeUUID()}`,
        maPhien,
        tenPhien:
          tenPhienCustom?.trim() ||
          `Đề xuất ${result.tomTat.tongCumAo} cụm Áo + ${result.tomTat.tongCumBo} cụm Bộ`,
        trangThai: "DRAFT",
        isDeleted: false,
        cauHinh: result.config,
        ketQuaCum: result.cumDeXuat,
        bangKeHoachSanXuat: result.bangKeHoachSanXuat,
        doiSoatTon: result.doiSoatTon,
        goiYNhuomBu: result.goiYNhuomBu,
        tomTat: result.tomTat,
        nguoiTao: user?.name || "Người dùng",
        createdAt: now,
        updatedAt: now,
      };

      const next = [phien, ...current];
      writeLocalPhien(next);
      setDanhSachPhien(next.filter((p) => !p.isDeleted));

      if (isSupabaseEnabled && supabase) {
        const { error } = await supabase.from(TABLE_PHIEN).upsert(mapPhienToRow(phien), { onConflict: "id" });
        if (error && !isTableMissingError(error)) {
          console.warn("[chia-cum-vai] Supabase save draft error:", error.message);
        }
      }

      await logAudit({
        user,
        action: "create",
        module: "ke-hoach-sx",
        resourceId: phien.id,
        resourceName: phien.maPhien,
        description: `Lưu bản nháp AI chia cụm vải ${phien.maPhien} (${result.tomTat.tongCumAo} Áo rời, ${result.tomTat.tongCumBo} Bộ trụ)`,
        newValue: { maPhien: phien.maPhien, trangThai: "DRAFT", tomTat: phien.tomTat },
      });

      toast.success(`Đã lưu bản nháp ${phien.maPhien}`);
      return phien;
    },
    []
  );

  const chotPhuongAn = useCallback(
    async (phienId: string, user: AppUser | null): Promise<PhienChiaCumVai | null> => {
      const current = readLocalPhien();
      const target = current.find((p) => p.id === phienId && !p.isDeleted);
      if (!target) {
        toast.error("Không tìm thấy phiên chia cụm cần chốt.");
        return null;
      }
      if (target.trangThai === "CONFIRMED") {
        toast.info(`Phiên ${target.maPhien} đã được chốt trước đó.`);
        return target;
      }

      const now = new Date().toISOString();
      const nguoiChot = user?.name || "Người dùng";
      const updated: PhienChiaCumVai = {
        ...target,
        trangThai: "CONFIRMED",
        nguoiChot,
        confirmedAt: now,
        updatedAt: now,
      };

      const next = current.map((p) => (p.id === phienId ? updated : p));
      writeLocalPhien(next);
      setDanhSachPhien(next.filter((p) => !p.isDeleted));

      // Tạo các bản ghi phân bổ mới (tách biệt hoàn toàn kho gốc & lệnh cắt cũ)
      const phanBoRows = updated.ketQuaCum.flatMap((cum) =>
        cum.phanBoTheoMa.flatMap((ma) =>
          ma.items.map((item, idx) => ({
            id: `PB-${safeUUID()}`,
            phien_id: updated.id,
            ma_phien: updated.maPhien,
            cum_id: cum.id,
            loai_cum: cum.loaiCum,
            ten_cum: cum.tenCum,
            ma_hang: ma.maHang,
            ma_vt: item.maVT,
            ten_vai: item.tenVT,
            mau_sac: item.mauSac,
            vai_tro: item.vaiTro,
            so_cay: item.soCay,
            so_kg: item.soKg,
            nguoi_chot: nguoiChot,
            created_at: now,
            _slot: idx,
          }))
        )
      );

      if (isSupabaseEnabled && supabase) {
        const { error: errPhien } = await supabase
          .from(TABLE_PHIEN)
          .upsert(mapPhienToRow(updated), { onConflict: "id" });

        if (errPhien && !isTableMissingError(errPhien)) {
          console.warn("[chia-cum-vai] Supabase confirm error:", errPhien.message);
        }

        if (phanBoRows.length > 0) {
          const cleanRows = phanBoRows.map(({ _slot, ...rest }) => rest);
          const { error: errPb } = await supabase.from(TABLE_PHAN_BO).insert(cleanRows);
          if (errPb && !isTableMissingError(errPb)) {
            console.warn("[chia-cum-vai] Supabase insert phan_bo error:", errPb.message);
          }
        }
      }

      await logAudit({
        user,
        action: "approve",
        module: "ke-hoach-sx",
        resourceId: updated.id,
        resourceName: updated.maPhien,
        description: `Chốt phương án chia cụm vải ${updated.maPhien} (${phanBoRows.length} dòng phân bổ mã hàng, KHÔNG tự trừ tồn kho gốc)`,
        oldValue: { trangThai: target.trangThai },
        newValue: { trangThai: "CONFIRMED", soDongPhanBo: phanBoRows.length, tomTat: updated.tomTat },
      });

      toast.success(`Đã chốt phương án ${updated.maPhien} và ghi nhận lịch sử phân bổ!`);
      return updated;
    },
    []
  );

  const huyBanNhap = useCallback(async (phienId: string, user: AppUser | null): Promise<boolean> => {
    const current = readLocalPhien();
    const target = current.find((p) => p.id === phienId);
    if (!target) return false;
    if (target.trangThai === "CONFIRMED") {
      toast.error("Không thể xóa phiên đã chốt để bảo toàn lịch sử đối soát.");
      return false;
    }

    const now = new Date().toISOString();
    const updated: PhienChiaCumVai = {
      ...target,
      trangThai: "CANCELLED",
      isDeleted: true,
      updatedAt: now,
    };

    const next = current.map((p) => (p.id === phienId ? updated : p));
    writeLocalPhien(next);
    setDanhSachPhien(next.filter((p) => !p.isDeleted));

    if (isSupabaseEnabled && supabase) {
      const { error } = await supabase
        .from(TABLE_PHIEN)
        .update({ is_deleted: true, trang_thai: "CANCELLED", updated_at: now })
        .eq("id", phienId);
      if (error && !isTableMissingError(error)) {
        console.warn("[chia-cum-vai] Supabase soft-delete error:", error.message);
      }
    }

    await logAudit({
      user,
      action: "delete",
      module: "ke-hoach-sx",
      resourceId: phienId,
      resourceName: target.maPhien,
      description: `Hủy (soft-delete) bản nháp chia cụm ${target.maPhien}`,
    });

    toast.success(`Đã hủy bản nháp ${target.maPhien}`);
    return true;
  }, []);

  return {
    danhSachPhien,
    loading,
    reloadPhien: loadPhien,
    luuBanNhap,
    chotPhuongAn,
    huyBanNhap,
  };
}
