# POLOMIMIN Shop — Zalo Mini App (ZaUI Fashion)

Mini App bán hàng chính thức của xưởng may **POLOMIMIN**, cài đặt trên nền template chuẩn **ZaUI Fashion** (`zaui-fashion`) và kết nối trực tiếp API thời gian thực từ `https://mimin.vn`.

## Cấu hình kết nối (`app-config.json`)
- **API Endpoint (`template.apiUrl`)**: `https://mimin.vn/api/zaui-fashion`
  - `GET /categories` — danh mục Bộ Trụ, Bộ Cổ Tròn, Áo Trụ, Áo Cổ Tròn, Áo Polo, Phụ Kiện.
  - `GET /products` — sản phẩm, giá sỉ/lẻ, size và bảng màu đồng bộ từ Supabase (`san_pham` & `kho_thanh_pham`).
  - `GET /banners` — ảnh nổi bật hiển thị ở trang chủ.
- **Đặt hàng (`POST https://mimin.vn/api/mini-app/orders/`)**: gửi thẳng đơn từ Giỏ hàng Mini App về tab **Đơn hàng** trong MIMIN ERP (`kenh_ban = zalo-mini-app`, `ma_dh = DH-ZMA-...`).
- **Zalo OA (`template.oaIDtoOpenChat`)**: `426626555612853279` (POLOMIMIN).

## Chạy và Build
```bash
npm install
npm start       # Khởi chạy Zalo Mini App Studio / Dev Server
npm run build   # Build bản production ra thư mục www/
npm run deploy  # Deploy lên Zalo Mini App (App ID: 3466272548227350582)
```
