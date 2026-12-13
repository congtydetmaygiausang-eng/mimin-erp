"use client";

import { useState, useEffect } from "react";
import {
  Calculator,
  MessageCircle,
  Phone,
  Send,
  UserRound,
  UsersRound,
  X,
  Wallet,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { formatVND } from "@/lib/data/real-data";
import { handleZaloAnchorClick } from "@/lib/zalo-open";
import { CO_CHE_MAN_PJ_LABELS, type LenhCat } from "@/lib/data/lenh-cat-store";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { useDoiTac } from "@/lib/data/doi-tac-store";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { toast } from "sonner";
import Link from "next/link";
import {
  computeLenhCatCostSummary,
  computeLenhCatDebtSummary,
  computeLenhCatOwnersSummary,
} from "./lenh-cat-summary-utils";

export type LenhCatSummaryView = "cost" | "owners" | "debt";

const STAGE_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  hoan_thanh: { label: "Hoàn thành", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  dang_lam: { label: "Đang làm", cls: "bg-teal-50 text-teal-700 border-teal-200" },
  cho_qc: { label: "Chờ QC", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  co_loi: { label: "Có lỗi", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  cho_giao: { label: "Chờ giao", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

const COST_COLOR_MAP: Record<"vai" | "phuLieu" | "giaCong" | "coDinh", { bar: string; badge: string }> = {
  vai: { bar: "bg-teal-600", badge: "bg-teal-50 text-teal-700 border-teal-200" },
  phuLieu: { bar: "bg-cyan-500", badge: "bg-cyan-50 text-cyan-800 border-cyan-200" },
  giaCong: { bar: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  coDinh: { bar: "bg-amber-500", badge: "bg-amber-50 text-amber-700 border-amber-200" },
};

function CostSummary({ lc }: { lc: LenhCat }) {
  const cost = computeLenhCatCostSummary(lc);

  return (
    <div className="space-y-4">
      {/* Hero Card đồng bộ phong cách Vải Thành Phẩm */}
      <div className="rounded-2xl bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 p-4 sm:p-5 text-white shadow-md border border-teal-600/30">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wider text-teal-200/90">
            Tổng giá vốn lệnh cắt
          </div>
          <span className="rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
            {cost.soLuongKeHoach.toLocaleString("vi-VN")} SP kế hoạch
          </span>
        </div>
        <div className="mt-1.5 text-3xl font-extrabold tracking-tight tabular-nums">
          {formatVND(cost.tongGiaVon)}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-teal-100/90 font-medium tabular-nums">
          <span>
            Đơn giá bình quân: <b className="text-white">{formatVND(cost.giaVon1SP)}/SP</b>
          </span>
          {cost.soLuongThucTe > 0 && (
            <span className="rounded-full bg-emerald-400/20 border border-emerald-300/40 px-2 py-0.5 text-[11px] font-bold text-emerald-100">
              Thực cắt: {cost.soLuongThucTe.toLocaleString("vi-VN")} SP
            </span>
          )}
        </div>
      </div>

      {lc.thuongHieu === "ManPJ" && (() => {
        const qtyForErp = cost.soLuongThucTe > 0 ? cost.soLuongThucTe : cost.soLuongKeHoach;
        const unitFee = Number(lc.donGiaPhiERP) || 0;
        const erpTotal = unitFee * qtyForErp;
        const coChe = lc.coCheManPJ || "tinh-ho-khong-chi";
        const mustRecover = coChe === "chi-ho-thu-lai" ? cost.tongGiaVon + erpTotal : erpTotal;

        return (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/80 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-indigo-900">
                Đối soát vận hành ERP · Man PJ
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white text-indigo-700 border border-indigo-200">
                {CO_CHE_MAN_PJ_LABELS[coChe]}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs tabular-nums">
              <div className="rounded-xl bg-white border border-indigo-100 p-2.5">
                <div className="text-[11px] text-slate-500">Phí ERP ({qtyForErp.toLocaleString("vi-VN")} SP × {formatVND(unitFee)})</div>
                <div className="text-sm font-extrabold text-indigo-700 mt-0.5">{formatVND(erpTotal)}</div>
              </div>
              <div className="rounded-xl bg-white border border-indigo-100 p-2.5">
                <div className="text-[11px] text-slate-500">Giá vốn SX lô Man PJ (NVL + Gia công)</div>
                <div className="text-sm font-bold text-slate-800 mt-0.5">{formatVND(cost.tongGiaVon)}</div>
              </div>
              <div className="rounded-xl bg-white border border-emerald-200 p-2.5">
                <div className="text-[11px] text-slate-500">
                  {coChe === "chi-ho-thu-lai" ? "Tổng phải thu từ Man PJ" : "Phí ERP thực thu Man PJ"}
                </div>
                <div className="text-sm font-extrabold text-emerald-700 mt-0.5">{formatVND(mustRecover)}</div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Thanh cơ cấu tỷ trọng chi phí */}
      {cost.tongGiaVon > 0 && (
        <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Cơ cấu giá vốn (cộng tổng 4 khoản = {formatVND(cost.tongGiaVon)})</span>
            <span className="tabular-nums text-teal-700 font-bold">100%</span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            {cost.items.map((item) => (
              <div
                key={item.key}
                className={`${COST_COLOR_MAP[item.key].bar} transition-all`}
                style={{ width: `${Math.max(item.pct, item.total > 0 ? 2 : 0)}%` }}
                title={`${item.label}: ${item.pct}%`}
              />
            ))}
          </div>
        </div>
      )}

      {/* 4 Card chi tiết: tổng cả lệnh + đơn giá / SP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {cost.items.map((row) => (
          <div
            key={row.key}
            className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs hover:border-teal-400 transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">{row.label}</span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${COST_COLOR_MAP[row.key].badge}`}>
                {row.pct}%
              </span>
            </div>
            <div className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-slate-900">
              {formatVND(row.total)}
            </div>
            <div className="mt-1 text-xs font-medium text-slate-500 tabular-nums">
              Định mức: <b className="text-teal-800">{formatVND(row.perUnit)}/SP</b>
            </div>
          </div>
        ))}
      </div>

      {!cost.hasData && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
          Lệnh cắt chưa có dữ liệu chi phí vải, phụ liệu hoặc công đoạn.
        </p>
      )}
    </div>
  );
}

function initials(value: string): string {
  return value.split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join("").toUpperCase() || "?";
}

function OwnersSummary({ lc }: { lc: LenhCat }) {
  const { list: nhanSu } = useNhanSu();
  const { list: doiTac } = useDoiTac();
  const summary = computeLenhCatOwnersSummary(lc, nhanSu, doiTac);

  return (
    <div className="space-y-3.5">
      {/* Phụ trách SX chính của lệnh */}
      {summary.leadName && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white font-bold shadow-xs overflow-hidden">
              {summary.leadAvatar ? (
                <img src={summary.leadAvatar} alt={summary.leadName} className="h-full w-full object-cover" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-teal-700">Phụ trách sản xuất chính</div>
              <div className="font-bold text-sm text-slate-900 truncate">
                {summary.leadName}
                {summary.leadCode && summary.leadName !== summary.leadCode && (
                  <span className="ml-1.5 text-xs font-semibold text-slate-500 tabular-nums">({summary.leadCode})</span>
                )}
              </div>
              {summary.leadPhone && <div className="text-xs font-semibold text-teal-800 tabular-nums">{summary.leadPhone}</div>}
            </div>
          </div>
          {summary.leadPhone && (
            <div className="flex items-center gap-1.5 shrink-0">
              <a href={`tel:${summary.leadPhone}`} className="rounded-xl bg-white border border-teal-200 px-2.5 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100 inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" /> Gọi
              </a>
              <a
                href={`https://zalo.me/${summary.leadPhone}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleZaloAnchorClick(e, { phone: summary.leadPhone })}
                className="rounded-xl bg-teal-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 inline-flex items-center gap-1"
              >
                <Send className="h-3.5 w-3.5" /> Zalo
              </a>
            </div>
          )}
        </div>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Đã phân công công đoạn</div>
          <div className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums text-teal-800">
            {summary.assignedCount}/{summary.totalStages}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Tổng nhân sự / xưởng</div>
          <div className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums text-slate-900">
            {summary.uniqueOwners}
          </div>
        </div>
      </div>

      {/* Danh sách công đoạn */}
      <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
        {summary.owners.map((item) => {
          const st = STAGE_STATUS_MAP[item.trangThaiCD] || STAGE_STATUS_MAP.cho_giao;
          return (
            <div key={item.id} className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs hover:border-teal-400 transition-all">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-teal-100 to-cyan-100 font-bold text-teal-800 ring-2 ring-white shadow-xs">
                  {item.avatar ? (
                    <img src={item.avatar} alt={`Avatar ${item.displayName}`} className="h-full w-full object-cover" />
                  ) : !item.isUnassigned ? (
                    initials(item.displayName)
                  ) : (
                    <UserRound className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-sm text-slate-900">{item.tenCongDoan}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                      {st.label}
                    </span>
                    {!item.isUnassigned && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          item.isInternalTeam
                            ? "bg-teal-50 text-teal-700 border-teal-200"
                            : "bg-sky-50 text-sky-700 border-sky-200"
                        }`}
                      >
                        {item.isInternalTeam ? "Tổ nội bộ" : "Gia công ngoài"}
                      </span>
                    )}
                  </div>
                  <div className={`truncate text-xs mt-0.5 ${item.isUnassigned ? "italic text-amber-600 font-medium" : "text-slate-600 font-semibold"}`}>
                    {item.displayName}
                    {item.soLuong > 0 && (
                      <span className="ml-2 text-slate-400 font-medium tabular-nums">· SL: {item.soLuong.toLocaleString("vi-VN")} SP</span>
                    )}
                  </div>
                  {item.phone && (
                    <div className="mt-0.5 text-xs font-semibold tabular-nums text-teal-700">{item.phone}</div>
                  )}
                </div>
                {item.nguoiMa && (
                  <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 tabular-nums shrink-0">
                    {item.nguoiMa}
                  </span>
                )}
              </div>

              {item.phone ? (
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5">
                  <a href={`tel:${item.phone}`} className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-2 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition">
                    <Phone className="h-3.5 w-3.5" /> Gọi
                  </a>
                  <a href={`sms:${item.phone}`} className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-50 border border-sky-200 px-2 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100 transition">
                    <MessageCircle className="h-3.5 w-3.5" /> SMS
                  </a>
                  <a
                    href={`https://zalo.me/${item.phone}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => handleZaloAnchorClick(e, { phone: item.phone, label: item.displayName })}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-50 border border-teal-200 px-2 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100 transition"
                  >
                    <Send className="h-3.5 w-3.5" /> Zalo
                  </a>
                </div>
              ) : !item.isUnassigned && !item.isInternalTeam ? (
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] italic text-amber-600">
                  Chưa có số điện thoại đối tác trong danh bạ.
                </div>
              ) : null}
            </div>
          );
        })}

        {summary.owners.length === 0 && (
          <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Lệnh cắt chưa có công đoạn để phân công.
          </p>
        )}
      </div>
    </div>
  );
}

const DEBT_STATUS_BADGE: Record<string, string> = {
  da_thanh_toan: "bg-emerald-50 text-emerald-700 border-emerald-200",
  da_vao_so: "bg-sky-50 text-sky-700 border-sky-200",
  noi_bo: "bg-teal-50 text-teal-700 border-teal-200",
  chua_chot: "bg-amber-50 text-amber-700 border-amber-200",
};

function DebtSummary({ lc }: { lc: LenhCat }) {
  const { layTheoLenh, dongBoToanBoCongNoTuLenhCat } = usePhanCong();
  const dsCongNo = layTheoLenh(lc.id);
  const debt = computeLenhCatDebtSummary(lc, dsCongNo);

  const handleChotCongNo = () => {
    const count = dongBoToanBoCongNoTuLenhCat(lc);
    if (count > 0) {
      toast.success(`Đã đồng bộ ${count} công đoạn gia công ngoài vào Sổ công nợ!`);
    } else {
      toast.info("Không có công đoạn gia công ngoài nào mới để chốt vào Sổ công nợ.");
    }
  };

  return (
    <div className="space-y-4">
      {/* 3 KPI Cards chuẩn Vải Thành Phẩm (Tổng hợp đầy đủ toàn bộ công đoạn) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Tổng tiền công</div>
          <div className="text-base sm:text-lg font-extrabold tracking-tight tabular-nums text-slate-900 mt-1">
            {formatVND(debt.tongTienCong)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">{debt.soCongDoan} công đoạn</div>
        </div>
        <div className="rounded-2xl bg-white border border-emerald-200/80 p-3.5 shadow-xs">
          <div className="text-xs font-semibold text-emerald-700">Đã thanh toán</div>
          <div className="text-base sm:text-lg font-extrabold tracking-tight tabular-nums text-emerald-700 mt-1">
            {formatVND(debt.tongDaThanhToan)}
          </div>
          <div className="text-[11px] text-emerald-600 mt-0.5 tabular-nums">
            {debt.tongTienCong > 0 ? `${Math.round((debt.tongDaThanhToan / debt.tongTienCong) * 100)}% tổng tiền công` : "0%"}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-rose-200/80 p-3.5 shadow-xs">
          <div className="text-xs font-semibold text-rose-600">Còn phải trả</div>
          <div className="text-base sm:text-lg font-extrabold tracking-tight tabular-nums text-rose-600 mt-1">
            {formatVND(debt.tongConNo)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Ngoài: {formatVND(debt.tongGiaCongNgoai)}
          </div>
        </div>
      </div>

      {/* Thanh đồng bộ Sổ công nợ + phân tách Nội bộ / Gia công ngoài */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 p-3.5 bg-teal-50/70 rounded-2xl border border-teal-200/80">
        <div className="text-xs text-teal-900 space-y-0.5">
          <div>
            Gia công ngoài đã vào sổ:{" "}
            <b className="tabular-nums">{debt.soCongDoanDaVaoSo} / {debt.soCongDoanCanVaoSo} công đoạn</b>
          </div>
          <div className="text-[11px] text-teal-700 tabular-nums">
            Gia công ngoài: <b>{formatVND(debt.tongGiaCongNgoai)}</b> · Tổ nội bộ: <b>{formatVND(debt.tongNoiBo)}</b>
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={handleChotCongNo}
            className="px-3 py-2 rounded-xl bg-teal-700 text-white font-bold text-xs hover:bg-teal-800 transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Chốt / Đồng bộ sổ
          </button>
          <Link
            href={`/cong-no?search=${lc.id}`}
            className="px-3 py-2 rounded-xl bg-white border border-teal-200 text-teal-800 font-bold text-xs hover:bg-teal-50 transition flex items-center justify-center gap-1 shadow-xs"
          >
            Sổ công nợ <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Danh sách công đoạn chi tiết */}
      <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
        {debt.rows.map((row) => {
          const paidPct = row.thanhTien > 0 ? Math.min(100, Math.round((row.daThanhToan / row.thanhTien) * 100)) : 0;
          return (
            <div key={row.id} className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs hover:border-teal-400 transition-all">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{row.tenCongDoan}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      row.isInternalTeam
                        ? "bg-slate-100 text-slate-600 border-slate-200"
                        : "bg-sky-50 text-sky-700 border-sky-200"
                    }`}>
                      {row.isInternalTeam ? "Nội bộ" : "Gia công ngoài"}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1 truncate">
                    Thợ/Xưởng: <span className="font-semibold text-slate-700">{row.nguoiTen}</span>
                    {row.nguoiMa && (
                      <span className="ml-1.5 text-[11px] text-slate-400 tabular-nums">({row.nguoiMa})</span>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-extrabold tabular-nums text-sm text-slate-900">{formatVND(row.thanhTien)}</div>
                  <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold mt-1 ${DEBT_STATUS_BADGE[row.statusType] || DEBT_STATUS_BADGE.chua_chot}`}>
                    {row.statusLabel}
                  </span>
                </div>
              </div>

              <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                <div>
                  SL: <b className="text-slate-700">{row.soLuong.toLocaleString("vi-VN")}</b> × Đơn giá: <b className="text-slate-700">{formatVND(row.donGia)}</b>
                </div>
                <div>
                  Đã trả: <b className="text-emerald-700">{formatVND(row.daThanhToan)}</b> · Còn: <b className={row.conLai > 0 ? "text-rose-600" : "text-emerald-700"}>{formatVND(row.conLai)}</b>
                </div>
              </div>

              {row.thanhTien > 0 && (
                <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-teal-600 rounded-full transition-all" style={{ width: `${paidPct}%` }} />
                </div>
              )}
            </div>
          );
        })}

        {debt.rows.length === 0 && (
          <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Lệnh cắt chưa có công đoạn nào.
          </p>
        )}
      </div>
    </div>
  );
}

export function LenhCatSummaryModal({ lc, view, onClose }: { lc: LenhCat; view: LenhCatSummaryView; onClose: () => void }) {
  const [activeView, setActiveView] = useState<LenhCatSummaryView>(view);

  useEffect(() => {
    setActiveView(view);
  }, [view]);

  const isCost = activeView === "cost";
  const isDebt = activeView === "debt";

  let headerIcon = <UsersRound className="h-5 w-5 text-teal-200" />;
  let headerTitle = "Người phụ trách công đoạn";

  if (isCost) {
    headerIcon = <Calculator className="h-5 w-5 text-teal-200" />;
    headerTitle = "Tổng giá vốn lệnh cắt";
  } else if (isDebt) {
    headerIcon = <Wallet className="h-5 w-5 text-teal-200" />;
    headerTitle = "Công nợ công đoạn";
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={headerTitle}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-slate-50 shadow-2xl sm:max-w-2xl sm:rounded-3xl"
      >
        {/* Header gradient chuẩn Vải Thành Phẩm + Thanh chuyển tab nhanh */}
        <div className="sticky top-0 z-10 bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 px-4 py-4 sm:px-5 text-white shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 border border-white/20">
                {headerIcon}
              </div>
              <div className="min-w-0">
                <h2 className="font-extrabold text-base sm:text-lg tracking-tight truncate">{headerTitle}</h2>
                <p className="text-xs text-teal-100/90 truncate">
                  {lc.id} · {lc.tenSP}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 p-2 text-white transition cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 bg-black/20 backdrop-blur-md rounded-xl p-1 mt-3.5 border border-white/15">
            {[
              { id: "owners" as const, label: "Phụ trách", icon: UsersRound },
              { id: "cost" as const, label: "Giá vốn", icon: Calculator },
              { id: "debt" as const, label: "Công nợ", icon: Wallet },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 px-2 text-xs font-bold transition-all cursor-pointer ${
                    active ? "bg-white text-teal-800 shadow-sm" : "text-white/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {isCost && <CostSummary lc={lc} />}
          {isDebt && <DebtSummary lc={lc} />}
          {!isCost && !isDebt && <OwnersSummary lc={lc} />}
        </div>
      </div>
    </div>
  );
}
