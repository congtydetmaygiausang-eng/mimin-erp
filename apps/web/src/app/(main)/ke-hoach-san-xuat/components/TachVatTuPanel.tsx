"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Package, Send, Layers, CheckSquare, Square } from "lucide-react";
import { toast } from "sonner";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { useSession } from "@/components/session-provider";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import {
  gomVatTuTheoNhom,
  type KeHoach30NgayItem,
  type DongVatTuTachRa,
} from "@/lib/data/ke-hoach-30-ngay-store";

interface Props {
  open: boolean;
  onClose: () => void;
  items: KeHoach30NgayItem[];
}

function fmtSo(n: number, soThapPhan = 0): string {
  return n.toLocaleString("vi-VN", { minimumFractionDigits: soThapPhan, maximumFractionDigits: soThapPhan });
}

function taoMaPhieu(maNcc: string): string {
  const d = new Date();
  const ngay = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PDN-${ngay}-${(maNcc || "NCC").slice(0, 6)}-${rand}`;
}

function taoId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `pdn-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function TachVatTuPanel({ open, onClose, items }: Props) {
  const { list: dsNcc } = useNhaCungCap();
  const { saveOrder } = usePhieuDatNcc();
  const { user } = useSession();

  // maNcc đã chọn cho từng dòng vật tư, key = "nhóm||tên"
  const [chonNcc, setChonNcc] = useState<Record<string, string>>({});
  // NCC + đơn giá mặc định đọc từ kho theo tên vật tư
  const [nccTheoKho, setNccTheoKho] = useState<Record<string, string>>({});
  const [giaTheoKho, setGiaTheoKho] = useState<Record<string, number>>({});
  // Đơn giá người dùng sửa tay, key giống chonNcc
  const [giaSua, setGiaSua] = useState<Record<string, string>>({});
  // NCC tổng cho từng nhóm (áp dụng hàng loạt)
  const [nccNhom, setNccNhom] = useState<Record<string, string>>({});
  // Các dòng được tick chọn (mặc định true nếu chưa bỏ tick)
  const [unselectedKeys, setUnselectedKeys] = useState<Record<string, boolean>>({});
  const [dangGui, setDangGui] = useState(false);

  const nhomVatTu = useMemo(() => gomVatTuTheoNhom(items), [items]);

  useEffect(() => {
    if (!open || !isSupabaseEnabled || !supabase) return;
    void supabase
      .from("kho")
      .select("ten_vt, mau_sac, ma_ncc, don_gia")
      .then(({ data }) => {
        if (!data) return;
        const mapNcc: Record<string, string> = {};
        const mapGia: Record<string, number> = {};
        (data as { ten_vt: string; mau_sac: string | null; ma_ncc: string | null; don_gia: number | null }[]).forEach((r) => {
          const gia = Number(r.don_gia) || 0;
          if (r.ma_ncc) {
            if (r.ten_vt) mapNcc[r.ten_vt] = r.ma_ncc;
            if (r.mau_sac) mapNcc[r.mau_sac] = r.ma_ncc;
          }
          if (gia > 0) {
            if (r.ten_vt) mapGia[r.ten_vt] = gia;
            if (r.mau_sac) mapGia[r.mau_sac] = gia;
          }
        });
        setNccTheoKho(mapNcc);
        setGiaTheoKho(mapGia);
      });
  }, [open]);

  if (!open) return null;

  const khoaDong = (d: DongVatTuTachRa) => `${d.nhom}||${d.ten}`;
  const isRowChecked = (d: DongVatTuTachRa) => !unselectedKeys[khoaDong(d)];
  const nccCuaDong = (d: DongVatTuTachRa) => chonNcc[khoaDong(d)] ?? nccTheoKho[d.ten] ?? "";

  const toggleAllInGroup = (danhSach: DongVatTuTachRa[]) => {
    const allChecked = danhSach.every((d) => isRowChecked(d));
    setUnselectedKeys((prev) => {
      const next = { ...prev };
      for (const d of danhSach) {
        if (allChecked) next[khoaDong(d)] = true;
        else delete next[khoaDong(d)];
      }
      return next;
    });
  };

  const applyBulkNccToGroup = (nhom: string, danhSach: DongVatTuTachRa[], maNcc: string) => {
    if (!maNcc) {
      toast.warning(`Vui lòng chọn nhà cung cấp cho nhóm "${nhom}"`);
      return;
    }
    const checkedRows = danhSach.filter((d) => isRowChecked(d));
    const targets = checkedRows.length > 0 ? checkedRows : danhSach;
    setChonNcc((prev) => {
      const next = { ...prev };
      for (const d of targets) {
        next[khoaDong(d)] = maNcc;
      }
      return next;
    });
    toast.success(`Đã chọn "${tenNcc(maNcc)}" cho ${targets.length} màu/vật tư trong "${nhom}"!`);
  };
  const giaCuaDong = (d: DongVatTuTachRa): number => {
    const sua = giaSua[khoaDong(d)];
    if (sua !== undefined && sua !== "") return Number(sua) || 0;
    return giaTheoKho[d.ten] ?? 0;
  };
  /** Vải tính theo kg; phụ liệu bán theo kg (nút, thun) thì nhân trên số kg, còn lại nhân trên số cái. */
  const soLuongTinhTien = (d: DongVatTuTachRa) => (d.soLuongKg !== undefined ? d.soLuongKg : d.soLuong);
  const thanhTien = (d: DongVatTuTachRa) => soLuongTinhTien(d) * giaCuaDong(d);
  const tongVon = nhomVatTu.reduce((s, g) => s + g.danhSach.reduce((s2, d) => s2 + thanhTien(d), 0), 0);

  const tenNcc = (maNcc: string) => dsNcc.find((n) => n.ma_ncc === maNcc)?.ten_ncc || maNcc;

  /** Tạo 1 phiếu đặt cho 1 nhà cung cấp, gồm các dòng vật tư đã chọn NCC đó. */
  const taoPhieuChoNcc = async (maNcc: string, dong: DongVatTuTachRa[], tenNhom: string) => {
    const now = new Date().toISOString();
    await saveOrder({
      id: taoId(),
      maPhieu: taoMaPhieu(maNcc),
      ngayDat: now.slice(0, 10),
      ngayGiao: "",
      nguoiTao: user?.name || "POLOMIMIN",
      // Bên đặt hàng luôn là công ty POLOMIMIN
      maKhachHang: "POLOMIMIN",
      maNcc,
      maVatTu: "",
      tenVatTu: dong.map((d) => d.ten).join(", ").slice(0, 200),
      mauSac: "",
      quyCach: tenNhom,
      donVi: dong[0]?.donVi || "cái",
      soLuong: dong.reduce((s, d) => s + d.soLuong, 0),
      donGiaMua: dong.length === 1 ? giaCuaDong(dong[0]) : 0,
      donGiaBan: 0,
      phiVanChuyen: 0,
      chiPhiKhac: 0,
      thueVat: 0,
      giaoThangKhach: false,
      diaChiGiao: "",
      ghiChu: `POLOMIMIN đặt ${tenNhom} — tách tự động từ Kế Hoạch Sản Xuất 30 Ngày (${dong.length} vật tư)`,
      hinhAnh: [],
      items: dong.map((d) => ({
        id: taoId(),
        maVatTu: "",
        tenVatTu: d.ten,
        mauSac: "",
        quyCach: d.nhom,
        donVi: d.donVi,
        soLuong: d.soLuong,
        donGiaMua: giaCuaDong(d),
        donGiaBan: 0,
        hinhAnh: "",
      })),
      trangThai: "Nháp",
      createdAt: now,
    });
  };

  /**
   * Chuyển đặt NCC cho TỪNG LOẠI vật tư (vd bấm ở nhóm "Vải Chính").
   * Trong 1 loại nếu các dòng gán nhiều NCC khác nhau thì tách thành nhiều phiếu, mỗi NCC 1 phiếu.
   */
  const chuyenDatTheoNhom = async (nhom: string, danhSach: DongVatTuTachRa[]) => {
    const checkedRows = danhSach.filter((d) => isRowChecked(d));
    if (checkedRows.length === 0) {
      toast.error(`Chưa chọn dòng nào trong nhóm "${nhom}"`);
      return;
    }
    const theoNcc = new Map<string, DongVatTuTachRa[]>();
    checkedRows.forEach((d) => {
      const ncc = nccCuaDong(d);
      if (!ncc) return;
      if (!theoNcc.has(ncc)) theoNcc.set(ncc, []);
      theoNcc.get(ncc)!.push(d);
    });

    if (theoNcc.size === 0) {
      toast.error(`Chưa chọn nhà cung cấp cho vật tư nhóm "${nhom}"`);
      return;
    }

    setDangGui(true);
    try {
      for (const [maNcc, dong] of theoNcc) {
        await taoPhieuChoNcc(maNcc, dong, nhom);
      }
      const chuaChon = danhSach.length - Array.from(theoNcc.values()).reduce((s, v) => s + v.length, 0);
      toast.success(
        `POLOMIMIN đã đặt ${nhom}: tạo ${theoNcc.size} phiếu (${Array.from(theoNcc.keys()).map(tenNcc).join(", ")})` +
          (chuaChon > 0 ? ` · còn ${chuaChon} vật tư chưa chọn NCC` : "")
      );
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không tạo được lệnh đặt NCC");
    } finally {
      setDangGui(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-teal-200 dark:border-teal-900 shadow-sm overflow-hidden">
      <div className="bg-gradient-to-r from-teal-700 to-emerald-700 text-white px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5" />
          <div>
            <h2 className="font-black text-sm sm:text-base">Tách Nguyên Vật Tư &amp; Phụ Liệu</h2>
            <p className="text-[11px] text-teal-100/90 mt-0.5">
              Bóc tách theo từng loại từ Kế Hoạch Chính Thức, chọn NCC rồi chuyển thành lệnh đặt hàng
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer" title="Thu gọn">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        {nhomVatTu.length === 0 ? (
          <div className="text-center text-slate-400 text-sm py-6">
            Chưa có vật tư nào để tách. Hãy nhập Màu Vải / Phụ Liệu cho các dòng Kế Hoạch Chính Thức.
          </div>
        ) : (
          nhomVatTu.map((g) => {
            const allChecked = g.danhSach.every((d) => isRowChecked(d));
            const checkedCount = g.danhSach.filter((d) => isRowChecked(d)).length;
            const isVaiGroup = g.nhom.toLowerCase().includes("vải") || g.danhSach.some((d) => d.donVi === "kg");
            const tongKgNhom = g.danhSach.reduce((s, d) => s + (d.donVi === "kg" ? d.soLuong : d.soLuongKg || 0), 0);
            const tongCayNhom = tongKgNhom / 20;
            return (
            <div key={g.nhom} className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              <div className="bg-slate-50 dark:bg-slate-800/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => toggleAllInGroup(g.danhSach)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-700 cursor-pointer"
                    title="Chọn / bỏ chọn tất cả dòng trong nhóm"
                  >
                    {allChecked ? <CheckSquare className="w-4 h-4 text-emerald-600" /> : <Square className="w-4 h-4 text-slate-400" />}
                    <span>Chọn tất cả ({checkedCount}/{g.danhSach.length})</span>
                  </button>
                  <div className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-teal-600" /> {g.nhom}
                    <span className="font-normal text-slate-500 tabular-nums">
                      · {g.danhSach.length} loại
                      {isVaiGroup && tongKgNhom > 0 ? ` · ${fmtSo(tongKgNhom, 1)} kg (≈ ${fmtSo(tongCayNhom, 1)} cây)` : ""}
                      {" · "}
                      {fmtSo(g.danhSach.reduce((s, d) => s + thanhTien(d), 0))}đ
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={nccNhom[g.nhom] || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNccNhom((prev) => ({ ...prev, [g.nhom]: val }));
                      if (val) applyBulkNccToGroup(g.nhom, g.danhSach, val);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold outline-none max-w-[210px]"
                    title="Chọn 1 nhà cung cấp áp dụng cho tất cả màu đang chọn"
                  >
                    <option value="">
                      {isVaiGroup ? "— Chọn NCC nhuộm cho tất cả màu —" : "— Chọn NCC cho tất cả —"}
                    </option>
                    {dsNcc.map((n) => (
                      <option key={n.ma_ncc} value={n.ma_ncc}>
                        {n.ten_ncc}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => applyBulkNccToGroup(g.nhom, g.danhSach, nccNhom[g.nhom] || "")}
                    className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    Áp dụng tất cả
                  </button>
                  <button
                    type="button"
                    disabled={dangGui}
                    onClick={() => chuyenDatTheoNhom(g.nhom, g.danhSach)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" /> Chuyển Đặt NCC
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-[28px_1fr_145px_110px_110px_185px] gap-2 px-3 py-1.5 text-[10px] font-bold text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <div className="text-center">✓</div>
                <div>Vật tư</div>
                <div className="text-right">Số lượng (≈ cây)</div>
                <div className="text-right">Đơn giá</div>
                <div className="text-right">Thành tiền</div>
                <div>Nhà cung cấp</div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {g.danhSach.map((d) => {
                  const checked = isRowChecked(d);
                  const soCay = d.donVi === "kg" ? d.soLuong / 20 : d.soLuongKg !== undefined ? d.soLuongKg / 20 : null;
                  return (
                  <div
                    key={khoaDong(d)}
                    className={`grid grid-cols-[28px_1fr_145px_110px_110px_185px] gap-2 items-center px-3 py-2 text-xs ${
                      checked ? "" : "opacity-50"
                    }`}
                  >
                    <div className="flex justify-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setUnselectedKeys((prev) => {
                            const next = { ...prev };
                            if (checked) next[khoaDong(d)] = true;
                            else delete next[khoaDong(d)];
                            return next;
                          })
                        }
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </div>
                    <div className="font-semibold text-slate-700 dark:text-slate-300 truncate" title={d.ten}>
                      {d.ten}
                    </div>
                    <div className="text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-bold">
                      {fmtSo(d.soLuong, d.donVi === "kg" ? 1 : 0)} {d.donVi}
                      {soCay !== null && soCay > 0 && (
                        <span className="block text-[10px] text-teal-700 dark:text-teal-400 font-semibold">
                          ≈ {fmtSo(soCay, 1)} cây (20kg)
                        </span>
                      )}
                      {d.soLuongKg !== undefined && d.donVi !== "kg" && (
                        <span className="block text-[10px] text-slate-400 font-normal">≈{fmtSo(d.soLuongKg, 2)} kg</span>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={giaSua[khoaDong(d)] ?? (giaTheoKho[d.ten] ? String(giaTheoKho[d.ten]) : "")}
                      onChange={(e) => setGiaSua((c) => ({ ...c, [khoaDong(d)]: e.target.value }))}
                      placeholder="Đơn giá"
                      title={`Đơn giá / ${d.soLuongKg !== undefined ? "kg" : d.donVi}`}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right tabular-nums text-xs outline-none"
                    />
                    <div className="text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {thanhTien(d) > 0 ? fmtSo(thanhTien(d)) + "đ" : "–"}
                    </div>
                    <select
                      value={nccCuaDong(d)}
                      onChange={(e) => setChonNcc((c) => ({ ...c, [khoaDong(d)]: e.target.value }))}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                    >
                      <option value="">— Chọn nhà cung cấp —</option>
                      {dsNcc.map((n) => (
                        <option key={n.ma_ncc} value={n.ma_ncc}>{n.ten_ncc}</option>
                      ))}
                    </select>
                  </div>
                  );
                })}
              </div>
            </div>
            );
          })
        )}

        {tongVon > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-4 py-3">
            <div className="text-xs font-bold">TỔNG VỐN VẬT TƯ DỰ TRÙ</div>
            <div className="text-lg font-black font-mono text-emerald-400">{fmtSo(tongVon)}đ</div>
          </div>
        )}

      </div>
    </div>
  );
}
