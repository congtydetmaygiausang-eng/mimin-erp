"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Edit2,
  Layers,
  Package,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Shirt,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  readReferenceCatalogs,
  REF_CATALOG_CHANGED_EVENT,
  resetReferenceCatalogs,
  saveReferenceCatalogs,
  type DanhMucPhuLieuRef,
  type LoaiGiaCongRef,
  type LoaiHangNccRef,
  type LoaiSanPhamRef,
  type ReferenceCatalogStoreData,
  type RefStatus,
} from "@/lib/data/reference-master-store";

export type CatalogKey = "loaiSanPham" | "loaiHangNcc" | "danhMucPhuLieu" | "loaiGiaCong";

interface Props {
  activeCatalog: CatalogKey;
  onSelectCatalog?: (key: CatalogKey) => void;
}

const CATALOG_META: Record<
  CatalogKey,
  { title: string; subtitle: string; badge: string }
> = {
  loaiSanPham: {
    title: "Danh Mục Loại Sản Phẩm",
    subtitle: "Chuẩn hóa cấu hình sản phẩm (có quần, nút, bo cổ, định mức vải mặc định) dùng chung cho KHSX & Lệnh Cắt.",
    badge: "4 nhóm mẫu chuẩn",
  },
  loaiHangNcc: {
    title: "Danh Mục Loại Hàng NCC",
    subtitle: "Chuẩn hóa ngành hàng cung ứng (Dệt & Sợi, Nhuộm, Bo cổ, Phụ liệu & Bao bì, Gia công ngoài...) đồng bộ trang NCC.",
    badge: "Chuỗi cung ứng",
  },
  danhMucPhuLieu: {
    title: "Danh Mục Phụ Liệu",
    subtitle: "Chuẩn hóa nhóm phụ liệu, ĐVT và quy cách gắn theo thương hiệu Polomimin / ManPJ cho Kho Phụ Liệu & KHSX.",
    badge: "Đồng bộ Kho PL",
  },
  loaiGiaCong: {
    title: "Danh Mục Loại Gia Công",
    subtitle: "Chuẩn hóa tên công đoạn gia công & đơn giá tham khảo cho Lệnh Cắt, Phiếu Giao Gia Công và Bảng Lương.",
    badge: "Quy trình 10 bước",
  },
};

export function ReferenceCatalogsPanel({ activeCatalog, onSelectCatalog }: Props) {
  const [data, setData] = useState<ReferenceCatalogStoreData>(() => readReferenceCatalogs());
  const [search, setSearch] = useState("");
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(null);
  const [isNew, setIsNew] = useState(false);

  useEffect(() => {
    const sync = () => setData(readReferenceCatalogs());
    window.addEventListener(REF_CATALOG_CHANGED_EVENT, sync);
    return () => window.removeEventListener(REF_CATALOG_CHANGED_EVENT, sync);
  }, []);

  const q = search.trim().toLowerCase();

  const filteredLSP = useMemo(
    () =>
      data.loaiSanPham
        .filter((r) => !q || `${r.ma} ${r.ten} ${r.nhom} ${r.ghiChu}`.toLowerCase().includes(q))
        .sort((a, b) => a.thuTu - b.thuTu),
    [data.loaiSanPham, q]
  );

  const filteredNCC = useMemo(
    () =>
      data.loaiHangNcc
        .filter((r) => !q || `${r.ma} ${r.ten} ${r.nhom} ${r.moTa}`.toLowerCase().includes(q))
        .sort((a, b) => a.thuTu - b.thuTu),
    [data.loaiHangNcc, q]
  );

  const filteredPL = useMemo(
    () =>
      data.danhMucPhuLieu
        .filter((r) => !q || `${r.ma} ${r.ten} ${r.nhom} ${r.thuongHieu} ${r.ghiChu}`.toLowerCase().includes(q))
        .sort((a, b) => a.thuTu - b.thuTu),
    [data.danhMucPhuLieu, q]
  );

  const filteredGC = useMemo(
    () =>
      data.loaiGiaCong
        .filter((r) => !q || `${r.ma} ${r.ten} ${r.congDoan} ${r.ghiChu}`.toLowerCase().includes(q))
        .sort((a, b) => a.thuTu - b.thuTu),
    [data.loaiGiaCong, q]
  );

  const persist = (next: ReferenceCatalogStoreData) => {
    setData(next);
    saveReferenceCatalogs(next);
  };

  const toggleStatus = (id: string) => {
    const flip = (s: RefStatus): RefStatus => (s === "active" ? "inactive" : "active");
    if (activeCatalog === "loaiSanPham") {
      persist({ ...data, loaiSanPham: data.loaiSanPham.map((r) => (r.id === id ? { ...r, trangThai: flip(r.trangThai) } : r)) });
    } else if (activeCatalog === "loaiHangNcc") {
      persist({ ...data, loaiHangNcc: data.loaiHangNcc.map((r) => (r.id === id ? { ...r, trangThai: flip(r.trangThai) } : r)) });
    } else if (activeCatalog === "danhMucPhuLieu") {
      persist({ ...data, danhMucPhuLieu: data.danhMucPhuLieu.map((r) => (r.id === id ? { ...r, trangThai: flip(r.trangThai) } : r)) });
    } else {
      persist({ ...data, loaiGiaCong: data.loaiGiaCong.map((r) => (r.id === id ? { ...r, trangThai: flip(r.trangThai) } : r)) });
    }
    toast.success("Đã cập nhật trạng thái danh mục");
  };

  const handleDelete = (id: string, label: string) => {
    if (!confirm(`Xóa mục "${label}" khỏi danh mục chuẩn?`)) return;
    if (activeCatalog === "loaiSanPham") {
      persist({ ...data, loaiSanPham: data.loaiSanPham.filter((r) => r.id !== id) });
    } else if (activeCatalog === "loaiHangNcc") {
      persist({ ...data, loaiHangNcc: data.loaiHangNcc.filter((r) => r.id !== id) });
    } else if (activeCatalog === "danhMucPhuLieu") {
      persist({ ...data, danhMucPhuLieu: data.danhMucPhuLieu.filter((r) => r.id !== id) });
    } else {
      persist({ ...data, loaiGiaCong: data.loaiGiaCong.filter((r) => r.id !== id) });
    }
    toast.success(`Đã xóa "${label}"`);
  };

  const openNewModal = () => {
    setIsNew(true);
    const id = `ref-${Date.now()}`;
    if (activeCatalog === "loaiSanPham") {
      setEditingRow({
        id,
        ma: `LSP-${data.loaiSanPham.length + 1}`,
        ten: "",
        nhom: "Áo",
        coQuan: false,
        coNut: true,
        coBoCo: true,
        dmVaiMacDinh: 0.25,
        dvt: "Cái",
        thuTu: data.loaiSanPham.length + 1,
        trangThai: "active",
        ghiChu: "",
      } satisfies LoaiSanPhamRef);
    } else if (activeCatalog === "loaiHangNcc") {
      setEditingRow({
        id,
        ma: `NCC-CAT-${data.loaiHangNcc.length + 1}`,
        ten: "",
        nhom: "Vật tư",
        dvtChinh: "kg",
        moTa: "",
        thuTu: data.loaiHangNcc.length + 1,
        trangThai: "active",
      } satisfies LoaiHangNccRef);
    } else if (activeCatalog === "danhMucPhuLieu") {
      setEditingRow({
        id,
        ma: `DM-PL-${data.danhMucPhuLieu.length + 1}`,
        ten: "",
        nhom: "Phụ liệu khác",
        dvtMacDinh: "Cái",
        thuongHieu: "Chung",
        apDungCho: "",
        thuTu: data.danhMucPhuLieu.length + 1,
        trangThai: "active",
        ghiChu: "",
      } satisfies DanhMucPhuLieuRef);
    } else {
      setEditingRow({
        id,
        ma: `GC-${data.loaiGiaCong.length + 1}`,
        ten: "",
        congDoan: "May",
        donViTinh: "SP",
        donGiaThamKhao: 0,
        thuTu: data.loaiGiaCong.length + 1,
        trangThai: "active",
        ghiChu: "",
      } satisfies LoaiGiaCongRef);
    }
  };

  const saveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    const ten = String(editingRow.ten || "").trim();
    const ma = String(editingRow.ma || "").trim();
    if (!ma || !ten) {
      toast.error("Vui lòng nhập đầy đủ Mã và Tên danh mục");
      return;
    }
    const id = String(editingRow.id);

    if (activeCatalog === "loaiSanPham") {
      const row = editingRow as unknown as LoaiSanPhamRef;
      const list = isNew
        ? [...data.loaiSanPham, row]
        : data.loaiSanPham.map((r) => (r.id === id ? row : r));
      persist({ ...data, loaiSanPham: list });
    } else if (activeCatalog === "loaiHangNcc") {
      const row = editingRow as unknown as LoaiHangNccRef;
      const list = isNew
        ? [...data.loaiHangNcc, row]
        : data.loaiHangNcc.map((r) => (r.id === id ? row : r));
      persist({ ...data, loaiHangNcc: list });
    } else if (activeCatalog === "danhMucPhuLieu") {
      const row = editingRow as unknown as DanhMucPhuLieuRef;
      const list = isNew
        ? [...data.danhMucPhuLieu, row]
        : data.danhMucPhuLieu.map((r) => (r.id === id ? row : r));
      persist({ ...data, danhMucPhuLieu: list });
    } else {
      const row = editingRow as unknown as LoaiGiaCongRef;
      const list = isNew
        ? [...data.loaiGiaCong, row]
        : data.loaiGiaCong.map((r) => (r.id === id ? row : r));
      persist({ ...data, loaiGiaCong: list });
    }

    toast.success(isNew ? `Đã thêm "${ten}" vào danh mục chuẩn` : `Đã cập nhật "${ten}"`);
    setEditingRow(null);
  };

  const meta = CATALOG_META[activeCatalog];

  const statusBadge = (status: RefStatus, id: string) => (
    <button
      type="button"
      onClick={() => toggleStatus(id)}
      title="Bấm để bật / tắt"
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold cursor-pointer transition ${
        status === "active"
          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
          : "bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400"
      }`}
    >
      {status === "active" ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
      {status === "active" ? "Đang dùng" : "Tạm ẩn"}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Sub-navigation nhanh cho 4 bảng danh mục */}
      {onSelectCatalog && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(
            [
              { key: "loaiSanPham", label: "1. Loại Sản Phẩm", count: data.loaiSanPham.length, icon: Shirt },
              { key: "loaiHangNcc", label: "2. Loại Hàng NCC", count: data.loaiHangNcc.length, icon: Truck },
              { key: "danhMucPhuLieu", label: "3. Danh Mục Phụ Liệu", count: data.danhMucPhuLieu.length, icon: Package },
              { key: "loaiGiaCong", label: "4. Loại Gia Công", count: data.loaiGiaCong.length, icon: Scissors },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeCatalog === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectCatalog(item.key)}
                className={`p-3 rounded-2xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? "bg-emerald-50 border-emerald-400 text-emerald-900 shadow-xs dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-200"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-300"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`p-2 rounded-xl shrink-0 ${active ? "bg-emerald-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500"}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">{item.label}</div>
                    <div className="text-[11px] opacity-75">{item.count} mục chuẩn</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Header & Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Layers className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">{meta.title}</h2>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300">
              {meta.badge}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{meta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã, tên danh mục..."
              className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm outline-none focus:border-emerald-500 w-56"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!confirm("Khôi phục toàn bộ 4 bảng danh mục về bộ chuẩn mặc định của MIMIN?")) return;
              setData(resetReferenceCatalogs());
              toast.success("Đã khôi phục 4 bảng danh mục chuẩn MIMIN");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Khôi phục chuẩn
          </button>
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm mục mới
          </button>
        </div>
      </div>

      {/* Bảng dữ liệu chi tiết */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {activeCatalog === "loaiSanPham" && (
            <table className="w-full text-left text-sm border-collapse min-w-[960px]">
              <thead className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 text-xs font-extrabold uppercase tracking-wider border-b border-emerald-200/80 dark:border-emerald-900">
                <tr>
                  <th className="py-3.5 px-4 w-14 text-center">STT</th>
                  <th className="py-3.5 px-4">Mã Chuẩn</th>
                  <th className="py-3.5 px-4">Tên Loại SP</th>
                  <th className="py-3.5 px-4">Nhóm</th>
                  <th className="py-3.5 px-4 text-center">Cấu Hình Vật Tư (Quần · Nút · Bo)</th>
                  <th className="py-3.5 px-4 text-right">ĐM Vải Mặc Định</th>
                  <th className="py-3.5 px-4 text-center">ĐVT</th>
                  <th className="py-3.5 px-4">Ghi Chú</th>
                  <th className="py-3.5 px-4 text-center">Trạng Thái</th>
                  <th className="py-3.5 px-4 text-center">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLSP.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 text-center font-bold text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">{r.ma}</td>
                    <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-slate-100">{r.ten}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-bold">{r.nhom}</span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <span className={`px-2 py-0.5 rounded ${r.coQuan ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-400"}`}>
                          {r.coQuan ? "Có Quần" : "Không Quần"}
                        </span>
                        <span className={`px-2 py-0.5 rounded ${r.coNut ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-400"}`}>
                          {r.coNut ? "Có Nút" : "Không Nút"}
                        </span>
                        <span className={`px-2 py-0.5 rounded ${r.coBoCo ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-400"}`}>
                          {r.coBoCo ? "Có Bo" : "Không Bo"}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">{r.dmVaiMacDinh} kg</td>
                    <td className="py-3 px-4 text-center font-semibold">{r.dvt}</td>
                    <td className="py-3 px-4 text-xs text-slate-500 max-w-xs">{r.ghiChu || "—"}</td>
                    <td className="py-3 px-4 text-center">{statusBadge(r.trangThai, r.id)}</td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => { setIsNew(false); setEditingRow({ ...r }); }} className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer" title="Sửa">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDelete(r.id, r.ten)} className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer" title="Xóa">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeCatalog === "loaiHangNcc" && (
            <table className="w-full text-left text-sm border-collapse min-w-[820px]">
              <thead className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 text-xs font-extrabold uppercase tracking-wider border-b border-emerald-200/80 dark:border-emerald-900">
                <tr>
                  <th className="py-3.5 px-4 w-14 text-center">STT</th>
                  <th className="py-3.5 px-4">Mã Loại NCC</th>
                  <th className="py-3.5 px-4">Tên Loại Hàng NCC</th>
                  <th className="py-3.5 px-4">Phân Nhóm</th>
                  <th className="py-3.5 px-4 text-center">ĐVT Chính</th>
                  <th className="py-3.5 px-4">Phạm Vi Cung Ứng</th>
                  <th className="py-3.5 px-4 text-center">Trạng Thái</th>
                  <th className="py-3.5 px-4 text-center">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredNCC.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 text-center font-bold text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">{r.ma}</td>
                    <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-slate-100">{r.ten}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-md bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300 text-xs font-bold">{r.nhom}</span>
                    </td>
                    <td className="py-3 px-4 text-center font-semibold">{r.dvtChinh}</td>
                    <td className="py-3 px-4 text-xs text-slate-500 max-w-sm">{r.moTa || "—"}</td>
                    <td className="py-3 px-4 text-center">{statusBadge(r.trangThai, r.id)}</td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => { setIsNew(false); setEditingRow({ ...r }); }} className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer" title="Sửa">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDelete(r.id, r.ten)} className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer" title="Xóa">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeCatalog === "danhMucPhuLieu" && (
            <table className="w-full text-left text-sm border-collapse min-w-[960px]">
              <thead className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 text-xs font-extrabold uppercase tracking-wider border-b border-emerald-200/80 dark:border-emerald-900">
                <tr>
                  <th className="py-3.5 px-4 w-14 text-center">STT</th>
                  <th className="py-3.5 px-4">Mã Danh Mục</th>
                  <th className="py-3.5 px-4">Tên Phụ Liệu Chuẩn</th>
                  <th className="py-3.5 px-4">Nhóm Phụ Liệu</th>
                  <th className="py-3.5 px-4 text-center">Thương Hiệu</th>
                  <th className="py-3.5 px-4 text-center">ĐVT Mặc Định</th>
                  <th className="py-3.5 px-4">Áp Dụng Cho</th>
                  <th className="py-3.5 px-4">Ghi Chú</th>
                  <th className="py-3.5 px-4 text-center">Trạng Thái</th>
                  <th className="py-3.5 px-4 text-center">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPL.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 text-center font-bold text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">{r.ma}</td>
                    <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-slate-100">{r.ten}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-md bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300 text-xs font-bold">{r.nhom}</span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                          r.thuongHieu === "ManPJ"
                            ? "bg-violet-50 text-violet-700"
                            : r.thuongHieu === "Polomimin"
                            ? "bg-sky-50 text-sky-700"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {r.thuongHieu}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-semibold">{r.dvtMacDinh}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{r.apDungCho || "—"}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{r.ghiChu || "—"}</td>
                    <td className="py-3 px-4 text-center">{statusBadge(r.trangThai, r.id)}</td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => { setIsNew(false); setEditingRow({ ...r }); }} className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer" title="Sửa">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDelete(r.id, r.ten)} className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer" title="Xóa">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeCatalog === "loaiGiaCong" && (
            <table className="w-full text-left text-sm border-collapse min-w-[880px]">
              <thead className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 text-xs font-extrabold uppercase tracking-wider border-b border-emerald-200/80 dark:border-emerald-900">
                <tr>
                  <th className="py-3.5 px-4 w-14 text-center">STT</th>
                  <th className="py-3.5 px-4">Mã Gia Công</th>
                  <th className="py-3.5 px-4">Tên Loại Gia Công</th>
                  <th className="py-3.5 px-4">Công Đoạn</th>
                  <th className="py-3.5 px-4 text-center">ĐVT</th>
                  <th className="py-3.5 px-4 text-right">Đơn Giá Tham Khảo</th>
                  <th className="py-3.5 px-4">Mô Tả Công Việc</th>
                  <th className="py-3.5 px-4 text-center">Trạng Thái</th>
                  <th className="py-3.5 px-4 text-center">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredGC.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 text-center font-bold text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">{r.ma}</td>
                    <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-slate-100">{r.ten}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-xs font-bold">{r.congDoan}</span>
                    </td>
                    <td className="py-3 px-4 text-center font-semibold">{r.donViTinh}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {(Number(r.donGiaThamKhao) || 0).toLocaleString("vi-VN")} đ
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 max-w-sm">{r.ghiChu || "—"}</td>
                    <td className="py-3 px-4 text-center">{statusBadge(r.trangThai, r.id)}</td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => { setIsNew(false); setEditingRow({ ...r }); }} className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer" title="Sửa">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDelete(r.id, r.ten)} className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer" title="Xóa">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Thêm / Sửa */}
      {editingRow && (
        <div className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={saveModal}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-800 to-teal-700 text-white flex items-center justify-between">
              <h3 className="font-extrabold text-sm sm:text-base">
                {isNew ? `Thêm mới vào ${meta.title}` : `Chỉnh sửa: ${String(editingRow.ten || "")}`}
              </h3>
              <button type="button" onClick={() => setEditingRow(null)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  Mã chuẩn *
                  <input
                    type="text"
                    required
                    value={String(editingRow.ma || "")}
                    onChange={(e) => setEditingRow({ ...editingRow, ma: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  Tên danh mục *
                  <input
                    type="text"
                    required
                    value={String(editingRow.ten || "")}
                    onChange={(e) => setEditingRow({ ...editingRow, ten: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold outline-none focus:border-emerald-500"
                  />
                </label>
              </div>

              {activeCatalog === "loaiSanPham" && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="block font-bold">
                      Nhóm
                      <select
                        value={String(editingRow.nhom || "Áo")}
                        onChange={(e) => setEditingRow({ ...editingRow, nhom: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      >
                        <option value="Áo">Áo</option>
                        <option value="Bộ">Bộ</option>
                        <option value="Quần">Quần</option>
                        <option value="Phụ kiện">Phụ kiện</option>
                      </select>
                    </label>
                    <label className="block font-bold">
                      ĐM Vải (kg)
                      <input
                        type="number"
                        step="0.01"
                        value={String(editingRow.dmVaiMacDinh ?? 0.25)}
                        onChange={(e) => setEditingRow({ ...editingRow, dmVaiMacDinh: Number(e.target.value) || 0 })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      />
                    </label>
                    <label className="block font-bold">
                      ĐVT
                      <input
                        type="text"
                        value={String(editingRow.dvt || "Cái")}
                        onChange={(e) => setEditingRow({ ...editingRow, dvt: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input type="checkbox" checked={Boolean(editingRow.coQuan)} onChange={(e) => setEditingRow({ ...editingRow, coQuan: e.target.checked })} />
                      Có Quần (Thun + Dây kéo)
                    </label>
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input type="checkbox" checked={Boolean(editingRow.coNut)} onChange={(e) => setEditingRow({ ...editingRow, coNut: e.target.checked })} />
                      Có Nút (Áo trụ)
                    </label>
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input type="checkbox" checked={Boolean(editingRow.coBoCo)} onChange={(e) => setEditingRow({ ...editingRow, coBoCo: e.target.checked })} />
                      Có Bo Cổ
                    </label>
                  </div>
                  <label className="block font-bold">
                    Ghi chú
                    <input
                      type="text"
                      value={String(editingRow.ghiChu || "")}
                      onChange={(e) => setEditingRow({ ...editingRow, ghiChu: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                    />
                  </label>
                </>
              )}

              {activeCatalog === "loaiHangNcc" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block font-bold">
                      Phân nhóm
                      <select
                        value={String(editingRow.nhom || "Vật tư")}
                        onChange={(e) => setEditingRow({ ...editingRow, nhom: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      >
                        <option value="Vật tư">Vật tư</option>
                        <option value="Dịch vụ">Dịch vụ</option>
                        <option value="Tài chính">Tài chính</option>
                      </select>
                    </label>
                    <label className="block font-bold">
                      ĐVT chính
                      <input
                        type="text"
                        value={String(editingRow.dvtChinh || "")}
                        onChange={(e) => setEditingRow({ ...editingRow, dvtChinh: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      />
                    </label>
                  </div>
                  <label className="block font-bold">
                    Mô tả phạm vi cung ứng
                    <input
                      type="text"
                      value={String(editingRow.moTa || "")}
                      onChange={(e) => setEditingRow({ ...editingRow, moTa: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                    />
                  </label>
                </>
              )}

              {activeCatalog === "danhMucPhuLieu" && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="block font-bold">
                      Nhóm PL
                      <select
                        value={String(editingRow.nhom || "Phụ liệu khác")}
                        onChange={(e) => setEditingRow({ ...editingRow, nhom: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      >
                        <option value="Bo cổ">Bo cổ</option>
                        <option value="Nút">Nút</option>
                        <option value="Lưng thun">Lưng thun</option>
                        <option value="Dây kéo">Dây kéo</option>
                        <option value="Bao bì">Bao bì</option>
                        <option value="Nhãn / Thẻ bài">Nhãn / Thẻ bài</option>
                        <option value="Phụ liệu khác">Phụ liệu khác</option>
                      </select>
                    </label>
                    <label className="block font-bold">
                      Thương hiệu
                      <select
                        value={String(editingRow.thuongHieu || "Chung")}
                        onChange={(e) => setEditingRow({ ...editingRow, thuongHieu: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      >
                        <option value="Chung">Chung</option>
                        <option value="Polomimin">Polomimin</option>
                        <option value="ManPJ">ManPJ</option>
                      </select>
                    </label>
                    <label className="block font-bold">
                      ĐVT mặc định
                      <input
                        type="text"
                        value={String(editingRow.dvtMacDinh || "Cái")}
                        onChange={(e) => setEditingRow({ ...editingRow, dvtMacDinh: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      />
                    </label>
                  </div>
                  <label className="block font-bold">
                    Áp dụng cho
                    <input
                      type="text"
                      value={String(editingRow.apDungCho || "")}
                      onChange={(e) => setEditingRow({ ...editingRow, apDungCho: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                    />
                  </label>
                  <label className="block font-bold">
                    Ghi chú
                    <input
                      type="text"
                      value={String(editingRow.ghiChu || "")}
                      onChange={(e) => setEditingRow({ ...editingRow, ghiChu: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                    />
                  </label>
                </>
              )}

              {activeCatalog === "loaiGiaCong" && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="block font-bold">
                      Công đoạn
                      <input
                        type="text"
                        value={String(editingRow.congDoan || "")}
                        onChange={(e) => setEditingRow({ ...editingRow, congDoan: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      />
                    </label>
                    <label className="block font-bold">
                      ĐVT
                      <input
                        type="text"
                        value={String(editingRow.donViTinh || "SP")}
                        onChange={(e) => setEditingRow({ ...editingRow, donViTinh: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      />
                    </label>
                    <label className="block font-bold">
                      Đơn giá (đ)
                      <input
                        type="number"
                        value={String(editingRow.donGiaThamKhao ?? 0)}
                        onChange={(e) => setEditingRow({ ...editingRow, donGiaThamKhao: Number(e.target.value) || 0 })}
                        className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                      />
                    </label>
                  </div>
                  <label className="block font-bold">
                    Mô tả công việc
                    <input
                      type="text"
                      value={String(editingRow.ghiChu || "")}
                      onChange={(e) => setEditingRow({ ...editingRow, ghiChu: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                {isNew ? "Thêm mới" : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
