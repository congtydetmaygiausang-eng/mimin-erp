import test from "node:test";
import assert from "node:assert/strict";
import {
  getFabricSwatchImage,
  isMismatchedLegacySwatch,
  SWATCH_IMAGES,
} from "./fabric-swatches";

test("getFabricSwatchImage prioritizes actual color name for VAI-31 Xanh Lá and VAI-33 Begi", () => {
  assert.equal(getFabricSwatchImage("Xanh Lá", "VAI-31"), SWATCH_IMAGES.VAI_XANH_LA);
  assert.equal(getFabricSwatchImage("Begi", "VAI-33"), SWATCH_IMAGES.VAI_BEGI);

  // Standard 111 / 114 swatches still resolve accurately when color matches or is generic
  assert.equal(getFabricSwatchImage("XÁM XANH 111", "VAI-31"), SWATCH_IMAGES.VAI_31_XAM_XANH_111);
  assert.equal(getFabricSwatchImage("ĐẬU XANH 114", "VAI-33"), SWATCH_IMAGES.VAI_33_DAU_XANH_114);
  assert.equal(getFabricSwatchImage("", "VAI-31"), SWATCH_IMAGES.VAI_31_XAM_XANH_111);
  assert.equal(getFabricSwatchImage("ĐẬU (BEIGE SW7036)", "VAI-05"), SWATCH_IMAGES.VAI_05_DAU_BEIGE_7036);
  assert.equal(getFabricSwatchImage("XÁM GHI", "VAI-35"), SWATCH_IMAGES.VAI_35_XAM_GHI);
  assert.equal(getFabricSwatchImage("", "VAI-35"), SWATCH_IMAGES.VAI_35_XAM_GHI);
});

test("isMismatchedLegacySwatch flags stale VAI-31/33/35 default swatches without overriding custom uploads", () => {
  assert.equal(
    isMismatchedLegacySwatch(SWATCH_IMAGES.VAI_31_XAM_XANH_111, "Xanh Lá", "VAI-31"),
    true
  );
  assert.equal(
    isMismatchedLegacySwatch(SWATCH_IMAGES.VAI_33_DAU_XANH_114, "Begi", "VAI-33"),
    true
  );
  assert.equal(
    isMismatchedLegacySwatch(
      "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-01.jpg",
      "XÁM GHI",
      "VAI-35"
    ),
    true
  );
  assert.equal(
    isMismatchedLegacySwatch(
      "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-VAI-31_custom.jpg",
      "Xanh Lá",
      "VAI-31"
    ),
    false
  );
});
