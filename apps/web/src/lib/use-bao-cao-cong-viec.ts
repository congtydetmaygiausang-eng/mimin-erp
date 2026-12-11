"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { useSupabaseRealtime } from "@/lib/supabase/sync-helper";
import {
  BAO_CAO_PENDING_STORAGE_KEY,
  BAO_CAO_STORAGE_KEY,
  DEFAULT_DINH_MUC_KHAU,
  DINH_MUC_KHAU_FALLBACK_DOC_ID,
  DINH_MUC_KHAU_STORAGE_KEY,
  KHAU_BAO_CAO_DEFS,
  mergeDinhMucKhau,
  normalizeBaoCaoFromDB,
  normalizeEmpCode,
  serializeBaoCaoChiTietToDB,
  type BaoCaoCongViecRecord,
  type BaoCaoDraftItem,
  type DinhMucKhauMap,
  type TrangThaiDuyetBaoCao,
  sanitizeReportDrafts,
} from "./bao-cao-cong-viec-utils";

const BAO_CAO_BROADCAST_CHANNEL = "mimin_bao_cao_cong_viec_sync_v1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function loadLocalReports(): BaoCaoCongViecRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(BAO_CAO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((row) => normalizeBaoCaoFromDB(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

function saveLocalReports(rows: BaoCaoCongViecRecord[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BAO_CAO_STORAGE_KEY, JSON.stringify(rows));
  } catch {}
}

function loadPendingReportsMap(): Record<string, BaoCaoCongViecRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(BAO_CAO_PENDING_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, BaoCaoCongViecRecord> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === "object") {
        out[k] = normalizeBaoCaoFromDB(v as Record<string, unknown>);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function savePendingReportsMap(map: Record<string, BaoCaoCongViecRecord>) {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(BAO_CAO_PENDING_STORAGE_KEY);
    } else {
      localStorage.setItem(BAO_CAO_PENDING_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {}
}

function loadLocalQuotas(): DinhMucKhauMap {
  if (typeof window === "undefined") return { ...DEFAULT_DINH_MUC_KHAU };
  try {
    const raw = localStorage.getItem(DINH_MUC_KHAU_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DINH_MUC_KHAU };
    return mergeDinhMucKhau(DEFAULT_DINH_MUC_KHAU, JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_DINH_MUC_KHAU };
  }
}

function saveLocalQuotas(quotas: DinhMucKhauMap) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DINH_MUC_KHAU_STORAGE_KEY, JSON.stringify(quotas));
  } catch {}
}

function mergeReportLists(
  remote: BaoCaoCongViecRecord[],
  pending: BaoCaoCongViecRecord[]
): BaoCaoCongViecRecord[] {
  const byId = new Map<string, BaoCaoCongViecRecord>();
  for (const r of remote) {
    if (r.id) byId.set(r.id, r);
  }
  for (const p of pending) {
    if (p.id) byId.set(p.id, p);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const dayCmp = b.ngay.localeCompare(a.ngay);
    if (dayCmp !== 0) return dayCmp;
    return String(b.updatedAt || b.createdAt || "").localeCompare(
      String(a.updatedAt || a.createdAt || "")
    );
  });
}

function toSupabaseBaoCaoRow(rec: BaoCaoCongViecRecord) {
  return {
    id: rec.id,
    ma_nv: rec.maNV,
    ho_ten: rec.hoTen,
    bo_phan: rec.boPhan,
    ngay: rec.ngay,
    cham_cong_id: rec.chamCongId ?? null,
    khau: rec.khau,
    lenh_cat_id: rec.lenhCatId ?? null,
    ma_sp: rec.maSP ?? null,
    mau_sac: rec.mauSac || "",
    chi_tiet: serializeBaoCaoChiTietToDB(rec),
    san_luong: Math.max(0, Math.round(Number(rec.sanLuong) || 0)),
    san_luong_loi: Math.max(0, Math.round(Number(rec.sanLuongLoi) || 0)),
    so_gio_lam: Math.max(0, Math.round((Number(rec.soGioLam) || 0) * 100) / 100),
    dinh_muc_ngay: Math.max(0, Math.round(Number(rec.dinhMucNgay) || 0)),
    ghi_chu: rec.ghiChu || "",
    trang_thai_duyet: rec.trangThaiDuyet || "da_gui",
    auth_user_id: rec.authUserId && UUID_RE.test(rec.authUserId) ? rec.authUserId : null,
    updated_by: rec.updatedBy || "",
    updated_at: rec.updatedAt || new Date().toISOString(),
  };
}

function broadcastWorkReportEvent(event: "reports_updated" | "quotas_updated") {
  if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
    try {
      const bc = new BroadcastChannel(BAO_CAO_BROADCAST_CHANNEL);
      bc.postMessage({ type: event, ts: Date.now() });
      bc.close();
    } catch {}
  }
  if (isSupabaseEnabled && supabase) {
    try {
      const ch = supabase.channel(BAO_CAO_BROADCAST_CHANNEL);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void ch
            .send({ type: "broadcast", event, payload: { ts: Date.now() } })
            .finally(() => void supabase?.removeChannel(ch));
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          void supabase?.removeChannel(ch);
        }
      });
    } catch {}
  }
}

export function useBaoCaoCongViec() {
  const [reports, setReports] = useState<BaoCaoCongViecRecord[]>(() =>
    mergeReportLists(loadLocalReports(), Object.values(loadPendingReportsMap()))
  );
  const [quotas, setQuotas] = useState<DinhMucKhauMap>(() => loadLocalQuotas());
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<"local" | "supabase">("local");
  const [pendingCount, setPendingCount] = useState<number>(
    () => Object.keys(loadPendingReportsMap()).length
  );

  const flushPending = useCallback(async () => {
    if (!isSupabaseEnabled || !supabase) return 0;
    const pendingMap = loadPendingReportsMap();
    const entries = Object.entries(pendingMap);
    if (entries.length === 0) {
      setPendingCount(0);
      return 0;
    }

    const nextPending: Record<string, BaoCaoCongViecRecord> = { ...pendingMap };
    for (const [id, rec] of entries) {
      const { error } = await supabase
        .from("bao_cao_cong_viec")
        .upsert(toSupabaseBaoCaoRow(rec), { onConflict: "id" });
      if (!error) {
        delete nextPending[id];
      }
    }
    savePendingReportsMap(nextPending);
    setPendingCount(Object.keys(nextPending).length);
    return entries.length - Object.keys(nextPending).length;
  }, []);

  const fetchAll = useCallback(async () => {
    if (!isSupabaseEnabled || !supabase) {
      setLoading(false);
      return;
    }

    try {
      const [reportsRes, quotasRes, fallbackQuotaRes] = await Promise.all([
        supabase
          .from("bao_cao_cong_viec")
          .select("*")
          .order("ngay", { ascending: false })
          .order("updated_at", { ascending: false }),
        supabase
          .from("cau_hinh_dinh_muc_khau")
          .select("khau, dinh_muc_ngay"),
        supabase
          .from("mau_chi_phi")
          .select("chi_phi")
          .eq("id", DINH_MUC_KHAU_FALLBACK_DOC_ID)
          .maybeSingle(),
      ]);

      if (!reportsRes.error && Array.isArray(reportsRes.data)) {
        const remote = reportsRes.data.map((r) =>
          normalizeBaoCaoFromDB(r as Record<string, unknown>)
        );
        const merged = mergeReportLists(remote, Object.values(loadPendingReportsMap()));
        setReports(merged);
        saveLocalReports(merged);
        setSource("supabase");
        if (Object.keys(loadPendingReportsMap()).length > 0) {
          void flushPending();
        }
      }

      const fallbackTargets =
        fallbackQuotaRes.data &&
        typeof fallbackQuotaRes.data.chi_phi === "object" &&
        fallbackQuotaRes.data.chi_phi
          ? ((fallbackQuotaRes.data.chi_phi as { quotas?: Record<string, unknown> }).quotas ?? null)
          : null;

      let primaryTargets: Record<string, unknown> | null = null;
      if (!quotasRes.error && Array.isArray(quotasRes.data) && quotasRes.data.length > 0) {
        primaryTargets = {};
        for (const row of quotasRes.data as Array<{ khau?: string; dinh_muc_ngay?: number }>) {
          if (row.khau) primaryTargets[row.khau] = row.dinh_muc_ngay;
        }
      }

      if (primaryTargets || fallbackTargets) {
        const mergedQuotas = mergeDinhMucKhau(
          DEFAULT_DINH_MUC_KHAU,
          loadLocalQuotas(),
          fallbackTargets,
          primaryTargets
        );
        setQuotas(mergedQuotas);
        saveLocalQuotas(mergedQuotas);
      }
    } catch (err) {
      console.warn("[bao-cao-cong-viec] fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, [flushPending]);

  useEffect(() => {
    void fetchAll();

    const handleOnline = () => { void flushPending(); };
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
    }

    let bc: BroadcastChannel | null = null;
    if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel(BAO_CAO_BROADCAST_CHANNEL);
        bc.onmessage = () => { void fetchAll(); };
      } catch {}
    }

    let subChannel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (isSupabaseEnabled && supabase) {
      subChannel = supabase
        .channel(`${BAO_CAO_BROADCAST_CHANNEL}_rx`)
        .on("broadcast", { event: "reports_updated" }, () => { void fetchAll(); })
        .on("broadcast", { event: "quotas_updated" }, () => { void fetchAll(); })
        .subscribe();
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
      }
      if (bc) bc.close();
      if (subChannel && supabase) void supabase.removeChannel(subChannel);
    };
  }, [fetchAll, flushPending]);

  useSupabaseRealtime<BaoCaoCongViecRecord>("bao_cao_cong_viec", setReports, {
    mapIn: (row: unknown) => normalizeBaoCaoFromDB(row as Record<string, unknown>),
    primaryKey: "id",
    localStorageKey: BAO_CAO_STORAGE_KEY,
  });

  /**
   * Lưu bộ báo cáo công việc trong ngày cho 1 nhân sự (hỗ trợ 1 hoặc nhiều khâu).
   * Nếu nhân sự sửa lại báo cáo của ngày hôm đó (replaceForDay = true), các dòng cũ
   * bị gỡ khỏi form sẽ được xóa đồng bộ cả trên Supabase.
   */
  const saveEmployeeDayReports = useCallback(
    async (params: {
      employee: { maNV: string; hoTen: string; boPhan: string };
      ngay: string;
      drafts: BaoCaoDraftItem[];
      chamCongId?: string;
      updatedBy?: string;
      authUserId?: string;
      isAdmin?: boolean;
      replaceForDay?: boolean;
    }): Promise<{ ok: boolean; synced: boolean; savedCount: number; error?: string }> => {
      const {
        employee,
        ngay,
        drafts,
        chamCongId,
        updatedBy,
        authUserId,
        isAdmin = false,
        replaceForDay = false,
      } = params;
      const { valid, errors } = sanitizeReportDrafts(drafts);
      if (errors.length > 0) {
        return { ok: false, synced: false, savedCount: 0, error: errors[0] };
      }
      if (valid.length === 0) {
        return { ok: false, synced: false, savedCount: 0, error: "Chưa có dòng báo cáo hợp lệ nào." };
      }

      const nowIso = new Date().toISOString();
      const normEmp = normalizeEmpCode(employee.maNV);
      const existingById = new Map(reports.map((r) => [r.id, r]));

      if (!isAdmin) {
        const lockedItem = valid.find(
          (item) => item.id && existingById.get(item.id)?.trangThaiDuyet === "da_duyet"
        );
        if (lockedItem) {
          return {
            ok: false,
            synced: false,
            savedCount: 0,
            error: "Báo cáo này đã được Admin duyệt chốt, không thể chỉnh sửa.",
          };
        }
      }

      const newRecords: BaoCaoCongViecRecord[] = valid.map((item, idx) => {
        const existingRec = item.id ? existingById.get(item.id) : undefined;
        return {
          id:
            item.id ||
            `BCCV-${normEmp || employee.maNV}-${ngay}-${item.khau}-${Date.now()}-${idx}`,
          maNV: employee.maNV,
          hoTen: employee.hoTen,
          boPhan: employee.boPhan,
          ngay,
          chamCongId,
          khau: item.khau,
          nhomCongViec: item.nhomCongViec,
          lenhCatId: item.lenhCatId,
          maSP: item.maSP,
          maHangList: item.maHangList,
          tenCongViec: item.tenCongViec,
          catDetail: item.catDetail,
          khuyNutDetail: item.khuyNutDetail,
          mauSac: item.mauSac,
          chiTiet: item.chiTiet,
          lamChungNhom: item.lamChungNhom,
          dongDoiCungLam: item.dongDoiCungLam,
          nhomBanId: item.nhomBanId,
          hinhAnh: item.hinhAnh,
          sanLuong: item.sanLuong,
          sanLuongLoi: item.sanLuongLoi,
          soGioLam: item.soGioLam,
          dinhMucNgay: Number(quotas[item.khau]) || 0,
          ghiChu: item.ghiChu,
          trangThaiDuyet: existingRec?.trangThaiDuyet || "da_gui",
          authUserId: authUserId || existingRec?.authUserId,
          updatedBy: updatedBy || employee.hoTen,
          createdAt: existingRec?.createdAt || nowIso,
          updatedAt: nowIso,
        };
      });

      const keepIds = new Set(newRecords.map((r) => r.id));
      const existingSameEmpDay = reports.filter(
        (r) => r.ngay === ngay && normalizeEmpCode(r.maNV) === normEmp
      );
      const removedIds = replaceForDay
        ? existingSameEmpDay.map((r) => r.id).filter((id) => !keepIds.has(id))
        : [];

      // Optimistic state + local cache
      setReports((current) => {
        const filtered = replaceForDay
          ? current.filter(
              (r) => !(r.ngay === ngay && normalizeEmpCode(r.maNV) === normEmp && !keepIds.has(r.id))
            )
          : current;
        const next = mergeReportLists(filtered, newRecords);
        saveLocalReports(next);
        return next;
      });

      if (!isSupabaseEnabled || !supabase) {
        return { ok: true, synced: false, savedCount: newRecords.length };
      }

      try {
        if (removedIds.length > 0) {
          await supabase.from("bao_cao_cong_viec").delete().in("id", removedIds);
        }
        const { error } = await supabase
          .from("bao_cao_cong_viec")
          .upsert(newRecords.map(toSupabaseBaoCaoRow), { onConflict: "id" });

        if (error) {
          const pendingMap = loadPendingReportsMap();
          for (const rec of newRecords) pendingMap[rec.id] = rec;
          savePendingReportsMap(pendingMap);
          setPendingCount(Object.keys(pendingMap).length);
          return {
            ok: true,
            synced: false,
            savedCount: newRecords.length,
            error: error.message,
          };
        }

        const pendingMap = loadPendingReportsMap();
        for (const rec of newRecords) delete pendingMap[rec.id];
        for (const id of removedIds) delete pendingMap[id];
        savePendingReportsMap(pendingMap);
        setPendingCount(Object.keys(pendingMap).length);
        setSource("supabase");
        broadcastWorkReportEvent("reports_updated");
        return { ok: true, synced: true, savedCount: newRecords.length };
      } catch (err) {
        const pendingMap = loadPendingReportsMap();
        for (const rec of newRecords) pendingMap[rec.id] = rec;
        savePendingReportsMap(pendingMap);
        setPendingCount(Object.keys(pendingMap).length);
        return {
          ok: true,
          synced: false,
          savedCount: newRecords.length,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    [quotas, reports]
  );

  const deleteReport = useCallback(async (id: string): Promise<boolean> => {
    setReports((current) => {
      const next = current.filter((r) => r.id !== id);
      saveLocalReports(next);
      return next;
    });
    const pendingMap = loadPendingReportsMap();
    if (id in pendingMap) {
      delete pendingMap[id];
      savePendingReportsMap(pendingMap);
      setPendingCount(Object.keys(pendingMap).length);
    }

    if (isSupabaseEnabled && supabase) {
      const { error } = await supabase.from("bao_cao_cong_viec").delete().eq("id", id);
      if (error) {
        console.warn("[bao-cao-cong-viec] delete error:", error.message);
        return false;
      }
      broadcastWorkReportEvent("reports_updated");
    }
    return true;
  }, []);

  const updateReportApproval = useCallback(
    async (
      ids: string[],
      trangThaiDuyet: TrangThaiDuyetBaoCao,
      updatedBy = ""
    ): Promise<{ ok: boolean; synced: boolean; error?: string }> => {
      const targetIds = Array.from(new Set(ids.filter(Boolean)));
      if (targetIds.length === 0) return { ok: true, synced: true };
      const idSet = new Set(targetIds);
      const nowIso = new Date().toISOString();

      let updatedRecords: BaoCaoCongViecRecord[] = [];
      setReports((current) => {
        const next = current.map((r) => {
          if (!idSet.has(r.id)) return r;
          const rec: BaoCaoCongViecRecord = {
            ...r,
            trangThaiDuyet,
            updatedBy: updatedBy || r.updatedBy,
            updatedAt: nowIso,
          };
          updatedRecords.push(rec);
          return rec;
        });
        saveLocalReports(next);
        return next;
      });

      if (!isSupabaseEnabled || !supabase) {
        return { ok: true, synced: false };
      }

      try {
        const { error } = await supabase
          .from("bao_cao_cong_viec")
          .update({
            trang_thai_duyet: trangThaiDuyet,
            ...(updatedBy ? { updated_by: updatedBy } : {}),
            updated_at: nowIso,
          })
          .in("id", targetIds);

        if (error) {
          const pendingMap = loadPendingReportsMap();
          for (const rec of updatedRecords) pendingMap[rec.id] = rec;
          savePendingReportsMap(pendingMap);
          setPendingCount(Object.keys(pendingMap).length);
          return { ok: true, synced: false, error: error.message };
        }

        setSource("supabase");
        broadcastWorkReportEvent("reports_updated");
        return { ok: true, synced: true };
      } catch (err) {
        return {
          ok: true,
          synced: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    []
  );

  const saveQuotas = useCallback(
    async (
      nextQuotas: DinhMucKhauMap,
      updatedBy = ""
    ): Promise<{ ok: boolean; synced: boolean; error?: string }> => {
      const cleanQuotas = mergeDinhMucKhau(DEFAULT_DINH_MUC_KHAU, nextQuotas);
      setQuotas(cleanQuotas);
      saveLocalQuotas(cleanQuotas);

      if (!isSupabaseEnabled || !supabase) {
        return { ok: true, synced: false };
      }

      const nowIso = new Date().toISOString();
      const rows = KHAU_BAO_CAO_DEFS.map((def) => ({
        khau: def.key,
        dinh_muc_ngay: cleanQuotas[def.key],
        updated_by: updatedBy,
        updated_at: nowIso,
      }));

      try {
        const [{ error: primaryErr }, { error: fallbackErr }] = await Promise.all([
          supabase.from("cau_hinh_dinh_muc_khau").upsert(rows, { onConflict: "khau" }),
          supabase.from("mau_chi_phi").upsert(
            {
              id: DINH_MUC_KHAU_FALLBACK_DOC_ID,
              ten: "Cấu hình định mức sản lượng ngày/người theo khâu",
              chi_phi: { quotas: cleanQuotas, updatedAt: nowIso },
            },
            { onConflict: "id" }
          ),
        ]);

        if (primaryErr && fallbackErr) {
          return { ok: false, synced: false, error: primaryErr.message };
        }
        broadcastWorkReportEvent("quotas_updated");
        return { ok: true, synced: true };
      } catch (err) {
        return {
          ok: false,
          synced: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    []
  );

  return {
    reports,
    quotas,
    loading,
    source,
    pendingCount,
    saveEmployeeDayReports,
    updateReportApproval,
    deleteReport,
    saveQuotas,
    flushPending,
    refresh: fetchAll,
  };
}
