import type { ProjectType, ScopeType } from "../../shared/enums.js";
import { PERMISSION_MAP } from "./catalogue.js";

export type RoleTier = "T1" | "T2" | "T3" | "T4";

export const TIER_SCOPES: Record<RoleTier, ScopeType[]> = {
  T1: ["organization"],
  T2: ["workspace", "client"],
  T3: ["project"],
  T4: ["project", "work_item"],
};

/** Higher number = more privileged tier. A granter may only grant at or below its own tier. */
export const TIER_RANK: Record<RoleTier, number> = { T1: 4, T2: 3, T3: 2, T4: 1 };

export interface ConditionRef {
  code: string;
  params?: Record<string, string | number | boolean>;
}

export interface GrantDef {
  permission: string;
  conditions: ConditionRef[];
}

export interface SystemRoleDef {
  code: string;
  name: string;
  tier: RoleTier;
  description: string;
  isExternal: boolean;
  projectTypes: ProjectType[];
  /** B6 "Assigned by". SA may assign any role. */
  assignableBy: string[];
  /** IN-3: the only role whose org-level binding survives a project's Restricted flag. */
  restrictedBypass?: boolean;
  /** Expiry rules for bindings (RB-7, B9.3, B6). */
  requiresExpiry?: boolean;
  defaultExpiryDays?: number;
  maxExpiryDays?: number;
  /** Granting this role needs a second Super Admin (B10 two-person rule). */
  twoPersonGrant?: boolean;
  grants: GrantDef[];
}

/** Column order of the PRD B7 matrix. Auditor (AUD) has no B7 column; see AUD_GRANTS. */
export const MATRIX_COLUMNS = ["SA", "OA", "SEC", "EX", "FN", "PG", "AM", "PM", "PD", "TL", "TM", "CL", "CT", "GU"] as const;
type MatrixRole = (typeof MATRIX_COLUMNS)[number];

/**
 * PRD B7 role–permission matrix, transcribed mechanically from the document.
 * Y = ● allowed across the bound scope, C = ○ allowed with a condition, - = not allowed.
 */
export const B7_MATRIX: [string, string][] = [
  ["org.settings.manage", "YC------------"],
  ["org.sso.manage", "Y-Y-----------"],
  ["org.audit.view / export", "Y-Y-----------"],
  ["user.invite", "YY---CCCC--C--"],
  ["user.deactivate", "YYY-----------"],
  ["role.manage", "YC------------"],
  ["binding.manage", "YYC--CCCCC-C--"],
  ["integration.manage", "YY------------"],
  ["workspace.manage", "YY---C--------"],
  ["client.view", "YY-YYYYC---C--"],
  ["client.manage", "YY--C-Y-------"],
  ["contract.view", "YY-YYYYC---C--"],
  ["contract.manage", "Y---Y-Y-------"],
  ["project.create", "YY---YYYY-----"],
  ["project.view", "YY-YYYYYYYYCCY"],
  ["project.update", "YY---YYYY-----"],
  ["project.settings.manage", "YY---YYYC-----"],
  ["project.member.manage", "YY---YYYCC----"],
  ["project.archive", "YY---YYCC-----"],
  ["project.delete", "Y-------------"],
  ["milestone.manage", "YY---YYYYC----"],
  ["roadmap / release.manage", "YY---Y-CY-----"],
  ["sprint.manage", "YY---Y-YYY----"],
  ["risk.manage", "YY---YYYYC----"],
  ["task.view", "YY-YCYYYYYYCCC"],
  ["task.create", "YY---YYYYYY---"],
  ["task.update", "YY---YYYYYC-C-"],
  ["task.assign", "YY---YYYYCC---"],
  ["task.delete", "YY---YYYYC----"],
  ["task.bulk", "YY---YYYYY----"],
  ["task.share", "YY---YYYY-----"],
  ["request.create", "-----------Y--"],
  ["comment.create", "YY-YYYYYYYYCC-"],
  ["comment.internal.view", "YY-YYYYYYYY---"],
  ["comment.delete.any", "YY---YYYY-----"],
  ["file.upload", "YY--YYYYYYYCC-"],
  ["file.download", "YY-YYYYYYYYCCC"],
  ["time.log.own", "CC--CYYYYYY-Y-"],
  ["time.view.team", "YY-YYYYYYC----"],
  ["time.approve", "Y---CCCCCC----"],
  ["time.unlock", "Y---Y---------"],
  ["budget.view", "YC-YYYYCC-----"],
  ["budget.manage", "Y---YCY-------"],
  ["rate.view", "Y--CY-C-------"],
  ["rate.manage", "Y---Y---------"],
  ["margin.view", "Y--YYCY-------"],
  ["invoice.export", "Y---Y-C-------"],
  ["cr.create", "YY---YYY---C--"],
  ["cr.approve.internal", "Y--CCYY-------"],
  ["cr.approve.client", "-----------C--"],
  ["deliverable.submit", "YY---YYY-C----"],
  ["deliverable.accept", "-----------C--"],
  ["report.view.project", "YY-YYYYYYYCC-C"],
  ["report.view.portfolio", "YY-YYYC-------"],
  ["report.view.financial", "Y--YYCY-------"],
  ["report.export", "YY-YYYYYYC-C--"],
];

/**
 * Catalogue permissions that B7 does not list. Assignments follow the B5 descriptions and B6 role
 * purposes; each is documented in the README ("RBAC assumptions").
 */
export const SUPPLEMENTAL_MATRIX: [string, string][] = [
  ["org.settings.view", "YYYYYYYYYYY---"],
  ["org.billing.manage", "Y-------------"],
  ["user.view", "YYYYYYYYYYY---"],
  ["user.update", "YYY-----------"], // same row as user.deactivate (B5 groups them)
  ["role.view", "YYY--YYYYY-Y--"], // everyone who can grant bindings must be able to see roles
  ["apitoken.create", "YY------------"], // B5 groups it with integration.manage
  ["workspace.view", "YY-YYYY-------"],
  ["template.manage", "YY---Y--------"], // bindable at Org/Workspace only
  ["file.delete.any", "YY---YYYY-----"], // mirrors comment.delete.any
  ["report.view.own", "YYYYYYYYYYYYYY"],
  ["budget.approve", "Y---Y---------"], // B10: budget increase approver = FN
  ["budget.approve.executive", "Y--Y----------"], // B10: EX above 20 % increase
];

/** Rows that B7 merges into one line. */
const ROW_EXPANSION: Record<string, string[]> = {
  "org.audit.view / export": ["org.audit.view", "org.audit.export"],
  "roadmap / release.manage": ["roadmap.manage", "release.manage"],
};

type CellOverride = ConditionRef[] | { permission: string; conditions: ConditionRef[] } | "deny";

const c = (code: string, params?: ConditionRef["params"]): ConditionRef => (params ? { code, params } : { code });

/**
 * B7 matrix notes: what each ○ means. Every C cell must have an entry (asserted in tests).
 * An empty array means the ○ is fully covered by global rules (not_self on approvals, role-level
 * project type, or the binding's own scope) and needs no extra condition.
 */
export const CONDITIONAL_CELLS: Record<MatrixRole, Record<string, CellOverride>> = {
  SA: { "time.log.own": [c("project_member")] },
  OA: {
    "org.settings.manage": [c("excludes_security")],
    "role.manage": [c("org_flag", { flag: "delegateRoleManagementToOrgAdmin" })],
    "time.log.own": [c("project_member")],
    "budget.view": [c("org_flag", { flag: "delegateBudgetViewToOrgAdmin" })],
  },
  SEC: { "binding.manage": [c("revoke_only_or_auditor_grant")] },
  EX: {
    "rate.view": [c("aggregate_only")],
    "cr.approve.internal": [c("amount_above_executive_threshold")],
  },
  FN: {
    "client.manage": [c("billing_fields_only")],
    "task.view": [c("billable_only")],
    "time.log.own": [c("project_member")],
    "time.approve": [c("finance_team_submitter")],
    "cr.approve.internal": [c("amount_limit")],
  },
  PG: {
    "user.invite": [c("tier_at_or_below")],
    "binding.manage": [c("tier_at_or_below")],
    "workspace.manage": [], // only the bound workspace (scope inherent)
    "time.approve": [], // not_self (global); receives PMs' own timesheets
    "budget.manage": [c("workspace_finance_enabled")],
    "margin.view": [c("workspace_finance_enabled")],
    "report.view.financial": [c("workspace_finance_enabled")],
  },
  AM: {
    "user.invite": [c("tier_at_or_below")],
    "binding.manage": [c("tier_at_or_below")],
    "rate.view": [c("bill_rates_only")],
    "time.approve": [],
    "invoice.export": [c("client_scope_binding")],
    "report.view.portfolio": [], // own client accounts (scope inherent)
  },
  PM: {
    "user.invite": [c("tier_at_or_below")],
    "binding.manage": [c("tier_at_or_below")],
    "client.view": [c("read_only_own_client")],
    "contract.view": [c("read_only_own_client")],
    "budget.view": [c("hours_only")],
    "project.archive": [c("project_owner")],
    "roadmap.manage": "deny", // "roadmap.manage read-only on Product projects"
    "release.manage": [],
    "time.approve": [],
  },
  PD: {
    "user.invite": [c("tier_at_or_below")],
    "binding.manage": [c("tier_at_or_below")],
    "project.settings.manage": [], // PD role is product-only (role-level project type)
    "project.member.manage": [c("tier_at_or_below")],
    "project.archive": [],
    "budget.view": [c("effort_only")],
    "time.approve": [],
  },
  TL: {
    "binding.manage": [c("grant_team_member_only")],
    "project.member.manage": [c("grant_team_member_only")],
    "milestone.manage": [c("team_scope")],
    "risk.manage": [c("team_scope")],
    "task.assign": [c("team_scope")],
    "task.delete": [c("team_scope")],
    "time.view.team": [c("team_scope")],
    "time.approve": [c("team_scope")],
    "deliverable.submit": [c("team_scope")],
    "report.export": [c("team_scope")],
  },
  TM: {
    "task.update": { permission: "task.update.own", conditions: [c("own_item")] },
    "task.assign": { permission: "task.assign.self", conditions: [c("self_assign")] },
    "report.view.project": [c("non_financial")],
  },
  CL: {
    "user.invite": [c("same_client_grant")],
    "binding.manage": [c("same_client_grant")],
    "client.view": [c("same_client")],
    "contract.view": [c("same_client")],
    "project.view": [c("same_client")],
    "task.view": [c("same_client"), c("shared_only")],
    "comment.create": [c("same_client"), c("shared_only")],
    "file.upload": [c("same_client"), c("shared_only")],
    "file.download": [c("same_client"), c("shared_only")],
    "cr.create": [c("same_client")],
    "cr.approve.client": [c("same_client"), c("client_admin")],
    "deliverable.accept": [c("same_client"), c("client_admin")],
    "report.view.project": [c("same_client"), c("shared_progress_only")],
    "report.export": [c("same_client")],
  },
  CT: {
    "project.view": [c("name_code_only")],
    "task.view": [c("assigned_only")],
    "task.update": { permission: "task.update.own", conditions: [c("assigned_only")] },
    "comment.create": [c("assigned_only")],
    "file.upload": [c("assigned_only")],
    "file.download": [c("assigned_only")],
  },
  GU: {
    "task.view": [c("shared_only")],
    "file.download": [c("shared_only")],
    "report.view.project": [c("shared_only")],
  },
};

/**
 * B10 / B22 value limits apply to cr.approve.internal even where B7 shows ●
 * (proposed: AM ≤ ₹5,00,000; PG ≤ ₹10,00,000). Limits are org settings; null = unlimited.
 */
const EXTRA_CONDITIONS: Partial<Record<MatrixRole, Record<string, ConditionRef[]>>> = {
  AM: { "cr.approve.internal": [c("amount_limit")] },
  PG: { "cr.approve.internal": [c("amount_limit")] },
};

/** Auditor: "Time-bound read-only access to audit logs and selected projects" (B6). Projects are
 * granted separately through Guest/Project Viewer bindings. */
const AUD_GRANTS = ["org.audit.view", "org.audit.export", "org.settings.view", "user.view", "role.view", "report.view.own"];

interface RoleMeta extends Omit<SystemRoleDef, "grants"> {}

export const ROLE_META: Record<string, RoleMeta> = {
  SA: { code: "SA", name: "Super Admin", tier: "T1", description: "Full control of the tenant: security, SSO, roles, audit. Break-glass owner.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"], restrictedBypass: true, twoPersonGrant: true },
  OA: { code: "OA", name: "Org Admin", tier: "T1", description: "Day-to-day administration: users, workspaces, templates, workflows. No security policy changes.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"] },
  SEC: { code: "SEC", name: "Security Admin", tier: "T1", description: "SSO, 2FA, session policy, access reviews, audit export. No project data.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"], twoPersonGrant: true },
  EX: { code: "EX", name: "Executive", tier: "T1", description: "Read-only view of all projects, portfolio and financial dashboards.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA", "OA"] },
  FN: { code: "FN", name: "Finance Manager", tier: "T1", description: "Rates, budgets, timesheet unlock, invoicing exports, margin.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"], twoPersonGrant: true },
  AUD: { code: "AUD", name: "Auditor", tier: "T1", description: "Time-bound read-only access to audit logs and selected projects.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SEC", "SA"], requiresExpiry: true, defaultExpiryDays: 90, maxExpiryDays: 365 },
  PG: { code: "PG", name: "Program / Portfolio Manager", tier: "T2", description: "Owns a workspace: creates projects, staffs teams, approves CRs internally, portfolio reports.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["OA"] },
  AM: { code: "AM", name: "Account / Delivery Manager", tier: "T2", description: "Owns a client account: contracts, budgets, CRs, deliverable submission, client relationship.", isExternal: false, projectTypes: ["service"], assignableBy: ["OA", "PG"] },
  PM: { code: "PM", name: "Project Manager", tier: "T3", description: "Runs a project: plans, writes and assigns tasks, milestones, sprints, risks, approves time.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["PG", "AM", "OA"] },
  PD: { code: "PD", name: "Product Manager", tier: "T3", description: "Owns a Product project's roadmap, releases, epics, stories and priorities.", isExternal: false, projectTypes: ["product"], assignableBy: ["PG", "OA"] },
  TL: { code: "TL", name: "Team Lead", tier: "T3", description: "Breaks down and assigns work within the team, reviews work, approves team time.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["PM", "PG", "OA"] },
  TM: { code: "TM", name: "Team Member", tier: "T3", description: "Does the work: updates own tasks, logs time, comments, uploads files.", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["PM", "TL", "PG", "AM", "OA", "PD"] },
  CL: { code: "CL", name: "Client Admin / Stakeholder", tier: "T4", description: "External. Sees shared items, raises requests, accepts deliverables, approves client-side CRs.", isExternal: true, projectTypes: ["service"], assignableBy: ["AM", "PM", "CL", "OA"], requiresExpiry: true, defaultExpiryDays: 365, maxExpiryDays: 730 },
  CT: { code: "CT", name: "Contractor", tier: "T4", description: "External. Works only on assigned tasks and logs own time.", isExternal: true, projectTypes: ["product", "service"], assignableBy: ["PM", "OA"], requiresExpiry: true, defaultExpiryDays: 182, maxExpiryDays: 365 },
  GU: { code: "GU", name: "Guest / Project Viewer", tier: "T4", description: "Read-only view of a project's shared data; no internal comments.", isExternal: true, projectTypes: ["product", "service"], assignableBy: ["PM", "OA", "AM", "PG"], requiresExpiry: true, defaultExpiryDays: 90, maxExpiryDays: 90 },
};

export const SYSTEM_ROLE_CODES = Object.keys(ROLE_META);

/** Default roles whose holders must enrol TOTP (AU-3: Admin, Finance and PM roles). Org-configurable. */
export const DEFAULT_MFA_ROLE_CODES = ["SA", "OA", "SEC", "EX", "FN", "AUD", "PG", "AM", "PM", "PD"];

function expandRows(rows: [string, string][]): [string, string][] {
  return rows.flatMap(([perm, cells]) => (ROW_EXPANSION[perm] ?? [perm]).map((p): [string, string] => [p, cells]));
}

export function buildSystemRoles(): SystemRoleDef[] {
  const rows = [...expandRows(B7_MATRIX), ...SUPPLEMENTAL_MATRIX];
  const grantsByRole = new Map<string, GrantDef[]>(SYSTEM_ROLE_CODES.map((code) => [code, []]));

  for (const [permission, cells] of rows) {
    if (!PERMISSION_MAP.has(permission)) throw new Error(`Matrix references unknown permission ${permission}`);
    MATRIX_COLUMNS.forEach((role, idx) => {
      const cell = cells[idx];
      if (cell === "-") return;
      const extra = EXTRA_CONDITIONS[role]?.[permission] ?? [];
      if (cell === "Y") {
        grantsByRole.get(role)!.push({ permission, conditions: [...extra] });
        return;
      }
      const override = CONDITIONAL_CELLS[role][permission];
      if (override === undefined) throw new Error(`No condition mapping for ○ cell ${role} × ${permission}`);
      if (override === "deny") return;
      if (Array.isArray(override)) grantsByRole.get(role)!.push({ permission, conditions: [...override, ...extra] });
      else grantsByRole.get(role)!.push({ permission: override.permission, conditions: override.conditions });
    });
  }
  grantsByRole.set("AUD", AUD_GRANTS.map((permission) => ({ permission, conditions: [] })));

  return SYSTEM_ROLE_CODES.map((code) => ({ ...ROLE_META[code]!, grants: grantsByRole.get(code)! }));
}
