"use client";

import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { localActiveAccount } from "@/lib/local-account-store";
import { canAccessStage } from "@/lib/account-access";
import { can } from "@/lib/permissions";


// ============ UI HOÀN THIỆN (/ui-hoan-thien) ============
// Nhận hàng từ QC đạt, Ủi + Gấp + Đóng gói, giao Kho Thành Phẩm

import { useStageColorInput } from "@/lib/use-stage-color-input";
import { useState } from "react";
import { ClipboardList, CheckCircle2, Package, Shirt, Clock, Box, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useLenhCat, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, type TrangThaiCongDoan, type LenhCat } from "@/lib/data/lenh-cat-store";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { kiemTraTruocHoanThanh, sanSangChoCongDoan, soLuongDatCuaCongDoan, thongKeLoiLenhCat } from "@/lib/data/cong-doan-helper";
import { isDongGoiStage, isKhuyNutStage, isNhapKhoStage, isQCStage, isUiStage, productionStageRank } from "@/lib/production-stage-order";
import { resolveEffectiveStageStatus } from "@/lib/lenh-cat-complete";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList } from "@/components/ui";
import { LenhCatModal } from "@/components/LenhCatModal";
import { useSession } from "@/components/session-provider";
import { isStageAssignedToUser, shouldFilterByAssignedUser } from "@/lib/stage-user-filter";
import { DoiSoatModal } from "@/components/DoiSoatModal";
import { supabaseUpsertRaw } from "@/lib/supabase/sync-helper";
import { toSupabaseRow, type SanPhamTP, KHO_TP_CHANGED_EVENT } from "../kho-thanh-pham/data";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";

export default function UiHoanThienPage() {
  const { selectedMau, setSelectedMau, handleSaveColorBatch } = useStageColorInput();
  const [selectedDoiSoatLc, setSelectedDoiSoatLc] = useState<LenhCat | null>(null);
  const [viewDetailId, setViewDetailId] = useState<string | null>(null);
  const { dsLenhCat, capNhatCongDoan, capNhatTrangThai, suaLenhCat } = useLenhCat();
  const { dongBoToanBoCongNoTuLenhCat } = usePhanCong();
  const { dsSanPham, themSP } = useDanhMucSP();

  const { user } = useSession();

  function getHTPC(lc: any) {
    return lc.phanCong?.filter((pc: any) => {
      if (isQCStage(pc) || isNhapKhoStage(pc)) return false;
      const tc = pc.tenCongDoan?.toLowerCase() || "";
      const isHT = isKhuyNutStage(pc) || isUiStage(pc) || isDongGoiStage(pc) ||
                   tc.includes("gấp mác") ||
                   tc.includes("hoàn thiện");

      if (LOCAL_ACCOUNT_MODE) return isHT && canAccessStage(localActiveAccount(), pc, "view", can);
      if (shouldFilterByAssignedUser(user)) {
        return isHT && isStageAssignedToUser(pc, user);
      }
      return isHT;
    }) || [];
  }

  // LC chờ hoàn thiện: phải hoàn tất các khâu liền trước (Cắt -> In/Thêu -> May -> QC)
  // theo đúng quy trình tuần tự 10 bước, hoặc lệnh đã HoanThanh để xem/đối soát.
  const lcHT = dsLenhCat.filter(lc => {
    if (lc.daAn || lc.trangThai === "Nhap") return false;
    const htPCs = getHTPC(lc);
    if (htPCs.length === 0) return false;
    if (lc.trangThai === "HoanThanh") return true;
    return htPCs.some((pc: any) => sanSangChoCongDoan(lc, pc));
  });



  const handleNhapKho = async (lc: LenhCat, tongDat: number) => {
    try {
      if (lc.trangThai === "HoanThanh") {
        toast.info(`Lệnh cắt ${lc.id} đã hoàn thành và nhập kho trước đó.`);
        return;
      }

      const dongGoiPCs = getHTPC(lc);
      const htIds = new Set(dongGoiPCs.map((pc: any) => pc.id));
      const today = new Date().toISOString().split("T")[0];

      // Cập nhật toàn bộ công đoạn Hoàn Thiện & Nhập kho trong một lần ghi (tránh stale-closure ghi đè)
      const updatedPhanCong = (lc.phanCong || []).map((pc: any) => {
        if (htIds.has(pc.id) && pc.trangThaiCD !== "hoan_thanh") {
          const slStage = soLuongDatCuaCongDoan(lc, pc) ?? pc.soLuong ?? tongDat;
          return {
            ...pc,
            trangThaiCD: "hoan_thanh" as const,
            soLuongHoanThanh: slStage,
            soLuongDatCuoi: slStage,
            ngayHoanThanh: pc.ngayHoanThanh || today,
          };
        }
        if (isNhapKhoStage(pc) && pc.trangThaiCD !== "hoan_thanh") {
          return {
            ...pc,
            trangThaiCD: "hoan_thanh" as const,
            soLuongHoanThanh: tongDat,
            soLuongDatCuoi: tongDat,
            ngayHoanThanh: pc.ngayHoanThanh || today,
          };
        }
        return pc;
      });

      const updatedLC: LenhCat = { ...lc, phanCong: updatedPhanCong, trangThai: "HoanThanh" };
      await suaLenhCat(lc.id, { phanCong: updatedPhanCong, trangThai: "HoanThanh" }, user as any);
      // Chốt công nợ bằng bản ghi đã cập nhật đầy đủ trạng thái hoan_thanh
      dongBoToanBoCongNoTuLenhCat(updatedLC, { soLuongChot: tongDat });

      // Ưu tiên lấy chiTietMau từ khâu Đóng gói / công đoạn Hoàn Thiện cấp cao nhất
      const finalStagePC =
        [...dongGoiPCs]
          .filter((pc: any) => Array.isArray(pc.chiTietMau) && pc.chiTietMau.length > 0)
          .sort((a: any, b: any) => productionStageRank(b) - productionStageRank(a))[0];
      const chiTietMauAll: any[] = finalStagePC?.chiTietMau || [];
      const dsMauLC = lc.dsMau && lc.dsMau.length > 0 ? lc.dsMau : [{ ten: "Mặc định", img: "" }];

      const giaVon1SP = Math.round(
        lc.bangCOGS?.giaVonBinhQuan || lc.bangCOGS?.giaVon1SP || 0
      );

      let remaining = tongDat;
      const newSPs: SanPhamTP[] = dsMauLC.map((m: any, idx: number) => {
        const ct = chiTietMauAll.find((c: any) => c.mau === m.ten);
        let sl = ct?.soLuongDat ?? Math.round(tongDat / dsMauLC.length);
        if (idx === dsMauLC.length - 1 && !ct?.soLuongDat) {
          sl = Math.max(0, remaining);
        }
        remaining -= sl;

        const chiTietSz = ct?.sizes || m.tyLeSizeChiTiet?.[finalStagePC?.id] || m.phanBoSize || [];
        const strTiLeSize = chiTietSz.filter((x: any) => x.sl > 0).map((x: any) => `${x.size}:${x.sl}`).join(", ");
        const variantKey = String(m.maSKU || m.ten || idx).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]/g, "-").toUpperCase();
        return {
          id: `TP-${lc.id}-${variantKey}`,
          maSP: lc.maSP || lc.id,
          tenSP: lc.tenSP || "",
          phanLoai: "Áo",
          mau: m.ten,
          size: "Nhiều size",
          lsx: lc.id,
          maLenhCat: lc.id,
          ngayNhap: today,
          soLuong: sl,
          donGia: giaVon1SP,
          giaTri: sl * giaVon1SP,
          viTri: "Kho Thành Phẩm",
          trangThai: "con",
          hinhAnh: m.img ? [m.img] : [],
          imgQuan: m.imgQuan || undefined,
          chiTietSize: chiTietSz,
          tiLeSize: strTiLeSize,
        };
      });

      const khoKey = "mimin_kho_thanh_pham_v2";
      const currentKho = JSON.parse(localStorage.getItem(khoKey) || "[]") as SanPhamTP[];
      const incomingIds = new Set(newSPs.map((sp) => sp.id));
      localStorage.setItem(khoKey, JSON.stringify([...newSPs, ...currentKho.filter((sp) => !incomingIds.has(sp.id))]));
      
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(KHO_TP_CHANGED_EVENT));
      }

      try {
        await Promise.all(
          newSPs.map((sp) => supabaseUpsertRaw("kho_thanh_pham", toSupabaseRow(sp)))
        );
      } catch (e: any) {
        console.error("Lỗi khi đồng bộ kho thành phẩm lên Supabase", e);
        toast.error(`Chưa đồng bộ được kho thành phẩm lên Supabase: ${e?.message || "Lỗi kết nối"}`);
      }

      // Tự động đẩy sản phẩm vào Danh Mục Sản Phẩm nếu chưa tồn tại
      const maSPTarget = lc.maSP || lc.id;
      const existingSP = dsSanPham.find((sp) => sp.id === maSPTarget);
      if (!existingSP) {
        const newSP = {
          id: maSPTarget,
          maSP: maSPTarget,
          tenSP: lc.tenSP || "Sản phẩm từ Lệnh Cắt",
          loaiSP: lc.loaiSP || "AoCoTron",
          giaBanDuKien: giaVon1SP * 2,
          giaVonDuKien: giaVon1SP,
          tiLeSize: lc.dsMau?.[0]?.tiLeSize || "1:2:2:2:1",
          bangSize: { sizes: [], ratios: [], riSo: 1 },
          dsMau: lc.dsMau || [],
          ghiChu: "Tự động tạo từ nhập kho thành phẩm",
          ngayTao: new Date().toISOString().split("T")[0],
          hinhAnh: fallbackImg,
          trangThai: "con-hang",
          ncc: "Xưởng Mimin",
          chatLieu: "",
          kenhBan: ["ban-le"],
          daBan: 0,
          rating: 5,
          luotXem: 0,
        };
        themSP(newSP as any);
      }

      toast.success(`Đã nhập ${tongDat} SP vào kho thành phẩm!`);
      setSelectedDoiSoatLc(null);
    } catch (e: any) {
      console.error(e);
      toast.error("Có lỗi xảy ra khi nhập kho");
    }
  };

  const loDangHT = lcHT.filter(lc => {
    if (lc.trangThai === "HoanThanh") return false;
    const htPCs = getHTPC(lc);
    // Đang hoàn thiện: Có ít nhất 1 khâu HT đang làm, hoặc có khâu đã xong nhưng chưa xong toàn bộ
    const coDangLam = htPCs.some((pc: any) => pc.trangThaiCD === "dang_lam");
    const coHoanThanh = htPCs.some((pc: any) => pc.trangThaiCD === "hoan_thanh");
    const chuaXongHet = !htPCs.every((pc: any) => pc.trangThaiCD === "hoan_thanh");
    return coDangLam || (coHoanThanh && chuaXongHet);
  });

  const tongSPDangHT = loDangHT.reduce((s, lc) => s + (lc.tongSL || 0), 0);

  const loChoNhan = lcHT.filter(lc => {
    if (lc.trangThai === "HoanThanh") return false;
    const htPCs = getHTPC(lc);
    // Chờ nhận: Tất cả các khâu HT đều chưa bắt đầu
    return htPCs.every((pc: any) => !pc.trangThaiCD || pc.trangThaiCD === "cho_giao");
  });

  const loHoanThanh = lcHT.filter(lc => {
    // Hoàn thành: Đã đóng lệnh cắt, HOẶC tất cả khâu HT đã hoàn thành
    if (lc.trangThai === "HoanThanh") return true;
    const htPCs = getHTPC(lc);
    return htPCs.length > 0 && htPCs.every((pc: any) => pc.trangThaiCD === "hoan_thanh");
  });

  // Chỉ hiện lệnh đã có khai báo thật ở ít nhất 1 khâu, ưu tiên lệnh lỗi nhiều lên đầu
  const thongKeLoi = lcHT
    .map(thongKeLoiLenhCat)
    .filter((tk) => tk.chiTiet.length > 0)
    .sort((a, b) => b.tongLoi - a.tongLoi);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Transparent Glassmorphism Header Card */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 mb-5 space-y-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
            <ClipboardList className="w-7 h-7 text-sky-600" /> Hoàn Thiện – Công việc
          </h1>
          <p className="text-sm font-bold text-slate-600 mt-1">
            Ủi · Khuy nút · Gấp mác · Đóng gói · Kiểm tra cuối
          </p>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Lô đang hoàn thiện", value: loDangHT.length, color: "text-amber-700", icon: Clock },
            { label: "SP đang xử lý", value: tongSPDangHT, color: "text-sky-700", icon: Shirt },
            { label: "Lô chờ nhận", value: loChoNhan.length, color: "text-slate-800", icon: Package },
            { label: "Lô hoàn thành", value: loHoanThanh.length, color: "text-emerald-700", icon: CheckCircle2 },
          ].map(k => (
            <div key={k.label} className="bg-white/80 backdrop-blur-sm rounded-2xl border border-white p-4 shadow-sm transition hover:scale-[1.02]">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
                <k.icon className="w-3.5 h-3.5" /> {k.label}
              </div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.value.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tổng hợp hao hụt theo khâu - trước đây số lỗi chỉ nằm rời trong từng
          phiếu công đoạn, không có chỗ nào cộng lại để quản lý nhìn ra khâu nào
          đang lỗi nhiều. */}
      {thongKeLoi.length > 0 && (
        <div className="bg-white/80 backdrop-blur-sm rounded-3xl border border-white p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-black text-slate-700 uppercase tracking-wide flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" /> Tổng hợp hao hụt theo khâu
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[560px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-bold">Lệnh cắt</th>
                  <th className="py-2 px-3 font-bold text-right">SL cắt</th>
                  <th className="py-2 px-3 font-bold text-right">Tổng lỗi</th>
                  <th className="py-2 px-3 font-bold text-right">% lỗi</th>
                  <th className="py-2 pl-3 font-bold">Khâu lỗi nhiều nhất</th>
                </tr>
              </thead>
              <tbody>
                {thongKeLoi.map((tk) => (
                  <tr key={tk.maLenhCat} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-3">
                      <div className="font-bold text-slate-800">{tk.maLenhCat}</div>
                      <div className="text-xs text-slate-500">{tk.tenSP}</div>
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-700 tabular-nums">
                      {tk.tongSLCat.toLocaleString("vi-VN")}
                    </td>
                    <td className={`py-2 px-3 text-right font-black tabular-nums ${tk.tongLoi > 0 ? "text-rose-600" : "text-slate-400"}`}>
                      {tk.tongLoi.toLocaleString("vi-VN")}
                    </td>
                    <td className={`py-2 px-3 text-right font-bold tabular-nums ${tk.tiLeLoiChung >= 5 ? "text-rose-600" : tk.tiLeLoiChung > 0 ? "text-amber-600" : "text-slate-400"}`}>
                      {tk.tiLeLoiChung.toFixed(1)}%
                    </td>
                    <td className="py-2 pl-3 text-slate-600">
                      {tk.khauLoiNhieuNhat ? (
                        <span>
                          <b className="text-slate-800">{tk.khauLoiNhieuNhat.tenCongDoan}</b>
                          {" – "}{tk.khauLoiNhieuNhat.slLoi.toLocaleString("vi-VN")} SP
                          {tk.khauLoiNhieuNhat.nguoiTen ? ` (${tk.khauLoiNhieuNhat.nguoiTen})` : ""}
                        </span>
                      ) : (
                        <span className="text-slate-400">Không có lỗi</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

            <StageWorkList
        data={lcHT}
        stage="hoan-thien"
        stageKeyword="ui"
        getStagePC={(lc) => getHTPC(lc)?.[0]}
        onColorClick={(lc, mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
        onActionClick={(lc) => setViewDetailId(lc.id)}
        extraActionLabel="Đối soát"
        onExtraActionClick={(lc) => setSelectedDoiSoatLc(lc)}
        emptyMessage="Chưa có lô nào cần hoàn thiện"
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
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-4">
                    <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến độ chi tiết</span>
                  </div>
                  {htPCs.map((pc: any) => {
                    const tt = resolveEffectiveStageStatus(lc, pc);
                    const style = TRANG_THAI_CD_STYLE[tt] || TRANG_THAI_CD_STYLE["cho_giao"];
                    const key = `${lc.id}-${pc.id}`;

                    return (
                      <div key={pc.id} className={`rounded-xl border p-4 ${style.bg} border-current/20`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-black text-slate-800">{pc.tenCongDoan}</div>
                            <div className="text-xs text-slate-500">{pc.nguoiTen || "Chưa giao"}</div>
                          </div>
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold bg-white/70 border ${style.text}`}>
                            {TRANG_THAI_CD_LABELS[tt]}
                          </span>
                        </div>

                        {tt === "hoan_thanh" && (
                          <div className="mt-3 py-2.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm flex flex-col justify-center gap-1">
                            <div className="flex items-center gap-2 font-bold text-emerald-700">
                              <CheckCircle2 className="w-4 h-4" /> Xong: {pc.soLuongHoanThanh ?? (pc.soLuong || lc.tongSL)} Đạt
                            </div>
                            {(pc.soLuongLoi > 0) && (
                              <div className="text-xs text-rose-600 font-semibold pl-6">
                                ⚠️ Lỗi: {pc.soLuongLoi} SP - {pc.lyDoLoi}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}


                  <div className="border-t border-slate-100 pt-3 mt-2">
                    <button
                      onClick={() => setSelectedDoiSoatLc(lc)}
                      className="w-full py-2.5 rounded-xl bg-slate-50 text-sky-700 font-bold text-sm flex items-center justify-center gap-2 hover:bg-slate-100 transition-all border border-slate-200"
                    >
                      <ClipboardList className="w-4 h-4" /> Xem chi tiết đối soát tổng
                    </button>
                  </div>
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
          currentPCs={getHTPC(selectedMau.lc).filter((pc: any) => pc.trangThaiCD === "dang_lam")}
          onSave={(pcId, data) => { void handleSaveColorBatch([{ pcId, mauIdx: selectedMau.mauIdx, data }]); }}
          onSaveBatch={handleSaveColorBatch}
          onNextColor={(nextMau, nextIdx) => setSelectedMau(prev => prev ? {
            lc: prev.lc,
            mau: (typeof nextIdx === "number" ? prev.lc.dsMau?.[nextIdx] : undefined) || nextMau,
            mauIdx: nextIdx,
          } : null)}
        />
      )}

      {/* Modal Đối Soát */}
      <DoiSoatModal 
        isOpen={!!selectedDoiSoatLc}
        onClose={() => setSelectedDoiSoatLc(null)}
        lc={selectedDoiSoatLc}
        onNhapKho={handleNhapKho}
      />

      {viewDetailId && (
        <LenhCatModal isOpen editId={viewDetailId} onClose={() => setViewDetailId(null)} />
      )}
    </div>
  );
}
