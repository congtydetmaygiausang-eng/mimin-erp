"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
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
  Handshake,
  Copy,
  Send,
  X,
  MessageCircle,
} from "lucide-react";
import { COMPANY_INFO } from "@/lib/company-info";

const HERO_SLIDES = [
  {
    eyebrow: "CÔNG TY TNHH DỆT MAY GIÀU SANG · HỢP TÁC CÙNG PHÁT TRIỂN",
    title: "GIÀU SANG",
    subtitle: "POLOMIMIN® | MAN PJ®",
    desc: "Uy tín trong hợp tác – Chất lượng trong sản xuất – Bền vững trong phát triển. Doanh nghiệp dệt may sở hữu hai thương hiệu bảo hộ độc quyền tại Việt Nam.",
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

const FEATURED_PRODUCTS = [
  { code: "POLO-TENNIS", name: "Bộ Polo Thể Thao Raglan", img: "/company/products/polo-tennis-trang-den.jpg" },
  { code: "POLO-KEM", name: "Áo Polo Kem Viền Cổ", img: "/company/products/polo-kem-co-vien.jpg" },
  { code: "POLO-TRANG", name: "Áo Polo Trắng Kẻ Vai", img: "/company/products/polo-trang-ke-vai.jpg" },
  { code: "POLO-PHOI", name: "Áo Polo Phối Ngực Đen Trắng", img: "/company/products/polo-phoi-den-trang.jpg" },
];

const FEATURED_FABRICS = [
  { sku: "VAI-01", name: "TRẮNG 003", brand: "POLOMIMIN", img: "/company/fabrics/trang-003.jpg" },
  { sku: "VAI-03", name: "XANH ĐEN 097", brand: "POLOMIMIN", img: "/company/fabrics/xanh-den-097.jpg" },
  { sku: "VAI-09", name: "CỎ ÚA 044", brand: "POLOMIMIN", img: "/company/fabrics/co-ua-044.jpg" },
  { sku: "VAI-04", name: "XÁM CHÌ 035", brand: "POLOMIMIN", img: "/company/fabrics/xam-chi-035.jpg" },
  { sku: "VAI-11", name: "BÒ 068", brand: "POLOMIMIN", img: "/company/fabrics/bo-068.jpg" },
];

const PARTNER_INFO_ITEMS = [
  ["01", "Hồ sơ doanh nghiệp", "Giấy đăng ký kinh doanh, mã số thuế, địa chỉ, thông tin liên hệ"],
  ["02", "Nhận diện thương hiệu", "Logo, câu chuyện, tầm nhìn, sứ mệnh"],
  ["03", "Bảo hộ sở hữu trí tuệ", "Văn bằng POLOMIMIN số 556672 và MAN PJ số 557116"],
  ["04", "Chứng nhận hợp quy", "Hồ sơ VTRI, dấu CR 14526089, phạm vi và hiệu lực chứng nhận"],
  ["05", "Tiêu chuẩn chất lượng", "TCCS, hồ sơ và kết quả kiểm nghiệm sản phẩm"],
  ["06", "Năng lực sản xuất", "Hệ thống sản xuất, máy móc, công suất thực tế"],
  ["07", "Chuỗi cung ứng", "Quản lý từ nguyên liệu sợi đến thành phẩm"],
  ["08", "Công nghệ chất liệu", "Cấu trúc vải, thành phần, độ co giãn, thông số kỹ thuật"],
  ["09", "Thư viện bảng màu", "26 mã vải, hình ảnh và mã màu PTN"],
  ["10", "Danh mục sản phẩm", "Áo trụ, áo tròn, bộ trụ, bộ tròn, quần short"],
  ["11", "Năng lực thiết kế", "Thiết kế mẫu, phối màu, in, thêu, phát triển sản phẩm"],
  ["12", "Kiểm soát chất lượng", "Quy trình QC từ nguyên liệu đến thành phẩm"],
  ["13", "Tem nhãn và bao bì", "Hệ thống nhận diện, đóng gói sản phẩm"],
  ["14", "Truy xuất nguồn gốc", "QR, Barcode, mã hàng, mã lô sản xuất"],
  ["15", "Chính sách hợp tác", "Giá đối tác, đặt hàng, thanh toán, giao hàng"],
  ["16", "Cam kết trách nhiệm", "Chất lượng, tiến độ, xử lý lỗi sản phẩm"],
  ["17", "Hình ảnh thực tế", "Xưởng sản xuất, nhân sự, sản phẩm, giao nhận"],
  ["18", "Khách hàng và đối tác", "Các dự án và đối tác đã đồng ý công khai"],
  ["19", "Hồ sơ tải xuống", "Catalogue, hồ sơ năng lực, chứng nhận công khai"],
  ["20", "Đăng ký hợp tác", "Gửi yêu cầu báo giá, đặt mẫu, đăng ký đại lý"],
];

const QUALITY_STANDARDS = [
  { item: "An toàn hóa chất dệt may", std: "QCVN 01:2017/BCT", doc: "Chứng nhận hợp quy VTRI CR 14526089", verified: true },
  { item: "Thành phần vải (96% Poly / 4% Spandex)", std: "ISO 1833", doc: "Phiếu kiểm nghiệm & TCCS", verified: true },
  { item: "Độ bền màu khi giặt", std: "AATCC 61", doc: "Tiêu chuẩn kiểm tra chất lượng", verified: true },
  { item: "Độ co rút sau giặt", std: "ISO 5077", doc: "Tiêu chuẩn kiểm tra chất lượng", verified: true },
  { item: "Độ xù lông bề mặt", std: "ISO 12945-2", doc: "Tiêu chuẩn kiểm tra chất lượng", verified: true },
  { item: "Độ bền màu ma sát", std: "ISO 105-X12", doc: "Áp dụng theo lô sản xuất", verified: false },
  { item: "Khả năng quản lý ẩm", std: "AATCC 195", doc: "Áp dụng theo dòng vải thể thao", verified: false },
  { item: "An toàn chất có hại", std: "OEKO-TEX STANDARD 100", doc: "Nhóm II — Tiếp xúc trực tiếp với da", verified: true },
];

const COOP_MODELS = [
  { title: "Đại lý thương hiệu", desc: "Chính sách phân phối, hỗ trợ hình ảnh, nguồn hàng ổn định" },
  { title: "Khách hàng bán sỉ", desc: "Giá đối tác cạnh tranh, cung cấp mẫu mới thường xuyên" },
  { title: "Đồng phục doanh nghiệp", desc: "Thiết kế riêng, in thêu logo, duyệt mẫu trước sản xuất" },
  { title: "Sản xuất OEM", desc: "Sản xuất theo mẫu và thương hiệu riêng của khách hàng" },
  { title: "Phát triển ODM", desc: "Phát triển thiết kế, chất liệu và sản phẩm theo yêu cầu" },
  { title: "Cung ứng vải", desc: "Cung cấp bảng màu 26 mã chuẩn, mẫu vải và quy cách kỹ thuật" },
];

const ONBOARDING_STEPS = [
  "Tiếp nhận nhu cầu hợp tác",
  "Tư vấn sản phẩm và chất liệu",
  "Thiết kế – làm mẫu – báo giá",
  "Duyệt mẫu và ký kết hợp tác",
  "Triển khai sản xuất",
  "Kiểm tra chất lượng",
  "Giao hàng và hậu mãi",
];

const COMMITMENTS = [
  { title: "Chất lượng nhất quán", desc: "Sản xuất đúng theo mẫu và tiêu chuẩn đã thống nhất." },
  { title: "Trách nhiệm tiến độ", desc: "Theo dõi và thông báo tiến độ từng đơn hàng minh bạch." },
  { title: "Minh bạch nguồn gốc", desc: "Quản lý nguyên liệu và hồ sơ sản xuất xuyên suốt." },
  { title: "Hợp tác lâu dài", desc: "Xây dựng chính sách phù hợp và đồng hành cùng từng đối tác." },
  { title: "Nguồn hàng ổn định", desc: "Chủ động kế hoạch sợi, dệt nhuộm và năng lực may." },
  { title: "Trách nhiệm sau bán hàng", desc: "Tiếp nhận và xử lý vấn đề kịp thời theo thỏa thuận." },
];

export function BrandShowcasePublic({ traceCode }: { traceCode?: string }) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // Partner registration form state
  const [partnerCompany, setPartnerCompany] = useState("");
  const [partnerContact, setPartnerContact] = useState("");
  const [partnerPhone, setPartnerPhone] = useState("");
  const [partnerType, setPartnerType] = useState("Bán sỉ");
  const [partnerQty, setPartnerQty] = useState("");
  const [partnerNote, setPartnerNote] = useState("");
  const [partnerSent, setPartnerSent] = useState(false);

  // Floating AI Consultant (Nhân viên tư vấn POLOMIMIN)
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [chatMsgs, setChatMsgs] = useState<Array<{ role: "bot" | "user"; text: string }>>([
    {
      role: "bot",
      text: "Dạ em chào anh/chị ạ! Em là nhân viên tư vấn của POLOMIMIN® & MAN PJ® (Công ty Dệt May Giàu Sang). Anh/chị đang muốn tìm hiểu về chất liệu vải mặc có mát không, giá trị thương hiệu, hay chính sách nhập sỉ / may đồng phục để em hỗ trợ mình kỹ hơn nhé?",
    },
  ]);

  const replyAsConsultant = (question: string): string => {
    const q = question.toLowerCase().trim();

    if (/^(chào|hi|hello|alo|shop|ad|em ơi|bạn ơi)/.test(q) && q.length < 30) {
      return "Dạ em chào anh/chị ạ! Rất vui được kết nối với mình. Không biết hôm nay anh/chị đang quan tâm sản phẩm mặc hàng ngày của POLOMIMIN® / MAN PJ®, hay đang tìm nguồn hàng sỉ / đối tác sản xuất đồng phục – OEM ạ?";
    }

    if (q.includes("giá trị") || q.includes("câu chuyện") || q.includes("triết lý") || q.includes("khác biệt") || q.includes("ý nghĩa")) {
      return "Dạ giá trị cốt lõi mà Giàu Sang gửi gắm vào 2 thương hiệu rất rõ ràng ạ:\n• POLOMIMIN® (New Generation Fabric – GCN 556672): hướng đến trải nghiệm mặc thế hệ mới — chạm vào mềm mượt, co giãn 4 chiều thoáng mát, giữ form lâu và an toàn cho làn da.\n• MAN PJ® (Menswear Collection – GCN 557116): tôn vinh phong cách nam giới hiện đại, lịch lãm nhưng vẫn cực kỳ thoải mái khi vận động.\nCả hai đều được kiểm soát từ sợi đến thành phẩm tại xưởng Giàu Sang với phương châm: Uy tín tạo niềm tin – Chất lượng tạo giá trị!";
    }

    if (q.includes("man pj") || q.includes("polomimin") && (q.includes("là gì") || q.includes("khác") || q.includes("thương hiệu"))) {
      return "Dạ Giàu Sang phát triển song song 2 thương hiệu đã được Cục Sở Hữu Trí Tuệ bảo hộ độc quyền:\n1️⃣ POLOMIMIN® (GCN 556672): mạnh về công nghệ vải thế hệ mới (96% Polyester – 4% Spandex), áo Polo, áo thun, bộ thể thao mặc mát nhẹ, bền màu.\n2️⃣ MAN PJ® (GCN 557116): bộ sưu tập thời trang nam (Menswear Collection) chú trọng form dáng đứng, thanh lịch cho công sở lẫn dạo phố.\nAnh/chị có thể bấm 'Xem văn bằng (PDF)' ngay trên trang để xem bản gốc của cả 2 thương hiệu luôn ạ!";
    }

    if (q.includes("mát") || q.includes("nóng") || q.includes("xù") || q.includes("ra màu") || q.includes("nhăn") || q.includes("mặc")) {
      return "Dạ anh/chị yên tâm tuyệt đối ạ! Vải Cá sấu Polyester 4 chiều (96% Poly – 4% Spandex, 260–275 GSM) bên em dệt theo cấu trúc mắt lưới thoáng khí nên mặc rất mát da, thấm hút mồ hôi nhanh và cực kỳ ít nhăn. Đặc biệt vải đã kiểm định độ bền màu (AATCC 61), độ co rút (ISO 5077) và chống xù lông (ISO 12945-2), giặt máy thoải mái không lo bai nhão hay ra màu đâu ạ.";
    }

    if (q.includes("quy mô") || q.includes("xưởng") || q.includes("năng lực") || q.includes("quy trình") || q.includes("sản xuất")) {
      return "Dạ bên em vận hành xưởng Cắt – Kiểm – Ủi – Hoàn thiện – Đóng gói trực tiếp tại Hóc Môn, TP.HCM, kết nối chặt chẽ với các đơn vị Dệt – Nhuộm – May chuyên môn hóa theo quy trình 8 bước khép kín. Toàn bộ tiến độ và chất lượng từng lô vải đều được quản lý theo thời gian thực trên hệ thống ERP nên đảm bảo giao hàng chuẩn hẹn cho cả đơn sỉ lẫn đơn OEM số lượng lớn ạ.";
    }

    if (q.includes("chất liệu") || q.includes("vải") || q.includes("màu") || q.includes("poly") || q.includes("gsm") || q.includes("spandex")) {
      return "Dạ dòng vải chủ lực bên em là Cá sấu Polyester 4 chiều (96% Polyester – 4% Spandex, 260–275 GSM, khổ 183–185 cm), bề mặt mịn, co giãn 4 chiều thoải mái. Hiện bên em có 26 mã màu chuẩn & mã PTN riêng (như Trắng 003, Xanh đen 097, Cỏ úa 044, Xám chì 035, Bò 068...). Anh/chị muốn em tư vấn màu nào hợp cho đồng phục hay bán shop ạ?";
    }

    if (q.includes("chứng nhận") || q.includes("hợp quy") || q.includes("vtri") || q.includes("tiêu chuẩn") || q.includes("iso") || q.includes("oeko") || q.includes("an toàn") || q.includes("thật")) {
      return "Dạ sản phẩm của POLOMIMIN® & MAN PJ® đạt Chứng nhận Hợp quy VTRI số CR 14526089 theo Quy chuẩn Quốc gia QCVN 01:2017/BCT (Bộ Công Thương) và chuẩn OEKO-TEX® Standard 100 (Nhóm II – an toàn khi tiếp xúc trực tiếp với da). Mỗi sản phẩm đều có tem nhãn Satin, dấu CR và mã QR để khách kiểm tra nguồn gốc chính hãng ngay lập tức ạ.";
    }

    if (q.includes("hợp tác") || q.includes("sỉ") || q.includes("đại lý") || q.includes("oem") || q.includes("odm") || q.includes("đồng phục") || q.includes("giá") || q.includes("chiết khấu") || q.includes("báo giá")) {
      return "Dạ Giàu Sang rất trân trọng cơ hội đồng hành cùng anh/chị! Bên em có chính sách riêng cho: Đại lý thương hiệu, Khách sỉ, Đồng phục doanh nghiệp (có in/thêu logo), Sản xuất OEM/ODM và Cung ứng vải 26 màu.\nAnh/chị chỉ cần điền nhanh thông tin vào khung 'TRỞ THÀNH ĐỐI TÁC CỦA GIÀU SANG' ngay trên trang hoặc nhắn Zalo/gọi Hotline 0774.480.916, bên em sẽ gửi bảng giá & mẫu vải thực tế tận nơi ạ!";
    }

    if (q.includes("sản phẩm") || q.includes("polo") || q.includes("áo") || q.includes("bộ") || q.includes("quần") || q.includes("size")) {
      return "Dạ bên em chuyên các dòng áo Polo cổ trụ phối viền, áo thun cổ tròn, bộ thể thao Polo và quần short nam mang thương hiệu POLOMIMIN® & MAN PJ®, đủ size từ S đến XXXL. Form áo được thiết kế vừa vặn vóc dáng người Việt, mặc đi làm, đi chơi hay chơi thể thao đều rất lịch sự và thoải mái ạ.";
    }

    if (q.includes("giặt") || q.includes("bảo quản") || q.includes("ủi")) {
      return "Dạ để áo luôn bền đẹp như mới, anh/chị chỉ cần giặt ở nhiệt độ ≤ 30°C–40°C, tránh thuốc tẩy mạnh, không giặt khô, phơi nơi thoáng mát và ủi nhẹ dưới 110°C là áo giữ form cực lâu luôn ạ!";
    }

    if (q.includes("công ty") || q.includes("văn bằng") || q.includes("địa chỉ") || q.includes("liên hệ") || q.includes("mst") || q.includes("uy tín")) {
      return "Dạ thông tin pháp lý chính thức của bên em: CÔNG TY TNHH DỆT MAY GIÀU SANG (MST: 0318507560, thành lập 12/06/2024, Giám đốc: Ông Hồ Minh Sang). Trụ sở: 12/39 Xuân Thới Thượng 58C, Ấp 7, Xã Bà Điểm, TP.HCM · Xưởng tại Hóc Môn · Hotline: 0774.480.916. Rất hân hạnh được đón tiếp anh/chị ghé xưởng xem mẫu trực tiếp ạ!";
    }

    return "Dạ cảm ơn anh/chị đã nhắn cho em! Để em tư vấn đúng nhu cầu nhất cho mình, anh/chị đang muốn hỏi về cảm giác chất liệu & sản phẩm của POLOMIMIN® / MAN PJ®, hay đang cần báo giá sỉ / may đồng phục / hợp tác đại lý ạ? (Hotline hỗ trợ nhanh: 0774.480.916)";
  };

  const handleSendChat = (textToSend?: string) => {
    const q = (textToSend ?? chatInput).trim();
    if (!q || isTyping) return;
    setChatMsgs((prev) => [...prev, { role: "user", text: q }]);
    if (!textToSend) setChatInput("");
    setIsTyping(true);
    setTimeout(() => {
      const ans = replyAsConsultant(q);
      setChatMsgs((prev) => [...prev, { role: "bot", text: ans }]);
      setIsTyping(false);
    }, 420);
  };

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMsgs, isTyping, chatOpen]);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4800);
    return () => clearInterval(t);
  }, [paused]);

  const buildPartnerText = () =>
    [
      "📋 ĐĂNG KÝ HỢP TÁC — CÔNG TY TNHH DỆT MAY GIÀU SANG",
      `• Doanh nghiệp / Cửa hàng: ${partnerCompany || "—"}`,
      `• Người liên hệ: ${partnerContact || "—"}`,
      `• Số điện thoại: ${partnerPhone || "—"}`,
      `• Hình thức hợp tác: ${partnerType}`,
      `• Số lượng dự kiến: ${partnerQty || "—"}`,
      `• Nội dung yêu cầu: ${partnerNote || "—"}`,
    ].join("\n");

  const handleCopyPartnerForm = async () => {
    try {
      await navigator.clipboard.writeText(buildPartnerText());
      toast.success("Đã sao chép phiếu đăng ký hợp tác!");
    } catch {
      toast.error("Không thể sao chép vào clipboard");
    }
  };

  const handleSubmitPartnerForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerCompany.trim() || !partnerPhone.trim()) {
      toast.error("Vui lòng nhập Tên doanh nghiệp/cửa hàng và Số điện thoại");
      return;
    }
    try {
      const prevRaw = localStorage.getItem("mimin_partner_leads_v1");
      const prev = prevRaw ? JSON.parse(prevRaw) : [];
      localStorage.setItem(
        "mimin_partner_leads_v1",
        JSON.stringify([
          {
            id: `LEAD-${Date.now()}`,
            company: partnerCompany.trim(),
            contact: partnerContact.trim(),
            phone: partnerPhone.trim(),
            type: partnerType,
            qty: partnerQty.trim(),
            note: partnerNote.trim(),
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ])
      );
    } catch { /* ignore */ }
    setPartnerSent(true);
    toast.success("Đã ghi nhận thông tin đăng ký hợp tác! Bộ phận kinh doanh sẽ liên hệ sớm nhất.");
  };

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
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-200">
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
                  <img src={s.img1} alt={s.title} onClick={() => setPreviewImg(s.img1)} className="w-full h-full object-cover cursor-pointer hover:scale-105 transition" />
                </div>
                <div className="w-36 h-36 sm:w-44 sm:h-44 aspect-square rounded-2xl overflow-hidden border-2 border-white/25 shadow-2xl bg-white/95 shrink-0 hidden sm:block">
                  <img src={s.img2} alt={s.subtitle} onClick={() => setPreviewImg(s.img2)} className="w-full h-full object-cover cursor-pointer hover:scale-105 transition" />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full bg-black/30 backdrop-blur-sm px-3 py-1.5">
          <button type="button" onClick={() => setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)} className="text-white/80 hover:text-white cursor-pointer" aria-label="Slide trước">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {HERO_SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSlideIdx(i)}
                className={`h-2 rounded-full transition-all cursor-pointer ${slideIdx === i ? "w-6 bg-amber-300" : "w-2 bg-white/40 hover:bg-white/70"}`}
                aria-label={`Slide ${i + 1}`}
              />
            ))}
          </div>
          <button type="button" onClick={() => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length)} className="text-white/80 hover:text-white cursor-pointer" aria-label="Slide tiếp">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {traceCode && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-emerald-950">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Xác thực sản phẩm &amp; Hồ sơ năng lực chính hãng — Mã: <span className="font-mono text-[#0A4F3C]">{traceCode}</span></span>
          </div>
          <span className="rounded-full bg-white border border-emerald-200 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
            BUSINESS PARTNERSHIP • MADE IN VIETNAM
          </span>
        </div>
      )}

      {/* 2. 4 KPI + 5-COLUMN FACT STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { num: "02", label: "Thương hiệu bảo hộ" },
          { num: "26", label: "Mã màu vải chuẩn" },
          { num: "08", label: "Công đoạn sản xuất" },
          { num: "2024", label: "Năm thành lập" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xs">
            <div className="text-2xl sm:text-3xl font-black text-[#0A4F3C]">{k.num}</div>
            <div className="text-xs font-bold text-slate-600 mt-0.5">{k.label}</div>
          </div>
        ))}
      </div>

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

      {/* 3. VỀ GIÀU SANG & HAI THƯƠNG HIỆU (KÈM XEM VĂN BẰNG PDF) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs items-center">
        <div className="lg:col-span-6 space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Hợp tác &amp; Năng lực Doanh nghiệp</div>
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
            <a href="/company/docs/POLOMIMIN_VBNH.pdf" target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-bold text-white transition">
              📄 Xem văn bằng (PDF)
            </a>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 p-4 text-white text-center space-y-2 border border-slate-700 flex flex-col justify-between">
            <div className="space-y-1.5">
              <div className="h-14 w-14 mx-auto rounded-2xl border border-white/30 bg-black flex flex-col items-center justify-center">
                <div className="h-8 w-8 rounded-full border-2 border-white flex items-center justify-center font-serif font-bold text-xs leading-none">PJ</div>
                <span className="text-[7px] tracking-widest text-white/90 mt-0.5">MAN PJ</span>
              </div>
              <div className="text-base font-black">MAN PJ®</div>
              <div className="text-[10px] tracking-widest text-slate-300">BẢO HỘ QUỐC GIA · SỐ 557116</div>
            </div>
            <a href="/company/docs/MAN_PJ_VBNH.pdf" target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-bold text-white transition">
              📄 Xem văn bằng (PDF)
            </a>
          </div>
        </div>
      </div>

      {/* 3B. UY TÍN THƯƠNG HIỆU, QUY MÔ & NĂNG LỰC CỐT LÕI */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
        {[
          {
            badge: "PHÁP LÝ & SỞ HỮU TRÍ TUỆ",
            title: "Bảo hộ Độc quyền Quốc gia",
            desc: "CÔNG TY TNHH DỆT MAY GIÀU SANG (MST 0318507560) sở hữu 2 văn bằng bảo hộ Cục SHTT: POLOMIMIN® (556672) & MAN PJ® (557116), hiệu lực 10 năm.",
          },
          {
            badge: "QUY MÔ NHÀ XƯỞNG",
            title: "Xưởng Hóc Môn & Chuỗi Liên kết",
            desc: "Vận hành xưởng Cắt – Kiểm – Ủi – Hoàn thiện – Đóng gói tại Hóc Môn, TP.HCM cùng hệ thống đối tác Dệt – Nhuộm – May chuyên môn hóa.",
          },
          {
            badge: "QUẢN TRỊ SỐ HÓA",
            title: "Kiểm soát 10 Khâu ERP Thời gian thực",
            desc: "Theo dõi xuyên suốt từ Sợi → Dệt Mộc → Nhuộm → Cắt → May → QC → Ủi → Đóng gói, truy xuất nguồn gốc từng lô vải & mẻ nhuộm.",
          },
          {
            badge: "CHUẨN MỰC CHẤT LƯỢNG",
            title: "Hợp quy VTRI & OEKO-TEX®",
            desc: "Đạt dấu Hợp quy VTRI CR 14526089 (QCVN 01:2017/BCT), an toàn tiếp xúc da (Nhóm II), kiểm định bền màu, co rút & hàm lượng sợi.",
          },
        ].map((pillar) => (
          <div key={pillar.badge} className="rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-xs space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-[#0A4F3C]">{pillar.badge}</div>
            <div className="text-sm font-black text-slate-900">{pillar.title}</div>
            <p className="text-slate-600 leading-relaxed">{pillar.desc}</p>
          </div>
        ))}
      </div>

      {/* 4. QUY TRÌNH 08 CÔNG ĐOẠN + NHÀ XƯỞNG THỰC TẾ */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Năng lực sản xuất từ sợi đến thành phẩm</div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">Quy trình Sản xuất Khép kín 08 Công đoạn (QCVN 01:2017/BCT)</h2>
          </div>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-[#0A4F3C]">Kiểm soát QC toàn chuỗi</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {COMPANY_INFO.productionSteps.map((s) => (
            <div key={s.step} className="rounded-xl border border-emerald-200/80 bg-emerald-50/35 p-3 space-y-1">
              <div className="inline-block rounded-md bg-[#0A4F3C] px-2 py-0.5 font-mono text-[10px] font-black text-white">Bước {s.step}</div>
              <div className="font-black text-xs text-slate-900">{s.stage}</div>
              <div className="text-[10px] text-slate-600 leading-snug">{s.desc}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Hình ảnh thực tế · Hóc Môn, TP.HCM</div>
          <h2 className="text-base sm:text-lg font-black text-slate-900">Nhà xưởng Sản xuất Thực tế GIÀU SANG</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {[
            { src: "/company/factory/xuong-tong-quan.jpg", label: "Toàn cảnh Xưởng Hóc Môn" },
            { src: "/company/factory/xuong-cat-1.jpg", label: "Khu vực Cắt vải & Bàn trải" },
            { src: "/company/factory/xuong-cat-2.jpg", label: "Khu vực Kiểm định & Đóng kiện" },
            { src: "/company/factory/xuong-ui-hoan-thien.jpg", label: "Khu vực Ủi & Hoàn thiện" },
          ].map((f) => (
            <button key={f.src} type="button" onClick={() => setPreviewImg(f.src)} className="group rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden text-left cursor-pointer hover:shadow-md transition">
              <div className="aspect-square w-full overflow-hidden bg-white">
                <img src={f.src} alt={f.label} className="w-full h-full object-cover group-hover:scale-105 transition" />
              </div>
              <div className="p-2.5 text-xs font-bold text-slate-800 truncate">{f.label}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 5. SẢN PHẨM TIÊU BIỂU + VẢI & TEM BAO BÌ (KHUNG VUÔNG 1:1) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900">Sản phẩm tiêu biểu</h2>
          <p className="text-xs text-slate-500">Áo trụ, áo tròn, bộ trụ, bộ tròn, quần short thương hiệu POLOMIMIN® &amp; MAN PJ®</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {FEATURED_PRODUCTS.map((sp) => (
            <div key={sp.code} onClick={() => setPreviewImg(sp.img)} className="group cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden hover:shadow-md transition">
              <div className="aspect-square w-full overflow-hidden bg-white">
                <img src={sp.img} alt={sp.name} className="w-full h-full object-cover object-top group-hover:scale-105 transition" />
              </div>
              <div className="p-3">
                <div className="font-mono text-[10px] font-bold text-[#0A4F3C]">{sp.code}</div>
                <div className="font-bold text-xs text-slate-900 truncate mt-0.5">{sp.name}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div>
            <h2 className="text-base font-black text-slate-900">Chất liệu &amp; Bảng màu tiêu biểu</h2>
            <p className="text-xs text-slate-500">Cá sấu Polyester 4 chiều · {COMPANY_INFO.thanhPhanChuan}</p>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {FEATURED_FABRICS.map((f) => (
              <button key={f.sku} type="button" onClick={() => setPreviewImg(f.img)} className="group rounded-xl border border-slate-200 bg-slate-50 overflow-hidden text-center cursor-pointer hover:shadow-sm transition">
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
              <button key={it.src} type="button" onClick={() => setPreviewImg(it.src)} className="group rounded-xl border border-slate-200 bg-slate-50 overflow-hidden text-center cursor-pointer hover:shadow-sm transition">
                <div className="aspect-square w-full overflow-hidden bg-white">
                  <img src={it.src} alt={it.label} className="w-full h-full object-cover group-hover:scale-105 transition" />
                </div>
                <div className="py-1.5 px-1 text-[10px] font-bold text-slate-800 truncate">{it.label}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 6. MINH BẠCH TIÊU CHUẨN CHẤT LƯỢNG */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Minh bạch – Uy tín – Chất lượng</div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">Tiêu chuẩn Chất lượng &amp; Hồ sơ Kiểm nghiệm</h2>
          </div>
          <img src={COMPANY_INFO.vtriCrUrl} alt="VTRI CR 14526089" onClick={() => setPreviewImg(COMPANY_INFO.vtriCrUrl)} className="h-14 w-14 aspect-square rounded-xl border border-slate-200 bg-white p-1 object-contain cursor-pointer" />
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 text-left">Hạng mục</th>
                <th className="px-3 py-2 text-left">Tiêu chuẩn tham chiếu</th>
                <th className="px-3 py-2 text-left">Hồ sơ hiển thị</th>
                <th className="px-3 py-2 text-center">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {QUALITY_STANDARDS.map((q) => (
                <tr key={q.item} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-bold text-slate-900">{q.item}</td>
                  <td className="px-3 py-2 font-mono font-bold text-[#0A4F3C]">{q.std}</td>
                  <td className="px-3 py-2 text-slate-600">{q.doc}</td>
                  <td className="px-3 py-2 text-center">
                    {q.verified ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        ✓ Đã có hồ sơ
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        Theo lô sản xuất
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. CÁC HÌNH THỨC HỢP TÁC, QUY TRÌNH TIẾP NHẬN & CAM KẾT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-base font-black text-slate-900 flex items-center gap-2"><Handshake className="w-4 h-4 text-[#0A4F3C]" /> Các hình thức hợp tác (6 mô hình)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {COOP_MODELS.map((m) => (
              <div key={m.title} className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3">
                <div className="font-black text-[#0A4F3C]">{m.title}</div>
                <div className="text-slate-600 mt-0.5">{m.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-base font-black text-slate-900">Cam kết đối với Khách hàng &amp; Đối tác</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {COMMITMENTS.map((c) => (
              <div key={c.title} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="font-black text-slate-900 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-[#0A4F3C]" /> {c.title}</div>
                <div className="text-slate-600 mt-0.5">{c.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quy trình tiếp nhận đối tác 7 bước */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 text-xs">
        <h2 className="text-base font-black text-slate-900">Quy trình tiếp nhận đối tác (07 bước)</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {ONBOARDING_STEPS.map((st, idx) => (
            <div key={st} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="font-mono text-[11px] font-black text-[#0A4F3C]">0{idx + 1}</div>
              <div className="font-bold text-slate-900">{st}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Bảng 20 danh mục thông tin đối tác (Gọn có thể mở xem) */}
      <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs text-xs">
        <summary className="text-sm font-black text-slate-900 cursor-pointer">
          📋 Bảng 20 Danh mục thông tin công khai dành cho Đối tác (bấm xem chi tiết)
        </summary>
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 text-center w-14">STT</th>
                <th className="px-3 py-2 text-left">Danh mục hiển thị</th>
                <th className="px-3 py-2 text-left">Nội dung khách hàng được xem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PARTNER_INFO_ITEMS.map(([stt, title, desc]) => (
                <tr key={stt}>
                  <td className="px-3 py-1.5 text-center font-mono font-bold text-[#0A4F3C]">{stt}</td>
                  <td className="px-3 py-1.5 font-bold text-slate-900">{title}</td>
                  <td className="px-3 py-1.5 text-slate-600">{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {/* 8. BIỂU MẪU ĐĂNG KÝ HỢP TÁC TRỰC TUYẾN */}
      <div className="rounded-3xl border border-emerald-200 bg-white p-5 sm:p-6 shadow-sm space-y-4 text-xs">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">Business Partnership</div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900">TRỞ THÀNH ĐỐI TÁC CỦA GIÀU SANG</h2>
          <p className="text-slate-500">Gửi yêu cầu báo giá, đặt mẫu hoặc đăng ký làm đại lý phân phối trực tiếp tại đây.</p>
        </div>

        <form onSubmit={handleSubmitPartnerForm} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            type="text"
            value={partnerCompany}
            onChange={(e) => setPartnerCompany(e.target.value)}
            placeholder="Tên doanh nghiệp / Cửa hàng *"
            className="rounded-xl border border-slate-300 px-3.5 py-2.5 font-semibold"
          />
          <input
            type="text"
            value={partnerContact}
            onChange={(e) => setPartnerContact(e.target.value)}
            placeholder="Người liên hệ"
            className="rounded-xl border border-slate-300 px-3.5 py-2.5 font-semibold"
          />
          <input
            type="text"
            value={partnerPhone}
            onChange={(e) => setPartnerPhone(e.target.value)}
            placeholder="Số điện thoại *"
            className="rounded-xl border border-slate-300 px-3.5 py-2.5 font-semibold"
          />
          <select
            value={partnerType}
            onChange={(e) => setPartnerType(e.target.value)}
            className="rounded-xl border border-slate-300 px-3.5 py-2.5 font-bold bg-white"
          >
            {["Bán sỉ", "Đại lý phân phối", "Đồng phục doanh nghiệp", "Sản xuất OEM / ODM", "Cung ứng vải"].map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
          <input
            type="text"
            value={partnerQty}
            onChange={(e) => setPartnerQty(e.target.value)}
            placeholder="Số lượng dự kiến (VD: 500 bộ / 20 cây vải)"
            className="rounded-xl border border-slate-300 px-3.5 py-2.5"
          />
          <input
            type="text"
            value={partnerNote}
            onChange={(e) => setPartnerNote(e.target.value)}
            placeholder="Nội dung yêu cầu chi tiết..."
            className="rounded-xl border border-slate-300 px-3.5 py-2.5"
          />
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A4F3C] hover:bg-[#083F30] px-5 py-2.5 font-black text-white cursor-pointer transition"
            >
              <Send className="w-3.5 h-3.5" /> Gửi đăng ký hợp tác
            </button>
            <button
              type="button"
              onClick={() => void handleCopyPartnerForm()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-4 py-2.5 font-bold text-slate-700 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Sao chép phiếu đăng ký
            </button>
            {partnerSent && (
              <span className="font-bold text-emerald-700">✓ Đã ghi nhận yêu cầu hợp tác!</span>
            )}
          </div>
        </form>
      </div>

      {/* 9. THÔNG ĐIỆP HỢP TÁC CHÍNH THỨC */}
      <div className="rounded-3xl bg-gradient-to-r from-[#062E22] via-[#0A4F3C] to-[#083D2E] p-6 sm:p-8 text-white space-y-3">
        <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
          GIÀU SANG – ĐỒNG HÀNH CÙNG ĐỐI TÁC, PHÁT TRIỂN GIÁ TRỊ BỀN VỮNG
        </div>
        <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed max-w-4xl">
          Với định hướng phát triển hai thương hiệu <b>POLOMIMIN®</b> và <b>MAN PJ®</b>, Công ty TNHH Dệt May Giàu Sang không chỉ cung cấp sản phẩm may mặc mà còn xây dựng hệ thống quản lý chất lượng xuyên suốt từ nguyên liệu đến thành phẩm — minh bạch về chất liệu, nguồn gốc, hồ sơ pháp lý và trách nhiệm trong từng đơn hàng.
        </p>
        <div className="pt-1 text-sm sm:text-base font-black tracking-wide text-amber-300">
          UY TÍN TẠO NIỀM TIN – CHẤT LƯỢNG TẠO GIÁ TRỊ – HỢP TÁC TẠO THÀNH CÔNG.
        </div>
      </div>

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

      {/* FLOATING NHÂN VIÊN TƯ VẤN POLOMIMIN (GÓC DƯỚI PHẢI) */}
      <div className="fixed bottom-5 right-5 z-[9990] flex flex-col items-end gap-2">
        {chatOpen && (
          <div className="w-[92vw] sm:w-[460px] md:w-[520px] rounded-2xl border border-emerald-200 bg-white shadow-2xl overflow-hidden flex flex-col text-sm">
            <div className="bg-gradient-to-r from-[#062E22] to-[#0A4F3C] px-4 py-3.5 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <img src="/avatars/vy.png" alt="Nhân viên tư vấn POLOMIMIN" className="h-10 w-10 rounded-full border-2 border-emerald-300 object-cover bg-white" />
                <div>
                  <div className="font-black text-sm">Nhân viên tư vấn POLOMIMIN</div>
                  <div className="text-[11px] text-emerald-200 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 inline-block" /> Trực tuyến · Hỗ trợ đối tác &amp; khách hàng
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setChatOpen(false)} className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 h-[380px] sm:h-[440px] max-h-[65vh] overflow-y-auto bg-slate-50">
              {chatMsgs.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${m.role === "user" ? "bg-[#0A4F3C] text-white" : "bg-white border border-slate-200 text-slate-800 shadow-xs"}`}>
                    {m.text}
                  </div>
                </div>
              ))}
              {isTyping && (
                <div className="flex justify-start">
                  <div className="rounded-2xl bg-white border border-slate-200 px-3.5 py-2 text-xs text-slate-500 italic">
                    Nhân viên tư vấn POLOMIMIN đang trả lời...
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  "Giá trị của POLOMIMIN & MAN PJ",
                  "Mặc có mát & bị xù lông không?",
                  "Quy mô xưởng & Chứng nhận CR",
                  "Chính sách Sỉ & Đại lý OEM",
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleSendChat(chip)}
                    className="rounded-full border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-[11px] font-bold text-[#0A4F3C] cursor-pointer transition"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="border-t border-slate-200 bg-white p-3 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Nhập câu hỏi tư vấn về POLOMIMIN & MAN PJ..."
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-[13px] focus:border-[#0A4F3C] focus:outline-none"
              />
              <button type="submit" className="rounded-xl bg-[#0A4F3C] hover:bg-[#083F30] p-2.5 text-white cursor-pointer">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setChatOpen((o) => !o)}
          className="inline-flex items-center gap-2.5 rounded-full border-2 border-white bg-gradient-to-r from-[#062E22] to-[#0A4F3C] hover:from-[#0A4F3C] hover:to-[#0E5E48] pl-2 pr-4 py-1.5 text-white shadow-2xl cursor-pointer transition hover:scale-105"
        >
          <span className="relative">
            <img src="/avatars/vy.png" alt="Nhân viên tư vấn POLOMIMIN" className="h-9 w-9 rounded-full object-cover bg-white border border-emerald-300" />
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 border-2 border-white" />
          </span>
          <div className="text-left">
            <div className="text-[11px] font-black leading-tight">Nhân viên tư vấn POLOMIMIN</div>
            <div className="text-[9px] text-emerald-200 flex items-center gap-1">
              <MessageCircle className="w-2.5 h-2.5" /> Bấm để chat tư vấn ngay
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
