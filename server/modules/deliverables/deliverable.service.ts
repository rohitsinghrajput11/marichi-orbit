import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Attachment } from "../attachments/attachment.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { sendReviewLinks } from "../client-updates/client-email.service.js";
import { checkMilestoneCompletion } from "../milestones/milestone.service.js";
import { notify } from "../notifications/notification.service.js";
import { authorize, visibleProjects } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { WorkItemHistory } from "../work-items/work-item-history.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { loadWorkItem } from "../work-items/work-item.service.js";
import { DeliverableReview } from "./deliverable-review.model.js";

async function loadDeliverable(user: AuthUser, deliverableId: string) {
  const { workItem, project } = await loadWorkItem(user, deliverableId);
  if (workItem.type !== "deliverable") throw new HttpError(422, "Work item is not a deliverable");
  return { deliverable: workItem, project };
}

export async function submitDeliverable(user: AuthUser, deliverableId: string, data: any) {
  const { deliverable, project } = await loadDeliverable(user, deliverableId);
  await authorize(user, "deliverable.submit", { project, workItem: deliverable, subjectUserId: deliverable.assigneeId?.toString() });
  if (!["in_progress", "in_review"].includes(deliverable.status)) {
    throw new HttpError(422, "Only deliverables in progress or in review can be submitted to the client");
  }

  const attachmentIds: string[] = data.attachmentIds ?? [];
  if (attachmentIds.length) {
    const count = await Attachment.countDocuments({ _id: { $in: attachmentIds }, workItemId: deliverable._id, deletedAt: null });
    if (count !== attachmentIds.length) throw new HttpError(400, "Attachments must belong to this deliverable");
    await Attachment.updateMany({ _id: { $in: attachmentIds } }, { visibility: "shared" });
  }

  const updated = await WorkItem.findOneAndUpdate(
    { _id: deliverable._id, status: deliverable.status },
    { status: "submitted_to_client", visibility: "shared", clientDecision: "pending" },
    { returnDocument: "after" }
  );
  if (!updated) throw new HttpError(409, "Deliverable was changed by someone else");

  const review = await DeliverableReview.create({
    orgId: user.orgId,
    projectId: project._id,
    deliverableId: deliverable._id,
    submittedBy: user.id,
    note: data.note,
    attachmentIds,
  });
  await WorkItemHistory.create({
    workItemId: deliverable._id,
    projectId: project._id,
    actorId: user.id,
    action: "submitted_to_client",
    changes: [{ field: "status", oldValue: deliverable.status, newValue: "submitted_to_client" }],
  });

  const clients = await RoleBinding.find({ projectId: project._id, roleCode: "CL", status: "active" }).lean();
  await notify({
    userIds: clients.map((c) => c.userId),
    orgId: user.orgId,
    type: "deliverable_submitted",
    title: `${project.code}: deliverable "${deliverable.title}" is ready for your review`,
    entityType: "WorkItem",
    entityId: deliverable._id,
    projectId: project._id,
    email: false,
  });
  await sendReviewLinks(project, deliverable, data.note);
  await recordAudit({ user, action: "deliverable.submitted", entityType: "WorkItem", entityId: deliverable._id, projectId: project._id, metadata: { reviewId: review._id } });
  return review;
}

export async function decideDeliverable(user: AuthUser, deliverableId: string, data: any) {
  const { deliverable, project } = await loadDeliverable(user, deliverableId);
  if (!user.isExternal) throw new HttpError(403, "Internal users can never accept deliverables on the client's behalf");
  await authorize(user, "deliverable.accept", { project, workItem: deliverable });
  if (data.decision === "rejected" && !data.reason) throw new HttpError(400, "A reason is required to reject a deliverable");

  const review = await DeliverableReview.findOneAndUpdate(
    { deliverableId: deliverable._id, decision: "pending" },
    { decision: data.decision, decidedBy: user.id, decidedAt: new Date(), reason: data.reason },
    { returnDocument: "after", sort: { createdAt: -1 } }
  );
  if (!review) throw new HttpError(409, "There is no pending submission for this deliverable");

  const accepted = data.decision === "accepted";
  await WorkItem.updateOne(
    { _id: deliverable._id },
    accepted
      ? { status: "accepted", clientDecision: "accepted", completedAt: new Date() }
      : { status: "rejected", clientDecision: "rejected" }
  );
  await WorkItemHistory.create({
    workItemId: deliverable._id,
    projectId: project._id,
    actorId: user.id,
    action: accepted ? "client_accepted" : "client_rejected",
    changes: [{ field: "status", oldValue: "submitted_to_client", newValue: accepted ? "accepted" : "rejected" }],
  });

  await recordAudit({
    user,
    action: accepted ? "deliverable.accepted" : "deliverable.rejected",
    entityType: "WorkItem",
    entityId: deliverable._id,
    projectId: project._id,
    metadata: { reviewId: review._id, reason: data.reason },
  });
  await notify({
    userIds: [review.submittedBy, project.projectManagerId, deliverable.assigneeId],
    orgId: user.orgId,
    type: accepted ? "deliverable_accepted" : "deliverable_rejected",
    title: `${project.code}: client ${accepted ? "accepted" : "rejected"} "${deliverable.title}"${data.reason ? ` - ${data.reason}` : ""}`,
    entityType: "WorkItem",
    entityId: deliverable._id,
    projectId: project._id,
  });

  if (accepted && deliverable.milestoneId) await checkMilestoneCompletion(user, deliverable.milestoneId);
  return review;
}

export async function listReviews(user: AuthUser, deliverableId: string) {
  const { deliverable } = await loadDeliverable(user, deliverableId);
  return DeliverableReview.find({ deliverableId: deliverable._id })
    .populate("submittedBy", "name")
    .populate("decidedBy", "name")
    .populate("attachmentIds", "fileName size version")
    .sort({ createdAt: -1 })
    .lean();
}

export async function pendingForClient(user: AuthUser) {
  const projects = await visibleProjects(user, { type: "service" });
  return WorkItem.find({ projectId: { $in: projects.map((p) => p._id) }, type: "deliverable", status: "submitted_to_client", visibility: "shared" })
    .select("key title projectId dueDate milestoneId")
    .lean();
}
