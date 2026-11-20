import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Organization } from "../organizations/organization.model.js";
import { Project } from "../projects/project.model.js";
import { Team } from "../teams/team.model.js";
import { Workspace } from "../workspaces/workspace.model.js";
import { RoleBinding } from "./role-binding.model.js";
import {
  APPROVAL_PERMISSIONS,
  PERMISSIONS,
  PRODUCT_ONLY_PERMISSIONS,
  READ_PERMISSIONS,
  SERVICE_ONLY_PERMISSIONS,
  TIER_RANK,
} from "./roles.data.js";

export interface AccessTarget {
  project?: any;
  workItem?: any;
  workspaceId?: string;
  clientId?: string;
  submittedBy?: string;
  amount?: number;
  grantRole?: any;
  targetUser?: any;
  operation?: "grant" | "revoke";
  subjectUserId?: string;
}

interface Grant {
  binding: any;
  role: any;
  itemConditions: string[];
  conditions: string[];
}

const ITEM_CONDITIONS = ["own_item", "assigned_only", "shared_only", "billable_only"];

const ALIASES: Record<string, string[]> = {
  "task.update": ["task.update", "task.update.own"],
  "task.assign": ["task.assign", "task.assign.self"],
};

const sensitivity = new Map(PERMISSIONS.map((p) => [p.code, p.sensitivity]));

const cache = new WeakMap<AuthUser, { bindings: any[]; org: any; teamMembers?: string[] }>();

const id = (value: any) => (value ? value.toString() : null);

async function getCache(user: AuthUser) {
  let entry = cache.get(user);
  if (!entry) {
    const bindings = await RoleBinding.find({
      userId: user.id,
      orgId: user.orgId,
      status: "active",
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    })
      .populate("roleId")
      .lean();
    const org = await Organization.findById(user.orgId).lean();
    entry = { bindings: bindings.filter((b: any) => b.roleId && b.roleId.status === "active"), org };
    cache.set(user, entry);
  }
  return entry;
}

export function clearAuthorizationCache(user: AuthUser) {
  cache.delete(user);
}

async function teamMembersOf(user: AuthUser) {
  const entry = await getCache(user);
  if (!entry.teamMembers) {
    const teams = await Team.find({ orgId: user.orgId, leadId: user.id }).lean();
    entry.teamMembers = teams.flatMap((t) => t.memberIds.map((m) => m.toString()));
  }
  return entry.teamMembers;
}

function clientTaskMatch(binding: any, target: AccessTarget) {
  const item = target.workItem;
  return binding.scopeType === "client" && !!item && item.visibility === "shared" && !!item.clientId && id(binding.scopeId) === id(item.clientId);
}

function bindingApplies(user: AuthUser, binding: any, permission: string, target: AccessTarget) {
  const scopeId = id(binding.scopeId);
  const project = target.project;
  switch (binding.scopeType) {
    case "organization":
      return scopeId === user.orgId;
    case "workspace":
      return scopeId === id(project?.workspaceId) || scopeId === target.workspaceId;
    case "client":
      return scopeId === id(project?.clientId) || scopeId === target.clientId || clientTaskMatch(binding, target);
    case "project":
      return !!project && scopeId === id(project._id);
    case "work_item":
      if (target.workItem) {
        return scopeId === id(target.workItem._id) || (target.workItem.ancestorIds ?? []).some((a: any) => id(a) === scopeId);
      }
      return !!project && id(binding.projectId) === id(project._id) && ["project.view", "task.view"].includes(permission);
    default:
      return false;
  }
}

async function checkCondition(condition: string, user: AuthUser, grant: Grant, target: AccessTarget) {
  const { org } = await getCache(user);
  const project = target.project;
  const item = target.workItem;
  const subject = target.subjectUserId ?? id(item?.assigneeId);

  switch (condition) {
    case "project_member": {
      const { bindings } = await getCache(user);
      return !!project && bindings.some((b) => b.scopeType === "project" && id(b.scopeId) === id(project._id));
    }
    case "org_admin_roles":
      return !!org?.orgAdminCanManageRoles;
    case "org_admin_budgets":
      return !!org?.orgAdminCanViewBudgets;
    case "revoke_only":
      return target.operation === "revoke" || target.grantRole?.baseRoleCode === "AUD";
    case "above_executive_threshold":
      return target.amount === undefined || target.amount > (org?.executiveCrThreshold ?? 1000000);
    case "amount_limit": {
      const limits: any = org?.crApprovalLimits ?? {};
      const limit = limits[grant.role.baseRoleCode];
      return target.amount === undefined || limit === undefined || limit === null || target.amount <= limit;
    }
    case "finance_team_submitter":
      return !target.targetUser || target.targetUser.department === "finance";
    case "tier_at_or_below":
      return !target.grantRole || TIER_RANK[target.grantRole.tier]! <= TIER_RANK[grant.role.tier]!;
    case "team_member_grant_only": {
      if (!target.grantRole) return true;
      const members = await teamMembersOf(user);
      return target.grantRole.baseRoleCode === "TM" && members.includes(id(target.targetUser?._id) ?? "");
    }
    case "workspace_finance_enabled": {
      const workspaceId = id(project?.workspaceId) ?? target.workspaceId;
      if (!workspaceId) return false;
      const workspace = await Workspace.findById(workspaceId).lean();
      return !!workspace?.financeVisibleToProgramManager;
    }
    case "project_owner":
      return !!project && (id(project.ownerId) === user.id || id(project.projectManagerId) === user.id);
    case "team_scope": {
      if (!subject || subject === user.id) return true;
      const members = await teamMembersOf(user);
      return members.includes(subject);
    }
    case "self_assign":
      return !target.subjectUserId || target.subjectUserId === user.id;
    case "same_client": {
      if (!user.clientId) return false;
      if (target.targetUser) return id(target.targetUser.clientId) === user.clientId && target.grantRole?.baseRoleCode === "CL";
      const clientId = id(project?.clientId) ?? target.clientId ?? id(target.workItem?.clientId);
      return clientId === user.clientId;
    }
    case "client_admin":
      return user.isClientAdmin;
    case "own_item":
      return id(item.createdBy) === user.id || id(item.assigneeId) === user.id;
    case "assigned_only":
      return id(item.assigneeId) === user.id || id(grant.binding.scopeId) === id(item._id);
    case "shared_only":
      return item.visibility === "shared";
    case "billable_only":
      return item.billable === true;
    default:
      return true;
  }
}

const ARCHIVE_PERMISSIONS = ["project.archive", "project.delete"];

export async function matchingGrants(user: AuthUser, permission: string, target: AccessTarget = {}): Promise<Grant[]> {
  const { bindings } = await getCache(user);
  const level = sensitivity.get(permission);
  const project = target.project;

  if (!level) return [];
  if (user.isExternal && (level === "internal" || level === "restricted")) return [];
  if (project && id(project.orgId) !== user.orgId) return [];
  if (project?.type === "service" && PRODUCT_ONLY_PERMISSIONS.includes(permission)) return [];
  if (project?.type === "product" && SERVICE_ONLY_PERMISSIONS.includes(permission)) return [];
  if (project && ["archived", "cancelled"].includes(project.status) && !READ_PERMISSIONS.includes(permission) && !ARCHIVE_PERMISSIONS.includes(permission)) return [];
  if (APPROVAL_PERMISSIONS.includes(permission) && target.submittedBy && target.submittedBy === user.id) return [];

  const codes = ALIASES[permission] ?? [permission];
  const grants: Grant[] = [];

  for (const binding of bindings) {
    const role = binding.roleId;
    if (!bindingApplies(user, binding, permission, target)) continue;
    if (project?.restricted && ["organization", "workspace", "client"].includes(binding.scopeType) && role.baseRoleCode !== "SA") continue;
    if (project && !role.projectTypes.includes(project.type) && !clientTaskMatch(binding, target)) continue;

    for (const granted of role.permissions) {
      if (!codes.includes(granted.code)) continue;
      const grant: Grant = { binding, role, itemConditions: [], conditions: granted.conditions };
      let allowed = true;
      for (const condition of granted.conditions) {
        if (ITEM_CONDITIONS.includes(condition) && !target.workItem) {
          grant.itemConditions.push(condition);
          continue;
        }
        if (!(await checkCondition(condition, user, grant, target))) {
          allowed = false;
          break;
        }
      }
      if (allowed) grants.push(grant);
    }
  }
  return grants;
}

export async function can(user: AuthUser, permission: string, target: AccessTarget = {}) {
  const grants = await matchingGrants(user, permission, target);
  return grants.some((g) => g.itemConditions.length === 0 && (g.binding.scopeType !== "work_item" || target.workItem || permission === "project.view"));
}

export async function authorize(user: AuthUser, permission: string, target: AccessTarget = {}) {
  if (!(await can(user, permission, target))) {
    throw new HttpError(403, `Missing permission: ${permission}`);
  }
}

export async function loadVisibleProject(user: AuthUser, projectId: string) {
  const project = await Project.findOne({ _id: projectId, orgId: user.orgId }).lean();
  if (!project || !(await can(user, "project.view", { project }))) {
    throw new HttpError(404, "Project not found");
  }
  return project;
}

export async function visibleProjects(user: AuthUser, extraFilter: Record<string, any> = {}) {
  const { bindings } = await getCache(user);
  const hasOrgAccess = bindings.some(
    (b) => b.scopeType === "organization" && b.roleId.permissions.some((p: any) => p.code === "project.view")
  );
  const filter: Record<string, any> = { orgId: user.orgId, ...extraFilter };
  if (!hasOrgAccess) {
    filter.$or = [
      { workspaceId: { $in: bindings.filter((b) => b.scopeType === "workspace").map((b) => b.scopeId) } },
      { clientId: { $in: bindings.filter((b) => b.scopeType === "client").map((b) => b.scopeId) } },
      { _id: { $in: bindings.filter((b) => b.scopeType === "project").map((b) => b.scopeId) } },
      { _id: { $in: bindings.filter((b) => b.scopeType === "work_item").map((b) => b.projectId) } },
    ];
  }
  const projects = await Project.find(filter).lean();
  const visible = [];
  for (const project of projects) {
    if (await can(user, "project.view", { project })) visible.push(project);
  }
  return visible;
}

export async function workItemFilter(user: AuthUser, project: any, permission = "task.view") {
  const grants = await matchingGrants(user, permission, { project });
  const parts: Record<string, any>[] = [];
  for (const grant of grants) {
    const conditions: Record<string, any>[] = [];
    if (grant.binding.scopeType === "work_item") {
      conditions.push({ $or: [{ _id: grant.binding.scopeId }, { ancestorIds: grant.binding.scopeId }] });
    }
    for (const condition of grant.itemConditions) {
      if (condition === "shared_only") conditions.push({ visibility: "shared" });
      if (condition === "billable_only") conditions.push({ billable: true });
      if (condition === "assigned_only") conditions.push({ $or: [{ assigneeId: user.id }, { _id: grant.binding.scopeId }] });
      if (condition === "own_item") conditions.push({ $or: [{ assigneeId: user.id }, { createdBy: user.id }] });
    }
    if (conditions.length === 0) return {};
    parts.push({ $and: conditions });
  }
  if (parts.length === 0) return null;
  return { $or: parts };
}

export async function fieldAccess(user: AuthUser, project: any) {
  const budgetGrants = await matchingGrants(user, "budget.view", { project });
  const rateGrants = await matchingGrants(user, "rate.view", { project });
  return {
    internal: !user.isExternal,
    budgetHours: budgetGrants.length > 0,
    budgetMoney: budgetGrants.some((g) => !g.conditions.includes("hours_only")),
    billRates: rateGrants.length > 0,
    costRates: rateGrants.some((g) => !g.conditions.includes("aggregate_only") && !g.conditions.includes("bill_rates_only")),
    margin: await can(user, "margin.view", { project }),
    contract: await can(user, "contract.view", { project }),
  };
}

export async function userPermissions(user: AuthUser, target: AccessTarget = {}) {
  const allowed: string[] = [];
  for (const permission of PERMISSIONS) {
    if (await can(user, permission.code, target)) allowed.push(permission.code);
  }
  return allowed;
}

export async function explain(user: AuthUser, permission: string, target: AccessTarget = {}) {
  const grants = await matchingGrants(user, permission, target);
  return {
    permission,
    allowed: await can(user, permission, target),
    grants: grants.map((g) => ({
      bindingId: g.binding._id,
      role: g.binding.roleCode,
      scopeType: g.binding.scopeType,
      scopeId: g.binding.scopeId,
      conditions: g.conditions,
      pendingItemConditions: g.itemConditions,
    })),
  };
}
