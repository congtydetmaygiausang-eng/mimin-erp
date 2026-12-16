"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Building2,
  Copy,
  Check,
  ShieldCheck,
  Award,
  FileText,
  User,
  Shirt,
  QrCode,
  Printer,
  Download,
  Lock,
  ExternalLink,
  Layers,
  CheckCircle2,
  MapPin,
  ChevronRight,
  Eye,
  X,
} from "lucide-react";
import { COMPANY_INFO } from "@/lib/company-info";
import { EXCEL_VAI_SPECS_26 } from "@/lib/data/danh-muc-mau-vai-specs";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import { resolveProductDisplayMedia } from "@/components/danh-muc-sp/product-media-utils";
import { BrandShowcasePublic } from "@/components/company/BrandShowcasePublic";

type ViewAudience = "internal" | "qr_public";
type InternalTab = "overview" | "legal" | "brand" | "fabric_product" | "labels" | "qr_docs";

const INTERNAL_TABS: Array<{ id: InternalTab; label: string }> = [
  { id: "overview", label: "Tổng quan" },
  { id: "legal", label: "Pháp lý & Lãnh đạo" },
  { id: "brand", label: "Uy tín & Quy chuẩn Quốc gia" },
  { id: "fabric_product", label: "Quy trình, Vải & Sản phẩm" },
  { id: "labels", label: "Tem nhãn & Bao bì" },
  { id: "qr_docs", label: "Mã QR & Kho hồ sơ" },
];

const FEATURED_FABRICS = [
  { sku: "VAI-01", name: "TRẮNG 003", ptn: "D0-WH-0-01-00-0008", img: "/company/fabrics/trang-003.jpg" },
  { sku: "VAI-03", name: "XANH ĐEN 097", ptn: "D0-BL-0-05-00-0097", img: "/company/fabrics/xanh-den-097.jpg" },
  { sku: "VAI-09", name: "CỎ ÚA 044", ptn: "D0-BR-0-01-00-0016", img: "/company/fabrics/co-ua-044.jpg" },
  { sku: "VAI-04", name: "XÁM CHÌ 035", ptn: "D0-GY-0-04-00-0130", img: "/company/fabrics/xam-chi-035.jpg" },
  { sku: "VAI-11", name: "BÒ 068", ptn: "D0-BR-0-01-00-0068", img: "/company/fabrics/bo-068.jpg" },
];

const FEATURED_PRODUCTS = [
  { code: "POLO-TENNIS", name: "Bộ Polo Thể Thao Raglan", img: "/company/products/polo-tennis-trang-den.jpg" },
  { code: "POLO-KEM", name: "Áo Polo Kem Viền Cổ", img: "/company/products/polo-kem-co-vien.jpg" },
  { code: "POLO-TRANG", name: "Áo Polo Trắng Kẻ Vai", img: "/company/products/polo-trang-ke-vai.jpg" },
  { code: "POLO-PHOI", name: "Áo Polo Phối Ngực Đen Trắng", img: "/company/products/polo-phoi-den-trang.jpg" },
];

const VAULT_DOCS = [
  { stt: 1, name: "Giấy chứng nhận đăng ký doanh nghiệp (Lần 2)", type: "Pháp lý", date: "24/08/2026", status: "Đã xác thực", img: "", pdf: "" },
  { stt: 2, name: "Chứng nhận Hợp quy VTRI CR 14526089", type: "Chất lượng", date: "20/08/2026", status: "Đã cập nhật", img: "/company/vtri-cr-14526089.png", pdf: "" },
  { stt: 3, name: "Văn bằng bảo hộ nhãn hiệu POLOMIMIN® (556672)", type: "Thương hiệu", date: "02/07/2025", status: "Đã xác thực", img: "/company/logo-polomimin.jpg", pdf: "/company/docs/POLOMIMIN_VBNH.pdf" },
  { stt: 4, name: "Văn bằng bảo hộ nhãn hiệu MAN PJ® (557116)", type: "Thương hiệu", date: "03/07/2025", status: "Đã xác thực", img: "", pdf: "/company/docs/MAN_PJ_VBNH.pdf" },
  { stt: 5, name: "Mẫu Hóa đơn GTGT 1C26MTS & Bảng thông số nhãn sườn", type: "Hóa đơn / Tem", date: "10/08/2026", status: "Đã cập nhật", img: "/company/brand/nhan-suon-chi-tiet.jpg", pdf: "" },
];

export default function ThongTinCongTyPage() {
  const { dsSanPham } = useDanhMucSP();
  const [audience, setAudience] = useState<ViewAudience>("internal");
  const [activeTab, setActiveTab] = useState<InternalTab>("overview");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrCodeInput, setQrCodeInput] = useState("POLOMIMIN-CSPL-0318507560");
  const [qrHostMode, setQrHostMode] = useState<"mimin" | "vercel" | "lan">("mimin");
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      toast.success(`Đã sao chép: ${label}`);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      toast.error("Không thể sao chép vào clipboard");
    }
  };

  const isLocalHost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  const qrOrigin =
    qrHostMode === "mimin"
      ? "https://mimin.vn"
      : qrHostMode === "vercel"
        ? "https://mimin-erp.vercel.app"
        : isLocalHost
          ? "http://192.168.1.56:3000"
          : window.location.origin;

  const qrTargetUrl = `${qrOrigin}/brand?code=${encodeURIComponent(qrCodeInput || "POLOMIMIN-CSPL-0318507560")}`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(qrTargetUrl)}`;

  const featuredProducts = (dsSanPham || [])
    .filter((sp) => Boolean(resolveProductDisplayMedia(sp).coverImage))
    .slice(0, 4);

  const handleDownloadJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      company: {
        tenTiengViet: COMPANY_INFO.tenTiengViet,
        tenTiengAnh: COMPANY_INFO.tenTiengAnh,
        maSoThue: COMPANY_INFO.maSoThue,
        diaChiHoaDon: COMPANY_INFO.diaChiHoaDon,
        diaChiTruSoChinh: COMPANY_INFO.diaChiTruSoChinh,
        dienThoai: COMPANY_INFO.dienThoai,
        kyHieuHoaDon: COMPANY_INFO.kyHieuHoaDon,
      },
      trademarks: COMPANY_INFO.trademarks,
      vtriCr: COMPANY_INFO.vtriCrCode,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Ho_so_Doanh_nghiep_Giau_Sang_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Đã tải xuống hồ sơ doanh nghiệp!");
  };

  return (
    <div className="space-y-5 pb-12 max-w-7xl mx-auto">
      {/* TOP BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-black text-[#0A4F3C] uppercase tracking-wider">Thông tin Công ty &amp; Thương hiệu</span>
          <span className="text-slate-300">|</span>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setAudience("internal")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold cursor-pointer transition ${
                audience === "internal" ? "bg-[#0A4F3C] text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Lock className="w-3.5 h-3.5" /> Quản trị Nội bộ
            </button>
            <button
              type="button"
              onClick={() => setAudience("qr_public")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold cursor-pointer transition ${
                audience === "qr_public" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <QrCode className="w-3.5 h-3.5" /> Trang Khách hàng Quét QR
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/brand"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 font-bold text-[#0A4F3C]"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Mở link QR công khai
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> In hồ sơ
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 font-bold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Tải JSON
          </button>
        </div>
      </div>

      {audience === "qr_public" ? (
        <BrandShowcasePublic traceCode={qrCodeInput} />
      ) : (
        <div className="space-y-5">
          {/* Split Header */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-7 p-5 flex items-center gap-4 bg-white">
                <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-[#0A4F3C] to-[#063628] text-white flex items-center justify-center font-black text-xl shadow-md shrink-0">
                  GS
                </div>
                <div className="min-w-0">
                  <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight truncate">
                    {COMPANY_INFO.tenTiengViet}
                  </h1>
                  <div className="text-xs font-semibold text-slate-500 truncate">
                    {COMPANY_INFO.tenTiengAnh} ({COMPANY_INFO.tenVietTat})
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-mono font-bold text-emerald-900">
                      MST: {COMPANY_INFO.maSoThue}
                    </span>
                    <span className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-0.5 font-bold text-slate-700">
                      Ký hiệu HĐ: {COMPANY_INFO.kyHieuHoaDon}
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 bg-gradient-to-r from-[#063829] via-[#0A4F3C] to-[#0E5E48] p-5 flex items-center justify-center sm:justify-end gap-5 text-white">
                <div className="flex items-center gap-2.5">
                  <img src={COMPANY_INFO.logoUrl} alt="POLOMIMIN" className="h-11 w-11 rounded-full border-2 border-white/40 object-cover bg-black" />
                  <span className="text-lg font-black tracking-wide">POLOMIMIN®</span>
                </div>
                <div className="h-7 w-px bg-white/25" />
                <div className="flex items-center gap-2.5">
                  <div className="h-11 w-11 rounded-xl border border-white/30 bg-black flex flex-col items-center justify-center">
                    <div className="h-6 w-6 rounded-full border-2 border-white flex items-center justify-center font-serif font-bold text-[10px] leading-none">
                      PJ
                    </div>
                    <span className="text-[6px] tracking-widest text-white/90 mt-0.5">MAN PJ</span>
                  </div>
                  <span className="text-lg font-black tracking-wide">MAN PJ®</span>
                </div>
              </div>
            </div>
          </div>

          {/* Clean Sub-tab Strip (1 section at a time -> never cluttered) */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
            {INTERNAL_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer transition ${
                  activeTab === t.id
                    ? "bg-[#0A4F3C] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 1: TỔNG QUAN (Sạch, gọn, chuẩn Dashboard 1) */}
          {activeTab === "overview" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/90 to-white p-4 shadow-xs flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-xl bg-emerald-100 text-[#0A4F3C] flex items-center justify-center shrink-0"><FileText className="w-5 h-5" /></div>
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Hồ sơ doanh nghiệp</div>
                    <div className="text-2xl font-black text-slate-900">{VAULT_DOCS.length}</div>
                    <div className="text-[11px] font-bold text-emerald-700">Chuẩn pháp lý</div>
                  </div>
                </div>
                <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50/90 to-white p-4 shadow-xs flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0"><Award className="w-5 h-5" /></div>
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Thương hiệu bảo hộ</div>
                    <div className="text-2xl font-black text-slate-900">02</div>
                    <div className="text-[11px] font-bold text-emerald-700">POLOMIMIN® · MAN PJ®</div>
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50/80 to-white p-4 shadow-xs flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0"><Layers className="w-5 h-5" /></div>
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Sản phẩm &amp; Mã màu</div>
                    <div className="text-2xl font-black text-slate-900">{(dsSanPham || []).length || 20}</div>
                    <div className="text-[11px] font-bold text-emerald-700">{Object.keys(EXCEL_VAI_SPECS_26).length} mã màu vải</div>
                  </div>
                </div>
                <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-white p-4 shadow-xs flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center shrink-0"><ShieldCheck className="w-5 h-5" /></div>
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Tiêu chuẩn &amp; Hợp quy</div>
                    <div className="text-2xl font-black text-slate-900">CR</div>
                    <div className="text-[11px] font-bold text-emerald-700">VTRI {COMPANY_INFO.vtriCrCode}</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><Building2 className="w-4 h-4 text-[#0A4F3C]" /> Thông tin doanh nghiệp</h2>
                    <button type="button" onClick={() => setActiveTab("legal")} className="text-[11px] font-bold text-[#0A4F3C] hover:underline cursor-pointer">Chi tiết →</button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-5 rounded-xl bg-gradient-to-br from-[#083F30] to-[#0E5E48] p-4 text-white flex flex-col justify-between min-h-[140px]">
                      <div className="flex items-center gap-2">
                        <img src={COMPANY_INFO.logoUrl} alt="Logo" className="h-10 w-10 rounded-xl border border-white/30 object-cover bg-black" />
                        <div>
                          <div className="font-black text-xs">GIÀU SANG</div>
                          <div className="text-[10px] text-emerald-200">TEXTILE CO., LTD</div>
                        </div>
                      </div>
                      <div className="text-[11px] text-emerald-100 mt-3">
                        <div>Giám đốc: <b className="text-white">{COMPANY_INFO.nguoiDaiDien}</b></div>
                        <div>ĐT: <b className="text-white">{COMPANY_INFO.dienThoai}</b></div>
                      </div>
                    </div>
                    <div className="sm:col-span-7 space-y-2 text-xs">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                        <span className="text-slate-500">MST:</span>
                        <button type="button" onClick={() => void copyText("MST", COMPANY_INFO.maSoThue)} className="inline-flex items-center gap-1 font-mono font-black text-[#0A4F3C] cursor-pointer">
                          {COMPANY_INFO.maSoThue} <Copy className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                        <span className="text-slate-500">Ký hiệu HĐ:</span>
                        <button type="button" onClick={() => void copyText("Ký hiệu HĐ", COMPANY_INFO.kyHieuHoaDon)} className="inline-flex items-center gap-1 font-mono font-black text-slate-900 cursor-pointer">
                          {COMPANY_INFO.kyHieuHoaDon} <Copy className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-600 leading-snug">
                        <MapPin className="w-3 h-3 inline text-[#0A4F3C] mr-1" />
                        {COMPANY_INFO.diaChiHoaDon}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                  <h2 className="text-sm font-black text-slate-900">⚡ Điều hướng nhanh</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    {[
                      { tab: "legal" as InternalTab, label: "Pháp lý & Lãnh đạo", icon: Building2 },
                      { tab: "brand" as InternalTab, label: "Thương hiệu & Hợp quy", icon: Award },
                      { tab: "fabric_product" as InternalTab, label: "Vải & Sản phẩm", icon: Layers },
                      { tab: "labels" as InternalTab, label: "Tem nhãn & Bao bì", icon: Shirt },
                      { tab: "qr_docs" as InternalTab, label: "Mã QR & Kho hồ sơ", icon: QrCode },
                    ].map((q) => {
                      const Icon = q.icon;
                      return (
                        <button
                          key={q.tab}
                          type="button"
                          onClick={() => setActiveTab(q.tab)}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0A4F3C] hover:bg-emerald-50/40 p-3 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-8 w-8 rounded-lg bg-emerald-100/80 text-[#0A4F3C] flex items-center justify-center shrink-0"><Icon className="w-4 h-4" /></span>
                            <span className="font-bold text-slate-800 leading-tight">{q.label}</span>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Xổ hết toàn bộ nội dung chuẩn ra trong Tổng quan */}
              <BrandShowcasePublic traceCode={qrCodeInput} />
            </div>
          )}

          {/* TAB 2: PHÁP LÝ & LÃNH ĐẠO */}
          {activeTab === "legal" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 text-xs">
                <h2 className="text-sm font-black text-slate-900">📋 Thông tin Đăng ký Kinh doanh &amp; Hóa đơn</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { label: "Tên tiếng Việt", value: COMPANY_INFO.tenTiengViet },
                    { label: "Mã số thuế", value: COMPANY_INFO.maSoThue },
                    { label: "Ký hiệu hóa đơn", value: COMPANY_INFO.kyHieuHoaDon },
                    { label: "Điện thoại", value: COMPANY_INFO.dienThoai },
                    { label: "Địa chỉ hóa đơn GTGT", value: COMPANY_INFO.diaChiHoaDon },
                    { label: "Trụ sở chính (GPKD)", value: COMPANY_INFO.diaChiTruSoChinh },
                    { label: "Ngày ĐK / Thay đổi lần 2", value: `${COMPANY_INFO.ngayDangKyLanDau} · ${COMPANY_INFO.ngayThayDoiLan2}` },
                  ].map((r) => (
                    <div key={r.label} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500">{r.label}</div>
                        <div className="font-bold text-slate-900 mt-0.5">{r.value}</div>
                      </div>
                      <button type="button" onClick={() => void copyText(r.label, r.value)} className="text-slate-400 hover:text-slate-900 cursor-pointer shrink-0">
                        {copiedKey === r.label ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 text-xs">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5"><User className="w-4 h-4 text-[#0A4F3C]" /> Chủ sở hữu &amp; Đại diện pháp luật</h2>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                  <div className="text-base font-black text-slate-900">{COMPANY_INFO.nguoiDaiDien}</div>
                  <div className="text-slate-600 font-semibold">{COMPANY_INFO.chucDanh}</div>
                  <div className="font-mono text-slate-800">CCCD: <b>{COMPANY_INFO.cccdDaiDien}</b> · Sinh ngày: <b>{COMPANY_INFO.ngaySinhDaiDien}</b></div>
                  <div className="text-slate-600">Địa chỉ liên lạc: {COMPANY_INFO.diaChiLienLacDaiDien}</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: THƯƠNG HIỆU & HỢP QUY */}
          {activeTab === "brand" && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {COMPANY_INFO.trademarks.map((tm) => {
                  const isPolo = tm.brand === "POLOMIMIN";
                  return (
                    <div key={tm.certificateNo} className={`rounded-2xl p-5 text-white space-y-3 ${isPolo ? "bg-gradient-to-br from-[#063326] to-[#0A4F3C]" : "bg-slate-900"}`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          {tm.logoUrl ? (
                            <img src={tm.logoUrl} alt={tm.brand} className="h-12 w-12 rounded-xl object-cover bg-black border border-white/25" />
                          ) : (
                            <div className="h-12 w-12 rounded-xl bg-black border border-white/25 flex flex-col items-center justify-center">
                              <div className="h-7 w-7 rounded-full border-2 border-white flex items-center justify-center font-serif font-bold text-[11px] leading-none">
                                PJ
                              </div>
                              <span className="text-[6px] tracking-widest text-white/90 mt-0.5">MAN PJ</span>
                            </div>
                          )}
                          <div>
                            <div className="text-lg font-black">{tm.brand}®</div>
                            <div className="text-[11px] text-amber-300 font-bold">{isPolo ? "NEW GENERATION FABRIC" : "MENSWEAR COLLECTION"}</div>
                          </div>
                        </div>
                        <span className="rounded-full bg-white/15 px-3 py-1 font-mono font-black">GCN {tm.certificateNo}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-emerald-100">Ngày cấp: <b>{tm.issueDate}</b> · Số đơn: <b>{tm.applicationNo}</b> · Nhóm: <b>25, 35</b></div>
                        <a
                          href={isPolo ? "/company/docs/POLOMIMIN_VBNH.pdf" : "/company/docs/MAN_PJ_VBNH.pdf"}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1 font-bold text-white"
                        >
                          📄 Xem văn bằng (PDF)
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-indigo-200 bg-white p-5 flex flex-wrap items-center gap-4">
                <img
                  src={COMPANY_INFO.vtriCrUrl}
                  alt="VTRI CR 14526089"
                  onClick={() => setPreviewImg(COMPANY_INFO.vtriCrUrl)}
                  className="h-20 w-20 aspect-square rounded-xl border border-indigo-200 bg-white object-contain p-1 cursor-pointer"
                />
                <div className="space-y-1">
                  <div className="text-sm font-black text-indigo-950">Chứng nhận Hợp quy VTRI — Số CR: {COMPANY_INFO.vtriCrCode}</div>
                  <div className="text-slate-700 font-semibold">{COMPANY_INFO.vtriStandard}</div>
                  <div className="text-slate-600">Tiêu chuẩn: AATCC 61 · ISO 5077 · ISO 12945-2 · ISO 1833 · OEKO-TEX®</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: QUY TRÌNH, VẢI & SẢN PHẨM (CHỈ LẤY VÀI HÌNH KHUNG VUÔNG, GỌN ĐẸP) */}
          {activeTab === "fabric_product" && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black text-slate-900">🏭 Quy trình Sản xuất Chuẩn Quốc gia (08 Công đoạn)</h2>
                    <p className="text-slate-500">Tuân thủ Quy chuẩn Kỹ thuật Quốc gia QCVN 01:2017/BCT &amp; TCCS</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                  {COMPANY_INFO.productionSteps.map((s) => (
                    <div key={s.step} className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1">
                      <div className="inline-block rounded-md bg-[#0A4F3C] px-2 py-0.5 font-mono text-[10px] font-black text-white">Bước {s.step}</div>
                      <div className="font-black text-emerald-950">{s.stage}</div>
                      <div className="text-[11px] text-slate-600">{s.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-black text-slate-900">🎨 Mẫu vải tiêu biểu (Khung vuông 1:1)</h2>
                    <p className="text-slate-500">Cá sấu Polyester 4 chiều · {COMPANY_INFO.thanhPhanChuan}</p>
                  </div>
                  <Link href="/kho-vai-tinhmann" className="text-xs font-bold text-[#0A4F3C] hover:underline">Xem đủ 26 mã vải →</Link>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {FEATURED_FABRICS.map((f) => (
                    <button
                      key={f.sku}
                      type="button"
                      onClick={() => setPreviewImg(f.img)}
                      className="group rounded-xl border border-slate-200 bg-slate-50 overflow-hidden text-center cursor-pointer hover:shadow-md transition"
                    >
                      <div className="aspect-square w-full overflow-hidden bg-white">
                        <img src={f.img} alt={f.name} className="w-full h-full object-cover group-hover:scale-105 transition" />
                      </div>
                      <div className="p-2 space-y-0.5">
                        <div className="font-mono font-black text-slate-900">{f.sku} · {f.name}</div>
                        <div style={{ fontFeatureSettings: '"zero" 0' }} className="text-[10px] text-slate-500 truncate">{f.ptn}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-black text-slate-900">👕 Sản phẩm tiêu biểu (Khung vuông 1:1)</h2>
                    <p className="text-slate-500">Chỉ hiển thị 4 sản phẩm đại diện để trang gọn đẹp</p>
                  </div>
                  <Link href="/danh-muc-sp" className="text-xs font-bold text-[#0A4F3C] hover:underline">Xem tất cả sản phẩm →</Link>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  {FEATURED_PRODUCTS.map((sp) => (
                    <div key={sp.code} onClick={() => setPreviewImg(sp.img)} className="group cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden hover:shadow-md transition">
                      <div className="aspect-square w-full bg-white overflow-hidden">
                        <img src={sp.img} alt={sp.name} className="w-full h-full object-cover object-top group-hover:scale-105 transition" />
                      </div>
                      <div className="p-2.5">
                        <div className="font-mono text-[10px] font-bold text-[#0A4F3C]">{sp.code}</div>
                        <div className="font-bold text-slate-900 truncate">{sp.name}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: TEM NHÃN & BAO BÌ (KHUNG VUÔNG 1:1) */}
          {activeTab === "labels" && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
              <div>
                <h2 className="text-sm font-black text-slate-900">🏷️ Bộ nhận diện Tem nhãn &amp; Bao bì (Khung vuông 1:1)</h2>
                <p className="text-slate-500">Bấm vào từng ảnh để xem chi tiết kích thước &amp; thông số</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {[
                  { src: "/company/brand/the-treo-xanh-reu.jpg", label: "Thẻ treo Xanh Rêu" },
                  { src: "/company/brand/the-treo-2-mat.jpg", label: "Thẻ treo 2 mặt + QR" },
                  { src: "/company/brand/nhan-suon-thuc-te.jpg", label: "Nhãn sườn Satin + CR" },
                  { src: "/company/brand/nhan-suon-chi-tiet.jpg", label: "Bọc tách nhãn 35×100mm" },
                  { src: "/company/brand/tui-zip-ao-polo.jpg", label: "Túi zip Áo Polo PRO" },
                  { src: "/company/brand/tui-zip-nextsoft.jpg", label: "Túi zip Nextsoft 4+" },
                  { src: "/company/brand/the-treo-bao-ho.jpg", label: "Thẻ treo Bảo hộ Độc quyền" },
                  { src: "/company/brand/the-treo-ngf.jpg", label: "Thẻ treo New Generation" },
                ].map((it) => (
                  <button
                    key={it.src}
                    type="button"
                    onClick={() => setPreviewImg(it.src)}
                    className="group rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden text-left cursor-pointer hover:shadow-md transition"
                  >
                    <div className="aspect-square w-full bg-white overflow-hidden">
                      <img src={it.src} alt={it.label} className="w-full h-full object-cover group-hover:scale-105 transition" />
                    </div>
                    <div className="p-2.5 font-bold text-slate-800 truncate">{it.label}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: MÃ QR & KHO HỒ SƠ */}
          {activeTab === "qr_docs" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-black text-slate-900">📱 Mã QR Truy xuất Công khai (mimin.vn)</h2>
                <p className="text-slate-500">Khi khách quét mã QR bằng Zalo / Camera điện thoại, sẽ mở thẳng trang <b>/brand</b> trên <b>mimin.vn</b> (không cần đăng nhập).</p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrHostMode("mimin")}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                      qrHostMode === "mimin" ? "bg-[#0A4F3C] text-white border-[#0A4F3C]" : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    🌐 Công khai (mimin.vn)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrHostMode("vercel")}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                      qrHostMode === "vercel" ? "bg-[#0A4F3C] text-white border-[#0A4F3C]" : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    ☁️ Link Vercel
                  </button>
                  {isLocalHost && (
                    <button
                      type="button"
                      onClick={() => setQrHostMode("lan")}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        qrHostMode === "lan" ? "bg-[#0A4F3C] text-white border-[#0A4F3C]" : "bg-slate-50 text-slate-700 border-slate-200"
                      }`}
                    >
                      📶 Wi-Fi nội bộ
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={qrCodeInput}
                  onChange={(e) => setQrCodeInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900"
                />
                <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="aspect-square w-44 rounded-xl bg-white p-2 border border-slate-200">
                    <img
                      src={qrImageUrl}
                      alt="QR Code mimin.vn"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="mt-2 font-mono font-bold text-slate-700">{qrCodeInput}</div>
                  <div className="mt-1 text-[10px] font-mono text-[#0A4F3C] font-bold break-all text-center">{qrTargetUrl}</div>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText("Link QR công khai", qrTargetUrl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copy link
                    </button>
                    <a
                      href={qrImageUrl}
                      download={`QR-POLOMIMIN-${qrCodeInput}.png`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0A4F3C] hover:bg-[#083F30] px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      <Download className="w-3 h-3" /> Tải ảnh QR
                    </a>
                  </div>
                  <Link href={`/brand?code=${encodeURIComponent(qrCodeInput)}`} target="_blank" className="mt-2 text-[#0A4F3C] font-bold hover:underline">
                    Mở thử trang khách quét QR →
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-black text-slate-900">📁 Hồ sơ Doanh nghiệp Gần đây</h2>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-center">STT</th>
                        <th className="px-3 py-2 text-left">Tên hồ sơ / tài liệu</th>
                        <th className="px-3 py-2 text-left">Loại</th>
                        <th className="px-3 py-2 text-left">Ngày</th>
                        <th className="px-3 py-2 text-center">Trạng thái</th>
                        <th className="px-3 py-2 text-right">Xem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {VAULT_DOCS.map((d) => (
                        <tr key={d.stt} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-center font-mono text-slate-500">{d.stt}</td>
                          <td className="px-3 py-2 font-bold text-slate-900">{d.name}</td>
                          <td className="px-3 py-2 text-slate-600">{d.type}</td>
                          <td className="px-3 py-2 font-mono text-slate-500">{d.date}</td>
                          <td className="px-3 py-2 text-center">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" /> {d.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                            {d.pdf && (
                              <a href={d.pdf} target="_blank" rel="noreferrer" className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-[#0A4F3C] hover:bg-emerald-100">
                                📄 PDF
                              </a>
                            )}
                            {d.img ? (
                              <button type="button" onClick={() => setPreviewImg(d.img)} className="text-[#0A4F3C] hover:underline cursor-pointer">
                                <Eye className="w-4 h-4 inline" />
                              </button>
                            ) : !d.pdf ? (
                              <span className="text-slate-400">—</span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {previewImg && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/85 p-4" onClick={() => setPreviewImg(null)}>
          <div className="relative max-w-2xl rounded-2xl bg-white p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setPreviewImg(null)} className="absolute right-3 top-3 rounded-full bg-slate-900 p-1.5 text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
            <img src={previewImg} alt="Xem ảnh" className="max-h-[82vh] w-auto rounded-xl object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
