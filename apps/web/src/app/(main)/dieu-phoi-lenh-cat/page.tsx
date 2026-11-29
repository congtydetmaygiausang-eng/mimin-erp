"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import ImageLightbox from "@/components/ui/ImageLightbox";

import { KeHoachSXTongHopView } from "../ke-hoach-san-xuat/components/KeHoachSXTongHopView";

export default function DieuPhoiLenhCatPage() {
  const router = useRouter();
  const { dsLenhCat } = useLenhCat();
  const [zoomImg, setZoomImg] = useState<{ url: string; alt?: string; badge?: string } | null>(null);

  const handleViewLenhCat = (lenhCatId: string) => {
    localStorage.setItem("mimin_edit_lenh_cat_id", lenhCatId);
    router.push("/lenh-cat");
  };

  return (
    <div className="space-y-4 animate-fade-in w-full max-w-full overflow-x-hidden">
      <KeHoachSXTongHopView
        dsLenhCat={dsLenhCat}
        onZoomImg={(url) => setZoomImg({ url })}
        onViewLenhCat={handleViewLenhCat}
      />

      {zoomImg && (
        <ImageLightbox
          src={zoomImg.url}
          alt={zoomImg.alt}
          badge={zoomImg.badge}
          onClose={() => setZoomImg(null)}
        />
      )}
    </div>
  );
}
