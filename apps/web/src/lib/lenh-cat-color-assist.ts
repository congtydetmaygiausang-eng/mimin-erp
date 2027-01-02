import type { BoCoSocSpec, MauVai } from "./data/lenh-cat-store";
import type { KhoVai } from "./data/real-data";
import type { DetectedCollarStripeResult } from "./garment-photo-analyzer";
import { applySelectedFabricToMau, resolveFabricColorForSku } from "./lenh-cat-stage-sync";

export interface ApplyDetectedFabricResult {
  applied: boolean;
  reason: "applied" | "same_fabric" | "existing_fabric_kept" | "collar_stripe_updated";
  nextMau: MauVai;
  addedTrimColors: string[];
  collarStripeUpdated: boolean;
}

function dedupeContrastTrimColors(
  suggestedTrims: string[],
  mainFabricColor: string,
  allowedColorNames?: Set<string>
): string[] {
  const mainNorm = mainFabricColor.trim().toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of suggestedTrims) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (key === mainNorm || seen.has(key)) continue;
    if (allowedColorNames && !allowedColorNames.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.slice(0, 2);
}

/**
 * Áp dụng mã vải vừa nhận diện từ ảnh vào thẻ màu một cách an toàn:
 * - Không ghi đè khi thẻ đã có mã vải khác mà `allowOverwriteExisting` = false (giữ nguyên dữ liệu đang chỉnh sửa).
 * - Tái sử dụng `applySelectedFabricToMau` để đồng bộ `ten`, `maSKU`, `maVai`/`maVaiQuan`, `donGiaVai`/`donGiaVaiQuan`.
 * - Chỉ gợi ý thêm `mauPhoi`/`mauPhoiQuan` khi đang trống.
 */
export function applyDetectedFabricToMauSafe(params: {
  mauHienTai: MauVai;
  vai: Pick<KhoVai, "maVT" | "donGia" | "mauSac" | "mauChuan" | "tenChuan" | "tenVT">;
  phan: "ao" | "quan";
  suggestedTrimColors?: string[];
  allowedColorNames?: string[];
  allowOverwriteExisting?: boolean;
  detectedCollarSpec?: DetectedCollarStripeResult;
  allowCollarStripeUpdate?: boolean;
}): ApplyDetectedFabricResult {
  const {
    mauHienTai,
    vai,
    phan,
    suggestedTrimColors = [],
    allowedColorNames,
    allowOverwriteExisting = true,
    detectedCollarSpec,
    allowCollarStripeUpdate = false,
  } = params;

  const buildCollarPatch = (baseMau: MauVai, fallbackMainColor: string): { next: MauVai; updated: boolean } => {
    if (
      phan !== "ao" ||
      !allowCollarStripeUpdate ||
      !detectedCollarSpec ||
      !detectedCollarSpec.coSoc ||
      !detectedCollarSpec.mauSoc
    ) {
      return { next: baseMau, updated: false };
    }
    const nextSpec: BoCoSocSpec = {
      coSoc: true,
      kieuBo:
        detectedCollarSpec.kieuBo === "Bo cổ + Bo tay sọc"
          ? "Bo cổ + Bo tay sọc"
          : "Bo cổ sọc",
      mauNen: (detectedCollarSpec.mauNen || fallbackMainColor || baseMau.ten || "").trim(),
      soSoc: detectedCollarSpec.soSoc || "1 sọc",
      mauSoc: detectedCollarSpec.mauSoc.trim(),
      mauNenHex: detectedCollarSpec.mauNenHex,
      mauSocHex: detectedCollarSpec.mauSocHex,
      tuDongNhanDien: true,
    };
    const nextBoTheoMau =
      !baseMau.boCoTheoMau || baseMau.boCoTheoMau === "boSoc"
        ? ("boSoc" as const)
        : baseMau.boCoTheoMau;
    const currentPhoi = baseMau.mauPhoi || [];
    const shouldAddSocToPhoi =
      currentPhoi.length === 0 &&
      nextSpec.mauSoc.toLowerCase() !== (fallbackMainColor || "").trim().toLowerCase();
    return {
      next: {
        ...baseMau,
        boCoSoc: nextSpec,
        boCoTheoMau: nextBoTheoMau,
        ...(shouldAddSocToPhoi ? { mauPhoi: [nextSpec.mauSoc] } : {}),
      },
      updated: true,
    };
  };

  const currentMaVai = (phan === "quan" ? mauHienTai.maVaiQuan : mauHienTai.maVai) || "";
  if (currentMaVai && currentMaVai !== vai.maVT && !allowOverwriteExisting) {
    const collarPatched = buildCollarPatch(
      mauHienTai,
      mauHienTai.ten || resolveFabricColorForSku(vai)
    );
    return {
      applied: collarPatched.updated,
      reason: collarPatched.updated ? "collar_stripe_updated" : "existing_fabric_kept",
      nextMau: collarPatched.next,
      addedTrimColors: [],
      collarStripeUpdated: collarPatched.updated,
    };
  }

  let updated = applySelectedFabricToMau(mauHienTai, vai, phan);
  const existingTrims = phan === "quan" ? mauHienTai.mauPhoiQuan || [] : mauHienTai.mauPhoi || [];
  const mainColor = resolveFabricColorForSku(vai);
  const allowedSet =
    allowedColorNames && allowedColorNames.length > 0
      ? new Set(allowedColorNames.map((c) => c.trim().toLowerCase()).filter(Boolean))
      : undefined;

  const addedTrimColors =
    existingTrims.length === 0
      ? dedupeContrastTrimColors(suggestedTrimColors, mainColor, allowedSet)
      : [];

  if (addedTrimColors.length > 0) {
    updated =
      phan === "quan"
        ? { ...updated, mauPhoiQuan: addedTrimColors }
        : { ...updated, mauPhoi: addedTrimColors };
  }

  const collarPatched = buildCollarPatch(updated, mainColor);
  updated = collarPatched.next;

  return {
    applied: true,
    reason: currentMaVai === vai.maVT ? "same_fabric" : "applied",
    nextMau: updated,
    addedTrimColors,
    collarStripeUpdated: collarPatched.updated,
  };
}

function extensionFromMime(mimeType: string): string {
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("gif")) return "gif";
  return "png";
}

function dataUrlToImageFile(dataUrl: string, namePrefix = "zalo-clipboard"): File | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!match || typeof atob !== "function") return null;
  try {
    const mime = match[1];
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const ext = extensionFromMime(mime);
    return new File([bytes], `${namePrefix}-${Date.now()}.${ext}`, { type: mime });
  } catch {
    return null;
  }
}

function extractImageDataUrlFromHtml(html: string): string | null {
  const match = /<img[^>]+src=["'](data:image\/[^"']+)["']/i.exec(html);
  return match ? match[1] : null;
}

/**
 * Đọc ảnh trực tiếp từ ClipboardEvent (`Ctrl+V`) khi người dùng vừa sao chép ảnh từ Zalo/trình duyệt.
 */
export function readImageFileFromClipboardData(clipboardData: DataTransfer | null | undefined): File | null {
  if (!clipboardData) return null;

  if (clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      const file = clipboardData.files[i];
      if (file && file.type.startsWith("image/")) {
        return file;
      }
    }
  }

  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          return file.name
            ? file
            : new File([file], `zalo-paste-${Date.now()}.${extensionFromMime(item.type)}`, {
                type: item.type,
              });
        }
      }
    }
  }

  const html = clipboardData.getData?.("text/html") || "";
  if (html) {
    const dataUrl = extractImageDataUrlFromHtml(html);
    if (dataUrl) return dataUrlToImageFile(dataUrl);
  }

  return null;
}

/**
 * Đọc ảnh trực tiếp từ Clipboard hệ thống khi bấm nút "Dán ảnh Zalo" (Clipboard API).
 */
export async function readImageFileFromNavigatorClipboard(): Promise<{
  file?: File;
  error?: string;
}> {
  if (
    typeof navigator === "undefined" ||
    !navigator.clipboard ||
    typeof navigator.clipboard.read !== "function"
  ) {
    return {
      error: "Trình duyệt chưa hỗ trợ nút dán nhanh. Anh rê chuột vào khung ảnh rồi nhấn Ctrl+V nhé.",
    };
  }

  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const imageType = item.types.find((t) => t.startsWith("image/"));
      if (imageType) {
        const blob = await item.getType(imageType);
        const ext = extensionFromMime(blob.type || imageType);
        return {
          file: new File([blob], `zalo-paste-${Date.now()}.${ext}`, {
            type: blob.type || imageType,
          }),
        };
      }
      if (item.types.includes("text/html")) {
        const htmlBlob = await item.getType("text/html");
        const html = await htmlBlob.text();
        const dataUrl = extractImageDataUrlFromHtml(html);
        if (dataUrl) {
          const file = dataUrlToImageFile(dataUrl);
          if (file) return { file };
        }
      }
    }
    return {
      error: "Clipboard hiện chưa có ảnh. Hãy bấm chuột phải vào ảnh bên Zalo → Sao chép hình ảnh rồi thử lại.",
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "NotAllowedError") {
      return {
        error: "Trình duyệt chưa cấp quyền đọc Clipboard. Anh bấm vào khung ảnh rồi nhấn Ctrl+V để dán trực tiếp nhé!",
      };
    }
    return {
      error: "Không đọc được ảnh từ Clipboard. Anh hãy rê chuột vào khung ảnh rồi nhấn Ctrl+V nhé.",
    };
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Không đọc được dữ liệu ảnh"));
    };
    reader.onerror = () => reject(new Error("Lỗi đọc file ảnh"));
    reader.readAsDataURL(file);
  });
}

export async function urlToReadableDataUrl(src: string): Promise<string> {
  if (!src) throw new Error("Chưa có ảnh để nhận diện màu");
  if (src.startsWith("data:image/") || src.startsWith("blob:")) return src;
  try {
    const res = await fetch(src, { mode: "cors" });
    if (!res.ok) return src;
    const blob = await res.blob();
    return await fileToDataUrl(
      new File([blob], "garment-photo.jpg", { type: blob.type || "image/jpeg" })
    );
  } catch {
    return src;
  }
}
