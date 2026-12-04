import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isInTheuStageEntry, parseInTheuLogoUrl, resolveInTheuCellState } from "./in-theu-display";

describe("in-theu-display", () => {
  it("returns 'none' -> 'Không có in / thêu' when order has no in/thêu/dập stage and no logo", () => {
    const state = resolveInTheuCellState({
      phanCong: [
        { id: "cat", tenCongDoan: "Cắt", loaiNguoi: "noi_bo", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 1400, soLuong: 600, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRU-006", nguoiTen: "Cô Cúc", donGia: 15000, soLuong: 600, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      ],
      hinhMauInTheu: "",
      fileGocInTheu: "",
      ghiChuInTheu: "",
    });
    assert.deepEqual(state, {
      status: "none",
      logoUrl: "",
      stageLabel: "Không có in / thêu",
    });
  });

  it("returns 'has_logo' when hinhMauInTheu contains URL or JSON payload", () => {
    const stateUrl = resolveInTheuCellState({
      phanCong: [],
      hinhMauInTheu: "https://example.com/logo.png",
    });
    assert.equal(stateUrl.status, "has_logo");
    assert.equal(stateUrl.logoUrl, "https://example.com/logo.png");

    const stateJson = resolveInTheuCellState({
      phanCong: [{ id: "in_theu_ao", tenCongDoan: "Thêu Áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-IN-002", nguoiTen: "Chị Hạnh", donGia: 2000, soLuong: 100, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" }],
      hinhMauInTheu: JSON.stringify({ name: "logo.png", url: "data:image/png;base64,abc" }),
    });
    assert.equal(stateJson.status, "has_logo");
    assert.equal(stateJson.logoUrl, "data:image/png;base64,abc");
    assert.equal(stateJson.stageLabel, "Thêu Áo");
  });

  it("returns 'missing_logo' when order has In/Thêu/Dập stage but no uploaded image yet", () => {
    const state = resolveInTheuCellState({
      phanCong: [{ id: "in_theu", tenCongDoan: "Dập nổi", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-IN-001", nguoiTen: "Bảo Ngân", donGia: 1500, soLuong: 200, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" }],
      hinhMauInTheu: "",
    });
    assert.equal(state.status, "missing_logo");
    assert.equal(state.stageLabel, "Dập nổi");
  });

  it("does not misclassify 'Định hình' as an In/Thêu stage", () => {
    assert.equal(isInTheuStageEntry({ id: "ui", tenCongDoan: "Ủi định hình" }), false);
    assert.equal(isInTheuStageEntry({ id: "custom", tenCongDoan: "In Áo" }), true);
    assert.equal(parseInTheuLogoUrl(""), "");
  });
});
