import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import {
  isInternalConfigDocId,
  mergeSanLuongTargetMaps,
  parseSanLuongTargetInput,
  SAN_LUONG_FALLBACK_DOC_ID,
  SAN_LUONG_TARGET_STORAGE_KEY,
} from "./san-luong-targets-utils";

export {
  isInternalConfigDocId,
  mergeSanLuongTargetMaps,
  parseSanLuongTargetInput,
  SAN_LUONG_FALLBACK_DOC_ID,
  SAN_LUONG_TARGET_STORAGE_KEY,
};

const SAN_LUONG_BROADCAST_CHANNEL = "mimin_san_luong_targets_sync_v1";

export type SanLuongTargetBackend =
  | "san_luong_toi_thieu_gia_cong"
  | "mau_chi_phi"
  | "local";

export function readLocalSanLuongTargets(defaults: Record<string, number>): Record<string, number> {
  if (typeof window === "undefined") return { ...defaults };
  try {
    const raw = localStorage.getItem(SAN_LUONG_TARGET_STORAGE_KEY);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return mergeSanLuongTargetMaps(defaults, parsed, null);
  } catch {
    return { ...defaults };
  }
}

export function writeLocalSanLuongTargets(targets: Record<string, number>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SAN_LUONG_TARGET_STORAGE_KEY, JSON.stringify(targets));
  } catch {}
}

function isMissingRelationError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

async function readFallbackTargetsDoc(): Promise<Record<string, number>> {
  if (!isSupabaseEnabled || !supabase) return {};
  const { data, error } = await supabase
    .from("mau_chi_phi")
    .select("chi_phi")
    .eq("id", SAN_LUONG_FALLBACK_DOC_ID)
    .maybeSingle();
  if (error || !data || !data.chi_phi || typeof data.chi_phi !== "object") {
    return {};
  }
  const rawTargets = (data.chi_phi as { targets?: unknown }).targets;
  return mergeSanLuongTargetMaps({}, null, (rawTargets as Record<string, unknown>) || null);
}

export async function loadSanLuongTargetsFromSupabase(
  defaults: Record<string, number>
): Promise<{
  targets: Record<string, number>;
  backend: SanLuongTargetBackend;
}> {
  const localTargets = readLocalSanLuongTargets(defaults);
  if (!isSupabaseEnabled || !supabase) {
    return { targets: localTargets, backend: "local" };
  }

  try {
    const [primaryRes, fallbackOverrides] = await Promise.all([
      supabase
        .from("san_luong_toi_thieu_gia_cong")
        .select("ma_doi_tac, san_luong_toi_thieu"),
      readFallbackTargetsDoc().catch(() => ({} as Record<string, number>)),
    ]);

    if (!primaryRes.error && Array.isArray(primaryRes.data)) {
      const primaryOverrides: Record<string, number> = {};
      for (const row of primaryRes.data as Array<{ ma_doi_tac?: string; san_luong_toi_thieu?: number }>) {
        if (row.ma_doi_tac && typeof row.san_luong_toi_thieu === "number") {
          primaryOverrides[row.ma_doi_tac] = row.san_luong_toi_thieu;
        }
      }
      const merged = mergeSanLuongTargetMaps(defaults, fallbackOverrides, primaryOverrides);
      writeLocalSanLuongTargets(merged);
      return { targets: merged, backend: "san_luong_toi_thieu_gia_cong" };
    }

    if (primaryRes.error && !isMissingRelationError(primaryRes.error)) {
      console.warn("[SanLuongTargets] Đọc san_luong_toi_thieu_gia_cong lỗi:", primaryRes.error.message);
    }

    const merged = mergeSanLuongTargetMaps(defaults, localTargets, fallbackOverrides);
    writeLocalSanLuongTargets(merged);
    return { targets: merged, backend: "mau_chi_phi" };
  } catch (err) {
    console.warn("[SanLuongTargets] Không tải được chỉ tiêu từ Supabase:", err);
    return { targets: localTargets, backend: "local" };
  }
}

export function broadcastSanLuongTargetsChanged(ma: string, value: number, senderId: string): void {
  if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
    try {
      const bc = new BroadcastChannel(SAN_LUONG_BROADCAST_CHANNEL);
      bc.postMessage({ type: "target_updated", ma, value, senderId, ts: Date.now() });
      bc.close();
    } catch {}
  }
  if (isSupabaseEnabled && supabase) {
    try {
      const ch = supabase.channel(SAN_LUONG_BROADCAST_CHANNEL);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void ch
            .send({
              type: "broadcast",
              event: "target_updated",
              payload: { ma, value, senderId, ts: Date.now() },
            })
            .finally(() => {
              void supabase?.removeChannel(ch);
            });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          void supabase?.removeChannel(ch);
        }
      });
    } catch {}
  }
}

export async function saveSanLuongTargetToSupabase(params: {
  ma: string;
  value: number;
  currentTargets: Record<string, number>;
  defaults: Record<string, number>;
  updatedBy?: string;
  senderId?: string;
}): Promise<{ targets: Record<string, number>; backend: SanLuongTargetBackend }> {
  const { ma, value, currentTargets, defaults, updatedBy = "", senderId = "" } = params;
  const parsed = parseSanLuongTargetInput(value);
  if (!ma || parsed === null) {
    throw new Error("Số lượng tối thiểu không hợp lệ.");
  }

  if (!isSupabaseEnabled || !supabase) {
    const nextLocal = { ...currentTargets, [ma]: parsed };
    writeLocalSanLuongTargets(nextLocal);
    return { targets: nextLocal, backend: "local" };
  }

  let backend: SanLuongTargetBackend = "mau_chi_phi";
  let primarySaved = false;

  const { data: primaryData, error: primaryError } = await supabase
    .from("san_luong_toi_thieu_gia_cong")
    .upsert(
      {
        ma_doi_tac: ma,
        san_luong_toi_thieu: parsed,
        updated_by: updatedBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "ma_doi_tac" }
    )
    .select("ma_doi_tac, san_luong_toi_thieu")
    .maybeSingle();

  if (!primaryError && primaryData) {
    backend = "san_luong_toi_thieu_gia_cong";
    primarySaved = true;
  } else if (primaryError && !isMissingRelationError(primaryError)) {
    throw new Error(`Lỗi lưu chỉ tiêu lên Supabase: ${primaryError.message}`);
  }

  // Luôn đồng bộ vào mau_chi_phi doc dự phòng (bảng này đã hoạt động sẵn với anon/authenticated)
  const latestRemoteDoc = await readFallbackTargetsDoc().catch(() => ({}));
  const mergedForSave = mergeSanLuongTargetMaps(
    defaults,
    { ...currentTargets, ...latestRemoteDoc },
    { [ma]: parsed }
  );

  const { data: docData, error: docError } = await supabase
    .from("mau_chi_phi")
    .upsert(
      {
        id: SAN_LUONG_FALLBACK_DOC_ID,
        ten: "Chỉ tiêu sản lượng tối thiểu gia công",
        chi_phi: {
          version: 1,
          updatedAt: new Date().toISOString(),
          updatedBy,
          targets: mergedForSave,
        },
      },
      { onConflict: "id" }
    )
    .select("id")
    .maybeSingle();

  if (docError || !docData) {
    if (!primarySaved) {
      throw new Error(
        docError?.message || "Supabase chưa xác nhận bản ghi chỉ tiêu sản lượng sau khi lưu."
      );
    }
  }

  writeLocalSanLuongTargets(mergedForSave);
  broadcastSanLuongTargetsChanged(ma, parsed, senderId);
  return { targets: mergedForSave, backend };
}

export function subscribeSanLuongTargetsSync(params: {
  senderId: string;
  onRemoteChange: () => void;
}): () => void {
  const { senderId, onRemoteChange } = params;
  let bc: BroadcastChannel | null = null;
  if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(SAN_LUONG_BROADCAST_CHANNEL);
      bc.onmessage = (evt) => {
        if (evt.data?.senderId !== senderId) onRemoteChange();
      };
    } catch {}
  }

  let rtChannel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
  if (isSupabaseEnabled && supabase) {
    rtChannel = supabase
      .channel(`san-luong-targets-rt-${senderId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "san_luong_toi_thieu_gia_cong" },
        () => onRemoteChange()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "mau_chi_phi", filter: `id=eq.${SAN_LUONG_FALLBACK_DOC_ID}` },
        () => onRemoteChange()
      )
      .on("broadcast", { event: "target_updated" }, (msg) => {
        if (msg?.payload?.senderId !== senderId) onRemoteChange();
      })
      .subscribe();
  }

  return () => {
    try { bc?.close(); } catch {}
    if (rtChannel && supabase) {
      void supabase.removeChannel(rtChannel);
    }
  };
}
