"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Package,
  Printer,
  Scissors,
  Send,
  Settings2,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { useSession } from "@/components/session-provider";
import { inPhieuLenhCatA4 } from "@/lib/phieu-lenh-cat-print";
import { KHO_VAT_TU } from "@/lib/data/real-data";
import type { KhoVatTuInput } from "@/lib/dieu-phoi-vat-tu";
import { readCachedAccessoryInventory, readImagesAccessoryCache } from "@/lib/kho-phu-lieu-deduct";
import {
  buildZaloDatBoMessage,
  extractLenhCatIdFromOrder,
  formatDateVn,
  isValidZaloUrl,
  normalizeZaloGroupLink,
  renderPhieuDatBoCanvasPng,
  resolveZaloGroupLink,
  saveZaloGroupConfigToSupabase,
  type ZaloNccGroupConfig,
} from "@/lib/zalo-ncc-share";
import {
  getZaloOpenMode,
  openZaloTarget,
  setZaloOpenMode,
  type ZaloOpenMode,
} from "@/lib/zalo-open";

interface CaiDatNhomZaloModalProps {
  open: boolean;
  onClose: () => void;
  config: ZaloNccGroupConfig;
  nccList: { ma_ncc: string; ten_ncc: string; loai?: string; sdt?: string }[];
  updatedBy?: string;
  onSaved: (next: ZaloNccGroupConfig) => void;
}

export function CaiDatNhomZaloModal({
  open,
  onClose,
  config,
  nccList,
  updatedBy,
  onSaved,
}: CaiDatNhomZaloModalProps) {
  const [defaultLink, setDefaultLink] = useState(config.defaultGroupLink || "");
  const [byNcc, setByNcc] = useState<Record<string, string>>(config.groupLinksByNcc || {});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDefaultLink(config.defaultGroupLink || "");
    setByNcc({ ...(config.groupLinksByNcc || {}) });
  }, [open, config]);

  if (!open) return null;

  const prioritizedNcc = [...nccList].sort((a, b) => {
    const aBo = `${a.ten_ncc} ${a.loai || ""}`.toLowerCase().includes("bo") ? 0 : 1;
    const bBo = `${b.ten_ncc} ${b.loai || ""}`.toLowerCase().includes("bo") ? 0 : 1;
    return aBo - bBo || a.ten_ncc.localeCompare(b.ten_ncc, "vi");
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const normDefault = normalizeZaloGroupLink(defaultLink);
    if (normDefault && !isValidZaloUrl(normDefault)) {
      toast.error("Link nhóm Zalo mặc định chưa đúng định dạng URL (VD: https://zalo.me/g/...)");
      return;
    }
    for (const [ma, link] of Object.entries(byNcc)) {
      const clean = normalizeZaloGroupLink(link);
      if (clean && !isValidZaloUrl(clean)) {
        toast.error(`Link nhóm Zalo của NCC ${ma} chưa hợp lệ`);
        return;
      }
    }

    setSaving(true);
    try {
      const next = await saveZaloGroupConfigToSupabase(
        {
          defaultGroupLink: normDefault,
          groupLinksByNcc: byNcc,
        },
        updatedBy
      );
      onSaved(next);
      toast.success("Đã lưu cấu hình Link Nhóm Zalo đặt NCC lên Supabase!");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu cấu hình Zalo");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#0F3D4C] to-[#0068FF] px-5 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white/15 border border-white/20">
              <Settings2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black">Cài Đặt Link Nhóm Zalo Gửi Phiếu Cắt & Đặt Bo</h2>
              <p className="text-[11px] text-sky-100 mt-0.5">
                Link được lưu đồng bộ trên Supabase để nhân sự bấm Gửi Zalo là mở đúng nhóm NCC ngay.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4">
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 dark:bg-sky-950/30 dark:border-sky-800 p-4 space-y-2">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#0068FF]" />
              <span>Link Nhóm Zalo Chung / Nhóm Đặt Bo (Mặc định)</span>
            </label>
            <input
              type="text"
              value={defaultLink}
              onChange={(e) => setDefaultLink(e.target.value)}
              placeholder="VD: https://zalo.me/g/xxxxxx"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0068FF]"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Dùng làm link nhóm mặc định nếu bên dưới chưa gán link riêng cho từng Nhà cung cấp.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between">
              <span>Link Nhóm Zalo Riêng Theo Từng NCC (Tuỳ chọn)</span>
              <span className="text-[11px] font-normal text-slate-400">{prioritizedNcc.length} NCC</span>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {prioritizedNcc.map((ncc) => (
                <div key={ncc.ma_ncc} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 bg-white dark:bg-slate-900">
                  <div className="sm:w-56 shrink-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{ncc.ten_ncc}</div>
                    <div className="text-[10.5px] font-mono text-slate-500">
                      {ncc.ma_ncc}{ncc.loai ? ` · ${ncc.loai}` : ""}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={byNcc[ncc.ma_ncc] || ""}
                    onChange={(e) =>
                      setByNcc((prev) => ({
                        ...prev,
                        [ncc.ma_ncc]: e.target.value,
                      }))
                    }
                    placeholder="Để trống sẽ dùng link nhóm mặc định..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#0068FF] hover:bg-blue-600 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? "Đang lưu..." : "Lưu Cấu Hình Link Zalo"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ChuyenTiepZaloModalProps {
  open: boolean;
  onClose: () => void;
  order: PhieuDatNccPhuLieu | null;
  zaloConfig: ZaloNccGroupConfig;
  khoPhuLieuList?: KhoVatTuInput[];
  onConfigUpdated: (next: ZaloNccGroupConfig) => void;
  onOpenSettings: () => void;
  onOrderZaloSent: (order: PhieuDatNccPhuLieu, sentLink: string) => Promise<void> | void;
}

export function ChuyenTiepZaloModal({
  open,
  onClose,
  order,
  zaloConfig,
  khoPhuLieuList: externalKhoPhuLieuList,
  onConfigUpdated,
  onOpenSettings,
  onOrderZaloSent,
}: ChuyenTiepZaloModalProps) {
  const { dsLenhCat } = useLenhCat();
  const { list: nccList } = useNhaCungCap();
  const { user } = useSession();

  const [pngUrl, setPngUrl] = useState("");
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);
  const [renderingImg, setRenderingImg] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [inlineGroupLink, setInlineGroupLink] = useState("");
  const [editingLink, setEditingLink] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [sending, setSending] = useState(false);
  const [zaloMode, setZaloMode] = useState<ZaloOpenMode>(() => getZaloOpenMode());

  const openedKeyRef = useRef("");
  const renderedSigRef = useRef("");
  const pngUrlRef = useRef("");
  const linkDirtyRef = useRef(false);

  const lcId = useMemo(() => (order ? extractLenhCatIdFromOrder(order) : ""), [order]);
  const lenhCat = useMemo(
    () => (lcId ? dsLenhCat.find((lc) => lc.id.toUpperCase() === lcId.toUpperCase()) || null : null),
    [dsLenhCat, lcId]
  );
  const supplier = useMemo(
    () => (order ? nccList.find((n) => n.ma_ncc === order.maNcc) || null : null),
    [nccList, order]
  );

  const configuredGroupLink = useMemo(
    () => (order ? resolveZaloGroupLink(zaloConfig, order.maNcc) : ""),
    [zaloConfig, order]
  );

  const mergedKhoPhuLieuList = useMemo(() => {
    const cachedImages = readImagesAccessoryCache();
    const cachedPl = readCachedAccessoryInventory(KHO_VAT_TU as any) as unknown as KhoVatTuInput[];
    const mergedPlMap = new Map<string, KhoVatTuInput>();

    const upsertItem = (item: KhoVatTuInput, preferIncomingStock: boolean) => {
      if (!item?.maVT) return;
      const skuUpper = item.maVT.trim().toUpperCase();
      const prev = mergedPlMap.get(skuUpper);
      const img =
        item.hinhAnh || cachedImages[item.maVT] || cachedImages[skuUpper] || prev?.hinhAnh || "";
      mergedPlMap.set(skuUpper, {
        ...(prev || {}),
        ...item,
        tonKho: preferIncomingStock
          ? Number(item.tonKho) || 0
          : item.tonKho !== undefined
          ? Number(item.tonKho) || 0
          : prev?.tonKho || 0,
        hinhAnh: img,
      });
    };

    for (const item of KHO_VAT_TU) {
      upsertItem(
        {
          maVT: item.maVT,
          tenVT: item.tenVT,
          loai: item.loai,
          mauSac: item.mauSac,
          dvt: item.dvt,
          donGia: item.donGia,
          tonKho: item.tonKho,
          tonToiThieu: item.tonToiThieu,
          hinhAnh: item.hinhAnh,
        },
        false
      );
    }
    for (const item of cachedPl) {
      upsertItem(item, false);
    }
    if (Array.isArray(externalKhoPhuLieuList)) {
      for (const item of externalKhoPhuLieuList) {
        upsertItem(item, true);
      }
    }
    return Array.from(mergedPlMap.values());
  }, [externalKhoPhuLieuList]);

  const staffName = String(order?.nguoiTao || user?.name || "Hồ Minh Sang").trim();

  // Signature ổn định theo dữ liệu thực để tránh re-render gây giật giao diện khi store hydrate
  const renderSignature = useMemo(() => {
    if (!open || !order) return "";
    const orderItemsSig = (order.items || []).map((it) => [
      it.maVatTu,
      it.tenVatTu,
      it.mauSac,
      it.soLuong,
      it.donVi,
      it.hinhAnh,
    ]);
    const boKhoSig = mergedKhoPhuLieuList
      .filter((k) => {
        const up = (k.maVT || "").toUpperCase();
        return up.startsWith("BO-") || (k.loai || "").toLowerCase().includes("bo");
      })
      .map((k) => `${k.maVT}:${k.tonKho ?? 0}:${Boolean(k.hinhAnh)}`);
    const lenhCatSig = lenhCat
      ? {
          id: lenhCat.id,
          tenSP: lenhCat.tenSP,
          tongSL: lenhCat.tongSLThucTe || lenhCat.tongSL,
          dsMau: (lenhCat.dsMau || []).map((m) => [
            m.ten,
            m.slThucTe || m.slDuKien,
            m.boCoTheoMau,
            m.mauPhoi?.[0],
            m.img,
          ]),
          dsPhuLieu: (lenhCat.dsPhuLieu || []).map((p) => [p.maPL, p.tenPL, p.soLuong, p.mauIdx]),
        }
      : null;

    return JSON.stringify({
      id: order.id,
      maPhieu: order.maPhieu,
      ngayDat: order.ngayDat,
      ngayGiao: order.ngayGiao,
      ghiChu: order.ghiChu,
      staffName,
      supplierName: supplier?.ten_ncc || order.maNcc,
      supplierPhone: supplier?.sdt || "",
      soLuong: order.soLuong,
      items: orderItemsSig,
      breakdowns: order.lenhCatBreakdowns || [],
      lenhCat: lenhCatSig,
      boKhoSig,
    });
  }, [open, order, staffName, supplier?.ten_ncc, supplier?.sdt, lenhCat, mergedKhoPhuLieuList]);

  // Chỉ reset trạng thái link & tin nhắn khi mở modal mới hoặc đổi sang phiếu khác
  useEffect(() => {
    if (!open || !order) {
      openedKeyRef.current = "";
      renderedSigRef.current = "";
      pngUrlRef.current = "";
      linkDirtyRef.current = false;
      setPngUrl("");
      setPngBlob(null);
      setRenderingImg(false);
      return;
    }

    const sessionKey = `${order.id}::${order.maPhieu}`;
    if (openedKeyRef.current !== sessionKey) {
      openedKeyRef.current = sessionKey;
      renderedSigRef.current = "";
      pngUrlRef.current = "";
      linkDirtyRef.current = false;
      setPngUrl("");
      setPngBlob(null);
      setInlineGroupLink(configuredGroupLink);
      setEditingLink(!configuredGroupLink);
      setMessageText(
        buildZaloDatBoMessage({
          order,
          lenhCat,
          supplierName: supplier?.ten_ncc || order.maNcc,
          supplierPhone: supplier?.sdt || "",
          staffName,
        })
      );
    } else if (!linkDirtyRef.current && configuredGroupLink && !inlineGroupLink) {
      setInlineGroupLink(configuredGroupLink);
      setEditingLink(false);
    }
  }, [open, order, configuredGroupLink, inlineGroupLink, lenhCat, supplier, staffName]);

  // Kết xuất ảnh Canvas chỉ khi dữ liệu renderSignature thực sự đổi — không xóa ảnh đang hiển thị để tránh giật
  useEffect(() => {
    if (!open || !order || !renderSignature) return;
    if (renderedSigRef.current === renderSignature && pngUrlRef.current) return;

    let cancelled = false;
    if (!pngUrlRef.current) {
      setRenderingImg(true);
    }

    renderPhieuDatBoCanvasPng({
      order,
      lenhCat,
      khoPhuLieuList: mergedKhoPhuLieuList,
      supplierName: supplier?.ten_ncc || order.maNcc,
      supplierPhone: supplier?.sdt || "",
      staffName,
    })
      .then((res) => {
        if (cancelled) return;
        renderedSigRef.current = renderSignature;
        pngUrlRef.current = res.dataUrl;
        setPngUrl(res.dataUrl);
        setPngBlob(res.blob);
      })
      .catch(() => {
        if (!cancelled && !pngUrlRef.current) {
          setPngUrl("");
          setPngBlob(null);
        }
      })
      .finally(() => {
        if (!cancelled) setRenderingImg(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, order, renderSignature, lenhCat, mergedKhoPhuLieuList, supplier, staffName]);

  if (!open || !order) return null;
  const totalQty =
    order.items && order.items.length > 0
      ? order.items.reduce((s, x) => s + (Number(x.soLuong) || 0), 0)
      : Number(order.soLuong) || 0;
  const dvt = order.items?.[0]?.donVi || order.donVi || "bộ";

  const handleSaveInlineLink = async (saveAsDefault: boolean) => {
    const clean = normalizeZaloGroupLink(inlineGroupLink);
    if (!isValidZaloUrl(clean)) {
      toast.error("Vui lòng nhập link nhóm Zalo hợp lệ (VD: https://zalo.me/g/...)");
      return;
    }
    setSavingLink(true);
    try {
      const nextCfg = await saveZaloGroupConfigToSupabase(
        {
          defaultGroupLink: saveAsDefault ? clean : zaloConfig.defaultGroupLink || clean,
          groupLinksByNcc: saveAsDefault
            ? zaloConfig.groupLinksByNcc
            : { ...zaloConfig.groupLinksByNcc, [order.maNcc]: clean },
        },
        user?.name
      );
      onConfigUpdated(nextCfg);
      setEditingLink(false);
      toast.success("Đã lưu link nhóm Zalo trên Supabase!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu link nhóm Zalo");
    } finally {
      setSavingLink(false);
    }
  };

  const handleDownloadPng = () => {
    if (!pngUrl) return;
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = `Phieu-Cat-Dat-Bo-${order.maPhieu}.png`;
    a.click();
    toast.success("Đã tải ảnh Phiếu Cắt & Đặt Bo!");
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      toast.success("Đã copy nội dung đơn đặt Bo + tên nhân sự! Dán vào Zalo (Ctrl+V).");
    } catch {
      toast.error("Trình duyệt chưa cấp quyền clipboard, anh bôi đen nội dung để copy giúp em.");
    }
  };

  const handleToggleZaloMode = (nextMode: ZaloOpenMode) => {
    setZaloMode(nextMode);
    setZaloOpenMode(nextMode);
  };

  const handleCopyImageAndOpenZalo = async () => {
    const rawTarget = inlineGroupLink || configuredGroupLink;
    const targetUrl = normalizeZaloGroupLink(rawTarget);
    const hasValidGroupUrl = isValidZaloUrl(targetUrl);
    if (zaloMode === "web" && !hasValidGroupUrl) {
      toast.error("Chưa có link nhóm Zalo hợp lệ! Vui lòng dán link nhóm Zalo trước khi gửi.");
      setEditingLink(true);
      return;
    }

    setSending(true);
    try {
      // Nếu user gõ link mới hợp lệ mà chưa bấm Lưu, tự động lưu luôn vào cấu hình
      if (hasValidGroupUrl && targetUrl !== configuredGroupLink) {
        const nextCfg = await saveZaloGroupConfigToSupabase(
          {
            defaultGroupLink: zaloConfig.defaultGroupLink || targetUrl,
            groupLinksByNcc: { ...zaloConfig.groupLinksByNcc, [order.maNcc]: targetUrl },
          },
          user?.name
        );
        onConfigUpdated(nextCfg);
        setEditingLink(false);
      }

      let copiedMode: "image" | "text" | "none" = "none";
      if (
        pngBlob &&
        typeof ClipboardItem !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function"
      ) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
          copiedMode = "image";
        } catch {
          copiedMode = "none";
        }
      }

      if (copiedMode === "none" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        try {
          await navigator.clipboard.writeText(messageText);
          copiedMode = "text";
          handleDownloadPng();
        } catch {
          copiedMode = "none";
        }
      }

      const resolved = openZaloTarget({
        groupUrl: hasValidGroupUrl ? targetUrl : "",
        mode: zaloMode,
        preserveClipboard: true,
        silentToast: true,
      });
      await onOrderZaloSent(order, hasValidGroupUrl ? targetUrl : "zalo://desktop");

      const targetLabel = resolved.kind === "desktop" ? "Zalo Desktop" : "nhóm Zalo";
      if (copiedMode === "image") {
        toast.success(`Đã COPY ẢNH Phiếu Cắt & Mở ${targetLabel}! Bấm Ctrl+V để gửi cho NCC.`);
      } else if (copiedMode === "text") {
        toast.success(`Đã copy nội dung text + tải ảnh Phiếu & Mở ${targetLabel}!`);
      } else {
        toast.success(`Đã mở ${targetLabel}! Anh tải ảnh PNG hoặc copy nội dung bên cạnh để gửi vào nhóm.`);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F3D4C] via-[#0E568E] to-[#0068FF] px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-white/15 border border-white/20 shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-200">
                Chuyển Tiếp Phiếu Cắt & Lệnh Đặt Bo Sang Nhóm Zalo NCC
              </div>
              <h2 className="text-base sm:text-lg font-black truncate">
                {order.maPhieu} · {supplier?.ten_ncc || order.maNcc}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold border border-white/20 transition cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" /> Cài Link Nhóm
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/20 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Metadata pills */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Scissors className="w-3 h-3 text-teal-600" /> Phiếu Cắt Liên Kết
              </div>
              <div className="text-xs font-black text-slate-900 dark:text-white mt-0.5 truncate">
                {lcId || "Đặt vật tư tổng hợp"}
                {lenhCat?.tenSP ? ` · ${lenhCat.tenSP}` : ""}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Package className="w-3 h-3 text-rose-600" /> Tổng Số Lượng Bo / VT
              </div>
              <div className="text-xs font-black font-mono text-rose-600 mt-0.5">
                {totalQty.toLocaleString("vi-VN")} {dvt}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-amber-600" /> Ngày Đặt · Hạn Giao
              </div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                {formatDateVn(order.ngayDat)} → {formatDateVn(order.ngayGiao)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <UserRound className="w-3 h-3 text-blue-600" /> Nhân Sự Đặt Bo
              </div>
              <div className="text-xs font-black text-blue-700 dark:text-blue-400 mt-0.5 truncate">
                {staffName}
              </div>
            </div>
          </div>

          {/* Link nhóm Zalo đích */}
          <div
            className={`rounded-xl border p-3.5 ${
              configuredGroupLink
                ? "border-sky-200 bg-sky-50/60 dark:bg-sky-950/30 dark:border-sky-800"
                : "border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-800"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Link2 className="w-4 h-4 text-[#0068FF] shrink-0" />
                <span>Link Nhóm Zalo Nhận Phiếu:</span>
                {configuredGroupLink && !editingLink && (
                  <a
                    href={configuredGroupLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[#0068FF] hover:underline truncate max-w-md"
                  >
                    {configuredGroupLink}
                  </a>
                )}
                {!configuredGroupLink && (
                  <span className="text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Chưa cài link nhóm Zalo
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setEditingLink((prev) => !prev)}
                className="text-[11px] font-bold text-[#0068FF] hover:underline self-start sm:self-auto cursor-pointer"
              >
                {editingLink ? "Thu gọn" : "Đổi link nhóm"}
              </button>
            </div>

            {editingLink && (
              <div className="mt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={inlineGroupLink}
                  onChange={(e) => {
                    linkDirtyRef.current = true;
                    setInlineGroupLink(e.target.value);
                  }}
                  placeholder="Dán link nhóm Zalo NCC (VD: https://zalo.me/g/...)"
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={savingLink}
                  onClick={() => handleSaveInlineLink(false)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  Lưu Riêng NCC Này
                </button>
                <button
                  type="button"
                  disabled={savingLink}
                  onClick={() => handleSaveInlineLink(true)}
                  className="px-3 py-2 rounded-xl bg-[#0068FF] hover:bg-blue-600 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  Lưu Làm Link Mặc Định
                </button>
              </div>
            )}
          </div>

          {/* 2 cột: Ảnh Phiếu Cắt PNG & Nội dung tin nhắn Zalo */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Cột trái: Ảnh phiếu cắt & đặt Bo */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-teal-600" />
                  <span>Ảnh Phiếu Cắt & Đặt Bo Gửi Nhóm Zalo</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {lenhCat && (
                    <button
                      type="button"
                      onClick={() => inPhieuLenhCatA4(lenhCat)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[11px] font-bold cursor-pointer"
                    >
                      <Printer className="w-3 h-3" /> In Phiếu Cắt A4
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!pngUrl}
                    onClick={handleDownloadPng}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3 h-3" /> Tải Ảnh PNG
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white overflow-hidden flex items-center justify-center h-[340px] sm:h-[390px]">
                {pngUrl ? (
                  <img
                    src={pngUrl}
                    alt={`Phiếu cắt đặt Bo ${order.maPhieu}`}
                    className="w-full h-full object-contain"
                  />
                ) : renderingImg ? (
                  <div className="text-xs text-slate-500">Đang kết xuất ảnh Phiếu Cắt & Lệnh Đặt Bo...</div>
                ) : (
                  <div className="text-xs text-slate-400">Không tạo được ảnh preview</div>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mẹo: Bấm nút <b>&ldquo;Copy Ảnh Phiếu & Mở Nhóm Zalo&rdquo;</b> bên dưới rồi nhấn <b>Ctrl+V</b> trong khung chat nhóm Zalo để gửi ảnh phiếu ngay cho NCC.
              </p>
            </div>

            {/* Cột phải: Nội dung tin nhắn kèm theo */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Nội Dung Tin Nhắn Kèm Theo
                </span>
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0068FF] border border-sky-200 text-[11px] font-bold cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Copy Text
                </button>
              </div>
              <textarea
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                rows={15}
                className="w-full flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-xs font-sans leading-relaxed text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0068FF]"
              />
              {order.zaloSentAt && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2.5 py-1.5">
                  ✓ Đã gửi Zalo lúc {new Date(order.zaloSentAt).toLocaleString("vi-VN")} bởi{" "}
                  <b>{order.zaloSentBy || staffName}</b>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 bg-slate-50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span>Chế độ mở Zalo:</span>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => handleToggleZaloMode("desktop")}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  zaloMode === "desktop"
                    ? "bg-[#0068FF] text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                Zalo Desktop (App)
              </button>
              <button
                type="button"
                onClick={() => handleToggleZaloMode("web")}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  zaloMode === "web"
                    ? "bg-slate-800 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                Zalo Web
              </button>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={handleCopyImageAndOpenZalo}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0068FF] hover:bg-blue-600 disabled:opacity-60 text-white text-xs font-black shadow-md transition cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>
                {sending
                  ? "Đang chuẩn bị..."
                  : zaloMode === "desktop"
                    ? "Copy Ảnh Phiếu & Mở Zalo Desktop"
                    : "Copy Ảnh Phiếu & Mở Nhóm Zalo"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
