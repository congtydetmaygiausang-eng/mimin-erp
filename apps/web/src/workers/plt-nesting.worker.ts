import {
  autoNestMarker,
  optimizeMultiGarmentMarker,
  type AutoNestOptions,
  type FabricColorGroup,
  type MultiGarmentSearchCandidate,
  type NestedMarkerResult,
  type NestingPieceInput,
} from "@/lib/plt-pattern-engine";

export type PltWorkerJobItem = {
  bucketKey: string;
  groupKey: FabricColorGroup;
  groupLabel: string;
  mode: "auto" | "manual";
  groupItems: NestingPieceInput[];
  options: AutoNestOptions & { maxTableLengthCm: number; maxMultiplier?: number };
};

export type PltWorkerResponse =
  | { type: "progress"; label: string }
  | {
      type: "done";
      results: NestedMarkerResult[];
      candMap: Record<string, MultiGarmentSearchCandidate[]>;
    }
  | { type: "error"; message: string };

self.onmessage = (event: MessageEvent<{ jobs: PltWorkerJobItem[] }>) => {
  try {
    const jobs = event.data?.jobs || [];
    const results: NestedMarkerResult[] = [];
    const candMap: Record<string, MultiGarmentSearchCandidate[]> = {};

    for (const job of jobs) {
      self.postMessage({
        type: "progress",
        label: `Đang tối ưu ${job.groupLabel} (Column-Mix + Simulated Annealing)...`,
      } satisfies PltWorkerResponse);

      const mapKey = job.bucketKey || job.groupKey;
      if (job.mode === "auto") {
        const opt = optimizeMultiGarmentMarker(job.groupItems, job.options);
        candMap[mapKey] = opt.candidates;
        results.push(opt.best.result);
      } else {
        const res = autoNestMarker(job.groupItems, job.options);
        candMap[mapKey] = [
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

    self.postMessage({ type: "done", results, candMap } satisfies PltWorkerResponse);
  } catch (err) {
    self.postMessage({
      type: "error",
      message: err instanceof Error ? err.message : "Lỗi worker giác sơ đồ",
    } satisfies PltWorkerResponse);
  }
};
