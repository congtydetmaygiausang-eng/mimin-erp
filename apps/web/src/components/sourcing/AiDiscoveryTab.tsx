"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Bookmark,
  Bot,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Compass,
  ExternalLink,
  Factory,
  Filter,
  Globe2,
  Hash,
  Layers,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ROLE_LABELS, type ProductionPartnerRole } from "@/lib/production-network";
import {
  approveDiscoveryCandidate,
  directCandidateSaveKey,
  isDirectCandidateSaved,
  loadDiscoveryCandidates,
  saveDirectSearchCandidates,
  setDiscoveryStatus,
  type DirectSearchCandidate,
  type DiscoveryCandidate,
} from "@/lib/production-discovery";
import { ensureCompanyProfileFromSearch } from "@/lib/production-company-profile";
import { supabase } from "@/lib/supabase/client";
import { MANG_LUOI_DANH_MUC } from "@/lib/data/mang-luoi-danh-muc";
import { SupplierResultCard } from "@/components/sourcing/SupplierResultCard";
import { runCompanyReaderShadow } from "@/lib/company-reader-shadow";
import { buildAgentChatMessages } from "@/lib/sourcing/agent-chat-contract";
import { runAgentConversationTurn } from "@/lib/sourcing/agent-client";
import { normalizeAgentSearchPayload } from "@/lib/sourcing/gate4-agent-company-contract";
import { parseFacebookGroupPosts } from "@/lib/sourcing/sourcing-quality";

// ============ Markdown Renderer cho AI Agent ============
export function SimpleMarkdown({ content }: { content: string }) {
  const parseLine = (line: string, index: number) => {
    const html = line
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(
        /\[([^\]]+)\]\(([^)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-teal-700 underline hover:text-teal-900">$1</a>',
      );

    if (html.startsWith("- ") || html.startsWith("* ")) {
      return <li key={index} dangerouslySetInnerHTML={{ __html: html.substring(2) }} className="ml-4 list-disc" />;
    }
    if (html.match(/^\d+\.\s/)) {
      return (
        <li
          key={index}
          dangerouslySetInnerHTML={{ __html: html.replace(/^\d+\.\s/, "") }}
          className="ml-4 list-decimal"
        />
      );
    }
    if (html.startsWith("### ")) {
      return (
        <h3
          key={index}
          dangerouslySetInnerHTML={{ __html: html.substring(4) }}
          className="text-sm font-black mt-2.5 mb-1 text-teal-800 dark:text-teal-300"
        />
      );
    }
    if (html.startsWith("## ")) {
      return (
        <h2
          key={index}
          dangerouslySetInnerHTML={{ __html: html.substring(3) }}
          className="text-base font-black mt-3 mb-1.5 text-teal-900 dark:text-teal-200"
        />
      );
    }
    return <p key={index} dangerouslySetInnerHTML={{ __html: html || "&nbsp;" }} className={html ? "mb-1" : "mb-1.5"} />;
  };

  return <div className="text-xs sm:text-sm leading-relaxed">{content.split("\n").map(parseLine)}</div>;
}

const REGION_PRESETS = [
  "TP.HCM",
  "Quận 12",
  "Bình Tân",
  "Tân Bình",
  "Tân Phú",
  "Hóc Môn",
  "Củ Chi",
  "Bình Chánh",
  "Thủ Đức",
  "Gò Vấp",
  "Bình Dương",
  "Đồng Nai",
  "Long An",
  "Hà Nội",
] as const;

const RADIUS_OPTIONS = [5, 10, 20, 30, 50, 100] as const;

const ROLE_SAMPLE_PROMPTS: Record<ProductionPartnerRole, string[]> = {
  SATELLITE_PROCESSOR: [
    "Tìm xưởng may áo polo cá sấu tại Quận 12 hoặc Hóc Môn, bán kính 20km",
    "Tìm xưởng in lụa và thêu vi tính ở Bình Tân có số điện thoại",
    "Tìm xưởng cắt gia công tại TP.HCM nhận số lượng 300-500 sp",
  ],
  MATERIAL_SUPPLIER: [
    "Tìm công ty dệt vải cá sấu cotton và bo cổ tại Tân Phú hoặc Bình Tân",
    "Tìm nhà cung cấp khóa kéo, cúc áo và chỉ may poly tại TP.HCM",
    "Tìm xưởng dệt nhuộm vải thun lạnh tại Bình Dương hoặc Long An",
  ],
  PACKAGING_FINISHER: [
    "Tìm xưởng ủi hơi, gấp đóng gói và kiểm hàng QC tại TP.HCM",
    "Tìm công ty sản xuất bao bì nylon OPP và thùng carton may mặc ở Bình Tân",
    "Tìm đơn vị gắn thẻ bài, dán mã vạch hoàn thiện áo xuất khẩu",
  ],
  CUSTOMER: [
    "Tìm thương hiệu thời trang Local Brand đặt may áo polo số lượng sỉ tại TP.HCM",
    "Tìm công ty đồng phục doanh nghiệp đặt may áo thun tại Quận 1, Quận 3",
    "Tìm đại lý phân phối quần áo thể thao tìm nguồn may gia công OEM",
  ],
};

const SEARCH_CACHE_KEY = "mimin:sourcing-search:v4";

type SearchWorkspaceMode = "form" | "chat" | "fb-paste";

interface SearchCriteriaSnapshot {
  query: string;
  location: string;
  role: ProductionPartnerRole;
  radiusKm: number;
  searchedAt: string;
}

interface ResolvedSearchCenter {
  label: string;
  source: "GPS" | "ADDRESS";
  accuracy?: number;
  validationStatus: "VERIFIED";
  validationConfidence: "HIGH" | "MEDIUM";
  placeType: string;
  validatedAt: string;
}

interface SearchDiagnostics {
  requestedRadiusKm?: number;
  effectiveRadiusKm?: number;
  radiusEscalated?: boolean;
  discoveryExpanded?: boolean;
  discoveryExpansionRadiusKm?: number | null;
  executedQueries?: string[];
  plannedQueries?: number;
  executedTavilyQueries?: number;
  collectedSources: number;
  normalizedCandidates: number;
  directoryCandidates?: number;
  supplementedCandidates?: number;
  finalCandidates: number;
  exactCandidates?: number;
  relatedCandidates?: number;
  verified: number;
  partial: number;
  insideRadius: number;
  unknownCoordinates: number;
  coordinateConflicts?: number;
  enrichmentSources?: number;
  enrichedCandidates?: number;
  companyReaderEnrichmentSources?: number;
  rejectedNoiseCandidates?: number;
  providers: Array<{
    name: string;
    status: "OK" | "EMPTY" | "ERROR" | "DISABLED" | "SKIPPED";
    count: number;
    code?: string;
  }>;
  operations?: unknown[];
}

interface SearchCache {
  query: string;
  manualKeyword: string;
  location: string;
  locationType?: "DISTRICT" | "GPS";
  role: ProductionPartnerRole;
  radiusKm: number;
  locationMode: "PREFER" | "STRICT";
  center: { latitude: number; longitude: number; accuracy?: number } | null;
  directResults: DirectSearchCandidate[];
  directProvider: string;
  resolvedCenter: ResolvedSearchCenter | null;
  learningSummary: { approvedCount: number; rejectedCount: number; applied: boolean } | null;
  diagnostics: SearchDiagnostics | null;
  resultCriteria: SearchCriteriaSnapshot | null;
}

function SearchProgressModal({ loading }: { loading: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!loading) {
      setStep(0);
      return;
    }
    const timers = [
      setTimeout(() => setStep(1), 1800),
      setTimeout(() => setStep(2), 5500),
      setTimeout(() => setStep(3), 11000),
      setTimeout(() => setStep(4), 17000),
    ];
    return () => timers.forEach(clearTimeout);
  }, [loading]);

  if (!loading) return null;

  const steps = [
    "Khởi tạo luồng tìm kiếm B2B...",
    "Quét nguồn web từ Brave, Tavily & Google Maps...",
    "AI DeepSeek / Gemini chuẩn hóa hồ sơ doanh nghiệp...",
    "Định vị GPS & đối chiếu khoảng cách thực tế...",
    "Tổng hợp bảng kết quả & chấm điểm độ tin cậy...",
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs animate-fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 w-[92%] max-w-sm space-y-4">
        <div className="flex justify-center">
          <RefreshCw className="w-10 h-10 text-teal-600 animate-spin" />
        </div>
        <div className="text-center">
          <h3 className="font-black text-base text-slate-900 dark:text-white">
            Đang quét nguồn đối tác toàn quốc
          </h3>
          <p className="text-xs text-teal-700 dark:text-teal-300 font-semibold mt-1.5 animate-pulse">
            {steps[step]}
          </p>
        </div>
        <div className="space-y-2 pt-1">
          {steps.map((s, i) => (
            <div
              key={s}
              className={`text-xs flex items-center gap-2 ${
                i === step
                  ? "text-teal-700 dark:text-teal-300 font-bold"
                  : i < step
                    ? "text-emerald-600"
                    : "text-slate-400"
              }`}
            >
              {i < step ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : i === step ? (
                <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
              ) : (
                <div className="w-3 h-3 rounded-full border shrink-0" />
              )}
              <span>{s}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function JinaRadarPanel({ diagnostics }: { diagnostics: unknown }) {
  if (!diagnostics) return null;
  const diagList = Array.isArray(diagnostics) ? diagnostics : [diagnostics];
  const radarLogs: Array<{
    timestamp: string;
    status: "PENDING" | "SUCCESS" | "ERROR";
    url: string;
    message?: string;
    bytesRead?: number;
  }> = [];

  for (const diag of diagList) {
    if (diag && typeof diag === "object" && "operations" in diag) {
      const ops = (diag as { operations?: Array<{ name?: string; radarLogs?: typeof radarLogs }> }).operations;
      if (Array.isArray(ops)) {
        for (const op of ops) {
          if (op.name === "Jina Reader" && Array.isArray(op.radarLogs)) {
            radarLogs.push(...op.radarLogs);
          }
        }
      }
    }
  }

  if (radarLogs.length === 0) return null;

  return (
    <div className="rounded-xl p-3.5 bg-slate-950 text-slate-100 font-mono text-xs border border-slate-800 space-y-2">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <span className="font-bold text-emerald-400">Jina Reader Telemetry</span>
        <span className="text-[11px] text-slate-400">URL đã xử lý: {radarLogs.length}</span>
      </div>
      <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
        {radarLogs.map((log, idx) => (
          <div key={idx} className="flex gap-2 items-start border-b border-slate-900 pb-1">
            <span className="text-slate-500 shrink-0">
              [{new Date(log.timestamp).toLocaleTimeString("vi-VN")}]
            </span>
            <div className="flex-1 min-w-0">
              <p className="truncate text-slate-300" title={log.url}>
                {log.url}
              </p>
              <p
                className={
                  log.status === "ERROR"
                    ? "text-rose-400"
                    : log.status === "SUCCESS"
                      ? "text-emerald-400"
                      : "text-amber-400"
                }
              >
                =&gt; {log.message || `Đọc ${log.bytesRead ?? 0} bytes`}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AiDiscoveryTab({
  role,
  onCheckApiStatus,
}: {
  role: ProductionPartnerRole;
  onCheckApiStatus?: () => void;
}) {
  const router = useRouter();
  const [workspaceMode, setWorkspaceMode] = useState<SearchWorkspaceMode>("form");

  // Form filters
  const [selectedSpecialties, setSelectedSpecialties] = useState<string[]>([]);
  const [manualKeyword, setManualKeyword] = useState("");
  const [locationType, setLocationType] = useState<"DISTRICT" | "GPS">("DISTRICT");
  const [location, setLocation] = useState("TP.HCM");
  const [radiusKm, setRadiusKm] = useState(20);
  const [locationMode, setLocationMode] = useState<"PREFER" | "STRICT">("PREFER");
  const [center, setCenter] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [includeFacebookGroups, setIncludeFacebookGroups] = useState(true);
  const [fbPasteText, setFbPasteText] = useState("");
  const lastDistrictLocation = useRef("TP.HCM");
  const gpsRequestId = useRef(0);
  const shadowRequestId = useRef(0);

  // Results & diagnostics
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<DiscoveryCandidate[]>([]);
  const [directResults, setDirectResults] = useState<DirectSearchCandidate[]>([]);
  const [directProvider, setDirectProvider] = useState("");
  const [resolvedCenter, setResolvedCenter] = useState<ResolvedSearchCenter | null>(null);
  const [learningSummary, setLearningSummary] = useState<{
    approvedCount: number;
    rejectedCount: number;
    applied: boolean;
  } | null>(null);
  const [diagnostics, setDiagnostics] = useState<SearchDiagnostics | null>(null);
  const [agentDiagnostics, setAgentDiagnostics] = useState<unknown>(null);
  const [resultCriteria, setResultCriteria] = useState<SearchCriteriaSnapshot | null>(null);
  const [cacheReady, setCacheReady] = useState(false);

  // Result post-filters & card action states
  const [entityTypeFilter, setEntityTypeFilter] = useState<"ALL" | "COMPANY" | "HOUSEHOLD_BUSINESS">("ALL");
  const [onlyWithPhone, setOnlyWithPhone] = useState(false);
  const [onlyWithTaxCode, setOnlyWithTaxCode] = useState(false);
  const [onlyInsideRadius, setOnlyInsideRadius] = useState(false);
  const [selectedResultKeys, setSelectedResultKeys] = useState<Set<string>>(new Set());
  const [openingProfile, setOpeningProfile] = useState("");
  const [verifyingLocation, setVerifyingLocation] = useState("");
  const [savingCard, setSavingCard] = useState("");
  const [reviewingId, setReviewingId] = useState("");

  // AI Chat state
  const [chatBubbles, setChatBubbles] = useState<
    Array<{ role: "user" | "assistant" | "error"; content: string; payload?: string }>
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatRequestId = useRef(0);
  const lastSearchArgsRef = useRef<Record<string, unknown> | null>(null);

  const query = useMemo(() => selectedSpecialties.join(", "), [selectedSpecialties]);
  const combinedQuery = useMemo(
    () => [query, manualKeyword.trim()].filter(Boolean).join(", "),
    [query, manualKeyword],
  );

  const refresh = useCallback(async () => {
    try {
      setItems(await loadDiscoveryCandidates());
    } catch (error) {
      console.error("Không tải được danh sách ứng viên:", error);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    setSelectedSpecialties([]);
    setManualKeyword("");
  }, [role]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SEARCH_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as Partial<SearchCache>;
        if (typeof cached.query === "string" && cached.query) {
          setSelectedSpecialties(cached.query.split(",").map((s) => s.trim()).filter(Boolean));
        }
        if (typeof cached.manualKeyword === "string") setManualKeyword(cached.manualKeyword);
        if (typeof cached.location === "string" && cached.location) {
          const restoredType =
            cached.locationType === "GPS" || cached.location === "Vị trí hiện tại (GPS)"
              ? "GPS"
              : "DISTRICT";
          setLocationType(restoredType);
          setLocation(cached.location);
          if (restoredType === "DISTRICT") lastDistrictLocation.current = cached.location;
        }
        if (typeof cached.radiusKm === "number") setRadiusKm(cached.radiusKm);
        if (cached.locationMode === "STRICT" || cached.locationMode === "PREFER") {
          setLocationMode(cached.locationMode);
        }
        if (cached.center && (cached.locationType === "GPS" || cached.location === "Vị trí hiện tại (GPS)")) {
          setCenter(cached.center);
        }
        if (Array.isArray(cached.directResults)) setDirectResults(cached.directResults);
        if (typeof cached.directProvider === "string") setDirectProvider(cached.directProvider);
        if (cached.resolvedCenter) setResolvedCenter(cached.resolvedCenter);
        if (cached.learningSummary) setLearningSummary(cached.learningSummary);
        if (cached.diagnostics) setDiagnostics(cached.diagnostics);
        if (cached.resultCriteria) setResultCriteria(cached.resultCriteria);
      }
    } catch {
      sessionStorage.removeItem(SEARCH_CACHE_KEY);
    } finally {
      setCacheReady(true);
    }
  }, []);

  useEffect(() => {
    if (!cacheReady) return;
    const cached: SearchCache = {
      query,
      manualKeyword,
      location,
      locationType,
      role,
      radiusKm,
      locationMode,
      center: locationType === "GPS" ? center : null,
      directResults,
      directProvider,
      resolvedCenter,
      learningSummary,
      diagnostics,
      resultCriteria,
    };
    try {
      sessionStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(cached));
    } catch {
      // Ignore quota exceeded
    }
  }, [
    cacheReady,
    query,
    manualKeyword,
    location,
    locationType,
    role,
    radiusKm,
    locationMode,
    center,
    directResults,
    directProvider,
    resolvedCenter,
    learningSummary,
    diagnostics,
    resultCriteria,
  ]);

  const toggleSpecialty = (item: string) => {
    setSelectedSpecialties((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const cancelCurrentLocation = () => {
    gpsRequestId.current += 1;
    setLocationType("DISTRICT");
    setCenter(null);
    setResolvedCenter(null);
    setLocation(lastDistrictLocation.current || "TP.HCM");
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Thiết bị không hỗ trợ định vị GPS");
      return;
    }
    const requestId = gpsRequestId.current + 1;
    gpsRequestId.current = requestId;
    if (locationType === "DISTRICT" && location) {
      lastDistrictLocation.current = location;
    }
    setLocationType("GPS");
    setCenter(null);
    setLocation("Vị trí hiện tại (GPS)");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (gpsRequestId.current !== requestId) return;
        setCenter({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        toast.success(`Đã lấy vị trí GPS · sai số ~${Math.round(position.coords.accuracy)} m`);
      },
      () => {
        if (gpsRequestId.current !== requestId) return;
        cancelCurrentLocation();
        toast.error("Không lấy được tọa độ GPS. Hãy cấp quyền vị trí trên trình duyệt.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const searchDirect = async (silent = false, overrideQuery?: string): Promise<DirectSearchCandidate[] | null> => {
    const targetQuery = (overrideQuery ?? combinedQuery).trim();
    if (!targetQuery || !location.trim()) {
      toast.error("Vui lòng chọn ít nhất 1 chuyên môn / nhập từ khóa và chọn khu vực");
      return null;
    }
    if (locationType === "GPS" && !center) {
      toast.error("Đang chờ lấy tọa độ GPS. Anh thử lại sau vài giây.");
      return null;
    }

    const currentShadowId = shadowRequestId.current + 1;
    shadowRequestId.current = currentShadowId;
    setLoading(true);
    try {
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      if (!token) throw new Error("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại");

      const response = await fetch("/api/v1/sourcing/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          query: targetQuery,
          location: location.trim(),
          role,
          center: locationType === "GPS" ? center : null,
          radiusKm,
          locationMode,
          entryPoint: "ADVANCED_FORM",
          rawQueryText: `${targetQuery} tại ${location.trim()}`,
          locationPriority: true,
          includeFacebookGroups,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        provider?: string;
        searchQueries?: string[];
        center?: ResolvedSearchCenter | null;
        learning?: { approvedCount: number; rejectedCount: number; applied: boolean };
        diagnostics?: SearchDiagnostics;
        candidates?: DirectSearchCandidate[];
      };

      if (!response.ok) throw new Error(data.error ?? "Tìm kiếm thất bại");
      const rawCandidates = data.candidates ?? [];
      const gate4 = normalizeAgentSearchPayload({ candidates: rawCandidates });
      const candidates = gate4.candidates as DirectSearchCandidate[];
      const diag = data.diagnostics ?? null;
      if (diag && data.searchQueries) diag.executedQueries = data.searchQueries;

      setDirectResults(candidates);
      setDirectProvider(data.provider ?? "");
      setResolvedCenter(data.center ?? null);
      setLearningSummary(data.learning ?? null);
      setDiagnostics(diag);
      setAgentDiagnostics(diag);
      setSelectedResultKeys(new Set());
      setResultCriteria({
        query: targetQuery,
        location: location.trim(),
        role,
        radiusKm,
        searchedAt: new Date().toISOString(),
      });

      void runCompanyReaderShadow(candidates.map((c) => c.sourceUrl)).then((readerShadow) => {
        if (shadowRequestId.current !== currentShadowId || !diag) return;
        setDiagnostics({
          ...diag,
          providers: [
            ...(diag.providers || []),
            {
              name: "Jina Reader shadow",
              status:
                readerShadow.status === "SHADOW_PROCESSED"
                  ? "OK"
                  : readerShadow.status === "DISABLED"
                    ? "DISABLED"
                    : "ERROR",
              count: readerShadow.sourceCount,
              code: readerShadow.code,
            },
          ],
        });
      });

      if (!silent) {
        toast.success(
          `Đã quét ${data.searchQueries?.length ?? 0} biến thể & trả về ${candidates.length} hồ sơ đối tác`,
        );
      }
      return candidates;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Tìm kiếm thất bại");
      return null;
    } finally {
      setLoading(false);
    }
  };

  const syncFormFromToolCall = (args: Record<string, unknown>) => {
    const specialty = typeof args.specialty === "string" ? args.specialty.trim() : "";
    if (specialty) {
      const options = MANG_LUOI_DANH_MUC[role];
      const matched = options.find(
        (opt) =>
          opt.toLowerCase() === specialty.toLowerCase() ||
          specialty.toLowerCase().includes(opt.toLowerCase()) ||
          opt.toLowerCase().includes(specialty.toLowerCase()),
      );
      if (matched) {
        setSelectedSpecialties([matched]);
        setManualKeyword("");
      } else {
        setSelectedSpecialties([]);
        setManualKeyword(specialty);
      }
    }
    const loc = typeof args.location === "string" ? args.location.trim() : "";
    if (loc) {
      setLocationType("DISTRICT");
      setCenter(null);
      lastDistrictLocation.current = loc;
      setLocation(loc);
    }
    const radius = typeof args.radius_km === "number" ? args.radius_km : null;
    if (radius) {
      const nearest = RADIUS_OPTIONS.reduce((best, opt) =>
        Math.abs(opt - radius) < Math.abs(best - radius) ? opt : best,
      );
      setRadiusKm(nearest);
    }
  };

  const sendChat = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatLoading) return;
    const currentRequestId = chatRequestId.current + 1;
    chatRequestId.current = currentRequestId;

    const cleanHistory = chatBubbles
      .filter((b): b is { role: "user" | "assistant"; content: string } => b.role !== "error")
      .map((b) => ({ role: b.role, content: b.content }));
    const messages = buildAgentChatMessages(cleanHistory, trimmed, 6);

    setChatBubbles((current) => [...current, { role: "user", content: trimmed }]);
    setChatLoading(true);

    try {
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      if (!token) throw new Error("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại");

      const turn = await runAgentConversationTurn({
        token,
        messages,
        seedResults: directResults,
        fallbackRole: role,
        activeRole: role,
        defaultQuery: `${combinedQuery || trimmed} | ${location}`,
        defaultProvider: directProvider || "MIMIN_AGENT",
        onToolProgress: (progressText) => {
          if (chatRequestId.current !== currentRequestId) return;
          setChatBubbles((current) => {
            if (current.some((b) => b.content === progressText)) return current;
            return [...current, { role: "assistant", content: progressText }];
          });
        },
        onSearchArgsParsed: (args) => {
          syncFormFromToolCall(args);
          lastSearchArgsRef.current = args;
        },
      });

      if (chatRequestId.current !== currentRequestId) return;

      if (turn.results) {
        const fetched = turn.results.candidates || [];
        setDirectResults(fetched);
        setDirectProvider((turn.results.provider || []).filter(Boolean).join("+") || "AI Agent");
        if (turn.results.center) setResolvedCenter(turn.results.center);
        if (typeof turn.results.radiusKm === "number") setRadiusKm(turn.results.radiusKm);
        setDiagnostics((turn.results.diagnostics?.[0] as SearchDiagnostics) ?? null);
        setAgentDiagnostics(turn.results.diagnostics || null);
        setSelectedResultKeys(new Set());
        setResultCriteria({
          query: (turn.lastSearchArgs?.specialty as string) || combinedQuery || trimmed,
          location: (turn.lastSearchArgs?.location as string) || location,
          role,
          radiusKm: turn.results.radiusKm ?? radiusKm,
          searchedAt: new Date().toISOString(),
        });
      }

      setChatBubbles((current) => {
        const filtered = current.filter(
          (b) => b.content !== "Đang quét nguồn dữ liệu và đối chiếu hồ sơ đối tác...",
        );
        return [...filtered, { role: "assistant", content: turn.reply }];
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "AI Search Agent gặp lỗi";
      if (chatRequestId.current === currentRequestId) {
        setChatBubbles((current) => {
          const filtered = current.filter(
            (b) => b.content !== "Đang quét nguồn dữ liệu và đối chiếu hồ sơ đối tác...",
          );
          return [...filtered, { role: "error", content: `Lỗi: ${msg}`, payload: trimmed }];
        });
      }
    } finally {
      if (chatRequestId.current === currentRequestId) setChatLoading(false);
    }
  };

  const askAiFromForm = () => {
    const prompt = [
      `Tìm ${ROLE_LABELS[role].toLowerCase()}`,
      combinedQuery ? `chuyên ${combinedQuery}` : "",
      locationType === "GPS" && center
        ? `gần vị trí GPS (${center.latitude.toFixed(4)}, ${center.longitude.toFixed(4)})`
        : location.trim()
          ? `tại ${location.trim()}`
          : "",
      `bán kính ${radiusKm}km`,
    ]
      .filter(Boolean)
      .join(" ");
    setWorkspaceMode("chat");
    void sendChat(prompt);
  };

  const saveDirectResults = async () => {
    const selected = directResults.filter((item) =>
      selectedResultKeys.has(directCandidateSaveKey(item)),
    );
    const candidates = selected.length
      ? selected
      : filteredResults.filter((item) => !isDirectCandidateSaved(item, items));
    if (candidates.length === 0) {
      toast.info("Tất cả công ty đang hiển thị đã có trong Danh bạ chờ duyệt.");
      return;
    }
    try {
      const result = await saveDirectSearchCandidates(
        candidates,
        role,
        `${combinedQuery || "AI"} | ${location}`,
        directProvider || "AI_DISCOVERY",
      );
      await refresh();
      setSelectedResultKeys(new Set());
      if (result.savedCount) {
        toast.success(`Đã lưu ${result.savedCount} công ty vào Danh bạ đối tác (Chờ duyệt)`);
      } else {
        toast.info("Các công ty này đã tồn tại trong vùng chờ duyệt");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không lưu được kết quả");
    }
  };

  const saveOneResult = async (item: DirectSearchCandidate, key: string) => {
    setSavingCard(key);
    try {
      const result = await saveDirectSearchCandidates(
        [item],
        role,
        `${combinedQuery || item.legalName} | ${location}`,
        directProvider || "AI_DISCOVERY",
      );
      await refresh();
      if (result.savedCount) {
        toast.success(`Đã lưu "${item.legalName}" vào Danh bạ chờ duyệt`);
      } else {
        toast.info("Công ty này đã được lưu trước đó");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không lưu được");
    } finally {
      setSavingCard("");
    }
  };

  const viewCompanyProfile = async (item: DirectSearchCandidate, key: string) => {
    setOpeningProfile(key);
    try {
      const profileId = await ensureCompanyProfileFromSearch(
        item,
        role,
        directProvider || "DIRECT_SEARCH",
      );
      router.push(`/mang-luoi-san-xuat/cong-ty?id=${encodeURIComponent(profileId)}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không mở được hồ sơ công ty");
      setOpeningProfile("");
    }
  };

  const verifyLocation = async (item: DirectSearchCandidate, key: string) => {
    setVerifyingLocation(key);
    try {
      const refreshed = await searchDirect(true, combinedQuery || item.legalName);
      if (!refreshed) return;
      const matched = refreshed.some(
        (c) =>
          c.sourceUrl === item.sourceUrl ||
          c.legalName.trim().toLowerCase() === item.legalName.trim().toLowerCase(),
      );
      if (matched) toast.success(`Đã xác minh lại vị trí cho ${item.legalName}`);
      else toast.warning(`Lần tìm mới chưa xác nhận lại được ${item.legalName}`);
    } finally {
      setVerifyingLocation("");
    }
  };

  const reviewPendingCandidate = async (id: string, status: "APPROVED" | "REJECTED") => {
    setReviewingId(id);
    try {
      if (status === "APPROVED") await approveDiscoveryCandidate(id);
      else await setDiscoveryStatus(id, status);
      await refresh();
      toast.success(status === "APPROVED" ? "Đã duyệt đối tác chính thức" : "Đã loại ứng viên");
    } catch {
      toast.error("Không cập nhật được trạng thái");
    } finally {
      setReviewingId("");
    }
  };

  // Filtered view of directResults
  const filteredResults = useMemo(() => {
    return directResults.filter((item) => {
      if (entityTypeFilter !== "ALL" && item.entityType !== entityTypeFilter) return false;
      if (onlyWithPhone && !item.phone && !(item.phones && item.phones.length > 0)) return false;
      if (onlyWithTaxCode && !item.taxCode) return false;
      if (onlyInsideRadius && item.locationStatus !== "INSIDE") return false;
      return true;
    });
  }, [directResults, entityTypeFilter, onlyWithPhone, onlyWithTaxCode, onlyInsideRadius]);

  const resultStats = useMemo(() => {
    let exact = 0;
    let related = 0;
    let withPhone = 0;
    let withTax = 0;
    let inside = 0;
    for (const item of directResults) {
      if ((item.resultTier ?? "EXACT") === "EXACT") exact += 1;
      else if (item.resultTier === "RELATED") related += 1;
      if (item.phone || (item.phones && item.phones.length > 0)) withPhone += 1;
      if (item.taxCode) withTax += 1;
      if (item.locationStatus === "INSIDE") inside += 1;
    }
    return { total: directResults.length, exact, related, withPhone, withTax, inside };
  }, [directResults]);

  const resultRadiusKm = diagnostics?.effectiveRadiusKm ?? resultCriteria?.radiusKm ?? radiusKm;
  const resultsAreStale = Boolean(
    directResults.length &&
      (!resultCriteria ||
        (combinedQuery && resultCriteria.query !== combinedQuery) ||
        resultCriteria.location !== location.trim() ||
        resultCriteria.role !== role),
  );

  const locationSections = [
    {
      status: "INSIDE",
      title: `Trong bán kính ${resultRadiusKm} km`,
      description: "Đã xác minh tọa độ · xếp từ gần đến xa",
    },
    {
      status: "OUTSIDE",
      title: "Mở rộng ngoài bán kính",
      description: "Hiển thị trong chế độ Ưu tiên gần",
    },
    {
      status: "UNKNOWN",
      title: "Chưa xác minh tọa độ",
      description: "Cần bấm Xác minh hoặc mở Google Maps",
    },
    {
      status: "CONFLICT",
      title: "Cần kiểm tra mâu thuẫn vị trí",
      description: "Không dùng để tính khoảng cách",
    },
  ] as const;

  const directResultSections = (
    [
      { tier: "EXACT", prefix: "Đúng năng lực · đủ điều kiện" },
      { tier: "RELATED", prefix: "Ứng viên liên quan · cần xác minh" },
    ] as const
  )
    .flatMap((tier) =>
      locationSections.map((section) => ({
        ...section,
        key: `${tier.tier}-${section.status}`,
        title: `${tier.prefix} — ${section.title}`,
        items: filteredResults.filter(
          (item) =>
            (item.resultTier ?? "EXACT") === tier.tier &&
            (item.locationStatus === section.status ||
              (section.status === "UNKNOWN" && !item.locationStatus)),
        ),
      })),
    )
    .filter((section) => section.items.length > 0);

  const pendingCandidates = useMemo(
    () => items.filter((i) => i.status === "PENDING").slice(0, 6),
    [items],
  );

  return (
    <div className="space-y-4">
      <SearchProgressModal loading={loading} />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* CỘT TRÁI (5/12): BẢNG ĐIỀU KHIỂN TÌM KIẾM & CHAT AI */}
        <div className="xl:col-span-5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
          {/* Chế độ tìm: Form Đa Nguồn vs Chat AI Agent */}
          <div className="p-3 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="grid grid-cols-3 gap-1 bg-slate-200/75 dark:bg-slate-800 p-1 rounded-xl flex-1">
              <button
                type="button"
                onClick={() => setWorkspaceMode("form")}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  workspaceMode === "form"
                    ? "bg-teal-700 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Tìm Đa Nguồn</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode("fb-paste")}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  workspaceMode === "fb-paste"
                    ? "bg-blue-700 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Nhóm FB</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode("chat")}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  workspaceMode === "chat"
                    ? "bg-indigo-700 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60"
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Chat AI</span>
              </button>
            </div>
            {onCheckApiStatus && (
              <button
                type="button"
                onClick={onCheckApiStatus}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-teal-50 text-slate-600 hover:text-teal-700 transition cursor-pointer shrink-0"
                title="Kiểm tra kết nối các API tìm kiếm"
              >
                <Activity className="w-4 h-4" />
              </button>
            )}
          </div>

          {workspaceMode === "form" ? (
            <div className="p-4 space-y-4">
              {/* 1. Chuyên môn / sản phẩm */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-black uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-teal-600" />
                    <span>1. Chuyên môn ({ROLE_LABELS[role]})</span>
                  </label>
                  {selectedSpecialties.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedSpecialties([])}
                      className="text-[11px] font-bold text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      Bỏ chọn ({selectedSpecialties.length})
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MANG_LUOI_DANH_MUC[role].map((item) => {
                    const active = selectedSpecialties.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        disabled={loading}
                        onClick={() => toggleSpecialty(item)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                          active
                            ? "bg-teal-700 text-white border-teal-700 shadow-2xs"
                            : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400"
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={manualKeyword}
                  onChange={(e) => setManualKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !loading) {
                      e.preventDefault();
                      void searchDirect(false);
                    }
                  }}
                  placeholder="Gõ thêm từ khóa chi tiết (VD: áo polo cá sấu, 500 sp/đơn)..."
                  className="input text-xs w-full"
                />
              </div>

              {/* 2. Khu vực & GPS */}
              <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-black uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-teal-600" />
                    <span>2. Khu vực &amp; Tọa độ</span>
                  </label>
                  {locationType === "GPS" ? (
                    <button
                      type="button"
                      onClick={cancelCurrentLocation}
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
                    >
                      <X className="w-3 h-3" /> Hủy GPS
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={useCurrentLocation}
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition cursor-pointer"
                    >
                      <Navigation className="w-3 h-3" /> Vị trí hiện tại (GPS)
                    </button>
                  )}
                </div>

                {locationType === "GPS" ? (
                  <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900">
                    {center ? (
                      <span>
                        GPS: <b className="font-mono">{center.latitude.toFixed(4)}, {center.longitude.toFixed(4)}</b>{" "}
                        {center.accuracy ? `(±${Math.round(center.accuracy)}m)` : ""}
                      </span>
                    ) : (
                      <span className="animate-pulse">Đang lấy tọa độ GPS từ trình duyệt...</span>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                      {REGION_PRESETS.map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => {
                            lastDistrictLocation.current = loc;
                            setLocation(loc);
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                            location === loc
                              ? "bg-teal-600 text-white border-teal-600"
                              : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400"
                          }`}
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => {
                        lastDistrictLocation.current = e.target.value;
                        setLocation(e.target.value);
                      }}
                      placeholder="Hoặc gõ tỉnh/thành, khu công nghiệp khác..."
                      className="input text-xs w-full"
                    />
                  </>
                )}
              </div>

              {/* 3. Bán kính & Chế độ vị trí */}
              <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 block mb-1">
                    Bán kính tìm kiếm
                  </label>
                  <select
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="input text-xs w-full"
                  >
                    {RADIUS_OPTIONS.map((km) => (
                      <option key={km} value={km}>
                        {km} km
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 block mb-1">
                    Chế độ khoảng cách
                  </label>
                  <select
                    value={locationMode}
                    onChange={(e) => setLocationMode(e.target.value as "PREFER" | "STRICT")}
                    className="input text-xs w-full"
                  >
                    <option value="PREFER">Ưu tiên gần (gợi ý thêm)</option>
                    <option value="STRICT">Nghiêm ngặt trong bán kính</option>
                  </select>
                </div>
              </div>

              {/* Tùy chọn quét Hội nhóm Facebook công khai */}
              <label className="flex items-start gap-2.5 rounded-xl border border-blue-200/80 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFacebookGroups}
                  onChange={(e) => setIncludeFacebookGroups(e.target.checked)}
                  className="mt-0.5 accent-blue-700"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-blue-950 dark:text-blue-100">
                    Quét thêm Hội nhóm &amp; Fanpage Facebook (công khai)
                  </div>
                  <p className="text-[11px] text-blue-800/80 dark:text-blue-200/75 leading-snug mt-0.5">
                    Ưu tiên bài đăng xưởng nhận gia công có SĐT/Zalo. Nếu là <b>nhóm Facebook kín</b>, hãy dùng tab <b>Nhóm FB</b> ở trên để dán và tách SĐT hàng loạt.
                  </p>
                </div>
              </label>

              {/* Nút chạy tìm kiếm */}
              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void searchDirect(false)}
                  className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-sm font-black flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{loading ? "Đang quét đa nguồn..." : "Tìm Đa Nguồn Ngay"}</span>
                </button>
                <button
                  type="button"
                  disabled={loading || chatLoading}
                  onClick={askAiFromForm}
                  className="w-full py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 text-indigo-800 dark:text-indigo-200 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Gửi điều kiện này cho AI Agent hỏi &amp; lọc</span>
                </button>
              </div>
            </div>
          ) : workspaceMode === "fb-paste" ? (
            /* CHẾ ĐỘ TÁCH BÀI VIẾT / BÌNH LUẬN TỪ NHÓM FACEBOOK KÍN */
            <div className="p-4 space-y-3">
              <div className="rounded-xl border border-blue-200/80 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-1">
                <div className="text-xs font-black text-blue-950 dark:text-blue-100 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-blue-700" />
                  <span>Tách Xưởng &amp; SĐT từ Hội nhóm Facebook (Nhóm kín)</span>
                </div>
                <p className="text-[11px] text-blue-900/80 dark:text-blue-200/80 leading-relaxed">
                  Các nhóm kín Facebook yêu cầu đăng nhập tài khoản cá nhân để xem bài. Anh Cường chỉ cần copy 1 hoặc nhiều bài đăng / bình luận nhận gia công dán vào dưới đây — hệ thống tự tách Tên xưởng, SĐT/Zalo, Địa chỉ để lưu ngay vào Danh bạ.
                </p>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Nội dung bài đăng / bình luận Facebook
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setFbPasteText(
                      `Xưởng may gia công polo Thành Phát nhận đơn 200-500 áo, đường may kỹ tại Quận 12, TP.HCM. Zalo 0909123456\n\n---\n\nCơ sở in lụa & thêu vi tính Hoàng Gia chuyên hàng shop ở Bình Tân. LH 0988777666`,
                    )
                  }
                  className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                >
                  Dán mẫu ví dụ
                </button>
              </div>

              <textarea
                value={fbPasteText}
                onChange={(e) => setFbPasteText(e.target.value)}
                rows={9}
                placeholder="Dán các bài viết hoặc bình luận từ nhóm Facebook vào đây (cách nhau bởi dòng trống hoặc ---)..."
                className="input text-xs w-full min-h-[200px] leading-relaxed"
              />

              <button
                type="button"
                disabled={!fbPasteText.trim()}
                onClick={() => {
                  const parsed = parseFacebookGroupPosts(fbPasteText, location.trim() || "TP.HCM", role);
                  if (!parsed.length) {
                    toast.error("Chưa tách được xưởng nào. Hãy đảm bảo bài đăng có SĐT (09xx/03xx...) hoặc từ khóa xưởng may.");
                    return;
                  }
                  const mapped: DirectSearchCandidate[] = parsed.map((item) => ({
                    legalName: item.legalName,
                    address: item.address,
                    province: item.province,
                    district: item.district,
                    phone: item.phone,
                    phones: item.phones,
                    zaloPhone: item.zaloPhone,
                    email: "",
                    taxCode: "",
                    website: "",
                    facebookUrl: item.facebookUrl,
                    companyIntroduction: item.companyIntroduction,
                    entityType: item.entityType,
                    qualificationTier: item.phone && item.address ? "NEEDS_VERIFICATION" : "INCOMPLETE",
                    qualificationReasons: ["Nguồn trích xuất từ bài viết Hội nhóm Facebook"],
                    resultTier: "EXACT",
                    latitude: null,
                    longitude: null,
                    capabilities: item.capabilities,
                    sourceUrl: item.sourceUrl,
                    sourceTitle: item.sourceTitle,
                    sources: [
                      {
                        url: item.sourceUrl,
                        title: item.sourceTitle,
                        sourceType: "SOCIAL",
                        sourceProvider: "FACEBOOK_GROUP_PASTE",
                        excerpt: item.companyIntroduction,
                      },
                    ],
                    confidence: item.confidence,
                    locationStatus: "UNKNOWN",
                    locationReason: "Bài đăng nhóm Facebook · cần xác minh tọa độ hoặc gọi SĐT",
                  }));
                  setDirectResults((prev) => {
                    const existingKeys = new Set(prev.map((c) => `${c.phone}|${c.legalName.toLowerCase()}`));
                    const fresh = mapped.filter((c) => !existingKeys.has(`${c.phone}|${c.legalName.toLowerCase()}`));
                    return [...fresh, ...prev];
                  });
                  setDirectProvider("FACEBOOK_GROUP_IMPORT");
                  setResultCriteria({
                    query: combinedQuery || "Nhóm Facebook",
                    location: location.trim() || "TP.HCM",
                    role,
                    radiusKm,
                    searchedAt: new Date().toISOString(),
                  });
                  toast.success(`Đã tách ${mapped.length} xưởng/gia công từ bài viết nhóm Facebook!`);
                }}
                className="w-full min-h-[44px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-black flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>Tách Xưởng &amp; SĐT Từ Nhóm Facebook</span>
              </button>
            </div>
          ) : (
            /* CHẾ ĐỘ CHAT AI AGENT */
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Hỏi tự nhiên · AI tự chọn công cụ &amp; lọc lại kết quả
                </div>
                <button
                  type="button"
                  disabled={chatLoading}
                  onClick={() => void sendChat("/kiem-tra-token")}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0"
                >
                  Check Token
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ROLE_SAMPLE_PROMPTS[role].map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={chatLoading}
                    onClick={() => setChatInput(sample)}
                    className="text-[11px] text-left rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 bg-slate-50/80 dark:bg-slate-800/70 hover:border-indigo-300 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    &ldquo;{sample}&rdquo;
                  </button>
                ))}
              </div>

              <div className="space-y-3 min-h-[290px] max-h-[430px] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-950/50">
                {chatBubbles.length === 0 && (
                  <div className="text-center py-12 space-y-2">
                    <Bot className="w-8 h-8 text-indigo-500 mx-auto opacity-75" />
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      Gõ nhu cầu bằng tiếng Việt (VD: &ldquo;Tìm xưởng may áo polo ở Quận 12&rdquo; hoặc
                      &ldquo;Chỉ lấy công ty có SĐT&rdquo;). Kết quả hiển thị ngay ở cột bên phải.
                    </p>
                  </div>
                )}

                {chatBubbles.map((bubble, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 text-xs ${bubble.role === "user" ? "justify-end" : ""}`}
                  >
                    {bubble.role === "assistant" && (
                      <Bot className="w-4 h-4 mt-1 shrink-0 text-indigo-600" />
                    )}
                    {bubble.role === "error" && (
                      <X className="w-4 h-4 mt-1 shrink-0 text-rose-600" />
                    )}
                    <div
                      className={`rounded-xl px-3 py-2 max-w-[88%] ${
                        bubble.role === "user"
                          ? "bg-teal-700 text-white"
                          : bubble.role === "error"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                      }`}
                    >
                      {bubble.role === "user" ? (
                        bubble.content
                      ) : (
                        <SimpleMarkdown content={bubble.content} />
                      )}
                      {bubble.role === "error" && bubble.payload && (
                        <button
                          type="button"
                          onClick={() => {
                            setChatBubbles((curr) => curr.filter((_, i) => i !== idx));
                            void sendChat(bubble.payload!);
                          }}
                          className="mt-2 text-[11px] font-bold bg-rose-100 hover:bg-rose-200 text-rose-800 px-2.5 py-1 rounded-lg cursor-pointer"
                        >
                          Thử lại
                        </button>
                      )}
                    </div>
                    {bubble.role === "user" && (
                      <UserIcon className="w-4 h-4 mt-1 shrink-0 text-slate-400" />
                    )}
                  </div>
                ))}

                {chatLoading && (
                  <div className="flex items-center gap-2 text-xs text-indigo-700 dark:text-indigo-300 font-semibold">
                    <Bot className="w-4 h-4 shrink-0" />
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>AI Agent đang phân tích &amp; quét nguồn...</span>
                  </div>
                )}
              </div>

              <div className="flex items-end gap-2">
                <textarea
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !chatLoading) {
                      e.preventDefault();
                      void sendChat(chatInput);
                      setChatInput("");
                    }
                  }}
                  disabled={chatLoading}
                  className="input text-xs flex-1 min-h-[54px] max-h-28 py-2.5 resize-y"
                  placeholder="Nhắn cho AI Agent (Enter gửi, Shift+Enter xuống dòng)..."
                  rows={2}
                />
                <button
                  type="button"
                  onClick={() => {
                    void sendChat(chatInput);
                    setChatInput("");
                  }}
                  disabled={chatLoading || !chatInput.trim()}
                  className="h-[54px] px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gửi</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* CỘT PHẢI (7/12): KẾT QUẢ TÌM KIẾM & THẨM ĐỊNH HỒ SƠ */}
        <div className="xl:col-span-7 space-y-4">
          {directResults.length === 0 ? (
            <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 flex items-center justify-center border border-teal-200/70 shrink-0">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-base text-slate-900 dark:text-white">
                    Chưa có kết quả tìm kiếm trong phiên này
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Chọn chuyên môn &amp; khu vực ở cột bên trái rồi bấm <b>Tìm Đa Nguồn Ngay</b>, hoặc bấm nhanh 1 gợi ý bên dưới:
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-2.5">
                {[
                  {
                    step: "Bước 1",
                    title: "Quét đa nguồn B2B",
                    desc: "Tự lọc bỏ shop bán lẻ, lấy nguồn xưởng / công ty sản xuất thật.",
                  },
                  {
                    step: "Bước 2",
                    title: "Kiểm chứng MST & GPS",
                    desc: "Đối chiếu mã số thuế VietQR / MaSoThue và đo khoảng cách Haversine.",
                  },
                  {
                    step: "Bước 3",
                    title: "Lưu vào Danh bạ",
                    desc: "Chọn công ty phù hợp để đưa sang Danh bạ đối tác phê duyệt.",
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1"
                  >
                    <span className="text-[10px] font-black uppercase text-teal-700 dark:text-teal-300">
                      {item.step}
                    </span>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {item.title}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">{item.desc}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wide text-slate-500">
                  Tìm nhanh gợi ý cho {ROLE_LABELS[role]}:
                </div>
                <div className="flex flex-wrap gap-2">
                  {MANG_LUOI_DANH_MUC[role].slice(0, 4).map((specialty) => (
                    <button
                      key={specialty}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setSelectedSpecialties([specialty]);
                        void searchDirect(false, specialty);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 transition cursor-pointer"
                    >
                      <Search className="w-3 h-3" />
                      <span>{specialty} · {location}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs p-4 sm:p-5 space-y-4">
              {/* Header kết quả + Lưu hàng loạt */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-black text-base text-slate-900 dark:text-white">
                      Kết quả tìm kiếm ({filteredResults.length}/{resultStats.total})
                    </h2>
                    {directProvider && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                        {directProvider}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    {resolvedCenter ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                        <BadgeCheck className="w-3.5 h-3.5" />
                        Tâm: {resolvedCenter.label} ({resultRadiusKm} km)
                      </span>
                    ) : (
                      <span>Khu vực: {resultCriteria?.location || location} ({resultRadiusKm} km)</span>
                    )}
                    {learningSummary?.applied && (
                      <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                        · Đã áp dụng học lọc ({learningSummary.approvedCount} duyệt / {learningSummary.rejectedCount} loại)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void saveDirectResults()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>
                      Lưu{" "}
                      {selectedResultKeys.size ||
                        filteredResults.filter((item) => !isDirectCandidateSaved(item, items)).length}{" "}
                      công ty
                    </span>
                  </button>
                </div>
              </div>

              {/* Cảnh báo bộ lọc đã thay đổi */}
              {resultsAreStale && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Bộ lọc bên trái đã thay đổi so với lần tìm lúc trước.
                  </span>
                  <button
                    type="button"
                    onClick={() => void searchDirect(false)}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Tìm lại theo điều kiện mới
                  </button>
                </div>
              )}

              {/* Thanh thống kê nhanh & lọc tức thì */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <select
                  value={entityTypeFilter}
                  onChange={(e) =>
                    setEntityTypeFilter(e.target.value as "ALL" | "COMPANY" | "HOUSEHOLD_BUSINESS")
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-semibold text-xs"
                >
                  <option value="ALL">Mọi loại hình ({resultStats.total})</option>
                  <option value="COMPANY">Chỉ Công ty / DN</option>
                  <option value="HOUSEHOLD_BUSINESS">Chỉ Hộ kinh doanh</option>
                </select>

                <button
                  type="button"
                  onClick={() => setOnlyWithPhone((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                    onlyWithPhone
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <Phone className="w-3 h-3" />
                  <span>Có SĐT ({resultStats.withPhone})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOnlyWithTaxCode((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                    onlyWithTaxCode
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <Hash className="w-3 h-3" />
                  <span>Có MST ({resultStats.withTax})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOnlyInsideRadius((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                    onlyInsideRadius
                      ? "bg-sky-700 text-white border-sky-700"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <Navigation className="w-3 h-3" />
                  <span>Trong {resultRadiusKm}km ({resultStats.inside})</span>
                </button>
              </div>

              {/* Danh sách kết quả */}
              {directResultSections.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Không có hồ sơ nào khớp bộ lọc phụ vừa chọn. Hãy tắt bớt bộ lọc phía trên.
                </div>
              ) : (
                <div className="space-y-5">
                  {directResultSections.map((section) => (
                    <section key={section.key} className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-black text-xs sm:text-sm text-slate-800 dark:text-slate-100">
                            {section.title}{" "}
                            <span className="font-mono text-xs font-bold text-teal-700">
                              ({section.items.length})
                            </span>
                          </h3>
                          <p className="text-[11px] text-slate-500">{section.description}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {section.items.map((item, index) => {
                          const itemKey = `${item.sourceUrl}-${section.key}-${index}`;
                          const saveKey = directCandidateSaveKey(item);
                          const saved = isDirectCandidateSaved(item, items);
                          return (
                            <SupplierResultCard
                              key={itemKey}
                              item={item}
                              opening={openingProfile === itemKey}
                              verifying={verifyingLocation === itemKey}
                              saving={savingCard === itemKey}
                              selected={selectedResultKeys.has(saveKey)}
                              saved={saved}
                              onToggle={() =>
                                setSelectedResultKeys((current) => {
                                  const next = new Set(current);
                                  if (next.has(saveKey)) next.delete(saveKey);
                                  else next.add(saveKey);
                                  return next;
                                })
                              }
                              onViewDetails={() => void viewCompanyProfile(item, itemKey)}
                              onVerifyLocation={() => void verifyLocation(item, itemKey)}
                              onSaveOne={() => void saveOneResult(item, itemKey)}
                            />
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}

              {/* Chẩn đoán kỹ thuật thu gọn */}
              {Boolean(diagnostics || agentDiagnostics) && (
                <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                  <summary className="cursor-pointer text-xs font-bold text-slate-600 dark:text-slate-300 select-none">
                    Chẩn đoán nguồn API &amp; Jina Reader (
                    {diagnostics?.providers?.filter((p) => p.status === "OK").length ?? 0} nguồn hoạt động)
                  </summary>
                  <div className="mt-3 space-y-3">
                    {diagnostics?.providers && (
                      <div className="flex flex-wrap gap-1.5">
                        {diagnostics.providers.map((p, i) => (
                          <span
                            key={`${p.name}-${i}`}
                            className={`px-2 py-0.5 rounded-lg border text-[11px] font-mono ${
                              p.status === "OK"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : p.status === "ERROR"
                                  ? "bg-rose-50 text-rose-800 border-rose-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {p.name}: {p.status} ({p.count})
                          </span>
                        ))}
                      </div>
                    )}
                    <JinaRadarPanel diagnostics={agentDiagnostics || diagnostics} />
                  </div>
                </details>
              )}
            </div>
          )}

          {/* Vùng duyệt nhanh các ứng viên vừa lưu */}
          <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                <span className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100">
                  Vùng chờ duyệt gần đây ({items.filter((i) => i.status === "PENDING").length} công ty)
                </span>
              </div>
              <Link
                href="/mang-luoi-san-xuat/danh-ba-doi-tac"
                className="text-xs font-bold text-teal-700 hover:underline inline-flex items-center gap-1"
              >
                <span>Mở Danh bạ đối tác</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
            {pendingCandidates.length === 0 ? (
              <p className="text-xs text-slate-400">
                Chưa có đối tác nào đang chờ duyệt. Sau khi tìm thấy kết quả phù hợp, bấm Lưu để đưa vào hàng chờ duyệt.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingCandidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {cand.legalName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {ROLE_LABELS[cand.role]} · {cand.phone || "Chưa có SĐT"} ·{" "}
                        {cand.address || cand.province || "Chưa có địa chỉ"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={reviewingId === cand.id}
                        onClick={() => void reviewPendingCandidate(cand.id, "APPROVED")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 font-bold cursor-pointer transition"
                      >
                        <Check className="w-3 h-3" /> Duyệt
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === cand.id}
                        onClick={() => void reviewPendingCandidate(cand.id, "REJECTED")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-bold cursor-pointer transition"
                      >
                        <Trash2 className="w-3 h-3" /> Loại
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
