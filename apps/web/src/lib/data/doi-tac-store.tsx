"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import {
  supabase,
  isSupabaseEnabled,
  checkSupabase,
  enqueueSupabaseRead,
  markSupabaseFailure,
  recordSupabaseSuccess,
} from "@/lib/supabase/client";
import { DOI_TAC_GIA_CONG, type DoiTacGiaCong } from "@/lib/doi-tac-gia-cong";
import { mergeOutsourcePartners } from "@/lib/assignee-search";
import {
  buildDoiTacWritePayload,
  fromDBDoiTac,
  isMissingColumnSchemaError,
  isOutsourcePartnerDBRow,
  normalizeDBStatus,
  stripExtendedDoiTacColumns,
  type DoiTacDBModel,
  type PartnerExtras,
} from "./doi-tac-utils";

export {
  isOutsourcePartnerDBRow,
  fromDBDoiTac,
  buildDoiTacWritePayload,
  type DoiTacDBModel,
};

const STORAGE_KEY = "mimin_doi_tac_v1";
const DELETED_STORAGE_KEY = "mimin_doi_tac_deleted_v1";
const EXTRAS_STORAGE_KEY = "mimin_doi_tac_extras_v1";

const STATIC_CODE_SET = new Set(DOI_TAC_GIA_CONG.map((d) => d.ma.toUpperCase()));

function readDeletedCache(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DELETED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((c) => String(c || "").trim().toUpperCase()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function writeDeletedCache(codes: Iterable<string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify(Array.from(new Set(codes))));
  } catch {}
}

function readExtrasCache(): Record<string, PartnerExtras> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(EXTRAS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function savePartnerExtras(ui: DoiTacGiaCong) {
  if (typeof window === "undefined") return;
  try {
    const key = ui.ma.trim().toUpperCase();
    const current = readExtrasCache();
    current[key] = {
      avatar: ui.avatar,
      daThanhToan: ui.daThanhToan ?? 0,
      conLai: ui.conLai ?? ((ui.congNo || 0) - (ui.daThanhToan || 0)),
      ngayHopTac: ui.ngayHopTac,
      thoiHanThanhToan: ui.thoiHanThanhToan ?? 30,
      phuongThucTT: ui.phuongThucTT ?? "Chuyển khoản",
    };
    localStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify(current));
  } catch {}
}

function deletePartnerExtras(ma: string) {
  if (typeof window === "undefined") return;
  try {
    const current = readExtrasCache();
    delete current[ma.trim().toUpperCase()];
    localStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify(current));
  } catch {}
}

function writePartnerListCache(items: DoiTacGiaCong[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Quota fallback: drop large inline data-URLs from local cache only; Supabase retains full avatars
    try {
      const compact = items.map((item) =>
        item.avatar && item.avatar.length > 8192 ? { ...item, avatar: "" } : item
      );
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {}
  }
}

type DoiTacContextType = {
  list: DoiTacGiaCong[];
  deletedCodes: string[];
  themDoiTac: (dt: DoiTacGiaCong) => Promise<boolean>;
  suaDoiTac: (dt: DoiTacGiaCong, prevMa?: string) => Promise<boolean>;
  xoaDoiTac: (ma: string) => Promise<boolean>;
  loading: boolean;
};

const Ctx = createContext<DoiTacContextType | null>(null);

export function DoiTacProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<DoiTacGiaCong[]>([]);
  const [deletedCodes, setDeletedCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [authRev, setAuthRev] = useState(0);

  const listRef = useRef<DoiTacGiaCong[]>([]);
  const dbIdByMaRef = useRef<Record<string, string>>({});
  const dbLoaiByMaRef = useRef<Record<string, string>>({});
  const hasExtendedColsRef = useRef(false);
  const fetchSeqRef = useRef(0);
  const mutationSeqRef = useRef(0);

  const commitList = useCallback((next: DoiTacGiaCong[]) => {
    listRef.current = next;
    setList(next);
    writePartnerListCache(next);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onAuthChanged = () => setAuthRev((r) => r + 1);
    window.addEventListener("mimin_auth_changed", onAuthChanged);
    return () => window.removeEventListener("mimin_auth_changed", onAuthChanged);
  }, []);

  useEffect(() => {
    const cachedDeleted = readDeletedCache();
    setDeletedCodes(cachedDeleted);
    const extrasMap = readExtrasCache();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const withExtras = (parsed as DoiTacGiaCong[]).map((item) => {
            const ex = extrasMap[(item.ma || "").toUpperCase()];
            return ex
              ? {
                  ...item,
                  ...ex,
                  conLai: (item.congNo || 0) - (ex.daThanhToan ?? item.daThanhToan ?? 0),
                }
              : item;
          });
          const merged = mergeOutsourcePartners(withExtras, DOI_TAC_GIA_CONG, cachedDeleted);
          listRef.current = merged;
          setList(merged);
        }
      }
    } catch {}
  }, []);

  const fetchSupabase = useCallback(async () => {
    const reqFetchSeq = ++fetchSeqRef.current;
    const reqMutationSeq = mutationSeqRef.current;
    const cachedDeleted = readDeletedCache();
    const extrasMap = readExtrasCache();

    if (!isSupabaseEnabled || !supabase) {
      const base = listRef.current.length > 0 ? listRef.current : DOI_TAC_GIA_CONG;
      const merged = mergeOutsourcePartners(base, DOI_TAC_GIA_CONG, cachedDeleted);
      commitList(merged);
      setLoading(false);
      return;
    }

    try {
      const client = supabase;
      const { data, error } = await enqueueSupabaseRead(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
          const out = await client
            .from("nha_cung_cap")
            .select("*")
            .order("stt", { ascending: true })
            .abortSignal(controller.signal);
          if (!out.error) recordSupabaseSuccess();
          return out;
        } catch (e) {
          markSupabaseFailure();
          throw e;
        } finally {
          clearTimeout(timer);
        }
      });
      if (error) throw error;

      // Discard stale reads superseded by a newer read or a concurrent local mutation
      if (reqFetchSeq !== fetchSeqRef.current || reqMutationSeq !== mutationSeqRef.current) {
        return;
      }

      const allRows = (data || []) as Record<string, any>[];
      const gcRows = allRows.filter(isOutsourcePartnerDBRow);

      if (gcRows.length > 0 && "da_thanh_toan" in gcRows[0]) {
        hasExtendedColsRef.current = true;
      }

      const nextIdMap: Record<string, string> = {};
      const nextLoaiMap: Record<string, string> = {};
      const nextDeleted = new Set<string>(cachedDeleted);
      const activeLive: DoiTacGiaCong[] = [];

      gcRows.forEach((row, idx) => {
        const maKey = String(row.ma_ncc || "").trim().toUpperCase();
        if (!maKey) return;
        if (row.id) nextIdMap[maKey] = String(row.id);
        if (row.loai) nextLoaiMap[maKey] = String(row.loai);

        if (normalizeDBStatus(row.trang_thai) === "da_xoa") {
          nextDeleted.add(maKey);
          return;
        }

        if (nextDeleted.has(maKey) && row.updated_at) {
          nextDeleted.delete(maKey);
        }
        activeLive.push(fromDBDoiTac(row, idx, extrasMap));
      });

      const deletedArr = Array.from(nextDeleted);
      dbIdByMaRef.current = nextIdMap;
      dbLoaiByMaRef.current = nextLoaiMap;
      setDeletedCodes(deletedArr);
      writeDeletedCache(deletedArr);

      const merged = mergeOutsourcePartners(activeLive, DOI_TAC_GIA_CONG, deletedArr);
      commitList(merged);
    } catch (err) {
      console.warn("[DoiTacStore] Không tải được danh sách từ Supabase, dùng cache local:", err);
      if (listRef.current.length === 0) {
        commitList(mergeOutsourcePartners([], DOI_TAC_GIA_CONG, cachedDeleted));
      }
    } finally {
      setLoading(false);
    }
  }, [commitList]);

  useEffect(() => {
    void fetchSupabase();
  }, [fetchSupabase, authRev]);

  useEffect(() => {
    if (!checkSupabase() || !supabase) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleSync = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void fetchSupabase();
      }, 350);
    };

    const channelName = `doi-tac-nha_cung_cap-${authRev}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "nha_cung_cap" },
        (payload) => {
          const newRow = payload.new as { ma_ncc?: string; loai?: string } | undefined;
          const oldRow = payload.old as { ma_ncc?: string; loai?: string } | undefined;
          // Ignore NCC supplier edits unless payload metadata is missing (fallback sync)
          const hasRowInfo = Boolean(newRow?.ma_ncc || oldRow?.ma_ncc);
          if (
            hasRowInfo &&
            !isOutsourcePartnerDBRow(newRow) &&
            !isOutsourcePartnerDBRow(oldRow)
          ) {
            return;
          }
          scheduleSync();
        }
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void supabase?.removeChannel(channel);
    };
  }, [authRev, fetchSupabase]);

  const executeWriteRow = useCallback(
    async (
      payload: DoiTacDBModel,
      options?: { matchId?: string; matchMa?: string }
    ): Promise<Record<string, any> | null> => {
      if (!isSupabaseEnabled || !supabase) return null;

      const writeOnce = async (body: DoiTacDBModel) => {
        if (options?.matchId) {
          const { data, error } = await supabase!
            .from("nha_cung_cap")
            .update(body)
            .eq("id", options.matchId)
            .select("*")
            .maybeSingle();
          return { data, error };
        }
        if (options?.matchMa) {
          const { data, error } = await supabase!
            .from("nha_cung_cap")
            .update(body)
            .eq("ma_ncc", options.matchMa)
            .select("*")
            .maybeSingle();
          return { data, error };
        }
        const { data, error } = await supabase!
          .from("nha_cung_cap")
          .upsert(body, { onConflict: "ma_ncc" })
          .select("*")
          .single();
        return { data, error };
      };

      let result = await writeOnce(payload);
      if (result.error && isMissingColumnSchemaError(result.error)) {
        hasExtendedColsRef.current = false;
        result = await writeOnce(stripExtendedDoiTacColumns(payload));
      }

      if (result.error) {
        console.error("[DoiTacStore] Lỗi ghi Supabase:", result.error.message, result.error.details);
        return null;
      }

      // Fallback upsert if update by id/ma matched 0 rows
      if (!result.data) {
        let upsertRes = await supabase
          .from("nha_cung_cap")
          .upsert(payload, { onConflict: "ma_ncc" })
          .select("*")
          .single();
        if (upsertRes.error && isMissingColumnSchemaError(upsertRes.error)) {
          hasExtendedColsRef.current = false;
          upsertRes = await supabase
            .from("nha_cung_cap")
            .upsert(stripExtendedDoiTacColumns(payload), { onConflict: "ma_ncc" })
            .select("*")
            .single();
        }
        if (upsertRes.error) {
          console.error("[DoiTacStore] Lỗi upsert fallback Supabase:", upsertRes.error.message);
          return null;
        }
        return upsertRes.data;
      }

      return result.data;
    },
    []
  );

  const upsertTombstone = useCallback(
    async (ma: string, partner: DoiTacGiaCong): Promise<boolean> => {
      if (!isSupabaseEnabled || !supabase) return true;
      const upperMa = ma.trim().toUpperCase();
      const tombstonePayload = buildDoiTacWritePayload(
        { ...partner, ma: ma.trim() },
        {
          existingLoai: dbLoaiByMaRef.current[upperMa] || "doi_tac_gia_cong",
          fallbackStt: partner.stt || 999,
          includeExtendedCols: hasExtendedColsRef.current,
          forceStatus: "da_xoa",
        }
      );

      let { error } = await supabase
        .from("nha_cung_cap")
        .upsert(tombstonePayload, { onConflict: "ma_ncc" });
      if (error && isMissingColumnSchemaError(error)) {
        hasExtendedColsRef.current = false;
        const retry = await supabase
          .from("nha_cung_cap")
          .upsert(stripExtendedDoiTacColumns(tombstonePayload), { onConflict: "ma_ncc" });
        error = retry.error;
      }
      if (error) {
        console.error("[DoiTacStore] Lỗi lưu tombstone xóa đối tác:", error.message);
        return false;
      }
      return true;
    },
    []
  );

  const themDoiTac = useCallback(
    async (dt: DoiTacGiaCong) => {
      const cleanMa = (dt.ma || "").trim();
      const upperMa = cleanMa.toUpperCase();
      if (!cleanMa || !(dt.tenDonVi || "").trim()) return false;

      mutationSeqRef.current += 1;

      const currentList = listRef.current;
      const maxStt = currentList.reduce((m, x) => Math.max(m, Number(x.stt) || 0), 0);
      const nextItem: DoiTacGiaCong = {
        ...dt,
        ma: cleanMa,
        stt: Number.isFinite(Number(dt.stt)) && Number(dt.stt) > 0 ? Number(dt.stt) : maxStt + 1,
        loaiDoiTuong: "doi_tac_gia_cong",
        boPhan: dt.boPhan || "Sản xuất",
        chucVu: dt.chucVu || "Đối tác gia công",
      };

      let savedUI = nextItem;
      if (isSupabaseEnabled && supabase) {
        try {
          const dbPayload = buildDoiTacWritePayload(nextItem, {
            fallbackStt: nextItem.stt,
            includeExtendedCols: hasExtendedColsRef.current,
          });
          const savedRow = await executeWriteRow(dbPayload);
          if (!savedRow) return false;
          if (savedRow.id) dbIdByMaRef.current[upperMa] = String(savedRow.id);
          if (savedRow.loai) dbLoaiByMaRef.current[upperMa] = String(savedRow.loai);
          savePartnerExtras(nextItem);
          savedUI = fromDBDoiTac(savedRow, nextItem.stt - 1, readExtrasCache());
        } catch (err) {
          console.error("[DoiTacStore] Exception themDoiTac:", err);
          return false;
        }
      } else {
        savePartnerExtras(nextItem);
      }

      setDeletedCodes((prev) => {
        const next = prev.filter((c) => c !== upperMa);
        writeDeletedCache(next);
        return next;
      });

      const filtered = listRef.current.filter((x) => x.ma.toUpperCase() !== upperMa);
      const sorted = [...filtered, savedUI].sort((a, b) => (a.stt ?? 999) - (b.stt ?? 999));
      commitList(sorted);
      return true;
    },
    [commitList, executeWriteRow]
  );

  const suaDoiTac = useCallback(
    async (dt: DoiTacGiaCong, prevMa?: string) => {
      const cleanMa = (dt.ma || "").trim();
      const targetMa = (prevMa || cleanMa).trim();
      const cleanUpper = cleanMa.toUpperCase();
      const targetUpper = targetMa.toUpperCase();
      if (!cleanMa || !(dt.tenDonVi || "").trim()) return false;

      mutationSeqRef.current += 1;

      const currentList = listRef.current;
      const existingItem = currentList.find((x) => x.ma.toUpperCase() === targetUpper);
      const fallbackStt = existingItem?.stt || currentList.length + 1;
      const updatedItem: DoiTacGiaCong = {
        ...dt,
        ma: cleanMa,
        stt: Number.isFinite(Number(dt.stt)) && Number(dt.stt) > 0 ? Number(dt.stt) : fallbackStt,
      };

      let savedUI = updatedItem;
      if (isSupabaseEnabled && supabase) {
        try {
          const existingLoai =
            dbLoaiByMaRef.current[targetUpper] ||
            dbLoaiByMaRef.current[cleanUpper] ||
            "doi_tac_gia_cong";
          const dbPayload = buildDoiTacWritePayload(updatedItem, {
            existingLoai,
            fallbackStt,
            includeExtendedCols: hasExtendedColsRef.current,
          });

          let knownId = dbIdByMaRef.current[targetUpper];
          if (!knownId && targetUpper !== cleanUpper) {
            const { data: existingDB } = await supabase
              .from("nha_cung_cap")
              .select("id")
              .eq("ma_ncc", targetMa)
              .maybeSingle();
            if (existingDB?.id) knownId = String(existingDB.id);
          }

          const savedRow = await executeWriteRow(
            dbPayload,
            knownId ? { matchId: knownId } : undefined
          );
          if (!savedRow) return false;

          if (targetUpper !== cleanUpper) {
            delete dbIdByMaRef.current[targetUpper];
            delete dbLoaiByMaRef.current[targetUpper];
            deletePartnerExtras(targetMa);

            // Prevent renamed built-in static code from resurrecting on refresh
            if (STATIC_CODE_SET.has(targetUpper) && existingItem) {
              await upsertTombstone(targetMa, existingItem);
            }
          }

          if (savedRow.id) dbIdByMaRef.current[cleanUpper] = String(savedRow.id);
          if (savedRow.loai) dbLoaiByMaRef.current[cleanUpper] = String(savedRow.loai);

          savePartnerExtras(updatedItem);
          savedUI = fromDBDoiTac(savedRow, (updatedItem.stt || 1) - 1, readExtrasCache());
        } catch (err) {
          console.error("[DoiTacStore] Exception suaDoiTac:", err);
          return false;
        }
      } else {
        if (targetUpper !== cleanUpper) deletePartnerExtras(targetMa);
        savePartnerExtras(updatedItem);
      }

      setDeletedCodes((prev) => {
        let next = prev.filter((c) => c !== cleanUpper);
        if (targetUpper !== cleanUpper && STATIC_CODE_SET.has(targetUpper)) {
          next = Array.from(new Set([...next, targetUpper]));
        }
        writeDeletedCache(next);
        return next;
      });

      const base = listRef.current.filter(
        (x) => x.ma.toUpperCase() !== targetUpper && x.ma.toUpperCase() !== cleanUpper
      );
      const sorted = [...base, savedUI].sort((a, b) => (a.stt ?? 999) - (b.stt ?? 999));
      commitList(sorted);
      return true;
    },
    [commitList, executeWriteRow, upsertTombstone]
  );

  const xoaDoiTac = useCallback(
    async (ma: string) => {
      const cleanMa = (ma || "").trim();
      const upperMa = cleanMa.toUpperCase();
      if (!cleanMa) return false;

      mutationSeqRef.current += 1;

      const targetItem =
        listRef.current.find((x) => x.ma.toUpperCase() === upperMa) ||
        DOI_TAC_GIA_CONG.find((x) => x.ma.toUpperCase() === upperMa);

      const isStaticPartner = STATIC_CODE_SET.has(upperMa);

      if (isSupabaseEnabled && supabase) {
        try {
          if (isStaticPartner && targetItem) {
            const ok = await upsertTombstone(cleanMa, targetItem);
            if (!ok) return false;
          } else {
            const knownId = dbIdByMaRef.current[upperMa];
            const { error } = knownId
              ? await supabase.from("nha_cung_cap").delete().eq("id", knownId)
              : await supabase.from("nha_cung_cap").delete().ilike("ma_ncc", cleanMa);

            if (error) {
              if (
                targetItem &&
                (error.code === "23503" || error.message.toLowerCase().includes("foreign key"))
              ) {
                const ok = await upsertTombstone(cleanMa, targetItem);
                if (!ok) return false;
              } else {
                console.error("[DoiTacStore] Lỗi xóa đối tác trên Supabase:", error.message);
                return false;
              }
            }
          }
        } catch (err) {
          console.error("[DoiTacStore] Exception xoaDoiTac:", err);
          return false;
        }
      }

      delete dbIdByMaRef.current[upperMa];
      delete dbLoaiByMaRef.current[upperMa];
      deletePartnerExtras(cleanMa);

      setDeletedCodes((prev) => {
        const next = Array.from(new Set([...prev, upperMa]));
        writeDeletedCache(next);
        return next;
      });
      commitList(listRef.current.filter((x) => x.ma.toUpperCase() !== upperMa));
      return true;
    },
    [commitList, upsertTombstone]
  );

  return (
    <Ctx.Provider value={{ list, deletedCodes, themDoiTac, suaDoiTac, xoaDoiTac, loading }}>
      {children}
    </Ctx.Provider>
  );
}

export function useDoiTac() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDoiTac must be used within DoiTacProvider");
  return ctx;
}
