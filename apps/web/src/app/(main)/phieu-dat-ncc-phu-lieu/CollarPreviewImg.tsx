"use client";

import { useEffect, useState } from "react";
import { cropCollarDataUrlFromUrl } from "@/lib/collar-crop-engine";

interface CollarPreviewImgProps {
  garmentUrl?: string;
  fallbackCollarUrl?: string;
  alt: string;
  className?: string;
  preferCroppedCollar?: boolean;
}

/**
 * Hiển thị ảnh Bo cổ cắt trực tiếp từ vùng cổ của ảnh áo mẫu thật
 * (với CSS collar-zoom tức thì trong khi chờ Canvas CORS cắt ảnh sắc nét).
 */
export function CollarPreviewImg({
  garmentUrl = "",
  fallbackCollarUrl = "",
  alt,
  className = "h-full w-full object-contain",
  preferCroppedCollar = true,
}: CollarPreviewImgProps) {
  const [croppedDataUrl, setCroppedDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setCroppedDataUrl(null);
    if (!preferCroppedCollar || !garmentUrl) return () => { active = false; };

    void cropCollarDataUrlFromUrl(garmentUrl).then((res) => {
      if (active && res) setCroppedDataUrl(res);
    });

    return () => {
      active = false;
    };
  }, [garmentUrl, preferCroppedCollar]);

  if (preferCroppedCollar && croppedDataUrl) {
    return <img src={croppedDataUrl} alt={alt} className={className} />;
  }

  if (preferCroppedCollar && garmentUrl) {
    return (
      <div className="h-full w-full overflow-hidden flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <img
          src={garmentUrl}
          alt={alt}
          className="h-full w-full object-cover"
          style={{ transform: "scale(2.7)", transformOrigin: "47% 25%" }}
        />
      </div>
    );
  }

  if (fallbackCollarUrl) {
    return <img src={fallbackCollarUrl} alt={alt} className={className} />;
  }

  return null;
}
