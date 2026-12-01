"use client";

import { useEffect, useMemo, useState } from "react";
import { Droplets, CheckCircle2, Package, Loader2, Plus, X, History, Factory } from "lucide-react";
import { toast } from "sonner";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { nhapKho } from "@/lib/inventory-engine";
import { formatVND, type KhoVai } from "@/lib/data/real-data";
import { getAllMeNhuom } from "@/lib/yarn-production-chain";
import { MeNhuomStep, NghiemThuMauStep } from "@/app/(main)/san-xuat-erp/components/FlowQuick";
import { Modal } from "@/app/(main)/san-xuat-erp/components/ui-blocks";
import { Eye } from "lucide-react";

const TRANG_THAI_ME_DA_XONG = ["Hoàn thành", "Hủy"];

type LoVaiMoc = {
  id: string;
  maLoMoc?: string;
  maLenhDet?: string;
  loaiVai?: string;
  soKg: number;
  soCay: number;
  soKgLoi: number;
  ngayNhap: string;
  kho?: string;
  trangThai?: string;
};

/** Các nhóm vật tư là vải mộc cần nhuộm — khớp với `tenNhom` do TachVatTuPanel tạo. */
const NHOM_VAI_CAN_NHUOM = ["Vải Chính", "Vải Bo / Phối"];
/** Nhãn quy cách gán cho lệnh nhuộm tạo thủ công, ngoài Kế Hoạch 30 Ngày. */
const QUY_CACH_NGOAI_KE_HOACH = "Nhuộm Ngoài Kế Hoạch";
const TRANG_THAI_DA_XONG = ["Hoàn thành", "Đã giao", "Đã hủy"];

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

/** Tìm đúng mã vải (SKU) trong kho theo tên màu — ưu tiên khớp tên, rồi tới màu sắc. */
function timMaVaiTheoTen(inventory: KhoVai[], ten: string): KhoVai | undefined {
  const target = ten.trim().toLowerCase();
  return (
    inventory.find((v) => v.tenVT.trim().toLowerCase() === target) ||
    inventory.find((v) => v.mauSac?.trim().toLowerCase() === target)
  );
}

/** Modal xem đầy đủ chi tiết 1 phiếu đặt nhuộm — dùng chung cho thẻ đang chờ và thẻ đã hoàn thành. */
function ChiTietPhieuNhuomModal({
  phieu,
  tenNcc,
  onClose,
}: {
  phieu: PhieuDatNccPhuLieu;
  tenNcc: (maNcc: string) => string;
  onClose: () => void;
}) {
  const items = phieu.items && phieu.items.length > 0
    ? phieu.items
    : [{ id: phieu.id, tenVatTu: phieu.tenVatTu, soLuong: phieu.soLuong, donGiaMua: phieu.donGiaMua }];
  const tongTien = items.reduce((s, it) => s + it.soLuong * (it.donGiaMua || 0), 0);

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-teal-700">{phieu.maPhieu}</span>
            <span className="rounded-full bg-amber-100 dark:bg-amber-950/40 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              {phieu.trangThai}
            </span>
          </div>
          <div className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {tenNcc(phieu.maNcc)} · Quy cách: {phieu.quyCach} · Đặt ngày {phieu.ngayDat}
          </div>
          {phieu.ghiChu && <div className="mt-1 text-xs italic text-slate-500">{phieu.ghiChu}</div>}
        </div>

        <div>
          <div className="mb-1 text-xs font-bold text-slate-500">Danh sách màu/vật tư</div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="p-2 text-left">Màu vải</th>
                  <th className="p-2 text-right">SL đặt</th>
                  <th className="p-2 text-right">Đơn giá</th>
                  <th className="p-2 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2 font-semibold">{it.tenVatTu}</td>
                    <td className="p-2 text-right font-mono">{it.soLuong.toLocaleString("vi-VN")} kg</td>
                    <td className="p-2 text-right font-mono">{formatVND(it.donGiaMua || 0)}</td>
                    <td className="p-2 text-right font-mono font-semibold">{formatVND(it.soLuong * (it.donGiaMua || 0))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold">
                  <td className="p-2" colSpan={3}>Tổng tiền</td>
                  <td className="p-2 text-right">{formatVND(tongTien)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div>
          <div className="mb-1 text-xs font-bold text-slate-500">Lịch sử trạng thái</div>
          {phieu.lichSuTrangThai && phieu.lichSuTrangThai.length > 0 ? (
            <div className="space-y-2">
              {[...phieu.lichSuTrangThai].reverse().map((h, i) => (
                <div key={i} className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{h.trangThai}</span>
                    <span className="text-slate-400">{h.thoiGian?.slice(0, 16).replace("T", " ")}</span>
                  </div>
                  <div className="text-slate-500">{h.nguoiCapNhat}{h.ghiChu ? ` · ${h.ghiChu}` : ""}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-400">Chưa có lịch sử cập nhật trạng thái.</div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** 1 thẻ phiếu đặt nhuộm — dùng chung cho cả phiếu từ Kế Hoạch 30 Ngày và phiếu tạo tay. */
function PhieuNhuomCard({
  phieu,
  tenNcc,
  inventory,
  nguoiDung,
  onReload,
}: {
  phieu: PhieuDatNccPhuLieu;
  tenNcc: (maNcc: string) => string;
  inventory: KhoVai[];
  nguoiDung?: { name?: string } | null;
  onReload: () => void;
}) {
  const { updateStatus } = usePhieuDatNcc();
  const [slThucNhan, setSlThucNhan] = useState<Record<string, string>>({});
  const [phieuGiaoNhan, setPhieuGiaoNhan] = useState("");
  const [dangXuLy, setDangXuLy] = useState(false);
  const [hienChiTiet, setHienChiTiet] = useState(false);

  const items = phieu.items && phieu.items.length > 0
    ? phieu.items
    : [{ id: phieu.id, tenVatTu: phieu.tenVatTu, soLuong: phieu.soLuong, donGiaMua: phieu.donGiaMua }];

  const slNhap = (itemId: string, macDinh: number) => {
    const v = slThucNhan[itemId];
    return v !== undefined ? v : String(macDinh);
  };

  const xacNhanNhapKho = async () => {
    const khongKhop: string[] = [];
    setDangXuLy(true);
    try {
      for (const item of items) {
        const sl = Number(slNhap(item.id, item.soLuong)) || 0;
        if (sl <= 0) continue;
        const vai = timMaVaiTheoTen(inventory, item.tenVatTu);
        if (!vai) {
          khongKhop.push(item.tenVatTu);
          continue;
        }
        nhapKho(vai.maVT, sl, nguoiDung, `Nhập vải nhuộm từ ${tenNcc(phieu.maNcc)} — ${phieu.maPhieu}`, {
          donGia: item.donGiaMua || vai.donGia,
          nguonNhap: tenNcc(phieu.maNcc),
          nguoiThucHien: nguoiDung?.name,
        });
      }

      if (khongKhop.length === items.length) {
        toast.error(`Không tìm thấy mã vải khớp tên: ${khongKhop.join(", ")}. Chưa nhập kho.`);
        return;
      }

      const soPhieu = phieuGiaoNhan.trim();
      await updateStatus(
        phieu.id,
        "Hoàn thành",
        nguoiDung?.name || "MIMIN",
        soPhieu ? `Đã nhập kho theo phiếu giao nhận: ${soPhieu}` : "Đã xác nhận nhập kho vải nhuộm"
      );

      onReload();
      toast.success(
        `Đã nhập kho ${items.length - khongKhop.length}/${items.length} vật tư từ phiếu ${phieu.maPhieu}` +
          (khongKhop.length > 0 ? ` · ${khongKhop.length} vật tư chưa khớp mã vải trong kho` : "")
      );
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không xác nhận được nhập kho");
    } finally {
      setDangXuLy(false);
    }
  };

  return (
    <div className="card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          <Package className="w-4 h-4 text-teal-600" />
          <span className="font-mono font-bold text-teal-700">{phieu.maPhieu}</span>
          <span className="text-slate-400">·</span>
          <span className="font-semibold">{tenNcc(phieu.maNcc)}</span>
          {phieu.ghiChu && (
            <>
              <span className="text-slate-400">·</span>
              <span className="text-slate-500 italic truncate max-w-[260px]" title={phieu.ghiChu}>{phieu.ghiChu}</span>
            </>
          )}
          <span className="rounded-full bg-amber-100 dark:bg-amber-950/40 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            {phieu.trangThai}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setHienChiTiet(true)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:text-teal-800 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" /> Xem chi tiết
          </button>
          <div className="text-xs text-slate-400">Đặt ngày {phieu.ngayDat}</div>
        </div>
      </div>
      {hienChiTiet && <ChiTietPhieuNhuomModal phieu={phieu} tenNcc={tenNcc} onClose={() => setHienChiTiet(false)} />}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <div className="grid grid-cols-[1fr_110px_110px_130px] gap-2 px-3 py-1.5 text-[10px] font-bold text-slate-400 bg-slate-50 dark:bg-slate-800/60">
          <div>Màu vải</div>
          <div className="text-right">SL đặt</div>
          <div className="text-right">Đơn giá</div>
          <div className="text-right">SL thực nhận</div>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((item) => (
            <div key={item.id} className="grid grid-cols-[1fr_110px_110px_130px] gap-2 items-center px-3 py-2 text-xs">
              <div className="font-semibold text-slate-700 dark:text-slate-300 truncate">{item.tenVatTu}</div>
              <div className="text-right font-mono text-slate-500">{item.soLuong.toLocaleString("vi-VN")} kg</div>
              <div className="text-right font-mono text-slate-500">{formatVND(item.donGiaMua || 0)}</div>
              <input
                type="number"
                min={0}
                value={slNhap(item.id, item.soLuong)}
                onChange={(e) => setSlThucNhan((c) => ({ ...c, [item.id]: e.target.value }))}
                className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono text-xs outline-none"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="text"
          value={phieuGiaoNhan}
          onChange={(e) => setPhieuGiaoNhan(e.target.value)}
          placeholder="Số phiếu giao nhận của NCC (không bắt buộc)"
          className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
        />
        <button
          type="button"
          disabled={dangXuLy}
          onClick={xacNhanNhapKho}
          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          {dangXuLy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          Xác Nhận Nhập Kho
        </button>
      </div>
    </div>
  );
}

/** 1 thẻ phiếu nhuộm ĐÃ HOÀN THÀNH (đã xác nhận nhập kho) — chỉ hiển thị, không còn thao tác. */
function PhieuNhuomHoanThanhCard({
  phieu,
  tenNcc,
}: {
  phieu: PhieuDatNccPhuLieu;
  tenNcc: (maNcc: string) => string;
}) {
  const items = phieu.items && phieu.items.length > 0
    ? phieu.items
    : [{ id: phieu.id, tenVatTu: phieu.tenVatTu, soLuong: phieu.soLuong, donGiaMua: phieu.donGiaMua }];
  const lanHoanThanhGanNhat = [...(phieu.lichSuTrangThai || [])].reverse().find((h) => h.trangThai === "Hoàn thành");
  const [hienChiTiet, setHienChiTiet] = useState(false);

  return (
    <div className="card p-4 space-y-2 border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span className="font-mono font-bold text-emerald-700">{phieu.maPhieu}</span>
          <span className="text-slate-400">·</span>
          <span className="font-semibold">{tenNcc(phieu.maNcc)}</span>
          <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            Đã nhập kho
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setHienChiTiet(true)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" /> Xem chi tiết
          </button>
          <div className="text-xs text-slate-400">
            {lanHoanThanhGanNhat ? `Hoàn thành ${lanHoanThanhGanNhat.thoiGian.slice(0, 10)}` : `Cập nhật ${(phieu.updatedAt || "").slice(0, 10)}`}
          </div>
        </div>
      </div>
      {hienChiTiet && <ChiTietPhieuNhuomModal phieu={phieu} tenNcc={tenNcc} onClose={() => setHienChiTiet(false)} />}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
        {items.map((item) => (
          <span key={item.id}>
            <b className="text-slate-800 dark:text-slate-200">{item.tenVatTu}</b>: {item.soLuong.toLocaleString("vi-VN")} kg
          </span>
        ))}
      </div>

      {lanHoanThanhGanNhat?.ghiChu && (
        <div className="text-[11px] text-emerald-700 dark:text-emerald-400 italic">{lanHoanThanhGanNhat.ghiChu}</div>
      )}
    </div>
  );
}

/** Form tạo lệnh nhuộm tay — làm hàng đặt gấp/mẫu, không qua Kế Hoạch 30 Ngày. */
function TaoLenhNhuomNgoaiKeHoach({
  inventory,
  onDone,
  onClose,
}: {
  inventory: KhoVai[];
  onDone: () => void;
  onClose: () => void;
}) {
  const { list: dsNcc } = useNhaCungCap();
  const { saveOrder } = usePhieuDatNcc();
  const dsNccNhuom = useMemo(() => dsNcc.filter((n) => n.loai === "Nhuộm"), [dsNcc]);

  const [maNcc, setMaNcc] = useState("");
  const [tenMau, setTenMau] = useState("");
  const [soKg, setSoKg] = useState("");
  const [donGia, setDonGia] = useState("");
  const [lyDo, setLyDo] = useState("");
  const [dangLuu, setDangLuu] = useState(false);

  const chonMau = (ten: string) => {
    setTenMau(ten);
    const vai = timMaVaiTheoTen(inventory, ten);
    if (vai && vai.donGia > 0) setDonGia(String(vai.donGia));
  };

  const taoLenh = async () => {
    if (!maNcc) { toast.error("Chọn nhà cung cấp nhuộm"); return; }
    if (!tenMau.trim()) { toast.error("Nhập tên màu vải"); return; }
    const kg = Number(soKg) || 0;
    if (kg <= 0) { toast.error("Nhập số kg cần nhuộm"); return; }

    setDangLuu(true);
    try {
      const now = new Date().toISOString();
      const gia = Number(donGia) || 0;
      await saveOrder({
        id: taoId(),
        maPhieu: taoMaPhieu(maNcc),
        ngayDat: now.slice(0, 10),
        ngayGiao: "",
        nguoiTao: "POLOMIMIN",
        maKhachHang: "POLOMIMIN",
        maNcc,
        maVatTu: "",
        tenVatTu: tenMau.trim(),
        mauSac: tenMau.trim(),
        quyCach: QUY_CACH_NGOAI_KE_HOACH,
        donVi: "kg",
        soLuong: kg,
        donGiaMua: gia,
        donGiaBan: 0,
        phiVanChuyen: 0,
        chiPhiKhac: 0,
        thueVat: 0,
        giaoThangKhach: false,
        diaChiGiao: "",
        ghiChu: lyDo.trim() || "Lệnh nhuộm ngoài kế hoạch",
        hinhAnh: [],
        items: [{ id: taoId(), maVatTu: "", tenVatTu: tenMau.trim(), mauSac: tenMau.trim(), quyCach: QUY_CACH_NGOAI_KE_HOACH, donVi: "kg", soLuong: kg, donGiaMua: gia, donGiaBan: 0, hinhAnh: "" }],
        trangThai: "Nháp",
        createdAt: now,
      });
      toast.success(`Đã tạo lệnh nhuộm ${kg.toLocaleString("vi-VN")}kg "${tenMau.trim()}" ngoài kế hoạch`);
      onDone();
      onClose();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không tạo được lệnh nhuộm");
    } finally {
      setDangLuu(false);
    }
  };

  return (
    <div className="card p-4 space-y-3 border-sky-300 dark:border-sky-800">
      <div className="flex items-center justify-between">
        <div className="text-sm font-bold text-sky-800 dark:text-sky-300 flex items-center gap-1.5">
          <Droplets className="w-4 h-4" /> Tạo Lệnh Nhuộm Ngoài Kế Hoạch
        </div>
        <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <X className="w-4 h-4 text-slate-400" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="text-xs opacity-70">Nhà cung cấp nhuộm *</label>
          <select
            value={maNcc}
            onChange={(e) => setMaNcc(e.target.value)}
            className="w-full mt-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="">— Chọn NCC —</option>
            {(dsNccNhuom.length > 0 ? dsNccNhuom : dsNcc).map((n) => (
              <option key={n.ma_ncc} value={n.ma_ncc}>{n.ten_ncc}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs opacity-70">Màu vải cần nhuộm *</label>
          <input
            type="text"
            list="ds-mau-vai-kho"
            value={tenMau}
            onChange={(e) => chonMau(e.target.value)}
            placeholder="vd: Trắng, Đen BM 4-5..."
            className="w-full mt-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
          <datalist id="ds-mau-vai-kho">
            {inventory.map((v) => <option key={v.maVT} value={v.tenVT} />)}
          </datalist>
        </div>
        <div>
          <label className="text-xs opacity-70">Số kg cần nhuộm *</label>
          <input
            type="number"
            min={0}
            value={soKg}
            onChange={(e) => setSoKg(e.target.value)}
            placeholder="0"
            className="w-full mt-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <div>
          <label className="text-xs opacity-70">Đơn giá nhuộm (đ/kg)</label>
          <input
            type="number"
            min={0}
            value={donGia}
            onChange={(e) => setDonGia(e.target.value)}
            placeholder="Tự lấy từ giá vải hiện có nếu khớp màu"
            className="w-full mt-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <div className="md:col-span-2">
          <label className="text-xs opacity-70">Lý do đặt ngoài kế hoạch</label>
          <input
            type="text"
            value={lyDo}
            onChange={(e) => setLyDo(e.target.value)}
            placeholder="vd: Đơn hàng gấp khách ABC, làm mẫu, bù hao hụt..."
            className="w-full mt-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={dangLuu}
          onClick={taoLenh}
          className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          {dangLuu ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Tạo Lệnh Nhuộm
        </button>
      </div>
    </div>
  );
}

export function KeHoachNhuomTab({
  inventory,
  vaiMoc,
  onReload,
  nguoiDung,
}: {
  inventory: KhoVai[];
  vaiMoc: LoVaiMoc[];
  onReload: () => void;
  nguoiDung?: { name?: string } | null;
}) {
  const { orders } = usePhieuDatNcc();
  const { list: dsNcc } = useNhaCungCap();
  const [openTaoLenh, setOpenTaoLenh] = useState(false);

  // Mẻ nhuộm từ Quy Trình Sợi-Dệt-Nhuộm (lô mộc "Chờ nhuộm" → mẻ nhuộm "Đã giao mộc"/"Đang nhuộm"/
  // "Chờ nghiệm thu") — đây là lệnh thật đang chờ xử lý, khác nguồn với phiếu đặt NCC ở trên, nên
  // trước đây không hiện ở tab này dù đã có vải mộc chờ nhuộm.
  const [soMeNhuomDangXuLy, setSoMeNhuomDangXuLy] = useState(0);
  const lamMoiSoMeNhuom = () => {
    setSoMeNhuomDangXuLy(getAllMeNhuom().filter((m) => !TRANG_THAI_ME_DA_XONG.includes(m.trangThai)).length);
  };
  useEffect(() => { lamMoiSoMeNhuom(); }, []);

  const tenNcc = (maNcc: string) => dsNcc.find((n) => n.ma_ncc === maNcc)?.ten_ncc || maNcc;

  const dsTuKeHoach = useMemo(
    () =>
      orders
        .filter((o) => NHOM_VAI_CAN_NHUOM.includes(o.quyCach) && !TRANG_THAI_DA_XONG.includes(o.trangThai))
        .sort((a, b) => (a.ngayDat < b.ngayDat ? 1 : -1)),
    [orders]
  );

  const dsNgoaiKeHoach = useMemo(
    () =>
      orders
        .filter((o) => o.quyCach === QUY_CACH_NGOAI_KE_HOACH && !TRANG_THAI_DA_XONG.includes(o.trangThai))
        .sort((a, b) => (a.ngayDat < b.ngayDat ? 1 : -1)),
    [orders]
  );

  /** Lệnh nhuộm đã xác nhận nhập kho (trạng thái "Hoàn thành") — để anh thấy lại sau khi nhuộm xong,
   * thay vì biến mất khỏi 2 danh sách "đang chờ" ở trên mà không còn dấu vết gì trong tab này. */
  const dsDaHoanThanh = useMemo(
    () =>
      orders
        .filter((o) => (NHOM_VAI_CAN_NHUOM.includes(o.quyCach) || o.quyCach === QUY_CACH_NGOAI_KE_HOACH) && o.trangThai === "Hoàn thành")
        .sort((a, b) => ((a.updatedAt || a.ngayDat) < (b.updatedAt || b.ngayDat) ? 1 : -1))
        .slice(0, 15),
    [orders]
  );

  return (
    <div className="space-y-5">
      {/* PHẦN 1: TỪ KẾ HOẠCH 30 NGÀY */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 px-1">
          <Droplets className="w-4 h-4 text-sky-600" />
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Từ Kế Hoạch 30 Ngày</h3>
          {dsTuKeHoach.length > 0 && (
            <span className="rounded-full bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 text-[11px] font-bold px-2 py-0.5">
              {dsTuKeHoach.length}
            </span>
          )}
        </div>
        {dsTuKeHoach.length === 0 ? (
          <div className="card p-6 text-center text-sm text-slate-500">
            Chưa có phiếu đặt nhuộm nào đang chờ. Phiếu sẽ xuất hiện ở đây sau khi bấm
            &quot;Chuyển Đặt NCC&quot; cho nhóm Vải Chính/Vải Bo tại Kế Hoạch Sản Xuất 30 Ngày.
          </div>
        ) : (
          <div className="space-y-3">
            {dsTuKeHoach.map((phieu) => (
              <PhieuNhuomCard key={phieu.id} phieu={phieu} tenNcc={tenNcc} inventory={inventory} nguoiDung={nguoiDung} onReload={onReload} />
            ))}
          </div>
        )}
      </div>

      {/* PHẦN 1.5: MẺ NHUỘM TỪ QUY TRÌNH SỢI-DỆT-NHUỘM (vải mộc đã dệt xong, đang chờ nhuộm/nghiệm thu).
          Gộp luôn bảng "Kho vải mộc" vào đây (trước đây là 1 tab riêng "Vải mộc") để khỏi có 2 chỗ
          hiển thị trùng cùng 1 dữ liệu lô mộc. */}
      {(vaiMoc.length > 0 || soMeNhuomDangXuLy > 0) && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 px-1">
            <Factory className="w-4 h-4 text-teal-600" />
            <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Mẻ Nhuộm Từ Quy Trình Sợi-Dệt-Nhuộm</h3>
            {soMeNhuomDangXuLy > 0 && (
              <span className="rounded-full bg-teal-100 dark:bg-teal-950/40 text-teal-700 dark:text-teal-400 text-[11px] font-bold px-2 py-0.5">
                {soMeNhuomDangXuLy}
              </span>
            )}
          </div>

          {vaiMoc.length > 0 && (
            <div className="card overflow-x-auto">
              <div className="flex items-center justify-between px-3 pt-3">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-400">Kho vải mộc (nhận từ xưởng dệt, chờ nhuộm)</div>
                <div className="text-xs text-slate-500">{vaiMoc.reduce((sum, item) => sum + item.soKg, 0).toLocaleString()} kg · {vaiMoc.length} lô mộc</div>
              </div>
              <table className="w-full min-w-[700px] text-sm mt-2">
                <thead className="bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="p-3 text-left">Mã lô mộc</th>
                    <th className="p-3 text-left">Lệnh dệt</th>
                    <th className="p-3 text-left">Loại vải</th>
                    <th className="p-3 text-right">Kg mộc</th>
                    <th className="p-3 text-right">Số cây</th>
                    <th className="p-3 text-right">Kg lỗi</th>
                    <th className="p-3 text-left">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {vaiMoc.map((item) => (
                    <tr key={item.id}>
                      <td className="p-3 font-mono font-bold text-teal-700">{item.maLoMoc || item.id}</td>
                      <td className="p-3">{item.maLenhDet || "-"}</td>
                      <td className="p-3">{item.loaiVai || "Vải mộc"}</td>
                      <td className="p-3 text-right font-bold">{item.soKg.toLocaleString()} kg</td>
                      <td className="p-3 text-right">{item.soCay}</td>
                      <td className="p-3 text-right text-rose-600">{item.soKgLoi}</td>
                      <td className="p-3"><span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-700">{item.trangThai || "Chờ nhuộm"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {soMeNhuomDangXuLy > 0 && (
            <>
              <div className="text-[11px] text-slate-500 px-1">
                Xác nhận nhận mộc, nghiệm thu màu và nhập kho ngay tại đây, không cần sang tab Quy Trình.
              </div>
              <MeNhuomStep user={nguoiDung} onChuyenTiep={() => { lamMoiSoMeNhuom(); onReload(); }} />
              <NghiemThuMauStep user={nguoiDung} onNhapKho={() => { lamMoiSoMeNhuom(); onReload(); }} />
            </>
          )}
        </div>
      )}

      {/* PHẦN 2: LỆNH NHUỘM NGOÀI KẾ HOẠCH */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-violet-600" />
            <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Lệnh Nhuộm Ngoài Kế Hoạch</h3>
            {dsNgoaiKeHoach.length > 0 && (
              <span className="rounded-full bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-400 text-[11px] font-bold px-2 py-0.5">
                {dsNgoaiKeHoach.length}
              </span>
            )}
          </div>
          {!openTaoLenh && (
            <button
              type="button"
              onClick={() => setOpenTaoLenh(true)}
              className="px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-sky-100 dark:hover:bg-sky-950/70"
            >
              <Plus className="w-3.5 h-3.5" /> Tạo Lệnh Nhuộm
            </button>
          )}
        </div>

        {openTaoLenh && (
          <TaoLenhNhuomNgoaiKeHoach inventory={inventory} onDone={onReload} onClose={() => setOpenTaoLenh(false)} />
        )}

        {dsNgoaiKeHoach.length === 0 ? (
          <div className="card p-6 text-center text-sm text-slate-500">
            Chưa có lệnh nhuộm ngoài kế hoạch nào. Dùng cho hàng đặt gấp, làm mẫu, hoặc bù hao hụt
            không qua Kế Hoạch 30 Ngày.
          </div>
        ) : (
          <div className="space-y-3">
            {dsNgoaiKeHoach.map((phieu) => (
              <PhieuNhuomCard key={phieu.id} phieu={phieu} tenNcc={tenNcc} inventory={inventory} nguoiDung={nguoiDung} onReload={onReload} />
            ))}
          </div>
        )}
      </div>

      {/* PHẦN 3: ĐÃ NHẬP KHO (HOÀN THÀNH) */}
      {dsDaHoanThanh.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 px-1">
            <History className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Đã Nhập Kho (Hoàn Thành)</h3>
            <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold px-2 py-0.5">
              {dsDaHoanThanh.length}
            </span>
          </div>
          <div className="space-y-3">
            {dsDaHoanThanh.map((phieu) => (
              <PhieuNhuomHoanThanhCard key={phieu.id} phieu={phieu} tenNcc={tenNcc} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
