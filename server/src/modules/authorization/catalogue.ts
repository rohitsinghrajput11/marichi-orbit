import type { ProjectType, ScopeType } from "../../shared/enums.js";

/**
 * Permission catalogue v1 (PRD Part B, Section B5).
 *
 * class      Data classification of what the permission exposes (B9.1). The external guard (B9.3)
 *            denies `internal` and `restricted` permissions to external users regardless of role.
 * scopes     "Bindable scope" column of B5.
 * projectTypes  IN-6: permission is inert on projects of other types.
 * write      Write actions are denied on archived/cancelled projects (project_state condition, B8).
 * approval   Approval permissions carry the global not_self rule (P5, B10).
 * mfa        mfa_recent condition (B8): needs 2FA verified in the current session (≤ 12 h).
 * network    network condition (B8): honours org.security.allowedIpRanges when configured.
 *
 * Codes are never renamed or reused (B12.3). `budget.approve` and `budget.approve.executive` are
 * additions registered through the B12.3 process to implement the B10 "Budget increase" approval row.
 */
export type PermissionClass = "public" | "internal" | "confidential" | "restricted";

export interface PermissionDef {
  code: string;
  description: string;
  class: PermissionClass;
  scopes: ScopeType[];
  projectTypes?: ProjectType[];
  write?: boolean;
  approval?: boolean;
  mfa?: boolean;
  network?: boolean;
}

const ORG: ScopeType[] = ["organization"];
const ANY: ScopeType[] = ["organization", "workspace", "client", "project", "work_item"];
const PROJECT: ScopeType[] = ["project"];
const PROJECT_ITEM: ScopeType[] = ["project", "work_item"];

export const PERMISSIONS: PermissionDef[] = [
  // Organization and administration
  { code: "org.settings.view", description: "View org profile, time zone, holidays, currency", class: "internal", scopes: ORG },
  { code: "org.settings.manage", description: "Change org profile, time zone, holidays, currency", class: "internal", scopes: ORG, write: true, mfa: true, network: true },
  { code: "org.sso.manage", description: "Configure SSO, 2FA policy, session and password policy", class: "internal", scopes: ORG, write: true, mfa: true, network: true },
  { code: "org.billing.manage", description: "Manage the platform subscription and seats", class: "internal", scopes: ORG, write: true, mfa: true, network: true },
  { code: "org.audit.view", description: "View the audit log", class: "internal", scopes: ORG, network: true },
  { code: "org.audit.export", description: "Export the audit log", class: "internal", scopes: ORG, mfa: true, network: true },
  { code: "user.view", description: "View the user directory (internal users only)", class: "internal", scopes: ORG },
  { code: "user.invite", description: "Invite users and set initial role binding", class: "public", scopes: ["organization", "workspace", "client", "project"], write: true },
  { code: "user.update", description: "Edit user profiles", class: "internal", scopes: ORG, write: true, mfa: true },
  { code: "user.deactivate", description: "Suspend or deactivate users", class: "internal", scopes: ORG, write: true, mfa: true },
  { code: "role.view", description: "View roles", class: "public", scopes: ORG },
  { code: "role.manage", description: "Create, edit, retire custom roles", class: "internal", scopes: ORG, write: true, mfa: true },
  { code: "binding.manage", description: "Grant or revoke role bindings within the actor's own scope", class: "public", scopes: ANY, write: true },
  { code: "integration.manage", description: "Manage integrations and webhooks", class: "internal", scopes: ["organization", "project"], write: true, mfa: true },
  { code: "apitoken.create", description: "Create API tokens", class: "internal", scopes: ["organization", "project"], write: true, mfa: true },

  // Workspaces and clients
  { code: "workspace.view", description: "View workspaces", class: "internal", scopes: ["organization", "workspace"] },
  { code: "workspace.manage", description: "Create, edit, archive workspaces", class: "internal", scopes: ["organization", "workspace"], write: true },
  { code: "client.view", description: "View client accounts and contacts", class: "public", scopes: ["organization", "client"] },
  { code: "client.manage", description: "Maintain client accounts and contacts", class: "internal", scopes: ["organization", "client"], write: true },
  { code: "contract.view", description: "View SOW, contract value and billing model", class: "confidential", scopes: ["client", "project"], projectTypes: ["service"] },
  { code: "contract.manage", description: "Edit SOW, contract value and billing model", class: "confidential", scopes: ["client", "project"], projectTypes: ["service"], write: true, mfa: true },

  // Projects and planning
  { code: "project.create", description: "Create a project (type chosen at creation)", class: "internal", scopes: ["organization", "workspace", "client"], write: true },
  { code: "project.view", description: "See project and its non-sensitive data", class: "public", scopes: ANY },
  { code: "project.update", description: "Edit name, dates, status, health, description", class: "internal", scopes: PROJECT, write: true },
  { code: "project.settings.manage", description: "Workflows, custom fields, visibility defaults, Restricted flag", class: "internal", scopes: PROJECT, write: true },
  { code: "project.member.manage", description: "Add or remove members and set their project role", class: "internal", scopes: PROJECT, write: true },
  { code: "project.archive", description: "Archive (reversible) a project", class: "internal", scopes: PROJECT, write: true },
  { code: "project.delete", description: "Permanently delete a project", class: "internal", scopes: PROJECT, write: true, mfa: true },
  { code: "template.manage", description: "Create and edit project and task templates", class: "internal", scopes: ["organization", "workspace"], write: true },
  { code: "milestone.manage", description: "Create and edit phases and milestones", class: "internal", scopes: PROJECT, write: true },
  { code: "roadmap.manage", description: "Manage product roadmap", class: "internal", scopes: PROJECT, projectTypes: ["product"], write: true },
  { code: "release.manage", description: "Manage releases", class: "internal", scopes: PROJECT, projectTypes: ["product"], write: true },
  { code: "sprint.manage", description: "Manage sprints", class: "internal", scopes: PROJECT, projectTypes: ["product"], write: true },
  { code: "risk.manage", description: "Maintain the risk and issue register", class: "internal", scopes: PROJECT, write: true },

  // Work items
  { code: "task.view", description: "View work items in scope (subject to visibility)", class: "public", scopes: PROJECT_ITEM },
  { code: "task.create", description: "Create work items", class: "internal", scopes: PROJECT, write: true },
  { code: "task.update", description: "Edit any work item", class: "public", scopes: PROJECT_ITEM, write: true },
  { code: "task.update.own", description: "Edit items created by or assigned to the user", class: "public", scopes: PROJECT_ITEM, write: true },
  { code: "task.assign", description: "Assign to anyone in project", class: "internal", scopes: PROJECT, write: true },
  { code: "task.assign.self", description: "Assign only to oneself", class: "internal", scopes: PROJECT, write: true },
  { code: "task.delete", description: "Delete or archive work items", class: "internal", scopes: PROJECT, write: true },
  { code: "task.bulk", description: "Bulk edit, bulk import, move between projects", class: "internal", scopes: PROJECT, write: true },
  { code: "task.share", description: "Change visibility between Internal and Shared with client", class: "internal", scopes: PROJECT, write: true },
  { code: "request.create", description: "Raise a client request (client portal)", class: "public", scopes: PROJECT, projectTypes: ["service"], write: true },

  // Collaboration
  { code: "comment.create", description: "Add comments and @mentions", class: "public", scopes: PROJECT_ITEM, write: true },
  { code: "comment.internal.view", description: "See comments marked Internal", class: "internal", scopes: PROJECT },
  { code: "comment.delete.any", description: "Delete or moderate anyone's comment", class: "internal", scopes: PROJECT, write: true },
  { code: "file.upload", description: "Upload attachments", class: "public", scopes: PROJECT_ITEM, write: true },
  { code: "file.download", description: "Download attachments", class: "public", scopes: PROJECT_ITEM },
  { code: "file.delete.any", description: "Delete any attachment", class: "internal", scopes: PROJECT, write: true },

  // Time and finance
  { code: "time.log.own", description: "Log and edit own time before approval", class: "public", scopes: PROJECT_ITEM, write: true },
  { code: "time.view.team", description: "See time logged by others in scope", class: "internal", scopes: PROJECT },
  { code: "time.approve", description: "Approve or reject timesheets in scope", class: "internal", scopes: ["project", "workspace"], write: true, approval: true },
  { code: "time.unlock", description: "Unlock an approved timesheet for correction", class: "internal", scopes: ORG, write: true, mfa: true },
  { code: "budget.view", description: "View budget hours and amounts", class: "confidential", scopes: PROJECT },
  { code: "budget.manage", description: "Change budget hours and amounts (request)", class: "confidential", scopes: PROJECT, projectTypes: ["service"], write: true, mfa: true },
  { code: "budget.approve", description: "Approve budget changes (B10)", class: "confidential", scopes: ["organization", "project"], projectTypes: ["service"], write: true, approval: true, mfa: true },
  { code: "budget.approve.executive", description: "Approve budget increases above the executive threshold (B10)", class: "confidential", scopes: ORG, projectTypes: ["service"], write: true, approval: true, mfa: true },
  { code: "rate.view", description: "View cost and bill rates (Restricted)", class: "restricted", scopes: ["organization", "project"], mfa: true, network: true },
  { code: "rate.manage", description: "Maintain cost and bill rates (Restricted)", class: "restricted", scopes: ["organization", "project"], write: true, approval: true, mfa: true, network: true },
  { code: "margin.view", description: "View cost, margin and profitability (Restricted)", class: "restricted", scopes: ["organization", "workspace", "project"], mfa: true, network: true },
  { code: "invoice.export", description: "Export invoice-ready billable hours", class: "restricted", scopes: ["organization", "client"], projectTypes: ["service"], mfa: true, network: true },

  // Service governance
  { code: "cr.create", description: "Create a change request", class: "public", scopes: PROJECT, projectTypes: ["service"], write: true },
  { code: "cr.approve.internal", description: "Approve a change request on behalf of Marichi Labs", class: "internal", scopes: ["project", "client"], projectTypes: ["service"], write: true, approval: true },
  { code: "cr.approve.client", description: "Approve a change request on behalf of the client", class: "public", scopes: PROJECT, projectTypes: ["service"], write: true, approval: true },
  { code: "deliverable.submit", description: "Submit a deliverable to the client for acceptance", class: "internal", scopes: PROJECT, projectTypes: ["service"], write: true },
  { code: "deliverable.accept", description: "Accept or reject a deliverable (client side)", class: "public", scopes: PROJECT, projectTypes: ["service"], write: true, approval: true },

  // Reporting
  { code: "report.view.own", description: "Personal dashboard and own work", class: "public", scopes: ANY },
  { code: "report.view.project", description: "Project dashboards, burndown, status reports", class: "public", scopes: PROJECT },
  { code: "report.view.portfolio", description: "Cross-project and portfolio dashboards", class: "internal", scopes: ["workspace", "client", "organization"] },
  { code: "report.view.financial", description: "Budget vs. actual, utilization, revenue, margin", class: "confidential", scopes: ["project", "workspace", "client", "organization"] },
  { code: "report.export", description: "Export lists and reports (field security still applied)", class: "public", scopes: ANY },
];

export const PERMISSION_MAP = new Map(PERMISSIONS.map((p) => [p.code, p]));

/**
 * A request for the key permission is also satisfied by the qualified permission, under the
 * implicit condition. e.g. checking `task.update` accepts a `task.update.own` grant when the user
 * created or is assigned to the item (B5 qualifiers).
 */
export const QUALIFIED_ALIASES: Record<string, { code: string; condition: string }[]> = {
  "task.update": [{ code: "task.update.own", condition: "own_item" }],
  "task.assign": [{ code: "task.assign.self", condition: "self_assign" }],
};

export function getPermission(code: string): PermissionDef | undefined {
  return PERMISSION_MAP.get(code);
}
