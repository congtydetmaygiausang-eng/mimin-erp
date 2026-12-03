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
import { kiemTraTruocHoanThanh, sanSangChoCongDoan } from "@/lib/data/cong-doan-helper";
import { isDongGoiStage, isKhuyNutStage, isNhapKhoStage, isUiStage } from "@/lib/production-stage-order";
import { prepareStageTransfer } from "@/lib/stage-transition";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList } from "@/components/ui";
import { LenhCatModal } from "@/components/LenhCatModal";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { UploadBangChungModal } from "@/components/modals/UploadBangChungModal";
import { useSession } from "@/components/session-provider";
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

  const { user } = useSession();

  function getHTPC(lc: any) {
    return lc.phanCong?.filter((pc: any) => {
      const isHT = isDongGoiStage(pc);
      
      // Nếu là công nhân thì chỉ thấy việc của mình
      // Quản lý/tổ trưởng thấy tất cả

      if (LOCAL_ACCOUNT_MODE) return isHT && canAccessStage(localActiveAccount(), pc, "view", can);
      if (user?.laCongNhan) {
        const isMyTask = pc.nguoiMa === user.id || pc.nguoiMa === user.maNV || pc.nguoiTen?.includes(user.name);
        return isHT && isMyTask;
      }
      return isHT;
    }) || [];
  }

  // LC chờ Đóng gói: khâu liền trước (Ủi -> Khuy nút -> QC -> May) đã hoàn thành
  const lcHT = dsLenhCat.filter(lc => {
    if (lc.daAn) return false;
    const htPCs = getHTPC(lc);
    if (htPCs.length === 0) return false;
    return htPCs.some((pc: any) => sanSangChoCongDoan(lc, pc));
  });



  function handleNhanHang(lc: any, pc: any) {
    capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
    toast.success(`🧺 Nhận hàng hoàn thiện: ${lc.id} – ${pc.tenCongDoan}`);
  }

  async function handleChuyenKhau(lcTarget: LenhCat, forceRecordDefect = false): Promise<boolean> {
    const activePCs = getHTPC(lcTarget).filter((p: any) => !p.trangThaiCD || p.trangThaiCD === "dang_lam" || p.trangThaiCD === "cho_giao");
    if (activePCs.length === 0) return false;
    for (const pc of activePCs) {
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
      capNhatCongDoan(lcTarget.id, pc.id, plan.patchData);
      toast.success(
        `✅ ${pc.tenCongDoan} xong ${plan.summary.slDat.toLocaleString("vi-VN")} SP` +
          (plan.summary.slLoi > 0 ? ` (Lỗi: ${plan.summary.slLoi.toLocaleString("vi-VN")} SP)` : "") +
          ` → Đã chuyển sang ${plan.nextInfo.label}!`
      );
    }
    return true;
  }

  function handleXong(lc: any, pc: any, bangChungURLs?: string[], chuKyUrl?: string) {
    // Bắt buộc khai báo đạt/lỗi theo màu + chặn số vượt khâu trước.
    const kiemTra = kiemTraTruocHoanThanh(lc, pc);
    if (!kiemTra.ok) {
      toast.error(kiemTra.loi!, { duration: 6000 });
      return;
    }
    const { slDat, slLoi } = kiemTra;

    const thanhTienDat = slDat * (pc.donGia || 0);

    capNhatCongDoan(lc.id, pc.id, {
      trangThaiCD: "hoan_thanh",
      soLuongHoanThanh: slDat,
      soLuongLoi: slLoi,
      bangChungURLs: bangChungURLs,
      chuKy: chuKyUrl,
      thanhTien: thanhTienDat, // Cập nhật lại công nợ theo SP đạt
      conLai: thanhTienDat - (pc.daThanhToan || 0)
    });

    // Nếu tất cả công đoạn HT đã xong → cập nhật LC HoanThanh
    const allPCs = getHTPC(lc);
    const allDone = allPCs.every((p: any) =>
      p.id === pc.id ? true : p.trangThaiCD === "hoan_thanh"
    );
    if (allDone) {
      toast.success(`🎉 ${lc.id} hoàn thành toàn bộ – Đang chờ Nhập kho thành phẩm!`);
    } else {
      toast.success(`✅ Xong: ${slDat} Đạt (Lỗi: ${slLoi})`);
    }
    setUploadModal(null);
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Transparent Glassmorphism Header Card */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 mb-5 space-y-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
            <Package className="w-7 h-7 text-amber-600" /> Đóng gói nhập kho – Việc của tôi
          </h1>
          <p className="text-sm font-bold text-slate-600 mt-1">{lcHT.length} lô đang cần Đóng gói & Nhập kho</p>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Đang làm", value: lcHT.filter(lc => getHTPC(lc).some((pc: any) => pc.trangThaiCD === "dang_lam")).length, color: "text-amber-700" },
            { label: "Chờ nhận", value: lcHT.filter(lc => getHTPC(lc).some((pc: any) => !pc.trangThaiCD || pc.trangThaiCD === "cho_giao")).length, color: "text-slate-800" },
            { label: "Hoàn thành", value: lcHT.filter(lc => getHTPC(lc).every((pc: any) => pc.trangThaiCD === "hoan_thanh")).length, color: "text-emerald-700" },
            { label: "Có lỗi", value: lcHT.filter(lc => getHTPC(lc).some((pc: any) => pc.trangThaiCD === "co_loi")).length, color: "text-rose-700" },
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
                    const tt = (pc.trangThaiCD as TrangThaiCongDoan) || "cho_giao";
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
                        onClick={async () => {
                          if (lc.trangThai === "HoanThanh") {
                            toast.info("Lệnh cắt này đã hoàn thành và nhập kho trước đó!");
                            return;
                          }
                          if (!khuVuc[lc.id]) {
                            toast.error("Vui lòng chọn khu vực nhập kho!");
                            return;
                          }
                          // Thêm vào kho thành phẩm: 1 dòng riêng cho MỖI MÀU (không gộp
                          // "Nhiều màu") - lấy ảnh từ dsMau gốc, số lượng thật từ chiTietMau
                          // của khâu Đóng gói (nếu có), fallback chia đều theo tổng SL.
                          const dongGoiPCs = getHTPC(lc);
                          const chiTietMauAll: any[] = dongGoiPCs.flatMap((pc: any) => pc.chiTietMau || []);
                          const dsMauLC = lc.dsMau && lc.dsMau.length > 0 ? lc.dsMau : [{ ten: "Mặc định", img: "" } as any];

                          // BUG FIX: Tự động copy số lượng sang khâu Đóng Gói để hiển thị trong Bảng Tỷ Lệ Size
                          const dongGoiPCToUpdate = dongGoiPCs[0];
                          const uiPCForSize = (lc.phanCong || []).find((p: any) => isUiStage(p));
                          const khuyNutPCForSize = (lc.phanCong || []).find((p: any) => isKhuyNutStage(p));
                          let nextPhanCong = lc.phanCong || [];
                          if (dongGoiPCToUpdate) {
                            const newDsMau = [...dsMauLC].map((mau) => {
                              let dongGoiSizes = mau.tyLeSizeChiTiet?.["dongGoi"] || mau.tyLeSizeChiTiet?.["dong_goi"] || [];
                              if (dongGoiSizes.length === 0 && mau.tyLeSizeChiTiet?.[dongGoiPCToUpdate.id]) {
                                dongGoiSizes = mau.tyLeSizeChiTiet[dongGoiPCToUpdate.id];
                              }
                              // Nếu vẫn trống thì lấy từ khâu Ủi hoặc Khuy nút (khâu trước đó)
                              if (dongGoiSizes.length === 0) {
                                dongGoiSizes =
                                  (uiPCForSize ? mau.tyLeSizeChiTiet?.[uiPCForSize.id] : undefined) ||
                                  mau.tyLeSizeChiTiet?.["ui"] ||
                                  (khuyNutPCForSize ? mau.tyLeSizeChiTiet?.[khuyNutPCForSize.id] : undefined) ||
                                  mau.tyLeSizeChiTiet?.["khuy_nut"] ||
                                  [];
                              }
                              return {
                                ...mau,
                                tyLeSizeChiTiet: { ...(mau.tyLeSizeChiTiet || {}), [dongGoiPCToUpdate.id]: dongGoiSizes }
                              };
                            });
                            
                            nextPhanCong = (lc.phanCong || []).map((pc: any) => {
                              if (pc.id === dongGoiPCToUpdate.id) {
                                const tongNhap = chiTietMauAll.reduce((s, c) => s + (c.soLuongDat || 0), 0) || pc.soLuongHoanThanh || pc.soLuong || 0;
                                return {
                                  ...pc,
                                  trangThaiCD: "hoan_thanh",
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
                                  trangThaiCD: "hoan_thanh",
                                  soLuongHoanThanh: tongNhap,
                                  soLuongDatCuoi: tongNhap,
                                  ngayHoanThanh: new Date().toISOString().split("T")[0]
                                };
                              }
                              return pc;
                            });
                            await suaLenhCat(lc.id, { dsMau: newDsMau, phanCong: nextPhanCong }, user as any);
                          }

                          // Giá vốn 1 SP đã được tính sẵn lúc tạo lệnh cắt (vải + phụ liệu
                          // + gia công + chi phí cố định). Trước đây bị gán cứng donGia: 0
                          // nên cột "Giá trị" của Kho thành phẩm luôn hiện 0đ.
                          const ketQuaGiaVon = tinhGiaVonLenhCat(lc, giaoDich);
                          const giaVon1SP = ketQuaGiaVon.giaVon1SP;
                          if (giaVon1SP <= 0) {
                            const chiTiet = ketQuaGiaVon.maVatTuThieuGia.length > 0 ? ` Thiếu đơn giá nhập của: ${ketQuaGiaVon.maVatTuThieuGia.join(", ")}.` : "";
                            toast.error(`Lệnh cắt chưa tính được giá vốn.${chiTiet}`, { duration: 7000 });
                            return;
                          }

                          const maSPChuan = lc.maSP || lc.id;
                          const newSPs: SanPhamTP[] = dsMauLC.map((m: any, idx: number) => {
                            const ct = chiTietMauAll.find((c: any) => c.mau === m.ten);
                            const sl = ct?.soLuongDat ?? Math.round((lc.tongSL || 0) / dsMauLC.length);
                            const chiTietSz = (ct?.sizes || m.phanBoSize || []) as Array<{ size: string; sl: number }>;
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
                              viTri: khuVuc[lc.id],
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

                          // Chốt công nợ tại thời điểm nhập kho. Hàm upsert dùng khóa
                          // lệnh + công đoạn + người phụ trách nên chạy lại vẫn không
                          // cộng trùng, đồng thời cập nhật đúng SL đạt và đơn giá mới nhất.
                          const congNoCongDoan = nextPhanCong.filter((pc: any) =>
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
                          capNhatTrangThai(lc.id, "HoanThanh", null);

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
                            // Tự động thêm mới vào Danh Mục Sản Phẩm nếu chưa có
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

                          toast.success(`📦 Đã nhập kho ${lc.id} (${newSPs.length} màu) và chốt ${congNoCongDoan.length} khoản công đoạn`);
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
          currentPCs={getHTPC(selectedMau.lc).filter((pc: any) => !pc.trangThaiCD || pc.trangThaiCD === "cho_giao" || pc.trangThaiCD === "dang_lam")}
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
    </div>
  );
}
