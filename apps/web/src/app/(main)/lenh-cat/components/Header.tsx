// ============ PREMIUM HEADER + STATS ============
// Tach tu page.tsx (2026-08-05 - toi uu B.7)

import { Scissors, Plus, Clock, CheckCircle2, Wallet, Package } from "lucide-react";
import { formatVNDShort } from "@/lib/data/real-data";
import { StatCard } from "./LCard";

interface HeaderProps {
  stats: {
    tongLC: number;
    tongSL: number;
    nhap: number;
    dangCat: number;
    daTao: number;
    hoanThanh: number;
    chuyenTiep?: number;
    tongGiaVon: number;
    giaVonTBSP: number;
  };
  onCreate: () => void;
}

export function PremiumHeader({ stats, onCreate }: HeaderProps) {
  return (
    <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-2xl md:rounded-3xl p-3 sm:p-5 mb-3 sm:mb-5 space-y-3 sm:space-y-4">
      {/* Top: Title & Actions */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 sm:gap-4 md:gap-6">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
            <Scissors className="w-5 h-5 sm:w-7 sm:h-7 text-sky-600 shrink-0" /> Tổng Quan Sản Xuất
          </h1>
          <p className="text-[11px] sm:text-sm font-semibold text-slate-600 mt-0.5 sm:mt-1 max-w-xl leading-snug">
            Quản lý toàn bộ vòng đời lệnh cắt: phân bổ size, theo dõi tiến độ các khâu gia công và kiểm soát giá vốn tự động.
          </p>
        </div>

        <div className="flex items-center w-full md:w-auto shrink-0">
          <button
            onClick={onCreate}
            className="w-full md:w-auto justify-center group px-4 py-2 sm:py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs sm:text-sm shadow-sm transition-all flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" />
            <span className="uppercase tracking-wide">Tạo lệnh cắt</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3">
        {(() => {
          const chuyenTiepCount = stats.chuyenTiep ?? 0;
          const activeOpenCount = stats.nhap + stats.daTao + chuyenTiepCount + stats.dangCat;
          return (
            <>
              <DashboardStat
                icon={<Package className="w-3.5 h-3.5" />}
                label="Tổng Lệnh Sản Xuất"
                value={stats.tongLC.toString()}
                sub={`${activeOpenCount} chưa xong · ${stats.hoanThanh} hoàn thành · ${(stats.tongSL ?? 0).toLocaleString()} SP`}
                colorClass="text-sky-600"
              />
              <DashboardStat
                icon={<Clock className="w-3.5 h-3.5" />}
                label="Chờ Xử Lý & Đang Làm"
                value={activeOpenCount.toString()}
                sub={`${stats.nhap} nháp · ${chuyenTiepCount} chuyển tiếp · ${stats.dangCat} đang làm`}
                colorClass="text-amber-600"
              />
              <DashboardStat
                icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                label="Đã Hoàn Thành"
                value={stats.hoanThanh.toString()}
                sub={stats.daTao > 0 ? `${stats.daTao} đã tạo · ${stats.hoanThanh} hoàn thành` : "100% hoàn tất quy trình"}
                colorClass="text-emerald-700"
              />
            </>
          );
        })()}
        <DashboardStat
          icon={<Wallet className="w-3.5 h-3.5" />}
          label="Tổng Giá Vốn Tạm Tính"
          value={formatVNDShort(stats.tongGiaVon)}
          sub={`Bình quân: ${formatVNDShort(stats.giaVonTBSP)}/sp`}
          colorClass="text-purple-700"
        />
      </div>
    </div>
  );
}

function DashboardStat({ icon, label, value, sub, colorClass }: { icon: React.ReactNode; label: string; value: string; sub: string; colorClass: string }) {
  return (
    <div className="bg-white/80 backdrop-blur-sm rounded-xl sm:rounded-2xl border border-white p-2.5 sm:p-4 shadow-sm transition hover:scale-[1.02]">
      <div className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1 leading-tight">
        {icon} <span className="truncate">{label}</span>
      </div>
      <div className="mt-1 flex flex-col">
        <span className={`text-lg sm:text-2xl font-black tabular-nums leading-tight ${colorClass}`}>{value}</span>
        <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 mt-0.5 truncate">{sub}</span>
      </div>
    </div>
  );
}
