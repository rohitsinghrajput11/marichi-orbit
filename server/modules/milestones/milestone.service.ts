import { requestFeedback } from "../client-updates/client-email.service.js";
import mongoose from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { notify } from "../notifications/notification.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, fieldAccess, loadVisibleProject } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { Milestone } from "./milestone.model.js";

async function withProgress(user: AuthUser, project: any, milestones: any[]) {
  const access = await fieldAccess(user, project);
  const result = [];
  for (const m of milestones) {
    const [total, done] = await Promise.all([
      WorkItem.countDocuments({ milestoneId: m._id, archivedAt: null, status: { $ne: "cancelled" } }),
      WorkItem.countDocuments({ milestoneId: m._id, archivedAt: null, status: { $in: ["done", "accepted"] } }),
    ]);
    const item: any = { ...m, completion: total ? Math.round((done / total) * 100) : 0, itemCount: total };
    if (!access.budgetMoney) delete item.billingAmount;
    else if (item.billingAmount) item.billingAmount = item.billingAmount.toString();
    result.push(item);
  }
  return result;
}

export async function listMilestones(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  const milestones = await Milestone.find({ projectId: project._id }).sort({ dueDate: 1 }).lean();
  return withProgress(user, project, milestones);
}

async function loadMilestone(user: AuthUser, milestoneId: string) {
  const milestone = await Milestone.findOne({ _id: milestoneId, orgId: user.orgId });
  if (!milestone) throw new HttpError(404, "Milestone not found");
  const project = await loadVisibleProject(user, milestone.projectId.toString());
  return { milestone, project };
}

async function validate(project: any, data: any) {
  if (data.phaseId) {
    const phase = await Milestone.findOne({ _id: data.phaseId, projectId: project._id, kind: "phase" }).lean();
    if (!phase) throw new HttpError(400, "Phase not found in this project");
  }
  if (data.startDate && data.dueDate && new Date(data.dueDate) < new Date(data.startDate)) {
    throw new HttpError(400, "Due date cannot be before start date");
  }
  if ((data.isBillingMilestone || data.billingAmount !== undefined) && project.type !== "service") {
    throw new HttpError(422, "Billing milestones only apply to service projects");
  }
}

export async function createMilestone(user: AuthUser, projectId: string, data: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "milestone.manage", { project, subjectUserId: data.ownerId });
  await validate(project, data);
  if (data.isBillingMilestone || data.billingAmount !== undefined) await authorize(user, "contract.manage", { project });

  const milestone = await Milestone.create({
    ...data,
    billingAmount: data.billingAmount !== undefined ? mongoose.Types.Decimal128.fromString(String(data.billingAmount)) : undefined,
    orgId: user.orgId,
    projectId: project._id,
  });
  await recordAudit({ user, action: "milestone.created", entityType: "Milestone", entityId: milestone._id, projectId: project._id });
  return milestone;
}

export async function updateMilestone(user: AuthUser, milestoneId: string, data: any) {
  const { milestone, project } = await loadMilestone(user, milestoneId);
  await authorize(user, "milestone.manage", { project, subjectUserId: milestone.ownerId?.toString() });
  await validate(project, { ...milestone.toObject(), ...data });
  if (data.isBillingMilestone !== undefined || data.billingAmount !== undefined) await authorize(user, "contract.manage", { project });

  if (milestone.billingStatus === "invoiced" && data.status !== undefined && data.status !== milestone.status) {
    throw new HttpError(422, "An invoiced milestone cannot change status");
  }
  const before = milestone.toObject();
  for (const field of ["name", "description", "kind", "phaseId", "ownerId", "startDate", "dueDate", "status", "isBillingMilestone"]) {
    if (data[field] !== undefined) milestone.set(field, data[field]);
  }
  if (data.billingAmount !== undefined) milestone.billingAmount = mongoose.Types.Decimal128.fromString(String(data.billingAmount));
  const justCompleted = data.status === "completed" && before.status !== "completed";
  if (data.status === "completed" && !milestone.completedAt) milestone.completedAt = new Date();
  if (milestone.status === "completed" && milestone.isBillingMilestone && milestone.billingStatus !== "invoiced") milestone.billingStatus = "ready_for_invoice";
  await milestone.save();
  await recordAudit({ user, action: "milestone.updated", entityType: "Milestone", entityId: milestone._id, projectId: project._id, before, after: milestone.toObject() });
  if (justCompleted) await requestFeedback(project._id, milestone._id);
  return milestone;
}

export async function deleteMilestone(user: AuthUser, milestoneId: string) {
  const { milestone, project } = await loadMilestone(user, milestoneId);
  await authorize(user, "milestone.manage", { project, subjectUserId: milestone.ownerId?.toString() });
  const linked = await WorkItem.countDocuments({ milestoneId: milestone._id, archivedAt: null });
  if (linked > 0) throw new HttpError(422, `Milestone still has ${linked} linked item(s)`);
  await Milestone.deleteOne({ _id: milestone._id });
  await recordAudit({ user, action: "milestone.deleted", entityType: "Milestone", entityId: milestone._id, projectId: project._id });
}

export async function markInvoiced(user: AuthUser, milestoneId: string) {
  const { milestone, project } = await loadMilestone(user, milestoneId);
  await authorize(user, "invoice.export", { project, clientId: project.clientId?.toString() });
  if (milestone.billingStatus !== "ready_for_invoice") throw new HttpError(422, "Milestone is not ready for invoicing");
  milestone.billingStatus = "invoiced";
  await milestone.save();
  await recordAudit({ user, action: "milestone.invoiced", entityType: "Milestone", entityId: milestone._id, projectId: project._id });
  return milestone;
}

export async function checkMilestoneCompletion(user: AuthUser | null, milestoneId: any) {
  const milestone = await Milestone.findById(milestoneId);
  if (!milestone || milestone.status === "completed") return;
  const deliverables = await WorkItem.find({ milestoneId, type: "deliverable", archivedAt: null, status: { $ne: "cancelled" } }).lean();
  if (deliverables.length === 0 || deliverables.some((d) => d.status !== "accepted")) return;

  milestone.status = "completed";
  milestone.completedAt = new Date();
  if (milestone.isBillingMilestone && milestone.billingStatus !== "invoiced") milestone.billingStatus = "ready_for_invoice";
  await milestone.save();
  await recordAudit({ user, orgId: milestone.orgId, action: "milestone.completed", entityType: "Milestone", entityId: milestone._id, projectId: milestone.projectId });
  await requestFeedback(milestone.projectId, milestone._id);

  if (milestone.isBillingMilestone) {
    const project = await Project.findById(milestone.projectId).lean();
    const finance = await RoleBinding.find({ orgId: milestone.orgId, roleCode: "FN", status: "active" }).lean();
    await notify({
      userIds: finance.map((b) => b.userId),
      orgId: milestone.orgId,
      type: "billing_milestone_ready",
      title: `Billing milestone ready for invoice: ${project?.code} ${milestone.name}`,
      entityType: "Milestone",
      entityId: milestone._id,
      projectId: milestone.projectId,
    });
    await recordAudit({ user, orgId: milestone.orgId, action: "milestone.billing_flagged", entityType: "Milestone", entityId: milestone._id, projectId: milestone.projectId });
  }
}
