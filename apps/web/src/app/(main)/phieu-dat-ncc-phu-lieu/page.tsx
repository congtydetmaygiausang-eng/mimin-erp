"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Calculator,
  Check,
  ChevronDown,
  Image as ImageIcon,
  ListChecks,
  Package,
  Plus,
  Printer,
  Save,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  Truck,
  UserRound,
  List,
  Phone,
  X,
  Layers,
  Sparkles,
  Scissors,
  CircleDot,
  Box,
  Tag,
  ArrowRight,
  AlertTriangle,
  CalendarClock,
  PackageCheck,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { ImageUploader, type UploadedFile } from "@/components/ui/ImageUploader";
import { CrudModal, type FieldDef } from "@/components/ui/CrudModal";
import { useSession } from "@/components/session-provider";
import { useWorkspace } from "@/lib/workspace-context";
import { isAccessorySupplierRole } from "@/lib/permissions";
import { scopeOrders } from "./theo-doi-tien-do";
import { formatVND, KHO_VAT_TU, KHO_VAI, type KhoVai, type KhoVatTu } from "@/lib/data/real-data";
import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { useKhachHang, type KhachHangUI } from "@/lib/data/khach-hang-store";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { SearchableCustomerSelect } from "@/components/ui/SearchableCustomerSelect";
import { type PhieuDatNccLineItem, type PhieuDatNccPhuLieu, type TrangThaiPhieuDatNcc } from "@/lib/data/phieu-dat-ncc";
import { useVatTuDatSanXuat } from "@/lib/data/vat-tu-dat-san-xuat-store";
import { uploadProductFile } from "@/lib/product-upload";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { TheoDoiTienDo } from "./theo-doi-tien-do";
import { DanhSachDonHang } from "./danh-sach-don-hang";
import { MaterialThumbnail } from "./material-thumbnail";
import { CaiDatNhomZaloModal, ChuyenTiepZaloModal } from "./chuyen-tiep-zalo-modal";
import {
  loadKhoPhuLieuLightweight,
  PL_IMAGES_KEY as SHARED_PL_IMAGES_KEY,
  writeCachedAccessoryInventory,
} from "@/lib/kho-phu-lieu-sync";
import {
  buildKhoPhuLieuUpdatePayload,
  parseAccessoryNote,
  reconcileBoAndNutWithKhoVai,
  resolvePreferredAccessoryImage,
} from "../kho-phu-lieu/accessory-utils";
import { resolveBoCoCatalogImage } from "@/lib/data/bo-co-images";
import {
  BO_SOC_ORDER_PREFILL_STORAGE_KEY,
  isStripedBoMaterial,
  type BoSocOrderPrefill,
} from "@/lib/bo-soc-builder";
import { BoSocCreatorModal, type BoSocCreateSubmitPayload } from "./BoSocCreatorModal";
import { getFabricSwatchImage, isMismatchedLegacySwatch } from "@/lib/fabric-swatches";
import { getAllInventory, syncInventoryWithSupabase } from "@/lib/inventory-engine";
import {
  EMPTY_ZALO_GROUP_CONFIG,
  extractLenhCatIdFromOrder,
  fetchZaloGroupConfigFromSupabase,
  type ZaloNccGroupConfig,
} from "@/lib/zalo-ncc-share";
import {
  PHIEU_DAT_STATUS_COLORS,
  buildAccessoryVisualLookup,
  computeSupplierDebtReconciliation,
  formatOrderMaterialShortLabel,
  formatSupplierOptionLabel,
  getDeliveryDeadlineInfo,
  getNormalizedOrderItems,
  getOrderBoSummary,
  getOrderBuyAmount,
  getOrderLenhCatDetail,
  getTodayIsoDate,
  isInternalMiminOrder,
  resolveOrderItemAccessoryVisual,
  type SupplierDashboardPeriod,
  type SupplierPaymentVoucherLite,
} from "./phieu-dat-ncc-utils";
import { SupplierDashboardHeader } from "./SupplierDashboardHeader";
import { SupplierDebtReconciliationTab } from "./SupplierDebtReconciliationTab";
import { SupplierNewOrderPopup } from "./SupplierNewOrderPopup";
import { PhieuDatPrintPreviewModal } from "./PhieuDatPrintPreviewModal";

const today = getTodayIsoDate();
const deliveryDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

const customFields: FieldDef[] = [
  { name: "maMau", label: "Mã mẫu", type: "text", required: true },
  { name: "tenMau", label: "Tên mẫu vật tư", type: "text", required: true },
  {
    name: "loai",
    label: "Phân loại",
    type: "select",
    required: true,
    options: ["Bo cổ", "Bo cổ sọc", "Nút", "Phụ liệu", "Kho vải", "Khác"].map((value) => ({ value, label: value })),
  },
  { name: "mauSac", label: "Màu sắc", type: "text", required: true },
  { name: "quyCach", label: "Quy cách kỹ thuật", type: "text" },
  {
    name: "donVi",
    label: "Đơn vị",
    type: "select",
    required: true,
    options: ["bộ", "cái", "kg", "sp", "mét", "cuộn"].map((value) => ({ value, label: value })),
  },
  { name: "giaMuaThamKhao", label: "Giá mua tham khảo", type: "number", min: 0 },
  { name: "giaBanDeXuat", label: "Giá bán đề xuất", type: "number", min: 0 },
  { name: "hinhAnh", label: "Hình vật tư", type: "image" },
];

const num = (value: string | number) => Math.max(0, Number(value) || 0);
const safe = (value: string) =>
  value.replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char] || char);

type MucDichDatHang = "customer" | "internal";
export type MaterialCategory = "all" | "bo_co" | "nut" | "phu_lieu" | "kho_vai";

export interface UnifiedMaterialItem {
  id: string;
  maMau: string;
  tenMau: string;
  loai: string;
  category: "bo_co" | "nut" | "phu_lieu" | "kho_vai";
  mauSac: string;
  quyCach: string;
  donVi: string;
  maNccMacDinh: string;
  giaMuaThamKhao: number;
  giaBanDeXuat: number;
  soLuongToiThieu: number;
  hinhAnh: string;
  trangThai: "Đang dùng" | "Tạm ngưng";
  tonKho?: number;
}

const PL_IMAGES_KEY = "mimin_kho_phuLieu_images";
const PL_INVENTORY_KEY = "mimin_kho_phuLieu_custom";

const parseSharedGhiChu = (ghiChu: string | null | undefined): { note: string; imageUrl: string } => {
  if (!ghiChu) return { note: "", imageUrl: "" };
  let current = ghiChu;
  let finalNote = ghiChu;
  let finalImage = "";

  for (let i = 0; i < 10; i++) {
    try {
      const parsed = JSON.parse(current);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        if (typeof parsed.imageUrl === "string" && parsed.imageUrl && !finalImage) {
          finalImage = parsed.imageUrl;
        }
        if (typeof parsed.note === "string") {
          current = parsed.note;
          finalNote = parsed.note;
        } else {
          finalNote = "";
          break;
        }
      } else if (typeof parsed === "string") {
        current = parsed;
        finalNote = parsed;
      } else {
        break;
      }
    } catch {
      finalNote = current;
      break;
    }
  }
  return { note: finalNote === ghiChu ? ghiChu : finalNote, imageUrl: finalImage };
};

const readSharedNote = (ghiChu: string | null | undefined): string => parseSharedGhiChu(ghiChu).note;

// Danh mục phụ liệu may mặc mở rộng
const EXTRA_PHU_LIEU: UnifiedMaterialItem[] = [
  {
    id: "PL-NHAN-CO",
    maMau: "NHAN-CO",
    tenMau: "Nhãn dệt cổ áo MIMIN",
    loai: "Nhãn mác",
    category: "phu_lieu",
    mauSac: "Trắng chữ đen",
    quyCach: "Kích thước 3x5cm, dệt sợi satin mềm mại",
    donVi: "cái",
    maNccMacDinh: "",
    giaMuaThamKhao: 800,
    giaBanDeXuat: 1200,
    soLuongToiThieu: 1000,
    hinhAnh: "",
    trangThai: "Đang dùng",
  },
  {
    id: "PL-NHAN-SIZE",
    maMau: "NHAN-SIZE",
    tenMau: "Bộ Nhãn size dệt (S, M, L, XL, 2XL)",
    loai: "Nhãn mác",
    category: "phu_lieu",
    mauSac: "Trắng chữ đen",
    quyCach: "Nhãn gập đôi 1.2x3cm",
    donVi: "cái",
    maNccMacDinh: "",
    giaMuaThamKhao: 400,
    giaBanDeXuat: 600,
    soLuongToiThieu: 1000,
    hinhAnh: "",
    trangThai: "Đang dùng",
  },
  {
    id: "PL-DAY-DET-CO",
    maMau: "DAY-DET-CO",
    tenMau: "Dây dệt xương cá viền cổ áo",
    loai: "Dây dệt",
    category: "phu_lieu",
    mauSac: "Các màu",
    quyCach: "Bản rộng 1.2cm, dệt xương cá 100% cotton",
    donVi: "cuộn",
    maNccMacDinh: "",
    giaMuaThamKhao: 35000,
    giaBanDeXuat: 45000,
    soLuongToiThieu: 10,
    hinhAnh: "",
    trangThai: "Đang dùng",
  },
  {
    id: "PL-CHI-MAY",
    maMau: "CHI-MAY",
    tenMau: "Chỉ may công nghiệp chất lượng cao",
    loai: "Chỉ may",
    category: "phu_lieu",
    mauSac: "Các màu theo vải",
    quyCach: "Sợi 40/2, 5000m/cuộn, chống đứt sợi",
    donVi: "cuộn",
    maNccMacDinh: "",
    giaMuaThamKhao: 18000,
    giaBanDeXuat: 24000,
    soLuongToiThieu: 20,
    hinhAnh: "",
    trangThai: "Đang dùng",
  },
  {
    id: "PL-KEO-DUNG",
    maMau: "KEO-DUNG",
    tenMau: "Keo dựng ép cổ áo & trụ áo",
    loai: "Keo ép",
    category: "phu_lieu",
    mauSac: "Trắng / Đen",
    quyCach: "Khổ 1m, keo mịn bám dính chắc sau ép nhiệt",
    donVi: "mét",
    maNccMacDinh: "",
    giaMuaThamKhao: 12000,
    giaBanDeXuat: 16000,
    soLuongToiThieu: 50,
    hinhAnh: "",
    trangThai: "Đang dùng",
  },
  {
    id: "PL-TUI-OPP",
    maMau: "TUI-OPP",
    tenMau: "Túi dán OPP đóng gói sản phẩm",
    loai: "Bao bì",
    category: "phu_lieu",
    mauSac: "Trong suốt",
    quyCach: "Kích thước 26x35cm + 4cm băng keo dán",
    donVi: "cái",
    maNccMacDinh: "",
    giaMuaThamKhao: 500,
    giaBanDeXuat: 750,
    soLuongToiThieu: 1000,
    hinhAnh: "",
    trangThai: "Đang dùng",
  },
];

export default function PhieuDatNccPhuLieuPage() {
  const { user } = useSession();
  const { workspaces } = useWorkspace();
  const isAccessorySupplier = isAccessorySupplierRole(user?.role);
  const { list: nccList } = useNhaCungCap();
  const { list: khachHangList } = useKhachHang();
  const { dsLenhCat } = useLenhCat();
  const { list: catalogMaterials, themMau } = useVatTuDatSanXuat();
  const { orders, saveOrder, updateStatus } = usePhieuDatNcc();

  const [activeTab, setActiveTab] = useState<"create" | "list" | "progress" | "reconcile">(() =>
    isAccessorySupplierRole(user?.role) ? "list" : "create"
  );
  useEffect(() => {
    if (isAccessorySupplier && activeTab === "create") {
      setActiveTab("list");
    }
  }, [isAccessorySupplier, activeTab]);
  const [supplierPeriod, setSupplierPeriod] = useState<SupplierDashboardPeriod>("all");
  const [supplierStatusFilter, setSupplierStatusFilter] = useState<{ status: string; seq: number } | null>(null);
  const [supplierDetailOrderId, setSupplierDetailOrderId] = useState<string | null>(null);
  const [supplierDefectOrderId, setSupplierDefectOrderId] = useState<string | null>(null);
  const [reconcileNccCode, setReconcileNccCode] = useState<string>("");
  const [nccPaymentVouchers, setNccPaymentVouchers] = useState<SupplierPaymentVoucherLite[]>([]);
  const [showNewOrderPopup, setShowNewOrderPopup] = useState(false);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [lastSavedSummary, setLastSavedSummary] = useState<{
    maPhieu: string;
    tenNcc: string;
    purposeLabel: string;
  } | null>(null);
  const [orderPurpose, setOrderPurpose] = useState<MucDichDatHang>("customer");
  const [categoryFilter, setCategoryFilter] = useState<MaterialCategory>("all");
  const [boStyleFilter, setBoStyleFilter] = useState<"all" | "tron" | "soc">("all");
  const [search, setSearch] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const [showBoSocModal, setShowBoSocModal] = useState(false);
  const [boSocPrefill, setBoSocPrefill] = useState<Partial<BoSocOrderPrefill> | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [orderItems, setOrderItems] = useState<PhieuDatNccLineItem[]>([]);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [warehouseMaterials, setWarehouseMaterials] = useState<KhoVai[]>(KHO_VAT_TU);
  const [liveKhoVaiList, setLiveKhoVaiList] = useState<KhoVai[]>(KHO_VAI);
  const [zoomMaterialImg, setZoomMaterialImg] = useState<{ url: string; caption: string } | null>(null);
  const [quickPrintPreview, setQuickPrintPreview] = useState<{
    order: PhieuDatNccPhuLieu;
    target: "ncc" | "customer";
  } | null>(null);
  const [editingOrderMeta, setEditingOrderMeta] = useState<{
    id: string;
    trangThai: TrangThaiPhieuDatNcc;
    createdAt: string;
    createdBy?: string;
    lenhCatId?: string;
    lenhCatIds?: string[];
    lenhCatBreakdowns?: PhieuDatNccPhuLieu["lenhCatBreakdowns"];
    tenSanPhamLC?: string;
    maSanPhamLC?: string;
    hanHoanThanhLC?: string;
    zaloSentAt?: string;
    zaloSentBy?: string;
    zaloGroupLink?: string;
  } | null>(null);
  const [zaloConfig, setZaloConfig] = useState<ZaloNccGroupConfig>(EMPTY_ZALO_GROUP_CONFIG);
  const [zaloShareOrder, setZaloShareOrder] = useState<PhieuDatNccPhuLieu | null>(null);
  const [zaloBatchSourceIds, setZaloBatchSourceIds] = useState<string[]>([]);
  const [showZaloSettings, setShowZaloSettings] = useState(false);
  const [highlightedMaPhieu, setHighlightedMaPhieu] = useState("");
  const [expandedRecentIds, setExpandedRecentIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetchZaloGroupConfigFromSupabase().then(setZaloConfig).catch(() => {});
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      const hl = params.get("highlight") || "";
      if (hl) setHighlightedMaPhieu(hl);
      if (params.get("datBoSoc") === "1") {
        try {
          const rawPrefill = window.localStorage.getItem(BO_SOC_ORDER_PREFILL_STORAGE_KEY);
          if (rawPrefill) {
            const parsed = JSON.parse(rawPrefill) as Partial<BoSocOrderPrefill>;
            window.localStorage.removeItem(BO_SOC_ORDER_PREFILL_STORAGE_KEY);
            setOrderPurpose("internal");
            setActiveTab("create");
            setIsComposerOpen(true);
            setBoSocPrefill(parsed);
            setShowBoSocModal(true);
          }
        } catch {
          /* ignore invalid prefill */
        }
      } else if (tabParam === "list" || hl) {
        setActiveTab("list");
      }
    }
  }, []);

  const highlightedOrder = useMemo(
    () => (highlightedMaPhieu ? orders.find((o) => o.maPhieu === highlightedMaPhieu) || null : null),
    [highlightedMaPhieu, orders]
  );

  const handleMarkZaloSent = async (targetOrder: PhieuDatNccPhuLieu, sentLink: string) => {
    const sentAt = new Date().toISOString();
    const sentBy = user?.name || targetOrder.nguoiTao || "Hồ Minh Sang";

    if (zaloBatchSourceIds.length > 0) {
      const sourceOrders = orders.filter((o) => zaloBatchSourceIds.includes(o.id));
      for (const src of sourceOrders) {
        await saveOrder({
          ...src,
          zaloSentAt: sentAt,
          zaloSentBy: sentBy,
          zaloGroupLink: sentLink,
        });
      }
      setZaloShareOrder({
        ...targetOrder,
        zaloSentAt: sentAt,
        zaloSentBy: sentBy,
        zaloGroupLink: sentLink,
      });
      return;
    }

    const updated: PhieuDatNccPhuLieu = {
      ...targetOrder,
      zaloSentAt: sentAt,
      zaloSentBy: sentBy,
      zaloGroupLink: sentLink,
    };
    await saveOrder(updated);
    setZaloShareOrder(updated);
  };

  const buildFreshFormState = (purpose: MucDichDatHang = "customer") => {
    const todayStr = getTodayIsoDate();
    return {
      maPhieu: `PO-${todayStr.replaceAll("-", "")}-${String(Date.now()).slice(-4)}`,
      ngayDat: todayStr,
      ngayGiao: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      maKhachHang: "",
      maNcc: "",
      soLuong: "1000",
      donGiaMua: "0",
      donGiaBan: "0",
      phiVanChuyen: "0",
      chiPhiKhac: "0",
      thueVat: "10",
      quyCach: "",
      diaChiGiao: purpose === "internal" ? "Kho phụ liệu MIMIN" : "",
      ghiChu: "",
      giaoThangKhach: purpose === "customer",
    };
  };

  const [form, setForm] = useState(() => buildFreshFormState("customer"));

  useEffect(() => {
    let mounted = true;

    const loadCachedMaterials = () => {
      try {
        const cachedRaw = localStorage.getItem(PL_INVENTORY_KEY);
        const imageRaw = localStorage.getItem(PL_IMAGES_KEY);
        const cached = cachedRaw ? (JSON.parse(cachedRaw) as unknown) : null;
        const images = imageRaw ? (JSON.parse(imageRaw) as unknown) : null;
        const imageMap = images && typeof images === "object" ? (images as Record<string, unknown>) : {};
        if (Array.isArray(cached) && cached.length > 0) {
          setWarehouseMaterials(
            (cached as KhoVai[]).map((item) => {
              const rawImg =
                typeof imageMap[item.maVT] === "string" ? String(imageMap[item.maVT]) : item.hinhAnh;
              const officialBoImg = resolveBoCoCatalogImage({
                maVT: item.maVT,
                tenVT: item.tenVT,
                loai: item.loai,
                mauSac: item.mauSac,
              });
              return {
                ...item,
                hinhAnh: resolvePreferredAccessoryImage({
                  candidateUrl: rawImg,
                  officialBoImg,
                  fallbackUrl: item.hinhAnh,
                }),
              };
            })
          );
        }
      } catch {}
    };

    const loadRemoteMaterials = async () => {
      try {
        // 1. Tải Kho Vải sống để đồng bộ ảnh swatch/upload của vải & đối chiếu BO-/NUT-
        if (isSupabaseEnabled && supabase) {
          await syncInventoryWithSupabase();
        }
        let vaiCustomImages: Record<string, string> = {};
        try {
          const rawVaiImgs = localStorage.getItem("mimin_kho_vai_images");
          if (rawVaiImgs) vaiCustomImages = JSON.parse(rawVaiImgs) || {};
        } catch {}
        const syncedVai = getAllInventory();
        const vaiSource = syncedVai.length > 0 ? syncedVai : KHO_VAI;
        const hydratedVai = vaiSource.map((v) => {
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
          return { ...v, hinhAnh: resolvedImg };
        });
        if (mounted) setLiveKhoVaiList(hydratedVai);

        const vaiImageBySku = new Map<string, string>();
        for (const v of hydratedVai) {
          if (v.maVT && v.hinhAnh) vaiImageBySku.set(v.maVT.trim().toUpperCase(), v.hinhAnh);
        }

        // 2. Tải Kho Phụ Liệu nhẹ theo batch + đối chiếu đúng Bo cổ của Kho Vải Thành Phẩm
        const { items: rawLoadedPl } = await loadKhoPhuLieuLightweight(KHO_VAT_TU);
        const loadedPl =
          hydratedVai.length > 0
            ? reconcileBoAndNutWithKhoVai({
                currentInventory: rawLoadedPl,
                standardCatalog: KHO_VAT_TU,
                fabrics: hydratedVai.map((v) => ({
                  sku: v.maVT,
                  ten_vt: v.tenVT,
                  mau_sac: v.mauSac,
                  ghi_chu: v.ghiChu,
                  hinh_anh: v.hinhAnh,
                })),
              }).nextInventory
            : rawLoadedPl;
        const plBySku = new Map<string, KhoVai>();
        let cachedImgMap: Record<string, string> = {};
        try {
          const rawImg = localStorage.getItem(PL_IMAGES_KEY);
          if (rawImg) cachedImgMap = JSON.parse(rawImg) || {};
        } catch {}

        for (const item of loadedPl) {
          const skuKey = item.maVT.trim().toUpperCase();
          const colorHint = item.mauSac || item.tenVT;
          const vaiNumMatch = skuKey.match(/^(?:BO|NUT)-(\d{2})$/);
          const pairedVaiImg = vaiNumMatch ? vaiImageBySku.get(`VAI-${vaiNumMatch[1]}`) : undefined;
          const officialBoImg = resolveBoCoCatalogImage({
            maVT: item.maVT,
            tenVT: item.tenVT,
            loai: item.loai,
            mauSac: item.mauSac,
          });
          let img =
            resolvePreferredAccessoryImage({
              candidateUrl: cachedImgMap[item.maVT] || cachedImgMap[skuKey] || item.hinhAnh || "",
              officialBoImg,
            }) || "";
          if (img && isMismatchedLegacySwatch(img, colorHint, item.maVT)) img = "";
          if (!img && (skuKey.startsWith("BO-") || skuKey.startsWith("NUT-"))) {
            const fallbackBo = KHO_VAT_TU.find((x) => x.maVT.toUpperCase() === skuKey);
            img =
              officialBoImg ||
              pairedVaiImg ||
              fallbackBo?.hinhAnh ||
              getFabricSwatchImage(colorHint, item.maVT);
          }
          plBySku.set(skuKey, { ...item, hinhAnh: img });
        }

        if (mounted && plBySku.size > 0) {
          setWarehouseMaterials(Array.from(plBySku.values()));
        }

        if (isSupabaseEnabled && supabase) {
          const skus = Array.from(plBySku.values()).map((x) => x.maVT);
          const chunks: string[][] = [];
          for (let i = 0; i < skus.length; i += 40) chunks.push(skus.slice(i, i + 40));
          let idx = 0;
          const freshImages: Record<string, string> = { ...cachedImgMap };
          await Promise.all(
            Array.from({ length: Math.min(4, chunks.length) }, async () => {
              while (idx < chunks.length) {
                if (!mounted) return;
                const batch = chunks[idx++];
                try {
                  const { data: noteRows, error: noteErr } = await supabase!
                    .from("kho")
                    .select("sku, ghi_chu")
                    .in("sku", batch);
                  if (!noteErr && Array.isArray(noteRows)) {
                    for (const nr of noteRows as { sku?: string | null; ghi_chu?: string | null }[]) {
                      const rawSku = String(nr.sku || "").trim();
                      const skuKey = rawSku.toUpperCase();
                      const cur = plBySku.get(skuKey);
                      if (!cur) continue;
                      const { imageUrl, note } = parseAccessoryNote(nr.ghi_chu);
                      const colorHint = cur.mauSac || cur.tenVT;
                      const vaiNumMatch = skuKey.match(/^(?:BO|NUT)-(\d{2})$/);
                      const pairedVaiImg = vaiNumMatch ? vaiImageBySku.get(`VAI-${vaiNumMatch[1]}`) : undefined;
                      const officialBoImg = resolveBoCoCatalogImage({
                        maVT: rawSku,
                        tenVT: cur.tenVT,
                        loai: cur.loai,
                        mauSac: cur.mauSac,
                      });
                      const preferredImg = resolvePreferredAccessoryImage({
                        candidateUrl: imageUrl,
                        officialBoImg,
                      });
                      let resolvedImg = "";
                      if (preferredImg && !isMismatchedLegacySwatch(preferredImg, colorHint, rawSku)) {
                        resolvedImg = preferredImg;
                      } else if (skuKey.startsWith("BO-") || skuKey.startsWith("NUT-")) {
                        const cand = pairedVaiImg || cur.hinhAnh || "";
                        resolvedImg =
                          officialBoImg ||
                          (cand && !isMismatchedLegacySwatch(cand, colorHint, rawSku)
                            ? cand
                            : getFabricSwatchImage(colorHint, rawSku));
                      } else {
                        resolvedImg = cur.hinhAnh || "";
                      }
                      plBySku.set(skuKey, { ...cur, ghiChu: note || cur.ghiChu, hinhAnh: resolvedImg });
                      if (resolvedImg && !resolvedImg.startsWith("data:")) {
                        freshImages[rawSku] = resolvedImg;
                        freshImages[skuKey] = resolvedImg;
                      }
                    }
                  }
                } catch {}
              }
            })
          );
          try {
            localStorage.setItem(SHARED_PL_IMAGES_KEY, JSON.stringify(freshImages));
          } catch {}
          if (mounted && plBySku.size > 0) {
            setWarehouseMaterials(Array.from(plBySku.values()));
          }
        }
      } catch {}
    };

    loadCachedMaterials();
    void loadRemoteMaterials();
    return () => {
      mounted = false;
    };
  }, []);

  // Tổng hợp toàn bộ danh sách vật tư đa dạng: Bo cổ, Nút, Phụ liệu, Kho vải, Mẫu catalog
  const allMaterials = useMemo<UnifiedMaterialItem[]>(() => {
    const list: UnifiedMaterialItem[] = [];
    const seenCodes = new Set<string>();

    // 1. Kho Bo Cổ & Nút & Phụ Liệu (KHO_VAT_TU)
    warehouseMaterials.forEach((item) => {
      const code = item.maVT.toUpperCase();
      if (seenCodes.has(code)) return;
      seenCodes.add(code);

      let cat: UnifiedMaterialItem["category"] = "phu_lieu";
      const loaiLower = (item.loai || "").toLowerCase();
      if (loaiLower.includes("bo") || code.startsWith("BO-") || code.startsWith("BT-")) {
        cat = "bo_co";
      } else if (loaiLower.includes("nút") || loaiLower.includes("nut") || code.startsWith("NUT-") || code.startsWith("N-")) {
        cat = "nut";
      }

      list.push({
        id: `KHO-${item.maVT}`,
        maMau: item.maVT,
        tenMau: item.tenChuan || item.tenVT,
        loai: item.loai || (cat === "bo_co" ? "Bo cổ" : cat === "nut" ? "Nút" : "Phụ liệu"),
        category: cat,
        mauSac: item.mauChuan || item.mauSac || "",
        quyCach: readSharedNote(item.ghiChu) || (cat === "bo_co" ? "Bo cổ dệt theo vải chuẩn" : cat === "nut" ? "Nút áo đồng màu vải" : "Phụ liệu đóng gói / may"),
        donVi: item.dvt || (cat === "bo_co" || cat === "nut" ? "bộ" : "sp"),
        maNccMacDinh: "",
        giaMuaThamKhao: item.donGia || (cat === "bo_co" ? 6000 : cat === "nut" ? 1500 : 700),
        giaBanDeXuat: Math.ceil(((item.donGia || 6000) * 1.35) / 500) * 500,
        soLuongToiThieu: 1,
        hinhAnh: item.hinhAnh || "",
        trangThai: "Đang dùng",
        tonKho: item.tonKho || 0,
      });
    });

    // 2. Danh mục Phụ liệu may mặc mở rộng
    EXTRA_PHU_LIEU.forEach((item) => {
      const code = item.maMau.toUpperCase();
      if (!seenCodes.has(code)) {
        seenCodes.add(code);
        list.push(item);
      }
    });

    // 3. Kho Vải (live Kho Vải + swatch chuẩn)
    liveKhoVaiList.forEach((item) => {
      const code = (item.maMoi || item.maVT).toUpperCase();
      if (seenCodes.has(code)) return;
      seenCodes.add(code);

      const resolvedVaiImg =
        item.hinhAnh || getFabricSwatchImage(item.mauChuan || item.mauSac || item.tenVT, item.maVT);

      list.push({
        id: `VAI-${item.maVT}`,
        maMau: item.maMoi || item.maVT,
        tenMau: item.tenChuan || item.tenVT,
        loai: item.loai || "Vải thành phẩm",
        category: "kho_vai",
        mauSac: item.mauChuan || item.mauSac || "",
        quyCach: item.ghiChu || "Vải chính khổ 1m8, định lượng chuẩn",
        donVi: item.dvt || "kg",
        maNccMacDinh: "",
        giaMuaThamKhao: item.donGia || 75000,
        giaBanDeXuat: Math.ceil(((item.donGia || 75000) * 1.25) / 1000) * 1000,
        soLuongToiThieu: 10,
        hinhAnh: resolvedVaiImg,
        trangThai: "Đang dùng",
        tonKho: item.tonKho || 0,
      });
    });

    // 4. Mẫu từ Catalog Vật Tư Đặt Sản Xuất
    catalogMaterials.forEach((item) => {
      const code = item.maMau.toUpperCase();
      if (seenCodes.has(code)) return;
      seenCodes.add(code);

      const loaiLower = (item.loai || "").toLowerCase();
      let cat: UnifiedMaterialItem["category"] = "phu_lieu";
      if (loaiLower.includes("bo") || code.startsWith("BO-")) cat = "bo_co";
      else if (loaiLower.includes("nút") || loaiLower.includes("nut")) cat = "nut";
      else if (loaiLower.includes("vải") || loaiLower.includes("vai")) cat = "kho_vai";

      list.push({
        id: item.id,
        maMau: item.maMau,
        tenMau: item.tenMau,
        loai: item.loai,
        category: cat,
        mauSac: item.mauSac,
        quyCach: item.quyCach,
        donVi: item.donVi,
        maNccMacDinh: item.maNccMacDinh,
        giaMuaThamKhao: item.giaMuaThamKhao,
        giaBanDeXuat: item.giaBanDeXuat,
        soLuongToiThieu: item.soLuongToiThieu,
        hinhAnh: item.hinhAnh || "",
        trangThai: item.trangThai,
      });
    });

    return list;
  }, [warehouseMaterials, liveKhoVaiList, catalogMaterials]);

  const warehouseVisualLookup = useMemo(() => {
    const combined = [...warehouseMaterials, ...liveKhoVaiList];
    const map = buildAccessoryVisualLookup(combined);
    for (const item of allMaterials) {
      const skuUpper = item.maMau.trim().toUpperCase();
      if (skuUpper && item.hinhAnh) {
        const cur = map.get(skuUpper);
        map.set(skuUpper, {
          sku: item.maMau,
          tenVT: item.tenMau,
          mauSac: item.mauSac || cur?.mauSac || "",
          loai: item.loai || cur?.loai || "",
          hinhAnh: item.hinhAnh || cur?.hinhAnh || "",
          category: item.category,
        });
      }
    }
    return map;
  }, [warehouseMaterials, liveKhoVaiList, allMaterials]);

  // Bộ lọc theo Tab danh mục, Bo trơn vs Bo sọc & Ô tìm kiếm
  const boStyleCounts = useMemo(() => {
    const boItems = allMaterials.filter(
      (item) => item.trangThai === "Đang dùng" && item.category === "bo_co"
    );
    const soc = boItems.filter((item) => isStripedBoMaterial(item)).length;
    return { total: boItems.length, soc, tron: boItems.length - soc };
  }, [allMaterials]);

  const boColorPresets = useMemo(() => {
    const names = [...warehouseMaterials, ...liveKhoVaiList]
      .filter((x) => x.mauChuan || x.mauSac)
      .map((x) => String(x.mauChuan || x.mauSac || "").trim())
      .filter(Boolean);
    return Array.from(new Set(names)).slice(0, 12);
  }, [warehouseMaterials, liveKhoVaiList]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase("vi");
    return allMaterials
      .filter((item) => {
        if (item.trangThai !== "Đang dùng") return false;
        if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
        if (categoryFilter === "bo_co" && boStyleFilter !== "all") {
          const isSoc = isStripedBoMaterial(item);
          if (boStyleFilter === "soc" && !isSoc) return false;
          if (boStyleFilter === "tron" && isSoc) return false;
        }
        if (keyword) {
          const match = [item.maMau, item.tenMau, item.loai, item.mauSac, item.quyCach].some((v) =>
            v?.toLocaleLowerCase("vi").includes(keyword)
          );
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Ưu tiên đưa Bo Sọc lên đầu khi đang xem Bo cổ để dễ chọn cùng với 36 mẫu Bo trơn
        const aSoc = a.category === "bo_co" && isStripedBoMaterial(a) ? 1 : 0;
        const bSoc = b.category === "bo_co" && isStripedBoMaterial(b) ? 1 : 0;
        return bSoc - aSoc;
      })
      .slice(0, 200);
  }, [allMaterials, categoryFilter, boStyleFilter, search]);

  const selected = allMaterials.find((item) => item.id === selectedId) || null;

  const update = (name: keyof typeof form, value: string | boolean) => {
    setForm((current) => ({ ...current, [name]: value }));
    if (typeof value === "string" && selected && (name === "soLuong" || name === "donGiaMua" || name === "donGiaBan")) {
      setOrderItems((current) =>
        current.map((item) => (item.maVatTu === selected.maMau ? { ...item, [name]: num(value) } : item))
      );
    }
  };

  const totals = useMemo(() => {
    const tienMua = orderItems.reduce((sum, item) => sum + item.soLuong * item.donGiaMua, 0);
    const doanhThu = orderItems.reduce((sum, item) => sum + item.soLuong * item.donGiaBan, 0);
    const giaVon = tienMua + num(form.phiVanChuyen) + num(form.chiPhiKhac);
    const loiNhuan = orderPurpose === "internal" ? 0 : doanhThu - giaVon;
    const vatDauRa = orderPurpose === "internal" ? 0 : (doanhThu * num(form.thueVat)) / 100;
    return {
      tienMua,
      doanhThu,
      giaVon,
      loiNhuan,
      vatDauRa,
      tongHoaDon: doanhThu + vatDauRa,
      bienLoiNhuan: doanhThu > 0 ? (loiNhuan / doanhThu) * 100 : 0,
    };
  }, [form.chiPhiKhac, form.phiVanChuyen, form.thueVat, orderItems, orderPurpose]);

  const selectMaterial = (item: UnifiedMaterialItem) => {
    const existing = orderItems.find((line) => line.maVatTu === item.maMau);
    setSelectedId(item.id);

    // Thêm vào danh sách mặt hàng nếu chưa có
    if (!existing) {
      setOrderItems((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          maVatTu: item.maMau,
          tenVatTu: item.tenMau,
          mauSac: item.mauSac,
          quyCach: item.quyCach,
          donVi: item.donVi,
          soLuong: item.category === "kho_vai" ? 50 : Math.max(1, item.soLuongToiThieu || 100),
          donGiaMua: item.giaMuaThamKhao,
          donGiaBan: item.giaBanDeXuat,
          hinhAnh: item.hinhAnh,
        },
      ]);
    }

    setForm((current) => ({
      ...current,
      soLuong: String(existing?.soLuong || (item.category === "kho_vai" ? 50 : Math.max(1, item.soLuongToiThieu || 100))),
      donGiaMua: String(existing?.donGiaMua ?? item.giaMuaThamKhao),
      donGiaBan: String(existing?.donGiaBan ?? item.giaBanDeXuat),
      maNcc: item.maNccMacDinh || current.maNcc,
      quyCach: item.quyCach || current.quyCach,
    }));
  };

  const switchPurpose = (purpose: MucDichDatHang) => {
    setOrderPurpose(purpose);
    setSelectedId("");
    setOrderItems([]);
    setForm((current) => ({
      ...current,
      maKhachHang: purpose === "internal" ? "" : current.maKhachHang,
      donGiaMua: "0",
      donGiaBan: "0",
      giaoThangKhach: purpose === "customer",
      diaChiGiao: purpose === "internal" ? "Kho phụ liệu MIMIN" : current.diaChiGiao,
    }));
  };

  const updateLine = (id: string, field: "soLuong" | "donGiaMua" | "donGiaBan", value: string) => {
    setOrderItems((current) => current.map((item) => (item.id === id ? { ...item, [field]: num(value) } : item)));
    const active = orderItems.find((item) => item.id === id);
    if (active?.maVatTu === selected?.maMau) setForm((current) => ({ ...current, [field]: value }));
  };

  const removeLine = (id: string) => setOrderItems((current) => current.filter((item) => item.id !== id));

  const addCustom = async (values: Record<string, string>) => {
    const loaiRaw = (values.loai || "").trim();
    const loaiLower = loaiRaw.toLowerCase();
    const resolvedCat: UnifiedMaterialItem["category"] = loaiLower.includes("bo")
      ? "bo_co"
      : loaiLower.includes("nút") || loaiLower.includes("nut")
        ? "nut"
        : loaiLower.includes("vải") || loaiLower.includes("vai")
          ? "kho_vai"
          : "phu_lieu";

    const item = await themMau({
      maMau: values.maMau.trim().toUpperCase(),
      tenMau: values.tenMau.trim(),
      loai: loaiRaw,
      mauSac: values.mauSac.trim(),
      quyCach: values.quyCach?.trim() || "",
      donVi: values.donVi,
      maNccMacDinh: form.maNcc,
      giaMuaThamKhao: num(values.giaMuaThamKhao),
      giaBanDeXuat: num(values.giaBanDeXuat),
      soLuongToiThieu: 0,
      thoiGianSanXuat: 0,
      maKhachHangSoHuu: "",
      hinhAnh: values.hinhAnh || "",
      dungChung: true,
      trangThai: "Đang dùng",
    });
    selectMaterial({
      id: item.id,
      maMau: item.maMau,
      tenMau: item.tenMau,
      loai: item.loai,
      category: resolvedCat,
      mauSac: item.mauSac,
      quyCach: item.quyCach,
      donVi: item.donVi,
      maNccMacDinh: item.maNccMacDinh,
      giaMuaThamKhao: item.giaMuaThamKhao,
      giaBanDeXuat: item.giaBanDeXuat,
      soLuongToiThieu: item.soLuongToiThieu,
      hinhAnh: item.hinhAnh,
      trangThai: item.trangThai,
    });
  };

  const handleCreateBoSoc = async (payload: BoSocCreateSubmitPayload) => {
    const { spec, soLuong, donGiaMua, donGiaBan, hinhAnh, saveToWarehouse } = payload;

    // 1. Lưu vào Danh mục Mẫu vật tư đặt sản xuất (Supabase + realtime)
    const createdCatalog = await themMau({
      maMau: spec.maMau,
      tenMau: spec.tenMau,
      loai: spec.loai,
      mauSac: spec.mauSac,
      quyCach: spec.quyCach,
      donVi: spec.donVi,
      maNccMacDinh: form.maNcc,
      giaMuaThamKhao: donGiaMua,
      giaBanDeXuat: donGiaBan,
      soLuongToiThieu: 1,
      thoiGianSanXuat: 7,
      maKhachHangSoHuu: "",
      hinhAnh,
      dungChung: true,
      trangThai: "Đang dùng",
    });

    // 2. Nếu tick lưu Kho Bo Cổ MIMIN: đăng ký SKU Bo Sọc vào Kho phụ liệu ngay (tồn = 0, khi giao sẽ tự cộng tồn)
    if (saveToWarehouse) {
      const khoRow: KhoVai = {
        maVT: spec.maMau,
        tenVT: spec.tenMau,
        loai: "Bo cổ",
        mauSac: spec.mauSac,
        dvt: spec.donVi,
        donGia: donGiaMua,
        tonKho: 0,
        tonToiThieu: 0,
        soCayNhap: 0,
        tonCay: 0,
        kho: "Kho phụ liệu",
        ghiChu: spec.quyCach,
        hinhAnh,
      };
      setWarehouseMaterials((prev) => {
        const next = [khoRow, ...prev.filter((x) => x.maVT.toUpperCase() !== spec.maMau)];
        writeCachedAccessoryInventory(next);
        return next;
      });
      if (isSupabaseEnabled && supabase) {
        await supabase
          .from("kho")
          .upsert(buildKhoPhuLieuUpdatePayload(khoRow, hinhAnh), { onConflict: "sku" })
          .then(({ error }) => {
            if (error) console.warn("[create-bo-soc] kho upsert warning:", error.message);
          });
      }
    }

    // 3. Tự động chuyển sang tab Bo cổ -> Bo sọc & nạp thẳng mặt hàng Bo Sọc vào đơn đang lập
    setCategoryFilter("bo_co");
    setBoStyleFilter("soc");
    setSelectedId(createdCatalog.id);
    setOrderItems((current) => [
      ...current.filter((x) => x.maVatTu.toUpperCase() !== spec.maMau),
      {
        id: crypto.randomUUID(),
        maVatTu: spec.maMau,
        tenVatTu: spec.tenMau,
        mauSac: spec.mauSac,
        quyCach: spec.quyCach,
        donVi: spec.donVi,
        soLuong,
        donGiaMua,
        donGiaBan: orderPurpose === "internal" ? 0 : donGiaBan,
        hinhAnh,
      },
    ]);
    setForm((current) => ({
      ...current,
      soLuong: String(soLuong),
      donGiaMua: String(donGiaMua),
      donGiaBan: orderPurpose === "internal" ? "0" : String(donGiaBan),
      quyCach: current.quyCach ? `${current.quyCach}\n${spec.quyCach}` : spec.quyCach,
    }));
    toast.success(`Đã tạo Bo Sọc ${spec.maMau} (${spec.tenMau}) & đưa vào đơn hàng.`);
  };

  const buildOrder = (trangThai: TrangThaiPhieuDatNcc): PhieuDatNccPhuLieu | null => {
    if (orderPurpose === "customer" && !form.maKhachHang) {
      toast.error("Vui lòng chọn khách hàng/xưởng may");
      return null;
    }
    if (!form.maNcc) {
      toast.error("Vui lòng chọn nhà cung cấp");
      return null;
    }
    if (orderItems.length === 0) {
      toast.error("Vui lòng chọn ít nhất một mẫu vật tư từ danh sách bên trái");
      return null;
    }
    if (orderItems.some((item) => item.soLuong <= 0)) {
      toast.error("Số lượng mỗi vật tư phải lớn hơn 0");
      return null;
    }
    const first = orderItems[0];
    const firstVis = resolveOrderItemAccessoryVisual(first, warehouseVisualLookup);
    const enrichedItems = orderItems.map((item) => {
      const vis = resolveOrderItemAccessoryVisual(item, warehouseVisualLookup);
      return {
        ...(orderPurpose === "internal" ? { ...item, donGiaBan: 0 } : item),
        mauSac: item.mauSac || vis.mauSac,
        hinhAnh: item.hinhAnh || vis.hinhAnh,
      };
    });
    return {
      id: editingOrderMeta?.id || crypto.randomUUID(),
      maPhieu: form.maPhieu,
      ngayDat: form.ngayDat,
      ngayGiao: form.ngayGiao,
      nguoiTao: user?.name || user?.email || "Hồ Minh Sang",
      maKhachHang: orderPurpose === "internal" ? "" : form.maKhachHang,
      maNcc: form.maNcc,
      ownerOrganizationId: "mimin",
      supplierOrganizationId: `ncc:${form.maNcc}`,
      customerOrganizationId: orderPurpose === "internal" || !form.maKhachHang ? undefined : `kh:${form.maKhachHang}`,
      maVatTu: first.maVatTu,
      tenVatTu: first.tenVatTu,
      mauSac: first.mauSac || firstVis.mauSac,
      quyCach: first.quyCach,
      donVi: first.donVi,
      soLuong: orderItems.reduce((sum, item) => sum + item.soLuong, 0),
      donGiaMua: first.donGiaMua,
      donGiaBan: orderPurpose === "internal" ? 0 : first.donGiaBan,
      phiVanChuyen: num(form.phiVanChuyen),
      chiPhiKhac: num(form.chiPhiKhac),
      thueVat: orderPurpose === "internal" ? 0 : num(form.thueVat),
      giaoThangKhach: orderPurpose === "customer" && form.giaoThangKhach,
      diaChiGiao: form.diaChiGiao || (orderPurpose === "internal" ? "Kho phụ liệu MIMIN" : ""),
      ghiChu: `${orderPurpose === "internal" ? "[Đặt cho MIMIN] " : "[Đặt theo đơn khách] "}${form.ghiChu}`,
      hinhAnh: files,
      items: enrichedItems,
      trangThai,
      createdAt: editingOrderMeta?.createdAt || new Date().toISOString(),
      ...(editingOrderMeta?.createdBy ? { createdBy: editingOrderMeta.createdBy } : {}),
      ...(editingOrderMeta?.lenhCatId ? { lenhCatId: editingOrderMeta.lenhCatId } : {}),
      ...(editingOrderMeta?.lenhCatIds?.length ? { lenhCatIds: editingOrderMeta.lenhCatIds } : {}),
      ...(editingOrderMeta?.lenhCatBreakdowns?.length
        ? { lenhCatBreakdowns: editingOrderMeta.lenhCatBreakdowns }
        : {}),
      ...(editingOrderMeta?.tenSanPhamLC ? { tenSanPhamLC: editingOrderMeta.tenSanPhamLC } : {}),
      ...(editingOrderMeta?.maSanPhamLC ? { maSanPhamLC: editingOrderMeta.maSanPhamLC } : {}),
      ...(editingOrderMeta?.hanHoanThanhLC ? { hanHoanThanhLC: editingOrderMeta.hanHoanThanhLC } : {}),
      ...(editingOrderMeta?.zaloSentAt ? { zaloSentAt: editingOrderMeta.zaloSentAt } : {}),
      ...(editingOrderMeta?.zaloSentBy ? { zaloSentBy: editingOrderMeta.zaloSentBy } : {}),
      ...(editingOrderMeta?.zaloGroupLink ? { zaloGroupLink: editingOrderMeta.zaloGroupLink } : {}),
    } as PhieuDatNccPhuLieu;
  };

  const startNewOrder = () => {
    setEditingOrderMeta(null);
    setOrderPurpose("customer");
    setCategoryFilter("all");
    setSearch("");
    setSelectedId("");
    setOrderItems([]);
    setFiles([]);
    setForm(buildFreshFormState("customer"));
    setLastSavedSummary(null);
    setIsComposerOpen(true);
    setActiveTab("create");
  };

  const resetAfterOrderSaved = (savedMaPhieu: string, tenNcc: string, purposeLabel: string, wasEditing: boolean) => {
    setEditingOrderMeta(null);
    setOrderPurpose("customer");
    setCategoryFilter("all");
    setSearch("");
    setSelectedId("");
    setOrderItems([]);
    setFiles([]);
    setForm(buildFreshFormState("customer"));
    setIsComposerOpen(false);
    setLastSavedSummary({ maPhieu: savedMaPhieu, tenNcc, purposeLabel });
    if (wasEditing) {
      setActiveTab("list");
    }
  };

  const saveDraft = async () => {
    const nextStatus = editingOrderMeta?.trangThai || "Nháp";
    const order = buildOrder(nextStatus);
    if (!order) return;
    const wasEditing = Boolean(editingOrderMeta);
    const ncc = nccList.find((item) => item.ma_ncc === order.maNcc || item.id === order.maNcc);
    await saveOrder(order);
    toast.success(
      wasEditing
        ? `Đã cập nhật thành công phiếu ${order.maPhieu}`
        : `Đã lưu hoàn tất đơn hàng ${order.maPhieu}`
    );
    resetAfterOrderSaved(
      order.maPhieu,
      ncc ? formatSupplierOptionLabel(ncc) : order.maNcc,
      isInternalMiminOrder(order) ? "Đặt cho công ty MIMIN (Nội bộ)" : "Đặt theo đơn khách / xưởng may",
      wasEditing
    );
  };

  const printOrder = async (target: "ncc" | "customer") => {
    const order = buildOrder(target === "ncc" ? "Đã gửi NCC" : "Nháp");
    if (!order) return;
    if (target === "ncc") {
      await saveOrder(order);
      toast.success(`Đã chuyển phiếu ${order.maPhieu} sang trạng thái Đã gửi NCC`);
    }
    setQuickPrintPreview({ order, target });
  };

  const handleEdit = (order: PhieuDatNccPhuLieu) => {
    const isInternal = isInternalMiminOrder(order);
    const resolvedLcIds = getOrderLenhCatDetail(order, dsLenhCat).lenhCatIds;
    setEditingOrderMeta({
      id: order.id,
      trangThai: order.trangThai,
      createdAt: order.createdAt,
      createdBy: (order as { createdBy?: string }).createdBy,
      lenhCatId: order.lenhCatId || resolvedLcIds[0],
      lenhCatIds: order.lenhCatIds?.length ? order.lenhCatIds : resolvedLcIds,
      lenhCatBreakdowns: order.lenhCatBreakdowns,
      tenSanPhamLC: order.tenSanPhamLC,
      maSanPhamLC: order.maSanPhamLC,
      hanHoanThanhLC: order.hanHoanThanhLC,
      zaloSentAt: order.zaloSentAt,
      zaloSentBy: order.zaloSentBy,
      zaloGroupLink: order.zaloGroupLink,
    });
    setLastSavedSummary(null);
    setIsComposerOpen(true);
    setActiveTab("create");
    setOrderPurpose(isInternal ? "internal" : "customer");
    setForm({
      maPhieu: order.maPhieu,
      ngayDat: order.ngayDat,
      ngayGiao: order.ngayGiao,
      maKhachHang: isInternal ? "" : order.maKhachHang || "",
      maNcc: order.maNcc,
      soLuong: String(order.soLuong),
      donGiaMua: String(order.donGiaMua),
      donGiaBan: String(order.donGiaBan),
      phiVanChuyen: String(order.phiVanChuyen),
      chiPhiKhac: String(order.chiPhiKhac),
      thueVat: String(order.thueVat),
      quyCach: order.quyCach,
      diaChiGiao: order.diaChiGiao || (isInternal ? "Kho phụ liệu MIMIN" : ""),
      ghiChu: order.ghiChu?.replace(/\[(Đặt cho MIMIN|Đặt theo đơn khách)\] /, "") || "",
      giaoThangKhach: order.giaoThangKhach || false,
    });
    const rawEditItems = getNormalizedOrderItems(order).map((it) => {
      const vis = resolveOrderItemAccessoryVisual(it, warehouseVisualLookup);
      return {
        ...it,
        mauSac: it.mauSac || vis.mauSac,
        hinhAnh: vis.hinhAnh || it.hinhAnh,
      };
    });
    setOrderItems(rawEditItems);
    const firstMatchedMat = rawEditItems[0]
      ? allMaterials.find(
          (m) => m.maMau.toUpperCase() === (rawEditItems[0].maVatTu || "").trim().toUpperCase()
        )
      : null;
    setSelectedId(firstMatchedMat?.id || "");
    setFiles(order.hinhAnh || []);
  };

  const scopedOrders = useMemo(
    () => scopeOrders(orders, user, workspaces, nccList),
    [orders, user, workspaces, nccList]
  );

  const supplierNewOrders = useMemo(() => {
    if (!isAccessorySupplier) return [];
    return scopedOrders
      .filter((o) => o.trangThai === "Đã gửi NCC")
      .sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
  }, [isAccessorySupplier, scopedOrders]);

  const supplierPopupAckKey = useMemo(() => {
    const code = String(user?.maNV || user?.id || user?.email || "ncc").trim().toUpperCase();
    return `mimin_ncc_seen_order_popup_${code}`;
  }, [user?.maNV, user?.id, user?.email]);

  useEffect(() => {
    if (!isAccessorySupplier || supplierNewOrders.length === 0 || typeof window === "undefined") {
      return;
    }
    try {
      const raw = window.localStorage.getItem(supplierPopupAckKey);
      const seenMap = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      const hasUnseen = supplierNewOrders.some((order) => {
        const version = String(order.updatedAt || order.createdAt || order.ngayDat || "");
        return seenMap[order.id] !== version;
      });
      if (hasUnseen) {
        setShowNewOrderPopup(true);
      }
    } catch {
      setShowNewOrderPopup(true);
    }
  }, [isAccessorySupplier, supplierNewOrders, supplierPopupAckKey]);

  const dismissSupplierNewOrderPopup = () => {
    setShowNewOrderPopup(false);
    if (typeof window === "undefined" || supplierNewOrders.length === 0) return;
    try {
      const raw = window.localStorage.getItem(supplierPopupAckKey);
      const seenMap = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      for (const order of supplierNewOrders) {
        seenMap[order.id] = String(order.updatedAt || order.createdAt || order.ngayDat || "");
      }
      window.localStorage.setItem(supplierPopupAckKey, JSON.stringify(seenMap));
    } catch {}
  };

  const matchedSupplierEntity = useMemo(() => {
    const code = String(user?.maNV || "").trim().toUpperCase();
    return nccList.find((n) => n.ma_ncc.toUpperCase() === code) || null;
  }, [nccList, user?.maNV]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const readPayments = () => {
      try {
        const raw = window.localStorage.getItem("mimin_ncc_thanh_toan_v1");
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          setNccPaymentVouchers(parsed as SupplierPaymentVoucherLite[]);
        }
      } catch {
        setNccPaymentVouchers([]);
      }
    };
    readPayments();
    window.addEventListener("storage", readPayments);
    window.addEventListener("focus", readPayments);
    return () => {
      window.removeEventListener("storage", readPayments);
      window.removeEventListener("focus", readPayments);
    };
  }, []);

  const internalReconcileNccOptions = useMemo(() => {
    const seen = new Set<string>();
    const result: Array<{ maNcc: string; label: string }> = [];
    for (const o of scopedOrders) {
      const code = String(o.maNcc || "").trim();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const ncc = nccList.find((n) => n.ma_ncc === code || n.id === code);
      result.push({ maNcc: code, label: ncc ? formatSupplierOptionLabel(ncc) : code });
    }
    return result;
  }, [scopedOrders, nccList]);

  useEffect(() => {
    if (isAccessorySupplier) return;
    if (!reconcileNccCode && internalReconcileNccOptions.length > 0) {
      setReconcileNccCode(internalReconcileNccOptions[0].maNcc);
    }
  }, [isAccessorySupplier, reconcileNccCode, internalReconcileNccOptions]);

  const activeReconcileSupplier = useMemo(() => {
    if (isAccessorySupplier) {
      return {
        code: String(user?.maNV || matchedSupplierEntity?.ma_ncc || "NCC"),
        entity: matchedSupplierEntity,
        orders: scopedOrders,
      };
    }
    const targetCode = reconcileNccCode || internalReconcileNccOptions[0]?.maNcc || "";
    const entity = nccList.find((n) => n.ma_ncc === targetCode || n.id === targetCode) || null;
    const filteredOrders = targetCode
      ? scopedOrders.filter((o) => o.maNcc === targetCode)
      : scopedOrders;
    return {
      code: targetCode || "Tất cả NCC",
      entity,
      orders: filteredOrders,
    };
  }, [isAccessorySupplier, user?.maNV, matchedSupplierEntity, scopedOrders, reconcileNccCode, internalReconcileNccOptions, nccList]);

  const supplierReconciliation = useMemo(() => {
    return computeSupplierDebtReconciliation({
      orders: activeReconcileSupplier.orders,
      baseCatalogDebt: activeReconcileSupplier.entity?.cong_no || 0,
      payments: nccPaymentVouchers,
      supplierCode: activeReconcileSupplier.code,
    });
  }, [activeReconcileSupplier, nccPaymentVouchers]);

  const overviewStats = useMemo(() => {
    const todayIso = getTodayIsoDate();
    let pendingCount = 0;
    let boPendingCount = 0;
    let overdueCount = 0;
    let totalBuy = 0;
    for (const order of scopedOrders) {
      totalBuy += getOrderBuyAmount(order);
      const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayIso);
      if (deadline.isUndelivered) {
        pendingCount += 1;
        if (getOrderBoSummary(order).isBoOrder) boPendingCount += 1;
      }
      if (deadline.isOverdue) overdueCount += 1;
    }
    const recentOrders = [...scopedOrders]
      .sort((a, b) => (b.ngayDat || "").localeCompare(a.ngayDat || "") || (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, 5);
    return {
      totalCount: scopedOrders.length,
      pendingCount,
      boPendingCount,
      overdueCount,
      totalBuy,
      recentOrders,
    };
  }, [scopedOrders]);

  return (
    <div data-order-purpose={orderPurpose} className="min-h-[calc(100vh-7rem)] space-y-4 animate-fade-in">
      {/* ============================================================== */}
      {/* 1. HEADER & DASHBOARD CHUYÊN BIỆT CHO USER NCC HOẶC NỘI BỘ     */}
      {/* ============================================================== */}
      {isAccessorySupplier ? (
        <SupplierDashboardHeader
          supplierName={matchedSupplierEntity?.ten_ncc || user?.name || "Nhà Cung Cấp"}
          supplierCode={String(user?.maNV || matchedSupplierEntity?.ma_ncc || "NCC")}
          orders={scopedOrders}
          debtReconciliation={supplierReconciliation}
          period={supplierPeriod}
          onPeriodChange={setSupplierPeriod}
          activeTab={activeTab === "progress" ? "progress" : activeTab === "reconcile" ? "reconcile" : "list"}
          onTabChange={(t) => setActiveTab(t)}
          onOpenNewOrderPopup={() => setShowNewOrderPopup(true)}
          onQuickFilterStatus={(statusKey) => {
            setSupplierStatusFilter((prev) => ({ status: statusKey, seq: (prev?.seq || 0) + 1 }));
            setActiveTab("list");
          }}
          onPrintSummary={() => {
            const firstOrder = overviewStats.recentOrders[0] || scopedOrders[0];
            if (!firstOrder) return;
            setQuickPrintPreview({ order: firstOrder, target: "ncc" });
          }}
        />
      ) : (
      <section className="overflow-hidden rounded-2xl border border-teal-900/15 bg-white dark:bg-slate-900 dark:border-slate-800 shadow-xs">
        <div className="bg-gradient-to-r from-[#0F3D4C] via-[#125263] to-[#0D6B68] px-5 py-4 md:px-6 md:py-5 text-white">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="h-fit rounded-xl bg-white/15 border border-white/20 p-2.5 text-white shrink-0">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-200/90">
                  {isAccessorySupplier
                    ? `Cổng Nhà Cung Cấp (${user?.maNV || "NCC"}) · Nhận & Thực Hiện Đơn Bo`
                    : "Kế Toán & Mua Bán · Đặt Vật Tư & Dệt Bo"}
                </div>
                <h1 className="text-lg md:text-xl font-black tracking-tight text-white mt-0.5">
                  {isAccessorySupplier
                    ? `Đơn Đặt Hàng Từ MIMIN — ${user?.name || "Nhà Cung Cấp"}`
                    : "Đặt Dệt Phụ Liệu & Cung Ứng Vật Tư"}
                </h1>
                <p className="text-xs text-teal-100/85 mt-0.5">
                  {isAccessorySupplier
                    ? "Xem chi tiết đơn hàng MIMIN vừa chuyển, bấm Nhận đơn / Đang dệt / Hoàn thành để đồng bộ tiến độ trực tiếp."
                    : "Lập phiếu đặt NCC (theo đơn khách hoặc nội bộ MIMIN), kiểm soát giá vốn & theo dõi tiến độ giao Bo."}
                </p>
              </div>
            </div>

            {!isAccessorySupplier && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowZaloSettings(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-bold transition cursor-pointer"
                  title="Cài đặt link nhóm Zalo nhận phiếu cắt & đặt Bo"
                >
                  <Settings2 className="h-4 w-4 text-sky-200" />
                  <span>Cài Link Nhóm Zalo</span>
                </button>
                {(!isComposerOpen || activeTab !== "create") ? (
                  <button
                    type="button"
                    onClick={startNewOrder}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#0F3D4C] hover:bg-teal-50 text-xs font-bold shadow-sm transition cursor-pointer"
                  >
                    <Plus className="h-4 w-4 text-teal-700" /> Tạo Đơn Hàng Mới
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOrderMeta(null);
                        setIsComposerOpen(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold transition cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" /> Đóng
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCustom(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-semibold transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Thêm Mẫu Mới
                    </button>
                    <button
                      type="button"
                      onClick={saveDraft}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-[#0F3D4C] hover:bg-teal-50 text-xs font-bold shadow-sm transition cursor-pointer"
                    >
                      <Save className="h-4 w-4 text-teal-700" /> {editingOrderMeta ? "Cập Nhật Đơn Hàng" : "Lưu Đơn Hàng"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 4 chỉ số tóm tắt gọn ngay trong Header */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-4">
            <button
              type="button"
              onClick={() => setActiveTab("list")}
              className="text-left rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2.5 transition cursor-pointer"
            >
              <div className="text-[11px] text-teal-100/80 font-medium">Tổng đơn đặt NCC</div>
              <div className="text-base md:text-lg font-black font-mono text-white mt-0.5">
                {overviewStats.totalCount} <span className="text-xs font-normal text-teal-200">phiếu</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("progress")}
              className="text-left rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2.5 transition cursor-pointer"
            >
              <div className="text-[11px] text-teal-100/80 font-medium">Đơn Bo chưa giao</div>
              <div className="text-base md:text-lg font-black font-mono text-amber-200 mt-0.5">
                {overviewStats.boPendingCount} <span className="text-xs font-normal text-teal-200">đơn Bo</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("progress")}
              className={`text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer ${
                overviewStats.overdueCount > 0
                  ? "bg-rose-500/25 hover:bg-rose-500/35 border-rose-300/40"
                  : "bg-white/10 hover:bg-white/15 border-white/15"
              }`}
            >
              <div className="text-[11px] text-teal-100/90 font-medium flex items-center gap-1">
                {overviewStats.overdueCount > 0 && <AlertTriangle className="h-3 w-3 text-rose-200" />}
                Quá hạn giao
              </div>
              <div className={`text-base md:text-lg font-black font-mono mt-0.5 ${overviewStats.overdueCount > 0 ? "text-rose-200" : "text-white"}`}>
                {overviewStats.overdueCount} <span className="text-xs font-normal text-teal-200">cần nhắc NCC</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("list")}
              className="text-left rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2.5 transition cursor-pointer"
            >
              <div className="text-[11px] text-teal-100/80 font-medium">Tổng giá trị đặt</div>
              <div className="text-base md:text-lg font-black font-mono text-emerald-200 mt-0.5 truncate">
                {formatVND(overviewStats.totalBuy)}
              </div>
            </button>
          </div>
        </div>

        {/* Thanh Tabs chuyển chế độ gọn, đồng bộ 1 hàng */}
        <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-900/80 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isAccessorySupplier && (
              <button
                type="button"
                onClick={() => setActiveTab("create")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === "create"
                    ? "bg-[#0F3D4C] text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400"
                }`}
              >
                <Plus className="h-3.5 w-3.5" /> Tạo Đơn Đặt NCC
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeTab === "list"
                  ? "bg-[#0F3D4C] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400"
              }`}
            >
              <List className="h-3.5 w-3.5" /> Danh Sách Đơn Hàng
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                  activeTab === "list" ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                }`}
              >
                {overviewStats.totalCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("progress")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeTab === "progress"
                  ? "bg-[#0F3D4C] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" /> Theo Dõi Tiến Độ
              {overviewStats.overdueCount > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                    activeTab === "progress" ? "bg-rose-500 text-white" : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {overviewStats.overdueCount} quá hạn
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("reconcile")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeTab === "reconcile"
                  ? "bg-[#0F3D4C] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400"
              }`}
            >
              <Calculator className="h-3.5 w-3.5" /> Đối Soát Công Nợ &amp; Lỗi
            </button>
          </div>

          <div className="text-[11px] text-slate-500 hidden sm:block">
            {activeTab === "create"
              ? isComposerOpen
                ? editingOrderMeta
                  ? `Đang sửa phiếu ${form.maPhieu}`
                  : `Đang lập phiếu ${form.maPhieu}`
                : "Bấm Tạo Đơn Hàng Mới ở trên để bắt đầu lập phiếu"
              : activeTab === "list"
              ? "Xem bảng hoặc dạng thẻ · Chi tiết, Sửa, In phiếu"
              : activeTab === "reconcile"
              ? "Tính toán tự động công nợ NCC & khấu trừ lỗi phát sinh"
              : "Theo dõi tiến độ giao vật tư & nhắc đối tác dệt Bo"}
          </div>
        </div>
      </section>
      )}

      {highlightedOrder && !isAccessorySupplier && (
        <section className="rounded-2xl border-2 border-[#0068FF]/40 bg-gradient-to-r from-sky-50 via-white to-teal-50 dark:from-sky-950/40 dark:via-slate-900 dark:to-teal-950/30 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-[#0068FF] text-white shrink-0">
              <Send className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>Phiếu đặt vừa chuyển từ KHSX:</span>
                <span className="font-mono text-[#0068FF] bg-white dark:bg-slate-800 px-2 py-0.5 rounded-md border border-sky-200">
                  {highlightedOrder.maPhieu}
                </span>
                {extractLenhCatIdFromOrder(highlightedOrder) && (
                  <span className="font-mono text-xs text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                    Phiếu cắt: {extractLenhCatIdFromOrder(highlightedOrder)}
                  </span>
                )}
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  {isInternalMiminOrder(highlightedOrder) ? "MIMIN (Nội bộ)" : `Khách: ${highlightedOrder.maKhachHang}`}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Vật tư: <b>{highlightedOrder.tenVatTu}</b> · Nhân sự đặt: <b>{highlightedOrder.nguoiTao}</b> · Ngày đặt:{" "}
                <b>{highlightedOrder.ngayDat}</b>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setZaloBatchSourceIds([]);
                setZaloShareOrder(highlightedOrder);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0068FF] hover:bg-blue-600 text-white text-xs font-black shadow-sm transition cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{highlightedOrder.zaloSentAt ? "Gửi lại Nhóm Zalo" : "Chuyển Tiếp Nhóm Zalo"}</span>
            </button>
            <button
              type="button"
              onClick={() => setHighlightedMaPhieu("")}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
              title="Ẩn thông báo này"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {activeTab === "list" ? (
        <DanhSachDonHang
          user={user}
          highlightedMaPhieu={highlightedMaPhieu}
          externalStatusFilter={isAccessorySupplier ? supplierStatusFilter : undefined}
          externalPeriodFilter={isAccessorySupplier ? supplierPeriod : "all"}
          externalSelectedOrderId={supplierDetailOrderId}
          onClearExternalSelectedOrder={() => setSupplierDetailOrderId(null)}
          externalDefectOrderId={supplierDefectOrderId}
          onClearExternalDefectOrder={() => setSupplierDefectOrderId(null)}
          onEdit={handleEdit}
          onCreateNew={startNewOrder}
          onShareZalo={(order) => {
            setZaloBatchSourceIds([]);
            setZaloShareOrder(order);
          }}
          onShareConsolidatedZalo={(mergedOrder, sourceIds) => {
            setZaloBatchSourceIds(sourceIds);
            setZaloShareOrder(mergedOrder);
          }}
        />
      ) : activeTab === "progress" ? (
        <TheoDoiTienDo
          user={user}
          onOpenOrderDetails={(order) => {
            setActiveTab("list");
            setSupplierDetailOrderId(order.id);
          }}
          onOpenDefectModal={(order) => {
            setActiveTab("list");
            setSupplierDefectOrderId(order.id);
          }}
        />
      ) : activeTab === "reconcile" ? (
        <div className="space-y-3">
          {!isAccessorySupplier && internalReconcileNccOptions.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-teal-600" />
                <span>Chọn Nhà Cung Cấp để đối soát công nợ &amp; lỗi:</span>
              </div>
              <select
                value={activeReconcileSupplier.code}
                onChange={(e) => setReconcileNccCode(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100"
              >
                {internalReconcileNccOptions.map((opt) => (
                  <option key={opt.maNcc} value={opt.maNcc}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <SupplierDebtReconciliationTab
            supplierName={activeReconcileSupplier.entity?.ten_ncc || activeReconcileSupplier.code}
            supplierCode={activeReconcileSupplier.code}
            reconciliation={supplierReconciliation}
            isAccessorySupplier={isAccessorySupplier}
            onOpenOrderDetails={(order) => {
              setActiveTab("list");
              setSupplierDetailOrderId(order.id);
            }}
            onOpenDefectModal={(order) => {
              setActiveTab("list");
              setSupplierDefectOrderId(order.id);
            }}
            onPrintOrder={(order) => setQuickPrintPreview({ order, target: "ncc" })}
          />
        </div>
      ) : !isComposerOpen ? (
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 md:p-6 space-y-4">
          {lastSavedSummary && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-1.5 rounded-lg bg-emerald-600 text-white shrink-0">
                  <Check className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs md:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                    Đã lưu hoàn tất đơn hàng <span className="font-mono">{lastSavedSummary.maPhieu}</span>
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                    {lastSavedSummary.purposeLabel} · NCC: <b>{lastSavedSummary.tenNcc}</b>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(() => {
                  const savedObj = orders.find((o) => o.maPhieu === lastSavedSummary.maPhieu);
                  if (!savedObj) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => setZaloShareOrder(savedObj)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0068FF] hover:bg-blue-600 text-white text-xs font-bold transition cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" /> Gửi Zalo
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setActiveTab("list")}
                  className="px-3 py-1.5 rounded-lg bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-50 text-xs font-bold transition cursor-pointer"
                >
                  Xem Danh Sách
                </button>
                <button
                  type="button"
                  onClick={startNewOrder}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#0F3D4C] hover:bg-[#0D4F5C] text-white text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Tạo Đơn Mới
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Phiếu đặt NCC gần đây ({overviewStats.recentOrders.length}/{overviewStats.totalCount})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Khi cần đặt vật tư mới (cho đơn khách hoặc nhập kho nội bộ MIMIN), anh bấm <b>+ Tạo Đơn Hàng Mới</b> phía trên.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("list")}
              className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:text-teal-900 cursor-pointer shrink-0"
            >
              Xem toàn bộ danh sách <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {overviewStats.recentOrders.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Package className="mx-auto h-9 w-9 text-slate-300" />
              <div className="text-xs text-slate-500">Chưa có phiếu đặt NCC nào. Bấm <b>+ Tạo Đơn Hàng Mới</b> để lập phiếu đầu tiên.</div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 text-left">Mã Phiếu</th>
                    <th className="py-2.5 px-3 text-left">Vật Tư / Mã VT</th>
                    <th className="py-2.5 px-3 text-left">Nhà Cung Cấp & SĐT</th>
                    <th className="py-2.5 px-3 text-center">Hạn Giao</th>
                    <th className="py-2.5 px-3 text-right">Tổng Tiền</th>
                    <th className="py-2.5 px-3 text-center">Trạng Thái</th>
                    <th className="py-2.5 px-3 text-right">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overviewStats.recentOrders.map((order) => {
                    const ncc = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
                    const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, getTodayIsoDate());
                    const statusCls = PHIEU_DAT_STATUS_COLORS[order.trangThai] || "";
                    const lcDetail = getOrderLenhCatDetail(order, dsLenhCat);
                    const orderItemsList = getNormalizedOrderItems(order);
                    const boSummary = getOrderBoSummary(order);
                    const isHighlighted = Boolean(highlightedMaPhieu && order.maPhieu === highlightedMaPhieu);
                    const isInternalRow = isInternalMiminOrder(order);
                    const isRecentExpanded = Boolean(expandedRecentIds[order.id]);
                    const hasMultipleRecentLcs = lcDetail.groups.length > 1;
                    const canExpandRecent = hasMultipleRecentLcs || lcDetail.allItems.length > 3;
                    const toggleRecentExpand = () =>
                      setExpandedRecentIds((prev) => ({ ...prev, [order.id]: !prev[order.id] }));
                    return (
                      <tr
                        key={order.id}
                        className={
                          isHighlighted
                            ? "bg-sky-50/90 dark:bg-sky-950/30 ring-1 ring-inset ring-[#0068FF]/40"
                            : "hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                        }
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-[#0F3D4C] dark:text-teal-300 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{order.maPhieu}</span>
                            <span
                              className={`text-[9.5px] font-sans font-bold px-1.5 py-0.2 rounded border ${
                                isInternalRow
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-blue-50 text-blue-700 border-blue-200"
                              }`}
                            >
                              {isInternalRow ? "MIMIN (Nội bộ)" : "Đơn khách"}
                            </span>
                          </div>
                          {lcDetail.groups.length > 0 && (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {(isRecentExpanded ? lcDetail.groups : lcDetail.groups.slice(0, 2)).map((g) => (
                                <span
                                  key={g.lenhCatId}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800 text-[10.5px] font-mono font-bold"
                                  title={[g.maSP, g.tenSP].filter(Boolean).join(" · ") || g.lenhCatId}
                                >
                                  <Scissors className="h-2.5 w-2.5 shrink-0" />
                                  <span>{g.lenhCatId}</span>
                                  {(g.maSP || g.tenSP) && (
                                    <span className="font-sans font-semibold text-slate-600 dark:text-slate-300 max-w-[110px] truncate">
                                      · {g.maSP || g.tenSP}
                                    </span>
                                  )}
                                </span>
                              ))}
                              {hasMultipleRecentLcs && lcDetail.groups.length > 2 && (
                                <button
                                  type="button"
                                  onClick={toggleRecentExpand}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-teal-100 text-slate-700 hover:text-teal-800 border border-slate-200 text-[10px] font-sans font-bold transition-colors"
                                >
                                  {isRecentExpanded ? "Thu gọn" : `+${lcDetail.groups.length - 2} lệnh`}
                                </button>
                              )}
                            </div>
                          )}
                          <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                            Đặt: {order.ngayDat}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          {(() => {
                            const firstOrderItem = orderItemsList[0];
                            const vis = resolveOrderItemAccessoryVisual(
                              {
                                maVatTu: firstOrderItem?.maVatTu || order.maVatTu,
                                tenVatTu: firstOrderItem?.tenVatTu || order.tenVatTu,
                                mauSac: firstOrderItem?.mauSac || order.mauSac,
                                quyCach: firstOrderItem?.quyCach || order.quyCach,
                                hinhAnh: firstOrderItem?.hinhAnh,
                              },
                              warehouseVisualLookup
                            );
                            const collapsedItems = lcDetail.allItems.slice(0, 3);
                            const remainingItemCount = Math.max(0, lcDetail.allItems.length - collapsedItems.length);
                            return (
                              <div className="flex items-start gap-2.5">
                                <div
                                  onClick={() =>
                                    vis.hinhAnh &&
                                    setZoomMaterialImg({
                                      url: vis.hinhAnh,
                                      caption: `${firstOrderItem?.tenVatTu || order.tenVatTu}${vis.mauSac ? ` · Màu: ${vis.mauSac}` : ""}`,
                                    })
                                  }
                                  className={vis.hinhAnh ? "cursor-zoom-in shrink-0 mt-0.5" : "shrink-0 mt-0.5"}
                                >
                                  <MaterialThumbnail
                                    maMau={firstOrderItem?.maVatTu || order.maVatTu}
                                    tenMau={firstOrderItem?.tenVatTu || order.tenVatTu}
                                    category={vis.category}
                                    loai={vis.loai}
                                    mauSac={vis.mauSac}
                                    hinhAnh={vis.hinhAnh}
                                    size="sm"
                                  />
                                </div>
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
                                    {boSummary.isBoOrder && (
                                      <span className="font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                        {boSummary.boItems.length} bo đã đặt · {boSummary.totalBoQty.toLocaleString("vi-VN")} bộ
                                      </span>
                                    )}
                                    {lcDetail.lenhCatIds.length > 0 && (
                                      <span className="font-semibold text-teal-700 dark:text-teal-300">
                                        {lcDetail.lenhCatIds.length === 1
                                          ? `thuộc ${lcDetail.lenhCatIds[0]}`
                                          : `${lcDetail.lenhCatIds.length} lệnh cắt`}
                                      </span>
                                    )}
                                    {canExpandRecent && (
                                      <button
                                        type="button"
                                        onClick={toggleRecentExpand}
                                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-teal-50 text-slate-600 hover:text-teal-700 border border-slate-200 text-[10px] font-bold transition-colors"
                                      >
                                        {isRecentExpanded ? "Thu gọn" : "Xem đủ"}
                                        <ChevronDown
                                          className={`h-3 w-3 transition-transform ${isRecentExpanded ? "rotate-180" : ""}`}
                                        />
                                      </button>
                                    )}
                                  </div>
                                  {isRecentExpanded && lcDetail.groups.some((g) => g.items.length > 0) && lcDetail.groups.length > 1 ? (
                                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-1.5 pt-0.5">
                                      {lcDetail.groups.map((g) => (
                                        <div key={g.lenhCatId} className="rounded-lg bg-slate-50/90 dark:bg-slate-800/40 px-2 py-1 border border-slate-200/70 dark:border-slate-700/60">
                                          <div className="text-[10.5px] font-bold text-teal-700 dark:text-teal-300 font-mono truncate">
                                            {g.lenhCatId}
                                            {g.tenSP ? ` (${g.maSP ? `${g.maSP} - ` : ""}${g.tenSP})` : ""}
                                          </div>
                                          <div className="flex flex-wrap gap-1 mt-0.5">
                                            {g.items.map((it, idx) => (
                                              <span
                                                key={`${g.lenhCatId}-${idx}`}
                                                className="inline-flex items-center px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] text-slate-800 dark:text-slate-200 font-medium"
                                              >
                                                {formatOrderMaterialShortLabel(it)}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {(isRecentExpanded ? lcDetail.allItems : collapsedItems).map((it, idx) => (
                                        <span
                                          key={`${order.id}-item-${idx}`}
                                          className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                                        >
                                          {formatOrderMaterialShortLabel(it)}
                                        </span>
                                      ))}
                                      {!isRecentExpanded && remainingItemCount > 0 && (
                                        <button
                                          type="button"
                                          onClick={toggleRecentExpand}
                                          className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold transition-colors"
                                        >
                                          +{remainingItemCount} dòng khác
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{ncc?.ten_ncc || order.maNcc}</div>
                          {ncc?.sdt && <div className="text-[11px] text-slate-500 font-mono">{ncc.sdt}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span className={deadline.isOverdue ? "text-rose-600 font-bold" : "text-slate-600"}>
                            {order.ngayGiao || "---"}
                          </span>
                          {deadline.isOverdue && (
                            <div className="text-[10px] font-bold text-rose-600">{deadline.label}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatVND(getOrderBuyAmount(order))}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold border ${statusCls}`}>
                            {order.trangThai}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {order.trangThai !== "Đã hủy" && (
                              <button
                                type="button"
                                onClick={() => setZaloShareOrder(order)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                  order.zaloSentAt
                                    ? "bg-sky-50 hover:bg-sky-100 text-[#0068FF] border-sky-200"
                                    : "bg-[#0068FF] hover:bg-blue-600 text-white border-[#0068FF]"
                                }`}
                                title="Chuyển tiếp phiếu cắt & đặt Bo sang nhóm Zalo NCC"
                              >
                                <Send className="h-3 w-3" />
                                <span>{order.zaloSentAt ? "Đã gửi Zalo" : "Gửi Zalo"}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEdit(order)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
                            >
                              Mở sửa
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <>
          {/* ============================================================== */}
          {/* 2. KHUNG TẠO / SỬA ĐƠN HÀNG ĐẶT NCC                           */}
          {/* ============================================================== */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200/80 bg-slate-50/80 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-[#0F3D4C] text-white">
                  {editingOrderMeta ? `SỬA ${form.maPhieu}` : `PHIẾU MỚI ${form.maPhieu}`}
                </span>
                {editingOrderMeta?.lenhCatId && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-mono font-bold text-xs">
                    <Scissors className="h-3 w-3" />
                    {editingOrderMeta.lenhCatIds?.length
                      ? editingOrderMeta.lenhCatIds.join(", ")
                      : editingOrderMeta.lenhCatId}
                    {editingOrderMeta.tenSanPhamLC ? ` · ${editingOrderMeta.tenSanPhamLC}` : ""}
                  </span>
                )}
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Bước 1 · Chọn loại đơn đặt hàng
                </span>
              </div>
              <button
                type="button"
                onClick={() => printOrder(orderPurpose === "internal" ? "ncc" : "customer")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> In Phiếu
              </button>
            </div>

            {/* Chọn mục đích đặt hàng: Khách hàng / Nội bộ */}
            <div className="border-b border-slate-200/80 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-900/40 md:px-6">
              <div className="grid max-w-3xl gap-2.5 rounded-xl bg-slate-200/60 p-1.5 dark:bg-slate-800 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => switchPurpose("customer")}
                  className={`rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                    orderPurpose === "customer"
                      ? "border-[#0F3D4C] bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold ring-2 ring-teal-500/20"
                      : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <b className="block text-xs md:text-sm text-[#0F3D4C] dark:text-teal-300">
                    Đặt theo đơn khách / xưởng may
                  </b>
                  <span className="text-[11px] text-slate-500 font-normal mt-0.5 block">
                    Đầy đủ giá mua NCC, giá bán khách, tính lợi nhuận & xuất hóa đơn.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => switchPurpose("internal")}
                  className={`rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                    orderPurpose === "internal"
                      ? "border-[#0F3D4C] bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold ring-2 ring-teal-500/20"
                      : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <b className="block text-xs md:text-sm text-[#0F3D4C] dark:text-teal-300">
                    Đặt cho công ty MIMIN (Nội bộ)
                  </b>
                  <span className="text-[11px] text-slate-500 font-normal mt-0.5 block">
                    Chỉ tính giá vốn mua từ NCC, tự động nhập tồn kho MIMIN sau khi giao.
                  </span>
                </button>
              </div>
            </div>

            {/* Khối chính 2 cột: Cột 1 chọn vật tư (Full Bo cổ, Nút, Phụ liệu, Kho vải) | Cột 2 thông tin đơn & chi phí */}
            <div className="grid border-b border-slate-200/80 dark:border-slate-800 xl:grid-cols-[410px_1fr]">
              {/* ============================================================== */}
              {/* CỘT 1: CHỌN VẬT TƯ ĐA DẠNG: KHO PHỤ LIỆU, NÚT, BO CỔ, KHO VẢI    */}
              {/* ============================================================== */}
              <section className="border-b p-4 dark:border-slate-800 md:p-6 xl:border-b-0 xl:border-r bg-slate-50/30 dark:bg-slate-900/30">
                <div className="flex items-center justify-between mb-2">
                  <Title
                    icon={Package}
                    text="1. Chọn Vật Tư / Kho Vải"
                    sub="Toàn bộ danh mục Bo cổ, Nút, Phụ liệu & Kho vải"
                  />
                  <span className="text-xs font-bold font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {filtered.length} mẫu
                  </span>
                </div>

                {/* Thanh Tabs phân loại danh mục nhanh theo yêu cầu anh Sang */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 text-xs">
                  {[
                    { id: "all", label: "Tất cả", icon: Layers },
                    { id: "bo_co", label: "Bo cổ", icon: Sparkles },
                    { id: "nut", label: "Nút", icon: CircleDot },
                    { id: "phu_lieu", label: "Phụ liệu", icon: Box },
                    { id: "kho_vai", label: "Kho vải", icon: Scissors },
                  ].map((tab) => {
                    const active = categoryFilter === tab.id;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setCategoryFilter(tab.id as MaterialCategory);
                          if (tab.id !== "bo_co") setBoStyleFilter("all");
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition cursor-pointer ${
                          active
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-slate-750"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Bộ lọc Bo trơn vs Bo sọc + Nút tạo Bo Sọc / Mẫu Vật Tư mới ngay tại chỗ */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                  {categoryFilter === "bo_co" ? (
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setBoStyleFilter("all")}
                        className={`px-2 py-1 rounded-md cursor-pointer transition ${
                          boStyleFilter === "all"
                            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        Tất cả ({boStyleCounts.total})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoStyleFilter("tron")}
                        className={`px-2 py-1 rounded-md cursor-pointer transition ${
                          boStyleFilter === "tron"
                            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        Bo trơn ({boStyleCounts.tron})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoStyleFilter("soc")}
                        className={`px-2 py-1 rounded-md cursor-pointer transition ${
                          boStyleFilter === "soc"
                            ? "bg-teal-600 text-white shadow-2xs"
                            : "text-teal-700 dark:text-teal-300"
                        }`}
                      >
                        Bo sọc ({boStyleCounts.soc})
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Chưa có mẫu trong kho?
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowBoSocModal(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-black shadow-2xs transition cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>+ Tạo Bo Sọc</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCustom(true)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Mẫu khác</span>
                    </button>
                  </div>
                </div>

                {/* Ô tìm kiếm thông minh */}
                <div className="relative mt-2.5">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    className="input pl-9 text-xs sm:text-sm bg-white dark:bg-slate-800"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm theo mã (BO-..., BO-SOC-..., VAI-...), tên hoặc màu..."
                  />
                </div>

                {/* Danh sách vật tư dạng card cuộn */}
                <div className="mt-3 grid max-h-[520px] overflow-y-auto pr-1 grid-cols-1 gap-2 no-scrollbar">
                  {filtered.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700 bg-white dark:bg-slate-800 space-y-2.5">
                      <Package className="mx-auto h-8 w-8 text-slate-300" />
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {boStyleFilter === "soc"
                          ? "Chưa có mẫu Bo Sọc nào được lưu trong danh mục"
                          : "Không tìm thấy vật tư phù hợp với từ khóa"}
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowBoSocModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Tạo Bo Cổ Sọc Mới Ngay</span>
                      </button>
                    </div>
                  ) : (
                    filtered.map((item) => {
                      const isSelected = item.id === selected?.id;
                      const inOrder = orderItems.some((line) => line.maVatTu === item.maMau);

                      return (
                        <button
                          key={item.id}
                          onClick={() => selectMaterial(item)}
                          className={`relative flex items-center gap-3 overflow-hidden rounded-xl border p-2.5 text-left transition cursor-pointer ${
                            isSelected
                              ? "border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20 ring-2 ring-emerald-500/20"
                              : inOrder
                              ? "border-teal-500/80 bg-white dark:bg-slate-900 shadow-2xs"
                              : "border-slate-200/90 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 shadow-2xs"
                          }`}
                        >
                          {/* Thumbnail hình ảnh hoặc Icon Phụ Liệu chuẩn chuyên nghiệp */}
                          <MaterialThumbnail
                            maMau={item.maMau}
                            tenMau={item.tenMau}
                            category={item.category}
                            loai={item.loai}
                            mauSac={item.mauSac}
                            hinhAnh={item.hinhAnh}
                            size="md"
                          />

                          {/* Thông tin vật tư */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                {item.maMau}
                              </span>
                              {item.category === "bo_co" && isStripedBoMaterial(item) ? (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80">
                                  Bo sọc
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                  {item.category === "bo_co"
                                    ? "Bo cổ"
                                    : item.category === "nut"
                                    ? "Nút"
                                    : item.category === "kho_vai"
                                    ? "Vải"
                                    : "Phụ liệu"}
                                </span>
                              )}
                            </div>
                            <div className="line-clamp-1 text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                              {item.tenMau}
                            </div>
                            <div className="flex items-center justify-between mt-1 text-[11px] text-slate-500">
                              <span>
                                {item.mauSac ? `Màu: ${item.mauSac} · ` : ""}
                                {item.donVi}
                              </span>
                              <span className="font-bold font-mono text-slate-700 dark:text-slate-300">
                                {formatVND(item.giaMuaThamKhao)}
                              </span>
                            </div>
                          </div>

                          {/* Dấu check đang chọn */}
                          {isSelected && (
                            <span className="absolute right-2 top-2 rounded-full bg-emerald-600 p-1 text-white shadow-xs">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Thẻ Mẫu Đang Chọn - Thiết kế chuẩn ERP xanh lá sáng */}
                <div className="mt-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-300/80 dark:border-emerald-800/60 p-3.5 text-slate-900 dark:text-white shadow-2xs">
                  <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Mẫu đang thao tác</span>
                    {selected && (
                      <span className="text-[10px] font-mono font-semibold bg-emerald-600 text-white px-2 py-0.2 rounded-full">
                        {selected.donVi}
                      </span>
                    )}
                  </div>
                  {selected ? (
                    <div className="flex items-center gap-3">
                      <MaterialThumbnail
                        maMau={selected.maMau}
                        tenMau={selected.tenMau}
                        category={selected.category}
                        loai={selected.loai}
                        mauSac={selected.mauSac}
                        hinhAnh={selected.hinhAnh}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm text-slate-900 dark:text-white leading-tight truncate">
                          {selected.tenMau}
                        </div>
                        <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono flex items-center gap-2 flex-wrap">
                          <span>Mã: <b>{selected.maMau}</b></span>
                          {selected.mauSac && <span>· Màu: <b>{selected.mauSac}</b></span>}
                          <span>· Giá tham khảo: <b>{formatVND(selected.giaMuaThamKhao)}</b></span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Bấm vào một vật tư phía trên để nạp thông tin vào đơn đặt
                    </div>
                  )}
                </div>
              </section>

              {/* ============================================================== */}
              {/* CỘT 2: THÔNG TIN ĐƠN ĐẶT HÀNG & BẢNG KÊ CHI PHÍ                */}
              {/* ============================================================== */}
              <section className="p-4 md:p-6 space-y-4">
                <Title
                  icon={UserRound}
                  text="2. Thông Tin & Chi Phí Đặt Hàng"
                  sub={
                    orderPurpose === "internal"
                      ? "MIMIN → Nhà cung cấp → Nhập kho phụ liệu nội bộ"
                      : "Khách hàng đặt → MIMIN điều phối → Nhà cung cấp dệt/sản xuất"
                  }
                />

                {/* Form nhập thông tin đơn */}
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Mã phiếu đặt (PO)">
                    <input
                      className="input font-mono font-bold text-emerald-700 dark:text-emerald-400"
                      value={form.maPhieu}
                      onChange={(e) => update("maPhieu", e.target.value)}
                    />
                  </Field>

                  {orderPurpose === "customer" && (
                    <Field label="Khách hàng / Xưởng may" required>
                      <SearchableCustomerSelect
                        value={form.maKhachHang}
                        onChange={(val, kh) => {
                          update("maKhachHang", val);
                          if (kh?.diaChi) update("diaChiGiao", kh.diaChi);
                        }}
                        customers={khachHangList}
                        placeholder="-- Tìm khách hàng, SĐT hoặc mã KH --"
                      />
                    </Field>
                  )}

                  <Field label="Nhà cung cấp dệt / vật tư" required>
                    <select
                      className="input font-semibold"
                      value={form.maNcc}
                      onChange={(e) => update("maNcc", e.target.value)}
                    >
                      <option value="">-- Chọn nhà cung cấp (Tên & SĐT) --</option>
                      {nccList.map((ncc) => (
                        <option key={ncc.ma_ncc} value={ncc.ma_ncc}>
                          {formatSupplierOptionLabel(ncc)}
                        </option>
                      ))}
                    </select>
                    {(() => {
                      const chosenNcc = nccList.find((n) => n.ma_ncc === form.maNcc || n.id === form.maNcc);
                      if (!chosenNcc) return null;
                      return (
                        <div className="mt-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span className="font-bold text-emerald-800 dark:text-emerald-300">{chosenNcc.ten_ncc}</span>
                          {chosenNcc.sdt && (
                            <span className="inline-flex items-center gap-1 font-mono font-bold text-teal-700 dark:text-teal-400">
                              <Phone className="h-3 w-3" /> {chosenNcc.sdt}
                            </span>
                          )}
                          {chosenNcc.dia_chi && <span className="text-slate-500">· {chosenNcc.dia_chi}</span>}
                        </div>
                      );
                    })()}
                  </Field>

                  <Field label={`Số lượng đặt (${selected?.donVi || "đơn vị"})`} required>
                    <input
                      type="number"
                      min="1"
                      className="input font-bold"
                      value={form.soLuong}
                      onChange={(e) => update("soLuong", e.target.value)}
                    />
                  </Field>

                  <Field label="Ngày đặt hàng">
                    <input
                      type="date"
                      className="input"
                      value={form.ngayDat}
                      onChange={(e) => update("ngayDat", e.target.value)}
                    />
                  </Field>

                  <Field label="Hạn giao hàng">
                    <input
                      type="date"
                      className="input"
                      value={form.ngayGiao}
                      onChange={(e) => update("ngayGiao", e.target.value)}
                    />
                  </Field>

                  <Money
                    label="Đơn giá mua từ NCC"
                    value={form.donGiaMua}
                    onChange={(v) => update("donGiaMua", v)}
                  />

                  {orderPurpose === "customer" && (
                    <Money
                      label="Đơn giá bán cho khách"
                      value={form.donGiaBan}
                      onChange={(v) => update("donGiaBan", v)}
                      accent
                    />
                  )}

                  <Money
                    label="Phí vận chuyển mình chịu"
                    value={form.phiVanChuyen}
                    onChange={(v) => update("phiVanChuyen", v)}
                  />

                  <Money
                    label="Chi phí khác (nếu có)"
                    value={form.chiPhiKhac}
                    onChange={(v) => update("chiPhiKhac", v)}
                  />

                  {orderPurpose === "customer" && (
                    <Field label="Thuế VAT (%)">
                      <select
                        className="input"
                        value={form.thueVat}
                        onChange={(e) => update("thueVat", e.target.value)}
                      >
                        <option value="0">0% (Không xuất hóa đơn)</option>
                        <option value="8">8% (Thuế suất ưu đãi)</option>
                        <option value="10">10% (Thuế suất tiêu chuẩn)</option>
                      </select>
                    </Field>
                  )}
                </div>

                {/* Bảng danh sách vật tư đã đưa vào đơn hàng này */}
                {orderItems.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900 shadow-2xs">
                    <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Package className="h-4 w-4 text-emerald-600" />
                        Danh sách các mặt hàng trong đơn ({orderItems.length})
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Chạm vào danh sách bên trái để thêm mặt hàng khác
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50/50 dark:bg-slate-800/40 text-slate-500 text-left border-b border-slate-100 dark:border-slate-800">
                          <tr>
                            <th className="p-2.5">Vật tư / Mẫu</th>
                            <th className="p-2.5">Màu / Quy cách</th>
                            <th className="p-2.5 text-center w-24">Số lượng</th>
                            <th className="p-2.5 text-right w-28">Giá mua NCC</th>
                            {orderPurpose === "customer" && (
                              <th className="p-2.5 text-right w-28">Giá bán khách</th>
                            )}
                            <th className="p-2.5 text-right w-32">Thành tiền mua</th>
                            <th className="p-2.5 text-center w-12">Xóa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {orderItems.map((item) => {
                            const vis = resolveOrderItemAccessoryVisual(item, warehouseVisualLookup);
                            const displayImg = vis.hinhAnh || item.hinhAnh;
                            const displayColor = item.mauSac || vis.mauSac;
                            return (
                              <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                                <td className="p-2.5">
                                  <div className="flex items-center gap-2.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        displayImg &&
                                        setZoomMaterialImg({
                                          url: displayImg,
                                          caption: `${item.maVatTu ? `${item.maVatTu} · ` : ""}${item.tenVatTu}${displayColor ? ` · Màu: ${displayColor}` : ""}`,
                                        })
                                      }
                                      title={displayImg ? "Bấm để phóng to hình ảnh vật tư từ Kho Phụ Liệu" : item.tenVatTu}
                                      className={`shrink-0 ${displayImg ? "cursor-zoom-in hover:ring-2 hover:ring-emerald-500 rounded-xl transition" : "cursor-default"}`}
                                    >
                                      <MaterialThumbnail
                                        maMau={item.maVatTu}
                                        tenMau={item.tenVatTu}
                                        category={vis.category}
                                        loai={vis.loai}
                                        mauSac={displayColor}
                                        hinhAnh={displayImg}
                                        size="md"
                                      />
                                    </button>
                                    <div>
                                      <div className="font-bold text-emerald-700 dark:text-emerald-400 font-mono">
                                        {item.maVatTu}
                                      </div>
                                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                                        {item.tenVatTu}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="p-2.5 text-slate-700 dark:text-slate-300">
                                  {displayColor ? (
                                    <span className="inline-block font-bold text-xs px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                                      {displayColor}
                                    </span>
                                  ) : (
                                    <span>—</span>
                                  )}
                                  <div className="text-[11px] text-slate-500 mt-0.5">{item.donVi}</div>
                                </td>
                              <td className="p-2.5 text-center">
                                <input
                                  type="number"
                                  min="1"
                                  className="w-20 text-center font-bold p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                  value={item.soLuong}
                                  onChange={(e) => updateLine(item.id, "soLuong", e.target.value)}
                                />
                              </td>
                              <td className="p-2.5 text-right font-mono font-semibold">
                                {formatVND(item.donGiaMua)}
                              </td>
                              {orderPurpose === "customer" && (
                                <td className="p-2.5 text-right font-mono font-bold text-emerald-600">
                                  {formatVND(item.donGiaBan)}
                                </td>
                              )}
                              <td className="p-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                                {formatVND(item.soLuong * item.donGiaMua)}
                              </td>
                              <td className="p-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => removeLine(item.id)}
                                  className="p-1 text-slate-400 hover:text-rose-600 rounded transition"
                                  title="Xóa mặt hàng này khỏi đơn"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Quy cách kỹ thuật & Địa chỉ nhận hàng */}
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Quy cách dệt / Thông số kỹ thuật">
                    <textarea
                      className="input min-h-20 text-xs"
                      value={form.quyCach}
                      onChange={(e) => update("quyCach", e.target.value)}
                      placeholder="Chiều cao bo, số sọc, độ co giãn, thành phần sợi hoặc khổ vải..."
                    />
                  </Field>
                  <Field label="Ghi chú nội bộ">
                    <textarea
                      className="input min-h-20 text-xs"
                      value={form.ghiChu}
                      onChange={(e) => update("ghiChu", e.target.value)}
                      placeholder="Ghi chú về thanh toán, đóng gói, tiến độ..."
                    />
                  </Field>
                </div>

                {/* Tùy chọn giao hàng */}
                <div className="rounded-xl border border-slate-200/80 p-3.5 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={form.giaoThangKhach}
                        onChange={(e) => update("giaoThangKhach", e.target.checked)}
                        className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Truck className="h-4 w-4 text-emerald-600" />
                        {orderPurpose === "customer" ? "NCC giao thẳng xưởng khách" : "Giao trực tiếp về kho MIMIN"}
                      </span>
                    </label>
                  </div>
                  <div className="mt-2.5">
                    <input
                      className="input text-xs"
                      value={form.diaChiGiao}
                      onChange={(e) => update("diaChiGiao", e.target.value)}
                      placeholder="Địa chỉ chi tiết nơi nhận hàng..."
                    />
                  </div>
                </div>

                {/* Ảnh vật tư & màu đồng bộ trực tiếp từ Kho Phụ Liệu */}
                {orderItems.length > 0 && (
                  <div className="rounded-2xl border border-teal-200/80 dark:border-teal-900/50 bg-teal-50/40 dark:bg-teal-950/15 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                        <ImageIcon className="h-4 w-4 text-teal-600" />
                        <span>Hình ảnh vật tư &amp; màu đặt NCC (lấy từ Kho Phụ Liệu)</span>
                      </span>
                      <span className="text-[11px] text-teal-700/80 dark:text-teal-300/80">
                        Bấm vào ảnh để xem rõ chi tiết màu &amp; mã vật tư
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {orderItems.map((item) => {
                        const vis = resolveOrderItemAccessoryVisual(item, warehouseVisualLookup);
                        const imgUrl = vis.hinhAnh || item.hinhAnh;
                        const colorLabel = item.mauSac || vis.mauSac;
                        return (
                          <div
                            key={`preview-${item.id}`}
                            className="flex items-center gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 shadow-2xs"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                imgUrl &&
                                setZoomMaterialImg({
                                  url: imgUrl,
                                  caption: `${item.maVatTu ? `${item.maVatTu} · ` : ""}${item.tenVatTu}${colorLabel ? ` · Màu: ${colorLabel}` : ""}`,
                                })
                              }
                              className={`shrink-0 ${imgUrl ? "cursor-zoom-in hover:ring-2 hover:ring-teal-500 rounded-xl transition" : "cursor-default"}`}
                            >
                              <MaterialThumbnail
                                maMau={item.maVatTu}
                                tenMau={item.tenVatTu}
                                category={vis.category}
                                loai={vis.loai}
                                mauSac={colorLabel}
                                hinhAnh={imgUrl}
                                size="lg"
                              />
                            </button>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {item.maVatTu && (
                                  <span className="font-mono text-[11px] font-black px-1.5 py-0.2 rounded bg-teal-50 text-teal-800 border border-teal-200">
                                    {item.maVatTu}
                                  </span>
                                )}
                                {colorLabel && (
                                  <span className="text-[11px] font-bold px-2 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                    Màu: {colorLabel}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                                {item.tenVatTu}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                SL đặt: <b className="text-rose-600">{(item.soLuong || 0).toLocaleString("vi-VN")} {item.donVi}</b>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Đính kèm hình ảnh mẫu gửi NCC */}
                <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/30 p-4 dark:bg-emerald-950/10">
                  <ImageUploader
                    files={files}
                    onChange={setFiles}
                    category="Ảnh mẫu vật tư"
                    accept="image/*"
                    label="Hình mẫu gửi nhà dệt / NCC"
                    hint="Ảnh mẫu bo cổ, màu sắc thực tế hoặc tài liệu kỹ thuật."
                  />
                </div>

                {/* ============================================================== */}
                {/* 3. THẺ TỔNG KẾT TÀI CHÍNH - MÀU XANH LÁ SÁNG HƠN RỰC RỠ        */}
                {/* ============================================================== */}
                <div className="rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-600 to-emerald-600 text-white p-5 shadow-lg shadow-emerald-600/15">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                      <div>
                        <div className="text-emerald-100 font-medium">Tiền mua NCC</div>
                        <div className="text-lg sm:text-xl font-black font-mono mt-0.5">
                          {formatVND(totals.tienMua)}
                        </div>
                      </div>

                      <div>
                        <div className="text-emerald-100 font-medium">Tổng giá vốn</div>
                        <div className="text-lg sm:text-xl font-black font-mono mt-0.5">
                          {formatVND(totals.giaVon)}
                        </div>
                      </div>

                      {orderPurpose === "customer" && (
                        <>
                          <div>
                            <div className="text-emerald-100 font-medium">Doanh thu bán</div>
                            <div className="text-lg sm:text-xl font-black font-mono mt-0.5">
                              {formatVND(totals.doanhThu)}
                            </div>
                          </div>

                          <div>
                            <div className="text-emerald-100 font-medium">Lợi nhuận dự kiến</div>
                            <div className="text-lg sm:text-xl font-black font-mono mt-0.5 text-amber-200">
                              {formatVND(totals.loiNhuan)}
                              <span className="text-xs font-normal text-emerald-100 ml-1">
                                ({totals.bienLoiNhuan.toFixed(1)}%)
                              </span>
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => printOrder(orderPurpose === "internal" ? "ncc" : "customer")}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold shadow-xs transition cursor-pointer backdrop-blur-xs"
                      >
                        <Printer className="h-4 w-4" /> In Phiếu
                      </button>
                      <button
                        type="button"
                        onClick={saveDraft}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-black shadow-md transition active:scale-95 cursor-pointer"
                      >
                        <Save className="h-4 w-4 text-emerald-700" /> Lưu Đơn Đặt Hàng
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </section>
        </>
      )}

      {/* Modal Tạo Bo Cổ Sọc Mới (dùng cho Đặt Nội Bộ MIMIN & Đơn Khách) */}
      <BoSocCreatorModal
        open={showBoSocModal}
        onClose={() => {
          setShowBoSocModal(false);
          setBoSocPrefill(null);
        }}
        orderPurpose={orderPurpose}
        existingCodes={allMaterials.map((m) => m.maMau)}
        colorPresets={boColorPresets}
        initialHint={search}
        prefill={boSocPrefill}
        onCreate={handleCreateBoSoc}
      />

      {/* Modal Thêm Mẫu Mới Nhanh */}
      <CrudModal
        open={showCustom}
        onClose={() => setShowCustom(false)}
        onSubmit={addCustom}
        title="Thêm Mẫu Vật Tư / Dệt Mới"
        fields={customFields}
      />

      {/* Modal Chuyển Tiếp Phiếu Cắt & Đặt Bo Sang Nhóm Zalo NCC */}
      <ChuyenTiepZaloModal
        open={Boolean(zaloShareOrder)}
        onClose={() => {
          setZaloShareOrder(null);
          setZaloBatchSourceIds([]);
        }}
        order={zaloShareOrder}
        zaloConfig={zaloConfig}
        khoPhuLieuList={warehouseMaterials}
        onConfigUpdated={setZaloConfig}
        onOpenSettings={() => setShowZaloSettings(true)}
        onOrderZaloSent={handleMarkZaloSent}
      />

      {/* Modal Cài Đặt Link Nhóm Zalo NCC */}
      <CaiDatNhomZaloModal
        open={showZaloSettings}
        onClose={() => setShowZaloSettings(false)}
        config={zaloConfig}
        nccList={nccList}
        updatedBy={user?.name}
        onSaved={setZaloConfig}
      />

      {/* Popup Thông Báo Đơn Hàng Mới Cho User NCC */}
      {isAccessorySupplier && (
        <SupplierNewOrderPopup
          open={showNewOrderPopup}
          newOrders={supplierNewOrders}
          supplierName={matchedSupplierEntity?.ten_ncc || user?.name || "Nhà Cung Cấp"}
          nccInfo={matchedSupplierEntity}
          lenhCatList={dsLenhCat}
          onAcceptOrder={async (order) => {
            await updateStatus(order.id, "NCC xác nhận", user?.name || user?.email || "NCC");
            toast.success(`${order.maPhieu}: Đã xác nhận nhận đơn sản xuất`);
          }}
          onViewDetails={(order) => {
            setActiveTab("list");
            setSupplierDetailOrderId(order.id);
          }}
          onDismissAll={dismissSupplierNewOrderPopup}
        />
      )}

      {zoomMaterialImg && (
        <div
          className="fixed inset-0 z-[10050] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomMaterialImg(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-3 max-w-lg w-full space-y-2.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {zoomMaterialImg.caption}
              </div>
              <button
                type="button"
                onClick={() => setZoomMaterialImg(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomMaterialImg.url}
              alt={zoomMaterialImg.caption}
              className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>
      )}

      <PhieuDatPrintPreviewModal
        open={Boolean(quickPrintPreview)}
        onClose={() => setQuickPrintPreview(null)}
        order={quickPrintPreview?.order || null}
        target={quickPrintPreview?.target || "ncc"}
        supplier={
          quickPrintPreview
            ? nccList.find(
                (n) =>
                  n.ma_ncc === quickPrintPreview.order.maNcc ||
                  n.id === quickPrintPreview.order.maNcc
              )
            : null
        }
        customer={
          quickPrintPreview
            ? khachHangList.find(
                (k) =>
                  k.maKH === quickPrintPreview.order.maKhachHang ||
                  k.id === quickPrintPreview.order.maKhachHang
              )
            : null
        }
        lenhCatList={dsLenhCat}
        visualLookup={warehouseVisualLookup}
      />
    </div>
  );
}

function Title({ icon: Icon, text, sub }: { icon: typeof Package; text: string; sub: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="rounded-xl bg-emerald-100 p-2 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">{text}</h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.2">{sub}</p>
      </div>
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
    </div>
  );
}

function Money({
  label,
  value,
  onChange,
  accent,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  accent?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{label}</label>
      <div className="relative">
        <input
          type="number"
          min="0"
          className={`input font-mono font-bold pr-7 ${
            accent ? "text-emerald-600 dark:text-emerald-400" : ""
          }`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">đ</span>
      </div>
    </div>
  );
}
