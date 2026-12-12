"use client";

import { useState, useEffect, useMemo } from "react";
import {
  X,
  Check,
  AlertTriangle,
  Layers,
  Shirt,
  Factory,
  Calendar,
  Scissors,
  PackageCheck,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import type { KhoVai } from "@/lib/data/real-data";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import type {
  ThongTinDieuPhoi,
  TrangThaiVatTu,
  TrangThaiBo,
  TrangThaiNvt,
  BuocTienTrinh,
} from "@/lib/data/dieu-phoi-khsx-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import type { KhoVatTuInput, PhanTichVatTuLenhCat } from "@/lib/dieu-phoi-vat-tu";

interface DieuPhoiLenhCatModalProps {
  open: boolean;
  onClose: () => void;
  lenhCat: LenhCat | null;
  dieuPhoi: ThongTinDieuPhoi | null;
  analysis?: PhanTichVatTuLenhCat | null;
  liveKhoVai: KhoVai[];
  liveKhoPhuLieu: KhoVatTuInput[];
  onSave: (patch: Partial<ThongTinDieuPhoi>) => void;
  onZoomImg?: (url: string) => void;
}

export function DieuPhoiLenhCatModal({
  open,
  onClose,
  lenhCat,
  dieuPhoi,
  analysis,
  liveKhoVai,
  liveKhoPhuLieu,
  onSave,
  onZoomImg,
}: DieuPhoiLenhCatModalProps) {
  const { list: dsNcc } = useNhaCungCap();
  const [form, setForm] = useState<Partial<ThongTinDieuPhoi>>({});

  useEffect(() => {
    if (dieuPhoi) {
      setForm({ ...dieuPhoi });
    }
  }, [dieuPhoi, open]);

  const boOptions = useMemo(() => {
    return liveKhoPhuLieu.filter(
      (b) =>
        b.loai.toLowerCase().includes("bo") ||
        b.maVT.toUpperCase().startsWith("BO-") ||
        b.tenVT.toLowerCase().includes("bo ")
    );
  }, [liveKhoPhuLieu]);

  const xuongMayList = useMemo(() => {
    return dsNcc.filter((dt) => dt.loai.toLowerCase().includes("may"));
  }, [dsNcc]);

  const xuongInTheuList = useMemo(() => {
    return dsNcc.filter(
      (dt) => dt.loai.toLowerCase().includes("in") || dt.loai.toLowerCase().includes("thêu")
    );
  }, [dsNcc]);

  if (!open || !lenhCat) return null;

  const firstMau = lenhCat.dsMau?.[0];
  const imgUrl = firstMau?.img || firstMau?.imgQuan || "";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(form);
    toast.success(`Đã lưu điều phối lên Supabase cho lệnh cắt ${lenhCat.id}`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#0F3D4C] bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 border-b border-teal-500/20 px-5 py-4 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/20 border border-teal-500/30 flex items-center justify-center text-teal-300">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-teal-400 uppercase tracking-wider flex items-center gap-2">
                <span>ĐIỀU PHỐI VẬT TƯ &amp; TIẾN TRÌNH LỆNH CẮT</span>
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                <span className="font-mono text-slate-300">{lenhCat.id}</span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-white line-clamp-1">
                {lenhCat.tenSP} ({lenhCat.maSP}) · {(lenhCat.tongSLThucTe || lenhCat.tongSL).toLocaleString("vi-VN")} SP
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Thông tin vắn tắt sản phẩm */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
            <div
              className="relative w-16 h-16 rounded-xl overflow-hidden bg-white border border-slate-200 dark:border-slate-700 shrink-0 cursor-zoom-in group shadow-xs"
              onClick={() => imgUrl && onZoomImg && onZoomImg(imgUrl)}
              title="Xem ảnh lớn"
            >
              {imgUrl ? (
                <img src={imgUrl} alt={lenhCat.tenSP} className="w-full h-full object-cover group-hover:scale-110 transition duration-200" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">No img</div>
              )}
            </div>
            <div className="min-w-0 flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block text-[11px]">Loại sản phẩm</span>
                <b className="text-slate-800 dark:text-slate-200 font-medium">{lenhCat.loaiSP}</b>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">SL kế hoạch / thực tế</span>
                <b className="text-teal-600 dark:text-teal-400 font-black font-mono text-sm">
                  {(lenhCat.tongSL || 0).toLocaleString("vi-VN")}
                  {lenhCat.tongSLThucTe ? ` / ${lenhCat.tongSLThucTe.toLocaleString("vi-VN")}` : ""} SP
                </b>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Hạn hoàn thành</span>
                <b className="text-slate-800 dark:text-slate-200 font-mono">{lenhCat.hanHoanThanh || "Chưa set"}</b>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Màu sản xuất ({lenhCat.dsMau?.length || 0} màu)</span>
                <b className="text-slate-800 dark:text-slate-200 line-clamp-2">
                  {lenhCat.dsMau?.map((m) => m.ten).join(", ") || "Màu chuẩn"}
                </b>
              </div>
            </div>
          </div>

          {/* Bảng tóm tắt bóc tách thực tế từ Lệnh Cắt & Kho */}
          {analysis && (
            <div className="rounded-2xl border border-teal-200/80 dark:border-teal-900/50 bg-teal-50/30 dark:bg-teal-950/10 p-4 space-y-3">
              <div className="text-xs font-black uppercase tracking-wider text-teal-800 dark:text-teal-300 flex items-center justify-between flex-wrap gap-2">
                <span>Bóc Tách Định Mức Từ Lệnh Cắt vs Tồn Kho Thực Tế</span>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span>Vải cần: {analysis.tongVaiCanKg}kg (thiếu {analysis.tongVaiThieuKg}kg)</span>
                  <span>·</span>
                  <span>Bo cần: {analysis.tongBoCan.toLocaleString("vi-VN")} (thiếu {analysis.tongBoThieu.toLocaleString("vi-VN")})</span>
                  <span>·</span>
                  <span>NVT thiếu: {analysis.tongNvtThieuItems}/{analysis.tongNvtCanItems} mã</span>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-500 uppercase sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2">Nhóm</th>
                      <th className="text-left px-3 py-2">Mã / Tên vật tư</th>
                      <th className="text-right px-3 py-2">Cần</th>
                      <th className="text-right px-3 py-2">Tồn kho</th>
                      <th className="text-right px-3 py-2">Thiếu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...analysis.vaiItems, ...analysis.boItems, ...analysis.nvtItems].map((line) => (
                      <tr key={line.key}>
                        <td className="px-3 py-1.5 font-bold uppercase text-[10px]">
                          {line.nhom === "vai" ? (
                            <span className="text-amber-700">Vải</span>
                          ) : line.nhom === "bo" ? (
                            <span className="text-rose-700">Bo cổ</span>
                          ) : (
                            <span className="text-sky-700">NVT</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {line.tenVT}{" "}
                            {line.sku && <span className="font-mono text-[11px] text-slate-400">({line.sku})</span>}
                          </div>
                          {line.ghiChuChiTiet && (
                            <div className="text-[10px] text-slate-400 line-clamp-1">{line.ghiChuChiTiet}</div>
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-bold">
                          {line.canDung.toLocaleString("vi-VN")} {line.dvt}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono">
                          {(line.tonKho || 0).toLocaleString("vi-VN")} {line.dvt}
                        </td>
                        <td
                          className={`px-3 py-1.5 text-right font-mono font-bold ${
                            line.thieu > 0 || !line.matchedInKho ? "text-rose-600" : "text-emerald-600"
                          }`}
                        >
                          {!line.matchedInKho
                            ? "Chưa khớp kho"
                            : line.thieu > 0
                            ? `-${line.thieu.toLocaleString("vi-VN")} ${line.dvt}`
                            : "Đủ"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* KHỐI 1: VẢI */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-bold text-xs uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                  <Shirt className="w-4 h-4" /> 1. Vải (Kho vải)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({ ...p, trangThaiVai: p.trangThaiVai === "du_vai" ? "tu_dong" : "du_vai" }))
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                    form.trangThaiVai === "du_vai"
                      ? "bg-emerald-600 text-white"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {form.trangThaiVai === "du_vai" ? <Check className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                  <span>{form.trangThaiVai === "du_vai" ? "Đã đủ vải" : "Theo kho"}</span>
                </button>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Chọn vải chính đại diện:</label>
                <select
                  value={form.maVai || ""}
                  onChange={(e) => {
                    const sel = liveKhoVai.find((v) => v.maVT === e.target.value);
                    setForm((p) => ({
                      ...p,
                      maVai: e.target.value,
                      tenVai: sel?.tenVT || p.tenVai,
                      mauVai: sel?.mauSac || p.mauVai,
                    }));
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">-- Theo bảng màu lệnh cắt --</option>
                  {liveKhoVai.map((v) => (
                    <option key={v.maVT} value={v.maVT}>
                      {v.tenVT} ({v.maVT}) · Tồn: {v.tonKho} {v.dvt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-0.5">Trạng thái vải:</label>
                <select
                  value={form.trangThaiVai || "tu_dong"}
                  onChange={(e) => setForm((p) => ({ ...p, trangThaiVai: e.target.value as TrangThaiVatTu }))}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold"
                >
                  <option value="tu_dong">Tự động đối chiếu Kho Vải</option>
                  <option value="du_vai">Đã đủ vải (Xác nhận tay)</option>
                  <option value="thieu_vai">Thiếu vải (Cần đặt thêm)</option>
                  <option value="cho_nhap">Đang chờ nhập kho vải</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-0.5">Ghi chú vải:</label>
                <input
                  type="text"
                  value={form.ghiChuVai || ""}
                  onChange={(e) => setForm((p) => ({ ...p, ghiChuVai: e.target.value }))}
                  placeholder="Số cây, độ co giãn, ngày về..."
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            {/* KHỐI 2: BO CỔ */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-bold text-xs uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> 2. Bo Cổ (Kho Bo)
                </span>
                {analysis && !analysis.coBoCo ? (
                  <span className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    Không dùng bo
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({ ...p, trangThaiBo: p.trangThaiBo === "du_bo" ? "tu_dong" : "du_bo" }))
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                      form.trangThaiBo === "du_bo"
                        ? "bg-emerald-600 text-white"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    <PackageCheck className="w-3 h-3" />
                    <span>{form.trangThaiBo === "du_bo" ? "Đã đủ bo" : "Theo kho"}</span>
                  </button>
                )}
              </div>

              {analysis && !analysis.coBoCo ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-600 dark:text-slate-300 text-center">
                  Lệnh cắt loại <b>{lenhCat.loaiSP}</b> không sử dụng bo cổ dệt (chỉ <b>Áo trụ</b> &amp; <b>Bộ trụ</b> mới có bo cổ).
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Chọn mẫu Bo đại diện:</label>
                    <select
                      value={form.maBo || ""}
                      onChange={(e) => {
                        const sel = boOptions.find((b) => b.maVT === e.target.value);
                        setForm((p) => ({
                          ...p,
                          maBo: e.target.value,
                          tenBo: sel?.tenVT || p.tenBo,
                          mauBo: sel?.mauSac || p.mauBo,
                        }));
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="">-- Theo bảng màu / BOM lệnh cắt --</option>
                      {boOptions.map((b) => (
                        <option key={b.maVT} value={b.maVT}>
                          {b.tenVT} ({b.maVT}) · Tồn: {b.tonKho || 0} {b.dvt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-0.5">Trạng thái bo:</label>
                    <select
                      value={form.trangThaiBo || "tu_dong"}
                      onChange={(e) => setForm((p) => ({ ...p, trangThaiBo: e.target.value as TrangThaiBo }))}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold"
                    >
                      <option value="tu_dong">Tự động đối chiếu Kho Bo</option>
                      <option value="du_bo">Đã đủ bo (Xác nhận tay)</option>
                      <option value="thieu_bo">Thiếu bo (Cần liên hệ đặt ngay)</option>
                      <option value="cho_det">Đang chờ dệt bo về kho</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-0.5">Ghi chú bo cổ:</label>
                    <input
                      type="text"
                      value={form.ghiChuBo || ""}
                      onChange={(e) => setForm((p) => ({ ...p, ghiChuBo: e.target.value }))}
                      placeholder="Quy cách dệt bo, ngày giao bo..."
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs"
                    />
                  </div>
                </>
              )}
            </div>

            {/* KHỐI 3: PHỤ LIỆU / NVT KHÁC */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-bold text-xs uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                  <Package className="w-4 h-4" /> 3. Phụ liệu / NVT
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({ ...p, trangThaiNvt: p.trangThaiNvt === "du_nvt" ? "tu_dong" : "du_nvt" }))
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                    form.trangThaiNvt === "du_nvt"
                      ? "bg-emerald-600 text-white"
                      : "bg-sky-100 text-sky-800"
                  }`}
                >
                  <Check className="w-3 h-3" />
                  <span>{form.trangThaiNvt === "du_nvt" ? "Đã đủ NVT" : "Theo kho"}</span>
                </button>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-0.5">Trạng thái phụ liệu / NVT:</label>
                <select
                  value={form.trangThaiNvt || "tu_dong"}
                  onChange={(e) => setForm((p) => ({ ...p, trangThaiNvt: e.target.value as TrangThaiNvt }))}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold"
                >
                  <option value="tu_dong">Tự động đối chiếu Kho Phụ liệu</option>
                  <option value="du_nvt">Đã đủ toàn bộ NVT (Xác nhận tay)</option>
                  <option value="thieu_nvt">Thiếu NVT (Cần đặt bù ngay)</option>
                  <option value="cho_nhap">Đã đặt NCC — đang chờ về</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-0.5">Ghi chú phụ liệu (Nút, dây kéo, nhãn...):</label>
                <input
                  type="text"
                  value={form.ghiChuNvt || ""}
                  onChange={(e) => setForm((p) => ({ ...p, ghiChuNvt: e.target.value }))}
                  placeholder="VD: Đã đặt thẻ bài bên Hải Nam..."
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>

          {/* KHỐI 4: ĐIỀU PHỐI GIA CÔNG */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 shadow-xs space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5 pb-2 border-b border-slate-100 dark:border-slate-800">
              <Factory className="w-4 h-4" /> 4. Điều Phối Xưởng Gia Công (May &amp; In / Thêu)
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Xưởng may gia công:</label>
                <select
                  value={form.maXuongMay || ""}
                  onChange={(e) => {
                    const sel = xuongMayList.find((dt) => dt.ma_ncc === e.target.value);
                    setForm((p) => ({
                      ...p,
                      maXuongMay: e.target.value,
                      tenXuongMay: sel?.ten_ncc || "",
                      sdtXuongMay: sel?.sdt || "",
                    }));
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">-- Chọn xưởng may đối tác --</option>
                  {xuongMayList.map((dt) => (
                    <option key={dt.ma_ncc} value={dt.ma_ncc}>
                      {dt.ten_ncc} ({dt.ma_ncc}) · {dt.loai}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Xưởng in / thêu / dập:</label>
                <select
                  value={form.maXuongInTheu || ""}
                  onChange={(e) => {
                    const sel = xuongInTheuList.find((dt) => dt.ma_ncc === e.target.value);
                    setForm((p) => ({
                      ...p,
                      maXuongInTheu: e.target.value,
                      tenXuongInTheu: sel?.ten_ncc || "",
                      sdtXuongInTheu: sel?.sdt || "",
                    }));
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">-- Chọn xưởng in/thêu đối tác --</option>
                  {xuongInTheuList.map((dt) => (
                    <option key={dt.ma_ncc} value={dt.ma_ncc}>
                      {dt.ten_ncc} ({dt.ma_ncc}) · {dt.loai}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* KHỐI 5: TIẾN TRÌNH & THỜI GIAN */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 shadow-xs space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5 pb-2 border-b border-slate-100 dark:border-slate-800">
              <Calendar className="w-4 h-4" /> 5. Tiến Trình Sản Xuất &amp; Thời Gian
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Bước tiến trình hiện tại:</label>
                <select
                  value={form.buocHienTai || "chuan_bi"}
                  onChange={(e) => setForm((p) => ({ ...p, buocHienTai: e.target.value as BuocTienTrinh }))}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="chuan_bi">1. Chuẩn bị (Vải &amp; Bo &amp; NVT)</option>
                  <option value="cat">2. Đang cắt vải</option>
                  <option value="in_theu">3. Đang in / thêu</option>
                  <option value="may">4. Đang may ráp</option>
                  <option value="qc_hoan_thien">5. Đang QC &amp; Ủi đóng gói</option>
                  <option value="hoan_thanh">✓ Hoàn thành đơn hàng</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Ngày giao xưởng:</label>
                <input
                  type="date"
                  value={form.ngayGiaoXuong || ""}
                  onChange={(e) => setForm((p) => ({ ...p, ngayGiaoXuong: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Hạn hoàn thành (Deadline):</label>
                <input
                  type="date"
                  value={form.hanHoanThanh || lenhCat.hanHoanThanh || ""}
                  onChange={(e) => setForm((p) => ({ ...p, hanHoanThanh: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Ghi chú điều phối tổng hợp:</label>
              <textarea
                value={form.ghiChuDieuPhoi || ""}
                onChange={(e) => setForm((p) => ({ ...p, ghiChuDieuPhoi: e.target.value }))}
                placeholder="Nhập ghi chú những gì cần chuẩn bị gấp để kịp tiến độ gia công..."
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs min-h-16"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-md transition cursor-pointer flex items-center gap-2"
            >
              <Check className="w-4 h-4" /> Lưu Điều Phối Lên Supabase
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
