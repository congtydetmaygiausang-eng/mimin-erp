// ============ LENH TONG FORM ============
// Tach tu page.tsx (2026-08-05 - toi uu B.4)

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Plus, Printer, Sparkles, Trash2, LayoutList } from "lucide-react";
import { toast } from "sonner";
import {
  nhapKhoSoi_V2,
  taoLenhDet,
  taoMeNhuom,
} from "@/lib/yarn-production-chain";
import { themCongNo } from "@/lib/master-data";
import { thuocNhomSanXuatVai, useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { saveLenhSX, fetchLenhSXList } from "@/lib/data/lenh-sx-soi-det-nhuom-store";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { type KhoVai } from "@/lib/data/real-data";
import { getChiTietGia3Khau } from "@/lib/fabric-cost-breakdown";
import {
  getAllInventory,
  getVaiImages,
  subscribeInventoryChanges,
  syncInventoryWithSupabase,
} from "@/lib/inventory-engine";
import { Card, F, Modal } from "./ui-blocks";
import PhieuNhapSoiPrint from "./PhieuNhapSoiPrint";
import PhieuGiaoDetPrint from "./PhieuGiaoDetPrint";
import { ChungTuUploaderCompact } from "./ChungTuUploaderCompact";
import type { UploadedFile } from "@/components/ui/ImageUploader";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { DanhSachLenhTong } from "./DanhSachLenhTong";

type MauNhuomInput = {
  maVai: string;
  mau: string;
  /** Số kg vải thành phẩm DỰ KIẾN theo kế hoạch nhuộm (chưa phải số thực nhận — số thực nhận được
   * xác nhận ở tab Quy Trình khi nghiệm thu màu, vì lúc lập lệnh chưa nhuộm xong). */
  soKg: number;
  soCay?: number;
  donGiaNhuom: number;
  vat?: number;
};

type SoiInput = {
  id: string;
  loaiSoi: string;
  maLoSoi: string;
  soKg: number;
  donGia: number;
  vat?: number;
  soThung?: number;
  kgMoiThung?: number;
};

type PhieuSanXuatVai = {
  maLenhDet: string;
  maMeNhuom: string;
  ngayTao: string;
  tenNccSoi: string;
  tenXuongDet: string;
  tenXuongNhuom: string;
  danhSachSoi: SoiInput[];
  danhSachMau: MauNhuomInput[];
  tongKgSoi: number;
  donGiaDet: number;
  tongCong: number;
  anhChungTuGiaoDet?: UploadedFile[];
  anhChungTuGiaoNhuom?: UploadedFile[];
};

type KhoVaiWithImage = KhoVai & { imageUrl?: string };

const tenMauTuVai = (vai?: KhoVai) => vai?.mauChuan || vai?.mauSac || vai?.tenChuan || vai?.tenVT || "";

/** Đơn giá nhuộm mặc định lấy từ Cấu thành giá 3 khâu đã khai báo cho mã vải này
 * trong Kho Vải Thành Phẩm (cùng nguồn với VaiChinhSuaModal) — không bịa 12.000đ/kg. */
const giaNhuomTuKhoVai = (vai?: KhoVai): number => {
  if (!vai) return 0;
  const chiTiet = getChiTietGia3Khau(vai.maVT, vai.donGia, vai.tenVT, vai.mauSac);
  return chiTiet.giaNhuom || 0;
};

/** Nhóm vật tư trong phiếu đặt NCC được coi là "vải mộc cần nhuộm" — khớp với
 * TachVatTuPanel (Kế Hoạch 30 Ngày) và lệnh nhuộm tạo tay ở tab Kế Hoạch Nhuộm. */
const NHOM_PHIEU_NHUOM = ["Vải Chính", "Vải Bo / Phối", "Nhuộm Ngoài Kế Hoạch"];
const TRANG_THAI_PHIEU_DA_XONG = ["Hoàn thành", "Đã giao", "Đã hủy"];

export function LenhTongForm({ user, onChuyenTiep }: { user: any; onChuyenTiep: () => void }) {
  const { list: danhBa, loading } = useNhaCungCap();
  const { orders: dsPhieuDatNcc, updateStatus: capNhatTrangThaiPhieuDat } = usePhieuDatNcc();
  const dsPhieuChoNhuom = useMemo(
    () => dsPhieuDatNcc.filter((p) => NHOM_PHIEU_NHUOM.includes(p.quyCach) && !TRANG_THAI_PHIEU_DA_XONG.includes(p.trangThai)),
    [dsPhieuDatNcc]
  );
  const [phieuNhuomDaChon, setPhieuNhuomDaChon] = useState<string[]>([]);
  const nccs = useMemo(
    () => danhBa.filter((item) => thuocNhomSanXuatVai(item, "soi")),
    [danhBa],
  );
  const dsXuongDet = useMemo(
    () => danhBa.filter((item) => thuocNhomSanXuatVai(item, "det")),
    [danhBa],
  );
  const dsXuongNhuom = useMemo(
    () => danhBa.filter((item) => thuocNhomSanXuatVai(item, "nhuom")),
    [danhBa],
  );

  const [nccId, setNccId] = useState("");
  const [danhSachSoi, setDanhSachSoi] = useState<SoiInput[]>([
    { id: "soi-1", loaiSoi: "Cotton 32s", maLoSoi: "LSOI-001", soKg: 1000, donGia: 130000, vat: 8 },
  ]);

  const [xuongDetId, setXuongDetId] = useState("");
  const [donGiaDet, setDonGiaDet] = useState(8000);
  const [vatDet, setVatDet] = useState(8); // % VAT dệt

  const [xuongNhuomId, setXuongNhuomId] = useState("");
  const [vatNhuomChung, setVatNhuomChung] = useState(8); // % VAT nhuộm mặc định
  const [danhSachVaiKho, setDanhSachVaiKho] = useState<KhoVai[]>(() => getAllInventory());
  const [anhVaiCu, setAnhVaiCu] = useState<Record<string, string>>(() => getVaiImages());
  const [danhSachMau, setDanhSachMau] = useState<MauNhuomInput[]>([]);

  const [daTaoLenh, setDaTaoLenh] = useState(false);
  const [hienPhieu, setHienPhieu] = useState(false);
  const [hienPhieuNhapSoi, setHienPhieuNhapSoi] = useState(false);
  const [hienPhieuGiaoDet, setHienPhieuGiaoDet] = useState(false);
  const [dongDangChonVai, setDongDangChonVai] = useState<number | null>(null);
  const [phieuDaTao, setPhieuDaTao] = useState<PhieuSanXuatVai | null>(null);
  const [activeTab, setActiveTab] = useState<"form" | "danh-sach">("form");
  const [soLuongLenh, setSoLuongLenh] = useState(0);
  const [selectedLenhId, setSelectedLenhId] = useState<string | undefined>(undefined);

  // Đọc số lượng lệnh (từ Supabase) để cập nhật huy hiệu
  useEffect(() => {
    fetchLenhSXList().then((list) => setSoLuongLenh(list.length));
  }, [daTaoLenh, activeTab]);

  // Ảnh chứng từ 2 khâu lập ở Bước 1 (Sợi giao dệt, Dệt giao nhuộm). Ảnh chứng từ
  // nhuộm giao kho vải TP thuộc khâu nghiệm thu thực tế — chuyển sang tab Quy Trình.
  const [anhChungTuGiaoDet, setAnhChungTuGiaoDet] = useState<UploadedFile[]>([]);
  const [anhChungTuGiaoNhuom, setAnhChungTuGiaoNhuom] = useState<UploadedFile[]>([]);
  const [lightboxImages, setLightboxImages] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const tongKgSoi = danhSachSoi.reduce((sum, item) => sum + Math.max(item.soKg, 0), 0);

  // 1. Khâu SỢI
  const chiSoi = danhSachSoi.reduce((sum, item) => sum + Math.max(item.soKg, 0) * Math.max(item.donGia, 0), 0);
  const vatSoi = danhSachSoi.reduce(
    (sum, item) => sum + (Math.max(item.soKg, 0) * Math.max(item.donGia, 0) * (item.vat ?? 8)) / 100,
    0
  );
  const chiSoiCoVAT = chiSoi + vatSoi;

  // 2. Khâu DỆT — chi phí DỰ KIẾN theo đơn giá, chưa trừ hao hụt (hao hụt thực tế chỉ
  // biết được khi xưởng dệt nghiệm thu mộc thật — xác nhận ở tab Quy Trình).
  const chiDet = tongKgSoi * donGiaDet;
  const vatDetTien = (chiDet * vatDet) / 100;
  const chiDetCoVAT = chiDet + vatDetTien;
  const donGiaDetCoVAT = donGiaDet * (1 + vatDet / 100);

  // 3. Khâu NHUỘM — chi phí DỰ KIẾN theo kế hoạch phân bổ màu (số kg là số dự kiến,
  // số thực nhận + hao hụt thật được xác nhận ở tab Quy Trình khi nghiệm thu màu).
  const chiNhuom = danhSachMau.reduce((sum, item) => sum + Math.max(item.soKg, 0) * Math.max(item.donGiaNhuom, 0), 0);
  const vatNhuomTien = danhSachMau.reduce((sum, item) => {
    const tienMau = Math.max(item.soKg, 0) * Math.max(item.donGiaNhuom, 0);
    return sum + (tienMau * (item.vat ?? vatNhuomChung)) / 100;
  }, 0);
  const chiNhuomCoVAT = chiNhuom + vatNhuomTien;

  // TỔNG HỢP CHI PHÍ DỰ KIẾN & VAT 3 KHÂU (chỉ mang tính dự toán ở Bước lập lệnh)
  const tongCong = chiSoi + chiDet + chiNhuom; // Chưa VAT
  const tongVAT = vatSoi + vatDetTien + vatNhuomTien; // Tổng tiền VAT từng khâu
  const tongChiPhiCoVAT = tongCong + tongVAT; // Có VAT
  const vatBinhQuanPt = tongCong > 0 ? (tongVAT / tongCong) * 100 : 0; // % VAT bình quân

  const tongKgMauKeHoach = danhSachMau.reduce((sum, item) => sum + Math.max(item.soKg, 0), 0);
  const tongCayMauKeHoach = danhSachMau.reduce((sum, item) => sum + (item.soCay || (item.soKg > 0 ? Math.max(1, Math.ceil(item.soKg / 20)) : 0)), 0);

  useEffect(() => {
    if (!nccId && nccs[0]) setNccId(nccs[0].id);
    if (!xuongDetId && dsXuongDet[0]) setXuongDetId(dsXuongDet[0].id);
    if (!xuongNhuomId && dsXuongNhuom[0]) setXuongNhuomId(dsXuongNhuom[0].id);
  }, [nccId, nccs, xuongDetId, dsXuongDet, xuongNhuomId, dsXuongNhuom]);

  useEffect(() => {
    const refreshKhoVai = () => {
      setDanhSachVaiKho(getAllInventory());
      setAnhVaiCu(getVaiImages());
    };
    refreshKhoVai();
    void syncInventoryWithSupabase().then(refreshKhoVai);
    return subscribeInventoryChanges(refreshKhoVai);
  }, []);

  useEffect(() => {
    if (danhSachVaiKho.length === 0) return;
    setDanhSachMau((prev) => prev.map((item, index) => {
      if (item.maVai && danhSachVaiKho.some((vai) => vai.maVT === item.maVai)) return item;
      const vai = danhSachVaiKho[index] || danhSachVaiKho[0];
      return { ...item, maVai: vai.maVT, mau: tenMauTuVai(vai) };
    }));
  }, [danhSachVaiKho]);

  const ncc = nccs.find((item) => item.id === nccId);
  const xDet = dsXuongDet.find((item) => item.id === xuongDetId);
  const xNhuom = dsXuongNhuom.find((item) => item.id === xuongNhuomId);
  const thieuDanhBa = !loading && (!ncc || !xDet || !xNhuom);

  const capNhatMau = (index: number, patch: Partial<MauNhuomInput>) => {
    setDanhSachMau((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const capNhatSoi = (id: string, patch: Partial<SoiInput>) => {
    setDanhSachSoi((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const themDongSoi = () => {
    setDanhSachSoi((prev) => [
      ...prev,
      {
        id: `soi-${Date.now()}`,
        loaiSoi: "",
        maLoSoi: `LSOI-${String(prev.length + 1).padStart(3, "0")}`,
        soKg: 0,
        donGia: 0,
        vat: 8,
        soThung: 0,
        kgMoiThung: 0,
      },
    ]);
  };

  const chonMaVai = (index: number, maVai: string) => {
    const vai = danhSachVaiKho.find((item) => item.maVT === maVai);
    const giaNhuom = giaNhuomTuKhoVai(vai);
    capNhatMau(index, {
      maVai,
      mau: tenMauTuVai(vai) || danhSachMau[index]?.mau || "",
      ...(giaNhuom > 0 ? { donGiaNhuom: giaNhuom } : {}),
    });
  };

  const handleTao = async () => {
    setDaTaoLenh(false);
    if (!ncc || !xDet || !xNhuom) {
      toast.error("Vui lòng cập nhật danh bạ NCC sợi, dệt, nhuộm trước");
      return;
    }

    if (danhSachSoi.length === 0 || danhSachSoi.some((item) => !item.loaiSoi.trim() || !item.maLoSoi.trim() || item.soKg <= 0 || item.donGia < 0)) {
      toast.error("Vui lòng nhập đầy đủ loại sợi, mã lô, số kg và đơn giá");
      return;
    }

    const ketQuaNhapSoi = danhSachSoi.map((soi) => {
      const ketQua = nhapKhoSoi_V2({
        ngayNhap: new Date().toISOString().slice(0, 10),
        nccId: ncc.id,
        tenNCC: ncc.ten_ncc,
        loaiSoi: `SOI-${soi.loaiSoi.replace(/\s/g, "")}`,
        tenSoi: `Sợi ${soi.loaiSoi}`,
        maLoSoi: soi.maLoSoi,
        soKg: soi.soKg,
        donGia: soi.donGia,
        daThanhToan: 0,
        khoNhap: "Kho Sợi",
        nguoiPhuTrach: user?.name || "Admin",
        ghiChu: `Chuyển dệt chung ${tongKgSoi.toLocaleString("vi-VN")}kg`,
        chungTu: anhChungTuGiaoDet,
        khoa: false,
      } as any, user);

      if (ketQua.ok) {
        const tienSoiCoVAT = Math.round(soi.soKg * soi.donGia * (1 + (soi.vat ?? 8) / 100));
        themCongNo({
          ngayPhatSinh: new Date().toISOString().slice(0, 10),
          doiTuongId: ncc.id,
          tenDoiTuong: ncc.ten_ncc,
          loai: "NCC sợi",
          maPhieuGoc: ketQua.phieu?.id || "",
          moTa: `Nhập ${soi.soKg}kg ${soi.loaiSoi} - lô ${soi.maLoSoi} từ ${ncc.ten_ncc}${soi.vat ? ` (VAT ${soi.vat}%)` : ""}`,
          phatSinh: tienSoiCoVAT,
          thanhToan: 0,
        });
      }
      return ketQua;
    });

    if (ketQuaNhapSoi.some((ketQua) => !ketQua.ok)) {
      toast.error("Có lô sợi chưa nhập được; chưa tạo lệnh dệt");
      return;
    }

    const danhSachLoaiSoi = danhSachSoi.map((item) => item.loaiSoi).join(" + ");
    const danhSachMaLo = danhSachSoi.map((item) => item.maLoSoi).join(" + ");
    const r2 = taoLenhDet({
      ngayGiao: new Date().toISOString().slice(0, 10),
      ngayDuKienNhan: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
      xuongDet: xDet.ten_ncc,
      maLoSoi: danhSachMaLo,
      loaiSoi: danhSachLoaiSoi,
      soKgGiao: tongKgSoi,
      donGiaDet,
      tienDuKien: tongKgSoi * donGiaDet,
      soMetDuKien: tongKgSoi * 4,
      nguoiPhuTrach: user?.name || "Admin",
      ghiChu: `${danhSachSoi.length} loại sợi: ${danhSachSoi.map((item) => `${item.loaiSoi} ${item.soKg}kg`).join(", ")}`,
      chungTuXuatNhanSoi: anhChungTuGiaoDet,
    }, user, danhSachSoi.map((item) => ({ maLoSoi: item.maLoSoi, soKg: item.soKg })));

    if (!r2.ok) {
      toast.error(r2.message || "Chưa tạo được lệnh dệt gia công");
      return;
    }

    // Công nợ xưởng dệt KHÔNG chốt ở đây nữa — số kg giao chỉ là kế hoạch, số kg mộc
    // thực nhận + hao hụt dệt thật chỉ biết khi xưởng dệt nghiệm thu (tab Quy Trình:
    // NghiemThuMocStep gọi nghiemThuDet_V2, nơi công nợ xưởng dệt được chốt đúng số thật).

    // Chi phí sợi+dệt dự kiến trên 1kg — dùng để ước tính giá vốn màu TRƯỚC khi có
    // số liệu thực nhận (chỉ mang tính tham khảo, không khóa giá vốn thật).
    const chiPhiSoiDetMoiKgDuKien = tongKgSoi > 0 ? (chiSoi + chiDet) / tongKgSoi : 0;

    let r3MeNhuom: any = null;

    if (danhSachMau.length > 0) {
      // Lên kế hoạch mẻ nhuộm dự kiến — maLoMoc phải đúng quy ước "LM-<id lệnh dệt>"
      // để NghiemThuMocStep (tab Quy Trình) tự tìm và liên kết đúng mẻ này khi nghiệm
      // thu mộc thật. Công nợ xưởng nhuộm cũng KHÔNG chốt ở đây — chốt khi nghiệm thu
      // màu thật (NghiemThuMauStep gọi nghiemThuMau_V2).
      const r3 = taoMeNhuom({
        ngayGiao: new Date().toISOString().slice(0, 10),
        ngayDuKienNhan: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
        xuongNhuom: xNhuom.ten_ncc,
        maLoMoc: `LM-${r2.lenh?.id}`,
        danhSachMau: danhSachMau.map((m) => ({
          maMau: danhSachVaiKho.find((vai) => vai.maVT === m.maVai)?.maMoi || m.maVai,
          mau: m.mau,
          soKg: m.soKg,
          soCay: m.soCay || (m.soKg > 0 ? Math.max(1, Math.ceil(m.soKg / 20)) : 1),
          donGiaNhuom: m.donGiaNhuom,
          giaVonDuKien: Math.round(chiPhiSoiDetMoiKgDuKien + m.donGiaNhuom),
        })),
        nguoiPhuTrach: user?.name || "Admin",
        chungTuNhanMoc: anhChungTuGiaoNhuom,
        ghiChu: `Mã vải TP (kế hoạch): ${danhSachMau.map((m) => `${m.maVai}-${m.mau}`).join(", ")}`,
      }, user);

      if (!r3.ok) {
        toast.error(r3.message || "Chưa tạo được mẻ nhuộm");
        return;
      }

      r3MeNhuom = r3;

      setPhieuDaTao({
        maLenhDet: r2.lenh?.id || "",
        maMeNhuom: r3.me?.id || "",
        ngayTao: new Date().toISOString().slice(0, 10),
        tenNccSoi: ncc.ten_ncc,
        tenXuongDet: xDet.ten_ncc,
        tenXuongNhuom: xNhuom.ten_ncc,
        danhSachSoi: danhSachSoi.map((item) => ({ ...item })),
        danhSachMau: danhSachMau.map((item) => ({ ...item })),
        tongKgSoi,
        donGiaDet,
        tongCong,
        anhChungTuGiaoDet,
        anhChungTuGiaoNhuom,
      });

      // Đóng vòng: phiếu đặt nhuộm đã lấy kế hoạch màu vào lệnh này (Kế Hoạch 30 Ngày
      // hoặc Lệnh Nhuộm Ngoài Kế Hoạch) chuyển sang "Đang dệt" — CHƯA đánh dấu Hoàn
      // thành vì vải chưa thật sự về kho (việc đó xác nhận ở tab Quy Trình).
      if (phieuNhuomDaChon.length > 0) {
        for (const phieuId of phieuNhuomDaChon) {
          try {
            await capNhatTrangThaiPhieuDat(phieuId, "Đang dệt", user?.name || "MIMIN", `Đã lập kế hoạch nhuộm qua Lệnh SX ${r2.lenh?.id}`);
          } catch (err) {
            console.error("Lỗi cập nhật phiếu đặt nhuộm:", err);
          }
        }
        setPhieuNhuomDaChon([]);
      }
    } else {
      setPhieuDaTao({
        maLenhDet: r2.lenh?.id || "",
        maMeNhuom: "",
        ngayTao: new Date().toISOString().slice(0, 10),
        tenNccSoi: ncc.ten_ncc,
        tenXuongDet: xDet.ten_ncc,
        tenXuongNhuom: xNhuom.ten_ncc,
        danhSachSoi: danhSachSoi.map((item) => ({ ...item })),
        danhSachMau: [],
        tongKgSoi,
        donGiaDet,
        tongCong,
        anhChungTuGiaoDet,
        anhChungTuGiaoNhuom,
      });
    }

    // Lưu bản kế hoạch tóm tắt vào danh sách Lệnh Tổng (Supabase: lenh_sx_soi_det_nhuom).
    // CHỈ lưu số liệu KẾ HOẠCH của Bước 1 (sợi, giá dệt, kế hoạch màu) — số liệu THỰC TẾ
    // (mộc thực nhận, hao hụt dệt/nhuộm thật, số kg/cây vải TP, giá vốn thật) được xác
    // nhận từng khâu ở tab Quy Trình, không gõ/tính trước ở đây.
    const maLenhMoi = `LSX-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${String(Date.now()).slice(-3)}`;
    const lenhMoiRecord = {
      id: maLenhMoi,
      ngayTao: new Date().toISOString(),
      trangThai: "Đang sản xuất" as const,
      maLenhDet: r2.lenh?.id || "",
      maMeNhuom: r3MeNhuom?.me?.id || "",
      // 1. Sợi
      nccId: ncc.id,
      tenNccSoi: ncc.ten_ncc,
      danhSachSoi: danhSachSoi.map((s) => ({ ...s, thanhTien: s.soKg * s.donGia })),
      tongKgSoi,
      chiSoi,
      vatSoi,
      chiSoiCoVAT,
      // 2. Dệt (dự kiến — giao bao nhiêu kg sợi, đơn giá bao nhiêu; mộc thực nhận xác nhận ở Quy Trình)
      xuongDetId: xDet.id,
      tenXuongDet: xDet.ten_ncc,
      donGiaDet,
      vatDet,
      chiDet,
      chiDetCoVAT,
      anhChungTuGiaoDet,
      // 3. Nhuộm (kế hoạch — xưởng nhuộm nào, dự kiến bao nhiêu màu/kg; TP thực nhận xác nhận ở Quy Trình)
      xuongNhuomId: xNhuom.id,
      tenXuongNhuom: xNhuom.ten_ncc,
      anhChungTuGiaoNhuom,
      chiNhuom,
      vatNhuom: vatNhuomChung,
      chiNhuomCoVAT,
      // 4. Kế hoạch màu
      danhSachMau: danhSachMau.map((m) => ({ ...m })),
      tongKgMau: tongKgMauKeHoach,
      tongCong,
    };

    try {
      await saveLenhSX(lenhMoiRecord);
      const next = await fetchLenhSXList();
      setSoLuongLenh(next.length);
      setSelectedLenhId(maLenhMoi);
    } catch (err) {
      console.error("Lỗi lưu lệnh SX:", err);
      toast.error(err instanceof Error ? `Không lưu được lệnh: ${err.message}` : "Không lưu được lệnh SX");
    }

    setDaTaoLenh(true);
    toast.success(
      `Đã tạo lệnh: giao ${tongKgSoi.toLocaleString("vi-VN")}kg sợi cho ${xDet.ten_ncc}${danhSachMau.length > 0 ? ` · kế hoạch nhuộm ${tongKgMauKeHoach.toLocaleString("vi-VN")}kg` : ""}. Xác nhận số lượng thực nhận từng khâu ở tab Quy Trình.`
    );
  };

  return (
    <div className="space-y-3 p-3">
      {/* Segmented Controller: Tạo lệnh mới vs Danh sách quy trình các bước */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-sm backdrop-blur-md">
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab("form")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition ${
              activeTab === "form"
                ? "bg-white text-orange-600 shadow-sm ring-1 ring-black/5"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Plus className="h-4 w-4" /> Tạo Lệnh SX Mới
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("danh-sach")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition ${
              activeTab === "danh-sach"
                ? "bg-white text-orange-600 shadow-sm ring-1 ring-black/5"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <LayoutList className="h-4 w-4" /> Danh Sách Lệnh & Quy Trình Các Bước
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === "danh-sach" ? "bg-orange-100 text-orange-700" : "bg-slate-200 text-slate-700"
            }`}>
              {soLuongLenh}
            </span>
          </button>
        </div>

        {activeTab === "form" && daTaoLenh && (
          <button
            type="button"
            onClick={() => setActiveTab("danh-sach")}
            className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-orange-600 hover:text-orange-700 bg-orange-50 px-3.5 py-2 rounded-xl border border-orange-200 transition shadow-xs"
          >
            <span>Xem quy trình lệnh vừa tạo</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {activeTab === "danh-sach" ? (
        <DanhSachLenhTong
          onTaoLenhMoi={() => setActiveTab("form")}
          selectedLenhId={selectedLenhId}
        />
      ) : (
        <>
          {thieuDanhBa && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              Danh bạ chưa đủ NCC thuộc nhóm sợi, dệt, nhuộm. Anh cập nhật trong Danh bạ NCC rồi quay lại tạo lệnh SX vải.
            </div>
          )}

      <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 md:p-5 shadow-sm backdrop-blur-md">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 className="flex items-center gap-2.5 font-bold text-slate-800 text-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-xl bg-blue-600 text-xs font-bold text-white shadow-sm">1</span>
            SỢI + NHÀ CUNG CẤP
          </h3>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setHienPhieuNhapSoi(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-black text-white shadow-md transition hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" /> IN PHIẾU
            </button>
            <button
              type="button"
              onClick={themDongSoi}
              className="inline-flex items-center gap-1 rounded-lg bg-[#EA990C] px-3 py-2 text-xs font-black text-white shadow-md transition hover:bg-[#D98200]"
            >
              <Plus className="h-4 w-4" /> THÊM SỢI MỚI
            </button>
          </div>
        </div>
        <div className="space-y-2">
          <div>
            <label className="text-xs font-semibold opacity-70">Nhà cung cấp sợi</label>
            <select value={nccId} onChange={(e) => setNccId(e.target.value)} disabled={loading || nccs.length === 0} className="w-full px-3 py-2 rounded-lg border text-sm font-semibold disabled:opacity-60">
              {nccs.length === 0 && <option value="">Chưa có NCC sợi</option>}
              {nccs.map((n) => <option key={n.id} value={n.id}>{n.ten_ncc} ({n.ma_ncc})</option>)}
            </select>
          </div>
          <div className="space-y-2">
            {danhSachSoi.map((soi, index) => (
              <div key={soi.id} className="rounded-xl border border-blue-200 bg-white/70 p-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-700">Loại sợi {index + 1}</span>
                  <button
                    type="button"
                    onClick={() => setDanhSachSoi((prev) => prev.filter((item) => item.id !== soi.id))}
                    disabled={danhSachSoi.length === 1}
                    className="rounded p-1 text-rose-600 disabled:cursor-not-allowed disabled:opacity-30"
                    aria-label={`Xóa loại sợi ${index + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-12 gap-2 items-start">
                  <div className="col-span-2 md:col-span-2">
                    <F label="Loại sợi" v={soi.loaiSoi} on={(value) => capNhatSoi(soi.id, { loaiSoi: value })} />
                  </div>
                  <div className="col-span-2 md:col-span-2">
                    <F label="Mã lô" v={soi.maLoSoi} on={(value) => capNhatSoi(soi.id, { maLoSoi: value })} />
                  </div>
                  <div className="col-span-1 md:col-span-1">
                    <F label="Số thùng" v={soi.soThung || 0} on={(value) => {
                      const newSoThung = Number(value);
                      const newKgMoiThung = soi.kgMoiThung || 0;
                      capNhatSoi(soi.id, { soThung: newSoThung, soKg: newSoThung > 0 && newKgMoiThung > 0 ? newSoThung * newKgMoiThung : soi.soKg });
                    }} type="number" />
                  </div>
                  <div className="col-span-1 md:col-span-1">
                    <F label="Kg/thùng" v={soi.kgMoiThung || 0} on={(value) => {
                      const newKgMoiThung = Number(value);
                      const newSoThung = soi.soThung || 0;
                      capNhatSoi(soi.id, { kgMoiThung: newKgMoiThung, soKg: newSoThung > 0 && newKgMoiThung > 0 ? newSoThung * newKgMoiThung : soi.soKg });
                    }} type="number" />
                  </div>
                  <div className="col-span-2 md:col-span-2">
                    <F label="Số kg" v={soi.soKg} on={(value) => capNhatSoi(soi.id, { soKg: value })} type="number" />
                  </div>
                  <div className="col-span-2 md:col-span-2">
                    <F label="Đơn giá (đ/kg)" v={soi.donGia} on={(value) => capNhatSoi(soi.id, { donGia: value })} type="number" />
                  </div>
                  <div className="col-span-2 md:col-span-2">
                    <label className="text-[11px] font-bold text-blue-900 block mb-1">
                      % VAT Sợi
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={soi.vat ?? 8}
                        onChange={(e) => capNhatSoi(soi.id, { vat: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full px-2 py-2 rounded-lg border-2 border-blue-400 bg-blue-50/40 text-center text-sm font-black text-blue-950 focus:ring-2 focus:ring-blue-500 shadow-inner"
                        placeholder="% VAT"
                        title="Thuế suất % VAT sợi"
                      />
                      <span className="text-xs font-bold text-blue-800">%</span>
                    </div>
                  </div>
                </div>

                {(() => {
                  const vatRateSoi = soi.vat ?? 8;
                  const thanhTienChuaVat = soi.soKg * soi.donGia;
                  const vatTienSoi = (thanhTienChuaVat * vatRateSoi) / 100;
                  const thanhTienCoVat = thanhTienChuaVat + vatTienSoi;
                  const donGiaCoVat = soi.donGia * (1 + vatRateSoi / 100);
                  return (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50/80 border border-blue-200 px-3 py-1.5 text-xs text-blue-950">
                      <div>
                        Đơn giá sợi có VAT: <b className="text-blue-900">{Math.round(donGiaCoVat).toLocaleString("vi-VN")} đ/kg</b>
                        {vatRateSoi > 0 && <span className="text-[10px] text-blue-700 font-semibold ml-1.5">(Đã gồm {vatRateSoi}% VAT)</span>}
                      </div>
                      <div className="text-right">
                        <span>Tiền sợi: <b>{thanhTienChuaVat.toLocaleString("vi-VN")}đ</b></span>
                        {vatRateSoi > 0 && (
                          <>
                            <span className="mx-1.5 text-blue-300">|</span>
                            <span>VAT {vatRateSoi}%: <b className="text-amber-700">+{Math.round(vatTienSoi).toLocaleString("vi-VN")}đ</b></span>
                            <span className="mx-1.5 text-blue-300">|</span>
                            <span>Tổng có VAT: <b className="text-blue-950 font-black">{Math.round(thanhTienCoVat).toLocaleString("vi-VN")}đ</b></span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={themDongSoi}
                className="shrink-0 rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-700 shadow-sm hover:bg-blue-50"
              >
                <Plus className="mr-1 inline h-4 w-4" /> Thêm sợi mới
              </button>

              {/* Ô upload ảnh chứng từ giao dệt (đúng vị trí khung đỏ anh Cường yêu cầu) */}
              <div className="flex-1 min-w-[260px] max-w-xl">
                <ChungTuUploaderCompact
                  files={anhChungTuGiaoDet}
                  onChange={setAnhChungTuGiaoDet}
                  title="Ảnh chứng từ giao sợi cho xưởng dệt"
                  subTitle="Phiếu giao sợi, biên bản bàn giao xưởng dệt"
                  themeColor="blue"
                  compact
                />
              </div>

              <div className="shrink-0 rounded-xl bg-blue-600 px-3.5 py-2 text-right text-white shadow-sm">
                <div className="text-[10px] font-medium text-white/80">Tổng {tongKgSoi.toLocaleString("vi-VN")} kg sợi chuyển dệt</div>
                <div className="text-sm font-black">
                  Tiền sợi: {chiSoi.toLocaleString("vi-VN")}đ
                  {vatSoi > 0 && (
                    <span className="text-blue-100 text-xs font-semibold block">
                      VAT sợi: +{Math.round(vatSoi).toLocaleString("vi-VN")}đ | Tổng có VAT: {Math.round(chiSoiCoVAT).toLocaleString("vi-VN")}đ
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 md:p-5 shadow-sm backdrop-blur-md">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 className="flex items-center gap-2.5 font-bold text-slate-800 text-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-xl bg-violet-600 text-xs font-bold text-white shadow-sm">2</span>
            DỆT VẢI MỘC (GIA CÔNG)
          </h3>
          <button
            type="button"
            onClick={() => setHienPhieuGiaoDet(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs font-black text-white shadow-md transition hover:bg-violet-700"
          >
            <Printer className="h-4 w-4" /> IN PHIẾU
          </button>
        </div>
        <div>
          <label className="text-xs font-semibold opacity-70">Xưởng dệt</label>
          <select value={xuongDetId} onChange={(e) => setXuongDetId(e.target.value)} disabled={loading || dsXuongDet.length === 0} className="w-full px-3 py-2 rounded-lg border text-sm font-semibold disabled:opacity-60">
            {dsXuongDet.length === 0 && <option value="">Chưa có NCC dệt</option>}
            {dsXuongDet.map((x) => <option key={x.id} value={x.id}>{x.ten_ncc} ({x.ma_ncc})</option>)}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
          <F label="Đơn giá dệt (đ/kg) - Chưa VAT" v={donGiaDet} on={setDonGiaDet} type="number" />
          <div>
            <label className="text-xs font-semibold opacity-70 block mb-1">% VAT dệt gia công</label>
            <div className="flex items-center gap-1.5 bg-violet-50 rounded-xl p-1 border border-violet-200">
              {[0, 5, 8, 10].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setVatDet(rate)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    vatDet === rate ? "bg-violet-600 text-white shadow-xs" : "bg-white text-violet-900 hover:bg-violet-100"
                  }`}
                >
                  {rate}%
                </button>
              ))}
              <div className="flex items-center ml-auto">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={vatDet}
                  onChange={(e) => setVatDet(Math.max(0, Number(e.target.value) || 0))}
                  className="w-14 rounded-lg border border-violet-300 bg-white px-1.5 py-1 text-center text-xs font-black text-violet-900 focus:ring-2 focus:ring-violet-400"
                  title="Nhập % VAT dệt"
                />
                <span className="text-xs font-bold text-violet-700 ml-1 mr-1">%</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-violet-50 border border-violet-200 px-3 py-2 text-xs text-violet-950">
          <div>
            Đơn giá dệt có VAT: <b className="text-violet-800">{Math.round(donGiaDetCoVAT).toLocaleString("vi-VN")} đ/kg</b>
            <span className="text-[10px] text-violet-600 ml-1.5">(Chưa VAT: {donGiaDet.toLocaleString("vi-VN")}đ/kg)</span>
          </div>
          <div>
            Tiền dệt (dự kiến, chưa hao hụt thật): <b>{Math.round(chiDet).toLocaleString("vi-VN")}đ</b>
            {vatDet > 0 && (
              <>
                <span className="mx-1.5 text-violet-300">|</span>
                <span>VAT {vatDet}%: <b className="text-amber-700">+{Math.round(vatDetTien).toLocaleString("vi-VN")}đ</b></span>
                <span className="mx-1.5 text-violet-300">|</span>
                <span>Tổng có VAT: <b className="text-violet-950 font-black">{Math.round(chiDetCoVAT).toLocaleString("vi-VN")}đ</b></span>
              </>
            )}
          </div>
        </div>

        <div className="mt-2 rounded-xl bg-violet-600 px-3.5 py-2.5 text-white shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-medium text-white/80 uppercase tracking-wider">Tổng giao xưởng dệt</div>
            <div className="text-xl font-black">{tongKgSoi.toLocaleString("vi-VN")} kg · {danhSachSoi.length} loại sợi</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-white/80">Tổng chi dệt dự kiến</div>
            <div className="text-base font-black">{Math.round(chiDetCoVAT).toLocaleString("vi-VN")}đ {vatDet > 0 && <span className="text-xs font-normal text-violet-200">(gồm VAT)</span>}</div>
          </div>
        </div>

        {/* Ô upload ảnh chứng từ dệt giao nhuộm */}
        <div className="mt-3 border-t border-violet-100 pt-3">
          <ChungTuUploaderCompact
            files={anhChungTuGiaoNhuom}
            onChange={setAnhChungTuGiaoNhuom}
            title="Ảnh chứng từ dệt giao xưởng nhuộm"
            subTitle="Phiếu xuất vải mộc, biên bản bàn giao mộc cho xưởng nhuộm"
            themeColor="violet"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 md:p-5 shadow-sm backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-xl bg-rose-600 text-xs font-bold text-white shadow-sm">3</span>
            <h3 className="font-bold text-slate-800 text-sm">KẾ HOẠCH NHUỘM MÀU (DỰ KIẾN)</h3>
          </div>
          <div className="flex items-center gap-1.5 bg-rose-50 rounded-xl px-2 py-1 border border-rose-200">
            <span className="text-xs font-bold text-rose-900">% VAT Nhuộm mặc định:</span>
            {[0, 5, 8, 10].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => {
                  setVatNhuomChung(rate);
                  setDanhSachMau((prev) => prev.map((m) => ({ ...m, vat: rate })));
                }}
                className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all ${
                  vatNhuomChung === rate ? "bg-rose-600 text-white shadow-xs" : "bg-white text-rose-900 hover:bg-rose-100"
                }`}
              >
                {rate}%
              </button>
            ))}
            <input
              type="number"
              min="0"
              max="100"
              value={vatNhuomChung}
              onChange={(e) => {
                const val = Math.max(0, Number(e.target.value) || 0);
                setVatNhuomChung(val);
                setDanhSachMau((prev) => prev.map((m) => ({ ...m, vat: val })));
              }}
              className="w-12 rounded-lg border border-rose-300 bg-white px-1 py-0.5 text-center text-xs font-black text-rose-900 focus:ring-2 focus:ring-rose-400"
              title="Đổi % VAT cho tất cả các màu nhuộm"
            />
            <span className="text-xs font-bold text-rose-700">%</span>
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold opacity-70">Xưởng nhuộm</label>
          <select value={xuongNhuomId} onChange={(e) => setXuongNhuomId(e.target.value)} disabled={loading || dsXuongNhuom.length === 0} className="w-full px-3 py-2 rounded-lg border text-sm font-semibold disabled:opacity-60">
            {dsXuongNhuom.length === 0 && <option value="">Chưa có NCC nhuộm</option>}
            {dsXuongNhuom.map((x) => <option key={x.id} value={x.id}>{x.ten_ncc} ({x.ma_ncc})</option>)}
          </select>
        </div>

        <div className="mt-2 text-[11px] text-rose-700 bg-rose-50/70 border border-rose-100 rounded-lg px-2.5 py-1.5">
          Số kg/số cây dưới đây là <b>kế hoạch dự kiến</b> để lập mẻ nhuộm — số kg vải TP <b>thực nhận</b> và hao hụt nhuộm thật được xác nhận ở tab <b>Quy Trình</b> khi nghiệm thu màu.
        </div>
        <div className="grid grid-cols-12 gap-1 text-[10px] font-semibold opacity-70 mt-3 mb-1">
          <div className="col-span-3">Mã màu kho TP</div>
          <div className="col-span-2">Màu</div>
          <div className="col-span-2 text-right">Số kg TP (dự kiến)</div>
          <div className="col-span-1 text-right">Số cây</div>
          <div className="col-span-2 text-right">Đơn giá nhuộm</div>
          <div className="col-span-1 text-center">% VAT</div>
          <div className="col-span-1 text-center">Xóa</div>
        </div>
        {danhSachMau.map((m, i) => (
          <div key={`${m.maVai}-${i}`} className="mb-2 rounded-lg border border-rose-200 bg-white/50 p-1.5 text-xs">
            <div className="grid grid-cols-12 gap-1 items-center">
              <div className="col-span-3">
                <button
                  type="button"
                  onClick={() => setDongDangChonVai(i)}
                  className="w-full rounded border bg-white px-2 py-1 text-left font-semibold truncate hover:border-rose-400 hover:bg-rose-50"
                  title="Chọn mã màu từ Kho vải thành phẩm"
                >
                  {m.maVai
                    ? `${danhSachVaiKho.find((vai) => vai.maVT === m.maVai)?.maMoi || m.maVai} - ${danhSachVaiKho.find((vai) => vai.maVT === m.maVai)?.tenChuan || danhSachVaiKho.find((vai) => vai.maVT === m.maVai)?.tenVT || m.mau}`
                    : "Chọn mã màu"}
                </button>
              </div>
              <div className="col-span-2 flex items-center rounded border bg-slate-50 px-2 py-1 font-medium truncate">
                {m.mau || "Chưa có màu"}
              </div>
              <input
                type="number"
                value={m.soKg}
                onChange={(e) => {
                  const newKg = Number(e.target.value);
                  capNhatMau(i, {
                    soKg: newKg,
                    soCay: m.soCay && m.soCay > 0 ? m.soCay : (newKg > 0 ? Math.max(1, Math.ceil(newKg / 20)) : 0),
                  });
                }}
                className="col-span-2 px-1.5 py-1 rounded border text-right font-bold text-slate-800"
                placeholder="Số kg dự kiến"
                title="Số kg vải TP DỰ KIẾN theo kế hoạch — số thực nhận xác nhận ở tab Quy Trình"
              />
              <input
                type="number"
                value={m.soCay ?? (m.soKg > 0 ? Math.max(1, Math.ceil(m.soKg / 20)) : "")}
                onChange={(e) => capNhatMau(i, { soCay: Number(e.target.value) })}
                className="col-span-1 px-1 py-1 rounded border text-right font-black text-emerald-700 bg-emerald-50/50"
                placeholder="Cây"
                title="Số cây dự kiến"
              />
              <input
                type="number"
                value={m.donGiaNhuom}
                onChange={(e) => capNhatMau(i, { donGiaNhuom: Number(e.target.value) })}
                className="col-span-2 px-2 py-1 rounded border text-right"
              />
              <input
                type="number"
                min="0"
                max="100"
                value={m.vat ?? vatNhuomChung}
                onChange={(e) => capNhatMau(i, { vat: Math.max(0, Number(e.target.value) || 0) })}
                className="col-span-1 px-1 py-1 rounded border text-center font-bold text-rose-900 bg-rose-50/50 text-xs"
                placeholder="% VAT"
                title="% VAT riêng của màu này"
              />
              <button
                type="button"
                onClick={() => setDanhSachMau(danhSachMau.filter((_, idx) => idx !== i))}
                className="col-span-1 flex items-center justify-center text-rose-600 hover:bg-rose-50 rounded p-1"
                aria-label="Xóa màu"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {(() => {
              const vatMau = m.vat ?? vatNhuomChung;
              const tienNhuomChuaVat = m.soKg * m.donGiaNhuom;
              const vatTienMau = (tienNhuomChuaVat * vatMau) / 100;
              const tienNhuomCoVat = tienNhuomChuaVat + vatTienMau;
              const donGiaNhuomCoVat = m.donGiaNhuom * (1 + vatMau / 100);
              return (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-rose-900 bg-rose-50/60 rounded px-2 py-0.5">
                  <div>
                    Đơn giá nhuộm có VAT: <b>{Math.round(donGiaNhuomCoVat).toLocaleString("vi-VN")} đ/kg</b>
                    {vatMau > 0 && <span className="text-[10px] text-rose-600 ml-1">(gồm {vatMau}% VAT)</span>}
                  </div>
                  <div>
                    Tiền nhuộm dự kiến: <b>{Math.round(tienNhuomChuaVat).toLocaleString("vi-VN")}đ</b>
                    {vatMau > 0 && (
                      <>
                        <span className="mx-1 text-rose-300">|</span>
                        <span>VAT {vatMau}%: <b>+{Math.round(vatTienMau).toLocaleString("vi-VN")}đ</b></span>
                        <span className="mx-1 text-rose-300">|</span>
                        <span>Tổng có VAT: <b className="text-rose-950 font-bold">{Math.round(tienNhuomCoVat).toLocaleString("vi-VN")}đ</b></span>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

            {(() => {
              const vai = danhSachVaiKho.find((item) => item.maVT === m.maVai) as KhoVaiWithImage | undefined;
              const src = vai?.imageUrl || vai?.hinhAnh || anhVaiCu[m.maVai];
              return (
                <div className="mt-1.5 flex items-center gap-3 rounded-md bg-rose-50/70 p-2">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border bg-white">
                    {src ? (
                      <img src={src} alt={`Mẫu vải ${vai?.tenVT || m.maVai}`} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center px-1 text-center text-[10px] text-slate-400">Chưa có ảnh</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{vai?.tenChuan || vai?.tenVT || m.maVai}</div>
                    <div className="text-[11px] text-slate-500">Màu: {tenMauTuVai(vai)} · Tồn kho hiện tại: {(vai?.tonKho || 0).toLocaleString("vi-VN")} {vai?.dvt || "kg"} ({vai?.tonCay || 0} cây)</div>
                    <div className="text-[10px] text-slate-400">Mã màu lấy trực tiếp từ Kho vải thành phẩm</div>
                  </div>
                </div>
              );
            })()}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3 mt-1">
          <button
            type="button"
            onClick={() => {
              const vai = danhSachVaiKho[0];
              setDanhSachMau([
                ...danhSachMau,
                {
                  maVai: vai?.maVT || "",
                  mau: tenMauTuVai(vai),
                  soKg: 0,
                  soCay: 0,
                  donGiaNhuom: giaNhuomTuKhoVai(vai) || 12000,
                },
              ]);
            }}
            className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800"
          >
            <Plus className="w-3.5 h-3.5 inline" /> Thêm mã màu nhuộm
          </button>

          {dsPhieuChoNhuom.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                const phieu = dsPhieuChoNhuom.find((p) => p.id === e.target.value);
                if (!phieu) return;
                const items = phieu.items && phieu.items.length > 0
                  ? phieu.items
                  : [{ id: phieu.id, tenVatTu: phieu.tenVatTu, soLuong: phieu.soLuong, donGiaMua: phieu.donGiaMua }];
                const dongMoi = items.map((it) => {
                  const vai = danhSachVaiKho.find(
                    (v) => v.tenVT.trim().toLowerCase() === it.tenVatTu.trim().toLowerCase() || v.mauSac?.trim().toLowerCase() === it.tenVatTu.trim().toLowerCase()
                  );
                  return {
                    maVai: vai?.maVT || "",
                    mau: it.tenVatTu,
                    soKg: it.soLuong,
                    soCay: Math.max(1, Math.ceil(it.soLuong / 20)),
                    donGiaNhuom: it.donGiaMua || giaNhuomTuKhoVai(vai) || 12000,
                  };
                });
                setDanhSachMau([...danhSachMau, ...dongMoi]);
                setPhieuNhuomDaChon((prev) => [...prev, phieu.id]);
                // Tự chọn luôn xưởng nhuộm trùng NCC của phiếu nếu có trong danh bạ
                const xuong = dsXuongNhuom.find((x) => x.ma_ncc === phieu.maNcc);
                if (xuong) setXuongNhuomId(xuong.id);
                toast.success(`Đã điền ${dongMoi.length} màu từ phiếu ${phieu.maPhieu} (${phieu.quyCach})`);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-violet-300 bg-violet-50 text-violet-800 text-xs font-bold outline-none"
              title="Lấy màu nhuộm từ phiếu đã đặt NCC (Kế Hoạch 30 Ngày hoặc Lệnh Nhuộm Ngoài Kế Hoạch)"
            >
              <option value="">↓ Chọn từ Kế Hoạch Nhuộm ({dsPhieuChoNhuom.length})</option>
              {dsPhieuChoNhuom.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.maPhieu} · {p.quyCach} · {(p.items?.reduce((s, i) => s + i.soLuong, 0) || p.soLuong).toLocaleString("vi-VN")}kg
                </option>
              ))}
            </select>
          )}
        </div>
        {phieuNhuomDaChon.length > 0 && (
          <div className="text-[11px] text-violet-700 mt-1">
            Khi lưu lệnh, {phieuNhuomDaChon.length} phiếu đặt nhuộm liên kết sẽ chuyển trạng thái "Đang dệt" (đánh dấu Hoàn thành thật khi nghiệm thu màu ở tab Quy Trình).
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 md:p-5 shadow-sm backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Dự Toán Chi Phí (Kế Hoạch)
          </div>
          <div className="text-right">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Tổng chi phí dự toán (chưa VAT)</span>
            <span className="text-2xl font-black text-amber-600 drop-shadow-sm">{tongCong.toLocaleString("vi-VN")}đ</span>
          </div>
        </div>

        <div className="mb-3 text-[11px] text-slate-500 italic">
          Số liệu dưới đây chỉ là dự toán theo kế hoạch Bước 1 — chưa trừ hao hụt thật. Giá vốn thật và hao hụt thật từng khâu được xác nhận ở tab Quy Trình khi nghiệm thu mộc/màu.
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
          <Card label="Chi sợi" v={chiSoi} c="blue" sub={`VAT: +${Math.round(vatSoi).toLocaleString("vi-VN")}đ`} />
          <Card label="Chi dệt (dự kiến)" v={chiDet} c="violet" sub={`VAT: +${Math.round(vatDetTien).toLocaleString("vi-VN")}đ`} />
          <Card label="Chi nhuộm (dự kiến)" v={chiNhuom} c="rose" sub={`VAT: +${Math.round(vatNhuomTien).toLocaleString("vi-VN")}đ`} />
          <Card label="Tổng VAT 3 khâu" v={tongVAT} c="amber" sub={`Bình quân ${vatBinhQuanPt.toFixed(1)}%`} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 print:hidden md:grid-cols-3 pt-2">
        <button onClick={handleTao} className="w-full rounded-2xl bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700 py-3.5 text-base font-black text-white shadow-md hover:shadow-lg transition-all active:scale-[0.99] flex items-center justify-center gap-2">
          <Sparkles className="h-5 w-5" /> LƯU & TẠO LỆNH
        </button>
        <button
          type="button"
          onClick={() => setHienPhieu(true)}
          disabled={!daTaoLenh}
          className="w-full rounded-2xl bg-amber-500 hover:bg-amber-600 py-3.5 text-base font-black text-white shadow-md hover:shadow-lg transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 flex items-center justify-center gap-2"
        >
          <Printer className="h-5 w-5" /> IN PHIẾU
        </button>
        <button
          type="button"
          onClick={onChuyenTiep}
          disabled={!daTaoLenh}
          className="w-full rounded-2xl bg-slate-800 hover:bg-slate-900 py-3.5 text-base font-black text-white shadow-md hover:shadow-lg transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 flex items-center justify-center gap-2"
        >
          CHUYỂN TIẾP <ArrowRight className="h-5 w-5" />
        </button>
      </div>
      {daTaoLenh && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-4 shadow-sm print:hidden flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white font-bold text-xs shadow-xs">✓</span>
            <div>
              <div className="text-sm font-black text-emerald-900">Lệnh sản xuất đã được lưu & phân bổ các bước thành công!</div>
              <div className="text-xs text-emerald-700">Đã cập nhật công nợ, định mức & dữ liệu các bước. Anh có thể in phiếu hoặc xem chi tiết quy trình.</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("danh-sach")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm transition active:scale-95"
            >
              <LayoutList className="h-4 w-4" /> Xem Quy Trình Các Bước <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {dongDangChonVai !== null && (
        <Modal onClose={() => setDongDangChonVai(null)}>
          <div className="mb-4">
            <h3 className="text-lg font-black text-rose-700">Chọn mã màu từ Kho vải thành phẩm</h3>
            <p className="text-xs text-slate-500">Chọn mã màu đã có trong kho; hình ảnh mẫu dùng để đối chiếu màu thực tế.</p>
          </div>
          {danhSachVaiKho.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
              Kho vải thành phẩm chưa có mẫu. Anh thêm mã màu và ảnh mẫu trong Kho vải thành phẩm trước.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {danhSachVaiKho.map((vai) => {
                const vaiCoAnh = vai as KhoVaiWithImage;
                const src = vaiCoAnh.imageUrl || vai.hinhAnh || anhVaiCu[vai.maVT];
                const dangChon = danhSachMau[dongDangChonVai]?.maVai === vai.maVT;
                return (
                  <button
                    key={vai.maVT}
                    type="button"
                    onClick={() => {
                      chonMaVai(dongDangChonVai, vai.maVT);
                      setDongDangChonVai(null);
                    }}
                    className={`overflow-hidden rounded-xl border-2 bg-white text-left transition hover:-translate-y-0.5 hover:border-rose-400 hover:shadow-md ${dangChon ? "border-rose-500 ring-2 ring-rose-200" : "border-slate-200"}`}
                  >
                    <div className="aspect-square w-full bg-slate-100">
                      {src ? (
                        <img src={src} alt={`Mẫu vải ${vai.tenVT}`} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center px-2 text-center text-xs text-slate-400">Chưa có ảnh vải</div>
                      )}
                    </div>
                    <div className="p-2">
                      <div className="font-black text-slate-800">Mã màu: {vai.maMoi || vai.maVT}</div>
                      <div className="line-clamp-2 text-xs font-semibold text-slate-600">{vai.tenChuan || vai.tenVT}</div>
                      <div className="mt-1 text-xs text-rose-600">Màu: {tenMauTuVai(vai)}</div>
                      <div className="text-[10px] text-slate-400">Tồn: {(vai.tonKho || 0).toLocaleString("vi-VN")} {vai.dvt || "kg"}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Modal>
      )}
        </>
      )}

      {hienPhieu && phieuDaTao && (
        <Modal onClose={() => setHienPhieu(false)}>
          <style>{`@media print {
            body * { visibility: hidden !important; }
            #phieu-san-xuat-vai, #phieu-san-xuat-vai * { visibility: visible !important; }
            #phieu-san-xuat-vai { position: absolute; inset: 0; width: 100%; background: white; }
            .khong-in { display: none !important; }
          }`}</style>
          <div id="phieu-san-xuat-vai" className="bg-white p-4 text-slate-900">
            <div className="border-b-2 border-[#307082] pb-3 text-center">
              <div className="text-sm font-bold text-[#307082]">MIMIN ERP</div>
              <h2 className="text-2xl font-black">PHIẾU SẢN XUẤT VẢI</h2>
              <div className="mt-1 text-xs text-slate-500">Ngày tạo: {phieuDaTao.ngayTao}</div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div><span className="text-slate-500">Lệnh dệt:</span> <b>{phieuDaTao.maLenhDet}</b></div>
              <div><span className="text-slate-500">Mẻ nhuộm:</span> <b>{phieuDaTao.maMeNhuom}</b></div>
              <div><span className="text-slate-500">NCC sợi:</span> <b>{phieuDaTao.tenNccSoi}</b></div>
              <div><span className="text-slate-500">Xưởng dệt:</span> <b>{phieuDaTao.tenXuongDet}</b></div>
              <div><span className="text-slate-500">Xưởng nhuộm:</span> <b>{phieuDaTao.tenXuongNhuom}</b></div>
            </div>

            <h3 className="mt-4 rounded bg-[#307082] px-3 py-2 font-bold text-white">1. DANH SÁCH SỢI – TỔNG {phieuDaTao.tongKgSoi.toLocaleString("vi-VN")} KG</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead><tr className="bg-slate-100"><th className="border p-2 text-left">Loại sợi</th><th className="border p-2">Mã lô</th><th className="border p-2 text-right">Số kg</th><th className="border p-2 text-right">Đơn giá</th><th className="border p-2 text-right">Thành tiền</th></tr></thead>
                <tbody>{phieuDaTao.danhSachSoi.map((item) => (
                  <tr key={item.id}><td className="border p-2">{item.loaiSoi}</td><td className="border p-2 text-center">{item.maLoSoi}</td><td className="border p-2 text-right">{item.soKg.toLocaleString("vi-VN")}</td><td className="border p-2 text-right">{item.donGia.toLocaleString("vi-VN")}đ</td><td className="border p-2 text-right font-bold">{(item.soKg * item.donGia).toLocaleString("vi-VN")}đ</td></tr>
                ))}</tbody>
              </table>
            </div>

            <h3 className="mt-4 rounded bg-[#EA990C] px-3 py-2 font-bold text-white">2. KẾ HOẠCH MÀU NHUỘM (DỰ KIẾN)</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead><tr className="bg-slate-100"><th className="border p-2 text-left">Mã vải</th><th className="border p-2">Màu</th><th className="border p-2 text-right">Số kg (dự kiến)</th><th className="border p-2 text-right">Số cây</th><th className="border p-2 text-right">Đơn giá nhuộm</th></tr></thead>
                <tbody>{phieuDaTao.danhSachMau.map((item, index) => (
                  <tr key={`${item.maVai}-${index}`}><td className="border p-2">{item.maVai}</td><td className="border p-2 text-center">{item.mau}</td><td className="border p-2 text-right font-bold">{item.soKg.toLocaleString("vi-VN")}</td><td className="border p-2 text-right text-emerald-700 font-bold">{item.soCay || (item.soKg > 0 ? Math.max(1, Math.ceil(item.soKg / 20)) : 0)}</td><td className="border p-2 text-right">{item.donGiaNhuom.toLocaleString("vi-VN")}đ</td></tr>
                ))}</tbody>
              </table>
            </div>

            {/* 3. CHỨNG TỪ & BIÊN BẢN BÀN GIAO ĐÍNH KÈM */}
            {((phieuDaTao.anhChungTuGiaoDet && phieuDaTao.anhChungTuGiaoDet.length > 0) ||
              (phieuDaTao.anhChungTuGiaoNhuom && phieuDaTao.anhChungTuGiaoNhuom.length > 0)) && (
              <div className="mt-4">
                <h3 className="rounded bg-slate-700 px-3 py-2 font-bold text-white text-xs uppercase tracking-wider">
                  3. CHỨNG TỪ & BIÊN BẢN BÀN GIAO ĐÍNH KÈM
                </h3>
                <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-3">
                  {phieuDaTao.anhChungTuGiaoDet && phieuDaTao.anhChungTuGiaoDet.length > 0 && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-2.5">
                      <div className="font-bold text-xs text-blue-900 mb-1.5 flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-blue-600" />
                        Giao sợi xưởng dệt ({phieuDaTao.anhChungTuGiaoDet.length} ảnh)
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {phieuDaTao.anhChungTuGiaoDet.map((f, i) => (
                          <div
                            key={f.id || i}
                            onClick={() => {
                              setLightboxImages(phieuDaTao.anhChungTuGiaoDet!.map((x) => x.dataUrl));
                              setLightboxIndex(i);
                            }}
                            className="w-16 h-16 rounded-lg border border-blue-300 overflow-hidden cursor-pointer hover:opacity-80 transition bg-white"
                            title="Bấm để xem phóng to"
                          >
                            <img src={f.dataUrl} alt={f.name} className="w-full h-full object-cover" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {phieuDaTao.anhChungTuGiaoNhuom && phieuDaTao.anhChungTuGiaoNhuom.length > 0 && (
                    <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
                      <div className="font-bold text-xs text-violet-900 mb-1.5 flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-violet-600" />
                        Dệt giao xưởng nhuộm ({phieuDaTao.anhChungTuGiaoNhuom.length} ảnh)
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {phieuDaTao.anhChungTuGiaoNhuom.map((f, i) => (
                          <div
                            key={f.id || i}
                            onClick={() => {
                              setLightboxImages(phieuDaTao.anhChungTuGiaoNhuom!.map((x) => x.dataUrl));
                              setLightboxIndex(i);
                            }}
                            className="w-16 h-16 rounded-lg border border-violet-300 overflow-hidden cursor-pointer hover:opacity-80 transition bg-white"
                            title="Bấm để xem phóng to"
                          >
                            <img src={f.dataUrl} alt={f.name} className="w-full h-full object-cover" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="mt-4 flex justify-between rounded-xl border border-amber-300 bg-amber-50 p-3 text-lg font-black">
              <span>TỔNG CHI PHÍ</span><span>{phieuDaTao.tongCong.toLocaleString("vi-VN")}đ</span>
            </div>
            <div className="mt-8 grid grid-cols-3 gap-8 text-center text-sm font-bold">
              <div>Người lập phiếu<br /><span className="font-normal text-slate-400">(Ký, ghi rõ họ tên)</span></div>
              <div>Xưởng dệt<br /><span className="font-normal text-slate-400">(Ký nhận)</span></div>
              <div>Quản lý<br /><span className="font-normal text-slate-400">(Ký duyệt)</span></div>
            </div>
          </div>
          <div className="khong-in mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setHienPhieu(false)} className="btn-secondary">Quay lại</button>
            <button type="button" onClick={() => window.print()} className="btn-primary inline-flex items-center gap-2 bg-[#EA990C]">
              <Printer className="h-4 w-4" /> In phiếu này
            </button>
          </div>
        </Modal>
      )}

      {hienPhieuNhapSoi && (
        <PhieuNhapSoiPrint
          ncc={ncc}
          danhSachSoi={danhSachSoi}
          chungTu={anhChungTuGiaoDet}
          onClose={() => setHienPhieuNhapSoi(false)}
        />
      )}
      
      {hienPhieuGiaoDet && (
        <PhieuGiaoDetPrint
          xDet={xDet}
          danhSachSoi={danhSachSoi}
          chungTu={anhChungTuGiaoDet}
          onClose={() => setHienPhieuGiaoDet(false)}
        />
      )}

      {lightboxIndex !== null && (
        <ImageLightbox
          src={lightboxImages[lightboxIndex] || null}
          gallery={lightboxImages}
          onChange={(_newSrc, newIdx) => setLightboxIndex(newIdx)}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}
