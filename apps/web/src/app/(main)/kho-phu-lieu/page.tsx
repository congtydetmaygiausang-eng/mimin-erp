"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { Plus, Search, Boxes, Download, AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { useKho } from "@/lib/data/kho-store";
import { KHO_VAT_TU, type KhoVai } from "@/lib/data/real-data";
import { subscribeAccessoryChanges } from "@/lib/kho-phu-lieu-sync";
import { getInventory } from "@/lib/inventory-engine";
import type { Tab, LoaiKho } from "./data";
import { Header } from "./components/Header";
import { FilterBar } from "./components/FilterBar";
import { InventoryTable } from "./components/InventoryTable";
import { InventoryGrid } from "./components/InventoryGrid";
import { TransactionTable } from "./components/TransactionTable";
import { PLNhapKho, PLXuatKho, PLLichSu } from "./components/Modals";
import { AccessoryFormModal, type AccessoryFormValues } from "./components/AccessoryFormModal";
import { BomStatsPanel } from "./components/BomStatsPanel";
import { BomItemModal } from "./components/BomItemModal";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { uploadProductFile } from "@/lib/product-upload";
import {
  buildBomItemId,
  buildDefaultBomForProductType,
  buildDefaultBomFromInventory,
  PRODUCT_TYPE_DEFS,
  type BomPartType,
  type BomTargetType,
  type ProductBomItem,
  type ProductTypeKey,
} from "./bom-stats-utils";
import {
  loadBomFromSupabase,
  saveBomToSupabase,
  type BomStorageBackend,
} from "./bom-stats-storage";
import {
  buildKhoPhuLieuInsertPayload,
  buildKhoPhuLieuPatchPayload,
  buildKhoPhuLieuUpdatePayload,
  buildRemoteAccessoryRows,
  compactAccessoryForCache,
  computeNextAccessoryCode,
  hasLegacyReplacedAccessory,
  hydrateAccessoryNotesIntoList,
  isGenericFabricSwatchUrl,
  isLegacyReplacedAccessory,
  isStandardBoSku,
  isStandardNutSku,
  mergeAccessoryInventory,
  parseAccessoryNote,
  reconcileBoAndNutWithKhoVai,
  type FabricSyncInput,
  type KhoAccessoryItem,
  type ParsedAccessoryNote,
  type RemoteKhoLightweightRow,
} from "./accessory-utils";

const PL_IMAGES_KEY = "mimin_kho_phuLieu_images";
const PL_INVENTORY_KEY = "mimin_kho_phuLieu_custom";
const PL_DELETED_KEY = "mimin_kho_phuLieu_deleted";

let sessionAccessoryInventoryCache: KhoVai[] | null = null;
let sessionAccessoryImagesCache: Record<string, string> | null = null;

function writeInventoryCache(items: KhoVai[]) {
  sessionAccessoryInventoryCache = items;
  if (typeof window === "undefined") return;
  try {
    const compacted = items.map((item) => compactAccessoryForCache(item, false));
    localStorage.setItem(PL_INVENTORY_KEY, JSON.stringify(compacted));
  } catch {
    try {
      const minimal = items.map((item) => compactAccessoryForCache(item, true));
      localStorage.setItem(PL_INVENTORY_KEY, JSON.stringify(minimal));
    } catch {}
  }
}

function writeImagesCache(images: Record<string, string>) {
  sessionAccessoryImagesCache = images;
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PL_IMAGES_KEY, JSON.stringify(images));
  } catch {
    try {
      const urlsOnly = Object.fromEntries(
        Object.entries(images).filter(([, src]) => typeof src === "string" && !src.startsWith("data:"))
      );
      localStorage.setItem(PL_IMAGES_KEY, JSON.stringify(urlsOnly));
    } catch {}
  }
}

export default function KhoPhuLieuPage() {
  const { giaoDich } = useKho();
  const [tab, setTab] = useState<Tab>("tongquan");
  const [search, setSearch] = useState("");
  const [showNhap, setShowNhap] = useState<string | null>(null);
  const [showXuat, setShowXuat] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState<string | null>(null);
  const [selectedNhapMaVT, setSelectedNhapMaVT] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editingModalItem, setEditingModalItem] = useState<KhoVai | null>(null);
  const [deletingItem, setDeletingItem] = useState<KhoVai | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [addModalCode, setAddModalCode] = useState("");
  const [remoteAllSkus, setRemoteAllSkus] = useState<string[]>([]);
  const [bomItems, setBomItems] = useState<ProductBomItem[]>([]);
  const [hasBomConfig, setHasBomConfig] = useState(false);
  const [bomLoading, setBomLoading] = useState(true);
  const [bomSaving, setBomSaving] = useState(false);
  const [bomBackend, setBomBackend] = useState<BomStorageBackend>("local");
  const [bomModal, setBomModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    loaiSP: ProductTypeKey;
    editingItem: ProductBomItem | null;
    prefilledSku: string | null;
  }>({
    open: false,
    mode: "create",
    loaiSP: "AoTru",
    editingItem: null,
    prefilledSku: null,
  });

  const [isSyncingRemote, setIsSyncingRemote] = useState(
    () => isSupabaseEnabled && Boolean(supabase) && !sessionAccessoryInventoryCache
  );

  const readDeletedSkus = (): string[] => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(PL_DELETED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map((s) => String(s).trim().toUpperCase()).filter(Boolean) : [];
    } catch {
      return [];
    }
  };

  const addDeletedSku = (sku: string) => {
    if (typeof window === "undefined") return;
    const upper = sku.trim().toUpperCase();
    if (!upper) return;
    const next = Array.from(new Set([...readDeletedSkus(), upper]));
    try {
      localStorage.setItem(PL_DELETED_KEY, JSON.stringify(next));
    } catch {}
  };

  const removeDeletedSku = (sku: string) => {
    if (typeof window === "undefined") return;
    const upper = sku.trim().toUpperCase();
    const next = readDeletedSkus().filter((s) => s !== upper);
    try {
      localStorage.setItem(PL_DELETED_KEY, JSON.stringify(next));
    } catch {}
  };

  // Bộ lọc & Chế độ xem
  const [viewMode, setViewMode] = useState<"list" | "card">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mimin_phu_lieu_view_mode");
      if (saved === "card" || saved === "list") return saved;
    }
    return "list";
  });

  const [filterLoai, setFilterLoai] = useState<string>("all");
  const [filterTrangThai, setFilterTrangThai] = useState<"all" | "con-hang" | "canh-bao" | "het-hang">("all");
  const [filterDvt, setFilterDvt] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"ma" | "ton-desc" | "ton-asc" | "giatri-desc" | "dongia-desc" | "ten">("ma");
  const [isSyncingBo, setIsSyncingBo] = useState(false);

  const cleanAndMergeInventory = (rawList: KhoVai[]): KhoVai[] => {
    return mergeAccessoryInventory(rawList, KHO_VAT_TU, readDeletedSkus());
  };

  const [inventory, setInventory] = useState<KhoVai[]>(() => {
    if (sessionAccessoryInventoryCache && sessionAccessoryInventoryCache.length > 0) {
      const deletedSet = new Set(readDeletedSkus());
      return deletedSet.size > 0
        ? sessionAccessoryInventoryCache.filter((item) => !deletedSet.has(String(item.maVT || "").trim().toUpperCase()))
        : sessionAccessoryInventoryCache;
    }
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(PL_INVENTORY_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const deletedSet = new Set(readDeletedSkus());
            const filteredParsed = deletedSet.size > 0
              ? parsed.filter((item: KhoVai) => !deletedSet.has(String(item.maVT || "").trim().toUpperCase()))
              : parsed;
            if (hasLegacyReplacedAccessory(filteredParsed)) {
              const cleaned = cleanAndMergeInventory(filteredParsed);
              writeInventoryCache(cleaned);
              return cleaned;
            }
            sessionAccessoryInventoryCache = filteredParsed;
            return filteredParsed;
          }
        }
      } catch {}
    }
    const deletedSet = new Set(readDeletedSkus());
    return deletedSet.size > 0
      ? KHO_VAT_TU.filter((item) => !deletedSet.has(item.maVT.trim().toUpperCase()))
      : KHO_VAT_TU;
  });
  const [editingVT, setEditingVT] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<KhoVai>>({});

  const [inventoryImages, setInventoryImages] = useState<Record<string, string>>(() => {
    if (sessionAccessoryImagesCache) return sessionAccessoryImagesCache;
    if (typeof window !== "undefined") {
      try {
        const imgRaw = localStorage.getItem(PL_IMAGES_KEY);
        if (imgRaw) {
          const parsed = JSON.parse(imgRaw) || {};
          sessionAccessoryImagesCache = parsed;
          return parsed;
        }
      } catch {}
    }
    return {};
  });
  const [uploadingVT, setUploadingVT] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadSeqRef = useRef(0);
  const lastRemoteTriggerAtRef = useRef(0);
  const hasAutoReconciledRef = useRef(false);

  const handleSetViewMode = (mode: "list" | "card") => {
    setViewMode(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("mimin_phu_lieu_view_mode", mode);
    }
  };

  const readSharedImage = (ghiChu: string | null | undefined): string => {
    return parseAccessoryNote(ghiChu).imageUrl;
  };

  // Hàm đồng bộ danh sách Bo & Nút theo màu vải đang có trong Kho Vải Thành Phẩm (thiếu màu nào bổ sung màu đó)
  const dongBoBoTuKhoVai = async () => {
    setIsSyncingBo(true);
    try {
      // 1. Lấy danh sách vải đang có trong Kho Vải Thành Phẩm (Supabase hoặc local)
      let dsVai: FabricSyncInput[] = [];
      if (isSupabaseEnabled && supabase) {
        const { data, error } = await supabase
          .from("kho")
          .select("sku, ten_vt, mau_sac, ghi_chu")
          .eq("loai", "Vai")
          .order("sku");
        if (!error && data && data.length > 0) {
          dsVai = data as FabricSyncInput[];
        }
      }
      if (dsVai.length === 0) {
        const invObj = getInventory();
        const localList = Object.values(invObj);
        if (localList.length > 0) {
          dsVai = localList.map((v) => ({
            sku: v.maVT,
            ten_vt: v.tenVT,
            mau_sac: v.mauSac,
            ghi_chu: v.ghiChu,
            hinh_anh: (v as any).imageUrl || v.hinhAnh || "",
          }));
        }
      }

      const reconciled = reconcileBoAndNutWithKhoVai({
        currentInventory: inventory,
        standardCatalog: KHO_VAT_TU,
        fabrics: dsVai,
        deletedSkus: readDeletedSkus(),
        remoteAllSkus,
      });

      setInventory(reconciled.nextInventory);
      writeInventoryCache(reconciled.nextInventory);

      const newImages: Record<string, string> = { ...inventoryImages };
      for (const sku of reconciled.skusToDeleteRemote) {
        delete newImages[sku];
      }
      for (const item of reconciled.upsertedItems) {
        if (item.hinhAnh) newImages[item.maVT] = item.hinhAnh;
      }
      setInventoryImages(newImages);
      writeImagesCache(newImages);

      // Đồng bộ lên Supabase nếu có (dọn mã thừa/đã xóa trước, sau đó upsert bo & nút còn hiệu lực)
      if (isSupabaseEnabled && supabase) {
        for (let i = 0; i < reconciled.skusToDeleteRemote.length; i += 50) {
          const skuChunk = reconciled.skusToDeleteRemote.slice(i, i + 50);
          await supabase.from("kho").delete().in("sku", skuChunk);
        }
        for (const item of reconciled.upsertedItems) {
          await supabase
            .from("kho")
            .upsert(buildKhoPhuLieuUpdatePayload(item), { onConflict: "sku" });
        }
        if (reconciled.addedBoCount > 0) {
          setRemoteAllSkus((prev) =>
            Array.from(new Set([...prev, ...reconciled.upsertedItems.map((i) => i.maVT)]))
          );
        }
      }

      const parts = [
        `cập nhật ${reconciled.updatedCount} mã Bo/Nút`,
        reconciled.addedBoCount > 0 ? `bổ sung ${reconciled.addedBoCount} màu bo còn thiếu từ Kho Vải TP` : null,
        reconciled.cleanedCount > 0 ? `dọn ${reconciled.cleanedCount} mã bo cũ thừa` : null,
      ].filter(Boolean);
      toast.success(`Đã đồng bộ theo Kho Vải Thành Phẩm: ${parts.join(", ")}!`);
    } catch (err: any) {
      console.error("Lỗi đồng bộ bo & nút:", err);
      toast.error(`Đồng bộ thất bại: ${err?.message || "Lỗi không xác định"}`);
    } finally {
      setIsSyncingBo(false);
    }
  };

  // Supabase là nguồn dữ liệu chính (tải 2 pha không chặn UI):
  // - Pha 1: Tải toàn bộ danh mục + tồn kho + đơn giá nhẹ (~1 request) -> hiển thị đủ nhóm (Dây kéo, Nhãn, Bao bì, Phụ liệu khác...) & KPI tức thì.
  // - Pha 2: Hydrate ghi_chu/ảnh & allSkus song song dưới nền, không chặn hiển thị danh mục.
  useEffect(() => {
    let mounted = true;

    const fetchAllSkus = async (): Promise<string[]> => {
      if (!supabase) return [];
      const skus: string[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase
          .from("kho")
          .select("sku")
          .order("sku")
          .range(offset, offset + 999);
        if (error || !data) break;
        data.forEach((row: { sku?: string | null }) => {
          if (row.sku) skus.push(row.sku);
        });
        if (data.length < 1000) break;
      }
      return skus;
    };

    const loadRemote = async (force = false) => {
      if (!isSupabaseEnabled || !supabase || LOCAL_ACCOUNT_MODE) {
        if (mounted) setIsSyncingRemote(false);
        return;
      }
      const now = Date.now();
      if (!force && now - lastRemoteTriggerAtRef.current < 800) {
        return;
      }
      lastRemoteTriggerAtRef.current = now;
      const seq = ++loadSeqRef.current;
      if (mounted) setIsSyncingRemote(true);

      try {
        // Pha 1: Tải cột nhẹ (bỏ ghi_chu có thể chứa base64 lớn) với batch 1000 để hoàn thành trong 1 request.
        const remoteRows: RemoteKhoLightweightRow[] = [];
        let queryError: { message: string } | null = null;
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await supabase
            .from("kho")
            .select("sku, ten_vt, loai_chi_tiet, mau_sac, dvt, don_gia, ton_kho, ton_toi_thieu, so_cay_nhap, ton_cay, ty_le_hao_hut, kho")
            .or("loai.eq.Phu lieu,loai.eq.Phụ liệu,kho.eq.Kho phụ liệu")
            .order("sku")
            .range(offset, offset + 999);
          if (error) {
            queryError = error;
            break;
          }
          const batch = (data || []) as RemoteKhoLightweightRow[];
          remoteRows.push(...batch);
          if (batch.length < 1000) break;
        }

        if (queryError) {
          console.warn("[KhoPhuLieu] Supabase remote query warning (using local cache):", queryError.message);
          return;
        }
        if (remoteRows.length === 0 || !mounted || seq !== loadSeqRef.current) {
          return;
        }

        const cachedList = sessionAccessoryInventoryCache || [];
        let cachedMap = new Map<string, KhoVai>(cachedList.map((item) => [item.maVT, item]));
        let cachedImagesMap: Record<string, string> = sessionAccessoryImagesCache ? { ...sessionAccessoryImagesCache } : {};
        if (cachedMap.size === 0 || Object.keys(cachedImagesMap).length === 0) {
          try {
            if (cachedMap.size === 0) {
              const rawCached = localStorage.getItem(PL_INVENTORY_KEY);
              if (rawCached) {
                const parsedCached = JSON.parse(rawCached);
                if (Array.isArray(parsedCached)) {
                  cachedMap = new Map(parsedCached.map((item: KhoVai) => [item.maVT, item]));
                }
              }
            }
            if (Object.keys(cachedImagesMap).length === 0) {
              const rawImgs = localStorage.getItem(PL_IMAGES_KEY);
              if (rawImgs) {
                cachedImagesMap = JSON.parse(rawImgs) || {};
              }
            }
          } catch {}
        }

        const deletedSkus = readDeletedSkus();
        const fastMerged = buildRemoteAccessoryRows({
          remoteRows,
          standardCatalog: KHO_VAT_TU,
          cachedMap,
          cachedImagesMap,
          deletedSkus,
        });

        if (fastMerged.length > 0 && mounted && seq === loadSeqRef.current) {
          setInventory(fastMerged);
          writeInventoryCache(fastMerged);
          setIsSyncingRemote(false);
        }

        // Pha 2 (nền, song song): Tải remoteAllSkus + hydrate ghi_chu/hinhAnh theo worker concurrency 4
        const remoteSkus = remoteRows
          .map((row) => String(row.sku || "").trim())
          .filter(Boolean);
        const prioritizedSkus = [
          ...remoteSkus.filter((sku) => !isStandardBoSku(sku) && !isStandardNutSku(sku)),
          ...remoteSkus.filter((sku) => isStandardBoSku(sku) || isStandardNutSku(sku)),
        ];
        const chunks: string[][] = [];
        for (let i = 0; i < prioritizedSkus.length; i += 30) {
          chunks.push(prioritizedSkus.slice(i, i + 30));
        }

        const remoteNotesMap = new Map<string, ParsedAccessoryNote>();
        const hydratedNoteSkus = new Set<string>();
        let nextChunkIdx = 0;

        const runNoteHydrationWorkers = async () => {
          const workerCount = Math.min(4, chunks.length);
          await Promise.all(
            Array.from({ length: workerCount }, async () => {
              while (nextChunkIdx < chunks.length) {
                if (!mounted || seq !== loadSeqRef.current) return;
                const chunk = chunks[nextChunkIdx++];
                try {
                  const { data: noteRows, error: noteErr } = await supabase!
                    .from("kho")
                    .select("sku, ghi_chu")
                    .in("sku", chunk);
                  if (!noteErr && noteRows) {
                    noteRows.forEach((nr: { sku?: string | null; ghi_chu?: string | null }) => {
                      if (nr.sku) {
                        hydratedNoteSkus.add(nr.sku);
                        remoteNotesMap.set(nr.sku, parseAccessoryNote(nr.ghi_chu));
                      }
                    });
                  }
                } catch {
                  // Bỏ qua chunk lỗi (vd blob quá lớn) để không chặn phần còn lại
                }
              }
            })
          );
        };

        const [allSkus] = await Promise.all([fetchAllSkus(), runNoteHydrationWorkers()]);
        if (!mounted || seq !== loadSeqRef.current) return;

        if (allSkus.length > 0) {
          setRemoteAllSkus(allSkus);
        }

        let latestInventory = fastMerged;
        if (hydratedNoteSkus.size > 0) {
          latestInventory = hydrateAccessoryNotesIntoList(fastMerged, hydratedNoteSkus, remoteNotesMap);
          setInventory((prev) => {
            const hydrated = hydrateAccessoryNotesIntoList(prev, hydratedNoteSkus, remoteNotesMap);
            if (hydrated !== prev) {
              writeInventoryCache(hydrated);
            }
            const nextImages: Record<string, string> = {};
            for (const item of hydrated) {
              const img = item.hinhAnh || readSharedImage(item.ghiChu);
              if (img) nextImages[item.maVT] = img;
            }
            setInventoryImages(nextImages);
            writeImagesCache(nextImages);
            return hydrated;
          });
        }

        // Pha 3 (1 lần/phiên): Tự dọn mã bo cũ (PL-001..PL-040 "BO ...", B2D-*) trên Supabase
        // và tự bổ sung màu bo còn thiếu theo toàn bộ màu vải hiện có trong Kho Vải Thành Phẩm.
        if (!hasAutoReconciledRef.current && mounted && seq === loadSeqRef.current) {
          hasAutoReconciledRef.current = true;
          const legacySkus = remoteRows
            .filter((row) =>
              isLegacyReplacedAccessory({
                maVT: String(row.sku || ""),
                tenVT: row.ten_vt || "",
                loai: row.loai_chi_tiet || "",
              })
            )
            .map((row) => String(row.sku || "").trim().toUpperCase())
            .filter(Boolean);

          if (legacySkus.length > 0) {
            for (const sku of legacySkus) addDeletedSku(sku);
            lastRemoteTriggerAtRef.current = Date.now();
            for (let i = 0; i < legacySkus.length; i += 50) {
              await supabase!.from("kho").delete().in("sku", legacySkus.slice(i, i + 50));
            }
          }

          const { data: vaiRows, error: vaiErr } = await supabase!
            .from("kho")
            .select("sku, ten_vt, mau_sac, ghi_chu")
            .eq("loai", "Vai")
            .order("sku");

          if (!vaiErr && vaiRows && vaiRows.length > 0 && mounted && seq === loadSeqRef.current) {
            const reconciled = reconcileBoAndNutWithKhoVai({
              currentInventory: latestInventory,
              standardCatalog: KHO_VAT_TU,
              fabrics: vaiRows as FabricSyncInput[],
              deletedSkus: readDeletedSkus(),
              remoteAllSkus: allSkus.length > 0 ? allSkus : remoteSkus,
            });

            const existingRemoteSkuSet = new Set(remoteRows.map((r) => String(r.sku || "").trim().toUpperCase()));
            const skusToDeleteFromRemote = reconciled.skusToDeleteRemote.filter((sku) =>
              existingRemoteSkuSet.has(sku.trim().toUpperCase())
            );
            const latestBySku = new Map(latestInventory.map((i) => [i.maVT.trim().toUpperCase(), i]));
            const changedOrAddedItems = reconciled.upsertedItems.filter((item) => {
              const prev = latestBySku.get(item.maVT.trim().toUpperCase());
              if (!prev) return true;
              return (
                (prev.tenVT || "") !== (item.tenVT || "") ||
                (prev.mauSac || "") !== (item.mauSac || "") ||
                (prev.hinhAnh || "") !== (item.hinhAnh || "") ||
                (prev.ghiChu || "") !== (item.ghiChu || "") ||
                (Number(prev.tonKho) || 0) !== (Number(item.tonKho) || 0) ||
                (Number(prev.donGia) || 0) !== (Number(item.donGia) || 0)
              );
            });

            if (
              reconciled.addedBoCount > 0 ||
              reconciled.cleanedCount > 0 ||
              skusToDeleteFromRemote.length > 0 ||
              legacySkus.length > 0 ||
              changedOrAddedItems.length > 0
            ) {
              setInventory(reconciled.nextInventory);
              writeInventoryCache(reconciled.nextInventory);

              const nextImages: Record<string, string> = { ...inventoryImages };
              for (const sku of [...legacySkus, ...skusToDeleteFromRemote]) {
                delete nextImages[sku];
              }
              for (const item of reconciled.nextInventory) {
                const img = item.hinhAnh || readSharedImage(item.ghiChu);
                if (img) nextImages[item.maVT] = img;
              }
              setInventoryImages(nextImages);
              writeImagesCache(nextImages);

              if (skusToDeleteFromRemote.length > 0) {
                lastRemoteTriggerAtRef.current = Date.now();
                for (let i = 0; i < skusToDeleteFromRemote.length; i += 50) {
                  await supabase!.from("kho").delete().in("sku", skusToDeleteFromRemote.slice(i, i + 50));
                }
              }

              if (changedOrAddedItems.length > 0) {
                lastRemoteTriggerAtRef.current = Date.now();
                for (const item of changedOrAddedItems) {
                  await supabase!
                    .from("kho")
                    .upsert(buildKhoPhuLieuUpdatePayload(item), { onConflict: "sku" });
                }
                setRemoteAllSkus((prev) =>
                  Array.from(new Set([...prev, ...changedOrAddedItems.map((i) => i.maVT)]))
                );
              }
            }
          }
        }
      } catch (err) {
        console.warn("[KhoPhuLieu] loadRemote exception:", err);
      } finally {
        if (mounted && seq === loadSeqRef.current) {
          setIsSyncingRemote(false);
        }
      }
    };

    void loadRemote(true);
    const handleAuthChanged = () => { void loadRemote(false); };
    const handleKhoUpdated = () => {
      sessionAccessoryInventoryCache = null;
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem(PL_INVENTORY_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0 && mounted) {
              setInventory(cleanAndMergeInventory(parsed));
            }
          }
        } catch {}
      }
      void loadRemote(true);
    };
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", handleAuthChanged);
    }
    const unsubAccessory = subscribeAccessoryChanges(handleKhoUpdated);
    if (!isSupabaseEnabled || !supabase) {
      return () => {
        mounted = false;
        unsubAccessory();
        if (typeof window !== "undefined") {
          window.removeEventListener("mimin_auth_changed", handleAuthChanged);
        }
      };
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        void loadRemote(false);
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
      unsubAccessory();
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_auth_changed", handleAuthChanged);
      }
    };
  }, []);

  const persistUpdatedAccessoryToSupabase = async (
    updated: KhoVai,
    fallbackImage?: string
  ): Promise<KhoVai> => {
    if (!isSupabaseEnabled || !supabase) return updated;

    loadSeqRef.current += 1;
    const targetSku = updated.maVT.trim();
    const returningCols =
      "sku, ten_vt, loai_chi_tiet, mau_sac, dvt, don_gia, ton_kho, ton_toi_thieu, so_cay_nhap, ton_cay, ty_le_hao_hut, kho, ghi_chu";

    const { data: updatedRow, error: updateError } = await supabase
      .from("kho")
      .update(buildKhoPhuLieuPatchPayload(updated, fallbackImage))
      .eq("sku", targetSku)
      .select(returningCols)
      .maybeSingle();

    if (updateError) {
      throw new Error(`Lỗi đồng bộ Supabase: ${updateError.message}`);
    }

    let savedRow = updatedRow;
    if (!savedRow) {
      const { data: upsertedRow, error: upsertError } = await supabase
        .from("kho")
        .upsert(buildKhoPhuLieuUpdatePayload(updated, fallbackImage), { onConflict: "sku" })
        .select(returningCols)
        .maybeSingle();

      if (upsertError) {
        throw new Error(`Lỗi đồng bộ Supabase: ${upsertError.message}`);
      }
      savedRow = upsertedRow;
    }

    if (!savedRow) {
      throw new Error(
        "Chưa xác nhận được bản ghi sau khi lưu lên Supabase (kiểm tra phiên đăng nhập hoặc quyền ghi bảng kho)."
      );
    }

    const parsedSavedNote = parseAccessoryNote(savedRow.ghi_chu);
    return {
      ...updated,
      maVT: savedRow.sku,
      tenVT: savedRow.ten_vt,
      loai: savedRow.loai_chi_tiet || updated.loai,
      mauSac: savedRow.mau_sac || "",
      dvt: savedRow.dvt || updated.dvt,
      donGia: Number(savedRow.don_gia) || 0,
      tonKho: Number(savedRow.ton_kho) || 0,
      tonToiThieu: Number(savedRow.ton_toi_thieu) || 0,
      soCayNhap: Number(savedRow.so_cay_nhap) || 0,
      tonCay: Number(savedRow.ton_cay) || 0,
      tyLeHaoHut: Number(savedRow.ty_le_hao_hut) || 0,
      kho: savedRow.kho || "Kho phụ liệu",
      ghiChu: parsedSavedNote.note,
      hinhAnh: parsedSavedNote.imageUrl || undefined,
    };
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetVT = uploadingVT;
    if (fileInputRef.current) fileInputRef.current.value = "";
    setUploadingVT(null);
    if (!file || !targetVT) return;

    try {
      const url = await uploadProductFile(file, `kho-phu-lieu-${targetVT}`);
      const item = inventory.find((value) => value.maVT === targetVT);
      const nextItem: KhoVai = {
        ...(item || {
          maVT: targetVT,
          tenVT: targetVT,
          loai: "Phụ liệu khác",
          mauSac: "",
          dvt: "cái",
          donGia: 0,
          tonKho: 0,
          tonToiThieu: 0,
          kho: "Kho phụ liệu",
          ghiChu: "",
          soCayNhap: 0,
          tonCay: 0,
        }),
        hinhAnh: url,
      };
      const confirmed = await persistUpdatedAccessoryToSupabase(nextItem, url);
      const confirmedImage = confirmed.hinhAnh || url;

      setInventoryImages((prev) => {
        const next = { ...prev, [targetVT]: confirmedImage };
        writeImagesCache(next);
        return next;
      });
      setInventory((prev) => {
        const next = prev.map((row) => (row.maVT === targetVT ? { ...row, ...confirmed, hinhAnh: confirmedImage } : row));
        writeInventoryCache(next);
        return next;
      });
      toast.success("Đã tải ảnh và đồng bộ thành công!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không tải được ảnh phụ liệu");
    }
  };

  // KPIs (dùng Map/Set O(1) thay vì filter lồng O(N*M))
  const giaoDichBySku = useMemo(() => {
    const map = new Map<string, { tongNhapQty: number; tongXuatQty: number }>();
    for (const row of giaoDich) {
      const current = map.get(row.maVT) || { tongNhapQty: 0, tongXuatQty: 0 };
      if (row.loai === "NHAP") current.tongNhapQty += row.soLuong;
      else if (row.loai === "XUAT") current.tongXuatQty += row.soLuong;
      map.set(row.maVT, current);
    }
    return map;
  }, [giaoDich]);

  const dsTrangThai = useMemo(() => {
    return inventory.map((item) => {
      const tonKho = Number(item.tonKho) || 0;
      const tonToiThieu = Number(item.tonToiThieu) || 0;
      const stats = giaoDichBySku.get(item.maVT);
      return {
        maVT: item.maVT,
        tonKho,
        tonToiThieu,
        canhBao: tonToiThieu > 0 && tonKho < tonToiThieu,
        giaTriTon: tonKho * (Number(item.donGia) || 0),
        tongNhap: stats?.tongNhapQty || 0,
        tongXuat: stats?.tongXuatQty || 0,
      };
    });
  }, [inventory, giaoDichBySku]);

  const trangThaiMap = useMemo(() => new Map(dsTrangThai.map((t) => [t.maVT, t])), [dsTrangThai]);
  const inventorySkuSet = useMemo(() => new Set(inventory.map((v) => v.maVT)), [inventory]);

  const tongGiaTri = useMemo(() => dsTrangThai.reduce((s, t) => s + t.giaTriTon, 0), [dsTrangThai]);
  const dsCanhBao = useMemo(() => dsTrangThai.filter((t) => t.canhBao), [dsTrangThai]);
  const tongNhap = useMemo(() => {
    let sum = 0;
    for (const g of giaoDich) {
      if (g.loai === "NHAP" && inventorySkuSet.has(g.maVT)) {
        sum += g.thanhTien;
      }
    }
    return sum;
  }, [giaoDich, inventorySkuSet]);

  const dsCanhBaoDetails = useMemo(() => {
    if (dsCanhBao.length === 0) return "";
    const invBySku = new Map(inventory.map((v) => [v.maVT, v]));
    return dsCanhBao.slice(0, 5).map((t) => {
      const vt = invBySku.get(t.maVT);
      return `${vt?.tenVT || t.maVT} (còn ${t.tonKho.toLocaleString("vi-VN")})`;
    }).join(", ") + (dsCanhBao.length > 5 ? `, ... và ${dsCanhBao.length - 5} mã khác.` : ".");
  }, [dsCanhBao, inventory]);

  // Phân loại nhóm & ĐVT
  const dsLoaiCounts = useMemo(() => {
    const map: Record<string, number> = {};
    inventory.forEach((item) => {
      const l = item.loai || "Khác";
      map[l] = (map[l] || 0) + 1;
    });
    return Object.entries(map).map(([loai, count]) => ({ loai, count }));
  }, [inventory]);

  const dsDvt = useMemo(() => {
    return Array.from(new Set(inventory.map((item) => item.dvt).filter(Boolean)));
  }, [inventory]);

  // Bộ lọc phụ liệu
  const filteredVT = useMemo(() => {
    return inventory
      .filter((v) => {
        // 1. Search text
        if (search) {
          const q = search.toLowerCase();
          const match = [v.tenVT, v.maVT, v.loai, v.mauSac, v.dvt, v.ghiChu].some((x) =>
            (x || "").toLowerCase().includes(q)
          );
          if (!match) return false;
        }

        // 2. Filter theo Loại
        if (filterLoai !== "all" && v.loai !== filterLoai) {
          return false;
        }

        // 3. Filter theo ĐVT
        if (filterDvt !== "all" && v.dvt !== filterDvt) {
          return false;
        }

        // 4. Filter theo Mức tồn kho
        if (filterTrangThai !== "all") {
          const st = trangThaiMap.get(v.maVT);
          const ton = st ? st.tonKho : (Number(v.tonKho) || 0);

          if (filterTrangThai === "het-hang") {
            if (ton > 0) return false;
          } else if (filterTrangThai === "canh-bao") {
            if (!st?.canhBao) return false;
          } else if (filterTrangThai === "con-hang") {
            if (ton <= 0) return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const stA = trangThaiMap.get(a.maVT);
        const stB = trangThaiMap.get(b.maVT);
        const tonA = stA ? stA.tonKho : (Number(a.tonKho) || 0);
        const tonB = stB ? stB.tonKho : (Number(b.tonKho) || 0);
        const gtA = stA ? stA.giaTriTon : (tonA * (Number(a.donGia) || 0));
        const gtB = stB ? stB.giaTriTon : (tonB * (Number(b.donGia) || 0));

        if (sortBy === "ton-desc") return tonB - tonA;
        if (sortBy === "ton-asc") return tonA - tonB;
        if (sortBy === "giatri-desc") return gtB - gtA;
        if (sortBy === "dongia-desc") return (Number(b.donGia) || 0) - (Number(a.donGia) || 0);
        if (sortBy === "ten") return a.tenVT.localeCompare(b.tenVT, "vi");
        return a.maVT.localeCompare(b.maVT, "vi", { numeric: true });
      });
  }, [inventory, search, filterLoai, filterDvt, filterTrangThai, sortBy, trangThaiMap]);

  const { totalQtyFiltered, totalValFiltered } = useMemo(() => {
    let qty = 0;
    let val = 0;
    filteredVT.forEach((item) => {
      const st = trangThaiMap.get(item.maVT);
      if (st) {
        qty += st.tonKho;
        val += st.giaTriTon;
      } else {
        const ton = Number(item.tonKho) || 0;
        qty += ton;
        val += ton * (Number(item.donGia) || 0);
      }
    });
    return { totalQtyFiltered: qty, totalValFiltered: val };
  }, [filteredVT, trangThaiMap]);

  const handleResetFilters = () => {
    setSearch("");
    setFilterLoai("all");
    setFilterTrangThai("all");
    setFilterDvt("all");
    setSortBy("ma");
  };

  const exportCSV = () => {
    if (inventory.length === 0) return toast.error("Chưa có phụ liệu để xuất");
    const headers = [
      "Mã phụ liệu",
      "Tên phụ liệu",
      "Loại",
      "Màu sắc / Quy cách",
      "ĐVT",
      "Tồn kho",
      "Tồn tối thiểu",
      "Đơn giá (VNĐ)",
      "Giá trị tồn (VNĐ)",
      "Trạng thái"
    ];
    const rows = inventory.map((v) => {
      const st = dsTrangThai.find((t) => t.maVT === v.maVT);
      const ton = st ? st.tonKho : (Number(v.tonKho) || 0);
      const tonMin = st ? st.tonToiThieu : (Number(v.tonToiThieu) || 0);
      const gt = st ? st.giaTriTon : (ton * (Number(v.donGia) || 0));
      const tt = ton <= 0 ? "Hết hàng" : (tonMin > 0 && ton < tonMin) ? "Sắp hết" : "Đạt chuẩn";
      return [
        `"${v.maVT}"`,
        `"${v.tenVT.replace(/"/g, '""')}"`,
        `"${v.loai || ""}"`,
        `"${v.mauSac || ""}"`,
        `"${v.dvt}"`,
        ton,
        tonMin,
        v.donGia || 0,
        gt,
        `"${tt}"`,
      ].join(",");
    });
    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kho-phu-lieu-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Đã xuất danh sách phụ liệu ra file CSV!");
  };

  const handleQuickNhap = () => {
    if (selectedNhapMaVT) {
      setShowNhap(selectedNhapMaVT);
    } else {
      toast.error("Vui lòng chọn phụ liệu cần nhập từ danh sách");
    }
  };

  const filteredGD = useMemo(() => giaoDich
    .filter((g) => inventorySkuSet.has(g.maVT))
    .filter((g) => {
      const matchSearch = [g.maVT, g.tenVT, g.nguonNhap, g.nguoiThucHien].some((x) => (x || "").toLowerCase().includes(search.toLowerCase()));
      const matchLoai = tab === "nhap" ? g.loai === "NHAP" : tab === "xuat" ? g.loai === "XUAT" : true;
      return matchSearch && matchLoai;
    })
    .sort((a, b) => b.ngay.localeCompare(a.ngay)),
  [giaoDich, search, tab, inventorySkuSet]);

  const nextAccessoryCode = useMemo(() => {
    return computeNextAccessoryCode(
      [...inventory.map((item) => item.maVT), ...remoteAllSkus],
      inventory.length
    );
  }, [inventory, remoteAllSkus]);

  const effectiveBomItems = useMemo(
    () => (hasBomConfig ? bomItems : buildDefaultBomFromInventory(inventory)),
    [hasBomConfig, bomItems, inventory]
  );

  useEffect(() => {
    let mounted = true;
    const syncBom = async () => {
      try {
        const loaded = await loadBomFromSupabase();
        if (!mounted) return;
        setBomItems(loaded.items);
        setHasBomConfig(loaded.initialized);
        setBomBackend(loaded.backend);
      } catch (err) {
        console.warn("[KhoPhuLieu/BOM] Không tải được cấu hình BOM:", err);
      } finally {
        if (mounted) setBomLoading(false);
      }
    };
    void syncBom();
    const onAuthChanged = () => { void syncBom(); };
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", onAuthChanged);
    }
    if (!isSupabaseEnabled || !supabase) {
      return () => {
        mounted = false;
        if (typeof window !== "undefined") {
          window.removeEventListener("mimin_auth_changed", onAuthChanged);
        }
      };
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        void syncBom();
      }
    });
    const bomChannel = supabase
      .channel(`kho-phu-lieu-bom-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dinh_muc_vat_tu_mau" },
        () => { void syncBom(); }
      )
      .subscribe();
    return () => {
      mounted = false;
      subscription.unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_auth_changed", onAuthChanged);
      }
      void supabase?.removeChannel(bomChannel);
    };
  }, []);

  const handleSaveNewBomItems = async (payload: {
    loaiSPList: ProductTypeKey[];
    targetType: BomTargetType;
    maVT: string;
    tenVTThamChieu: string;
    boPhan: BomPartType;
    soLuong1SP: number;
    dvtMacDinh: string;
    batBuoc: boolean;
    ghiChu: string;
  }) => {
    setBomSaving(true);
    try {
      const next = [...effectiveBomItems];
      for (const loaiSP of payload.loaiSPList) {
        const targetId = buildBomItemId(loaiSP, payload.targetType, payload.maVT);
        const existingIdx = next.findIndex(
          (row) =>
            row.id === targetId ||
            (row.loaiSP === loaiSP &&
              row.targetType === payload.targetType &&
              row.maVT.trim().toUpperCase() === payload.maVT.trim().toUpperCase())
        );
        const maxOrder = next
          .filter((row) => row.loaiSP === loaiSP)
          .reduce((max, row) => Math.max(max, row.thuTu), 0);
        const entry: ProductBomItem = {
          id: existingIdx >= 0 ? next[existingIdx].id : targetId,
          loaiSP,
          targetType: payload.targetType,
          maVT: payload.maVT,
          tenVTThamChieu: payload.tenVTThamChieu,
          boPhan: payload.boPhan,
          soLuong1SP: payload.soLuong1SP,
          dvtMacDinh: payload.dvtMacDinh,
          batBuoc: payload.batBuoc,
          ghiChu: payload.ghiChu,
          thuTu: existingIdx >= 0 ? next[existingIdx].thuTu : maxOrder + 1,
        };
        if (existingIdx >= 0) next[existingIdx] = entry;
        else next.push(entry);
      }
      const saved = await saveBomToSupabase(next);
      setBomItems(saved.items);
      setHasBomConfig(true);
      setBomBackend(saved.backend);
      toast.success(`✅ Đã lưu định mức ${payload.tenVTThamChieu} lên Supabase!`);
    } finally {
      setBomSaving(false);
    }
  };

  const handleEditBomItem = async (updated: ProductBomItem) => {
    setBomSaving(true);
    try {
      const next = effectiveBomItems.map((row) => (row.id === updated.id ? updated : row));
      const saved = await saveBomToSupabase(next);
      setBomItems(saved.items);
      setHasBomConfig(true);
      setBomBackend(saved.backend);
      toast.success("✅ Đã cập nhật định mức vật tư lên Supabase!");
    } finally {
      setBomSaving(false);
    }
  };

  const handleDeleteBomItem = async (target: ProductBomItem) => {
    setBomSaving(true);
    try {
      const next = effectiveBomItems.filter((row) => row.id !== target.id);
      const deletedIds = effectiveBomItems
        .filter((row) => row.id === target.id)
        .map((row) => row.id);
      const saved = await saveBomToSupabase(next, deletedIds);
      setBomItems(saved.items);
      setHasBomConfig(true);
      setBomBackend(saved.backend);
      toast.success(`🗑️ Đã xóa ${target.tenVTThamChieu} khỏi định mức ${PRODUCT_TYPE_DEFS[target.loaiSP].shortLabel}!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa dòng định mức trên Supabase");
    } finally {
      setBomSaving(false);
    }
  };

  const handleResetBomFromKho = async (loaiSP?: ProductTypeKey) => {
    setBomSaving(true);
    try {
      const previousIds = effectiveBomItems
        .filter((row) => !loaiSP || row.loaiSP === loaiSP)
        .map((row) => row.id);
      const replacement = loaiSP
        ? [
            ...effectiveBomItems.filter((row) => row.loaiSP !== loaiSP),
            ...buildDefaultBomForProductType(loaiSP, inventory),
          ]
        : buildDefaultBomFromInventory(inventory);
      const nextIdSet = new Set(replacement.map((row) => row.id));
      const deletedIds = previousIds.filter((id) => !nextIdSet.has(id));
      const saved = await saveBomToSupabase(replacement, deletedIds);
      setBomItems(saved.items);
      setHasBomConfig(true);
      setBomBackend(saved.backend);
      toast.success(
        loaiSP
          ? `✅ Đã đối chiếu chuẩn ${PRODUCT_TYPE_DEFS[loaiSP].label} từ Kho và lưu lên Supabase!`
          : "✅ Đã đối chiếu chuẩn cả 4 mẫu SP từ Kho và lưu lên Supabase!"
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đồng bộ định mức từ Kho");
    } finally {
      setBomSaving(false);
    }
  };

  const handlePersistInitialBom = async () => {
    setBomSaving(true);
    try {
      const saved = await saveBomToSupabase(effectiveBomItems);
      setBomItems(saved.items);
      setHasBomConfig(true);
      setBomBackend(saved.backend);
      toast.success("✅ Đã lưu bảng thống kê vật tư 4 mẫu lên Supabase!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu bảng định mức lên Supabase");
    } finally {
      setBomSaving(false);
    }
  };

  const handleSaveEdit = async (v: KhoVai) => {
    const updated = { ...v, ...editForm };

    try {
      const confirmed = await persistUpdatedAccessoryToSupabase(updated, inventoryImages[v.maVT]);
      setInventory((prev) => {
        const newInventory = prev.map((item) => (item.maVT === v.maVT ? confirmed : item));
        writeInventoryCache(newInventory);
        return newInventory;
      });
      toast.success(
        isSupabaseEnabled && supabase
          ? "✅ Đã lưu thông tin phụ liệu lên hệ thống!"
          : "Đã lưu thông tin phụ liệu thành công!"
      );
      setEditingVT(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi đồng bộ Supabase khi lưu phụ liệu");
    }
  };

  const handleOpenEditModal = (item: KhoVai) => {
    const parsedNote = parseAccessoryNote(item.ghiChu);
    const rawResolvedImage = item.hinhAnh || inventoryImages[item.maVT] || parsedNote.imageUrl || "";
    const resolvedImage = isGenericFabricSwatchUrl(rawResolvedImage) ? "" : rawResolvedImage;
    setEditingModalItem({
      ...item,
      ghiChu: parsedNote.note,
      hinhAnh: resolvedImage,
    });
  };

  const handleSaveEditModal = async (values: AccessoryFormValues) => {
    if (!editingModalItem) return;
    const updated: KhoVai = {
      ...editingModalItem,
      tenVT: values.tenVT,
      loai: values.loai,
      mauSac: values.mauSac,
      dvt: values.dvt,
      donGia: values.donGia,
      tonKho: values.tonKho,
      tonToiThieu: values.tonToiThieu,
      hinhAnh: values.hinhAnh,
      ghiChu: values.ghiChu,
      kho: editingModalItem.kho || "Kho phụ liệu",
    };

    const confirmed = await persistUpdatedAccessoryToSupabase(updated, values.hinhAnh);
    toast.success(
      isSupabaseEnabled && supabase
        ? `✅ Đã cập nhật ${confirmed.maVT} lên Supabase!`
        : `Đã cập nhật ${confirmed.maVT} thành công!`
    );

    setInventory((prev) => {
      const next = prev.map((item) => (item.maVT === confirmed.maVT ? confirmed : item));
      writeInventoryCache(next);
      return next;
    });

    setInventoryImages((prev) => {
      const next = { ...prev };
      if (confirmed.hinhAnh) {
        next[confirmed.maVT] = confirmed.hinhAnh;
      } else {
        delete next[confirmed.maVT];
      }
      writeImagesCache(next);
      return next;
    });
  };

  const handleDeleteAccessory = async (item: KhoVai) => {
    setIsDeleting(true);
    try {
      if (isSupabaseEnabled && supabase) {
        const { error } = await supabase.from("kho").delete().eq("sku", item.maVT);
        if (error) {
          toast.error(`Không thể xóa phụ liệu trên Supabase: ${error.message}`);
          return;
        }
      }

      addDeletedSku(item.maVT);
      setRemoteAllSkus((prev) => prev.filter((sku) => sku.trim().toUpperCase() !== item.maVT.trim().toUpperCase()));
      setInventory((prev) => {
        const next = prev.filter((row) => row.maVT !== item.maVT);
        writeInventoryCache(next);
        return next;
      });
      setInventoryImages((prev) => {
        const next = { ...prev };
        delete next[item.maVT];
        writeImagesCache(next);
        return next;
      });
      if (selectedNhapMaVT === item.maVT) setSelectedNhapMaVT("");
      if (editingVT === item.maVT) setEditingVT(null);
      if (showHistory === item.maVT) setShowHistory(null);
      if (showNhap === item.maVT) setShowNhap(null);
      if (showXuat === item.maVT) setShowXuat(null);

      setDeletingItem(null);
      toast.success(`🗑️ Đã xóa vĩnh viễn phụ liệu ${item.maVT} (${item.tenVT})!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi không xác định khi xóa phụ liệu");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenAddModal = () => {
    setAddModalCode(nextAccessoryCode);
    setShowAdd(true);
  };

  const handleAddAccessory = async (values: AccessoryFormValues) => {
    const tenVT = values.tenVT?.trim();
    if (!tenVT) {
      throw new Error("Vui lòng nhập tên phụ liệu");
    }

    const knownSkus = new Set<string>(
      [...inventory.map((item) => item.maVT), ...remoteAllSkus]
        .map((sku) => sku.trim().toUpperCase())
        .filter(Boolean)
    );

    if (isSupabaseEnabled && supabase) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from("kho")
          .select("sku")
          .range(offset, offset + 499);
        if (error) {
          throw new Error(`Không kiểm tra được mã phụ liệu trên hệ thống: ${error.message}`);
        }
        const batch = data || [];
        batch.forEach((row: { sku?: string | null }) => {
          if (row.sku) knownSkus.add(row.sku.trim().toUpperCase());
        });
        if (batch.length < 500) break;
      }
      setRemoteAllSkus(Array.from(knownSkus));
    }

    const requestedSku = (values.maVT || addModalCode || nextAccessoryCode).trim().toUpperCase();
    const isCustomManualSku = requestedSku && requestedSku !== addModalCode.trim().toUpperCase();
    if (isCustomManualSku && knownSkus.has(requestedSku)) {
      throw new Error(`Mã phụ liệu ${requestedSku} đã tồn tại trên hệ thống, vui lòng nhập mã khác.`);
    }

    let maVT = requestedSku && !knownSkus.has(requestedSku)
      ? requestedSku
      : computeNextAccessoryCode(knownSkus, inventory.length);

    const newItem: KhoVai = {
      maVT,
      tenVT,
      loai: values.loai || "Phụ liệu khác",
      mauSac: values.mauSac?.trim() || "",
      dvt: values.dvt || "cái",
      donGia: Math.max(0, Number(values.donGia) || 0),
      tonKho: Math.max(0, Number(values.tonKho) || 0),
      tonToiThieu: Math.max(0, Number(values.tonToiThieu) || 0),
      soCayNhap: 0,
      tonCay: 0,
      tyLeHaoHut: 0,
      kho: "Kho phụ liệu",
      hinhAnh: values.hinhAnh?.trim() || undefined,
      ghiChu: values.ghiChu?.trim() || "",
    };

    if (isSupabaseEnabled && supabase) {
      let lastError: { code?: string; message: string } | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const payload = buildKhoPhuLieuInsertPayload(newItem);
        const { error } = await supabase.from("kho").insert(payload).select("sku").single();
        if (!error) {
          lastError = null;
          break;
        }
        lastError = error;
        const isDuplicateSku =
          error.code === "23505" ||
          error.message.toLowerCase().includes("duplicate key") ||
          error.message.toLowerCase().includes("kho_sku_key");
        if (!isDuplicateSku || isCustomManualSku) break;
        knownSkus.add(newItem.maVT.toUpperCase());
        maVT = computeNextAccessoryCode(knownSkus, inventory.length);
        newItem.maVT = maVT;
      }
      if (lastError) {
        throw new Error(lastError.message);
      }
      toast.success(`✅ Đã tạo mã ${newItem.maVT} và lưu lên Supabase!`);
    } else {
      toast.success(`Đã tạo phụ liệu ${newItem.maVT} thành công!`);
    }

    removeDeletedSku(newItem.maVT);
    setRemoteAllSkus((prev) => (prev.includes(newItem.maVT) ? prev : [...prev, newItem.maVT]));
    setInventory((prev) => {
      const next = [...prev.filter((item) => item.maVT !== newItem.maVT), newItem].sort((a, b) =>
        a.maVT.localeCompare(b.maVT)
      );
      writeInventoryCache(next);
      return next;
    });
    if (newItem.hinhAnh) {
      setInventoryImages((prev) => {
        const next = { ...prev, [newItem.maVT]: newItem.hinhAnh as string };
        writeImagesCache(next);
        return next;
      });
    }
    setSelectedNhapMaVT(newItem.maVT);
  };

  return (
    <div className="space-y-4 w-full max-w-full overflow-x-hidden animate-fade-in">
      <div className="w-full max-w-[1800px] mx-auto px-2 sm:px-4 md:px-6 space-y-4">
        {/* Header Banner cao cấp & Thống kê KPI */}
        <Header
          inventoryCount={inventory.length}
          tongGiaTri={tongGiaTri}
          dsCanhBao={dsCanhBao}
          dsCanhBaoDetails={dsCanhBaoDetails}
          tongNhap={tongNhap}
          onAdd={handleOpenAddModal}
          onExportCSV={exportCSV}
          onSyncBo={dongBoBoTuKhoVai}
          isSyncingBo={isSyncingBo}
          isSyncingRemote={isSyncingRemote}
          tab={tab}
          setTab={setTab}
        />

        <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />

        {tab === "tongquan" && (
          <>
            {/* Toolbar & Bộ lọc đa năng */}
            <FilterBar
              search={search}
              setSearch={setSearch}
              filterLoai={filterLoai}
              setFilterLoai={setFilterLoai}
              dsLoaiCounts={dsLoaiCounts}
              filterTrangThai={filterTrangThai}
              setFilterTrangThai={setFilterTrangThai}
              filterDvt={filterDvt}
              setFilterDvt={setFilterDvt}
              dsDvt={dsDvt}
              sortBy={sortBy}
              setSortBy={setSortBy}
              selectedNhapMaVT={selectedNhapMaVT}
              setSelectedNhapMaVT={setSelectedNhapMaVT}
              onQuickNhap={handleQuickNhap}
              inventory={inventory}
              filteredCount={filteredVT.length}
              totalCount={inventory.length}
              totalQtyFiltered={totalQtyFiltered}
              totalValFiltered={totalValFiltered}
              viewMode={viewMode}
              setViewMode={handleSetViewMode}
              onResetFilters={handleResetFilters}
            />

            {/* Nội dung danh sách: Dạng Danh Sách vs Dạng Thẻ */}
            {viewMode === "card" ? (
              <InventoryGrid
                filteredVT={filteredVT}
                dsTrangThai={dsTrangThai}
                inventoryImages={inventoryImages}
                editingVT={editingVT}
                editForm={editForm}
                setEditingVT={setEditingVT}
                setEditForm={setEditForm}
                onSaveEdit={handleSaveEdit}
                onUploadImage={(maVT) => { setUploadingVT(maVT); fileInputRef.current?.click(); }}
                onShowNhap={setShowNhap}
                onShowXuat={setShowXuat}
                onShowHistory={setShowHistory}
                onOpenEditModal={handleOpenEditModal}
                onDelete={setDeletingItem}
              />
            ) : (
              <InventoryTable
                filteredVT={filteredVT}
                dsTrangThai={dsTrangThai}
                inventoryImages={inventoryImages}
                editingVT={editingVT}
                editForm={editForm}
                setEditingVT={setEditingVT}
                setEditForm={setEditForm}
                onSaveEdit={handleSaveEdit}
                onUploadImage={(maVT) => { setUploadingVT(maVT); fileInputRef.current?.click(); }}
                onShowNhap={setShowNhap}
                onShowXuat={setShowXuat}
                onShowHistory={setShowHistory}
                onOpenEditModal={handleOpenEditModal}
                onDelete={setDeletingItem}
              />
            )}
          </>
        )}

        {(tab === "nhap" || tab === "xuat" || tab === "lichsu") && (
          <div className="space-y-4">
            <div className="card p-4">
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-50" />
                <input
                  className="input pl-9 w-full"
                  placeholder="Tìm giao dịch theo mã, tên, người thực hiện..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <TransactionTable filteredGD={filteredGD} />
          </div>
        )}

        {tab === "thongke" && (
          <BomStatsPanel
            inventory={inventory}
            inventoryImages={inventoryImages}
            bomItems={effectiveBomItems}
            bomLoading={bomLoading}
            bomSaving={bomSaving}
            storageBackend={bomBackend}
            hasPersistedConfig={hasBomConfig}
            onAddNew={(loaiSP, prefilledSku) =>
              setBomModal({
                open: true,
                mode: "create",
                loaiSP,
                editingItem: null,
                prefilledSku: prefilledSku || null,
              })
            }
            onEditItem={(item) =>
              setBomModal({
                open: true,
                mode: "edit",
                loaiSP: item.loaiSP,
                editingItem: item,
                prefilledSku: null,
              })
            }
            onDeleteItem={handleDeleteBomItem}
            onResetFromKho={handleResetBomFromKho}
            onPersistInitialToSupabase={handlePersistInitialBom}
            onQuickNhapKho={(maVT) => setShowNhap(maVT)}
          />
        )}

        {showNhap && (
          <PLNhapKho
            maVT={showNhap}
            vatTu={inventory.find((item) => item.maVT === showNhap)}
            loai="phu-lieu"
            simple
            onClose={() => setShowNhap(null)}
            onImageSaved={(maVT, imageUrl) =>
              setInventoryImages((prev) => {
                const next = { ...prev, [maVT]: imageUrl };
                writeImagesCache(next);
                return next;
              })
            }
          />
        )}
        {showXuat && (
          <PLXuatKho
            maVT={showXuat}
            vatTu={inventory.find((item) => item.maVT === showXuat)}
            loai="phu-lieu"
            onClose={() => setShowXuat(null)}
          />
        )}
        {showHistory && (
          <PLLichSu
            maVT={showHistory}
            vatTu={inventory.find((item) => item.maVT === showHistory)}
            loai="phu-lieu"
            onClose={() => setShowHistory(null)}
          />
        )}

        {/* Modal xác nhận xóa phụ liệu */}
        <ResponsiveModal
          open={Boolean(deletingItem)}
          onClose={() => !isDeleting && setDeletingItem(null)}
          maxWidth="md"
          className="bg-white dark:bg-[#1C2128] overflow-hidden"
        >
          {deletingItem && (
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center shrink-0 text-red-600">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">Xác nhận xóa phụ liệu</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Xóa khỏi danh mục và đồng bộ xóa trên Supabase (không hiện lại khi F5)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !isDeleting && setDeletingItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Mã phụ liệu:</span>
                  <span className="font-mono font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {deletingItem.maVT}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Tên phụ liệu:</span>
                  <span className="font-bold text-slate-900 text-right">{deletingItem.tenVT}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Tồn kho hiện tại:</span>
                  <span className="font-mono font-bold text-slate-800">
                    {(Number(deletingItem.tonKho) || 0).toLocaleString("vi-VN")} {deletingItem.dvt}
                  </span>
                </div>
              </div>

              {(Number(deletingItem.tonKho) || 0) > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Lưu ý: Mã này vẫn còn <b>{Number(deletingItem.tonKho).toLocaleString("vi-VN")} {deletingItem.dvt}</b> tồn kho. Nếu chắc chắn bỏ mã này, bấm <b>Xóa vĩnh viễn</b>.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeletingItem(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleDeleteAccessory(deletingItem)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang xóa...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa vĩnh viễn</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </ResponsiveModal>

        <AccessoryFormModal
          open={showAdd || Boolean(editingModalItem)}
          mode={editingModalItem ? "edit" : "create"}
          onClose={() => {
            setShowAdd(false);
            setEditingModalItem(null);
          }}
          suggestedCode={addModalCode || nextAccessoryCode}
          initialData={
            editingModalItem
              ? {
                  maVT: editingModalItem.maVT,
                  tenVT: editingModalItem.tenVT,
                  loai: editingModalItem.loai,
                  mauSac: editingModalItem.mauSac,
                  dvt: editingModalItem.dvt,
                  donGia: editingModalItem.donGia,
                  tonKho: editingModalItem.tonKho,
                  tonToiThieu: editingModalItem.tonToiThieu,
                  hinhAnh: editingModalItem.hinhAnh || inventoryImages[editingModalItem.maVT] || "",
                  ghiChu: editingModalItem.ghiChu || "",
                }
              : {
                  maVT: addModalCode || nextAccessoryCode,
                  loai: "Phụ liệu khác",
                  dvt: "cái",
                  donGia: 0,
                  tonKho: 0,
                  tonToiThieu: 20,
                }
          }
          onImageUpload={(file, sku) => uploadProductFile(file, `kho-phu-lieu-${sku}`)}
          onSubmit={editingModalItem ? handleSaveEditModal : handleAddAccessory}
        />

        <BomItemModal
          open={bomModal.open}
          mode={bomModal.mode}
          onClose={() =>
            setBomModal((prev) => ({
              ...prev,
              open: false,
              editingItem: null,
              prefilledSku: null,
            }))
          }
          inventory={inventory}
          initialLoaiSP={bomModal.loaiSP}
          editingItem={bomModal.editingItem}
          prefilledSku={bomModal.prefilledSku}
          onSubmitCreate={handleSaveNewBomItems}
          onSubmitEdit={handleEditBomItem}
        />
      </div>
    </div>
  );
}

