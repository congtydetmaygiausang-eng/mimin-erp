"use client";

// ============ UI TỔ CẮT (/cong-viec-cat) ============
// Trang dành riêng cho thợ cắt / tổ trưởng cắt
// Xem lệnh cắt được giao, cập nhật trạng thái, xem sơ đồ cắt

import { useStageColorInput } from "@/lib/use-stage-color-input";
import { useState } from "react";
import { Scissors, Package, Calendar, FileText, CheckCircle2, Clock, AlertTriangle, Eye, Ruler, ImageIcon, PenTool } from "lucide-react";
import { toast } from "sonner";
import { useLenhCat, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, type TrangThaiCongDoan, type LenhCat } from "@/lib/data/lenh-cat-store";
import { buildChiTietMauFromSizes, soLuongDatCuaCongDoan } from "@/lib/data/cong-doan-helper";
import { isCuttingStage } from "@/lib/production-stage-order";
import { isLenhCatVisibleInToCat } from "@/lib/to-cat-visibility";
import { prepareStageTransfer } from "@/lib/stage-transition";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { useKho } from "@/lib/data/kho-store";
import { KHO_VAI, KHO_VAT_TU } from "@/lib/data/real-data";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList } from "@/components/ui";
import { LenhCatModal } from "@/components/LenhCatModal";
import { GiaCongModal } from "@/components/modals/GiaCongModal";
import { TyLeSizeModal } from "@/components/modals/TyLeSizeModal";
import { useSession } from "@/components/session-provider";
import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { localActiveAccount } from "@/lib/local-account-store";
import { canAccessStage } from "@/lib/account-access";
import { can } from "@/lib/permissions";

export default function CongViecCatPage() {
  const { dsLenhCat, capNhatCongDoan, capNhatTrangThai, suaLenhCat, xoaLenhCat } = useLenhCat();
  const { themPhanCong } = usePhanCong();
  const { themGiaoDich } = useKho();
  const { user } = useSession();

  const [modalGiaCong, setModalGiaCong] = useState<{ id: string, type: "ao" | "quan" } | null>(null);
  const [modalTyLeMau, setModalTyLeMau] = useState<{ id: string, mauIdx: number } | null>(null);
  const [viewDetailId, setViewDetailId] = useState<string | null>(null);
  const { selectedMau, setSelectedMau, handleSaveColorBatch } = useStageColorInput();

  function getPhanCongCat(lc: any) {
    let pcCat = lc.phanCong?.find((pc: any) => {
      const isCat = pc.id === "cat" || pc.tenCongDoan?.toLowerCase().includes("cắt");
      if (LOCAL_ACCOUNT_MODE) return isCat && canAccessStage(localActiveAccount(), pc, "view", can);
      if (user?.laCongNhan && isCat) {
        if (pc.nguoiMa && pc.nguoiMa !== user.id && pc.nguoiMa !== user.maNV && !pc.nguoiTen?.includes(user.name)) {
          return false;
        }
        return true;
      }
      return isCat;
    });

    if (!pcCat) {
      if (LOCAL_ACCOUNT_MODE) return undefined;
      if (user?.laCongNhan && lc.phuTrachCat && lc.phuTrachCat !== user.id && lc.phuTrachCat !== user.maNV) {
        return undefined;
      }
      pcCat = {
        id: "cat",
        tenCongDoan: "Cắt",
        nguoiMa: lc.phuTrachCat || "",
        trangThaiCD: "cho_giao",
        catChiTiet: { nhanLieu: "cho_lam", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "cho_lam", epKeo: "khong_can" }
      };
    }
    return pcCat;
  }

  // Define filter for this specific stage (used by KPI and StageWorkList)
  const isPhanCongCatAccessible = (pc: any) => {
    const isCat = pc.id === "cat" || pc.tenCongDoan?.toLowerCase().includes("cắt");
    if (LOCAL_ACCOUNT_MODE) return isCat && canAccessStage(localActiveAccount(), pc, "view", can);
    if (user?.laCongNhan && isCat) {
      if (pc.nguoiMa && pc.nguoiMa !== user.id && pc.nguoiMa !== user.maNV && !pc.nguoiTen?.includes(user.name)) {
        return false;
      }
      return true;
    }
    return isCat;
  };

  const lcCoCat = dsLenhCat.filter(lc => {
    if (!isLenhCatVisibleInToCat(lc)) return false;
    const pcCat = lc.phanCong?.find(isPhanCongCatAccessible) || (
      // Fallback for missing pcCat if legacy order
      (LOCAL_ACCOUNT_MODE ? undefined : (user?.laCongNhan && lc.phuTrachCat && lc.phuTrachCat !== user.id && lc.phuTrachCat !== user.maNV) ? undefined : true)
    );
    return pcCat !== undefined;
  });

  const tongSLChuaCat = lcCoCat.reduce((s, lc) => {
    const pc = getPhanCongCat(lc);
    if (!pc || pc.trangThaiCD === "hoan_thanh") return s;
    return s + (lc.tongSL || 0);
  }, 0);

  function handleNhanViec(lc: any) {
    const pc = getPhanCongCat(lc);
    if (!pc) return;
    capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
    capNhatTrangThai(lc.id, "DangCat", null);

    // Tự động xuất kho vải & phụ liệu.
    // Công thức: định mức × SL DỰ KIẾN CỦA TỪNG MÀU × (1 + hao hụt%).
    // KHÔNG dùng lc.tongSL cho mỗi màu - làm vậy lệnh 2 màu sẽ trừ vải gấp đôi,
    // 3 màu gấp ba (mỗi màu trừ theo tổng SL của cả lệnh).
    try {
      const ngay = new Date().toISOString().split("T")[0];
      const nguoiThucHien = user?.name || "Tổ Cắt";
      const round2 = (n: number) => Math.round(n * 100) / 100;

      // 1. Xuất vải
      lc.dsMau?.forEach((mau: any) => {
        const slMau = mau.slDuKien || 0;
        if (!slMau) return;
        const haoHut = mau.haoHut ?? 5; // % hao hụt mặc định 5%

        if (mau.maVai && mau.dinhMuc) {
          const vai = KHO_VAI.find((v) => v.maVT === mau.maVai);
          const soLuong = round2(mau.dinhMuc * slMau * (1 + haoHut / 100));
          const donGia = vai?.donGia || 0;
          themGiaoDich({
            ngay, loai: "XUAT", loaiKho: "vai", maVT: mau.maVai, tenVT: vai?.tenVT || `Vải ${mau.ten}`,
            soLuong,
            donVi: vai?.dvt || "kg", donGia, thanhTien: round2(soLuong * donGia),
            nguonNhap: `Lệnh cắt ${lc.id}`,
            nguoiThucHien, ghiChu: `Xuất tự động LC ${lc.id} - màu ${mau.ten}: ${slMau} SP × ${mau.dinhMuc} + ${haoHut}% hao hụt`
          });
        }
        if (mau.maVaiQuan && mau.dinhMucQuan) {
          const vaiQuan = KHO_VAI.find((v) => v.maVT === mau.maVaiQuan);
          const soLuong = round2(mau.dinhMucQuan * slMau * (1 + haoHut / 100));
          const donGia = vaiQuan?.donGia || 0;
          themGiaoDich({
            ngay, loai: "XUAT", loaiKho: "vai", maVT: mau.maVaiQuan, tenVT: vaiQuan?.tenVT || `Vải Quần ${mau.ten}`,
            soLuong,
            donVi: vaiQuan?.dvt || "kg", donGia, thanhTien: round2(soLuong * donGia),
            nguonNhap: `Lệnh cắt ${lc.id}`,
            nguoiThucHien, ghiChu: `Xuất tự động (Quần) LC ${lc.id} - màu ${mau.ten}: ${slMau} SP × ${mau.dinhMucQuan} + ${haoHut}% hao hụt`
          });
        }
      });

      // 2. Xuất phụ liệu (số lượng đã là tổng cho cả lệnh, không nhân theo màu)
      lc.dsPhuLieu?.forEach((pl: any) => {
        if (pl.maPL && pl.soLuong) {
          const vt = KHO_VAT_TU.find((v) => v.maVT === pl.maPL);
          const donGia = vt?.donGia || pl.donGia || 0;
          themGiaoDich({
            ngay, loai: "XUAT", loaiKho: "phu-lieu", maVT: pl.maPL, tenVT: pl.tenPL,
            soLuong: pl.soLuong,
            donVi: vt?.dvt || pl.dvt || "cái", donGia, thanhTien: round2(pl.soLuong * donGia),
            nguonNhap: `Lệnh cắt ${lc.id}`,
            nguoiThucHien, ghiChu: `Xuất tự động cho LC ${lc.id}`
          });
        }
      });

      toast.success(`✂️ Đã nhận việc và tự động xuất vật tư cho: ${lc.id}`);
    } catch (e) {
      toast.error(`⚠️ Có lỗi khi xuất kho tự động!`);
    }
  }

  async function handleHoanThanh(lc: any, newDsMau?: any[], totalThucTe?: number, bangChungURLs?: string[], chuKy?: string) {
    const pc = getPhanCongCat(lc);
    if (!pc) return;

    const targetLc = newDsMau ? { ...lc, dsMau: newDsMau } : lc;
    const derivedChiTietMau = buildChiTietMauFromSizes(targetLc, pc.id);
    const effectiveChiTietMau = derivedChiTietMau.length > 0 ? derivedChiTietMau : (pc.chiTietMau || []);
    const slFromColors = effectiveChiTietMau.reduce((s: number, m: any) => s + (Number(m?.soLuongDat) || 0), 0);
    const hasCatInOrder = Array.isArray(lc.phanCong) && lc.phanCong.some(isCuttingStage);

    if (newDsMau && typeof totalThucTe === 'number') {
      try {
        const patch: Partial<LenhCat> = { dsMau: newDsMau, tongSLThucTe: totalThucTe };
        if (!hasCatInOrder) {
          patch.phanCong = [{ ...pc, id: pc.id || "cat", tenCongDoan: pc.tenCongDoan || "Cắt", loaiNguoi: pc.loaiNguoi || "noi_bo", nguoiMa: pc.nguoiMa || lc.phuTrachCat || "XUONG_NHA", nguoiTen: pc.nguoiTen || "Xưởng nhà", donGia: pc.donGia || 0, soLuong: totalThucTe, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra", trangThaiCD: "dang_lam" } as any, ...(lc.phanCong || [])];
        }
        await suaLenhCat(lc.id, patch, user as any);
        const saved = await capNhatCongDoan(lc.id, pc.id, {
          trangThaiCD: "hoan_thanh",
          soLuongHoanThanh: totalThucTe,
          soLuongDatCuoi: totalThucTe,
          ...(effectiveChiTietMau.length > 0 ? { chiTietMau: effectiveChiTietMau } : {}),
          ...(bangChungURLs?.length ? { bangChungURLs } : {}),
          ...(chuKy ? { chuKy } : {})
        });
        if (saved) toast.success(`✅ Lưu thông số và hoàn thành: ${totalThucTe} SP`);
      } catch (err: any) {
        toast.error("Lỗi khi lưu Lệnh cắt: " + (err?.message || "Không xác định"));
      }
    } else {
      const sl = totalThucTe || (slFromColors > 0 ? slFromColors : 0) || lc.tongSLThucTe || lc.tongSL;
      if (!hasCatInOrder) {
        await suaLenhCat(lc.id, {
          phanCong: [{ ...pc, id: pc.id || "cat", tenCongDoan: pc.tenCongDoan || "Cắt", loaiNguoi: pc.loaiNguoi || "noi_bo", nguoiMa: pc.nguoiMa || lc.phuTrachCat || "XUONG_NHA", nguoiTen: pc.nguoiTen || "Xưởng nhà", donGia: pc.donGia || 0, soLuong: sl, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra", trangThaiCD: "dang_lam" } as any, ...(lc.phanCong || [])]
        }, user as any);
      }
      const saved = await capNhatCongDoan(lc.id, pc.id, {
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: sl,
        soLuongDatCuoi: sl,
        ...(effectiveChiTietMau.length > 0 ? { chiTietMau: effectiveChiTietMau } : {}),
        ...(bangChungURLs?.length ? { bangChungURLs } : {}),
        ...(chuKy ? { chuKy } : {})
      });
      if (saved) toast.success(`✅ Chuyển tiếp thành công: ${sl} SP`);
    }
  }

  async function handleChuyenKhau(lcTarget: LenhCat, forceRecordDefect = false): Promise<boolean> {
    const pc = getPhanCongCat(lcTarget) as any;
    if (!pc) {
      toast.error("Không tìm thấy công đoạn Cắt trong lệnh này.");
      return false;
    }

    const hasCatInOrder = Array.isArray(lcTarget.phanCong) && lcTarget.phanCong.some(isCuttingStage);
    let workingLc = lcTarget;
    if (!hasCatInOrder) {
      const catStage = {
        ...pc,
        id: pc.id || "cat",
        tenCongDoan: pc.tenCongDoan || "Cắt",
        loaiNguoi: pc.loaiNguoi || "noi_bo",
        nguoiMa: pc.nguoiMa || lcTarget.phuTrachCat || "XUONG_NHA",
        nguoiTen: pc.nguoiTen || "Xưởng nhà",
        donGia: pc.donGia || 0,
        soLuong: lcTarget.tongSL,
        thanhTien: 0,
        daThanhToan: 0,
        conLai: 0,
        trangThaiTT: "chua_tra",
        trangThaiCD: pc.trangThaiCD || "dang_lam",
      };
      const nextPhanCong = [catStage, ...(lcTarget.phanCong || [])];
      workingLc = { ...lcTarget, phanCong: nextPhanCong };
      await suaLenhCat(lcTarget.id, { phanCong: nextPhanCong }, user as any);
    }

    const plan = prepareStageTransfer({
      lc: workingLc,
      pc,
      nextStatus: "hoan_thanh",
      forceRecordMissingAsDefect: forceRecordDefect,
      userName: user?.name,
      confirmFn: (msg) => window.confirm(msg),
    });

    if (!plan.ok || !plan.patchData) {
      if (!plan.cancelled && plan.error) {
        toast.error(plan.error, { duration: 6000 });
      }
      return false;
    }

    const nextOrderStatus = !workingLc.trangThai || workingLc.trangThai === "Nhap" || workingLc.trangThai === "DaTao"
      ? "DangCat"
      : workingLc.trangThai;
    const saved = await capNhatCongDoan(workingLc.id, pc.id, {
      ...plan.patchData,
      tongSLThucTe: plan.summary.slDat,
      trangThai: nextOrderStatus,
    });
    if (!saved) return false;
    toast.success(
      `✅ Tổ Cắt xong ${plan.summary.slDat.toLocaleString("vi-VN")} SP` +
        (plan.summary.slLoi > 0 ? ` (Lỗi: ${plan.summary.slLoi.toLocaleString("vi-VN")} SP)` : "") +
        ` → Đã chuyển sang ${plan.nextInfo.label}!`
    );
    return true;
  }

  function handleCoLoi(lc: any) {
    const pc = getPhanCongCat(lc);
    if (!pc) return;
    capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "co_loi" });
    toast.error(`⚠️ Đã báo lỗi cắt: ${lc.id}`);
  }

  function handleToggleChiTiet(lenhId: string, congDoanId: string, key: string, currentChiTiet: any) {
    const current = currentChiTiet[key];
    let next = "hoan_thanh";
    if (current === "cho_lam") next = "hoan_thanh";
    else if (current === "hoan_thanh") next = "khong_can";
    else if (current === "khong_can") next = "cho_lam";

    capNhatCongDoan(lenhId, congDoanId, {
      catChiTietUpdate: { [key]: next }
    });
  }

  // Lưu thông tin nhận/đạt/lỗi theo màu cho khâu Cắt (dùng chung modal với Tổ May/Ủi/QC)


  return (
    <div className="space-y-5 animate-fade-in">
      {/* Transparent Glassmorphism Header Card */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 mb-5 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
              <Scissors className="w-7 h-7 text-sky-600" /> Tổ Cắt – Công việc
            </h1>
            <p className="text-sm font-bold text-slate-600 mt-1">
              {lcCoCat.length} lệnh cắt · {tongSLChuaCat.toLocaleString()} SP chưa cắt
            </p>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Lệnh được giao", value: lcCoCat.length, icon: Package, color: "text-sky-600" },
            { label: "Đang cắt", value: lcCoCat.filter(lc => getPhanCongCat(lc)?.trangThaiCD === "dang_lam").length, icon: Clock, color: "text-amber-600" },
            { label: "Đã cắt xong", value: lcCoCat.filter(lc => getPhanCongCat(lc)?.trangThaiCD === "hoan_thanh").length, icon: CheckCircle2, color: "text-emerald-700" },
            { label: "Có lỗi", value: lcCoCat.filter(lc => getPhanCongCat(lc)?.trangThaiCD === "co_loi").length, icon: AlertTriangle, color: "text-rose-700" },
          ].map(k => (
            <div key={k.label} className="bg-white/80 backdrop-blur-sm rounded-2xl border border-white p-4 shadow-sm transition hover:scale-[1.02]">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
                <k.icon className="w-3.5 h-3.5" /> {k.label}
              </div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Bảng danh sách và Tab trạng thái */}
      <StageWorkList 
        data={lcCoCat}
        stage="cat"
        stageKeyword="cat"
        isStageAccessible={isPhanCongCatAccessible}
        onColorClick={(lc, mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
        onGiaCongClick={(lc, type) => setModalGiaCong({ id: lc.id, type: type || "ao" })}
        onActionClick={(lc) => setViewDetailId(lc.id)}
        onReceiveStageClick={(lc) => handleNhanViec(lc)}
        onTransferStageClick={(lc) => { void handleChuyenKhau(lc); }}
        onDeleteClick={async (lc) => {
          const label = lc.id + (lc.tenSP ? ` (${lc.tenSP})` : "");
          if (confirm(`Bạn có chắc chắn muốn xoá lệnh cắt ${label}?\nHành động này sẽ xóa dữ liệu trên hệ thống và không thể hoàn tác.`)) {
            try {
              await xoaLenhCat(lc.id, user!);
              toast.success(`Đã xoá lệnh cắt ${lc.id}`);
            } catch {
              // xoaLenhCat đã rollback & hiển thị toast lỗi Supabase
            }
          }
        }}
        emptyMessage="Chưa có lệnh cắt nào được giao"
        renderCard={(lc) => {
          const pc = getPhanCongCat(lc) as any;
          const tt = (pc.trangThaiCD as TrangThaiCongDoan) || "cho_giao";
          const style = TRANG_THAI_CD_STYLE[tt] || TRANG_THAI_CD_STYLE["cho_giao"];
          const isLate = lc.hanHoanThanh < new Date().toISOString().split("T")[0] && tt !== "hoan_thanh";

          const isBo = lc.loaiSP?.toLowerCase().includes("bo");
          const isAo = lc.loaiSP?.toLowerCase().includes("ao") || isBo;
          const isQuan = lc.loaiSP?.toLowerCase().includes("quan") || isBo;

          const catChiTiet = pc?.catChiTiet || { nhanLieu: "cho_lam", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "cho_lam", epKeo: "cho_lam" };
          const steps = [
            { key: "nhanLieu", label: "Nhận liệu" },
            { key: "traiVai", label: "Trải vải" },
            { key: "catHang", label: "Cắt hàng" },
            { key: "epNhan", label: "Ép nhãn" },
            { key: "epKeo", label: "Ép keo" },
          ] as const;
          const isAllDone = Object.values(catChiTiet).every((val: any) => val === "hoan_thanh" || val === "khong_can");

          return (
            <LenhCatCardV2
              key={lc.id}
              lc={lc}
              onColorClick={(mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
              onXemChiTiet={() => setViewDetailId(lc.id)}
              bangChungSlot={
                (pc?.bangChungURLs?.length > 0 || pc?.chuKy) && (
                  <div className="mt-3 pt-3 border-t border-slate-100 flex gap-4">
                    {pc.bangChungURLs?.length > 0 && (
                      <div className="flex-1">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1"><ImageIcon className="w-3 h-3"/> Bằng chứng</div>
                        <div className="flex flex-wrap gap-1.5">
                          {pc.bangChungURLs.map((url: string, i: number) => (
                            <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="block relative group rounded overflow-hidden shadow-sm border border-slate-200">
                              <img src={url} alt="Bằng chứng" className="w-12 h-12 object-cover transition-transform group-hover:scale-110" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                    {pc.chuKy && (
                      <div className="shrink-0 max-w-[120px]">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1"><PenTool className="w-3 h-3"/> Chữ ký</div>
                        <div className="bg-white rounded p-1 border border-slate-200">
                          <img src={pc.chuKy} alt="Chữ ký" className="max-h-12 w-auto" />
                        </div>
                      </div>
                    )}
                  </div>
                )
              }
              renderStatus={
                <span className={`text-[11px] px-2.5 py-1 rounded-full font-bold ${style.bg} ${style.text} border border-current/20 flex items-center gap-1`}>
                  <span className={`inline-block w-1.5 h-1.5 rounded-full ${style.dot}`} />
                  {TRANG_THAI_CD_LABELS[tt]}
                  {isLate && <AlertTriangle className="w-3.5 h-3.5 ml-0.5" />}
                </span>
              }
            >
              <div className="space-y-4 pt-1">
                {/* Gia công áo/quần + thợ cắt + hạn */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {isAo && (
                      <button
                        onClick={() => setModalGiaCong({ id: lc.id, type: "ao" })}
                        className="px-4 py-1.5 bg-violet-50 border border-violet-200 text-violet-700 rounded-full text-xs font-bold hover:bg-violet-100 hover:border-violet-300 transition-colors shadow-sm"
                        >
                          Gia công áo
                        </button>
                      )}
                      {isQuan && (
                        <button
                          onClick={() => setModalGiaCong({ id: lc.id, type: "quan" })}
                          className="px-4 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full text-xs font-bold hover:bg-emerald-100 hover:border-emerald-300 transition-colors shadow-sm"
                        >
                          Gia công quần
                        </button>
                      )}
                      {lc.dsMau?.map((m: any, mIdx: number) => (
                        <button
                          key={mIdx}
                          onClick={() => setModalTyLeMau({ id: lc.id, mauIdx: mIdx })}
                          className="flex items-center gap-1.5 px-4 py-1.5 bg-white border border-slate-200 text-slate-600 rounded-full text-xs font-bold hover:bg-sky-50 hover:text-sky-600 hover:border-sky-200 transition-all shadow-sm"
                          title={`Xem/sửa chi tiết số lượng theo size - màu ${m.ten}`}
                        >
                          <Ruler className="w-3.5 h-3.5 opacity-70" /> Size {m.ten}
                        </button>
                      ))}
                    </div>
                    <div className="text-[11px] text-right bg-slate-50 px-3.5 py-1.5 rounded-full border border-slate-200/60">
                      <span className="text-slate-500 mr-1.5 font-bold">Thợ cắt:</span>
                      <span className="font-bold text-slate-800">{pc?.nguoiTen || <span className="italic text-slate-400">Chưa giao</span>}</span>
                    </div>
                  </div>

                  {/* Sơ đồ cắt + ghi chú */}
                  {lc.daCoSoDo && (
                    <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 border border-amber-200">
                      <FileText className="w-3 h-3" />
                      <span className="font-bold">Sơ đồ cắt (Chính/Phối):</span>
                      <div className="ml-auto flex items-center gap-3">
                        {lc.pdfSoDoChinh && (
                          <a href={lc.pdfSoDoChinh} target="_blank" rel="noopener noreferrer"
                             className="flex items-center gap-1 text-sky-600 hover:underline font-bold bg-sky-100 px-2 py-1 rounded">
                            <Eye className="w-3 h-3" /> PDF Chính
                          </a>
                        )}
                        {lc.pdfSoDoPhoi && (
                          <a href={lc.pdfSoDoPhoi} target="_blank" rel="noopener noreferrer"
                             className="flex items-center gap-1 text-sky-600 hover:underline font-bold bg-sky-100 px-2 py-1 rounded">
                            <Eye className="w-3 h-3" /> PDF Phối
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                  {lc.ghiChuKyThuat && (
                    <div className="text-xs bg-slate-50 rounded-lg px-3 py-2 text-slate-600 border border-slate-200">
                      📝 <span className="font-bold">Ghi chú kỹ thuật:</span> {lc.ghiChuKyThuat}
                    </div>
                  )}

                  {/* Chi tiết 5 bước cắt (kể cả Nhận liệu) */}
                  {tt === "dang_lam" && (
                    <div className="border-t border-slate-100 pt-3">
                      <div className="flex items-center gap-2 mb-4">
                        <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                        <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến độ chi tiết <span className="text-slate-400 font-bold lowercase tracking-normal">(bấm để đổi)</span></span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {steps.map(({ key, label }) => {
                          const val = catChiTiet[key as keyof typeof catChiTiet];
                          const color = val === "hoan_thanh" ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                                      : val === "khong_can" ? "bg-slate-100 text-slate-400 border-slate-200 line-through"
                                      : "bg-white text-slate-600 border-slate-300";
                          return (
                            <button
                              key={key}
                              onClick={() => handleToggleChiTiet(lc.id, pc.id, key, catChiTiet)}
                              className={`px-2 py-2 rounded-lg border text-xs font-bold transition-all hover:brightness-95 flex items-center justify-center gap-1.5 shadow-sm ${color}`}
                            >
                              {val === "hoan_thanh" && <CheckCircle2 className="w-3.5 h-3.5" />}
                              {label}
                              {val === "khong_can" && " (Bỏ qua)"}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-2">Bấm vào từng màu ở trên để nhập số lượng nhận / đạt / lỗi theo màu.</p>
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-slate-100">
                    {tt === "cho_giao" && (
                      <button
                        onClick={() => handleNhanViec(lc)}
                        className="flex-1 py-2.5 rounded-xl bg-sky-500 text-white font-bold text-sm hover:bg-sky-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-sky-200"
                      >
                        <Scissors className="w-4 h-4" /> Bắt đầu cắt & Xuất kho
                      </button>
                    )}
                    {tt === "dang_lam" && (
                      <>
                        <div className="flex-1 flex gap-2">
                          {!isAllDone && !(soLuongDatCuaCongDoan(lc, pc) ?? 0) ? (
                            <div className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-400 font-bold text-sm text-center border border-slate-200 cursor-not-allowed">
                              Hoàn thành các bước trên hoặc nhập SL màu
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                void handleChuyenKhau(lc);
                              }}
                              className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-white font-bold text-sm hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-200"
                            >
                              <CheckCircle2 className="w-4 h-4" /> Chuyển tiếp (Hoàn thành)
                            </button>
                          )}
                        </div>
                        <button
                          onClick={() => handleCoLoi(lc)}
                          className="px-4 py-2.5 rounded-xl bg-rose-50 text-rose-600 font-bold text-sm hover:bg-rose-100 border border-rose-200 shadow-sm"
                        >
                          <AlertTriangle className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    {tt === "hoan_thanh" && (() => {
                      const pcIdx = lc.phanCong?.findIndex((p: any) => p.id === pc.id);
                      const nextStage = pcIdx !== -1 ? lc.phanCong?.[pcIdx + 1] : undefined;
                      const nextStageNotStarted = !nextStage || !nextStage.trangThaiCD || nextStage.trangThaiCD === "cho_giao";

                      return (
                        <div className="w-full py-2 px-3 rounded-xl bg-emerald-50/80 text-sm border border-emerald-200 flex items-center justify-between gap-2 shadow-sm">
                          <div className="flex flex-col justify-center gap-0.5">
                            <div className="font-bold text-emerald-700 flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4" /> Đã cắt xong {pc?.soLuongHoanThanh || lc.tongSL} SP
                            </div>
                            {pc?.soLuongLoi > 0 && <div className="text-rose-500 text-[11px] font-semibold pl-5">({pc.soLuongLoi} lỗi)</div>}
                          </div>
                          {nextStageNotStarted && (
                            <button
                              onClick={() => {
                                capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
                                toast.info("Đã mở lại khâu Cắt. Bạn có thể bấm vào 'Size...' ở trên để sửa số lượng, sau đó bấm Hoàn thành lại.");
                              }}
                              className="px-3 py-1.5 bg-white border border-emerald-200 text-emerald-600 font-bold rounded-lg shadow-sm hover:bg-emerald-100 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                            >
                              ✏️ Sửa SL
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    {tt === "co_loi" && (
                      <button
                        onClick={() => handleNhanViec(lc)}
                        className="flex-1 py-2 rounded-xl bg-amber-500 text-white font-bold text-sm hover:bg-amber-600 flex items-center justify-center gap-1.5"
                      >
                        <Clock className="w-4 h-4" /> Làm lại
                      </button>
                    )}
                  </div>
                </div>
              </LenhCatCardV2>
            );
          }}
        />

      {/* Modals đặt ở ngoài renderCard để hoạt động đồng bộ ở cả Dạng Danh Sách và Dạng Thẻ */}
      {(() => {
        const activeGiaCongLC = modalGiaCong ? dsLenhCat.find((item) => item.id === modalGiaCong.id) : undefined;
        if (!modalGiaCong || !activeGiaCongLC) return null;
        return (
          <GiaCongModal
            lc={activeGiaCongLC}
            type={modalGiaCong.type}
            onClose={() => setModalGiaCong(null)}
            onSave={(slThucTe, dsPhanCong, newDsMau) => {
              suaLenhCat(activeGiaCongLC.id, {
                phanCong: dsPhanCong,
                ...(newDsMau ? { dsMau: newDsMau } : {}),
                ...(modalGiaCong.type === "ao" ? { tongSLThucTeAo: slThucTe } : { tongSLThucTeQuan: slThucTe })
              }, user as any);
            }}
          />
        );
      })()}

      {(() => {
        const activeTyLeLC = modalTyLeMau ? dsLenhCat.find((item) => item.id === modalTyLeMau.id) : undefined;
        if (!modalTyLeMau || !activeTyLeLC) return null;
        return (
          <TyLeSizeModal
            lc={activeTyLeLC}
            mauIdx={modalTyLeMau.mauIdx}
            onClose={() => setModalTyLeMau(null)}
            onSave={(mauIdx, newTyLe, tongDuCat) => {
              const newDsMau = [...(activeTyLeLC.dsMau || [])];
              newDsMau[mauIdx] = { ...newDsMau[mauIdx], tyLeSizeChiTiet: { ...newDsMau[mauIdx].tyLeSizeChiTiet, ...newTyLe } };

              let totalThucTe = 0;
              newDsMau.forEach(mau => {
                if (mau.tyLeSizeChiTiet) {
                  const catKey = Object.keys(mau.tyLeSizeChiTiet).find(k => k.toLowerCase().includes("cat"));
                  if (catKey && mau.tyLeSizeChiTiet[catKey]) {
                    totalThucTe += mau.tyLeSizeChiTiet[catKey].reduce((sum: number, sz: any) => sum + (sz.sl || 0), 0);
                  }
                }
              });

              suaLenhCat(activeTyLeLC.id, { dsMau: newDsMau, tongSLThucTe: totalThucTe }, user as any);

              if (tongDuCat && tongDuCat > 0) {
                const confirmPenalty = confirm(`Cảnh báo: Khâu gia công sau đang có số lượng lớn hơn khâu Cắt ${tongDuCat} SP (Màu: ${newDsMau[mauIdx].ten}).\n\nBạn có muốn tự động tạo lệnh Trừ tiền (Phạt thất thoát vải) đối với Tổ Cắt không?`);
                if (confirmPenalty) {
                  const catPC = getPhanCongCat(activeTyLeLC) as any;
                  if (catPC && catPC.nguoiMa) {
                    themPhanCong({
                      lenhCatId: activeTyLeLC.id,
                      congDoan: `Phạt cắt dư / thất thoát vải`,
                      nguoiMa: catPC.nguoiMa,
                      nguoiTen: catPC.nguoiTen || "Chưa rõ",
                      donGia: 30000,
                      soLuongGiao: -tongDuCat,
                      ngayGiao: new Date().toISOString().slice(0, 10),
                    } as any);
                    toast.success(`Đã tự động tạo lệnh phạt ${tongDuCat} SP vào bảng Công Nợ Tổ Cắt.`);
                  } else {
                    toast.error("Không tìm thấy thông tin Tổ Cắt trong hệ thống để phạt tiền.");
                  }
                }
              }
            }}
          />
        );
      })()}

      {/* Modal nhập nhận/đạt/lỗi theo màu cho khâu Cắt */}
      {selectedMau && (
        <ChiTietMauHistoryModal
          isOpen={!!selectedMau}
          onClose={() => setSelectedMau(null)}
          lc={selectedMau.lc}
          mau={selectedMau.mau}
          mauIndex={selectedMau.mauIdx}
          currentPCs={(() => {
            const pc = getPhanCongCat(selectedMau.lc) as any;
            return pc && (!pc.trangThaiCD || pc.trangThaiCD === "cho_giao" || pc.trangThaiCD === "dang_lam") ? [pc] : [];
          })()}
          onSave={(pcId, data) => { void handleSaveColorBatch([{ pcId, mauIdx: selectedMau.mauIdx, data }]); }}
          onSaveBatch={handleSaveColorBatch}
          historyStage="cat"
          onNextColor={(nextMau, nextIdx) => setSelectedMau(prev => prev ? {
            lc: prev.lc,
            mau: (typeof nextIdx === "number" ? prev.lc.dsMau?.[nextIdx] : undefined) || nextMau,
            mauIdx: nextIdx,
          } : null)}
          onCompleteStage={(updatedLc, forceDefect) => handleChuyenKhau(updatedLc, Boolean(forceDefect))}
        />
      )}

      {viewDetailId && (
        <LenhCatModal isOpen editId={viewDetailId} onClose={() => setViewDetailId(null)} />
      )}

    </div>
  );
}
