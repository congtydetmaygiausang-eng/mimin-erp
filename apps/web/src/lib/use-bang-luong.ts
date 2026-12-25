"use client";

// Hook bảng lương - Lấy data workflow từ Supabase + localStorage
// 2026-08-05 - Mavis update: fetch từ Supabase trước, fallback localStorage
//
// Strategy:
// 1. Thử fetch từ Supabase (nếu isSupabaseEnabled + có data)
// 2. Fallback về localStorage nếu Supabase fail/empty
// 3. Convert từng schema row thành format chuẩn cho tinhBangLuongThang

import { useEffect, useState, useMemo } from "react";
import { tinhBangLuongThang, tongKetBangLuong, LUONG_CUNG_DEFAULT, type BangLuongNV, type TongKetBangLuong, type NhanSuLuongInput } from "./bang-luong-engine";
import { supabaseFetchAll, isSupabaseEnabled, supabase, enqueueSupabaseRead, markSupabaseFailure, recordSupabaseSuccess } from "@/lib/supabase/client";
import { mergeChamCongRecords, normalizeChamCongFromDB, type ChamCongRecord } from "./cham-cong";
import {
  fetchThuChiSummaryWindow,
  getDanhSachThuChi,
  type GiaoDichThuChi,
} from "@/lib/data/thu-chi";
import {
  BAO_CAO_PENDING_STORAGE_KEY,
  BAO_CAO_STORAGE_KEY,
  normalizeBaoCaoFromDB,
  type BaoCaoCongViecRecord,
} from "./bao-cao-cong-viec-utils";
import {
  isGapXepOrUiPosition,
  parseEmployeePieceRateConfig,
} from "./piece-rate-pricing";

// ============ TYPES ============
type WorkflowRow = {
  id: string;
  nguoiNhan: string;     // maNV
  ngayHoanThanh?: string;
  ngayNhan?: string;
  ngayGiao?: string;
  soLuongGiao?: number;
  soLuongDat?: number;
  soLuongLoi?: number;
};

// Supabase row types (camelCase)
type PhanCongRow = {
  id: string;
  maLenhCat?: string;
  // nguoiPhuTrach là object { loai, ma, ten, sdt? } (xem lib/data/cong-no.ts NguoiPhuTrach)
  nguoiPhuTrach?: { ma?: string; ten?: string } | string;
  soLuongGiao?: number;
  ngayGiao?: string;
  ngayXongDuKien?: string;
  donGiaGiao?: number;
};

/** Lấy mã NV/đối tác từ nguoiPhuTrach (object {ma,ten} hoặc string cũ) */
function maFromNguoiPhuTrach(v: { ma?: string; ten?: string } | string | undefined): string {
  if (!v) return "";
  return typeof v === "string" ? v : v.ma || "";
}

type DoiSoatRow = {
  id: string;
  taskId?: string;
  nguoiThucHienMa?: string;
  soLuongNhan?: number;
  soLuongDat?: number;
  soLuongLoi?: number;
  ngayGiao?: string;
};

type QCRow = {
  id: string;
  maLenhCat?: string;
  nguoiQC?: string;
  soLuongKiem?: number;
  soLuongDat?: number;
  soLuongLoi?: number;
  ngayKiem?: string;
};

type KHSXRow = {
  id: string;
  maLenhCat?: string;
  nguoiPhuTrach?: string;
  soLuong?: number;
  ngayBD?: string;
  ngayKT?: string;
};

type HoanThienRow = {
  id: string;
  maLenhCat?: string;
  nguoiHT?: string;
  soLuong?: number;
  ngayHT?: string;
};

// ============ CONVERTERS ============
function phanCongToWorkflow(r: PhanCongRow): WorkflowRow | null {
  if (!r.id) return null;
  return {
    id: `PC-${r.id}`,
    nguoiNhan: maFromNguoiPhuTrach(r.nguoiPhuTrach),
    ngayGiao: r.ngayGiao,
    ngayHoanThanh: r.ngayXongDuKien,
    soLuongGiao: r.soLuongGiao || 0,
    soLuongDat: r.soLuongGiao || 0,  // Approximation
  };
}

function doiSoatToWorkflow(r: DoiSoatRow): WorkflowRow | null {
  if (!r.id || !r.nguoiThucHienMa) return null;
  return {
    id: r.taskId || r.id,
    nguoiNhan: r.nguoiThucHienMa,
    ngayGiao: r.ngayGiao,
    soLuongGiao: r.soLuongNhan || 0,
    soLuongDat: r.soLuongDat || 0,
    soLuongLoi: r.soLuongLoi || 0,
  };
}

function qcToWorkflow(r: QCRow): WorkflowRow | null {
  if (!r.id || !r.nguoiQC) return null;
  return {
    id: r.id,
    nguoiNhan: r.nguoiQC,
    ngayHoanThanh: r.ngayKiem,
    soLuongDat: r.soLuongDat || 0,
    soLuongLoi: r.soLuongLoi || 0,
  };
}

function khsxToWorkflow(r: KHSXRow): WorkflowRow | null {
  if (!r.id || !r.nguoiPhuTrach) return null;
  return {
    id: r.id,
    nguoiNhan: r.nguoiPhuTrach,
    ngayGiao: r.ngayBD,
    ngayHoanThanh: r.ngayKT,
    soLuongGiao: r.soLuong || 0,
  };
}

function hoanThienToWorkflow(r: HoanThienRow): WorkflowRow | null {
  if (!r.id || !r.nguoiHT) return null;
  return {
    id: r.id,
    nguoiNhan: r.nguoiHT,
    ngayHoanThanh: r.ngayHT,
    soLuongDat: r.soLuong || 0,
  };
}

// ============ MAIN HOOK ============
export function useBangLuongData(thang: number, nam: number) {
  const [allPhieu, setAllPhieu] = useState<WorkflowRow[]>([]);
  const [employees, setEmployees] = useState<NhanSuLuongInput[]>([]);
  const [chamCongRecords, setChamCongRecords] = useState<ChamCongRecord[]>([]);
  const [historyChamCongRecords, setHistoryChamCongRecords] = useState<ChamCongRecord[]>([]);
  const [baoCaoRecords, setBaoCaoRecords] = useState<BaoCaoCongViecRecord[]>([]);
  const [danhSachThuChi, setDanhSachThuChi] = useState<GiaoDichThuChi[]>(() =>
    typeof window !== "undefined" ? getDanhSachThuChi() : []
  );
  const [tamUngLoading, setTamUngLoading] = useState<boolean>(isSupabaseEnabled);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<"supabase" | "localStorage" | "empty">("empty");
  const [chamCongVersion, setChamCongVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const monthPrefix = `${nam}-${String(thang).padStart(2, "0")}`;
    const lastDay = new Date(nam, thang, 0).getDate();
    const historyStartDate = new Date(nam, thang - 4, 1);
    const historyStartIso = `${historyStartDate.getFullYear()}-${String(historyStartDate.getMonth() + 1).padStart(2, "0")}-01`;
    const startIso = `${monthPrefix}-01`;
    const endIso = `${monthPrefix}-${String(lastDay).padStart(2, "0")}`;

    // Lắng nghe sự kiện cập nhật chấm công & báo cáo công việc & thu chi realtime
    const handleChamCongUpdate = () => {
      setChamCongVersion((v) => v + 1);
    };
    const handleThuChiUpdate = () => {
      const updated = getDanhSachThuChi();
      if (!cancelled) setDanhSachThuChi(updated);
    };
    const refreshThuChiFast = () => {
      if (!isSupabaseEnabled) return;
      void fetchThuChiSummaryWindow(historyStartIso, endIso).then((res) => {
        if (!cancelled && res.data) {
          setDanhSachThuChi(res.data);
          setTamUngLoading(false);
        }
      });
    };
    const handleVisibilityOrFocus = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        handleThuChiUpdate();
        refreshThuChiFast();
      }
    };

    let bcBaoCao: BroadcastChannel | null = null;
    let bcThuChi: BroadcastChannel | null = null;
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_cham_cong_updated", handleChamCongUpdate);
      window.addEventListener("mimin_thu_chi_updated", handleThuChiUpdate);
      window.addEventListener("storage", handleThuChiUpdate);
      window.addEventListener("focus", handleVisibilityOrFocus);
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
      if (typeof BroadcastChannel !== "undefined") {
        try {
          bcBaoCao = new BroadcastChannel("mimin_bao_cao_cong_viec_sync_v1");
          bcBaoCao.onmessage = () => setChamCongVersion((v) => v + 1);
        } catch {}
        try {
          bcThuChi = new BroadcastChannel("mimin_thu_chi_sync_v1");
          bcThuChi.onmessage = () => {
            handleThuChiUpdate();
            refreshThuChiFast();
          };
        } catch {}
      }
    }

    // Load cache Thu Chi ngay lập tức ở 0ms (không đợi mạng)
    const localTC = getDanhSachThuChi();
    if (!cancelled) setDanhSachThuChi(localTC);
    if (!cancelled) setTamUngLoading(isSupabaseEnabled);

    (async () => {
      setLoading(true);
      try {
        // Chạy SONG SONG 4 luồng cốt lõi (Nhân sự + Chấm công + Báo cáo SL + Tóm tắt Thu Chi bỏ ảnh)
        // Giúp Tạm ứng Thu Chi hiển thị sau ~100ms thay vì phải chờ 4 bước chạy tuần tự + tải hàng MB ảnh bill!
        const loadEmployeesPromise = (async () => {
          let rawEmployees: any[] = [];
          if (isSupabaseEnabled && supabase) {
            const client = supabase;
            const res = await enqueueSupabaseRead(async () => {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 4000);
              try {
                const out = await client.from("nhan_su").select("*").order("stt", { ascending: true }).abortSignal(controller.signal);
                if (!out.error) recordSupabaseSuccess();
                return out;
              } catch (e) {
                markSupabaseFailure();
                throw e;
              } finally {
                clearTimeout(timer);
              }
            }).catch(() => ({ data: null, error: true as any }));
            if (!res.error && res.data && res.data.length > 0) {
              rawEmployees = res.data;
            }
          }
          if (rawEmployees.length === 0) {
            const cached = typeof window !== "undefined"
              ? (localStorage.getItem("mimin_nhan_su_v2") || localStorage.getItem("mimin_nhan_su_v1"))
              : null;
            if (cached) {
              try {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed) && parsed.length > 0) rawEmployees = parsed;
              } catch {}
            }
          }
          rawEmployees = rawEmployees.filter((r) => {
            const code = String(r.ma_nv || r.maNV || "").toUpperCase().trim();
            const status = String(r.trang_thai || r.trangThai || "").toLowerCase();
            if (!code || /^GS\d+$/i.test(code)) return false;
            if (status === "nghi_viec") return false;
            return true;
          });

          if (rawEmployees.length > 0) {
            const parsedEmployees: NhanSuLuongInput[] = rawEmployees.map((r) => {
              const chucVu = r.chuc_vu || r.chucVu || "";
              const boPhan = r.bo_phan || r.boPhan || "Sản xuất";
              const isPieceRole = isGapXepOrUiPosition(chucVu, boPhan);
              const rawDonGiaSP = String(r.don_gia_sp ?? r.donGiaSP ?? "").trim();
              const parsedCfg = parseEmployeePieceRateConfig(rawDonGiaSP);
              const numericLegacyRate = Number(r.don_gia || parsedCfg.legacyPrice || 0) || 0;
              let lc = Number(r.luong_cung || r.luong_cb || r.luongCung || r.luongCB || 0);
              if (isPieceRole && !parsedCfg.pieceRateStartDate) {
                lc = 0;
              } else if (!isPieceRole && lc === 0) {
                if (/giám đốc/i.test(chucVu)) lc = 25_000_000;
                else if (/trưởng|quản lý/i.test(chucVu)) lc = 12_000_000;
                else if (/kho/i.test(boPhan)) lc = 8_000_000;
                else if (/kế toán/i.test(boPhan)) lc = 10_000_000;
                else if (/kinh doanh/i.test(boPhan)) lc = 10_000_000;
                else if (/media|marketing/i.test(boPhan)) lc = 10_000_000;
                else lc = LUONG_CUNG_DEFAULT[boPhan] || 7_000_000;
              }
              return {
                ma: r.ma_nv || r.maNV || "",
                ten: r.ho_ten || r.hoTen || "",
                boPhan,
                chucVu,
                luongCung: lc,
                donGia: numericLegacyRate,
                donGiaSP: rawDonGiaSP,
                ...(parsedCfg.pieceRateStartDate ? { pieceRateStartDate: parsedCfg.pieceRateStartDate } : {}),
                ghiChu: r.ghi_chu || r.ghiChu || `${chucVu} - ${boPhan}`,
              };
            });
            if (!cancelled) setEmployees(parsedEmployees);
          }
        })().catch((err) => {
          console.warn("[useBangLuongData] Fetch nhan_su error:", err);
        });

        const loadThuChiPromise = fetchThuChiSummaryWindow(historyStartIso, endIso)
          .then((res) => {
            if (!cancelled && res.data) {
              setDanhSachThuChi(res.data);
            }
          })
          .finally(() => {
            if (!cancelled) setTamUngLoading(false);
          });

        const loadAttendancePromise = (async () => {
          const readLocalAttWindow = (key: string): ChamCongRecord[] => {
            if (typeof window === "undefined") return [];
            try {
              const raw = localStorage.getItem(key);
              const parsed = raw ? JSON.parse(raw) : [];
              if (!Array.isArray(parsed)) return [];
              return parsed
                .map((row) => normalizeChamCongFromDB(row as Record<string, unknown>))
                .filter((row) => row.maNV && row.ngay >= historyStartIso && row.ngay <= endIso);
            } catch {
              return [];
            }
          };

          const localCachedWindow = readLocalAttWindow("mimin_cham_cong_v1");
          const localPendingWindow = readLocalAttWindow("mimin_cham_cong_pending_v1");

          let remoteAttWindow: ChamCongRecord[] = [];
          let remoteOk = false;
          if (isSupabaseEnabled && supabase) {
            const client = supabase;
            const res = await enqueueSupabaseRead(async () => {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 4000);
              try {
                const out = await client
                  .from("cham_cong")
                  .select("*")
                  .gte("ngay", historyStartIso)
                  .lte("ngay", endIso)
                  .abortSignal(controller.signal);
                if (!out.error) recordSupabaseSuccess();
                return out;
              } catch (e) {
                markSupabaseFailure();
                throw e;
              } finally {
                clearTimeout(timer);
              }
            }).catch(() => ({ data: null, error: true as any }));
            if (!res.error && Array.isArray(res.data)) {
              remoteOk = true;
              remoteAttWindow = res.data
                .map((row) => normalizeChamCongFromDB(row as Record<string, unknown>))
                .filter((row) => row.maNV && row.ngay >= historyStartIso && row.ngay <= endIso);
            }
          }

          const mergedWindow = remoteOk
            ? mergeChamCongRecords(remoteAttWindow, localPendingWindow)
            : mergeChamCongRecords(localCachedWindow, localPendingWindow);
          if (!cancelled) {
            setHistoryChamCongRecords(mergedWindow);
            setChamCongRecords(mergedWindow.filter((row) => row.ngay.startsWith(monthPrefix)));
          }
        })().catch((attErr) => {
          console.warn("[useBangLuongData] Fetch cham_cong error:", attErr);
          if (!cancelled) {
            setHistoryChamCongRecords([]);
            setChamCongRecords([]);
          }
        });

        const loadBaoCaoPromise = (async () => {
          const readLocalReportsWindow = (): BaoCaoCongViecRecord[] => {
            if (typeof window === "undefined") return [];
            const byId = new Map<string, BaoCaoCongViecRecord>();
            try {
              const raw = localStorage.getItem(BAO_CAO_STORAGE_KEY);
              const parsed = raw ? JSON.parse(raw) : [];
              if (Array.isArray(parsed)) {
                for (const item of parsed) {
                  const rec = normalizeBaoCaoFromDB(item as Record<string, unknown>);
                  if (rec.id && rec.ngay.startsWith(monthPrefix)) byId.set(rec.id, rec);
                }
              }
            } catch {}
            try {
              const pendingRaw = localStorage.getItem(BAO_CAO_PENDING_STORAGE_KEY);
              const pendingMap = pendingRaw ? JSON.parse(pendingRaw) : {};
              if (pendingMap && typeof pendingMap === "object" && !Array.isArray(pendingMap)) {
                for (const item of Object.values(pendingMap)) {
                  const rec = normalizeBaoCaoFromDB(item as Record<string, unknown>);
                  if (rec.id && rec.ngay.startsWith(monthPrefix)) byId.set(rec.id, rec);
                }
              }
            } catch {}
            return Array.from(byId.values());
          };

          const localMonthReports = readLocalReportsWindow();
          let finalMonthReports = localMonthReports;

          if (isSupabaseEnabled && supabase) {
            const client = supabase;
            const res = await enqueueSupabaseRead(async () => {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 4000);
              try {
                const out = await client
                  .from("bao_cao_cong_viec")
                  .select("*")
                  .gte("ngay", startIso)
                  .lte("ngay", endIso)
                  .abortSignal(controller.signal);
                if (!out.error) recordSupabaseSuccess();
                return out;
              } catch (e) {
                markSupabaseFailure();
                throw e;
              } finally {
                clearTimeout(timer);
              }
            }).catch(() => ({ data: null, error: true as any }));

            if (!res.error && Array.isArray(res.data)) {
              const byId = new Map<string, BaoCaoCongViecRecord>();
              for (const row of res.data) {
                const rec = normalizeBaoCaoFromDB(row as Record<string, unknown>);
                if (rec.id) byId.set(rec.id, rec);
              }
              if (typeof window !== "undefined") {
                try {
                  const pendingRaw = localStorage.getItem(BAO_CAO_PENDING_STORAGE_KEY);
                  const pendingMap = pendingRaw ? JSON.parse(pendingRaw) : {};
                  if (pendingMap && typeof pendingMap === "object" && !Array.isArray(pendingMap)) {
                    for (const item of Object.values(pendingMap)) {
                      const rec = normalizeBaoCaoFromDB(item as Record<string, unknown>);
                      if (rec.id && rec.ngay.startsWith(monthPrefix)) byId.set(rec.id, rec);
                    }
                  }
                } catch {}
              }
              finalMonthReports = Array.from(byId.values());
            }
          }

          if (!cancelled) {
            setBaoCaoRecords(finalMonthReports);
          }
        })().catch((bcErr) => {
          console.warn("[useBangLuongData] Fetch bao_cao_cong_viec error:", bcErr);
          if (!cancelled) setBaoCaoRecords([]);
        });

        await Promise.all([
          loadEmployeesPromise,
          loadThuChiPromise,
          loadAttendancePromise,
          loadBaoCaoPromise,
        ]);

        const allRows: WorkflowRow[] = [];

        // 1. Thử fetch từ Supabase
        if (isSupabaseEnabled) {
          try {
            const [pc, ds, qc, kx, ht] = await Promise.all([
              supabaseFetchAll<PhanCongRow>("phan_cong", "created_at", true).catch(() => []),
              supabaseFetchAll<DoiSoatRow>("doi_soat", "created_at", true).catch(() => []),
              supabaseFetchAll<QCRow>("qc_records", "created_at", true).catch(() => []),
              supabaseFetchAll<KHSXRow>("khsx", "created_at", true).catch(() => []),
              supabaseFetchAll<HoanThienRow>("hoan_thien", "created_at", true).catch(() => []),
            ]);

            for (const r of pc) {
              const w = phanCongToWorkflow(r);
              if (w && w.nguoiNhan) allRows.push(w);
            }
            for (const r of ds) {
              const w = doiSoatToWorkflow(r);
              if (w && w.nguoiNhan) allRows.push(w);
            }
            for (const r of qc) {
              const w = qcToWorkflow(r);
              if (w && w.nguoiNhan) allRows.push(w);
            }
            for (const r of kx) {
              const w = khsxToWorkflow(r);
              if (w && w.nguoiNhan) allRows.push(w);
            }
            for (const r of ht) {
              const w = hoanThienToWorkflow(r);
              if (w && w.nguoiNhan) allRows.push(w);
            }

            if (!cancelled && allRows.length > 0) {
              setAllPhieu(allRows);
              setSource("supabase");
              setLoading(false);
              return;
            }
          } catch (err) {
            console.warn("[useBangLuongData] Supabase fetch failed, fallback localStorage:", err);
          }
        }

        // 2. Fallback: load từ localStorage
        const keys = [
          "mimin_gia_cong_taskStates",   // GiaCongStore (data.taskStates)
          "mimin_doi_soat_v1",            // DoiSoatStore (array)
          "mimin_hoan_thien_v1",          // HoanThienStore (array)
          "mimin_qc_v1",                  // QCStore (array)
          "mimin_khsx_v1",                // KHSXStore (array)
          "mimin_phan_cong_v1",           // PhanCongStore (array)
          "mimin_lenh_cat_v2",            // LenhCatStore (array)
          "mimin_kho_vai_v2",             // KhoStore (array)
        ];
        for (const key of keys) {
          try {
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) continue;

            for (const row of parsed) {
              if (!row) continue;
              // LenhCat không phải workflow - skip
              if (row.loaiLenh || row.maSP) continue;
              // Phải có nguoiNhan hoặc nguoiPhuTrach (phan_cong) hoặc nguoiThucHienMa (doi_soat)
              const maNV = row.nguoiNhan || row.nguoiPhuTrach?.ten || row.nguoiPhuTrach || row.nguoiThucHienMa;
              if (!maNV) continue;

              // Convert sang format WorkflowRow
              const w: WorkflowRow = {
                id: row.id || `local-${Math.random()}`,
                nguoiNhan: maNV,
                ngayHoanThanh: row.ngayHoanThanh || row.ngayNhan || row.ngayHT || row.ngayKiem,
                ngayGiao: row.ngayGiao || row.ngayBD,
                soLuongGiao: row.soLuongGiao || row.soLuongNhan || 0,
                soLuongDat: row.soLuongDat || row.soLuongKiem || 0,
                soLuongLoi: row.soLuongLoi || 0,
              };
              allRows.push(w);
            }
          } catch {}
        }

        if (!cancelled) {
          setAllPhieu(allRows);
          setSource(allRows.length > 0 ? "localStorage" : "empty");
        }
      } catch (err) {
        console.error("[useBangLuongData] Error:", err);
        if (!cancelled) setAllPhieu([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (bcBaoCao) bcBaoCao.close();
      if (bcThuChi) bcThuChi.close();
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_thu_chi_updated", handleThuChiUpdate);
        window.removeEventListener("storage", handleThuChiUpdate);
        window.removeEventListener("focus", handleVisibilityOrFocus);
        document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
        window.removeEventListener("mimin_cham_cong_updated", handleChamCongUpdate);
      }
    };
  }, [thang, nam, chamCongVersion]);

  // Tính bảng lương (kết hợp dữ liệu chấm công chuẩn 28 ngày, báo cáo sản lượng ngày & khấu trừ tạm ứng từ Thu Chi nội bộ)
  const bangLuong = useMemo(
    () =>
      tinhBangLuongThang(
        thang,
        nam,
        allPhieu,
        employees.length > 0 ? employees : undefined,
        chamCongRecords,
        danhSachThuChi,
        baoCaoRecords
      ),
    [thang, nam, allPhieu, employees, chamCongRecords, danhSachThuChi, baoCaoRecords]
  );
  const tongKet = useMemo(() => tongKetBangLuong(bangLuong), [bangLuong]);

  return {
    bangLuong,
    tongKet,
    loading,
    tamUngLoading,
    allPhieuCount: allPhieu.length,
    source,
    danhSachThuChi,
    employees,
    historyChamCongRecords,
  };
}
