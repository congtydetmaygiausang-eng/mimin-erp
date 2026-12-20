"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Scissors,
  Upload,
  Sparkles,
  Download,
  Printer,
  Layers,
  Plus,
  Trash2,
  Eye,
  CheckCircle2,
  SlidersHorizontal,
  BookmarkCheck,
  Image as ImageIcon,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { getAllInventory, syncInventoryWithSupabase } from "@/lib/inventory-engine";
import { supabase } from "@/lib/supabase/client";
import type { KhoVai } from "@/lib/data/real-data";
import {
  ALLOWED_NESTING_ROTATIONS,
  DEFAULT_NESTING_GAP_MM,
  DEFAULT_SPLICE_SEAM_CM,
  HPGL_UNITS_PER_CM,
  autoNestMarker,
  mergePltSizeGradings,
  optimizeMultiGarmentMarker,
  parsePltFile,
  splitPieceWithSeamAllowance,
  type FabricColorGroup,
  type MultiGarmentSearchCandidate,
  type NestedMarkerResult,
  type NestingPieceInput,
  type PatternSpliceRule,
  type PltParsedFile,
  type PltPiece,
  type SpliceCutAxis,
} from "@/lib/plt-pattern-engine";
import {
  DEFAULT_MASTER_PATTERN_ID,
  MIMIN_MASTER_PATTERNS,
  type MiminMasterPattern,
} from "@/lib/plt-master-library";
import {
  analyzeGarmentPhotoFile,
  type EdgeAnalysisPayload,
  type GarmentPhotoAnalysisResult,
} from "@/lib/garment-photo-analyzer";
import type { PltWorkerJobItem, PltWorkerResponse } from "@/workers/plt-nesting.worker";
import { CadPieceViewport } from "@/components/plt/CadPieceViewport";

const STORAGE_LIBRARY_KEY = "mimin_plt_pattern_library_v1";

type SavedPltTemplate = {
  id: string;
  name: string;
  savedAt: string;
  rawText: string;
  widthCm: number;
  pieceCount: number;
};

type PieceConfigState = {
  enabled: boolean;
  group: FabricColorGroup;
  multiplier: number; // 1 = 1 mảnh/SP (Thân), 2 = 2 mảnh/SP (Tay/Thân quần đối xứng)
};

const COLOR_GROUP_META: Record<
  FabricColorGroup,
  { label: string; badgeClass: string; fillHex: string; strokeHex: string }
> = {
  chinh: {
    label: "Vải Chính",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-300",
    fillHex: "#ccfbf1",
    strokeHex: "#0f766e",
  },
  phoi1: {
    label: "Vải Phối 1",
    badgeClass: "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300",
    fillHex: "#fae8ff",
    strokeHex: "#a21caf",
  },
  phoi2: {
    label: "Vải Phối 2",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
    fillHex: "#fef3c7",
    strokeHex: "#b45309",
  },
};

const OPTITEX_SIZE_COLORS: Record<string, { fill: string; text: string }> = {
  XS: { fill: "#cbd5e1", text: "#0f172a" },
  S: { fill: "#d8a8dc", text: "#1e1b24" },
  M: { fill: "#9c6d5c", text: "#ffffff" },
  L: { fill: "#855b50", text: "#ffffff" },
  XL: { fill: "#e0c16c", text: "#1e1b10" },
  "2XL": { fill: "#6f92b8", text: "#ffffff" },
  "3XL": { fill: "#5ca868", text: "#ffffff" },
  "4XL": { fill: "#926f96", text: "#ffffff" },
  "5XL": { fill: "#df9161", text: "#1f1209" },
  "6XL": { fill: "#b96464", text: "#ffffff" },
  "7XL": { fill: "#58a1a3", text: "#ffffff" },
  "8XL": { fill: "#7d82d6", text: "#ffffff" },
};

function getOptitexSizeStyle(size: string): { fill: string; text: string } {
  const key = size.toUpperCase().trim();
  if (OPTITEX_SIZE_COLORS[key]) return OPTITEX_SIZE_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) & 0xffff;
  const fallbacks = Object.values(OPTITEX_SIZE_COLORS);
  return fallbacks[hash % fallbacks.length];
}

function renderPointsString(pts: { x: number; y: number }[], maxH: number): string {
  return pts.map((p) => `${p.x.toFixed(0)},${(maxH - p.y).toFixed(0)}`).join(" ");
}

function downloadTextFile(content: string, filename: string) {
  const blob = new Blob([content], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function RapSoDoPltPage() {
  const pltInputRef = useRef<HTMLInputElement>(null);
  const mergePltInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [khoVai, setKhoVai] = useState<KhoVai[]>([]);
  const [savedLibrary, setSavedLibrary] = useState<SavedPltTemplate[]>([]);
  const [parsedPlt, setParsedPlt] = useState<PltParsedFile | null>(null);
  const [loadedFileNames, setLoadedFileNames] = useState<string[]>([]);
  const [rawPltText, setRawPltText] = useState<string>("");

  // Thông số sơ đồ & size
  const [fabricWidthCm, setFabricWidthCm] = useState<number>(182);
  const [cmPerKg, setCmPerKg] = useState<number>(190);
  const [maxTableLengthCm, setMaxTableLengthCm] = useState<number>(1200);
  const [tableBatchMode, setTableBatchMode] = useState<"auto" | "manual">("auto");
  const [manualMultiplier, setManualMultiplier] = useState<number>(2);
  const [allowAux90Deg, setAllowAux90Deg] = useState<boolean>(true);
  const [allowSleeve90Deg, setAllowSleeve90Deg] = useState<boolean>(false);
  const [isNestingRunning, setIsNestingRunning] = useState<boolean>(false);
  const [nestingProgressLabel, setNestingProgressLabel] = useState<string>("");
  const [sizeQuantities, setSizeQuantities] = useState<Record<string, number>>({});
  const [pieceConfigs, setPieceConfigs] = useState<Record<string, PieceConfigState>>({});
  const [spliceRules, setSpliceRules] = useState<PatternSpliceRule[]>([]);
  const [multiCandidatesByGroup, setMultiCandidatesByGroup] = useState<
    Partial<Record<FabricColorGroup, MultiGarmentSearchCandidate[]>>
  >({});

  // Ảnh mẫu áo mới & gán vải kho + Tự chọn Rập Gốc thông minh
  const [photoDataUrl, setPhotoDataUrl] = useState<string>("");
  const [photoFileName, setPhotoFileName] = useState<string>("");
  const [photoAnalysis, setPhotoAnalysis] = useState<GarmentPhotoAnalysisResult | null>(null);
  const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
  const [activeMasterId, setActiveMasterId] = useState<string | null>(DEFAULT_MASTER_PATTERN_ID);
  const [masterSelectionMode, setMasterSelectionMode] = useState<"auto" | "manual-custom">("auto");
  const [isLoadingMaster, setIsLoadingMaster] = useState<boolean>(false);
  const [selectedSkuByGroup, setSelectedSkuByGroup] = useState<Record<FabricColorGroup, string>>({
    chinh: "",
    phoi1: "",
    phoi2: "",
  });

  // Form thêm đường cắt phối (+0.7cm)
  const [selectedCutTarget, setSelectedCutTarget] = useState<string>("");
  const [cutAxis, setCutAxis] = useState<SpliceCutAxis>("horizontal");
  const [cutPosPct, setCutPosPct] = useState<number>(38);
  const [cutDiagDelta, setCutDiagDelta] = useState<number>(16);
  const [cutPartAGroup, setCutPartAGroup] = useState<FabricColorGroup>("phoi1");
  const [cutPartBGroup, setCutPartBGroup] = useState<FabricColorGroup>("chinh");

  // Kết quả xem trước rập & sơ đồ đã giác
  const [activeRightTab, setActiveRightTab] = useState<"pieces" | "markers">("pieces");
  const [previewSize, setPreviewSize] = useState<string>("");
  const [nestedMarkers, setNestedMarkers] = useState<NestedMarkerResult[]>([]);
  const [markerColorMode, setMarkerColorMode] = useState<"by-size" | "by-group">("by-size");
  const [markerZoomPct, setMarkerZoomPct] = useState<100 | 160 | 240>(100);

  const applyParsedPltState = (
    parsed: PltParsedFile,
    raw: string,
    fileNames: string[],
    masterId: string | null
  ): Record<string, PieceConfigState> => {
    setRawPltText(raw);
    setParsedPlt(parsed);
    setLoadedFileNames(fileNames);
    setActiveMasterId(masterId);
    setFabricWidthCm(Math.round(parsed.header.widthCm) || 182);

    const allSizes = Array.from(new Set(parsed.templates.flatMap((t) => t.sizes)));
    const nextQty: Record<string, number> = {};
    allSizes.forEach((s) => {
      nextQty[s] = parsed.header.sizeQuantities[s] || 1;
    });
    setSizeQuantities(nextQty);
    setPreviewSize(allSizes[0] || "L");

    const nextCfg: Record<string, PieceConfigState> = {};
    for (const tpl of parsed.templates) {
      nextCfg[tpl.pieceName] = {
        enabled: true,
        group: tpl.defaultGroup,
        multiplier: tpl.defaultMultiplier || 1,
      };
    }
    setPieceConfigs(nextCfg);
    setSpliceRules([]);
    setNestedMarkers([]);
    setMultiCandidatesByGroup({});
    setSelectedCutTarget(parsed.templates[0]?.pieceName || "");
    setActiveRightTab("pieces");
    return nextCfg;
  };

  const loadMasterPattern = async (
    master: MiminMasterPattern,
    opts?: {
      reasonToast?: string;
      silent?: boolean;
      overridePhotoUrl?: string;
      overridePhotoName?: string;
    }
  ) => {
    setIsLoadingMaster(true);
    try {
      const texts = await Promise.all(
        master.fileUrls.map(async (url) => {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`Không tải được rập gốc ${master.shortLabel}`);
          return await res.text();
        })
      );
      if (texts.length === 0) return;
      const baseName = master.fileUrls[0].split("/").pop() || `${master.id}.plt`;
      let merged = parsePltFile(texts[0], baseName);
      for (let i = 1; i < texts.length; i++) {
        const extraName = master.fileUrls[i].split("/").pop() || `${master.id}-${i + 1}.plt`;
        merged = mergePltSizeGradings(merged, parsePltFile(texts[i], extraName));
      }
      merged = {
        ...merged,
        header: {
          ...merged.header,
          markerName: master.shortLabel,
        },
      };
      setMasterSelectionMode("auto");
      const nextCfg = applyParsedPltState(
        merged,
        texts[0],
        master.fileUrls.map((u) => u.split("/").pop() || master.id),
        master.id
      );
      if (opts?.reasonToast) {
        toast.success(opts.reasonToast);
      } else if (!opts?.silent) {
        toast.success(`Đã nạp Rập Gốc "${master.shortLabel}" (${merged.pieces.length} mảnh)`);
      }
      const targetPhotoUrl = opts?.overridePhotoUrl ?? photoDataUrl;
      const targetPhotoName = opts?.overridePhotoName ?? photoFileName;
      if (targetPhotoUrl) {
        await runPhotoAnalysis(targetPhotoUrl, merged.templates, nextCfg, {
          allowMasterAutoSwitch: false,
          fileName: targetPhotoName,
        });
      }
    } catch (err) {
      if (!opts?.silent) {
        toast.error(err instanceof Error ? err.message : "Lỗi tải Rập Gốc mặc định");
      }
    } finally {
      setIsLoadingMaster(false);
    }
  };

  useEffect(() => {
    setKhoVai(getAllInventory());
    void syncInventoryWithSupabase().then(() => setKhoVai(getAllInventory()));
    try {
      const raw = localStorage.getItem(STORAGE_LIBRARY_KEY);
      if (raw) {
        const list = JSON.parse(raw) as SavedPltTemplate[];
        if (Array.isArray(list)) setSavedLibrary(list);
      }
    } catch {
      /* bỏ qua lỗi storage */
    }
    const defaultMaster =
      MIMIN_MASTER_PATTERNS.find((m) => m.id === DEFAULT_MASTER_PATTERN_ID) || MIMIN_MASTER_PATTERNS[0];
    if (defaultMaster) {
      void loadMasterPattern(defaultMaster, { silent: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPltFromText = (raw: string, fileName: string, isCustomUpload = true) => {
    try {
      const parsed = parsePltFile(raw, fileName);
      if (parsed.pieces.length === 0) {
        toast.error("File .PLT này chưa tìm thấy đường cắt mảnh rập khép kín nào.");
        return;
      }
      if (isCustomUpload) {
        setMasterSelectionMode("manual-custom");
      }
      const nextCfg = applyParsedPltState(parsed, raw, [fileName], null);

      toast.success(
        `Đã đọc ${parsed.pieces.length} mảnh (${parsed.templates.length} chi tiết) từ "${fileName}"`
      );
      if (photoDataUrl) {
        void runPhotoAnalysis(photoDataUrl, parsed.templates, nextCfg, {
          allowMasterAutoSwitch: false,
          fileName: photoFileName,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi đọc file .PLT");
    }
  };

  /** Nạp thêm file .PLT khác vào cùng bàn giác (ghép nhiều mẫu áo/quần để tăng hiệu suất > 85–90%) */
  const appendPltFromText = (raw: string, fileName: string) => {
    if (!parsedPlt) {
      loadPltFromText(raw, fileName);
      return;
    }
    try {
      const extra = parsePltFile(raw, fileName);
      if (extra.pieces.length === 0) {
        toast.error("File .PLT ghép thêm chưa có mảnh rập hợp lệ.");
        return;
      }
      const existingNames = new Set(parsedPlt.templates.map((t) => t.pieceName));
      const tagPrefix = extra.header.markerName
        ? extra.header.markerName.replace(/[^A-Za-z0-9-_]/g, "").slice(0, 12)
        : `M${loadedFileNames.length + 1}`;
      const renamedPieces = extra.pieces.map((p) => ({
        ...p,
        id: `${tagPrefix}-${p.id}`,
      }));
      const renamedTemplates = extra.templates.map((tpl) => {
        const finalName = existingNames.has(tpl.pieceName)
          ? `${tagPrefix}-${tpl.pieceName}`
          : tpl.pieceName;
        existingNames.add(finalName);
        const mappedBySize: Record<string, PltPiece> = {};
        for (const [sz, piece] of Object.entries(tpl.piecesBySize)) {
          mappedBySize[sz] = { ...piece, id: `${tagPrefix}-${piece.id}`, pieceName: finalName };
        }
        return {
          ...tpl,
          pieceName: finalName,
          piecesBySize: mappedBySize,
          samplePiece: { ...tpl.samplePiece, id: `${tagPrefix}-${tpl.samplePiece.id}`, pieceName: finalName },
        };
      });

      const merged: PltParsedFile = {
        ...parsedPlt,
        header: {
          ...parsedPlt.header,
          markerName: `${parsedPlt.header.markerName}+${tagPrefix}`,
        },
        pieces: [...parsedPlt.pieces, ...renamedPieces],
        templates: [...parsedPlt.templates, ...renamedTemplates],
        unlabelledCount: parsedPlt.unlabelledCount + extra.unlabelledCount,
      };
      setParsedPlt(merged);
      setLoadedFileNames((prev) => [...prev, fileName]);

      const extraSizes = Array.from(new Set(renamedTemplates.flatMap((t) => t.sizes)));
      setSizeQuantities((prev) => {
        const next = { ...prev };
        for (const sz of extraSizes) {
          if (next[sz] === undefined) next[sz] = 1;
        }
        return next;
      });
      setPieceConfigs((prev) => {
        const next = { ...prev };
        for (const tpl of renamedTemplates) {
          next[tpl.pieceName] = {
            enabled: true,
            group: tpl.defaultGroup,
            multiplier: tpl.defaultMultiplier || 1,
          };
        }
        return next;
      });
      setNestedMarkers([]);
      setMultiCandidatesByGroup({});
      toast.success(`Đã ghép thêm ${renamedTemplates.length} chi tiết từ "${fileName}" vào chung bàn giác!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi ghép file .PLT");
    }
  };

  const handleUploadPlt = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    loadPltFromText(text, file.name);
  };

  const handleMergePlt = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    appendPltFromText(text, file.name);
  };

  const handleSaveToLibrary = () => {
    if (!parsedPlt || !rawPltText) return;
    const entry: SavedPltTemplate = {
      id: `PLT-${Date.now().toString(36)}`,
      name: parsedPlt.header.markerName || parsedPlt.header.fileName,
      savedAt: new Date().toISOString().slice(0, 10),
      rawText: rawPltText,
      widthCm: parsedPlt.header.widthCm,
      pieceCount: parsedPlt.templates.length,
    };
    const next = [entry, ...savedLibrary.filter((x) => x.name !== entry.name)].slice(0, 8);
    setSavedLibrary(next);
    try {
      localStorage.setItem(STORAGE_LIBRARY_KEY, JSON.stringify(next));
      toast.success(`Đã lưu "${entry.name}" vào Thư viện Rập gốc trên máy`);
    } catch {
      toast.warning("File .PLT hơi lớn vượt dung lượng cache trình duyệt, anh giữ file gốc trên máy để tải lại nhé.");
    }
  };

  const runPhotoAnalysis = async (
    dataUrl: string,
    templates: PltParsedFile["templates"],
    baseConfigs?: Record<string, PieceConfigState>,
    opts?: { allowMasterAutoSwitch?: boolean; fileName?: string }
  ) => {
    setIsAnalyzingPhoto(true);
    try {
      const targetFileName = opts?.fileName ?? photoFileName;
      const sb = supabase;
      const res = await analyzeGarmentPhotoFile(dataUrl, templates, khoVai, {
        fileName: targetFileName,
        invokeEdge: sb
          ? async (body) => {
              const { data, error } = await sb.functions.invoke<EdgeAnalysisPayload>(
                "analyze-garment-photo",
                { body }
              );
              if (error) return null;
              return data ?? null;
            }
          : undefined,
      });

      const recMaster = res.masterRecommendation?.pattern;
      if (
        opts?.allowMasterAutoSwitch !== false &&
        masterSelectionMode === "auto" &&
        recMaster &&
        recMaster.id !== activeMasterId
      ) {
        setPhotoAnalysis(res);
        setIsAnalyzingPhoto(false);
        await loadMasterPattern(recMaster, {
          overridePhotoUrl: dataUrl,
          overridePhotoName: targetFileName,
          reasonToast: `AI tự chọn Rập Gốc "${recMaster.shortLabel}": ${res.masterRecommendation?.reasons[0] || ""}`,
        });
        return;
      }

      setPhotoAnalysis(res);
      setPieceConfigs((prev) => {
        const seed = baseConfigs ? { ...baseConfigs } : { ...prev };
        for (const a of res.assignments) {
          if (seed[a.pieceName]) {
            seed[a.pieceName] = {
              ...seed[a.pieceName],
              group: a.group,
              enabled: a.included,
            };
          }
        }
        return seed;
      });
      setSpliceRules(res.suggestedSpliceRules);
      setSelectedSkuByGroup({
        chinh: res.colors[0]?.matchedKhoVai?.maVT || "",
        phoi1: res.colors[1]?.matchedKhoVai?.maVT || "",
        phoi2: res.colors[2]?.matchedKhoVai?.maVT || "",
      });
      const keptCount = res.assignments.filter((a) => a.included).length;
      const excludedCount = res.assignments.length - keptCount;
      const modeLabel =
        res.method === "openai-vision"
          ? "AI Vision (OpenAI)"
          : res.method === "gemini-vision"
            ? "AI Vision (Gemini)"
            : "Nhận diện cục bộ";
      toast.success(
        excludedCount > 0
          ? `${modeLabel}: giữ ${keptCount} mảnh cần cắt, tự bỏ ${excludedCount} mảnh phối thừa không có trên ảnh.`
          : `${modeLabel}: đã đối chiếu ${keptCount} chi tiết và gợi ý màu Kho Vải.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không phân tích được ảnh mẫu");
    } finally {
      setIsAnalyzingPhoto(false);
    }
  };

  const handleUploadPhoto = async (file?: File) => {
    if (!file) return;
    setPhotoFileName(file.name);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = String(ev.target?.result || "");
      if (!dataUrl) return;
      setPhotoDataUrl(dataUrl);
      if (!parsedPlt) {
        const defaultMaster =
          MIMIN_MASTER_PATTERNS.find((m) => m.id === DEFAULT_MASTER_PATTERN_ID) || MIMIN_MASTER_PATTERNS[0];
        if (defaultMaster) {
          await loadMasterPattern(defaultMaster, {
            silent: true,
            overridePhotoUrl: dataUrl,
            overridePhotoName: file.name,
          });
        }
        return;
      }
      await runPhotoAnalysis(dataUrl, parsedPlt.templates, undefined, {
        allowMasterAutoSwitch: true,
        fileName: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleReAnalyzePhoto = async () => {
    if (!photoDataUrl || !parsedPlt) return;
    await runPhotoAnalysis(photoDataUrl, parsedPlt.templates, undefined, {
      allowMasterAutoSwitch: masterSelectionMode === "auto",
      fileName: photoFileName,
    });
  };

  const handleAddSpliceRule = () => {
    if (!selectedCutTarget) return;
    const rule: PatternSpliceRule = {
      id: `CUT-${Date.now().toString(36)}`,
      targetPieceName: selectedCutTarget,
      axis: cutAxis,
      positionPct: cutPosPct,
      diagonalDeltaPct: cutAxis === "diagonal" ? cutDiagDelta : undefined,
      seamAllowanceCm: DEFAULT_SPLICE_SEAM_CM,
      partAGroup: cutPartAGroup,
      partBGroup: cutPartBGroup,
      partALabel: `${selectedCutTarget} (NỬA A)`,
      partBLabel: `${selectedCutTarget} (NỬA B)`,
    };
    setSpliceRules((prev) => [...prev.filter((r) => r.targetPieceName !== selectedCutTarget), rule]);
    toast.success(`Đã thêm đường cắt +0.7cm đường may cho "${selectedCutTarget}"`);
  };

  // Tính danh sách mảnh sau khi cắt tách (+0.7cm) để xem trước theo previewSize
  const processedPreviewPieces = useMemo(() => {
    if (!parsedPlt) return [];
    const targetSz = previewSize || parsedPlt.templates[0]?.sizes[0] || "";
    const out: {
      piece: PltPiece;
      group: FabricColorGroup;
      multiplier: number;
      template?: PltParsedFile["templates"][number];
      isSplitResult: boolean;
      cutLine?: [{ x: number; y: number }, { x: number; y: number }];
      originalBeforeCut?: PltPiece;
    }[] = [];

    for (const tpl of parsedPlt.templates) {
      const cfg = pieceConfigs[tpl.pieceName];
      if (cfg && !cfg.enabled) continue;
      const mult = Math.max(1, cfg?.multiplier || tpl.defaultMultiplier || 1);
      const basePiece = tpl.piecesBySize[targetSz] || tpl.samplePiece;
      const rule = spliceRules.find((r) => r.targetPieceName === tpl.pieceName);
      if (rule) {
        const { partA, partB, cutLinePreview } = splitPieceWithSeamAllowance(basePiece, rule);
        if (partA) {
          out.push({
            piece: partA,
            group: rule.partAGroup,
            multiplier: mult,
            template: tpl,
            isSplitResult: true,
            cutLine: cutLinePreview,
            originalBeforeCut: basePiece,
          });
        }
        if (partB) {
          out.push({
            piece: partB,
            group: rule.partBGroup,
            multiplier: mult,
            template: tpl,
            isSplitResult: true,
            cutLine: cutLinePreview,
            originalBeforeCut: basePiece,
          });
        }
      } else {
        out.push({
          piece: basePiece,
          group: cfg?.group || tpl.defaultGroup,
          multiplier: mult,
          template: tpl,
          isSplitResult: false,
        });
      }
    }
    return out;
  }, [parsedPlt, previewSize, pieceConfigs, spliceRules]);

  const totalSpInMarker = useMemo(
    () => Object.values(sizeQuantities).reduce((s, q) => s + Math.max(0, Number(q) || 0), 0),
    [sizeQuantities]
  );

  // Chạy giác sơ đồ tự động qua Web Worker nền (không đơ giao diện):
  // tối ưu nhân bản nhiều áo (×1→×4) + Column-Mix + Simulated Annealing
  const handleRunAutoNesting = () => {
    if (!parsedPlt) {
      toast.error("Vui lòng upload file .PLT rập gốc trước.");
      return;
    }
    if (totalSpInMarker <= 0) {
      toast.error("Tổng số lượng sản phẩm các size phải lớn hơn 0.");
      return;
    }

    const byGroup: Record<FabricColorGroup, NestingPieceInput[]> = {
      chinh: [],
      phoi1: [],
      phoi2: [],
    };

    for (const tpl of parsedPlt.templates) {
      const cfg = pieceConfigs[tpl.pieceName];
      if (cfg && !cfg.enabled) continue;
      const mult = Math.max(1, cfg?.multiplier || 1);
      const rule = spliceRules.find((r) => r.targetPieceName === tpl.pieceName);

      for (const [sz, qtyRaw] of Object.entries(sizeQuantities)) {
        const qty = Math.max(0, Math.round(Number(qtyRaw) || 0));
        if (qty <= 0) continue;
        const basePiece = tpl.piecesBySize[sz];
        if (!basePiece) continue;

        if (rule) {
          const { partA, partB } = splitPieceWithSeamAllowance(basePiece, rule);
          if (partA) byGroup[rule.partAGroup].push({ templatePiece: partA, quantity: qty * mult, colorGroup: rule.partAGroup });
          if (partB) byGroup[rule.partBGroup].push({ templatePiece: partB, quantity: qty * mult, colorGroup: rule.partBGroup });
        } else {
          const g = cfg?.group || tpl.defaultGroup;
          byGroup[g].push({ templatePiece: basePiece, quantity: qty * mult, colorGroup: g });
        }
      }
    }

    const baseMarkerTitle = (parsedPlt.header.markerName || "MIMIN-AUTO").replace(/\s+/g, "-");
    const jobs: PltWorkerJobItem[] = [];
    for (const groupKey of ["chinh", "phoi1", "phoi2"] as FabricColorGroup[]) {
      const groupItems = byGroup[groupKey];
      if (groupItems.length === 0) continue;
      const vaiSku = selectedSkuByGroup[groupKey];
      const vaiObj = vaiSku ? khoVai.find((v) => v.maVT === vaiSku) : undefined;
      const suffix = groupKey === "chinh" ? "CHINH" : groupKey === "phoi1" ? "PHOI-1" : "PHOI-2";
      const colorTag = vaiObj ? `-${vaiObj.maVT}` : "";
      const markerPrefix = `MK:${baseMarkerTitle}-${suffix}${colorTag}`;
      const batchMult = Math.max(1, Math.min(6, manualMultiplier));

      jobs.push({
        groupKey,
        groupLabel: COLOR_GROUP_META[groupKey].label,
        mode: tableBatchMode,
        groupItems:
          tableBatchMode === "auto"
            ? groupItems
            : groupItems.map((it) => ({ ...it, quantity: it.quantity * batchMult })),
        options: {
          colorGroup: groupKey,
          markerName: tableBatchMode === "auto" ? markerPrefix : `${markerPrefix}-X${batchMult}`,
          fabricWidthCm,
          totalSpInMarker: tableBatchMode === "auto" ? totalSpInMarker : totalSpInMarker * batchMult,
          gapMm: DEFAULT_NESTING_GAP_MM,
          allowedRotations: ALLOWED_NESTING_ROTATIONS,
          allowAux90Deg,
          allowSleeve90Deg,
          cmPerKg,
          maxTableLengthCm,
          maxMultiplier: 4,
        },
      });
    }

    if (jobs.length === 0) {
      toast.error("Không có mảnh nào khớp với size đã chọn số lượng.");
      return;
    }

    const finishNesting = (
      results: NestedMarkerResult[],
      candMap: Partial<Record<FabricColorGroup, MultiGarmentSearchCandidate[]>>
    ) => {
      if (results.length === 0) {
        toast.error("Không có mảnh nào khớp với size đã chọn số lượng.");
        return;
      }
      setMultiCandidatesByGroup(candMap);
      setNestedMarkers(results);
      setActiveRightTab("markers");
      toast.success(`Đã giác xong ${results.length} bàn sơ đồ (.PLT) tối ưu mật độ!`);
    };

    const runInlineFallback = () => {
      try {
        const results: NestedMarkerResult[] = [];
        const candMap: Partial<Record<FabricColorGroup, MultiGarmentSearchCandidate[]>> = {};
        for (const job of jobs) {
          if (job.mode === "auto") {
            const opt = optimizeMultiGarmentMarker(job.groupItems, job.options);
            candMap[job.groupKey] = opt.candidates;
            results.push(opt.best.result);
          } else {
            const res = autoNestMarker(job.groupItems, job.options);
            candMap[job.groupKey] = [
              {
                multiplier: 1,
                totalSp: job.options.totalSpInMarker,
                result: res,
                fitsMaxTableLength: res.lengthCm <= job.options.maxTableLengthCm,
              },
            ];
            results.push(res);
          }
        }
        finishNesting(results, candMap);
      } finally {
        setIsNestingRunning(false);
        setNestingProgressLabel("");
      }
    };

    setIsNestingRunning(true);
    setNestingProgressLabel("Đang khởi chạy tối ưu hóa đa chiến lược...");

    if (typeof Worker !== "undefined") {
      try {
        const worker = new Worker(new URL("@/workers/plt-nesting.worker.ts", import.meta.url));
        const guardTimer = window.setTimeout(() => {
          worker.terminate();
          setIsNestingRunning(false);
          setNestingProgressLabel("");
          toast.error("Quá thời gian giác sơ đồ, anh giảm số lượng size/bội số thử lại nhé.");
        }, 45000);

        worker.onmessage = (ev: MessageEvent<PltWorkerResponse>) => {
          const msg = ev.data;
          if (!msg) return;
          if (msg.type === "progress") {
            setNestingProgressLabel(msg.label);
            return;
          }
          window.clearTimeout(guardTimer);
          worker.terminate();
          setIsNestingRunning(false);
          setNestingProgressLabel("");
          if (msg.type === "done") {
            finishNesting(msg.results, msg.candMap);
          } else {
            toast.error(msg.message);
          }
        };

        worker.onerror = () => {
          window.clearTimeout(guardTimer);
          worker.terminate();
          runInlineFallback();
        };

        worker.postMessage({ jobs });
        return;
      } catch {
        // Fallback nếu môi trường không cho spawn Worker
      }
    }

    window.setTimeout(runInlineFallback, 30);
  };

  return (
    <div className="space-y-4 pb-10">
      {/* HEADER */}
      <div className="rounded-2xl bg-gradient-to-r from-teal-700 via-emerald-700 to-cyan-700 text-white p-5 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold uppercase tracking-wider mb-1.5">
              <Scissors className="w-3.5 h-3.5" />
              Studio Rập Gốc &amp; Giác Sơ Đồ .PLT Tự Động
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              Upload Mẫu Áo &amp; Rập Gốc (.PLT) → Tách Phối (+0.7cm) → Xuất Sơ Đồ .PLT
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100 mt-1">
              Thông số xưởng MIMIN đang áp dụng: Bù đường may <strong>0.7 cm</strong> · Chỉ xoay{" "}
              <strong>0° / 180°</strong> · Khe hở giữa 2 mảnh <strong>0 mm</strong> · Hệ{" "}
              <strong>400 units/cm</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            <button
              type="button"
              onClick={() => pltInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-white text-teal-800 hover:bg-emerald-50 font-bold text-xs shadow flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Nạp Rập Gốc (.PLT)
            </button>
            {parsedPlt && (
              <button
                type="button"
                onClick={() => mergePltInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-emerald-100 text-teal-900 hover:bg-white font-bold text-xs shadow flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Ghép Thêm .PLT
              </button>
            )}
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-900 hover:bg-amber-300 font-bold text-xs shadow flex items-center gap-1.5 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              Upload Ảnh Mẫu Áo
            </button>
            {parsedPlt && (
              <button
                type="button"
                disabled={isNestingRunning}
                onClick={handleRunAutoNesting}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 font-bold text-xs shadow flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                {isNestingRunning ? "Đang tối ưu bàn giác..." : "Tự Giác & Xuất .PLT"}
              </button>
            )}
          </div>
        </div>
        <input
          ref={pltInputRef}
          type="file"
          accept=".plt,.PLT"
          className="hidden"
          onChange={(e) => {
            void handleUploadPlt(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          ref={mergePltInputRef}
          type="file"
          accept=".plt,.PLT"
          className="hidden"
          onChange={(e) => {
            void handleMergePlt(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleUploadPhoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase text-slate-500">Rập gốc đang nạp</div>
          <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5 truncate">
            {parsedPlt ? parsedPlt.header.markerName : "Chưa nạp file .PLT"}
          </div>
          <div className="text-[11px] text-teal-600 font-medium mt-0.5">
            {parsedPlt
              ? `${parsedPlt.templates.length} chi tiết · ${parsedPlt.pieces.length} mảnh gốc`
              : "Chọn file .PLT xuất từ Optitex/Gerber"}
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase text-slate-500">Khổ vải &amp; Tỷ lệ</div>
          <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
            Khổ {fabricWidthCm} cm · {totalSpInMarker} SP/bàn
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Quy đổi định mức: dài ÷ {cmPerKg} cm/kg
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase text-slate-500">Đường cắt phối mới</div>
          <div className="text-sm font-black text-fuchsia-700 dark:text-fuchsia-400 mt-0.5">
            {spliceRules.length} đường cắt (+0.7 cm)
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Tự bù đường may cho cả 2 nửa cắt
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase text-slate-500">Sơ đồ giác (.PLT)</div>
          <div className="text-sm font-black text-emerald-700 dark:text-emerald-400 mt-0.5">
            {nestedMarkers.length > 0
              ? `${nestedMarkers.length} bàn · Tổng ${nestedMarkers.reduce((s, m) => s + m.lengthCm, 0).toFixed(1)} cm`
              : "Chưa giác sơ đồ"}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {nestedMarkers.length > 0
              ? nestedMarkers.map((m) => `${COLOR_GROUP_META[m.colorGroup].label}: ${m.dinhMucKgPerSp}kg`).join(" · ")
              : "Bấm Tự Giác & Xuất .PLT"}
          </div>
        </div>
      </div>

      {/* MAIN 2-COLUMN WORKSPACE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* CỘT TRÁI: THIẾT LẬP */}
        <div className="xl:col-span-5 space-y-4 print:hidden">
          {/* BƯỚC 1: RẬP GỐC & THƯ VIỆN */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-teal-600 text-white text-xs flex items-center justify-center">
                  1
                </span>
                Rập Gốc Chuẩn (.PLT) &amp; Số Lượng Size
              </h2>
              {parsedPlt && (
                <button
                  type="button"
                  onClick={handleSaveToLibrary}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 flex items-center gap-1 cursor-pointer"
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  Lưu Rập Gốc
                </button>
              )}
            </div>

            {/* KHO RẬP GỐC CHUẨN XƯỞNG MIMIN (Tự động chọn rập hay dùng nhất #1) */}
            <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-teal-900 dark:text-teal-200">
                  Kho Rập Gốc Chuẩn MIMIN {isLoadingMaster ? "(Đang nạp...)" : "(Tự nạp #1 hay dùng nhất)"}
                </span>
                <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300">
                  {masterSelectionMode === "auto" ? "Tự khớp theo ảnh mẫu" : "Đang dùng file .PLT riêng"}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MIMIN_MASTER_PATTERNS.map((master) => {
                  const isActive = activeMasterId === master.id;
                  const isRecommended = photoAnalysis?.masterRecommendation?.pattern.id === master.id;
                  return (
                    <button
                      key={master.id}
                      type="button"
                      disabled={isLoadingMaster}
                      title={master.description}
                      onClick={() => void loadMasterPattern(master)}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border font-bold transition cursor-pointer flex items-center gap-1 ${
                        isActive
                          ? "bg-teal-700 text-white border-teal-700 shadow-sm"
                          : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400 hover:bg-teal-50"
                      }`}
                    >
                      {master.usageRank === 1 && <span>★</span>}
                      {isRecommended && !isActive && <Sparkles className="w-3 h-3 text-amber-500" />}
                      <span>{master.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
              {activeMasterId && (
                <div className="text-[10.5px] text-teal-800 dark:text-teal-300">
                  {MIMIN_MASTER_PATTERNS.find((m) => m.id === activeMasterId)?.description}
                </div>
              )}
            </div>

            {savedLibrary.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {savedLibrary.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => loadPltFromText(item.rawText, `${item.name}.PLT`)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-800 border border-slate-200 font-semibold transition cursor-pointer"
                  >
                    📂 {item.name} ({item.pieceCount} CT)
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Khổ vải (cm)</label>
                <input
                  type="number"
                  min={50}
                  max={260}
                  value={fabricWidthCm}
                  onChange={(e) => setFabricWidthCm(Number(e.target.value) || 182)}
                  className="input w-full text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Bàn cắt tối đa (cm)</label>
                <input
                  type="number"
                  min={200}
                  max={3500}
                  step={50}
                  value={maxTableLengthCm}
                  onChange={(e) => setMaxTableLengthCm(Number(e.target.value) || 1200)}
                  className="input w-full text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Quy đổi (cm / kg)</label>
                <input
                  type="number"
                  min={80}
                  max={350}
                  value={cmPerKg}
                  onChange={(e) => setCmPerKg(Number(e.target.value) || 190)}
                  className="input w-full text-xs font-bold"
                />
              </div>
            </div>

            {loadedFileNames.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-slate-500">Đang gộp ({loadedFileNames.length}):</span>
                {loadedFileNames.map((fn, idx) => (
                  <span
                    key={`${fn}-${idx}`}
                    className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 font-semibold"
                  >
                    {fn}
                  </span>
                ))}
              </div>
            )}

            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                  Tối ưu đi nhiều áo trên 1 sơ đồ (tiết kiệm vải)
                </span>
                <select
                  value={tableBatchMode}
                  onChange={(e) => setTableBatchMode(e.target.value as "auto" | "manual")}
                  className="input py-0.5 px-2 text-[11px] font-bold"
                >
                  <option value="auto">Tự tìm bội số U% cao nhất (×1→×4)</option>
                  <option value="manual">Cố định theo bội số bàn</option>
                </select>
              </div>
              {tableBatchMode === "manual" ? (
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-600">Nhân số bộ trên bàn:</span>
                  {[1, 2, 3, 4].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setManualMultiplier(m)}
                      className={`px-2.5 py-0.5 rounded-lg font-bold border cursor-pointer ${
                        manualMultiplier === m
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      ×{m} ({totalSpInMarker * m} SP)
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-[10.5px] text-emerald-800 dark:text-emerald-300">
                  Hệ thống tự thử ×1, ×2, ×3, ×4 trong giới hạn bàn {maxTableLengthCm} cm và giữ phương án cho hiệu suất U% cao nhất.
                </div>
              )}
              <label className="flex items-start gap-2 pt-1 border-t border-emerald-200/70 text-[10.5px] text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAux90Deg}
                  onChange={(e) => setAllowAux90Deg(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600"
                />
                <span>
                  Cho phép <strong>Lưng quần (Q LUNG) / Cổ / Nẹp dải phụ</strong> xoay đứng 90°/270° (giống Optitex đạt 90%+, thân &amp; tay chính vẫn khóa 0°/180°)
                </span>
              </label>
              <label className="flex items-start gap-2 text-[10.5px] text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowSleeve90Deg}
                  onChange={(e) => setAllowSleeve90Deg(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600"
                />
                <span>
                  Cho phép <strong>Tay áo (TAY)</strong> xoay đứng 90°/270° khi cần lấp kín khe dọc giữa các thân (dùng cho vải trơn/pique không kén chiều)
                </span>
              </label>
            </div>

            {parsedPlt && (
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1.5">
                  Tỷ lệ / Số lượng SP từng size trong 1 bàn sơ đồ:
                </label>
                <div className="flex flex-wrap gap-2">
                  {Object.keys(sizeQuantities).map((sz) => (
                    <div
                      key={sz}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      <span className="text-xs font-black text-teal-700 dark:text-teal-300">{sz}:</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={sizeQuantities[sz] ?? 0}
                        onChange={(e) =>
                          setSizeQuantities((prev) => ({
                            ...prev,
                            [sz]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-11 text-center text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded px-1 py-0.5"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* BƯỚC 2: UPLOAD ẢNH MẪU ÁO & PHÂN TÍCH PHỐI */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-white text-xs flex items-center justify-center">
                  2
                </span>
                Mẫu Áo Mới &amp; Chọn Màu Kho Vải
              </h2>
              {photoDataUrl && parsedPlt && (
                <button
                  type="button"
                  onClick={handleReAnalyzePhoto}
                  disabled={isAnalyzingPhoto}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Phân tích lại
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
              <div
                onClick={() => photoInputRef.current?.click()}
                className="relative h-44 sm:h-48 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/40 hover:bg-amber-50 flex flex-col items-center justify-center cursor-pointer overflow-hidden p-1.5"
              >
                {photoDataUrl ? (
                  <>
                    <img
                      src={photoDataUrl}
                      alt="Mẫu áo mới"
                      className="w-full h-full object-contain rounded-lg"
                    />
                    {photoAnalysis?.anatomicalCut?.imageLandmarks && (
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      >
                        <line
                          x1={12}
                          y1={photoAnalysis.anatomicalCut.imageLandmarks.neckY}
                          x2={88}
                          y2={photoAnalysis.anatomicalCut.imageLandmarks.neckY}
                          stroke="#0ea5e9"
                          strokeWidth={0.8}
                          strokeDasharray="2 1.5"
                        />
                        <line
                          x1={12}
                          y1={photoAnalysis.anatomicalCut.imageLandmarks.armpitY}
                          x2={88}
                          y2={photoAnalysis.anatomicalCut.imageLandmarks.armpitY}
                          stroke="#14b8a6"
                          strokeWidth={0.8}
                          strokeDasharray="2 1.5"
                        />
                        <line
                          x1={12}
                          y1={photoAnalysis.anatomicalCut.imageLandmarks.hemY}
                          x2={88}
                          y2={photoAnalysis.anatomicalCut.imageLandmarks.hemY}
                          stroke="#64748b"
                          strokeWidth={0.8}
                          strokeDasharray="2 1.5"
                        />
                        {photoAnalysis.anatomicalCut.cutShape !== "none" &&
                          photoAnalysis.anatomicalCut.imageLandmarks.cutLeftY !== undefined && (
                            <polyline
                              points={`16,${photoAnalysis.anatomicalCut.imageLandmarks.cutLeftY} 50,${
                                photoAnalysis.anatomicalCut.imageLandmarks.cutMidY ??
                                photoAnalysis.anatomicalCut.imageLandmarks.cutLeftY
                              } 84,${
                                photoAnalysis.anatomicalCut.imageLandmarks.cutRightY ??
                                photoAnalysis.anatomicalCut.imageLandmarks.cutLeftY
                              }`}
                              fill="none"
                              stroke="#ef4444"
                              strokeWidth={1.8}
                              strokeDasharray="3 1.5"
                            />
                          )}
                      </svg>
                    )}
                  </>
                ) : (
                  <div className="text-center text-amber-700 space-y-1">
                    <ImageIcon className="w-6 h-6 mx-auto opacity-75" />
                    <div className="text-[11px] font-bold">Bấm chọn ảnh mẫu áo</div>
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 space-y-2">
                {photoAnalysis ? (
                  <div className="text-[11.5px] rounded-xl bg-amber-50/80 border border-amber-200 p-2.5 text-amber-900 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${
                          photoAnalysis.method === "gemini-vision" || photoAnalysis.method === "openai-vision"
                            ? "bg-emerald-600 text-white border-emerald-700"
                            : "bg-white text-amber-800 border-amber-300"
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {photoAnalysis.method === "openai-vision"
                          ? "AI Vision (OpenAI GPT-4o)"
                          : photoAnalysis.method === "gemini-vision"
                            ? "AI Vision (Gemini)"
                            : "Nhận diện cục bộ (lọc nền & cổ)"}
                      </span>
                      {photoAnalysis.assignments.length > 0 && (
                        <span className="text-[10.5px] font-bold text-teal-800">
                          Giữ {photoAnalysis.assignments.filter((a) => a.included).length}/
                          {photoAnalysis.assignments.length} mảnh rập
                        </span>
                      )}
                    </div>
                    {photoAnalysis.detectedStyle && (
                      <div className="text-[11px] font-black text-slate-900">
                        Phom: {photoAnalysis.detectedStyle}
                      </div>
                    )}
                    {photoAnalysis.masterRecommendation && (
                      <div className="rounded-lg bg-white border border-teal-200 px-2 py-1.5 text-[10.5px] text-teal-900 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-1 font-black">
                          <span>
                            Rập gốc đề xuất ({photoAnalysis.masterRecommendation.confidence}%):{" "}
                            {photoAnalysis.masterRecommendation.pattern.shortLabel}
                          </span>
                          {activeMasterId !== photoAnalysis.masterRecommendation.pattern.id && (
                            <button
                              type="button"
                              onClick={() =>
                                void loadMasterPattern(photoAnalysis.masterRecommendation!.pattern, {
                                  reasonToast: `Đã chuyển sang Rập Gốc "${photoAnalysis.masterRecommendation!.pattern.shortLabel}"`,
                                })
                              }
                              className="px-2 py-0.5 rounded bg-teal-600 text-white hover:bg-teal-700 text-[10px] font-bold cursor-pointer"
                            >
                              Áp dụng ngay
                            </button>
                          )}
                        </div>
                        <div className="text-slate-600">
                          {photoAnalysis.masterRecommendation.reasons.join(" · ")}
                        </div>
                      </div>
                    )}
                    <div className="font-medium text-amber-900">{photoAnalysis.summary}</div>
                    {photoAnalysis.anatomicalCut && (
                      <div className="text-[10.5px] font-semibold text-sky-900 bg-sky-50/90 border border-sky-200 rounded-lg px-2 py-1">
                        Định vị mốc Cổ/Nách/Lai:{" "}
                        {photoAnalysis.anatomicalCut.reason}
                      </div>
                    )}
                    {photoAnalysis.missingAiKey && (
                      <div className="text-[10px] text-amber-700">
                        * Đang dùng nhận diện cục bộ vì Supabase chưa gắn secret GEMINI_API_KEY cho Edge Function analyze-garment-photo.
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {photoAnalysis.colors.map((c, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-amber-200 text-[10.5px] font-semibold"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-slate-300"
                            style={{ backgroundColor: c.hex }}
                          />
                          {c.labelVi} ({c.ratioPct}%)
                          {c.matchedKhoVai ? ` → ${c.matchedKhoVai.maVT}` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11.5px] text-slate-500 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 border border-slate-200 dark:border-slate-700">
                    Upload ảnh mẫu áo để AI tự phát hiện vùng phối màu (Tay / Cổ / Thân cắt ngang) và khớp với Kho Vải.
                  </div>
                )}

                <div className="space-y-1.5">
                  {(["chinh", "phoi1", "phoi2"] as FabricColorGroup[]).map((g) => (
                    <div key={g} className="flex items-center gap-2">
                      <span
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded border w-20 text-center shrink-0 ${COLOR_GROUP_META[g].badgeClass}`}
                      >
                        {COLOR_GROUP_META[g].label}
                      </span>
                      <select
                        value={selectedSkuByGroup[g]}
                        onChange={(e) =>
                          setSelectedSkuByGroup((prev) => ({ ...prev, [g]: e.target.value }))
                        }
                        className="input flex-1 text-[11px] py-1"
                      >
                        <option value="">— Chọn mã vải kho (tùy chọn) —</option>
                        {khoVai.map((v) => (
                          <option key={v.maVT} value={v.maVT}>
                            {v.maVT} · {v.mauSac || v.tenVT} (Tồn: {v.tonKho}kg)
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* BƯỚC 3: PHÂN MẢNH & THÊM ĐƯỜNG CẮT PHỐI MỚI (+0.7CM) */}
          {parsedPlt && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-fuchsia-600 text-white text-xs flex items-center justify-center">
                  3
                </span>
                Gán Vải Từng Mảnh &amp; Cắt Phối Mới (+0.7 cm Đường May)
              </h2>

              {/* Khung cắt chia mảnh rập mới */}
              <div className="rounded-xl bg-fuchsia-50/70 dark:bg-fuchsia-950/20 border border-fuchsia-200 dark:border-fuchsia-800 p-3 space-y-2.5">
                <div className="text-xs font-bold text-fuchsia-900 dark:text-fuchsia-200 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Tách mảnh rập gốc theo đường cắt mới (tự bù +0.7 cm mỗi mép cắt)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={selectedCutTarget}
                    onChange={(e) => setSelectedCutTarget(e.target.value)}
                    className="input text-xs font-semibold"
                  >
                    {parsedPlt.templates.map((t) => (
                      <option key={t.pieceName} value={t.pieceName}>
                        {t.pieceName} ({t.samplePiece.widthCm}×{t.samplePiece.heightCm} cm)
                      </option>
                    ))}
                  </select>
                  <select
                    value={cutAxis}
                    onChange={(e) => setCutAxis(e.target.value as SpliceCutAxis)}
                    className="input text-xs font-semibold"
                  >
                    <option value="horizontal">Cắt Ngang trên hình (Y)</option>
                    <option value="vertical">Cắt Dọc trên hình / Cắt Thân Áo Ngang Ngực (X)</option>
                    <option value="diagonal">Cắt Xéo / Cúp Chéo</option>
                    <option value="v_cut">Cắt Chữ V (Cúp Ngực V)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>Vị trí cắt: {cutPosPct}%</span>
                      <span className="text-fuchsia-700 font-bold">+0.7 cm/mép</span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      value={cutPosPct}
                      onChange={(e) => setCutPosPct(Number(e.target.value))}
                      className="w-full accent-fuchsia-600"
                    />
                  </div>
                  {(cutAxis === "diagonal" || cutAxis === "v_cut") && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-700">
                        {cutAxis === "v_cut" ? "Độ sâu đỉnh V" : "Độ xéo đường cắt"}:{" "}
                        {cutDiagDelta > 0 ? `+${cutDiagDelta}` : cutDiagDelta}%
                      </div>
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={cutDiagDelta}
                        onChange={(e) => setCutDiagDelta(Number(e.target.value))}
                        className="w-full accent-fuchsia-600"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-semibold">Nửa A:</span>
                    <select
                      value={cutPartAGroup}
                      onChange={(e) => setCutPartAGroup(e.target.value as FabricColorGroup)}
                      className="input py-1 text-[11px] font-bold"
                    >
                      <option value="chinh">Chính</option>
                      <option value="phoi1">Phối 1</option>
                      <option value="phoi2">Phối 2</option>
                    </select>
                    <span className="font-semibold ml-1">Nửa B:</span>
                    <select
                      value={cutPartBGroup}
                      onChange={(e) => setCutPartBGroup(e.target.value as FabricColorGroup)}
                      className="input py-1 text-[11px] font-bold"
                    >
                      <option value="chinh">Chính</option>
                      <option value="phoi1">Phối 1</option>
                      <option value="phoi2">Phối 2</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSpliceRule}
                    className="px-3 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Áp dụng đường cắt
                  </button>
                </div>

                {spliceRules.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-fuchsia-200/70">
                    {spliceRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between text-[11px] bg-white px-2.5 py-1 rounded-lg border border-fuchsia-200"
                      >
                        <span className="font-semibold text-fuchsia-900 truncate">
                          ✂ {rule.targetPieceName} · {rule.axis} {rule.positionPct}% (+{rule.seamAllowanceCm}cm)
                        </span>
                        <button
                          type="button"
                          onClick={() => setSpliceRules((prev) => prev.filter((r) => r.id !== rule.id))}
                          className="text-rose-600 hover:text-rose-800 ml-2 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Danh sách tất cả chi tiết rập trong file .PLT */}
              {photoAnalysis && (
                <div className="flex items-center justify-between text-[11px] bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Đang bật {Object.values(pieceConfigs).filter((c) => c.enabled).length}/{parsedPlt.templates.length} mảnh theo ảnh mẫu
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPieceConfigs((prev) => {
                        const next = { ...prev };
                        for (const k of Object.keys(next)) {
                          next[k] = { ...next[k], enabled: true };
                        }
                        return next;
                      })
                    }
                    className="text-teal-700 hover:underline font-bold cursor-pointer"
                  >
                    Bật lại toàn bộ mảnh
                  </button>
                </div>
              )}
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                {parsedPlt.templates.map((tpl) => {
                  const cfg = pieceConfigs[tpl.pieceName] || {
                    enabled: true,
                    group: tpl.defaultGroup,
                    multiplier: 1,
                  };
                  const hasSplit = spliceRules.some((r) => r.targetPieceName === tpl.pieceName);
                  const aiSuggestion = photoAnalysis?.assignments.find((a) => a.pieceName === tpl.pieceName);
                  return (
                    <div
                      key={tpl.pieceName}
                      className={`p-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                        !cfg.enabled ? "opacity-50 bg-slate-50 dark:bg-slate-800/40" : ""
                      }`}
                    >
                      <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cfg.enabled}
                          onChange={(e) =>
                            setPieceConfigs((prev) => ({
                              ...prev,
                              [tpl.pieceName]: { ...cfg, enabled: e.target.checked },
                            }))
                          }
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                            <span className="truncate">{tpl.pieceName}</span>
                            {aiSuggestion?.isTrimOnly && (
                              <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                                Bo dệt
                              </span>
                            )}
                            {!cfg.enabled && (
                              <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-slate-200 text-slate-600 shrink-0">
                                Bỏ theo mẫu
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {tpl.sizes.join(", ")} · {tpl.samplePiece.widthCm}×{tpl.samplePiece.heightCm} cm
                            {hasSplit ? " · Đã tách cắt +0.7cm" : ""}
                            {aiSuggestion ? ` · ${aiSuggestion.reason}` : ""}
                          </div>
                        </div>
                      </label>

                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          title="Số mảnh trên 1 SP"
                          value={cfg.multiplier}
                          onChange={(e) =>
                            setPieceConfigs((prev) => ({
                              ...prev,
                              [tpl.pieceName]: { ...cfg, multiplier: Number(e.target.value) || 1 },
                            }))
                          }
                          className="text-[10px] font-bold border border-slate-200 rounded px-1 py-0.5 bg-white"
                        >
                          <option value={1}>×1</option>
                          <option value={2}>×2</option>
                          <option value={4}>×4</option>
                        </select>
                        {!hasSplit &&
                          (["chinh", "phoi1", "phoi2"] as FabricColorGroup[]).map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() =>
                                setPieceConfigs((prev) => ({
                                  ...prev,
                                  [tpl.pieceName]: { ...cfg, group: g },
                                }))
                              }
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border cursor-pointer ${
                                cfg.group === g
                                  ? COLOR_GROUP_META[g].badgeClass
                                  : "bg-white text-slate-400 border-slate-200"
                              }`}
                            >
                              {g === "chinh" ? "Chính" : g === "phoi1" ? "P1" : "P2"}
                            </button>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={isNestingRunning}
                onClick={handleRunAutoNesting}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 disabled:opacity-60 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-200" />
                {isNestingRunning ? (nestingProgressLabel || "Đang tối ưu nhiều áo trên sơ đồ...") : "Tự Động Tách Rập & Giác Sơ Đồ Xuất .PLT"}
              </button>
            </div>
          )}
        </div>

        {/* CỘT PHẢI: XEM VECTOR RẬP & BÀN GIÁC SƠ ĐỒ */}
        <div className="xl:col-span-7 space-y-4">
          {/* Thanh chuyển Tab */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5 print:hidden">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setActiveRightTab("pieces")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeRightTab === "pieces"
                    ? "bg-teal-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Mảnh Rập &amp; Đường Cắt ({processedPreviewPieces.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveRightTab("markers")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeRightTab === "markers"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Sơ Đồ Giác Tự Động ({nestedMarkers.length})
              </button>
            </div>

            {parsedPlt && activeRightTab === "pieces" && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-500">Xem Size:</span>
                {Object.keys(sizeQuantities).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPreviewSize(sz)}
                    className={`px-2 py-0.5 rounded-lg font-bold cursor-pointer ${
                      previewSize === sz
                        ? "bg-teal-100 text-teal-800 border border-teal-300"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            )}

            {nestedMarkers.length > 0 && activeRightTab === "markers" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setMarkerColorMode("by-size")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      markerColorMode === "by-size"
                        ? "bg-teal-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Màu theo Size (Optitex)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarkerColorMode("by-group")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      markerColorMode === "by-group"
                        ? "bg-teal-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Màu theo Khối Vải
                  </button>
                </div>
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                  {([100, 160, 240] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setMarkerZoomPct(z)}
                      className={`px-2 py-1 rounded-lg cursor-pointer ${
                        markerZoomPct === z
                          ? "bg-slate-800 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {z === 100 ? "Khớp khung" : `${z}%`}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  In Bản Vẽ Sơ Đồ
                </button>
              </div>
            )}
          </div>

          {!parsedPlt ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
              <Scissors className="w-12 h-12 mx-auto text-teal-500 opacity-70" />
              <h3 className="text-base font-black text-slate-800 dark:text-white">
                Bắt đầu bằng cách nạp 1 file .PLT Rập Gốc của xưởng
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Hệ thống đọc trực tiếp file HPGL (.PLT) chuẩn 400 units/cm từ Optitex/Gerber, bóc tách từng mảnh theo Size, cho phép AI nhận diện phối màu từ ảnh mẫu áo, cắt thêm +0.7 cm đường may và tự giác xuất file .PLT đưa thẳng ra máy cắt/vẽ sơ đồ.
              </p>
              <button
                type="button"
                onClick={() => pltInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Chọn file .PLT ngay
              </button>
            </div>
          ) : activeRightTab === "pieces" ? (
            <CadPieceViewport
              items={processedPreviewPieces}
              colorGroupMeta={COLOR_GROUP_META}
              templates={parsedPlt.templates}
              pieceConfigs={pieceConfigs}
              spliceRules={spliceRules}
            />
          ) : nestedMarkers.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
              <Layers className="w-10 h-10 mx-auto text-emerald-500 opacity-70" />
              <div className="text-sm font-bold text-slate-700">
                Nhấn nút &ldquo;Tự Động Tách Rập &amp; Giác Sơ Đồ Xuất .PLT&rdquo; ở bên trái để hệ thống sắp xếp bàn giác.
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {nestedMarkers.map((marker) => {
                const meta = COLOR_GROUP_META[marker.colorGroup];
                const vaiSku = selectedSkuByGroup[marker.colorGroup];
                const vaiObj = vaiSku ? khoVai.find((v) => v.maVT === vaiSku) : undefined;
                const candidates = multiCandidatesByGroup[marker.colorGroup] || [];
                const uBadgeClass =
                  marker.utilizationPct >= 90
                    ? "bg-emerald-600 text-white border-emerald-700"
                    : marker.utilizationPct >= 80
                      ? "bg-teal-100 text-teal-800 border-teal-300"
                      : "bg-amber-100 text-amber-800 border-amber-300";
                const svgStartX = 1360;
                const svgContentW = Math.max(
                  3600,
                  Math.round(marker.lengthCm * HPGL_UNITS_PER_CM) + 80
                );
                const svgHUnits = Math.round(marker.fabricWidthCm * HPGL_UNITS_PER_CM);
                const aspectLW = marker.lengthCm / Math.max(1, marker.fabricWidthCm);
                const isPortraitOrShort = aspectLW < 1.15;
                const baseWidthPct = isPortraitOrShort
                  ? Math.max(38, Math.min(82, Math.round(aspectLW * 74)))
                  : 100;
                const scaledWidthCss =
                  markerZoomPct === 100
                    ? `${baseWidthPct}%`
                    : `${Math.round((baseWidthPct * markerZoomPct) / 100)}%`;
                const lenMeters = Math.floor(marker.lengthCm / 100);
                const lenRemCm = (marker.lengthCm - lenMeters * 100).toFixed(2);

                return (
                  <div
                    key={marker.colorGroup}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 break-inside-avoid"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-xs font-black px-2.5 py-0.5 rounded-full border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          <span className={`text-xs font-black px-2.5 py-0.5 rounded-full border ${uBadgeClass}`}>
                            U = {marker.utilizationPct.toFixed(2)}%
                          </span>
                          {vaiObj && (
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                              {vaiObj.maVT} · {vaiObj.mauSac || vaiObj.tenVT}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 font-mono">
                          W={marker.fabricWidthCm.toFixed(2)}CM · L={marker.lengthCm.toFixed(2)}CM ·{" "}
                          {marker.totalSpInMarker} SP · {marker.totalPieces} mảnh · Định mức{" "}
                          <strong className="text-teal-700">{marker.dinhMucKgPerSp} kg/SP</strong>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const safeName = marker.markerName.replace(/[^a-zA-Z0-9_-]/g, "_") + ".PLT";
                          downloadTextFile(marker.pltContent, safeName);
                          toast.success(`Đã tải file sơ đồ "${safeName}" chuẩn HPGL (.PLT)!`);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 shadow cursor-pointer print:hidden"
                      >
                        <Download className="w-4 h-4" />
                        Tải .PLT ({meta.label})
                      </button>
                    </div>

                    {candidates.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-slate-50 dark:bg-slate-800/70 rounded-xl p-2 border border-slate-200 dark:border-slate-700 print:hidden">
                        <span className="font-bold text-slate-600">So sánh số áo/bàn:</span>
                        {candidates.map((cand) => {
                          const active = cand.result.markerName === marker.markerName;
                          return (
                            <button
                              key={cand.multiplier}
                              type="button"
                              onClick={() =>
                                setNestedMarkers((prev) =>
                                  prev.map((m) => (m.colorGroup === marker.colorGroup ? cand.result : m))
                                )
                              }
                              className={`px-2 py-0.5 rounded-lg font-bold border cursor-pointer ${
                                active
                                  ? "bg-emerald-600 text-white border-emerald-700"
                                  : "bg-white text-slate-700 border-slate-200 hover:bg-emerald-50"
                              }`}
                            >
                              ×{cand.multiplier} ({cand.totalSp} SP): U={cand.result.utilizationPct}% ·{" "}
                              {cand.result.dinhMucKgPerSp}kg/SP
                              {!cand.fitsMaxTableLength ? " (> dài bàn)" : ""}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {marker.utilizationPct < 88 && (
                      <div className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200 rounded-xl px-3 py-1.5 print:hidden">
                        {marker.totalPieces <= 20
                          ? "Bàn ít chi tiết hoặc đường cong tách rời nên bị giới hạn hình học theo từng mảnh. Mẹo tăng U%: tăng bội số bàn (×2/×3/×4) hoặc bấm 'Ghép Thêm .PLT' để trộn thêm mã áo/chi tiết nhỏ lấp khe hở."
                          : "Mẹo tiệm cận 88–90%: bấm 'Ghép Thêm .PLT' để trộn thêm chi tiết nhỏ (cổ, trụ, túi, tay) lấp khoảng trống giữa các thân lớn hoặc tăng bội số áo trên bàn dài."}
                      </div>
                    )}

                    {/* Chú thích màu theo Size (y hệt Optitex) */}
                    {markerColorMode === "by-size" && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] print:hidden">
                        <span className="font-bold text-slate-500">Màu Size:</span>
                        {Array.from(
                          marker.placedPieces.reduce((map, pl) => {
                            map.set(pl.piece.size, (map.get(pl.piece.size) || 0) + 1);
                            return map;
                          }, new Map<string, number>())
                        ).map(([sz, count]) => {
                          const st = getOptitexSizeStyle(sz);
                          return (
                            <span
                              key={sz}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 font-bold text-slate-700"
                            >
                              <span
                                className="w-3 h-3 rounded-sm border border-slate-800"
                                style={{ backgroundColor: st.fill }}
                              />
                              {sz} ({count})
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Bản vẽ SVG toàn bàn sơ đồ (cắt sát viewBox chuẩn tỷ lệ L:W như Optitex) */}
                    <div className="rounded-xl border border-slate-300 bg-white p-3 overflow-x-auto space-y-2">
                      <div
                        className="text-center text-xs font-bold tracking-wide text-slate-700"
                        style={{ width: scaledWidthCss, minWidth: isPortraitOrShort ? "280px" : "600px" }}
                      >
                        {marker.markerName.replace(/^MK:/, "")}
                      </div>
                      <svg
                        viewBox={`${svgStartX} 0 ${svgContentW} ${svgHUnits}`}
                        style={{
                          width: scaledWidthCss,
                          minWidth: isPortraitOrShort ? "280px" : "600px",
                          aspectRatio: `${svgContentW} / ${svgHUnits}`,
                          maxHeight: markerZoomPct === 100 ? "420px" : `${Math.round(420 * (markerZoomPct / 100))}px`,
                        }}
                        className="bg-white block"
                        preserveAspectRatio="xMinYMid meet"
                      >
                        <rect
                          x={1374}
                          y={0}
                          width={svgContentW - 28}
                          height={svgHUnits}
                          fill="#ffffff"
                          stroke="#0f172a"
                          strokeWidth={90}
                        />
                        {marker.placedPieces.map((pl, pIdx) => {
                          const ptsStr = renderPointsString(pl.placedPolygon, svgHUnits);
                          const xs = pl.placedPolygon.map((p) => p.x);
                          const ys = pl.placedPolygon.map((p) => svgHUnits - p.y);
                          const minPx = Math.min(...xs);
                          const maxPx = Math.max(...xs);
                          const minPy = Math.min(...ys);
                          const maxPy = Math.max(...ys);
                          const pw = maxPx - minPx;
                          const ph = maxPy - minPy;
                          const cx = (minPx + maxPx) / 2;
                          const cy = (minPy + maxPy) / 2;
                          const sizeStyle = getOptitexSizeStyle(pl.piece.size);
                          const fillColor = markerColorMode === "by-size" ? sizeStyle.fill : meta.fillHex;
                          const strokeColor = markerColorMode === "by-size" ? "#1e293b" : meta.strokeHex;
                          const labelColor = markerColorMode === "by-size" ? sizeStyle.text : "#0f172a";
                          const fontSize = Math.max(240, Math.min(680, Math.round(Math.min(pw, ph) * 0.18)));
                          const showLabel = pw >= 1600 && ph >= 1200;

                          return (
                            <g key={pIdx}>
                              <polygon
                                points={ptsStr}
                                fill={fillColor}
                                stroke={strokeColor}
                                strokeWidth={52}
                                strokeLinejoin="round"
                              />
                              {pl.placedInternals.map((ln, lIdx) => (
                                <polyline
                                  key={lIdx}
                                  points={renderPointsString(ln, svgHUnits)}
                                  fill="none"
                                  stroke={markerColorMode === "by-size" ? "rgba(255,255,255,0.85)" : "#475569"}
                                  strokeWidth={36}
                                  strokeDasharray="240 140"
                                />
                              ))}
                              {showLabel && (
                                <text
                                  x={cx}
                                  y={cy}
                                  textAnchor="middle"
                                  dominantBaseline="middle"
                                  fontSize={fontSize}
                                  fontWeight="800"
                                  fill={labelColor}
                                >
                                  {pl.piece.size} ({pl.rotationDeg}°)
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                      <div className="flex justify-end">
                        <div className="text-[11px] leading-tight font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-left">
                          <div>Marker Length: {lenMeters} m {lenRemCm} cm</div>
                          <div>Fabric Width: {marker.fabricWidthCm.toFixed(2)}</div>
                          <div>Total Utilization: <strong>{marker.utilizationPct.toFixed(2)}%</strong></div>
                          <div>Unplaced/Placed Pieces: 0/{marker.totalPieces}</div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Sẵn sàng đẩy vào máy cắt/vẽ sơ đồ nhận file .PLT
                      </span>
                      <span>
                        Tiêu hao ước tính bàn giác này:{" "}
                        <strong>
                          {(marker.lengthCm / Math.max(1, cmPerKg)).toFixed(2)} kg vải
                        </strong>{" "}
                        cho {marker.totalSpInMarker} SP
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
