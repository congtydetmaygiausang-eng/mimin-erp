"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { useLenhCat, type LenhCat, type MauVai } from "./data/lenh-cat-store";
import { applyStageColorEntries, type StageColorEntry } from "./stage-color-input";
import { computeToCatMetrics } from "./to-cat-logic";
import { productionStageRank } from "./production-stage-order";
import { normalizeBoUiPhanCong } from "./bo-delivery-status";

export interface StageColorSelection {
  lc: LenhCat;
  mau: MauVai;
  mauIdx?: number;
}

function resolveMauIdx(lc: LenhCat, mau: MauVai, mauIdx?: number): number | undefined {
  if (typeof mauIdx === "number" && mauIdx >= 0 && mauIdx < (lc.dsMau?.length || 0)) {
    return mauIdx;
  }
  const byRef = lc.dsMau?.indexOf(mau) ?? -1;
  if (byRef >= 0) return byRef;
  const byName = lc.dsMau?.findIndex(m => m.ten === mau.ten) ?? -1;
  return byName >= 0 ? byName : undefined;
}

export function useStageColorInput() {
  const [selection, setSelectionState] = useState<StageColorSelection | null>(null);
  const pendingSaveChainRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const { dsLenhCat, suaLenhCat } = useLenhCat();
  const { user } = useSession();

  const setSelectedMau = (
    next: StageColorSelection | null | ((prev: StageColorSelection | null) => StageColorSelection | null)
  ) => {
    setSelectionState(prev => {
      const resolved = typeof next === "function" ? next(prev) : next;
      if (!resolved) return null;
      const idx = resolveMauIdx(resolved.lc, resolved.mau, resolved.mauIdx);
      return {
        ...resolved,
        mauIdx: idx,
        mau: (typeof idx === "number" ? resolved.lc.dsMau?.[idx] : undefined) || resolved.mau,
      };
    });
  };

  const liveLC = selection && (dsLenhCat.find(lc => lc.id === selection.lc.id) || selection.lc);
  const selectedMau = selection && liveLC ? {
    lc: liveLC,
    mauIdx: resolveMauIdx(liveLC, selection.mau, selection.mauIdx),
    mau: (() => {
      const idx = resolveMauIdx(liveLC, selection.mau, selection.mauIdx);
      return (typeof idx === "number" ? liveLC.dsMau?.[idx] : undefined) ||
        liveLC.dsMau?.find(mau => mau.ten === selection.mau.ten) ||
        selection.mau;
    })(),
  } : null;

  const handleSaveColorBatch = async (
    entries: StageColorEntry[],
    options?: { background?: boolean }
  ): Promise<boolean> => {
    if (!selectedMau || !user) return false;
    const normalizedEntries = entries.map(entry => ({
      ...entry,
      mauIdx: entry.mauIdx ?? selectedMau.mauIdx,
    }));
    const needsUiSplit = normalizedEntries.some((entry) => entry.pcId === "ui_ao" || entry.pcId === "ui_quan");
    const baseLc = needsUiSplit ? normalizeBoUiPhanCong(selectedMau.lc) : selectedMau.lc;
    const { lc } = applyStageColorEntries(baseLc, normalizedEntries);
    const cutting = lc.phanCong?.filter(pc => productionStageRank(pc) === 0) || [];
    const updatesCutting = normalizedEntries.some(entry => cutting.some(pc => pc.id === entry.pcId));
    let nextDsMau = lc.dsMau;
    let tongSLThucTe = lc.tongSLThucTe;
    if (updatesCutting) {
      const catStage = cutting[0];
      nextDsMau = (lc.dsMau || []).map((mau, idx) => {
        const entryForMau = normalizedEntries.find(
          (entry) =>
            cutting.some((pc) => pc.id === entry.pcId) &&
            (entry.mauIdx !== undefined ? entry.mauIdx === idx : entry.data.mau === mau.ten)
        );
        if (!entryForMau) return mau;
        const dat = Number(entryForMau.data.soLuongDat) || 0;
        return { ...mau, slThucTe: dat > 0 ? dat : undefined };
      });
      const updatedMetrics = computeToCatMetrics({ ...lc, dsMau: nextDsMau }, catStage);
      tongSLThucTe = updatedMetrics.slCatThucTe;
    }
    const nextLc = { ...lc, dsMau: nextDsMau };
    const colorLabel = selectedMau.mau.ten || `#${(selectedMau.mauIdx ?? 0) + 1}`;
    const orderId = lc.id;

    // Cập nhật state cục bộ ngay lập tức (trong suaLenhCat) để UI chuyển màu tức thì (<16ms).
    const writePromise = suaLenhCat(orderId, {
      dsMau: nextDsMau,
      phanCong: lc.phanCong,
      ...(updatesCutting ? { tongSLThucTe } : {}),
    }, user);

    setSelectedMau(prev => prev ? {
      lc: nextLc,
      mauIdx: prev.mauIdx,
      mau: (typeof prev.mauIdx === "number" ? nextLc.dsMau?.[prev.mauIdx] : undefined) ||
        nextLc.dsMau?.find(mau => mau.ten === prev.mau.ten) ||
        prev.mau,
    } : null);

    const prevSave = pendingSaveChainRef.current.get(orderId) || Promise.resolve(true);
    const savePromise = prevSave
      .catch(() => false)
      .then(async () => {
        await writePromise;
        return true;
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Không thể lưu số lượng công đoạn");
        return false;
      });
    const trackedPromise = savePromise.finally(() => {
      if (pendingSaveChainRef.current.get(orderId) === trackedPromise) {
        pendingSaveChainRef.current.delete(orderId);
      }
    });
    pendingSaveChainRef.current.set(orderId, trackedPromise);

    if (options?.background) {
      toast.success(`Đã lưu thông tin màu ${colorLabel}`, { duration: 1500 });
      return true;
    }

    const ok = await trackedPromise;
    if (ok) {
      toast.success(`Đã lưu thông tin màu ${colorLabel}`);
    }
    return ok;
  };

  return { selectedMau, setSelectedMau, handleSaveColorBatch };
}
