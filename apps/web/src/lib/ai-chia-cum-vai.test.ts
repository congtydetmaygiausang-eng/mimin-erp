import assert from "node:assert/strict";
import test from "node:test";
import type { KhoVai } from "./data/real-data";
import { runAiChiaCumVai } from "./ai-chia-cum-vai";

function makeVai(maVT: string, tenVT: string, mauSac: string, soCay: number): KhoVai {
  return {
    maVT,
    tenVT,
    loai: "Vải",
    dvt: "kg",
    donGia: 75000,
    tonKho: soCay * 20,
    tonToiThieu: 0,
    kho: "Kho vải",
    mauSac,
    ghiChu: "Vải chính",
    soCayNhap: soCay,
    tonCay: soCay,
  };
}

const SAMPLE_INVENTORY: KhoVai[] = [
  makeVai("V-TRANG", "TRẮNG 003", "Trắng", 12),
  makeVai("V-XAMCHI035", "XÁM CHÌ 035", "Xám chì", 10),
  makeVai("V-DENCM", "ĐEN CM 030", "Đen CM", 9),
  makeVai("V-XANHDENCM", "XANH ĐEN CM", "Xanh đen CM", 9),
  makeVai("V-NAU11", "NÂU 11", "Nâu 11", 8),
  makeVai("V-BO068", "BÒ 068", "Bò", 7),
  makeVai("V-KEM3", "KEM 3", "Kem", 7),
  makeVai("V-DO112", "ĐỎ 112", "Đỏ", 6),
  // Các mã mặc định loại trừ
  makeVai("V-DENTHUONG", "ĐEN THƯỜNG", "Đen thường", 20),
  makeVai("V-XANHDENTHUONG", "XANH ĐEN THƯỜNG", "Xanh đen thường", 20),
  makeVai("V-TRANGIN", "TRẮNG IN", "Trắng in", 15),
];

test("Cụm Áo rời: 3 mã hàng × 4 màu × 1 cây = 12 cây/cụm, giữ màu bắt buộc và tôn trọng loại trừ + xung đột", () => {
  const snapshotBefore = JSON.stringify(SAMPLE_INVENTORY);
  const result = runAiChiaCumVai(SAMPLE_INVENTORY, {
    soCumAo: 1,
    soCumBo: 0,
    mauLoaiTru: ["Đen thường", "Xanh đen thường", "Trắng in"],
    mauBatBuoc: ["Trắng"],
    capMauXungDot: [["Đen CM", "Xanh đen CM"]],
  });

  // Đảm bảo dữ liệu gốc không bị mutate
  assert.equal(JSON.stringify(SAMPLE_INVENTORY), snapshotBefore);

  assert.equal(result.cumDeXuat.length, 1);
  const cum = result.cumDeXuat[0];
  assert.equal(cum.loaiCum, "AO_ROI");
  assert.equal(cum.maHangs.length, 3);
  assert.equal(cum.chiTietMau.length, 4);
  assert.equal(cum.tongCayCan, 12);

  // Luôn có Trắng
  assert.ok(cum.chiTietMau.some((m) => m.maVT === "V-TRANG"));
  // Không chứa mã bị loại trừ
  assert.ok(!cum.chiTietMau.some((m) => ["V-DENTHUONG", "V-XANHDENTHUONG", "V-TRANGIN"].includes(m.maVT)));
  // Không đi chung Đen CM và Xanh đen CM
  const hasDenCm = cum.chiTietMau.some((m) => m.maVT === "V-DENCM");
  const hasXanhDenCm = cum.chiTietMau.some((m) => m.maVT === "V-XANHDENCM");
  assert.ok(!(hasDenCm && hasXanhDenCm));

  // Kiểm tra bảng KHSX chuẩn Excel (12 dòng = 3 mã × 4 màu)
  assert.equal(result.bangKeHoachSanXuat.length, 12);
  assert.equal(result.bangKeHoachSanXuat[0].loaiSP, "Áo Trụ M");
  assert.equal(result.bangKeHoachSanXuat[0].slKeHoach, 95);
  assert.equal(result.bangKeHoachSanXuat[0].dmVaiChinhKgPerSp, 0.21);
  assert.equal(result.bangKeHoachSanXuat[0].slBoCo, 100);
});

test("Cụm Bộ trụ: Áo Trắng + Quần chỉ định (3+3) và 3 màu đồng bộ (6 cây/màu) = 24 cây/cụm", () => {
  const result = runAiChiaCumVai(SAMPLE_INVENTORY, {
    soCumAo: 0,
    soCumBo: 1,
    mauLoaiTru: ["Đen thường", "Xanh đen thường", "Trắng in"],
    capMauXungDot: [["Đen CM", "Xanh đen CM"]],
    mauQuanBoTru: ["Xám chì 035", "Đen CM 030", "Nâu 11"],
  });

  assert.equal(result.cumDeXuat.length, 1);
  const cumBo = result.cumDeXuat[0];
  assert.equal(cumBo.loaiCum, "BO_TRU");
  assert.equal(cumBo.maHangs.length, 3);
  assert.equal(cumBo.tongCayCan, 24);

  const aoTrang = cumBo.chiTietMau.find((m) => m.vaiTro === "AO");
  const quanPhoi = cumBo.chiTietMau.find((m) => m.vaiTro === "QUAN");
  const dongMau = cumBo.chiTietMau.filter((m) => m.vaiTro === "CHINH");

  assert.equal(aoTrang?.maVT, "V-TRANG");
  assert.equal(aoTrang?.soCayCan, 3);
  assert.equal(quanPhoi?.soCayCan, 3);
  assert.equal(dongMau.length, 3);
  for (const item of dongMau) {
    assert.equal(item.soCayCan, 6);
  }

  // Kiểm tra bảng KHSX chuẩn Excel cho Bộ Trụ (12 dòng = 3 mã × 4 màu)
  assert.equal(result.bangKeHoachSanXuat.length, 12);
  assert.equal(result.bangKeHoachSanXuat[0].loaiSP, "Bộ Trụ");
  assert.equal(result.bangKeHoachSanXuat[0].slKeHoach, 114);
  assert.equal(result.bangKeHoachSanXuat[0].dmVaiChinhKgPerSp, 0.35);
  assert.equal(result.bangKeHoachSanXuat[0].soCayVaiChinh, 2);
  assert.equal(result.bangKeHoachSanXuat[0].slBoCo, 120);
});

test("Thiếu tồn kho: phát hiện đúng số cây thiếu và sinh gợi ý nhuộm bù", () => {
  const lowInventory: KhoVai[] = [
    makeVai("V-TRANG", "TRẮNG 003", "Trắng", 2), // Thiếu 1 cây cho cụm 3 mã
    makeVai("V-XAMCHI035", "XÁM CHÌ 035", "Xám chì", 4),
    makeVai("V-BO068", "BÒ 068", "Bò", 4),
    makeVai("V-KEM3", "KEM 3", "Kem", 4),
  ];

  const result = runAiChiaCumVai(lowInventory, {
    soCumAo: 1,
    soCumBo: 0,
    mauLoaiTru: [],
    mauBatBuoc: ["Trắng"],
    capMauXungDot: [],
  });

  assert.equal(result.tomTat.tongCayThieu, 1);
  assert.equal(result.goiYNhuomBu.length, 1);
  assert.equal(result.goiYNhuomBu[0].maVT, "V-TRANG");
  assert.equal(result.goiYNhuomBu[0].canNhuomThemCay, 1);
  assert.equal(result.goiYNhuomBu[0].canNhuomThemKg, 20);
});
