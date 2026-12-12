import { useState } from "react";
import { ResponsiveModal } from "./ui/ResponsiveModal";
import { LenhCat } from "@/lib/data/lenh-cat-store";
import { sortPhanCongTheoQuyTrinh, tinhTongKetCuoiLenhCat } from "@/lib/data/cong-doan-helper";
import { isNhapKhoStage } from "@/lib/production-stage-order";
import { Scissors, CheckCircle2, Warehouse, AlertTriangle, Printer, Copy, BellRing } from "lucide-react";
import { toast } from "sonner";
import { formatVNDShort } from "@/components/ui/utils";
import { supabase } from "@/lib/supabase/client";
import ImageLightbox from "@/components/ui/ImageLightbox";

type DoiSoatModalProps = {
  isOpen: boolean;
  onClose: () => void;
  lc: LenhCat | null;
  onGiaCong?: (lc: LenhCat, tongLoi: number, lydo: string) => void;
  onNhapKho?: (lc: LenhCat, tongDat: number) => void;
};

export function DoiSoatModal({ isOpen, onClose, lc, onGiaCong, onNhapKho }: DoiSoatModalProps) {
  const [printStageId, setPrintStageId] = useState<string>("ALL");
  const [zoomImage, setZoomImage] = useState<string | null>(null);

  const handlePrint = (stageId: string) => {
    setPrintStageId(stageId);
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const handlePushNotification = async (pc: any) => {
    if (!pc.nguoiTen) {
      toast.error("Chưa có thông tin người nhận việc để gửi thông báo!");
      return;
    }
    
    const toastId = toast.loading(`Đang gửi thông báo đến ${pc.nguoiTen}...`);
    
    try {
      const { data, error } = await supabase.functions.invoke('send-push', { 
        body: { 
          type: "NEW_TASK",
          record: { 
            nguoiPhuTrach: pc.nguoiTen,
            congDoan: pc.tenCongDoan,
            lenhCatId: lc?.id || "N/A"
          } 
        } 
      });

      if (error) throw error;
      if (data?.status === 'ignored') {
        throw new Error(data.reason === 'no_subscription' ? "Xưởng chưa đăng ký nhận thông báo" : "Dữ liệu không hợp lệ");
      }
      
      toast.success(`Đã báo (Ring!) sang máy của ${pc.nguoiTen}`, { id: toastId });
    } catch (error: any) {
      toast.error(`Chưa gửi được: ${error.message || "Lỗi không xác định"}`, { id: toastId });
    }
  };

  if (!lc) return null;

  // Tính toán số liệu chuẩn xuyên suốt 10 bước quy trình
  const tongKet = tinhTongKetCuoiLenhCat(lc);
  const catThucTe = tongKet.catThucTe;
  const tongDat = tongKet.tongDat > 0 || tongKet.finalStage ? tongKet.tongDat : catThucTe;
  let tongLoi = 0;
  let dsLoi: string[] = [];

  // Sắp xếp danh sách công đoạn theo đúng thứ tự quy trình chuẩn
  const phanCongList = sortPhanCongTheoQuyTrinh(lc.phanCong || []);

  return (
    <>
    <ResponsiveModal open={isOpen} onClose={onClose} title={`Đối Soát Tổng Hợp: ${lc.id}`} maxWidth="4xl" fullScreenMobile={true}>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #print-area, #print-area * { visibility: visible; }
          #print-area { position: absolute; left: 0; top: 0; width: 100%; }
          .vaul-drawer { display: none !important; }
        }
      `}</style>
      <div className="p-4 sm:p-5 space-y-5 animate-fade-in text-slate-800 print:hidden">
        {/* Tiêu đề & Thông tin cơ bản */}
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-black text-slate-800">{lc.tenSP} ({lc.maSP})</h3>
            <p className="text-sm font-semibold text-slate-500 mt-1">SL Cắt thực tế: <span className="text-sky-600 font-bold">{catThucTe.toLocaleString()}</span> SP</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => toast.success("Đã copy dữ liệu đối soát!")} className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition">
              <Copy className="w-4 h-4" />
            </button>
            <button onClick={() => handlePrint("ALL")} className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition">
              <Printer className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bảng phân tích chi tiết */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase font-bold tracking-wide border-b border-slate-200 whitespace-nowrap">
                <tr>
                  <th className="px-4 py-3 min-w-[130px]">Khâu (Phiếu)</th>
                  <th className="px-4 py-3 min-w-[160px]">Người/Xưởng TH</th>
                  <th className="px-4 py-3 text-right min-w-[80px]">SL Giao</th>
                  <th className="px-4 py-3 text-right min-w-[80px]">SL Đạt</th>
                  <th className="px-4 py-3 text-right min-w-[80px]">SL Lỗi</th>
                  <th className="px-4 py-3 min-w-[120px]">Ghi chú Lỗi</th>
                  <th className="px-4 py-3 text-center min-w-[100px]">Bằng chứng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="hover:bg-slate-50/50">
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-between group">
                      <span className="font-bold text-slate-700">Tổ Cắt</span>
                      <button onClick={() => handlePrint("cat")} className="p-1 text-slate-400 hover:text-sky-600 rounded transition" title="In phiếu Tổ Cắt">
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">Nội bộ</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-500">{(lc.tongSL || 0).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600">{catThucTe.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400">-</td>
                  <td className="px-4 py-3 text-slate-500 text-xs">-</td>
                  <td className="px-4 py-3 text-center text-slate-400">-</td>
                </tr>
                {phanCongList.map((pc, idx) => {
                  const slGiao = pc.soLuong || catThucTe || lc.tongSL || 0;
                  const slDat = pc.soLuongHoanThanh ?? (pc.trangThaiCD === "hoan_thanh" ? slGiao : 0);
                  const slLoi = pc.soLuongLoi ?? 0;

                  if (!isNhapKhoStage(pc) && slLoi > 0) {
                    tongLoi += slLoi;
                    dsLoi.push(`${pc.tenCongDoan}: ${slLoi} lỗi (${pc.lyDoLoi || "Không có lý do"})`);
                  }

                  return (
                    <tr key={pc.id || idx} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-between group">
                          <span className="font-bold text-slate-700">{pc.tenCongDoan}</span>
                          <button onClick={() => handlePrint(pc.id)} className="p-1 text-slate-400 hover:text-sky-600 rounded transition" title={`In phiếu ${pc.tenCongDoan}`}>
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div className="flex items-center justify-between group/notify">
                          <span className="truncate pr-2">{pc.nguoiTen || "-"}</span>
                          {pc.nguoiTen && (
                            <button 
                              onClick={() => handlePushNotification(pc)}
                              className="p-1 text-slate-400 hover:text-amber-500 rounded transition shrink-0"
                              title={`Nhắc việc ${pc.tenCongDoan} đến ${pc.nguoiTen}`}
                            >
                              <BellRing className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-500">{slGiao.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600">{slDat > 0 ? slDat.toLocaleString() : "-"}</td>
                      <td className={`px-4 py-3 text-right font-mono font-bold ${slLoi > 0 ? "text-rose-600" : "text-slate-400"}`}>
                        {slLoi > 0 ? slLoi.toLocaleString() : "-"}
                      </td>
                      <td className="px-4 py-3 text-xs text-rose-600 font-medium max-w-[150px] truncate" title={pc.lyDoLoi}>
                        {pc.lyDoLoi || "-"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {pc.bangChungURLs?.map((url: string, i: number) => (
                            <img 
                              key={i} 
                              src={url} 
                              alt="Bằng chứng" 
                              className="w-7 h-7 object-cover rounded shadow-sm cursor-pointer border border-slate-200 hover:scale-110 transition-transform" 
                              onClick={() => setZoomImage(url)} 
                            />
                          ))}
                          {pc.chuKy && (
                            <img 
                              src={pc.chuKy} 
                              alt="Chữ ký" 
                              className="w-7 h-7 object-contain rounded shadow-sm cursor-pointer border border-slate-200 bg-white hover:scale-110 transition-transform" 
                              onClick={() => setZoomImage(pc.chuKy)} 
                            />
                          )}
                          {(!pc.bangChungURLs || pc.bangChungURLs.length === 0) && !pc.chuKy && (
                            <span className="text-slate-300">-</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-rose-50/50 border-t-2 border-slate-200">
                <tr>
                  <td colSpan={3} className="px-4 py-3 font-black text-slate-800 text-right uppercase">Tổng Lỗi Lũy Kế:</td>
                  <td className="px-4 py-3 text-right font-mono font-black text-rose-600 text-lg" colSpan={2}>
                    {tongLoi.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs text-rose-700 font-medium" colSpan={2}>Báo Gia Công Lỗi</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Nút Hành động */}
        <div className="grid grid-cols-2 gap-3 mt-6">
          <button
            onClick={() => {
              if (onNhapKho) onNhapKho(lc, tongDat);
              onClose();
            }}
            disabled={lc.trangThai === "HoanThanh" || tongDat <= 0 || phanCongList.some(pc => !isNhapKhoStage(pc) && pc.trangThaiCD !== "hoan_thanh")}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black hover:from-emerald-600 hover:to-teal-600 flex items-center justify-center gap-2 shadow-lg shadow-emerald-200 transition-all hover:scale-[1.02] disabled:opacity-50 disabled:scale-100 disabled:cursor-not-allowed"
          >
            <Warehouse className="w-5 h-5" />
            Nhập {tongDat.toLocaleString()} SP Kho TP
          </button>
          
          <button
            onClick={() => {
              if (onGiaCong) onGiaCong(lc, tongLoi, dsLoi.join(" | "));
              onClose();
            }}
            disabled={tongLoi <= 0}
            className="w-full py-3.5 rounded-xl bg-rose-100 text-rose-700 font-black flex items-center justify-center gap-2 shadow-sm border border-rose-200 transition-all hover:bg-rose-200 hover:scale-[1.02] disabled:opacity-50 disabled:scale-100"
          >
            <AlertTriangle className="w-5 h-5" />
            Bàn giao Gia công lỗi ({tongLoi})
          </button>
        </div>
      </div>

      {/* === GIAO DIỆN IN (Chỉ hiển thị khi in) === */}
      <div id="print-area" className="hidden print:block p-0 text-black w-full" style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
        <style type="text/css">
          {`
            @media print {
              @page {
                size: auto;
                margin: 8mm;
              }
              body > *:not(.print-modal-root) {
                display: none !important;
              }
              html, body {
                width: 100%;
                margin: 0 !important;
                padding: 0 !important;
                background: white !important;
              }
              #print-area {
                width: 100%;
                display: block;
              }
            }
          `}
        </style>
        {printStageId === "ALL" ? (
          <>
            <div className="text-center mb-6 border-b-2 border-black pb-4">
              <h1 className="text-2xl font-black uppercase tracking-wider">Phiếu Đối Soát Lệnh Cắt</h1>
              <p className="text-base font-bold mt-1">Mã Lệnh Cắt: {lc.id}</p>
              <p className="text-sm mt-1">Sản phẩm: {lc.tenSP} ({lc.maSP})</p>
              <p className="text-sm mt-1">Ngày in: {new Date().toLocaleDateString("vi-VN")} {new Date().toLocaleTimeString("vi-VN")}</p>
            </div>
            
            <div className="mb-4">
              <h2 className="font-bold text-lg border-b border-gray-300 pb-2 mb-2">1. Thông tin Khởi nguồn</h2>
              <div className="flex justify-between px-4">
                <p>SL Cắt dự kiến: <strong className="font-mono">{lc.tongSL}</strong></p>
                <p>SL Cắt thực tế: <strong className="text-lg font-mono">{catThucTe}</strong></p>
              </div>
            </div>

            <h2 className="font-bold text-lg border-b border-gray-300 pb-2 mb-2 mt-6">2. Chi tiết các khâu sản xuất</h2>
            <table className="w-full text-sm text-left border-collapse border border-black mt-2">
              <thead>
                <tr className="bg-gray-200">
                  <th className="border border-black px-3 py-2 text-center w-12">STT</th>
                  <th className="border border-black px-3 py-2 w-48">Khâu (Phiếu)</th>
                  <th className="border border-black px-3 py-2">Xưởng/Người nhận</th>
                  <th className="border border-black px-3 py-2 text-right w-24">SL Giao</th>
                  <th className="border border-black px-3 py-2 text-right w-24">SL Đạt</th>
                  <th className="border border-black px-3 py-2 text-right w-24">SL Lỗi</th>
                  <th className="border border-black px-3 py-2 w-48">Ghi chú / Chữ ký</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black px-3 py-3 text-center">1</td>
                  <td className="border border-black px-3 py-3 font-bold">Tổ Cắt</td>
                  <td className="border border-black px-3 py-3">Nội bộ</td>
                  <td className="border border-black px-3 py-3 text-right font-mono font-bold">{lc.tongSL}</td>
                  <td className="border border-black px-3 py-3 text-right font-mono font-bold">{catThucTe}</td>
                  <td className="border border-black px-3 py-3 text-right font-mono">-</td>
                  <td className="border border-black px-3 py-3 text-right"></td>
                </tr>
                {phanCongList.map((pc, idx) => {
                  const slGiao = pc.soLuong || catThucTe || lc.tongSL || 0;
                  const slDat = pc.soLuongHoanThanh ?? (pc.trangThaiCD === "hoan_thanh" ? slGiao : 0);
                  const slLoi = pc.soLuongLoi ?? 0;
                  return (
                    <tr key={pc.id} className="print:break-inside-avoid">
                      <td className="border border-black px-3 py-3 text-center">{idx + 2}</td>
                      <td className="border border-black px-3 py-3 font-bold">{pc.tenCongDoan}</td>
                      <td className="border border-black px-3 py-3">{pc.nguoiTen || "-"}</td>
                      <td className="border border-black px-3 py-3 text-right font-mono font-bold">{slGiao}</td>
                      <td className="border border-black px-3 py-3 text-right font-mono font-bold">{slDat > 0 ? slDat : "-"}</td>
                      <td className="border border-black px-3 py-3 text-right font-mono font-bold">{slLoi > 0 ? slLoi : "-"}</td>
                      <td className="border border-black px-3 py-3 text-xs italic">{pc.lyDoLoi || ""}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="bg-gray-200 font-bold">
                  <td colSpan={5} className="border border-black px-3 py-3 text-right uppercase">Tổng Lỗi Lũy Kế:</td>
                  <td colSpan={2} className="border border-black px-3 py-3 text-left font-mono text-lg">{tongLoi} SP</td>
                </tr>
              </tfoot>
            </table>

            <div className="mt-16 flex justify-between px-16">
              <div className="text-center">
                <p className="font-bold text-base">Người lập phiếu</p>
                <p className="text-xs italic mt-1">(Ký và ghi rõ họ tên)</p>
              </div>
              <div className="text-center">
                <p className="font-bold text-base">Quản lý xưởng</p>
                <p className="text-xs italic mt-1">(Ký và ghi rõ họ tên)</p>
              </div>
            </div>
          </>
        ) : (
          (() => {
            const isCat = printStageId === "cat";
            const stage = isCat ? { tenCongDoan: "Tổ Cắt", nguoiTen: "Nội bộ", soLuong: lc.tongSL } : phanCongList.find(p => p.id === printStageId);
            const slGiao = stage?.soLuong || catThucTe || lc.tongSL || 0;
            
            return (
              <div className="w-full border-2 border-black p-4 sm:p-6 print:p-4 rounded-lg text-sm sm:text-base print:text-[13px] flex flex-col overflow-hidden bg-white box-border print:h-[99vh]">
                {/* Header: Company Info */}
                <div className="flex flex-col sm:flex-row print:flex-row items-center sm:items-start print:items-start justify-between border-b-2 border-black pb-3 print:pb-3 mb-4 print:mb-4 gap-3 print:gap-3 shrink-0">
                  <div className="flex items-center gap-3 sm:gap-4 print:gap-3">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 print:w-16 print:h-16 bg-gray-200 border-2 border-black flex items-center justify-center font-black text-lg sm:text-xl print:text-lg tracking-tighter shrink-0">
                      LOGO
                    </div>
                    <div>
                      <h2 className="text-base sm:text-xl print:text-lg font-black uppercase">Công ty TNHH Dệt may Giàu Sang</h2>
                      <p className="text-xs sm:text-sm print:text-[11px] font-semibold mt-1 print:mt-1">MST: 0318507560 · Hotline: 0774.480.916</p>
                      <p className="text-xs sm:text-sm print:text-[11px]">Đ/C: 12/39 Xuân Thới Thượng 58C, Hóc Môn, HCM</p>
                    </div>
                  </div>
                  <div className="text-center sm:text-right print:text-right shrink-0">
                    <h1 className="text-xl sm:text-3xl print:text-xl font-black uppercase tracking-widest text-gray-800">PHIẾU CÔNG ĐOẠN</h1>
                    <p className="font-mono text-sm sm:text-lg print:text-base font-bold mt-2 print:mt-2 border border-black inline-block px-3 print:px-2 py-1 print:py-0.5 bg-gray-100">
                      Mã LC: {lc.id}
                    </p>
                  </div>
                </div>

                {/* Ticket Details */}
                <div className="flex flex-col sm:flex-row print:flex-row justify-between gap-4 sm:gap-6 print:gap-4 mb-4 print:mb-4 shrink-0">
                  <div className="space-y-2 print:space-y-1 flex-1">
                    <p><span className="font-bold w-24 sm:w-28 print:w-24 inline-block">Sản phẩm:</span> {lc.tenSP} ({lc.maSP})</p>
                    <p><span className="font-bold w-24 sm:w-28 print:w-24 inline-block">Ngày giao:</span> {new Date().toLocaleDateString("vi-VN")}</p>
                  </div>
                  <div className="space-y-2 print:space-y-1 flex-1">
                    <p><span className="font-bold w-28 sm:w-32 print:w-28 inline-block">Công đoạn:</span> <span className="uppercase font-black text-base sm:text-lg print:text-base underline decoration-2">{stage?.tenCongDoan || "Không xác định"}</span></p>
                    <p><span className="font-bold w-28 sm:w-32 print:w-28 inline-block">Xưởng nhận:</span> <span className="font-bold">{stage?.nguoiTen || "...................................."}</span></p>
                  </div>
                </div>

                {/* Main Table for the specific stage */}
                <div className="w-full mb-4 print:mb-4 overflow-hidden shrink-0">
                  <table className="w-full text-left border-collapse border-2 border-black">
                    <thead>
                      <tr className="bg-gray-100 text-xs sm:text-base print:text-[12px] uppercase">
                        <th className="border border-black px-2 sm:px-4 py-2 sm:py-3 print:py-1.5">Nội dung</th>
                        <th className="border border-black px-2 sm:px-4 py-2 sm:py-3 print:py-1.5 text-center w-1/5">SL Giao</th>
                        <th className="border border-black px-2 sm:px-4 py-2 sm:py-3 print:py-1.5 text-center w-1/5">SL Đạt</th>
                        <th className="border border-black px-2 sm:px-4 py-2 sm:py-3 print:py-1.5 text-center w-1/5">SL Lỗi</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-black px-2 sm:px-4 py-4 sm:py-6 print:py-3 font-bold text-sm sm:text-lg print:text-[13px]">Giao việc: {stage?.tenCongDoan}</td>
                        <td className="border border-black px-2 sm:px-4 py-4 sm:py-6 print:py-3 text-center font-mono font-black text-lg sm:text-2xl print:text-lg">{slGiao}</td>
                        <td className="border border-black px-2 sm:px-4 py-4 sm:py-6 print:py-3 text-center font-mono text-xl print:text-lg"></td>
                        <td className="border border-black px-2 sm:px-4 py-4 sm:py-6 print:py-3 text-center font-mono text-xl print:text-lg"></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                
                {/* Notes & Defects area - FLEX GROW to fill empty space! */}
                <div className="border border-black p-3 sm:p-4 print:p-3 mb-4 print:mb-4 bg-gray-50 flex flex-col print:flex-1 min-h-[100px]">
                  <span className="font-bold mb-2 print:mb-2 text-sm sm:text-base print:text-[13px]">Ghi chú (Lý do lỗi/Yêu cầu đặc biệt):</span>
                  <div className="border-b border-dotted border-gray-400 mt-2 print:mt-2 flex-1 min-h-[20px]"></div>
                  <div className="border-b border-dotted border-gray-400 mt-2 print:mt-2 flex-1 min-h-[20px]"></div>
                  <div className="border-b border-dotted border-gray-400 mt-2 print:mt-2 flex-1 min-h-[20px]"></div>
                </div>

                {/* Signatures */}
                <div className="flex justify-between px-4 sm:px-10 print:px-8 mt-auto pt-2 shrink-0">
                  <div className="text-center w-2/5">
                    <p className="font-black text-sm sm:text-lg print:text-[14px]">NGƯỜI GIAO VIỆC</p>
                    <p className="text-xs italic mt-1 print:text-[11px]">(Ký và ghi rõ họ tên)</p>
                    <div className="mt-12 sm:mt-16 print:mt-12 border-b border-dashed border-gray-400 w-full mx-auto"></div>
                  </div>
                  <div className="text-center w-2/5">
                    <p className="font-black text-sm sm:text-lg print:text-[14px]">NGƯỜI NHẬN VIỆC</p>
                    <p className="text-xs italic mt-1 print:text-[11px]">(Ký và ghi rõ họ tên)</p>
                    <div className="mt-12 sm:mt-16 print:mt-12 border-b border-dashed border-gray-400 w-full mx-auto"></div>
                  </div>
                </div>
                
                {/* Footer cutoff line */}
                <div className="mt-4 sm:mt-6 print:mt-4 text-center text-[10px] sm:text-xs print:text-[10px] text-gray-500 flex items-center gap-2 shrink-0">
                  <div className="h-px bg-dashed border-t border-dashed border-gray-400 flex-1"></div>
                  <Scissors className="w-3 h-3 sm:w-4 sm:h-4 print:w-3 print:h-3" /> Liên 1: Lưu xưởng - Liên 2: Giao xưởng/người nhận
                  <div className="h-px bg-dashed border-t border-dashed border-gray-400 flex-1"></div>
                </div>
              </div>
            );
          })()
        )}
      </div>
    </ResponsiveModal>
      {/* Lightbox for Evidence Images */}
      {zoomImage && (
        <ImageLightbox src={zoomImage} onClose={() => setZoomImage(null)} />
      )}
    </>
  );
}
