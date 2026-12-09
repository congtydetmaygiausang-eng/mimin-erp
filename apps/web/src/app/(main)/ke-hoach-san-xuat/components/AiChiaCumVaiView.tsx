"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Download,
  Printer,
  Save,
  ShieldCheck,
  Trash2,
  Plus,
  X,
  RefreshCw,
  History,
  Droplets,
  Scissors,
  ExternalLink,
  CalendarPlus,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { useLenhCat, generateLenhCatId, detectLoaiSP, type LenhCat, type MauVai } from "@/lib/data/lenh-cat-store";
import { cloneChiPhiMap, DEFAULT_CHI_PHI_CO_DINH_FALLBACK, pickDefaultMauChiPhi } from "@/lib/mau-chi-phi-defaults";
import { createKeHoach30Ngay, fetchKeHoach30Ngay } from "@/lib/data/ke-hoach-30-ngay-store";
import { getFabricSwatchImage } from "@/lib/fabric-swatches";
import {
  getAllInventory,
  subscribeInventoryChanges,
  syncInventoryWithSupabase,
} from "@/lib/inventory-engine";
import type { KhoVai } from "@/lib/data/real-data";
import * as XLSX from "xlsx";
import {
  DEFAULT_CHIA_CUM_CONFIG,
  runAiChiaCumVai,
  type ChiaCumConfig,
  type ChiaCumResult,
} from "@/lib/ai-chia-cum-vai";
import {
  usePhienChiaCumVai,
  type PhienChiaCumVai,
} from "@/lib/data/chia-cum-vai-store";
import { Portal } from "@/components/ui/Portal";

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function downloadCsvFile(filename: string, rows: string[][]): void {
  const csvContent =
    "\uFEFF" +
    rows
      .map((cols) =>
        cols.map((col) => `"${String(col ?? "").replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AiChiaCumVaiView() {
  const router = useRouter();
  const { user } = useSession();
  const { dsLenhCat, themLenhCat, dsMauChiPhi } = useLenhCat();
  const {
    danhSachPhien,
    loading: loadingPhien,
    luuBanNhap,
    chotPhuongAn,
    huyBanNhap,
  } = usePhienChiaCumVai();

  // Chỉ ĐỌC (read-only) tồn kho vải hiện tại
  const [inventory, setInventory] = useState<KhoVai[]>(() => getAllInventory());
  const [isRefreshingInv, setIsRefreshingInv] = useState(false);

  useEffect(() => {
    setInventory(getAllInventory());
    const unsub = subscribeInventoryChanges(() => {
      setInventory(getAllInventory());
    });
    void syncInventoryWithSupabase().then(() => {
      setInventory(getAllInventory());
    });
    return unsub;
  }, []);

  const handleRefreshInventory = async () => {
    setIsRefreshingInv(true);
    try {
      await syncInventoryWithSupabase();
      setInventory(getAllInventory());
      toast.success("Đã đồng bộ số tồn kho vải mới nhất (Read-only).");
    } finally {
      setIsRefreshingInv(false);
    }
  };

  // Cấu hình tham số chia cụm
  const [config, setConfig] = useState<ChiaCumConfig>(DEFAULT_CHIA_CUM_CONFIG);
  const [tenPhien, setTenPhien] = useState("");
  const [newExcludeInput, setNewExcludeInput] = useState("");
  const [newMandatoryInput, setNewMandatoryInput] = useState("");
  const [newPantInput, setNewPantInput] = useState("");
  const [conflictA, setConflictA] = useState("");
  const [conflictB, setConflictB] = useState("");

  // Kết quả mô phỏng hiện tại & phiên đang xem
  const [result, setResult] = useState<ChiaCumResult | null>(null);
  const [activePhien, setActivePhien] = useState<PhienChiaCumVai | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [subTab, setSubTab] = useState<"ket_qua" | "doi_soat" | "lich_su">("ket_qua");
  const [resultViewMode, setResultViewMode] = useState<"bang_khsx" | "cum_cards">("bang_khsx");
  const [pushingTo30Day, setPushingTo30Day] = useState(false);
  const [creatingLenhCatKey, setCreatingLenhCatKey] = useState<string | null>(null);

  const findLenhCatByMaSP = (maSP: string): LenhCat | undefined => {
    const clean = (maSP || "").trim().toUpperCase();
    if (!clean) return undefined;
    return dsLenhCat.find(
      (lc) => !lc.daAn && ((lc.maSP || "").trim().toUpperCase() === clean || lc.id.toUpperCase().endsWith(clean))
    );
  };

  const handlePushToKeHoach30Ngay = async () => {
    if (!result || result.bangKeHoachSanXuat.length === 0) {
      toast.warning("Chưa có dữ liệu chia cụm để đẩy sang Kế hoạch 30 ngày.");
      return;
    }
    setPushingTo30Day(true);
    try {
      const existing = await fetchKeHoach30Ngay();
      let thuTu = existing.length + 1;
      for (const r of result.bangKeHoachSanXuat) {
        await createKeHoach30Ngay({
          thuTu: thuTu++,
          maSP: r.maSP,
          loaiSP: r.loaiSP === "Áo Trụ M" ? "Áo Trụ lẻ" : r.loaiSP,
          hinhAnh: "",
          mauAo: r.mauAo,
          mauQuan: r.mauQuan === "--- Không có ---" ? "" : r.mauQuan,
          mauBoCo: r.mauBoCo,
          giaiDoan: (Number(r.giaiDoan) || 1) as 1 | 2 | 3,
          trangThai: activePhien?.trangThai === "CONFIRMED" ? "chinh_thuc" : "du_kien",
          slKeHoach: r.slKeHoach,
          dmVaiChinh: r.dmVaiChinhKgPerSp,
          dmBoCo: 0,
          hoaHutCat: 5,
          hoaHutNhuom: 8,
          slBoCo: r.slBoCo,
          lungThun: r.lungThun === "Không áp dụng" ? "" : r.lungThun,
          dayKeo: r.dayKeo === "Không áp dụng" ? "" : r.dayKeo,
          nut: r.nut,
          baoBi: r.baoBi,
          nhan: r.nhan,
          theBai: r.theBai,
          ngayBatDau: r.ngayBatDau === "dd/mm/yyyy" ? "" : r.ngayBatDau,
          ngayKetThuc: r.ngayKetThuc === "dd/mm/yyyy" ? "" : r.ngayKetThuc,
          ghiChu: `Từ ${r.cumMau}${activePhien ? ` · ${activePhien.maPhien}` : ""}`,
        });
      }
      toast.success(`Đã đẩy ${result.bangKeHoachSanXuat.length} dòng (3 mã/cụm × 4 màu) vào Dự Kiến 30 Ngày!`);
      router.push("/ke-hoach-san-xuat?tab=ke_hoach_30_ngay");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không đẩy được sang Dự Kiến 30 Ngày");
    } finally {
      setPushingTo30Day(false);
    }
  };

  const handleTaoLenhCatChoMa = async (maSP: string) => {
    if (!result) return;
    const existing = findLenhCatByMaSP(maSP);
    if (existing) {
      router.push(`/lenh-cat/${encodeURIComponent(existing.id)}`);
      return;
    }
    const rows = result.bangKeHoachSanXuat.filter((r) => r.maSP === maSP);
    if (rows.length === 0) return;

    setCreatingLenhCatKey(maSP);
    try {
      const first = rows[0];
      const newId = generateLenhCatId(dsLenhCat);
      const tongSL = rows.reduce((s, r) => s + r.slKeHoach, 0);
      const dsMau: MauVai[] = rows.map((r) => ({
        ten: r.mauAo,
        maVai: r.mauAo,
        dinhMuc: r.dmVaiChinhKgPerSp,
        slDuKien: r.slKeHoach,
        ghiChu: [r.mauQuan !== "--- Không có ---" ? `Quần: ${r.mauQuan}` : "", r.mauBoCo ? `Bo: ${r.mauBoCo}` : ""].filter(Boolean).join(" · "),
        img: getFabricSwatchImage(r.mauAo) || "",
        phanBoSize: [{ size: "M", sl: Math.round(r.slKeHoach * 0.35) }, { size: "L", sl: Math.round(r.slKeHoach * 0.4) }, { size: "XL", sl: Math.max(0, r.slKeHoach - Math.round(r.slKeHoach * 0.35) - Math.round(r.slKeHoach * 0.4)) }],
      }));
      const defaultMauCP = pickDefaultMauChiPhi(dsMauChiPhi);
      const newLC: LenhCat = {
        id: newId,
        loaiLenh: "HangNha",
        loaiSP: detectLoaiSP(first.loaiSP),
        maSP,
        tenSP: `${first.loaiSP} ${maSP}`,
        tongSL,
        hanHoanThanh: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        tiLeSize: "1:2:2:1",
        dsMau,
        dsPhuLieu: [],
        phanCong: [
          {
            id: "cat",
            tenCongDoan: "Cắt",
            loaiNguoi: "noi_bo",
            nguoiMa: "NV006",
            nguoiTen: "Tổ Cắt",
            donGia: 0,
            soLuong: tongSL,
            thanhTien: 0,
            daThanhToan: 0,
            conLai: 0,
            trangThaiTT: "chua_tra",
            trangThaiCD: "cho_giao",
          },
        ],
        ...(defaultMauCP ? { mauChiPhi: defaultMauCP.id } : {}),
        chiPhiCoDinh: defaultMauCP ? cloneChiPhiMap(defaultMauCP.chiPhi) : cloneChiPhiMap(DEFAULT_CHI_PHI_CO_DINH_FALLBACK),
        phuTrachCat: "NV006",
        ghiChu: `Tạo từ AI Chia Cụm (${first.cumMau})`,
        trangThai: "Nhap",
        phienBanDinhMuc: 1,
        ngayTao: new Date().toISOString().slice(0, 10),
      };
      const saved = await themLenhCat(newLC, user ?? ({ id: "system", name: "Hệ thống", email: "", role: "admin" } as any));
      toast.success(`Đã tạo Lệnh cắt ${saved?.id || newId} cho ${maSP} (${rows.length} màu)`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không tạo được Lệnh cắt");
    } finally {
      setCreatingLenhCatKey(null);
    }
  };

  const fabricQuickOptions = useMemo(() => {
    return inventory
      .map((item) => ({
        maVT: item.maVT,
        tenVT: item.tenChuan || item.tenVT,
        mauSac: item.mauChuan || item.mauSac,
        tonCay:
          Number(item.tonCay) > 0
            ? Math.floor(Number(item.tonCay))
            : Math.floor(Math.max(0, Number(item.tonKho) || 0) / (config.kgMoiCay || 20)),
      }))
      .sort((a, b) => b.tonCay - a.tonCay);
  }, [inventory, config.kgMoiCay]);

  const handleRunAi = () => {
    const computed = runAiChiaCumVai(inventory, config);
    setResult(computed);
    setActivePhien(null);
    setSubTab("ket_qua");
    toast.success(
      `Đã chạy AI đề xuất ${computed.cumDeXuat.length} cụm (${computed.tomTat.tongCayDuKienXuat} cây mô phỏng).`
    );
  };

  const handleSaveDraft = async () => {
    const currentResult = result || runAiChiaCumVai(inventory, config);
    if (!result) setResult(currentResult);
    setIsSubmitting(true);
    try {
      const saved = await luuBanNhap(currentResult, user, tenPhien);
      setActivePhien(saved);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmPlan = async () => {
    setIsSubmitting(true);
    try {
      let targetPhien = activePhien;
      if (!targetPhien) {
        const currentResult = result || runAiChiaCumVai(inventory, config);
        targetPhien = await luuBanNhap(currentResult, user, tenPhien);
      }
      const confirmed = await chotPhuongAn(targetPhien.id, user);
      if (confirmed) {
        setActivePhien(confirmed);
        setShowConfirmModal(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLoadHistoryPhien = (phien: PhienChiaCumVai) => {
    setConfig(phien.cauHinh);
    setTenPhien(phien.tenPhien);
    setActivePhien(phien);
    setResult({
      config: phien.cauHinh,
      cumDeXuat: phien.ketQuaCum,
      bangKeHoachSanXuat: phien.bangKeHoachSanXuat || [],
      doiSoatTon: phien.doiSoatTon,
      goiYNhuomBu: phien.goiYNhuomBu,
      canhBaoChung: [],
      tomTat: phien.tomTat,
    });
    setSubTab("ket_qua");
  };

  const handleExportExcel = () => {
    if (!result) {
      toast.warning("Vui lòng bấm Chạy AI đề xuất cụm trước khi xuất Excel.");
      return;
    }
    const wb = XLSX.utils.book_new();

    // Sheet 1: Ke_Hoach_San_Xuat (26 cột chuẩn Excel mẫu)
    const khsxHeader = [
      "STT",
      "CỤM MÀU",
      "MÃ SP",
      "TRẠNG THÁI",
      "LOẠI SP",
      "GIAI ĐOẠN",
      "MÀU ÁO",
      "MÀU QUẦN",
      "MÀU BO CỔ",
      "SL KẾ HOẠCH\n(SP)",
      "ĐM VẢI CHÍNH\n(KG/SP)",
      "VẢI CHÍNH\nCẦN (KG)",
      "SỐ CÂY\nVẢI CHÍNH",
      "VẢI MỘC CẦN\nNHUỘM (KG)",
      "SỐ CÂY\nVẢI MỘC",
      "SL BO CỔ\n(CÁI)",
      "LƯNG THUN",
      "DÂY KÉO",
      "NÚT",
      "BAO BÌ",
      "NHÃN",
      "THẺ BÀI",
      "GIA GC ÁO",
      "GIA GC QUẦN",
      "NGÀY BẮT ĐẦU",
      "NGÀY KẾT THÚC",
    ];
    const khsxData = result.bangKeHoachSanXuat.map((r) => [
      r.stt,
      r.cumMau,
      r.maSP,
      r.trangThai,
      r.loaiSP,
      r.giaiDoan,
      r.mauAo,
      r.mauQuan,
      r.mauBoCo,
      r.slKeHoach,
      r.dmVaiChinhKgPerSp,
      r.vaiChinhCanKg,
      r.soCayVaiChinh,
      r.vaiMocCanNhuomKg,
      r.soCayVaiMoc,
      r.slBoCo,
      r.lungThun,
      r.dayKeo,
      r.nut,
      r.baoBi,
      r.nhan,
      r.theBai,
      r.giaGcAo ?? "",
      r.giaGcQuan ?? "",
      r.ngayBatDau,
      r.ngayKetThuc,
    ]);
    const wsKhsx = XLSX.utils.aoa_to_sheet([
      [
        `KẾ HOẠCH SẢN XUẤT MỚI – ${result.cumDeXuat.length} CỤM MÀU (${result.tomTat.tongCumAo * config.soMaHangMoiCum} MÃ ÁO + ${result.tomTat.tongCumBo * config.soMaHangMoiCum} MÃ BỘ = ${result.tomTat.tongMaHang} MÃ / ${result.bangKeHoachSanXuat.length} DÒNG MÀU)`,
      ],
      [
        `Quy cách: 1 cây = ${config.kgMoiCay} kg | Áo Trụ M: 1 cây/màu (ĐM 0,21 kg/sp -> ${Math.floor(config.kgMoiCay / 0.21)} sp/màu) | Bộ Trụ: 2 cây/màu (ĐM 0,35 kg/sp -> ${Math.floor((config.kgMoiCay * 2) / 0.35)} bộ/màu) có Nút & Bo cổ`,
      ],
      [],
      khsxHeader,
      ...khsxData,
    ]);
    XLSX.utils.book_append_sheet(wb, wsKhsx, "Ke_Hoach_San_Xuat");

    // Sheet 2: Doi_Soat_Ton_Kho (11 cột chuẩn Excel mẫu)
    const dsHeader = [
      "STT",
      "Mã vải",
      "Màu vải",
      "Trạng thái nhóm",
      "Tồn đầu\n(Cây)",
      "Tồn đầu\n(Kg)",
      `Xuất ${result.tomTat.tongCumAo} cụm Áo\n(Cây)`,
      `Xuất ${result.tomTat.tongCumBo} cụm Bộ\n(Cây)`,
      "Tổng xuất\n(Cây)",
      "Tồn cuối\n(Cây)",
      "Tồn cuối\n(Kg)",
    ];
    const dsData = result.doiSoatTon.map((d, idx) => [
      idx + 1,
      d.maMoi || d.maVT,
      d.mauSac,
      d.trangThaiNhom,
      d.tonCayHienTai,
      d.tonKgHienTai,
      d.xuatCumAoCay ?? 0,
      d.xuatCumBoCay ?? 0,
      d.duKienXuatCay,
      d.tonDuKienSauChiaCay,
      d.tonDuKienSauChiaKg,
    ]);
    const wsDs = XLSX.utils.aoa_to_sheet([
      ["BẢNG ĐỐI SOÁT TỒN ĐẦU – XUẤT KẾ HOẠCH SẢN XUẤT (MÔ PHỎNG)"],
      [],
      [],
      dsHeader,
      ...dsData,
    ]);
    XLSX.utils.book_append_sheet(wb, wsDs, "Doi_Soat_Ton_Kho");

    XLSX.writeFile(
      wb,
      `Ke_Hoach_San_Xuat_${activePhien?.maPhien || new Date().toISOString().slice(0, 10)}.xlsx`
    );
    toast.success("Đã xuất file Excel (.xlsx) 2 sheet chuẩn mẫu KHSX!");
  };

  const handleExportCsv = () => {
    if (!result) {
      toast.warning("Vui lòng bấm Chạy AI đề xuất cụm trước khi xuất file.");
      return;
    }
    const rows: string[][] = [
      [
        "Phiên",
        "Trạng thái",
        "Tên Cụm",
        "Loại Cụm",
        "Mã Hàng",
        "Mã Vải",
        "Tên Vải",
        "Màu Sắc",
        "Vai Trò",
        "Số Cây",
        "Số Kg (ước tính)",
      ],
    ];
    for (const cum of result.cumDeXuat) {
      for (const ma of cum.phanBoTheoMa) {
        for (const item of ma.items) {
          rows.push([
            activePhien?.maPhien || "MO_PHONG_CHUA_LUU",
            activePhien?.trangThai || "PREVIEW",
            cum.tenCum,
            cum.loaiCum === "AO_ROI" ? "Áo rời" : "Bộ trụ",
            ma.maHang,
            item.maVT,
            item.tenVT,
            item.mauSac,
            item.vaiTro,
            String(item.soCay),
            String(item.soKg),
          ]);
        }
      }
    }
    downloadCsvFile(
      `bang-ke-chia-cum-${activePhien?.maPhien || new Date().toISOString().slice(0, 10)}.csv`,
      rows
    );
    toast.success("Đã xuất bảng kê chia cụm ra file CSV.");
  };

  const handlePrintA4 = () => {
    if (!result) {
      toast.warning("Vui lòng bấm Chạy AI đề xuất cụm trước khi in.");
      return;
    }
    const win = window.open("", "_blank", "width=1024,height=768");
    if (!win) {
      toast.error("Trình duyệt đang chặn popup. Vui lòng cho phép popup để in bảng kê A4.");
      return;
    }
    const cumRowsHtml = result.cumDeXuat
      .map(
        (cum) => `
      <div style="margin-bottom:16px;border:1px solid #cbd5e1;border-radius:8px;padding:12px;page-break-inside:avoid;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong>${escapeHtml(cum.tenCum)} (${cum.loaiCum === "AO_ROI" ? "Áo rời · 12 cây" : "Bộ trụ · 24 cây"})</strong>
          <span>Mã hàng: ${escapeHtml(cum.maHangs.join(", "))} · Tổng: ${cum.tongCayCan} cây (${cum.tongKgCan} kg)</span>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">Vai trò</th>
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">Mã vải</th>
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">Tên / Màu</th>
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:right;">Số cây</th>
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:right;">Số kg</th>
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            ${cum.chiTietMau
              .map(
                (m) => `
              <tr>
                <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(m.vaiTro)}</td>
                <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(m.maMoi || m.maVT)}</td>
                <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(m.tenVT)}</td>
                <td style="border:1px solid #cbd5e1;padding:6px;text-align:right;font-weight:bold;">${m.soCayCan}</td>
                <td style="border:1px solid #cbd5e1;padding:6px;text-align:right;">${m.soKgCan}</td>
                <td style="border:1px solid #cbd5e1;padding:6px;color:${m.soCayThieu > 0 ? "#dc2626" : "#475569"};">${
                  m.soCayThieu > 0 ? `Thiếu ${m.soCayThieu} cây` : escapeHtml(m.ghiChu || "Đủ cây")
                }</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`
      )
      .join("");

    win.document.write(`
      <html>
        <head>
          <title>Bảng Kê Chia Cụm Vải - ${escapeHtml(activePhien?.maPhien || "Nháp")}</title>
        </head>
        <body style="font-family:Arial,sans-serif;padding:20px;color:#0f172a;">
          <h2 style="margin:0 0 6px;">BẢNG KÊ CHIA CỤM MÀU VẢI GIAO XƯỞNG</h2>
          <p style="margin:0 0 14px;font-size:13px;color:#475569;">
            Mã phiên: <strong>${escapeHtml(activePhien?.maPhien || "Bản mô phỏng")}</strong> ·
            Trạng thái: <strong>${escapeHtml(activePhien?.trangThai || "PREVIEW")}</strong> ·
            Quy đổi: ${config.kgMoiCay} kg/cây (~${config.metMoiCay}m/cây) ·
            Tổng: ${result.tomTat.tongCayDuKienXuat} cây (${result.tomTat.tongKgDuKienXuat} kg)
          </p>
          ${cumRowsHtml}
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const addTag = (field: "mauLoaiTru" | "mauBatBuoc" | "mauQuanBoTru", value: string) => {
    const clean = value.trim();
    if (!clean) return;
    setConfig((prev) => {
      if (prev[field].includes(clean)) return prev;
      return { ...prev, [field]: [...prev[field], clean] };
    });
  };

  const removeTag = (field: "mauLoaiTru" | "mauBatBuoc" | "mauQuanBoTru", value: string) => {
    setConfig((prev) => ({
      ...prev,
      [field]: prev[field].filter((x) => x !== value),
    }));
  };

  const addConflictPair = () => {
    const a = conflictA.trim();
    const b = conflictB.trim();
    if (!a || !b || a.toLowerCase() === b.toLowerCase()) {
      toast.warning("Vui lòng nhập 2 màu khác nhau cho cặp xung đột.");
      return;
    }
    setConfig((prev) => ({
      ...prev,
      capMauXungDot: [...prev.capMauXungDot, [a, b]],
    }));
    setConflictA("");
    setConflictB("");
  };

  return (
    <div className="space-y-4">
      {/* BANNER AN TOÀN DỮ LIỆU */}
      <div className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/30 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-teal-900 dark:text-teal-100 leading-relaxed">
            <span className="font-bold">Chế độ an toàn dữ liệu (Read-Only tồn kho gốc):</span> AI chỉ đọc số tồn kho vải hiện tại ({inventory.length} mã vải), tạo bản mô phỏng &amp; lưu vào phiên nháp riêng. Không sửa/xóa tồn kho hay lệnh cắt cũ.
          </div>
        </div>
        <button
          type="button"
          onClick={handleRefreshInventory}
          disabled={isRefreshingInv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-700 text-xs font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-100/50 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingInv ? "animate-spin" : ""}`} />
          Đồng bộ tồn mới nhất
        </button>
      </div>

      {/* PANEL 1: CẤU HÌNH THAM SỐ & BỘ LỌC */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-teal-600" />
            Cấu hình AI chia cụm màu vải (Áo rời &amp; Bộ trụ)
          </h2>
          {activePhien && (
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                activePhien.trangThai === "CONFIRMED"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-700 border-amber-200"
              }`}
            >
              Phiên {activePhien.maPhien} · {activePhien.trangThai}
            </span>
          )}
        </div>

        {/* Tham số số lượng cụm & quy đổi */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Số cụm Áo rời (12 cây)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={config.soCumAo}
              onChange={(e) => setConfig((p) => ({ ...p, soCumAo: Math.max(0, Number(e.target.value) || 0) }))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Số cụm Bộ trụ (24 cây)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={config.soCumBo}
              onChange={(e) => setConfig((p) => ({ ...p, soCumBo: Math.max(0, Number(e.target.value) || 0) }))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Quy đổi Kg / cây</span>
            <input
              type="number"
              min={1}
              value={config.kgMoiCay}
              onChange={(e) => setConfig((p) => ({ ...p, kgMoiCay: Math.max(1, Number(e.target.value) || 20) }))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Mét / cây (tham khảo)</span>
            <input
              type="number"
              min={1}
              value={config.metMoiCay}
              onChange={(e) => setConfig((p) => ({ ...p, metMoiCay: Math.max(1, Number(e.target.value) || 40) }))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold"
            />
          </label>
          <label className="block col-span-2 sm:col-span-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Tên phiên nháp</span>
            <input
              type="text"
              placeholder="VD: Đợt cắt tuần 2"
              value={tenPhien}
              onChange={(e) => setTenPhien(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </label>
        </div>

        {/* Bộ lọc ràng buộc */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          {/* Màu loại trừ */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              1. Màu loại trừ / giữ lại chưa làm
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.mauLoaiTru.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeTag("mauLoaiTru", tag)}
                    className="hover:text-rose-900 cursor-pointer"
                    aria-label={`Bỏ loại trừ ${tag}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Nhập tên màu hoặc mã vải để loại trừ..."
                value={newExcludeInput}
                onChange={(e) => setNewExcludeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag("mauLoaiTru", newExcludeInput);
                    setNewExcludeInput("");
                  }
                }}
                className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
              />
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) addTag("mauLoaiTru", e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-slate-50 dark:bg-slate-800 max-w-[180px]"
              >
                <option value="">+ Chọn từ kho</option>
                {fabricQuickOptions.map((f) => (
                  <option key={f.maVT} value={f.tenVT}>
                    {f.tenVT} ({f.tonCay} cây)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Màu bắt buộc & Màu quần Bộ trụ */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                2. Màu bắt buộc (cụm Áo rời)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {config.mauBatBuoc.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 text-xs font-semibold"
                  >
                    {tag}
                    <button type="button" onClick={() => removeTag("mauBatBuoc", tag)} className="cursor-pointer">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    placeholder="+ Màu bắt buộc"
                    value={newMandatoryInput}
                    onChange={(e) => setNewMandatoryInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag("mauBatBuoc", newMandatoryInput);
                        setNewMandatoryInput("");
                      }
                    }}
                    className="w-28 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                3. Màu quần chỉ định phối Áo Trắng (Cụm Bộ trụ)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {config.mauQuanBoTru.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold"
                  >
                    {tag}
                    <button type="button" onClick={() => removeTag("mauQuanBoTru", tag)} className="cursor-pointer">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  placeholder="+ Màu quần"
                  value={newPantInput}
                  onChange={(e) => setNewPantInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag("mauQuanBoTru", newPantInput);
                      setNewPantInput("");
                    }
                  }}
                  className="w-28 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Cặp màu xung đột */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
            4. Quy tắc tách màu xung đột (không xuất hiện cùng 1 cụm)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {config.capMauXungDot.map(([a, b], idx) => (
              <span
                key={`${a}-${b}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold"
              >
                {a} ↔ {b}
                <button
                  type="button"
                  onClick={() =>
                    setConfig((p) => ({
                      ...p,
                      capMauXungDot: p.capMauXungDot.filter((_, i) => i !== idx),
                    }))
                  }
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <div className="inline-flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Màu A"
                value={conflictA}
                onChange={(e) => setConflictA(e.target.value)}
                className="w-28 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
              />
              <span className="text-xs text-slate-400">↔</span>
              <input
                type="text"
                placeholder="Màu B"
                value={conflictB}
                onChange={(e) => setConflictB(e.target.value)}
                className="w-28 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
              />
              <button
                type="button"
                onClick={addConflictPair}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm cặp
              </button>
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleRunAi}
            className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold shadow-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Chạy AI đề xuất cụm
          </button>

          {result && (
            <>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSubmitting || activePhien?.trangThai === "CONFIRMED"}
                className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 text-slate-800 dark:text-slate-100 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4 text-sky-600" />
                Lưu bản nháp
              </button>
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                disabled={isSubmitting || activePhien?.trangThai === "CONFIRMED"}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {activePhien?.trangThai === "CONFIRMED" ? "Đã chốt phương án" : "Chốt phương án"}
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Download className="w-4 h-4" />
                Xuất Excel chuẩn KHSX (.xlsx)
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Xuất CSV
              </button>
              <button
                type="button"
                onClick={handlePrintA4}
                className="px-3.5 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                In bảng giao xưởng
              </button>
              <button
                type="button"
                onClick={handlePushToKeHoach30Ngay}
                disabled={pushingTo30Day}
                className="px-3.5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CalendarPlus className="w-4 h-4" />
                {pushingTo30Day ? "Đang đẩy..." : "Đẩy sang Dự Kiến 30 Ngày"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* SUB-TABS KẾT QUẢ / ĐỐI SOÁT / LỊCH SỬ */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab("ket_qua")}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            subTab === "ket_qua"
              ? "bg-teal-600 text-white"
              : "bg-white dark:bg-slate-900 text-slate-600 border border-slate-200 dark:border-slate-700"
          }`}
        >
          <Layers className="w-4 h-4" />
          Kết quả chia cụm {result ? `(${result.cumDeXuat.length})` : ""}
        </button>
        <button
          type="button"
          onClick={() => setSubTab("doi_soat")}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            subTab === "doi_soat"
              ? "bg-teal-600 text-white"
              : "bg-white dark:bg-slate-900 text-slate-600 border border-slate-200 dark:border-slate-700"
          }`}
        >
          <Droplets className="w-4 h-4" />
          Đối soát tồn &amp; Nhuộm bù {result && result.goiYNhuomBu.length > 0 ? `(${result.goiYNhuomBu.length} thiếu)` : ""}
        </button>
        <button
          type="button"
          onClick={() => setSubTab("lich_su")}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            subTab === "lich_su"
              ? "bg-teal-600 text-white"
              : "bg-white dark:bg-slate-900 text-slate-600 border border-slate-200 dark:border-slate-700"
          }`}
        >
          <History className="w-4 h-4" />
          Phiên đã lưu ({danhSachPhien.length})
        </button>
      </div>

      {/* NỘI DUNG TAB 1: KẾT QUẢ CHIA CỤM */}
      {subTab === "ket_qua" && (
        <div className="space-y-4">
          {!result ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
              Chọn số cụm Áo rời / Bộ trụ và bộ lọc phía trên, sau đó bấm <strong>&ldquo;Chạy AI đề xuất cụm&rdquo;</strong> để xem bảng phân bổ chi tiết.
            </div>
          ) : (
            <>
              {/* Tóm tắt KPI mô phỏng */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
                  <div className="text-xs text-slate-500">Tổng cụm / Mã hàng</div>
                  <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                    {result.cumDeXuat.length} cụm · {result.tomTat.tongMaHang} mã
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
                  <div className="text-xs text-slate-500">Dự kiến xuất mô phỏng</div>
                  <div className="text-xl font-extrabold text-teal-600 mt-1">
                    {result.tomTat.tongCayDuKienXuat} cây ({result.tomTat.tongKgDuKienXuat} kg)
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
                  <div className="text-xs text-slate-500">Thiếu cần nhuộm bù</div>
                  <div className={`text-xl font-extrabold mt-1 ${result.tomTat.tongCayThieu > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                    {result.tomTat.tongCayThieu} cây
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
                  <div className="text-xs text-slate-500">Màu dư lẻ / Đã loại trừ</div>
                  <div className="text-xl font-extrabold text-amber-600 mt-1">
                    {result.tomTat.soMauDuLeSauChia} lẻ · {result.tomTat.soMauLoaiTru} loại trừ
                  </div>
                </div>
              </div>

              {/* Cảnh báo chung */}
              {result.canhBaoChung.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 space-y-1">
                  {result.canhBaoChung.map((msg, i) => (
                    <div key={i} className="text-xs sm:text-sm text-amber-900 flex items-center gap-2 font-medium">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{msg}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Chuyển đổi chế độ xem: Bảng KHSX 26 cột chuẩn Excel / Card theo Cụm */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
                  <button
                    type="button"
                    onClick={() => setResultViewMode("bang_khsx")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      resultViewMode === "bang_khsx"
                        ? "bg-teal-600 text-white"
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300"
                    }`}
                  >
                    Bảng Kế Hoạch SX chuẩn 26 cột ({result.bangKeHoachSanXuat.length} dòng)
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultViewMode("cum_cards")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      resultViewMode === "cum_cards"
                        ? "bg-teal-600 text-white"
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300"
                    }`}
                  >
                    Xem gom theo Cụm ({result.cumDeXuat.length} cụm)
                  </button>
                </div>
              </div>

              {resultViewMode === "bang_khsx" ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2">
                  <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                    KẾ HOẠCH SẢN XUẤT MỚI – {result.cumDeXuat.length} CỤM MÀU ({result.tomTat.tongMaHang} MÃ / {result.bangKeHoachSanXuat.length} DÒNG MÀU)
                  </div>
                  <div className="overflow-x-auto max-h-[540px]">
                    <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                      <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 z-10">
                        <tr>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">STT</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">CỤM MÀU</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">MÃ SP</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">LỆNH CẮT</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">TRẠNG THÁI</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">LOẠI SP</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">GIAI ĐOẠN</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">MÀU ÁO</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">MÀU QUẦN</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">MÀU BO CỔ</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-right">SL KH (SP)</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-right">ĐM VẢI</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-right">VẢI CHÍNH (KG)</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-right">SỐ CÂY</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-right">VẢI MỘC (KG)</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-right">CÂY MỘC</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-right">SL BO CỔ</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">LƯNG THUN</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">DÂY KÉO</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">NÚT</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">BAO BÌ</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">NHÃN</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">THẺ BÀI</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">GIÁ GC ÁO</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">GIÁ GC QUẦN</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">NGÀY BẮT ĐẦU</th>
                          <th className="border border-slate-200 dark:border-slate-700 px-2 py-2">NGÀY KẾT THÚC</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.bangKeHoachSanXuat.map((r) => (
                          <tr
                            key={`${r.stt}-${r.maSP}-${r.mauAo}`}
                            className={`hover:bg-teal-50/40 dark:hover:bg-slate-800/60 ${
                              (r.soCayThieu || 0) > 0 ? "bg-rose-50/60 dark:bg-rose-950/20" : ""
                            }`}
                          >
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-center">{r.stt}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 font-bold">{r.cumMau}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 font-mono font-bold text-teal-700 dark:text-teal-300">{r.maSP}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-center">
                              {(() => {
                                const lc = findLenhCatByMaSP(r.maSP);
                                return lc ? (
                                  <button
                                    type="button"
                                    onClick={() => router.push(`/lenh-cat/${encodeURIComponent(lc.id)}`)}
                                    className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 font-mono font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {lc.id}
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={creatingLenhCatKey === r.maSP}
                                    onClick={() => void handleTaoLenhCatChoMa(r.maSP)}
                                    className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold cursor-pointer"
                                  >
                                    + Tạo LC
                                  </button>
                                );
                              })()}
                            </td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.trangThai}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 font-semibold">{r.loaiSP}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-center">{r.giaiDoan}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 font-medium">{r.mauAo}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.mauQuan}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.mauBoCo}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right font-bold">{r.slKeHoach}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right">{r.dmVaiChinhKgPerSp}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right">{r.vaiChinhCanKg}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right font-bold">{r.soCayVaiChinh}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right">{r.vaiMocCanNhuomKg}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right">{r.soCayVaiMoc}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right font-bold">{r.slBoCo}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-slate-500">{r.lungThun}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-slate-500">{r.dayKeo}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.nut}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.baoBi}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.nhan}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.theBai}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right">{r.giaGcAo ?? "—"}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-right">{r.giaGcQuan ?? "—"}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.ngayBatDau}</td>
                            <td className="border border-slate-200 dark:border-slate-800 px-2 py-1.5">{r.ngayKetThuc}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                /* Danh sách từng cụm */
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {result.cumDeXuat.map((cum) => (
                  <div
                    key={cum.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold mr-2 ${
                            cum.loaiCum === "BO_TRU"
                              ? "bg-indigo-100 text-indigo-800"
                              : "bg-teal-100 text-teal-800"
                          }`}
                        >
                          {cum.loaiCum === "BO_TRU" ? "BỘ TRỤ (24 cây)" : "ÁO RỜI (12 cây)"}
                        </span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">{cum.tenCum}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                          Mã hàng: {cum.maHangs.join(" · ")}
                        </span>
                        <button
                          type="button"
                          disabled={creatingLenhCatKey !== null}
                          onClick={async () => {
                            for (const ma of cum.maHangs) {
                              if (!findLenhCatByMaSP(ma)) {
                                await handleTaoLenhCatChoMa(ma);
                              }
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Scissors className="w-3 h-3" /> Tạo LC cả cụm (3 mã)
                        </button>
                      </div>
                    </div>

                    {cum.canhBao.length > 0 && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 space-y-1">
                        {cum.canhBao.map((w, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500">
                            <th className="py-2 text-left">Vai trò</th>
                            <th className="py-2 text-left">Mã vải / Màu</th>
                            <th className="py-2 text-right">Mỗi mã</th>
                            <th className="py-2 text-right">Tổng cụm</th>
                            <th className="py-2 text-right">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody>
                          {cum.chiTietMau.map((ct, idx) => (
                            <tr key={`${ct.maVT}-${idx}`} className="border-b border-slate-100 dark:border-slate-800">
                              <td className="py-2 pr-2 font-semibold">
                                {ct.vaiTro === "AO"
                                  ? "Áo phối"
                                  : ct.vaiTro === "QUAN"
                                  ? "Quần phối"
                                  : cum.loaiCum === "BO_TRU"
                                  ? "Áo+Quần đồng màu"
                                  : "Áo rời"}
                              </td>
                              <td className="py-2 pr-2">
                                <div className="font-bold text-slate-800 dark:text-slate-100">{ct.tenVT}</div>
                                <div className="text-[11px] text-slate-500">{ct.maMoi || ct.maVT}</div>
                              </td>
                              <td className="py-2 text-right tabular-nums">{ct.soCayMoiMa} cây</td>
                              <td className="py-2 text-right font-bold tabular-nums">
                                {ct.soCayCan} cây ({ct.soKgCan} kg)
                              </td>
                              <td className="py-2 text-right">
                                {ct.soCayThieu > 0 ? (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                                    Thiếu {ct.soCayThieu}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">
                                    Đủ cây
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
              )}
            </>
          )}
        </div>
      )}

      {/* NỘI DUNG TAB 2: ĐỐI SOÁT TỒN MÔ PHỎNG & NHUỘM BÙ */}
      {subTab === "doi_soat" && (
        <div className="space-y-4">
          {!result ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              Chưa có kết quả mô phỏng. Vui lòng bấm <strong>&ldquo;Chạy AI đề xuất cụm&rdquo;</strong>.
            </div>
          ) : (
            <>
              {result.goiYNhuomBu.length > 0 && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 space-y-2.5">
                  <div className="text-sm font-bold text-rose-800 flex items-center gap-2">
                    <Droplets className="w-4 h-4" />
                    Gợi ý màu vải cần nhuộm bù ({result.goiYNhuomBu.length} mã)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-rose-200 text-rose-700">
                          <th className="py-1.5 text-left">Mã vải</th>
                          <th className="py-1.5 text-left">Tên / Màu</th>
                          <th className="py-1.5 text-right">Tồn hiện tại</th>
                          <th className="py-1.5 text-right">Cần cho cụm</th>
                          <th className="py-1.5 text-right">Cần nhuộm bù</th>
                          <th className="py-1.5 text-left pl-3">Lý do</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.goiYNhuomBu.map((g) => (
                          <tr key={g.maVT} className="border-b border-rose-100">
                            <td className="py-1.5 font-mono">{g.maMoi || g.maVT}</td>
                            <td className="py-1.5 font-bold">{g.tenVT}</td>
                            <td className="py-1.5 text-right">{g.tonCayHienTai} cây</td>
                            <td className="py-1.5 text-right">{g.canDungCay} cây</td>
                            <td className="py-1.5 text-right font-extrabold text-rose-700">
                              +{g.canNhuomThemCay} cây ({g.canNhuomThemKg} kg)
                            </td>
                            <td className="py-1.5 pl-3 text-slate-600">{g.lyDo}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Bảng đối soát tồn kho (Số liệu mô phỏng — chưa trừ kho thật)
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500">
                        <th className="py-2 text-left">Mã vải</th>
                        <th className="py-2 text-left">Màu vải</th>
                        <th className="py-2 text-left">Trạng thái nhóm</th>
                        <th className="py-2 text-right">Tồn đầu (Cây / Kg)</th>
                        <th className="py-2 text-right">Xuất cụm Áo</th>
                        <th className="py-2 text-right">Xuất cụm Bộ</th>
                        <th className="py-2 text-right">Tổng xuất</th>
                        <th className="py-2 text-right">Tồn cuối (mô phỏng)</th>
                        <th className="py-2 text-right">Cảnh báo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.doiSoatTon.map((row) => (
                        <tr
                          key={row.maVT}
                          className={`border-b border-slate-100 dark:border-slate-800 ${
                            row.biLoaiTru ? "opacity-55" : ""
                          }`}
                        >
                          <td className="py-2 font-mono">{row.maMoi || row.maVT}</td>
                          <td className="py-2 font-semibold">{row.tenVT}</td>
                          <td className="py-2 text-slate-600 dark:text-slate-300">{row.trangThaiNhom}</td>
                          <td className="py-2 text-right tabular-nums">
                            {row.tonCayHienTai} cây ({row.tonKgHienTai} kg)
                          </td>
                          <td className="py-2 text-right tabular-nums">{row.xuatCumAoCay ?? 0} cây</td>
                          <td className="py-2 text-right tabular-nums">{row.xuatCumBoCay ?? 0} cây</td>
                          <td className="py-2 text-right font-bold text-teal-700 tabular-nums">
                            {row.duKienXuatCay > 0 ? `${row.duKienXuatCay} cây (${row.duKienXuatKg} kg)` : "—"}
                          </td>
                          <td
                            className={`py-2 text-right font-bold tabular-nums ${
                              row.tonDuKienSauChiaCay < 0
                                ? "text-rose-600"
                                : row.duLeCay
                                ? "text-amber-600"
                                : "text-slate-800 dark:text-slate-100"
                            }`}
                          >
                            {row.tonDuKienSauChiaCay} cây ({row.tonDuKienSauChiaKg} kg)
                          </td>
                          <td className="py-2 text-right">
                            {row.biLoaiTru ? (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                                Loại trừ
                              </span>
                            ) : row.thieuCay > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                                Thiếu {row.thieuCay} cây
                              </span>
                            ) : row.duLeCay ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                                Dư lẻ ({row.tonDuKienSauChiaCay} cây)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                                Ổn định
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* NỘI DUNG TAB 3: LỊCH SỬ PHIÊN */}
      {subTab === "lich_su" && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm">
          {loadingPhien ? (
            <div className="text-xs text-slate-500 py-6 text-center">Đang tải danh sách phiên...</div>
          ) : danhSachPhien.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              Chưa có phiên chia cụm nào được lưu.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500">
                    <th className="py-2 text-left">Mã phiên</th>
                    <th className="py-2 text-left">Tên phiên</th>
                    <th className="py-2 text-left">Người tạo</th>
                    <th className="py-2 text-right">Số cây dự kiến</th>
                    <th className="py-2 text-center">Trạng thái</th>
                    <th className="py-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {danhSachPhien.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="py-2.5 font-mono font-bold">{p.maPhien}</td>
                      <td className="py-2.5">{p.tenPhien}</td>
                      <td className="py-2.5 text-slate-500">
                        {p.nguoiTao} · {p.createdAt.slice(0, 16).replace("T", " ")}
                      </td>
                      <td className="py-2.5 text-right font-bold">{p.tomTat?.tongCayDuKienXuat || 0} cây</td>
                      <td className="py-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            p.trangThai === "CONFIRMED"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {p.trangThai}
                        </span>
                      </td>
                      <td className="py-2.5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => handleLoadHistoryPhien(p)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                        >
                          Xem
                        </button>
                        {p.trangThai === "DRAFT" && (
                          <>
                            <button
                              type="button"
                              onClick={() => void chotPhuongAn(p.id, user)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              Chốt
                            </button>
                            <button
                              type="button"
                              onClick={() => void huyBanNhap(p.id, user)}
                              className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer inline-flex align-middle"
                              title="Hủy bản nháp (soft-delete)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL XÁC NHẬN CHỐT PHƯƠNG ÁN */}
      {showConfirmModal && (
        <Portal>
          <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-5 shadow-xl space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Xác nhận chốt phương án chia cụm?
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                    Hệ thống sẽ tạo bản ghi phân bổ mới trong lịch sử và ghi Audit Log. <strong>Tồn kho vải gốc và các lệnh cắt cũ sẽ KHÔNG bị sửa hoặc tự động trừ</strong>.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPlan}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? "Đang chốt..." : "Xác nhận chốt phương án"}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </div>
  );
}
