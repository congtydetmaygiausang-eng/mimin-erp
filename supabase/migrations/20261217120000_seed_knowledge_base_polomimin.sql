-- ============================================================================
-- SEED KNOWLEDGE BASE POLOMIMIN & MAN PJ
-- Chạy 1 lần để Mia (vy) có đủ dữ liệu tư vấn
-- ============================================================================

insert into public.knowledge_base (id, category, title, content, tags, brand, is_public)
values

-- ----------------------------------------------------------------
-- THƯƠNG HIỆU & CÔNG TY
-- ----------------------------------------------------------------
(
  'kb-brands-ip',
  'thuong_hieu',
  'Hồ sơ bảo hộ thương hiệu POLOMIMIN & MAN PJ',
  'Công ty TNHH Dệt May Giàu Sang (MST 0318507560, Hotline 0774.480.916, xưởng Hóc Môn TP.HCM) sở hữu 2 thương hiệu bảo hộ độc quyền: POLOMIMIN (GCN 556672) và MAN PJ (GCN 557116). Có 26 mã màu chuẩn, đủ size S đến XXXL, nhận sỉ, đại lý, đồng phục, OEM/ODM.',
  '["polomimin","man pj","giau sang","van bang","thuong hieu"]'::jsonb,
  'ALL',
  true
),

(
  'kb-polomimin-about',
  'thuong_hieu',
  'Giới thiệu thương hiệu POLOMIMIN',
  'POLOMIMIN là thương hiệu áo polo nam cao cấp sản xuất hoàn toàn tại Việt Nam. Chuyên áo polo công sở, thể thao, đồng phục doanh nghiệp. Sản phẩm đạt chứng nhận OEKO-TEX Standard 100 Nhóm II (an toàn tiếp xúc da trực tiếp) và Hợp quy VTRI CR 14526089 theo QCVN 01:2017/BCT. Xưởng may tại Hóc Môn TP.HCM, công suất hơn 10.000 sản phẩm/tháng.',
  '["polomimin","gioi thieu","xuat xu","chat luong"]'::jsonb,
  'POLOMIMIN',
  true
),

-- ----------------------------------------------------------------
-- CHẤT LIỆU VẢI
-- ----------------------------------------------------------------
(
  'kb-polomimin-fabric',
  'chat_lieu',
  'Chất liệu vải Cá sấu Polyester 4 chiều POLOMIMIN',
  'Vải Cá sấu Polyester 4 chiều thế hệ mới (96% Polyester, 4% Spandex, 260-275 GSM, khổ 183-185 cm). Mềm mượt, thoáng khí, co giãn 4 chiều, bền màu AATCC 61, chống xù lông ISO 12945-2, đạt Hợp quy VTRI CR 14526089 (QCVN 01:2017/BCT) và OEKO-TEX Standard 100 Nhóm II.',
  '["polomimin","vai","ca sau","chat lieu","oeko-tex"]'::jsonb,
  'POLOMIMIN',
  true
),

(
  'kb-polomimin-fabric-care',
  'huong_dan_su_dung',
  'Hướng dẫn giặt & bảo quản áo POLOMIMIN',
  'Giặt máy ở chế độ nhẹ, nhiệt độ ≤ 40°C. Không dùng thuốc tẩy. Phơi nơi thoáng mát, tránh ánh nắng trực tiếp. Ủi mặt trong ở nhiệt độ ≤ 110°C. Không giặt khô. Áo co giãn 4 chiều giữ form tốt sau nhiều lần giặt nếu giặt đúng cách.',
  '["giat","bao quan","huong dan","chat lieu"]'::jsonb,
  'POLOMIMIN',
  true
),

-- ----------------------------------------------------------------
-- BẢNG SIZE
-- ----------------------------------------------------------------
(
  'kb-size-chart',
  'bang_size',
  'Bảng size áo polo POLOMIMIN (S đến XXXL)',
  'Size S: vai 42cm, ngực 94cm, dài 68cm, tay 20cm — phù hợp người 50-55kg dưới 1m65. Size M: vai 44cm, ngực 98cm, dài 70cm, tay 21cm — phù hợp người 55-65kg cao 1m65-1m70. Size L: vai 46cm, ngực 102cm, dài 72cm, tay 22cm — phù hợp người 65-72kg cao 1m70-1m75. Size XL: vai 48cm, ngực 106cm, dài 74cm, tay 23cm — phù hợp người 72-82kg cao 1m75-1m80. Size XXL: vai 50cm, ngực 110cm, dài 76cm, tay 24cm — phù hợp người 82-92kg cao 1m78-1m83. Size XXXL: vai 52cm, ngực 116cm, dài 78cm, tay 25cm — phù hợp người trên 92kg. Lưu ý: vải co giãn 4 chiều nên size vừa sát body hoặc chọn lên 1 size nếu thích rộng.',
  '["size","bang size","chon size","do","kg","cm"]'::jsonb,
  'POLOMIMIN',
  true
),

-- ----------------------------------------------------------------
-- MÀU SẮC
-- ----------------------------------------------------------------
(
  'kb-mau-sac-co-ban',
  'mau_sac',
  '26 màu chuẩn POLOMIMIN — nhóm màu trơn',
  'POLOMIMIN có 26 mã màu chuẩn dệt sẵn, luôn có hàng: Trắng (W01), Trắng sữa (W02), Kem (W03), Vàng chanh (Y01), Cam (O01), Hồng (P01), Hồng pastel (P02), Đỏ đô (R01), Đỏ tươi (R02), Nâu (B01), Be (B02), Xanh rêu (G01), Xanh lá (G02), Xanh mint (G03), Xanh navy (N01), Xanh biển (N02), Xanh dương (N03), Xanh tím than (N04), Tím (V01), Tím than (V02), Xám nhạt (S01), Xám đậm (S02), Xám than (S03), Đen (K01), Đen chì (K02), Nâu cà phê (B03). Màu đặt riêng (ngoài 26 màu) nhận đơn tối thiểu 500 cái, thời gian sản xuất 25-30 ngày làm việc.',
  '["mau","mau sac","mau ao","26 mau","mau tron","mau dat rieng"]'::jsonb,
  'POLOMIMIN',
  true
),

-- ----------------------------------------------------------------
-- GIÁ BÁN LẺ & SỈ
-- ----------------------------------------------------------------
(
  'kb-gia-ban-le',
  'gia_ca',
  'Giá bán lẻ áo polo POLOMIMIN & MAN PJ',
  'Áo polo POLOMIMIN: giá lẻ 285.000đ/chiếc (size S-XL), 310.000đ/chiếc (size XXL-XXXL). Áo polo MAN PJ premium: giá lẻ 345.000đ/chiếc (S-XL), 375.000đ/chiếc (XXL-XXXL). Giá đã bao gồm tem nhãn, bao bì, không bao gồm phí ship. Chính sách đổi trả: 7 ngày kể từ ngày nhận hàng nếu lỗi từ sản xuất.',
  '["gia","gia le","gia ban","polo","polomimin","man pj"]'::jsonb,
  'ALL',
  true
),

(
  'kb-gia-si-daily',
  'gia_ca',
  'Giá sỉ & chính sách đại lý POLOMIMIN',
  'Sỉ nhỏ (12-59 cái): 215.000đ/cái (S-XL), 240.000đ/cái (XXL-XXXL). Sỉ trung (60-199 cái): 195.000đ/cái (S-XL), 220.000đ/cái (XXL-XXXL). Đại lý (200+ cái/đơn): 175.000-185.000đ/cái tuỳ size, được in logo miễn phí 1 mặt (<= 20cm x 20cm), ưu tiên giao hàng. Đồng phục doanh nghiệp (500+ cái): báo giá riêng theo màu và in thêu. Yêu cầu báo giá gửi về Zalo/hotline 0774.480.916.',
  '["si","dai ly","gia si","dong phuc","oem","don hang so","chinh sach"]'::jsonb,
  'ALL',
  true
),

-- ----------------------------------------------------------------
-- ĐỒNG PHỤC & OEM/ODM
-- ----------------------------------------------------------------
(
  'kb-dong-phuc-oem',
  'dong_phuc_oem',
  'Dịch vụ đồng phục doanh nghiệp & OEM/ODM POLOMIMIN',
  'POLOMIMIN nhận may đồng phục theo thiết kế, in thêu logo doanh nghiệp. OEM (sản xuất theo nhãn hiệu khách): tối thiểu 300 cái/mã, thêu/in logo sẵn. ODM (thiết kế + sản xuất theo yêu cầu): tối thiểu 500 cái, cần 15-20 ngày thiết kế + 20-30 ngày sản xuất. Chất liệu: vải cá sấu poly 4 chiều 260GSM hoặc vải theo yêu cầu khách. Màu: chọn trong 26 màu chuẩn hoặc đặt màu riêng. Liên hệ 0774.480.916 để tư vấn chi tiết.',
  '["dong phuc","oem","odm","logo","in","theu","doanh nghiep","thiet ke"]'::jsonb,
  'ALL',
  true
),

-- ----------------------------------------------------------------
-- GIAO HÀNG & THANH TOÁN
-- ----------------------------------------------------------------
(
  'kb-giao-hang',
  'chinh_sach',
  'Chính sách giao hàng POLOMIMIN',
  'Giao hàng toàn quốc qua GHTK, GHN, Viettel Post. Đơn lẻ (dưới 10 cái): giao 1-3 ngày (TP.HCM), 2-5 ngày (tỉnh). Đơn sỉ (trên 60 cái): đóng gói 2-3 ngày + thời gian ship. Đơn đồng phục/OEM: theo thỏa thuận hợp đồng. Phí ship do khách chịu hoặc miễn phí khi đơn >= 1.000.000đ (TP.HCM) / >= 2.000.000đ (tỉnh). Thanh toán: COD, chuyển khoản MB Bank 0318507560 Công ty TNHH Dệt May Giàu Sang.',
  '["giao hang","ship","van chuyen","thoi gian giao","phi ship","thanh toan","cod"]'::jsonb,
  'ALL',
  true
),

(
  'kb-doi-tra',
  'chinh_sach',
  'Chính sách đổi trả & bảo hành POLOMIMIN',
  'Đổi trả miễn phí trong 7 ngày nếu lỗi do sản xuất (đường chỉ, lỗi vải, in lem, sai màu so với đơn). Đổi size 1 lần trong 30 ngày (khách chịu phí ship 1 chiều). Không đổi trả khi: đã giặt qua, tự sửa chữa, lỗi do sử dụng sai cách bảo quản. Hàng đồng phục/OEM không hoàn tiền sau khi đã xác nhận mẫu và sản xuất.',
  '["doi tra","bao hanh","loi","hoan tien","chinh sach"]'::jsonb,
  'ALL',
  true
),

-- ----------------------------------------------------------------
-- SẢN PHẨM NỔI BẬT
-- ----------------------------------------------------------------
(
  'kb-san-pham-polo-co-be',
  'san_pham',
  'Áo polo cổ bẻ truyền thống POLOMIMIN',
  'Dòng áo polo cổ bẻ truyền thống – bestseller của POLOMIMIN. Cổ áo dệt rib 2x2 cứng cáp giữ form, nẹp cúc 3 cúc nhựa chất lượng cao, lai áo bo dệt. Vải cá sấu poly 260-275GSM. Phù hợp công sở, thể thao, đi chơi. Có đầy đủ 26 màu chuẩn, size S-XXXL.',
  '["ao polo","co be","truyen thong","bestseller","cong so"]'::jsonb,
  'POLOMIMIN',
  true
),

(
  'kb-san-pham-polo-the-thao',
  'san_pham',
  'Áo polo thể thao Performance POLOMIMIN',
  'Dòng polo thể thao: vải pique lạnh thoáng khí tăng cường, thiết kế raglan tay, mang lại cử động thoải mái cho vận động. Phù hợp chạy bộ, tennis, golf, gym nhẹ. Có phối 2 màu theo thiết kế hoặc trơn. Size S-XXL. Giá lẻ 295.000đ/cái.',
  '["ao polo","the thao","golf","tennis","chay bo","van dong","performance"]'::jsonb,
  'POLOMIMIN',
  true
),

(
  'kb-san-pham-man-pj',
  'san_pham',
  'Dòng áo polo MAN PJ — premium lifestyle',
  'MAN PJ là dòng cao cấp hơn trong cùng hệ thống POLOMIMIN: vải 275-285GSM dày hơn, cổ áo phối viền tương phản, in số thêu trang trí tinh tế. Hướng đến phong cách lifestyle, thời trang hơn công sở. Giá lẻ 345.000đ/cái (S-XL), 375.000đ/cái (XXL-XXXL). Màu: chọn từ 26 màu chuẩn hoặc đặt riêng.',
  '["man pj","cao cap","lifestyle","fashion","polo premium"]'::jsonb,
  'MAN PJ',
  true
),

-- ----------------------------------------------------------------
-- LIÊN HỆ & ĐẶT HÀNG
-- ----------------------------------------------------------------
(
  'kb-contact',
  'lien_he',
  'Thông tin liên hệ & đặt hàng POLOMIMIN',
  'Hotline / Zalo: 0774.480.916. Fanpage: POLOMIMIN. Website: mimin.vn. Địa chỉ xưởng: Hóc Môn, TP.HCM (không tiếp khách tham quan xưởng, chỉ nhận theo lịch hẹn). Giờ làm việc: 8:00-17:30 T2-T7. Đặt hàng qua Zalo/nhắn tin Fanpage/gọi hotline. Xuất hóa đơn VAT theo yêu cầu cho đơn từ 10 cái trở lên.',
  '["lien he","dat hang","hotline","zalo","fanpage","website","dia chi"]'::jsonb,
  'ALL',
  true
)

on conflict (id) do update set
  title = excluded.title,
  content = excluded.content,
  tags = excluded.tags,
  brand = excluded.brand,
  is_public = excluded.is_public,
  updated_at = now();
