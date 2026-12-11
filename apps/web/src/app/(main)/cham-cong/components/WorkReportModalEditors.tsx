"use client";

import {
  CheckCircle2,
  Edit3,
  Lock,
  Plus,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  getEffectiveStageLabel,
  getEffectiveStageUnit,
  type ActiveLenhCatOption,
  type BaoCaoCatMaItem,
  type BaoCaoCongViecRecord,
} from "@/lib/bao-cao-cong-viec-utils";
import type { BaoCaoEmployeeOption } from "./BaoCaoCongViecModal";

export function TodaySubmittedReportsBox({
  ngay,
  reports,
  isAdmin,
  editingIds,
  onEdit,
  onDelete,
}: {
  ngay: string;
  reports: BaoCaoCongViecRecord[];
  isAdmin: boolean;
  editingIds: Set<string>;
  onEdit: (rec: BaoCaoCongViecRecord) => void;
  onDelete?: (rec: BaoCaoCongViecRecord) => void;
}) {
  if (reports.length === 0) return null;

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 dark:border-emerald-800/50 dark:bg-emerald-950/20 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-200">
        <div className="flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Đã gửi <b>{reports.length} mục</b> báo cáo ngày {ngay} (chọn khâu bên dưới để gửi thêm hoặc bấm Sửa):
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        {reports.map((rec) => {
          const isLocked = !isAdmin && rec.trangThaiDuyet === "da_duyet";
          const isBeingEdited = editingIds.has(rec.id);
          const stageLabel = getEffectiveStageLabel(rec);
          const unit = getEffectiveStageUnit(rec);
          return (
            <div
              key={rec.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/90 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-800/40 px-2.5 py-1.5 text-xs"
            >
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-800 font-bold text-[11px]">
                  {stageLabel}
                </span>
                <span className="font-black text-slate-900 dark:text-white tabular-nums">
                  {rec.sanLuong.toLocaleString("vi-VN")} {unit}
                </span>
                {rec.maSP && (
                  <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                    · {rec.maSP}
                  </span>
                )}
                {rec.lamChungNhom && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                    Làm chung
                  </span>
                )}
                {rec.trangThaiDuyet === "da_duyet" ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    <Lock className="w-2.5 h-2.5" /> Đã duyệt
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Mới gửi
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!isLocked ? (
                  <>
                    <button
                      type="button"
                      disabled={isBeingEdited}
                      onClick={() => onEdit(rec)}
                      className="px-2 py-1 rounded-md border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{isBeingEdited ? "Đang sửa" : "Sửa"}</span>
                    </button>
                    {onDelete && (
                      <button
                        type="button"
                        onClick={() => onDelete(rec)}
                        className="p-1 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Xóa mục báo cáo này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                ) : (
                  <span className="text-[10px] text-slate-400 font-medium">Đã khóa sau duyệt</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ActiveOrderChipsBar({
  orders,
  selectedOrderId,
  onPick,
}: {
  orders: ActiveLenhCatOption[];
  selectedOrderId?: string;
  onPick: (order: ActiveLenhCatOption) => void;
}) {
  if (orders.length === 0) return null;
  const visible = orders.slice(0, 10);

  return (
    <div className="space-y-1">
      <div className="text-[10px] font-bold text-slate-500">
        Chọn nhanh từ Lệnh cắt đang chạy (tự điền mã &amp; gắn lệnh):
      </div>
      <div className="flex flex-wrap gap-1">
        {visible.map((o) => {
          const isPicked = selectedOrderId === o.id;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => onPick(o)}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition cursor-pointer ${
                isPicked
                  ? "bg-teal-600 text-white border-teal-600"
                  : "bg-slate-50 hover:bg-teal-50 text-slate-700 border-slate-200 hover:border-teal-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700"
              }`}
              title={`${o.id} · ${o.tenSP} (${o.tongSL.toLocaleString("vi-VN")} SP)`}
            >
              {o.maSP}
              {o.tongSL > 0 ? ` (${o.tongSL})` : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MaHangListEditor({
  label,
  required = false,
  entries,
  activeOrders = [],
  selectedOrderId,
  onSelectOrder,
  onChange,
}: {
  label: string;
  required?: boolean;
  entries: string[];
  activeOrders?: ActiveLenhCatOption[];
  selectedOrderId?: string;
  onSelectOrder?: (order: ActiveLenhCatOption) => void;
  onChange: (nextList: string[]) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
          <Tag className="w-3 h-3 text-teal-600 shrink-0" />
          <span>
            {label} {required && <span className="text-rose-500">*</span>}
          </span>
        </label>
        <button
          type="button"
          onClick={() => onChange([...entries, ""])}
          className="px-2 py-0.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
          <span>Thêm mã</span>
        </button>
      </div>

      {activeOrders.length > 0 && onSelectOrder && (
        <ActiveOrderChipsBar
          orders={activeOrders}
          selectedOrderId={selectedOrderId}
          onPick={onSelectOrder}
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {entries.map((code, ci) => (
          <div key={ci} className="flex items-center gap-1">
            <input
              type="text"
              value={code}
              onChange={(e) => {
                const next = entries.map((item, idx) => (idx === ci ? e.target.value : item));
                onChange(next);
              }}
              placeholder={`Mã hàng #${ci + 1} (VD: BPJ-347, TINA-17...)`}
              aria-label={`Mã hàng #${ci + 1}`}
              className="input h-9 text-xs font-bold flex-1"
            />
            {entries.length > 1 && (
              <button
                type="button"
                onClick={() => onChange(entries.filter((_, idx) => idx !== ci))}
                className="h-9 w-8 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center cursor-pointer shrink-0"
                title="Xóa ô mã hàng này"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CatMaListEditor({
  entries,
  activeOrders = [],
  selectedOrderId,
  onSelectOrder,
  onChange,
}: {
  entries: BaoCaoCatMaItem[];
  activeOrders?: ActiveLenhCatOption[];
  selectedOrderId?: string;
  onSelectOrder?: (order: ActiveLenhCatOption) => void;
  onChange: (nextList: BaoCaoCatMaItem[]) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
          <Tag className="w-3 h-3 text-teal-600 shrink-0" />
          <span>Danh sách mã đã cắt &amp; Trạng thái trải *</span>
        </label>
        <button
          type="button"
          onClick={() => onChange([...entries, { maHang: "", daTraiXong: false }])}
          className="px-2 py-0.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
          <span>Thêm mã</span>
        </button>
      </div>

      {activeOrders.length > 0 && onSelectOrder && (
        <ActiveOrderChipsBar
          orders={activeOrders}
          selectedOrderId={selectedOrderId}
          onPick={onSelectOrder}
        />
      )}

      <div className="space-y-1.5">
        {entries.map((item, ci) => (
          <div
            key={ci}
            className="flex flex-col sm:flex-row sm:items-center gap-1.5 p-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700"
          >
            <input
              type="text"
              value={item.maHang}
              onChange={(e) => {
                const next = entries.map((rowItem, idx) =>
                  idx === ci ? { ...rowItem, maHang: e.target.value } : rowItem
                );
                onChange(next);
              }}
              placeholder={`Nhập mã #${ci + 1} (VD: BPJ-347...)`}
              aria-label={`Mã cắt #${ci + 1}`}
              className="input h-8 text-xs font-bold flex-1 bg-white dark:bg-slate-900"
            />
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = entries.map((rowItem, idx) =>
                    idx === ci ? { ...rowItem, daTraiXong: true } : rowItem
                  );
                  onChange(next);
                }}
                className={`px-2.5 h-8 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  item.daTraiXong
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                    : "bg-white text-slate-600 border-slate-200 hover:border-emerald-400"
                }`}
              >
                Đã trải xong
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = entries.map((rowItem, idx) =>
                    idx === ci ? { ...rowItem, daTraiXong: false } : rowItem
                  );
                  onChange(next);
                }}
                className={`px-2.5 h-8 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  !item.daTraiXong
                    ? "bg-amber-500 text-white border-amber-500 shadow-2xs"
                    : "bg-white text-slate-600 border-slate-200 hover:border-amber-400"
                }`}
              >
                Chưa xong
              </button>
              {entries.length > 1 && (
                <button
                  type="button"
                  onClick={() => onChange(entries.filter((_, idx) => idx !== ci))}
                  className="h-8 w-8 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center cursor-pointer"
                  title="Xóa dòng mã này"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SharedTeamSelector({
  enabled,
  peers,
  selfMaNV,
  employees,
  onToggle,
  onChangePeers,
}: {
  enabled: boolean;
  peers: string[];
  selfMaNV: string;
  employees: BaoCaoEmployeeOption[];
  onToggle: (nextEnabled: boolean) => void;
  onChangePeers: (nextPeers: string[]) => void;
}) {
  const candidates = employees.filter(
    (e) => e.maNV.trim().toUpperCase() !== selfMaNV.trim().toUpperCase()
  );

  return (
    <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 dark:border-indigo-800/50 dark:bg-indigo-950/15 p-2.5 space-y-2">
      <label className="flex items-start gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onToggle(e.target.checked)}
          className="mt-0.5 rounded border-indigo-400 text-indigo-600 focus:ring-indigo-500"
        />
        <div className="text-xs leading-snug">
          <div className="font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>Làm chung cùng tổ (tính chung sản lượng bàn, không cộng đúp)</span>
          </div>
          <p className="text-[10px] text-indigo-700/80 dark:text-indigo-300/80">
            Mỗi người vẫn được ghi nhận KPI cá nhân, tổng sản lượng toàn xưởng sẽ gộp tránh cộng 2 lần.
          </p>
        </div>
      </label>

      {enabled && candidates.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-indigo-200/60 dark:border-indigo-800/40">
          <div className="text-[10px] font-bold text-indigo-800 dark:text-indigo-300">
            Chọn đồng đội làm chung bàn/nhóm (không bắt buộc):
          </div>
          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
            {candidates.map((emp) => {
              const selected = peers.includes(emp.maNV);
              return (
                <button
                  key={emp.maNV}
                  type="button"
                  onClick={() =>
                    onChangePeers(
                      selected ? peers.filter((p) => p !== emp.maNV) : [...peers, emp.maNV]
                    )
                  }
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition cursor-pointer ${
                    selected
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white hover:bg-indigo-100 text-slate-700 border-indigo-200 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  {emp.hoTen} ({emp.maNV})
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
