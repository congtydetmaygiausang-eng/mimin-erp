"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Scissors,
  Search,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Shirt,
  Factory,
  Calendar,
  RefreshCw,
  Eye,
  Edit3,
  PackageCheck,
  Check,
  Phone,
  Package,
  ShoppingCart,
  Database,
  ChevronDown,
  ChevronUp,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { KHO_VAT_TU } from "@/lib/data/real-data";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { nhapKhoTuPhieuDatNcc } from "@/lib/kho-phu-lieu-sync";
import { LOAI_SP_LABELS, type LenhCat } from "@/lib/data/lenh-cat-store";
import {
  useDieuPhoiKHSX,
  type ThongTinDieuPhoi,
} from "@/lib/data/dieu-phoi-khsx-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { useSession } from "@/components/session-provider";
import {
  danhGiaRuiRoTienDoBo,
  extractPoLenhCatIds,
  getRemainingOrderQtyForLine,
  phanBoTonKhoKhaDungChoDanhSach,
  phanTichVatTuLenhCat,
  tinhTongHopThieuVatTuToanCuc,
  type PhanTichVatTuLenhCat,
  type VatTuKhoLine,
} from "@/lib/dieu-phoi-vat-tu";
import {
  ChuyenTiepZaloModal,
  CaiDatNhomZaloModal,
} from "@/app/(main)/phieu-dat-ncc-phu-lieu/chuyen-tiep-zalo-modal";
import {
  EMPTY_ZALO_GROUP_CONFIG,
  fetchZaloGroupConfigFromSupabase,
  type ZaloNccGroupConfig,
} from "@/lib/zalo-ncc-share";
import {
  MaterialThumbnail,
  isRealMaterialImage,
} from "@/app/(main)/phieu-dat-ncc-phu-lieu/material-thumbnail";
import { getFabricSwatchImage } from "@/lib/fabric-swatches";
import { DieuPhoiLenhCatModal } from "./DieuPhoiLenhCatModal";
import { DatVatTuNhanhModal } from "./DatVatTuNhanhModal";

interface KeHoachSXTongHopViewProps {
  dsLenhCat: LenhCat[];
  onZoomImg: (url: string) => void;
  onViewLenhCat: (lenhCatId: string) => void;
}

type QuickFilter = "all" | "thieu_bo" | "thieu_vai" | "thieu_nvt" | "chua_xuong" | "san_sang";

interface OrderModalTarget {
  title: string;
  lenhCatId?: string;
  lenhCatIds?: string[];
  lenhCatBreakdowns?: PhieuDatNccPhuLieu["lenhCatBreakdowns"];
  nhom: "vai" | "bo" | "nvt";
  lines: VatTuKhoLine[];
}

function fmtNum(val: number): string {
  return Number(val || 0).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
}

function MaterialBreakdownList({
  items,
  emptyLabel,
  defaultExpanded = false,
  onZoomImg,
  onOpenZaloForMaPhieu,
}: {
  items: VatTuKhoLine[];
  emptyLabel: string;
  defaultExpanded?: boolean;
  onZoomImg?: (url: string) => void;
  onOpenZaloForMaPhieu?: (maPhieu: string) => void;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (items.length === 0) {
    return <p className="text-[11px] text-slate-400 italic py-1">{emptyLabel}</p>;
  }

  // Ưu tiên hiển thị các mã đang thiếu lên trước
  const sorted = [...items].sort((a, b) => {
    const aThieu = a.thieu > 0 || !a.matchedInKho ? 0 : 1;
    const bThieu = b.thieu > 0 || !b.matchedInKho ? 0 : 1;
    if (aThieu !== bThieu) return aThieu - bThieu;
    return b.thieu - a.thieu;
  });

  const limit = 4;
  const visible = expanded ? sorted : sorted.slice(0, limit);
  const hiddenCount = sorted.length - limit;

  return (
    <div className="space-y-1.5">
      {visible.map((line) => {
        const isShort = line.thieu > 0 || !line.matchedInKho;
        const mauAoList = line.mauAoChiTiet || [];
        const hasRealKhoImg = isRealMaterialImage(
          line.hinhAnhVatTu,
          line.nhom === "bo"
            ? "bo_co"
            : line.nhom === "vai"
            ? "kho_vai"
            : line.sku.toUpperCase().startsWith("NUT-")
            ? "nut"
            : "phu_lieu"
        );
        const hasThumbnails =
          mauAoList.some((m) => Boolean(m.img)) || Boolean(line.hinhAnhVatTu) || line.nhom !== "vai";
        const khoBadgeLabel = line.nhom === "bo" ? "Bo" : line.nhom === "vai" ? "Vải" : "NVT";
        const khoBadgeStyle =
          line.nhom === "bo"
            ? "bg-rose-700/85"
            : line.nhom === "vai"
            ? "bg-amber-700/85"
            : "bg-sky-700/85";
        return (
          <div
            key={line.key}
            className={`rounded-lg px-2 py-1.5 text-[11px] border ${
              isShort
                ? "bg-white/90 dark:bg-slate-900/80 border-rose-200/80 dark:border-rose-900/50"
                : "bg-white/70 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                {hasThumbnails && (
                  <div className="flex items-center gap-1 shrink-0 pt-0.5">
                    {mauAoList
                      .filter((m) => Boolean(m.img))
                      .slice(0, line.nhom === "nvt" ? 1 : 2)
                      .map((m, idx) => {
                        const partLabel =
                          m.boPhan === "quan" ? "Quần" : m.boPhan === "chung" ? "Mẫu" : "Áo";
                        return (
                          <button
                            key={`${m.tenMau}-${idx}`}
                            type="button"
                            onClick={() => onZoomImg?.(m.img!)}
                            title={`${partLabel}: ${m.tenMau}${m.mauPhoi?.length ? ` · Phối: ${m.mauPhoi.join(", ")}` : ""} (Bấm xem lớn)`}
                            className="relative w-9 h-9 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 shrink-0 cursor-zoom-in group"
                          >
                            <img
                              src={m.img}
                              alt={`${partLabel} ${m.tenMau}`}
                              className="w-full h-full object-cover group-hover:scale-110 transition duration-150"
                            />
                            <span className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[8px] font-bold leading-tight text-center">
                              {partLabel}
                            </span>
                          </button>
                        );
                      })}
                    {hasRealKhoImg && line.hinhAnhVatTu ? (
                      <button
                        type="button"
                        onClick={() => onZoomImg?.(line.hinhAnhVatTu!)}
                        title={`Ảnh ${line.tenVT} từ kho (Bấm xem lớn)`}
                        className="relative w-9 h-9 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 shrink-0 cursor-zoom-in group"
                      >
                        <img
                          src={line.hinhAnhVatTu}
                          alt={line.tenVT}
                          className="w-full h-full object-cover group-hover:scale-110 transition duration-150"
                        />
                        <span className={`absolute bottom-0 inset-x-0 ${khoBadgeStyle} text-white text-[8px] font-bold leading-tight text-center`}>
                          {khoBadgeLabel}
                        </span>
                      </button>
                    ) : line.nhom !== "vai" ? (
                      <MaterialThumbnail
                        maMau={line.sku}
                        tenMau={line.tenVT}
                        category={
                          line.nhom === "bo"
                            ? "bo_co"
                            : line.sku.toUpperCase().startsWith("NUT-")
                            ? "nut"
                            : "phu_lieu"
                        }
                        mauSac={line.mauSac}
                        hinhAnh={line.hinhAnhVatTu}
                        size="sm"
                        className="!w-9 !h-9 !rounded-md shrink-0"
                      />
                    ) : null}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-800 dark:text-slate-100 truncate" title={line.tenVT}>
                    {line.tenVT}
                  </div>
                  <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-1">
                    {line.sku && <span className="font-mono">{line.sku}</span>}
                    {line.dsMauLienQuan.length > 0 && line.nhom === "vai" && (
                      <span className="truncate">· {line.dsMauLienQuan.join(", ")}</span>
                    )}
                  </div>
                  {line.nhom === "bo" && mauAoList.length > 0 && (
                    <div className="mt-0.5 space-y-0.5">
                      {mauAoList.map((m, idx) => (
                        <div key={`${m.tenMau}-info-${idx}`} className="text-[10px] text-slate-600 dark:text-slate-300 leading-snug">
                          Áo: <b className="text-slate-800 dark:text-slate-100">{m.tenMau}</b> ({fmtNum(m.sl)} SP)
                          {m.mauPhoi && m.mauPhoi.length > 0 && (
                            <span className="text-amber-700 dark:text-amber-300 font-medium">
                              {" "}· Phối: {m.mauPhoi.join(", ")}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0 font-mono">
                <div className="text-[10px] text-slate-500">
                  Cần <b className="text-slate-800 dark:text-slate-200">{fmtNum(line.canDung)}</b> · Kho{" "}
                  <b className={line.tonKho > 0 ? "text-teal-700 dark:text-teal-400" : "text-rose-600"}>
                    {fmtNum(line.tonKho)}
                  </b>{" "}
                  {line.dvt}
                </div>
                {!line.matchedInKho ? (
                  <span className="text-[10px] font-bold text-amber-600">Chưa có mã trong kho</span>
                ) : line.thieu > 0 ? (
                  <span className="text-[10px] font-black text-rose-600">
                    Thiếu {fmtNum(line.thieu)} {line.dvt}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-emerald-600">✓ Đủ kho</span>
                )}
                {(line.daGiuChoLenhTruoc || 0) > 0 && (
                  <div className="text-[9px] font-sans font-medium text-amber-700 dark:text-amber-300 mt-0.5 max-w-[190px] ml-auto leading-tight">
                    Kho {fmtNum(line.tonKhoGoc ?? line.tonKho)} (đã giữ {fmtNum(line.daGiuChoLenhTruoc || 0)} cho lệnh trước → khả dụng {fmtNum(line.tonKhaDung ?? line.tonKho)})
                  </div>
                )}
              </div>
            </div>

            {line.skuThayThe && (line.tonKhoThayThe || 0) > 0 && (
              <div className="mt-0.5 text-[10px] text-sky-700 dark:text-sky-400 font-medium">
                Gợi ý kho có mã {line.skuThayThe}: {fmtNum(line.tonKhoThayThe || 0)} {line.dvt}
              </div>
            )}

            {line.dsPhieuDatOpen.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {line.dsPhieuDatOpen.map((po) => (
                  <button
                    key={po.maPhieu}
                    type="button"
                    onClick={() => onOpenZaloForMaPhieu?.(po.maPhieu)}
                    title="Bấm để mở phiếu gửi Zalo NCC ngay tại đây"
                    className="px-1.5 py-0.5 rounded bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-200/70 text-[9.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <span>
                      Đã đặt {po.maPhieu}: {fmtNum(po.soLuong)} ({po.trangThai})
                    </span>
                    <Send className="w-2.5 h-2.5 text-sky-600" />
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full py-1 text-[11px] font-bold text-teal-700 dark:text-teal-400 hover:underline flex items-center justify-center gap-1 cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Thu gọn</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Xem thêm {hiddenCount} vật tư nữa</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}

export function KeHoachSXTongHopView({
  dsLenhCat,
  onZoomImg,
  onViewLenhCat,
}: KeHoachSXTongHopViewProps) {
  const { user } = useSession();
  const { list: dsNcc } = useNhaCungCap();
  const { orders: dsPhieuDat, loading: loadingPhieuDat, saveOrder } = usePhieuDatNcc();
  const {
    dieuPhoiMap,
    liveKhoVai,
    liveKhoPhuLieu,
    loadingKho,
    storageMode,
    refreshLiveKho,
    getDieuPhoi,
    capNhatDieuPhoi,
    toggleDuBo,
    toggleDuVai,
    toggleDuNvt,
  } = useDieuPhoiKHSX(dsLenhCat, dsPhieuDat, loadingPhieuDat);

  const [activeTab, setActiveTab] = useState<"chua_lam" | "hoan_thanh">("chua_lam");
  const [search, setSearch] = useState("");
  const [filterThieu, setFilterThieu] = useState<QuickFilter>("all");
  const [showGlobalShortage, setShowGlobalShortage] = useState(false);

  const [selectedLC, setSelectedLC] = useState<LenhCat | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [orderModalTarget, setOrderModalTarget] = useState<OrderModalTarget | null>(null);

  const [zaloConfig, setZaloConfig] = useState<ZaloNccGroupConfig>(EMPTY_ZALO_GROUP_CONFIG);
  const [zaloModalOrder, setZaloModalOrder] = useState<PhieuDatNccPhuLieu | null>(null);
  const [showZaloSettings, setShowZaloSettings] = useState(false);
  const [importingPoId, setImportingPoId] = useState<string | null>(null);
  const [selectedGlobalKeys, setSelectedGlobalKeys] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchZaloGroupConfigFromSupabase().then((cfg) => {
      if (active) setZaloConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const poByMaPhieu = useMemo(() => {
    const m = new Map<string, PhieuDatNccPhuLieu>();
    for (const po of dsPhieuDat) {
      if (po.maPhieu) m.set(po.maPhieu.trim().toUpperCase(), po);
    }
    return m;
  }, [dsPhieuDat]);

  const openZaloForMaPhieu = (maPhieu: string) => {
    const found = poByMaPhieu.get(maPhieu.trim().toUpperCase());
    if (!found) {
      toast.info(`Không tìm thấy phiếu đặt ${maPhieu} trong danh sách hiện tại.`);
      return;
    }
    setZaloModalOrder(found);
  };

  const handleOrderZaloSent = async (order: PhieuDatNccPhuLieu) => {
    const now = new Date().toISOString();
    const staffName = user?.name || user?.email || "Hồ Minh Sang";
    const updated: PhieuDatNccPhuLieu = {
      ...order,
      zaloSentAt: now,
      zaloSentBy: staffName,
    };
    await saveOrder(updated);
    setZaloModalOrder(updated);
  };

  const handleConfirmPoArrived = async (po: PhieuDatNccPhuLieu) => {
    const staffName = user?.name || user?.email || "Hồ Minh Sang";
    setImportingPoId(po.id);
    try {
      const res = await nhapKhoTuPhieuDatNcc({
        order: po,
        standardCatalog: KHO_VAT_TU,
        nguoiThucHien: staffName,
      });
      const now = new Date().toISOString();
      await saveOrder({
        ...po,
        trangThai: "Đã giao",
        daNhapKhoAt: po.daNhapKhoAt || now,
        daNhapKhoBy: po.daNhapKhoBy || staffName,
        lichSuTrangThai: [
          ...(po.lichSuTrangThai || []),
          { trangThai: "Đã giao", thoiGian: now, nguoiCapNhat: staffName },
        ],
      });

      const affectedLcs = extractPoLenhCatIds(po);
      for (const lcId of affectedLcs) {
        if (dieuPhoiMap[lcId]?.trangThaiBo === "cho_det") {
          capNhatDieuPhoi(lcId, { trangThaiBo: "tu_dong" }, staffName);
        }
      }

      await refreshLiveKho();
      if (res.alreadyImported) {
        toast.info(`Phiếu ${po.maPhieu} đã nhập kho trước đó — đã chuyển Đã giao & mở khóa lệnh!`);
      } else if (res.importedItems.length > 0) {
        const preview = res.importedItems
          .slice(0, 3)
          .map((s) => `${s.sku}: +${fmtNum(s.qtyAdded)}`)
          .join(", ");
        toast.success(`Đã nhập kho ${po.maPhieu} (${preview}) & chuyển Đã giao!`);
      } else {
        toast.success(`Đã xác nhận ${po.maPhieu} Đã giao & cập nhật KHSX!`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể nhập kho từ phiếu đặt");
    } finally {
      setImportingPoId(null);
    }
  };

  const nccSummaries = useMemo(
    () =>
      dsNcc.map((n) => ({
        ma_ncc: n.ma_ncc,
        ten_ncc: n.ten_ncc,
        loai: n.loai,
        chuyen_mon: n.loai,
        nguoi_lh: n.nguoi_lh,
        sdt: n.sdt,
      })),
    [dsNcc]
  );

  // Phân loại & bóc tách 100% vật tư từng Lệnh cắt với Kho Vải + Kho Phụ Liệu sống + Phân bổ tồn kho khả dụng (Available-to-Promise)
  const { listChuaLam, listHoanThanh, analysisById } = useMemo(() => {
    const rawChuaLam: { lc: LenhCat; dp: ThongTinDieuPhoi; bd: PhanTichVatTuLenhCat }[] = [];
    const hoanThanh: { lc: LenhCat; dp: ThongTinDieuPhoi; bd: PhanTichVatTuLenhCat }[] = [];
    const map = new Map<string, PhanTichVatTuLenhCat>();

    dsLenhCat.forEach((lc) => {
      const dp = getDieuPhoi(lc);
      const bd = phanTichVatTuLenhCat(lc, {
        khoVaiList: liveKhoVai.map((v) => ({
          ...v,
          hinhAnh:
            (v as { imageUrl?: string }).imageUrl ||
            (v as { hinhAnh?: string }).hinhAnh ||
            getFabricSwatchImage(v.mauSac || v.tenVT, v.maVT),
        })),
        khoPhuLieuList: liveKhoPhuLieu,
        nhaCungCapList: nccSummaries,
        phieuDatNccList: dsPhieuDat,
      });

      const isFinished = lc.trangThai === "HoanThanh" || dp.buocHienTai === "hoan_thanh";
      if (isFinished) {
        map.set(lc.id, bd);
        hoanThanh.push({ lc, dp, bd });
      } else {
        rawChuaLam.push({ lc, dp, bd });
      }
    });

    const allocatedChuaLam = phanBoTonKhoKhaDungChoDanhSach(
      rawChuaLam.map((item) => ({
        lc: item.lc,
        bd: item.bd,
        dp: item.dp,
      }))
    );

    const chuaLam = allocatedChuaLam.map(({ lc, bd, dp }) => {
      const rawDp = dieuPhoiMap[lc.id];
      const hasOpenBoPo = bd.boItems.some((b) => b.dsPhieuDatOpen.length > 0);
      const isAutoBo =
        !rawDp ||
        !rawDp.trangThaiBo ||
        rawDp.trangThaiBo === "tu_dong" ||
        (rawDp.trangThaiBo === "cho_det" && !loadingPhieuDat && !hasOpenBoPo);
      const isAutoVai = !rawDp || !rawDp.trangThaiVai || rawDp.trangThaiVai === "tu_dong";
      const isAutoNvt = !rawDp || !rawDp.trangThaiNvt || rawDp.trangThaiNvt === "tu_dong";

      const effectiveDp: ThongTinDieuPhoi = {
        ...dp,
        ...(isAutoBo
          ? { trangThaiBo: !bd.coBoCo || bd.isDuBoTheoKho ? "du_bo" : "thieu_bo" }
          : {}),
        ...(isAutoVai
          ? { trangThaiVai: bd.isDuVaiTheoKho ? "du_vai" : "thieu_vai" }
          : {}),
        ...(isAutoNvt
          ? { trangThaiNvt: bd.isDuNvtTheoKho ? "du_nvt" : "thieu_nvt" }
          : {}),
      };
      map.set(lc.id, bd);
      return { lc, dp: effectiveDp, bd };
    });

    return { listChuaLam: chuaLam, listHoanThanh: hoanThanh, analysisById: map };
  }, [
    dieuPhoiMap,
    dsLenhCat,
    dsPhieuDat,
    getDieuPhoi,
    liveKhoPhuLieu,
    liveKhoVai,
    loadingPhieuDat,
    nccSummaries,
  ]);

  const globalShortages = useMemo(
    () => tinhTongHopThieuVatTuToanCuc(listChuaLam.map((x) => x.bd)),
    [listChuaLam]
  );

  // Bộ đếm KPI tổng hợp
  const thongKe = useMemo(() => {
    let thieuBo = 0;
    let thieuVai = 0;
    let thieuNvt = 0;
    let chuaXuong = 0;
    let sanSang = 0;
    let tongBoThieuSL = 0;
    let tongVaiThieuKg = 0;
    let tongNvtMaThieu = 0;

    listChuaLam.forEach(({ dp, bd }) => {
      const boOk = !bd.coBoCo || dp.trangThaiBo === "du_bo";
      const vaiOk = dp.trangThaiVai === "du_vai";
      const nvtOk = dp.trangThaiNvt === "du_nvt";
      const xuongOk = !!dp.tenXuongMay;

      if (!boOk) {
        thieuBo++;
        tongBoThieuSL += bd.tongBoThieu;
      }
      if (!vaiOk) {
        thieuVai++;
        tongVaiThieuKg += bd.tongVaiThieuKg;
      }
      if (!nvtOk) {
        thieuNvt++;
        tongNvtMaThieu += bd.tongNvtThieuItems;
      }
      if (!xuongOk) chuaXuong++;
      if (boOk && vaiOk && nvtOk && xuongOk) sanSang++;
    });

    return {
      tongDangChuanBi: listChuaLam.length,
      thieuBo,
      thieuVai,
      thieuNvt,
      chuaXuong,
      sanSang,
      tongHoanThanh: listHoanThanh.length,
      tongBoThieuSL: Math.round(tongBoThieuSL),
      tongVaiThieuKg: Math.round(tongVaiThieuKg * 10) / 10,
      tongNvtMaThieu,
    };
  }, [listChuaLam, listHoanThanh]);

  const currentDisplayList = useMemo(() => {
    const target = activeTab === "chua_lam" ? listChuaLam : listHoanThanh;
    const q = search.trim().toLowerCase();

    return target.filter(({ lc, dp, bd }) => {
      if (activeTab === "chua_lam") {
        if (filterThieu === "thieu_bo" && (!bd.coBoCo || dp.trangThaiBo === "du_bo")) return false;
        if (filterThieu === "thieu_vai" && dp.trangThaiVai === "du_vai") return false;
        if (filterThieu === "thieu_nvt" && dp.trangThaiNvt === "du_nvt") return false;
        if (filterThieu === "chua_xuong" && dp.tenXuongMay) return false;
        if (filterThieu === "san_sang") {
          const isFull =
            (!bd.coBoCo || dp.trangThaiBo === "du_bo") &&
            dp.trangThaiVai === "du_vai" &&
            dp.trangThaiNvt === "du_nvt" &&
            !!dp.tenXuongMay;
          if (!isFull) return false;
        }
      }

      if (!q) return true;
      const matchLC = lc.id.toLowerCase().includes(q);
      const matchSP = (lc.tenSP || "").toLowerCase().includes(q) || (lc.maSP || "").toLowerCase().includes(q);
      const matchVai = bd.vaiItems.some(
        (v) => v.tenVT.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q) || v.mauSac.toLowerCase().includes(q)
      );
      const matchBo = bd.boItems.some(
        (b) => b.tenVT.toLowerCase().includes(q) || b.sku.toLowerCase().includes(q) || b.mauSac.toLowerCase().includes(q)
      );
      const matchNvt = bd.nvtItems.some(
        (n) => n.tenVT.toLowerCase().includes(q) || n.sku.toLowerCase().includes(q)
      );
      const matchXuong =
        (dp.tenXuongMay || "").toLowerCase().includes(q) ||
        (dp.tenXuongInTheu || "").toLowerCase().includes(q);

      return matchLC || matchSP || matchVai || matchBo || matchNvt || matchXuong;
    });
  }, [activeTab, listChuaLam, listHoanThanh, search, filterThieu]);

  return (
    <div className="space-y-4 animate-fade-in w-full">
      {/* 1. TOP 4 KPI METRICS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        {/* Card 1 */}
        <div
          onClick={() => {
            setActiveTab("chua_lam");
            setFilterThieu("all");
          }}
          className={`bg-white dark:bg-slate-900 rounded-2xl p-4 border transition-all cursor-pointer shadow-xs hover:shadow-sm ${
            filterThieu === "all" && activeTab === "chua_lam"
              ? "border-teal-500 ring-2 ring-teal-500/20"
              : "border-slate-200/90 dark:border-slate-800 hover:border-teal-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Lệnh đang chuẩn bị
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 flex items-center justify-center text-teal-700 dark:text-teal-400 border border-teal-200/60">
              <Scissors className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight my-1 text-slate-900 dark:text-white">
            {thongKe.tongDangChuanBi} <span className="text-xs font-normal text-slate-400">lệnh</span>
          </div>
          <div className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
            {thongKe.sanSang} lệnh đủ 4/4 điều kiện triển khai
          </div>
        </div>

        {/* Card 2: Thiếu Bo Cổ */}
        <div
          onClick={() => {
            setActiveTab("chua_lam");
            setFilterThieu(filterThieu === "thieu_bo" ? "all" : "thieu_bo");
          }}
          className={`bg-white dark:bg-slate-900 rounded-2xl p-4 border transition-all cursor-pointer shadow-xs hover:shadow-sm ${
            filterThieu === "thieu_bo" && activeTab === "chua_lam"
              ? "border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/20"
              : "border-rose-200/80 dark:border-rose-900/40 hover:border-rose-400"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
              Thiếu Bo Cổ
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400 border border-rose-200/60">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight my-1 text-rose-600 dark:text-rose-400">
            {thongKe.thieuBo} <span className="text-xs font-medium text-slate-400">lệnh</span>
          </div>
          <div className="text-[11px] text-rose-600/90 font-semibold">
            Thiếu ~{fmtNum(thongKe.tongBoThieuSL)} bộ · Liên hệ đặt bo ngay
          </div>
        </div>

        {/* Card 3: Thiếu Vải */}
        <div
          onClick={() => {
            setActiveTab("chua_lam");
            setFilterThieu(filterThieu === "thieu_vai" ? "all" : "thieu_vai");
          }}
          className={`bg-white dark:bg-slate-900 rounded-2xl p-4 border transition-all cursor-pointer shadow-xs hover:shadow-sm ${
            filterThieu === "thieu_vai" && activeTab === "chua_lam"
              ? "border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/20"
              : "border-amber-200/80 dark:border-amber-900/40 hover:border-amber-400"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              Thiếu Vải (Kho Vải)
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400 border border-amber-200/60">
              <Shirt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight my-1 text-amber-600 dark:text-amber-400">
            {thongKe.thieuVai} <span className="text-xs font-medium text-slate-400">lệnh</span>
          </div>
          <div className="text-[11px] text-amber-600/90 font-semibold">
            Thiếu ~{fmtNum(thongKe.tongVaiThieuKg)} kg · Cần cấp vải thêm
          </div>
        </div>

        {/* Card 4: Thiếu Phụ liệu / NVT khác */}
        <div
          onClick={() => {
            setActiveTab("chua_lam");
            setFilterThieu(filterThieu === "thieu_nvt" ? "all" : "thieu_nvt");
          }}
          className={`bg-white dark:bg-slate-900 rounded-2xl p-4 border transition-all cursor-pointer shadow-xs hover:shadow-sm ${
            filterThieu === "thieu_nvt" && activeTab === "chua_lam"
              ? "border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/20"
              : "border-sky-200/80 dark:border-sky-900/40 hover:border-sky-400"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-700 dark:text-sky-400 uppercase tracking-wider">
              Thiếu Phụ Liệu &amp; NVT
            </span>
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center text-sky-600 dark:text-sky-400 border border-sky-200/60">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight my-1 text-sky-600 dark:text-sky-400">
            {thongKe.thieuNvt} <span className="text-xs font-medium text-slate-400">lệnh</span>
          </div>
          <div className="text-[11px] text-sky-600/90 font-semibold">
            {thongKe.tongNvtMaThieu} dòng thiếu · {thongKe.chuaXuong} lệnh chưa gán xưởng
          </div>
        </div>
      </div>

      {/* 2. THANH ĐIỀU HƯỚNG + TRẠNG THÁI ĐỒNG BỘ SUPABASE + BẢNG GOM ĐẶT */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs rounded-2xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/60 dark:border-slate-700/60 w-full sm:w-fit shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab("chua_lam");
                setFilterThieu("all");
              }}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === "chua_lam"
                  ? "bg-teal-700 text-white shadow-xs dark:bg-teal-600"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Đang Chuẩn Bị Triển Khai</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                activeTab === "chua_lam" ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-700"
              }`}>
                {thongKe.tongDangChuanBi}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("hoan_thanh");
                setFilterThieu("all");
              }}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === "hoan_thanh"
                  ? "bg-teal-700 text-white shadow-xs dark:bg-teal-600"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mục Đã Hoàn Thành</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                activeTab === "hoan_thanh" ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-700"
              }`}>
                {thongKe.tongHoanThanh}
              </span>
            </button>
          </div>

          {activeTab === "chua_lam" && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tab-scroll-mobile">
              <button
                type="button"
                onClick={() => setFilterThieu("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  filterThieu === "all" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Tất cả ({thongKe.tongDangChuanBi})
              </button>
              <button
                type="button"
                onClick={() => setFilterThieu("thieu_bo")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  filterThieu === "thieu_bo"
                    ? "bg-rose-600 text-white"
                    : "bg-rose-50 text-rose-700 border border-rose-200/60"
                }`}
              >
                Thiếu Bo ({thongKe.thieuBo})
              </button>
              <button
                type="button"
                onClick={() => setFilterThieu("thieu_vai")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  filterThieu === "thieu_vai"
                    ? "bg-amber-600 text-white"
                    : "bg-amber-50 text-amber-700 border border-amber-200/60"
                }`}
              >
                Thiếu Vải ({thongKe.thieuVai})
              </button>
              <button
                type="button"
                onClick={() => setFilterThieu("thieu_nvt")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  filterThieu === "thieu_nvt"
                    ? "bg-sky-600 text-white"
                    : "bg-sky-50 text-sky-700 border border-sky-200/60"
                }`}
              >
                Thiếu NVT ({thongKe.thieuNvt})
              </button>
              <button
                type="button"
                onClick={() => setFilterThieu("chua_xuong")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  filterThieu === "chua_xuong"
                    ? "bg-indigo-600 text-white"
                    : "bg-indigo-50 text-indigo-700 border border-indigo-200/60"
                }`}
              >
                Chưa gán xưởng ({thongKe.chuaXuong})
              </button>
              <button
                type="button"
                onClick={() => setFilterThieu("san_sang")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  filterThieu === "san_sang"
                    ? "bg-emerald-600 text-white"
                    : "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                }`}
              >
                ✓ Sẵn sàng ({thongKe.sanSang})
              </button>
            </div>
          )}
        </div>

        {/* Search + Đồng bộ kho + Nút gom vật tư thiếu */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
              placeholder="Tìm mã lệnh cắt, tên SP, vải, bo cổ, phụ liệu (thun, dây kéo, nút...) hoặc xưởng..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 justify-end">
            {globalShortages.length > 0 && (
              <button
                type="button"
                onClick={() => setShowGlobalShortage((v) => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                  showGlobalShortage
                    ? "bg-rose-600 text-white border-rose-600"
                    : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Gom Vật Tư Thiếu Toàn Xưởng ({globalShortages.length} mã)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void refreshLiveKho()}
              disabled={loadingKho}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title="Đồng bộ lại tồn kho thực tế từ Kho Vải & Kho Phụ Liệu Supabase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingKho ? "animate-spin" : ""}`} />
              <span>Làm mới kho</span>
            </button>

            <span
              className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 text-[11px] font-bold flex items-center gap-1"
              title={`Kho Vải: ${liveKhoVai.length} mã · Kho Phụ liệu: ${liveKhoPhuLieu.length} mã`}
            >
              <Database className="w-3 h-3" />
              <span>
                {storageMode === "dieu_phoi_khsx"
                  ? "Supabase DB ✓"
                  : storageMode === "lenh_cat_supabase"
                  ? "Supabase Lệnh Cắt ✓"
                  : "Local Cache"}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* BẢNG GOM VẬT TƯ THIẾU TOÀN XƯỞNG */}
      {showGlobalShortage && globalShortages.length > 0 && (() => {
        const selectableBoKeys = globalShortages
          .filter((g) => g.nhom === "bo" && g.tongThieuCanDat - g.daDatNccSL > 0)
          .map((g) => g.key);
        const validSelected = selectedGlobalKeys.filter((k) =>
          globalShortages.some((g) => g.key === k && g.tongThieuCanDat - g.daDatNccSL > 0)
        );
        const allBoSelected =
          selectableBoKeys.length > 0 && selectableBoKeys.every((k) => validSelected.includes(k));

        const handleToggleAllBo = () => {
          if (allBoSelected) {
            setSelectedGlobalKeys((prev) => prev.filter((k) => !selectableBoKeys.includes(k)));
          } else {
            setSelectedGlobalKeys(selectableBoKeys);
          }
        };

        const handleOpenConsolidatedOrder = () => {
          const chosen = globalShortages.filter(
            (g) => validSelected.includes(g.key) && g.tongThieuCanDat - g.daDatNccSL > 0
          );
          if (chosen.length === 0) {
            toast.info("Hãy chọn ít nhất 1 mã vật tư còn thiếu chưa đặt PO.");
            return;
          }
          const groups = new Set(chosen.map((c) => c.nhom));
          if (groups.size > 1) {
            toast.error("Chỉ gom cùng 1 nhóm vật tư (ví dụ cùng Bo cổ) trong một phiếu đặt NCC!");
            return;
          }
          const nhom = chosen[0].nhom;
          const allBreakdownLines = listChuaLam.flatMap((x) =>
            nhom === "bo" ? x.bd.boItems : nhom === "vai" ? x.bd.vaiItems : x.bd.nvtItems
          );

          const modalLines: VatTuKhoLine[] = chosen.map((g) => {
            const sample = allBreakdownLines.find(
              (l) => `${l.nhom}::${(l.sku || l.tenVT).toUpperCase()}`.includes((g.sku || "").toUpperCase()) ||
                l.tenVT === g.tenVT
            );
            return {
              key: g.key,
              nhom: g.nhom,
              sku: g.sku,
              tenVT: g.tenVT,
              mauSac: g.mauSac,
              dvt: g.dvt,
              donGia: g.donGia,
              canDung: g.tongCanAllLenh,
              tonKho: g.tonKhoHienTai,
              thieu: g.tongThieuCanDat,
              tonSauKhiTru: g.tonKhoHienTai - g.tongCanAllLenh,
              trangThai: g.sku ? "thieu" : "chua_co_ma",
              matchedInKho: Boolean(g.sku),
              nguonTrichXuat: "bom_lenh_cat",
              dsMauLienQuan: [],
              hinhAnhVatTu: sample?.hinhAnhVatTu,
              mauAoChiTiet: sample?.mauAoChiTiet,
              nccGoiY: g.nccGoiY,
              daDatNccSL: g.daDatNccSL,
              dsPhieuDatOpen: [],
            };
          });

          const lcBreakdowns: NonNullable<PhieuDatNccPhuLieu["lenhCatBreakdowns"]> = [];
          const lcIdSet = new Set<string>();
          for (const g of chosen) {
            for (const lcRow of g.dsLenhCatChiTiet || []) {
              const rem = Math.max(0, Math.round((lcRow.thieu - lcRow.daDatNccSL) * 100) / 100);
              if (rem <= 0) continue;
              const lcObj = dsLenhCat.find((x) => x.id === lcRow.lenhCatId);
              lcIdSet.add(lcRow.lenhCatId);
              lcBreakdowns.push({
                lenhCatId: lcRow.lenhCatId,
                tenSP: lcObj?.tenSP || "",
                sku: g.sku || g.key,
                tenVT: g.tenVT,
                mauSac: g.mauSac,
                soLuong: rem,
              });
            }
          }
          const lcIds = Array.from(lcIdSet);
          const nhomText = nhom === "bo" ? "Bo Cổ" : nhom === "vai" ? "Vải" : "Phụ Liệu";
          setOrderModalTarget({
            title: `Đặt Gộp ${chosen.length} mã ${nhomText} (${lcIds.length} lệnh cắt)`,
            lenhCatId: lcIds.length === 1 ? lcIds[0] : undefined,
            lenhCatIds: lcIds,
            lenhCatBreakdowns: lcBreakdowns,
            nhom,
            lines: modalLines,
          });
        };

        return (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/60 shadow-sm overflow-hidden">
            <div className="bg-gradient-to-r from-rose-700 to-amber-600 text-white px-4 py-3 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span className="text-xs sm:text-sm font-black">
                  Bảng Tổng Hợp Vật Tư Đang Thiếu Trên {thongKe.tongDangChuanBi} Lệnh Cắt — Liên Hệ Đặt Bù / Đặt Gộp Ngay
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {selectableBoKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleAllBo}
                    className="text-xs font-bold bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    {allBoSelected
                      ? `Bỏ chọn Bo (${selectableBoKeys.length})`
                      : `Chọn tất cả Bo thiếu (${selectableBoKeys.length})`}
                  </button>
                )}
                {validSelected.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOpenConsolidatedOrder}
                    className="text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1 rounded-lg cursor-pointer inline-flex items-center gap-1 shadow-xs"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>Đặt gộp {validSelected.length} mã đã chọn</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowGlobalShortage(false)}
                  className="text-xs font-bold bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  Ẩn bảng
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-500 uppercase sticky top-0">
                  <tr>
                    <th className="text-center px-2.5 py-2 w-9">Gộp</th>
                    <th className="text-left px-3 py-2">Nhóm</th>
                    <th className="text-left px-3 py-2">Vật tư / Mã SKU</th>
                    <th className="text-right px-3 py-2">Tổng cần</th>
                    <th className="text-right px-3 py-2">Tồn kho</th>
                    <th className="text-right px-3 py-2">Cần đặt thêm</th>
                    <th className="text-left px-3 py-2">Lệnh cắt bị thiếu</th>
                    <th className="text-left px-3 py-2">NCC liên hệ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {globalShortages.map((g) => {
                    const remNeed = Math.max(0, Math.round((g.tongThieuCanDat - g.daDatNccSL) * 100) / 100);
                    const isChecked = validSelected.includes(g.key);
                    return (
                      <tr
                        key={g.key}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                          isChecked ? "bg-rose-50/60 dark:bg-rose-950/20" : ""
                        }`}
                      >
                        <td className="px-2.5 py-2 text-center">
                          {remNeed > 0 ? (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setSelectedGlobalKeys((prev) =>
                                  prev.includes(g.key)
                                    ? prev.filter((k) => k !== g.key)
                                    : [...prev, g.key]
                                )
                              }
                              aria-label={`Chọn ${g.tenVT} để đặt gộp`}
                              className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                            />
                          ) : (
                            <span title="Đã đặt đủ PO cho mã này" className="text-emerald-600 font-bold text-[10px]">
                              ✓
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-bold uppercase text-[10px]">
                          {g.nhom === "bo" ? (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700">Bo cổ</span>
                          ) : g.nhom === "vai" ? (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">Vải</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-700">NVT</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-900 dark:text-white">{g.tenVT}</div>
                          <div className="text-[10px] font-mono text-slate-400">{g.sku || "Chưa có SKU"}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">
                          {fmtNum(g.tongCanAllLenh)} {g.dvt}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {fmtNum(g.tonKhoHienTai)} {g.dvt}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-black text-rose-600">
                          -{fmtNum(g.tongThieuCanDat)} {g.dvt}
                          {g.daDatNccSL > 0 && (
                            <div className="text-[10px] font-normal text-sky-600">
                              Đã đặt PO: {fmtNum(g.daDatNccSL)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                          {g.soLenhAnhHuong} lệnh ({g.dsLenhCatIds.slice(0, 3).join(", ")}
                          {g.dsLenhCatIds.length > 3 ? ` +${g.dsLenhCatIds.length - 3}` : ""})
                        </td>
                        <td className="px-3 py-2">
                          {g.nccGoiY[0] ? (
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-700 dark:text-slate-300 truncate max-w-36">
                                {g.nccGoiY[0].ten_ncc}
                              </span>
                              {g.nccGoiY[0].sdt && (
                                <a
                                  href={`tel:${g.nccGoiY[0].sdt}`}
                                  className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-1 shrink-0"
                                >
                                  <Phone className="w-2.5 h-2.5" />
                                  {g.nccGoiY[0].sdt}
                                </a>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* 3. DANH SÁCH LỆNH CẮT */}
      {currentDisplayList.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-12 text-center border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <CheckCircle2 className="mx-auto h-12 w-12 text-teal-400" />
          <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">
            {activeTab === "chua_lam" ? "Không có lệnh cắt nào phù hợp bộ lọc" : "Chưa có lệnh cắt hoàn thành nào"}
          </h3>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            {activeTab === "chua_lam"
              ? "Tất cả các lệnh cắt đã đầy đủ vật tư hoặc không có lệnh nào khớp tìm kiếm."
              : "Các lệnh cắt đã hoàn thành sẽ tự động hiển thị tại đây."}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {currentDisplayList.map(({ lc, dp, bd }) => {
            const firstMau = lc.dsMau?.[0];
            const imgUrl = firstMau?.img || firstMau?.imgQuan || "";
            const isDuVai = dp.trangThaiVai === "du_vai";
            const hasBoCo = bd.coBoCo;
            const isDuBo = !hasBoCo || dp.trangThaiBo === "du_bo";
            const isDuNvt = dp.trangThaiNvt === "du_nvt";
            const isCoXuong = !!dp.tenXuongMay;

            const thieuItems: string[] = [];
            if (!isDuVai) thieuItems.push(`Thiếu ${fmtNum(bd.tongVaiThieuKg)}kg vải`);
            if (hasBoCo && !isDuBo) thieuItems.push(`Thiếu ${fmtNum(bd.tongBoThieu)} bo cổ`);
            if (!isDuNvt) thieuItems.push(`Thiếu ${bd.tongNvtThieuItems} mã NVT`);
            if (!isCoXuong) thieuItems.push("Chưa gán xưởng");

            const isAllReady = thieuItems.length === 0;
            const boMissingLines = hasBoCo ? bd.boItems.filter((b) => b.thieu > 0 || !b.matchedInKho) : [];
            const boUnorderedLines = hasBoCo
              ? bd.boItems.filter((b) => getRemainingOrderQtyForLine(b) > 0)
              : [];
            const boOrderedCodes = hasBoCo
              ? Array.from(
                  new Set(
                    bd.boItems
                      .flatMap((b) => b.dsPhieuDatOpen || [])
                      .map((po) => po.maPhieu)
                      .filter(Boolean)
                  )
                )
              : [];
            const nvtMissingLines = bd.nvtItems.filter((n) => n.thieu > 0 || !n.matchedInKho);
            const nvtUnorderedLines = bd.nvtItems.filter((n) => getRemainingOrderQtyForLine(n) > 0);
            const nvtOrderedCodes = Array.from(
              new Set(
                bd.nvtItems
                  .flatMap((n) => n.dsPhieuDatOpen || [])
                  .map((po) => po.maPhieu)
                  .filter(Boolean)
              )
            );
            const primaryBoNcc = hasBoCo ? bd.boItems.flatMap((b) => b.nccGoiY)[0] : undefined;
            const primaryNvtNcc = nvtMissingLines.flatMap((n) => n.nccGoiY)[0];
            const boOpenOrders = boOrderedCodes
              .map((code) => poByMaPhieu.get(code.trim().toUpperCase()))
              .filter((po): po is PhieuDatNccPhuLieu => Boolean(po));
            const boDeadlineRisk = hasBoCo
              ? danhGiaRuiRoTienDoBo({
                  hanHoanThanh: lc.hanHoanThanh,
                  boItems: bd.boItems,
                })
              : { level: "on_track" as const, daysDiff: null, label: "" };
            const showBoRisk = !isDuBo && boDeadlineRisk.level !== "on_track";
            const unImportedBoPo = boOpenOrders.find((po) => !po.daNhapKhoAt);

            return (
              <div
                key={lc.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl shadow-xs hover:shadow-md transition-all p-4 sm:p-5 space-y-3.5 border ${
                  showBoRisk
                    ? "border-rose-500 ring-2 ring-rose-500/20 dark:border-rose-700"
                    : "border-slate-200/90 dark:border-slate-800"
                }`}
              >
                {/* HEADER LỆNH CẮT */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className="relative w-14 h-14 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 cursor-zoom-in group shadow-2xs"
                      onClick={() => imgUrl && onZoomImg(imgUrl)}
                    >
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={lc.tenSP}
                          className="w-full h-full object-cover group-hover:scale-110 transition duration-200"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">No img</div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-black text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-md border border-teal-200/60">
                          {lc.id}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {lc.loaiSP}
                        </span>
                        {isAllReady ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Sẵn sàng triển khai (4/4)</span>
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200/80 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                            <span>{thieuItems.join(" · ")}</span>
                          </span>
                        )}
                        {showBoRisk && (
                          <span
                            title={boDeadlineRisk.label}
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-600 text-white flex items-center gap-1 animate-pulse"
                          >
                            <Clock className="w-3 h-3" />
                            <span>Chạm hạn may</span>
                          </span>
                        )}
                      </div>

                      <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white mt-1 line-clamp-1">
                        {lc.tenSP} {lc.maSP && <span className="text-slate-400 font-normal">({lc.maSP})</span>}
                      </h3>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span>
                          Tổng SL: <b className="text-teal-700 dark:text-teal-400 font-mono font-bold">{(lc.tongSLThucTe || lc.tongSL).toLocaleString("vi-VN")}</b> SP
                          {lc.tongSLThucTe ? ` (KH: ${lc.tongSL.toLocaleString("vi-VN")})` : ""}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1 font-mono">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>Hạn giao: <b className="text-slate-700 dark:text-slate-300">{lc.hanHoanThanh || "Chưa gán"}</b></span>
                        </span>
                        <span>•</span>
                        <span>{lc.dsMau?.length || 0} màu · {bd.nvtItems.length} mã NVT</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLC(lc);
                        setShowDetailModal(true);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Điều phối chi tiết</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewLenhCat(lc.id)}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Xem lệnh</span>
                    </button>
                  </div>
                </div>

                {/* NHẮC NHỞ ĐẶT GẤP NẾU THIẾU BO HOẶC NVT HOẶC CHẠM HẠN MAY */}
                {(!isDuBo || !isDuNvt || bd.canhBaoBoTay || showBoRisk) && (
                  <div
                    className={`rounded-xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      showBoRisk
                        ? "bg-rose-100/80 dark:bg-rose-950/50 border-rose-400 dark:border-rose-800"
                        : "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-900/50"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-semibold">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>
                        {showBoRisk && (
                          <b className="text-rose-700 dark:text-rose-300">
                            [CHẠM HẠN MAY] {boDeadlineRisk.label} —{" "}
                          </b>
                        )}
                        {!isDuBo && `Thiếu ${fmtNum(bd.tongBoThieu)} bo cổ — liên hệ NCC dệt bo ngay để kịp tiến độ may. `}
                        {!isDuNvt && `Thiếu ${bd.tongNvtThieuItems} phụ liệu (${nvtMissingLines.slice(0, 3).map((n) => n.tenVT).join(", ")}${nvtMissingLines.length > 3 ? "..." : ""}) — nhắc đặt bù sớm. `}
                        {bd.canhBaoBoTay && "Sản phẩm có phối BO TAY-CỔ: kiểm tra đủ cả bo cổ & bo tay."}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {!isDuBo && boUnorderedLines.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setOrderModalTarget({
                              title: `Đặt Bo Cổ Thiếu — ${lc.id}`,
                              lenhCatId: lc.id,
                              nhom: "bo",
                              lines: boUnorderedLines,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          <span>Đặt Bo Ngay</span>
                        </button>
                      ) : !isDuBo && boOrderedCodes.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => openZaloForMaPhieu(boOrderedCodes[0])}
                          title="Bấm để mở gửi ảnh phiếu đặt Bo qua Zalo NCC"
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                            showBoRisk
                              ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                              : "bg-sky-100 hover:bg-sky-200 text-sky-800 border-sky-200"
                          }`}
                        >
                          <Send className="w-3 h-3" />
                          <span>
                            {showBoRisk
                              ? `Hối NCC via Zalo (${boOrderedCodes[0]})`
                              : `Đã đặt Bo (${boOrderedCodes.join(", ")})`}
                          </span>
                        </button>
                      ) : null}
                      {!isDuNvt && nvtUnorderedLines.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setOrderModalTarget({
                              title: `Đặt Phụ Liệu Thiếu — ${lc.id}`,
                              lenhCatId: lc.id,
                              nhom: "nvt",
                              lines: nvtUnorderedLines,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          <span>Đặt NVT Thiếu</span>
                        </button>
                      ) : !isDuNvt && nvtOrderedCodes.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => openZaloForMaPhieu(nvtOrderedCodes[0])}
                          title="Mở gửi Zalo NCC cho phiếu phụ liệu"
                          className="px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-800 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Đã đặt NVT ({nvtOrderedCodes.join(", ")})</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}

                {/* 4 CỘT BÓC TÁCH TOÀN BỘ VẬT TƯ TỪ LỆNH CẮT + XƯỞNG */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  {/* 1. VẢI CHÍNH & VẢI QUẦN (KHO VẢI) */}
                  <div
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                      isDuVai
                        ? "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80"
                        : "bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/80"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Shirt className="w-3.5 h-3.5 text-amber-600" />
                          <span>1. Vải ({bd.vaiItems.length} mã · {fmtNum(bd.tongVaiCanKg)}kg)</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isDuVai
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {isDuVai ? "✓ Đủ vải" : `Thiếu ${fmtNum(bd.tongVaiThieuKg)}kg`}
                        </span>
                      </div>

                      <MaterialBreakdownList
                        items={bd.vaiItems}
                        emptyLabel="Chưa gắn mã vải trong lệnh cắt"
                        onZoomImg={onZoomImg}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleDuVai(lc.id, dp.trangThaiVai, user?.name)}
                      className={`mt-3 w-full py-1.5 px-2.5 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                        isDuVai
                          ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                          : "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isDuVai ? "Đã xác nhận đủ vải" : "Xác nhận: Đã đủ vải"}</span>
                    </button>
                  </div>

                  {/* 2. BO CỔ & BO TAY (CHỈ ÁO TRỤ & BỘ TRỤ) */}
                  <div
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                      !hasBoCo || isDuBo
                        ? "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80"
                        : "bg-rose-50/40 dark:bg-rose-950/20 border-rose-200/80"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-rose-600" />
                          <span>
                            {hasBoCo
                              ? `2. Bo Cổ (${bd.boItems.length} màu · ${fmtNum(bd.tongBoCan)})`
                              : "2. Bo Cổ"}
                          </span>
                        </span>
                        {!hasBoCo ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Không dùng bo
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              isDuBo
                                ? "bg-emerald-100 text-emerald-800"
                                : dp.trangThaiBo === "cho_det"
                                ? "bg-sky-100 text-sky-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {isDuBo
                              ? "✓ Đủ bo"
                              : dp.trangThaiBo === "cho_det"
                              ? "Đang chờ dệt"
                              : `Thiếu ${fmtNum(bd.tongBoThieu)}`}
                          </span>
                        )}
                      </div>

                      {!hasBoCo ? (
                        <div className="rounded-lg bg-white/80 dark:bg-slate-900/60 border border-dashed border-slate-200 dark:border-slate-700 px-3 py-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
                          Mẫu <b>{LOAI_SP_LABELS[lc.loaiSP] || lc.loaiSP}</b> không sử dụng bo cổ (chỉ Áo trụ &amp; Bộ trụ dùng bo cổ).
                        </div>
                      ) : (
                        <MaterialBreakdownList
                          items={bd.boItems}
                          emptyLabel="Chưa có dữ liệu bo cổ trong lệnh cắt"
                          onZoomImg={onZoomImg}
                          onOpenZaloForMaPhieu={openZaloForMaPhieu}
                        />
                      )}

                      {hasBoCo && !isDuBo && primaryBoNcc && (
                        <div className="text-[10px] bg-white/80 dark:bg-slate-900/70 rounded-lg px-2 py-1 border border-rose-200/60 flex items-center justify-between gap-1">
                          <span className="truncate text-slate-600 dark:text-slate-300">
                            NCC Bo: <b>{primaryBoNcc.ten_ncc}</b>
                          </span>
                          {primaryBoNcc.sdt && (
                            <a
                              href={`tel:${primaryBoNcc.sdt}`}
                              className="text-emerald-700 font-bold flex items-center gap-0.5 shrink-0 hover:underline"
                            >
                              <Phone className="w-2.5 h-2.5" />
                              {primaryBoNcc.sdt}
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {hasBoCo && (
                      <div className="mt-3 space-y-1.5">
                        {boOpenOrders.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {boOpenOrders.map((po) => {
                              const sentTime = po.zaloSentAt
                                ? new Date(po.zaloSentAt).toLocaleTimeString("vi-VN", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })
                                : "";
                              return (
                                <button
                                  key={po.id}
                                  type="button"
                                  onClick={() => setZaloModalOrder(po)}
                                  title="Bấm để mở hoặc gửi lại phiếu đặt qua Zalo NCC"
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 cursor-pointer transition ${
                                    po.zaloSentAt
                                      ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                                      : "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                                  }`}
                                >
                                  <Send className="w-2.5 h-2.5" />
                                  <span>
                                    {po.zaloSentAt
                                      ? `✓ Đã gửi Zalo (${sentTime}${po.zaloSentBy ? ` - ${po.zaloSentBy}` : ""})`
                                      : `Chưa gửi Zalo · Gửi ngay (${po.maPhieu})`}
                                  </span>
                                </button>
                              );
                            })}
                            {unImportedBoPo && (
                              <button
                                type="button"
                                disabled={importingPoId === unImportedBoPo.id}
                                onClick={() => void handleConfirmPoArrived(unImportedBoPo)}
                                title={`Nhập kho bo từ ${unImportedBoPo.maPhieu} & tự mở khóa Đủ bo`}
                                className="px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[10px] font-black inline-flex items-center gap-1 cursor-pointer transition"
                              >
                                <PackageCheck className="w-3 h-3" />
                                <span>
                                  {importingPoId === unImportedBoPo.id
                                    ? "Đang nhập..."
                                    : "Bo đã về → Nhập kho"}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          {!isDuBo && boUnorderedLines.length > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setOrderModalTarget({
                                  title: `Đặt Bo Cổ — ${lc.id}`,
                                  lenhCatId: lc.id,
                                  nhom: "bo",
                                  lines: boUnorderedLines,
                                })
                              }
                              className="py-1.5 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1 shrink-0"
                            >
                              <ShoppingCart className="w-3 h-3" />
                              <span>Đặt bo</span>
                            </button>
                          ) : !isDuBo && boOrderedCodes.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => openZaloForMaPhieu(boOrderedCodes[0])}
                              title="Bấm để mở gửi Zalo NCC ngay tại KHSX (không đặt trùng)"
                              className="py-1.5 px-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition"
                            >
                              <Send className="w-3 h-3" />
                              <span>Đã đặt PO</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => toggleDuBo(lc.id, dp.trangThaiBo, user?.name)}
                            className={`flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                              isDuBo
                                ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : "bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300"
                            }`}
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>{isDuBo ? "Đủ bo ✓" : "Xác nhận đủ bo"}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3. TOÀN BỘ PHỤ LIỆU & NVT KHÁC (Nút, Thun, Dây kéo, Nhãn, Bao bì...) */}
                  <div
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                      isDuNvt
                        ? "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80"
                        : "bg-sky-50/40 dark:bg-sky-950/20 border-sky-200/80"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-sky-600" />
                          <span>3. Phụ liệu / NVT ({bd.nvtItems.length} mã)</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isDuNvt
                              ? "bg-emerald-100 text-emerald-800"
                              : dp.trangThaiNvt === "cho_nhap"
                              ? "bg-sky-100 text-sky-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {isDuNvt
                            ? "✓ Đủ NVT"
                            : dp.trangThaiNvt === "cho_nhap"
                            ? "Đã đặt NVT"
                            : `Thiếu ${bd.tongNvtThieuItems} mã`}
                        </span>
                      </div>

                      <MaterialBreakdownList
                        items={bd.nvtItems}
                        emptyLabel="Lệnh cắt chưa khai báo phụ liệu thêm"
                        onZoomImg={onZoomImg}
                        onOpenZaloForMaPhieu={openZaloForMaPhieu}
                      />

                      {!isDuNvt && primaryNvtNcc && (
                        <div className="text-[10px] bg-white/80 dark:bg-slate-900/70 rounded-lg px-2 py-1 border border-sky-200/60 flex items-center justify-between gap-1">
                          <span className="truncate text-slate-600 dark:text-slate-300">
                            NCC: <b>{primaryNvtNcc.ten_ncc}</b>
                          </span>
                          {primaryNvtNcc.sdt && (
                            <a
                              href={`tel:${primaryNvtNcc.sdt}`}
                              className="text-emerald-700 font-bold flex items-center gap-0.5 shrink-0 hover:underline"
                            >
                              <Phone className="w-2.5 h-2.5" />
                              {primaryNvtNcc.sdt}
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center gap-1.5">
                      {!isDuNvt && nvtUnorderedLines.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setOrderModalTarget({
                              title: `Đặt Phụ Liệu Thiếu — ${lc.id}`,
                              lenhCatId: lc.id,
                              nhom: "nvt",
                              lines: nvtUnorderedLines,
                            })
                          }
                          className="py-1.5 px-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1 shrink-0"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          <span>Đặt NVT</span>
                        </button>
                      ) : !isDuNvt && nvtOrderedCodes.length > 0 ? (
                        <span
                          title="Phụ liệu thiếu đã có phiếu đặt đang mở, không thể đặt trùng"
                          className="py-1.5 px-2.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-bold flex items-center gap-1 shrink-0"
                        >
                          <Check className="w-3 h-3" />
                          <span>Đã đặt PO</span>
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => toggleDuNvt(lc.id, dp.trangThaiNvt, user?.name)}
                        className={`flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                          isDuNvt
                            ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                            : "bg-sky-100 hover:bg-sky-200 text-sky-900 border border-sky-300"
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isDuNvt ? "Đủ NVT ✓" : "Xác nhận đủ"}</span>
                      </button>
                    </div>
                  </div>

                  {/* 4. XƯỞNG GIA CÔNG MAY & IN THÊU */}
                  <div
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                      isCoXuong
                        ? "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80"
                        : "bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200/80"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Factory className="w-3.5 h-3.5 text-indigo-600" />
                          <span>4. Xưởng Gia Công</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isCoXuong ? "bg-sky-100 text-sky-800" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {isCoXuong ? "Đã gán" : "Chưa gán"}
                        </span>
                      </div>

                      <div className="bg-white/80 dark:bg-slate-900/60 rounded-lg p-2 border border-slate-200/70 dark:border-slate-800 space-y-1 text-[11px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                          May: {dp.tenXuongMay || "Chưa chọn xưởng may"}
                        </div>
                        <div className="text-teal-700 dark:text-teal-400 truncate">
                          In/Thêu: <b className="text-slate-700 dark:text-slate-300">{dp.tenXuongInTheu || "Chưa chỉ định"}</b>
                        </div>
                        {dp.ngayGiaoXuong && (
                          <div className="text-[10px] text-slate-500 font-mono">
                            Giao xưởng: {dp.ngayGiaoXuong}
                          </div>
                        )}
                        {dp.ghiChuDieuPhoi && (
                          <div className="text-[10px] text-slate-500 italic line-clamp-2">
                            {dp.ghiChuDieuPhoi}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLC(lc);
                        setShowDetailModal(true);
                      }}
                      className="mt-3 w-full py-1.5 px-2.5 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                      <span>{dp.tenXuongMay ? "Đổi xưởng / Ghi chú" : "+ Gán xưởng may"}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Điều Phối Chi Tiết */}
      {selectedLC && (
        <DieuPhoiLenhCatModal
          open={showDetailModal}
          onClose={() => {
            setShowDetailModal(false);
            setSelectedLC(null);
          }}
          lenhCat={selectedLC}
          dieuPhoi={getDieuPhoi(selectedLC)}
          analysis={analysisById.get(selectedLC.id) || null}
          liveKhoVai={liveKhoVai}
          liveKhoPhuLieu={liveKhoPhuLieu}
          onSave={(patch) => {
            capNhatDieuPhoi(selectedLC.id, patch, user?.name);
          }}
          onZoomImg={onZoomImg}
        />
      )}

      {/* Modal Đặt Vật Tư Thiếu Nhanh -> Lưu phiếu đặt NCC lên Supabase */}
      {orderModalTarget && (
        <DatVatTuNhanhModal
          open={Boolean(orderModalTarget)}
          onClose={() => setOrderModalTarget(null)}
          title={orderModalTarget.title}
          lenhCatId={orderModalTarget.lenhCatId}
          lenhCatIds={orderModalTarget.lenhCatIds}
          lenhCatBreakdowns={orderModalTarget.lenhCatBreakdowns}
          lenhCat={dsLenhCat.find((x) => x.id === orderModalTarget.lenhCatId) || null}
          nhom={orderModalTarget.nhom}
          lines={orderModalTarget.lines}
          onZoomImg={onZoomImg}
          onOrderCreated={(maPhieu, orderedKeys, lcIdsIncluded) => {
            const targetIds = Array.from(
              new Set([
                ...(lcIdsIncluded || []),
                ...(orderModalTarget.lenhCatIds || []),
                ...(orderModalTarget.lenhCatId ? [orderModalTarget.lenhCatId] : []),
              ])
            ).filter(Boolean);
            const now = new Date().toISOString();
            for (const lcId of targetIds) {
              const current = getDieuPhoi(
                dsLenhCat.find((x) => x.id === lcId) || ({ id: lcId } as LenhCat)
              );
              const nextXacNhan = { ...(current.xacNhanVatTu || {}) };
              for (const key of orderedKeys) {
                nextXacNhan[key] = {
                  trangThai: "da_dat",
                  maPhieuDat: maPhieu,
                  capNhatLuc: now,
                };
              }
              capNhatDieuPhoi(
                lcId,
                {
                  ...(orderModalTarget.nhom === "bo" ? { trangThaiBo: "cho_det" } : {}),
                  ...(orderModalTarget.nhom === "nvt" ? { trangThaiNvt: "cho_nhap" } : {}),
                  xacNhanVatTu: nextXacNhan,
                },
                user?.name
              );
            }
            setSelectedGlobalKeys([]);
          }}
        />
      )}

      {/* Modal Gửi Zalo NCC trực tiếp tại KHSX */}
      <ChuyenTiepZaloModal
        open={Boolean(zaloModalOrder)}
        onClose={() => setZaloModalOrder(null)}
        order={zaloModalOrder}
        zaloConfig={zaloConfig}
        khoPhuLieuList={liveKhoPhuLieu}
        onConfigUpdated={setZaloConfig}
        onOpenSettings={() => setShowZaloSettings(true)}
        onOrderZaloSent={handleOrderZaloSent}
      />

      <CaiDatNhomZaloModal
        open={showZaloSettings}
        onClose={() => setShowZaloSettings(false)}
        config={zaloConfig}
        nccList={dsNcc}
        updatedBy={user?.name || "Hồ Minh Sang"}
        onSaved={setZaloConfig}
      />
    </div>
  );
}
