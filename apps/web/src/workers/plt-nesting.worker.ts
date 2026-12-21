import {
  autoNestMarker,
  optimizeMultiGarmentMarker,
  type AutoNestOptions,
  type FabricColorGroup,
  type MultiGarmentSearchCandidate,
  type NestedMarkerResult,
  type NestingPieceInput,
} from "@/lib/plt-pattern-engine";
import {
  loadSparrowWasmModule,
  runSparrowWasmNesting,
  type NestingEngineMode,
} from "@/lib/plt-sparrow-wasm";

export type PltWorkerJobItem = {
  bucketKey: string;
  groupKey: FabricColorGroup;
  groupLabel: string;
  mode: "auto" | "manual";
  groupItems: NestingPieceInput[];
  engineMode?: NestingEngineMode;
  sparrowTimeBudgetSec?: number;
  baseOrigin?: string;
  options: AutoNestOptions & { maxTableLengthCm: number; maxMultiplier?: number };
};

export type PltWorkerResponse =
  | { type: "progress"; label: string }
  | {
      type: "done";
      results: NestedMarkerResult[];
      candMap: Record<string, MultiGarmentSearchCandidate[]>;
      wasmFallbackNotice?: string;
    }
  | { type: "error"; message: string };

self.onmessage = async (event: MessageEvent<{ jobs: PltWorkerJobItem[] }>) => {
  try {
    const jobs = event.data?.jobs || [];
    const results: NestedMarkerResult[] = [];
    const candMap: Record<string, MultiGarmentSearchCandidate[]> = {};
    let wasmChecked = false;
    let wasmAvailable = false;
    let wasmFallbackNotice: string | undefined;

    for (const job of jobs) {
      const wantSparrow = job.engineMode === "sparrow-wasm";
      const budgetSec = Math.max(3, Math.min(60, job.sparrowTimeBudgetSec || 15));
      const mapKey = job.bucketKey || job.groupKey;

      if (wantSparrow && !wasmChecked) {
        self.postMessage({
          type: "progress",
          label: "Đang nạp lõi Sparrow WASM (Rust)...",
        } satisfies PltWorkerResponse);
        const mod = await loadSparrowWasmModule(job.baseOrigin);
        wasmChecked = true;
        wasmAvailable = mod !== null;
        if (!wasmAvailable) {
          wasmFallbackNotice =
            "Chưa có file sparrow_wasm_bg.wasm trong /wasm/sparrow/ — đã tự động chạy lõi JS tối ưu.";
          self.postMessage({
            type: "progress",
            label: "Chưa có file sparrow_wasm_bg.wasm — tự động chuyển sang lõi JS...",
          } satisfies PltWorkerResponse);
        }
      }

      if (job.mode === "auto") {
        self.postMessage({
          type: "progress",
          label: `Đang dò bội số tối ưu cho ${job.groupLabel} (JS khảo sát)...`,
        } satisfies PltWorkerResponse);
        const opt = optimizeMultiGarmentMarker(job.groupItems, job.options);
        const jsBest = opt.best;
        let finalBest: NestedMarkerResult = { ...jsBest.result, engineUsed: "js-fast" };
        opt.candidates = opt.candidates.map((c) => ({
          ...c,
          result: { ...c.result, engineUsed: "js-fast" },
        }));

        if (wantSparrow && wasmAvailable) {
          const bestMult = jsBest.multiplier;
          self.postMessage({
            type: "progress",
            label: `Sparrow WASM đang nén sâu ${job.groupLabel} ×${bestMult} (~${budgetSec}s)...`,
          } satisfies PltWorkerResponse);
          try {
            const scaledItems = job.groupItems.map((it) => ({
              ...it,
              quantity: it.quantity * bestMult,
            }));
            const sparrowRes = await runSparrowWasmNesting(
              scaledItems,
              {
                ...job.options,
                markerName: `${job.options.markerName}-X${bestMult}`,
                totalSpInMarker: job.options.totalSpInMarker * bestMult,
                productSpScale: (job.options.productSpScale || 1) * bestMult,
              },
              budgetSec,
              job.baseOrigin
            );
            // Hybrid Best-of-Both: chỉ giữ bản Sparrow nếu U% cao hơn hoặc bằng JS (và vẫn trong chiều dài bàn)
            if (
              sparrowRes &&
              sparrowRes.totalPieces === finalBest.totalPieces &&
              sparrowRes.utilizationPct >= finalBest.utilizationPct &&
              sparrowRes.lengthCm <= job.options.maxTableLengthCm * 1.05
            ) {
              finalBest = sparrowRes;
              const matchCand = opt.candidates.find((c) => c.multiplier === bestMult);
              if (matchCand) {
                matchCand.result = sparrowRes;
                matchCand.fitsMaxTableLength = sparrowRes.lengthCm <= job.options.maxTableLengthCm;
              }
            }
          } catch (err) {
            wasmFallbackNotice =
              err instanceof Error
                ? `Sparrow WASM gặp lỗi ở ${job.groupLabel}, đã giữ kết quả JS: ${err.message}`
                : `Sparrow WASM gặp lỗi ở ${job.groupLabel}, đã giữ kết quả JS.`;
          }
        }

        candMap[mapKey] = opt.candidates;
        results.push(finalBest);
      } else {
        let finalRes: NestedMarkerResult | null = null;
        if (wantSparrow && wasmAvailable) {
          self.postMessage({
            type: "progress",
            label: `Sparrow WASM đang nén ${job.groupLabel} (~${budgetSec}s)...`,
          } satisfies PltWorkerResponse);
          try {
            const sparrowRes = await runSparrowWasmNesting(
              job.groupItems,
              job.options,
              budgetSec,
              job.baseOrigin
            );
            if (sparrowRes) {
              finalRes = sparrowRes;
            }
          } catch (err) {
            wasmFallbackNotice =
              err instanceof Error
                ? `Sparrow WASM gặp lỗi ở ${job.groupLabel}, đã fallback sang JS: ${err.message}`
                : `Sparrow WASM gặp lỗi ở ${job.groupLabel}, đã fallback sang JS.`;
          }
        }

        if (!finalRes) {
          self.postMessage({
            type: "progress",
            label: `Đang tối ưu ${job.groupLabel} (Column-Mix + Simulated Annealing)...`,
          } satisfies PltWorkerResponse);
          finalRes = {
            ...autoNestMarker(job.groupItems, job.options),
            engineUsed: "js-fast",
          };
        }

        candMap[mapKey] = [
          {
            multiplier: 1,
            totalSp: job.options.totalSpInMarker,
            result: finalRes,
            fitsMaxTableLength: finalRes.lengthCm <= job.options.maxTableLengthCm,
          },
        ];
        results.push(finalRes);
      }
    }

    self.postMessage({
      type: "done",
      results,
      candMap,
      wasmFallbackNotice,
    } satisfies PltWorkerResponse);
  } catch (err) {
    self.postMessage({
      type: "error",
      message: err instanceof Error ? err.message : "Lỗi worker giác sơ đồ",
    } satisfies PltWorkerResponse);
  }
};
