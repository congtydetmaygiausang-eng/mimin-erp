"use client";

import { useState } from "react";
import { X, Plus, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { createKeHoach30Ngay } from "@/lib/data/ke-hoach-30-ngay-store";

const LOAI_SP_LIST = ["Bộ Trụ", "Áo Trụ lẻ", "Bộ Tròn", "Áo Tròn lẻ", "Quần"];
const PHUONG_PHAP_LIST = ["In", "Thêu", "Phối"];

interface DongMa {
  id: string;
  loaiSP: string;
  maSP: string;
  tongSL: string;
  soMau: string;
  phuongPhap: string;
}

interface BulkGen {
  loaiSP: string;
  mucTieu: string;
  slMoiMa: string;
  soMau: string;
  maGoc: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onDone: () => void | Promise<void>;
  existingCount: number;
}

function taoId(): string {
  return `d${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
}

export function KeHoach30NgayQuickGenModal({ open, onClose, onDone, existingCount }: Props) {
  const [dongs, setDongs] = useState<DongMa[]>([
    { id: taoId(), loaiSP: LOAI_SP_LIST[0], maSP: "", tongSL: "", soMau: "4", phuongPhap: "" },
  ]);
  const [dangTao, setDangTao] = useState(false);
  const [bulk, setBulk] = useState<BulkGen>({ loaiSP: LOAI_SP_LIST[0], mucTieu: "", slMoiMa: "", soMau: "4", maGoc: "" });

  if (!open) return null;

  /** Mã SP tự nhảy số theo mã dòng cuối cùng (vd: B-TRU-03 -> gợi ý B-TRU-04). */
  const maTiepTheo = (loaiSP: string): string => {
    const cungLoai = dongs.filter((x) => x.loaiSP === loaiSP && x.maSP.trim());
    const maCuoi = cungLoai[cungLoai.length - 1]?.maSP || dongs[dongs.length - 1]?.maSP;
    if (!maCuoi) return "";
    const match = maCuoi.match(/^(.*?)(\d+)$/);
    if (!match) return "";
    const [, prefix, so] = match;
    const soMoi = String(Number(so) + 1).padStart(so.length, "0");
    return `${prefix}${soMoi}`;
  };

  const themDong = (loaiSP?: string) => {
    const loai = loaiSP || LOAI_SP_LIST[0];
    const goiY = maTiepTheo(loai);
    setDongs((d) => [...d, { id: taoId(), loaiSP: loai, maSP: goiY, tongSL: "", soMau: "4", phuongPhap: "" }]);
  };

  const soMaCanTao =
    Number(bulk.mucTieu) > 0 && Number(bulk.slMoiMa) > 0 ? Math.floor(Number(bulk.mucTieu) / Number(bulk.slMoiMa)) : 0;

  const tuDongTaoMa = () => {
    if (soMaCanTao <= 0) return;
    const prefix = bulk.maGoc.trim() || bulk.loaiSP.replace(/\s+/g, "").slice(0, 4).toUpperCase();
    const maMoi: DongMa[] = Array.from({ length: soMaCanTao }, (_, i) => ({
      id: taoId(),
      loaiSP: bulk.loaiSP,
      maSP: `${prefix}-${String(i + 1).padStart(2, "0")}`,
      tongSL: bulk.slMoiMa,
      soMau: bulk.soMau || "1",
      phuongPhap: "",
    }));
    setDongs((d) => {
      const cu = d.filter((x) => x.maSP.trim() || Number(x.tongSL) > 0);
      return [...cu, ...maMoi];
    });
    toast.success(`Đã tự động tạo ${soMaCanTao} mã (${prefix}-01 .. ${prefix}-${String(soMaCanTao).padStart(2, "0")}), mỗi mã ${bulk.soMau || 1} màu`);
  };

  const xoaDong = (id: string) => setDongs((d) => d.filter((x) => x.id !== id));

  const suaDong = (id: string, patch: Partial<DongMa>) => {
    setDongs((d) => d.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };

  const tongSoDongSeTao = dongs.reduce((s, d) => {
    const soMau = Math.max(1, Math.round(Number(d.soMau) || 0));
    return d.maSP.trim() && Number(d.tongSL) > 0 ? s + soMau : s;
  }, 0);

  const handleTao = async () => {
    const hopLe = dongs.filter((d) => d.maSP.trim() && Number(d.tongSL) > 0 && Number(d.soMau) > 0);
    if (hopLe.length === 0) {
      toast.error("Chưa có mã nào hợp lệ (cần Mã SP, Tổng SL > 0, Số Màu > 0)");
      return;
    }
    setDangTao(true);
    try {
      let thuTu = existingCount + 1;
      let tongDongTao = 0;
      for (const d of hopLe) {
        const soMau = Math.max(1, Math.round(Number(d.soMau)));
        const tongSL = Number(d.tongSL);
        const slMoiMau = Math.round(tongSL / soMau);
        for (let i = 0; i < soMau; i++) {
          await createKeHoach30Ngay({
            thuTu: thuTu++,
            maSP: d.maSP.trim(),
            loaiSP: d.phuongPhap ? `${d.loaiSP} ${d.phuongPhap}` : d.loaiSP,
            hinhAnh: "",
            mauAo: "",
            mauQuan: "",
            mauBoCo: "",
            giaiDoan: 1,
            trangThai: "du_kien",
            slKeHoach: slMoiMau,
            dmVaiChinh: 0,
            dmBoCo: 0,
            hoaHutCat: 5,
            hoaHutNhuom: 8,
            slBoCo: slMoiMau,
            lungThun: "",
            dayKeo: "",
            nut: "",
            baoBi: "",
            nhan: "",
            theBai: "",
            nhipGiao: "",
            ngayBatDau: "",
            ngayKetThuc: "",
            ghiChu: "",
          });
          tongDongTao++;
        }
      }
      await onDone();
      toast.success(`Đã tạo ${tongDongTao} dòng Dự Kiến — vào từng dòng chọn màu cụ thể`);
      onClose();
      setDongs([{ id: taoId(), loaiSP: LOAI_SP_LIST[0], maSP: "", tongSL: "", soMau: "4", phuongPhap: "" }]);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không tạo được kế hoạch");
    } finally {
      setDangTao(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-900 shadow-sm overflow-hidden">
      <div className="bg-gradient-to-r from-emerald-700 to-teal-700 text-white px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5" />
          <div>
            <h2 className="font-black text-sm sm:text-base">Lập Kế Hoạch Nhanh Theo Loại SP</h2>
            <p className="text-[11px] text-emerald-100/90 mt-0.5">
              Nhập Mục Tiêu + Mã SP ngay trong 1 bảng — hệ thống tự chia đều SL cho mỗi màu
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer" title="Thu gọn">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-5">
            {/* TẠO HÀNG LOẠT THEO MỤC TIÊU: mục tiêu + SL/mã + số màu -> tự tính số mã cần tạo */}
            <div className="mb-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 p-3">
              <div className="text-xs font-bold text-amber-800 dark:text-amber-300 mb-2">
                Tạo Hàng Loạt Theo Mục Tiêu (vd: mục tiêu 10.000, mỗi mã 500 SP, 4 màu → tự tạo 20 mã)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">Loại SP</label>
                  <select
                    value={bulk.loaiSP}
                    onChange={(e) => setBulk((b) => ({ ...b, loaiSP: e.target.value }))}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                  >
                    {LOAI_SP_LIST.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">Mục Tiêu (Loại)</label>
                  <input
                    type="number"
                    min={0}
                    value={bulk.mucTieu}
                    onChange={(e) => setBulk((b) => ({ ...b, mucTieu: e.target.value }))}
                    placeholder="vd: 10000"
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">SL Mỗi Mã</label>
                  <input
                    type="number"
                    min={1}
                    value={bulk.slMoiMa}
                    onChange={(e) => setBulk((b) => ({ ...b, slMoiMa: e.target.value }))}
                    placeholder="vd: 500"
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">Số Màu Mỗi Mã</label>
                  <input
                    type="number"
                    min={1}
                    value={bulk.soMau}
                    onChange={(e) => setBulk((b) => ({ ...b, soMau: e.target.value }))}
                    placeholder="vd: 4"
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">Mã Gốc (tiền tố, không bắt buộc)</label>
                  <input
                    type="text"
                    value={bulk.maGoc}
                    onChange={(e) => setBulk((b) => ({ ...b, maGoc: e.target.value }))}
                    placeholder="vd: B-TRU"
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between mt-3">
                <div className="text-[11px] text-amber-700 dark:text-amber-400">
                  {soMaCanTao > 0
                    ? `→ Sẽ tự động tạo ${soMaCanTao} mã sản phẩm, mỗi mã ${bulk.soMau || 1} màu`
                    : "Nhập Mục Tiêu + SL Mỗi Mã để tính số mã cần tạo"}
                </div>
                <button
                  type="button"
                  disabled={soMaCanTao <= 0}
                  onClick={tuDongTaoMa}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  Tự Động Tạo {soMaCanTao > 0 ? soMaCanTao : ""} Mã
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-bold text-slate-600 dark:text-slate-300">Bảng phân bổ Mã SP theo Loại SP</div>
              <button
                type="button"
                onClick={() => themDong()}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-emerald-100 dark:hover:bg-emerald-950/70"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm mã
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              <div className="overflow-x-auto">
                <div className="min-w-[760px]">
                  <div className="grid grid-cols-[110px_100px_150px_110px_80px_70px_70px_50px] gap-2 bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-xs font-bold px-3 py-2">
                    <div>Loại SP</div>
                    <div>Mẫu Thiết Kế</div>
                    <div>Tên Sản Phẩm</div>
                    <div>Mã SP</div>
                    <div className="text-right">Tổng SL</div>
                    <div className="text-right">Số Màu</div>
                    <div className="text-right">SL/Màu</div>
                    <div className="text-center">Xóa</div>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dongs.map((d) => {
                      const soMau = Math.max(1, Math.round(Number(d.soMau) || 0));
                      const tenSanPham = d.phuongPhap ? `${d.loaiSP} ${d.phuongPhap}` : d.loaiSP;
                      return (
                        <div
                          key={d.id}
                          className="grid grid-cols-[110px_100px_150px_110px_80px_70px_70px_50px] gap-2 items-center px-3 py-2 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-xs"
                        >
                          <select
                            value={d.loaiSP}
                            onChange={(e) => suaDong(d.id, { loaiSP: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                          >
                            {LOAI_SP_LIST.map((l) => (
                              <option key={l} value={l}>{l}</option>
                            ))}
                          </select>

                          <select
                            value={d.phuongPhap}
                            onChange={(e) => suaDong(d.id, { phuongPhap: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                          >
                            <option value="">— Không —</option>
                            {PHUONG_PHAP_LIST.map((p) => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>

                          <div className="font-semibold text-slate-700 dark:text-slate-300 truncate" title={tenSanPham}>
                            {tenSanPham}
                          </div>

                          <input
                            type="text"
                            value={d.maSP}
                            onChange={(e) => suaDong(d.id, { maSP: e.target.value })}
                            placeholder="vd: B-15"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono outline-none"
                          />

                          <input
                            type="number"
                            min={0}
                            value={d.tongSL}
                            onChange={(e) => suaDong(d.id, { tongSL: e.target.value })}
                            placeholder="0"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono outline-none"
                          />

                          <input
                            type="number"
                            min={1}
                            value={d.soMau}
                            onChange={(e) => suaDong(d.id, { soMau: e.target.value })}
                            placeholder="1"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono outline-none"
                          />

                          <div className="text-right font-mono text-slate-500">
                            {Number(d.tongSL) > 0 ? Math.round(Number(d.tongSL) / soMau).toLocaleString("vi-VN") : "–"}
                          </div>

                          <div className="text-center">
                            <button
                              type="button"
                              onClick={() => xoaDong(d.id)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between">
            <div className="text-xs text-slate-500">
              Sẽ tạo <span className="font-bold text-emerald-700 dark:text-emerald-400">{tongSoDongSeTao}</span> dòng Dự Kiến (mỗi màu 1 dòng, bạn chọn màu cụ thể sau)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={dangTao || tongSoDongSeTao === 0}
                onClick={handleTao}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer"
              >
                {dangTao ? "Đang tạo..." : `Tạo Kế Hoạch (${tongSoDongSeTao} dòng)`}
              </button>
            </div>
          </div>
        </div>
  );
}
