import { parse } from "csv-parse/sync";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { createUserToken, revokeAllSessions } from "../auth/auth.service.js";
import { notify, sendEmail } from "../notifications/notification.service.js";
import { inviteEmail, forcePasswordResetEmail } from "../notifications/email-templates.js";
import { Project } from "../projects/project.model.js";
import { authorize, can } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { Role } from "../roles/role.model.js";
import { grantBinding, resolveScope } from "../roles/roles.service.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { User } from "./user.model.js";

const APP_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";

export async function listUsers(user: AuthUser, query: any) {
  await authorize(user, "user.view");
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.status) filter.status = query.status;
  if (query.isExternal !== undefined) filter.isExternal = query.isExternal === "true";
  if (query.clientId) filter.clientId = query.clientId;
  if (query.search) {
    const pattern = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  const showPersonal = await can(user, "user.update");
  const [items, total] = await Promise.all([
    User.find(filter)
      .select(showPersonal ? "" : "-phone")
      .sort({ name: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  return { items, total, page: query.page, limit: query.limit };
}

export async function getUser(user: AuthUser, userId: string) {
  if (userId !== user.id) await authorize(user, "user.view");
  const found = await User.findOne({ _id: userId, orgId: user.orgId }).lean();
  if (!found) throw new HttpError(404, "User not found");
  if (userId !== user.id && !(await can(user, "user.update"))) delete (found as any).phone;
  return found;
}

export async function inviteUser(user: AuthUser, data: any, sendInvite = true) {
  const scopeId = data.scopeType === "organization" ? user.orgId : data.scopeId;
  const target = await resolveScope(user.orgId, data.scopeType, scopeId);
  await authorize(user, "user.invite", target);

  if (user.isExternal) {
    if (!data.isExternal || data.clientId !== user.clientId) {
      throw new HttpError(403, "Client users can only invite users of their own company");
    }
  }
  const role = await Role.findById(data.roleId).lean();
  if (!role) throw new HttpError(404, "Role not found");
  if (data.isExternal && role.baseRoleCode === "CL" && !data.clientId) {
    throw new HttpError(400, "clientId is required for client users");
  }

  const existing = await User.findOne({ email: data.email.toLowerCase() });
  if (existing) throw new HttpError(409, "A user with this email already exists");

  const invited = await User.create({
    orgId: user.orgId,
    email: data.email,
    name: data.name,
    isExternal: data.isExternal ?? false,
    clientId: data.clientId,
    isClientAdmin: data.isClientAdmin ?? false,
    designation: data.designation,
    department: data.department,
    status: "invited",
    invitedBy: user.id,
  });

  try {
    await grantBinding(
      user,
      { userId: invited._id.toString(), roleId: data.roleId, scopeType: data.scopeType, scopeId, expiresAt: data.expiresAt },
      "invitation"
    );
  } catch (err) {
    await User.deleteOne({ _id: invited._id });
    throw err;
  }

  if (sendInvite) {
    const token = await createUserToken(invited._id, "invitation", 72 * 60);
    const { Organization } = await import("../organizations/organization.model.js");
    const org = await Organization.findById(user.orgId).lean();
    const orgName = org?.name ?? "Marichi Orbit";
    await sendEmail(invited.email, `You're invited to ${orgName}`, inviteEmail(invited.name, orgName, user.name, `${APP_URL}/accept-invitation?token=${token}`));
  }
  await recordAudit({ user, action: "user.invited", entityType: "User", entityId: invited._id, after: { email: invited.email, role: role.code, scopeType: data.scopeType, scopeId } });
  return invited;
}

export async function bulkInvite(user: AuthUser, csvText: string) {
  const rows = parse(csvText, { columns: true, skip_empty_lines: true, trim: true }) as Record<string, string>[];
  if (rows.length > 500) throw new HttpError(400, "At most 500 rows per import");
  const roles = await Role.find({ $or: [{ orgId: null }, { orgId: user.orgId }], status: "active" }).lean();

  const results = [];
  for (const [index, row] of rows.entries()) {
    try {
      const role = roles.find((r) => r.code === row.roleCode);
      if (!row.email || !row.name || !role) throw new HttpError(400, "email, name and a valid roleCode are required");
      const invited = await inviteUser(user, {
        email: row.email,
        name: row.name,
        roleId: role._id.toString(),
        scopeType: row.scopeType || "organization",
        scopeId: row.scopeId || undefined,
        isExternal: row.isExternal === "true",
        clientId: row.clientId || undefined,
        designation: row.designation || undefined,
        department: row.department || undefined,
        expiresAt: row.expiresAt ? new Date(row.expiresAt) : undefined,
      });
      results.push({ row: index + 2, email: row.email, status: "invited", userId: invited._id });
    } catch (err: any) {
      results.push({ row: index + 2, email: row.email, status: "failed", error: err.message });
    }
  }
  return { total: rows.length, invited: results.filter((r) => r.status === "invited").length, results };
}

export async function resendInvitation(user: AuthUser, userId: string) {
  await authorize(user, "user.invite");
  const invited = await User.findOne({ _id: userId, orgId: user.orgId, status: "invited" });
  if (!invited) throw new HttpError(404, "Pending invitation not found");
  const token = await createUserToken(invited._id, "invitation", 72 * 60);
  const { Organization } = await import("../organizations/organization.model.js");
  const org = await Organization.findById(invited.orgId).lean();
  const orgName = org?.name ?? "Marichi Orbit";
  await sendEmail(invited.email, `You're invited to ${orgName}`, inviteEmail(invited.name, orgName, "Marichi Orbit", `${APP_URL}/accept-invitation?token=${token}`));
}

export async function updateUser(user: AuthUser, userId: string, data: any) {
  if (userId !== user.id) await authorize(user, "user.update");
  const target = await User.findOne({ _id: userId, orgId: user.orgId });
  if (!target) throw new HttpError(404, "User not found");

  const before = target.toObject();
  const fields = userId === user.id && !(await can(user, "user.update"))
    ? ["name", "phone", "avatar", "emailNotifications"]
    : ["name", "phone", "avatar", "designation", "department", "capacityHoursPerWeek", "leaveEntitlementDaysPerYear", "isClientAdmin", ...(userId === user.id ? ["emailNotifications"] : [])];
  for (const field of fields) {
    if (data[field] !== undefined) target.set(field, data[field]);
  }
  if (target.isExternal) {
    if (data.emailNotifications === false) {
      throw new HttpError(400, "Email notifications are compulsory for client accounts and cannot be disabled");
    }
    target.emailNotifications = true;
  }
  await target.save();
  await recordAudit({ user, action: "user.updated", entityType: "User", entityId: target._id, before, after: target.toObject() });
  return target;
}

async function flagOpenTasks(user: AuthUser, userId: string) {
  const openTasks = await WorkItem.find({ assigneeId: userId, status: { $nin: ["done", "cancelled", "accepted"] } }).lean();
  if (openTasks.length === 0) return 0;
  await WorkItem.updateMany({ _id: { $in: openTasks.map((t) => t._id) } }, { needsReassignment: true });
  const projectIds = [...new Set(openTasks.map((t) => t.projectId.toString()))];
  const projects = await Project.find({ _id: { $in: projectIds } }).lean();
  for (const project of projects) {
    await notify({
      userIds: [project.projectManagerId],
      orgId: user.orgId,
      type: "general",
      title: `Tasks need reassignment in ${project.code}`,
      message: `${openTasks.filter((t) => t.projectId.toString() === project._id.toString()).length} open task(s) were assigned to a deactivated user`,
      projectId: project._id,
    });
  }
  return openTasks.length;
}

export async function changeStatus(user: AuthUser, userId: string, status: "active" | "suspended" | "deactivated", reason?: string) {
  await authorize(user, "user.deactivate");
  if (userId === user.id) throw new HttpError(422, "You cannot change your own status");
  const target = await User.findOne({ _id: userId, orgId: user.orgId });
  if (!target) throw new HttpError(404, "User not found");
  if (target.status === "deactivated") throw new HttpError(422, "Deactivated users cannot be changed");

  const before = target.status;
  target.status = status;
  if (status === "deactivated") target.deactivatedAt = new Date();
  await target.save();

  let flaggedTasks = 0;
  if (status !== "active") await revokeAllSessions(target._id);
  if (status === "deactivated") {
    await RoleBinding.updateMany({ userId: target._id, status: { $ne: "revoked" } }, { status: "revoked", revokedAt: new Date(), revokedBy: user.id });
    flaggedTasks = await flagOpenTasks(user, userId);
  }

  await recordAudit({ user, action: `user.${status}`, entityType: "User", entityId: target._id, before: { status: before }, after: { status }, metadata: { reason, flaggedTasks } });
  return { user: target, flaggedTasks };
}

export async function revokeSessions(user: AuthUser, userId: string) {
  await authorize(user, "user.deactivate");
  if (!(await User.exists({ _id: userId, orgId: user.orgId }))) throw new HttpError(404, "User not found");
  await revokeAllSessions(userId);
  await recordAudit({ user, action: "user.sessions_revoked", entityType: "User", entityId: userId });
}

export async function forcePasswordReset(user: AuthUser, userId: string) {
  await authorize(user, "user.update");
  if (userId === user.id) throw new HttpError(422, "You cannot force-reset your own password");
  const target = await User.findOne({ _id: userId, orgId: user.orgId, status: "active", isExternal: false });
  if (!target) throw new HttpError(404, "Active internal user not found");
  const { createUserToken } = await import("../auth/auth.service.js");
  const token = await createUserToken(target._id, "password_reset", 24 * 60);
  const resetUrl = `${APP_URL}/reset-password?token=${token}`;
  await sendEmail(target.email, "Password reset requested for your Marichi Orbit account", forcePasswordResetEmail(target.name, resetUrl));
  await recordAudit({ user, action: "user.force_password_reset", entityType: "User", entityId: target._id });
}

export async function exportUsers(user: AuthUser, query: any) {
  await authorize(user, "user.view");
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.status) filter.status = query.status;
  if (query.isExternal !== undefined) filter.isExternal = query.isExternal === "true";
  const users = await User.find(filter).sort({ name: 1 }).lean();
  const rows = [
    ["Name", "Email", "Designation", "Department", "Status", "External", "Capacity (h/wk)", "Leave Entitlement (days/yr)", "Last Login", "Created"],
    ...users.map((u: any) => [
      u.name,
      u.email,
      u.designation ?? "",
      u.department ?? "",
      u.status,
      u.isExternal ? "Yes" : "No",
      u.capacityHoursPerWeek ?? 40,
      u.leaveEntitlementDaysPerYear ?? "",
      u.lastLoginAt ? new Date(u.lastLoginAt).toISOString().slice(0, 10) : "",
      new Date(u.createdAt).toISOString().slice(0, 10),
    ]),
  ];
  return rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
}
