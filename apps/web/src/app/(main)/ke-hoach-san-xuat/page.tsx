"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Trash2, CheckSquare, Square, X } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { useKHSX, type KHSX, type TrangThaiKHSX } from "@/lib/data/khsx-store";
import { useLenhCat, generateLenhCatId, type LoaiSP } from "@/lib/data/lenh-cat-store";
import { cloneChiPhiMap, DEFAULT_CHI_PHI_CO_DINH_FALLBACK, pickDefaultMauChiPhi } from "@/lib/mau-chi-phi-defaults";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import ImageLightbox from "@/components/ui/ImageLightbox";
import type { ViewMode } from "@/components/DataViewToggle";

import { KeHoachSXHeader } from "./components/KeHoachSXHeader";
import { KeHoachSXFilterBar, type FilterKHSXTab } from "./components/KeHoachSXFilterBar";
import { KeHoachSXTableView } from "./components/KeHoachSXTableView";
import { KeHoachSXCardView } from "./components/KeHoachSXCardView";
import { KeHoachSXModal } from "./components/KeHoachSXModal";
import { KeHoachSXTongHopView } from "./components/KeHoachSXTongHopView";
import { KeHoach30NgayView } from "./components/KeHoach30NgayView";

export type MainTabKeHoachSX = "khsx" | "ke_hoach_30_ngay" | "tong_hop";

export default function KeHoachSXPage() {
  const router = useRouter();
  const { user } = useSession();
  const { khsx, themKHSX, suaKHSX, xoaKHSX, anNhieuKHSX, xoaNhieuKHSX } = useKHSX();
  const { dsLenhCat, themLenhCat, xoaLenhCat, dsMauChiPhi } = useLenhCat();
  const { dsSanPham } = useDanhMucSP();

  // Tab chính: Theo Mã / Kế Hoạch 30 Ngày / Kế Hoạch Tháng (MRP) / Điều Phối Lệnh Cắt
  const [mainTab, setMainTab] = useState<MainTabKeHoachSX>("khsx");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (tabParam === "ke_hoach_30_ngay" || tabParam === "tong_hop" || tabParam === "khsx") {
      setMainTab(tabParam);
    }
  }, []);

  // Chế độ xem: Mặc định Dạng Danh Sách (list)
  const [viewMode, setViewModeState] = useState<ViewMode>("list");
  useEffect(() => {
    const saved = localStorage.getItem("mimin_khsx_view_mode") as ViewMode | null;
    if (saved === "card" || saved === "list") setViewModeState(saved);
  }, []);
  const setViewMode = (mode: ViewMode) => {
    const normalized: ViewMode = mode === "table" ? "list" : mode;
    setViewModeState(normalized);
    localStorage.setItem("mimin_khsx_view_mode", normalized);
  };

  // State Bộ Lọc & Tìm Kiếm
  const [filterTrangThai, setFilterTrangThai] = useState<FilterKHSXTab>("Tất cả");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedLoaiSP, setSelectedLoaiSP] = useState("ALL");
  const [selectedXuong, setSelectedXuong] = useState("ALL");
  const [sortBy, setSortBy] = useState("id_desc");

  // State Modal & Lightbox
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<KHSX | null>(null);
  const [activeEditors, setActiveEditors] = useState<Record<string, string[]>>({});
  const [zoomImg, setZoomImg] = useState<{ url: string; alt?: string; badge?: string } | null>(null);

  // Tự động đồng bộ hình ảnh từ Lệnh Cắt sang KHSX (khi có bổ sung ảnh ở Lệnh Cắt)
  useEffect(() => {
    if (!khsx || khsx.length === 0 || !dsLenhCat || dsLenhCat.length === 0) return;
    khsx.forEach((kItem) => {
      const matched = dsLenhCat.find(
        (lc: any) =>
          (kItem.lenhCatId && lc.id === kItem.lenhCatId) ||
          (kItem.maSP && (lc.maSP === kItem.maSP || lc.id.endsWith(kItem.maSP)))
      );
      if (matched?.dsMau && matched.dsMau.length > 0) {
        const lcImg = matched.dsMau[0]?.img;
        const khsxImg = kItem.dsMau?.[0]?.img;
        if (lcImg && lcImg !== khsxImg) {
          suaKHSX(kItem.id, { dsMau: matched.dsMau }, null);
        }
      }
    });
  }, [khsx, dsLenhCat, suaKHSX]);

  // Lắng nghe người đang chỉnh sửa real-time qua Supabase Channel
  useEffect(() => {
    let channel: any = null;
    let sb: any = null;

    import("@/lib/supabase/client").then(({ supabase }) => {
      if (!supabase) return;
      sb = supabase;
      channel = supabase.channel("global_lenh_cat_presence", {
        config: { presence: { key: "watcher-" + Math.random() } },
      });
      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState();
          const newMap: Record<string, string[]> = {};
          for (const key in state) {
            const presences = state[key] as any[];
            for (const p of presences) {
              if (p.editingId && p.name) {
                if (!newMap[p.editingId]) newMap[p.editingId] = [];
                if (!newMap[p.editingId].includes(p.name)) {
                  newMap[p.editingId].push(p.name);
                }
              }
            }
          }
          setActiveEditors(newMap);
        })
        .subscribe();
    });

    return () => {
      if (sb && channel) {
        sb.removeChannel(channel);
      }
    };
  }, []);

  // Tự động trigger "Tạo Lệnh Cắt" nếu chuyển trang từ Danh mục SP với "Đặt Sản Xuất"
  useEffect(() => {
    if (khsx.length > 0) {
      const autoId = localStorage.getItem("mimin_auto_tao_lenh_cat_khsx_id");
      if (autoId) {
        const item = khsx.find((x) => x.id === autoId);
        if (item && !item.lenhCatId) {
          localStorage.removeItem("mimin_auto_tao_lenh_cat_khsx_id");
          setTimeout(() => {
            taoLenhCat(item);
          }, 300);
        }
      }
    }
  }, [khsx]);

  const activeKHSX = useMemo(() => khsx.filter((x) => !x.daAn), [khsx]);
  const hiddenKHSX = useMemo(() => khsx.filter((x) => Boolean(x.daAn)), [khsx]);
  const activeLenhCat = useMemo(() => dsLenhCat.filter((lc) => !lc.daAn), [dsLenhCat]);

  const sourceList = filterTrangThai === "Đã ẩn" ? hiddenKHSX : activeKHSX;

  // Thu thập danh sách Loại SP độc nhất
  const danhSachLoaiSP = useMemo(() => {
    const set = new Set<string>();
    sourceList.forEach((item) => {
      if (item.loai) set.add(item.loai);
      if (item.loaiSP) set.add(item.loaiSP);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [sourceList]);

  // Thu thập danh sách Xưởng độc nhất
  const danhSachXuong = useMemo(() => {
    const set = new Set<string>();
    sourceList.forEach((item) => {
      if (item.xuongPhuTrach) set.add(item.xuongPhuTrach.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [sourceList]);

  // Bộ đếm số lượng cho từng Tab Trạng thái (chỉ tính kế hoạch đang hoạt động, cộng thêm mục Đã ẩn)
  const counts = useMemo(() => {
    const map: Record<string, number> = {
      "Lên kế hoạch": 0,
      "Đang SX": 0,
      "Hoàn thành": 0,
      "Trễ hạn": 0,
      "Đã ẩn": hiddenKHSX.length,
    };
    activeKHSX.forEach((item) => {
      if (map[item.trangThai] !== undefined) {
        map[item.trangThai]++;
      }
    });
    return map;
  }, [activeKHSX, hiddenKHSX.length]);

  // Lọc và Sắp xếp danh sách KHSX
  const filteredKHSX = useMemo(() => {
    let result = sourceList.filter((item) => {
      // 1. Lọc theo Tab trạng thái
      if (filterTrangThai !== "Tất cả" && filterTrangThai !== "Đã ẩn" && item.trangThai !== filterTrangThai) return false;

      // 2. Lọc theo từ khóa tìm kiếm (Mã KHSX, Mã SP, Tên SP, Lệnh cắt, Tên màu, Xưởng)
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const matchKHSX = (item.maKHSX || item.id || "").toLowerCase().includes(q);
        const matchMaSP = (item.maSP || "").toLowerCase().includes(q);
        const matchTenSP = (item.sanPham || item.tenSP || "").toLowerCase().includes(q);
        const matchLC = (item.lenhCatId || "").toLowerCase().includes(q);
        const matchXuong = (item.xuongPhuTrach || "").toLowerCase().includes(q);
        const matchMau = (item.dsMau || []).some(
          (m) => (m.ten || "").toLowerCase().includes(q) || (m.maSKU || "").toLowerCase().includes(q)
        );

        if (!matchKHSX && !matchMaSP && !matchTenSP && !matchLC && !matchXuong && !matchMau) {
          return false;
        }
      }

      // 3. Lọc theo Loại SP
      if (selectedLoaiSP !== "ALL") {
        if (item.loai !== selectedLoaiSP && item.loaiSP !== selectedLoaiSP) return false;
      }

      // 4. Lọc theo Xưởng phụ trách
      if (selectedXuong !== "ALL") {
        if (!item.xuongPhuTrach || !item.xuongPhuTrach.includes(selectedXuong)) return false;
      }

      return true;
    });

    // 5. Sắp xếp
    result = [...result].sort((a, b) => {
      if (sortBy === "id_desc") {
        return (b.maKHSX || b.id).localeCompare(a.maKHSX || a.id, undefined, { numeric: true });
      }
      if (sortBy === "id_asc") {
        return (a.maKHSX || a.id).localeCompare(b.maKHSX || b.id, undefined, { numeric: true });
      }
      if (sortBy === "deadline_asc") {
        return (a.denNgay || "").localeCompare(b.denNgay || "");
      }
      if (sortBy === "qty_desc") {
        return (b.soLuong || 0) - (a.soLuong || 0);
      }
      if (sortBy === "qty_asc") {
        return (a.soLuong || 0) - (b.soLuong || 0);
      }
      return 0;
    });

    return result;
  }, [sourceList, filterTrangThai, searchTerm, selectedLoaiSP, selectedXuong, sortBy]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterTrangThai, mainTab]);

  const visibleSelectedIds = useMemo(
    () => filteredKHSX.filter((item) => selectedIds.has(item.id)).map((item) => item.id),
    [filteredKHSX, selectedIds]
  );
  const selectedIdSet = useMemo(() => new Set(visibleSelectedIds), [visibleSelectedIds]);
  const allVisibleSelected = filteredKHSX.length > 0 && visibleSelectedIds.length === filteredKHSX.length;

  const hasActiveFilters =
    filterTrangThai !== "Tất cả" || searchTerm.trim() !== "" || selectedLoaiSP !== "ALL" || selectedXuong !== "ALL";

  const handleResetFilters = () => {
    setFilterTrangThai("Tất cả");
    setSearchTerm("");
    setSelectedLoaiSP("ALL");
    setSelectedXuong("ALL");
    setSortBy("id_desc");
  };

  // Logic Tạo Lệnh Cắt từ KHSX
  const taoLenhCat = async (item: KHSX) => {
    try {
      const newId = generateLenhCatId(dsLenhCat);
      const { supabase } = await import("@/lib/supabase/client");

      if (supabase) {
        // Fast-fail check
        const { data: checkData } = await supabase.from("khsx").select("lenhCatId").eq("id", item.id).single();
        const existingLenhCatId = checkData ? checkData.lenhCatId : null;
        if (existingLenhCatId) {
          toast.error(`Kế hoạch này đã được tạo Lệnh Cắt (${existingLenhCatId}) bởi người khác!`);
          suaKHSX(item.id, { lenhCatId: existingLenhCatId }, null);
          return;
        }
      }

      const now = new Date().toISOString().slice(0, 10);

      let sp: any = null;
      if (item.maSP || item.sanPham || item.tenSP) {
        try {
          const spRaw = localStorage.getItem("mimin_danh_muc_v2") || localStorage.getItem("mimin_danh_muc_sp");
          if (spRaw) {
            const spList = JSON.parse(spRaw);
            sp = spList.find(
              (s: any) =>
                (item.maSP && (s.id === item.maSP || s.ma_sp === item.maSP)) ||
                ((item.tenSP || item.sanPham) && s.tenSP === (item.tenSP || item.sanPham))
            );
          }
        } catch (e) {}
      }

      const newLenhCat = {
        id: newId,
        loaiLenh: "HangNha" as const,
        loaiSP: (function () {
          let val = item.loaiSP;
          if (sp && sp.loaiSP) val = sp.loaiSP;

          if (!val || val === "BoTru") {
            const checkStr = (item.sanPham || item.tenSP || "").toLowerCase();
            if (checkStr.includes("áo polo") || checkStr.includes("ao polo")) val = "AoPolo";
            else if (checkStr.includes("áo trụ") || checkStr.includes("ao tru") || checkStr.includes("cổ trụ") || checkStr.includes("co tru")) val = "AoTru";
            else if (checkStr.includes("áo tròn") || checkStr.includes("áo cổ tròn") || checkStr.includes("cổ tròn") || checkStr.includes("co tron")) val = "AoCoTron";
            else if (checkStr.includes("bộ tròn") || checkStr.includes("bộ cổ tròn") || checkStr.includes("bo tron") || checkStr.includes("bo co tron")) val = "BoCoTron";
            else if (checkStr.includes("phụ kiện") || checkStr.includes("quần") || checkStr.includes("quan")) val = "PhuKien";
            else if (checkStr.includes("áo thun") || checkStr.includes("áo") || checkStr.includes("ao")) val = "AoCoTron";
          }
          return (["AoTru", "AoCoTron", "BoTru", "BoCoTron", "AoPolo", "PhuKien"].includes(val as string)
            ? val
            : "BoTru") as LoaiSP;
        })(),
        maSP: item.maSP || sp?.id || "",
        tenSP: item.tenSP || item.sanPham || sp?.tenSP || "",
        tongSL: item.soLuong,
        hanHoanThanh: item.denNgay,
        tiLeSize: item.tiLeSize || sp?.tiLeSize || "1:2:2:1",
        dsMau: (item.dsMau || []).map((mau) => {
          let mergedImg = mau.img;
          let mergedImgQuan = (mau as any).imgQuan;
          if (!mergedImg && sp && sp.dsMau) {
            const spMau = sp.dsMau.find((sm: any) => sm.ten === mau.ten || sm.maSKU === mau.maSKU);
            if (spMau) {
              mergedImg = spMau.img || "";
              mergedImgQuan = spMau.imgQuan || "";
            }
          }
          return {
            ...mau,
            img: mergedImg || "",
            imgQuan: mergedImgQuan || "",
          };
        }),
        dsPhuLieu: sp?.dsPhuLieu || [],
        phanCong: (sp?.phanCong && sp.phanCong.length > 0)
          ? sp.phanCong
          : [
              {
                id: "cat",
                tenCongDoan: "Cắt",
                loaiNguoi: "noi_bo",
                nguoiMa: "NV006",
                nguoiTen: "Tổ Cắt",
                donGia: 0,
                soLuong: item.soLuong,
                thanhTien: 0,
                daThanhToan: 0,
                conLai: 0,
                trangThaiTT: "chua_tra",
                trangThaiCD: "cho_giao",
              },
            ],
        ...(() => {
          const savedSpChiPhi = sp?.chiPhiCoDinh && Object.keys(sp.chiPhiCoDinh).length > 0 ? sp.chiPhiCoDinh : null;
          const defaultMauCP = pickDefaultMauChiPhi(dsMauChiPhi);
          if (savedSpChiPhi) {
            return { chiPhiCoDinh: savedSpChiPhi };
          }
          if (defaultMauCP) {
            return {
              mauChiPhi: defaultMauCP.id,
              chiPhiCoDinh: cloneChiPhiMap(defaultMauCP.chiPhi),
            };
          }
          return { chiPhiCoDinh: cloneChiPhiMap(DEFAULT_CHI_PHI_CO_DINH_FALLBACK) };
        })(),
        phuTrachCat: "NV006",
        ghiChu: `Tạo từ kế hoạch ${item.maKHSX} bởi ${user?.name || "Người dùng"} lúc ${new Date().toLocaleTimeString(
          "vi-VN",
          { hour: "2-digit", minute: "2-digit" }
        )} ngày ${new Date().toLocaleDateString("vi-VN")}`,
        trangThai: "Nhap" as const,
        phienBanDinhMuc: 1,
        ngayTao: now,
      };

      const savedLenh = await themLenhCat(newLenhCat, user as any);
      const savedId = savedLenh?.id || newId;

      if (supabase) {
        const { data: updateData } = await supabase
          .from("khsx")
          .update({ lenhCatId: savedId })
          .eq("id", item.id)
          .or('lenhCatId.is.null,lenhCatId.eq.""')
          .select();

        if (!updateData || updateData.length === 0) {
          const { data: checkData } = await supabase.from("khsx").select("lenhCatId").eq("id", item.id).maybeSingle();
          const existingLenhCatId = checkData && checkData.lenhCatId !== "" ? checkData.lenhCatId : null;
          if (existingLenhCatId) {
            await xoaLenhCat(savedId, user as any);
            toast.error(`Trùng lặp: Kế hoạch này vừa được tạo Lệnh Cắt (${existingLenhCatId}) cùng lúc!`);
            suaKHSX(item.id, { lenhCatId: existingLenhCatId }, null);
            return;
          }
        }
      }

      suaKHSX(item.id, { lenhCatId: savedId }, user as any);
      toast.success(`Đã chuyển ${item.maSP || item.sanPham} thành Lệnh cắt ${savedId}`);
      localStorage.setItem("mimin_edit_lenh_cat_id", savedId);
      router.push("/lenh-cat");
    } catch (err: any) {
      if (err.message && err.message.includes("đã tồn tại")) {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase) {
          const { data: checkData } = await supabase.from("khsx").select("lenhCatId").eq("id", item.id).single();
          if (checkData && checkData.lenhCatId) {
            toast.error(`Trùng lặp: Kế hoạch này vừa được tạo Lệnh Cắt (${checkData.lenhCatId}) bởi người khác!`);
            suaKHSX(item.id, { lenhCatId: checkData.lenhCatId }, null);
            return;
          }
        }
      }
      toast.error(err.message || "Lỗi tạo lệnh cắt");
    }
  };

  const handleViewLenhCat = (lenhCatId: string) => {
    localStorage.setItem("mimin_edit_lenh_cat_id", lenhCatId);
    router.push("/lenh-cat");
  };

  const handleDelete = (item: KHSX) => {
    if (confirm(`Anh có chắc chắn muốn xóa kế hoạch sản xuất ${item.maKHSX} (${item.sanPham})?`)) {
      xoaKHSX(item.id, user);
      setSelectedIds((prev) => {
        if (!prev.has(item.id)) return prev;
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      toast.success(`Đã xóa kế hoạch sản xuất ${item.maKHSX}`);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAll = (checked: boolean) => {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(filteredKHSX.map((item) => item.id)));
  };

  const handleToggleHideOne = async (item: KHSX) => {
    const nextAn = !item.daAn;
    await anNhieuKHSX([item.id], nextAn, user);
    setSelectedIds((prev) => {
      if (!prev.has(item.id)) return prev;
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
    toast.success(nextAn ? `Đã ẩn kế hoạch ${item.maKHSX}` : `Đã hiện lại kế hoạch ${item.maKHSX}`);
  };

  const handleBulkHide = async (an: boolean) => {
    if (visibleSelectedIds.length === 0 || isBulkProcessing) return;
    setIsBulkProcessing(true);
    try {
      await anNhieuKHSX(visibleSelectedIds, an, user);
      toast.success(
        an
          ? `Đã ẩn ${visibleSelectedIds.length} kế hoạch sản xuất`
          : `Đã hiện lại ${visibleSelectedIds.length} kế hoạch sản xuất`
      );
      setSelectedIds(new Set());
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleBulkDelete = async () => {
    if (visibleSelectedIds.length === 0 || isBulkProcessing) return;
    if (!confirm(`Xóa vĩnh viễn ${visibleSelectedIds.length} kế hoạch sản xuất đã chọn? Hành động này không thể hoàn tác.`)) {
      return;
    }
    setIsBulkProcessing(true);
    try {
      await xoaNhieuKHSX(visibleSelectedIds, user);
      toast.success(`Đã xóa ${visibleSelectedIds.length} kế hoạch sản xuất`);
      setSelectedIds(new Set());
    } finally {
      setIsBulkProcessing(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in w-full max-w-full overflow-x-hidden">
      {/* 1. HEADER & KPI CARDS & TAB CHUYỂN ĐỔI TỔNG HỢP */}
      <KeHoachSXHeader
        khsx={activeKHSX}
        activeTab={mainTab}
        onChangeTab={setMainTab}
        onSelectStatusFilter={setFilterTrangThai}
        soLenhCanDieuPhoi={activeLenhCat.filter((lc) => lc.trangThai !== "HoanThanh").length}
        onOpenCreate={() => {
          setEditing(null);
          setShowForm(true);
        }}
      />

      {/* 2. HIỂN THỊ NỘI DUNG THEO TAB */}
      {mainTab === "tong_hop" ? (
        /* GIAO DIỆN ĐIỀU PHỐI TRIỂN KHAI LỆNH CẮT: ĐIỀU PHỐI VẢI, BO, XƯỞNG, TIẾN ĐỘ TỪNG LỆNH CẮT */
        <KeHoachSXTongHopView
          dsLenhCat={activeLenhCat}
          onZoomImg={(url) => setZoomImg({ url })}
          onViewLenhCat={handleViewLenhCat}
        />
      ) : mainTab === "ke_hoach_30_ngay" ? (
        <KeHoach30NgayView />
      ) : (
        /* GIAO DIỆN KẾ HOẠCH SẢN XUẤT TRUYỀN THỐNG */
        <>
          {/* THANH TÌM KIẾM, BỘ LỌC ĐA NĂNG & ĐIỀU HƯỚNG VIEW (DANH SÁCH / THẺ) */}
          <KeHoachSXFilterBar
            filterTrangThai={filterTrangThai}
            setFilterTrangThai={setFilterTrangThai}
            totalCount={activeKHSX.length}
            filteredCount={filteredKHSX.length}
            counts={counts}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            selectedLoaiSP={selectedLoaiSP}
            setSelectedLoaiSP={setSelectedLoaiSP}
            danhSachLoaiSP={danhSachLoaiSP}
            selectedXuong={selectedXuong}
            setSelectedXuong={setSelectedXuong}
            danhSachXuong={danhSachXuong}
            sortBy={sortBy}
            setSortBy={setSortBy}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={handleResetFilters}
            viewMode={viewMode}
            setViewMode={setViewMode}
          />

          {/* THANH CHỌN & THAO TÁC HÀNG LOẠT */}
          {filteredKHSX.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleSelectAll(!allVisibleSelected)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {allVisibleSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-teal-600" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  {allVisibleSelected ? "Bỏ chọn tất cả" : `Chọn tất cả (${filteredKHSX.length})`}
                </button>

                {visibleSelectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-50/90 dark:bg-emerald-950/60 border border-teal-200 dark:border-emerald-800 shadow-xs">
                    <span className="text-xs font-bold text-teal-800 dark:text-emerald-300 mr-1">
                      Đã chọn {visibleSelectedIds.length} kế hoạch
                    </span>

                    {filterTrangThai === "Đã ẩn" ? (
                      <button
                        type="button"
                        disabled={isBulkProcessing}
                        onClick={() => handleBulkHide(false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Hiện lại ({visibleSelectedIds.length})
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBulkProcessing}
                        onClick={() => handleBulkHide(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        Ẩn ({visibleSelectedIds.length})
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBulkProcessing}
                      onClick={handleBulkDelete}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Xóa ({visibleSelectedIds.length})
                    </button>

                    <button
                      type="button"
                      disabled={isBulkProcessing}
                      onClick={() => setSelectedIds(new Set())}
                      title="Bỏ chọn"
                      className="p-1 rounded-md text-slate-500 hover:text-slate-700 hover:bg-white/80 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* NỘI DUNG DANH SÁCH HOẶC THẺ */}
          {viewMode === "list" || viewMode === "table" ? (
            <KeHoachSXTableView
              list={filteredKHSX}
              dsLenhCat={dsLenhCat}
              dsSanPham={dsSanPham}
              activeEditors={activeEditors}
              selectedIds={selectedIdSet}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
              onToggleHide={handleToggleHideOne}
              onEdit={(item) => {
                setEditing(item);
                setShowForm(true);
              }}
              onDelete={handleDelete}
              onViewLenhCat={handleViewLenhCat}
              onTaoLenhCat={taoLenhCat}
              onZoomImg={(url, alt, badge) => setZoomImg({ url, alt, badge })}
            />
          ) : (
            <KeHoachSXCardView
              list={filteredKHSX}
              dsLenhCat={dsLenhCat}
              dsSanPham={dsSanPham}
              activeEditors={activeEditors}
              selectedIds={selectedIdSet}
              onToggleSelect={handleToggleSelect}
              onToggleHide={handleToggleHideOne}
              onEdit={(item) => {
                setEditing(item);
                setShowForm(true);
              }}
              onDelete={handleDelete}
              onViewLenhCat={handleViewLenhCat}
              onTaoLenhCat={taoLenhCat}
              onZoomImg={(url, alt, badge) => setZoomImg({ url, alt, badge })}
            />
          )}
        </>
      )}

      {/* 5. MODAL TẠO / SỬA KHSX (GIAO DIỆN CHUYÊN NGHIỆP, LOGIC CHÍNH XÁC) */}
      <KeHoachSXModal
        open={showForm}
        onClose={() => {
          setShowForm(false);
          setEditing(null);
        }}
        editing={editing}
        khsxList={khsx}
        dsSanPham={dsSanPham}
        dsLenhCat={dsLenhCat}
        onSave={async (patch) => {
          if (editing) {
            suaKHSX(editing.id, patch as any, user);
            toast.success(`Đã cập nhật kế hoạch sản xuất ${patch.maKHSX || editing.maKHSX}`);
          } else {
            themKHSX(patch as any, user);
            toast.success(`Đã tạo kế hoạch sản xuất ${patch.maKHSX}`);
          }
          setShowForm(false);
          setEditing(null);
        }}
      />

      {/* 6. MODAL PHÓNG TO ẢNH FULL MÀN HÌNH CÓ CON DẤU MÃ SP */}
      {zoomImg && (
        <ImageLightbox
          src={zoomImg.url}
          alt={zoomImg.alt}
          badge={zoomImg.badge}
          onClose={() => setZoomImg(null)}
        />
      )}
    </div>
  );
}
