"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { toast } from "sonner";

export interface RollQrItem {
  maCay: string;
  kg: number;
}

export interface RollColorAppliedEntry {
  mauNhuom: string;
  maMauPTN: string;
  maVai: string;
  appliedRolls: string[];
  appliedAt: string;
}

const APPLIED_COLORS_STORAGE_KEY = "mimin_roll_color_applied_v1";

export function loadRollColorAppliedMap(): Record<string, RollColorAppliedEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(APPLIED_COLORS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, RollColorAppliedEntry>) : {};
  } catch {
    return {};
  }
}

export function saveRollColorAppliedEntry(
  lenhId: string,
  entry: RollColorAppliedEntry
): Record<string, RollColorAppliedEntry> {
  const prev = loadRollColorAppliedMap();
  const next = { ...prev, [lenhId]: entry };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(APPLIED_COLORS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  }
  return next;
}

export interface RollQrLabelModalProps {
  lenhId: string;
  maLoSoi: string;
  loaiSoi: string;
  mauNhuom: string;
  maMauPTN: string;
  maVai?: string;
  nhaDet?: string;
  nhaNhuom?: string;
  donGia?: number;
  rolls: RollQrItem[];
  excludedRollCodes?: string[];
  onClose: () => void;
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const EMPTY_EXCLUDED: string[] = [];

export function RollQrLabelModal({
  lenhId,
  maLoSoi,
  loaiSoi,
  mauNhuom,
  maMauPTN,
  maVai,
  nhaDet,
  nhaNhuom,
  donGia,
  rolls,
  excludedRollCodes = EMPTY_EXCLUDED,
  onClose,
}: RollQrLabelModalProps) {
  const excludedKey = excludedRollCodes.join("|");
  const rollsKey = rolls.map((r) => `${r.maCay}:${r.kg}`).join("|");
  const excludedSet = useMemo(() => new Set(excludedKey ? excludedKey.split("|") : []), [excludedKey]);
  const validRolls = useMemo(
    () => rolls.filter((r) => !excludedSet.has(r.maCay)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rollsKey, excludedKey]
  );

  const [selectedCodes, setSelectedCodes] = useState<string[]>(() =>
    validRolls.map((r) => r.maCay)
  );
  const [paperMode, setPaperMode] = useState<"a4" | "thermal">("a4");
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const buildAll = async () => {
      const next: Record<string, string> = {};
      for (const r of validRolls) {
        const payload = [
          `POLOMIMIN`,
          `Cay: ${r.maCay} (${Number(r.kg || 0).toLocaleString("vi-VN")}kg)`,
          `Lenh: ${lenhId}`,
          `Lot: ${maLoSoi || "-"}`,
          `Soi: ${loaiSoi || "-"}`,
          `Mau: ${mauNhuom || "-"}`,
          maMauPTN ? `PTN: ${maMauPTN}` : "",
          nhaDet ? `Det: ${nhaDet}` : "",
          nhaNhuom ? `Nhuom: ${nhaNhuom}` : "",
          donGia ? `Don gia: ${Math.round(donGia).toLocaleString("vi-VN")}d/kg` : "",
        ]
          .filter(Boolean)
          .join("\n");
        try {
          next[r.maCay] = await QRCode.toDataURL(payload, {
            width: 180,
            margin: 1,
            errorCorrectionLevel: "M",
          });
        } catch {
          // ignore
        }
      }
      if (active) setQrMap(next);
    };
    void buildAll();
    return () => {
      active = false;
    };
  }, [validRolls, lenhId, maLoSoi, loaiSoi, mauNhuom, maMauPTN, nhaDet, nhaNhuom, donGia]);

  const toggleCode = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]
    );
  };

  const selectedRolls = useMemo(
    () => validRolls.filter((r) => selectedCodes.includes(r.maCay)),
    [validRolls, selectedCodes]
  );

  const handlePrintQrLabels = () => {
    if (selectedRolls.length === 0) {
      toast.error("Vui lòng chọn ít nhất 1 cây vải để in tem QR");
      return;
    }

    const isThermal = paperMode === "thermal";
    const cardsHtml = selectedRolls
      .map((r) => {
        const qrSrc = qrMap[r.maCay] || "";
        return `<div class="label-card">
          <div class="label-head">
            <div style="display:flex;align-items:center;gap:6px">
              <span class="cay-code">${escHtml(r.maCay)}</span>
              <span class="brand-badge">POLOMIMIN</span>
            </div>
            <span class="cay-kg">${(Number(r.kg) || 0).toLocaleString("vi-VN")} kg</span>
          </div>
          <div class="label-body">
            <div class="qr-box">
              ${qrSrc ? `<img src="${qrSrc}" alt="QR ${escHtml(r.maCay)}" />` : ""}
            </div>
            <div class="info-col">
              <div class="row"><span class="lbl">Mã lệnh:</span> <b>${escHtml(lenhId)}</b></div>
              <div class="row"><span class="lbl">Mã lot sợi:</span> <b class="violet">${escHtml(maLoSoi || "—")}</b></div>
              <div class="row"><span class="lbl">Loại sợi:</span> <b>${escHtml(loaiSoi || "—")}</b></div>
              <div class="row"><span class="lbl">Màu nhuộm:</span> <b class="teal">${escHtml(mauNhuom || "—")}</b></div>
              ${maMauPTN ? `<div class="ptn-pill">${escHtml(maMauPTN)}</div>` : ""}
              ${nhaDet ? `<div class="row" style="margin-top:2px"><span class="lbl">Dệt:</span> <b>${escHtml(nhaDet)}</b></div>` : ""}
              ${nhaNhuom ? `<div class="row"><span class="lbl">Nhuộm:</span> <b>${escHtml(nhaNhuom)}</b></div>` : ""}
              ${donGia ? `<div class="row don-gia-row"><span class="lbl">Đơn giá:</span> <b class="don-gia">${Math.round(donGia).toLocaleString("vi-VN")}đ/kg</b></div>` : ""}
            </div>
          </div>
          <div class="label-foot">POLOMIMIN · DỆT MAY GIÀU SANG${maVai ? ` · ${escHtml(maVai)}` : ""}</div>
        </div>`;
      })
      .join("");

    const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>In tem QR ${escHtml(lenhId)} (${selectedRolls.length} tem)</title>
      <style>
        *{box-sizing:border-box;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
        body{margin:0;padding:${isThermal ? "4mm" : "14px"};background:#fff;color:#0f172a}
        .toolbar{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;padding:10px 14px;background:linear-gradient(90deg,#134e4a,#115e59,#065f46);color:#fff;border-radius:10px}
        .btn{border:none;border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer}
        .grid{display:grid;grid-template-columns:${isThermal ? "1fr" : "repeat(2, 1fr)"};gap:${isThermal ? "0" : "10px"}}
        .label-card{border:1.5px solid #0f172a;border-radius:8px;padding:${isThermal ? "6px 8px" : "10px 12px"};background:#fff;page-break-inside:avoid;${isThermal ? "width:68mm;min-height:46mm;page-break-after:always;margin:0 auto 6px" : ""}}
        .label-head{display:flex;justify-content:space-between;align-items:center;border-bottom:1.5px solid #cbd5e1;padding-bottom:4px;margin-bottom:6px}
        .cay-code{font-size:${isThermal ? "13px" : "15px"};font-weight:900;color:#4c1d95;letter-spacing:0.3px}
        .brand-badge{font-size:${isThermal ? "9px" : "10.5px"};font-weight:900;background:#115e59;color:#fff;padding:1.5px 6px;border-radius:5px;letter-spacing:0.5px}
        .cay-kg{font-size:${isThermal ? "12px" : "14px"};font-weight:900;background:#0f766e;color:#fff;padding:2px 7px;border-radius:6px}
        .label-body{display:flex;gap:8px;align-items:center}
        .qr-box{flex-shrink:0;width:${isThermal ? "72px" : "92px"};height:${isThermal ? "72px" : "92px"};border:1px solid #e2e8f0;border-radius:6px;padding:2px;display:flex;align-items:center;justify-content:center}
        .qr-box img{width:100%;height:100%;display:block}
        .info-col{flex:1;min-width:0;font-size:${isThermal ? "9.5px" : "11px"};line-height:1.42}
        .row{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .lbl{color:#64748b;font-weight:600}
        .violet{color:#6d28d9}
        .teal{color:#0f766e}
        .ptn-pill{display:inline-block;margin-top:3px;padding:1.5px 6px;border-radius:4px;background:#f5f3ff;border:1px solid #c4b5fd;color:#5b21b6;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:${isThermal ? "9px" : "10.5px"};font-weight:800}
        .don-gia-row{margin-top:3px;border-top:1px dashed #e2e8f0;padding-top:2px}
        .don-gia{color:#b45309;font-weight:900;font-size:${isThermal ? "10px" : "12px"}}
        .label-foot{margin-top:5px;padding-top:3px;border-top:1px dashed #cbd5e1;font-size:8.5px;font-weight:700;color:#64748b;text-align:center;letter-spacing:0.4px}
        @page{${isThermal ? "size:70mm 50mm;margin:1mm" : "size:A4;margin:8mm"}}
        @media print{.no-print{display:none!important}body{padding:0}.label-card{margin-bottom:0}}
      </style>
    </head><body>
      <div class="toolbar no-print">
        <div style="font-size:13px;font-weight:800">🏷️ Tem QR cây vải — ${escHtml(lenhId)} (${selectedRolls.length} tem · ${isThermal ? "Tem nhiệt 70×50mm" : "Khổ A4"})</div>
        <div style="display:flex;gap:8px">
          <button class="btn" style="background:#0f766e;color:#fff" onclick="window.print()">🖨 In ngay (${selectedRolls.length} tem)</button>
          <button class="btn" style="background:#64748b;color:#fff" onclick="window.close()">Đóng</button>
        </div>
      </div>
      <div class="grid">${cardsHtml}</div>
    </body></html>`;

    const win = window.open("", "_blank", "width=920,height=740");
    if (win) {
      win.document.open();
      win.document.write(fullHtml);
      win.document.close();
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          // ignore
        }
      }, 350);
      return;
    }

    // Fallback when pop-ups are blocked: print via hidden iframe
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(fullHtml);
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 1500);
        }
      }, 350);
    } else {
      toast.error("Không mở được hộp thoại in. Vui lòng thử lại!");
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      style={{ zIndex: 200000 }}
      className="fixed inset-0 flex items-center justify-center bg-slate-900/65 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-teal-900 via-teal-800 to-emerald-900 px-5 py-3 text-white">
          <div>
            <div className="text-sm font-black">🏷️ In tem mã QR từng cây vải</div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              Mã lệnh <b className="text-white">{lenhId}</b> · Lot <b className="text-violet-300">{maLoSoi || "—"}</b> · Màu{" "}
              <b className="text-emerald-300">{mauNhuom || "—"}</b>
              {maMauPTN ? <span className="ml-1 font-mono text-amber-300">({maMauPTN})</span> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-white/10 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setPaperMode("a4")}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${paperMode === "a4" ? "bg-white text-slate-900" : "text-white/80 hover:text-white"}`}
              >
                📄 Khổ A4
              </button>
              <button
                type="button"
                onClick={() => setPaperMode("thermal")}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${paperMode === "thermal" ? "bg-white text-slate-900" : "text-white/80 hover:text-white"}`}
              >
                🏷️ Tem nhiệt 70×50
              </button>
            </div>
            <button
              type="button"
              onClick={handlePrintQrLabels}
              disabled={selectedRolls.length === 0}
              className="rounded-xl bg-teal-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-teal-500 disabled:opacity-50 cursor-pointer"
            >
              🖨 In {selectedRolls.length} tem QR
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
            >
              ✕ Đóng
            </button>
          </div>
        </div>

        {/* Select bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5">
          <div className="text-slate-700 font-semibold">
            Đã chọn <b className="text-teal-700">{selectedRolls.length}</b> / {validRolls.length} cây đạt
            {excludedRollCodes.length > 0 && (
              <span className="ml-2 text-rose-600">
                (Đã tự loại {excludedRollCodes.length} cây lỗi mộc)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCodes(validRolls.map((r) => r.maCay))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Chọn tất cả
            </button>
            <button
              type="button"
              onClick={() => setSelectedCodes([])}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Bỏ chọn
            </button>
          </div>
        </div>

        {/* Preview grid */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-100/60">
          {validRolls.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
              Chưa có cây vải nào để in tem QR.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {validRolls.map((r) => {
                const checked = selectedCodes.includes(r.maCay);
                return (
                  <button
                    key={r.maCay}
                    type="button"
                    onClick={() => toggleCode(r.maCay)}
                    className={`rounded-xl border-2 p-3 text-left transition cursor-pointer bg-white ${
                      checked
                        ? "border-teal-600 shadow-sm ring-2 ring-teal-500/15"
                        : "border-slate-200 opacity-55 hover:opacity-80"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 mb-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {}}
                          className="h-4 w-4 accent-teal-600 pointer-events-none"
                        />
                        <span className="font-mono text-sm font-black text-violet-700">{r.maCay}</span>
                        <span className="rounded-md bg-teal-800 px-2 py-0.5 text-[10px] font-black tracking-wider text-white">
                          POLOMIMIN
                        </span>
                      </div>
                      <span className="rounded-md bg-teal-700 px-2 py-0.5 text-xs font-black text-white tabular-nums">
                        {(Number(r.kg) || 0).toLocaleString("vi-VN")} kg
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="h-20 w-20 shrink-0 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center">
                        {qrMap[r.maCay] ? (
                          <img src={qrMap[r.maCay]} alt={r.maCay} className="h-full w-full object-contain" />
                        ) : (
                          <span className="text-[10px] text-slate-400">QR...</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
                        <div className="truncate">
                          <span className="text-slate-500">Mã lệnh:</span>{" "}
                          <b className="font-mono text-slate-900">{lenhId}</b>
                        </div>
                        <div className="truncate">
                          <span className="text-slate-500">Mã lot sợi:</span>{" "}
                          <b className="font-mono text-violet-700">{maLoSoi || "—"}</b>
                        </div>
                        <div className="truncate">
                          <span className="text-slate-500">Loại sợi:</span>{" "}
                          <b className="text-slate-900">{loaiSoi || "—"}</b>
                        </div>
                        <div className="truncate">
                          <span className="text-slate-500">Màu nhuộm:</span>{" "}
                          <b className="text-teal-700">{mauNhuom || "—"}</b>
                        </div>
                        {maMauPTN && (
                          <div className="inline-block rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-violet-800">
                            {maMauPTN}
                          </div>
                        )}
                        {nhaDet && (
                          <div className="truncate pt-0.5 text-[10.5px]">
                            <span className="text-slate-500">Dệt:</span>{" "}
                            <b className="text-slate-800">{nhaDet}</b>
                          </div>
                        )}
                        {nhaNhuom && (
                          <div className="truncate text-[10.5px]">
                            <span className="text-slate-500">Nhuộm:</span>{" "}
                            <b className="text-slate-800">{nhaNhuom}</b>
                          </div>
                        )}
                        {donGia ? (
                          <div className="mt-1 border-t border-dashed border-slate-200 pt-1 text-[10.5px]">
                            <span className="text-slate-500">Đơn giá:</span>{" "}
                            <b className="text-amber-700">{Math.round(donGia).toLocaleString("vi-VN")}đ/kg</b>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
