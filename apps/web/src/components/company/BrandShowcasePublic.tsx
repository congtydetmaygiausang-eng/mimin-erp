"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Calendar,
  MapPin,
  ShieldCheck,
  Users,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Layers,
  Shirt,
  Leaf,
  Award,
  X,
} from "lucide-react";
import { COMPANY_INFO } from "@/lib/company-info";

const FEATURED_PRODUCTS = [
  { code: "POLO-TENNIS", name: "Bộ Polo Thể Thao Raglan", img: "/company/products/polo-tennis-trang-den.jpg" },
  { code: "POLO-KEM", name: "Áo Polo Kem Viền Cổ", img: "/company/products/polo-kem-co-vien.jpg" },
  { code: "POLO-TRANG", name: "Áo Polo Trắng Kẻ Vai", img: "/company/products/polo-trang-ke-vai.jpg" },
  { code: "POLO-PHOI", name: "Áo Polo Phối Ngực Đen Trắng", img: "/company/products/polo-phoi-den-trang.jpg" },
];

const HERO_SLIDES = [
  {
    eyebrow: "CÔNG TY TNHH DỆT MAY",
    title: "GIÀU SANG",
    subtitle: "POLOMIMIN® | MAN PJ®",
    desc: "Doanh nghiệp dệt may chuyên sản xuất vải và may mặc chất lượng cao, sở hữu hai thương hiệu được bảo hộ độc quyền tại Việt Nam.",
    img1: "/company/brand/the-treo-xanh-reu.jpg",
    img2: "/company/brand/the-treo-2-mat.jpg",
  },
  {
    eyebrow: "CÔNG NGHỆ CHẤT LIỆU THẾ HỆ MỚI",
    title: "NEW GENERATION FABRIC",
    subtitle: "96% Polyester · 4% Spandex",
    desc: "Cấu trúc vải cá sấu 4 chiều (260–275 GSM), mềm mượt, thấm hút mồ hôi, mát da khi mặc và bền màu vượt trội.",
    img1: "/company/brand/the-treo-ngf.jpg",
    img2: "/company/brand/the-treo-bao-ho.jpg",
  },
  {
    eyebrow: "CHỨNG NHẬN HỢP QUY & KIỂM NGHIỆM",
    title: "VTRI CR 14526089",
    subtitle: "QCVN 01:2017/BCT · OEKO-TEX®",
    desc: "Kiểm soát nghiêm ngặt theo tiêu chuẩn quốc tế: AATCC 61, ISO 5077, ISO 12945-2, ISO 1833 — an toàn tuyệt đối cho làn da.",
    img1: "/company/brand/nhan-suon-thuc-te.jpg",
    img2: "/company/vtri-cr-14526089.png",
  },
  {
    eyebrow: "ĐÓNG GÓI & TRUY XUẤT NGUỒN GỐC",
    title: "POLOMIMIN PRO",
    subtitle: "Chuẩn mực từng đường kim mũi chỉ",
    desc: "Bao bì chống ẩm cao cấp, nhãn sườn Satin dệt nét, tích hợp mã QR minh bạch nguồn gốc sản phẩm.",
    img1: "/company/brand/tui-zip-ao-polo.jpg",
    img2: "/company/brand/tui-zip-nextsoft.jpg",
  },
];

const FEATURED_FABRICS = [
  { sku: "VAI-01", name: "TRẮNG 003", brand: "POLOMIMIN", img: "/company/fabrics/trang-003.jpg" },
  { sku: "VAI-03", name: "XANH ĐEN 097", brand: "POLOMIMIN", img: "/company/fabrics/xanh-den-097.jpg" },
  { sku: "VAI-09", name: "CỎ ÚA 044", brand: "POLOMIMIN", img: "/company/fabrics/co-ua-044.jpg" },
  { sku: "VAI-04", name: "XÁM CHÌ 035", brand: "POLOMIMIN", img: "/company/fabrics/xam-chi-035.jpg" },
  { sku: "VAI-11", name: "BÒ 068", brand: "POLOMIMIN", img: "/company/fabrics/bo-068.jpg" },
];

export function BrandShowcasePublic({ traceCode }: { traceCode?: string }) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4800);
    return () => clearInterval(t);
  }, [paused]);

  return (
    <div className="space-y-6 text-slate-900">
      {/* 1. LUXURY AUTO-SLIDING HORIZONTAL HERO */}
      <div
        className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#062E22] via-[#0A4F3C] to-[#0D4D3A] text-white shadow-xl"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div
          className="flex transition-transform duration-1000 ease-in-out"
          style={{ transform: `translateX(-${slideIdx * 100}%)` }}
        >
          {HERO_SLIDES.map((s, idx) => (
            <div key={idx} className="w-full shrink-0 grid grid-cols-1 lg:grid-cols-12 items-center">
              <div className="lg:col-span-7 p-6 sm:p-10 space-y-4">
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-200">
                  {s.eyebrow}
                </div>
                <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-none">
                  {s.title}
                </h1>
                <div className="text-base sm:text-xl font-black tracking-wider text-amber-300">
                  {s.subtitle}
                </div>
                <p className="text-xs sm:text-sm text-emerald-100/95 max-w-xl leading-relaxed">
                  {s.desc}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-[11px] font-semibold text-emerald-100">
                  <div className="flex items-center gap-1.5"><Layers className="w-4 h-4 text-amber-300 shrink-0" /> Vải cao cấp</div>
                  <div className="flex items-center gap-1.5"><Shirt className="w-4 h-4 text-amber-300 shrink-0" /> May chuẩn mực</div>
                  <div className="flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" /> Kiểm định VTRI</div>
                  <div className="flex items-center gap-1.5"><Leaf className="w-4 h-4 text-amber-300 shrink-0" /> An toàn cho da</div>
                </div>
              </div>

              <div className="lg:col-span-5 p-6 flex items-center justify-center gap-3.5 bg-gradient-to-bl from-white/10 to-transparent">
                <div className="w-40 h-40 sm:w-48 sm:h-48 aspect-square rounded-2xl overflow-hidden border-2 border-white/30 shadow-2xl bg-white/95 shrink-0">
                  <img
                    src={s.img1}
                    alt={s.title}
                    onClick={() => setPreviewImg(s.img1)}
                    className="w-full h-full object-cover cursor-pointer hover:scale-105 transition"
                  />
                </div>
                <div className="w-36 h-36 sm:w-44 sm:h-44 aspect-square rounded-2xl overflow-hidden border-2 border-white/25 shadow-2xl bg-white/95 shrink-0 hidden sm:block">
                  <img
                    src={s.img2}
                    alt={s.subtitle}
                    onClick={() => setPreviewImg(s.img2)}
                    className="w-full h-full object-cover cursor-pointer hover:scale-105 transition"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full bg-black/30 backdrop-blur-sm px-3 py-1.5">
          <button
            type="button"
            onClick={() => setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
            className="text-white/80 hover:text-white cursor-pointer"
            aria-label="Slide trước"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {HERO_SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSlideIdx(i)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  slideIdx === i ? "w-6 bg-amber-300" : "w-2 bg-white/40 hover:bg-white/70"
                }`}
                aria-label={`Slide ${i + 1}`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length)}
            className="text-white/80 hover:text-white cursor-pointer"
            aria-label="Slide tiếp"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {traceCode && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-emerald-950">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Xác thực sản phẩm chính hãng — Mã truy xuất: <span className="font-mono text-[#0A4F3C]">{traceCode}</span></span>
          </div>
          <span className="rounded-full bg-white border border-emerald-200 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
            CÔNG TY TNHH DỆT MAY GIÀU SANG
          </span>
        </div>
      )}

      {/* 2. 5-COLUMN FACT STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
        <div className="flex items-center gap-2.5">
          <Building2 className="w-5 h-5 text-[#0A4F3C] shrink-0" />
          <div>
            <div className="text-[10px] text-slate-500">Mã số doanh nghiệp</div>
            <div className="font-mono font-black text-slate-900">{COMPANY_INFO.maSoThue}</div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Calendar className="w-5 h-5 text-[#0A4F3C] shrink-0" />
          <div>
            <div className="text-[10px] text-slate-500">Thành lập</div>
            <div className="font-black text-slate-900">{COMPANY_INFO.ngayDangKyLanDau}</div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#0A4F3C] shrink-0" />
          <div>
            <div className="text-[10px] text-slate-500">Hợp quy VTRI</div>
            <div className="font-mono font-black text-slate-900">CR {COMPANY_INFO.vtriCrCode}</div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <MapPin className="w-5 h-5 text-[#0A4F3C] shrink-0" />
          <div>
            <div className="text-[10px] text-slate-500">Trụ sở chính</div>
            <div className="font-bold text-slate-900">TP. Hồ Chí Minh, Việt Nam</div>
          </div>
        </div>
        <div className="flex items-center gap-2.5 col-span-2 sm:col-span-1">
          <Users className="w-5 h-5 text-[#0A4F3C] shrink-0" />
          <div>
            <div className="text-[10px] text-slate-500">Lĩnh vực</div>
            <div className="font-bold text-slate-900">Sản xuất vải &amp; may mặc</div>
          </div>
        </div>
      </div>

      {/* 3. VỀ GIÀU SANG & HAI THƯƠNG HIỆU */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs items-center">
        <div className="lg:col-span-6 space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Giới thiệu doanh nghiệp</div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900">Về GIÀU SANG</h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            <b>{COMPANY_INFO.tenTiengViet}</b> ({COMPANY_INFO.tenVietTat}) chuyên sản xuất vải dệt kim cao cấp và gia công hàng may mặc theo quy trình khép kín 8 bước. Hai thương hiệu <b>POLOMIMIN®</b> (GCN 556672) và <b>MAN PJ®</b> (GCN 557116) được bảo hộ độc quyền bởi Cục Sở Hữu Trí Tuệ Việt Nam.
          </p>
        </div>

        <div className="lg:col-span-6 grid grid-cols-2 gap-3.5">
          <div className="rounded-2xl bg-gradient-to-br from-[#073A2B] to-[#0D5944] p-4 text-white text-center space-y-2 border border-emerald-700/40 flex flex-col justify-between">
            <div className="space-y-1.5">
              <img src={COMPANY_INFO.logoUrl} alt="POLOMIMIN" className="h-14 w-14 mx-auto rounded-2xl border border-white/30 object-cover bg-black" />
              <div className="text-base font-black">POLOMIMIN®</div>
              <div className="text-[10px] tracking-widest text-emerald-200">BẢO HỘ QUỐC GIA · SỐ 556672</div>
            </div>
            <a
              href="/company/docs/POLOMIMIN_VBNH.pdf"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-bold text-white transition"
            >
              📄 Xem văn bằng (PDF)
            </a>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 p-4 text-white text-center space-y-2 border border-slate-700 flex flex-col justify-between">
            <div className="space-y-1.5">
              <div className="h-14 w-14 mx-auto rounded-2xl border border-white/30 bg-black flex flex-col items-center justify-center">
                <div className="h-8 w-8 rounded-full border-2 border-white flex items-center justify-center font-serif font-bold text-xs leading-none">
                  PJ
                </div>
                <span className="text-[7px] tracking-widest text-white/90 mt-0.5">MAN PJ</span>
              </div>
              <div className="text-base font-black">MAN PJ®</div>
              <div className="text-[10px] tracking-widest text-slate-300">BẢO HỘ QUỐC GIA · SỐ 557116</div>
            </div>
            <a
              href="/company/docs/MAN_PJ_VBNH.pdf"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-bold text-white transition"
            >
              📄 Xem văn bằng (PDF)
            </a>
          </div>
        </div>
      </div>

      {/* 3B. QUY TRÌNH SẢN XUẤT CHUẨN QUỐC GIA & UY TÍN THƯƠNG HIỆU */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Chuỗi cung ứng minh bạch · Quy chuẩn Kỹ thuật Quốc gia</div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">Quy trình Sản xuất Khép kín 08 Công đoạn (QCVN 01:2017/BCT)</h2>
          </div>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-[#0A4F3C]">
            Kiểm soát chất lượng toàn chuỗi
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {COMPANY_INFO.productionSteps.map((s) => (
            <div key={s.step} className="rounded-xl border border-emerald-200/80 bg-emerald-50/35 p-3 space-y-1">
              <div className="inline-block rounded-md bg-[#0A4F3C] px-2 py-0.5 font-mono text-[10px] font-black text-white">
                Bước {s.step}
              </div>
              <div className="font-black text-xs text-slate-900">{s.stage}</div>
              <div className="text-[10px] text-slate-600 leading-snug">{s.desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 3C. HÌNH ẢNH NHÀ XƯỞNG THỰC TẾ (HÓC MÔN, TP.HCM) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Năng lực sản xuất thực tế · Hóc Môn, TP.HCM</div>
          <h2 className="text-base sm:text-lg font-black text-slate-900">Nhà xưởng Dệt May GIÀU SANG (POLOMIMIN® | MAN PJ®)</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {[
            { src: "/company/factory/xuong-tong-quan.jpg", label: "Toàn cảnh Xưởng Hóc Môn" },
            { src: "/company/factory/xuong-cat-1.jpg", label: "Khu vực Cắt vải & Bàn trải" },
            { src: "/company/factory/xuong-cat-2.jpg", label: "Khu vực Kiểm định & Đóng kiện" },
            { src: "/company/factory/xuong-ui-hoan-thien.jpg", label: "Khu vực Ủi & Hoàn thiện" },
          ].map((f) => (
            <button
              key={f.src}
              type="button"
              onClick={() => setPreviewImg(f.src)}
              className="group rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden text-left cursor-pointer hover:shadow-md transition"
            >
              <div className="aspect-square w-full overflow-hidden bg-white">
                <img src={f.src} alt={f.label} className="w-full h-full object-cover group-hover:scale-105 transition" />
              </div>
              <div className="p-2.5 text-xs font-bold text-slate-800 truncate">{f.label}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 4. SẢN PHẨM TIÊU BIỂU (CHỈ LẤY 4 HÌNH KHUNG VUÔNG) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">Sản phẩm tiêu biểu</h2>
            <p className="text-xs text-slate-500">Dòng sản phẩm chủ lực thương hiệu POLOMIMIN® &amp; MAN PJ®</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {FEATURED_PRODUCTS.map((sp) => (
            <div
              key={sp.code}
              onClick={() => setPreviewImg(sp.img)}
              className="group cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden hover:shadow-md transition"
            >
              <div className="aspect-square w-full overflow-hidden bg-white">
                <img
                  src={sp.img}
                  alt={sp.name}
                  className="w-full h-full object-cover object-top group-hover:scale-105 transition"
                />
              </div>
              <div className="p-3">
                <div className="font-mono text-[10px] font-bold text-[#0A4F3C]">{sp.code}</div>
                <div className="font-bold text-xs text-slate-900 truncate mt-0.5">{sp.name}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. CHẤT LIỆU & MÀU VẢI TIÊU BIỂU (CHỈ LẤY 5 MẪU KHUNG VUÔNG) + TEM BAO BÌ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div>
            <h2 className="text-base font-black text-slate-900">Chất liệu &amp; Bảng màu tiêu biểu</h2>
            <p className="text-xs text-slate-500">Cá sấu Polyester 4 chiều · {COMPANY_INFO.thanhPhanChuan}</p>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {FEATURED_FABRICS.map((f) => (
              <button
                key={f.sku}
                type="button"
                onClick={() => setPreviewImg(f.img)}
                className="group rounded-xl border border-slate-200 bg-slate-50 overflow-hidden text-center cursor-pointer hover:shadow-sm transition"
              >
                <div className="aspect-square w-full overflow-hidden bg-white">
                  <img src={f.img} alt={f.name} className="w-full h-full object-cover group-hover:scale-105 transition" />
                </div>
                <div className="py-1.5 px-1">
                  <div className="font-mono text-[10px] font-black text-slate-900">{f.sku}</div>
                  <div className="text-[9px] text-slate-500 truncate">{f.name}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div>
            <h2 className="text-base font-black text-slate-900">Bộ nhận diện Tem nhãn &amp; Bao bì</h2>
            <p className="text-xs text-slate-500">Tem nhãn độc quyền · Túi zip chống ẩm · Truy xuất QR</p>
          </div>
          <div className="grid grid-cols-4 gap-2.5">
            {[
              { src: "/company/brand/the-treo-xanh-reu.jpg", label: "Thẻ treo" },
              { src: "/company/brand/nhan-suon-thuc-te.jpg", label: "Nhãn sườn" },
              { src: "/company/brand/tui-zip-ao-polo.jpg", label: "Bao bì Polo" },
              { src: "/company/brand/tui-zip-nextsoft.jpg", label: "Bao bì Nextsoft" },
            ].map((it) => (
              <button
                key={it.src}
                type="button"
                onClick={() => setPreviewImg(it.src)}
                className="group rounded-xl border border-slate-200 bg-slate-50 overflow-hidden text-center cursor-pointer hover:shadow-sm transition"
              >
                <div className="aspect-square w-full overflow-hidden bg-white">
                  <img src={it.src} alt={it.label} className="w-full h-full object-cover group-hover:scale-105 transition" />
                </div>
                <div className="py-1.5 px-1 text-[10px] font-bold text-slate-800 truncate">{it.label}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 6. THANH CHỨNG NHẬN & TIÊU CHUẨN QUỐC TẾ */}
      <div className="rounded-2xl bg-gradient-to-r from-[#062E22] via-[#0A4F3C] to-[#083D2E] p-5 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={COMPANY_INFO.vtriCrUrl}
            alt="VTRI CR 14526089"
            onClick={() => setPreviewImg(COMPANY_INFO.vtriCrUrl)}
            className="h-14 w-14 aspect-square rounded-xl bg-white p-1 object-contain cursor-pointer shrink-0"
          />
          <div>
            <div className="text-sm font-black flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amber-300" /> Chứng nhận &amp; Tiêu chuẩn VTRI CR {COMPANY_INFO.vtriCrCode}
            </div>
            <div className="text-[11px] text-emerald-100 mt-0.5">
              Sản phẩm kiểm định an toàn cho da, bền màu và ổn định kích thước theo chuẩn quốc tế.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          {[
            { code: "AATCC 61", desc: "Độ bền màu" },
            { code: "ISO 5077", desc: "Độ co rút" },
            { code: "ISO 12945-2", desc: "Độ xù lông" },
            { code: "ISO 1833", desc: "Hàm lượng sợi" },
            { code: "OEKO-TEX®", desc: "An toàn cho da" },
          ].map((std) => (
            <div key={std.code} className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
              <div>
                <div className="font-black text-white">{std.code}</div>
                <div className="text-[10px] text-emerald-200">{std.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {previewImg && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/85 p-4" onClick={() => setPreviewImg(null)}>
          <div className="relative max-w-2xl rounded-2xl bg-white p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewImg(null)}
              className="absolute right-3 top-3 rounded-full bg-slate-900 p-1.5 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={previewImg} alt="Xem ảnh" className="max-h-[82vh] w-auto rounded-xl object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
