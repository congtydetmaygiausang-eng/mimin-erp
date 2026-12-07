"use client";

import { Building2, Factory, Mail, MapPin, Phone, Plus, Shirt } from "lucide-react";
import Link from "next/link";
import {
  thuocNhomSanXuatVai,
  type LoaiNccSanXuatVai,
  type NhaCungCapModel,
  useNhaCungCap,
} from "@/lib/data/nha-cung-cap-store";

type NhomDanhBa = {
  key: LoaiNccSanXuatVai;
  title: string;
  desc: string;
  icon: typeof Building2;
  color: string;
  empty: string;
};

const NHOM_DANH_BA: NhomDanhBa[] = [
  {
    key: "soi",
    title: "NCC sợi",
    desc: "Dùng cho bước nhập sợi khi tạo lệnh SX vải",
    icon: Shirt,
    color: "blue",
    empty: "Chưa có nhà cung cấp sợi",
  },
  {
    key: "det",
    title: "NCC dệt",
    desc: "Dùng cho bước giao dệt/gia công vải mộc",
    icon: Factory,
    color: "violet",
    empty: "Chưa có nhà cung cấp dệt",
  },
  {
    key: "nhuom",
    title: "NCC nhuộm",
    desc: "Dùng cho bước giao nhuộm và hoàn tất màu",
    icon: Building2,
    color: "rose",
    empty: "Chưa có nhà cung cấp nhuộm",
  },
];

const colorClass: Record<string, { wrap: string; icon: string; badge: string; stat: string }> = {
  blue: {
    wrap: "border-slate-200/90 bg-white",
    icon: "bg-sky-50 text-sky-700 border border-sky-200",
    badge: "bg-sky-50 text-sky-700 border border-sky-200",
    stat: "text-sky-700",
  },
  violet: {
    wrap: "border-slate-200/90 bg-white",
    icon: "bg-teal-50 text-teal-700 border border-teal-200",
    badge: "bg-teal-50 text-teal-700 border border-teal-200",
    stat: "text-teal-700",
  },
  rose: {
    wrap: "border-slate-200/90 bg-white",
    icon: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    badge: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    stat: "text-emerald-700",
  },
};

function NccCard({ ncc, badgeClass }: { ncc: NhaCungCapModel; badgeClass: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:border-teal-400 hover:shadow-md p-3.5 transition-all">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-slate-900">{ncc.ten_ncc}</div>
          <div className="mt-1 inline-block tabular-nums font-bold text-[11px] bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200">
            {ncc.ma_ncc}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass}`}>
          {ncc.loai}
        </span>
      </div>

      <div className="mt-3 space-y-1.5 text-xs text-slate-600 bg-white/80 rounded-xl border border-slate-100 p-2.5">
        {ncc.sdt && (
          <div className="flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 shrink-0 text-teal-600" />
            <span className="truncate font-medium">{ncc.sdt}</span>
          </div>
        )}
        {ncc.email && (
          <div className="flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5 shrink-0 text-teal-600" />
            <span className="truncate">{ncc.email}</span>
          </div>
        )}
        {ncc.dia_chi && (
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" />
            <span className="truncate">{ncc.dia_chi}</span>
          </div>
        )}
        {!ncc.sdt && !ncc.email && !ncc.dia_chi && (
          <div className="text-[11px] text-slate-400 italic">Chưa cập nhật thông tin liên hệ</div>
        )}
      </div>

      {ncc.danh_muc_chi_tiet && ncc.danh_muc_chi_tiet.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {ncc.danh_muc_chi_tiet.map((item) => (
            <span key={item} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function MasterData() {
  const { list, loading } = useNhaCungCap();
  const danhBaSxVai = NHOM_DANH_BA.map((nhom) => ({
    ...nhom,
    items: list.filter((ncc) => thuocNhomSanXuatVai(ncc, nhom.key)),
  }));

  const tong = danhBaSxVai.reduce((sum, nhom) => sum + nhom.items.length, 0);

  return (
    <div className="space-y-5">
      {/* Thanh tiêu đề & CTA đồng bộ Vải Thành Phẩm */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">Danh bạ NCC & Xưởng sản xuất vải</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tự cập nhật từ danh sách Nhà cung cấp, dùng trực tiếp trong quy trình Lệnh SX sợi - dệt - nhuộm.
          </p>
        </div>
        <Link
          href="/nha-cung-cap"
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-teal-800 transition"
        >
          <Plus className="h-4 w-4" />
          Cập nhật NCC
        </Link>
      </div>

      {/* 3 Thẻ KPI chuẩn Vải Thành Phẩm */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {danhBaSxVai.map((nhom) => {
          const Icon = nhom.icon;
          const colors = colorClass[nhom.color];
          return (
            <div
              key={nhom.key}
              className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm hover:shadow-md hover:border-teal-400 transition-all flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-slate-500">{nhom.title}</div>
                <div className={`text-2xl font-extrabold tracking-tight tabular-nums mt-1 ${colors.stat}`}>
                  {nhom.items.length} <span className="text-xs font-semibold text-slate-400">đơn vị</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{nhom.desc}</div>
              </div>
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${colors.icon}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center text-sm font-semibold text-slate-500 shadow-sm">
          Đang tải danh bạ nhà cung cấp...
        </div>
      ) : tong === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-sm font-semibold text-amber-800 shadow-sm">
          Chưa có NCC thuộc loại sợi, dệt hoặc nhuộm. Anh vào “Cập nhật NCC” để chọn đúng vai trò/chuyên môn.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {danhBaSxVai.map((nhom) => {
            const Icon = nhom.icon;
            const colors = colorClass[nhom.color];
            return (
              <section key={nhom.key} className={`rounded-2xl border p-4 shadow-sm ${colors.wrap}`}>
                <div className="mb-3.5 pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${colors.icon}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 truncate">{nhom.title}</h3>
                      <p className="text-[11px] text-slate-500 truncate">{nhom.desc}</p>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs tabular-nums font-bold ${colors.badge}`}>
                    {nhom.items.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {nhom.items.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs font-semibold text-slate-400">
                      {nhom.empty}
                    </div>
                  ) : (
                    nhom.items.map((ncc) => <NccCard key={ncc.id} ncc={ncc} badgeClass={colors.badge} />)
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
