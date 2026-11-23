import mongoose from "mongoose";
import { withTransaction } from "../../config/db.js";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { checkBudgetAlerts } from "../finance/finance.service.js";
import { notify } from "../notifications/notification.service.js";
import { Project } from "../projects/project.model.js";
import { fromPaise, toPaise } from "../rate-cards/rate-card.service.js";
import { authorize, fieldAccess, loadVisibleProject } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { ChangeRequest } from "./change-request.model.js";

async function shape(user: AuthUser, project: any, cr: any) {
  const access = await fieldAccess(user, project);
  const result = { ...cr, estimatedCost: cr.estimatedCost?.toString() };
  const involved = [cr.requestedBy?.toString(), cr.assessedBy?.toString()].includes(user.id);
  if (!access.budgetMoney && !user.isExternal && !involved) delete result.estimatedCost;
  if (user.isExternal) delete result.proposedTasks;
  return result;
}

async function loadCr(user: AuthUser, crId: string) {
  const cr = await ChangeRequest.findOne({ _id: crId, orgId: user.orgId });
  if (!cr) throw new HttpError(404, "Change request not found");
  const project = await loadVisibleProject(user, cr.projectId.toString());
  if (user.isExternal) await authorize(user, "cr.create", { project });
  return { cr, project };
}

async function clientAdmins(project: any) {
  const bindings = await RoleBinding.find({ projectId: project._id, roleCode: "CL", status: "active" }).populate("userId", "isClientAdmin").lean();
  return bindings.filter((b: any) => b.userId?.isClientAdmin).map((b: any) => b.userId._id);
}

export async function createChangeRequest(user: AuthUser, projectId: string, data: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "cr.create", { project });
  let cr: any;
  for (let attempt = 0; attempt < 5 && !cr; attempt++) {
    const numbers = await ChangeRequest.find({ projectId: project._id }).select("number").lean();
    const next = numbers.reduce((max, c) => Math.max(max, Number(c.number.split("-")[1]) || 0), 0) + 1;
    try {
      cr = await ChangeRequest.create({
        number: `CR-${String(next).padStart(3, "0")}`,
        title: data.title,
        description: data.description,
        sourceRequestId: data.sourceRequestId,
        orgId: user.orgId,
        projectId: project._id,
        requestedBy: user.id,
      });
    } catch (err: any) {
      if (err?.code !== 11000 || attempt === 4) throw err;
    }
  }
  await recordAudit({ user, action: "cr.raised", entityType: "ChangeRequest", entityId: cr._id, projectId: project._id });
  await notify({ userIds: [project.projectManagerId], orgId: user.orgId, type: "cr_update", title: `${project.code} ${cr.number} raised: ${cr.title}`, entityType: "ChangeRequest", entityId: cr._id, projectId: project._id, skipUserId: user.id });
  return cr;
}

export async function listChangeRequests(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  if (project.type !== "service") throw new HttpError(422, "Change requests only apply to service projects");
  if (user.isExternal) await authorize(user, "cr.create", { project });
  const filter: Record<string, any> = { projectId: project._id };
  if (query.status) filter.status = query.status;
  const crs = await ChangeRequest.find(filter).sort({ createdAt: -1 }).lean();
  return Promise.all(crs.map((cr) => shape(user, project, cr)));
}

export async function getChangeRequest(user: AuthUser, crId: string) {
  const { cr, project } = await loadCr(user, crId);
  return shape(user, project, cr.toObject());
}

export async function assessChangeRequest(user: AuthUser, crId: string, data: any) {
  const { cr, project } = await loadCr(user, crId);
  if (user.isExternal) throw new HttpError(403, "Impact is recorded by the project team");
  await authorize(user, "project.update", { project });
  if (!["raised", "impact_assessed"].includes(cr.status)) throw new HttpError(422, "Impact can only be recorded before internal approval");

  const before = cr.toObject();
  cr.scopeImpact = data.scopeImpact;
  cr.hoursImpact = data.hoursImpact;
  cr.estimatedCost = mongoose.Types.Decimal128.fromString(String(data.estimatedCost));
  cr.newEndDate = data.newEndDate;
  cr.set("proposedTasks", data.proposedTasks ?? []);
  cr.assessedBy = user.id as any;
  cr.status = "impact_assessed";
  await cr.save();
  await recordAudit({ user, action: "cr.impact_assessed", entityType: "ChangeRequest", entityId: cr._id, projectId: project._id, before, after: cr.toObject() });
  return shape(user, project, cr.toObject());
}

export async function internalDecision(user: AuthUser, crId: string, data: any) {
  const { cr, project } = await loadCr(user, crId);
  const amount = Number(cr.estimatedCost?.toString() ?? 0);
  await authorize(user, "cr.approve.internal", { project, submittedBy: cr.requestedBy.toString(), amount });
  if (cr.requestedBy.toString() === user.id) throw new HttpError(403, "The creator of a change request cannot approve it");
  if (data.decision === "rejected" && !data.reason) throw new HttpError(400, "A reason is required to reject");

  const updated = await ChangeRequest.findOneAndUpdate(
    { _id: cr._id, status: "impact_assessed" },
    data.decision === "approved"
      ? { status: "internally_approved", internalApprovedBy: user.id, internalApprovedAt: new Date() }
      : { status: "rejected_internal", rejectedBy: user.id, rejectionReason: data.reason },
    { returnDocument: "after" }
  );
  if (!updated) throw new HttpError(409, "Change request is not awaiting internal approval");

  await recordAudit({ user, action: `cr.internal_${data.decision}`, entityType: "ChangeRequest", entityId: cr._id, projectId: project._id, metadata: { amount, reason: data.reason } });
  const recipients = data.decision === "approved" ? await clientAdmins(project) : [cr.requestedBy];
  await notify({ userIds: [...recipients, cr.requestedBy], orgId: user.orgId, type: "cr_update", title: `${project.code} ${cr.number} ${data.decision === "approved" ? "awaits client approval" : "was rejected internally"}`, entityType: "ChangeRequest", entityId: cr._id, projectId: project._id, skipUserId: user.id });
  return shape(user, project, updated.toObject());
}

export async function clientDecision(user: AuthUser, crId: string, data: any) {
  const { cr, project } = await loadCr(user, crId);
  if (!user.isExternal) throw new HttpError(403, "Only the client can give client approval");
  await authorize(user, "cr.approve.client", { project, submittedBy: cr.internalApprovedBy?.toString() });
  if (data.decision === "rejected" && !data.reason) throw new HttpError(400, "A reason is required to reject");

  if (data.decision === "rejected") {
    const updated = await ChangeRequest.findOneAndUpdate(
      { _id: cr._id, status: "internally_approved" },
      { status: "rejected_client", rejectedBy: user.id, rejectionReason: data.reason },
      { returnDocument: "after" }
    );
    if (!updated) throw new HttpError(409, "Change request is not awaiting client approval");
    await recordAudit({ user, action: "cr.client_rejected", entityType: "ChangeRequest", entityId: cr._id, projectId: project._id, metadata: { reason: data.reason } });
    await notify({ userIds: [cr.requestedBy, project.projectManagerId], orgId: user.orgId, type: "cr_update", title: `${project.code} ${cr.number} rejected by client`, entityType: "ChangeRequest", entityId: cr._id, projectId: project._id });
    return shape(user, project, updated.toObject());
  }

  const result = await withTransaction(async (session) => {
    const approved = await ChangeRequest.findOneAndUpdate(
      { _id: cr._id, status: "internally_approved" },
      { status: "approved", approvedBy: user.id, approvedAt: new Date(), appliedAt: new Date() },
      { returnDocument: "after", session }
    );
    if (!approved) throw new HttpError(409, "Change request is not awaiting client approval");

    const current = await Project.findById(project._id).session(session ?? null);
    const before = { serviceDetails: current!.serviceDetails, dueDate: current!.dueDate };
    const costPaise = toPaise(approved.estimatedCost);
    current!.set("serviceDetails.budgetHours", (current!.serviceDetails?.budgetHours ?? 0) + (approved.hoursImpact ?? 0));
    current!.set("serviceDetails.budgetAmount", mongoose.Types.Decimal128.fromString(fromPaise(toPaise(current!.serviceDetails?.budgetAmount ?? current!.serviceDetails?.contractValue) + costPaise)));
    current!.set("serviceDetails.contractValue", mongoose.Types.Decimal128.fromString(fromPaise(toPaise(current!.serviceDetails?.contractValue) + costPaise)));
    current!.set("serviceDetails.alertsSent", []);
    if (approved.newEndDate) current!.dueDate = approved.newEndDate;
    await current!.save({ session: session ?? null });

    let sequence = current!.taskSequence;
    for (const task of approved.proposedTasks) {
      const updatedProject = await Project.findOneAndUpdate({ _id: project._id }, { $inc: { taskSequence: 1 } }, { returnDocument: "after", session });
      sequence = updatedProject!.taskSequence;
      await new WorkItem({
        key: `${project.code}-${sequence}`,
        title: task.title,
        type: "task",
        status: "todo",
        orgId: project.orgId,
        projectId: project._id,
        estimateHours: task.estimateHours,
        dueDate: approved.newEndDate ?? project.dueDate,
        billable: ["time_and_material", "retainer"].includes(project.serviceDetails?.billingModel ?? ""),
        description: `Created from ${approved.number}`,
        reporterId: approved.assessedBy,
        createdBy: approved.assessedBy,
      }).save({ session: session ?? null });
    }
    return { approved, before, after: { serviceDetails: current!.serviceDetails, dueDate: current!.dueDate } };
  });

  await recordAudit({ user, action: "cr.client_approved", entityType: "ChangeRequest", entityId: cr._id, projectId: project._id, before: result.before, after: result.after });
  await recordAudit({ user, action: "project.budget_changed", entityType: "Project", entityId: project._id, projectId: project._id, metadata: { source: cr.number } });
  await notify({ userIds: [cr.requestedBy, project.projectManagerId, cr.internalApprovedBy], orgId: user.orgId, type: "cr_update", title: `${project.code} ${cr.number} approved by client; budget and schedule updated`, entityType: "ChangeRequest", entityId: cr._id, projectId: project._id });
  await checkBudgetAlerts(project._id);
  return shape(user, project, result.approved.toObject());
}

export async function withdrawChangeRequest(user: AuthUser, crId: string) {
  const { cr, project } = await loadCr(user, crId);
  if (cr.requestedBy.toString() !== user.id) await authorize(user, "project.update", { project });
  const updated = await ChangeRequest.findOneAndUpdate({ _id: cr._id, status: { $in: ["raised", "impact_assessed", "internally_approved"] } }, { status: "withdrawn" }, { returnDocument: "after" });
  if (!updated) throw new HttpError(422, "Change request can no longer be withdrawn");
  await recordAudit({ user, action: "cr.withdrawn", entityType: "ChangeRequest", entityId: cr._id, projectId: project._id });
  return shape(user, project, updated.toObject());
}
