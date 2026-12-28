"use client";

import jsQR from "jsqr";

/**
 * Quét tìm chuỗi QR từ vùng pixel RGBA của HTMLCanvasElement hoặc ImageData.
 */
export function decodeQrFromCanvasContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): string | null {
  if (!width || !height) return null;
  const imgData = ctx.getImageData(0, 0, width, height);
  const found = jsQR(imgData.data, width, height, {
    inversionAttempts: "attemptBoth",
  });
  return found?.data || null;
}

/**
 * Giải mã QR đa lớp từ File / Blob / DataURL ảnh chụp phiếu (tối ưu riêng cho ảnh gửi qua Zalo:
 * nén, chụp nghiêng/xa, hoặc QR nằm ở góc trên bên phải của phiếu A4).
 */
export async function decodeQrFromImageSource(src: Blob | string): Promise<string | null> {
  if (typeof window === "undefined") return null;

  const objectUrl = typeof src === "string" ? src : URL.createObjectURL(src);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Không đọc được ảnh để quét QR."));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    const tryRegion = (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      targetMaxDim: number,
      contrastBoost: boolean
    ): string | null => {
      const scale = Math.min(2.5, targetMaxDim / Math.max(sw, sh));
      const dw = Math.max(120, Math.round(sw * scale));
      const dh = Math.max(120, Math.round(sh * scale));
      canvas.width = dw;
      canvas.height = dh;
      ctx.save();
      ctx.filter = contrastBoost ? "grayscale(1) contrast(1.65) brightness(1.05)" : "none";
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
      ctx.restore();
      return decodeQrFromCanvasContext(ctx, dw, dh);
    };

    // Pass 1: Toàn ảnh độ phân giải chuẩn
    const full = tryRegion(0, 0, natW, natH, 1400, false);
    if (full) return full;

    // Pass 2: Phóng to & tăng tương phản vùng góc trên bên phải (nơi đặt QR trên phiếu A4)
    const topRight = tryRegion(
      Math.floor(natW * 0.45),
      0,
      Math.ceil(natW * 0.55),
      Math.ceil(natH * 0.45),
      1400,
      true
    );
    if (topRight) return topRight;

    // Pass 3: Tăng tương phản toàn ảnh (ảnh tối/mờ)
    const fullBoost = tryRegion(0, 0, natW, natH, 1800, true);
    if (fullBoost) return fullBoost;

    // Pass 4: Fallback góc trên bên trái (khi điện thoại xoay ngang)
    const topLeft = tryRegion(0, 0, Math.ceil(natW * 0.55), Math.ceil(natH * 0.55), 1400, true);
    if (topLeft) return topLeft;

    return null;
  } finally {
    if (typeof src !== "string") {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
