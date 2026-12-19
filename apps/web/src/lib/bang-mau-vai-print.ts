export interface KhoVaiPrintInput {
  maVT?: string;
  tenVT?: string;
  mauSac?: string;
  mauChuan?: string;
  tenChuan?: string;
}

export const COLORS_PER_A4_PAGE = 10;

export interface BangMauVaiItem {
  maVT: string;
  tenMau: string;
  tenVT?: string;
}

export interface BangMauVaiPage {
  pageNumber: number;
  totalPages: number;
  items: BangMauVaiItem[];
}

export interface BangMauVaiPrintOptions {
  tieuDe?: string;
  thuongHieu?: string;
  hotline?: string;
  ngayIn?: string;
}

/**
 * Danh sách 38 màu vải chuẩn từ Kho Vải Thành Phẩm (VAI-01 → VAI-43),
 * dùng khi xuất file tĩnh hoặc làm fallback khi kho local chưa đồng bộ.
 */
export const STANDARD_KHO_VAI_BANG_MAU: BangMauVaiItem[] = [
  { maVT: "VAI-01", tenMau: "TRẮNG" },
  { maVT: "VAI-02", tenMau: "XÁM TRẮNG" },
  { maVT: "VAI-03", tenMau: "KEM 029" },
  { maVT: "VAI-04", tenMau: "GỪNG 040" },
  { maVT: "VAI-05", tenMau: "ĐẬU (BEIGE SW7036)" },
  { maVT: "VAI-06", tenMau: "XÁM 005" },
  { maVT: "VAI-07", tenMau: "BÒ 027" },
  { maVT: "VAI-08", tenMau: "RÊU" },
  { maVT: "VAI-09", tenMau: "RÊU 036" },
  { maVT: "VAI-10", tenMau: "XÁM CHÌ 035" },
  { maVT: "VAI-11", tenMau: "CỔ VỊT 012" },
  { maVT: "VAI-12", tenMau: "XANH ĐEN CM" },
  { maVT: "VAI-13", tenMau: "ĐEN CM" },
  { maVT: "VAI-14", tenMau: "ĐEN THƯỜNG" },
  { maVT: "VAI-15", tenMau: "XANH ĐEN THƯỜNG" },
  { maVT: "VAI-16", tenMau: "XANH ĐÁ 08" },
  { maVT: "VAI-17", tenMau: "CÀ PHÊ 03" },
  { maVT: "VAI-18", tenMau: "CỎ ÚA 044" },
  { maVT: "VAI-19", tenMau: "XÁM LỢT 06" },
  { maVT: "VAI-20", tenMau: "XÁM CHÌ 066" },
  { maVT: "VAI-21", tenMau: "CA CAO 063" },
  { maVT: "VAI-22", tenMau: "BÒ 068" },
  { maVT: "VAI-23", tenMau: "XANH NHỚT 069" },
  { maVT: "VAI-24", tenMau: "KEM VÀNG" },
  { maVT: "VAI-25", tenMau: "XÁM NHẠT 05" },
  { maVT: "VAI-26", tenMau: "NÂU 11" },
  { maVT: "VAI-27", tenMau: "TRẮNG BỘT 100" },
  { maVT: "VAI-28", tenMau: "TRẮNG IN" },
  { maVT: "VAI-31", tenMau: "XANH LÁ 15" },
  { maVT: "VAI-32", tenMau: "XÁM MÔN 109" },
  { maVT: "VAI-33", tenMau: "BEIGE" },
  { maVT: "VAI-34", tenMau: "ĐỎ ĐÔ - BM45" },
  { maVT: "VAI-35", tenMau: "XÁM GHI" },
  { maVT: "VAI-38", tenMau: "2DA ĐEN" },
  { maVT: "VAI-39", tenMau: "XANH BÍCH" },
  { maVT: "VAI-40", tenMau: "XANH NGỌC" },
  { maVT: "VAI-41", tenMau: "2DA RÊU" },
  { maVT: "VAI-42", tenMau: "2DA NÂU ĐẤT" },
  { maVT: "VAI-43", tenMau: "2DA XÁM CHÌ" },
];

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Chuẩn hóa tên màu in chữ lớn từ bản ghi Kho Vải Thành Phẩm.
 * Ưu tiên `mauSac` trực tiếp (vì đây là cột màu hiển thị trên Kho Vải Thành Phẩm),
 * fallback sang `mauChuan`, `tenChuan`, `tenVT`.
 */
export function resolveFabricPrintColorName(
  vai: Partial<KhoVaiPrintInput>
): string {
  const raw = (
    vai.mauSac ||
    vai.mauChuan ||
    vai.tenChuan ||
    vai.tenVT ||
    vai.maVT ||
    ""
  ).trim();
  const cleaned = raw.replace(/^vải\s+/i, "").trim();
  return (cleaned || vai.maVT || "MÀU VẢI").toLocaleUpperCase("vi-VN");
}

/**
 * Chuyển danh sách vải từ Kho Vải Thành Phẩm sang danh sách màu chuẩn hóa,
 * sắp xếp tự nhiên theo mã VAI-01 → VAI-43 và chia chính xác 10 màu / 1 tờ A4.
 */
export function buildBangMauVaiPages(
  inventory: readonly KhoVaiPrintInput[] | readonly BangMauVaiItem[] | null | undefined,
  perPage: number = COLORS_PER_A4_PAGE
): BangMauVaiPage[] {
  const safePerPage = Math.max(1, Math.floor(perPage));
  const normalized: BangMauVaiItem[] = [];
  const seenSku = new Set<string>();

  if (Array.isArray(inventory) && inventory.length > 0) {
    for (const row of inventory) {
      if (!row) continue;
      const maVT = String((row as KhoVaiPrintInput).maVT || "").trim();
      const key = (maVT || JSON.stringify(row)).toUpperCase();
      if (seenSku.has(key)) continue;
      seenSku.add(key);

      const tenMau =
        "tenMau" in row && typeof row.tenMau === "string" && row.tenMau.trim()
          ? row.tenMau.trim().toLocaleUpperCase("vi-VN")
          : resolveFabricPrintColorName(row as KhoVaiPrintInput);

      normalized.push({
        maVT: maVT || `M-${normalized.length + 1}`,
        tenMau,
        tenVT: "tenVT" in row ? row.tenVT : undefined,
      });
    }
  }

  const source = normalized.length > 0 ? normalized : STANDARD_KHO_VAI_BANG_MAU;
  const sorted = [...source].sort((a, b) =>
    a.maVT.localeCompare(b.maVT, "vi", { numeric: true, sensitivity: "base" })
  );

  const totalPages = Math.max(1, Math.ceil(sorted.length / safePerPage));
  const pages: BangMauVaiPage[] = [];

  for (let p = 0; p < totalPages; p++) {
    pages.push({
      pageNumber: p + 1,
      totalPages,
      items: sorted.slice(p * safePerPage, (p + 1) * safePerPage),
    });
  }

  return pages;
}

function getFontSizeForColorName(name: string): string {
  const len = name.trim().length;
  if (len >= 22) return "16pt";
  if (len >= 17) return "18.5pt";
  if (len >= 13) return "20.5pt";
  return "23pt";
}

/**
 * Tạo HTML chuẩn in A4 Bảng Màu Vàng — đúng 10 hàng/tờ A4 (210mm x 297mm),
 * chữ in đậm cỡ lớn để bấm mẫu vải theo đúng tên gửi khách hàng, khít 100% khổ A4 không dư khoảng trắng.
 */
export function generateBangMauVaiYellowA4HTML(
  inventory?: readonly KhoVaiPrintInput[] | readonly BangMauVaiItem[] | null,
  options?: BangMauVaiPrintOptions
): string {
  const pages = buildBangMauVaiPages(inventory, COLORS_PER_A4_PAGE);
  const title = options?.tieuDe || "BẢNG MÀU VẢI THÀNH PHẨM";
  const brand = options?.thuongHieu || "POLOMIMIN · MAN PJ";
  const hotline = options?.hotline || "0774480916";
  const ngayIn = options?.ngayIn || new Date().toLocaleDateString("vi-VN");
  const totalColors = pages.reduce((sum, p) => sum + p.items.length, 0);

  const sheetsHtml = pages
    .map((page, pageIdx) => {
      const startIndex = pageIdx * COLORS_PER_A4_PAGE;
      const rowsHtml = Array.from({ length: COLORS_PER_A4_PAGE }, (_, rowIdx) => {
        const item = page.items[rowIdx];
        const stt = String(startIndex + rowIdx + 1).padStart(2, "0");

        if (!item) {
          return `
            <div class="color-row color-row-empty">
              <div class="row-index">
                <span class="stt">${stt}</span>
                <span class="sku">---</span>
              </div>
              <div class="row-name">
                <span class="color-title color-title-empty">MÀU BỔ SUNG / GHI CHÚ</span>
              </div>
              <div class="row-swatch">
                <span class="swatch-hint">Bấm mẫu vải tại đây</span>
              </div>
            </div>
          `;
        }

        const fontSize = getFontSizeForColorName(item.tenMau);
        return `
          <div class="color-row">
            <div class="row-index">
              <span class="stt">${stt}</span>
              <span class="sku">${escapeHtml(item.maVT)}</span>
            </div>
            <div class="row-name">
              <span class="color-title" style="font-size:${fontSize};">${escapeHtml(item.tenMau)}</span>
            </div>
            <div class="row-swatch">
              <span class="swatch-hint">Bấm mẫu vải tại đây</span>
            </div>
          </div>
        `;
      }).join("");

      return `
        <section class="a4-sheet">
          <header class="sheet-header">
            <div class="header-left">
              <span class="brand-pill">${escapeHtml(brand)}</span>
              <h1 class="sheet-title">${escapeHtml(title)}</h1>
            </div>
            <div class="header-right">
              <span class="page-badge">TỜ ${page.pageNumber} / ${page.totalPages} · ${page.items.length}/${COLORS_PER_A4_PAGE} MÀU</span>
              <span class="date-meta">Cập nhật: ${escapeHtml(ngayIn)}</span>
            </div>
          </header>

          <main class="rows-grid">
            ${rowsHtml}
          </main>

          <footer class="sheet-footer">
            <span>CÔNG TY TNHH DỆT MAY GIÀU SANG · BẢNG MÀU GỬI KHÁCH HÀNG</span>
            <span>Tổng bảng: ${totalColors} màu · Hotline: ${escapeHtml(hotline)}</span>
          </footer>
        </section>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} - ${escapeHtml(brand)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      font-family: "Segoe UI", Arial, Helvetica, sans-serif;
      background: #e5e7eb;
      color: #111827;
    }

    .toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 18px;
      background: #713f12;
      color: #fef9c3;
      box-shadow: 0 2px 10px rgba(0,0,0,0.2);
    }

    .toolbar-info {
      font-size: 13px;
      font-weight: 700;
    }

    .toolbar-actions {
      display: flex;
      gap: 8px;
    }

    .btn-print {
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 800;
      background: #facc15;
      color: #422006;
      cursor: pointer;
    }

    .btn-print:hover {
      background: #fde047;
    }

    .preview-wrap {
      padding: 12px 0 24px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }

    /* Đúng kích thước chuẩn A4 dọc 210mm x 297mm, không dư khoảng trắng */
    .a4-sheet {
      width: 210mm;
      height: 297mm;
      padding: 5.5mm 7mm 4.5mm;
      background: linear-gradient(180deg, #fef08a 0%, #fef9c3 50%, #fef08a 100%);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 2.5mm;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16);
    }

    .a4-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .sheet-header {
      height: 11.5mm;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4mm;
      padding: 0 4mm;
      border-radius: 2.5mm;
      background: #854d0e;
      color: #fef9c3;
      border: 1.5px solid #422006;
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 3mm;
      min-width: 0;
    }

    .brand-pill {
      padding: 1mm 2.5mm;
      border-radius: 1.5mm;
      background: #facc15;
      color: #422006;
      font-size: 9pt;
      font-weight: 900;
      letter-spacing: 0.4px;
      white-space: nowrap;
    }

    .sheet-title {
      margin: 0;
      font-size: 13.5pt;
      font-weight: 900;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      color: #ffffff;
      white-space: nowrap;
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 3mm;
      flex-shrink: 0;
    }

    .page-badge {
      padding: 1mm 2.5mm;
      border-radius: 1.5mm;
      background: rgba(255, 255, 255, 0.16);
      border: 1px solid rgba(254, 240, 138, 0.55);
      font-size: 9pt;
      font-weight: 800;
      color: #fef08a;
      white-space: nowrap;
    }

    .date-meta {
      font-size: 8pt;
      font-weight: 600;
      color: #fde68a;
      white-space: nowrap;
    }

    /* Đúng 10 hàng đều khít hết phần chiều cao còn lại của tờ A4 */
    .rows-grid {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-rows: repeat(10, minmax(0, 1fr));
      gap: 2mm;
    }

    .color-row {
      display: flex;
      align-items: stretch;
      min-height: 0;
      border-radius: 2.5mm;
      border: 1.6px solid #a16207;
      background: #fffbeb;
      overflow: hidden;
    }

    .color-row-empty {
      border-style: dashed;
      border-color: #ca8a04;
      background: rgba(255, 251, 235, 0.55);
    }

    .row-index {
      width: 24mm;
      flex-shrink: 0;
      background: #facc15;
      border-right: 1.6px solid #a16207;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 1mm;
      text-align: center;
    }

    .color-row-empty .row-index {
      background: #fde68a;
    }

    .stt {
      font-size: 16pt;
      font-weight: 900;
      line-height: 1;
      color: #422006;
      font-variant-numeric: tabular-nums;
    }

    .sku {
      margin-top: 0.8mm;
      font-size: 8.5pt;
      font-weight: 800;
      color: #713f12;
      font-family: Consolas, "Courier New", monospace;
      letter-spacing: 0.2px;
    }

    .row-name {
      flex: 1;
      min-width: 0;
      padding: 0 5mm;
      display: flex;
      align-items: center;
      background: linear-gradient(90deg, #fef3c7 0%, #fffbeb 65%);
    }

    .color-title {
      font-weight: 900;
      line-height: 1.08;
      color: #111827;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .color-title-empty {
      font-size: 13pt;
      color: #a16207;
      opacity: 0.6;
      font-weight: 700;
    }

    .row-swatch {
      width: 72mm;
      flex-shrink: 0;
      border-left: 1.5px dashed #b45309;
      background: #fffdf4;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 1.2mm 2.2mm;
    }

    .swatch-hint {
      font-size: 7.5pt;
      font-weight: 700;
      color: #b45309;
      opacity: 0.48;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    .sheet-footer {
      height: 4.5mm;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 1.5mm;
      font-size: 7.8pt;
      font-weight: 700;
      color: #713f12;
    }

    @media print {
      html, body {
        background: none !important;
      }
      .toolbar {
        display: none !important;
      }
      .preview-wrap {
        padding: 0 !important;
        gap: 0 !important;
      }
      .a4-sheet {
        box-shadow: none !important;
        margin: 0 !important;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-info">
      Bảng Màu Vàng In A4 · ${pages.length} tờ A4 (${totalColors} màu vải · đúng 10 màu/tờ)
    </div>
    <div class="toolbar-actions">
      <button type="button" class="btn-print" onclick="window.print()">In Ngay / Lưu PDF A4</button>
    </div>
  </div>
  <div class="preview-wrap">
    ${sheetsHtml}
  </div>
</body>
</html>`;
}

export function openBangMauVaiA4PrintWindow(
  inventory?: readonly KhoVaiPrintInput[] | readonly BangMauVaiItem[] | null,
  options?: BangMauVaiPrintOptions
): boolean {
  if (typeof window === "undefined") return false;
  const html = generateBangMauVaiYellowA4HTML(inventory, options);
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  return true;
}

export function downloadBangMauVaiA4Html(
  inventory?: readonly KhoVaiPrintInput[] | readonly BangMauVaiItem[] | null,
  options?: BangMauVaiPrintOptions
): void {
  if (typeof window === "undefined") return;
  const html = generateBangMauVaiYellowA4HTML(inventory, options);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Bang_Mau_Vai_Vang_A4_${new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
