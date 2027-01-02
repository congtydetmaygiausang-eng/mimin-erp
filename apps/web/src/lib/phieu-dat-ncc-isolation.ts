import type { PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "./data/phieu-dat-ncc";

export interface SupplierStageStepMeta {
  stepIndex: 0 | 1 | 2 | 3;
  key: "cho_nhan" | "xac_nhan" | "giao_hang" | "hoan_thanh";
  label: string;
  statusValue: TrangThaiPhieuDatNcc;
}

export const SUPPLIER_STAGE_STEPS: ReadonlyArray<SupplierStageStepMeta> = [
  { stepIndex: 0, key: "cho_nhan", label: "Chờ nhận", statusValue: "Đã gửi NCC" },
  { stepIndex: 1, key: "xac_nhan", label: "Xác nhận", statusValue: "NCC xác nhận" },
  { stepIndex: 2, key: "giao_hang", label: "Giao hàng", statusValue: "Đã giao" },
  { stepIndex: 3, key: "hoan_thanh", label: "Hoàn thành", statusValue: "Hoàn thành" },
];

/** Maps stored status (including legacy "Đang dệt") into the 4-step workflow index (0..3). */
export function getSupplierStageIndex(trangThai: TrangThaiPhieuDatNcc): number {
  if (trangThai === "Nháp" || trangThai === "Đã gửi NCC") return 0;
  if (trangThai === "NCC xác nhận" || trangThai === "Đang dệt") return 1;
  if (trangThai === "Đã giao") return 2;
  if (trangThai === "Hoàn thành") return 3;
  return -1;
}

/** Concise 4-stage display label for supplier portal & order cards. */
export function getSupplierDisplayStatusLabel(trangThai: TrangThaiPhieuDatNcc): string {
  const idx = getSupplierStageIndex(trangThai);
  if (idx >= 0 && SUPPLIER_STAGE_STEPS[idx]) {
    return SUPPLIER_STAGE_STEPS[idx].label;
  }
  return trangThai;
}

export const INTERNAL_PO_ROLES: ReadonlySet<string> = new Set([
  "admin",
  "admin_restricted",
  "planner",
  "accountant",
  "warehouse",
]);

const EXTERNAL_SUPPLIER_ROLES: ReadonlySet<string> = new Set([
  "accessory_supplier",
  "supplier",
  "partner",
]);

export function isExternalSupplierRole(role?: string | null): boolean {
  return EXTERNAL_SUPPLIER_ROLES.has(String(role || "").trim().toLowerCase());
}

export function getNextSupplierWorkflowStatus(
  order: Pick<PhieuDatNccPhuLieu, "trangThai">,
  role?: string | null
): TrangThaiPhieuDatNcc | null {
  const r = String(role || "").trim().toLowerCase();
  const isSupplier = isExternalSupplierRole(r);
  const isInternal = INTERNAL_PO_ROLES.has(r);
  if (!isSupplier && !isInternal) return null;

  if (order.trangThai === "Nháp") {
    return isSupplier ? "NCC xác nhận" : "Đã gửi NCC";
  }
  if (order.trangThai === "Đã gửi NCC") return "NCC xác nhận";
  if (order.trangThai === "NCC xác nhận" || order.trangThai === "Đang dệt") return "Đã giao";
  if (order.trangThai === "Đã giao") return "Hoàn thành";
  return null;
}

export interface SupplierScopeUserLite {
  id?: string | null;
  email?: string | null;
  name?: string | null;
  role?: string | null;
  maNV?: string | null;
  organizationId?: string | null;
  organizationCode?: string | null;
}

export interface SupplierScopeWorkspaceLite {
  id: string;
  code: string;
  organizationType?: string;
  dataScope?: string;
}

export interface SupplierDirectoryLookupLite {
  id?: string | null;
  ma_ncc?: string | null;
}

function stripNccPrefix(value?: string | null): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  return raw.toLowerCase().startsWith("ncc:") ? raw.slice(4).trim() : raw;
}

/**
 * Resolves the canonical uppercase supplier codes that identify the logged-in
 * supplier account (never uses internal names or wildcard fallbacks).
 */
export function resolveSupplierCodesForUser(
  user: SupplierScopeUserLite | null | undefined,
  workspaces: ReadonlyArray<SupplierScopeWorkspaceLite> = [],
  nccDirectory: ReadonlyArray<SupplierDirectoryLookupLite> = []
): Set<string> {
  const codes = new Set<string>();
  if (!user) return codes;

  const addCode = (val?: string | null) => {
    const cleaned = stripNccPrefix(val).toUpperCase();
    if (cleaned && cleaned !== "MIMIN") codes.add(cleaned);
  };

  addCode(user.maNV);
  addCode(user.organizationCode);
  if (String(user.organizationId || "").trim().toLowerCase().startsWith("ncc:")) {
    addCode(user.organizationId);
  }

  for (const ws of workspaces) {
    if (
      ws.organizationType === "SUPPLIER" ||
      String(ws.id || "").trim().toLowerCase().startsWith("ncc:")
    ) {
      addCode(ws.code);
      addCode(ws.id);
    }
  }

  if (codes.size > 0 && nccDirectory.length > 0) {
    for (const ncc of nccDirectory) {
      const ma = String(ncc.ma_ncc || "").trim().toUpperCase();
      const id = String(ncc.id || "").trim().toUpperCase();
      if ((ma && codes.has(ma)) || (id && codes.has(id))) {
        if (ma) codes.add(ma);
        if (id) codes.add(id);
      }
    }
  }

  return codes;
}

/**
 * Checks strictly whether a single `PhieuDatNccPhuLieu` belongs to the logged-in
 * external supplier user. Fails closed if the supplier account has no supplier code
 * or if `order.maNcc` points to a different supplier.
 */
export function isOrderOwnedBySupplier(
  order: Pick<PhieuDatNccPhuLieu, "maNcc" | "supplierOrganizationId" | "trangThai" | "userIds">,
  user: SupplierScopeUserLite | null | undefined,
  workspaces: ReadonlyArray<SupplierScopeWorkspaceLite> = [],
  nccDirectory: ReadonlyArray<SupplierDirectoryLookupLite> = []
): boolean {
  if (!user || !isExternalSupplierRole(user.role)) return false;
  if (order.trangThai === "Nháp" || order.trangThai === "Đã hủy") return false;

  const allowedCodes = resolveSupplierCodesForUser(user, workspaces, nccDirectory);
  const orderMaNcc = stripNccPrefix(order.maNcc).toUpperCase();
  const orderOrgNcc = stripNccPrefix(order.supplierOrganizationId).toUpperCase();

  // If the order explicitly carries another supplier's maNcc, strictly reject.
  if (orderMaNcc) {
    if (allowedCodes.size === 0) return false;
    return allowedCodes.has(orderMaNcc);
  }

  if (orderOrgNcc) {
    if (allowedCodes.size === 0) return false;
    return allowedCodes.has(orderOrgNcc);
  }

  return Boolean(user.id && Array.isArray(order.userIds) && order.userIds.includes(user.id));
}

/**
 * Strictly isolates orders per role:
 * - External supplier (`accessory_supplier` / `supplier` / `partner`): sees ONLY their own `maNcc` orders (never other suppliers or drafts), ignoring any `dataScope === "SYSTEM"` override.
 * - Internal MIMIN admin / planner / accountant / warehouse: sees all orders.
 * - Customer / other internal workspace roles: scoped to their workspace, customer code, or creator.
 */
export function filterOrdersForSupplierIsolation(
  orders: ReadonlyArray<PhieuDatNccPhuLieu>,
  user: SupplierScopeUserLite | null | undefined,
  workspaces: ReadonlyArray<SupplierScopeWorkspaceLite> = [],
  nccDirectory: ReadonlyArray<SupplierDirectoryLookupLite> = []
): PhieuDatNccPhuLieu[] {
  if (!user) return [];
  const roleNorm = String(user.role || "").trim().toLowerCase();

  // External supplier isolation takes absolute precedence over workspace scope flags.
  if (isExternalSupplierRole(roleNorm)) {
    return orders.filter((order) =>
      isOrderOwnedBySupplier(order, user, workspaces, nccDirectory)
    );
  }

  if (
    INTERNAL_PO_ROLES.has(roleNorm) ||
    workspaces.some((workspace) => workspace.dataScope === "SYSTEM")
  ) {
    return [...orders];
  }

  const organizationIds = new Set(workspaces.map((workspace) => workspace.id));
  const workspaceOrders = orders.filter(
    (order) =>
      organizationIds.has(order.ownerOrganizationId || "") ||
      organizationIds.has(order.supplierOrganizationId || "") ||
      organizationIds.has(order.customerOrganizationId || "")
  );
  if (workspaceOrders.length > 0) return workspaceOrders;

  const identity = String(user.maNV || user.id || user.email || "").trim();
  if (roleNorm === "workshop_customer" || roleNorm === "buyer_customer") {
    return orders.filter((order) => String(order.maKhachHang || "").trim() === identity);
  }

  return orders.filter(
    (order) =>
      (user.name && order.nguoiTao === user.name) ||
      (user.email && order.nguoiTao === user.email)
  );
}
