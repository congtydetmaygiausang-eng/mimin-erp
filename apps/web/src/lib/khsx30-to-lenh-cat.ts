import type { KeHoach30NgayItem } from "@/lib/data/ke-hoach-30-ngay-store";
import { coQuan } from "@/lib/data/ke-hoach-30-ngay-store";
import {
  detectLoaiSP,
  isBoProduct,
  type LenhCat,
  type LenhCatPhuLieu,
  type MauVai,
} from "@/lib/data/lenh-cat-store";
import { getAllInventory } from "@/lib/inventory-engine";
import { KHO_VAT_TU, type KhoVai } from "@/lib/data/real-data";
import { readCachedAccessoryInventory } from "@/lib/kho-phu-lieu-deduct";
import type { KhoAccessoryItem } from "@/app/(main)/kho-phu-lieu/accessory-utils";
import { getFabricSwatchImage } from "@/lib/fabric-swatches";
import { isFabricMatchingTerm } from "@/lib/ai-chia-cum-vai";
import { STANDARD_MAU_CONG_DOAN } from "@/lib/mau-cong-doan-defaults";
import { cloneChiPhiMap, DEFAULT_CHI_PHI_CO_DINH_FALLBACK, pickDefaultMauChiPhi, type MauChiPhiTemplateLike } from "@/lib/mau-chi-phi-defaults";

function normalizeTerm(s?: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

function findFabricInKho(khoVai: KhoVai[], term?: string): KhoVai | undefined {
  const clean = (term || "").trim();
  if (!clean) return undefined;
  return khoVai.find((v) =>
    isFabricMatchingTerm(
      { maVT: v.maVT, maMoi: v.maMoi, tenVT: v.tenChuan || v.tenVT, mauSac: v.mauChuan || v.mauSac },
      clean
    )
  );
}

function findAccessoryInKho(khoPL: KhoAccessoryItem[], term?: string): KhoAccessoryItem | undefined {
  const clean = normalizeTerm((term || "").replace(/^bo\s*co\s+/i, ""));
  if (!clean) return undefined;
  return khoPL.find((p) => {
    const hay = normalizeTerm(`${p.maVT} ${p.tenVT} ${p.mauSac || ""}`);
    return hay === clean || hay.includes(clean);
  });
}

function splitSizes(sl: number): { size: string; sl: number }[] {
  const total = Math.max(0, Math.round(sl));
  const m = Math.round(total * 0.3);
  const l = Math.round(total * 0.35);
  const xl = Math.round(total * 0.25);
  const xxl = Math.max(0, total - m - l - xl);
  return [
    { size: "M", sl: m },
    { size: "L", sl: l },
    { size: "XL", sl: xl },
    { size: "2XL", sl: xxl },
  ];
}

export function buildLenhCatFromKeHoach30Rows(params: {
  newId: string;
  maSP: string;
  maRows: KeHoach30NgayItem[];
  dsMauChiPhi: MauChiPhiTemplateLike[];
  userName?: string;
  trangThaiLenh?: LenhCat["trangThai"];
  anhChinhFallback?: string;
}): LenhCat {
  const { newId, maSP, maRows, dsMauChiPhi, userName, trangThaiLenh = "Nhap", anhChinhFallback } = params;
  const first = maRows[0];
  const loaiSP = detectLoaiSP(first.loaiSP);
  const isBo = isBoProduct(loaiSP) || coQuan(first.loaiSP);
  const tongSL = maRows.reduce((s, r) => s + (r.slKeHoach || 0), 0);

  const khoVai = getAllInventory();
  const khoPL = readCachedAccessoryInventory(KHO_VAT_TU as unknown as KhoAccessoryItem[]);
  const mainImg = anhChinhFallback || maRows.find((r) => r.hinhAnh)?.hinhAnh || "";

  const dsMau: MauVai[] = maRows.map((r) => {
    const tenMauAo = r.mauAo || r.mauChinh || "Chưa chọn màu";
    const vaiAo = findFabricInKho(khoVai, tenMauAo);
    const vaiQuan = isBo ? findFabricInKho(khoVai, r.mauQuan || tenMauAo) : undefined;
    const dmTotal = Number(r.dmVaiChinh) || 0;
    const dmAo = isBo ? Number((dmTotal * 0.5).toFixed(3)) : dmTotal;
    const dmQuan = isBo ? Number((dmTotal - dmAo).toFixed(3)) : 0;
    const imgAo = r.hinhAnh || mainImg || getFabricSwatchImage(tenMauAo) || "";
    const imgQuan = isBo ? r.hinhAnh || mainImg || getFabricSwatchImage(r.mauQuan || tenMauAo) || "" : undefined;
    const sizes = splitSizes(r.slKeHoach || 0);

    const boClean = (r.mauBoCo || "").replace(/^bo\s*cổ\s+/i, "").trim();
    const boMatchesAo = boClean && normalizeTerm(boClean) === normalizeTerm(tenMauAo);
    const boMatchesQuan = isBo && boClean && normalizeTerm(boClean) === normalizeTerm(r.mauQuan || "");

    return {
      ten: tenMauAo,
      maSKU: `${maSP}-${normalizeTerm(tenMauAo).replace(/\s+/g, "").slice(0, 8).toUpperCase()}`,
      maVai: vaiAo?.maVT || tenMauAo,
      donGiaVai: vaiAo?.donGia || 0,
      dinhMuc: dmAo,
      slDuKien: r.slKeHoach || 0,
      ghiChu: [r.mauQuan ? `Quần: ${r.mauQuan}` : "", r.mauBoCo ? `Bo cổ: ${r.mauBoCo}` : ""].filter(Boolean).join(" · "),
      img: imgAo,
      phanBoSize: sizes,
      ...(isBo
        ? {
            maVaiQuan: vaiQuan?.maVT || r.mauQuan || vaiAo?.maVT || tenMauAo,
            tenVaiQuan: vaiQuan?.tenChuan || vaiQuan?.tenVT || r.mauQuan || tenMauAo,
            donGiaVaiQuan: vaiQuan?.donGia || vaiAo?.donGia || 0,
            dinhMucQuan: dmQuan,
            imgQuan,
            phanBoSizeQuan: sizes,
          }
        : {}),
      ...(boClean && !boMatchesAo && !boMatchesQuan ? { mauPhoi: [boClean] } : {}),
      ...(boMatchesAo ? { boCoTheoMau: "ao" as const } : boMatchesQuan ? { boCoTheoMau: "quan" as const } : {}),
    };
  });

  // Map đầy đủ phụ liệu từ Kho Phụ Liệu (Bo cổ, Nút theo từng màu + Lưng thun, Dây kéo, Bao bì, Nhãn, Thẻ bài dùng chung)
  const dsPhuLieu: LenhCatPhuLieu[] = [];
  maRows.forEach((r, idx) => {
    if ((r.slBoCo || 0) > 0) {
      const boTerm = r.mauBoCo || r.mauAo || "";
      const matchedBo = findAccessoryInKho(khoPL, boTerm);
      dsPhuLieu.push({
        maPL: matchedBo?.maVT || `BO-${idx + 1}`,
        tenPL: matchedBo?.tenVT || (boTerm ? `Bo cổ ${boTerm}` : "Bo cổ"),
        soLuong: r.slBoCo,
        donGia: matchedBo?.donGia || 6000,
        dvt: matchedBo?.dvt || "cái",
        apDungCho: "ao",
        mauIdx: idx,
      });
    }
    if (r.nut) {
      const matchedNut = findAccessoryInKho(khoPL, r.nut);
      dsPhuLieu.push({
        maPL: matchedNut?.maVT || `NUT-${idx + 1}`,
        tenPL: matchedNut?.tenVT || r.nut,
        soLuong: (r.slBoCo || r.slKeHoach || 0) * 4,
        donGia: matchedNut?.donGia || 100,
        dvt: matchedNut?.dvt || "cái",
        apDungCho: "ao",
        mauIdx: idx,
      });
    }
  });

  const sharedPL: Array<{ val?: string; apDungCho: "ao" | "quan" | "chung" }> = [
    ...(isBo ? [{ val: first.lungThun, apDungCho: "quan" as const }, { val: first.dayKeo, apDungCho: "quan" as const }] : []),
    { val: first.baoBi, apDungCho: "chung" },
    { val: first.nhan, apDungCho: "chung" },
    { val: first.theBai, apDungCho: "chung" },
  ];

  for (const item of sharedPL) {
    if (!item.val) continue;
    const matched = findAccessoryInKho(khoPL, item.val);
    dsPhuLieu.push({
      maPL: matched?.maVT || item.val,
      tenPL: matched?.tenVT || item.val,
      soLuong: tongSL,
      donGia: matched?.donGia || 0,
      dvt: matched?.dvt || "cái",
      apDungCho: item.apDungCho,
    });
  }

  // Khởi tạo đủ bộ công đoạn chuẩn theo đúng Loại SP (Áo Trụ / Bộ Trụ / Áo Tròn / Bộ Tròn)
  const templateId =
    loaiSP === "BoTru"
      ? "MCD-BO-TRU"
      : loaiSP === "BoCoTron"
      ? "MCD-BO-TRON"
      : loaiSP === "AoCoTron"
      ? "MCD-AO-TRON"
      : "MCD-AO-TRU";
  const matchedTemplate =
    STANDARD_MAU_CONG_DOAN.find((t) => t.id === templateId) || STANDARD_MAU_CONG_DOAN[0];
  const baseStages = matchedTemplate?.giaCong || [];
  const phanCong = baseStages
    .filter((st) => isBo || st.id !== "may_quan")
    .map((st) => {
      const donGia =
        st.id === "may_ao" && first.giaCongAo
          ? first.giaCongAo
          : st.id === "may_quan" && first.giaCongQuan
          ? first.giaCongQuan
          : st.donGia || 0;
      return {
        id: st.id,
        tenCongDoan: st.tenCongDoan,
        loaiNguoi: (st.loaiNguoi === "xuong_ngoai" ? "xuong_ngoai" : "noi_bo") as "noi_bo" | "xuong_ngoai",
        nguoiMa: st.nguoiMa || (st.id === "cat" ? "XUONG_NHA" : ""),
        nguoiTen: st.nguoiTen || st.tenCongDoan,
        donGia,
        soLuong: tongSL,
        thanhTien: donGia * tongSL,
        daThanhToan: 0,
        conLai: donGia * tongSL,
        trangThaiTT: "chua_tra" as const,
        trangThaiCD: "cho_giao" as const,
        ...(st.catChiTiet ? { catChiTiet: st.catChiTiet } : {}),
      };
    });

  const defaultMauCP = pickDefaultMauChiPhi(dsMauChiPhi);
  const chiPhiCoDinh = defaultMauCP
    ? cloneChiPhiMap(defaultMauCP.chiPhi)
    : cloneChiPhiMap(DEFAULT_CHI_PHI_CO_DINH_FALLBACK);

  const tongTienVai = dsMau.reduce((sum, m) => {
    const aoCost = (m.slDuKien || 0) * (m.dinhMuc || 0) * (m.donGiaVai || 0);
    const quanCost = isBo ? (m.slDuKien || 0) * (m.dinhMucQuan || 0) * (m.donGiaVaiQuan || 0) : 0;
    return sum + aoCost + quanCost;
  }, 0);
  const tongTienPhuLieu = dsPhuLieu.reduce((sum, pl) => sum + (pl.soLuong || 0) * (pl.donGia || 0), 0);
  const giaCong1SP = phanCong.reduce((sum, pc) => sum + (pc.donGia || 0), 0);
  const tongChiPhiCoDinh1SP = Object.values(chiPhiCoDinh).reduce((sum, v) => sum + (Number(v) || 0), 0);
  const tongChiPhiCoDinh = tongChiPhiCoDinh1SP * tongSL;
  const tongGiaVon = tongTienVai + tongTienPhuLieu + giaCong1SP * tongSL + tongChiPhiCoDinh;
  const giaVonBinhQuan = tongSL > 0 ? Math.round(tongGiaVon / tongSL) : 0;

  return {
    id: newId,
    loaiLenh: "HangNha",
    loaiSP,
    maSP,
    tenSP: `${first.loaiSP} ${maSP}`,
    tongSL,
    hanHoanThanh:
      first.ngayKetThuc && first.ngayKetThuc !== "dd/mm/yyyy"
        ? first.ngayKetThuc
        : new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    tiLeSize: "1:2:2:1",
    dsMau,
    dsPhuLieu,
    mauCongDoan: templateId,
    phanCong: phanCong as LenhCat["phanCong"],
    ...(defaultMauCP ? { mauChiPhi: defaultMauCP.id } : {}),
    chiPhiCoDinh,
    bangCOGS: {
      tongTienVai,
      tongTienPhuLieu,
      giaCong1SP,
      tongChiPhiCoDinh,
      giaVonBinhQuan,
      giaVon1SP: giaVonBinhQuan,
      tongGiaVon,
    },
    phuTrachCat: "NV006",
    ghiChu: `Chuyển từ KHSX 30 ngày (${maSP} · ${maRows.length} màu) bởi ${userName || "Hệ thống"}`,
    trangThai: trangThaiLenh,
    phienBanDinhMuc: 1,
    ngayTao: new Date().toISOString().slice(0, 10),
  };
}

export function buildWizardPrefillFromLenhCat(lc: LenhCat, anhChinh?: string) {
  const mainImg = anhChinh || lc.dsMau.find((m) => m.img)?.img || "";
  return {
    loaiLenh: lc.loaiLenh,
    khachHang: lc.khachHang || "",
    loaiSP: lc.loaiSP,
    maSP: lc.maSP,
    tenSP: lc.tenSP,
    tongSL: lc.tongSL,
    ngayBatDau: lc.ngayTao || new Date().toISOString().slice(0, 10),
    hanHoanThanh: lc.hanHoanThanh,
    phuTrachCat: lc.phuTrachCat || "NV006",
    ghiChu: lc.ghiChu || "",
    tiLeSize: lc.tiLeSize || "1:2:2:1",
    hinhAnh: mainImg,
    soMau: lc.dsMau.length || 4,
    dsMau: lc.dsMau,
    dsPhuLieu: lc.dsPhuLieu,
    mauCongDoan: lc.mauCongDoan || "MCD-AO-TRU",
    phanCong: lc.phanCong,
    chiPhiCoDinh: lc.chiPhiCoDinh,
  };
}
