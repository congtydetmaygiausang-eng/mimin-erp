import "server-only";
import { supabaseAdmin, supabaseRead } from "@/lib/supabase/admin";
import { COMPANY_INFO, SUPPLY_CHAIN_PARTNERS } from "@/lib/company-info";
import type { LiveSyncSource } from "./agent-defaults";

export interface SmartSyncOutput {
  sourcesQueried: LiveSyncSource[];
  totalRecords: number;
  warnings: string[];
  needHuman: boolean;
  systemMessageJson: string;
}

const ALL_SOURCES: LiveSyncSource[] = [
  "live_inventory",
  "live_qc_errors",
  "live_finance",
  "live_customers",
  "live_production_orders",
  "knowledge_base",
];

function normalizeText(value: string): string {
  return value
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normalizeDate(value: unknown): string | undefined {
  if (!value) return undefined;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}

function normalizeMoney(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const num = Number(value);
  if (!Number.isFinite(num)) return undefined;
  return Math.round(num);
}

function cleanRecord(row: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined || v === "") continue;
    // Bỏ qua các trường ảnh base64 hoặc JSON blob quá nặng
    if (/^(anh|hinh|image|img|avatar|vouchers|chung_tu|chi_tiet|ty_le_size|lich_su|logs|payload)/i.test(k)) {
      continue;
    }
    if (typeof v === "string") {
      if (v.startsWith("data:image") || v.length > 300) continue;
    }
    if (typeof v === "object") {
      const s = JSON.stringify(v);
      if (s.length > 300) continue;
    }
    if (/^(ngay_|han_|updated_at|created_at)/.test(k)) {
      const iso = normalizeDate(v);
      if (iso) cleaned[k] = iso;
      continue;
    }
    if (/^(gia_|so_tien|da_thanh_toan|con_no|cong_no|tong_doanh_so)/.test(k)) {
      const m = normalizeMoney(v);
      if (m !== undefined) cleaned[k] = m;
      continue;
    }
    cleaned[k] = v;
  }
  return cleaned;
}

function scoreRowRelevance(row: Record<string, unknown>, queryNorm: string): number {
  if (!queryNorm) return 0;
  const tokens = queryNorm
    .split(/[^a-z0-9-]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return 0;
  const hay = normalizeText(JSON.stringify(row));
  let score = 0;
  for (const tok of tokens) {
    if (hay.includes(tok)) {
      score += tok.includes("-") || /\d/.test(tok) ? 5 : 1;
    }
  }
  return score;
}

function dedupeAndTop10(
  rows: Record<string, unknown>[],
  keyField: string,
  queryNorm: string = ""
): Record<string, unknown>[] {
  const seen = new Set<string>();
  const scored: Array<{ row: Record<string, unknown>; score: number }> = [];
  for (const r of rows) {
    const cleaned = cleanRecord(r);
    const dedupeKey = String(
      cleaned[keyField] ??
        cleaned.sku ??
        cleaned.ma_vt ??
        cleaned.ma_lenh ??
        cleaned.ma_don ??
        cleaned.id ??
        JSON.stringify(cleaned)
    );
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    scored.push({ row: cleaned, score: scoreRowRelevance(cleaned, queryNorm) });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 10).map((s) => s.row);
}

/**
 * Bước 1: Intent Router -> Xác định các bảng cần truy vấn dựa trên câu hỏi & quyền nguồn của Agent.
 */
export function routeIntentToSources(query: string, allowedSources: LiveSyncSource[]): LiveSyncSource[] {
  const allowed = new Set<LiveSyncSource>(allowedSources.length > 0 ? allowedSources : ALL_SOURCES);
  const q = normalizeText(query);
  const picked = new Set<LiveSyncSource>();

  if (/ton kho|kho vai|kho thanh pham|ma sp|mau vai|size|ban hang|san pham|ao polo|vai-|so cay/.test(q)) {
    picked.add("live_inventory");
  }
  if (/qc|loi|hong|sua|phe pham|kiem hang|chat luong/.test(q)) {
    picked.add("live_qc_errors");
  }
  if (/tien|cong no|thanh toan|thu chi|tam ung|gia von|doanh thu|loi nhuan|duyet chi/.test(q)) {
    picked.add("live_finance");
  }
  if (/khach hang|dai ly|khach si|doi tac|don vi|ncc|nha cung cap|don hang/.test(q)) {
    picked.add("live_customers");
  }
  if (/lenh|san xuat|cat|may|in|theu|ui|dong goi|tien do|ke hoach|tre han|lc-|lsx-|idlsxv|nhuom|det|moc/.test(q)) {
    picked.add("live_production_orders");
  }
  if (/polomimin|man pj|thuong hieu|chung nhan|vtri|oeko|van bang|chat lieu|mat|xu long|giat|cong ty|giau sang|mst|dia chi|website|tan duc khanh|chuoi cung ung|doi tac/.test(q)) {
    picked.add("knowledge_base");
  }

  const filtered = Array.from(picked).filter(
    (s) => allowed.has(s) || s === "knowledge_base"
  );
  if (filtered.length > 0) return filtered;
  return Array.from(allowed).slice(0, 3);
}

function buildCompanyKnowledgeRows(): Record<string, unknown>[] {
  const companyRow: Record<string, unknown> = {
    id: "kb-company-giau-sang",
    loai: "ho_so_doanh_nghiep",
    ten_cong_ty: COMPANY_INFO.tenTiengViet,
    ten_tieng_anh: COMPANY_INFO.tenTiengAnh,
    mst: COMPANY_INFO.maSoThue,
    dai_dien_phap_luat: COMPANY_INFO.nguoiDaiDien,
    dia_chi_tru_so: COMPANY_INFO.diaChiTruSoChinh,
    dien_thoai: COMPANY_INFO.dienThoai,
    chung_nhan_hop_quy: `VTRI CR ${COMPANY_INFO.vtriCrCode} (${COMPANY_INFO.vtriStandard})`,
    thanh_phan_vai_chuan: COMPANY_INFO.thanhPhanChuan,
    thuong_hieu: COMPANY_INFO.trademarks.map((t) => `${t.brand} (GCN ${t.certificateNo})`).join(", "),
  };

  const partnerRows: Record<string, unknown>[] = SUPPLY_CHAIN_PARTNERS.map((p) => ({
    id: `kb-partner-${p.mst}`,
    loai: "doi_tac_chuoi_cung_ung",
    ten_doi_tac: p.name,
    ten_quoc_te: p.englishName,
    vai_tro: p.role,
    thuong_hieu_cung_ung: p.brands,
    mst: p.mst,
    ngay_hoat_dong: p.established,
    dai_dien_phap_luat: p.representative,
    dia_chi: p.address,
    pham_vi_cung_ung: p.scope,
    website: p.website,
    masothue_url: p.masothueUrl,
  }));

  return [companyRow, ...partnerRows];
}

const LIVE_ERP_TABLES: Record<LiveSyncSource, string[]> = {
  live_production_orders: ["lenh_cat", "lenh_det_nhuom", "khsx"],
  live_inventory: ["kho_thanh_pham", "kho", "danh_muc_san_pham", "bang_gia_chi_tiet"],
  live_customers: ["don_hang", "khach_hang", "nha_cung_cap"],
  live_finance: ["thu_chi", "phan_cong", "money_requests"],
  live_qc_errors: ["live_qc_errors"],
  knowledge_base: ["knowledge_base"],
};

async function fetchLiveTableRows(
  table: string,
  limit = 200
): Promise<{ rows: Record<string, unknown>[]; exactCount: number | null }> {
  const db = supabaseAdmin || supabaseRead;
  const orderCol = table === "live_qc_errors" ? "ngay_bao" : "updated_at";
  const ordered = await db
    .from(table)
    .select("*", { count: "exact" })
    .order(orderCol, { ascending: false })
    .limit(limit);

  if (!ordered.error && Array.isArray(ordered.data)) {
    return {
      rows: ordered.data as Record<string, unknown>[],
      exactCount: typeof ordered.count === "number" ? ordered.count : ordered.data.length,
    };
  }

  // Fallback nếu bảng không có cột updated_at
  const plain = await db.from(table).select("*", { count: "exact" }).limit(limit);
  if (!plain.error && Array.isArray(plain.data)) {
    return {
      rows: plain.data as Record<string, unknown>[],
      exactCount: typeof plain.count === "number" ? plain.count : plain.data.length,
    };
  }
  return { rows: [], exactCount: null };
}

async function queryTableWithFallback(
  source: LiveSyncSource
): Promise<{
  rows: Record<string, unknown>[];
  usedFallback: boolean;
  tableCounts: Record<string, number>;
}> {
  const tableCounts: Record<string, number> = {};

  if (source === "knowledge_base") {
    const { rows } = await fetchLiveTableRows("knowledge_base", 30);
    return {
      rows: [...buildCompanyKnowledgeRows(), ...rows],
      usedFallback: false,
      tableCounts: { knowledge_base: rows.length + buildCompanyKnowledgeRows().length },
    };
  }

  // Luôn đọc trực tiếp các bảng ERP thật trên Supabase để đảm bảo 100% thời gian thực
  const erpTables = LIVE_ERP_TABLES[source] || [];
  const results = await Promise.all(
    erpTables.map(async (tbl) => {
      const { rows, exactCount } = await fetchLiveTableRows(tbl, 250);
      if (exactCount !== null) tableCounts[tbl] = exactCount;
      return rows.map((r) => ({ _nguon_bang: tbl, ...r }));
    })
  );

  const mergedRows = results.flat();
  if (mergedRows.length > 0) {
    return { rows: mergedRows, usedFallback: false, tableCounts };
  }

  // Chỉ đọc bảng live_* nếu toàn bộ bảng ERP gốc chưa có dữ liệu
  const { rows: liveRows, exactCount } = await fetchLiveTableRows(source, 50);
  if (exactCount !== null) tableCounts[source] = exactCount;
  return { rows: liveRows, usedFallback: liveRows.length > 0, tableCounts };
}

/**
 * Pipeline 4 bước Smart Data Sync:
 * 1. Intent Router
 * 2. Truy vấn DB, làm sạch trùng/rỗng, chuẩn hóa tiền/ngày, lấy top 10
 * 3. Đóng gói JSON nhãn LIVE_SYNC_DATA
 * 4. Kiểm tra thiếu dữ liệu / mâu thuẫn -> đặt needHuman=true & ghi agent_tasks
 */
export async function runSmartDataSync(params: {
  agentId: string;
  query: string;
  allowedSources: LiveSyncSource[];
}): Promise<SmartSyncOutput> {
  const sources = routeIntentToSources(params.query, params.allowedSources);
  const dataBySource: Record<string, Record<string, unknown>[]> = {};
  const warnings: string[] = [];
  let totalRecords = 0;

  const keyFieldMap: Record<LiveSyncSource, string> = {
    live_inventory: "ma_sp",
    live_qc_errors: "id",
    live_finance: "ma_chung_tu",
    live_customers: "ma_kh",
    live_production_orders: "ma_lenh",
    knowledge_base: "id",
  };

  const queryNorm = normalizeText(params.query);
  const summaryCounts: Record<string, number> = {};

  await Promise.all(
    sources.map(async (src) => {
      try {
        const { rows, usedFallback, tableCounts } = await queryTableWithFallback(src);
        for (const [tbl, cnt] of Object.entries(tableCounts)) {
          summaryCounts[`supabase_bang_${tbl}`] = cnt;
        }
        if (src === "live_production_orders") {
          const lenhCatRows = rows.filter(
            (r) => String(r._nguon_bang || "lenh_cat") === "lenh_cat" || Boolean(r.ma_lenh)
          );
          const notDone = lenhCatRows.filter(
            (r) => String(r.trang_thai || "") !== "Hoan_thanh"
          ).length;
          summaryCounts.lenh_cat_chua_hoan_thanh = notDone;
          summaryCounts.lenh_cat_hoan_thanh = lenhCatRows.length - notDone;
        }
        if (src === "live_inventory") {
          const khoTpRows = rows.filter((r) => r._nguon_bang === "kho_thanh_pham");
          summaryCounts.tong_sl_thanh_pham_trong_kho = khoTpRows.reduce(
            (s, r) => s + (Number(r.so_luong) || 0),
            0
          );
        }
        if (src === "live_customers") {
          const donRows = rows.filter((r) => r._nguon_bang === "don_hang");
          const todayIso = new Date().toISOString().slice(0, 10);
          summaryCounts.don_hang_hom_nay = donRows.filter((r) =>
            String(r.ngay_tao || r.created_at || "").startsWith(todayIso)
          ).length;
          summaryCounts.tong_doanh_so_don_mau = donRows.reduce(
            (s, r) => s + (Number(r.tong_tien) || 0),
            0
          );
        }
        if (src === "live_finance") {
          const tcRows = rows.filter((r) => r._nguon_bang === "thu_chi");
          let tongThu = 0;
          let tongChi = 0;
          for (const r of tcRows) {
            const amt = Number(r.so_tien) || 0;
            if (String(r.loai || "").toLowerCase() === "thu") tongThu += amt;
            else if (String(r.loai || "").toLowerCase() === "chi") tongChi += amt;
          }
          summaryCounts.tong_thu_supabase = tongThu;
          summaryCounts.tong_chi_supabase = tongChi;
        }
        const top10 = dedupeAndTop10(rows, keyFieldMap[src], queryNorm);
        dataBySource[src] = top10;
        totalRecords += top10.length;
        if (usedFallback) {
          warnings.push(`Bảng ${src} đang lấy dữ liệu dự phòng.`);
        }
      } catch (err) {
        dataBySource[src] = [];
        warnings.push(`Lỗi truy vấn ${src}: ${err instanceof Error ? err.message : "unknown"}`);
      }
    })
  );

  // Bước 4: Phát hiện thiếu dữ liệu / mâu thuẫn
  let needHuman = false;
  const conflictNotes: string[] = [];

  // Kiểm tra người dùng hỏi đích danh mã lệnh / mã SP nhưng không có trong dữ liệu
  const codeMatch = params.query.match(/\b(LC-\d{4}-\d+|LSX-\d+|MOC[A-Z0-9-]+|POLO-[A-Z0-9-]+)\b/i);
  if (codeMatch) {
    const codeUpper = codeMatch[1].toUpperCase();
    const jsonBlob = JSON.stringify(dataBySource).toUpperCase();
    if (!jsonBlob.includes(codeUpper)) {
      needHuman = true;
      conflictNotes.push(`Không tìm thấy mã ${codeUpper} trong dữ liệu Live Sync.`);
    }
  }

  // Kiểm tra mâu thuẫn số liệu (tồn âm, công nợ âm, thực tế vượt kế hoạch bất thường)
  for (const row of dataBySource.live_inventory || []) {
    if (typeof row.so_luong_ton === "number" && row.so_luong_ton < 0) {
      needHuman = true;
      conflictNotes.push(`Tồn kho âm tại mã ${String(row.ma_sp || row.id)}`);
    }
  }
  for (const row of dataBySource.live_production_orders || []) {
    const kh = Number(row.so_luong_ke_hoach || 0);
    const tt = Number(row.so_luong_thuc_te || 0);
    if (kh > 0 && tt > kh * 1.25) {
      needHuman = true;
      conflictNotes.push(`Sản lượng thực tế vượt >25% kế hoạch tại lệnh ${String(row.ma_lenh || row.id)}`);
    }
  }

  if (totalRecords === 0 && sources.some((s) => s !== "knowledge_base")) {
    needHuman = true;
    conflictNotes.push("Chưa có dữ liệu Live Sync cho câu hỏi nghiệp vụ hiện tại.");
  }

  if (needHuman && supabaseAdmin) {
    try {
      await supabaseAdmin.from("agent_tasks").insert({
        agent_id: params.agentId,
        loai_task: conflictNotes.length > 0 ? "missing_or_conflicting_data" : "need_human",
        tieu_de: `Cần kiểm tra dữ liệu (${params.agentId})`,
        noi_dung: `${conflictNotes.join(" | ")} — Câu hỏi: ${params.query.slice(0, 240)}`,
        do_uu_tien: "high",
        trang_thai: "pending",
      });
    } catch {
      // Không làm sập luồng chat nếu ghi task gặp lỗi tạm thời
    }
  }

  const allWarnings = [...warnings, ...conflictNotes];

  // Bước 3: Đóng gói vào system message dạng JSON nhãn LIVE_SYNC_DATA
  const payload = {
    label: "LIVE_SYNC_DATA",
    synced_at: new Date().toISOString(),
    intent_sources: sources,
    total_records: totalRecords,
    ...(Object.keys(summaryCounts).length > 0 ? { summary_counts: summaryCounts } : {}),
    warnings: allWarnings,
    data: dataBySource,
  };

  return {
    sourcesQueried: sources,
    totalRecords,
    warnings: allWarnings,
    needHuman,
    systemMessageJson: `LIVE_SYNC_DATA:\n${JSON.stringify(payload, null, 2)}`,
  };
}
