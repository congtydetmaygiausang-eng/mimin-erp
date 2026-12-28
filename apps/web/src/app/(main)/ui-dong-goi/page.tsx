"use client";

import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { localActiveAccount } from "@/lib/local-account-store";
import { canAccessStage } from "@/lib/account-access";
import { can } from "@/lib/permissions";


// ============ UI ĐÓNG GÓI (/ui-dong-goi) ============
// Nhận hàng từ Ủi đạt, Đóng gói, giao Kho Thành Phẩm

import { useStageColorInput } from "@/lib/use-stage-color-input";
import { useState } from "react";
import { CheckCircle2, Package, Box } from "lucide-react";
import { toast } from "sonner";
import { useLenhCat, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, type TrangThaiCongDoan, type LenhCat } from "@/lib/data/lenh-cat-store";
import { ghepAoQuanTheoSize, kiemTraTruocHoanThanh, laHangBo, sanSangChoCongDoan } from "@/lib/data/cong-doan-helper";
import { getUiComponent } from "@/lib/production-stage-order";
import { findColorEntryByIdxOrName } from "@/lib/in-theu-logic";
import { isDongGoiStage, isKhuyNutStage, isNhapKhoStage, isQCStage, isUiStage } from "@/lib/production-stage-order";
import { buildCompletedPhanCong, isOrderStageEligible, resolveEffectiveStageStatus, summarizeStageKpiCounts } from "@/lib/lenh-cat-complete";
import {
  getSupplementableMissingColorIndices,
  prepareStageTransfer,
  shouldIncludeCompletedPCForColorModal,
} from "@/lib/stage-transition";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList } from "@/components/ui";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { LenhCatModal } from "@/components/LenhCatModal";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { UploadBangChungModal } from "@/components/modals/UploadBangChungModal";
import { useSession } from "@/components/session-provider";
import { StageQrScanButton } from "@/components/StageQrScanModal";
import { isStageAssignedToUser, shouldFilterByAssignedUser } from "@/lib/stage-user-filter";
import React from "react";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import { supabaseUpsertRaw } from "@/lib/supabase/sync-helper";
import { taoMaLoTonKhoTheoDong, toSupabaseRow, type SanPhamTP } from "../kho-thanh-pham/data";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { useKho } from "@/lib/data/kho-store";
import { tinhGiaVonLenhCat } from "@/lib/gia-von-lenh-cat";

export default function UiDongGoiPage() {
  const { selectedMau, setSelectedMau, handleSaveColorBatch } = useStageColorInput();
  const [uploadModal, setUploadModal] = useState<{ lc: any; pc: any } | null>(null);
  const [editingPC, setEditingPC] = useState<string | null>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [viewDetailId, setViewDetailId] = useState<string | null>(null);
  const { dsLenhCat, capNhatCongDoan, capNhatTrangThai, suaLenhCat } = useLenhCat();
  const { upsertTuLenhCat } = usePhanCong();
  const { giaoDich } = useKho();

  const { dsSanPham: dsDanhMuc, suaSP, themSP } = useDanhMucSP();
  const [khuVuc, setKhuVuc] = useState<Record<string, string>>({});
  const [nhapKhoModalLc, setNhapKhoModalLc] = useState<LenhCat | null>(null);

  const { user } = useSession();

  function getHTPC(lc: any) {
    return lc.phanCong?.filter((pc: any) => {
      const isHT = isDongGoiStage(pc);
      
      // Nếu là công nhân thì chỉ thấy việc của mình
      // Quản lý/tổ trưởng thấy tất cả

      if (LOCAL_ACCOUNT_MODE) return isHT && canAccessStage(localActiveAccount(), pc, "view", can);
      if (shouldFilterByAssignedUser(user)) {
        return isHT && isStageAssignedToUser(pc, user);
      }
      return isHT;
    }) || [];
  }

  // LC chờ Đóng gói: khâu liền trước (Ủi -> Khuy nút -> QC -> May) đã hoàn thành, hoặc toàn lệnh đã HoanThanh
  const lcHT = dsLenhCat.filter(lc => isOrderStageEligible(lc, getHTPC(lc)));
  const htKpi = summarizeStageKpiCounts(lcHT, getHTPC);



  function handleNhanHang(lc: any, pc: any) {
    capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
    toast.success(`🧺 Nhận hàng hoàn thiện: ${lc.id} – ${pc.tenCongDoan}`);
  }

  async function handleChuyenKhau(lcTarget: LenhCat, forceRecordDefect = false): Promise<boolean> {
    const activePCs = getHTPC(lcTarget).filter((p: any) => !p.trangThaiCD || p.trangThaiCD === "dang_lam" || p.trangThaiCD === "cho_giao");
    if (activePCs.length === 0) return false;
    const readyPCs = activePCs.filter((p: any) => sanSangChoCongDoan(lcTarget, p));
    if (readyPCs.length === 0) {
      toast.error("Khâu liền trước chưa hoàn thành xong nên chưa thể chuyển khâu Đóng gói.");
      return false;
    }
    for (const pc of readyPCs) {
      const plan = prepareStageTransfer({
        lc: lcTarget,
        pc,
        nextStatus: "hoan_thanh",
        forceRecordMissingAsDefect: forceRecordDefect,
        userName: user?.name,
        confirmFn: (msg) => window.confirm(msg),
      });
      if (!plan.ok || !plan.patchData) {
        if (!plan.cancelled && plan.error) toast.error(plan.error, { duration: 6000 });
        return false;
      }
      const saved = await capNhatCongDoan(lcTarget.id, pc.id, plan.patchData);
      if (!saved) return false;
      toast.success(
        `✅ ${pc.tenCongDoan} xong ${plan.summary.slDat.toLocaleString("vi-VN")} SP` +
          (plan.summary.slLoi > 0 ? ` (Lỗi: ${plan.summary.slLoi.toLocaleString("vi-VN")} SP)` : "") +
          ` → Đã chuyển sang ${plan.nextInfo.label}!`
      );
    }
    return true;
  }

  async function handleXong(lc: any, pc: any, bangChungURLs?: string[], chuKyUrl?: string) {
    // Bắt buộc khai báo đạt/lỗi theo màu + chặn số vượt khâu trước.
    const kiemTra = kiemTraTruocHoanThanh(lc, pc);
    if (!kiemTra.ok) {
      toast.error(kiemTra.loi!, { duration: 6000 });
      return;
    }
    const { slDat, slLoi } = kiemTra;

    const thanhTienDat = slDat * (pc.donGia || 0);

    const saved = await capNhatCongDoan(lc.id, pc.id, {
      trangThaiCD: "hoan_thanh",
      soLuongHoanThanh: slDat,
      soLuongLoi: slLoi,
      bangChungURLs: bangChungURLs,
      chuKy: chuKyUrl,
      thanhTien: thanhTienDat, // Cập nhật lại công nợ theo SP đạt
      conLai: thanhTienDat - (pc.daThanhToan || 0)
    });
    if (!saved) return;

    // Nếu tất cả công đoạn HT đã xong → cập nhật LC HoanThanh
    const allPCs = getHTPC(lc);
    const allDone = allPCs.every((p: any) =>
      p.id === pc.id ? true : p.trangThaiCD === "hoan_thanh"
    );
    if (allDone) {
      toast.success(`🎉 ${lc.id} hoàn thành đóng gói – Bấm Nhập kho để chốt thành phẩm!`);
    } else {
      toast.success(`✅ Xong: ${slDat} Đạt (Lỗi: ${slLoi})`);
    }
    setUploadModal(null);
  }

  async function handleNhapKhoThanhPham(lc: LenhCat, selectedKhuVuc: string) {
    if (lc.trangThai === "HoanThanh") {
      toast.info("Lệnh cắt này đã hoàn thành và nhập kho trước đó!");
      return;
    }
    if (!selectedKhuVuc) {
      toast.error("Vui lòng chọn khu vực nhập kho!");
      return;
    }

    // Kiểm tra giá vốn TRƯỚC khi cập nhật trạng thái hoàn thành / nhập kho
    const ketQuaGiaVon = tinhGiaVonLenhCat(lc, giaoDich);
    const giaVon1SP = ketQuaGiaVon.giaVon1SP;
    if (giaVon1SP <= 0) {
      const chiTiet = ketQuaGiaVon.maVatTuThieuGia.length > 0 ? ` Thiếu đơn giá nhập của: ${ketQuaGiaVon.maVatTuThieuGia.join(", ")}.` : "";
      toast.error(`Lệnh cắt chưa tính được giá vốn.${chiTiet}`, { duration: 7000 });
      return;
    }

    const dongGoiPCs = getHTPC(lc);
    const chiTietMauAll: any[] = dongGoiPCs.flatMap((pc: any) => pc.chiTietMau || []);
    const dsMauLC = lc.dsMau && lc.dsMau.length > 0 ? lc.dsMau : [{ ten: "Mặc định", img: "" } as any];

    const dongGoiPCToUpdate = dongGoiPCs[0];
    const uiPCsForSize = (lc.phanCong || []).filter((p: any) => isUiStage(p));
    const uiPCForSize = uiPCsForSize[0];
    const uiAoPCForSize = uiPCsForSize.find((p: any) => getUiComponent(p) === "ao");
    const uiQuanPCForSize = uiPCsForSize.find((p: any) => getUiComponent(p) === "quan");
    const khuyNutPCForSize = (lc.phanCong || []).find((p: any) => isKhuyNutStage(p));
    const qcPCForSize = (lc.phanCong || []).find((p: any) => isQCStage(p));

    const newDsMau = dongGoiPCToUpdate
      ? [...dsMauLC].map((mau) => {
          let dongGoiSizes = mau.tyLeSizeChiTiet?.["dongGoi"] || mau.tyLeSizeChiTiet?.["dong_goi"] || [];
          if (dongGoiSizes.length === 0 && mau.tyLeSizeChiTiet?.[dongGoiPCToUpdate.id]) {
            dongGoiSizes = mau.tyLeSizeChiTiet[dongGoiPCToUpdate.id];
          }
          if (dongGoiSizes.length === 0 && uiAoPCForSize && uiQuanPCForSize) {
            const paired = ghepAoQuanTheoSize(
              mau.tyLeSizeChiTiet?.[uiAoPCForSize.id],
              mau.tyLeSizeChiTiet?.[uiQuanPCForSize.id]
            );
            if (paired.ghepSizes.length > 0) dongGoiSizes = paired.ghepSizes;
          }
          if (dongGoiSizes.length === 0) {
            dongGoiSizes =
              (uiPCForSize ? mau.tyLeSizeChiTiet?.[uiPCForSize.id] : undefined) ||
              mau.tyLeSizeChiTiet?.["ui"] ||
              (khuyNutPCForSize ? mau.tyLeSizeChiTiet?.[khuyNutPCForSize.id] : undefined) ||
              mau.tyLeSizeChiTiet?.["khuy_nut"] ||
              (qcPCForSize ? mau.tyLeSizeChiTiet?.[qcPCForSize.id] : undefined) ||
              mau.tyLeSizeChiTiet?.["qc"] ||
              [];
          }
          return {
            ...mau,
            tyLeSizeChiTiet: { ...(mau.tyLeSizeChiTiet || {}), [dongGoiPCToUpdate.id]: dongGoiSizes }
          };
        })
      : lc.dsMau;

    const nextPhanCong = (lc.phanCong || []).map((pc: any) => {
      if (dongGoiPCToUpdate && pc.id === dongGoiPCToUpdate.id) {
        const tongNhap = chiTietMauAll.reduce((s, c) => s + (c.soLuongDat || 0), 0) || pc.soLuongHoanThanh || pc.soLuong || 0;
        return {
          ...pc,
          trangThaiCD: "hoan_thanh" as const,
          soLuongHoanThanh: tongNhap,
          soLuongDatCuoi: tongNhap,
          chiTietMau: chiTietMauAll.length > 0
            ? chiTietMauAll.map((c: any) => ({
                ...c,
                soLuongNhan: c.soLuongDat,
                soLuongLoi: 0
              }))
            : pc.chiTietMau
        };
      }
      if (isNhapKhoStage(pc)) {
        const tongNhap = chiTietMauAll.reduce((s, c) => s + (c.soLuongDat || 0), 0) || pc.soLuong || 0;
        return {
          ...pc,
          trangThaiCD: "hoan_thanh" as const,
          soLuongHoanThanh: tongNhap,
          soLuongDatCuoi: tongNhap,
          ngayHoanThanh: new Date().toISOString().split("T")[0]
        };
      }
      return pc;
    });

    const maSPChuan = lc.maSP || lc.id;
    const newSPs: SanPhamTP[] = dsMauLC.map((m: any, idx: number) => {
      const ct = findColorEntryByIdxOrName(chiTietMauAll, idx, m.ten);
      const resolvedMauSizes = dongGoiPCToUpdate
        ? newDsMau?.[idx]?.tyLeSizeChiTiet?.[dongGoiPCToUpdate.id]
        : undefined;
      const chiTietSz = (
        resolvedMauSizes && resolvedMauSizes.length > 0
          ? resolvedMauSizes
          : (ct?.sizes && ct.sizes.length > 0 ? ct.sizes : (m.phanBoSize || []))
      ) as Array<{ size: string; sl: number }>;
      const sumPackedSizes = chiTietSz.reduce((s, x) => s + (Number(x?.sl) || 0), 0);
      const sl = ct?.soLuongDat ?? (sumPackedSizes > 0 ? sumPackedSizes : Math.round((lc.tongSL || 0) / dsMauLC.length));
      const strTiLeSize = chiTietSz.filter((x: any) => x.sl > 0).map((x: any) => `${x.size}:${x.sl}`).join(", ");
      const variantKey = String(m.maSKU || m.ten || idx).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]/g, "-").toUpperCase();
      const anhMau = m.img || (lc.hinhMauInTheu ? lc.hinhMauInTheu : "") || (lc.hinhAnh ? lc.hinhAnh : "") || (maSPChuan && /^M\d{2}$/i.test(maSPChuan) ? `/product-models/${maSPChuan}.png` : "");
      return {
        id: `TP-${lc.id}-${variantKey}`,
        maSP: maSPChuan,
        tenSP: lc.tenSP,
        phanLoai: lc.loaiSP === "BoTru" ? "Bộ Trụ" : lc.loaiSP === "AoTru" ? "Áo Trụ" : lc.loaiSP === "AoCoTron" ? "Áo Cổ Tròn" : lc.loaiSP === "BoCoTron" ? "Bộ Cổ Tròn" : lc.loaiSP === "AoPolo" ? "Áo Polo" : lc.loaiSP === "PhuKien" ? "Phụ Kiện" : "Áo",
        mau: m.ten,
        size: chiTietSz.filter((item) => item.sl > 0).map((item) => item.size).join(", ") || "Chưa có size",
        lsx: taoMaLoTonKhoTheoDong(`TP-${lc.id}-${variantKey}`, new Date().toISOString().split("T")[0]),
        maLenhCat: lc.id,
        ngayNhap: new Date().toISOString().split("T")[0],
        soLuong: sl,
        donGia: giaVon1SP,
        giaTri: sl * giaVon1SP,
        viTri: selectedKhuVuc,
        trangThai: "con",
        hinhAnh: anhMau ? [anhMau] : [],
        imgQuan: m.imgQuan || undefined,
        chiTietSize: chiTietSz,
        tiLeSize: strTiLeSize,
      };
    });

    try {
      await Promise.all(newSPs.map((sp) => supabaseUpsertRaw("kho_thanh_pham", toSupabaseRow(sp))));
      const khoKey = "mimin_kho_thanh_pham_v2";
      const currentKho = JSON.parse(localStorage.getItem(khoKey) || "[]") as SanPhamTP[];
      const incomingIds = new Set(newSPs.map((sp) => sp.id));
      localStorage.setItem(khoKey, JSON.stringify([...newSPs, ...currentKho.filter((sp) => !incomingIds.has(sp.id))]));
    } catch (e) {
      console.error("Lỗi khi thêm vào kho thành phẩm", e);
      toast.error("Chưa thể đồng bộ Kho thành phẩm. Lệnh chưa được chốt để anh có thể thử lại.", { duration: 7000 });
      return;
    }

    const completedPhanCong = buildCompletedPhanCong({ phanCong: nextPhanCong });
    await suaLenhCat(
      lc.id,
      { dsMau: newDsMau, phanCong: completedPhanCong, trangThai: "HoanThanh" },
      user as any
    );

    const congNoCongDoan = completedPhanCong.filter((pc: any) =>
      !isNhapKhoStage(pc) && pc.trangThaiCD === "hoan_thanh" && pc.nguoiMa && (pc.donGia || 0) > 0
    );
    congNoCongDoan.forEach((pc: any) => {
      const soLuongDat = pc.soLuongDatCuoi ?? pc.soLuongHoanThanh ?? pc.soLuong ?? 0;
      upsertTuLenhCat({
        lenhCatId: lc.id,
        congDoan: pc.tenCongDoan || "Gia công",
        nguoiMa: pc.nguoiMa,
        nguoiTen: pc.nguoiTen || "Chưa rõ",
        donGia: pc.donGia,
        soLuongGiao: soLuongDat,
        ngayGiao: pc.ngayNhanViec,
        daThanhToan: pc.daThanhToan || 0,
      });
    });

    // Cập nhật lại màu và size chuẩn vào Danh mục sản phẩm
    const existingDM = dsDanhMuc.find(d => d.id === maSPChuan || d.maSP === maSPChuan);
    const anhDaiDien = newSPs.find(sp => sp.hinhAnh?.[0])?.hinhAnh?.[0] || (maSPChuan && /^M\d{2}$/i.test(maSPChuan) ? `/product-models/${maSPChuan}.png` : "");

    if (existingDM) {
      const newDM = { ...existingDM };
      let changed = false;

      const allSizesMap: Record<string, number> = {};
      newSPs.forEach(sp => {
        sp.chiTietSize?.forEach((sz: any) => {
          allSizesMap[sz.size] = (allSizesMap[sz.size] || 0) + sz.sl;
        });
      });

      const totalTiLeStr = Object.entries(allSizesMap).map(([size, sl]) => `${size}:${sl}`).join(", ");
      if (totalTiLeStr && newDM.tiLeSize !== totalTiLeStr) {
        newDM.tiLeSize = totalTiLeStr;
        changed = true;
      }

      const newDsMau = [...(newDM.dsMau || [])];
      newSPs.forEach(sp => {
        const mIdx = newDsMau.findIndex(m => m.ten === sp.mau);
        if (mIdx >= 0) {
          if (sp.hinhAnh?.[0] && !newDsMau[mIdx].img) {
            newDsMau[mIdx].img = sp.hinhAnh[0];
            changed = true;
          }
          newDsMau[mIdx].soLuongKho = sp.soLuong;
        } else {
          newDsMau.push({ ten: sp.mau, maSKU: `${newDM.id}-${sp.mau}`, dinhMuc: 0.26, img: sp.hinhAnh?.[0] || "", soLuongKho: sp.soLuong });
          changed = true;
        }
      });

      if (changed || !newDM.hinhAnh) {
        newDM.dsMau = newDsMau;
        if (!newDM.hinhAnh && anhDaiDien) newDM.hinhAnh = anhDaiDien;
        newDM.trangThai = "con-hang";
        suaSP(newDM.id, newDM);
      }
    } else {
      const dsMauChoDM = newSPs.map((sp, idx) => ({
        ten: sp.mau,
        maSKU: `${maSPChuan}-${sp.mau}`,
        dinhMuc: lc.dsMau?.[idx]?.dinhMuc || 0.26,
        img: sp.hinhAnh?.[0] || "",
        soLuongKho: sp.soLuong,
      }));
      themSP({
        id: maSPChuan,
        maSP: maSPChuan,
        tenSP: lc.tenSP || maSPChuan,
        loaiSP: lc.loaiSP || "BoTru",
        giaBanDuKien: 199000,
        giaVonDuKien: giaVon1SP,
        giaBanLe: 199000,
        giaBanSi: 155000,
        tiLeSize: lc.tiLeSize || "1:1:1:1",
        bangSize: {
          sizes: lc.dsMau?.[0]?.phanBoSize?.map((s: any) => s.size) || ["L", "XL", "XXL", "3XL"],
          ratios: (lc.tiLeSize || "").split(":").map((n: string) => parseInt(n) || 1),
          riSo: 4,
        },
        dsMau: dsMauChoDM,
        ghiChu: `Từ lệnh cắt ${lc.id}`,
        ngayTao: new Date().toISOString().split("T")[0],
        trangThai: "con-hang",
        hinhAnh: anhDaiDien,
        ncc: lc.khachHang || "MANPJ / POLOMIMIN",
        thuongHieu: "Polomimin",
        chatLieu: "Cotton CVC",
      });
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mimin:kho-thanh-pham-changed"));
      window.dispatchEvent(new CustomEvent("mimin:danh-muc-sp-changed"));
    }

    setNhapKhoModalLc(null);
    toast.success(`📦 Đã nhập kho ${lc.id} (${newSPs.length} màu) thành công!`);
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Transparent Glassmorphism Header Card */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 mb-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
              <Package className="w-7 h-7 text-amber-600" /> Đóng gói nhập kho – Việc của tôi
            </h1>
            <p className="text-sm font-bold text-slate-600 mt-1">{lcHT.length} lô đang cần Đóng gói & Nhập kho</p>
          </div>
          <StageQrScanButton scope="dong_goi" label="Quét QR Đóng Gói" />
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Đang làm", value: htKpi.dangLam, color: "text-amber-700" },
            { label: "Chờ nhận", value: htKpi.choNhan, color: "text-slate-800" },
            { label: "Hoàn thành", value: htKpi.hoanThanh, color: "text-emerald-700" },
            { label: "Có lỗi", value: htKpi.coLoi, color: "text-rose-700" },
          ].map(k => (
            <div key={k.label} className="bg-white/80 backdrop-blur-sm rounded-2xl border border-white p-4 shadow-sm transition hover:scale-[1.02]">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">{k.label}</div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.value}</div>
            </div>
          ))}
        </div>
      </div>

            <StageWorkList
        data={lcHT}
        stage="dong-goi"
        stageKeyword="dong_goi"
        getStagePC={(lc) => getHTPC(lc)?.[0]}
        onColorClick={(lc, mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
        onActionClick={(lc) => setViewDetailId(lc.id)}
        onReceiveStageClick={(lc) => {
          getHTPC(lc).filter((p: any) => !p.trangThaiCD || p.trangThaiCD === "cho_giao").forEach((p: any) => handleNhanHang(lc, p));
        }}
        onTransferStageClick={(lc) => { void handleChuyenKhau(lc); }}
        extraActionLabel="Nhập kho"
        onExtraActionClick={(lc) => {
          if (lc.trangThai === "HoanThanh") {
            toast.info("Lệnh cắt này đã hoàn thành và nhập kho trước đó!");
            return;
          }
          setNhapKhoModalLc(lc);
        }}
        emptyMessage="Không có việc Đóng Gói nào"
        renderCard={(lc) => {

            const htPCs = getHTPC(lc);
            const isAllDone = htPCs.every((pc: any) => pc.trangThaiCD === "hoan_thanh");
            const isLCDone = lc.trangThai === "HoanThanh";

            return (
              <LenhCatCardV2
                key={lc.id}
                lc={lc}
                onColorClick={(mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
                onXemChiTiet={() => setViewDetailId(lc.id)}
                renderStatus={
                  isLCDone ? (
                    <span className="text-xs bg-emerald-500 text-white font-bold px-3 py-1 rounded-full flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> HOÀN THÀNH
                    </span>
                  ) : null
                }
                bangChungSlot={
                  (() => {
                    const completedPCs = htPCs.filter((pc: any) => pc.bangChungURLs?.length > 0 || pc.chuKy);
                    if (completedPCs.length === 0) return null;
                    return (
                      <div>
                        <div className="flex items-center gap-2 mb-4">
                          <span className="w-1.5 h-4 bg-blue-500 rounded-full"></span>
                          <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Bằng chứng & Chữ ký ({completedPCs.length})</span>
                        </div>
                        <div className="flex flex-wrap justify-center sm:justify-start gap-4 sm:gap-5">
                          {completedPCs.map((pc: any, idx: number) => {
                             return (
                               <React.Fragment key={idx}>
                                 {pc.bangChungURLs?.map((url: string, i: number) => (
                                    <div key={`img-${idx}-${i}`} className="flex flex-col w-[150px] sm:w-[140px] group cursor-pointer" onClick={() => setZoomImage(url)}>
                                      <div className="w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-sm border border-slate-200/60 group-hover:border-sky-300 group-hover:shadow-md transition-all duration-300 bg-white relative">
                                        <img src={url} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                                        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-3.5 py-1 rounded-full shadow-sm font-black text-slate-800 text-[10px] border border-white whitespace-nowrap z-20 transition-all group-hover:-translate-y-1 group-hover:shadow-md">
                                          Ảnh {pc.tenCongDoan}
                                        </div>
                                      </div>
                                    </div>
                                 ))}
                                 {pc.chuKy && (
                                    <div key={`chuKy-${idx}`} className="flex flex-col w-[150px] sm:w-[140px] group cursor-pointer" onClick={() => setZoomImage(pc.chuKy)}>
                                      <div className="w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-sm border border-slate-200/60 border-dashed group-hover:border-sky-300 group-hover:shadow-md transition-all duration-300 bg-slate-50 relative p-4 flex flex-col items-center justify-center">
                                        <img src={pc.chuKy} className="w-full object-contain mix-blend-multiply group-hover:scale-110 transition-transform duration-700" />
                                        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-3.5 py-1 rounded-full shadow-sm font-black text-slate-800 text-[10px] border border-white whitespace-nowrap z-20 transition-all group-hover:-translate-y-1 group-hover:shadow-md">
                                          Chữ ký ({pc.nguoiTen || pc.nguoiMa})
                                        </div>
                                      </div>
                                    </div>
                                 )}
                               </React.Fragment>
                             )
                          })}
                        </div>
                      </div>
                    );
                  })()
                }
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-4">
                    <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến độ chi tiết</span>
                  </div>
                  {htPCs.map((pc: any) => {
                    const tt = resolveEffectiveStageStatus(lc, pc);
                    const style = TRANG_THAI_CD_STYLE[tt] || TRANG_THAI_CD_STYLE["cho_giao"];

                    return (
                      <div key={pc.id} className={`rounded-xl border p-4 ${style.bg} border-current/20`}>
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <div className="font-black text-slate-800">{pc.tenCongDoan}</div>
                            <div className="text-xs text-slate-500">{pc.nguoiTen || "Chưa giao"}</div>
                          </div>
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold bg-white/70 border ${style.text}`}>
                            {TRANG_THAI_CD_LABELS[tt]}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          {tt === "cho_giao" && (
                            <button onClick={() => handleNhanHang(lc, pc)}
                              className="flex-1 py-2.5 rounded-xl bg-sky-500 text-white font-bold text-sm hover:bg-sky-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-sky-200">
                              <Package className="w-4 h-4" /> Nhận hàng
                            </button>
                          )}
                          {tt === "dang_lam" && (() => {
                            const isEditing = editingPC === pc.id || pc.bangChungURLs?.length > 0 || pc.chuKy;
                            return (
                              <div className="flex-1 flex flex-col gap-2">
                                {isEditing && (
                                  <div className="flex items-center justify-center gap-2 py-2 px-3 bg-amber-50/80 border border-amber-200/60 rounded-lg text-amber-700 text-[12px] font-medium shadow-sm transition-all duration-300">
                                    <span className="relative flex h-2 w-2 shrink-0">
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                                    </span>
                                    <span>Chế độ sửa số lượng: Vui lòng bấm vào <strong>Màu Áo</strong> ở trên để cập nhật.</span>
                                  </div>
                                )}
                                <button 
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingPC(null);
                                      handleXong(lc, pc, pc.bangChungURLs, pc.chuKy);
                                    } else {
                                      setUploadModal({ lc, pc });
                                    }
                                  }}
                                  className={`flex-1 py-2.5 rounded-xl text-white font-bold text-sm transition-colors flex items-center justify-center gap-1.5 shadow-sm ${isEditing ? "bg-rose-500 hover:bg-rose-600 shadow-rose-200" : "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-200"}`}
                                >
                                  <CheckCircle2 className="w-4 h-4" /> 
                                  {isEditing ? "Lưu SL đã sửa & Đóng lại" : "Đóng Gói Xong & Chuyển Kho"}
                                </button>
                              </div>
                            );
                          })()}
                          {tt === "hoan_thanh" && (() => {
                            const pcIdx = lc.phanCong?.findIndex((p: any) => p.id === pc.id);
                            const nextStage = pcIdx !== -1 ? lc.phanCong?.[pcIdx + 1] : undefined;
                            const nextStageNotStarted = !nextStage || !nextStage.trangThaiCD || nextStage.trangThaiCD === "cho_giao";

                            return (
                              <div className="flex-1 py-2 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm flex items-center justify-between gap-2">
                                <div className="flex flex-col justify-center gap-1">
                                  <div className="flex items-center gap-2 font-bold text-emerald-700">
                                    <CheckCircle2 className="w-4 h-4" /> Xong: {pc.soLuongHoanThanh ?? (pc.soLuong || lc.tongSL)} Đạt
                                  </div>
                                  {(pc.soLuongLoi > 0) && (
                                    <div className="text-xs text-rose-600 font-semibold pl-6">
                                      ⚠️ Lỗi: {pc.soLuongLoi} SP
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {(() => {
                                    const missingIndices = getSupplementableMissingColorIndices(lc, pc);
                                    return missingIndices.length > 0 && lc.dsMau?.[missingIndices[0]] ? (
                                      <button
                                        onClick={() => {
                                          const idx = missingIndices[0]!;
                                          const targetMau = lc.dsMau?.[idx];
                                          if (targetMau) setSelectedMau({ lc, mau: targetMau, mauIdx: idx });
                                        }}
                                        className="px-3 py-1.5 bg-amber-500 border border-amber-600 text-white font-bold rounded-lg shadow-sm hover:bg-amber-600 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                                      >
                                        ✏️ Bổ sung màu thiếu ({missingIndices.length})
                                      </button>
                                    ) : null;
                                  })()}
                                  {nextStageNotStarted && (
                                    <button 
                                      onClick={() => {
                                        setEditingPC(pc.id);
                                        capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
                                        toast.info("Đã mở lại khâu Đóng gói. Vui lòng bấm vào từng màu ở trên để sửa số lượng, sau đó bấm Hoàn thành lại.");
                                      }}
                                      className="px-3 py-1.5 bg-white border border-emerald-200 text-emerald-600 font-bold rounded-lg shadow-sm hover:bg-emerald-100 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                                    >
                                      ✏️ Sửa SL
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })}

                  {/* Nhập kho khi tất cả xong */}
                  {isAllDone && !isLCDone && (
                    <div className="border-t border-slate-100 pt-4 mt-2">
                      <div className="mb-3">
                        <label className="text-xs font-bold text-slate-600 block mb-1">Khu vực Nhập kho *</label>
                        <select
                          value={khuVuc[lc.id] || ""}
                          onChange={e => setKhuVuc((p: Record<string, string>) => ({ ...p, [lc.id]: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-400/30"
                        >
                          <option value="">-- Chọn khu vực lưu trữ --</option>
                          {(() => {
                            const isBo = lc.loaiSP?.toLowerCase().startsWith("bo");
                            const prefix = isBo ? "Bộ" : "Áo";
                            return ["A","B","C","D","E","F"].map(khu => (
                              <option key={khu} value={`${prefix} - Khu ${khu}`}>
                                {prefix} - Khu {khu}
                              </option>
                            ));
                          })()}
                        </select>
                      </div>
                      <button
                        onClick={() => {
                          void handleNhapKhoThanhPham(lc, khuVuc[lc.id] || "");
                        }}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black hover:from-emerald-600 hover:to-teal-600 flex items-center justify-center gap-2 shadow-lg shadow-emerald-200 transition-all hover:scale-[1.02]"
                      >
                        <Box className="w-5 h-5" /> Nhập kho thành phẩm
                      </button>
                    </div>
                  )}
                </div>
              </LenhCatCardV2>
            );
        }}
      />
      
{/* Modal nhập liệu cho màu */}
      {selectedMau && (
        <ChiTietMauHistoryModal
          isOpen={!!selectedMau}
          onClose={() => setSelectedMau(null)}
          lc={selectedMau.lc}
          mau={selectedMau.mau}
          mauIndex={selectedMau.mauIdx}
          currentPCs={getHTPC(selectedMau.lc).filter((pc: any) =>
            !pc.trangThaiCD ||
            pc.trangThaiCD === "cho_giao" ||
            pc.trangThaiCD === "dang_lam" ||
            shouldIncludeCompletedPCForColorModal(selectedMau.lc, pc)
          )}
          onSave={(pcId, data) => { void handleSaveColorBatch([{ pcId, mauIdx: selectedMau.mauIdx, data }]); }}
          onSaveBatch={handleSaveColorBatch}
          historyStage="dong_goi"
          onNextColor={(nextMau, nextIdx) => setSelectedMau(prev => prev ? {
            lc: prev.lc,
            mau: (typeof nextIdx === "number" ? prev.lc.dsMau?.[nextIdx] : undefined) || nextMau,
            mauIdx: nextIdx,
          } : null)}
          onCompleteStage={(updatedLc, forceDefect) => handleChuyenKhau(updatedLc, Boolean(forceDefect))}
        />
      )}

      {/* Modal Upload Bằng chứng */}
      <UploadBangChungModal 
        open={!!uploadModal}
        onClose={() => setUploadModal(null)}
        onConfirm={(urls, chuKyUrl) => {
          if (uploadModal) handleXong(uploadModal.lc, uploadModal.pc, urls, chuKyUrl);
        }}
        existingUrls={uploadModal?.pc?.bangChungURLs}
        existingChuKy={uploadModal?.pc?.chuKy}
      />

      {/* Lightbox for Evidence Images */}
      {zoomImage && (
        <ImageLightbox src={zoomImage} onClose={() => setZoomImage(null)} />
      )}

      {viewDetailId && (
        <LenhCatModal isOpen editId={viewDetailId} onClose={() => setViewDetailId(null)} />
      )}

      {nhapKhoModalLc && (
        <ResponsiveModal
          open={!!nhapKhoModalLc}
          onClose={() => setNhapKhoModalLc(null)}
          title={`Nhập kho thành phẩm – ${nhapKhoModalLc.id}`}
          maxWidth="md"
        >
          <div className="p-4 sm:p-5 space-y-4">
            <div className="text-xs text-slate-600">
              Sản phẩm: <b className="text-slate-900">{nhapKhoModalLc.tenSP}</b> ({nhapKhoModalLc.maSP || nhapKhoModalLc.id})
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1.5">Khu vực Nhập kho *</label>
              <select
                value={khuVuc[nhapKhoModalLc.id] || ""}
                onChange={(e) => setKhuVuc((p) => ({ ...p, [nhapKhoModalLc.id]: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
              >
                <option value="">-- Chọn khu vực lưu trữ --</option>
                {(() => {
                  const isBo = laHangBo(nhapKhoModalLc);
                  const prefix = isBo ? "Bộ" : "Áo";
                  return ["A", "B", "C", "D", "E", "F"].map((khu) => (
                    <option key={khu} value={`${prefix} - Khu ${khu}`}>
                      {prefix} - Khu {khu}
                    </option>
                  ));
                })()}
              </select>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNhapKhoModalLc(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleNhapKhoThanhPham(nhapKhoModalLc, khuVuc[nhapKhoModalLc.id] || "");
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-black hover:from-emerald-600 hover:to-teal-600 flex items-center gap-1.5 shadow-sm"
              >
                <Box className="w-4 h-4" /> Xác nhận nhập kho
              </button>
            </div>
          </div>
        </ResponsiveModal>
      )}
    </div>
  );
}
