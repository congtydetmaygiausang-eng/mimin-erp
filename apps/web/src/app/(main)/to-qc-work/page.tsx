"use client";

// ============ UI QC - KIỂM TRA CHẤT LƯỢNG (/to-qc-work) ============
// Nhận hàng từ Tổ May, kiểm tra SL đạt/lỗi, vòng lặp sửa lỗi May ↔ QC

import React, { useState } from "react";
import { ShieldCheck, CheckCircle2, XCircle, ClipboardCheck, History, RotateCcw, AlertTriangle, Package, Clock } from "lucide-react";
import { toast } from "sonner";
import { useLenhCat, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, type TrangThaiCongDoan, type LenhCat, type LichSuQCItem, type MauVai } from "@/lib/data/lenh-cat-store";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { congDoanKeTiep, ghepAoQuanTheoSize, laHangBo, scaleChiTietMauByTarget, tongHopChuyenKhauTheoMau, tongKhaiBao } from "@/lib/data/cong-doan-helper";
import { isMayStage, isQCStage } from "@/lib/production-stage-order";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList } from "@/components/ui";
import { BoWaitingReminderButton } from "@/components/ui/BoWaitingReminderButton";
import { normalizeBoUiPhanCong } from "@/lib/bo-delivery-status";
import { LenhCatModal } from "@/components/LenhCatModal";
import { applyStageColorEntries, type StageColorEntry } from "@/lib/stage-color-input";
import { useSession } from "@/components/session-provider";
import { StageQrScanButton } from "@/components/StageQrScanModal";
import { UploadBangChungModal } from "@/components/modals/UploadBangChungModal";
import { findColorEntryByIdxOrName } from "@/lib/in-theu-logic";

const LOAI_LOI_OPTIONS = [
  "Lỗi rập / kích thước", "Lỗi đường may", "Lỗi vải (lủng, rách)",
  "Ô nhiễm / bẩn", "Cúc / khóa lỗi", "Đường in bị lem", "Thêu lỗi",
];

const KHAU_GAY_LOI_OPTIONS = ["Tổ Cắt", "Xưởng In/Thêu", "Tổ May", "Khác"];

export default function UiQCPage() {
  const [selection, setSelectionState] = useState<{lc: LenhCat, mau: MauVai, mauIdx?: number} | null>(null);
  const { dsLenhCat, capNhatCongDoan, suaLenhCat } = useLenhCat();
  const [viewDetailId, setViewDetailId] = useState<string | null>(null);
  const { themPhanCong, upsertTuLenhCat } = usePhanCong();
  const { user } = useSession();
  const setSelectedMau = (
    next: {lc: LenhCat, mau: MauVai, mauIdx?: number} | null | ((prev: {lc: LenhCat, mau: MauVai, mauIdx?: number} | null) => {lc: LenhCat, mau: MauVai, mauIdx?: number} | null)
  ) => {
    setSelectionState(prev => {
      const resolved = typeof next === "function" ? next(prev) : next;
      if (!resolved) return null;
      const idx = typeof resolved.mauIdx === "number" && resolved.mauIdx >= 0 && resolved.mauIdx < (resolved.lc.dsMau?.length || 0)
        ? resolved.mauIdx
        : (() => {
            const byRef = resolved.lc.dsMau?.indexOf(resolved.mau) ?? -1;
            if (byRef >= 0) return byRef;
            const byName = resolved.lc.dsMau?.findIndex(m => m.ten === resolved.mau.ten) ?? -1;
            return byName >= 0 ? byName : undefined;
          })();
      return {
        ...resolved,
        mauIdx: idx,
        mau: (typeof idx === "number" ? resolved.lc.dsMau?.[idx] : undefined) || resolved.mau,
      };
    });
  };
  const liveLC = selection && (dsLenhCat.find(lc => lc.id === selection.lc.id) || selection.lc);
  const selectedMau = selection && liveLC ? {
    lc: liveLC,
    mauIdx: typeof selection.mauIdx === "number" && selection.mauIdx >= 0 && selection.mauIdx < (liveLC.dsMau?.length || 0)
      ? selection.mauIdx
      : (liveLC.dsMau?.findIndex(mau => mau.ten === selection.mau.ten) ?? -1),
    mau: (typeof selection.mauIdx === "number" ? liveLC.dsMau?.[selection.mauIdx] : undefined) || liveLC.dsMau?.find(mau => mau.ten === selection.mau.ten) || selection.mau,
  } : null;

  // State nhập liệu QC - key = `${lcId}_${pcId}`
  const [slDatInput, setSlDatInput] = useState<Record<string, number>>({});
  const [slLoiInput, setSlLoiInput] = useState<Record<string, number>>({});
  const [loaiLoi, setLoaiLoi] = useState<Record<string, string>>({});
  const [khauGayLoi, setKhauGayLoi] = useState<Record<string, string>>({});
  const [ghiChu, setGhiChu] = useState<Record<string, string>>({});
  const [showHistory, setShowHistory] = useState<Record<string, boolean>>({});
  const [uploadModal, setUploadModal] = useState<{ lc: LenhCat; pc: any } | null>(null);

  function getMayPC(lc: any) {
    return lc.phanCong?.filter((pc: any) => isMayStage(pc)) || [];
  }

  // Tính SL đạt tạm từ lịch sử QC (các lần trả lỗi có slDat > 0)
  function tinhSlDatTam(lichSuQC: LichSuQCItem[]): number {
    return lichSuQC
      .filter(h => h.ketQua === "tra_lai")
      .reduce((s, h) => s + h.slDat, 0);
  }

  // LC có công đoạn may đang chờ QC / đang sửa lỗi / đã xong QC, HOẶC toàn lệnh đã HoanThanh
  const activeLenhCat = dsLenhCat.filter(lc => !lc.daAn && lc.trangThai !== "Nhap" && lc.trangThai !== "DaTao");
  const lcChoQC = activeLenhCat.filter(lc => {
    const mayPCs = getMayPC(lc);
    const qcPC = lc.phanCong?.find((pc: any) => isQCStage(pc));
    if (lc.trangThai === "HoanThanh") return mayPCs.length > 0 || Boolean(qcPC);
    if (mayPCs.length === 0) return false;

    const hasToQC =
      mayPCs.some(
        (pc: any) =>
          pc.trangThaiCD === "cho_qc" ||
          pc.trangThaiCD === "co_loi" ||
          pc.trangThaiCD === "hoan_thanh"
      ) ||
      qcPC?.trangThaiCD === "dang_lam" ||
      qcPC?.trangThaiCD === "cho_qc" ||
      qcPC?.trangThaiCD === "co_loi";
    return hasToQC;
  });

  const lcPendingQC = lcChoQC.filter(lc => {
    if (lc.trangThai === "HoanThanh") return false;
    const qcPC = lc.phanCong?.find((pc: any) => isQCStage(pc));
    return qcPC?.trangThaiCD !== "hoan_thanh";
  });
  const tongSPChoKiem = lcPendingQC.reduce((s, lc) => s + (lc.tongSL || 0), 0);
  const today = new Date().toISOString().slice(0, 10);

  const tongDatHomNay = activeLenhCat.reduce((s, lc) =>
    s + (lc.phanCong || []).reduce((ss: number, pc: any) => {
      return ss + ((pc.lichSuQC || []).filter((h: LichSuQCItem) => h.ngay === today && h.ketQua !== "tra_lai").reduce((sss: number, h: LichSuQCItem) => sss + h.slDat, 0));
    }, 0), 0);

  const tongTraLaiHomNay = activeLenhCat.reduce((s, lc) =>
    s + (lc.phanCong || []).reduce((ss: number, pc: any) => {
      return ss + ((pc.lichSuQC || []).filter((h: LichSuQCItem) => h.ngay === today && h.ketQua === "tra_lai").reduce((sss: number, h: LichSuQCItem) => sss + h.slLoi, 0));
    }, 0), 0);

  // Tổng SL đạt tạm toàn hệ thống (đang chờ vòng sửa lỗi kết thúc)
  const tongDatTam = activeLenhCat.reduce((s, lc) =>
    s + (lc.phanCong || []).reduce((ss: number, pc: any) => {
      if (pc.trangThaiCD !== "co_loi") return ss;
      return ss + tinhSlDatTam(pc.lichSuQC || []);
    }, 0), 0);

  const handleSaveColorBatch = async (entries: StageColorEntry[]): Promise<boolean> => {
    if (!selectedMau || !user) return false;
    const currentLC = dsLenhCat.find(lc => lc.id === selectedMau.lc.id) || selectedMau.lc;
    const resolvedIdx = selectedMau.mauIdx >= 0 ? selectedMau.mauIdx : undefined;
    const normalizedEntries = entries.map(entry => ({
      ...entry,
      mauIdx: entry.mauIdx ?? resolvedIdx,
    }));
    const { lc: updatedLC, totals } = applyStageColorEntries(currentLC, normalizedEntries);
    try {
      // Save áo/quần together, preserving the other colors and stages.
      await suaLenhCat(currentLC.id, { dsMau: updatedLC.dsMau, phanCong: updatedLC.phanCong }, user);
      setSlDatInput(prev => ({ ...prev, ...Object.fromEntries(
        Object.entries(totals).map(([pcId, total]) => [currentLC.id + "_" + pcId, total.dat])
      ) }));
      setSlLoiInput(prev => ({ ...prev, ...Object.fromEntries(
        Object.entries(totals).map(([pcId, total]) => [currentLC.id + "_" + pcId, total.loi])
      ) }));
      setSelectedMau(prev => prev ? {
        lc: updatedLC,
        mauIdx: prev.mauIdx,
        mau: (typeof prev.mauIdx === "number" ? updatedLC.dsMau?.[prev.mauIdx] : undefined) || updatedLC.dsMau?.find(mau => mau.ten === prev.mau.ten) || prev.mau,
      } : null);
      toast.success("Đã lưu thông tin màu " + selectedMau.mau.ten);
      return true;
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không thể lưu số lượng QC");
      return false;
    }
  };

  // Với hàng Bộ: mỗi màu cần đã nhập SL đạt theo từng size cho CẢ May áo lẫn
  // với ID thực tế trong CSDL (ví dụ "mayAo" hoặc "may_ao").
  function tinhGhepBoLenhCat(lc: LenhCat) {
    const mayPCs = getMayPC(lc);
    let mayAoPC = mayPCs.find((pc: any) => (pc.id || "").toLowerCase().includes("ao") || (pc.tenCongDoan || "").toLowerCase().includes("áo"));
    let mayQuanPC = mayPCs.find((pc: any) => (pc.id || "").toLowerCase().includes("quan") || (pc.tenCongDoan || "").toLowerCase().includes("quần"));

    if (!mayAoPC && mayPCs.length > 0) mayAoPC = mayPCs[0];
    if (!mayQuanPC && mayPCs.length > 1) {
      mayQuanPC = mayPCs.find((pc: any) => pc.id !== mayAoPC?.id) || mayPCs[1];
    }
    
    const idAo = mayAoPC ? mayAoPC.id : "may_ao";
    const idQuan = mayQuanPC ? mayQuanPC.id : "may_quan";

    const scaleCatSizesToQty = (catSizes: { size: string; sl: number }[], targetQty: number) => {
      if (!catSizes || catSizes.length === 0) return [];
      const sumCat = catSizes.reduce((s, r) => s + (Number(r.sl) || 0), 0);
      if (sumCat <= 0 || sumCat === targetQty) return catSizes;
      if (targetQty <= 0) return catSizes.map((r) => ({ ...r, sl: 0 }));
      const exact = catSizes.map((r) => ((Number(r.sl) || 0) / sumCat) * targetQty);
      const floored = exact.map((v) => Math.floor(v));
      let rem = targetQty - floored.reduce((s, v) => s + v, 0);
      const order = exact.map((v, idx) => ({ idx, frac: v - floored[idx] })).sort((a, b) => b.frac - a.frac);
      for (let i = 0; i < order.length && rem > 0; i++) {
        floored[order[i].idx] += 1;
        rem -= 1;
      }
      return catSizes.map((r, idx) => ({ ...r, sl: floored[idx] }));
    };

    const kbAo = tongKhaiBao(mayAoPC);
    const kbQuan = tongKhaiBao(mayQuanPC);
    const ds = (lc.dsMau || []) as MauVai[];
    let hasAnySizeInput = false;

    const perMau = ds.map((mau, mauIdx) => {
      let aoSizes = mau.tyLeSizeChiTiet?.[idAo];
      let quanSizes = mau.tyLeSizeChiTiet?.[idQuan];
      const catSizes = mau.tyLeSizeChiTiet?.["cat"] || [];

      if (!aoSizes || aoSizes.length === 0) {
        if (kbAo.daKhaiBao) {
          const mauDecl = findColorEntryByIdxOrName<any>(mayAoPC?.chiTietMau, mauIdx, mau.ten);
          aoSizes = scaleCatSizesToQty(catSizes, mauDecl ? (Number(mauDecl.soLuongDat) || 0) : kbAo.slDat);
        } else {
          aoSizes = catSizes;
        }
      }
      if (!quanSizes || quanSizes.length === 0) {
        if (kbQuan.daKhaiBao) {
          const mauDecl = findColorEntryByIdxOrName<any>(mayQuanPC?.chiTietMau, mauIdx, mau.ten);
          quanSizes = scaleCatSizesToQty(catSizes, mauDecl ? (Number(mauDecl.soLuongDat) || 0) : kbQuan.slDat);
        } else {
          quanSizes = catSizes;
        }
      }

      if ((aoSizes && aoSizes.length > 0) || (quanSizes && quanSizes.length > 0)) {
        hasAnySizeInput = true;
      }

      return {
        mau,
        mauIdx,
        ket: ghepAoQuanTheoSize(aoSizes, quanSizes),
      };
    });

    const chuaSanSang = perMau.filter((x) => !x.ket.chinhXacTheoSize).map((x) => x.mau.ten);
    
    // Nếu có DỮ LIỆU SIZE (từ Cắt, May, hoặc QC) thì mới tính Ghép theo size
    if (hasAnySizeInput) {
      const tongGhep = perMau.reduce((s, x) => s + x.ket.tongGhep, 0);
      return { perMau, chuaSanSang, tongGhep, sanSang: chuaSanSang.length === 0 && perMau.length > 0, idAo, idQuan };
    }

    // NẾU KHÔNG CÓ BẤT KỲ DỮ LIỆU SIZE NÀO (Lệnh cũ, hoặc không dùng chi tiết màu)
    // -> Bỏ qua validation size, cho phép ghép theo TỔNG ĐẠT
    const slAo = mayAoPC?.soLuongHoanThanh || 0;
    const slQuan = mayQuanPC?.soLuongHoanThanh || 0;
    const tongGhep = Math.min(slAo, slQuan);
    
    return { 
      perMau, 
      chuaSanSang: [], // Xoá danh sách chưa sẵn sàng để cho qua validation
      tongGhep, 
      sanSang: true,    // Luôn sẵn sàng nếu dùng mode tổng hợp
      idAo,
      idQuan,
    };
  }

  // Khi tất cả các khâu May đã được QC duyệt (hoan_thanh), nhấn nút này để chốt toàn bộ khâu QC
  async function handleHoanTatQC(lc: LenhCat, bangChungURLs?: string[], chuKy?: string) {
    const qcPC = lc.phanCong?.find((pc: any) => isQCStage(pc));
    if (!qcPC) return;

    const mayPCs = getMayPC(lc);
    if (mayPCs.length === 0) return;

    const isBo = laHangBo(lc) || mayPCs.length > 1;
    const today = new Date().toISOString().slice(0, 10);

    if (!isBo) {
      const mayPC = mayPCs[0];
      const slQC = mayPC?.soLuongHoanThanh || 0;
      const slQCLoi = Number((mayPC as any)?.soLuongLoi) || 0;
      
      // Copy sizes and chiTietMau from May to QC for tracking (scaled đúng theo slQC)
      const newDsMau: MauVai[] = (lc.dsMau || []).map((mau) => {
        const maySizes = mayPC ? mau.tyLeSizeChiTiet?.[mayPC.id] || [] : [];
        return {
          ...mau,
          tyLeSizeChiTiet: { ...(mau.tyLeSizeChiTiet || {}), [qcPC.id]: maySizes }
        };
      });
      const chiTietMauQC = scaleChiTietMauByTarget(mayPC?.chiTietMau, slQC, slQCLoi, newDsMau);
      const nextPhanCong = (lc.phanCong || []).map((p: any) =>
        p.id === qcPC.id
          ? {
              ...p,
              trangThaiCD: "hoan_thanh" as const,
              soLuongHoanThanh: slQC,
              soLuongDatCuoi: slQC,
              soLuongLoi: slQCLoi,
              chiTietMau: chiTietMauQC,
              ngayHoanThanh: today,
              bangChungURLs: bangChungURLs || [],
              chuKy: chuKy || "",
              lichSuNhapSL: [...(p.lichSuNhapSL || []), { ngay: today, loai: "qc_dat" as const, soLuong: slQC, nguoiNhap: user?.name, ghiChu: "QC hoàn tất toàn bộ" }],
            }
          : p
      );
      await suaLenhCat(lc.id, { dsMau: newDsMau, phanCong: nextPhanCong }, user as any);
      if (qcPC.nguoiMa) {
        upsertTuLenhCat({
          lenhCatId: lc.id,
          congDoan: qcPC.tenCongDoan || "Gia công",
          nguoiMa: qcPC.nguoiMa,
          nguoiTen: qcPC.nguoiTen || "Chưa rõ",
          donGia: qcPC.donGia || 0,
          soLuongGiao: slQC,
          ngayGiao: qcPC.ngayNhanViec,
          daThanhToan: qcPC.daThanhToan || 0,
        });
      }
      toast.success(`🎉 Lệnh cắt ${lc.id} đã hoàn tất QC. Chuyển sang Hoàn Thiện!`);
      return;
    }

    // Hàng Bộ: ghép Áo+Quần theo từng size của TỪNG MÀU (không so tổng toàn
    // lệnh cắt như trước) - xem ghepAoQuanTheoSize trong cong-doan-helper.ts.
    const { perMau, chuaSanSang, tongGhep, sanSang } = tinhGhepBoLenhCat(lc);
    if (!sanSang) {
      toast.error(`Chưa thể Ghép Bộ: màu ${chuaSanSang.join(", ")} chưa nhập đủ SL đạt theo size cho cả Áo và Quần. Bấm vào từng màu ở trên để nhập.`);
      return;
    }

    const newDsMau: MauVai[] = (lc.dsMau || []).map((mau, idx) => {
      const found = perMau.find((x) => x.mauIdx === idx);
      if (!found) return mau;
      return {
        ...mau,
        tyLeSizeChiTiet: { ...(mau.tyLeSizeChiTiet || {}), [qcPC.id]: found.ket.ghepSizes },
        aoDuTheoSize: found.ket.aoDuSizes,
        quanDuTheoSize: found.ket.quanDuSizes,
      };
    });

    const chiTietMauQC = perMau.map((x) => ({
      mau: x.mau.ten,
      mauIdx: x.mauIdx,
      soLuongNhan: x.ket.tongGhep,
      soLuongDat: x.ket.tongGhep,
      soLuongLoi: 0,
    }));

    const nextPhanCong = (lc.phanCong || []).map((p: any) =>
      p.id === qcPC.id
        ? {
            ...p,
            trangThaiCD: "hoan_thanh" as const,
            soLuongHoanThanh: tongGhep,
            soLuongDatCuoi: tongGhep,
            chiTietMau: chiTietMauQC,
            ngayHoanThanh: today,
            bangChungURLs: bangChungURLs || [],
            chuKy: chuKy || "",
            lichSuNhapSL: [...(p.lichSuNhapSL || []), { ngay: today, loai: "qc_dat" as const, soLuong: tongGhep, nguoiNhap: user?.name, ghiChu: "QC xác nhận Ghép Bộ theo size thành công" }],
          }
        : p
    );
    await suaLenhCat(lc.id, { dsMau: newDsMau, phanCong: nextPhanCong }, user as any);
    if (qcPC.nguoiMa) {
      upsertTuLenhCat({
        lenhCatId: lc.id,
        congDoan: qcPC.tenCongDoan || "Gia công",
        nguoiMa: qcPC.nguoiMa,
        nguoiTen: qcPC.nguoiTen || "Chưa rõ",
        donGia: qcPC.donGia || 0,
        soLuongGiao: tongGhep,
        ngayGiao: qcPC.ngayNhanViec,
        daThanhToan: qcPC.daThanhToan || 0,
      });
    }
    const nextInfo = congDoanKeTiep(lc, qcPC);
    toast.success(`🎉 Lệnh cắt ${lc.id} đã ghép Bộ xong (${tongGhep} bộ). Chuyển sang ${nextInfo.label}!`);
  }

  /**
   * Chốt QC trực tiếp từ Modal nhập màu hoặc nút Chuyển trên Dạng Danh Sách:
   * - Đóng trạng thái các khâu May (hoan_thanh) theo đúng Đạt/Lỗi đã khai báo.
   * - Nếu là hàng Bộ, chạy ghép Áo+Quần theo size; nếu là hàng lẻ, scale chiTietMau theo SL Đạt/Lỗi.
   * - Đánh dấu khâu QC = hoan_thanh để mở khóa ngay khâu kế tiếp (vd: Khuy nút).
   */
  async function handleQCChuyenKhau(lcTarget: LenhCat, forceRecordDefect = false): Promise<boolean> {
    const mayPCs = getMayPC(lcTarget);
    if (mayPCs.length === 0) {
      toast.error("Không tìm thấy khâu May để kiểm tra QC.");
      return false;
    }

    const isBo = laHangBo(lcTarget) || mayPCs.length > 1;
    if (isBo) {
      if (mayPCs.length < 2) {
        toast.error("Hàng Bộ cần đủ cả phần Áo và Quần trước khi QC chuyển sang Khuy nút.", { duration: 6000 });
        return false;
      }
      const undelivered = mayPCs.filter(
        (p: any) => p.trangThaiCD !== "cho_qc" && p.trangThaiCD !== "hoan_thanh"
      );
      if (undelivered.length > 0) {
        // Cho phép QC kiểm tra và chốt Đạt trước cho vế đã giao về QC (VD: Quần xong trước), đợi vế kia về kiểm tiếp
        const arrivedPendingPCs = mayPCs.filter(
          (p: any) => p.trangThaiCD === "cho_qc" || p.trangThaiCD === "co_loi"
        );
        if (arrivedPendingPCs.length === 0) {
          const waitingNames = undelivered.map((p: any) => p.tenCongDoan || p.id).join(", ");
          toast.info(`Phần đã về đã kiểm xong Đạt. Đang chờ [${waitingNames}] về QC để kiểm tiếp & ghép Bộ.`);
          return false;
        }

        const partialPlans = arrivedPendingPCs.map((pc: any) => ({
          pc,
          summary: tongHopChuyenKhauTheoMau(lcTarget, pc),
        }));
        const invalidPartial = partialPlans.find((x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => !x.summary.ok);
        if (invalidPartial) {
          toast.error(invalidPartial.summary.loi || `Chưa đủ dữ liệu kiểm QC cho phần đã về.`, { duration: 6000 });
          return false;
        }
        if (!forceRecordDefect) {
          const missingPartial = partialPlans.filter((x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => !x.summary.daNhapDuMau);
          if (missingPartial.length > 0) {
            const names = missingPartial.map((x: { pc: any; summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => `${x.pc.tenCongDoan} (${x.summary.mauChuaNhap.join(", ")})`).join("; ");
            const okConfirm = window.confirm(`Còn màu chưa nhập ở: ${names}. Nếu chốt kiểm ngay, phần chưa nhập sẽ tính là LỖI. Anh có chắc không?`);
            if (!okConfirm) return false;
          }
        }

        const today = new Date().toISOString().slice(0, 10);
        const partialPlanMap = new Map(partialPlans.map((x: { pc: any; summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => [x.pc.id, x.summary]));
        const partialPhanCong = (lcTarget.phanCong || []).map((p: any) => {
          const sum = partialPlanMap.get(p.id) as ReturnType<typeof tongHopChuyenKhauTheoMau> | undefined;
          if (sum) {
            const lichSuCu: LichSuQCItem[] = p.lichSuQC || [];
            const donGia = Number(p.donGia) || 0;
            const thanhTien = sum.slDat * donGia;
            return {
              ...p,
              trangThaiCD: "hoan_thanh" as const,
              soLuongHoanThanh: sum.slDat,
              soLuongDatCuoi: sum.slDat,
              soLuongLoi: sum.slLoi,
              soLuongPhePham: sum.slLoi,
              chiTietMau: sum.chiTietMauDayDu,
              lichSuQC: [
                ...lichSuCu,
                {
                  lan: lichSuCu.length + 1,
                  ngay: today,
                  slDat: sum.slDat,
                  slLoi: sum.slLoi,
                  nguoiKiem: user?.name || user?.email || undefined,
                  ketQua: "hoan_tat" as const,
                  ghiChu: "QC kiểm trước phần đã giao về",
                },
              ],
              thanhTien,
              conLai: thanhTien - (Number(p.daThanhToan) || 0),
              ngayHoanThanh: p.ngayHoanThanh || today,
            };
          }
          if (isQCStage(p) && p.trangThaiCD !== "hoan_thanh") {
            return { ...p, trangThaiCD: "dang_lam" as const };
          }
          return p;
        });

        await suaLenhCat(lcTarget.id, { phanCong: partialPhanCong }, user as any);
        for (const p of partialPhanCong) {
          if (partialPlanMap.has(p.id) && p.nguoiMa && (Number(p.donGia) || 0) > 0) {
            upsertTuLenhCat({
              lenhCatId: lcTarget.id,
              congDoan: p.tenCongDoan || "Gia công",
              nguoiMa: p.nguoiMa,
              nguoiTen: p.nguoiTen || "Chưa rõ",
              donGia: p.donGia,
              soLuongGiao: p.soLuongDatCuoi ?? p.soLuongHoanThanh ?? p.soLuong ?? 0,
              ngayGiao: p.ngayNhanViec,
              daThanhToan: p.daThanhToan || 0,
            });
          }
        }
        const checkedNames = arrivedPendingPCs.map((p: any) => p.tenCongDoan || p.id).join(", ");
        const waitingNames = undelivered
          .filter((p: any) => !partialPlanMap.has(p.id))
          .map((p: any) => p.tenCongDoan || p.id)
          .join(", ");
        const totalPartialDat = partialPlans.reduce((s: number, x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => s + x.summary.slDat, 0);
        toast.success(
          `✅ QC đã kiểm xong [${checkedNames}] (${totalPartialDat.toLocaleString("vi-VN")} SP đạt). Đang chờ [${waitingNames}] về để kiểm tiếp & ghép Bộ!`,
          { duration: 6000 }
        );
        return true;
      }
    }

    const plans = mayPCs.map((pc: any) => ({
      pc,
      summary: tongHopChuyenKhauTheoMau(lcTarget, pc),
    }));

    const invalid = plans.find((x: { pc: any; summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => !x.summary.ok);
    if (invalid) {
      toast.error(invalid.summary.loi || `Chưa đủ dữ liệu cho "${invalid.pc.tenCongDoan}".`, { duration: 6000 });
      return false;
    }

    if (!forceRecordDefect) {
      const missingList = plans.filter((x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => !x.summary.daNhapDuMau);
      if (missingList.length > 0) {
        const names = missingList.map((x: { pc: any; summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => `${x.pc.tenCongDoan} (${x.summary.mauChuaNhap.join(", ")})`).join("; ");
        const okConfirm = window.confirm(`Còn màu chưa nhập ở: ${names}. Nếu chuyển khâu ngay, phần chưa nhập sẽ tính là LỖI. Anh có chắc muốn chuyển khâu không?`);
        if (!okConfirm) return false;
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    const planMap = new Map(plans.map((x: { pc: any; summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => [x.pc.id, x.summary]));

    const mayUpdatedPhanCong = (lcTarget.phanCong || []).map((p: any) => {
      const sum = planMap.get(p.id) as ReturnType<typeof tongHopChuyenKhauTheoMau> | undefined;
      if (!sum) return p;
      const lichSuCu: LichSuQCItem[] = p.lichSuQC || [];
      const newHistory: LichSuQCItem[] = [...lichSuCu, {
        lan: lichSuCu.length + 1,
        ngay: today,
        slDat: sum.slDat,
        slLoi: sum.slLoi,
        nguoiKiem: user?.name || user?.email || undefined,
        ketQua: "hoan_tat",
        ghiChu: "QC kiểm tra & chuyển khâu",
      }];
      const donGia = Number(p.donGia) || 0;
      const thanhTien = sum.slDat * donGia;
      return {
        ...p,
        trangThaiCD: "hoan_thanh" as const,
        soLuongHoanThanh: sum.slDat,
        soLuongDatCuoi: sum.slDat,
        soLuongLoi: sum.slLoi,
        soLuongPhePham: sum.slLoi,
        chiTietMau: sum.chiTietMauDayDu,
        lichSuQC: newHistory,
        thanhTien,
        conLai: thanhTien - (Number(p.daThanhToan) || 0),
        ngayHoanThanh: p.ngayHoanThanh || today,
      };
    });

    const qcPC = mayUpdatedPhanCong.find((p: any) => isQCStage(p));
    let nextDsMau: MauVai[] = (lcTarget.dsMau || []) as MauVai[];
    let qcDat = 0;
    let qcLoi = 0;
    let finalPhanCong = mayUpdatedPhanCong;

    if (qcPC) {
      if (isBo) {
        const lcWithMay: LenhCat = { ...lcTarget, phanCong: mayUpdatedPhanCong };
        const { perMau, chuaSanSang, tongGhep, sanSang } = tinhGhepBoLenhCat(lcWithMay);
        if (!sanSang) {
          toast.error(`Chưa thể Ghép Bộ: màu ${chuaSanSang.join(", ")} chưa đủ dữ liệu Áo & Quần.`);
          return false;
        }
        nextDsMau = nextDsMau.map((mau, idx) => {
          const found = perMau.find((x) => x.mauIdx === idx);
          if (!found) return mau;
          return {
            ...mau,
            tyLeSizeChiTiet: { ...(mau.tyLeSizeChiTiet || {}), [qcPC.id]: found.ket.ghepSizes },
            aoDuTheoSize: found.ket.aoDuSizes,
            quanDuTheoSize: found.ket.quanDuSizes,
          };
        });
        qcDat = tongGhep;
        const mayMinDat = Math.min(...plans.map((x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => x.summary.slDat));
        const mayMaxLoi = Math.max(...plans.map((x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => x.summary.slLoi));
        qcLoi = mayMaxLoi + Math.max(0, mayMinDat - tongGhep);
        const chiTietMauQC = perMau.map((x) => {
          const nhanMau = x.ket.tongGhep;
          return {
            mau: x.mau.ten,
            mauIdx: x.mauIdx,
            soLuongNhan: nhanMau,
            soLuongDat: x.ket.tongGhep,
            soLuongLoi: 0,
          };
        });
        finalPhanCong = mayUpdatedPhanCong.map((p: any) =>
          p.id === qcPC.id
            ? {
                ...p,
                trangThaiCD: "hoan_thanh" as const,
                soLuongHoanThanh: qcDat,
                soLuongDatCuoi: qcDat,
                soLuongLoi: qcLoi,
                chiTietMau: chiTietMauQC,
                ngayHoanThanh: today,
                lichSuNhapSL: [...(p.lichSuNhapSL || []), { ngay: today, loai: "qc_dat" as const, soLuong: qcDat, nguoiNhap: user?.name, ghiChu: "QC ghép Bộ & chuyển khâu" }],
              }
            : p
        );
      } else {
        const firstPlan = plans[0].summary;
        const firstMay = plans[0].pc;
        qcDat = firstPlan.slDat;
        qcLoi = firstPlan.slLoi;
        nextDsMau = nextDsMau.map((mau) => {
          const maySizes = mau.tyLeSizeChiTiet?.[firstMay.id] || [];
          return {
            ...mau,
            tyLeSizeChiTiet: { ...(mau.tyLeSizeChiTiet || {}), [qcPC.id]: maySizes },
          };
        });
        const chiTietMauQC = scaleChiTietMauByTarget(firstPlan.chiTietMauDayDu, qcDat, qcLoi, nextDsMau);
        finalPhanCong = mayUpdatedPhanCong.map((p: any) =>
          p.id === qcPC.id
            ? {
                ...p,
                trangThaiCD: "hoan_thanh" as const,
                soLuongHoanThanh: qcDat,
                soLuongDatCuoi: qcDat,
                soLuongLoi: qcLoi,
                chiTietMau: chiTietMauQC,
                ngayHoanThanh: today,
                lichSuNhapSL: [...(p.lichSuNhapSL || []), { ngay: today, loai: "qc_dat" as const, soLuong: qcDat, nguoiNhap: user?.name, ghiChu: "QC kiểm tra & chuyển khâu" }],
              }
            : p
        );
      }
    } else {
      qcDat = Math.min(...plans.map((x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => x.summary.slDat));
      qcLoi = Math.max(...plans.map((x: { summary: ReturnType<typeof tongHopChuyenKhauTheoMau> }) => x.summary.slLoi));
    }

    const finalLcForUi = normalizeBoUiPhanCong({ ...lcTarget, dsMau: nextDsMau, phanCong: finalPhanCong } as LenhCat);
    await suaLenhCat(lcTarget.id, { dsMau: finalLcForUi.dsMau, phanCong: finalLcForUi.phanCong }, user as any);

    for (const p of finalPhanCong) {
      if (p.trangThaiCD === "hoan_thanh" && p.nguoiMa && (Number(p.donGia) || 0) > 0) {
        upsertTuLenhCat({
          lenhCatId: lcTarget.id,
          congDoan: p.tenCongDoan || "Gia công",
          nguoiMa: p.nguoiMa,
          nguoiTen: p.nguoiTen || "Chưa rõ",
          donGia: p.donGia,
          soLuongGiao: p.soLuongDatCuoi ?? p.soLuongHoanThanh ?? p.soLuong ?? 0,
          ngayGiao: p.ngayNhanViec,
          daThanhToan: p.daThanhToan || 0,
        });
      }
    }

    const updatedOrder: LenhCat = { ...lcTarget, dsMau: nextDsMau, phanCong: finalPhanCong };
    const nextAfterQC = qcPC ? congDoanKeTiep(updatedOrder, qcPC) : congDoanKeTiep(updatedOrder, mayPCs[0]);
    toast.success(
      `✅ QC hoàn tất ${qcDat.toLocaleString("vi-VN")} SP` +
        (qcLoi > 0 ? ` (Lỗi: ${qcLoi.toLocaleString("vi-VN")} SP)` : "") +
        ` → Đã chuyển sang ${nextAfterQC.label}!`
    );
    return true;
  }

  // QC xác nhận ĐẠT cho 1 công đoạn may cụ thể
  async function handleDatPC(lc: any, pc: any) {
    const key = `${lc.id}_${pc.id}`;
    const slDat = slDatInput[key] ?? 0;
    const slLoi = slLoiInput[key] ?? 0;
    if (slDat <= 0 && slLoi <= 0) {
      toast.error("Vui lòng nhập số lượng đạt hoặc lỗi trước khi xác nhận");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const lichSuCu: LichSuQCItem[] = pc.lichSuQC || [];
    const lanKiem = lichSuCu.length + 1;

    // Tổng SL đạt tích lũy = đạt tạm (các lần trả lỗi trước) + đạt lần này
    const slDatTamTruoc = tinhSlDatTam(lichSuCu);
    const slDatTichLuy = slDatTamTruoc + slDat;

    const newLichSuQC: LichSuQCItem[] = [...lichSuCu, {
      lan: lanKiem,
      ngay: today,
      slDat,
      slLoi,
      loaiLoi: slLoi > 0 ? (loaiLoi[key] || undefined) : undefined,
      khauGayLoi: slLoi > 0 ? (khauGayLoi[key] || undefined) : undefined,
      nguoiKiem: user?.name || user?.email || undefined,
      ketQua: "hoan_tat",
      ghiChu: ghiChu[key] || undefined,
    }];

    const mayPCs = lc.phanCong?.filter((p: any) => isMayStage(p)) || [];
    const isBo = laHangBo(lc) || mayPCs.length > 1;
    const qcPC = lc.phanCong?.find((p: any) => isQCStage(p));

    let nextDsMau: MauVai[] | undefined;
    let chiTietMauQC: any[] | undefined;
    if (!isBo && qcPC) {
      nextDsMau = (lc.dsMau || []).map((mau: any) => {
        const maySizes = pc ? mau.tyLeSizeChiTiet?.[pc.id] || [] : [];
        return {
          ...mau,
          tyLeSizeChiTiet: { ...(mau.tyLeSizeChiTiet || {}), [qcPC.id]: maySizes }
        };
      });
      chiTietMauQC = scaleChiTietMauByTarget(pc?.chiTietMau, slDatTichLuy, slLoi, nextDsMau);
    }

    const donGiaMay = Number(pc.donGia) || 0;
    const thanhTienMay = donGiaMay > 0 ? slDatTichLuy * donGiaMay : pc.thanhTien;
    const conLaiMay = donGiaMay > 0 ? (thanhTienMay || 0) - (Number(pc.daThanhToan) || 0) : pc.conLai;

    const nextPhanCong = (lc.phanCong || []).map((p: any) => {
      if (p.id === pc.id) {
        return {
          ...p,
          trangThaiCD: "hoan_thanh" as const,
          soLuongHoanThanh: slDatTichLuy,
          soLuongDatCuoi: slDatTichLuy,
          soLuongLoi: slLoi,
          soLuongPhePham: slLoi,
          thanhTien: thanhTienMay,
          conLai: conLaiMay,
          lichSuQC: newLichSuQC,
          ngayHoanThanh: today,
          lichSuNhapSL: [
            ...(p.lichSuNhapSL || []),
            { ngay: today, nguoiNhap: user?.name, soLuong: slDat, loai: "qc_dat" as const, ghiChu: `QC lần ${lanKiem} – Hoàn tất (tích lũy ${slDatTichLuy} SP → Cộng CN)` },
          ],
        };
      }
      if (!isBo && qcPC && p.id === qcPC.id) {
        return {
          ...p,
          trangThaiCD: "hoan_thanh" as const,
          soLuongHoanThanh: slDatTichLuy,
          soLuongDatCuoi: slDatTichLuy,
          soLuongLoi: slLoi,
          chiTietMau: chiTietMauQC,
          ngayHoanThanh: today,
        };
      }
      return p;
    });

    const finalLcForUi = normalizeBoUiPhanCong({ ...lc, ...(nextDsMau ? { dsMau: nextDsMau } : {}), phanCong: nextPhanCong } as LenhCat);
    await suaLenhCat(
      lc.id,
      {
        ...(nextDsMau ? { dsMau: finalLcForUi.dsMau } : {}),
        phanCong: finalLcForUi.phanCong,
      },
      user as any
    );

    if (pc.nguoiMa) {
      upsertTuLenhCat({
        lenhCatId: lc.id,
        congDoan: pc.tenCongDoan || "Gia công",
        nguoiMa: pc.nguoiMa,
        nguoiTen: pc.nguoiTen || "Chưa rõ",
        donGia: pc.donGia || 0,
        soLuongGiao: slDatTichLuy,
        ngayGiao: pc.ngayNhanViec,
        daThanhToan: pc.daThanhToan || 0,
      });
    }

    toast.success(`✅ QC Hoàn Tất: ${pc.tenCongDoan} – ${slDatTichLuy} SP đạt → Cộng vào Công Nợ${slLoi > 0 ? ` · ${slLoi} SP phế phẩm` : ""}`);

    // Reset input
    setSlDatInput(p => ({ ...p, [key]: 0 }));
    setSlLoiInput(p => ({ ...p, [key]: 0 }));
  }

  // QC trả lỗi về Tổ May
  function handleTraLoiPC(lc: any, pc: any) {
    const key = `${lc.id}_${pc.id}`;
    const slDat = slDatInput[key] ?? 0;
    const slLoi = slLoiInput[key] ?? 0;
    if (slLoi <= 0) {
      toast.error("Cần nhập số lượng lỗi mới có thể trả về Tổ May");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const lichSuCu: LichSuQCItem[] = pc.lichSuQC || [];
    const lanKiem = lichSuCu.length + 1;

    const newLichSuQC: LichSuQCItem[] = [...lichSuCu, {
      lan: lanKiem,
      ngay: today,
      slDat,
      slLoi,
      loaiLoi: loaiLoi[key] || undefined,
      khauGayLoi: khauGayLoi[key] || undefined,
      nguoiKiem: user?.name || user?.email || undefined,
      ketQua: "tra_lai",
      ghiChu: ghiChu[key] || undefined,
    }];

    capNhatCongDoan(lc.id, pc.id, {
      trangThaiCD: "co_loi",
      soLuongLoi: slLoi,
      lyDoLoi: `[${khauGayLoi[key] || "?"}] ${loaiLoi[key] || ""} ${ghiChu[key] || ""}`.trim(),
      lichSuQC: newLichSuQC,
      lichSuNhapSL: [
        ...(slDat > 0 ? [{ ngay: today, nguoiNhap: user?.name, soLuong: slDat, loai: "qc_dat" as const, ghiChu: `QC lần ${lanKiem} – Đạt tạm (chờ sửa lỗi xong mới cộng CN)` }] : []),
        { ngay: today, nguoiNhap: user?.name, soLuong: slLoi, loai: "tra_loi" as const, ghiChu: `QC lần ${lanKiem} – Trả lỗi về ${khauGayLoi[key] || "Tổ May"}` },
      ],
    } as any);

    const msg = slDat > 0
      ? `⚠️ Trả lỗi: ${slLoi} SP lỗi → Tổ May sửa · ${slDat} SP đạt tạm (chờ hoàn tất mới cộng CN)`
      : `⚠️ Trả lỗi: ${slLoi} SP lỗi → Tổ May sửa`;
    toast.warning(msg);
    setSlDatInput(p => ({ ...p, [key]: 0 }));
    setSlLoiInput(p => ({ ...p, [key]: 0 }));
  }

  // Phạt lỗi quá 3 ngày
  function handlePhatQuaHan(lc: any, pc: any, lastLichSu: LichSuQCItem) {
    const confirmPhat = confirm(`Lỗi từ khâu ${lastLichSu.khauGayLoi || "Tổ May"} đã ngâm quá 3 ngày.\nBạn có muốn tự động HỦY số lượng lỗi này (${lastLichSu.slLoi} SP) và tạo lệnh Trừ tiền vào Công Nợ không?`);
    if (confirmPhat) {
      const today = new Date().toISOString().slice(0, 10);
      const lichSuCu: LichSuQCItem[] = pc.lichSuQC || [];
      const idx = lichSuCu.findIndex(l => l.lan === lastLichSu.lan);
      
      const newLichSuQC = [...lichSuCu];
      if (idx >= 0) {
         newLichSuQC[idx] = { ...newLichSuQC[idx], daPhatQuaHan: true, ghiChu: (newLichSuQC[idx].ghiChu || "") + " [Đã phạt/Hủy hàng]" };
      }

      // Đóng lỗi, ko mong chờ nhận lại nữa -> trừ soLuongLoi
      capNhatCongDoan(lc.id, pc.id, {
        soLuongLoi: 0, // Không còn chờ xử lý lỗi nữa
        lichSuQC: newLichSuQC,
      } as any);

      // Tạo giao dịch phạt
      themPhanCong({
        lenhCatId: lc.id,
        congDoan: `Phạt hủy hàng lỗi quá 3 ngày`,
        nguoiMa: pc.nguoiMa || "CHUA_RO",
        nguoiTen: pc.nguoiTen || lastLichSu.khauGayLoi || "Tổ May",
        donGia: pc.donGia || 30000, // Lấy giá gia công hoặc mặc định
        soLuongGiao: -lastLichSu.slLoi,
        ngayGiao: today,
      } as any);

      toast.success(`Đã hủy ${lastLichSu.slLoi} hàng lỗi quá hạn và tạo lệnh trừ tiền.`);
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
              <ShieldCheck className="w-7 h-7 text-emerald-600" /> QC – Kiểm tra chất lượng
            </h1>
            <p className="text-sm font-bold text-slate-600 mt-1">
              {lcPendingQC.length} lô chờ kiểm · {tongSPChoKiem.toLocaleString()} SP
            </p>
          </div>
          <StageQrScanButton scope="qc" label="Quét QR QC" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "Chờ kiểm", value: lcPendingQC.length, color: "text-amber-700", bg: "bg-white/80", icon: ClipboardCheck },
            { label: "SP cần kiểm", value: tongSPChoKiem, color: "text-slate-800", bg: "bg-white/80", icon: ShieldCheck },
            { label: "Đạt hôm nay", value: tongDatHomNay, color: "text-emerald-700", bg: "bg-emerald-50/80", icon: CheckCircle2 },
            { label: "Trả lại hôm nay", value: tongTraLaiHomNay, color: "text-rose-700", bg: "bg-rose-50/80", icon: XCircle },
            { label: "SP Đạt Tạm", value: tongDatTam, color: "text-amber-700", bg: tongDatTam > 0 ? "bg-amber-100 border-amber-300" : "bg-white/80", icon: RotateCcw },
          ].map(k => (
            <div key={k.label} className={`${k.bg} backdrop-blur-sm rounded-2xl border border-white p-4 shadow-sm transition hover:scale-[1.02]`}>
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
                <k.icon className="w-3.5 h-3.5" /> {k.label}
              </div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.value.toLocaleString()}</div>
            </div>
          ))}
        </div>

        {/* Banner cảnh báo nếu có SL Đạt Tạm */}
        {tongDatTam > 0 && (
          <div className="flex items-start gap-3 px-4 py-3 bg-amber-50 border border-amber-300 rounded-2xl text-amber-800">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
            <div className="text-xs font-bold leading-relaxed">
              <span className="text-amber-700 text-sm">⏸ {tongDatTam} SP đạt tạm</span> đang chờ vòng sửa lỗi kết thúc.{" "}
              Các SP này <span className="underline">chưa được tính vào Công Nợ</span> — sẽ tự động cộng khi QC bấm "Hoàn tất" lần cuối.
            </div>
          </div>
        )}
      </div>

      <StageWorkList
        data={lcChoQC}
        stage="qc"
        stageKeyword="qc"
        getStagePC={(lc) => lc.phanCong?.find((p: any) => isQCStage(p))}
        getTransferCheckPCs={(lc) => getMayPC(lc)}
        onColorClick={(lc, mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
        onActionClick={(lc) => setViewDetailId(lc.id)}
        onTransferStageClick={(lc) => { void handleQCChuyenKhau(lc, false); }}
        emptyMessage="Chưa có lô nào cần kiểm tra QC"
        renderCard={(lc) => {

            const mayPCs = getMayPC(lc);
            const qcPC = lc.phanCong?.find((p: any) => isQCStage(p));
            return (
              <LenhCatCardV2 
                key={lc.id} 
                lc={lc}
                onColorClick={(mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
                onXemChiTiet={() => setViewDetailId(lc.id)}
                renderStatus={<BoWaitingReminderButton lc={lc} stage="qc" />}
                bangChungSlot={
                  (() => {
                    if (!qcPC || (!qcPC.bangChungURLs?.length && !qcPC.chuKy)) return null;
                    return (
                      <div>
                        <div className="flex items-center gap-2 mb-4">
                          <span className="w-1.5 h-4 bg-blue-500 rounded-full"></span>
                          <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Bằng chứng & Chữ ký</span>
                        </div>
                        <div className="flex flex-wrap justify-center sm:justify-start gap-4 sm:gap-5">
                          {qcPC.bangChungURLs?.map((url: string, i: number) => (
                            <div key={`img-${i}`} className="flex flex-col w-[150px] sm:w-[140px] group cursor-pointer" onClick={() => window.open(url, '_blank')}>
                              <div className="w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-sm border border-slate-200/60 group-hover:border-sky-300 group-hover:shadow-md transition-all duration-300 bg-white relative">
                                <img src={url} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-3.5 py-1 rounded-full shadow-sm font-black text-slate-800 text-[10px] border border-white whitespace-nowrap z-20 transition-all group-hover:-translate-y-1 group-hover:shadow-md">
                                  Ảnh QC
                                </div>
                              </div>
                            </div>
                          ))}
                          {qcPC.chuKy && (
                            <div key={`chuKy-qc`} className="flex flex-col w-[150px] sm:w-[140px] group cursor-pointer" onClick={() => window.open(qcPC.chuKy, '_blank')}>
                              <div className="w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-sm border border-slate-200/60 border-dashed group-hover:border-sky-300 group-hover:shadow-md transition-all duration-300 bg-slate-50 relative p-4 flex flex-col items-center justify-center">
                                <img src={qcPC.chuKy} className="w-full object-contain mix-blend-multiply group-hover:scale-110 transition-transform duration-700" />
                                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-3.5 py-1 rounded-full shadow-sm font-black text-slate-800 text-[10px] border border-white whitespace-nowrap z-20 transition-all group-hover:-translate-y-1 group-hover:shadow-md">
                                  Chữ ký ({qcPC.nguoiTen || qcPC.nguoiMa || "QC"})
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()
                }
              >
                <div className="space-y-5">
                  <div className="flex items-center gap-2 mb-4">
                    <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến độ chi tiết</span>
                  </div>
                  {mayPCs.map((pc: any) => {
                    const key = `${lc.id}_${pc.id}`;
                    const tt = (pc.trangThaiCD as TrangThaiCongDoan) || "cho_giao";
                    const style = TRANG_THAI_CD_STYLE[tt] || TRANG_THAI_CD_STYLE["cho_giao"];
                    const lichSuQC: LichSuQCItem[] = pc.lichSuQC || [];
                    const lanKiemTiepTheo = lichSuQC.length + 1;

                    // SL đạt tạm = tổng slDat từ các lần tra_lai
                    const slDatTam = tinhSlDatTam(lichSuQC);
                    const isTraLai = tt === "co_loi";
                    const isHoanThanh = tt === "hoan_thanh";
                    const tongSLCongDoan = pc.soLuong || lc.tongSL || 0;
                    const slConLaiCanKiem = (pc.soLuongLoi || tongSLCongDoan) - slDatTam;
                    const pctDat = tongSLCongDoan > 0 ? Math.min(100, Math.round((slDatTam / tongSLCongDoan) * 100)) : 0;

                    return (
                      <div key={pc.id} className={`rounded-xl border ${isTraLai ? "border-rose-300 bg-rose-50/30" : isHoanThanh ? "border-emerald-300 bg-emerald-50/30 opacity-80" : "border-slate-200 bg-white"} overflow-hidden shadow-sm`}>
                        {/* Khâu Header */}
                        <div className={`px-4 py-3 flex items-center justify-between ${isTraLai ? "bg-rose-100/60" : isHoanThanh ? "bg-emerald-100/60" : "bg-slate-50"} border-b border-current/10`}>
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1 text-xs px-3 py-1 rounded-full font-bold border ${style.bg} ${style.text} border-current/20`}>
                              <CheckCircle2 className="w-3 h-3" /> {pc.tenCongDoan}: {TRANG_THAI_CD_LABELS[tt]}
                            </span>
                            {isTraLai && (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-rose-600 bg-rose-100 border border-rose-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <RotateCcw className="w-3 h-3" /> Vòng sửa lỗi #{lanKiemTiepTheo - 1}
                                </span>
                                {(() => {
                                  const now = new Date().getTime();
                                  const lastLichSu = lichSuQC.length > 0 ? lichSuQC[lichSuQC.length - 1] : null;
                                  if (lastLichSu && lastLichSu.ketQua === "tra_lai" && !lastLichSu.daPhatQuaHan) {
                                    const days = (now - new Date(lastLichSu.ngay).getTime()) / (1000 * 3600 * 24);
                                    if (days >= 3) {
                                      return (
                                        <button
                                          onClick={() => handlePhatQuaHan(lc, pc, lastLichSu)}
                                          className="text-[10px] font-black bg-rose-600 hover:bg-rose-700 text-white px-2 py-0.5 rounded-md shadow-sm transition-all animate-pulse"
                                        >
                                          ⚠️ PHẠT LỖI QUÁ HẠN 3 NGÀY
                                        </button>
                                      );
                                    }
                                  }
                                  return null;
                                })()}
                              </div>
                            )}
                          </div>
                          {pc.nguoiTen && <span className="text-xs text-slate-500 font-bold">{pc.nguoiTen}</span>}
                        </div>

                        <div className="p-4 space-y-4">
                          {isHoanThanh ? (
                            <div className="text-center py-6 flex flex-col items-center justify-center space-y-3 relative">
                              <CheckCircle2 className="w-12 h-12 text-emerald-500" />
                              <div>
                                <div className="font-black text-emerald-700 text-lg">Đã kiểm tra đạt!</div>
                                <div className="font-bold text-emerald-600">Tổng đạt: {pc.soLuongHoanThanh} SP</div>
                              </div>
                              <button
                                onClick={() => {
                                  capNhatCongDoan(lc.id, pc.id, { 
                                    trangThaiCD: "cho_qc",
                                    // Reset soLuongHoanThanh and soLuongDatCuoi so it can be re-entered
                                    soLuongHoanThanh: slDatTam,
                                    soLuongDatCuoi: slDatTam
                                  } as any);
                                  toast.info("Đã mở lại khâu QC. Bạn có thể nhập lại số lượng Đạt/Lỗi.");
                                }}
                                className="px-4 py-2 bg-white border border-emerald-200 text-emerald-600 font-bold rounded-xl shadow-sm hover:bg-emerald-50 active:scale-95 transition-all text-xs flex items-center gap-1.5"
                              >
                                ✏️ Sửa SL
                              </button>
                            </div>
                          ) : (tt === "cho_giao" || tt === "dang_lam") ? (
                            <div className="text-center py-8 flex flex-col items-center justify-center space-y-3">
                              <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mb-1">
                                <Clock className="w-6 h-6 text-slate-400" />
                              </div>
                              <div>
                                <div className="font-black text-slate-600 text-lg">Chờ Tổ May hoàn thành</div>
                                <div className="text-sm font-bold text-slate-500 mt-1">Khâu này chưa được giao qua QC</div>
                              </div>
                            </div>
                          ) : (
                            <>
                              {/* ===== PANEL SL ĐẠT TẠM (nổi bật khi đang co_loi) ===== */}
                              {isTraLai && slDatTam > 0 && (
                                <div className="rounded-xl border-2 border-amber-300 bg-amber-50/60 p-3 space-y-2">
                                  <div className="flex items-center gap-2">
                                    <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
                                    <span className="text-xs font-black text-amber-800 uppercase tracking-wide">SL Đạt Tạm – Chờ hoàn tất</span>
                                  </div>
                                  <div className="grid grid-cols-3 gap-2 text-center">
                                    <div className="bg-amber-100 rounded-lg py-2 px-1">
                                      <div className="text-[10px] font-bold text-amber-600 uppercase">Đạt Tạm</div>
                                      <div className="text-xl font-black text-amber-700">{slDatTam}</div>
                                    </div>
                                    <div className="bg-rose-100 rounded-lg py-2 px-1">
                                      <div className="text-[10px] font-bold text-rose-600 uppercase">Đang Sửa</div>
                                      <div className="text-xl font-black text-rose-700">{pc.soLuongLoi || 0}</div>
                                    </div>
                                    <div className="bg-slate-100 rounded-lg py-2 px-1">
                                      <div className="text-[10px] font-bold text-slate-500 uppercase">Tổng LC</div>
                                      <div className="text-xl font-black text-slate-700">{tongSLCongDoan}</div>
                                    </div>
                                  </div>
                                  {/* Progress bar */}
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-[10px] font-bold text-amber-700">
                                      <span>Tiến độ đạt: {slDatTam}/{tongSLCongDoan} SP ({pctDat}%)</span>
                                      <span className="text-rose-600">Còn {pc.soLuongLoi || 0} SP sửa</span>
                                    </div>
                                    <div className="h-2.5 bg-slate-200 rounded-full overflow-hidden">
                                      <div
                                        className="h-full bg-gradient-to-r from-amber-400 to-amber-500 rounded-full transition-all"
                                        style={{ width: `${pctDat}%` }}
                                      />
                                    </div>
                                  </div>
                                  <p className="text-[10px] text-amber-700 bg-amber-100 rounded-lg px-2 py-1.5 font-bold flex items-center gap-1.5">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    {slDatTam} SP đạt tạm <span className="text-amber-900 underline">chưa tính vào Công Nợ</span> — sẽ cộng khi QC bấm "Hoàn tất" lần cuối.
                                  </p>
                                </div>
                              )}

                              {/* Thông tin tích lũy (khi có lịch sử nhưng KHÔNG phải đang co_loi có slDatTam) */}
                              {lichSuQC.length > 0 && !(isTraLai && slDatTam > 0) && (
                                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 grid grid-cols-3 gap-3 text-center text-sm">
                                  <div>
                                    <div className="text-[10px] font-bold text-slate-500 uppercase">Đạt lần trước</div>
                                    <div className="font-black text-emerald-600 text-lg">
                                      {lichSuQC.reduce((s: number, h: LichSuQCItem) => s + (h.ketQua !== "tra_lai" ? h.slDat : 0), 0)}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold text-slate-500 uppercase">Còn cần kiểm</div>
                                    <div className="font-black text-amber-600 text-lg">{Math.max(0, slConLaiCanKiem)}</div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold text-slate-500 uppercase">Lần kiểm</div>
                                    <div className="font-black text-slate-800 text-lg">#{lanKiemTiepTheo}</div>
                                  </div>
                                </div>
                              )}

                              {/* Nhập SL lần này */}
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="text-xs font-bold text-emerald-700 mb-1.5 block">
                                    ✅ SL Đạt lần này
                                    {isTraLai && slDatTam > 0 && (
                                      <span className="ml-1 text-amber-600 font-normal">(cộng vào {slDatTam} đạt tạm)</span>
                                    )}
                                  </label>
                                  <input
                                    type="number" min="0"
                                    value={slDatInput[key] || ""}
                                    onChange={e => setSlDatInput(p => ({ ...p, [key]: Number(e.target.value) }))}
                                    onFocus={e => e.target.select()}
                                    className="w-full px-3 py-2.5 border-2 border-emerald-300 rounded-lg text-center text-lg font-black text-emerald-700 focus:outline-none focus:border-emerald-500 bg-emerald-50"
                                    placeholder="0"
                                  />
                                </div>
                                <div>
                                  <label className="text-xs font-bold text-rose-700 mb-1.5 block">❌ SL Lỗi lần này</label>
                                  <input
                                    type="number" min="0"
                                    value={slLoiInput[key] || ""}
                                    onChange={e => setSlLoiInput(p => ({ ...p, [key]: Number(e.target.value) }))}
                                    onFocus={e => e.target.select()}
                                    className="w-full px-3 py-2.5 border-2 border-rose-300 rounded-lg text-center text-lg font-black text-rose-700 focus:outline-none focus:border-rose-500 bg-rose-50"
                                    placeholder="0"
                                  />
                                </div>
                              </div>

                              {/* Preview tổng cộng vào Công Nợ khi nhập */}
                              {isTraLai && slDatTam > 0 && (slDatInput[key] || 0) > 0 && (
                                <div className="text-xs text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-2">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  Nếu hoàn tất ngay: Công Nợ sẽ cộng{" "}
                                  <span className="text-base font-black">{slDatTam + (slDatInput[key] || 0)} SP</span>
                                </div>
                              )}

                              {/* Loại lỗi (hiện khi có SL lỗi) */}
                              {(slLoiInput[key] || 0) > 0 && (
                                <div className="grid grid-cols-2 gap-3 p-3 bg-rose-50 rounded-lg border border-rose-200">
                                  <div>
                                    <div className="text-xs font-bold text-rose-700 mb-1">Loại lỗi</div>
                                    <select value={loaiLoi[key] ?? ""} onChange={e => setLoaiLoi(p => ({ ...p, [key]: e.target.value }))}
                                      className="w-full px-2 py-1.5 border border-rose-300 rounded-lg text-xs font-bold focus:outline-none bg-white">
                                      <option value="">-- Chọn loại lỗi --</option>
                                      {LOAI_LOI_OPTIONS.map(l => <option key={l} value={l}>{l}</option>)}
                                    </select>
                                  </div>
                                  <div>
                                    <div className="text-xs font-bold text-rose-700 mb-1">Khâu gây lỗi</div>
                                    <select value={khauGayLoi[key] ?? ""} onChange={e => setKhauGayLoi(p => ({ ...p, [key]: e.target.value }))}
                                      className="w-full px-2 py-1.5 border border-rose-300 rounded-lg text-xs font-bold focus:outline-none bg-white">
                                      <option value="">-- Bắt đền tổ nào? --</option>
                                      {KHAU_GAY_LOI_OPTIONS.map(l => <option key={l} value={l}>{l}</option>)}
                                    </select>
                                  </div>
                                  <div className="col-span-2">
                                    <input type="text" value={ghiChu[key] ?? ""}
                                      onChange={e => setGhiChu(p => ({ ...p, [key]: e.target.value }))}
                                      placeholder="Ghi chú chi tiết lỗi..."
                                      className="w-full px-2 py-1.5 border border-rose-300 rounded-lg text-xs focus:outline-none bg-white" />
                                  </div>
                                </div>
                              )}

                              {/* Action buttons */}
                              <div className="flex gap-3">
                                <button onClick={() => handleDatPC(lc, pc)}
                                  className="flex-1 px-3 py-2.5 rounded-xl bg-emerald-500 text-white font-bold text-sm hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-200">
                                  <CheckCircle2 className="w-4 h-4" />
                                  QC Đạt – Hoàn tất
                                </button>
                                <button onClick={() => handleTraLoiPC(lc, pc)}
                                  disabled={(slLoiInput[key] || 0) <= 0}
                                  className="flex-1 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-600 font-bold text-sm hover:bg-rose-100 flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                                  <XCircle className="w-4 h-4" /> Trả lỗi → Tổ May
                                </button>
                              </div>
                            </>
                          )}

                          {/* Lịch sử các lần kiểm */}
                          {lichSuQC.length > 0 && (
                            <div>
                              <button onClick={() => setShowHistory(p => ({ ...p, [key]: !p[key] }))}
                                className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-700 transition-colors">
                                <History className="w-3.5 h-3.5" />
                                Lịch sử {lichSuQC.length} lần kiểm {showHistory[key] ? "▲" : "▼"}
                              </button>
                              {showHistory[key] && (
                                <div className="mt-2 space-y-1.5">
                                  {lichSuQC.map((h: LichSuQCItem, idx: number) => (
                                    <div key={idx} className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs border ${h.ketQua === "tra_lai" ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200"}`}>
                                      <div className="flex items-center gap-2">
                                        <span className="font-black text-slate-600">Lần {h.lan}</span>
                                        <span className="text-slate-400">{h.ngay}</span>
                                        {h.nguoiKiem && <span className="text-slate-500">({h.nguoiKiem})</span>}
                                        {h.khauGayLoi && <span className="text-rose-500 text-[10px] font-bold">↩ {h.khauGayLoi}</span>}
                                      </div>
                                      <div className="flex items-center gap-3">
                                        {h.slDat > 0 && (
                                          <span className={`font-bold ${h.ketQua === "tra_lai" ? "text-amber-600" : "text-emerald-700"}`}>
                                            {h.ketQua === "tra_lai" ? `⏸ ${h.slDat} đạt tạm` : `✅ ${h.slDat} đạt`}
                                          </span>
                                        )}
                                        {h.slLoi > 0 && <span className="font-bold text-rose-600">❌ {h.slLoi} lỗi</span>}
                                        <span className={`font-black px-2 py-0.5 rounded-full border text-[10px] ${
                                          h.ketQua === "tra_lai"
                                            ? "bg-amber-100 border-amber-300 text-amber-700"
                                            : "bg-emerald-100 border-emerald-300 text-emerald-700"
                                        }`}>
                                          {h.ketQua === "tra_lai" ? "Trả lại" : "Hoàn tất"}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  
                  {(() => {
                    const allMayDone = mayPCs.length > 0 && mayPCs.every((pc: any) => pc.trangThaiCD === "hoan_thanh");
                    const isBo = laHangBo(lc) || mayPCs.length > 1;
                    const missingMayPCs = mayPCs.filter((pc: any) => pc.trangThaiCD !== "hoan_thanh");
                    const hasAnyDelivered = mayPCs.some((pc: any) => pc.trangThaiCD === "cho_qc" || pc.trangThaiCD === "hoan_thanh");

                    if (isBo && (mayPCs.length < 2 || missingMayPCs.length > 0) && hasAnyDelivered) {
                      const missingText = missingMayPCs.map((p: any) => p.tenCongDoan || p.id).join(", ");
                      return (
                        <div className="mt-6 bg-amber-50 border border-amber-200 rounded-xl p-6 text-center space-y-3">
                          <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
                          <div className="text-amber-800 font-black text-lg">
                            ⚠️ Đang chờ đủ Bộ Áo + Quần!
                          </div>
                          <p className="text-sm text-amber-700 font-bold max-w-md mx-auto leading-relaxed">
                            Lệnh cắt này là <b>hàng Bộ</b>. Phần chưa hoàn tất QC / chưa giao về:{" "}
                            <b>{missingText || "Thành phần còn lại"}</b>.
                            <br />Chưa thể chuyển tiếp sang <b>Khuy nút</b> cho tới khi đủ cả Áo lẫn Quần và ghép bộ xong!
                          </p>
                          <div className="flex justify-center pt-1">
                            <BoWaitingReminderButton lc={lc} stage="qc" />
                          </div>
                        </div>
                      );
                    }

                    if (allMayDone && isBo) {
                      const { perMau, chuaSanSang, tongGhep, sanSang, idAo, idQuan } = tinhGhepBoLenhCat(lc);

                      if (!sanSang) {
                        return (
                          <div className="mt-6 bg-amber-50 border border-amber-200 rounded-xl p-6 space-y-3">
                            <div className="flex items-center gap-2 justify-center text-amber-800 font-black text-lg">
                              <AlertTriangle className="w-6 h-6" /> Chưa đủ dữ liệu để Ghép Bộ theo size
                            </div>
                            <p className="text-sm text-amber-700 font-bold text-center max-w-md mx-auto leading-relaxed">
                              Cần nhập SL đạt theo từng size cho <b>cả Áo và Quần</b> của các màu sau — bấm vào từng màu ở khung ảnh phía trên để nhập:
                            </p>
                            <div className="flex flex-wrap gap-2 justify-center">
                              {chuaSanSang.map((ten) => (
                                <span key={ten} className="text-xs font-black px-3 py-1 rounded-full bg-amber-200 text-amber-800">{ten}</span>
                              ))}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div className="mt-6 bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-4">
                          <div className="text-emerald-700 font-black text-lg text-center">👕👖 Đã đủ dữ liệu — Ghép Bộ theo Size</div>
                          <div className="space-y-3">
                            {perMau.map(({ mau, ket }) => (
                              <div key={mau.ten} className="bg-white rounded-lg border border-emerald-200 overflow-hidden">
                                <div className="px-3 py-1.5 bg-emerald-100/60 text-xs font-black text-emerald-800">{mau.ten} · Ghép được {ket.tongGhep}</div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="text-slate-500 text-[10px] uppercase">
                                        <th className="text-left px-3 py-1">Size</th>
                                        <th className="text-right px-2 py-1">Áo đạt</th>
                                        <th className="text-right px-2 py-1">Quần đạt</th>
                                        <th className="text-right px-2 py-1">Ghép được</th>
                                        <th className="text-right px-2 py-1">Áo dư</th>
                                        <th className="text-right px-3 py-1">Quần dư</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {ket.ghepSizes.map((g) => {
                                        const ao = (mau.tyLeSizeChiTiet?.[idAo] || mau.tyLeSizeChiTiet?.["cat"] || []).find((s) => s.size === g.size)?.sl || 0;
                                        const quan = (mau.tyLeSizeChiTiet?.[idQuan] || mau.tyLeSizeChiTiet?.["cat"] || []).find((s) => s.size === g.size)?.sl || 0;
                                        const aoDu = ket.aoDuSizes.find((s) => s.size === g.size)?.sl || 0;
                                        const quanDu = ket.quanDuSizes.find((s) => s.size === g.size)?.sl || 0;
                                        return (
                                          <tr key={g.size} className="border-t border-slate-100">
                                            <td className="px-3 py-1 font-bold">{g.size}</td>
                                            <td className="text-right px-2 py-1">{ao}</td>
                                            <td className="text-right px-2 py-1">{quan}</td>
                                            <td className="text-right px-2 py-1 font-black text-emerald-700">{g.sl}</td>
                                            <td className={`text-right px-2 py-1 ${aoDu > 0 ? "text-amber-600 font-bold" : "text-slate-300"}`}>{aoDu || "–"}</td>
                                            <td className={`text-right px-3 py-1 ${quanDu > 0 ? "text-amber-600 font-bold" : "text-slate-300"}`}>{quanDu || "–"}</td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            ))}
                          </div>
                          {(perMau.some((x) => x.ket.aoDuSizes.length > 0 || x.ket.quanDuSizes.length > 0)) && (
                            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 text-center font-bold">
                              ⚠️ Có size dư 1 bên (Áo hoặc Quần) chưa ghép được thành Bộ — số dư này KHÔNG được tính vào {tongGhep} bộ ghép, cần kiểm tra lại tổ May.
                            </p>
                          )}
                          <div className="text-center">
                            {(() => {
                              const qc = lc.phanCong?.find((p: any) => isQCStage(p));
                              const nextAfterQC = qc ? congDoanKeTiep(lc, qc) : null;
                              if (qc?.trangThaiCD === "hoan_thanh") {
                                return (
                                  <button
                                    disabled
                                    className="inline-flex items-center gap-2 px-6 py-3 bg-slate-100 text-emerald-700 border-2 border-emerald-500 font-black rounded-xl shadow-sm opacity-80 cursor-not-allowed"
                                  >
                                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                    Đã chuyển khâu ({tongGhep} Bộ)
                                  </button>
                                );
                              }
                              return (
                                <button
                                  onClick={() => {
                                    if (qc && (qc.bangChungURLs?.length > 0 || qc.chuKy)) {
                                      handleHoanTatQC(lc, qc.bangChungURLs, qc.chuKy);
                                    } else {
                                      setUploadModal({ lc, pc: qc });
                                    }
                                  }}
                                  className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-sm transition-transform active:scale-95"
                                >
                                  <Package className="w-5 h-5" />
                                  Xác nhận Ghép {tongGhep} Bộ → {nextAfterQC?.label || "Khâu tiếp theo"}
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      );
                    }

                    if (allMayDone) {
                      const qc = lc.phanCong?.find((p: any) => isQCStage(p));
                      const nextAfterQC = qc ? congDoanKeTiep(lc, qc) : null;
                      const isQCDone = qc?.trangThaiCD === "hoan_thanh";
                      return (
                        <div className="mt-6 bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center space-y-4">
                          <div className="text-emerald-700 font-black text-lg">✅ Đã kiểm tra hoàn tất!</div>
                          <p className="text-sm text-emerald-600 font-bold max-w-sm mx-auto leading-relaxed">
                            {isQCDone ? `Lệnh cắt này đã được QC duyệt và đẩy sang ${nextAfterQC?.label || "khâu tiếp theo"}.` : `QC đã hoàn tất cho lệnh cắt này. Bấm xác nhận để gửi sang ${nextAfterQC?.label || "khâu tiếp theo"}.`}
                          </p>
                          {isQCDone ? (
                            <button
                              disabled
                              className="inline-flex items-center gap-2 px-6 py-3 bg-slate-100 text-emerald-700 border-2 border-emerald-500 font-black rounded-xl shadow-sm opacity-80 cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                              Đã chuyển khâu thành công
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                if (qc && (qc.bangChungURLs?.length > 0 || qc.chuKy)) {
                                  handleHoanTatQC(lc, qc.bangChungURLs, qc.chuKy);
                                } else {
                                  setUploadModal({ lc, pc: qc });
                                }
                              }}
                              className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-sm transition-transform active:scale-95"
                            >
                              <Package className="w-5 h-5" />
                              Chốt QC → {nextAfterQC?.label || "Khâu tiếp theo"}
                            </button>
                          )}
                        </div>
                      );
                    }
                    return null;
                  })()}
                </div>
              </LenhCatCardV2>
            );
        }}
      />
      
{selectedMau && (
        <ChiTietMauHistoryModal
          isOpen={!!selectedMau}
          onClose={() => setSelectedMau(null)}
          lc={selectedMau.lc}
          mau={selectedMau.mau}
          mauIndex={selectedMau.mauIdx >= 0 ? selectedMau.mauIdx : undefined}
          currentPCs={getMayPC(selectedMau.lc).filter((pc: any) => pc.trangThaiCD === "cho_qc" || pc.trangThaiCD === "co_loi" || pc.trangThaiCD === "hoan_thanh")}
          onSave={(pcId, data) => { void handleSaveColorBatch([{ pcId, mauIdx: selectedMau.mauIdx >= 0 ? selectedMau.mauIdx : undefined, data }]); }}
          onSaveBatch={handleSaveColorBatch}
          historyStage="qc"
          transferTargetStagePC={selectedMau.lc.phanCong?.find((p: any) => isQCStage(p))}
          onNextColor={(nextMau, nextIdx) => setSelectedMau(prev => prev ? {
            lc: prev.lc,
            mau: (typeof nextIdx === "number" ? prev.lc.dsMau?.[nextIdx] : undefined) || nextMau,
            mauIdx: nextIdx,
          } : null)}
          onCompleteStage={(updatedLc, forceDefect) => handleQCChuyenKhau(updatedLc, Boolean(forceDefect))}
        />
      )}

      {uploadModal && (
        <UploadBangChungModal
          open={true}
          onClose={() => setUploadModal(null)}
          onConfirm={(urls, signature) => {
            handleHoanTatQC(uploadModal.lc, urls, signature);
            setUploadModal(null);
          }}
          existingUrls={uploadModal?.lc?.qcBangChungURLs}
          existingChuKy={uploadModal?.lc?.qcChuKy}
        />
      )}

      {viewDetailId && (
        <LenhCatModal isOpen editId={viewDetailId} onClose={() => setViewDetailId(null)} />
      )}
    </div>
  );
}
