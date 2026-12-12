import { useState, useEffect } from "react";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { DropImageZone } from "@/components/ui/DropImageZone";
import { X, Save, Plus, Trash2, Package } from "lucide-react";
import { toast } from "sonner";
import { useDanhMucSP, type SanPham } from "@/lib/data/danh-muc-sp-store";
import { LOAI_SP_LABELS, type LoaiSP } from "@/lib/data/lenh-cat-store";
import { type SizeRatioPreset, SIZE_RATIO_PRESETS, loadSharedSizeRatioPresets, buildCustomSizeRatioPreset, saveSharedSizeRatioPreset } from "@/lib/size-ratio-presets";
import { uploadProductFile } from "@/lib/product-upload";
import { resolveProductDisplayMedia } from "./product-media-utils";

interface ProductFormModalProps {
  onClose: () => void;
  onSave: (sp: Partial<SanPham>) => void | Promise<void>;
  initialData?: SanPham;
}

export default function ProductFormModal({ onClose, onSave, initialData }: ProductFormModalProps) {
  const { dsSanPham } = useDanhMucSP();
  const [mounted, setMounted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [customPresets, setCustomPresets] = useState<SizeRatioPreset[]>([]);
  const [isCreatingRatio, setIsCreatingRatio] = useState(false);
  const [customSizes, setCustomSizes] = useState("S:M:L:XL");
  const [customValues, setCustomValues] = useState("1:2:2:1");

  const [presetId, setPresetId] = useState("1s-1-2-2-2-1");

  useEffect(() => {
    let active = true;
    setMounted(true);
    
    const load = () => {
      loadSharedSizeRatioPresets().then((loadedCustom) => {
        if (!active) return;
        setCustomPresets(loadedCustom);
        
        if (initialData?.bangSize && initialData.bangSize.sizes.length > 0) {
          const sStr = initialData.bangSize.sizes.join(":");
          const rStr = initialData.bangSize.ratios.join(":");
          const all = [...SIZE_RATIO_PRESETS, ...loadedCustom];
          const found = all.find(p => p.sizes.join(":") === sStr && p.value === rStr);
          if (found) {
            setPresetId(found.id);
          }
        }
      });
    };
    
    load();
    window.addEventListener("size-ratio-changed", load);

    return () => { 
      active = false; 
      window.removeEventListener("size-ratio-changed", load);
    };
  }, [initialData]);

  const allPresets = [...SIZE_RATIO_PRESETS, ...customPresets];

  const handleSaveCustomRatio = () => {
    const sizes = customSizes.split(":").map(s => s.trim());
    const ratios = customValues.split(":").map(Number);
    
    if (sizes.length !== ratios.length || ratios.some(isNaN)) {
      toast.error("Định dạng không hợp lệ. Ví dụ: S:M:L:XL và 1:2:2:1");
      return;
    }
    
    const newPreset = buildCustomSizeRatioPreset(sizes, ratios);
    saveSharedSizeRatioPreset(newPreset).then((updated) => {
      setCustomPresets(updated);
      setPresetId(newPreset.id);
      setIsCreatingRatio(false);
      toast.success("Đã lưu bảng size mới!");
    });
  };

  const [maSP, setMaSP] = useState(initialData?.id || "");
  const [tenSP, setTenSP] = useState(initialData?.tenSP || "");
  const [loaiSP, setLoaiSP] = useState<LoaiSP>(initialData?.loaiSP || "BoTru");
  const [presetIdStateUnused, setPresetIdStateUnused] = useState(""); // Dummy unused to keep lines consistent or just delete
  const [dsMau, setDsMau] = useState<{ ten: string; maSKU: string; dinhMuc: number; img: string; video: string; hinhAnhChiTiet?: string[], soLuongKho?: number }[]>(
    initialData?.dsMau?.map(m => ({
      ten: m.ten,
      maSKU: m.maSKU || "",
      dinhMuc: m.dinhMuc || 0.25,
      img: m.img || "",
      video: m.video || "",
      hinhAnhChiTiet: m.hinhAnhChiTiet || [],
      soLuongKho: m.soLuongKho !== undefined ? Math.max(0, Number(m.soLuongKho) || 0) : 0
    })) || [
      { ten: "Đen", maSKU: "", dinhMuc: 0.25, img: "", video: "", hinhAnhChiTiet: [], soLuongKho: 0 },
    ]
  );
  
  const [chatLieu, setChatLieu] = useState(initialData?.chatLieu || "");
  const initialBrand = initialData?.thuongHieu || (initialData?.ncc === "Man PJ" || initialData?.ncc === "Polomimin" ? initialData.ncc : (initialData?.id?.toUpperCase().includes("BPJ") || initialData?.tenSP?.toUpperCase().includes("MANPJ") ? "Man PJ" : "Polomimin"));
  const [thuongHieu, setThuongHieu] = useState<"Man PJ" | "Polomimin">(initialBrand as "Man PJ" | "Polomimin");
  const [ncc, setNcc] = useState(initialData?.ncc || initialBrand);
  const [ghiChu, setGhiChu] = useState(initialData?.ghiChu || "");
  const [giaBanLe, setGiaBanLe] = useState(initialData?.giaBanLe || 0);
  const [giaBanSi, setGiaBanSi] = useState(initialData?.giaBanSi || 0);
  const [giaBanLo, setGiaBanLo] = useState(initialData?.giaBanLo || 0);
  const [giaTikTok, setGiaTikTok] = useState(initialData?.giaTikTok || 0);
  const [giaShopee, setGiaShopee] = useState(initialData?.giaShopee || 0);

  const [selectedCoverImg, setSelectedCoverImg] = useState<string>(
    () => resolveProductDisplayMedia(initialData).coverImage
  );

  const handlePhanBoTongTonKho = (newTotal: number) => {
    if (dsMau.length === 0) return;
    if (dsMau.length === 1) {
      setDsMau([{ ...dsMau[0], soLuongKho: newTotal }]);
      return;
    }
    const currentSum = dsMau.reduce((s, m) => s + (Number(m.soLuongKho) || 0), 0);
    let conLai = newTotal;
    const newDsMau = dsMau.map((m, index) => {
      if (index === dsMau.length - 1) {
        return { ...m, soLuongKho: Math.max(0, conLai) };
      }
      let sl = 0;
      if (currentSum > 0) {
        const ratio = (Number(m.soLuongKho) || 0) / currentSum;
        sl = Math.round(ratio * newTotal);
      } else {
        sl = Math.floor(newTotal / dsMau.length);
      }
      conLai -= sl;
      return { ...m, soLuongKho: Math.max(0, sl) };
    });
    setDsMau(newDsMau);
  };

  const handleSave = async () => {
    if (isSubmitting) return;

    if (!maSP || !tenSP) {
      toast.error("Vui lòng nhập Mã SP và Tên SP!");
      return;
    }

    // Kiểm tra trùng mã SP. Cho phép giữ nguyên mã cũ khi sửa, nhưng nếu đổi sang mã mới thì không được trùng với SP khác
    const maMoi = maSP.trim().toUpperCase();
    const oldId = (initialData?.id || "").trim().toUpperCase();
    if (!initialData || maMoi !== oldId) {
      const trung = dsSanPham.find((sp) => (sp.id || "").toUpperCase() === maMoi && (sp.id || "").toUpperCase() !== oldId);
      if (trung) {
        toast.error(`Mã SP "${maMoi}" đã tồn tại: ${trung.tenSP}. Vui lòng dùng mã khác.`);
        return;
      }
    }

    // Match with selected preset or fallback
    const preset = allPresets.find(p => p.id === presetId);
    let bangSize;
    let tiLeSizeStr = "1:2:2:2:1";
    if (preset) {
      bangSize = {
        sizes: preset.sizes,
        ratios: preset.ratios,
        riSo: preset.riSo
      };
      tiLeSizeStr = preset.value;
    } else {
      const ratios = [1,2,2,2,1];
      bangSize = {
        sizes: ["S", "M", "L", "XL", "2XL"],
        ratios: ratios,
        riSo: 8
      };
    }

    const newProduct: Partial<SanPham> = {
      ...(initialData || {}),
      id: maSP.toUpperCase(),
      tenSP,
      loaiSP,
      tiLeSize: tiLeSizeStr,
      dsMau: dsMau.map(m => {
        const mauTen = m.ten?.trim() || "Mặc định";
        return {
          ten: mauTen,
          maSKU: m.maSKU || `${maSP}-${mauTen.toUpperCase()}`,
          dinhMuc: m.dinhMuc,
          img: m.img || "",
          video: m.video || "",
          hinhAnhChiTiet: m.hinhAnhChiTiet || [],
          soLuongKho: Math.max(0, Number(m.soLuongKho) || 0)
        };
      }),
      bangSize,
      giaBanLe,
      giaBanSi,
      giaBanLo,
      giaTikTok,
      giaShopee,
      giaBanDuKien: giaBanLe || giaBanSi || giaBanLo || giaTikTok || giaShopee || 0,
      giaVonDuKien: initialData?.giaVonDuKien || 0,
      chatLieu,
      ncc: thuongHieu || ncc,
      thuongHieu,
      ghiChu: ghiChu || (initialData ? initialData.ghiChu : ""),
      trangThai: initialData?.trangThai || "con-hang",
      ngayTao: initialData?.ngayTao || new Date().toISOString().substring(0, 10),
      hinhAnh: (() => {
        const validVariantImgs = new Set(dsMau.map((m) => (m.img || "").trim()).filter(Boolean));
        const firstVariantImg = dsMau.find((m) => (m.img || "").trim())?.img?.trim() || "";
        if (selectedCoverImg && (validVariantImgs.has(selectedCoverImg) || !firstVariantImg)) {
          return selectedCoverImg;
        }
        return firstVariantImg || initialData?.hinhAnh || "";
      })(),
    };

    setIsSubmitting(true);
    try {
      await onSave(newProduct);
    } catch (err: any) {
      console.error("Lỗi khi lưu sản phẩm:", err);
      toast.error(`Lỗi khi lưu: ${err?.message || "Vui lòng thử lại"}`);
      setIsSubmitting(false);
    }
  };

  if (!mounted) return null;

  return (
    <ResponsiveModal
      open={true}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2 text-slate-800 font-black tracking-tight">
          <div className="bg-[#2B4C3E] p-1.5 rounded-lg">
            <Package className="w-5 h-5 text-white" />
          </div>
          <span>{initialData ? "CẬP NHẬT SẢN PHẨM" : "TẠO SẢN PHẨM MỚI"}</span>
        </div>
      }
      maxWidth="3xl"
    >
      <div className="flex flex-col bg-slate-50/50 h-full">
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 flex flex-col gap-6">
          
          {/* Thông báo lưu ý */}
          {!initialData && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3.5 rounded-xl text-sm shadow-sm flex items-start gap-2">
              <span className="text-amber-600 mt-0.5">⚠️</span>
              <div>
                <strong>Lưu ý quan trọng:</strong> Đây là các trường dữ liệu bắt buộc để có thể liên kết tự động khi tạo Lệnh Cắt (KHSX). Vui lòng điền chính xác Mã Sản Phẩm.
              </div>
            </div>
          )}

          {/* KHỐI 1: THÔNG TIN CHUNG */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500"></div>
            <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs">1</span>
              Thông Tin Chung
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-bold text-slate-700">Mã Sản Phẩm <span className="text-rose-500">*</span></label>
                  {initialData && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      Được phép sửa mã
                    </span>
                  )}
                </div>
                <input 
                  className="w-full border border-slate-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 uppercase font-mono font-bold text-slate-800 bg-white transition-all shadow-xs" 
                  placeholder="VD: M024"
                  value={maSP} 
                  onChange={e => setMaSP(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Tên Sản Phẩm <span className="text-rose-500">*</span></label>
                <input 
                  className="w-full border border-slate-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 text-slate-800 bg-slate-50 transition-all hover:bg-white" 
                  placeholder="VD: Bộ Trụ Phối Lé"
                  value={tenSP} onChange={e => setTenSP(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Loại Sản Phẩm <span className="text-rose-500">*</span></label>
                <select 
                  className="w-full border border-slate-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 bg-slate-50 font-medium text-slate-700 transition-all hover:bg-white cursor-pointer"
                  value={loaiSP} onChange={e => setLoaiSP(e.target.value as LoaiSP)}
                >
                  {Object.entries(LOAI_SP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Mô tả ngắn / Ghi chú</label>
                <input 
                  className="w-full border border-slate-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 bg-slate-50 text-slate-700 transition-all hover:bg-white" 
                  placeholder="VD: Hàng xuất dư, Form rộng..."
                  value={ghiChu} onChange={e => setGhiChu(e.target.value)}
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-sm font-bold text-slate-700 mb-1.5">Thương hiệu *</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => { setThuongHieu("Man PJ"); setNcc("Man PJ"); }}
                  className={`px-4 py-2 rounded-xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2 ${
                    thuongHieu === "Man PJ"
                      ? "border-blue-600 bg-blue-50 text-blue-700 shadow-sm"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                  Man PJ
                </button>
                <button
                  type="button"
                  onClick={() => { setThuongHieu("Polomimin"); setNcc("Polomimin"); }}
                  className={`px-4 py-2 rounded-xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2 ${
                    thuongHieu === "Polomimin"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-700 shadow-sm"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                  Polomimin
                </button>
              </div>
            </div>
          </div>

          {/* KHỐI 2: ĐẶC TÍNH & SIZE */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
            <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs">2</span>
              Đặc Tính & Kích Cỡ
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Chất liệu vải</label>
                <input 
                  className="w-full border border-slate-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 bg-slate-50 transition-all hover:bg-white" 
                  placeholder="VD: Cotton 100%, Cá sấu..."
                  value={chatLieu} onChange={e => setChatLieu(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Nhà cung cấp (Gia công)</label>
                <input 
                  className="w-full border border-slate-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 bg-slate-50 transition-all hover:bg-white" 
                  placeholder="VD: Xưởng may A..."
                  value={ncc} onChange={e => setNcc(e.target.value)}
                />
              </div>
            </div>

            <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-bold text-blue-900">✨ Tỉ lệ Size chuẩn <span className="text-rose-500">*</span></label>
                <button onClick={() => setIsCreatingRatio(!isCreatingRatio)} className="text-xs text-blue-700 font-bold hover:bg-blue-100 bg-white border border-blue-200 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 shadow-sm">
                  <Plus className="w-3 h-3"/> Tạo tỉ lệ mới
                </button>
              </div>
              
              <select 
                className="w-full border border-blue-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 bg-white font-medium text-slate-700 cursor-pointer shadow-sm"
                value={presetId} onChange={e => setPresetId(e.target.value)}
              >
                {SIZE_RATIO_PRESETS.length > 0 && (
                  <optgroup label="Bảng chuẩn hệ thống">
                    {SIZE_RATIO_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>{preset.label}</option>
                    ))}
                  </optgroup>
                )}
                {customPresets.length > 0 && (
                  <optgroup label="Bảng tự tạo">
                    {customPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>{preset.label}</option>
                    ))}
                  </optgroup>
                )}
              </select>
              
              {isCreatingRatio && (
                <div className="mt-3 p-4 bg-white border border-blue-200 rounded-xl shadow-sm space-y-4">
                   <div className="text-sm font-bold text-blue-800 flex items-center gap-2">
                     <span className="w-1.5 h-4 bg-blue-500 rounded-full"></span>
                     Tạo tỉ lệ Size tùy chỉnh
                   </div>
                   <div className="grid grid-cols-2 gap-4">
                     <div>
                       <label className="text-xs font-semibold text-slate-500 mb-1 block">Danh sách Size</label>
                       <input className="w-full border border-slate-300 p-2 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/50 outline-none uppercase font-mono bg-slate-50" value={customSizes} onChange={e => setCustomSizes(e.target.value.toUpperCase())} placeholder="VD: S:M:L:XL" />
                     </div>
                     <div>
                       <label className="text-xs font-semibold text-slate-500 mb-1 block">Tỉ lệ tương ứng</label>
                       <input className="w-full border border-slate-300 p-2 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/50 outline-none font-mono bg-slate-50" value={customValues} onChange={e => setCustomValues(e.target.value)} placeholder="VD: 1:2:2:1" />
                     </div>
                   </div>
                   <div className="flex gap-2 pt-2">
                     <button className="flex-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg py-2 text-sm font-bold shadow-sm transition-colors" onClick={handleSaveCustomRatio}>Lưu tỉ lệ</button>
                     <button className="px-4 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg py-2 text-sm font-bold transition-colors" onClick={() => setIsCreatingRatio(false)}>Hủy</button>
                   </div>
                </div>
              )}
            </div>
          </div>

          {/* KHỐI 3: THIẾT LẬP GIÁ BÁN */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-amber-500"></div>
            <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-xs">3</span>
              Thiết Lập Giá Bán
            </h3>
            
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {[
                { label: "Giá Bán lẻ", value: giaBanLe, set: setGiaBanLe },
                { label: "Giá Bán sỉ", value: giaBanSi, set: setGiaBanSi },
                { label: "Giá Bán lô", value: giaBanLo, set: setGiaBanLo },
                { label: "Giá TikTok Shop", value: giaTikTok, set: setGiaTikTok },
                { label: "Giá Shopee", value: giaShopee, set: setGiaShopee },
              ].map((item, idx) => (
                <div key={idx} className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase tracking-wider">{item.label}</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₫</span>
                    <input 
                      type="number" 
                      className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-2 focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 font-mono font-bold text-slate-700" 
                      placeholder="0" 
                      value={item.value || ""} 
                      onChange={e => item.set(Number(e.target.value))} 
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* KHỐI 4: QUẢN LÝ BIẾN THỂ MÀU SẮC & ĐỊNH MỨC */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-fuchsia-500"></div>
            
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-fuchsia-100 text-fuchsia-700 flex items-center justify-center text-xs">4</span>
                Quản Lý Biến Thể Màu & Tồn Kho
              </h3>
              <button 
                onClick={() => setDsMau([...dsMau, { ten: "", maSKU: "", dinhMuc: 0.25, img: "", video: "", hinhAnhChiTiet: [], soLuongKho: 0 }])}
                className="text-sm bg-fuchsia-600 text-white px-4 py-2 rounded-xl font-bold hover:bg-fuchsia-700 transition-colors flex items-center gap-1 shadow-sm"
              >
                <Plus className="w-4 h-4"/> Thêm màu mới
              </button>
            </div>

            {/* THANH ĐIỀU CHỈNH TỔNG TỒN KHO */}
            <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-200/80 rounded-2xl p-4 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shrink-0">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-2">
                    Tổng Tồn Kho Sản Phẩm
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 border border-emerald-300">
                      {dsMau.reduce((s, m) => s + (Number(m.soLuongKho) || 0), 0)} SP
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-600 font-medium mt-0.5">
                    Nhập tổng số lượng để tự động phân bổ cho các màu, hoặc điều chỉnh chi tiết từng màu bên dưới
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={dsMau.reduce((s, m) => s + (Number(m.soLuongKho) || 0), 0) || ""}
                    onChange={(e) => {
                      const newTotal = Math.max(0, parseInt(e.target.value) || 0);
                      handlePhanBoTongTonKho(newTotal);
                    }}
                    className="w-36 pl-3 pr-9 py-2 text-right font-mono font-extrabold text-lg text-emerald-700 bg-white border-2 border-emerald-400 rounded-xl focus:ring-2 focus:ring-emerald-500/50 outline-none shadow-sm"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-xs font-bold text-emerald-600">SP</span>
                </div>
              </div>
            </div>
            
            <div className="flex flex-col gap-4">
              {dsMau.map((m, i) => (
                <div key={i} className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-5 relative shadow-sm hover:shadow-md transition-shadow group">
                  
                  {/* Cột trái: Media (Ảnh/Video đại diện) */}
                  <div className="w-full md:w-auto flex flex-row gap-3">
                    <div className="flex flex-col gap-1 w-24">
                      <span className="text-[10px] font-bold text-slate-400 uppercase text-center">Ảnh Chính</span>
                      <DropImageZone
                        onFiles={(files) => {
                          const file = files[0];
                          if (!file) return;
                          uploadProductFile(file, "mau-anh").then((url) => {
                            const prevImg = dsMau[i]?.img;
                            const n = [...dsMau]; n[i].img = url; setDsMau(n);
                            if (!selectedCoverImg || (prevImg && selectedCoverImg === prevImg)) {
                              setSelectedCoverImg(url);
                            }
                          }).catch((err) => toast.error(err instanceof Error ? err.message : "Không upload được ảnh"));
                        }}
                        dropLabel="Thả ảnh"
                      >
                        <div className="w-24 aspect-square flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-fuchsia-400 rounded-xl bg-white relative overflow-hidden group/img shadow-sm transition-colors cursor-pointer">
                        {m.img ? (
                          <img src={m.img} alt={m.ten} className="w-full h-full object-cover group-hover/img:opacity-50 transition-opacity" />
                        ) : (
                          <div className="text-center text-slate-400">
                            <Plus className="w-6 h-6 mx-auto mb-1 text-slate-300 group-hover/img:text-fuchsia-400" />
                          </div>
                        )}
                        <input
                          type="file"
                          className="absolute inset-0 opacity-0 cursor-pointer"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            uploadProductFile(file, "mau-anh").then((url) => {
                              const prevImg = dsMau[i]?.img;
                              const n = [...dsMau]; n[i].img = url; setDsMau(n);
                              if (!selectedCoverImg || (prevImg && selectedCoverImg === prevImg)) {
                                setSelectedCoverImg(url);
                              }
                            }).catch((err) => toast.error(err instanceof Error ? err.message : "Không upload được ảnh"));
                          }}
                        />
                      </div>
                      </DropImageZone>
                      {m.img && (
                        <button
                          type="button"
                          onClick={() => setSelectedCoverImg(m.img)}
                          className={`text-[10px] font-bold px-1.5 py-1 rounded-lg border transition cursor-pointer ${
                            (selectedCoverImg ? selectedCoverImg === m.img : i === dsMau.findIndex((x) => Boolean(x.img)))
                              ? "bg-cyan-600 text-white border-cyan-600 shadow-2xs"
                              : "bg-white text-slate-600 border-slate-300 hover:border-cyan-500 hover:text-cyan-700"
                          }`}
                          title="Chọn làm ảnh đại diện hiển thị ngoài Danh mục sản phẩm"
                        >
                          {(selectedCoverImg ? selectedCoverImg === m.img : i === dsMau.findIndex((x) => Boolean(x.img)))
                            ? "✓ Ảnh đại diện"
                            : "Đặt đại diện"}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 w-[5.25rem]">
                      <span className="text-[10px] font-bold text-slate-400 uppercase text-center">Video (Dọc)</span>
                      <div className="w-[5.25rem] aspect-[9/16] flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-fuchsia-400 rounded-xl bg-slate-100 relative overflow-hidden group/vid shadow-sm transition-colors cursor-pointer">
                        {m.video ? (
                          <video src={m.video} className="w-full h-full object-cover group-hover/vid:opacity-50 transition-opacity" />
                        ) : (
                          <div className="text-center text-slate-400">
                            <Plus className="w-6 h-6 mx-auto mb-1 text-slate-300 group-hover/vid:text-fuchsia-400" />
                          </div>
                        )}
                        <input
                          type="file"
                          className="absolute inset-0 opacity-0 cursor-pointer"
                          accept="video/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            uploadProductFile(file, "mau-video").then((url) => {
                              const n = [...dsMau]; n[i].video = url; setDsMau(n);
                            }).catch((err) => toast.error(err instanceof Error ? err.message : "Không upload được video"));
                          }}
                        />
                        {m.video && <div className="absolute top-1 right-1 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded shadow backdrop-blur-sm">Video</div>}
                      </div>
                    </div>
                  </div>
                  
                  {/* Cột phải: Thông số chi tiết & Ảnh phụ */}
                  <div className="flex-1 flex flex-col gap-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">Tên màu sắc</label>
                        <input 
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-fuchsia-500/50 outline-none" 
                          placeholder="VD: Đen, Trắng..."
                          value={m.ten} onChange={e => { const n = [...dsMau]; n[i].ten = e.target.value; setDsMau(n); }}
                        />
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">Mã SKU Phân loại</label>
                        <input 
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold text-fuchsia-700 uppercase focus:ring-2 focus:ring-fuchsia-500/50 outline-none bg-fuchsia-50/30" 
                          placeholder="VD: M024-DEN"
                          value={m.maSKU} onChange={e => { const n = [...dsMau]; n[i].maSKU = e.target.value.toUpperCase(); setDsMau(n); }}
                        />
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">Định mức Vải (kg/sp)</label>
                        <input 
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500/50 outline-none font-mono" 
                          placeholder="0.25" type="number" step="0.01"
                          value={m.dinhMuc || ""} onChange={e => { const n = [...dsMau]; n[i].dinhMuc = parseFloat(e.target.value) || 0; setDsMau(n); }}
                        />
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">Số lượng Tồn Kho</label>
                        <input 
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500/50 outline-none font-mono text-emerald-700 bg-emerald-50/30" 
                          placeholder="0" type="number" min="0"
                          value={m.soLuongKho === undefined ? "" : m.soLuongKho} 
                          onChange={e => { 
                            const val = e.target.value === "" ? 0 : Math.max(0, parseInt(e.target.value) || 0); 
                            const n = [...dsMau]; 
                            n[i].soLuongKho = val; 
                            setDsMau(n); 
                          }}
                        />
                      </div>
                    </div>

                    {/* Ảnh chi tiết */}
                    <DropImageZone
                      onFiles={(fileList) => {
                        const files = Array.from(fileList);
                        Promise.all(files.map((file) => uploadProductFile(file, "mau-chi-tiet")))
                          .then((urls) => {
                            const n = [...dsMau]; n[i].hinhAnhChiTiet = [...(n[i].hinhAnhChiTiet || []), ...urls]; setDsMau(n);
                          })
                          .catch((err) => toast.error(err instanceof Error ? err.message : "Không upload được ảnh"));
                      }}
                      dropLabel="Thả nhiều ảnh vào Gallery"
                    >
                    <div className="flex flex-col gap-2 w-full bg-white p-3 rounded-xl border border-slate-200">
                      <div className="flex items-center justify-between">
                         <span className="text-xs font-bold text-slate-600">Bộ ảnh chi tiết (Gallery)</span>
                         <label className="text-xs bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg cursor-pointer font-bold hover:bg-slate-200 transition-colors border border-slate-300 flex items-center gap-1 shadow-sm">
                            <Plus className="w-3 h-3"/> Thêm ảnh
                            <input
                              type="file" multiple accept="image/*" className="hidden"
                              onChange={(e) => {
                                const files = Array.from(e.target.files || []);
                                Promise.all(files.map((file) => uploadProductFile(file, "mau-chi-tiet")))
                                  .then((urls) => {
                                    const n = [...dsMau]; n[i].hinhAnhChiTiet = [...(n[i].hinhAnhChiTiet || []), ...urls]; setDsMau(n);
                                  })
                                  .catch((err) => toast.error(err instanceof Error ? err.message : "Không upload được ảnh"));
                              }}
                            />
                         </label>
                      </div>
                      <div className="flex gap-2.5 overflow-x-auto pb-2 pt-1 no-scrollbar min-h-[60px]">
                        {m.hinhAnhChiTiet && m.hinhAnhChiTiet.length > 0 ? (
                           m.hinhAnhChiTiet.map((imgUrl, idx) => (
                              <div key={idx} className="w-14 h-14 shrink-0 rounded-lg border border-slate-200 relative group/thumb overflow-hidden shadow-sm">
                                 <img src={imgUrl} className="w-full h-full object-cover" />
                                 <div 
                                    className="absolute inset-0 bg-black/50 hidden group-hover/thumb:flex items-center justify-center cursor-pointer backdrop-blur-sm"
                                    onClick={() => {
                                       const n = [...dsMau];
                                       n[i].hinhAnhChiTiet = n[i].hinhAnhChiTiet?.filter((_, index) => index !== idx);
                                       setDsMau(n);
                                    }}
                                 >
                                    <Trash2 className="w-4 h-4 text-white" />
                                 </div>
                              </div>
                           ))
                        ) : (
                           <div className="text-xs text-slate-400 italic flex items-center w-full h-full justify-center bg-slate-50 rounded-lg border border-dashed border-slate-200 py-3">
                             Kéo thả hoặc bấm Thêm ảnh để upload ảnh phụ, ảnh mẫu mặc...
                           </div>
                        )}
                      </div>
                    </div>
                    </DropImageZone>
                  </div>
                  
                  {/* Nút xóa biến thể */}
                  {dsMau.length > 1 && (
                    <button 
                      onClick={() => setDsMau(dsMau.filter((_, idx) => idx !== i))} 
                      className="absolute -top-3 -right-3 p-2 bg-white text-rose-500 hover:bg-rose-50 border border-slate-200 rounded-full shadow-md transition-all opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100"
                      title="Xóa màu này"
                    >
                      <Trash2 className="w-4 h-4"/>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          
          {/* Spacing for sticky footer */}
          <div className="h-4"></div>
        </div>

        {/* STICKY FOOTER */}
        <div className="p-4 sm:px-6 sm:py-4 border-t border-slate-200 bg-white flex justify-end gap-3 sticky bottom-0 z-20 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          <button 
            type="button"
            disabled={isSubmitting} 
            onClick={onClose} 
            className="px-6 py-2.5 font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
          >
            Đóng
          </button>
          <button 
            type="button"
            disabled={isSubmitting} 
            onClick={handleSave} 
            className="px-8 py-2.5 font-bold text-white bg-[#2B4C3E] hover:bg-[#1f382d] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl flex items-center gap-2 shadow-md hover:shadow-lg transition-all scale-100 hover:scale-[1.02] cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ĐANG LƯU...
              </>
            ) : (
              <>
                <Save className="w-5 h-5" /> LƯU SẢN PHẨM
              </>
            )}
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
