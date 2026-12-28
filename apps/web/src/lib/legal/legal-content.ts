import { COMPANY_INFO } from "@/lib/company-info";

export const LEGAL_VERSION = "2026.1";
export const LEGAL_EFFECTIVE_DATE = "28/12/2026";
export const LEGAL_CONSENT_STORAGE_KEY = "mimin_legal_consent_v1";
export const LEGAL_GUEST_ID_KEY = "mimin_legal_guest_id_v1";

export interface StoredLegalConsent {
  version: string;
  audience: "public" | "internal";
  acceptedTerms: boolean;
  acceptedPrivacy: boolean;
  acceptedNda: boolean;
  acceptedMarketing: boolean;
  acceptedAt: string;
  userId?: string;
  userEmail?: string;
  guestId: string;
}

export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

export const LEGAL_ENTITY = {
  companyName: COMPANY_INFO.tenTiengViet,
  englishName: COMPANY_INFO.tenTiengAnh,
  mst: COMPANY_INFO.maSoThue,
  representative: COMPANY_INFO.nguoiDaiDien,
  address: COMPANY_INFO.diaChiTruSoChinh,
  hotline: "0774.480.916",
  hotlineRaw: COMPANY_INFO.dienThoai,
  email: "sang@mimin.vn",
  brands: "POLOMIMIN® (GCN 556672) & MAN PJ® (GCN 557116)",
  vtriCode: COMPANY_INFO.vtriCrCode,
};

export const TERMS_OF_USE_SECTIONS: LegalSection[] = [
  {
    id: "pham-vi",
    title: "Điều 1. Thông tin chủ thể & Phạm vi áp dụng",
    paragraphs: [
      `Ứng dụng MIMIN ERP và Cổng giới thiệu – Kho Sỉ trực tuyến POLOMIMIN® & MAN PJ® (sau đây gọi chung là “Ứng dụng”) thuộc quyền sở hữu và vận hành bởi ${LEGAL_ENTITY.companyName} (Mã số thuế: ${LEGAL_ENTITY.mst}; Đại diện theo pháp luật: Ông ${LEGAL_ENTITY.representative}; Trụ sở chính: ${LEGAL_ENTITY.address}; Hotline: ${LEGAL_ENTITY.hotline}).`,
      "Điều khoản Sử dụng này áp dụng đối với mọi tổ chức, cá nhân truy cập, xem thông tin, đặt hàng sỉ qua mã QR/website và toàn bộ cán bộ, nhân sự, đối tác được cấp tài khoản sử dụng hệ thống nội bộ MIMIN ERP.",
      "Bằng việc tích chọn ô đồng ý và tiếp tục sử dụng Ứng dụng, Người dùng xác nhận có đầy đủ năng lực hành vi dân sự theo quy định pháp luật Việt Nam và chấp thuận toàn bộ nội dung Điều khoản này theo Luật Giao dịch điện tử số 20/2023/QH15.",
    ],
  },
  {
    id: "giao-dich-kho-si",
    title: "Điều 2. Điều kiện giao dịch chung đối với Kho Sỉ POLOMIMIN® & MAN PJ®",
    paragraphs: [
      "Nhằm minh bạch hoạt động thương mại điện tử theo Nghị định 52/2013/NĐ-CP và Nghị định 85/2021/NĐ-CP, các giao dịch đặt hàng sỉ trên Ứng dụng áp dụng quy cách chuẩn sau:",
    ],
    bullets: [
      "Quy cách 1 Ri chuẩn: 1 Ri = 8 sản phẩm theo tỷ lệ size S×1 · M×2 · L×2 · XL×2 · XXL×1 (hoặc theo tỷ lệ riêng được niêm yết cụ thể trên từng mã hàng).",
      "Chính sách giá & màu sắc: Đặt đủ toàn bộ bảng màu của mẫu áp dụng Giá sỉ gốc trực tiếp từ nhà máy. Trường hợp chọn lẻ màu từ hàng sẵn kho áp dụng phụ thu +5.000đ/sản phẩm; khách hàng có thể chọn chế độ “Đặt sản xuất lại” để giữ nguyên giá gốc.",
      "Xác nhận đơn hàng: Đơn gửi qua Ứng dụng là đề nghị giao kết hợp đồng mua bán; đơn hàng có hiệu lực khi bộ phận kinh doanh của Công ty liên hệ xác nhận tồn kho, thời gian giao hàng và phương thức đặt cọc/thanh toán.",
      "Kiểm hàng & đổi trả: Khách hàng được quyền kiểm tra số lượng, mã màu và chất lượng khi nhận hàng. Công ty chịu trách nhiệm đổi trả hoặc xử lý 100% đối với lỗi kỹ thuật sản xuất, sai mẫu/sai màu do xưởng.",
    ],
  },
  {
    id: "so-huu-tri-tue",
    title: "Điều 3. Quyền Sở hữu trí tuệ",
    paragraphs: [
      `Toàn bộ thương hiệu ${LEGAL_ENTITY.brands}, logo, hình ảnh sản phẩm, video, mẫu thiết kế rập, bảng màu vải PTN, mã nguồn, giao diện và cơ sở dữ liệu trên Ứng dụng đều là tài sản trí tuệ hợp pháp của ${LEGAL_ENTITY.companyName} và chủ sở hữu văn bằng bảo hộ.`,
      "Nghiêm cấm mọi hành vi sao chép, chỉnh sửa, phát tán, sử dụng hình ảnh hoặc nhãn hiệu POLOMIMIN® / MAN PJ® vào mục đích thương mại khi chưa có văn bản chấp thuận từ Công ty. Mọi hành vi xâm phạm sẽ bị xử lý theo Luật Sở hữu trí tuệ hiện hành.",
    ],
  },
  {
    id: "bao-mat-noi-bo",
    title: "Điều 4. Cam kết Bảo mật nội bộ & Trách nhiệm tài khoản ERP (Dành cho Nhân sự / Đối tác)",
    paragraphs: [
      "Đối với người dùng được cấp tài khoản truy cập hệ thống quản trị sản xuất nội bộ MIMIN ERP, ngoài các điều khoản chung còn phải tuân thủ nghiêm ngặt các nghĩa vụ sau:",
    ],
    bullets: [
      "Bảo mật tuyệt đối thông tin tài khoản, mật khẩu; không chia sẻ tài khoản cho người thứ ba. Mọi thao tác phát sinh dưới tài khoản được xem là hành vi hợp pháp của chính chủ tài khoản.",
      "Không sao chép, chụp màn hình, xuất dữ liệu hoặc tiết lộ bí mật kinh doanh ra bên ngoài, bao gồm nhưng không giới hạn: giá vốn, định mức vải, bảng giá gia công, danh sách khách hàng/nhà cung cấp, công nợ, doanh thu và lệnh sản xuất.",
      "Tuân thủ đúng quy trình sản xuất 10 bước, nhập liệu trung thực và chịu trách nhiệm trước Công ty và pháp luật về tính chính xác của dữ liệu do mình cập nhật.",
    ],
  },
  {
    id: "hanh-vi-cam",
    title: "Điều 5. Các hành vi bị nghiêm cấm & Giới hạn trách nhiệm",
    paragraphs: [
      "Người dùng không được sử dụng Ứng dụng để thực hiện các hành vi vi phạm Luật An ninh mạng và pháp luật Việt Nam, bao gồm:",
    ],
    bullets: [
      "Tấn công, khai thác lỗ hổng, dò quét dữ liệu trái phép, gửi mã độc hoặc làm gián đoạn hoạt động của hệ thống.",
      "Cung cấp thông tin giả mạo, đặt đơn hàng ảo gây thiệt hại cho hoạt động sản xuất và vận hành kho.",
      "Công ty có quyền tạm khóa hoặc chấm dứt quyền truy cập ngay lập tức nếu phát hiện hành vi vi phạm mà không cần báo trước.",
    ],
  },
  {
    id: "hieu-luc",
    title: "Điều 6. Sửa đổi Điều khoản & Luật áp dụng",
    paragraphs: [
      `Điều khoản này có hiệu lực kể từ ngày ${LEGAL_EFFECTIVE_DATE} (Phiên bản ${LEGAL_VERSION}). Khi Công ty cập nhật phiên bản mới, Ứng dụng sẽ thông báo công khai và yêu cầu Người dùng xác nhận đồng ý lại trước khi tiếp tục sử dụng.`,
      "Mọi tranh chấp phát sinh được ưu tiên giải quyết bằng thương lượng trên tinh thần hợp tác; trường hợp không đạt được thỏa thuận sẽ được giải quyết tại Tòa án có thẩm quyền tại TP. Hồ Chí Minh theo pháp luật nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.",
    ],
  },
];

export const PRIVACY_POLICY_SECTIONS: LegalSection[] = [
  {
    id: "nguyen-tac",
    title: "1. Cam kết tuân thủ pháp luật Bảo vệ dữ liệu cá nhân",
    paragraphs: [
      `${LEGAL_ENTITY.companyName} cam kết thu thập, lưu trữ và xử lý dữ liệu cá nhân của khách hàng, đối tác và nhân sự tuân thủ nghiêm ngặt Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân hiện hành của Việt Nam.`,
      "Sự đồng ý của Người dùng luôn được thực hiện trên nguyên tắc tự nguyện, rõ ràng, không tích sẵn ô và được hệ thống lưu vết điện tử làm bằng chứng minh bạch.",
    ],
  },
  {
    id: "loai-du-lieu",
    title: "2. Các loại dữ liệu cá nhân được thu thập",
    paragraphs: [
      "Tùy theo vai trò sử dụng (Khách đặt sỉ hoặc Nhân sự nội bộ), Ứng dụng chỉ thu thập các nhóm dữ liệu tối thiểu cần thiết:",
    ],
    bullets: [
      "Dữ liệu định danh & liên hệ (Khách hàng/Đối tác): Họ và tên, số điện thoại/Zalo, tên cửa hàng/doanh nghiệp, địa chỉ giao nhận hàng, ghi chú đơn hàng.",
      "Dữ liệu tài khoản & công việc (Nhân sự nội bộ): Họ tên, mã nhân viên, email công việc, vai trò phòng ban, nhật ký chấm công và lịch sử thao tác nghiệp vụ ERP.",
      "Dữ liệu kỹ thuật & bằng chứng đồng ý: Phiên bản điều khoản đã đồng ý, thời điểm xác nhận (timestamp), thông tin trình duyệt/thiết bị để bảo đảm an toàn hệ thống.",
    ],
  },
  {
    id: "muc-dich",
    title: "3. Mục đích xử lý dữ liệu",
    paragraphs: ["Dữ liệu cá nhân của Người dùng chỉ được sử dụng cho các mục đích hợp pháp sau:"],
    bullets: [
      "Xác nhận đơn hàng sỉ, kiểm tra tồn kho, sắp xếp giao vận/chành xe và xuất chứng từ hóa đơn theo quy định.",
      "Vận hành hệ thống quản lý sản xuất nội bộ MIMIN ERP, phân quyền đúng vai trò và ghi nhận tiến độ công việc.",
      "Chăm sóc khách hàng, tiếp nhận bảo hành/đổi trả sản phẩm và gửi thông tin mẫu mới/ưu đãi (CHỈ khi Người dùng chủ động tích chọn mục đồng ý tiếp thị).",
    ],
  },
  {
    id: "luu-tru-bao-mat",
    title: "4. Lưu trữ, chia sẻ & biện pháp bảo vệ dữ liệu",
    paragraphs: [
      "Dữ liệu được mã hóa đường truyền (HTTPS/TLS), kiểm soát truy cập theo phân quyền (RBAC) và lưu trữ an toàn trên hạ tầng cơ sở dữ liệu đám mây có sao lưu định kỳ.",
      "Công ty cam kết KHÔNG mua bán, trao đổi hoặc tiết lộ dữ liệu cá nhân của Người dùng cho bên thứ ba vì mục đích thương mại, trừ trường hợp chia sẻ thông tin giao nhận tối thiểu cho đơn vị vận chuyển/chành xe theo yêu cầu giao hàng của chính Người dùng hoặc theo yêu cầu của cơ quan nhà nước có thẩm quyền.",
      "Thời gian lưu trữ: Trong suốt thời gian duy trì quan hệ giao dịch/làm việc và tối thiểu theo thời hạn lưu trữ chứng từ kế toán – thương mại theo quy định pháp luật Việt Nam.",
    ],
  },
  {
    id: "quyen-chu-the",
    title: "5. Quyền của Chủ thể dữ liệu & Cách thức rút lại sự đồng ý",
    paragraphs: [
      "Theo Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân, Người dùng có đầy đủ các quyền sau đối với dữ liệu cá nhân của mình:",
    ],
    bullets: [
      "Quyền được biết, quyền đồng ý hoặc không đồng ý, và quyền rút lại sự đồng ý bất kỳ lúc nào (ngay tại nút quản lý bên dưới trang này).",
      "Quyền truy cập, xem, chỉnh sửa hoặc yêu cầu xóa dữ liệu cá nhân không còn phục vụ mục đích giao dịch/nghĩa vụ pháp lý.",
      "Quyền yêu cầu hạn chế xử lý dữ liệu, phản đối xử lý dữ liệu cho mục đích quảng cáo/tiếp thị và quyền khiếu nại theo quy định pháp luật.",
    ],
  },
  {
    id: "lien-he-dpo",
    title: "6. Đầu mối tiếp nhận yêu cầu bảo vệ dữ liệu cá nhân",
    paragraphs: [
      `Mọi yêu cầu xem, chỉnh sửa, xóa dữ liệu hoặc rút lại sự đồng ý, Người dùng vui lòng liên hệ trực tiếp Bộ phận Bảo vệ Dữ liệu — ${LEGAL_ENTITY.companyName}:`,
    ],
    bullets: [
      `Địa chỉ: ${LEGAL_ENTITY.address}`,
      `Hotline / Zalo: ${LEGAL_ENTITY.hotline}`,
      `Email tiếp nhận: ${LEGAL_ENTITY.email}`,
      "Thời gian phản hồi: Trong vòng 72 giờ làm việc kể từ khi tiếp nhận yêu cầu hợp lệ.",
    ],
  },
];

export function getOrCreateLegalGuestId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const existing = localStorage.getItem(LEGAL_GUEST_ID_KEY);
    if (existing) return existing;
    const generated = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(LEGAL_GUEST_ID_KEY, generated);
    return generated;
  } catch {
    return `guest-${Date.now().toString(36)}`;
  }
}

export function loadStoredLegalConsent(): StoredLegalConsent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LEGAL_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredLegalConsent;
    if (!parsed || typeof parsed.version !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredLegalConsent(consent: StoredLegalConsent): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LEGAL_CONSENT_STORAGE_KEY, JSON.stringify(consent));
    window.dispatchEvent(new CustomEvent("mimin-legal-consent-updated", { detail: consent }));
  } catch {
    /* ignore */
  }
}

export function revokeStoredLegalConsent(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGAL_CONSENT_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent("mimin-legal-consent-revoked"));
  } catch {
    /* ignore */
  }
}
