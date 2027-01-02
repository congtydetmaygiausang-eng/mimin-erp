/**
 * Tiện ích nhận diện vùng cổ áo và cắt trực tiếp ảnh Bo cổ / cổ phối
 * từ ảnh áo mẫu thực tế (trên trình duyệt qua Canvas CORS hoặc fallback CSS zoom).
 */

export interface CollarCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  centerXRatio: number;
  topYRatio: number;
}

export interface NeckRegionAnalysis {
  centerXRatio: number;
  topYRatio: number;
  collarWidthRatio: number;
  confidence: "high" | "fallback";
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Quét vùng trung tâm phía trên của ảnh áo (x: 34%..66%, y: 15%..38%) để tìm
 * vị trí nhãn cổ / khoét cổ áo, giúp căn chính xác tâm cổ áo dù áo đặt hơi lệch.
 */
export function analyzeShirtCollarRegionFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): NeckRegionAnalysis {
  if (!rgba || width < 16 || height < 16 || rgba.length < width * height * 4) {
    return { centerXRatio: 0.48, topYRatio: 0.16, collarWidthRatio: 0.35, confidence: "fallback" };
  }

  const xMin = Math.floor(width * 0.34);
  const xMax = Math.ceil(width * 0.66);
  const yMin = Math.floor(height * 0.16);
  const yMax = Math.ceil(height * 0.38);

  // Đo độ sáng trung bình vùng xung quanh nhãn cổ để nhận biết áo sáng hay áo tối
  let lumSum = 0;
  let lumCount = 0;
  for (let y = yMin; y < yMax; y += 2) {
    for (let x = xMin; x < xMax; x += 2) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a < 30) continue;
      const lum = (rgba[idx] * 299 + rgba[idx + 1] * 587 + rgba[idx + 2] * 114) / 1000;
      lumSum += lum;
      lumCount++;
    }
  }

  if (lumCount === 0) {
    return { centerXRatio: 0.48, topYRatio: 0.16, collarWidthRatio: 0.35, confidence: "fallback" };
  }

  const meanLum = lumSum / lumCount;
  const isLightRegion = meanLum >= 120;

  // Tìm cụm pixel nhãn cổ tương phản (nhãn tối trên áo sáng, hoặc chữ/viền sáng trên áo tối)
  let weightSum = 0;
  let sumX = 0;
  let sumY = 0;
  let minTagY = yMax;
  let maxTagY = yMin;
  let hitCount = 0;

  for (let y = yMin; y < yMax; y++) {
    for (let x = xMin; x < xMax; x++) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a < 30) continue;
      const lum = (rgba[idx] * 299 + rgba[idx + 1] * 587 + rgba[idx + 2] * 114) / 1000;
      const delta = isLightRegion ? meanLum - lum : lum - meanLum;
      if (delta > 52) {
        const w = delta - 52;
        weightSum += w;
        sumX += x * w;
        sumY += y * w;
        if (y < minTagY) minTagY = y;
        if (y > maxTagY) maxTagY = y;
        hitCount++;
      }
    }
  }

  const roiArea = (xMax - xMin) * (yMax - yMin);
  if (hitCount >= Math.max(12, roiArea * 0.015) && hitCount <= roiArea * 0.45 && weightSum > 0) {
    const cxRatio = clamp(sumX / weightSum / width, 0.34, 0.66);
    const tagCenterYRatio = sumY / weightSum / height;
    const tagTopRatio = minTagY / height;
    // Đỉnh cổ áo luôn nằm phía trên nhãn cổ một khoảng ~8-11% chiều cao ảnh
    const topYRatio = clamp(Math.min(tagTopRatio - 0.075, tagCenterYRatio - 0.115), 0.08, 0.30);
    return {
      centerXRatio: Number(cxRatio.toFixed(4)),
      topYRatio: Number(topYRatio.toFixed(4)),
      collarWidthRatio: 0.36,
      confidence: "high",
    };
  }

  return {
    centerXRatio: 0.48,
    topYRatio: 0.16,
    collarWidthRatio: 0.36,
    confidence: "fallback",
  };
}

/**
 * Tính khung hình chữ nhật cắt sát cổ áo (tỷ lệ ~5:4 vừa đẹp khung xem Bo cổ).
 */
export function computeCollarCropRect(
  width: number,
  height: number,
  analysis?: Partial<NeckRegionAnalysis>
): CollarCropRect {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const cxRatio = clamp(analysis?.centerXRatio ?? 0.48, 0.28, 0.72);
  const topRatio = clamp(analysis?.topYRatio ?? 0.16, 0.06, 0.38);
  const colWRatio = clamp(analysis?.collarWidthRatio ?? 0.36, 0.28, 0.56);

  const sw = Math.min(safeW, Math.max(64, Math.round(safeW * colWRatio)));
  const sh = Math.min(safeH, Math.max(52, Math.round(sw * 0.80)));

  const sx = clamp(Math.round(safeW * cxRatio - sw / 2), 0, Math.max(0, safeW - sw));
  const sy = clamp(Math.round(safeH * topRatio), 0, Math.max(0, safeH - sh));

  return {
    sx,
    sy,
    sw,
    sh,
    centerXRatio: cxRatio,
    topYRatio: topRatio,
  };
}

const collarCropCache = new Map<string, Promise<string | null>>();

function loadImageWithCors(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = url;
  });
}

/**
 * Tải ảnh áo mẫu trên trình duyệt và cắt phần cổ áo thành dataUrl JPEG sắc nét.
 * Tự động cache kết quả theo URL; trả về null nếu ảnh bị chặn CORS.
 */
export function cropCollarDataUrlFromUrl(garmentUrl: string): Promise<string | null> {
  const cleanUrl = String(garmentUrl || "").trim();
  if (!cleanUrl || typeof document === "undefined") return Promise.resolve(null);

  const cached = collarCropCache.get(cleanUrl);
  if (cached) return cached;

  const task = (async (): Promise<string | null> => {
    try {
      const img = await loadImageWithCors(cleanUrl);
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) return null;

      // Bước 1: phân tích pixel trên bản thu nhỏ 240px để tìm chính xác tâm nhãn cổ
      const sampleW = Math.min(240, natW);
      const sampleH = Math.max(16, Math.round((natH / natW) * sampleW));
      const probeCanvas = document.createElement("canvas");
      probeCanvas.width = sampleW;
      probeCanvas.height = sampleH;
      const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
      if (!probeCtx) return null;
      probeCtx.drawImage(img, 0, 0, sampleW, sampleH);

      let analysis: NeckRegionAnalysis;
      try {
        const imgData = probeCtx.getImageData(0, 0, sampleW, sampleH);
        analysis = analyzeShirtCollarRegionFromRgba(imgData.data, sampleW, sampleH);
      } catch {
        // Bị chặn CORS đọc pixel
        return null;
      }

      // Bước 2: cắt từ ảnh gốc độ phân giải cao
      const rect = computeCollarCropRect(natW, natH, analysis);
      const outW = Math.min(720, Math.max(320, rect.sw));
      const outH = Math.max(240, Math.round((rect.sh / rect.sw) * outW));
      const outCanvas = document.createElement("canvas");
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext("2d");
      if (!outCtx) return null;
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = "high";
      outCtx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, outW, outH);

      return outCanvas.toDataURL("image/jpeg", 0.92);
    } catch {
      return null;
    }
  })();

  collarCropCache.set(cleanUrl, task);
  return task;
}
