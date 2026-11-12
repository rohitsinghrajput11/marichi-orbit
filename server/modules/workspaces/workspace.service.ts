import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, can } from "../roles/authorization.service.js";
import { Role } from "../roles/role.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { Workspace } from "./workspace.model.js";

export async function listWorkspaces(user: AuthUser, query: any) {
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.status) filter.status = query.status;
  if (!(await can(user, "workspace.view"))) {
    const bindings = await RoleBinding.find({ userId: user.id, scopeType: "workspace", status: "active" }).lean();
    filter._id = { $in: bindings.map((b) => b.scopeId) };
  }
  return Workspace.find(filter).sort({ name: 1 }).lean();
}

async function loadWorkspace(user: AuthUser, workspaceId: string, permission: string) {
  const workspace = await Workspace.findOne({ _id: workspaceId, orgId: user.orgId });
  if (!workspace || !(await can(user, "workspace.view", { workspaceId }))) throw new HttpError(404, "Workspace not found");
  await authorize(user, permission, { workspaceId });
  return workspace;
}

export async function getWorkspace(user: AuthUser, workspaceId: string) {
  const workspace = await loadWorkspace(user, workspaceId, "workspace.view");
  const projectCount = await Project.countDocuments({ workspaceId, status: { $ne: "archived" } });
  return { ...workspace.toObject(), projectCount };
}

export async function createWorkspace(user: AuthUser, data: any) {
  const hasWorkspaces = await Workspace.exists({ orgId: user.orgId });
  const hasActiveBindings = await RoleBinding.exists({ orgId: user.orgId, status: "active" });
  const isFirstWorkspaceOwner = !user.isExternal && !hasWorkspaces && !hasActiveBindings;

  if (!isFirstWorkspaceOwner) {
    await authorize(user, "workspace.manage");
  }

  const ownerRole = isFirstWorkspaceOwner
    ? await Role.findOne({ orgId: null, code: "SA", status: "active" }).lean()
    : null;
  if (isFirstWorkspaceOwner && !ownerRole) {
    throw new HttpError(500, "The Super Admin role is not configured");
  }

  const workspace = await Workspace.create({ ...data, orgId: user.orgId, createdBy: user.id, financeVisibleToProgramManager: false });
  if (ownerRole) {
    await RoleBinding.create({
      orgId: user.orgId,
      userId: user.id,
      roleId: ownerRole._id,
      roleCode: ownerRole.code,
      scopeType: "organization",
      scopeId: user.orgId,
      reason: "first workspace bootstrap",
    });
  }
  await recordAudit({ user, action: "workspace.created", entityType: "Workspace", entityId: workspace._id, after: workspace.toObject() });
  return workspace;
}

export async function updateWorkspace(user: AuthUser, workspaceId: string, data: any) {
  const workspace = await loadWorkspace(user, workspaceId, "workspace.manage");
  const before = workspace.toObject();
  for (const field of ["name", "description", "type"]) {
    if (data[field] !== undefined) workspace.set(field, data[field]);
  }
  if (data.financeVisibleToProgramManager !== undefined) {
    await authorize(user, "rate.manage");
    workspace.financeVisibleToProgramManager = data.financeVisibleToProgramManager;
  }
  await workspace.save();
  await recordAudit({ user, action: "workspace.updated", entityType: "Workspace", entityId: workspace._id, before, after: workspace.toObject() });
  return workspace;
}

export async function setArchived(user: AuthUser, workspaceId: string, archived: boolean) {
  const workspace = await loadWorkspace(user, workspaceId, "workspace.manage");
  if (archived) {
    const active = await Project.countDocuments({ workspaceId, status: { $in: ["planned", "active", "on_hold"] } });
    if (active > 0) throw new HttpError(422, `Workspace still has ${active} active project(s)`);
  }
  workspace.status = archived ? "archived" : "active";
  await workspace.save();
  await recordAudit({ user, action: archived ? "workspace.archived" : "workspace.restored", entityType: "Workspace", entityId: workspace._id });
  return workspace;
}
