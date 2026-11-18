import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { notify } from "../notifications/notification.service.js";
import { Project } from "../projects/project.model.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { Workspace } from "../workspaces/workspace.model.js";
import { authorize, can, explain, matchingGrants, type AccessTarget } from "./authorization.service.js";
import { FieldPolicy } from "./field-policy.model.js";
import { RoleBinding } from "./role-binding.model.js";
import { Role } from "./role.model.js";
import { EXTERNAL_EXPIRY_DAYS, PERMISSIONS, TIER_SCOPES, TWO_PERSON_ROLES } from "./roles.data.js";
import { SeparationOfDutiesRule } from "./separation-of-duties-rule.model.js";

const DAY = 24 * 60 * 60 * 1000;

export async function resolveScope(orgId: string, scopeType: string, scopeId: string): Promise<AccessTarget> {
  if (scopeType === "organization") {
    if (scopeId !== orgId) throw new HttpError(404, "Scope not found");
    return {};
  }
  if (scopeType === "workspace") {
    const workspace = await Workspace.findOne({ _id: scopeId, orgId }).lean();
    if (!workspace) throw new HttpError(404, "Workspace not found");
    return { workspaceId: scopeId };
  }
  if (scopeType === "client") {
    const client = await Client.findOne({ _id: scopeId, orgId }).lean();
    if (!client) throw new HttpError(404, "Client not found");
    return { clientId: scopeId };
  }
  if (scopeType === "project") {
    const project = await Project.findOne({ _id: scopeId, orgId }).lean();
    if (!project) throw new HttpError(404, "Project not found");
    return { project };
  }
  const workItem = await WorkItem.findOne({ _id: scopeId, orgId }).lean();
  if (!workItem) throw new HttpError(404, "Work item not found");
  const project = await Project.findById(workItem.projectId).lean();
  return { project, workItem };
}

export async function listRoles(user: AuthUser) {
  await authorize(user, "role.view");
  return Role.find({ $or: [{ orgId: null }, { orgId: user.orgId }] })
    .sort({ isSystem: -1, tier: 1, code: 1 })
    .lean();
}

export async function getRole(user: AuthUser, roleId: string) {
  await authorize(user, "role.view");
  const role = await Role.findOne({ _id: roleId, $or: [{ orgId: null }, { orgId: user.orgId }] }).lean();
  if (!role) throw new HttpError(404, "Role not found");
  return role;
}

function checkPermissionsForRole(role: { isExternal: boolean }, codes: string[]) {
  for (const code of codes) {
    const permission = PERMISSIONS.find((p) => p.code === code);
    if (!permission) throw new HttpError(400, `Unknown permission: ${code}`);
    if (role.isExternal && (permission.sensitivity === "internal" || permission.sensitivity === "restricted")) {
      throw new HttpError(422, `Permission ${code} cannot be granted to an external role`);
    }
  }
}

export async function createCustomRole(user: AuthUser, data: any) {
  await authorize(user, "role.manage");
  const source = await Role.findOne({ _id: data.sourceRoleId, isSystem: true }).lean();
  if (!source) throw new HttpError(404, "Source system role not found");

  const count = await Role.countDocuments({ orgId: user.orgId, status: { $ne: "retired" } });
  if (count >= 100) throw new HttpError(422, "Custom role limit (100) reached");

  const removed: string[] = data.removePermissions ?? [];
  const added: string[] = data.addPermissions ?? [];
  checkPermissionsForRole(source, added);

  const permissions: { code: string; conditions: string[] }[] = [
    ...source.permissions.filter((p) => !removed.includes(p.code)),
    ...added.filter((code) => !source.permissions.some((p) => p.code === code)).map((code) => ({ code, conditions: [] })),
  ];

  const role = await Role.create({
    code: data.code,
    name: data.name,
    description: data.description,
    orgId: user.orgId,
    tier: source.tier,
    isSystem: false,
    isExternal: source.isExternal,
    projectTypes: data.projectTypes ?? source.projectTypes,
    baseRoleCode: source.baseRoleCode,
    assignableBy: source.assignableBy,
    permissions,
    status: "pending_approval",
    reviewAt: new Date(Date.now() + 365 * DAY),
    createdBy: user.id,
  });
  await recordAudit({ user, action: "role.created", entityType: "Role", entityId: role._id, after: role.toObject() });
  return role;
}

export async function updateCustomRole(user: AuthUser, roleId: string, data: any) {
  await authorize(user, "role.manage");
  const role = await Role.findOne({ _id: roleId, orgId: user.orgId });
  if (!role) throw new HttpError(404, "Role not found");
  if (role.isSystem) throw new HttpError(422, "System roles cannot be edited");

  const before = role.toObject();
  if (data.permissions) {
    checkPermissionsForRole(role, data.permissions);
    const addsSensitive = data.permissions.some(
      (code: string) =>
        !role.permissions.some((p) => p.code === code) &&
        ["confidential", "restricted"].includes(PERMISSIONS.find((p) => p.code === code)?.sensitivity ?? "")
    );
    role.permissions = data.permissions.map((code: string) => role.permissions.find((p) => p.code === code) ?? { code, conditions: [] });
    role.version += 1;
    if (addsSensitive) {
      role.status = "pending_approval";
      role.pendingChangeBy = user.id as any;
    }
  }
  if (data.name) role.name = data.name;
  if (data.description !== undefined) role.description = data.description;
  await role.save();
  await recordAudit({ user, action: "role.updated", entityType: "Role", entityId: role._id, before, after: role.toObject() });
  return role;
}

export async function approveRole(user: AuthUser, roleId: string) {
  await authorize(user, "role.manage");
  const role = await Role.findOne({ _id: roleId, orgId: user.orgId, status: "pending_approval" });
  if (!role) throw new HttpError(404, "Pending role not found");
  if (role.createdBy?.toString() === user.id) throw new HttpError(403, "You cannot approve a role you designed");
  if (role.pendingChangeBy?.toString() === user.id) throw new HttpError(403, "You cannot approve your own change to this role");
  role.status = "active";
  role.approvedBy = user.id as any;
  await role.save();
  await recordAudit({ user, action: "role.approved", entityType: "Role", entityId: role._id });
  return role;
}

export async function retireRole(user: AuthUser, roleId: string) {
  await authorize(user, "role.manage");
  const role = await Role.findOne({ _id: roleId, orgId: user.orgId });
  if (!role) throw new HttpError(404, "Role not found");
  if (role.isSystem) throw new HttpError(422, "System roles cannot be deleted");
  const inUse = await RoleBinding.countDocuments({ roleId: role._id, status: "active" });
  if (inUse > 0) throw new HttpError(422, `Role is still bound to ${inUse} user(s)`);
  role.status = "retired";
  await role.save();
  await recordAudit({ user, action: "role.retired", entityType: "Role", entityId: role._id });
  return role;
}

async function checkToxicCombinations(orgId: string, targetUser: any, role: any, target: AccessTarget) {
  const existing = await RoleBinding.find({ userId: targetUser._id, status: "active" }).populate("roleId").lean();
  const rules = await SeparationOfDutiesRule.find({ isActive: true, $or: [{ orgId: null }, { orgId }] }).lean();

  for (const rule of rules) {
    const pairs = [
      [rule.roleA, rule.roleB],
      [rule.roleB, rule.roleA],
    ];
    for (const [newRole, otherRole] of pairs) {
      const matchesNew = newRole === role.baseRoleCode || (newRole === "*internal" && !role.isExternal);
      if (!matchesNew) continue;

      let conflict = false;
      if (rule.scope === "same_org") {
        conflict = existing.some((b: any) =>
          otherRole === "*internal" ? !b.roleId?.isExternal : b.roleId?.baseRoleCode === otherRole
        );
      }
      if (rule.scope === "same_service_project") {
        const others = existing.filter((b: any) => b.roleId?.baseRoleCode === otherRole);
        if (others.some((b: any) => b.scopeType === "organization")) {
          conflict = target.project?.type === "service";
        } else {
          const projectIds = others.filter((b: any) => b.scopeType === "project").map((b: any) => b.scopeId);
          conflict = (await Project.countDocuments({ _id: { $in: projectIds }, type: "service" })) > 0;
        }
      }
      if (conflict) {
        if (rule.action === "block") throw new HttpError(422, `Blocked by separation of duties rule: ${rule.name}`);
        await recordAudit({ orgId, action: "sod.flagged", entityType: "User", entityId: targetUser._id, metadata: { rule: rule.name, role: role.code } });
      }
    }
  }
}

export async function grantBinding(user: AuthUser, data: any, source = "manual") {
  const role = await Role.findOne({ _id: data.roleId, status: "active", $or: [{ orgId: null }, { orgId: user.orgId }] }).lean();
  if (!role) throw new HttpError(404, "Role not found");
  const targetUser = await User.findOne({ _id: data.userId, orgId: user.orgId }).lean();
  if (!targetUser || targetUser.status === "deactivated") throw new HttpError(404, "User not found");

  if (!TIER_SCOPES[role.tier]!.includes(data.scopeType)) {
    throw new HttpError(422, `Role ${role.code} cannot be bound at ${data.scopeType} scope`);
  }
  if (role.isExternal !== targetUser.isExternal) {
    throw new HttpError(422, role.isExternal ? "External roles can only be granted to external users" : "External users can only hold external roles");
  }

  const scopeId = data.scopeType === "organization" ? user.orgId : data.scopeId;
  const target = await resolveScope(user.orgId, data.scopeType, scopeId);

  if (target.project && !role.projectTypes.includes(target.project.type)) {
    throw new HttpError(422, `Role ${role.code} is not available on ${target.project.type} projects`);
  }
  if (role.baseRoleCode === "CL") {
    if (!targetUser.clientId || target.project?.clientId?.toString() !== targetUser.clientId.toString()) {
      throw new HttpError(422, "Client users can only be bound to projects of their own client");
    }
  }

  let expiresAt = data.expiresAt ? new Date(data.expiresAt) : undefined;
  const expiryRule = EXTERNAL_EXPIRY_DAYS[role.baseRoleCode];
  if (expiryRule) {
    if (!expiresAt) expiresAt = new Date(Date.now() + expiryRule.default * DAY);
    if (expiresAt.getTime() > Date.now() + expiryRule.max * DAY) {
      throw new HttpError(422, `Access for ${role.code} can last at most ${expiryRule.max} days`);
    }
  }
  if (expiresAt && expiresAt < new Date()) throw new HttpError(400, "Expiry must be in the future");

  await authorize(user, "binding.manage", { ...target, grantRole: role, targetUser, operation: "grant" });

  const grants = await matchingGrants(user, "binding.manage", { ...target, grantRole: role, targetUser, operation: "grant" });
  const granterCodes = grants.map((g) => g.role.baseRoleCode);
  if (!granterCodes.includes("SA") && !granterCodes.some((code) => role.assignableBy.includes(code))) {
    throw new HttpError(403, `Role ${role.code} can only be assigned by: ${role.assignableBy.join(", ")}`);
  }

  await checkToxicCombinations(user.orgId, targetUser, role, target);

  const twoPerson = TWO_PERSON_ROLES.includes(role.baseRoleCode);
  const binding = await RoleBinding.create({
    orgId: user.orgId,
    userId: targetUser._id,
    roleId: role._id,
    roleCode: role.code,
    scopeType: data.scopeType,
    scopeId,
    projectId: target.project?._id,
    status: twoPerson ? "pending_approval" : "active",
    expiresAt,
    grantedBy: user.id,
    reason: data.reason ?? source,
  });

  await recordAudit({
    user,
    action: twoPerson ? "binding.requested" : "binding.granted",
    entityType: "RoleBinding",
    entityId: binding._id,
    projectId: target.project?._id,
    after: binding.toObject(),
  });

  if (twoPerson) {
    const admins = await RoleBinding.find({ orgId: user.orgId, roleCode: "SA", status: "active" }).lean();
    await notify({
      userIds: admins.map((a) => a.userId),
      orgId: user.orgId,
      type: "general",
      title: `Approval needed: ${role.name} grant for ${targetUser.name}`,
      entityType: "RoleBinding",
      entityId: binding._id,
      skipUserId: user.id,
    });
  }
  return binding;
}

export async function approveBinding(user: AuthUser, bindingId: string) {
  const binding = await RoleBinding.findOne({ _id: bindingId, orgId: user.orgId, status: "pending_approval" });
  if (!binding) throw new HttpError(404, "Pending binding not found");
  if (binding.grantedBy?.toString() === user.id || binding.userId.toString() === user.id) {
    throw new HttpError(403, "A second Super Admin must approve this grant");
  }
  const grants = await matchingGrants(user, "binding.manage", {});
  if (!grants.some((g) => g.role.baseRoleCode === "SA")) throw new HttpError(403, "Only a Super Admin can approve this grant");

  binding.status = "active";
  binding.approvedBy = user.id as any;
  await binding.save();
  await recordAudit({ user, action: "binding.approved", entityType: "RoleBinding", entityId: binding._id });
  return binding;
}

export async function revokeBinding(user: AuthUser, bindingId: string, reason?: string) {
  const binding = await RoleBinding.findOne({ _id: bindingId, orgId: user.orgId, status: { $ne: "revoked" } });
  if (!binding) throw new HttpError(404, "Binding not found");
  const target = await resolveScope(user.orgId, binding.scopeType, binding.scopeId.toString());
  const role = await Role.findById(binding.roleId).lean();
  const targetUser = await User.findById(binding.userId).lean();
  await authorize(user, "binding.manage", { ...target, grantRole: role, targetUser, operation: "revoke" });

  binding.status = "revoked";
  binding.revokedAt = new Date();
  binding.revokedBy = user.id as any;
  if (reason) binding.reason = reason;
  await binding.save();
  await recordAudit({ user, action: "binding.revoked", entityType: "RoleBinding", entityId: binding._id, projectId: binding.projectId, metadata: { reason } });
  return binding;
}

export async function listBindings(user: AuthUser, query: any) {
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.userId) filter.userId = query.userId;
  if (query.scopeType) filter.scopeType = query.scopeType;
  if (query.scopeId) filter.scopeId = query.scopeId;
  filter.status = query.status ?? "active";

  if (query.scopeType && query.scopeId) {
    const target = await resolveScope(user.orgId, query.scopeType, query.scopeId);
    const allowed = target.project ? await can(user, "project.view", target) : await can(user, "binding.manage", target);
    if (!allowed) throw new HttpError(404, "Scope not found");
  } else if (query.userId !== user.id) {
    await authorize(user, "binding.manage");
  }

  return RoleBinding.find(filter).populate("userId", "name email isExternal").sort({ createdAt: -1 }).limit(500).lean();
}

export async function listFieldPolicies(user: AuthUser) {
  await authorize(user, "role.view");
  return FieldPolicy.find({ $or: [{ orgId: null }, { orgId: user.orgId }] }).lean();
}

export async function listSodRules(user: AuthUser) {
  await authorize(user, "role.view");
  return SeparationOfDutiesRule.find({ $or: [{ orgId: null }, { orgId: user.orgId }] }).lean();
}

export async function explainAccess(user: AuthUser, query: any) {
  await authorize(user, "binding.manage");
  const subject = await User.findOne({ _id: query.userId, orgId: user.orgId }).lean();
  if (!subject) throw new HttpError(404, "User not found");
  const subjectUser: AuthUser = {
    id: subject._id.toString(),
    orgId: subject.orgId.toString(),
    name: subject.name,
    email: subject.email,
    isExternal: subject.isExternal,
    clientId: subject.clientId ? subject.clientId.toString() : null,
    isClientAdmin: subject.isClientAdmin,
    department: subject.department ?? null,
    sessionId: "",
  };
  const target = query.scopeType ? await resolveScope(user.orgId, query.scopeType, query.scopeId ?? user.orgId) : {};
  return { userStatus: subject.status, ...(await explain(subjectUser, query.permission, target)) };
}
