import type { KeHoach30NgayItem } from "./ke-hoach-30-ngay-store";

export interface PresetCumAoTru {
  cumTen: string;
  maList: Array<{ maSP: string; loaiSP: string }>;
  mauList: string[];
}

export const PRESET_5_CUM_AO_TRU_T01_T15: PresetCumAoTru[] = [
  {
    cumTen: "Cụm 01",
    maList: [
      { maSP: "T-01", loaiSP: "Áo Trụ M" },
      { maSP: "T-02", loaiSP: "Áo Trụ M" },
      { maSP: "T-03", loaiSP: "Áo Trụ M" },
    ],
    mauList: ["VAI-01 Trắng", "VAI-13 Đen CM 030", "VAI-03 Kem 029", "VAI-11 Cổ vịt 012"],
  },
  {
    cumTen: "Cụm 02",
    maList: [
      { maSP: "T-04", loaiSP: "Áo Trụ" },
      { maSP: "T-05", loaiSP: "Áo Trụ" },
      { maSP: "T-06", loaiSP: "Áo Trụ" },
    ],
    mauList: ["VAI-01 Trắng", "VAI-13 Đen CM 030", "VAI-33 Beige", "VAI-17 Cà phê"],
  },
  {
    cumTen: "Cụm 03",
    maList: [
      { maSP: "T-07", loaiSP: "Áo Trụ" },
      { maSP: "T-08", loaiSP: "Áo Trụ" },
      { maSP: "T-09", loaiSP: "Áo Trụ" },
    ],
    mauList: ["VAI-01 Trắng", "VAI-13 Đen CM 030", "VAI-25 Xám nhạt 81", "VAI-16 Xanh đá 08"],
  },
  {
    cumTen: "Cụm 04",
    maList: [
      { maSP: "T-10", loaiSP: "Áo Trụ" },
      { maSP: "T-11", loaiSP: "Áo Trụ" },
      { maSP: "T-12", loaiSP: "Áo Trụ" },
    ],
    mauList: ["VAI-01 Trắng", "VAI-12 Xanh đen CM", "VAI-22 Bò 068", "VAI-04 Gừng 040"],
  },
  {
    cumTen: "Cụm 05",
    maList: [
      { maSP: "T-13", loaiSP: "Áo Trụ" },
      { maSP: "T-14", loaiSP: "Áo Trụ" },
      { maSP: "T-15", loaiSP: "Áo Trụ" },
    ],
    mauList: ["VAI-01 Trắng", "VAI-12 Xanh đen CM", "VAI-02 Xám trắng", "VAI-08 Rêu"],
  },
];

export function buildPresetRowsT01ToT15(startThuTu: number): Array<Omit<KeHoach30NgayItem, "id" | "createdAt" | "updatedAt">> {
  const rows: Array<Omit<KeHoach30NgayItem, "id" | "createdAt" | "updatedAt">> = [];
  let thuTu = startThuTu;

  for (const cum of PRESET_5_CUM_AO_TRU_T01_T15) {
    for (const ma of cum.maList) {
      for (const mau of cum.mauList) {
        const cleanMau = mau.replace(/^VAI-\d+\s+/i, "").trim();
        rows.push({
          thuTu: thuTu++,
          maSP: ma.maSP,
          loaiSP: ma.loaiSP,
          mauChinh: mau,
          hinhAnh: "",
          mauAo: mau,
          mauQuan: "",
          mauBoCo: `Bo Cổ Trơn - ${cleanMau.toUpperCase()}`,
          giaiDoan: 1,
          trangThai: "chinh_thuc",
          slKeHoach: 95,
          dmVaiChinh: 0.21,
          dmBoCo: 0,
          hoaHutCat: 5,
          hoaHutNhuom: 8,
          slBoCo: 100,
          lungThun: "",
          dayKeo: "",
          nut: `Nút - ${cleanMau.toUpperCase()}`,
          baoBi: "Bao bì + Giấy",
          nhan: "",
          theBai: "Thẻ bài",
          ngayBatDau: "",
          ngayKetThuc: "",
          ghiChu: `${cum.cumTen} · 1 bàn cắt 3 mã × 4 màu`,
        });
      }
    }
  }

  return rows;
}
