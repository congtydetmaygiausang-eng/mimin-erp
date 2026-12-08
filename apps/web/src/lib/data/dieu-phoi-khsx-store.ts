"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { KHO_VAI, KHO_VAT_TU, type KhoVai } from "./real-data";
import type { LenhCat } from "./lenh-cat-store";
import type { PhieuDatNccPhuLieu } from "./phieu-dat-ncc";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import {
  getAllInventory,
  subscribeInventoryChanges,
  syncInventoryWithSupabase,
} from "@/lib/inventory-engine";
import {
  KHO_PHU_LIEU_UPDATED_EVENT,
  PL_IMAGES_KEY,
  readCachedAccessoryInventory,
  readImagesAccessoryCache,
} from "@/lib/kho-phu-lieu-deduct";
import { parseAccessoryNote } from "@/app/(main)/kho-phu-lieu/accessory-utils";
import { getFabricSwatchImage, isMismatchedLegacySwatch } from "@/lib/fabric-swatches";
import { phanTichVatTuLenhCat, type KhoVatTuInput } from "@/lib/dieu-phoi-vat-tu";

export type TrangThaiVatTu = "tu_dong" | "du_vai" | "thieu_vai" | "cho_nhap";
export type TrangThaiBo = "tu_dong" | "du_bo" | "thieu_bo" | "cho_det";
export type TrangThaiNvt = "tu_dong" | "du_nvt" | "thieu_nvt" | "cho_nhap";
export type BuocTienTrinh = "chuan_bi" | "cat" | "in_theu" | "may" | "qc_hoan_thien" | "hoan_thanh";

export interface XacNhanVatTuItem {
  trangThai: "du" | "da_dat" | "cho_ve";
  ghiChu?: string;
  maPhieuDat?: string;
  capNhatLuc?: string;
}

export interface ThongTinDieuPhoi {
  lenhCatId: string;
  // Vải
  maVai?: string;
  tenVai?: string;
  mauVai?: string;
  trangThaiVai: TrangThaiVatTu;
  soKgVaiCan?: number;
  soKgVaiCo?: number;
  ghiChuVai?: string;
  // Bo
  maBo?: string;
  tenBo?: string;
  mauBo?: string;
  trangThaiBo: TrangThaiBo;
  soBoCan?: number;
  soBoCo?: number;
  ghiChuBo?: string;
  // Phụ liệu / NVT khác
  trangThaiNvt?: TrangThaiNvt;
  ghiChuNvt?: string;
  xacNhanVatTu?: Record<string, XacNhanVatTuItem>;
  // Gia công
  maXuongMay?: string;
  tenXuongMay?: string;
  sdtXuongMay?: string;
  maXuongInTheu?: string;
  tenXuongInTheu?: string;
  sdtXuongInTheu?: string;
  // Tiến trình
  buocHienTai: BuocTienTrinh;
  ghiChuDieuPhoi?: string;
  ngayGiaoXuong?: string;
  hanHoanThanh?: string;
  capNhatLuc?: string;
  nguoiCapNhat?: string;
}

const STORAGE_KEY = "mimin_dieu_phoi_khsx_v1";
const TABLE_NAME = "dieu_phoi_khsx";

function isTableMissingError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return code === "PGRST205" || code === "42P01" || msg.includes("could not find the table");
}

function mapSupabaseRowToDieuPhoi(row: Record<string, unknown>): ThongTinDieuPhoi {
  const rawXacNhan = row.xac_nhan_vat_tu ?? row.xacNhanVatTu;
  return {
    lenhCatId: String(row.lenh_cat_id || row.lenhCatId || ""),
    trangThaiVai: String(row.trang_thai_vai || row.trangThaiVai || "tu_dong") as TrangThaiVatTu,
    trangThaiBo: String(row.trang_thai_bo || row.trangThaiBo || "tu_dong") as TrangThaiBo,
    trangThaiNvt: String(row.trang_thai_nvt || row.trangThaiNvt || "tu_dong") as TrangThaiNvt,
    buocHienTai: String(row.buoc_hien_tai || row.buocHienTai || "chuan_bi") as BuocTienTrinh,
    maVai: row.ma_vai ? String(row.ma_vai) : undefined,
    tenVai: row.ten_vai ? String(row.ten_vai) : undefined,
    mauVai: row.mau_vai ? String(row.mau_vai) : undefined,
    soKgVaiCan: row.so_kg_vai_can != null ? Number(row.so_kg_vai_can) : undefined,
    soKgVaiCo: row.so_kg_vai_co != null ? Number(row.so_kg_vai_co) : undefined,
    ghiChuVai: row.ghi_chu_vai ? String(row.ghi_chu_vai) : undefined,
    maBo: row.ma_bo ? String(row.ma_bo) : undefined,
    tenBo: row.ten_bo ? String(row.ten_bo) : undefined,
    mauBo: row.mau_bo ? String(row.mau_bo) : undefined,
    soBoCan: row.so_bo_can != null ? Number(row.so_bo_can) : undefined,
    soBoCo: row.so_bo_co != null ? Number(row.so_bo_co) : undefined,
    ghiChuBo: row.ghi_chu_bo ? String(row.ghi_chu_bo) : undefined,
    ghiChuNvt: row.ghi_chu_nvt ? String(row.ghi_chu_nvt) : undefined,
    maXuongMay: row.ma_xuong_may ? String(row.ma_xuong_may) : undefined,
    tenXuongMay: row.ten_xuong_may ? String(row.ten_xuong_may) : undefined,
    sdtXuongMay: row.sdt_xuong_may ? String(row.sdt_xuong_may) : undefined,
    maXuongInTheu: row.ma_xuong_in_theu ? String(row.ma_xuong_in_theu) : undefined,
    tenXuongInTheu: row.ten_xuong_in_theu ? String(row.ten_xuong_in_theu) : undefined,
    sdtXuongInTheu: row.sdt_xuong_in_theu ? String(row.sdt_xuong_in_theu) : undefined,
    ngayGiaoXuong: row.ngay_giao_xuong ? String(row.ngay_giao_xuong) : undefined,
    hanHoanThanh: row.han_hoan_thanh ? String(row.han_hoan_thanh) : undefined,
    ghiChuDieuPhoi: row.ghi_chu_dieu_phoi ? String(row.ghi_chu_dieu_phoi) : undefined,
    xacNhanVatTu:
      rawXacNhan && typeof rawXacNhan === "object" && !Array.isArray(rawXacNhan)
        ? (rawXacNhan as Record<string, XacNhanVatTuItem>)
        : undefined,
    nguoiCapNhat: row.nguoi_cap_nhat ? String(row.nguoi_cap_nhat) : undefined,
    capNhatLuc: row.cap_nhat_luc ? String(row.cap_nhat_luc) : undefined,
  };
}

function mapDieuPhoiToSupabaseRow(item: ThongTinDieuPhoi) {
  const now = item.capNhatLuc || new Date().toISOString();
  return {
    lenh_cat_id: item.lenhCatId,
    trang_thai_vai: item.trangThaiVai || "tu_dong",
    trang_thai_bo: item.trangThaiBo || "tu_dong",
    trang_thai_nvt: item.trangThaiNvt || "tu_dong",
    buoc_hien_tai: item.buocHienTai || "chuan_bi",
    ma_vai: item.maVai || "",
    ten_vai: item.tenVai || "",
    mau_vai: item.mauVai || "",
    so_kg_vai_can: Number(item.soKgVaiCan) || 0,
    so_kg_vai_co: Number(item.soKgVaiCo) || 0,
    ghi_chu_vai: item.ghiChuVai || "",
    ma_bo: item.maBo || "",
    ten_bo: item.tenBo || "",
    mau_bo: item.mauBo || "",
    so_bo_can: Number(item.soBoCan) || 0,
    so_bo_co: Number(item.soBoCo) || 0,
    ghi_chu_bo: item.ghiChuBo || "",
    ghi_chu_nvt: item.ghiChuNvt || "",
    ma_xuong_may: item.maXuongMay || "",
    ten_xuong_may: item.tenXuongMay || "",
    sdt_xuong_may: item.sdtXuongMay || "",
    ma_xuong_in_theu: item.maXuongInTheu || "",
    ten_xuong_in_theu: item.tenXuongInTheu || "",
    sdt_xuong_in_theu: item.sdtXuongInTheu || "",
    ngay_giao_xuong: item.ngayGiaoXuong || "",
    han_hoan_thanh: item.hanHoanThanh || "",
    ghi_chu_dieu_phoi: item.ghiChuDieuPhoi || "",
    xac_nhan_vat_tu: item.xacNhanVatTu || {},
    nguoi_cap_nhat: item.nguoiCapNhat || "",
    cap_nhat_luc: now,
    updated_at: now,
  };
}

function persistLocalMap(map: Record<string, ThongTinDieuPhoi>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mimin_dieu_phoi_updated"));
    }
  } catch {}
}

export function useDieuPhoiKHSX(
  dsLenhCat: LenhCat[] = [],
  dsPhieuDat?: PhieuDatNccPhuLieu[],
  loadingPhieuDat: boolean = false
) {
  const [dieuPhoiMap, setDieuPhoiMap] = useState<Record<string, ThongTinDieuPhoi>>({});
  const [mounted, setMounted] = useState(false);
  const [liveKhoVai, setLiveKhoVai] = useState<KhoVai[]>(KHO_VAI);
  const [liveKhoPhuLieu, setLiveKhoPhuLieu] = useState<KhoVatTuInput[]>(KHO_VAT_TU);
  const [loadingKho, setLoadingKho] = useState(true);
  const [storageMode, setStorageMode] = useState<"dieu_phoi_khsx" | "lenh_cat_supabase" | "local">("local");

  const dieuPhoiTableMissingRef = useRef(false);

  const loadLiveKho = useCallback(async () => {
    setLoadingKho(true);
    try {
      // 1. Kho Vải (live Supabase + inventory-engine localStorage + custom Kho Vải images)
      if (isSupabaseEnabled && supabase && !LOCAL_ACCOUNT_MODE) {
        await syncInventoryWithSupabase();
      }
      let vaiCustomImages: Record<string, string> = {};
      if (typeof window !== "undefined") {
        try {
          const rawVaiImgs = localStorage.getItem("mimin_kho_vai_images");
          if (rawVaiImgs) vaiCustomImages = JSON.parse(rawVaiImgs) || {};
        } catch {}
      }
      const syncedVai = getAllInventory();
      const rawVaiSource = syncedVai.length > 0 ? syncedVai : KHO_VAI;
      const hydratedVai = rawVaiSource.map((v) => {
        const customOrRemote =
          vaiCustomImages[v.maVT] ||
          (v as { imageUrl?: string }).imageUrl ||
          v.hinhAnh ||
          "";
        const colorHint = v.mauSac || v.tenVT;
        const resolvedImg =
          customOrRemote && !isMismatchedLegacySwatch(customOrRemote, colorHint, v.maVT)
            ? customOrRemote
            : getFabricSwatchImage(colorHint, v.maVT);
        return { ...v, imageUrl: resolvedImg, hinhAnh: resolvedImg };
      });
      setLiveKhoVai(hydratedVai);

      const vaiImageBySku = new Map<string, string>();
      for (const v of hydratedVai) {
        const img = (v as { imageUrl?: string }).imageUrl || v.hinhAnh;
        if (v.maVT && img) vaiImageBySku.set(v.maVT.trim().toUpperCase(), img);
      }

      // 2. Kho Phụ Liệu (từ local cache + bản đồ ảnh + đồng bộ toàn bộ ảnh ghi_chu trên Supabase)
      const cachedImages = readImagesAccessoryCache();
      const cachedPl = readCachedAccessoryInventory(KHO_VAT_TU as any) as unknown as KhoVatTuInput[];
      const mergedMap = new Map<string, KhoVatTuInput>();
      const standardFallbackImg = new Map<string, string>();
      for (const item of KHO_VAT_TU) {
        const skuUpper = item.maVT.trim().toUpperCase();
        if (item.hinhAnh) standardFallbackImg.set(skuUpper, item.hinhAnh);
        mergedMap.set(skuUpper, {
          maVT: item.maVT,
          tenVT: item.tenVT,
          loai: item.loai,
          mauSac: item.mauSac,
          dvt: item.dvt,
          donGia: item.donGia,
          tonKho: item.tonKho,
          tonToiThieu: item.tonToiThieu,
          hinhAnh: cachedImages[item.maVT] || cachedImages[skuUpper] || item.hinhAnh || "",
        });
      }
      for (const item of cachedPl) {
        if (!item?.maVT) continue;
        const skuUpper = item.maVT.trim().toUpperCase();
        const prevImg = mergedMap.get(skuUpper)?.hinhAnh;
        mergedMap.set(skuUpper, {
          ...item,
          hinhAnh: item.hinhAnh || cachedImages[item.maVT] || cachedImages[skuUpper] || prevImg || "",
        });
      }

      if (isSupabaseEnabled && supabase && !LOCAL_ACCOUNT_MODE) {
        const remotePl: KhoVatTuInput[] = [];
        const remoteSkus: string[] = [];
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await supabase
            .from("kho")
            .select("sku, ten_vt, loai, loai_chi_tiet, mau_sac, dvt, don_gia, ton_kho, ton_toi_thieu, ma_ncc")
            .or("loai.eq.Phu lieu,loai.eq.Phụ liệu,kho.eq.Kho phụ liệu")
            .order("sku")
            .range(offset, offset + 999);
          if (error || !data) break;
          for (const r of data as Record<string, unknown>[]) {
            const sku = String(r.sku || "").trim();
            if (!sku) continue;
            const skuUpper = sku.toUpperCase();
            remoteSkus.push(sku);
            remotePl.push({
              maVT: sku,
              tenVT: String(r.ten_vt || sku),
              loai: String(r.loai_chi_tiet || r.loai || "Phụ liệu"),
              mauSac: r.mau_sac ? String(r.mau_sac) : "",
              dvt: r.dvt ? String(r.dvt) : "cái",
              donGia: Number(r.don_gia) || 0,
              tonKho: Number(r.ton_kho) || 0,
              tonToiThieu: Number(r.ton_toi_thieu) || 0,
              maNCC: r.ma_ncc ? String(r.ma_ncc) : undefined,
              hinhAnh:
                cachedImages[sku] ||
                cachedImages[skuUpper] ||
                mergedMap.get(skuUpper)?.hinhAnh ||
                "",
            });
          }
          if (data.length < 1000) break;
        }
        for (const item of remotePl) {
          mergedMap.set(item.maVT.trim().toUpperCase(), item);
        }

        // Hydrate toàn bộ ảnh ghi_chu từ Supabase kho cho tất cả SKU Kho Phụ Liệu (không chỉ BO-/NUT-)
        const chunks: string[][] = [];
        for (let i = 0; i < remoteSkus.length; i += 40) {
          chunks.push(remoteSkus.slice(i, i + 40));
        }
        let nextIdx = 0;
        const freshImages: Record<string, string> = { ...cachedImages };
        const workerCount = Math.min(4, chunks.length);
        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (nextIdx < chunks.length) {
              const batchSkus = chunks[nextIdx++];
              try {
                const { data: noteRows, error: noteErr } = await supabase!
                  .from("kho")
                  .select("sku, ghi_chu")
                  .in("sku", batchSkus);
                if (!noteErr && Array.isArray(noteRows)) {
                  for (const nr of noteRows as { sku?: string | null; ghi_chu?: string | null }[]) {
                    const rawSku = String(nr.sku || "").trim();
                    const skuKey = rawSku.toUpperCase();
                    if (!skuKey) continue;
                    const { imageUrl } = parseAccessoryNote(nr.ghi_chu);
                    const cur = mergedMap.get(skuKey);
                    if (!cur) continue;
                    const colorHint = cur.mauSac || cur.tenVT;
                    const vaiNumMatch = skuKey.match(/^(?:BO|NUT)-(\d{2})$/);
                    const pairedVaiImg = vaiNumMatch ? vaiImageBySku.get(`VAI-${vaiNumMatch[1]}`) : undefined;
                    let resolvedImg = "";
                    if (imageUrl && !isMismatchedLegacySwatch(imageUrl, colorHint, rawSku)) {
                      resolvedImg = imageUrl;
                    } else if (skuKey.startsWith("BO-") || skuKey.startsWith("NUT-")) {
                      const cand = pairedVaiImg || cur.hinhAnh || standardFallbackImg.get(skuKey) || "";
                      resolvedImg =
                        cand && !isMismatchedLegacySwatch(cand, colorHint, rawSku)
                          ? cand
                          : getFabricSwatchImage(colorHint, rawSku);
                    } else if (cur.hinhAnh) {
                      resolvedImg = cur.hinhAnh;
                    }
                    mergedMap.set(skuKey, { ...cur, hinhAnh: resolvedImg });
                    if (resolvedImg && !resolvedImg.startsWith("data:")) {
                      freshImages[rawSku] = resolvedImg;
                      freshImages[skuKey] = resolvedImg;
                    }
                  }
                }
              } catch {
                // Bỏ qua chunk lỗi tải nặng để không chặn hiển thị
              }
            }
          })
        );
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(PL_IMAGES_KEY, JSON.stringify(freshImages));
          } catch {}
        }
      }

      setLiveKhoPhuLieu(Array.from(mergedMap.values()));
    } catch {
      // Giữ cache hiện có nếu mất mạng
    } finally {
      setLoadingKho(false);
    }
  }, []);

  // Hydrate từ localStorage + Supabase (dieu_phoi_khsx hoặc lenh_cat.bang_cogs.dieuPhoi)
  const loadDieuPhoiRemote = useCallback(async () => {
    let baseMap: Record<string, ThongTinDieuPhoi> = {};
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          baseMap = parsed;
        }
      }
    } catch {}

    // Hydrate bản backup từ dsLenhCat.bangCOGS.dieuPhoi (nếu có)
    for (const lc of dsLenhCat) {
      const embedded = (lc.bangCOGS as { dieuPhoi?: Partial<ThongTinDieuPhoi> } | undefined)?.dieuPhoi;
      if (embedded && typeof embedded === "object" && embedded.lenhCatId) {
        const localTs = baseMap[lc.id]?.capNhatLuc ? Date.parse(baseMap[lc.id].capNhatLuc!) : 0;
        const remoteTs = embedded.capNhatLuc ? Date.parse(embedded.capNhatLuc) : 0;
        if (!baseMap[lc.id] || remoteTs >= localTs) {
          baseMap[lc.id] = {
            trangThaiVai: "tu_dong",
            trangThaiBo: "tu_dong",
            trangThaiNvt: "tu_dong",
            buocHienTai: "chuan_bi",
            ...embedded,
            lenhCatId: lc.id,
          };
        }
      }
    }

    if (!isSupabaseEnabled || !supabase || LOCAL_ACCOUNT_MODE) {
      setDieuPhoiMap(baseMap);
      persistLocalMap(baseMap);
      setStorageMode("local");
      return;
    }

    if (!dieuPhoiTableMissingRef.current) {
      const { data, error } = await supabase
        .from(TABLE_NAME)
        .select("*")
        .order("updated_at", { ascending: false });

      if (error) {
        if (isTableMissingError(error)) {
          dieuPhoiTableMissingRef.current = true;
          setStorageMode("lenh_cat_supabase");
        }
      } else if (Array.isArray(data)) {
        setStorageMode("dieu_phoi_khsx");
        const nextMap = { ...baseMap };
        for (const row of data as Record<string, unknown>[]) {
          const item = mapSupabaseRowToDieuPhoi(row);
          if (!item.lenhCatId) continue;
          const existing = nextMap[item.lenhCatId];
          const existingTs = existing?.capNhatLuc ? Date.parse(existing.capNhatLuc) : 0;
          const remoteTs = item.capNhatLuc ? Date.parse(item.capNhatLuc) : 0;
          if (!existing || remoteTs >= existingTs) {
            nextMap[item.lenhCatId] = item;
          }
        }
        setDieuPhoiMap(nextMap);
        persistLocalMap(nextMap);
        return;
      }
    } else {
      setStorageMode("lenh_cat_supabase");
    }

    setDieuPhoiMap(baseMap);
    persistLocalMap(baseMap);
  }, [dsLenhCat]);

  useEffect(() => {
    setMounted(true);
    void loadDieuPhoiRemote();
    void loadLiveKho();

    const unsubVai = subscribeInventoryChanges(() => {
      const synced = getAllInventory();
      if (synced.length > 0) setLiveKhoVai(synced);
    });

    const onPlUpdated = () => {
      void loadLiveKho();
    };
    window.addEventListener(KHO_PHU_LIEU_UPDATED_EVENT, onPlUpdated);

    let khoChannel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let dpChannel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (isSupabaseEnabled && supabase && !LOCAL_ACCOUNT_MODE) {
      const suffix = Math.random().toString(36).slice(2, 8);
      khoChannel = supabase
        .channel(`khsx_kho_sync_${suffix}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "kho" }, () => {
          void loadLiveKho();
        })
        .subscribe();

      if (!dieuPhoiTableMissingRef.current) {
        dpChannel = supabase
          .channel(`khsx_dp_sync_${suffix}`)
          .on("postgres_changes", { event: "*", schema: "public", table: TABLE_NAME }, () => {
            if (!dieuPhoiTableMissingRef.current) {
              void loadDieuPhoiRemote();
            }
          })
          .subscribe();
      }
    }

    return () => {
      unsubVai();
      window.removeEventListener(KHO_PHU_LIEU_UPDATED_EVENT, onPlUpdated);
      if (supabase && khoChannel) void supabase.removeChannel(khoChannel);
      if (supabase && dpChannel) void supabase.removeChannel(dpChannel);
    };
  }, [loadDieuPhoiRemote, loadLiveKho]);

  const syncRecordToSupabase = useCallback(async (updated: ThongTinDieuPhoi) => {
    if (!isSupabaseEnabled || !supabase || LOCAL_ACCOUNT_MODE) return;

    // 1. Lưu vào bảng chuyên dụng public.dieu_phoi_khsx (nếu đã tạo)
    if (!dieuPhoiTableMissingRef.current) {
      const { error } = await supabase
        .from(TABLE_NAME)
        .upsert(mapDieuPhoiToSupabaseRow(updated), { onConflict: "lenh_cat_id" });
      if (error) {
        if (isTableMissingError(error)) {
          dieuPhoiTableMissingRef.current = true;
          setStorageMode("lenh_cat_supabase");
        } else {
          console.warn("[DieuPhoiKHSX] Upsert dieu_phoi_khsx error:", error.message);
        }
      } else {
        setStorageMode("dieu_phoi_khsx");
      }
    }

    // 2. Đồng thời mirror vào lenh_cat.bang_cogs.dieuPhoi để bảo đảm lưu trữ Supabase 100%
    try {
      const { data: lcRow } = await supabase
        .from("lenh_cat")
        .select("bang_cogs")
        .eq("id", updated.lenhCatId)
        .maybeSingle();
      if (lcRow) {
        const currentCogs =
          lcRow.bang_cogs && typeof lcRow.bang_cogs === "object" ? lcRow.bang_cogs : {};
        await supabase
          .from("lenh_cat")
          .update({
            bang_cogs: {
              ...currentCogs,
              dieuPhoi: updated,
            },
          })
          .eq("id", updated.lenhCatId);
      }
    } catch (err) {
      console.warn("[DieuPhoiKHSX] Fallback mirror lenh_cat warning:", err);
    }
  }, []);

  // Đồng bộ dọn dẹp trạng thái "da_dat" / "cho_det" nếu phiếu đặt PO đã bị xóa bên Đặt NCC phụ liệu
  const cleanedDeletedPoRef = useRef<string>("");
  useEffect(() => {
    if (!mounted || loadingPhieuDat || !dsPhieuDat) return;
    const activeCodes = new Set(
      dsPhieuDat
        .filter((o) => o.trangThai !== "Đã hủy" && o.trangThai !== "Nháp" && o.maPhieu)
        .map((o) => o.maPhieu.trim().toUpperCase())
    );
    const choDetStateSig = Object.values(dieuPhoiMap)
      .filter(
        (d) =>
          d.trangThaiBo === "cho_det" ||
          d.trangThaiNvt === "cho_nhap" ||
          Object.keys(d.xacNhanVatTu || {}).length > 0
      )
      .map(
        (d) =>
          `${d.lenhCatId}:${d.trangThaiBo}:${d.trangThaiNvt}:${Object.keys(d.xacNhanVatTu || {}).length}`
      )
      .sort()
      .join(",");
    const sig = `${Array.from(activeCodes).sort().join("|")}::${choDetStateSig}`;
    if (cleanedDeletedPoRef.current === sig) return;
    cleanedDeletedPoRef.current = sig;

    const toPatch: { lcId: string; patch: Partial<ThongTinDieuPhoi> }[] = [];

    for (const lc of dsLenhCat) {
      const existing = dieuPhoiMap[lc.id];
      if (!existing) continue;

      let changedXacNhan = false;
      const cleanedXacNhan: Record<string, XacNhanVatTuItem> = {};
      if (existing.xacNhanVatTu) {
        for (const [k, v] of Object.entries(existing.xacNhanVatTu)) {
          if (v?.trangThai === "da_dat" && v.maPhieuDat) {
            if (!activeCodes.has(v.maPhieuDat.trim().toUpperCase())) {
              changedXacNhan = true;
              continue;
            }
          }
          cleanedXacNhan[k] = v;
        }
      }

      const analysis = phanTichVatTuLenhCat(lc, {
        khoVaiList: liveKhoVai,
        khoPhuLieuList: liveKhoPhuLieu,
        nhaCungCapList: [],
        phieuDatNccList: dsPhieuDat,
      });

      const hasOpenBoPo = analysis.boItems.some((b) => b.dsPhieuDatOpen.length > 0);
      const shouldResetBo = existing.trangThaiBo === "cho_det" && !hasOpenBoPo;

      const hasOpenNvtPo = analysis.nvtItems.some((n) => n.dsPhieuDatOpen.length > 0);
      const shouldResetNvt = existing.trangThaiNvt === "cho_nhap" && !hasOpenNvtPo && changedXacNhan;

      if (changedXacNhan || shouldResetBo || shouldResetNvt) {
        toPatch.push({
          lcId: lc.id,
          patch: {
            ...(changedXacNhan ? { xacNhanVatTu: cleanedXacNhan } : {}),
            ...(shouldResetBo ? { trangThaiBo: "tu_dong" } : {}),
            ...(shouldResetNvt ? { trangThaiNvt: "tu_dong" } : {}),
          },
        });
      }
    }

    if (toPatch.length > 0) {
      const now = new Date().toISOString();
      setDieuPhoiMap((prev) => {
        const nextMap = { ...prev };
        for (const { lcId, patch } of toPatch) {
          const cur = nextMap[lcId];
          if (!cur) continue;
          const updated: ThongTinDieuPhoi = {
            ...cur,
            ...patch,
            lenhCatId: lcId,
            capNhatLuc: now,
          };
          nextMap[lcId] = updated;
          void syncRecordToSupabase(updated);
        }
        persistLocalMap(nextMap);
        return nextMap;
      });
    }
  }, [mounted, loadingPhieuDat, dsPhieuDat, dsLenhCat, dieuPhoiMap, liveKhoVai, liveKhoPhuLieu, syncRecordToSupabase]);

  // Lấy hoặc dựng thông tin điều phối theo dữ liệu thực tế từ Lệnh Cắt & Kho
  const getDieuPhoi = useCallback(
    (lc: LenhCat): ThongTinDieuPhoi => {
      const existing = dieuPhoiMap[lc.id];
      const analysis = phanTichVatTuLenhCat(lc, {
        khoVaiList: liveKhoVai,
        khoPhuLieuList: liveKhoPhuLieu,
        nhaCungCapList: [],
        phieuDatNccList: dsPhieuDat || [],
      });

      const firstVai = analysis.vaiItems[0];
      const firstBo = analysis.boItems[0];
      const mayStage = (lc.phanCong || []).find(
        (cd) => cd.id.toLowerCase().includes("may") || cd.tenCongDoan.toLowerCase().includes("may")
      );
      const inStage = (lc.phanCong || []).find(
        (cd) =>
          cd.id.toLowerCase().includes("in") ||
          cd.tenCongDoan.toLowerCase().includes("in") ||
          cd.tenCongDoan.toLowerCase().includes("thêu")
      );

      // Trạng thái tự động tính theo kho thực tế nếu chưa bị ép tay (du_vai / du_bo / du_nvt / cho_*)
      // Riêng các mẫu Cổ tròn / Phụ kiện (!analysis.coBoCo) không dùng bo cổ -> luôn tính là du_bo (không báo thiếu)
      const autoVai: TrangThaiVatTu = analysis.isDuVaiTheoKho ? "du_vai" : "thieu_vai";
      const autoBo: TrangThaiBo = !analysis.coBoCo || analysis.isDuBoTheoKho ? "du_bo" : "thieu_bo";
      const autoNvt: TrangThaiNvt = analysis.isDuNvtTheoKho ? "du_nvt" : "thieu_nvt";

      if (existing) {
        const hasOpenBoPo = analysis.boItems.some((b) => b.dsPhieuDatOpen.length > 0);
        const effectiveTrangThaiBo =
          !analysis.coBoCo
            ? "du_bo"
            : existing.trangThaiBo === "cho_det" && dsPhieuDat && !loadingPhieuDat && !hasOpenBoPo
            ? autoBo
            : !existing.trangThaiBo || existing.trangThaiBo === "tu_dong"
            ? autoBo
            : existing.trangThaiBo;

        return {
          ...existing,
          maVai: existing.maVai || firstVai?.sku || "",
          tenVai: existing.tenVai || firstVai?.tenVT || "",
          mauVai: existing.mauVai || lc.dsMau?.map((m) => m.ten).join(", ") || "",
          soKgVaiCan: analysis.tongVaiCanKg,
          maBo: analysis.coBoCo ? (existing.maBo || firstBo?.sku || "") : "",
          tenBo: analysis.coBoCo ? (existing.tenBo || firstBo?.tenVT || "") : "",
          mauBo: analysis.coBoCo
            ? (existing.mauBo || analysis.boItems.map((b) => b.mauSac).filter(Boolean).join(", "))
            : "",
          soBoCan: analysis.coBoCo ? analysis.tongBoCan : 0,
          trangThaiVai:
            !existing.trangThaiVai || existing.trangThaiVai === "tu_dong"
              ? autoVai
              : existing.trangThaiVai,
          trangThaiBo: effectiveTrangThaiBo,
          trangThaiNvt:
            !existing.trangThaiNvt || existing.trangThaiNvt === "tu_dong"
              ? autoNvt
              : existing.trangThaiNvt,
          maXuongMay: existing.maXuongMay || mayStage?.nguoiMa || "",
          tenXuongMay: existing.tenXuongMay || mayStage?.nguoiTen || "",
          maXuongInTheu: existing.maXuongInTheu || inStage?.nguoiMa || "",
          tenXuongInTheu: existing.tenXuongInTheu || inStage?.nguoiTen || "",
          hanHoanThanh: existing.hanHoanThanh || lc.hanHoanThanh,
        };
      }

      return {
        lenhCatId: lc.id,
        maVai: firstVai?.sku || "",
        tenVai: firstVai?.tenVT || (lc.dsMau?.[0] ? `Vải ${lc.dsMau[0].ten}` : ""),
        mauVai: lc.dsMau?.map((m) => m.ten).join(", ") || "",
        soKgVaiCan: analysis.tongVaiCanKg,
        trangThaiVai: autoVai,
        maBo: analysis.coBoCo ? (firstBo?.sku || "") : "",
        tenBo: analysis.coBoCo
          ? (firstBo?.tenVT || (lc.dsMau?.[0] ? `Bo cổ ${lc.dsMau[0].ten}` : ""))
          : "",
        mauBo: analysis.coBoCo ? analysis.boItems.map((b) => b.mauSac).filter(Boolean).join(", ") : "",
        soBoCan: analysis.coBoCo ? analysis.tongBoCan : 0,
        trangThaiBo: autoBo,
        trangThaiNvt: autoNvt,
        maXuongMay: mayStage?.nguoiMa || "",
        tenXuongMay: mayStage?.nguoiTen || "",
        maXuongInTheu: inStage?.nguoiMa || "",
        tenXuongInTheu: inStage?.nguoiTen || "",
        buocHienTai:
          lc.trangThai === "HoanThanh"
            ? "hoan_thanh"
            : lc.trangThai === "DangCat"
            ? "cat"
            : "chuan_bi",
        hanHoanThanh: lc.hanHoanThanh,
        capNhatLuc: new Date().toISOString(),
      };
    },
    [dieuPhoiMap, dsPhieuDat, loadingPhieuDat, liveKhoPhuLieu, liveKhoVai]
  );

  // Cập nhật điều phối cho 1 lệnh cắt (Lưu local + đồng bộ Supabase)
  const capNhatDieuPhoi = useCallback(
    (lenhCatId: string, patch: Partial<ThongTinDieuPhoi>, nguoiThucHien?: string) => {
      let latestUpdated: ThongTinDieuPhoi | null = null;
      setDieuPhoiMap((prev) => {
        const current = prev[lenhCatId] || {
          lenhCatId,
          trangThaiVai: "tu_dong",
          trangThaiBo: "tu_dong",
          trangThaiNvt: "tu_dong",
          buocHienTai: "chuan_bi",
        };
        const updated: ThongTinDieuPhoi = {
          ...current,
          ...patch,
          lenhCatId,
          capNhatLuc: new Date().toISOString(),
          nguoiCapNhat: nguoiThucHien || current.nguoiCapNhat || "Hồ Minh Sang",
        };
        latestUpdated = updated;
        const nextMap = { ...prev, [lenhCatId]: updated };
        persistLocalMap(nextMap);
        return nextMap;
      });
      if (latestUpdated) {
        void syncRecordToSupabase(latestUpdated);
      }
    },
    [syncRecordToSupabase]
  );

  const toggleDuBo = useCallback(
    (lenhCatId: string, currentStatus?: TrangThaiBo, nguoiThucHien?: string) => {
      const isCurrentlyDu =
        currentStatus === "du_bo" || dieuPhoiMap[lenhCatId]?.trangThaiBo === "du_bo";
      const nextStatus: TrangThaiBo = isCurrentlyDu ? "thieu_bo" : "du_bo";
      capNhatDieuPhoi(lenhCatId, { trangThaiBo: nextStatus }, nguoiThucHien);
      if (nextStatus === "du_bo") {
        toast.success(`Đã xác nhận lệnh ${lenhCatId}: ĐỦ BO CỔ SẴN SÀNG (đã lưu Supabase)`);
      } else {
        toast.info(`Đã chuyển lệnh ${lenhCatId} sang trạng thái: THIẾU BO`);
      }
    },
    [capNhatDieuPhoi, dieuPhoiMap]
  );

  const toggleDuVai = useCallback(
    (lenhCatId: string, currentStatus?: TrangThaiVatTu, nguoiThucHien?: string) => {
      const isCurrentlyDu =
        currentStatus === "du_vai" || dieuPhoiMap[lenhCatId]?.trangThaiVai === "du_vai";
      const nextStatus: TrangThaiVatTu = isCurrentlyDu ? "thieu_vai" : "du_vai";
      capNhatDieuPhoi(lenhCatId, { trangThaiVai: nextStatus }, nguoiThucHien);
      if (nextStatus === "du_vai") {
        toast.success(`Đã xác nhận lệnh ${lenhCatId}: ĐỦ VẢI TỪ KHO (đã lưu Supabase)`);
      } else {
        toast.info(`Đã chuyển lệnh ${lenhCatId} sang trạng thái: THIẾU VẢI`);
      }
    },
    [capNhatDieuPhoi, dieuPhoiMap]
  );

  const toggleDuNvt = useCallback(
    (lenhCatId: string, currentStatus?: TrangThaiNvt, nguoiThucHien?: string) => {
      const isCurrentlyDu =
        currentStatus === "du_nvt" || dieuPhoiMap[lenhCatId]?.trangThaiNvt === "du_nvt";
      const nextStatus: TrangThaiNvt = isCurrentlyDu ? "thieu_nvt" : "du_nvt";
      capNhatDieuPhoi(lenhCatId, { trangThaiNvt: nextStatus }, nguoiThucHien);
      if (nextStatus === "du_nvt") {
        toast.success(`Đã xác nhận lệnh ${lenhCatId}: ĐỦ PHỤ LIỆU / NVT (đã lưu Supabase)`);
      } else {
        toast.info(`Đã chuyển lệnh ${lenhCatId} sang trạng thái: THIẾU PHỤ LIỆU`);
      }
    },
    [capNhatDieuPhoi, dieuPhoiMap]
  );

  return {
    dieuPhoiMap,
    mounted,
    liveKhoVai,
    liveKhoPhuLieu,
    loadingKho,
    storageMode,
    refreshLiveKho: loadLiveKho,
    getDieuPhoi,
    capNhatDieuPhoi,
    toggleDuBo,
    toggleDuVai,
    toggleDuNvt,
  };
}
