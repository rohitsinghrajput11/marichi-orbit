export const PERMISSIONS: { code: string; sensitivity: "public" | "internal" | "confidential" | "restricted" }[] = [
  { code: "org.settings.view", sensitivity: "internal" },
  { code: "org.settings.manage", sensitivity: "internal" },
  { code: "org.sso.manage", sensitivity: "internal" },
  { code: "org.billing.manage", sensitivity: "internal" },
  { code: "org.audit.view", sensitivity: "internal" },
  { code: "org.audit.export", sensitivity: "internal" },
  { code: "user.view", sensitivity: "internal" },
  { code: "user.invite", sensitivity: "public" },
  { code: "user.update", sensitivity: "internal" },
  { code: "user.deactivate", sensitivity: "internal" },
  { code: "role.view", sensitivity: "public" },
  { code: "role.manage", sensitivity: "internal" },
  { code: "binding.manage", sensitivity: "public" },
  { code: "integration.manage", sensitivity: "internal" },
  { code: "apitoken.create", sensitivity: "internal" },
  { code: "workspace.view", sensitivity: "internal" },
  { code: "workspace.manage", sensitivity: "internal" },
  { code: "client.view", sensitivity: "public" },
  { code: "client.manage", sensitivity: "internal" },
  { code: "contract.view", sensitivity: "confidential" },
  { code: "contract.manage", sensitivity: "confidential" },
  { code: "project.create", sensitivity: "internal" },
  { code: "project.view", sensitivity: "public" },
  { code: "project.update", sensitivity: "internal" },
  { code: "project.settings.manage", sensitivity: "internal" },
  { code: "project.member.manage", sensitivity: "internal" },
  { code: "project.archive", sensitivity: "internal" },
  { code: "project.delete", sensitivity: "internal" },
  { code: "template.manage", sensitivity: "internal" },
  { code: "milestone.manage", sensitivity: "internal" },
  { code: "roadmap.manage", sensitivity: "internal" },
  { code: "release.manage", sensitivity: "internal" },
  { code: "sprint.manage", sensitivity: "internal" },
  { code: "risk.manage", sensitivity: "internal" },
  { code: "task.view", sensitivity: "public" },
  { code: "task.create", sensitivity: "internal" },
  { code: "task.update", sensitivity: "public" },
  { code: "task.update.own", sensitivity: "public" },
  { code: "task.assign", sensitivity: "internal" },
  { code: "task.assign.self", sensitivity: "internal" },
  { code: "task.delete", sensitivity: "internal" },
  { code: "task.bulk", sensitivity: "internal" },
  { code: "task.share", sensitivity: "internal" },
  { code: "request.create", sensitivity: "public" },
  { code: "comment.create", sensitivity: "public" },
  { code: "comment.internal.view", sensitivity: "internal" },
  { code: "comment.delete.any", sensitivity: "internal" },
  { code: "file.upload", sensitivity: "public" },
  { code: "file.download", sensitivity: "public" },
  { code: "file.delete.any", sensitivity: "internal" },
  { code: "time.log.own", sensitivity: "public" },
  { code: "time.view.team", sensitivity: "internal" },
  { code: "time.approve", sensitivity: "internal" },
  { code: "time.unlock", sensitivity: "internal" },
  { code: "budget.view", sensitivity: "confidential" },
  { code: "budget.manage", sensitivity: "confidential" },
  { code: "rate.view", sensitivity: "restricted" },
  { code: "rate.manage", sensitivity: "restricted" },
  { code: "margin.view", sensitivity: "restricted" },
  { code: "invoice.export", sensitivity: "restricted" },
  { code: "cr.create", sensitivity: "public" },
  { code: "cr.approve.internal", sensitivity: "internal" },
  { code: "cr.approve.client", sensitivity: "public" },
  { code: "deliverable.submit", sensitivity: "internal" },
  { code: "deliverable.accept", sensitivity: "public" },
  { code: "report.view.own", sensitivity: "public" },
  { code: "report.view.project", sensitivity: "public" },
  { code: "report.view.portfolio", sensitivity: "internal" },
  { code: "report.view.financial", sensitivity: "confidential" },
  { code: "report.export", sensitivity: "public" },
];

export const PRODUCT_ONLY_PERMISSIONS = ["roadmap.manage", "release.manage", "sprint.manage"];

export const SERVICE_ONLY_PERMISSIONS = [
  "contract.view",
  "contract.manage",
  "budget.manage",
  "invoice.export",
  "cr.create",
  "cr.approve.internal",
  "cr.approve.client",
  "deliverable.submit",
  "deliverable.accept",
  "request.create",
];

export const APPROVAL_PERMISSIONS = ["time.approve", "cr.approve.internal", "cr.approve.client", "deliverable.accept", "rate.manage"];

export const READ_PERMISSIONS = [
  "org.settings.view",
  "org.audit.view",
  "org.audit.export",
  "user.view",
  "role.view",
  "workspace.view",
  "client.view",
  "contract.view",
  "project.view",
  "task.view",
  "comment.internal.view",
  "file.download",
  "time.view.team",
  "budget.view",
  "rate.view",
  "margin.view",
  "invoice.export",
  "report.view.own",
  "report.view.project",
  "report.view.portfolio",
  "report.view.financial",
  "report.export",
  "project.archive",
];

export const ROLE_COLUMNS = ["SA", "OA", "SEC", "EX", "FN", "PG", "AM", "PM", "PD", "TL", "TM", "CL", "CT", "GU"];

export const MATRIX: [string, string][] = [
  ["org.settings.manage", "YC------------"],
  ["org.sso.manage", "Y-Y-----------"],
  ["org.audit.view", "Y-Y-----------"],
  ["org.audit.export", "Y-Y-----------"],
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
  ["roadmap.manage", "YY---Y-CY-----"],
  ["release.manage", "YY---Y-CY-----"],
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
  ["org.settings.view", "YYYYYYYYYYY---"],
  ["org.billing.manage", "Y-------------"],
  ["user.view", "YYYYYYYYYYY---"],
  ["user.update", "YYY-----------"],
  ["role.view", "YYY--YYYYY-Y--"],
  ["apitoken.create", "YY------------"],
  ["workspace.view", "YY-YYYY-------"],
  ["template.manage", "YY---Y--------"],
  ["file.delete.any", "YY---YYYY-----"],
  ["report.view.own", "YYYYYYYYYYYYYY"],
];

export const CONDITIONS: Record<string, Record<string, string[] | { use: string; conditions: string[] } | "none">> = {
  SA: { "time.log.own": ["project_member"] },
  OA: {
    "org.settings.manage": [],
    "role.manage": ["org_admin_roles"],
    "time.log.own": ["project_member"],
    "budget.view": ["org_admin_budgets"],
  },
  SEC: { "binding.manage": ["revoke_only"] },
  EX: { "rate.view": ["aggregate_only"], "cr.approve.internal": ["above_executive_threshold"] },
  FN: {
    "client.manage": ["billing_fields_only"],
    "task.view": ["billable_only"],
    "time.log.own": ["project_member"],
    "time.approve": ["finance_team_submitter"],
    "cr.approve.internal": ["amount_limit"],
  },
  PG: {
    "user.invite": ["tier_at_or_below"],
    "binding.manage": ["tier_at_or_below"],
    "workspace.manage": [],
    "time.approve": [],
    "budget.manage": ["workspace_finance_enabled"],
    "margin.view": ["workspace_finance_enabled"],
    "report.view.financial": ["workspace_finance_enabled"],
  },
  AM: {
    "user.invite": ["tier_at_or_below"],
    "binding.manage": ["tier_at_or_below"],
    "rate.view": ["bill_rates_only"],
    "time.approve": [],
    "invoice.export": [],
    "report.view.portfolio": [],
  },
  PM: {
    "user.invite": ["tier_at_or_below"],
    "binding.manage": ["tier_at_or_below"],
    "client.view": [],
    "contract.view": [],
    "budget.view": ["hours_only"],
    "project.archive": ["project_owner"],
    "roadmap.manage": "none",
    "release.manage": [],
    "time.approve": [],
  },
  PD: {
    "user.invite": ["tier_at_or_below"],
    "binding.manage": ["tier_at_or_below"],
    "project.settings.manage": [],
    "project.member.manage": ["tier_at_or_below"],
    "project.archive": [],
    "budget.view": ["hours_only"],
    "time.approve": [],
  },
  TL: {
    "binding.manage": ["team_member_grant_only"],
    "project.member.manage": ["team_member_grant_only"],
    "milestone.manage": ["team_scope"],
    "risk.manage": ["team_scope"],
    "task.assign": ["team_scope"],
    "task.delete": ["team_scope"],
    "time.view.team": ["team_scope"],
    "time.approve": ["team_scope"],
    "deliverable.submit": ["team_scope"],
    "report.export": ["team_scope"],
  },
  TM: {
    "task.update": { use: "task.update.own", conditions: ["own_item"] },
    "task.assign": { use: "task.assign.self", conditions: ["self_assign"] },
    "report.view.project": [],
  },
  CL: {
    "user.invite": ["same_client"],
    "binding.manage": ["same_client"],
    "client.view": ["same_client"],
    "contract.view": ["same_client"],
    "project.view": ["same_client"],
    "task.view": ["same_client", "shared_only"],
    "comment.create": ["same_client", "shared_only"],
    "file.upload": ["same_client", "shared_only"],
    "file.download": ["same_client", "shared_only"],
    "cr.create": ["same_client"],
    "cr.approve.client": ["same_client", "client_admin"],
    "deliverable.accept": ["same_client", "client_admin"],
    "report.view.project": ["same_client"],
    "report.export": ["same_client"],
  },
  CT: {
    "project.view": [],
    "task.view": ["assigned_only"],
    "task.update": { use: "task.update.own", conditions: ["assigned_only"] },
    "comment.create": ["assigned_only"],
    "file.upload": ["assigned_only"],
    "file.download": ["assigned_only"],
  },
  GU: {
    "task.view": ["shared_only"],
    "file.download": ["shared_only"],
    "report.view.project": ["shared_only"],
  },
};

export const EXTRA_CONDITIONS: Record<string, Record<string, string[]>> = {
  AM: { "cr.approve.internal": ["amount_limit"] },
  PG: { "cr.approve.internal": ["amount_limit"] },
};

export const SYSTEM_ROLES = [
  { code: "SA", name: "Super Admin", tier: "T1", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"] },
  { code: "OA", name: "Org Admin", tier: "T1", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"] },
  { code: "SEC", name: "Security Admin", tier: "T1", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"] },
  { code: "EX", name: "Executive", tier: "T1", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA", "OA"] },
  { code: "FN", name: "Finance Manager", tier: "T1", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SA"] },
  { code: "AUD", name: "Auditor", tier: "T1", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["SEC", "SA"] },
  { code: "PG", name: "Program / Portfolio Manager", tier: "T2", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["OA", "SA"] },
  { code: "AM", name: "Account / Delivery Manager", tier: "T2", isExternal: false, projectTypes: ["service"], assignableBy: ["OA", "PG", "SA"] },
  { code: "PM", name: "Project Manager", tier: "T3", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["PG", "AM", "OA", "SA"] },
  { code: "PD", name: "Product Manager", tier: "T3", isExternal: false, projectTypes: ["product"], assignableBy: ["PG", "OA", "SA"] },
  { code: "TL", name: "Team Lead", tier: "T3", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["PM", "PG", "OA", "SA"] },
  { code: "TM", name: "Team Member", tier: "T3", isExternal: false, projectTypes: ["product", "service"], assignableBy: ["PM", "TL", "PD", "PG", "AM", "OA", "SA"] },
  { code: "CL", name: "Client Admin / Stakeholder", tier: "T4", isExternal: true, projectTypes: ["service"], assignableBy: ["AM", "PM", "CL", "OA", "SA"] },
  { code: "CT", name: "Contractor", tier: "T4", isExternal: true, projectTypes: ["product", "service"], assignableBy: ["PM", "OA", "SA"] },
  { code: "GU", name: "Guest / Project Viewer", tier: "T4", isExternal: true, projectTypes: ["product", "service"], assignableBy: ["PM", "AM", "PG", "OA", "SA"] },
];

export const AUDITOR_PERMISSIONS = ["org.audit.view", "org.audit.export", "org.settings.view", "user.view", "role.view", "report.view.own"];

export const TIER_SCOPES: Record<string, string[]> = {
  T1: ["organization"],
  T2: ["workspace", "client"],
  T3: ["project"],
  T4: ["project", "work_item"],
};

export const TIER_RANK: Record<string, number> = { T1: 4, T2: 3, T3: 2, T4: 1 };

export const EXTERNAL_EXPIRY_DAYS: Record<string, { default: number; max: number }> = {
  CL: { default: 365, max: 730 },
  CT: { default: 182, max: 365 },
  GU: { default: 90, max: 90 },
  AUD: { default: 90, max: 365 },
};

export const TWO_PERSON_ROLES = ["SA", "FN", "SEC"];

export function buildRolePermissions() {
  const result: Record<string, { code: string; conditions: string[] }[]> = {};
  for (const role of ROLE_COLUMNS) result[role] = [];

  for (const [permission, cells] of MATRIX) {
    ROLE_COLUMNS.forEach((role, index) => {
      const cell = cells[index];
      const extra = EXTRA_CONDITIONS[role]?.[permission] ?? [];
      if (cell === "Y") {
        result[role]!.push({ code: permission, conditions: extra });
      }
      if (cell === "C") {
        const rule = CONDITIONS[role]?.[permission];
        if (rule === undefined) throw new Error(`Missing condition for ${role} ${permission}`);
        if (rule === "none") return;
        if (Array.isArray(rule)) result[role]!.push({ code: permission, conditions: [...rule, ...extra] });
        else result[role]!.push({ code: rule.use, conditions: rule.conditions });
      }
    });
  }

  result.AUD = AUDITOR_PERMISSIONS.map((code) => ({ code, conditions: [] }));
  return result;
}
