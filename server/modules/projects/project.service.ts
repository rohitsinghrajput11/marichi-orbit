import mongoose from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { Comment } from "../comments/comment.model.js";
import { Milestone } from "../milestones/milestone.model.js";
import { Organization } from "../organizations/organization.model.js";
import { Release } from "../releases/release.model.js";
import { authorize, fieldAccess, loadVisibleProject, matchingGrants, visibleProjects, workItemFilter } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { Role } from "../roles/role.model.js";
import { grantBinding, revokeBinding } from "../roles/roles.service.js";
import { Sprint } from "../sprints/sprint.model.js";
import { applyTemplate } from "../templates/template.service.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { Workspace } from "../workspaces/workspace.model.js";
import { requestFeedback } from "../client-updates/client-email.service.js";
import { seedProjectWorkItems } from "./project-seed.service.js";
import { ProjectCounter } from "./project-counter.model.js";
import { RateCard } from "../rate-cards/rate-card.model.js";
import { Project } from "./project.model.js";

const TRANSITIONS: Record<string, string[]> = {
  draft: ["planned", "cancelled"],
  planned: ["draft", "active", "on_hold", "cancelled"],
  active: ["on_hold", "completed", "cancelled"],
  on_hold: ["active", "cancelled"],
  completed: ["active"],
  cancelled: [],
  archived: [],
};

const DAY = 24 * 60 * 60 * 1000;

export async function sanitizeProject(user: AuthUser, project: any) {
  const grants = await matchingGrants(user, "project.view", { project });
  const limited = grants.length > 0 && grants.every((g) => g.binding.scopeType === "work_item" || g.role.baseRoleCode === "CT");
  if (limited) return { _id: project._id, code: project.code, name: project.name, type: project.type };

  const access = await fieldAccess(user, project);
  const result = { ...project };
  if (result.serviceDetails) {
    const details = { ...result.serviceDetails };
    if (!access.budgetMoney) {
      delete details.contractValue;
      delete details.budgetAmount;
    }
    if (!access.budgetHours) {
      delete details.budgetHours;
      delete details.alertsSent;
    }
    if (!access.billRates) delete details.rateCardId;
    if (!access.contract) {
      delete details.sowId;
      delete details.billingModel;
    }
    for (const key of ["contractValue", "budgetAmount"]) {
      if (details[key]) details[key] = details[key].toString();
    }
    result.serviceDetails = details;
  }
  if (!access.internal) {
    delete result.customFields;
    delete result.health;
    delete result.restricted;
    delete result.taskSequence;
  }
  return result;
}

export async function customFieldDefs(orgId: string, type: string, entity = "project") {
  const org = await Organization.findById(orgId).lean();
  return (org?.customFields ?? []).filter((f) => f.entity === entity && (f.projectType === "both" || f.projectType === type));
}

export async function validateCustomFields(orgId: string, type: string, values: Record<string, any> = {}, entity = "project") {
  const defs = await customFieldDefs(orgId, type, entity);
  for (const def of defs) {
    const value = values[def.key];
    if (def.required && (value === undefined || value === null || value === "")) throw new HttpError(400, `Custom field ${def.label} is required`);
    if (value === undefined) continue;
    const valid =
      (def.type === "text" && typeof value === "string") ||
      (def.type === "number" && typeof value === "number") ||
      (def.type === "checkbox" && typeof value === "boolean") ||
      (def.type === "date" && !isNaN(Date.parse(value))) ||
      (def.type === "dropdown" && def.options.includes(value)) ||
      (def.type === "user" && mongoose.isValidObjectId(value));
    if (!valid) throw new HttpError(400, `Invalid value for custom field ${def.label}`);
  }
  const unknown = Object.keys(values).filter((k) => !defs.some((d) => d.key === k));
  if (unknown.length) throw new HttpError(400, `Unknown custom fields: ${unknown.join(", ")}`);
}

export function validateTypeDetails(type: string, data: any) {
  if (type === "service") {
    const d = data.serviceDetails ?? {};
    if (!data.clientId) throw new HttpError(400, "Service projects must be linked to a client");
    if (!d.sowId || !d.billingModel || d.contractValue === undefined) {
      throw new HttpError(400, "Service projects require SOW ID, billing model and contract value");
    }
    if (!data.startDate || !data.dueDate) throw new HttpError(400, "Service projects require start and end dates");
  } else {
    const d = data.productDetails ?? {};
    if (!d.productLine || !d.releaseVersion || !d.targetQuarter) {
      throw new HttpError(400, "Product projects require product line, release version and target quarter");
    }
    // product projects can optionally reference a client
  }
  if (data.startDate && data.dueDate && new Date(data.dueDate) < new Date(data.startDate)) {
    throw new HttpError(400, "End date cannot be before start date");
  }
}

function toServiceDetails(details: any) {
  if (!details) return undefined;
  return {
    ...details,
    contractValue: details.contractValue !== undefined ? mongoose.Types.Decimal128.fromString(String(details.contractValue)) : undefined,
    budgetAmount: details.budgetAmount !== undefined ? mongoose.Types.Decimal128.fromString(String(details.budgetAmount)) : undefined,
  };
}

async function nextProjectCode(orgId: string, type: string) {
  const prefix = type === "product" ? "PRD" : "SVC";
  if (!(await ProjectCounter.exists({ orgId, prefix }))) {
    const codes = await Project.find({ orgId, code: new RegExp(`^${prefix}-[0-9]+$`) }).select("code").lean();
    const max = codes.reduce((m, p) => Math.max(m, Number(p.code.split("-")[1])), 0);
    await ProjectCounter.updateOne({ orgId, prefix }, { $setOnInsert: { seq: max } }, { upsert: true }).catch((err) => {
      if (err?.code !== 11000) throw err;
    });
  }
  const counter = await ProjectCounter.findOneAndUpdate({ orgId, prefix }, { $inc: { seq: 1 } }, { returnDocument: "after", upsert: true }).lean();
  return `${prefix}-${String(counter!.seq).padStart(3, "0")}`;
}

export async function listCustomFieldDefs(user: AuthUser, type: string) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  return customFieldDefs(user.orgId, type);
}

export async function listProjects(user: AuthUser, query: any) {
  const filter: Record<string, any> = {};
  if (query.type) filter.type = query.type;
  if (query.status) filter.status = query.status;
  else filter.status = { $ne: "archived" };
  if (query.workspaceId) filter.workspaceId = query.workspaceId;
  if (query.clientId) filter.clientId = query.clientId;
  if (query.health) filter["health.status"] = query.health;
  if (query.search) filter.name = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

  const projects = await visibleProjects(user, filter);
  projects.sort((a: any, b: any) => (a.code > b.code ? 1 : -1));
  const page = projects.slice((query.page - 1) * query.limit, query.page * query.limit);
  const items = [];
  for (const project of page) items.push(await sanitizeProject(user, project));
  return { items, total: projects.length, page: query.page, limit: query.limit };
}

export async function getProject(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  const result: any = await sanitizeProject(user, project);
  if (result.status) {
    const [milestones, openItems, overdueItems] = await Promise.all([
      Milestone.countDocuments({ projectId }),
      WorkItem.countDocuments({ projectId, status: { $nin: ["done", "cancelled", "accepted"] }, archivedAt: null }),
      WorkItem.countDocuments({ projectId, dueDate: { $lt: new Date() }, status: { $nin: ["done", "cancelled", "accepted"] }, archivedAt: null }),
    ]);
    result.summary = { milestones, openItems, overdueItems };
    result.customFieldDefs = user.isExternal ? [] : await customFieldDefs(user.orgId, project.type);
    if (project.clientId) result.clientName = (await Client.findById(project.clientId).select("name").lean())?.name;
  }
  return result;
}

export async function getRoadmap(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  if (project.type !== "product") throw new HttpError(422, "Roadmaps only apply to product projects");
  const access = await workItemFilter(user, project);
  if (access === null) throw new HttpError(404, "Project not found");

  const [epics, releases] = await Promise.all([
    WorkItem.find({ projectId: project._id, type: "epic", archivedAt: null, ...access }).select("key title status priority startDate dueDate releaseId storyPoints").sort({ dueDate: 1 }).lean(),
    Release.find({ projectId: project._id, status: { $ne: "cancelled" } }).select("name version status releaseDate").sort({ releaseDate: 1 }).lean(),
  ]);
  const epicIds = epics.map((e) => e._id);
  const stats = await WorkItem.aggregate([
    { $match: { projectId: project._id, archivedAt: null, ancestorIds: { $in: epicIds }, status: { $ne: "cancelled" } } },
    { $unwind: "$ancestorIds" },
    { $match: { ancestorIds: { $in: epicIds } } },
    {
      $group: {
        _id: "$ancestorIds",
        total: { $sum: 1 },
        done: { $sum: { $cond: [{ $in: ["$status", ["done", "accepted"]] }, 1, 0] } },
        points: { $sum: { $ifNull: ["$storyPoints", 0] } },
        donePoints: { $sum: { $cond: [{ $in: ["$status", ["done", "accepted"]] }, { $ifNull: ["$storyPoints", 0] }, 0] } },
      },
    },
  ]);
  const byEpic = new Map(stats.map((s) => [s._id.toString(), s]));
  return {
    targetQuarter: project.productDetails?.targetQuarter,
    themes: project.productDetails?.roadmap ?? [],
    releases,
    epics: epics.map((e) => {
      const s = byEpic.get(e._id.toString());
      const percent = s?.total ? Math.round((s.done / s.total) * 100) : e.status === "done" ? 100 : 0;
      return { ...e, progress: { total: s?.total ?? 0, done: s?.done ?? 0, points: s?.points ?? 0, donePoints: s?.donePoints ?? 0, percent } };
    }),
  };
}

export async function createProject(user: AuthUser, data: any) {
  const workspace = await Workspace.findOne({ _id: data.workspaceId, orgId: user.orgId, status: "active" }).lean();
  if (!workspace) throw new HttpError(404, "Workspace not found");
  if (data.clientId) {
    const client = await Client.findOne({ _id: data.clientId, orgId: user.orgId, status: "active" }).lean();
    if (!client) throw new HttpError(404, "Client not found");
  }
  await authorize(user, "project.create", { workspaceId: data.workspaceId, clientId: data.clientId });
  validateTypeDetails(data.type, data);
  await validateCustomFields(user.orgId, data.type, data.customFields);

  for (const userId of [data.ownerId, data.projectManagerId].filter(Boolean)) {
    const found = await User.findOne({ _id: userId, orgId: user.orgId, isExternal: false, status: "active" }).lean();
    if (!found) throw new HttpError(400, "Owner and project manager must be active internal users");
  }

  let project: any;
  for (let attempt = 0; attempt < 3 && !project; attempt++) {
    try {
      project = await Project.create({
        ...data,
        code: data.code ?? (await nextProjectCode(user.orgId, data.type)),
        orgId: user.orgId,
        ownerId: data.ownerId ?? user.id,
        serviceDetails: data.type === "service" ? toServiceDetails(data.serviceDetails) : undefined,
        productDetails: data.type === "product" ? data.productDetails : undefined,
        createdBy: user.id,
      });
    } catch (err: any) {
      if (err?.code !== 11000 || data.code) throw err;
    }
  }

  try {
    if (data.projectManagerId) {
      const pmRole = await Role.findOne({ orgId: null, code: "PM" }).lean();
      await grantBinding(user, { userId: data.projectManagerId, roleId: pmRole!._id.toString(), scopeType: "project", scopeId: project._id.toString() }, "project_creation");
    }
    if (data.templateId) await applyTemplate(user, project, data.templateId);
  } catch (err) {
    await RoleBinding.deleteMany({ projectId: project._id });
    await WorkItem.deleteMany({ projectId: project._id });
    await Milestone.deleteMany({ projectId: project._id });
    await Project.deleteOne({ _id: project._id });
    throw err;
  }

  await recordAudit({ user, action: "project.created", entityType: "Project", entityId: project._id, projectId: project._id, after: project.toObject() });

  // Auto-seed default work items (fire-and-forget — never blocks project creation)
  seedProjectWorkItems(project._id.toString()).catch((err) =>
    console.error("[seed] project work items failed", err)
  );

  return sanitizeProject(user, project.toObject());
}

export async function updateProject(user: AuthUser, projectId: string, data: any) {
  const lean = await loadVisibleProject(user, projectId);
  const project = await Project.findById(projectId);
  if (!project) throw new HttpError(404, "Project not found");
  const target = { project: lean };
  const before = project.toObject();

  const basic = ["name", "description", "priority", "startDate", "dueDate", "ownerId", "projectManagerId", "clientReports", "clientId"];
  if (basic.some((f) => data[f] !== undefined) || data.status || data.health) await authorize(user, "project.update", target);

  for (const userId of [data.ownerId, data.projectManagerId].filter(Boolean)) {
    const found = await User.exists({ _id: userId, orgId: user.orgId, isExternal: false, status: "active" });
    if (!found) throw new HttpError(400, "Owner and project manager must be active internal users");
  }
  for (const field of basic) {
    if (data[field] !== undefined) project.set(field, data[field]);
  }
  if (project.startDate && project.dueDate && project.dueDate < project.startDate) throw new HttpError(400, "End date cannot be before start date");

  let completedNow = false;
  if (data.status && data.status !== project.status) {
    if (!TRANSITIONS[project.status]!.includes(data.status)) {
      throw new HttpError(422, `Cannot move project from ${project.status} to ${data.status}`);
    }
    project.status = data.status;
    if (data.status === "completed") {
      project.completedAt = new Date();
      completedNow = true;
      const cutoff = new Date(Date.now() + 30 * DAY);
      await RoleBinding.updateMany(
        { projectId: project._id, roleCode: "CL", status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: cutoff } }] },
        { expiresAt: cutoff }
      );
    }
  }

  if (data.health) {
    project.health = { ...data.health, updatedBy: user.id, updatedAt: new Date() };
  }

  if (data.restricted !== undefined || data.customFields !== undefined || data.wipLimits !== undefined) {
    await authorize(user, "project.settings.manage", target);
    if (data.restricted !== undefined) project.restricted = data.restricted;
    if (data.wipLimits !== undefined) project.set("wipLimits", Object.fromEntries(Object.entries(data.wipLimits).filter(([, v]) => Number(v) > 0)));
    if (data.customFields !== undefined) {
      await validateCustomFields(user.orgId, project.type, data.customFields);
      project.set("customFields", data.customFields);
    }
  }

  if (data.serviceDetails) {
    if (project.type !== "service") throw new HttpError(422, "Service details only apply to service projects");
    const d = data.serviceDetails;
    if (["sowId", "billingModel", "contractValue", "currency"].some((f) => d[f] !== undefined)) await authorize(user, "contract.manage", target);
    if (["budgetHours", "budgetAmount"].some((f) => d[f] !== undefined)) await authorize(user, "budget.manage", target);
    if (d.rateCardId !== undefined) await authorize(user, "rate.manage", target);
    if (d.rateCardId) {
      const card = await RateCard.exists({ _id: d.rateCardId, orgId: user.orgId, status: "active", $or: [{ projectId: project._id }, { projectId: null }] });
      if (!card) throw new HttpError(400, "Rate card must be an active card from your organization");
    }
    const converted = toServiceDetails(d);
    for (const [key, value] of Object.entries(converted ?? {})) {
      if (value !== undefined) project.set(`serviceDetails.${key}`, value);
    }
    if (d.budgetHours !== undefined || d.budgetAmount !== undefined) project.set("serviceDetails.alertsSent", []);
  }

  if (data.productDetails) {
    if (project.type !== "product") throw new HttpError(422, "Product details only apply to product projects");
    const d = data.productDetails;
    if (d.roadmap !== undefined) await authorize(user, "roadmap.manage", target);
    if (["productLine", "releaseVersion", "targetQuarter", "releaseCadence"].some((f) => d[f] !== undefined)) {
      await authorize(user, "project.update", target);
    }
    for (const [key, value] of Object.entries(d)) {
      if (value !== undefined) project.set(`productDetails.${key}`, value);
    }
  }

  await project.save();
  const action = data.serviceDetails?.budgetHours !== undefined || data.serviceDetails?.budgetAmount !== undefined ? "project.budget_changed" : "project.updated";
  await recordAudit({ user, action, entityType: "Project", entityId: project._id, projectId: project._id, before, after: project.toObject() });
  if (completedNow) await requestFeedback(project._id);
  return sanitizeProject(user, project.toObject());
}

export async function changeType(user: AuthUser, projectId: string, data: any) {
  const lean = await loadVisibleProject(user, projectId);
  await authorize(user, "project.settings.manage", { project: lean });
  const project = await Project.findById(projectId);
  if (!project) throw new HttpError(404, "Project not found");
  if (project.type === data.type) throw new HttpError(400, "Project already has this type");

  if (project.typeLockedAt) {
    await authorize(user, "org.settings.manage");
    if (!data.reason) throw new HttpError(400, "A reason is required to override the project type");
  }
  validateTypeDetails(data.type, { ...project.toObject(), ...data });

  const allowed = data.type === "product" ? ["epic", "user_story", "feature", "task", "subtask", "bug"] : ["deliverable", "task", "subtask", "bug", "client_request"];
  const incompatible = await WorkItem.countDocuments({ projectId, type: { $nin: allowed } });
  if (incompatible > 0) throw new HttpError(422, `${incompatible} work item(s) have types not valid for a ${data.type} project`);

  const before = project.toObject();
  project.type = data.type;
  project.clientId = data.type === "service" ? data.clientId : undefined;
  project.set("serviceDetails", data.type === "service" ? toServiceDetails(data.serviceDetails) : undefined);
  project.set("productDetails", data.type === "product" ? data.productDetails : undefined);
  await project.save();

  await recordAudit({
    user,
    action: project.typeLockedAt ? "project.type_override" : "project.type_changed",
    entityType: "Project",
    entityId: project._id,
    projectId: project._id,
    before: { type: before.type },
    after: { type: project.type },
    metadata: { reason: data.reason },
  });
  return sanitizeProject(user, project.toObject());
}

export async function archiveProject(user: AuthUser, projectId: string, archive: boolean) {
  const lean = await loadVisibleProject(user, projectId);
  await authorize(user, "project.archive", { project: lean });
  const project = await Project.findById(projectId);
  if (!project) throw new HttpError(404, "Project not found");

  if (archive) {
    if (project.status === "archived") throw new HttpError(422, "Project is already archived");
    project.statusBeforeArchive = project.status;
    project.status = "archived";
  } else {
    if (project.status !== "archived") throw new HttpError(422, "Project is not archived");
    project.status = (project.statusBeforeArchive as any) ?? "on_hold";
  }
  await project.save();
  await recordAudit({ user, action: archive ? "project.archived" : "project.unarchived", entityType: "Project", entityId: project._id, projectId: project._id });
  return sanitizeProject(user, project.toObject());
}

export async function deleteProject(user: AuthUser, projectId: string) {
  const lean = await loadVisibleProject(user, projectId);
  await authorize(user, "project.delete", { project: lean });
  if (lean.status !== "archived") throw new HttpError(422, "Archive the project before deleting it");
  const approvedTime = await TimeLog.countDocuments({ projectId, status: "approved" });
  if (approvedTime > 0) throw new HttpError(422, "Projects with approved time cannot be deleted");

  await Promise.all([
    WorkItem.deleteMany({ projectId }),
    Milestone.deleteMany({ projectId }),
    Sprint.deleteMany({ projectId }),
    Release.deleteMany({ projectId }),
    Comment.deleteMany({ projectId }),
    TimeLog.deleteMany({ projectId }),
    RoleBinding.updateMany({ projectId }, { status: "revoked", revokedAt: new Date(), revokedBy: user.id }),
  ]);
  await Project.deleteOne({ _id: projectId });
  await recordAudit({ user, action: "project.deleted", entityType: "Project", entityId: lean._id, projectId: lean._id, before: { code: lean.code, name: lean.name } });
}

export async function cloneProject(user: AuthUser, projectId: string, data: any) {
  const source = await loadVisibleProject(user, projectId);
  await authorize(user, "project.create", { workspaceId: source.workspaceId.toString(), clientId: source.clientId?.toString() });

  const { _id, createdAt, updatedAt, code, taskSequence, typeLockedAt, completedAt, statusBeforeArchive, health, ...rest } = source as any;
  const clone = await Project.create({
    ...rest,
    name: data.name ?? `${source.name} (copy)`,
    code: data.code ?? (await nextProjectCode(user.orgId, source.type)),
    status: "draft",
    createdBy: user.id,
    serviceDetails: source.serviceDetails ? { ...source.serviceDetails, alertsSent: [] } : undefined,
  });

  const milestoneMap = new Map<string, any>();
  const milestones = await Milestone.find({ projectId }).lean();
  milestones.sort((a, b) => (a.kind === "phase" ? 0 : 1) - (b.kind === "phase" ? 0 : 1));
  for (const milestone of milestones) {
    const { _id: oldId, createdAt: c, updatedAt: u, phaseId, ...m } = milestone as any;
    const created = await Milestone.create({ ...m, phaseId: phaseId ? milestoneMap.get(phaseId.toString()) : undefined, projectId: clone._id, status: "pending", completedAt: undefined, billingStatus: "not_ready" });
    milestoneMap.set(oldId.toString(), created._id);
  }

  const items = await WorkItem.find({ projectId, archivedAt: null, type: { $ne: "client_request" } }).sort({ depth: 1 }).lean();
  const itemMap = new Map<string, any>();
  let sequence = 0;
  for (const item of items) {
    sequence += 1;
    const newId = new mongoose.Types.ObjectId();
    itemMap.set(item._id.toString(), newId);
    await WorkItem.create({
      _id: newId,
      key: `${clone.code}-${sequence}`,
      title: item.title,
      description: item.description,
      type: item.type,
      status: "todo",
      priority: item.priority,
      orgId: item.orgId,
      projectId: clone._id,
      parentId: item.parentId ? itemMap.get(item.parentId.toString()) : undefined,
      ancestorIds: item.ancestorIds.map((a) => itemMap.get(a.toString())).filter(Boolean),
      depth: item.depth,
      estimateHours: item.estimateHours,
      storyPoints: item.storyPoints,
      acceptanceCriteria: item.acceptanceCriteria.map((c) => ({ text: c.text, done: false })),
      checklist: item.checklist.map((c) => ({ text: c.text, done: false })),
      visibility: item.visibility,
      milestoneId: item.milestoneId ? milestoneMap.get(item.milestoneId.toString()) : undefined,
      labels: item.labels,
      billable: item.billable,
      reporterId: user.id,
      createdBy: user.id,
    });
  }
  clone.taskSequence = sequence;
  if (sequence > 0) clone.typeLockedAt = new Date();
  await clone.save();

  await recordAudit({ user, action: "project.cloned", entityType: "Project", entityId: clone._id, projectId: clone._id, metadata: { sourceProjectId: projectId } });
  return sanitizeProject(user, clone.toObject());
}

export async function listMembers(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  const bindings = await RoleBinding.find({ projectId: project._id, status: "active" }).populate("userId", "name email isExternal designation").lean();
  if (user.isExternal) {
    return bindings.map((b: any) => ({ user: { _id: b.userId?._id, name: b.userId?.name }, roleCode: b.roleCode }));
  }
  return bindings;
}

export async function addMember(user: AuthUser, projectId: string, data: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "project.member.manage", { project });
  return grantBinding(user, { ...data, scopeType: data.workItemId ? "work_item" : "project", scopeId: data.workItemId ?? projectId });
}

export async function removeMember(user: AuthUser, projectId: string, bindingId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "project.member.manage", { project });
  const binding = await RoleBinding.findOne({ _id: bindingId, projectId });
  if (!binding) throw new HttpError(404, "Member not found");
  return revokeBinding(user, bindingId, "Removed from project");
}

export async function assignTeam(user: AuthUser, projectId: string, teamId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "project.member.manage", { project });
  const { Team } = await import("../teams/team.model.js");
  const team = await Team.findOne({ _id: teamId, orgId: user.orgId }).lean();
  if (!team) throw new HttpError(404, "Team not found");

  const memberRole = await Role.findOne({ orgId: null, code: "TM" }).lean();
  if (!memberRole) throw new HttpError(500, "Team Member role not found");

  const memberIds = [...new Set([...(team.memberIds ?? []).map(String), ...(team.leadId ? [team.leadId.toString()] : [])])];
  const existing = await RoleBinding.find({ projectId: project._id, status: "active", userId: { $in: memberIds } }).select("userId").lean();
  const existingIds = new Set(existing.map((b) => b.userId.toString()));

  let added = 0;
  for (const memberId of memberIds) {
    if (existingIds.has(memberId)) continue;
    await grantBinding(user, { userId: memberId, roleId: memberRole._id.toString(), scopeType: "project", scopeId: projectId }, "team_assignment");
    added++;
  }
  await recordAudit({ user, action: "project.team_assigned", entityType: "Project", entityId: project._id, projectId: project._id, metadata: { teamId, teamName: team.name, added } });
  return { added, total: memberIds.length, teamName: team.name };
}
