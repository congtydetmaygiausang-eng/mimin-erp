"use client";

import React, { useMemo, useState } from "react";
import { BellRing, Check, Copy, MessageCircle, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { TRANG_THAI_CD_LABELS, useLenhCat, type LenhCat } from "@/lib/data/lenh-cat-store";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { analyzeBoDeliveryStatus, resolveBoOutsourceReminderOptions } from "@/lib/bo-delivery-status";
import { BoComponentPill } from "./BoComponentCards";
import { Portal } from "./Portal";
import { logWorkflow } from "@/lib/audit-log";
import { useSession } from "@/components/session-provider";
import {
  getZaloOpenMode,
  openZaloTarget,
  setZaloOpenMode,
  type ZaloOpenMode,
} from "@/lib/zalo-open";

interface Props {
  lc: LenhCat;
  compact?: boolean;
  stage?: string;
}

export function BoWaitingReminderButton({ lc, compact = false, stage }: Props) {
  const { capNhatCongDoan } = useLenhCat();
  const { list: dsNhanSu } = useNhanSu();
  let currentUser: any = null;
  try {
    const session = useSession();
    currentUser = session?.user;
  } catch {}

  const reminder = useMemo(() => analyzeBoDeliveryStatus(lc, dsNhanSu as any[]), [lc, dsNhanSu]);
  const mayOptions = useMemo(() => resolveBoOutsourceReminderOptions(lc, dsNhanSu as any[]), [lc, dsNhanSu]);
  const useMultiSelector = mayOptions.length > 0 && (stage === "may" || stage === "qc" || !reminder);
  const [selectedComponent, setSelectedComponent] = useState<"ao" | "quan">("ao");
  const [open, setOpen] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [copied, setCopied] = useState(false);
  const [zaloMode, setZaloMode] = useState<ZaloOpenMode>(() => getZaloOpenMode());

  if (!useMultiSelector && !reminder) return null;

  const activeOption = useMultiSelector
    ? mayOptions.find((o) => o.component === selectedComponent) || mayOptions[0]
    : undefined;

  const targetText = activeOption
    ? activeOption.component === "quan"
      ? "May Quần"
      : "May Áo"
    : reminder!.waitingComponent === "quan"
    ? "Quần"
    : "Áo";
  const activePC = activeOption ? activeOption.pc : reminder!.waitingPC;
  const activeContractor = activeOption ? activeOption.contractorName : reminder!.contractorName;
  const activeContactPerson = activeOption ? activeOption.contactPerson : reminder!.contactPerson;
  const activePhone = activeOption ? activeOption.phone : reminder!.phone;
  const activeZaloDigits = activeOption ? activeOption.zaloPhoneDigits : reminder!.zaloPhoneDigits;
  const activeDefaultMessage = activeOption ? activeOption.defaultMessage : reminder!.defaultMessage;
  const rawLastReminded = activeOption ? activeOption.lastRemindedAt : reminder!.lastRemindedAt;

  const lastRemindedLabel = rawLastReminded
    ? new Date(rawLastReminded).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      })
    : null;

  const openModal = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (useMultiSelector) {
      const defaultOpt =
        (reminder ? mayOptions.find((o) => o.component === reminder.waitingComponent) : undefined) ||
        mayOptions.find((o) => o.status !== "hoan_thanh" && o.status !== "cho_qc") ||
        mayOptions[0];
      if (defaultOpt) {
        setSelectedComponent(defaultOpt.component);
        setMessageText(defaultOpt.defaultMessage);
      }
    } else if (reminder) {
      setMessageText(reminder.defaultMessage);
    }
    setCopied(false);
    setOpen(true);
  };

  const handleSelectOption = (component: "ao" | "quan") => {
    setSelectedComponent(component);
    const nextOpt = mayOptions.find((o) => o.component === component);
    if (nextOpt) {
      setMessageText(nextOpt.defaultMessage);
      setCopied(false);
    }
  };

  const handleCopyMessage = async () => {
    const text = messageText || activeDefaultMessage;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Đã sao chép tin nhắn hỏi tiến độ");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Không sao chép được tự động, anh hãy bôi đen và copy nội dung trên.");
    }
  };

  const handleMarkReminded = () => {
    const nowIso = new Date().toISOString();
    capNhatCongDoan(lc.id, activePC.id, {
      ngayNhacGiaCong: nowIso,
    } as any);
    if (currentUser) {
      logWorkflow(
        currentUser,
        "update",
        `Nhắc gia công ${targetText} (${activeContractor}) - ${lc.id}`,
        lc.id,
        { module: "gia-cong-ngoai", newValue: { pcId: activePC.id, ngayNhacGiaCong: nowIso } }
      );
    }
    toast.success(`Đã ghi nhận nhắc gia công ${targetText} (${activeContractor})`);
    setOpen(false);
  };

  const compactTargetShort = activeOption
    ? activeOption.component === "quan"
      ? "Quần"
      : "Áo"
    : reminder!.waitingComponent === "quan"
    ? "Quần"
    : "Áo";

  const buttonLabel = compact
    ? useMultiSelector
      ? "Nhắc"
      : `Nhắc ${compactTargetShort}`
    : useMultiSelector
    ? "Nhắc nhở gia công"
    : `Nhắc gia công ${targetText}`;
  const buttonTooltip = useMultiSelector
    ? `Nhắc tiến độ gia công May Áo / May Quần cho lệnh ${lc.id}`
    : `${reminder!.arrivedLabel}. Bấm để liên hệ gia công ${targetText}: ${activeContractor}`;

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className={
          compact
            ? "inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] shadow-2xs transition-all whitespace-nowrap active:scale-95 shrink-0"
            : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs shadow-xs transition-all whitespace-nowrap active:scale-95 shrink-0"
        }
        title={buttonTooltip}
      >
        <BellRing className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        <span>{buttonLabel}</span>
        {lastRemindedLabel && !compact && (
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-200/70 text-amber-900">
            Đã nhắc
          </span>
        )}
      </button>

      {open && (
        <Portal>
          <div
            className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
                    <BellRing className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      {useMultiSelector ? `Nhắc nhở gia công (${targetText})` : `Nhắc gia công ${targetText}`} — {lc.id}
                    </h3>
                    <p className="text-xs font-semibold text-amber-800">
                      {lc.maSP} · {lc.tenSP}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {useMultiSelector ? (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-700">Chọn xưởng gia công cần hỏi tiến độ:</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {mayOptions.map((opt) => {
                        const isSelected = activeOption?.component === opt.component;
                        const statusText = !opt.ready
                          ? "Đang In/Thêu"
                          : TRANG_THAI_CD_LABELS[opt.status] || opt.status;
                        return (
                          <button
                            key={opt.component}
                            type="button"
                            onClick={() => handleSelectOption(opt.component)}
                            className={`text-left p-3 rounded-xl border-2 transition-all ${
                              isSelected
                                ? "border-amber-500 bg-amber-50/90 shadow-xs"
                                : "border-slate-200 bg-white hover:border-amber-300"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 mb-1">
                              <span className="text-xs font-black text-slate-900 inline-flex items-center gap-1.5">
                                <BoComponentPill component={opt.component} />
                                <span>{opt.label}</span>
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                {statusText}
                              </span>
                            </div>
                            <div className="text-[11px] font-semibold text-slate-600 truncate">
                              {opt.contractorName}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : reminder ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                      ✅ {reminder.arrivedLabel}
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                      ⏳ {reminder.waitingLabel}
                    </div>
                  </div>
                ) : null}

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-semibold">Đơn vị gia công {targetText}:</span>
                    <span className="font-black text-slate-900 text-right">{activeContractor}</span>
                  </div>
                  {activeContactPerson && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 font-semibold">Người liên hệ:</span>
                      <span className="font-bold text-slate-800">{activeContactPerson}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-semibold">Số điện thoại:</span>
                    <span className="font-mono font-black text-sky-700">
                      {activePhone || "Chưa cập nhật SĐT"}
                    </span>
                  </div>
                  {lastRemindedLabel && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                      <span className="text-slate-500 font-semibold">Lần nhắc gần nhất:</span>
                      <span className="font-bold text-amber-700">{lastRemindedLabel}</span>
                    </div>
                  )}
                </div>

                {activePhone && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`tel:${activeZaloDigits || activePhone}`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" /> Gọi {activePhone}
                      </a>
                      {activeZaloDigits && (
                        <button
                          type="button"
                          onClick={() =>
                            openZaloTarget({
                              phone: activeZaloDigits,
                              copyText: messageText || activeDefaultMessage,
                              label: activeContractor,
                              mode: zaloMode,
                            })
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs transition-colors cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />{" "}
                          {zaloMode === "desktop" ? "Mở Zalo Desktop" : "Mở Zalo Web"}
                        </button>
                      )}
                    </div>
                    {activeZaloDigits && (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>Mở bằng:</span>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setZaloMode("desktop");
                              setZaloOpenMode("desktop");
                            }}
                            className={`px-2 py-0.5 rounded-md font-bold transition cursor-pointer ${
                              zaloMode === "desktop" ? "bg-sky-600 text-white" : "text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            Zalo Desktop
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setZaloMode("web");
                              setZaloOpenMode("web");
                            }}
                            className={`px-2 py-0.5 rounded-md font-bold transition cursor-pointer ${
                              zaloMode === "web" ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            Zalo Web
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700">Nội dung hỏi tiến độ:</label>
                    <button
                      type="button"
                      onClick={handleCopyMessage}
                      className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 hover:text-sky-800"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? "Đã chép" : "Sao chép tin nhắn"}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={handleMarkReminded}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" /> Đã liên hệ nhắc xưởng
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
