"use client";

import { useState } from "react";
import { LayoutGrid, Maximize2, Printer, Ruler, Table2, X } from "lucide-react";
import {
  HPGL_UNITS_PER_CM,
  computeGerberPieceAnnotations,
  type FabricColorGroup,
  type PatternSpliceRule,
  type PltPatternTemplate,
  type PltPiece,
} from "@/lib/plt-pattern-engine";

export type CadPreviewPieceItem = {
  piece: PltPiece;
  group: FabricColorGroup;
  multiplier: number;
  isSplitResult: boolean;
  template?: PltPatternTemplate;
};

type GroupMeta = {
  label: string;
  badgeClass: string;
  fillHex: string;
  strokeHex: string;
};

const SIZE_GRADE_COLORS = ["#0f766e", "#2563eb", "#d97706", "#dc2626", "#7c3aed", "#0891b2"];

function toSvgPts(pts: { x: number; y: number }[], maxH: number): string {
  return pts.map((p) => `${p.x.toFixed(0)},${(maxH - p.y).toFixed(0)}`).join(" ");
}

function CadPieceSvg({
  piece,
  fillHex,
  strokeHex,
  multiplier,
  heightClass = "h-56",
  detailed = false,
}: {
  piece: PltPiece;
  fillHex: string;
  strokeHex: string;
  multiplier: number;
  heightClass?: string;
  detailed?: boolean;
}) {
  const padLeft = Math.max(900, Math.round(piece.widthUnits * 0.16));
  const padTop = Math.max(900, Math.round(piece.heightUnits * 0.22));
  const padRight = Math.max(450, Math.round(piece.widthUnits * 0.08));
  const padBottom = Math.max(450, Math.round(piece.heightUnits * 0.12));

  const vbX = -padLeft;
  const vbY = -padTop;
  const vbW = Math.max(1800, piece.widthUnits + padLeft + padRight);
  const vbH = Math.max(1600, piece.heightUnits + padTop + padBottom);
  const strokeW = Math.max(28, vbW / 180);
  const fontSz = Math.max(300, Math.min(720, Math.round(vbW / 24)));
  const smallFont = Math.round(fontSz * 0.86);

  // Tọa độ đường canh sợi ngang qua tâm mảnh (quy tắc 0° / 180° xưởng MIMIN)
  const grainY = piece.heightUnits * 0.5;
  const grainX1 = piece.widthUnits * 0.18;
  const grainX2 = piece.widthUnits * 0.82;
  const arrowSize = Math.max(140, Math.round(vbW / 65));

  // Thước ngang (Dài X) đặt phía trên mảnh rập
  const dimTopY = -Math.round(padTop * 0.45);
  // Thước dọc (Rộng Y) đặt bên trái mảnh rập
  const dimLeftX = -Math.round(padLeft * 0.42);
  const gridStepUnits = HPGL_UNITS_PER_CM * 5; // lưới 5 cm chuẩn CAD

  return (
    <div className={`bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-1.5 ${heightClass} flex items-center justify-center`}>
      <svg viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`} className="w-full h-full" preserveAspectRatio="xMidYMid meet">
        {/* Lưới tọa độ kỹ thuật 5 cm */}
        <defs>
          <pattern
            id={`cad-grid-${piece.id}`}
            width={gridStepUnits}
            height={gridStepUnits}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${gridStepUnits} 0 L 0 0 0 ${gridStepUnits}`}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth={Math.max(10, strokeW * 0.3)}
            />
          </pattern>
        </defs>
        <rect x={0} y={0} width={piece.widthUnits} height={piece.heightUnits} fill={`url(#cad-grid-${piece.id})`} opacity={0.65} />

        {/* Thước Dài (X) phía trên */}
        <g stroke="#334155" strokeWidth={strokeW * 0.65} fill="none">
          <line x1={0} y1={0} x2={0} y2={dimTopY - arrowSize * 0.4} strokeDasharray={`${strokeW * 2},${strokeW * 2}`} opacity={0.5} />
          <line x1={piece.widthUnits} y1={0} x2={piece.widthUnits} y2={dimTopY - arrowSize * 0.4} strokeDasharray={`${strokeW * 2},${strokeW * 2}`} opacity={0.5} />
          <line x1={0} y1={dimTopY} x2={piece.widthUnits} y2={dimTopY} />
          <polyline points={`${arrowSize},${dimTopY - arrowSize * 0.45} 0,${dimTopY} ${arrowSize},${dimTopY + arrowSize * 0.45}`} />
          <polyline
            points={`${piece.widthUnits - arrowSize},${dimTopY - arrowSize * 0.45} ${piece.widthUnits},${dimTopY} ${piece.widthUnits - arrowSize},${dimTopY + arrowSize * 0.45}`}
          />
        </g>
        <rect
          x={piece.widthUnits / 2 - fontSz * 3.1}
          y={dimTopY - fontSz * 0.72}
          width={fontSz * 6.2}
          height={fontSz * 1.15}
          rx={fontSz * 0.2}
          fill="#ffffff"
          opacity={0.92}
        />
        <text
          x={piece.widthUnits / 2}
          y={dimTopY}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={smallFont}
          fontWeight="800"
          fill="#0f172a"
        >
          {piece.widthCm.toFixed(2)} cm
        </text>

        {/* Thước Rộng (Y) bên trái */}
        <g stroke="#334155" strokeWidth={strokeW * 0.65} fill="none">
          <line x1={0} y1={0} x2={dimLeftX - arrowSize * 0.4} y2={0} strokeDasharray={`${strokeW * 2},${strokeW * 2}`} opacity={0.5} />
          <line x1={0} y1={piece.heightUnits} x2={dimLeftX - arrowSize * 0.4} y2={piece.heightUnits} strokeDasharray={`${strokeW * 2},${strokeW * 2}`} opacity={0.5} />
          <line x1={dimLeftX} y1={0} x2={dimLeftX} y2={piece.heightUnits} />
          <polyline points={`${dimLeftX - arrowSize * 0.45},${arrowSize} ${dimLeftX},${0} ${dimLeftX + arrowSize * 0.45},${arrowSize}`} />
          <polyline
            points={`${dimLeftX - arrowSize * 0.45},${piece.heightUnits - arrowSize} ${dimLeftX},${piece.heightUnits} ${dimLeftX + arrowSize * 0.45},${piece.heightUnits - arrowSize}`}
          />
        </g>
        <text
          x={dimLeftX - fontSz * 0.4}
          y={piece.heightUnits / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={smallFont}
          fontWeight="800"
          fill="#0f172a"
          transform={`rotate(-90 ${dimLeftX - fontSz * 0.4} ${piece.heightUnits / 2})`}
        >
          {piece.heightCm.toFixed(2)} cm
        </text>

        {/* Đường cắt ngoài (Cut line) */}
        <polygon
          points={toSvgPts(piece.polygon, piece.heightUnits)}
          fill={fillHex}
          fillOpacity={0.78}
          stroke={strokeHex}
          strokeWidth={strokeW}
          strokeLinejoin="round"
        />

        {/* Đường thành phẩm nét đứt (Seam/Net line khi tách phối +0.7 cm) */}
        {piece.netPolygon && piece.netPolygon.length >= 3 && (
          <polygon
            points={toSvgPts(piece.netPolygon, piece.heightUnits)}
            fill="none"
            stroke="#be123c"
            strokeWidth={strokeW * 0.8}
            strokeDasharray={`${strokeW * 4},${strokeW * 3}`}
            strokeLinejoin="round"
          />
        )}

        {/* Mũi tên canh sợi, nét đứt & dấu bấm chuẩn Gerber AccuMark */}
        {(() => {
          const ann = computeGerberPieceAnnotations({
            piece,
            xUnits: 0,
            yUnits: 0,
            rotationDeg: 0,
            colorGroup: piece.defaultGroup,
            bundleCode: piece.bundleCode,
            placedPolygon: piece.polygon,
            placedInternals: piece.internals,
          });
          return (
            <>
              {ann.dashedInternals.map((ln, lIdx) => (
                <polyline
                  key={`d-${lIdx}`}
                  points={toSvgPts(ln, piece.heightUnits)}
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth={strokeW * 0.7}
                  strokeDasharray={`${strokeW * 3},${strokeW * 2}`}
                />
              ))}
              {ann.solidNotches.map((ln, nIdx) => (
                <polyline
                  key={`n-${nIdx}`}
                  points={toSvgPts(ln, piece.heightUnits)}
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth={strokeW * 0.75}
                />
              ))}
              {ann.grainArrow && (
                <g opacity={0.85}>
                  <line
                    x1={ann.grainArrow.start.x}
                    y1={piece.heightUnits - ann.grainArrow.start.y}
                    x2={ann.grainArrow.tip.x}
                    y2={piece.heightUnits - ann.grainArrow.tip.y}
                    stroke="#0f172a"
                    strokeWidth={strokeW * 0.75}
                  />
                  <polygon
                    points={`${ann.grainArrow.tip.x.toFixed(0)},${(piece.heightUnits - ann.grainArrow.tip.y).toFixed(0)} ${ann.grainArrow.wing1.x.toFixed(0)},${(piece.heightUnits - ann.grainArrow.wing1.y).toFixed(0)} ${ann.grainArrow.wing2.x.toFixed(0)},${(piece.heightUnits - ann.grainArrow.wing2.y).toFixed(0)}`}
                    fill="#0f172a"
                  />
                </g>
              )}
            </>
          );
        })()}

        {/* Nhãn thông số chuẩn CAD giữa lòng mảnh */}
        <text
          x={piece.widthUnits / 2}
          y={grainY - fontSz * (detailed ? 0.85 : 0.75)}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={fontSz * 0.92}
          fontWeight="800"
          fill="#0f172a"
        >
          {piece.pieceName.slice(0, 26)}
        </text>
        <text
          x={piece.widthUnits / 2}
          y={grainY + fontSz * 0.95}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={smallFont * 0.92}
          fontWeight="700"
          fill="#334155"
        >
          Size {piece.size} · Bó {piece.bundleCode} · ×{multiplier}/áo
        </text>
      </svg>
    </div>
  );
}

export function CadPieceViewport({
  items,
  colorGroupMeta,
  templates,
  pieceConfigs,
  spliceRules,
}: {
  items: CadPreviewPieceItem[];
  colorGroupMeta: Record<FabricColorGroup, GroupMeta>;
  templates: PltPatternTemplate[];
  pieceConfigs: Record<string, { enabled: boolean; group: FabricColorGroup; multiplier: number }>;
  spliceRules: PatternSpliceRule[];
}) {
  const [viewMode, setViewMode] = useState<"cards" | "spec_table">("cards");
  const [inspectTarget, setInspectTarget] = useState<CadPreviewPieceItem | null>(null);

  return (
    <div className="space-y-3">
      {/* Thanh công cụ CAD: Chuyển Lưới CAD <-> Bảng Thông Số Nhảy Size */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 print:hidden">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
          <Ruler className="w-3.5 h-3.5 text-teal-600" />
          <span>Chuẩn thông số CAD: Dài(X) · Rộng(Y) · Chu vi(cm) · Diện tích(cm²) · Canh sợi 0°/180°</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
              viewMode === "cards"
                ? "bg-teal-600 text-white border-teal-700"
                : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Bản Vẽ CAD
          </button>
          <button
            type="button"
            onClick={() => setViewMode("spec_table")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
              viewMode === "spec_table"
                ? "bg-teal-600 text-white border-teal-700"
                : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Bảng Thông Số &amp; Nhảy Size
          </button>
        </div>
      </div>

      {viewMode === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((item, idx) => {
            const { piece, group, multiplier, isSplitResult } = item;
            const meta = colorGroupMeta[group];
            return (
              <div
                key={`${piece.id}-${idx}`}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                      {piece.productCode && (
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-800 text-white shrink-0">
                          {piece.productCode}
                        </span>
                      )}
                      <span className="truncate">{piece.pieceName}</span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span className="font-bold text-slate-700 dark:text-slate-300">Size {piece.size}</span>
                      <span>· Bó {piece.bundleCode}</span>
                      <span>· ×{multiplier} mảnh/SP</span>
                      {piece.seamAllowanceCm ? (
                        <span className="text-rose-700 font-bold">· Đường may +{piece.seamAllowanceCm}cm</span>
                      ) : (
                        <span>· Gốc CAD</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                      {meta.label}
                      {isSplitResult ? " (+0.7cm)" : ""}
                    </span>
                    <button
                      type="button"
                      title="Mở bảng phóng to & chồng các size (Grading)"
                      onClick={() => setInspectTarget(item)}
                      className="p-1 rounded-lg bg-slate-100 hover:bg-teal-50 text-slate-600 hover:text-teal-700 border border-slate-200 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <CadPieceSvg
                  piece={piece}
                  fillHex={meta.fillHex}
                  strokeHex={meta.strokeHex}
                  multiplier={multiplier}
                  heightClass="h-48"
                />

                {/* 4 ô thông số kỹ thuật chuẩn phần mềm CAD */}
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-1.5 py-1 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">Dài (X)</div>
                    <div className="text-[11.5px] font-black text-slate-800 dark:text-white font-mono">
                      {piece.widthCm.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-1.5 py-1 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">Rộng (Y)</div>
                    <div className="text-[11.5px] font-black text-slate-800 dark:text-white font-mono">
                      {piece.heightCm.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-1.5 py-1 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">Chu vi (cm)</div>
                    <div className="text-[11.5px] font-black text-teal-700 dark:text-teal-300 font-mono">
                      {piece.perimeterCm.toFixed(1)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-1.5 py-1 border border-slate-200/80 dark:border-slate-700">
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">Diện tích</div>
                    <div className="text-[11.5px] font-black text-slate-800 dark:text-white font-mono">
                      {piece.areaCm2.toFixed(0)}cm²
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* BẢNG THÔNG SỐ RẬP & NHẢY SIZE CHUẨN CAD (SPEC SHEET) */
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
            <div className="text-xs font-black text-slate-800 dark:text-white">
              Bảng Thông Số Kỹ Thuật Rập &amp; Bước Nhảy Size (Đơn vị: cm / cm²)
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer print:hidden"
            >
              <Printer className="w-3 h-3" />
              In Thông Số Rập
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2 px-2.5 font-black">Chi tiết rập</th>
                  <th className="py-2 px-2 font-black text-center">Nhóm</th>
                  <th className="py-2 px-2 font-black text-center">SL/Áo</th>
                  <th className="py-2 px-2 font-black text-center">Size</th>
                  <th className="py-2 px-2 font-black text-right">Dài X (cm)</th>
                  <th className="py-2 px-2 font-black text-right">Δ Nhảy X</th>
                  <th className="py-2 px-2 font-black text-right">Rộng Y (cm)</th>
                  <th className="py-2 px-2 font-black text-right">Δ Nhảy Y</th>
                  <th className="py-2 px-2 font-black text-right">Chu vi (cm)</th>
                  <th className="py-2 px-2 font-black text-right">Diện tích</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {templates
                  .filter((t) => pieceConfigs[t.pieceName]?.enabled !== false)
                  .flatMap((tpl) => {
                    const cfg = pieceConfigs[tpl.pieceName];
                    const group = cfg?.group || tpl.defaultGroup;
                    const mult = cfg?.multiplier || tpl.defaultMultiplier || 1;
                    const hasSplit = spliceRules.some((r) => r.targetPieceName === tpl.pieceName);
                    return tpl.sizes.map((sz, sIdx) => {
                      const p = tpl.piecesBySize[sz];
                      const prev = sIdx > 0 ? tpl.piecesBySize[tpl.sizes[sIdx - 1]] : undefined;
                      if (!p) return null;
                      const dX = prev ? p.widthCm - prev.widthCm : null;
                      const dY = prev ? p.heightCm - prev.heightCm : null;
                      return (
                        <tr key={`${tpl.pieceName}-${sz}`} className="hover:bg-teal-50/40 dark:hover:bg-slate-800/40">
                          <td className="py-1.5 px-2.5 font-bold text-slate-800 dark:text-slate-100">
                            {sIdx === 0 ? tpl.pieceName : ""}
                            {sIdx === 0 && hasSplit ? " ✂" : ""}
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            {sIdx === 0 && (
                              <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${colorGroupMeta[group].badgeClass}`}>
                                {colorGroupMeta[group].label}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 text-center font-bold">{sIdx === 0 ? `×${mult}` : ""}</td>
                          <td className="py-1.5 px-2 text-center font-black text-teal-700 dark:text-teal-300">{sz}</td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold">{p.widthCm.toFixed(2)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-emerald-700">
                            {dX !== null ? `${dX >= 0 ? "+" : ""}${dX.toFixed(2)}` : "—"}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold">{p.heightCm.toFixed(2)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-emerald-700">
                            {dY !== null ? `${dY >= 0 ? "+" : ""}${dY.toFixed(2)}` : "—"}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">{p.perimeterCm.toFixed(1)}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{p.areaCm2.toFixed(0)} cm²</td>
                        </tr>
                      );
                    });
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL PHÓNG TO & XẾP CHỒNG CÁC SIZE (OPTITEX GRADING NEST VIEW) */}
      {inspectTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="text-base font-black text-slate-900 dark:text-white">
                  Kiểm Tra Rập &amp; Nhảy Size CAD: {inspectTarget.piece.pieceName}
                </div>
                <div className="text-xs text-slate-500">
                  Đang xem Size {inspectTarget.piece.size} · Canh sợi ngang 0°/180° · Chu vi {inspectTarget.piece.perimeterCm} cm · Diện tích {inspectTarget.piece.areaCm2} cm²
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-bold text-slate-700 mb-1.5">
                  Bản vẽ chi tiết Size {inspectTarget.piece.size} (Thước CAD + Đường may)
                </div>
                <CadPieceSvg
                  piece={inspectTarget.piece}
                  fillHex={colorGroupMeta[inspectTarget.group].fillHex}
                  strokeHex={colorGroupMeta[inspectTarget.group].strokeHex}
                  multiplier={inspectTarget.multiplier}
                  heightClass="h-72"
                  detailed
                />
              </div>

              {/* Chồng các size lên nhau giống chế độ Nest Size của Optitex/Gerber */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-1.5">
                  Chồng đường nhảy Size (Grading Nest)
                </div>
                {(() => {
                  const tpl = inspectTarget.template;
                  const gradedPieces = tpl
                    ? tpl.sizes.map((s) => tpl.piecesBySize[s]).filter(Boolean)
                    : [inspectTarget.piece];
                  const maxW = Math.max(...gradedPieces.map((p) => p.widthUnits), 1200);
                  const maxH = Math.max(...gradedPieces.map((p) => p.heightUnits), 1000);
                  const pad = 350;
                  return (
                    <div className="space-y-2">
                      <div className="bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-2 h-72 flex items-center justify-center">
                        <svg
                          viewBox={`${-pad} ${-pad} ${maxW + pad * 2} ${maxH + pad * 2}`}
                          className="w-full h-full"
                          preserveAspectRatio="xMidYMid meet"
                        >
                          {gradedPieces.map((gp, gIdx) => (
                            <polygon
                              key={gp.id}
                              points={toSvgPts(gp.polygon, maxH)}
                              fill="none"
                              stroke={SIZE_GRADE_COLORS[gIdx % SIZE_GRADE_COLORS.length]}
                              strokeWidth={Math.max(32, maxW / 170)}
                              strokeLinejoin="round"
                            />
                          ))}
                        </svg>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        {gradedPieces.map((gp, gIdx) => (
                          <span
                            key={gp.id}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white border border-slate-200 font-bold"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: SIZE_GRADE_COLORS[gIdx % SIZE_GRADE_COLORS.length] }}
                            />
                            {gp.size}: {gp.widthCm}×{gp.heightCm}cm ({gp.perimeterCm}cm)
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
