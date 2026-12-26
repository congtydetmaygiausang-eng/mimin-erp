export interface SupplyChainPartner {
  name: string;
  englishName: string;
  role: string;
  brands: string;
  mst: string;
  established: string;
  representative: string;
  representativeSearchUrl: string;
  address: string;
  officeAddress?: string;
  email?: string;
  scope: string;
  website: string;
  facebookUrl?: string;
  agtekUrl?: string;
  highlights?: string[];
  masothueUrl: string;
}

export const SUPPLY_CHAIN_PARTNERS: SupplyChainPartner[] = [
  {
    name: "CÔNG TY TNHH DỆT NHUỘM TÂN ĐỨC KHÁNH",
    englishName: "TAN DUC KHANH TEXTILE DYEING COMPANY LIMITED (TĐKTEX)",
    role: "Đối tác Dệt nhuộm & Hoàn thiện vải cao cấp",
    brands: "POLOMIMIN® · MAN PJ®",
    mst: "1101744462",
    established: "16/04/2014",
    representative: "LƯU MẠNH HÙNG",
    representativeSearchUrl:
      "https://masothue.com/Search/?q=L%C6%AFU+M%E1%BA%A0NH+H%C3%99NG&type=legalName",
    address:
      "Lô I22-23-24A, Đường số 5, KCN Hải Sơn (GĐ 3+4), Ấp Bình Tiền 2, Xã Đức Hòa Hạ, Huyện Đức Hòa, Tỉnh Long An, Việt Nam",
    officeAddress: "48 Phạm Phú Thứ, Phường 11, Quận Tân Bình, TP. Hồ Chí Minh",
    email: "ctytanduckhanh@gmail.com",
    scope:
      "Hoàn thiện sản phẩm dệt (sợi, dệt, nhuộm, định hình vải cá sấu Poly, Cotton, TC, borip, vải thun thể thao đạt chuẩn màu PTN & kiểm định chất lượng)",
    website: "https://detnhuomtanduckhanh.com/",
    facebookUrl: "https://www.facebook.com/VaithunDucKhanh/",
    agtekUrl:
      "https://agtek.org.vn/ContentDetail/Hoat-Dong-Hoi-Vien/0-43134/tin-hoat-dong-hiep-hoi-den-tham-va-lam-viec-tai-cong-ty-det-nhuom-tan-duc-khanh",
    highlights: [
      "Hội viên chính thức Hội Dệt May Thêu Đan TP.HCM (AGTEK)",
      "Được Ban lãnh đạo Hiệp hội AGTEK thăm & làm việc kết nối chuỗi cung ứng ngành dệt may",
      "Nhà tài trợ Bạc đồng hành cùng chương trình Đêm hội Doanh nhân Dệt may AGTEK",
    ],
    masothueUrl: "https://masothue.com/1101744462-cong-ty-tnhh-det-nhuom-tan-duc-khanh",
  },
];

export interface CompanyTrademark {
  brand: string;
  certificateNo: string;
  applicationNo: string;
  filingDate: string;
  issueDate: string;
  decisionNo: string;
  validity: string;
  owner: string;
  classes: string[];
  logoUrl?: string;
}

export interface BusinessLine {
  stt: number;
  name: string;
  code: string;
  isPrimary?: boolean;
}

export const COMPANY_INFO = {
  tenTiengViet: "CÔNG TY TNHH DỆT MAY GIÀU SANG",
  tenTiengAnh: "GIAU SANG TEXTILE COMPANY LIMITED",
  tenVietTat: "GIAU SANG TEXTILES Co., LTD",
  maSoThue: "0318507560",
  vonDieuLe: "1.000.000.000 đồng (Một tỷ đồng)",
  ngayDangKyLanDau: "12/06/2024",
  ngayThayDoiLan2: "24/08/2026",
  nguoiDaiDien: "HỒ MINH SANG",
  chucDanh: "Giám đốc / Chủ sở hữu (100% vốn điều lệ)",
  ngaySinhDaiDien: "27/06/1994",
  cccdDaiDien: "051094015433",
  diaChiLienLacDaiDien: "Thôn Quang Trung, Xã Bình Sơn, Tỉnh Quảng Ngãi, Việt Nam",
  diaChiTruSoChinh: "13/4E2, ấp 3, Đường Xuân Thới Sơn 19, Xã Xuân Thới Sơn, Thành phố Hồ Chí Minh, Việt Nam",
  diaChiHoaDon: "13/4E2, ấp 3, Đường Xuân Thới Sơn 19, Xã Xuân Thới Sơn, Thành phố Hồ Chí Minh, Việt Nam",
  kyHieuHoaDon: "1C26MTS",
  dienThoai: "0774480916",
  logoUrl: "/company/logo-polomimin.jpg",
  vtriCrUrl: "/company/vtri-cr-14526089.png",
  vtriCrCode: "14526089",
  vtriStandard: "QCVN 01:2017/BCT · Oeko-Tex Standard 100 (Nhóm II — Tiếp xúc trực tiếp với da)",
  thanhPhanChuan: "96% Polyester, 4% Spandex",
  trademarks: [
    {
      brand: "POLOMIMIN",
      certificateNo: "556672",
      applicationNo: "4-2023-55413",
      filingDate: "01/12/2023",
      issueDate: "03/07/2025",
      decisionNo: "126283/QĐ-SHTT.IP",
      validity: "10 năm tính từ ngày nộp đơn (01/12/2023)",
      owner: "HỒ MINH SANG (VN) — Xã Bình Chánh, Bình Sơn, Quảng Ngãi",
      classes: ["Nhóm 25: Quần áo, bộ quần áo, áo thun, quần đùi, áo khoác...", "Nhóm 35: Mua bán, quảng cáo, trưng bày, xuất nhập khẩu thời trang"],
      logoUrl: "/company/logo-polomimin.jpg",
    },
    {
      brand: "MAN PJ",
      certificateNo: "557116",
      applicationNo: "4-2023-55414",
      filingDate: "01/12/2023",
      issueDate: "03/07/2025",
      decisionNo: "126960/QĐ-SHTT.IP",
      validity: "10 năm tính từ ngày nộp đơn (01/12/2023)",
      owner: "HỒ MINH SANG (VN) — Xã Bình Chánh, Bình Sơn, Quảng Ngãi",
      classes: ["Nhóm 25: Bộ quần áo, quần áo dài tay, cộc tay, quần đùi...", "Nhóm 35: Mua bán, quảng cáo, trưng bày, xuất nhập khẩu thời trang"],
    },
  ] as CompanyTrademark[],
  productionSteps: [
    { step: "01", stage: "CHỌN SỢI", desc: "Tuyển chọn chỉ số sợi và nguyên liệu đạt chuẩn theo yêu cầu sản phẩm" },
    { step: "02", stage: "DỆT GIA CÔNG", desc: "Chuyển sợi đến đơn vị gia công dệt thành vải" },
    { step: "03", stage: "NHUỘM", desc: "Vải được chuyển đi nhuộm theo màu và yêu cầu sản xuất" },
    { step: "04", stage: "CẮT", desc: "Vải sau nhuộm đưa về, kiểm tra và cắt theo rập" },
    { step: "05", stage: "GIA CÔNG MAY", desc: "Bán thành phẩm sau cắt được chuyển gia công may" },
    { step: "06", stage: "ỦI – HOÀN THIỆN", desc: "Sản phẩm may xong đưa về ủi, kiểm tra và hoàn thiện" },
    { step: "07", stage: "ĐÓNG GÓI THÀNH PHẨM", desc: "Phân loại, đóng gói và nhập thành phẩm" },
    { step: "08", stage: "BÁN HÀNG", desc: "Xuất bán thành phẩm cho khách hàng" },
  ],
  businessLines: [
    { stt: 1, name: "Bán buôn vải, hàng may mặc, giày dép", code: "4641" },
    { stt: 2, name: "Hoàn thiện sản phẩm dệt (trừ tẩy, nhuộm, hồ, in, gia công hàng đã qua sử dụng)", code: "1313" },
    { stt: 3, name: "Sản xuất vải dệt kim, vải đan móc và vải không dệt khác", code: "1391", isPrimary: true },
    { stt: 4, name: "Hoạt động thiết kế chuyên dụng (thiết kế thời trang liên quan đến dệt, trang phục...)", code: "7410" },
    { stt: 5, name: "Sản xuất sợi (trừ tẩy, nhuộm, hồ, in, gia công hàng đã qua sử dụng)", code: "1311" },
    { stt: 6, name: "Sản xuất vải dệt thoi (trừ tẩy, nhuộm, hồ, in, gia công hàng đã qua sử dụng)", code: "1312" },
    { stt: 7, name: "Sản xuất trang phục (trừ trang phục từ da lông thú)", code: "1410" },
    { stt: 8, name: "Sản xuất trang phục đan móc", code: "1430" },
    { stt: 9, name: "Bán lẻ tổng hợp khác", code: "4719" },
    { stt: 10, name: "Phát triển trò chơi điện tử, phần mềm", code: "6211" },
    { stt: 11, name: "Bán lẻ vải, len, sợi, chỉ khâu và hàng dệt khác", code: "4751" },
    { stt: 12, name: "Bán lẻ hàng may mặc, giày, dép, hàng da và giả da", code: "4771" },
    { stt: 13, name: "Lập trình máy tính khác", code: "6219" },
    { stt: 14, name: "Tư vấn máy tính và quản lý cơ sở hạ tầng máy tính", code: "6220" },
    { stt: 15, name: "Hoạt động dịch vụ máy tính và công nghệ thông tin khác", code: "6290" },
    { stt: 16, name: "Cơ sở hạ tầng công nghệ thông tin, xử lý dữ liệu, lưu trữ", code: "6310" },
    { stt: 17, name: "Hoạt động cổng tìm kiếm web và các dịch vụ thông tin khác", code: "6390" },
    { stt: 18, name: "Giáo dục khác chưa được phân vào đâu", code: "8559" },
    { stt: 19, name: "Hoạt động tư vấn quản lý kinh doanh", code: "7020" },
    { stt: 20, name: "Hoạt động dịch vụ trung gian bán lẻ", code: "4790" },
  ] as BusinessLine[],
};
