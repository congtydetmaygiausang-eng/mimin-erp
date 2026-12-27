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
  Globe,
  ExternalLink,
} from "lucide-react";
import { COMPANY_INFO, SUPPLY_CHAIN_PARTNERS } from "@/lib/company-info";
import { supabase } from "@/lib/supabase/client";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import {
  useBangGia,
  enrichSanPhamListWithBangGia,
  resolveUnitPriceByOrderChannel,
} from "@/lib/data/bang-gia-store";
import {
  layTonKhoTheoSanPham,
  layTonKhoTheoSanPhamSync,
  type TonKhoTheoSanPham,
} from "@/lib/data/ton-kho-theo-mau";
import { resolveProductDisplayMedia } from "@/components/danh-muc-sp/product-media-utils";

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
  { code: "POLO-DEN-GOLD", name: "Áo Polo Đen MIMIN Viền Vàng Gold", img: "/company/products/polo-den-vien-vang.jpg" },
  { code: "POLO-TRANG-NAVY", name: "Áo Polo Trắng Cổ Phối Xanh Đen", img: "/company/products/polo-trang-co-xanh-den.jpg" },
  { code: "POLO-BST-3MAU", name: "Bộ Sưu Tập Áo Polo POLOMIMIN", img: "/company/products/bo-suu-tap-polomimin-3mau.jpg" },
  { code: "POLO-TENNIS-CB", name: "Áo Polo Tennis POLOMIMIN Kẻ Sọc", img: "/company/products/polo-tennis-trang-xanh.jpg" },
  { code: "POLO-SPORT-BLUE", name: "Áo Polo Thể Thao MIMIN Xanh Trắng", img: "/company/products/polo-the-thao-xanh-trang.jpg" },
  { code: "POLO-SPORT-CAM", name: "Áo Polo Thể Thao MIMIN Cam Trắng", img: "/company/products/polo-the-thao-cam-trang.jpg" },
  { code: "POLO-NAVY-VIP", name: "Áo Polo Xanh Đen Cổ Dệt Cao Cấp", img: "/company/products/polo-xanh-den-can-canh.jpg" },
  { code: "POLO-TRANG-LUX", name: "Áo Polo Trắng Viền Cổ Gấp Chuẩn", img: "/company/products/polo-trang-gap-gon.jpg" },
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

const RI_RATIO = { S: 1, M: 2, L: 2, XL: 2, XXL: 1 }; // 1 ri = 8 pcs
const RI_TOTAL_PCS = Object.values(RI_RATIO).reduce((a, b) => a + b, 0);
const FALLBACK_COLORS = ["Trắng", "Đen", "Xanh đen", "Xám chì", "Cỏ úa", "Nâu bò", "Đỏ đô", "Navy", "Vàng gold", "Cam đất"];

type WsProduct = { code: string; name: string; img: string; gia: number; colors: string[]; soLuong: number };
type WsColorLine = { color: string; ri: number };
type WsCartItem = {
  code: string;
  name: string;
  img: string;
  gia: number;
  colors: string[];
  lines: WsColorLine[];
  reproduceMode?: boolean;
};

const CHON_MAU_SURCHARGE = 5000;

function getEffectiveUnitPrice(item: WsCartItem): {
  unitPrice: number;
  isCustomColorSelection: boolean;
  isSurcharged: boolean;
} {
  const modelColors = item.colors.length > 0 ? item.colors : FALLBACK_COLORS;
  const selectedColors = item.lines.map((l) => l.color);
  const hasAllModelColors =
    modelColors.length > 0 && modelColors.every((c) => selectedColors.includes(c));
  const hasExtraCustomColor = selectedColors.some((c) => !modelColors.includes(c));
  const isCustomColorSelection =
    item.lines.length > 0 && (!hasAllModelColors || hasExtraCustomColor);
  const isSurcharged = isCustomColorSelection && !item.reproduceMode;
  return {
    unitPrice: item.gia + (isSurcharged ? CHON_MAU_SURCHARGE : 0),
    isCustomColorSelection,
    isSurcharged,
  };
}

function fmtVnd(n: number) {
  return n.toLocaleString("vi-VN") + "đ";
}

export function BrandShowcasePublic({ traceCode }: { traceCode?: string }) {
  const { dsSanPham: rawDanhMucSP } = useDanhMucSP();
  const { layGia } = useBangGia();
  const [tonKho, setTonKho] = useState<TonKhoTheoSanPham>(() =>
    typeof window !== "undefined" ? layTonKhoTheoSanPhamSync() : {}
  );
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"gioi-thieu" | "dat-hang-si" | "thu-vien-mau">("gioi-thieu");
  const [gallerySearch, setGallerySearch] = useState("");
  const [galleryBrand, setGalleryBrand] = useState<"all" | "POLOMIMIN" | "MAN PJ">("all");

  // Wholesale order state
  const [wsProducts, setWsProducts] = useState<WsProduct[]>([]);
  const [wsLoading, setWsLoading] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsPhone, setWsPhone] = useState("");
  const [wsCongTy, setWsCongTy] = useState("");
  const [wsCart, setWsCart] = useState<WsCartItem[]>([]);
  const [wsExpanded, setWsExpanded] = useState<string | null>(null);
  const [wsSubmitted, setWsSubmitted] = useState(false);
  const [wsOrderId, setWsOrderId] = useState("");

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
      text: "Dạ em chào anh/chị ạ! Em là Mia, nhân viên tư vấn của POLOMIMIN & MAN PJ đây nha. Anh/chị đang muốn tìm áo mặc đi làm, đi chơi hay đang tìm nguồn hàng sỉ và đồng phục để em hỗ trợ mình nhé?",
    },
  ]);

  const replyAsConsultant = (question: string): string => {
    const q = question.toLowerCase().trim();

    if (/chính trị|tôn giáo|đảng|bầu cử|sex|18\+|khiêu dâm/.test(q)) {
      return "Dạ vấn đề này ngoài phạm vi tư vấn thời trang bên em mất rồi ạ. Anh/chị cần em hỗ trợ về chất liệu vải, chọn size áo POLOMIMIN & MAN PJ hay hợp tác nhập hàng thì nhắn em nha!";
    }

    if (/bực|khó chịu|tệ|chậm|lừa|khiếu nại|bắt đền|không hài lòng|dở/.test(q)) {
      return "Dạ em thật sự xin lỗi nếu có điều gì làm anh/chị chưa hài lòng ạ. Em ghi nhận ngay để hỗ trợ mình cho trọn vẹn nha. Anh/chị cho em xin số điện thoại hoặc gọi giúp em Hotline 0774.480.916 để bạn phụ trách bên em xử lý trực tiếp cho mình liền nhé!";
    }

    if (/^(chào|hi|hello|alo|shop|ad|em ơi|bạn ơi|mia)/.test(q) && q.length < 30) {
      return "Dạ em Mia chào anh/chị ạ! Rất vui được nói chuyện với mình nè. Hôm nay anh/chị đang quan tâm áo Polo mặc hàng ngày hay muốn tìm hiểu nguồn hàng sỉ bên em ạ?";
    }

    if (q.includes("cao") || q.includes("đắt") || q.includes("mắc") || q.includes("giảm giá") || q.includes("rẻ hơn")) {
      return "Dạ em hiểu mà, nhưng chất lượng xứng đáng lắm anh/chị ơi. Vải bên em bền, form chuẩn, giặt máy thoải mái không xù lông đâu á. Anh/chị mặc thử một lần là thích liền nha. Mình đang quan tâm mẫu nào hoặc số lượng khoảng bao nhiêu để em tư vấn kỹ hơn cho mình nhé?";
    }

    if (q.includes("giá trị") || q.includes("câu chuyện") || q.includes("triết lý") || q.includes("khác biệt") || q.includes("ý nghĩa")) {
      return "Dạ tụi em gửi gắm tâm huyết vào cả 2 thương hiệu luôn á anh/chị. POLOMIMIN hướng tới vải thế hệ mới mặc mềm mát, co giãn 4 chiều và an toàn cho da, còn MAN PJ thì tôn lên dáng vẻ nam tính lịch lãm mà vẫn thoải mái khi vận động. Cả hai đều được Giàu Sang bảo hộ độc quyền và kiểm soát kỹ từ khâu chọn sợi luôn ạ. Anh/chị thích phong cách trẻ trung hay lịch lãm hơn ạ?";
    }

    if (q.includes("man pj") || (q.includes("polomimin") && (q.includes("là gì") || q.includes("khác") || q.includes("thương hiệu")))) {
      return "Dạ bên em có 2 thương hiệu đã được bảo hộ chính thức là POLOMIMIN (GCN 556672) chuyên về dòng vải thế hệ mới mặc nhẹ mát, và MAN PJ (GCN 557116) tập trung vào thời trang nam phom đứng lịch sự ạ. Anh/chị có thể bấm xem bản gốc văn bằng ngay trên trang luôn nha. Mình đang tìm hiểu cho nam mặc hay đặt hàng cho shop vậy ạ?";
    }

    if (q.includes("mát") || q.includes("nóng") || q.includes("xù") || q.includes("ra màu") || q.includes("nhăn") || q.includes("mặc")) {
      return "Dạ áo POLOMIMIN mặc mát lắm anh/chị ơi, vải Cá sấu 4 chiều (GCN 556672) thoáng khí nên mặc cả ngày không bí đâu ạ. Giặt máy thoải mái cũng không xù lông hay ra màu nha. Anh/chị đang tìm áo mặc đi làm hay đi chơi ạ?";
    }

    if (q.includes("quy mô") || q.includes("xưởng") || q.includes("năng lực") || q.includes("quy trình") || q.includes("sản xuất")) {
      return "Dạ xưởng bên em ở Hóc Môn, TP.HCM, tự chủ khâu cắt, kiểm định, ủi hoàn thiện đến đóng gói theo quy trình 8 bước khép kín luôn ạ. Nhờ quản lý chặt từng lô vải nên hàng ra rất đều tay và đúng hẹn. Anh/chị có muốn ghé xưởng xem mẫu trực tiếp không ạ?";
    }

    if (q.includes("chất liệu") || q.includes("vải") || q.includes("màu") || q.includes("poly") || q.includes("gsm") || q.includes("spandex")) {
      return "Dạ vải chủ lực bên em là Cá sấu Polyester 4 chiều (96% Poly, 4% Spandex, 260-275 GSM), sờ mịn tay và co giãn dễ chịu lắm ạ. Bên em có sẵn 26 màu chuẩn như Trắng, Xanh đen, Cỏ úa, Xám chì, Bò... Anh/chị đang thích tông màu nào để em gợi ý cho mình nha?";
    }

    if (q.includes("chứng nhận") || q.includes("hợp quy") || q.includes("vtri") || q.includes("tiêu chuẩn") || q.includes("iso") || q.includes("oeko") || q.includes("an toàn") || q.includes("thật")) {
      return "Dạ anh/chị yên tâm nha, sản phẩm bên em đạt chứng nhận Hợp quy VTRI số CR 14526089 và chuẩn OEKO-TEX an toàn cho da á. Trên mỗi áo đều có tem nhãn và mã QR để mình quét kiểm tra hàng chính hãng ngay lập tức luôn ạ. Anh/chị muốn xem giấy chứng nhận bản gốc ở ngay phía trên trang không ạ?";
    }

    if (q.includes("hợp tác") || q.includes("sỉ") || q.includes("đại lý") || q.includes("oem") || q.includes("odm") || q.includes("đồng phục") || q.includes("giá") || q.includes("chiết khấu") || q.includes("báo giá")) {
      return "Dạ bên em rất vui nếu được đồng hành cùng anh/chị ạ! Hiện tụi em có chính sách cho khách sỉ, đại lý, may đồng phục và gia công OEM. Vì giá sẽ tùy theo số lượng và mẫu mình chọn nên anh/chị cho em biết mình dự kiến lấy khoảng bao nhiêu cái, hoặc nhắn giúp em số điện thoại vào khung đăng ký để bên em báo giá chính xác nhất nha!";
    }

    if (q.includes("sản phẩm") || q.includes("polo") || q.includes("áo") || q.includes("bộ") || q.includes("quần") || q.includes("size")) {
      return "Dạ bên em có áo Polo cổ trụ, áo cổ tròn, bộ thể thao và quần short đủ size từ S đến XXXL luôn ạ. Form áo cắt chuẩn dáng người Việt nên mặc lên rất gọn và tôn dáng á. Anh/chị cao và nặng khoảng bao nhiêu để em nhắm size giúp mình nhé?";
    }

    if (q.includes("giặt") || q.includes("bảo quản") || q.includes("ủi")) {
      return "Dạ áo dễ chăm lắm anh/chị ơi, mình cứ giặt nước mát dưới 40 độ, hạn chế thuốc tẩy mạnh và ủi nhẹ dưới 110 độ là áo giữ form bền đẹp lâu lắm á. Anh/chị đang dùng mẫu nào bên em rồi ạ?";
    }

    if (q.includes("tân đức khánh") || q.includes("chuỗi cung ứng") || q.includes("đối tác nhuộm") || q.includes("nhà máy nhuộm")) {
      return "Dạ đối tác dệt nhuộm chiến lược của POLOMIMIN & MAN PJ là Công ty TNHH Dệt Nhuộm Tân Đức Khanh (MST 1101744462) tại KCN Hải Sơn, Đức Hòa, Long An, website https://detnhuomtanduckhanh.com ạ. Nhờ hợp tác trực tiếp từ khâu sợi – dệt – nhuộm nên màu vải luôn chuẩn PTN và bền màu khi giặt anh/chị nha!";
    }

    if (q.includes("công ty") || q.includes("văn bằng") || q.includes("địa chỉ") || q.includes("liên hệ") || q.includes("mst") || q.includes("uy tín")) {
      return "Dạ bên em là Công ty TNHH Dệt May Giàu Sang (MST 0318507560), trụ sở chính tại 13/4E2, ấp 3, Đường Xuân Thới Sơn 19, Xã Xuân Thới Sơn, TP.HCM ạ. Nếu cần trao đổi nhanh anh/chị cứ gọi Hotline 0774.480.916 nha. Không biết anh/chị đang quan tâm mảng nào để em hỗ trợ tiếp ạ?";
    }

    return "Dạ em chưa nghe rõ ý mình lắm, anh/chị nói thêm giúp em chút nha để em tư vấn cho chuẩn á! Mình đang muốn hỏi về chất liệu mặc mát, chọn size áo hay chính sách nhập sỉ bên em ạ?";
  };

  const [chatSessionId] = useState(() => `brand-vy-${Date.now()}`);

  const handleSendChat = async (textToSend?: string) => {
    const q = (textToSend ?? chatInput).trim();
    if (!q || isTyping) return;
    const nextMsgs = [...chatMsgs, { role: "user" as const, text: q }];
    setChatMsgs(nextMsgs);
    if (!textToSend) setChatInput("");
    setIsTyping(true);
    try {
      const last10 = nextMsgs.slice(-10).map((m) => ({
        role: m.role === "bot" ? ("assistant" as const) : ("user" as const),
        content: m.text,
      }));
      const res = await fetch("/api/gateway/chat/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: "vy",
          sessionId: chatSessionId,
          messages: last10,
        }),
      });
      const json = await res.json();
      const ans = json?.ok && json.reply ? String(json.reply) : replyAsConsultant(q);
      setChatMsgs((prev) => [...prev, { role: "bot", text: ans }]);
    } catch {
      const ans = replyAsConsultant(q);
      setChatMsgs((prev) => [...prev, { role: "bot", text: ans }]);
    } finally {
      setIsTyping(false);
    }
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

  // Fetch real products from Danh mục SP + Bảng giá + Kho thành phẩm + Lệnh cắt
  useEffect(() => {
    if (activeTab !== "dat-hang-si") return;
    let mounted = true;
    setWsLoading(true);

    const catalogEnriched = enrichSanPhamListWithBangGia(rawDanhMucSP, layGia);

    const buildFromCatalogAndKho = (
      khoTpRows: Array<Record<string, unknown>>,
      lcRows: Array<Record<string, unknown>>,
      khoVaiRows: Array<Record<string, unknown>>,
      liveTonKho: TonKhoTheoSanPham
    ) => {
      const normColorKey = (s: string) =>
        s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

      const khoVaiBySku = new Map<string, string>();
      const khoVaiCanonical = new Map<string, string>();
      for (const kv of khoVaiRows) {
        const sku = String(kv.sku || "").trim().toUpperCase();
        const mauSac = String(kv.mau_sac || "").trim();
        if (mauSac) {
          if (sku) khoVaiBySku.set(sku, mauSac);
          const nk = normColorKey(mauSac);
          if (!khoVaiCanonical.has(nk)) khoVaiCanonical.set(nk, mauSac);
        }
      }

      const resolveCanonicalColor = (rawName: string, maVai?: string): string => {
        const sku = String(maVai || "").trim().toUpperCase();
        if (sku && khoVaiBySku.has(sku)) return khoVaiBySku.get(sku)!;
        const trimmed = rawName.trim();
        if (!trimmed) return "";
        return khoVaiCanonical.get(normColorKey(trimmed)) || trimmed;
      };

      const lcColorsMap = new Map<string, string[]>();
      for (const lc of lcRows) {
        const codeKey = String(lc.ma_sp || "").trim().toUpperCase();
        if (!codeKey) continue;
        const rawDsMau = Array.isArray(lc.ds_mau) ? lc.ds_mau : [];
        const existingList = lcColorsMap.get(codeKey) || [];
        for (const m of rawDsMau) {
          const rec = (typeof m === "object" && m !== null ? m : {}) as Record<string, unknown>;
          const rawTen = typeof m === "string" ? m : String(rec.ten || rec.mau || rec.tenMau || "");
          const maVai = String(rec.maVai || rec.skuVai || rec.maVT || "");
          const resolved = resolveCanonicalColor(rawTen, maVai);
          if (
            resolved &&
            !existingList.some((c) => normColorKey(c) === normColorKey(resolved))
          ) {
            existingList.push(resolved);
          }
        }
        if (existingList.length > 0) lcColorsMap.set(codeKey, existingList);
      }

      const map = new Map<string, WsProduct>();

      // 1. Seed từ Danh mục sản phẩm hiện tại (ưu tiên đồng bộ chuẩn)
      for (const sp of catalogEnriched) {
        const code = String(sp.maSP || sp.id || "").trim();
        if (!code) continue;
        const codeKey = code.toUpperCase();
        const media = resolveProductDisplayMedia(sp);
        const img = sp.dsMau?.[0]?.img || media?.coverImage || sp.hinhAnh || "";
        const gia = resolveUnitPriceByOrderChannel(sp, "ban-si");
        const spColors = (sp.dsMau || [])
          .map((m) => resolveCanonicalColor(String(m.ten || "")))
          .filter(Boolean);
        const lcColors = lcColorsMap.get(codeKey) || [];
        const mergedColors = Array.from(new Set([...spColors, ...lcColors]));

        const tonMap =
          liveTonKho[sp.id] ||
          (sp.maSP ? liveTonKho[sp.maSP] : undefined) ||
          liveTonKho[codeKey];
        let tongTon = 0;
        if (tonMap) {
          tongTon = Object.values(tonMap)
            .flat()
            .reduce((s, x) => s + (x?.sl || 0), 0);
        }
        if (tongTon === 0) {
          tongTon = (sp.dsMau || []).reduce((s, m) => s + (Number(m.soLuongKho) || 0), 0);
        }

        map.set(codeKey, {
          code,
          name: sp.tenSP || code,
          img,
          gia,
          colors: mergedColors,
          soLuong: tongTon,
        });
      }

      // 2. Bổ sung / cập nhật thêm tồn kho & giá từ kho_thanh_pham nếu có
      for (const r of khoTpRows) {
        const code = String(r.ma_sp ?? "?").trim();
        const codeKey = code.toUpperCase();
        const gia = Number(r.gia_ban_si ?? r.don_gia ?? 0);
        const imgs: string[] = Array.isArray(r.hinh_anh) ? r.hinh_anh : (r.hinh_anh ? [String(r.hinh_anh)] : []);
        const lcColors = lcColorsMap.get(codeKey) || [];
        const existing = map.get(codeKey);
        if (!existing) {
          map.set(codeKey, {
            code,
            name: String(r.ten_sp ?? code),
            img: imgs[0] ?? "",
            gia,
            colors: [...lcColors],
            soLuong: Number(r.so_luong ?? 0),
          });
        } else {
          if (gia > 0 && existing.gia === 0) existing.gia = gia;
          if (!existing.img && imgs[0]) existing.img = imgs[0];
          if (existing.soLuong === 0) existing.soLuong += Number(r.so_luong ?? 0);
          if (existing.colors.length === 0) {
            const color = resolveCanonicalColor(String(r.mau ?? ""));
            if (color && !existing.colors.some((c) => normColorKey(c) === normColorKey(color))) {
              existing.colors.push(color);
            }
          }
        }
      }

      return [...map.values()];
    };

    Promise.all([
      layTonKhoTheoSanPham().catch(() => tonKho),
      supabase
        ? supabase
            .from("kho_thanh_pham")
            .select("ma_sp, ten_sp, mau, so_luong, gia_ban_si, don_gia, hinh_anh, trang_thai")
            .eq("trang_thai", "con")
            .gt("so_luong", 0)
        : Promise.resolve({ data: [], error: null }),
      supabase
        ? supabase
            .from("lenh_cat")
            .select("ma_sp, ds_mau, updated_at")
            .order("updated_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase
        ? supabase
            .from("kho")
            .select("sku, mau_sac, loai")
            .ilike("loai", "%vải%")
        : Promise.resolve({ data: [], error: null }),
    ]).then(([liveTon, khoTpRes, lcRes, khoVaiRes]) => {
      if (!mounted) return;
      if (liveTon) setTonKho(liveTon);
      const khoRows = !khoTpRes.error && Array.isArray(khoTpRes.data) ? (khoTpRes.data as Array<Record<string, unknown>>) : [];
      const lcRows = !lcRes.error && Array.isArray(lcRes.data) ? (lcRes.data as Array<Record<string, unknown>>) : [];
      const vaiRows = !khoVaiRes.error && Array.isArray(khoVaiRes.data) ? (khoVaiRes.data as Array<Record<string, unknown>>) : [];
      setWsProducts(buildFromCatalogAndKho(khoRows, lcRows, vaiRows, liveTon || tonKho));
      setWsLoading(false);
    });

    return () => {
      mounted = false;
    };
  }, [activeTab, rawDanhMucSP, layGia]);

  // Wholesale helpers
  const wsAddProduct = (prod: WsProduct) => {
    if (wsCart.some((x) => x.code === prod.code)) return;
    const defaultColors = prod.colors.length > 0 ? prod.colors : FALLBACK_COLORS;
    setWsCart((prev) => [
      ...prev,
      {
        code: prod.code,
        name: prod.name,
        img: prod.img,
        gia: prod.gia,
        colors: prod.colors,
        lines: defaultColors.map((color) => ({ color, ri: 1 })),
        reproduceMode: false,
      },
    ]);
    setWsExpanded(prod.code);
  };
  const wsRemoveProduct = (code: string) => setWsCart((prev) => prev.filter((x) => x.code !== code));
  const wsSelectAllColors = (code: string) => {
    setWsCart((prev) =>
      prev.map((item) => {
        if (item.code !== code) return item;
        const modelColors = item.colors.length > 0 ? item.colors : FALLBACK_COLORS;
        const existingMap = new Map(item.lines.map((l) => [l.color, l.ri]));
        return {
          ...item,
          reproduceMode: false,
          lines: modelColors.map((color) => ({ color, ri: existingMap.get(color) ?? 1 })),
        };
      })
    );
  };
  const wsToggleReproduceMode = (code: string) => {
    setWsCart((prev) =>
      prev.map((item) =>
        item.code !== code ? item : { ...item, reproduceMode: !item.reproduceMode }
      )
    );
  };
  const wsToggleColor = (code: string, color: string) => {
    setWsCart((prev) =>
      prev.map((item) =>
        item.code !== code ? item :
        item.lines.some((l) => l.color === color)
          ? { ...item, lines: item.lines.filter((l) => l.color !== color) }
          : { ...item, lines: [...item.lines, { color, ri: 1 }] }
      )
    );
  };
  const wsSetRi = (code: string, color: string, ri: number) => {
    setWsCart((prev) =>
      prev.map((item) =>
        item.code !== code ? item :
        { ...item, lines: item.lines.map((l) => l.color === color ? { ...l, ri: Math.max(1, ri) } : l) }
      )
    );
  };
  const wsGrandTotal = wsCart.reduce((sum, item) => {
    const { unitPrice } = getEffectiveUnitPrice(item);
    return sum + item.lines.reduce((s, l) => s + l.ri * RI_TOTAL_PCS * unitPrice, 0);
  }, 0);
  const wsHandleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim() || !wsPhone.trim()) { toast.error("Vui lòng nhập Họ tên và Số điện thoại"); return; }
    if (wsCart.length === 0) { toast.error("Chưa chọn sản phẩm nào"); return; }
    if (wsCart.some((item) => item.lines.length === 0)) { toast.error("Mỗi sản phẩm cần chọn ít nhất 1 màu"); return; }

    const orderId = `SI-${Date.now().toString(36).toUpperCase()}`;

    // Build items array with ri → size breakdown
    const orderItems = wsCart.flatMap((item, itemIdx) => {
      const { unitPrice, isSurcharged } = getEffectiveUnitPrice(item);
      return item.lines.map((line, lineIdx) => ({
        id: `${orderId}-${itemIdx}-${lineIdx}`,
        sp_id: item.code,
        ma_sp: item.code,
        sp_ten: item.name,
        mau_ten: line.color,
        mau_code: line.color,
        size: `RI×${line.ri} (S-XXL)`,
        sku: `${item.code}-${line.color}`,
        ri: line.ri,
        so_luong: line.ri * RI_TOTAL_PCS,
        don_gia: unitPrice,
        thanh_tien: line.ri * RI_TOTAL_PCS * unitPrice,
        che_do_don: item.reproduceMode ? "dat_san_xuat_lai" : isSurcharged ? "hang_kho_chon_mau_rieng" : "hang_kho_du_mau",
        size_s: RI_RATIO.S * line.ri,
        size_m: RI_RATIO.M * line.ri,
        size_l: RI_RATIO.L * line.ri,
        size_xl: RI_RATIO.XL * line.ri,
        size_xxl: RI_RATIO.XXL * line.ri,
      }));
    });

    const totalQty = orderItems.reduce((s, x) => s + x.so_luong, 0);

    const payload = {
      id: orderId,
      ma_dh: orderId,
      ngay_dat: new Date().toISOString().slice(0, 10),
      khach_hang: wsName.trim(),
      sdt: wsPhone.trim(),
      san_pham: wsCart.map((c) => c.code).join("+"),
      so_luong: totalQty,
      loai_don: "ban-si",
      loai_don_hang: "si",
      kenh_ban: "kho-si-qr",
      ghi_chu: wsCongTy.trim() ? `[Kho Sỉ QR] Cửa hàng: ${wsCongTy.trim()}` : "[Kho Sỉ QR] Đơn đặt từ Kho Sỉ POLOMIMIN & MAN PJ",
      tong_tien: wsGrandTotal,
      thanh_tien: wsGrandTotal,
      trang_thai: "Mới",
      tien_coc: 0,
      giam_gia: 0,
      da_tru_kho: false,
      items: orderItems,
    };

    // Insert into Supabase
    const { error } = await (supabase?.from("don_hang").insert(payload) ?? Promise.resolve({ error: null }));
    if (error) {
      console.error("[WholesaleOrder] Supabase insert error:", error);
      // Fallback: save locally only
    }

    // Also save locally as backup & notify tab Đơn hàng
    try {
      const prev = JSON.parse(localStorage.getItem("mimin_don_hang_si_v1") || "[]");
      localStorage.setItem("mimin_don_hang_si_v1", JSON.stringify([payload, ...prev].slice(0, 50)));
      window.dispatchEvent(new CustomEvent("mimin-kho-si-order-created", { detail: payload }));
    } catch { /* ignore */ }

    // Best-effort real-time notification in user_notifications
    try {
      await supabase?.from("user_notifications").insert({
        title: `🛒 Đơn mới từ Kho Sỉ POLOMIMIN & MAN PJ (${orderId})`,
        body: `${wsName.trim()} (${wsPhone.trim()}) · ${totalQty} cái · ${fmtVnd(wsGrandTotal)}`,
        link: "/don-hang",
      });
    } catch { /* ignore */ }

    setWsOrderId(orderId);
    setWsSubmitted(true);
    toast.success("Đã gửi đơn hàng sỉ! Bộ phận kinh doanh sẽ liên hệ sớm nhất.");
  };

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
    <div className="space-y-0 text-slate-900">
      {/* TAB NAVIGATION */}
      <div className="flex gap-0 border-b-2 border-slate-200 mb-6 bg-white sticky top-0 z-30 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab("gioi-thieu")}
          className={`px-5 py-3 text-sm font-bold tracking-wide border-b-2 transition-all cursor-pointer ${
            activeTab === "gioi-thieu"
              ? "border-[#0A4F3C] text-[#0A4F3C] bg-emerald-50"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          🏭 Giới thiệu
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("dat-hang-si")}
          className={`px-5 py-3 text-sm font-bold tracking-wide border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === "dat-hang-si"
              ? "border-amber-500 text-amber-700 bg-amber-50"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          🛒 Kho Sỉ POLOMIMIN &amp; MAN PJ
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("thu-vien-mau")}
          className={`px-5 py-3 text-sm font-bold tracking-wide border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === "thu-vien-mau"
              ? "border-teal-600 text-teal-800 bg-teal-50"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          🖼️ Thư viện mẫu
        </button>
      </div>

      {/* SAMPLE LIBRARY GALLERY TAB (THƯ VIỆN MẪU) */}
      {activeTab === "thu-vien-mau" && (() => {
        const enriched = enrichSanPhamListWithBangGia(rawDanhMucSP, layGia);
        const filteredGallery = enriched.filter((sp) => {
          const code = String(sp.maSP || sp.id || "").toLowerCase();
          const name = String(sp.tenSP || "").toLowerCase();
          const q = gallerySearch.trim().toLowerCase();
          if (q && !code.includes(q) && !name.includes(q)) return false;
          if (galleryBrand !== "all") {
            const isManPj =
              String(sp.thuongHieu || "").toLowerCase().includes("man") ||
              code.startsWith("pj") ||
              code.startsWith("bpj") ||
              code.startsWith("tpj");
            if (galleryBrand === "MAN PJ" && !isManPj) return false;
            if (galleryBrand === "POLOMIMIN" && isManPj) return false;
          }
          return true;
        });

        return (
          <div className="space-y-5 pb-10">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900">
                  🖼️ Thư viện mẫu POLOMIMIN® &amp; MAN PJ® ({filteredGallery.length} mẫu)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Đồng bộ trực tiếp ảnh mẫu &amp; bảng màu thực tế từ Danh mục sản phẩm · Bấm vào ảnh để phóng to rõ nét
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={gallerySearch}
                  onChange={(e) => setGallerySearch(e.target.value)}
                  placeholder="Tìm mã hoặc tên mẫu..."
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium outline-none focus:border-[#0A4F3C] focus:bg-white w-44"
                />
                {(["all", "POLOMIMIN", "MAN PJ"] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setGalleryBrand(b)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      galleryBrand === b
                        ? "bg-[#0A4F3C] text-white border-[#0A4F3C]"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {b === "all" ? "Tất cả" : b}
                  </button>
                ))}
              </div>
            </div>

            {filteredGallery.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
                Không tìm thấy mẫu phù hợp.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {filteredGallery.map((sp) => {
                  const media = resolveProductDisplayMedia(sp);
                  const cover = sp.dsMau?.[0]?.img || media?.coverImage || sp.hinhAnh || "";
                  const code = sp.maSP || sp.id;
                  const isManPj =
                    String(sp.thuongHieu || "").toLowerCase().includes("man") ||
                    String(code).toUpperCase().startsWith("PJ") ||
                    String(code).toUpperCase().startsWith("BPJ") ||
                    String(code).toUpperCase().startsWith("TPJ");
                  const colorImgs = (sp.dsMau || []).filter((m) => Boolean(m.img));

                  return (
                    <div
                      key={sp.id}
                      className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs hover:shadow-md transition flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => cover && setPreviewImg(cover)}
                        className="relative aspect-square w-full bg-slate-100 overflow-hidden cursor-zoom-in group"
                      >
                        {cover ? (
                          <img
                            src={cover}
                            alt={sp.tenSP}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-4xl text-slate-300">
                            👕
                          </div>
                        )}
                        <span
                          className={`absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow-xs ${
                            isManPj ? "bg-indigo-600 text-white" : "bg-[#0A4F3C] text-white"
                          }`}
                        >
                          {isManPj ? "MAN PJ" : "POLOMIMIN"}
                        </span>
                        <span className="absolute top-2 right-2 rounded-full bg-black/65 text-white px-2 py-0.5 text-[10px] font-mono font-bold">
                          {code}
                        </span>
                      </button>

                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-slate-900 line-clamp-2">
                            {sp.tenSP}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {(sp.dsMau || []).length} màu mẫu
                          </div>
                        </div>

                        {colorImgs.length > 0 && (
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                            {colorImgs.slice(0, 5).map((m, idx) => (
                              <button
                                key={`${sp.id}-${idx}`}
                                type="button"
                                onClick={() => m.img && setPreviewImg(m.img)}
                                title={`Xem mẫu màu ${m.ten}`}
                                className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 hover:border-[#0A4F3C] shrink-0 cursor-zoom-in"
                              >
                                <img
                                  src={m.img}
                                  alt={`${sp.tenSP} - ${m.ten}`}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              </button>
                            ))}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setActiveTab("dat-hang-si")}
                          className="w-full py-1.5 rounded-xl bg-emerald-50 hover:bg-[#0A4F3C] text-[#0A4F3C] hover:text-white border border-emerald-200 text-[11px] font-extrabold transition cursor-pointer"
                        >
                          🛒 Đặt sỉ theo Ri
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* WHOLESALE ORDER TAB */}
      {activeTab === "dat-hang-si" && (
        <div className="space-y-6 pb-10">
          {wsSubmitted ? (
            /* SUCCESS SCREEN */
            <div className="flex flex-col items-center gap-5 py-14 text-center">
              <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center text-4xl">✅</div>
              <div>
                <div className="text-2xl font-black text-[#0A4F3C]">Đặt hàng thành công!</div>
                <div className="text-sm text-slate-500 mt-1">Mã đơn: <span className="font-bold text-amber-600">{wsOrderId}</span></div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 max-w-sm text-sm text-amber-800 leading-relaxed">
                Bộ phận kinh doanh POLOMIMIN sẽ liên hệ <strong>{wsPhone}</strong> sớm nhất để xác nhận đơn hàng và thông báo lịch giao hàng.
              </div>
              <div className="text-lg font-black text-[#0A4F3C]">Tổng tiền: {fmtVnd(wsGrandTotal)}</div>
              <button
                type="button"
                onClick={() => { setWsSubmitted(false); setWsCart([]); setWsName(""); setWsPhone(""); setWsCongTy(""); setWsOrderId(""); }}
                className="rounded-xl bg-[#0A4F3C] text-white px-6 py-2.5 font-bold hover:bg-[#083F30] cursor-pointer"
              >
                Tạo đơn mới
              </button>
            </div>
          ) : (
            <>
              {/* HEADER */}
              <div className="rounded-2xl bg-gradient-to-r from-black via-slate-900 to-slate-800 text-white p-6 flex items-center gap-4">
                <img src="/logos/polomimin.png" alt="POLOMIMIN" className="w-14 h-14 shrink-0" />
                <div>
                  <div className="text-xs font-bold tracking-widest text-amber-400 uppercase">Kho Sỉ Chính Hãng</div>
                  <div className="text-2xl font-black tracking-wide">POLOMIMIN &amp; MAN PJ</div>
                  <div className="text-xs text-slate-300 mt-0.5">Giá sỉ trực tiếp từ nhà máy · Chất lượng kiểm định VTRI</div>
                </div>
              </div>

              {/* CUSTOMER INFO */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="font-bold text-slate-800 text-sm">📋 Thông tin người đặt hàng</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Họ tên *</label>
                    <input
                      value={wsName} onChange={(e) => setWsName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Số điện thoại / Zalo *</label>
                    <input
                      value={wsPhone} onChange={(e) => setWsPhone(e.target.value)}
                      placeholder="0912 345 678"
                      type="tel"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Cửa hàng / Doanh nghiệp</label>
                    <input
                      value={wsCongTy} onChange={(e) => setWsCongTy(e.target.value)}
                      placeholder="Shop thời trang XYZ"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="text-[11px] text-slate-400 bg-slate-50 rounded-lg p-2">
                  ℹ️ <strong>Hệ thống Ri:</strong> 1 ri = S×1 + M×2 + L×2 + XL×2 + XXL×1 = {RI_TOTAL_PCS} cái · Đơn tối thiểu từ 1 ri/màu
                </div>
              </div>

              {/* PRODUCT CATALOG */}
              <div>
                <div className="font-bold text-slate-800 mb-3">🛍️ Chọn sản phẩm</div>
                {wsLoading ? (
                  <div className="flex flex-col items-center gap-3 py-10 text-slate-400">
                    <div className="w-8 h-8 border-2 border-[#0A4F3C] border-t-transparent rounded-full animate-spin" />
                    <div className="text-sm">Đang tải danh sách sản phẩm…</div>
                  </div>
                ) : wsProducts.length === 0 ? (
                  <div className="text-center py-10 text-slate-400 text-sm">
                    Hiện chưa có sản phẩm trong kho. Vui lòng liên hệ <strong>0774.480.916</strong> để đặt hàng.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {wsProducts.map((prod) => {
                      const inCart = wsCart.some((x) => x.code === prod.code);
                      return (
                        <div
                          key={prod.code}
                          className={`rounded-xl border-2 overflow-hidden transition ${inCart ? "border-[#0A4F3C] shadow-md" : "border-slate-200 hover:border-slate-300"}`}
                        >
                          <div className="aspect-square bg-slate-100 overflow-hidden">
                            {prod.img ? (
                              <img src={prod.img} alt={prod.name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-4xl">👕</div>
                            )}
                          </div>
                          <div className="p-2.5 space-y-1.5">
                            <div className="text-[10px] text-slate-400 font-mono">{prod.code}</div>
                            <div className="text-[11px] font-bold text-slate-700 leading-tight">{prod.name}</div>
                            {prod.gia > 0 ? (
                              <>
                                <div className="text-xs text-[#0A4F3C] font-black">{fmtVnd(prod.gia)}/cái</div>
                                <div className="text-[10px] text-slate-400">{fmtVnd(prod.gia * RI_TOTAL_PCS)}/ri</div>
                              </>
                            ) : (
                              <div className="text-[11px] text-amber-700 font-bold">Liên hệ / Chưa niêm yết giá sỉ</div>
                            )}
                            {prod.colors.length > 0 && (
                              <div className="text-[10px] text-slate-500">{prod.colors.length} màu · {prod.soLuong} cái kho</div>
                            )}
                            {inCart ? (
                              <button
                                type="button"
                                onClick={() => wsRemoveProduct(prod.code)}
                                className="w-full rounded-lg bg-red-50 border border-red-200 text-red-600 text-[11px] font-bold py-1.5 cursor-pointer hover:bg-red-100"
                              >
                                ✕ Bỏ chọn
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => wsAddProduct(prod)}
                                className="w-full rounded-lg bg-[#0A4F3C] text-white text-[11px] font-bold py-1.5 cursor-pointer hover:bg-[#083F30]"
                              >
                                + Thêm vào đơn
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* CART ITEMS */}
              {wsCart.length > 0 && (
                <div className="space-y-4">
                  <div className="font-bold text-slate-800">📦 Đơn hàng của bạn ({wsCart.length} mã hàng)</div>
                  {wsCart.map((item) => {
                    const isOpen = wsExpanded === item.code;
                    const { unitPrice, isCustomColorSelection, isSurcharged } = getEffectiveUnitPrice(item);
                    const itemTotal = item.lines.reduce((s, l) => s + l.ri * RI_TOTAL_PCS * unitPrice, 0);
                    return (
                      <div key={item.code} className="bg-white rounded-2xl border-2 border-slate-200 overflow-hidden">
                        {/* ITEM HEADER */}
                        <div
                          className="flex items-center gap-3 p-3 cursor-pointer hover:bg-slate-50"
                          onClick={() => setWsExpanded(isOpen ? null : item.code)}
                        >
                          <img src={item.img} alt={item.name} className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-bold text-slate-800 truncate">{item.name}</div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              <span>{item.code} · <strong className={isSurcharged ? "text-amber-700" : "text-slate-700"}>{fmtVnd(unitPrice)}/cái</strong></span>
                              {isSurcharged && (
                                <span className="rounded-full bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 text-[10px] font-bold">
                                  +5.000đ/sp (Chọn màu riêng hàng kho)
                                </span>
                              )}
                              {item.reproduceMode && (
                                <span className="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 text-[10px] font-bold">
                                  Đặt sản xuất lại (Giá gốc)
                                </span>
                              )}
                            </div>
                            {item.lines.length > 0 && (
                              <div className="text-xs text-[#0A4F3C] font-bold">
                                {item.lines.map((l) => `${l.color}×${l.ri}ri`).join(" · ")} = {fmtVnd(itemTotal)}
                              </div>
                            )}
                          </div>
                          <div className="text-slate-400 text-lg">{isOpen ? "▲" : "▼"}</div>
                        </div>

                        {/* COLOR + RI SELECTOR */}
                        {isOpen && (
                          <div className="border-t border-slate-100 p-4 space-y-4 bg-slate-50">
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <div className="text-xs font-bold text-slate-600">
                                  Chọn màu (mặc định đủ {(item.colors.length > 0 ? item.colors : FALLBACK_COLORS).length} màu của mẫu):
                                </div>
                                <button
                                  type="button"
                                  onClick={() => wsSelectAllColors(item.code)}
                                  className="rounded-full border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-[#0A4F3C] cursor-pointer"
                                >
                                  ✓ Chọn đủ tất cả màu (Giá gốc)
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {(item.colors.length > 0 ? item.colors : FALLBACK_COLORS).map((color) => {
                                  const sel = item.lines.some((l) => l.color === color);
                                  return (
                                    <button
                                      key={color}
                                      type="button"
                                      onClick={() => wsToggleColor(item.code, color)}
                                      className={`rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer transition ${
                                        sel
                                          ? "bg-[#0A4F3C] text-white border-[#0A4F3C]"
                                          : "bg-white text-slate-600 border-slate-300 hover:border-[#0A4F3C]"
                                      }`}
                                    >
                                      {color}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() => wsToggleColor(item.code, "Màu khác")}
                                  className={`rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer transition ${
                                    item.lines.some((l) => l.color === "Màu khác")
                                      ? "bg-amber-500 text-white border-amber-500"
                                      : "bg-white text-slate-400 border-dashed border-slate-300"
                                  }`}
                                >
                                  + Màu khác
                                </button>
                              </div>

                              {/* Thông báo phụ phí + Nút Đặt sản xuất lại mẫu này khi chọn theo màu */}
                              {isCustomColorSelection && (
                                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50/90 p-3 flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-[11px] text-amber-900 leading-snug">
                                    {item.reproduceMode ? (
                                      <>
                                        <b>🏭 Đang chọn chế độ Đặt sản xuất lại mẫu này:</b> được chọn màu riêng với giá gốc ban đầu <b>{fmtVnd(item.gia)}/sp</b>.
                                      </>
                                    ) : (
                                      <>
                                        <b>⚠️ Sản phẩm sẵn kho đang chọn màu riêng:</b> giá tăng thêm <b>+5.000đ/sp</b> ({fmtVnd(item.gia)} → <b>{fmtVnd(unitPrice)}/sp</b>). Hoặc bấm đặt sản xuất lại để giữ giá gốc.
                                      </>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => wsToggleReproduceMode(item.code)}
                                    className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold cursor-pointer transition shrink-0 border ${
                                      item.reproduceMode
                                        ? "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                                        : "bg-[#0A4F3C] border-[#0A4F3C] text-white hover:bg-[#083F30]"
                                    }`}
                                  >
                                    {item.reproduceMode
                                      ? "↩ Quay lại lấy hàng sẵn kho (+5.000đ/sp)"
                                      : "🏭 Đặt sản xuất lại mẫu này (Giá gốc)"}
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* RI INPUT PER COLOR */}
                            {item.lines.length > 0 && (
                              <div className="space-y-2">
                                <div className="text-xs font-bold text-slate-600">Số lượng ri theo màu:</div>
                                {item.lines.map((line) => {
                                  const linePcs = line.ri * RI_TOTAL_PCS;
                                  const lineTotal = linePcs * unitPrice;
                                  return (
                                    <div key={line.color} className="flex items-center gap-2 bg-white rounded-xl border border-slate-200 p-2.5">
                                      <div className="w-20 text-xs font-bold text-slate-700 shrink-0">{line.color}</div>
                                      <div className="flex items-center gap-1">
                                        <button type="button" onClick={() => wsSetRi(item.code, line.color, line.ri - 1)} className="w-7 h-7 rounded-lg border border-slate-200 text-slate-600 font-bold hover:bg-slate-100 cursor-pointer">-</button>
                                        <input
                                          type="number" min={1} value={line.ri}
                                          onChange={(e) => wsSetRi(item.code, line.color, parseInt(e.target.value) || 1)}
                                          className="w-12 text-center border border-slate-200 rounded-lg py-1 text-sm font-bold focus:outline-none focus:border-[#0A4F3C]"
                                        />
                                        <button type="button" onClick={() => wsSetRi(item.code, line.color, line.ri + 1)} className="w-7 h-7 rounded-lg border border-slate-200 text-slate-600 font-bold hover:bg-slate-100 cursor-pointer">+</button>
                                        <span className="text-[11px] text-slate-400 ml-1">ri</span>
                                      </div>
                                      <div className="ml-auto text-right">
                                        <div className="text-[10px] text-slate-400">S×{RI_RATIO.S * line.ri} M×{RI_RATIO.M * line.ri} L×{RI_RATIO.L * line.ri} XL×{RI_RATIO.XL * line.ri} XXL×{RI_RATIO.XXL * line.ri}</div>
                                        <div className="text-xs font-bold text-[#0A4F3C]">{linePcs} cái = {fmtVnd(lineTotal)}</div>
                                      </div>
                                    </div>
                                  );
                                })}
                                <div className="text-right text-sm font-black text-slate-800 pt-1">
                                  Tổng mã này: {fmtVnd(itemTotal)}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* ORDER SUMMARY + SUBMIT */}
                  <form onSubmit={wsHandleSubmit} className="bg-black text-white rounded-2xl p-5 space-y-4">
                    <div className="flex items-center gap-3">
                      <img src="/logos/polomimin.png" alt="POLOMIMIN" className="w-10 h-10" />
                      <div className="text-lg font-black tracking-wide">Tổng đơn hàng</div>
                    </div>
                    <div className="space-y-1.5 border-t border-white/20 pt-3">
                      {wsCart.map((item) => {
                        const { unitPrice } = getEffectiveUnitPrice(item);
                        const t = item.lines.reduce((s, l) => s + l.ri * RI_TOTAL_PCS * unitPrice, 0);
                        return t > 0 ? (
                          <div key={item.code} className="flex justify-between text-xs text-white/80">
                            <span>{item.name.substring(0, 28)}…</span>
                            <span className="font-bold">{fmtVnd(t)}</span>
                          </div>
                        ) : null;
                      })}
                    </div>
                    <div className="flex justify-between items-center border-t border-white/20 pt-3">
                      <span className="text-sm text-white/70">Tổng cộng</span>
                      <span className="text-2xl font-black text-amber-400">{fmtVnd(wsGrandTotal)}</span>
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black py-3 text-base cursor-pointer transition"
                    >
                      🛒 Gửi đơn hàng về POLOMIMIN
                    </button>
                    <div className="text-[10px] text-white/40 text-center">Hotline xác nhận: 0774.480.916</div>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* GIOI THIEU TAB — existing content */}
      <div className={`space-y-6 ${activeTab !== "gioi-thieu" ? "hidden" : ""}`}>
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
          {COMPANY_INFO.productionSteps.map((s) => {
            const stepImgMap: Record<string, string> = {
              "01": "/company/process/buoc-01-chon-soi.jpg",
              "02": "/company/process/buoc-02-det-gia-cong.jpg",
              "03": "/company/process/buoc-03-nhuom.jpg",
              "04": "/company/process/buoc-04-cat.jpg",
              "05": "/company/process/buoc-05-gia-cong-may.jpg",
              "06": "/company/factory/xuong-ui-hoan-thien.jpg",
              "07": "/company/factory/xuong-cat-2.jpg",
              "08": "/company/products/polo-tennis-trang-den.jpg",
            };
            const stepImg = stepImgMap[s.step];
            return (
              <button
                key={s.step}
                type="button"
                onClick={() => stepImg && setPreviewImg(stepImg)}
                className="group rounded-xl border border-emerald-200/80 bg-emerald-50/35 overflow-hidden text-left cursor-pointer hover:shadow-md transition flex flex-col"
              >
                {stepImg && (
                  <div className="aspect-square w-full overflow-hidden bg-white">
                    <img src={stepImg} alt={s.stage} className="w-full h-full object-cover group-hover:scale-105 transition" />
                  </div>
                )}
                <div className="p-2.5 space-y-1">
                  <div className="inline-block rounded-md bg-[#0A4F3C] px-2 py-0.5 font-mono text-[10px] font-black text-white">Bước {s.step}</div>
                  <div className="font-black text-xs text-slate-900">{s.stage}</div>
                  <div className="text-[10px] text-slate-600 leading-snug">{s.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* VIDEO QUY TRÌNH CHUỖI CUNG ỨNG: TỪ SỢI ĐẾN THÀNH PHẨM THƯƠNG MẠI */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">
              Video thực tế quy trình sản xuất
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Chuỗi Cung Ứng Khép Kín: Từ Sợi Đến Thành Phẩm Thương Mại
            </h2>
          </div>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-[#0A4F3C]">
            6 Video công đoạn thực tế
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            {
              step: "01",
              title: "Tuyển chọn Sợi nguyên liệu",
              src: "/company/videos/pin-867646684488261785.mp4",
              poster: "/company/process/buoc-01-chon-soi.jpg",
            },
            {
              step: "02",
              title: "Dệt vải kim & Kiểm định mộc",
              src: "/company/videos/khau-det.mp4",
              poster: "/company/process/buoc-02-det-gia-cong.jpg",
            },
            {
              step: "03",
              title: "Trải vải tự động & Cắt rập chính xác",
              src: "/company/videos/may-tria-vai-tu-dong.mp4",
              poster: "/company/factory/xuong-cat-1.jpg",
            },
            {
              step: "04",
              title: "Chuyền may gia công chuyên môn",
              src: "/company/videos/pin-1136736762215177806.mp4",
              poster: "/company/process/buoc-05-gia-cong-may.jpg",
            },
            {
              step: "05",
              title: "Kiểm soát chất lượng QC",
              src: "/company/videos/pin-1136736762217928166.mp4",
              poster: "/company/factory/xuong-cat-2.jpg",
            },
            {
              step: "06",
              title: "In / Thêu chuyên nghiệp",
              src: "/company/videos/pin-1136736762218390816.mp4",
              poster: "/company/factory/xuong-ui-hoan-thien.jpg",
            },
          ].map((v) => (
            <div
              key={v.src}
              className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden flex flex-col"
            >
              <div className="aspect-square w-full bg-slate-900 overflow-hidden">
                <video
                  src={v.src}
                  poster={v.poster}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-2.5 flex items-center gap-2">
                <span className="rounded-md bg-[#0A4F3C] px-1.5 py-0.5 font-mono text-[10px] font-black text-white shrink-0">
                  {v.step}
                </span>
                <span className="text-xs font-bold text-slate-800 truncate">{v.title}</span>
              </div>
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

      {/* ĐỐI TÁC CHUỖI CUNG ỨNG CHIẾN LƯỢC */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-[#0A4F3C]">
              Minh bạch nguồn gốc · Liên kết sản xuất
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Đối tác Chuỗi cung ứng Chiến lược (POLOMIMIN® &amp; MAN PJ®)
            </h2>
          </div>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-[#0A4F3C]">
            Đối tác kiểm định pháp lý
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4">
          {SUPPLY_CHAIN_PARTNERS.map((partner) => (
            <div
              key={partner.mst}
              className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/40 via-white to-slate-50/60 p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0A4F3C] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                      <Building2 className="w-3 h-3" /> {partner.role}
                    </span>
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                      Cung ứng cho {partner.brands}
                    </span>
                    {partner.agtekUrl && (
                      <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[10px] font-bold text-teal-800">
                        Hội viên AGTEK TP.HCM
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 pt-1">
                    {partner.name}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500">{partner.englishName}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={partner.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A4F3C] hover:bg-[#083d2e] text-white px-3 py-2 text-xs font-bold shadow-xs transition"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Website chính thức</span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </a>
                  {partner.facebookUrl && (
                    <a
                      href={partner.facebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white px-3 py-2 text-xs font-bold shadow-xs transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Fanpage Facebook</span>
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>
                  )}
                  {partner.agtekUrl && (
                    <a
                      href={partner.agtekUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 px-3 py-2 text-xs font-bold transition"
                    >
                      <Award className="w-3.5 h-3.5 text-teal-700" />
                      <span>Tin AGTEK</span>
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </a>
                  )}
                  <a
                    href={partner.masothueUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-3 py-2 text-xs font-bold transition"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0A4F3C]" />
                    <span>Tra cứu MST</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-2 border-t border-slate-200/80">
                <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Mã số thuế · Hoạt động</div>
                  <div className="font-mono font-extrabold text-slate-800 mt-0.5">
                    {partner.mst} · Từ {partner.established}
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Đại diện pháp luật</div>
                  <a
                    href={partner.representativeSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-[#0A4F3C] hover:underline mt-0.5 inline-flex items-center gap-1"
                    title="Tra cứu các doanh nghiệp do LƯU MẠNH HÙNG làm người đại diện trên MaSoThue"
                  >
                    <span>{partner.representative}</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Bấm để xem tất cả DN đại diện trên MaSoThue
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Website đối tác</div>
                  <a
                    href={partner.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-[#0A4F3C] hover:underline mt-0.5 inline-flex items-center gap-1 break-all"
                  >
                    <span>{partner.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                    <ExternalLink className="w-3 h-3 opacity-70 shrink-0" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <div className="flex items-start gap-2 rounded-xl bg-white border border-slate-200/80 px-3 py-2 text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-[#0A4F3C] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900">Địa chỉ nhà máy:</strong> {partner.address}
                  </span>
                </div>
                <div className="flex items-start gap-2 rounded-xl bg-white border border-slate-200/80 px-3 py-2 text-slate-700">
                  <Layers className="w-3.5 h-3.5 text-[#0A4F3C] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900">Hạng mục cung ứng:</strong> {partner.scope}
                  </span>
                </div>
                {(partner.officeAddress || partner.email) && (
                  <div className="flex items-start gap-2 rounded-xl bg-white border border-slate-200/80 px-3 py-2 text-slate-700 md:col-span-2">
                    <Building2 className="w-3.5 h-3.5 text-[#0A4F3C] shrink-0 mt-0.5" />
                    <span className="flex flex-wrap gap-x-4 gap-y-1">
                      {partner.officeAddress && (
                        <span>
                          <strong className="text-slate-900">Văn phòng giao dịch:</strong> {partner.officeAddress}
                        </span>
                      )}
                      {partner.email && (
                        <span>
                          <strong className="text-slate-900">Email:</strong>{" "}
                          <a href={`mailto:${partner.email}`} className="text-[#0A4F3C] font-semibold hover:underline">
                            {partner.email}
                          </a>
                        </span>
                      )}
                    </span>
                  </div>
                )}
                {partner.highlights && partner.highlights.length > 0 && (
                  <div className="flex items-start gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 text-slate-700 md:col-span-2">
                    <Award className="w-3.5 h-3.5 text-[#0A4F3C] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900">Uy tín Hiệp hội & Hoạt động nổi bật (AGTEK):</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                        {partner.highlights.map((h) => (
                          <li key={h}>{h}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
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
      <details open className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs text-xs">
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
                <img src="/avatars/mia-polomimin.jpg" alt="Nhân viên tư vấn POLOMIMIN" className="h-10 w-10 rounded-full border-2 border-emerald-300 object-cover bg-white" />
                <div>
                  <div className="font-black text-sm">Mia · Tư vấn POLOMIMIN</div>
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
                    Mia đang trả lời...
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
            <img src="/avatars/mia-polomimin.jpg" alt="Nhân viên tư vấn POLOMIMIN" className="h-9 w-9 rounded-full object-cover bg-white border border-emerald-300" />
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 border-2 border-white" />
          </span>
          <div className="text-left">
            <div className="text-[11px] font-black leading-tight">Mia · Tư vấn POLOMIMIN</div>
            <div className="text-[9px] text-emerald-200 flex items-center gap-1">
              <MessageCircle className="w-2.5 h-2.5" /> Bấm để chat tư vấn ngay
            </div>
          </div>
        </button>
      </div>
      </div>{/* end gioi-thieu wrapper */}
    </div>
  );
}
