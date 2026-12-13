import test from "node:test";
import assert from "node:assert/strict";
import type { LenhCat } from "./data/lenh-cat-store";
import { applyStageColorEntries } from "./stage-color-input";
import { computeStageColorEntryProgress, getStageCardSavedState } from "./stage-color-progress";

function makeBaseLc(): LenhCat {
  return {
    id: "LC-2026-0999",
    maSP: "TINA 15",
    tenSP: "BỘ TRÒN",
    loaiSP: "BoCoTron",
    tongSL: 300,
    tongSLThucTe: 300,
    trangThai: "DangCat",
    ngayTao: "2026-12-13",
    hanHoanThanh: "2026-12-20",
    dsMau: [
      {
        ten: "CÀ PHÊ",
        maVai: "VAI-17",
        slDuKien: 150,
        phanBoSize: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
        tyLeSizeChiTiet: {
          cat: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
        },
      },
      {
        ten: "XANH ĐEN CM",
        maVai: "VAI-18",
        slDuKien: 150,
        phanBoSize: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
        tyLeSizeChiTiet: {
          cat: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
        },
      },
    ],
    phanCong: [
      {
        id: "cat",
        tenCongDoan: "Cắt",
        trangThaiCD: "hoan_thanh",
        chiTietMau: [
          { mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0 },
          { mau: "XANH ĐEN CM", mauIdx: 1, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0 },
        ],
      },
      {
        id: "in_ao",
        tenCongDoan: "In / Thêu Áo",
        trangThaiCD: "dang_lam",
        chiTietMau: [],
      },
      {
        id: "may_quan",
        tenCongDoan: "May quần",
        trangThaiCD: "dang_lam",
        chiTietMau: [],
      },
      {
        id: "may_ao",
        tenCongDoan: "May áo",
        trangThaiCD: "cho_giao",
        chiTietMau: [],
      },
    ],
  } as unknown as LenhCat;
}

test("1. Khong bao ao Da nhap SL khi moi chi co du kien hoac auto-cascade chua luu", () => {
  const lc = makeBaseLc();
  const inTheuProgress = computeStageColorEntryProgress({ lc, stage: "in-theu" });
  assert.equal(inTheuProgress.status, "none");
  assert.equal(inTheuProgress.enteredColorsCount, 0);
  assert.equal(inTheuProgress.firstUnenteredIdx, 0);
  assert.equal(inTheuProgress.perColor[0].entered, false);
  assert.equal(inTheuProgress.perColor[1].entered, false);
});

test("2. Phan biet chinh xac nhap 1 phan (1/2 mau) va da nhap du (2/2 mau)", () => {
  const base = makeBaseLc();
  const afterColor0 = applyStageColorEntries(base, [
    {
      pcId: "in_ao",
      mauIdx: 0,
      data: {
        mau: "CÀ PHÊ",
        mauIdx: 0,
        soLuongNhan: 150,
        soLuongDat: 148,
        soLuongLoi: 2,
        sizes: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 48 }, { size: "3XL", sl: 50 }],
      },
    },
  ]).lc;

  const partial = computeStageColorEntryProgress({ lc: afterColor0, stage: "in-theu" });
  assert.equal(partial.status, "partial");
  assert.equal(partial.enteredColorsCount, 1);
  assert.equal(partial.totalColors, 2);
  assert.equal(partial.firstUnenteredIdx, 1);
  assert.equal(partial.perColor[0].entered, true);
  assert.equal(partial.perColor[0].totalDat, 148);
  assert.equal(partial.perColor[1].entered, false);

  const afterColor1 = applyStageColorEntries(afterColor0, [
    {
      pcId: "in_ao",
      mauIdx: 1,
      data: {
        mau: "XANH ĐEN CM",
        mauIdx: 1,
        soLuongNhan: 150,
        soLuongDat: 150,
        soLuongLoi: 0,
        sizes: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
      },
    },
  ]).lc;

  const complete = computeStageColorEntryProgress({ lc: afterColor1, stage: "in-theu" });
  assert.equal(complete.status, "complete");
  assert.equal(complete.enteredColorsCount, 2);
  assert.equal(complete.firstUnenteredIdx, -1);
});

test("3. Hang Bo o To May theo doi dung ve dang san sang va ve da luu mot phan", () => {
  const base = makeBaseLc();
  // in_ao chưa xong nên may_ao chưa sẵn sàng; may_quan thì sẵn sàng
  const withMayQuan = applyStageColorEntries(base, [
    {
      pcId: "may_quan",
      mauIdx: 0,
      data: { mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0 },
    },
    {
      pcId: "may_quan",
      mauIdx: 1,
      data: { mau: "XANH ĐEN CM", mauIdx: 1, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0 },
    },
  ]).lc;

  const onlyQuanReady = computeStageColorEntryProgress({ lc: withMayQuan, stage: "may" });
  assert.equal(onlyQuanReady.status, "complete");
  assert.equal(onlyQuanReady.enteredColorsCount, 2);

  // Khi in_ao xong -> cả may_quan và may_ao đều sẵn sàng -> màu chưa nhập may_ao báo partial (1/2 vế)
  const bothReadyLc: LenhCat = {
    ...withMayQuan,
    phanCong: withMayQuan.phanCong!.map((pc) =>
      pc.id === "in_ao" ? { ...pc, trangThaiCD: "hoan_thanh" } : pc
    ),
  };
  const waitingMayAo = computeStageColorEntryProgress({ lc: bothReadyLc, stage: "may" });
  assert.equal(waitingMayAo.status, "partial");
  assert.equal(waitingMayAo.enteredColorsCount, 0);
  assert.equal(waitingMayAo.partialColorsCount, 2);
  assert.equal(waitingMayAo.perColor[0].partial, true);
  assert.equal(waitingMayAo.perColor[0].savedStageCount, 1);
  assert.equal(waitingMayAo.perColor[0].expectedStageCount, 2);
});

test("4. QC phan biet so lieu To May giao (cho QC) vs da duoc QC luu/hoan thanh", () => {
  const base = makeBaseLc();
  const qcLc: LenhCat = {
    ...base,
    phanCong: [
      {
        id: "may_ao",
        tenCongDoan: "May áo",
        trangThaiCD: "cho_qc",
        chiTietMau: [
          { mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0 },
        ],
      } as any,
      {
        id: "may_quan",
        tenCongDoan: "May quần",
        trangThaiCD: "hoan_thanh",
        chiTietMau: [
          { mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0 },
        ],
      } as any,
    ],
  };

  // Trước khi QC bấm lưu trên màn QC: may_quan đã hoàn thành, may_ao mới từ Tổ May giao (chưa qcSaved)
  const beforeQcSave = getStageCardSavedState({
    pc: qcLc.phanCong![0],
    mau: qcLc.dsMau![0],
    mauIdx: 0,
    tenMau: "CÀ PHÊ",
    isQcMode: true,
  });
  assert.equal(beforeQcSave.saved, false);
  assert.equal(beforeQcSave.fromPrevStageOnly, true);

  const qcProgressBefore = computeStageColorEntryProgress({ lc: qcLc, stage: "qc" });
  assert.equal(qcProgressBefore.perColor[0].entered, false);
  assert.equal(qcProgressBefore.perColor[0].partial, true);

  // Sau khi QC bấm lưu với qcSaved: true
  const afterQcSaveLc = applyStageColorEntries(qcLc, [
    {
      pcId: "may_ao",
      mauIdx: 0,
      data: {
        mau: "CÀ PHÊ",
        mauIdx: 0,
        soLuongNhan: 150,
        soLuongDat: 150,
        soLuongLoi: 0,
        qcSaved: true,
      },
    },
  ]).lc;

  const afterQcSave = getStageCardSavedState({
    pc: afterQcSaveLc.phanCong![0],
    mau: afterQcSaveLc.dsMau![0],
    mauIdx: 0,
    tenMau: "CÀ PHÊ",
    isQcMode: true,
  });
  assert.equal(afterQcSave.saved, true);
  assert.equal(afterQcSave.fromPrevStageOnly, false);

  const qcProgressAfter = computeStageColorEntryProgress({ lc: afterQcSaveLc, stage: "qc" });
  assert.equal(qcProgressAfter.perColor[0].entered, true);
});

test("5. Khau Cat voi chiTietMau = 0 (Ban nhap chua cat) khong bao ao Da nhap (x/x)", () => {
  const base = makeBaseLc();
  const zeroCutDraft: LenhCat = {
    ...base,
    trangThai: "Nhap",
    tongSLThucTe: 0,
    dsMau: base.dsMau.map((m) => ({ ...m, slThucTe: 0, tyLeSizeChiTiet: undefined })),
    phanCong: [
      {
        id: "cat",
        tenCongDoan: "Cắt",
        trangThaiCD: "cho_giao",
        chiTietMau: [
          { mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 0, soLuongDat: 0, soLuongLoi: 0 },
          { mau: "XANH ĐEN CM", mauIdx: 1, soLuongNhan: 0, soLuongDat: 0, soLuongLoi: 0 },
        ],
      } as any,
    ],
  };

  const catProgress = computeStageColorEntryProgress({ lc: zeroCutDraft, stage: "lenh-cat" });
  assert.equal(catProgress.status, "none");
  assert.equal(catProgress.enteredColorsCount, 0);
});
