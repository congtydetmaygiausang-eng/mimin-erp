import { NextResponse } from "next/server";
import { supabaseAdmin, supabaseRead } from "@/lib/supabase/admin";

export interface AgentMetricsItem {
  agent_id: string;
  calls_today: number;
  avg_latency_ms: number;
  cost_today_usd: number;
  pending_tasks: number;
}

export async function GET() {
  try {
    const db = supabaseAdmin || supabaseRead;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayIso = startOfToday.toISOString();

    const [logsRes, tasksRes] = await Promise.all([
      db
        .from("agent_usage_logs")
        .select("agent_id, latency_ms, estimated_cost_usd, created_at")
        .gte("created_at", todayIso),
      db
        .from("agent_tasks")
        .select("agent_id, trang_thai")
        .eq("trang_thai", "pending"),
    ]);

    const map: Record<
      string,
      { calls: number; latencySum: number; costSum: number; pendingTasks: number }
    > = {};

    const ensure = (id: string) => {
      if (!map[id]) map[id] = { calls: 0, latencySum: 0, costSum: 0, pendingTasks: 0 };
      return map[id];
    };

    if (!logsRes.error && Array.isArray(logsRes.data)) {
      for (const row of logsRes.data as Array<Record<string, unknown>>) {
        const id = String(row.agent_id || "").trim();
        if (!id) continue;
        const entry = ensure(id);
        entry.calls += 1;
        entry.latencySum += Number(row.latency_ms || 0);
        entry.costSum += Number(row.estimated_cost_usd || 0);
      }
    }

    if (!tasksRes.error && Array.isArray(tasksRes.data)) {
      for (const row of tasksRes.data as Array<Record<string, unknown>>) {
        const id = String(row.agent_id || "").trim();
        if (!id) continue;
        const entry = ensure(id);
        entry.pendingTasks += 1;
      }
    }

    const metrics: Record<string, AgentMetricsItem> = {};
    for (const [id, v] of Object.entries(map)) {
      metrics[id] = {
        agent_id: id,
        calls_today: v.calls,
        avg_latency_ms: v.calls > 0 ? Math.round(v.latencySum / v.calls) : 0,
        cost_today_usd: Number(v.costSum.toFixed(6)),
        pending_tasks: v.pendingTasks,
      };
    }

    return NextResponse.json({ ok: true, metrics });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi tải metrics" },
      { status: 500 }
    );
  }
}
