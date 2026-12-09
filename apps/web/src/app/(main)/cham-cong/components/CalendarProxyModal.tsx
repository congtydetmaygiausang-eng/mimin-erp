"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  Check,
  Clock3,
  Flame,
  LogIn,
  LogOut,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  TRANG_THAI_CHAM_CONG,
  getShiftEndTime,
  getShiftStartTime,
  isSundayOff,
  isWorkingSunday,
  type ChamCongRecord,
  type TrangThaiChamCong,
} from "@/lib/cham-cong";

interface CalendarProxyModalProps {
  open: boolean;
  onClose: () => void;
  employee: {
    maNV: string;
    hoTen: string;
    boPhan: string;
    chucVu?: string;
  };
  ngay: string;
  record?: ChamCongRecord;
  submitting?: boolean;
  onProxyPunch: (action: "check_in" | "check_out") => Promise<void>;
  onSelectStatus: (trangThai: TrangThaiChamCong | "") => Promise<void>;
  onSaveCustomTimes: (gioVao?: string, gioRa?: string) => Promise<boolean>;
  onOpenTangCa: () => void;
}

function formatNgayViet(ngayIso: string): { dateLabel: string; thuLabel: string } {
  const parts = ngayIso.split("-").map(Number);
  const dObj = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  const dow = dObj.getDay();
  const thuLabel = dow === 0 ? "Chủ Nhật" : `Thứ ${dow + 1}`;
  const dd = String(dObj.getDate()).padStart(2, "0");
  const mm = String(dObj.getMonth() + 1).padStart(2, "0");
  const yyyy = dObj.getFullYear();
  return { dateLabel: `${dd}/${mm}/${yyyy}`, thuLabel };
}

export function CalendarProxyModal({
  open,
  onClose,
  employee,
  ngay,
  record,
  submitting = false,
  onProxyPunch,
  onSelectStatus,
  onSaveCustomTimes,
  onOpenTangCa,
}: CalendarProxyModalProps) {
  const [mounted, setMounted] = useState(false);
  const [gioVaoInput, setGioVaoInput] = useState("");
  const [gioRaInput, setGioRaInput] = useState("");
  const [timeError, setTimeError] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setGioVaoInput(record?.gioVao ? record.gioVao.slice(0, 5) : "");
    setGioRaInput(record?.gioRa ? record.gioRa.slice(0, 5) : "");
    setTimeError("");
  }, [open, ngay, employee.maNV, record?.gioVao, record?.gioRa]);

  if (!open || !mounted) return null;

  const isWorkSun = isWorkingSunday(ngay);
  const isOffSun = isSundayOff(ngay);
  const shiftStart = getShiftStartTime(ngay).slice(0, 5);
  const shiftEnd = getShiftEndTime(ngay).slice(0, 5);
  const { dateLabel, thuLabel } = formatNgayViet(ngay);

  const effectiveStatus: TrangThaiChamCong | undefined =
    isWorkSun && record?.trangThai === "nua-cong" ? "di-lam" : record?.trangThai;
  const activeStatusMeta = TRANG_THAI_CHAM_CONG.find((s) => s.value === effectiveStatus);

  const handleSaveTimes = async () => {
    setTimeError("");
    const v = gioVaoInput.trim();
    const r = gioRaInput.trim();
    if (!v && !r) {
      setTimeError("Vui lòng nhập ít nhất Giờ vào hoặc Giờ ra (hoặc dùng nút trạng thái ở trên).");
      return;
    }
    if (v && r && r < v) {
      setTimeError("Giờ kết thúc phải lớn hơn hoặc bằng Giờ vào.");
      return;
    }
    const ok = await onSaveCustomTimes(v || undefined, r || undefined);
    if (ok) {
      onClose();
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[99990] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="relative w-full sm:max-w-lg max-h-[94dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-teal-500/30 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 text-white shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-teal-100 uppercase tracking-wider">
              <CalendarDays className="h-3.5 w-3.5 shrink-0" />
              <span>Chấm công hộ trực tiếp trên lịch</span>
            </div>
            <h3 className="mt-1 text-base sm:text-lg font-black leading-tight flex items-center gap-2 flex-wrap">
              <User className="h-4 w-4 shrink-0 text-emerald-200" />
              <span className="truncate">{employee.hoTen}</span>
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-xs font-mono font-bold">
                {employee.maNV}
              </span>
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-teal-100 font-semibold">
              <span>{thuLabel}, {dateLabel}</span>
              <span>·</span>
              <span>{employee.chucVu || employee.boPhan}</span>
              {isWorkSun && (
                <span className="rounded-full bg-emerald-500/30 border border-emerald-300/40 px-2 py-0.5 text-[10px] font-bold text-white">
                  CN làm việc ({shiftStart}–{shiftEnd} · 1 công)
                </span>
              )}
              {isOffSun && (
                <span className="rounded-full bg-rose-500/30 border border-rose-300/40 px-2 py-0.5 text-[10px] font-bold text-white">
                  CN nghỉ tuần
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-full p-1.5 text-white/80 hover:text-white hover:bg-white/20 transition cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-slate-800 dark:text-slate-100">
          {/* Hiện trạng ô ngày */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Trạng thái</div>
              <div className="mt-1 font-extrabold text-slate-800 dark:text-white truncate">
                {activeStatusMeta ? `${activeStatusMeta.shortLabel} · ${activeStatusMeta.label}` : "Chưa chấm"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Giờ vào</div>
              <div className="mt-1 font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                {record?.gioVao ? record.gioVao.slice(0, 5) : "--:--"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Giờ ra</div>
              <div className="mt-1 font-mono font-extrabold text-cyan-600 dark:text-cyan-400">
                {record?.gioRa ? record.gioRa.slice(0, 5) : "--:--"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Tăng ca</div>
              <div className="mt-1 font-mono font-extrabold text-amber-600 dark:text-amber-400">
                +{(record?.soGioTangCa || 0)}h
              </div>
            </div>
          </div>

          {/* 3 nút Chấm công hộ 1 chạm (đồng bộ real-time hai chiều) */}
          <div className="space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Chấm hộ nhanh (đồng bộ real-time sang máy nhân sự)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={submitting || Boolean(record?.gioVao)}
                onClick={() => void onProxyPunch("check_in")}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 text-xs font-bold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>{record?.gioVao ? `Đã vào (${record.gioVao.slice(0, 5)})` : "Vào làm hộ"}</span>
              </button>
              <button
                type="button"
                disabled={submitting || Boolean(record?.gioRa)}
                onClick={() => void onProxyPunch("check_out")}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3 text-xs font-bold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>{record?.gioRa ? `Đã kết thúc (${record.gioRa.slice(0, 5)})` : "Kết thúc hộ"}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={onOpenTangCa}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 px-3 text-xs font-bold text-white shadow-xs transition cursor-pointer"
              >
                <Flame className="h-4 w-4 shrink-0" />
                <span>{(record?.soGioTangCa || 0) > 0 ? `Sửa tăng ca (+${record?.soGioTangCa}h)` : "Tăng ca hộ"}</span>
              </button>
            </div>
          </div>

          {/* Chọn trạng thái nhanh 1 chạm trên lịch */}
          <div className="space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Chọn trạng thái công trên lịch
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {TRANG_THAI_CHAM_CONG.map((item) => {
                const isActive = effectiveStatus === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    disabled={submitting}
                    onClick={async () => {
                      await onSelectStatus(item.value);
                      onClose();
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                      isActive
                        ? "border-teal-600 ring-2 ring-teal-500/30 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200"
                        : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`inline-flex h-6 min-w-7 items-center justify-center rounded px-1.5 text-[11px] font-black ${item.className}`}>
                        {item.shortLabel}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {isActive && <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" />}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={submitting || !record}
                onClick={async () => {
                  await onSelectStatus("");
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/20 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Xóa chấm công</span>
              </button>
            </div>
          </div>

          {/* Chỉnh sửa giờ Vào / Ra chi tiết */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <Clock3 className="h-3.5 w-3.5 text-teal-600" /> Chỉnh giờ Vào / Ra chi tiết
              </span>
              <span className="font-semibold normal-case text-slate-400">Ca chuẩn: {shiftStart}–{shiftEnd}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
              <label className="space-y-1 text-xs font-semibold">
                <span className="block text-[11px] text-slate-500">Giờ vào</span>
                <input
                  type="time"
                  value={gioVaoInput}
                  onChange={(e) => setGioVaoInput(e.target.value)}
                  className="input h-9 w-full font-mono text-xs"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span className="block text-[11px] text-slate-500">Giờ ra</span>
                <input
                  type="time"
                  value={gioRaInput}
                  onChange={(e) => setGioRaInput(e.target.value)}
                  className="input h-9 w-full font-mono text-xs"
                />
              </label>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSaveTimes()}
                className="col-span-2 sm:col-span-1 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-teal-600 dark:hover:bg-teal-500 px-3.5 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
              >
                Lưu giờ
              </button>
            </div>
            {timeError && <p className="text-xs font-semibold text-rose-600">{timeError}</p>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
